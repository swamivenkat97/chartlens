// Confirmed swing clusters from closed candles. Uses price data only; no external API.
export function supportResistancePro(data, { lookback = 300, strength = 3, maxPerSide = 2 } = {}) {
  if (!Array.isArray(data) || data.length < strength * 2 + 3) return [];
  const closedEnd = data.length - 2; // The newest candle may still be forming.
  const start = Math.max(strength, closedEnd - lookback + 1);
  const close = data.at(-1)?.c;
  if (!Number.isFinite(close) || close <= 0) return [];
  const ranges = [];
  for (let i = Math.max(1, closedEnd - 13); i <= closedEnd; i++) {
    const b = data[i], previous = data[i - 1];
    if ([b.h,b.l,previous.c].every(Number.isFinite)) ranges.push(Math.max(b.h-b.l,Math.abs(b.h-previous.c),Math.abs(b.l-previous.c)));
  }
  const averageRange = ranges.length ? ranges.reduce((a,b)=>a+b,0)/ranges.length : close * 0.001;
  const tolerance = Math.max(averageRange * 0.35, close * 0.00005);
  const pivots = [];
  for (let i = start; i + strength <= closedEnd; i++) {
    const b = data[i];
    if (![b?.h,b?.l].every(Number.isFinite)) continue;
    let high = true, low = true;
    for (let j = i-strength; j <= i+strength; j++) {
      if (j === i) continue;
      if (!data[j] || data[j].h >= b.h) high=false;
      if (!data[j] || data[j].l <= b.l) low=false;
    }
    if (high) pivots.push({i,price:b.h,kind:"high"});
    if (low) pivots.push({i,price:b.l,kind:"low"});
  }
  // Sorted prices and a bounded cluster span prevent a chain of distant pivots merging.
  pivots.sort((a,b)=>a.price-b.price);
  const clusters = [];
  for (const pivot of pivots) {
    const previous = clusters.at(-1);
    if (previous && pivot.price-previous.min <= tolerance) previous.pivots.push(pivot);
    else clusters.push({min:pivot.price,pivots:[pivot]});
  }
  const levels = clusters.map(cluster=>{
    const price=cluster.pivots.reduce((sum,p)=>sum+p.price,0)/cluster.pivots.length;
    const type=price>close ? "resistance" : "support";
    // Arrows show original confirmed swing highs for resistance and lows for support.
    const touches=cluster.pivots.filter(p=>p.kind===(type==="resistance"?"high":"low"));
    if (!touches.length || Math.abs(price-close) <= tolerance*0.25) return null;
    const centre=touches.reduce((sum,p)=>sum+p.price,0)/touches.length;
    const half=Math.max(averageRange*0.10,(Math.max(...touches.map(p=>p.price))-Math.min(...touches.map(p=>p.price)))/2);
    return {type,price:centre,top:centre+half,bottom:centre-half,touches:touches.length,pivots:touches.sort((a,b)=>a.i-b.i),start:Math.min(...touches.map(p=>p.i)),last:Math.max(...touches.map(p=>p.i))};
  }).filter(Boolean);
  return [
    ...levels.filter(l=>l.type==="resistance" && l.price>close).sort((a,b)=>a.price-b.price).slice(0,maxPerSide),
    ...levels.filter(l=>l.type==="support" && l.price<close).sort((a,b)=>b.price-a.price).slice(0,maxPerSide)
  ];
}

