import { findSymbol, TIMEFRAMES } from "@/lib/instruments";
import { demoSeries } from "@/lib/demo";

export const dynamic="force-dynamic";
const cached=new Map(),pending=new Map();
let tdBlockedUntil=0,tdBlockCode="";
class FeedError extends Error {constructor(code,message,status=503,retryAt=null){super(message);Object.assign(this,{code,status,retryAt});}}
const headers={"Cache-Control":"private, no-store"};
function validBars(rows) {
  if(!Array.isArray(rows)||rows.length<60)throw new FeedError("INSUFFICIENT_CANDLES","The provider returned fewer than 60 candles. No demo data used.");
  const bars=[...rows].sort((a,b)=>a.t-b.t);
  if(bars.some((b,i)=>![b.t,b.o,b.h,b.l,b.c,b.v].every(Number.isFinite)||b.l<=0||b.v<0||b.h<Math.max(b.o,b.c)||b.l>Math.min(b.o,b.c)||b.h<b.l||i&&b.t===bars[i-1].t))throw new FeedError("INVALID_CANDLES","The provider returned invalid candle data. No demo data used.");
  return bars;
}
async function twelveData(sym,interval) {
  if(Date.now()<tdBlockedUntil)throw new FeedError(tdBlockCode,tdBlockCode==="TD_DAILY_QUOTA"?"Twelve Data's daily credits are exhausted. Live candles resume after the daily reset at 05:30 India time; no demo data is being substituted.":"Twelve Data's per-minute quota was reached. Please wait before retrying.",429,tdBlockedUntil);
  const q=new URLSearchParams({symbol:sym.td,interval,outputsize:"500",timezone:"UTC",apikey:process.env.TWELVE_DATA_API_KEY});
  if(sym.exchange)q.set("exchange",sym.exchange);
  let r;
  try{r=await fetch(`https://api.twelvedata.com/time_series?${q}`,{cache:"no-store",signal:AbortSignal.timeout(15000)});}
  catch{throw new FeedError("TD_NETWORK","Unable to reach Twelve Data. No demo data used.");}
  let j;try{j=await r.json();}catch{throw new FeedError("TD_RESPONSE","Twelve Data returned an unreadable response.");}
  if(r.status===429||Number(j.code)===429) {
    const daily=/for the day|daily|next day|800/i.test(String(j.message||""));
    tdBlockedUntil=daily?(Math.floor(Date.now()/86400000)+1)*86400000:(Math.floor(Date.now()/60000)+1)*60000;
    tdBlockCode=daily?"TD_DAILY_QUOTA":"TD_MINUTE_QUOTA";
    throw new FeedError(tdBlockCode,daily?"Twelve Data's daily credits are exhausted. Reset is at 05:30 India time. No demo data used.":"Twelve Data's per-minute quota was reached. Retry after the next minute.",429,tdBlockedUntil);
  }
  if(!r.ok||j.status!=="ok"||!Array.isArray(j.values))throw new FeedError("TD_REJECTED",`Twelve Data rejected the request (HTTP ${r.status}, provider code ${Number.isFinite(Number(j.code))?Number(j.code):"unavailable"}). Check your key, symbol and plan access. No demo data used.`);
  const candles=validBars(j.values.map(v=>({t:Date.parse(v.datetime.replace(" ","T")+(v.datetime.length>10?"Z":"T00:00:00Z")),o:Number(v.open),h:Number(v.high),l:Number(v.low),c:Number(v.close),v:Number(v.volume||0)})));
  return {source:"twelvedata",live:true,poll:300,candles};
}
async function binance(sym,interval) {
  // These are documented public spot market-data endpoints, not futures proxies.
  let lastStatus=0;
  for(const host of ["https://data-api.binance.vision","https://api.binance.com"]) {
    let r;try{r=await fetch(`${host}/api/v3/klines?${new URLSearchParams({symbol:sym.binance,interval,limit:"500"})}`,{cache:"no-store",signal:AbortSignal.timeout(10000)});}catch{continue;}
    lastStatus=r.status;
    if(r.status===451||r.status===403||r.status===429||r.status===418)break;
    if(!r.ok)continue;
    const rows=await r.json();
    if(!Array.isArray(rows))continue;
    const candles=validBars(rows.map(k=>({t:Number(k[0]),o:Number(k[1]),h:Number(k[2]),l:Number(k[3]),c:Number(k[4]),v:Number(k[5])})));
    return {source:"binance",live:true,stream:`${sym.binance.toLowerCase()}@kline_${interval}`,note:sym.binance!==sym.s?`Binance ${sym.binance} spot proxy for ${sym.s}.`:null,candles};
  }
  throw new FeedError("BINANCE_UNAVAILABLE",`Binance spot feed unavailable${lastStatus?` (HTTP ${lastStatus})`:""}. No demo data used.`);
}
export async function GET(req) {
  const p=new URL(req.url).searchParams,sym=findSymbol(p.get("market"),p.get("symbol")),tf=TIMEFRAMES[p.get("tf")];
  if(!sym||!tf)return Response.json({error:"Unknown instrument or timeframe."},{status:400,headers});
  const key=`${p.get("market")}:${sym.s}:${p.get("tf")}`,now=Date.now(),hit=cached.get(key);
  if(hit&&now-hit.receivedAt<(hit.source==="twelvedata"?300000:5000))return Response.json(hit,{headers});
  try {
    let task=pending.get(key);
    if(!task) {
      task=(async()=>{
        let result;
        if(sym.td&&process.env.TWELVE_DATA_API_KEY){try{result=await twelveData(sym,tf.td);}catch(e){if(!sym.binance)throw e;result=await binance(sym,tf.binance);}}
        else if(sym.binance)result=await binance(sym,tf.binance);
        else throw new FeedError("TD_KEY_MISSING","Live candles are not connected. Add TWELVE_DATA_API_KEY to Vercel Production settings. No demo data used.");
        const value={...result,receivedAt:Date.now(),asOf:result.candles.at(-1).t};cached.set(key,value);return value;
      })().finally(()=>pending.delete(key));
      pending.set(key,task);
    }
    return Response.json(await task,{headers});
  }catch(e){
    const known=e instanceof FeedError;
    return Response.json({source:"demo",live:false,poll:300,note:"Demo data · sample candles, not live market prices.",reasonCode:known?e.code:"CANDLE_FEED_ERROR",candles:demoSeries(sym,p.get("tf"))},{headers});
  }
}
