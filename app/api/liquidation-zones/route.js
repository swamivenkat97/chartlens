import { liquidationReport } from "@/lib/server/liquidation-feed.mjs";
export const runtime="nodejs";
export const maxDuration=60;
export const dynamic="force-dynamic";
export async function GET(request) {
  const q=new URL(request.url).searchParams;
  const symbol=q.get("symbol"),window=q.get("window")||"3D",tier=q.get("tier")||"all";
  if(!["BTCUSDT","XAUUSDT"].includes(symbol)||!["3D","7D","30D"].includes(window)||!["all","top50","top20"].includes(tier))return Response.json({error:"Unsupported contract, window or filter."},{status:400});
  try {return Response.json(await liquidationReport(symbol,window,tier),{headers:{"Cache-Control":"private, no-store"}});}
  catch {return Response.json({error:"Liquidation feed unavailable. The exchange may be inaccessible from this server, history may be incomplete, or OI/taker data may be missing. No estimated zones are shown without valid inputs."},{status:503,headers:{"Cache-Control":"no-store"}});}
}
