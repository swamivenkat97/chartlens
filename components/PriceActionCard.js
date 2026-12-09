"use client";

import { useMemo } from "react";
import { analyze } from "@/lib/analysis";
import { TIMEFRAMES } from "@/lib/instruments";

export default function PriceActionCard({ data = [], timeframe = "4H", fmt, source = "" }) {
  const reading = useMemo(() => {
    const duration = TIMEFRAMES[timeframe]?.ms;
    if (!duration) return null;
    const now = Date.now();
    const bars = data.filter(b => b.t + duration <= now);
    if (bars.length < 60) return null;
    const m = analyze(bars, { tf: timeframe, src: source }).m;
    const last = bars.at(-1);
    const body = Math.abs(last.c - last.o);
    const lowerWick = Math.min(last.o, last.c) - last.l;
    const upperWick = last.h - Math.max(last.o, last.c);
    const rejection = body > 0 && last.c > last.o && lowerWick >= 2 * body
      ? "Bullish lower-wick rejection"
      : body > 0 && last.c < last.o && upperWick >= 2 * body
        ? "Bearish upper-wick rejection"
        : "No directional rejection pattern";
    return { m, rejection, stale: now - (last.t + duration) > duration + 120000 };
  }, [data, timeframe, source]);
  const price = value => Number.isFinite(value) ? (fmt ? fmt(value) : value.toLocaleString()) : "Unavailable";
  const m = reading?.m;
  const support = m?.lastSwingLow;
  const resistance = m?.lastSwingHigh;
  const bias = m?.sBias === "up" ? "Bullish" : m?.sBias === "down" ? "Bearish" : "Ranging";
  return (
    <section className="panel card" aria-label="Price Action">
      <div className="card-top"><h3>Price Action</h3><span className="hint">{reading ? bias : "Waiting"}</span></div>
      {!reading ? <p className="hint">Waiting for at least 60 completed {timeframe} candles.</p> : <>
        <p>{m.sBias === "up" ? "Higher highs and higher lows favour an upward trend." : m.sBias === "down" ? "Lower highs and lower lows favour a downward trend." : "Swing structure does not establish a clear direction. Wait for a boundary break and retest."}</p>
        <dl className="kv">
          <dt>Closed-candle price</dt><dd>{price(m.close)}</dd>
          <dt>Support swing</dt><dd>{price(support)}</dd>
          <dt>Resistance swing</dt><dd>{price(resistance)}</dd>
          <dt>Last closed candle</dt><dd>{reading.rejection}</dd>
          <dt>Latest structure break</dt><dd>{m.smc?.lastEvent ? `${m.smc.lastEvent.type} ${m.smc.lastEvent.dir > 0 ? "up" : "down"} at ${price(m.smc.lastEvent.level)}` : "No confirmed break"}</dd>
        </dl>
        <h4>Upside confirmation</h4>
        <p>{Number.isFinite(resistance) ? `Watch for a ${timeframe} close above ${price(resistance)}, then a retest holding above it. Cancel this scenario if price closes back below that level.` : "Wait for a confirmed resistance swing."}</p>
        <h4>Downside confirmation</h4>
        <p>{Number.isFinite(support) ? `Watch for a ${timeframe} close below ${price(support)}, then a recovery attempt that fails below it. Cancel this scenario if price reclaims that level.` : "Wait for a confirmed support swing."}</p>
        <p className="hint">{reading.stale ? "Candles are old or the market is closed. These are historical readings." : "Uses completed candles on the selected timeframe. Confirmation conditions are scenarios to watch, not detected retests or trade instructions."}</p>
      </>}
    </section>
  );
}
