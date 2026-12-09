// Independent, hypothetical model. Not CoinGlass data or exchange liquidation instructions.
export const WINDOWS = { "3D": { days: 3, interval: "5m", ms: 300000 }, "7D": { days: 7, interval: "5m", ms: 300000 }, "30D": { days: 30, interval: "15m", ms: 900000 } };
export const TIERS = [{ leverage: 100, name: "High", weight: 1/3 }, { leverage: 50, name: "Mid", weight: 1/3 }, { leverage: 25, name: "Low", weight: 1/3 }];
export function contractForChart(symbol) {
  const s=String(symbol||"").trim().toUpperCase();
  if (["BTCUSD","BTCUSDT","BTCUSDM","BTC/USD"].includes(s)) return "BTCUSDT";
  if (["XAUUSD","XAUUSDM","XAUUSDT","XAU/USD"].includes(s)) return "XAUUSDT";
  return null;
}
const finite=Number.isFinite;
export function makeZones(levels,price,{binPct=0.0006,cutoff=0.01}={}) {
  const width=price*binPct,all=[];
  for(const side of ["long","short"]) {
    const bins=new Map();
    for(const x of levels.filter(x=>x.side===side)) {
      const distance=(x.price-price)/price;
      if(Math.abs(distance)>0.1 || (side==="short"?distance<=0:distance>=0)) continue;
      const key=Math.floor(x.price/width);
      const b=bins.get(key)||{key,low:x.price,high:x.price,strength:0,weighted:0,count:0};
      b.low=Math.min(b.low,x.price);b.high=Math.max(b.high,x.price);b.strength+=x.strength;b.weighted+=x.price*x.strength;b.count++;
      bins.set(key,b);
    }
    let current=null,previous=-Infinity;
    for(const b of [...bins.values()].sort((a,b)=>a.key-b.key)) {
      if(!current||b.key!==previous+1) {current={side,low:b.low,high:b.high,strength:0,weighted:0,count:0};all.push(current);}
      current.low=Math.min(current.low,b.low);current.high=Math.max(current.high,b.high);current.strength+=b.strength;current.weighted+=b.weighted;current.count+=b.count;previous=b.key;
    }
  }
  const max=Math.max(0,...all.map(z=>z.strength));
  return all.filter(z=>z.strength>=max*cutoff).map(({weighted,...z})=>({...z,center:weighted/z.strength,distancePct:(weighted/z.strength-price)/price*100,widthPct:(z.high-z.low)/price*100}));
}
export function buildLiquidationModel({candles,oi,price,ms,now=Date.now(),tier="all"}) {
  if(!finite(price)||price<=0||!finite(ms)||ms<=0||!Array.isArray(candles)||!Array.isArray(oi)) throw new Error("Invalid market input.");
  const bars=[...candles].sort((a,b)=>a.t-b.t),snapshots=new Map();
  for(const row of oi) {
    if(!finite(row.t)||!finite(row.size)||row.size<0||snapshots.has(row.t))throw new Error("Invalid or duplicate open-interest observation.");
    snapshots.set(row.t,row.size);
  }
  for(let i=0;i<bars.length;i++) {
    const b=bars[i];
    if(![b.t,b.o,b.h,b.l,b.c,b.v,b.buy].every(finite)||b.l<=0||b.h<Math.max(b.o,b.c)||b.l>Math.min(b.o,b.c)||b.h<b.l||b.v<0||b.buy<0||b.buy>b.v+1e-8||b.t%ms!==0||b.t>now||i&&b.t-bars[i-1].t!==ms)throw new Error("Invalid candles or a gap in exchange history. Model withheld.");
  }
  if(bars.length<12)throw new Error("Insufficient exchange candle history.");
  const closed=bars.filter(b=>b.t+ms<=now),last=closed.at(-1);
  if(!last||now-last.t-ms>ms+120000)throw new Error("Exchange candle history is stale.");
  if(!oi.length||now-Math.max(...oi.map(x=>x.t))>ms+120000)throw new Error("Open-interest observations are stale.");
  let open=[],clld=0,matched=0,skipped=0,totalCreated=0;
  const history=[];
  for(const b of bars) {
    // Sweep existing levels only. Entries born at this candle's close cannot
    // be swept by a wick that occurred earlier within the same candle.
    open=open.filter(x=>x.side==="long"?b.l>x.price:b.h<x.price);
    if(b.t+ms>now)continue;
    const before=snapshots.get(b.t),after=snapshots.get(b.t+ms);
    if(before==null||after==null) {skipped++;history.push({t:b.t+ms,value:clld});continue;}
    matched++;
    const delta=Math.max(0,after-before);
    if(delta>0&&b.v<=0)throw new Error("Positive OI change has no matching taker volume. Model withheld.");
    const share=b.v>0?b.buy/b.v:0.5;
    const long=delta*share,short=delta*(1-share);
    clld+=long-short;
    for(const item of TIERS)for(const [side,size] of [["long",long*item.weight],["short",short*item.weight]])if(size>0) {
      open.push({side,size,leverage:item.leverage,tier:item.name,created:b.t+ms,price:b.c*(side==="long"?1-1/item.leverage:1+1/item.leverage)});totalCreated++;
    }
    history.push({t:b.t+ms,value:clld});
  }
  if(matched<12||matched/closed.length<0.95)throw new Error("Less than 95% of closed candles have matching OI observations. Model withheld.");
  // Last traded price can show that a level was crossed since the last candle update.
  open=open.filter(x=>x.side==="long"?price>x.price:price<x.price);
  const maximum=Math.max(0,...open.map(x=>x.size));
  open=open.map(x=>({...x,strength:maximum?100*x.size/maximum:0}));
  const count=tier==="top20"?Math.ceil(open.length*.2):tier==="top50"?Math.ceil(open.length*.5):open.length;
  const shown=[...open].sort((a,b)=>b.size-a.size||a.created-b.created).slice(0,count);
  const zones=makeZones(shown,price);
  const top=side=>zones.filter(z=>z.side===side).sort((a,b)=>b.strength-a.strength).slice(0,3);
  const shortZones=top("short"),longZones=top("long");
  const nearest=items=>[...items].sort((a,b)=>Math.abs(a.center-price)-Math.abs(b.center-price))[0]||null;
  const near=side=>shown.filter(x=>x.side===side&&Math.abs(x.price-price)/price<=.03).reduce((s,x)=>s+x.strength,0);
  const above=near("short"),below=near("long");
  const hourTarget=last.t+ms-3600000,old=history.filter(x=>x.t<=hourTarget).at(-1);
  const bands=[[0,1],[1,2],[2,3],[3,5],[5,10]].map(([lo,hi])=>({label:`${lo}–${hi}%`,...Object.fromEntries(["long","short"].map(side=>[side,shown.filter(x=>x.side===side).filter(x=>{const d=Math.abs(x.price-price)/price*100;return d>=lo&&(hi===10?d<=hi:d<hi);}).reduce((s,x)=>s+x.strength,0)]))}));
  const keyLevels=side=>shown.filter(x=>x.side===side&&Math.abs(x.price-price)/price<=.02).sort((a,b)=>b.strength-a.strength).slice(0,5);
  return {price,asOf:last.t+ms,oiAsOf:Math.max(...oi.map(x=>x.t)),clld,change1h:old?clld-old.value:null,nearShortShare:above+below>0?above/(above+below):null,
    nearestShort:nearest(shortZones),nearestLong:nearest(longZones),shortZones,longZones,keyLevels:[...keyLevels("short"),...keyLevels("long")],bands,
    tiers:TIERS.map(t=>({name:t.name,leverage:t.leverage,...Object.fromEntries(["long","short"].map(side=>[side,shown.filter(x=>x.tier===t.name&&x.side===side).reduce((s,x)=>s+x.strength,0)]))})),
    openCount:open.length,shownCount:shown.length,totalCreated,matched,skipped,windowStart:closed[0]?.t,tier};
}
