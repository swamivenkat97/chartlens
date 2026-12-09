import { WINDOWS, buildLiquidationModel } from "../liquidation-model.mjs";
const ROOT="https://fapi.binance.com";
const cached=new Map(),pending=new Map();
async function json(endpoint,params,fetcher) {
  const url=new URL(endpoint,ROOT);url.search=new URLSearchParams(params).toString();
  const r=await fetcher(url,{cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error(`Exchange feed unavailable (HTTP ${r.status}). No substitute data used.`);
  const body=await r.json();
  if(body&&typeof body==="object"&&!Array.isArray(body)&&Number(body.code)<0)throw new Error(`Exchange feed rejected this contract (${body.code}).`);
  return body;
}
async function pages(endpoint,params,step,start,end,limit,fetcher,key) {
  const rows=[];let cursor=start;
  for(let page=0;cursor<=end&&page<20;page++) {
    const part=await json(endpoint,{...params,startTime:cursor,endTime:end,limit},fetcher);
    if(!Array.isArray(part))throw new Error("Invalid exchange history response.");
    if(!part.length)break;
    rows.push(...part);
    const next=Number(key(part.at(-1)))+step;
    if(!Number.isFinite(next)||next<=cursor)throw new Error("Exchange history pagination failed.");
    cursor=next;
    if(part.length<limit)break;
  }
  return rows;
}
export async function fetchLiquidationInput(symbol,window,{fetcher=fetch,now=Date.now()}={}) {
  const config=WINDOWS[window];
  if(!["BTCUSDT","XAUUSDT"].includes(symbol)||!config)throw new Error("Unsupported contract or window.");
  const {ms,interval,days}=config,end=Math.floor(now/ms)*ms,start=end-days*86400000;
  const [rawBars,rawOI,ticker]=await Promise.all([
    pages("/fapi/v1/klines",{symbol,interval},ms,start,now,1000,fetcher,b=>b[0]),
    pages("/futures/data/openInterestHist",{symbol,period:interval},ms,start,end,500,fetcher,b=>b.timestamp),
    json("/fapi/v2/ticker/price",{symbol},fetcher)
  ]);
  if(ticker?.symbol!==symbol)throw new Error("Ticker contract does not match the selected symbol.");
  const price=Number(ticker.price),tickerTime=Number(ticker.time);
  if(!Number.isFinite(tickerTime)||Math.abs(now-tickerTime)>120000)throw new Error("Last-price observation is stale or missing its timestamp.");
  const candles=rawBars.map(b=>({t:Number(b[0]),o:Number(b[1]),h:Number(b[2]),l:Number(b[3]),c:Number(b[4]),v:Number(b[5]),buy:Number(b[9])}));
  const oi=rawOI.map(b=>{
    if(b.symbol!==symbol)throw new Error("Open-interest contract does not match.");
    return {t:Number(b.timestamp),size:Number(b.sumOpenInterest)};
  });
  const report=buildLiquidationModel({candles,oi,price,ms,now});
  // Do not silently present a short sample as a full 3D/7D/30D calculation.
  if(!report.windowStart||report.windowStart>start+ms)throw new Error("The exchange did not provide the requested history window.");
  return {candles,oi,price,ms,tickerTime,receivedAt:now,window,symbol};
}
export async function liquidationReport(symbol,window,tier,{fetcher=fetch,now=Date.now()}={}) {
  if(!["BTCUSDT","XAUUSDT"].includes(symbol)||!WINDOWS[window]||!["all","top50","top20"].includes(tier))throw new Error("Unsupported liquidation request.");
  const key=`${symbol}:${window}`;
  let input=cached.get(key);
  if(!input||now-input.receivedAt>=300000) {
    let task=pending.get(key);
    if(!task) {
      task=fetchLiquidationInput(symbol,window,{fetcher,now}).then(value=>{cached.set(key,value);return value;}).finally(()=>pending.delete(key));
      pending.set(key,task);
    }
    input=await task;
  }
  const report=buildLiquidationModel({...input,now:input.receivedAt,tier});
  return {source:"Binance USDⓈ-M perpetual",symbol,window,interval:WINDOWS[window].interval,unit:symbol==="BTCUSDT"?"BTC":"contract base units",receivedAt:input.receivedAt,tickerTime:input.tickerTime,...report};
}
