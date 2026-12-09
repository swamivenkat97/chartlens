import { liquidationReport, describeLiquidationError } from "@/lib/server/liquidation-feed.mjs";
export const runtime="nodejs";
export const maxDuration=60;
export const dynamic="force-dynamic";
export async function GET(request) {
  const q=new URL(request.url).searchParams;
  const symbol=q.get("symbol"),window=q.get("window")||"3D",tier=q.get("tier")||"all";
  if(!["BTCUSDT","XAUUSDT"].includes(symbol)||!["3D","7D","30D"].includes(window)||!["all","top50","top20"].includes(tier))return Response.json({error:"Unsupported contract, window or filter."},{status:400});
  try {return Response.json(await liquidationReport(symbol,window,tier),{headers:{"Cache-Control":"private, no-store"}});}
  catch(error) {return Response.json(describeLiquidationError(error),{status:503,headers:{"Cache-Control":"no-store"}});}
}
