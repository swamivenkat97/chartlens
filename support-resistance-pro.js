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

export function drawSRPro(ctx, levels, { x, y, left, right, mainHeight, s0, end, fmt, phase, axisWidth = 70 }) {
  if (!levels?.length || right-left<80 || mainHeight<90) return;
  ctx.save();
  ctx.beginPath();ctx.rect(left,0,right-left,mainHeight);ctx.clip();
  const selected=levels.filter(level=>y(level.price)>4 && y(level.price)<mainHeight-4);
  if (phase === "zones") {
    for (const level of selected) {
      const colour=level.type==="resistance"?"#c62828":"#17833c";
      const start=Math.max(left,x(Math.max(level.start,s0)));
      const top=y(level.top),bottom=y(level.bottom),height=Math.max(3,bottom-top);
      ctx.globalAlpha=.18;ctx.fillStyle=colour;ctx.fillRect(start,top,right-start,height);
      ctx.globalAlpha=.8;ctx.strokeStyle=colour;ctx.lineWidth=1;ctx.strokeRect(start,top,right-start,height);
      ctx.globalAlpha=1;
    }
  } else {
    const narrow=right-left<480;
    const labelWidth=Math.min(narrow?180:270,right-left-12);
    const labelHeight=narrow?22:42;
    const labelX=Math.max(left+6,right-labelWidth-8);
    const occupied=[];
    for (const level of selected.sort((a,b)=>y(a.price)-y(b.price))) {
      const resistance=level.type==="resistance",colour=resistance?"#b71c1c":"#087f23",yy=y(level.price);
      ctx.fillStyle=colour;ctx.strokeStyle=colour;ctx.lineWidth=1.5;
      for (const pivot of level.pivots) {
        if (pivot.i<s0 || pivot.i>end) continue;
        const xx=x(pivot.i), tip=resistance?y(pivot.price)-5:y(pivot.price)+5, dir=resistance?-1:1;
        ctx.beginPath();ctx.moveTo(xx,tip+dir*15);ctx.lineTo(xx,tip+dir*5);ctx.stroke();
        ctx.beginPath();ctx.moveTo(xx,tip);ctx.lineTo(xx-5,tip+dir*7);ctx.lineTo(xx+5,tip+dir*7);ctx.closePath();ctx.fill();
      }
      let labelY=Math.max(4,Math.min(mainHeight-labelHeight-4,resistance?yy-labelHeight-16:yy+16));
      for(let attempt=0;attempt<selected.length+2;attempt++) {
        const hit=occupied.find(r=>labelY<r.bottom+4 && labelY+labelHeight>r.top-4);
        if(!hit)break;
        labelY=hit.bottom+5;
      }
      if(labelY+labelHeight>mainHeight-4)continue; // Table below chart still exposes crowded levels.
      occupied.push({top:labelY,bottom:labelY+labelHeight});
      ctx.beginPath();ctx.moveTo(labelX,Math.max(labelY,Math.min(labelY+labelHeight,yy)));ctx.lineTo(labelX-15,yy);ctx.stroke();
      ctx.fillStyle=colour;ctx.fillRect(labelX,labelY,labelWidth,narrow?22:23);
      ctx.font=`600 ${narrow?10:12}px ui-monospace,monospace`;ctx.textAlign="left";ctx.textBaseline="middle";ctx.fillStyle="#ffffff";
      const text=`${narrow?(resistance?"R":"S"):(resistance?"Resistance":"Support")}: ${fmt(level.price)}`;
      ctx.fillText(text,labelX+6,labelY+11,labelWidth-12);
      if(!narrow){ctx.fillStyle=resistance?"#ffe5e5":"#e3f4e5";ctx.fillRect(labelX,labelY+23,labelWidth,19);ctx.fillStyle=colour;ctx.font="11px sans-serif";ctx.fillText(`Swing cluster: ${level.touches} touch${level.touches===1?"":"es"}`,labelX+6,labelY+32,labelWidth-12);}
    }
  }
  ctx.restore();
  if (phase === "labels") {
    ctx.save();
    const used=[];
    for (const level of selected) {
      const yy=y(level.price);
      if(used.some(value=>Math.abs(value-yy)<19))continue;
      used.push(yy);
      ctx.fillStyle=level.type==="resistance"?"#b71c1c":"#087f23";
      ctx.fillRect(right+1,yy-9,axisWidth-2,18);
      ctx.fillStyle="#ffffff";ctx.font="600 10px ui-monospace,monospace";ctx.textAlign="left";ctx.textBaseline="middle";
      ctx.fillText(fmt(level.price),right+4,yy,axisWidth-8);
    }
    ctx.restore();
  }
}

