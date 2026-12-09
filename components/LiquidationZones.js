"use client";
import { useEffect, useState } from "react";
import { contractForChart } from "@/lib/liquidation-model.mjs";
import styles from "./LiquidationZones.module.css";

export default function LiquidationZones({chartSymbol,disabled=false}) {
  const contract=disabled?null:contractForChart(chartSymbol);
  return <LiquidationCard key={contract||"unavailable"} contract={contract} chartSymbol={chartSymbol} />;
}
function LiquidationCard({contract,chartSymbol}) {
  const [window,setWindow]=useState("3D"),[tier,setTier]=useState("all"),[state,setState]=useState({data:null,error:"",busy:true}),[clock,setClock]=useState(Date.now());
  useEffect(()=>{const id=setInterval(()=>setClock(Date.now()),15000);return()=>clearInterval(id);},[]);
  useEffect(()=>{
    if(!contract){setState({data:null,error:"Select a BTC or XAU market chart. Screenshot and CSV views do not supply the required exchange data.",busy:false});return;}
    let active=true,timer,controller;
    async function load() {
      if(document.hidden){timer=setTimeout(load,300000);return;}
      controller=new AbortController();setState(s=>({...s,busy:true,error:""}));
      const timeout=setTimeout(()=>controller.abort(),55000);
      try {
        const response=await fetch(`/api/liquidation-zones?${new URLSearchParams({symbol:contract,window,tier})}`,{cache:"no-store",signal:controller.signal});
        const data=await response.json();
        if(!response.ok)throw new Error(data.error||"Exchange data unavailable.");
        if(data.symbol!==contract||data.window!==window||data.tier!==tier||!Number.isFinite(data.receivedAt))throw new Error("The returned data does not match this chart.");
        if(active){setState({data,error:"",busy:false});setClock(Date.now());}
      } catch(e) {if(active)setState({data:null,error:e.name==="AbortError"?"Exchange request timed out. Levels withheld.":e.message,busy:false});}
      finally{clearTimeout(timeout);if(active)timer=setTimeout(load,300000);}
    }
    setState({data:null,error:"",busy:true});load();
    return()=>{active=false;clearTimeout(timer);controller?.abort();};
  },[contract,window,tier]);
  const stale=state.data&&clock-state.data.receivedAt>420000;
  const d=!state.busy&&!stale&&state.data?.window===window&&state.data?.tier===tier?state.data:null;
  const n=x=>Number.isFinite(x)?x.toLocaleString("en-US",{maximumFractionDigits:2}):"Unavailable";
  const zone=z=>z?<><strong>{n(z.low)} – {n(z.high)}</strong><small>{z.distancePct.toFixed(2)}% · Model strength {n(z.strength)}</small></>:<span>No qualifying open zone</span>;
  return <section className="panel card" aria-label="Estimated Liquidation Zones">
    <div className="card-top"><h3>Estimated Liquidation Zones</h3><span className="hint">Model</span></div>
    <p className="hint">{contract?`Binance ${contract} perpetual · chart: ${chartSymbol}`:"BTC / XAU"}</p>
    {contract==="XAUUSDT"&&<p className="hint">Gold perpetual reference; separate from your spot XAUUSD feed. Prices may differ.</p>}
    <div className={styles.controls}>
      <label>History <select value={window} onChange={e=>setWindow(e.target.value)}><option value="3D">3D · 5m</option><option value="7D">7D · 5m</option><option value="30D">30D · 15m</option></select></label>
      <label>Open-level filter <select value={tier} onChange={e=>setTier(e.target.value)}><option value="all">All</option><option value="top50">Top 50% by size</option><option value="top20">Top 20% by size</option></select></label>
    </div>
    {state.busy&&contract&&<p role="status">Loading exchange candles and open interest…</p>}
    {state.error&&<p className="err" role="alert">{state.error}</p>}
    {stale&&<p className="err">Feed refresh overdue. Previous levels withheld.</p>}
    {d&&<>
      <dl className={styles.values}>
        <div><dt>Perpetual last price</dt><dd>{n(d.price)}</dd></div>
        <div><dt>Nearest short zone above</dt><dd>{zone(d.nearestShort)}</dd></div>
        <div><dt>Nearest long zone below</dt><dd>{zone(d.nearestLong)}</dd></div>
        <div><dt>Model CLLD · {d.unit}</dt><dd>{n(d.clld)}<small>1h change: {n(d.change1h)}</small></dd></div>
        <div><dt>Near-field short strength share · 0–3%</dt><dd>{d.nearShortShare==null?"Unavailable":`${(d.nearShortShare*100).toFixed(1)}%`}</dd></div>
        <div><dt>Open / shown levels</dt><dd>{d.openCount} / {d.shownCount}</dd></div>
      </dl>
      <details><summary>Key levels · within 2%</summary><div className={styles.scroll}><table><thead><tr><th>Side</th><th>Price</th><th>Leverage</th><th>Strength</th></tr></thead><tbody>{d.keyLevels.map((x,i)=><tr key={i}><td>{x.side}</td><td>{n(x.price)}</td><td>{x.leverage}×</td><td>{n(x.strength)}</td></tr>)}</tbody></table>{!d.keyLevels.length&&<p>No qualifying levels in this range.</p>}</div></details>
      <details><summary>Strength by distance / leverage</summary><div className={styles.scroll}><table><thead><tr><th>Band / tier</th><th>Long below</th><th>Short above</th></tr></thead><tbody>{[...d.bands,...d.tiers.map(x=>({...x,label:`${x.name} · ${x.leverage}×`}))].map(x=><tr key={x.label}><td>{x.label}</td><td>{n(x.long)}</td><td>{n(x.short)}</td></tr>)}</tbody></table></div></details>
      <p className="hint">Last price: {new Date(d.tickerTime).toLocaleString()} · OI: {new Date(d.oiAsOf).toLocaleString()} · automatic refresh: 5 min.</p>
      {d.skipped>0&&<p className="hint">{d.skipped} intervals missing aligned OI: no new positions inferred in those intervals. Estimates may be incomplete.</p>}
    </>}
    <details><summary>Model assumptions</summary><p className="hint">Independent estimates, not CoinGlass values or observed trader positions. Positive OI changes are allocated using taker-buy volume share; this is a heuristic, not a measured long/short opening split. OI uses base-contract units, not changing USD notional. Entry is the completed candle close. 100×, 50× and 25× leverage each receive one-third of inferred size. Maintenance margin is assumed zero; fees, cross margin and added collateral are not modelled.</p><p className="hint">Levels are removed after a later candle crosses them. Strength normalizes the largest currently open level to 100. Bin width is 0.06% of current price. Adjacent occupied bins merge, with a 1% of largest-zone cutoff and a ±10% price range. The card selects the nearest of the three strongest zones on each side. Strength is a relative model score, not a probability or cash amount.</p><p className="hint">Model CLLD starts at zero at the selected history boundary and accumulates weighted new-long minus new-short size, including subsequently swept levels. Filters do not change CLLD. It is not the remaining open-level imbalance. Turn arrows are omitted until the recent-swing threshold is precisely defined. No substitute or demo data is used.</p></details>
  </section>;
}
