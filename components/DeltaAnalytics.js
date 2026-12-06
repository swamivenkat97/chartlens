"use client";
import { useEffect, useState } from "react";
import styles from "./DeltaAnalytics.module.css";
const isNumber=value=>typeof value==="number"&&Number.isFinite(value);
const money=value=>isNumber(value)?new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",notation:"compact",maximumFractionDigits:2}).format(value):"Unavailable";
const price=value=>isNumber(value)?new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(value):"Unavailable";
const time=value=>new Date(value).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",second:"2-digit"});
function historyFor(snapshot) {
 const key=`webeltek-pcr-v1:${snapshot.asset}:${snapshot.expiry}`;
 let history=[];
 try {const raw=JSON.parse(sessionStorage.getItem(key)||"[]");if(Array.isArray(raw))history=raw.filter(p=>isNumber(p.t)&&isNumber(p.pcr)&&p.pcr>=0&&p.t>=Date.now()-6*3600000&&p.t<=Date.now()+5000);}catch{}
 if(isNumber(snapshot.pcr)&&!history.some(p=>p.t===snapshot.fetchedAt))history.push({t:snapshot.fetchedAt,pcr:snapshot.pcr});
 history=history.sort((a,b)=>a.t-b.t).slice(-240);
 try{sessionStorage.setItem(key,JSON.stringify(history));}catch{}
 return history;
}
function PCRGraph({ points }) {
 const width=720,height=230,left=48,right=18,top=18,bottom=38,plotW=width-left-right,plotH=height-top-bottom;
 const values=points.map(p=>p.pcr),min=Math.min(1,...values),max=Math.max(1,...values),pad=Math.max(.05,(max-min)*.15),lo=Math.max(0,min-pad),hi=max+pad;
 const first=points[0]?.t||0,last=points.at(-1)?.t||first;
 const x=t=>points.length<2?left+plotW/2:left+(t-first)/(last-first||1)*plotW;
 const y=v=>top+(1-(v-lo)/(hi-lo))*plotH;
 const path=points.map((p,i)=>`${i?"L":"M"}${x(p.t).toFixed(2)},${y(p.pcr).toFixed(2)}`).join(" ");
 return <div className={styles.graph}>
   <h4>PCR over time <span>(OI-based)</span></h4>
   {!points.length?<p>Waiting for the first valid PCR snapshot.</p>:<svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Put/call ratio over ${points.length} observed snapshots; latest ${points.at(-1).pcr.toFixed(3)}`}>
     {[0,.25,.5,.75,1].map(k=>{const value=lo+(hi-lo)*k;return <g key={k}><line x1={left} y1={y(value)} x2={width-right} y2={y(value)} className={styles.grid}/><text x={left-7} y={y(value)+4} textAnchor="end">{value.toFixed(2)}</text></g>})}
     <line x1={left} y1={y(1)} x2={width-right} y2={y(1)} stroke="#b68b46" strokeDasharray="5 4"/><text x={width-right-5} y={y(1)-6} textAnchor="end">PCR 1.00</text>
     {points.length>1&&<path d={path} fill="none" stroke="#3577d4" strokeWidth="2.5"/>}
     {points.map((p,i)=><circle key={`${p.t}-${i}`} cx={x(p.t)} cy={y(p.pcr)} r={points.length<10?3:1.5} fill="#3577d4"><title>{time(p.t)} · PCR {p.pcr.toFixed(4)}</title></circle>)}
     <text x={left} y={height-12}>{time(first)}</text>{points.length>1&&<text x={width-right} y={height-12} textAnchor="end">{time(last)}</text>}
   </svg>}
   <p>Snapshots collected while this panel is open. History is kept for this browser tab only; earlier data is not invented.</p>
 </div>;
}
function OIGraph({ snapshot }) {
 const all=snapshot.strikes||[];
 const centre=isNumber(snapshot.spot)?snapshot.spot:all[Math.floor(all.length/2)]?.strike;
 const selected=[...all].sort((a,b)=>Math.abs(a.strike-centre)-Math.abs(b.strike-centre)).slice(0,40).sort((a,b)=>a.strike-b.strike);
 const width=720,height=250,left=65,right=16,top=18,bottom=48,plotW=width-left-right,plotH=height-top-bottom;
 const maximum=Math.max(1,...selected.flatMap(p=>[p.callUSD,p.putUSD])),step=plotW/Math.max(1,selected.length),bar=Math.max(1,step*.32);
 return <div className={styles.graph}><h4>Call / Put open interest by strike</h4>
   <div className={styles.legend}><span><i style={{background:"#159c89"}}/>Calls</span><span><i style={{background:"#d6617e"}}/>Puts</span><span>USD notional</span></div>
   <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Call and put USD open interest by strike">
     {[0,.5,1].map(k=><g key={k}><line x1={left} y1={top+plotH*(1-k)} x2={width-right} y2={top+plotH*(1-k)} className={styles.grid}/><text x={left-7} y={top+plotH*(1-k)+4} textAnchor="end">{money(maximum*k)}</text></g>)}
     {selected.map((row,i)=>{const x=left+(i+.5)*step;return <g key={row.strike}><rect x={x-bar} y={top+plotH*(1-row.callUSD/maximum)} width={bar} height={plotH*row.callUSD/maximum} fill="#159c89"><title>Strike {price(row.strike)} · Call OI {money(row.callUSD)}</title></rect><rect x={x} y={top+plotH*(1-row.putUSD/maximum)} width={bar} height={plotH*row.putUSD/maximum} fill="#d6617e"><title>Strike {price(row.strike)} · Put OI {money(row.putUSD)}</title></rect>{i%Math.max(1,Math.ceil(selected.length/7))===0&&<text x={x} y={height-25} textAnchor="middle">{price(row.strike)}</text>}</g>})}
   </svg><p>Shows up to 40 strikes nearest the underlying spot. Summary totals and Max Pain use the full selected chain.</p>
 </div>;
}
export default function DeltaAnalytics({ asset = "BTC", chartSymbol }) {
 const [expiry,setExpiry]=useState("nearest"),[refresh,setRefresh]=useState(0);
 const [snapshot,setSnapshot]=useState(null),[points,setPoints]=useState([]),[error,setError]=useState(""),[loading,setLoading]=useState(true),[clock,setClock]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),10000);return()=>clearInterval(timer)},[]);
 useEffect(()=>{
   let alive=true,timer,controller;
   setSnapshot(null);setPoints([]);setError("");setLoading(true);
   async function load(){
     if(document.hidden){timer=setTimeout(load,15000);return;}
     controller=new AbortController();
     try{
       const response=await fetch(`/api/options-analytics?${new URLSearchParams({asset,expiry})}`,{cache:"no-store",signal:controller.signal});
       const result=await response.json();if(!response.ok)throw new Error(result.error||"Options data unavailable.");
       if(result.asset!==asset||!Array.isArray(result.expiries)||!isNumber(result.fetchedAt))throw new Error("Invalid options snapshot.");
       if(alive){setSnapshot(result);setPoints(historyFor(result));setError("");setClock(Date.now());}
     }catch(e){if(alive&&e.name!=="AbortError")setError(e.message||"Cannot reach Delta options data.");}
     finally{if(alive){setLoading(false);timer=setTimeout(load,15000);}}
   }
   load();return()=>{alive=false;clearTimeout(timer);controller?.abort();};
 },[asset,expiry,refresh]);
 const stale=Boolean(snapshot&&(error||clock-snapshot.fetchedAt>120000||snapshot.providerUpdatedAt&&clock-snapshot.providerUpdatedAt>120000));
 const pain=snapshot?.maxPainRange;
 const painText=pain?(pain.low===pain.high?price(pain.low):`${price(pain.low)} – ${price(pain.high)}`):"Unavailable";
 return <section className={`panel ${styles.panel}`} aria-label="Delta options Analytics">
   <div className="panel-head"><div><div className="eyebrow">Delta Exchange India · Options</div><h3 className={styles.title}>Analytics</h3></div><span className={`tag${stale?" demo":""}`}>{loading?"Loading…":stale?"Stale snapshot":snapshot?"15s refresh":"Unavailable"}</span></div>
   <div className={styles.content}>
     <div className={styles.controls}><div><strong>{asset === "XAUT" ? "XAUT Gold Options" : `${asset} Options`}</strong><div className={styles.note}>Chart: {chartSymbol || asset} · follows your selected symbol</div></div>
       <label>Expiry<select value={expiry==="nearest"?(snapshot?.expiry||"nearest"):expiry} onChange={e=>setExpiry(e.target.value)}><option value="nearest">Nearest available</option>{snapshot?.expiries.map(date=><option key={date} value={date}>{date}</option>)}<option value="all">All expiries (PCR only)</option></select></label>
       <button className="btn" type="button" disabled={loading} onClick={()=>setRefresh(value=>value+1)}>Refresh</button>
     </div>
     <p className={styles.note}>{asset === "XAUT" ? "Delta XAUT Gold Options Analytics · Tether Gold options are a proxy for spot XAUUSD. Their prices and positioning can differ from your XAUUSD candle feed." : `Delta ${asset} options positioning for the selected chart.`} Your chart candles and Auto trade calculations continue using their existing feed.</p>
     {error&&<p className="err" role="alert">{error}{snapshot?" Last successful snapshot remains below; it is not current.":" No sample values are substituted."}</p>}
     {snapshot&&<>
       <div className={styles.metrics}>
         <article><span>Total Calls</span><strong title={String(snapshot.totalCallsUSD)}>{money(snapshot.totalCallsUSD)}</strong><small>Call open interest · USD</small></article>
         <article><span>Total Puts</span><strong title={String(snapshot.totalPutsUSD)}>{money(snapshot.totalPutsUSD)}</strong><small>Put open interest · USD</small></article>
         <article><span>PCR</span><strong>{isNumber(snapshot.pcr)?snapshot.pcr.toFixed(3):"Unavailable"}</strong><small>Put OI ÷ Call OI</small></article>
         <article><span>Max Pain</span><strong>{painText}</strong><small>{snapshot.maxPainReason||"Selected expiry · USD strike"}</small></article>
       </div>
       <p className={styles.note}>Fetched {new Date(snapshot.fetchedAt).toLocaleString()} · Provider update {snapshot.providerUpdatedAt?time(snapshot.providerUpdatedAt):"unavailable"} · {snapshot.optionCount} option contracts in chain</p>
       {snapshot.incompleteOiCount>0&&<p className="hint">Some OI fields are missing. Incomplete totals and calculations are marked unavailable.</p>}
       <PCRGraph points={points}/>
       {!snapshot.incompleteOiCount&&<details><summary className={styles.summary}>View Call / Put OI graph and contract totals</summary><OIGraph snapshot={snapshot}/><p className={styles.note}>Outstanding call lots: {isNumber(snapshot.callContracts)?snapshot.callContracts.toLocaleString():"unavailable"} · Put lots: {isNumber(snapshot.putContracts)?snapshot.putContracts.toLocaleString():"unavailable"}</p></details>}
       <p className={styles.note}>PCR above 1 means more put OI than call OI; below 1 means more call OI. It is not a standalone buy/sell signal. Max Pain is a calculated payout minimum, not a price target.</p>
     </>}
     {!snapshot&&loading&&<p className={styles.note}>Fetching the public Delta option chain…</p>}
     <a className={styles.source} href="https://www.delta.exchange/app/options_analytics" target="_blank" rel="noopener noreferrer">View source on Delta Exchange</a>
   </div>
 </section>;
}
