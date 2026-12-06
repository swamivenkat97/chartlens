// Delta options analytics. No trading APIs, credentials or generated data.
const number = value => value === null || value === undefined || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;
export function expiryFromSymbol(symbol) {
  const match = /^([CP])-([A-Z]+)-(\d+(?:\.\d+)?)-(\d{2})(\d{2})(\d{2})$/.exec(symbol || "");
  if (!match) return null;
  const year = 2000 + Number(match[6]), month = Number(match[5]), day = Number(match[4]);
  const date = new Date(Date.UTC(year,month-1,day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month-1 || date.getUTCDate() !== day) return null;
  return { type: match[1] === "C" ? "call" : "put", asset: match[2], strike: Number(match[3]), expiry: `${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}` };
}
export function maxPainForStrikes(strikes) {
  if (!strikes.length || strikes.reduce((sum,row)=>sum+row.callBase+row.putBase,0) <= 0) return null;
  const sorted = [...strikes].sort((a,b)=>a.strike-b.strike);
  let rightQty=sorted.reduce((s,r)=>s+r.putBase,0), rightValue=sorted.reduce((s,r)=>s+r.strike*r.putBase,0), leftQty=0, leftValue=0;
  const payouts=[];
  for(const row of sorted) {
    rightQty-=row.putBase; rightValue-=row.strike*row.putBase;
    const loss=Math.max(0,row.strike*leftQty-leftValue+rightValue-row.strike*rightQty);
    payouts.push({strike:row.strike,payout:loss});
    leftQty+=row.callBase; leftValue+=row.strike*row.callBase;
  }
  const minimum=Math.min(...payouts.map(row=>row.payout));
  const winners=payouts.filter(row=>Math.abs(row.payout-minimum)<=Math.max(1,Math.abs(minimum))*1e-9);
  return {low:winners[0].strike,high:winners.at(-1).strike,payoutUSD:minimum};
}
export function buildDeltaAnalytics(tickers, { asset="BTC", expiry="nearest", now=Date.now() } = {}) {
  if (!Array.isArray(tickers)) throw new Error("Invalid Delta option chain.");
  const today=new Date(now).toISOString().slice(0,10), unique=new Map();
  for(const ticker of tickers) {
    const parsed=expiryFromSymbol(ticker.symbol);
    if(!parsed || parsed.asset!==asset || parsed.expiry<today || !Number.isFinite(parsed.strike) || parsed.strike<=0)continue;
    // XAUT expires at 21:30 IST; BTC/ETH at 17:30 IST.
    if(Date.parse(`${parsed.expiry}T${asset === "XAUT" ? "16" : "12"}:00:00Z`) <= now)continue;
    const expected=parsed.type==="call"?"call_options":"put_options";
    if(ticker.contract_type && ticker.contract_type!==expected)continue;
    if(["expired","settled"].includes(ticker.product_trading_status))continue;
    const previous=unique.get(ticker.symbol);
    if(!previous || (number(ticker.timestamp)||0)>=(number(previous.ticker.timestamp)||0))unique.set(ticker.symbol,{parsed,ticker});
  }
  const rows=[...unique.values()];
  const expiries=[...new Set(rows.map(row=>row.parsed.expiry))].sort();
  if(!expiries.length)throw new Error(`Delta returned no current ${asset} options.`);
  const selected=expiry==="nearest"?expiries[0]:expiry;
  if(selected!=="all"&&!expiries.includes(selected))throw new Error("Selected expiry is unavailable. Refresh the expiry list.");
  const chain=rows.filter(row=>selected==="all"||row.parsed.expiry===selected);
  const groups=new Map();let callUSD=0,putUSD=0,callContracts=0,putContracts=0,callBase=0,putBase=0,missingUSD=0,missingBase=0,missingContracts=0,latest=0;
  const spots=[];
  for(const {parsed,ticker} of chain) {
    let base=number(ticker.oi_value);
    if(ticker.oi_value_symbol!==asset)base=null;
    const contracts=number(ticker.oi_contracts), contractValue=number(ticker.contract_value),spot=number(ticker.spot_price);
    if(base===null&&contracts!==null&&contracts>=0&&contractValue!==null&&contractValue>0)base=contracts*contractValue;
    if(base!==null&&base<0)base=null;
    let usd=number(ticker.oi_value_usd);
    if(usd===null&&base!==null&&spot!==null&&spot>0)usd=base*spot;
    if(usd!==null&&usd<0)usd=null;
    if(usd===null)missingUSD++;if(base===null)missingBase++;if(contracts===null||contracts<0)missingContracts++;
    if(spot!==null&&spot>0)spots.push(spot);
    let stamp=number(ticker.timestamp);
    if(stamp!==null){if(stamp>1e14)stamp/=1000;else if(stamp<1e11)stamp*=1000;if(stamp<=now+60000)latest=Math.max(latest,stamp);}
    const isCall=parsed.type==="call";
    if(isCall){callUSD+=usd||0;callBase+=base||0;callContracts+=contracts!==null&&contracts>=0?contracts:0;}
    else{putUSD+=usd||0;putBase+=base||0;putContracts+=contracts!==null&&contracts>=0?contracts:0;}
    if(!groups.has(parsed.strike))groups.set(parsed.strike,{strike:parsed.strike,callUSD:0,putUSD:0,callBase:0,putBase:0});
    const group=groups.get(parsed.strike);group[isCall?"callUSD":"putUSD"]+=usd||0;group[isCall?"callBase":"putBase"]+=base||0;
  }
  const strikes=[...groups.values()].sort((a,b)=>a.strike-b.strike);
  const pain=selected!=="all"&&missingBase===0?maxPainForStrikes(strikes):null;
  spots.sort((a,b)=>a-b);
  return {source:"Delta Exchange India",asset,expiry:selected,expiries,fetchedAt:now,providerUpdatedAt:latest||null,optionCount:chain.length,
    totalCallsUSD:missingUSD?null:callUSD,totalPutsUSD:missingUSD?null:putUSD,
    callContracts:missingContracts?null:callContracts,putContracts:missingContracts?null:putContracts,
    pcr:!missingUSD&&callUSD>0?putUSD/callUSD:null,
    maxPain:pain?.low===pain?.high?pain?.low??null:null,maxPainRange:pain?{low:pain.low,high:pain.high}:null,
    maxPainReason:selected==="all"?"Select one expiry to calculate Max Pain.":missingBase?"Some options are missing base-quantity open interest.":!pain?"No positive open interest available.":null,
    spot:spots.length?spots[Math.floor(spots.length/2)]:null,strikes,
    incompleteOiCount:Math.max(missingUSD,missingBase),oiUnit:"USD notional",pcrBasis:"Put open interest (USD) divided by call open interest (USD)",
    note:"Max Pain minimizes intrinsic payout weighted by base-asset open interest for one expiry. PCR and Max Pain are positioning metrics, not guaranteed price direction."};
}
