// Deterministic explanations of the existing indicator metrics. No AI API or invented levels.
const finite = value => typeof value === "number" && Number.isFinite(value);
export function cardCommentary(title, m = {}, { fmt, timeframe = "selected-timeframe", levels = [] } = {}) {
  const p = value => finite(value) ? fmt(value) : null;
  const rows = [];
  const add = (label, value, detail = "") => { if (value != null && value !== "") rows.push({ label, value, detail }); };
  const level = (label, value, detail) => add(label, p(value), detail);
  const result = (reading, upside, downside, unavailable = false) => ({ reading, levels: rows, upside, downside, unavailable });
  const scenario = (confirmation, invalidation) => ({ confirmation, invalidation });
  const wait = reason => scenario(reason, null);
  const close = `A ${timeframe} candle close`;
  const support = [...levels].filter(x => x.type === "support" && finite(x.price)).sort((a,b)=>b.price-a.price)[0];
  const resistance = [...levels].filter(x => x.type === "resistance" && finite(x.price)).sort((a,b)=>a.price-b.price)[0];
  const high = p(m.lastSwingHigh), low = p(m.lastSwingLow);

  if (title === "Structure") {
    const reading = m.sBias === "up" ? "Confirmed swings favour an uptrend: higher highs and higher lows." : m.sBias === "down" ? "Confirmed swings favour a downtrend: lower highs and lower lows." : "The swings do not establish a clear trend. Watch the boundaries for a confirmed break and retest.";
    const clusters = [...levels].filter(x => finite(x.price) && x.touches > 0);
    for (const row of clusters.sort((a,b) => a.type === b.type ? a.type === "support" ? b.price-a.price : a.price-b.price : a.type === "support" ? -1 : 1)) level(row.type === "support" ? "Support" : "Resistance", row.price, `Swing cluster with ${row.touches} touch(es).`);
    if (!clusters.length) { level("Swing high", m.lastSwingHigh); level("Swing low", m.lastSwingLow); }
    const upper = p(resistance?.price) || high, lower = p(support?.price) || low;
    return result(reading,
      upper ? scenario(`${close} above ${upper}, followed by a retest that holds above it.`, `Price closes back below ${upper}${lower ? ` or breaks ${lower}` : ""}.`) : wait("Waiting for a confirmed upper boundary."),
      lower ? scenario(`${close} below ${lower}, followed by a recovery attempt that fails below it.`, `Price reclaims ${lower}${upper ? ` or breaks above ${upper}` : ""}.`) : wait("Waiting for a confirmed lower boundary."));
  }
  if (title === "Smart money concepts") {
    const s = m.smc || {}, event = s.lastEvent, bull = s.obBelow, bear = s.obAbove;
    const range = zone => finite(zone?.lo) && finite(zone?.hi) ? `${p(zone.lo)} – ${p(zone.hi)}` : null;
    add("Bullish order block", range(bull)); add("Bearish order block", range(bear)); level("Last broken level", event?.level);
    const reading = event ? `Latest structure event: ${event.type} ${event.dir > 0 ? "up" : "down"} through ${p(event.level) || "an unavailable level"}, ${event.bars} bars ago. ${s.trend > 0 ? "The latest SMC trend is bullish." : s.trend < 0 ? "The latest SMC trend is bearish." : "No directional SMC trend is established."}` : "No confirmed BOS or CHoCH is available yet.";
    return result(reading,
      bull && finite(bull.lo) && finite(bull.hi) ? scenario(`A test of the bullish block ${range(bull)}, followed by ${close.toLowerCase()} back above ${p(bull.hi)} and an upward structure break.`, `${close} below the block low ${p(bull.lo)}.`) : wait("Wait for a confirmed bullish order block and an upward structure break."),
      bear && finite(bear.lo) && finite(bear.hi) ? scenario(`A test of the bearish block ${range(bear)}, followed by ${close.toLowerCase()} below ${p(bear.lo)} and a downward structure break.`, `${close} above the block high ${p(bear.hi)}.`) : wait("Wait for a confirmed bearish order block and a downward structure break."));
  }
  if (title === "FVG & Fibonacci") {
    const f = m.fvg || {}, fib = m.fib || {}, below = f.below, above = f.above;
    const gap = g => finite(g?.bot) && finite(g?.top) ? `${p(g.bot)} – ${p(g.top)}` : null;
    add("Bullish FVG", gap(below), "Nearest open gap below price."); add("Bearish FVG", gap(above), "Nearest open gap above price.");
    if (Array.isArray(fib.ote) && fib.ote.length && fib.ote.every(finite)) add("OTE zone", `${p(Math.min(...fib.ote))} – ${p(Math.max(...fib.ote))}`);
    const reading = `${finite(f.open) ? `${f.open} open gap(s). ` : ""}${f.inside ? `Price is inside a ${f.inside.dir > 0 ? "bullish" : "bearish"} FVG. ` : "Price is not marked inside an open FVG. "}${fib.inOTE ? "Price is also inside the Fibonacci OTE zone; that overlap alone does not confirm direction." : "A gap or Fibonacci level alone does not confirm a reversal."}`;
    return result(reading,
      gap(below) ? scenario(`After price tests ${gap(below)}, ${close.toLowerCase()} above ${p(below.top)} followed by a holding retest.`, `${close} below the gap bottom ${p(below.bot)}; the bullish-gap hold has failed.`) : wait("No open bullish FVG below price is available for a gap-based setup."),
      gap(above) ? scenario(`After price tests ${gap(above)}, ${close.toLowerCase()} below ${p(above.bot)} followed by a rejected retest.`, `${close} above the gap top ${p(above.top)}; the bearish-gap rejection has failed.`) : wait("No open bearish FVG above price is available for a gap-based setup."));
  }
  if (title === "Momentum") {
    add("RSI reference", "50", "Momentum midpoint; 70/30 are stretched readings.");
    add("MACD reference", "0", "Histogram midpoint.");
    const reading = finite(m.rsi) && finite(m.macdHist) ? `RSI ${m.rsi.toFixed(1)} is ${m.rsi > 50 ? "above" : m.rsi < 50 ? "below" : "at"} its midpoint. The MACD histogram is ${m.macdHist > 0 ? "positive" : m.macdHist < 0 ? "negative" : "flat"} and ${m.histRising ? "rising" : "not rising"}.${m.rsi > 70 ? " RSI is stretched above 70; continuation still needs confirmation." : m.rsi < 30 ? " RSI is stretched below 30; that alone does not confirm a rebound." : ""}` : "Momentum metrics are not yet available.";
    return result(reading,
      scenario("RSI holds above 50 while the MACD histogram stays positive and strengthens on closed candles.", "RSI falls below 50 or the histogram turns non-positive."),
      scenario("RSI holds below 50 while the MACD histogram stays negative and weakens further on closed candles.", "RSI reclaims 50 or the histogram turns non-negative."));
  }
  if (title === "Liquidity") {
    level("Buy-side pool", m.eqHigh, "Equal highs; possible stop concentration, not a known order book."); level("Sell-side pool", m.eqLow, "Equal lows; possible stop concentration.");
    const sweep = m.sweep;
    if (sweep) level(sweep.side === "high" ? "Swept high" : "Swept low", sweep.p, `${sweep.bars} bars ago.`);
    const reading = sweep ? `Price swept the ${sweep.side === "high" ? "highs" : "lows"} at ${p(sweep.p)} and closed back inside. Follow-through is still needed; a sweep by itself is not a reversal signal.` : "No latest sweep is detected. Equal highs and lows, when present, identify possible liquidity pools.";
    const lower = p(sweep?.side === "low" ? sweep.p : m.eqLow), upper = p(sweep?.side === "high" ? sweep.p : m.eqHigh);
    return result(reading,
      lower ? scenario(`A sweep below ${lower}, then ${close.toLowerCase()} back above it and a retest that holds.`, `Price closes below ${lower} again and fails to reclaim it.`) : wait("Wait for a confirmed sell-side pool or swept low before defining a reclaim."),
      upper ? scenario(`A sweep above ${upper}, then ${close.toLowerCase()} back below it and a retest that rejects.`, `Price closes above ${upper} again and holds there.`) : wait("Wait for a confirmed buy-side pool or swept high before defining a rejection."));
  }
  if (title === "Order flow") {
    const f = m.flow;
    if (!f || m.hasVol === false) return result("Order flow is unavailable because this feed has no usable volume. Buying pressure, delta and divergence cannot be assessed.", wait("Requires a feed with volume."), wait("Requires a feed with volume."), true);
    add("Buy-share midpoint", "50%"); add("Directional thresholds", "58% / 42%", "Rules used by this card, not exchange signals.");
    return result(`Estimated buy share is ${(f.buyShare20*100).toFixed(0)}% over 20 bars; cumulative delta change is ${f.cvdChange20 > 0 ? "positive" : f.cvdChange20 < 0 ? "negative" : "flat"}.${f.divergence ? ` Detected ${f.divergence.type} price/CVD divergence: ${f.divergence.text}.` : " No price/CVD divergence is detected."} Delta is estimated from candles, not actual aggressive trade prints.`,
      scenario("Estimated buy share exceeds 58% and 20-bar cumulative delta change is positive, with price holding its relevant support.", "Buy share drops to 50% or less, cumulative delta change turns non-positive, or support fails."),
      scenario("Estimated buy share is below 42% and 20-bar cumulative delta change is negative, with price rejecting its relevant resistance.", "Buy share reaches 50% or more, cumulative delta change turns non-negative, or resistance is reclaimed."));
  }
  if (title === "Volume & AVWAP") {
    const v = m.vp, aw = m.avwap;
    if ((!v && !aw) || m.hasVol === false) return result(m.hasVol === false ? "Volume profile and AVWAP are unavailable because the feed supplies no usable volume." : "No volume profile or anchored VWAP is currently available.", wait("Requires volume-based levels."), wait("Requires volume-based levels."), true);
    level("Value area high", v?.vah); level("Point of control", v?.poc); level("Value area low", v?.val); level("Anchored VWAP", aw?.value);
    return result(`${v ? `Price is ${v.where === "above" ? "above" : v.where === "below" ? "below" : "inside"} the profile value area. ` : ""}${aw ? `Price is ${m.close > aw.value ? "above" : m.close < aw.value ? "below" : "at"} the selected anchored VWAP.` : "Anchored VWAP is not selected or available."}`,
      finite(v?.vah) ? scenario(`${close} above value-area high ${p(v.vah)} followed by a holding retest${aw ? `, with price above AVWAP ${p(aw.value)}` : ""}.`, `Price closes back inside value below ${p(v.vah)}${aw ? " or loses AVWAP" : ""}.`) : wait("Wait for a value-area high to assess acceptance above value."),
      finite(v?.val) ? scenario(`${close} below value-area low ${p(v.val)} followed by a failed recovery${aw ? `, with price below AVWAP ${p(aw.value)}` : ""}.`, `Price closes back inside value above ${p(v.val)}${aw ? " or reclaims AVWAP" : ""}.`) : wait("Wait for a value-area low to assess acceptance below value."));
  }
  if (title === "Risk") {
    level("ATR 14", m.atr, "Average true range, not a guaranteed maximum move.");
    return result(finite(m.atrPct) ? `ATR is ${m.atrPct.toFixed(2)}% of price. ${finite(m.regime) ? `Current ATR is ${m.regime.toFixed(2)} times its 100-bar median. ` : ""}Check the distance to nearby levels before evaluating a setup; this card does not determine direction.` : "Not enough volatility history to assess risk.",
      wait(`For an upside setup, compare the proposed entry-to-stop distance and room to resistance against ATR${finite(m.distResATR) ? `; resistance is currently ${m.distResATR.toFixed(1)} ATR away` : ""}. Risk is not approved automatically.`),
      wait(`For a downside setup, compare the proposed entry-to-stop distance and room to support against ATR${finite(m.distSupATR) ? `; support is currently ${m.distSupATR.toFixed(1)} ATR away` : ""}. Risk is not approved automatically.`));
  }
  if (title === "AMD · Power of 3") {
    const a = m.amd;
    if (!a) return result("No session AMD reading is available.", wait("Wait for a defined session range."), wait("Wait for a defined session range."), true);
    level("Accumulation high", a.accHi); level("Accumulation low", a.accLo); level("Manipulation extreme", a.manip?.ext);
    return result(`Current detected phase: ${a.phase}.${a.manip ? ` The ${a.manip.side} of the accumulation range was taken.` : " No manipulation sweep has been detected."} Session phases describe the rules' current classification, not a prediction.`,
      p(a.accHi) && p(a.accLo) ? scenario(`A sweep of accumulation lows, then ${close.toLowerCase()} above accumulation high ${p(a.accHi)} and a holding retest.`, `Price closes back inside the range${a.manip?.side === "low" ? ` or breaks the swept low ${p(a.manip.ext)}` : ""}.`) : wait("Wait for a defined accumulation range."),
      p(a.accHi) && p(a.accLo) ? scenario(`A sweep of accumulation highs, then ${close.toLowerCase()} below accumulation low ${p(a.accLo)} and a rejected retest.`, `Price closes back inside the range${a.manip?.side === "high" ? ` or breaks the swept high ${p(a.manip.ext)}` : ""}.`) : wait("Wait for a defined accumulation range."));
  }
  return result("No indicator-specific commentary is configured for this card yet.", wait("No defined confirmation condition."), wait("No defined confirmation condition."), true);
}
