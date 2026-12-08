import { analyze } from "./analysis.js";
export const PLAYBOOK_FRAMES = { "4H":14400000, "1H":3600000, "15m":900000, "5m":300000 };
const finite = x => typeof x === "number" && Number.isFinite(x);
const last = a => a.at(-1);
const check = (label,value,passed) => ({label,value,passed});
const step = (title,checks) => ({title,checks,status:checks.every(c=>c.passed===true)?"PASS":checks.some(c=>c.passed===null)?"UNAVAILABLE":"WAIT"});
export function playbookWait(reason) { return {verdict:"NO TRADE",bias:"WAIT",reason,steps:[],preview:null,asOf:null}; }
function sessionVWAP(rows) {
  const day=Math.floor(last(rows).t/86400000)*86400000,session=rows.filter(b=>b.t>=day);
  if(!session.length||session[0].t!==day||session.some(b=>!finite(b.v)||b.v<0))return null;
  const volume=session.reduce((sum,b)=>sum+b.v,0);
  return volume>0?session.reduce((sum,b)=>sum+(b.h+b.l+b.c)/3*b.v,0)/volume:null;
}
export function buildTradePlaybook(frames,{now=Date.now(),source="",riskPct=1,capital=0,spread=null}={}) {
  if(!["binance","twelvedata","mt5"].includes(source))return playbookWait("A real market feed is required; demo and CSV data do not approve a playbook setup.");
  const closed={},ind={};
  for(const [tf,ms] of Object.entries(PLAYBOOK_FRAMES)){
    if(!Array.isArray(frames?.[tf]))return playbookWait(`Waiting for ${tf} candles.`);
    const rows=[...frames[tf]].sort((a,b)=>a.t-b.t);
    if(rows.some((b,i)=>![b.t,b.o,b.h,b.l,b.c].every(finite)||b.t%60000!==0||b.l<=0||b.h<Math.max(b.o,b.c)||b.l>Math.min(b.o,b.c)||b.h<b.l||i&&b.t===rows[i-1].t))return playbookWait(`Invalid or duplicate ${tf} candles.`);
    const bars=rows.filter(b=>b.t+ms<=now);
    if(bars.length<60)return playbookWait(`At least 60 completed ${tf} candles are needed.`);
    if(now-(last(bars).t+ms)>ms+120000)return playbookWait(`${tf} candles are stale or the market is closed.`);
    if(bars.slice(-6).some((b,i,a)=>i&&b.t-a[i-1].t!==ms))return playbookWait(`Recent ${tf} candles have gaps.`);
    closed[tf]=bars;
    ind[tf]=analyze(bars.map(b=>({...b,v:finite(b.v)&&b.v>=0?b.v:0})),{src:source,tf});
  }
  const h4=ind["4H"].m,h1=ind["1H"].m,m15=ind["15m"].m,m5=ind["5m"].m;
  const direction=h4.sBias==="up"&&h1.sBias==="up"?1:h4.sBias==="down"&&h1.sBias==="down"?-1:0;
  const up=direction===1,bias=up?"BUY BIAS":direction===-1?"SELL BIAS":"MIXED / RANGING";
  const v4=sessionVWAP(closed["4H"]),v1=sessionVWAP(closed["1H"]);
  const trend=step("1 · Trend · H4 + H1",[
    check("H4 swing structure",h4.sBias==="up"?"Higher highs / higher lows":h4.sBias==="down"?"Lower highs / lower lows":"Mixed / ranging",h4.sBias==="up"||h4.sBias==="down"),
    check("H1 swing structure",h1.sBias==="up"?"Higher highs / higher lows":h1.sBias==="down"?"Lower highs / lower lows":"Mixed / ranging",direction!==0),
    check("H4 daily VWAP",v4,v4===null?null:direction!==0&&(up?h4.close>v4:h4.close<v4)),
    check("H1 daily VWAP",v1,v1===null?null:direction!==0&&(up?h1.close>v1:h1.close<v1))
  ]);
  const day=Math.floor(last(closed["5m"]).t/86400000)*86400000,previous=closed["1H"].filter(b=>b.t>=day-86400000&&b.t<day);
  const completeDay=previous.length===24&&previous.every((b,i)=>b.t===day-86400000+i*3600000);
  const pdh=completeDay?Math.max(...previous.map(b=>b.h)):null,pdl=completeDay?Math.min(...previous.map(b=>b.l)):null;
  const zones=[];
  const add=(type,price,tf)=>{if(finite(price)&&price>0)zones.push({type,price,tf});};
  for(const [tf,m] of [["1H",h1],["15m",m15]]) {
    add("Swing high",m.lastSwingHigh,tf);add("Swing low",m.lastSwingLow,tf);
    for(const s of m.support||[])add("Support",s.p,tf);
    for(const r of m.resistance||[])add("Resistance",r.p,tf);
    add("Bullish FVG bottom",m.fvg?.below?.bot,tf);add("Bullish FVG top",m.fvg?.below?.top,tf);
    add("Bearish FVG bottom",m.fvg?.above?.bot,tf);add("Bearish FVG top",m.fvg?.above?.top,tf);
  }
  add("Previous day high",pdh,"UTC day");add("Previous day low",pdl,"UTC day");
  const bar15=last(closed["15m"]),atr15=m15.atr;
  const near=zones.filter(z=>Math.abs(z.price-bar15.c)<=atr15*.5).sort((a,b)=>Math.abs(a.price-bar15.c)-Math.abs(b.price-bar15.c))[0]||null;
  const zoneStep=step("2 · Key zones · H1 + M15",[
    check("Previous UTC day high",pdh,pdh===null?null:true),check("Previous UTC day low",pdl,pdl===null?null:true),
    check("Nearest zone",near?`${near.tf} ${near.type}`:"No zone within 0.5 × M15 ATR",Boolean(near)),check("Zone price",near?.price??null,Boolean(near))
  ]);
  const bars15=closed["15m"],L=bars15.length-1;
  const sweep=direction?ind["15m"].sweeps.filter(s=>s.side===(up?"low":"high")&&L-s.i<=2).at(-1):null;
  const rejectionBar=sweep?bars15[sweep.i]:null;
  const rejection=Boolean(rejectionBar&&(up?rejectionBar.c>rejectionBar.o&&Math.min(rejectionBar.o,rejectionBar.c)-rejectionBar.l>=Math.abs(rejectionBar.c-rejectionBar.o):rejectionBar.c<rejectionBar.o&&rejectionBar.h-Math.max(rejectionBar.o,rejectionBar.c)>=Math.abs(rejectionBar.c-rejectionBar.o)));
  const reclaimed=Boolean(sweep&&(up?rejectionBar.c>sweep.p:rejectionBar.c<sweep.p));
  const confirmation=step("3 · Confirmation · M15",[
    check("Directional liquidity sweep",sweep?`${up?"Low":"High"} swept ${L-sweep.i} bar(s) ago`:"No aligned sweep in the last 3 completed M15 bars",Boolean(sweep)),
    check("Swept level",sweep?.p??null,Boolean(sweep)),check("Directional rejection candle",rejection?"Wick ≥ body; candle closes in bias direction":"Not confirmed",rejection),
    check("Close back through level",rejectionBar?.c??null,reclaimed)
  ]);
  const bars5=closed["5m"],bar5=last(bars5),prev5=bars5.at(-2),atr5=m5.atr;
  const later=Boolean(sweep&&bar5.t>=rejectionBar.t+900000&&bar5.t<=rejectionBar.t+900000+1800000);
  const trigger=direction!==0&&(up?bar5.c>prev5.h&&bar5.c>bar5.o:bar5.c<prev5.l&&bar5.c<bar5.o);
  const swing=direction?ind["5m"].sw.filter(s=>s.type===(up?"L":"H")&&(up?s.p<bar5.c:s.p>bar5.c)).at(-1):null;
  const entry=bar5.c,stop=swing&&finite(atr5)&&atr5>0?swing.p-direction*atr5*.1:null,risk=stop===null?null:direction*(entry-stop);
  const opposing=direction?zones.filter(z=>direction*(z.price-entry)>0).sort((a,b)=>Math.abs(a.price-entry)-Math.abs(b.price-entry))[0]:null;
  const target=opposing?.price??null,reward=target===null?null:direction*(target-entry);
  const hasSpread=finite(spread)&&spread>=0;
  const rr=risk>0&&reward>0?(reward-(hasSpread?spread:0))/(risk+(hasSpread?spread:0)):null;
  const entryStep=step("4 · Entry · M5",[
    check("M5 follows M15 confirmation",later?"After the confirming close; within 30 minutes":"Not confirmed",later),
    check("M5 directional trigger",trigger?"Close breaks previous candle in bias direction":"Not confirmed",trigger),
    check("Reference entry",entry,Boolean(trigger&&later)),check("SL beyond confirmed M5 swing",stop,Boolean(risk>0)),
    check("Next opposing level / TP",target,target!==null)
  ]);
  const volatility=finite(atr5)&&atr5>0&&bar5.h-bar5.l<=2.5*atr5;
  const riskStep=step("5 · Risk check",[
    check("Risk per trade (%)",finite(riskPct)?riskPct:null,finite(riskPct)&&riskPct>0&&riskPct<=2),
    check("Risk budget (account units)",finite(capital)&&capital>0&&finite(riskPct)?capital*riskPct/100:null,finite(capital)&&capital>0),
    check(hasSpread?"Reward / risk after spread":"Reward / risk before costs",rr,rr===null?false:rr>=2),
    ...(hasSpread?[check("Broker cost check",spread,finite(atr5)&&spread<=.1*atr5)]:[]),
    check("M5 ATR / volatility",atr5,volatility)
  ]);
  if(!hasSpread&&riskStep.status==="PASS")riskStep.status="VERIFY COSTS";
  // A nearby zone and confirmed sweep are required. Previous-day data is informative,
  // but a missing previous day can be replaced by a confirmed H1/M15 zone.
  const zoneOK=Boolean(near||sweep&&zones.some(z=>Math.abs(z.price-sweep.p)<=atr15*.5));
  zoneStep.status=zoneOK?"PASS":"WAIT";
  const steps=[trend,zoneStep,confirmation,entryStep,riskStep];
  const priceChecksPass=direction!==0&&steps.every(s=>s.status==="PASS"||s===riskStep&&s.status==="VERIFY COSTS");
  const approved=priceChecksPass&&hasSpread;
  const failed=steps.filter(s=>s.status!=="PASS").map(s=>s.title.split(" · ")[1]);
  return {verdict:approved?(up?"BUY SETUP":"SELL SETUP"):priceChecksPass?(up?"BUY WATCH":"SELL WATCH"):"NO TRADE",costsVerified:hasSpread,bias,source,asOf:bar5.t+300000,steps,zones,previousDay:{high:pdh,low:pdl},reason:approved?"All five checks pass under the stated rules. Reference levels still depend on execution costs and fills.":priceChecksPass?"Price-based conditions pass, but broker costs remain unverified. WATCH is not trade approval.":`No confirmation = no trade. Pending: ${failed.join(", ")}.`,preview:direction?{entry,stop,target,rr,atr:atr5,targetLabel:opposing?`${opposing.tf} ${opposing.type}`:null}:null};
}
