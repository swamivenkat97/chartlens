import { buildDeltaAnalytics } from "@/lib/delta-options";
export const dynamic="force-dynamic";
export const maxDuration=30;
const requests=new Map();
async function optionChain(asset) {
 const existing=requests.get(asset);
 if(existing&&Date.now()-existing.time<10000)return existing.promise;
 const promise=(async()=>{
   const query=new URLSearchParams({contract_types:"call_options,put_options",underlying_asset_symbols:asset});
   const response=await fetch(`https://api.india.delta.exchange/v2/tickers?${query}`,{cache:"no-store",headers:{Accept:"application/json","User-Agent":"Webeltek-Market-Analyser/1.0"},signal:AbortSignal.timeout(15000)});
   if(!response.ok){const error=new Error(response.status===429?"Delta rate limit reached. Wait before refreshing.":"Delta options service is unavailable.");error.status=response.status===429?429:502;throw error;}
   const body=await response.json();
   if(!body.success||!Array.isArray(body.result)||body.result.length>20000)throw new Error("Delta returned an invalid option chain.");
   return {tickers:body.result,fetchedAt:Date.now()};
 })();
 requests.set(asset,{time:Date.now(),promise});
 try{return await promise;}catch(error){requests.delete(asset);throw error;}
}
export async function GET(request) {
 const params=new URL(request.url).searchParams,asset=(params.get("asset")||"BTC").toUpperCase(),expiry=params.get("expiry")||"nearest";
 if(!["BTC","ETH","XAUT"].includes(asset)||!["nearest","all"].includes(expiry)&&!/^20\d{2}-\d{2}-\d{2}$/.test(expiry))return Response.json({error:"Choose BTC, ETH or XAUT and a valid expiry."},{status:400});
 try{
   const chain=await optionChain(asset);
   const analytics=buildDeltaAnalytics(chain.tickers,{asset,expiry,now:chain.fetchedAt});
   return Response.json(analytics,{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return Response.json({error:error.message||"Unable to load Delta options data. No sample values are substituted."},{status:error.status===429?429:502,headers:{"Cache-Control":"no-store"}});}
}

