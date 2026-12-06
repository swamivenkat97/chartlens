"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { drawChart } from "@/lib/draw";
import { compact } from "@/lib/format";
import { supportResistancePro } from "@/lib/support-resistance-pro";

export default function Chart({ data, ind, vw, ov, pane, plan, fmt, fmtTime, picking, onPick }) {
  const cv = useRef(null), geom = useRef(null), props = useRef(null);
  const [hover, setHover] = useState(-1);
  const [showSRPro, setShowSRPro] = useState(false);
  const srLevels = useMemo(() => supportResistancePro(data), [data]);
  props.current = { data, ind, vw, ov, pane, plan, fmt, fmtTime, hover, srLevels: showSRPro ? srLevels : [] };

  const redraw = () => { geom.current = drawChart(cv.current, props.current); };
  useEffect(redraw);

  useEffect(() => {
    const ro = new ResizeObserver(() => redraw());
    ro.observe(cv.current);
    const mq = matchMedia("(prefers-color-scheme: dark)"); mq.addEventListener("change", redraw);
    const mo = new MutationObserver(redraw); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { ro.disconnect(); mq.removeEventListener("change", redraw); mo.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const indexAt = (e) => {
    const g = geom.current; if (!g) return -1;
    const r = cv.current.getBoundingClientRect();
    const i = g.s0 + Math.floor((e.clientX - r.left - g.padL) / g.bw);
    return Math.max(g.s0, Math.min(data.length - 1, i));
  };

  const b = hover >= 0 ? data[hover] : null;
  return (
    <>
      <div style={{ padding: "8px 14px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <button type="button" className="chip" aria-pressed={showSRPro} onClick={() => setShowSRPro(value => !value)}>
          Support and Resistance Pro · {showSRPro ? "On" : "Off"}
        </button>
        {showSRPro && <span style={{ fontSize: 12, color: "var(--muted)" }}>Confirmed swing clusters · red resistance / green support</span>}
      </div>
      <div className="readout">
        {b ? (
          <>
            {fmtTime(b.t)}  O <b>{fmt(b.o)}</b>  H <b>{fmt(b.h)}</b>  L <b>{fmt(b.l)}</b>  C <b>{fmt(b.c)}</b>  RSI <b>{ind.r[hover]?.toFixed(1) ?? "—"}</b>
            {ind.hasVol && <>  Vol <b>{compact(b.v)}</b>  Δ <b>{ind.flow.delta[hover] > 0 ? "+" : ""}{compact(ind.flow.delta[hover])}</b></>}
            {vw && vw.v[hover] != null && <>  AVWAP <b>{fmt(vw.v[hover])}</b></>}
          </>
        ) : picking ? "Click a candle to anchor the VWAP" : "Hover the chart to read a candle"}
      </div>
      <div className="chart-box">
        <canvas
          ref={cv}
          style={{ width: "100%", height: "100%", display: "block", cursor: picking ? "copy" : "crosshair", touchAction: "pan-y" }}
          aria-label="Candlestick chart with smart money concepts, fair value gaps, liquidity sweeps, volume profile and an indicator pane"
          onPointerMove={(e) => { const i = indexAt(e); if (i !== hover) setHover(i); }}
          onPointerLeave={() => setHover(-1)}
          onClick={(e) => { if (picking) onPick?.(indexAt(e)); }}
        />
      </div>
      {showSRPro && <details style={{ padding: "8px 14px", fontSize: 12 }}>
        <summary style={{ cursor: "pointer" }}>Support and Resistance Pro levels ({srLevels.length})</summary>
        {srLevels.length ? <table className="lv"><tbody>{srLevels.map((level,index) => <tr key={`${level.type}-${index}`}>
          <td style={{ color: level.type === "resistance" ? "var(--down)" : "var(--up)" }}>{level.type === "resistance" ? "Resistance" : "Support"}</td>
          <td className="p">{fmt(level.price)}</td><td>{level.touches} confirmed swing touch{level.touches === 1 ? "" : "es"}</td>
        </tr>)}</tbody></table> : <p>No confirmed swing clusters available yet.</p>}
        <p className="rule">Based on up to 300 candles. Pivots confirm after three closed candles on the right; the forming candle is excluded from pivot detection. Levels may merge or change as new candles arrive. Zones are estimates, not guaranteed reversals.</p>
      </details>}
    </>
  );
}



