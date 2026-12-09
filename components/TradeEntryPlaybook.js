"use client";
import { useEffect, useMemo, useState } from "react";
import { buildTradePlaybook, PLAYBOOK_FRAMES, playbookWait } from "@/lib/trade-playbook.mjs";
import styles from "./TradeEntryPlaybook.module.css";

export default function TradeEntryPlaybook({ market, symbol, disabled=false, planOpts, fmt }) {
  return <Playbook key={`${market}:${symbol}:${disabled}`} market={market} symbol={symbol} disabled={disabled} planOpts={planOpts} fmt={fmt} />;
}
function Playbook({market,symbol,disabled,planOpts,fmt}) {
  const [feed,setFeed]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(!disabled),[refresh,setRefresh]=useState(0),[clock,setClock]=useState(Date.now());
  useEffect(()=>{const t=setInterval(()=>setClock(Date.now()),15000);return()=>clearInterval(t);},[]);
  useEffect(()=>{
    if(disabled)return;
    let active=true,timer,controller,delay=300000;
    async function load(){
      if(document.hidden){timer=setTimeout(load,delay);return;}
      controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),25000),cutoff=Date.now();setBusy(true);
      try{
        const values=await Promise.all(Object.keys(PLAYBOOK_FRAMES).map(async tf=>{
          const response=await fetch(`/api/candles?${new URLSearchParams({market,symbol,tf})}`,{cache:"no-store",signal:controller.signal});
          const body=await response.json();if(!response.ok)throw new Error(body.error||`${tf} candles unavailable.`);
          if(!Array.isArray(body.candles))throw new Error(`Invalid ${tf} feed.`);
          // Freeze eligibility at request start: a forming candle cannot become
          // a "confirmed" candle merely because the local clock advanced.
          return {tf,source:body.source,rows:body.candles.filter(b=>b.t+PLAYBOOK_FRAMES[tf]<=cutoff)};
        }));
        delay=values.some(v=>v.source==="twelvedata")?300000:60000;
        const sources=new Set(values.map(v=>v.source));if(sources.size!==1)throw new Error("The four timeframes must use the same market-data source.");
        if(active){setFeed({source:values[0].source,frames:Object.fromEntries(values.map(v=>[v.tf,v.rows])),receivedAt:Date.now()});setError("");setClock(Date.now());}
      }catch(e){if(active){setFeed(null);setError(e.name==="AbortError"?"Market-feed request timed out. No trade until a successful refresh.":e.message||"Cannot load playbook candles.");}}
      finally{clearTimeout(timeout);if(active){setBusy(false);timer=setTimeout(load,delay);}}
    }
    load();return()=>{active=false;clearTimeout(timer);controller?.abort();};
  },[market,symbol,disabled,refresh]);
  const refreshMs=feed?.source==="twelvedata"?300000:60000;
  const report=useMemo(()=>{
    if(disabled)return playbookWait("CSV analysis does not supply the four real timeframes. Select a live instrument.");
    if(error)return playbookWait(error);
    if(!feed)return playbookWait("Loading H4, H1, M15 and M5 candles.");
    if(clock-feed.receivedAt>refreshMs+120000)return playbookWait("Feed refresh is overdue; previous setup is withheld.");
    return buildTradePlaybook(feed.frames,{source:feed.source,now:clock,riskPct:Number(planOpts?.riskPct??1),capital:Number(planOpts?.capital??0)});
  },[feed,error,disabled,clock,refreshMs,planOpts?.riskPct,planOpts?.capital]);
  const price=n=>typeof n==="number"&&Number.isFinite(n)?fmt?fmt(n):n.toLocaleString("en-US",{maximumFractionDigits:5}):"Unavailable";
  const value=row=>row.value==null?"Unavailable":typeof row.value!=="number"?row.value:row.label.includes("Reward / risk")?`${row.value.toFixed(2)} : 1`:row.label.includes("(%)")?`${row.value.toFixed(2)}%`:row.label.includes("account units")?row.value.toLocaleString("en-US",{maximumFractionDigits:2}):price(row.value);
  const approved=!busy&&["BUY SETUP","SELL SETUP"].includes(report.verdict);
  return <section className="panel" aria-label="Five-step trade entry playbook">
    <div className="panel-head"><div><div className="eyebrow">{symbol} · H4 → H1 → M15 → M5</div><div className="ptitle">Trade Entry Guide</div></div><button className="btn" type="button" disabled={busy||disabled} onClick={()=>setRefresh(n=>n+1)}>{busy?"Checking…":"Refresh"}</button></div>
    <div className={styles.body}>
      <div className={styles.summary} aria-live="polite"><strong className={approved?styles.ready:styles.wait}>{busy?"NO TRADE · checking":report.verdict}</strong><span>{report.bias}</span></div>
      <p className={styles.note}>{busy?"Confirmation is withheld while the four timeframes refresh.":report.reason}</p>
      {error&&<p className="err" role="alert">{error}</p>}
      {report.asOf&&<p className={styles.note}>Latest completed M5 close: {new Date(report.asOf).toLocaleString()} · {report.source}</p>}
      <p className={styles.note}>Reward/risk is before broker costs. Costs are not verified; a WATCH reading is not trade approval.</p>
      {report.steps.map((s,i)=><section className={styles.step} key={s.title}>
        <div className={styles.heading}><h3>{s.title}</h3><span className="tag">{busy?"CHECKING":s.status}</span></div>
        <dl className={styles.checks}>{s.checks.map(c=><div key={c.label}><dt><span aria-label={c.passed===true?"Pass":c.passed===null?"Unavailable":"Waiting"}>{c.passed===true?"✓":c.passed===null?"—":"○"}</span>{c.label}</dt><dd>{value(c)}</dd></div>)}</dl>
        {i===0&&<p className={styles.note}>VWAP is volume-weighted from UTC 00:00 on each frame's latest completed day. Missing volume leaves this check unavailable.</p>}
        {i===1&&<details><summary>All identified zones</summary>{report.zones?.length?<dl className={styles.checks}>{report.zones.slice(0,14).map((z,j)=><div key={j}><dt>{z.tf} · {z.type}</dt><dd>{price(z.price)}</dd></div>)}</dl>:<p className={styles.note}>No confirmed zones.</p>}</details>}
      </section>)}
      {!busy&&report.preview&&<div className={styles.preview}><strong>{approved?"Confirmed-rule reference levels":"Unconfirmed level preview"}</strong><dl className={styles.checks}><div><dt>Entry · last M5 close</dt><dd>{price(report.preview.entry)}</dd></div><div><dt>SL · swing + 0.1 ATR buffer</dt><dd>{price(report.preview.stop)}</dd></div><div><dt>TP · next opposing level</dt><dd>{price(report.preview.target)}</dd></div><div><dt>Target source</dt><dd>{report.preview.targetLabel||"Unavailable"}</dd></div></dl></div>}
      <details><summary>Guide rules & important points</summary><p className={styles.note}>This checklist uses fixed rules from your reference image. It refreshes every five minutes for Twelve Data and every minute for other feeds while visible, using completed candles. The key-zone check needs a nearby H1/M15 zone or a swept zone; previous UTC-day levels are displayed only when the full day is present. A rejection wick must be at least as large as the body. The M5 entry trigger must follow the M15 confirming close within 30 minutes.</p><p className={styles.note}>Risk defaults: at least 1:2 reward/risk before costs, risk percentage above zero and at most 2%, and M5 range no greater than 2.5 × ATR. Passing these price-based checks produces WATCH while broker costs remain unverified. Budget uses Trade Plan's capital and risk %. Position size cannot be calculated without the broker's contract specifications.</p><p className={styles.note}>Reference entry is a candle close, not an executable quote. Spread, slippage and commissions are not modelled by this card. This card does not change your existing Trade Plan direction or execute orders or stops.</p></details>
    </div>
  </section>;
}
