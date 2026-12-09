import { WINDOWS, buildLiquidationModel } from "../liquidation-model.mjs";
const ROOT="https://fapi.binance.com";
const cached=new Map(),pending=new Map();
export class LiquidationFeedError extends Error {
  constructor(code,message,stage="") {super(message);this.code=code;this.stage=stage;}
}
export function describeLiquidationError(error) {
  if(error instanceof LiquidationFeedError)return {code:error.code,error:error.message,stage:error.stage};
  const message=typeof error?.message==="string"?error.message:"";
  const known=["Invalid market input.","Invalid or duplicate open-interest observation.","Invalid candles or a gap in exchange history. Model withheld.","Insufficient exchange candle history.","Exchange candle history is stale.","Open-interest observations are stale.","Positive OI change has no matching taker volume. Model withheld.","Less than 95% of closed candles have matching OI observations. Model withheld.","Ticker contract does not match the selected symbol.","Last-price observation is stale or missing its timestamp.","Open-interest contract does not match.","The exchange did not provide the requested history window."];
  return {code:known.includes(message)?"MODEL_INPUT_INVALID":"LIQUIDATION_INTERNAL_ERROR",error:known.includes(message)?message:"Liquidation processing failed. No substitute data used.",stage:"validation"};
}
async function json(endpoint,params,fetcher) {
  const url=new URL(endpoint,ROOT);url.search=new URLSearchParams(params).toString();
  const stage=endpoint.includes("openInterest")?"open interest":endpoint.includes("klines")?"candles":"last price";
  let r;
  try{r=await fetcher(url,{cache:"no-store",signal:AbortSignal.timeout(10000)});}
  catch(e){throw new LiquidationFeedError(e?.name==="TimeoutError"||e?.name==="AbortError"?"EXCHANGE_TIMEOUT":"EXCHANGE_NETWORK_ERROR",`Binance ${stage} request failed: ${e?.name==="TimeoutError"||e?.name==="AbortError"?"request timed out":"server could not reach the exchange"}. No substitute data used.`,stage);}
  if(!r.ok) {
    const reason=r.status===451?"access restricted for this server's location":r.status===403?"access denied by the exchange":r.status===429||r.status===418?"exchange rate limit or IP cooldown":"exchange request rejected";
    throw new LiquidationFeedError(`EXCHANGE_HTTP_${r.status}`,`Binance ${stage}: ${reason} (HTTP ${r.status}). No substitute data used.`,stage);
  }
  let body;
  try{body=await r.json();}catch{throw new LiquidationFeedError("EXCHANGE_INVALID_JSON",`Binance ${stage} returned an unreadable response.`,stage);}
  if(body&&typeof body==="object"&&!Array.isArray(body)&&Number(body.code)<0)throw new LiquidationFeedError("EXCHANGE_API_REJECTED",`Binance ${stage} rejected this request (code ${Number(body.code)}).`,stage);
  return body;
}
async function pages(endpoint,params,step,start,end,limit,fetcher,key) {
  const rows=[];let cursor=start;
  for(let page=0;cursor<=end&&page<20;page++) {
    // OI history returns the LAST `limit` observations in a requested range.
    // Bound each time window to <= limit expected observations so no earlier
    // records can be dropped, regardless of forward/backward endpoint ordering.
    const pageEnd=Math.min(end,cursor+(limit-1)*step);
    const part=await json(endpoint,{...params,startTime:cursor,endTime:pageEnd,limit},fetcher);
    if(!Array.isArray(part))throw new Error("Invalid exchange history response.");
    if(part.some(row=>!Number.isFinite(Number(key(row)))||Number(key(row))<cursor||Number(key(row))>pageEnd))throw new LiquidationFeedError("EXCHANGE_HISTORY_RANGE","Exchange history returned observations outside the requested page.","history");
    rows.push(...part);
    // Missing intervals must not terminate later windows or be interpolated.
    cursor=pageEnd+step;
  }
  if(cursor<=end)throw new LiquidationFeedError("EXCHANGE_HISTORY_LIMIT","Exchange history exceeded the bounded pagination limit.","history");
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
