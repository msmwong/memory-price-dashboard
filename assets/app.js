// Theme: saved choice wins; otherwise the inline head script used prefers-color-scheme.
const themeBtn=document.getElementById('theme-toggle');
function applyTheme(t,persist){document.documentElement.dataset.theme=t;if(themeBtn){themeBtn.textContent=t==='light'?'☾ Dark':'☀ Light';themeBtn.setAttribute('aria-pressed',String(t==='light'));themeBtn.setAttribute('aria-label',t==='light'?'Switch to dark mode':'Switch to light mode');}if(persist){try{localStorage.setItem('memory-price-dashboard-theme',t)}catch(e){}}if(window.__redrawCharts)window.__redrawCharts();}
applyTheme(document.documentElement.dataset.theme==='light'?'light':'dark',false);
if(themeBtn)themeBtn.addEventListener('click',()=>applyTheme(document.documentElement.dataset.theme==='light'?'dark':'light',true));
// Follow OS changes only while the user has not made an explicit choice.
if(window.matchMedia){const mq=window.matchMedia('(prefers-color-scheme: light)');const onOs=()=>{let saved=null;try{saved=localStorage.getItem('memory-price-dashboard-theme')}catch(e){}if(saved!=='light'&&saved!=='dark')applyTheme(mq.matches?'light':'dark',false)};if(mq.addEventListener)mq.addEventListener('change',onOs);else if(mq.addListener)mq.addListener(onOs);}
fetch('data/data.json').then(r=>r.json()).then(d=>{
const O=d.observations.map(a=>({cat:a[0],item:a[1],kind:a[2],period:a[3],value:a[4],unit:a[5],chg:a[6],lo:a[7],hi:a[8],basis:a[9],note:a[10],src:a[11],sdate:a[12],url:a[13]}));
document.getElementById('signal').innerHTML=`<div class="big">${d.signal}</div><p>${O.length} observations · snapshot ${d.snapshotDate}</p>`;
document.getElementById('equities').innerHTML=d.equities.map(e=>`<div class="card"><b>${e.symbol}</b> ${e.name}<div class="big">${e.currency} ${e.price.toLocaleString()}</div><span class="${e.changePct>=0?'down':'up'}">${e.changePct.toFixed(2)}%</span> · 52w ${e.week52Low.toLocaleString()}–${e.week52High.toLocaleString()}<br><small>${e.asOf}</small></div>`).join('');
const cats=['All',...new Set(O.map(x=>x.cat))];let cur='All',viewLatest=false;
const KIND_LABEL={spot:'Spot',contract:'Contract',forecast_qoq:'Contract QoQ forecast',retail:'Retail'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Source-date parsing for freshness ("18 Dec 2026", "Dec 2026", "2026").
const MONTHS0={Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
function parseLooseDate(str){
  let m=String(str).match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})/);
  if(m)return Date.UTC(+m[3],MONTHS0[m[2]],+m[1]);
  m=String(str).match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})/);
  if(m)return Date.UTC(+m[2],MONTHS0[m[1]],1);
  m=String(str).match(/^(\d{4})$/); if(m)return Date.UTC(+m[1],0,1);
  return NaN;
}
const snapshotMs=parseLooseDate(d.snapshotDate);
const DAY=864e5;
O.forEach(x=>{x.srcMs=parseLooseDate(x.sdate);
  x.staleDays=Number.isFinite(x.srcMs)&&Number.isFinite(snapshotMs)?Math.round((snapshotMs-x.srcMs)/DAY):null;});
const staleBadge=x=>x.staleDays!=null&&x.staleDays>60
  ?` <span class="badge stale" title="Source dated ${esc(x.sdate)}">stale ${x.staleDays}d</span>`:'';
function fmtObsValue(x){
  if(x.value!=null)return '$'+x.value+' '+esc(x.unit);
  if(x.lo!=null)return x.lo+(x.hi!=null&&x.hi!==x.lo?'–'+x.hi:'')+'% QoQ';
  return '—';
}
function displayRows(){
  let rows=O.filter(x=>cur=='All'||x.cat==cur);
  if(viewLatest){
    const best={};
    rows.forEach(x=>{const k=[x.cat,x.item,x.kind,x.unit].join('|');
      const t=parseLooseDate(x.period);
      if(!best[k]||(Number.isFinite(t)&&t>best[k]._t))best[k]={...x,_t:Number.isFinite(t)?t:-Infinity};});
    rows=Object.values(best);
  }
  // Collapse exact duplicates in display only; data itself is untouched.
  const seen=new Map();
  rows.forEach(x=>{const k=JSON.stringify([x.cat,x.item,x.kind,x.period,x.value,x.unit,x.lo,x.hi]);
    if(seen.has(k))seen.get(k)._dup=(seen.get(k)._dup||1)+1;else seen.set(k,{...x});});
  return[...seen.values()];
}
function render(){
  const rows=displayRows();
  document.getElementById('rows').innerHTML=rows.map(x=>`<tr><td>${esc(x.cat)}</td><td>${esc(x.item)}${x._dup?` <span class="badge">×${x._dup} identical</span>`:''}</td><td>${esc(KIND_LABEL[x.kind]||x.kind)}</td><td>${esc(x.period)}</td><td>${fmtObsValue(x)}</td><td>${x.chg==null?'':(x.chg>0?'+':'')+x.chg+'%'}</td><td>${esc(x.basis)}${staleBadge(x)}</td><td>${esc(x.note)}</td><td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.src)}</a><br>${esc(x.sdate)}</td></tr>`).join('');
  const note=document.getElementById('rows-note');
  if(note)note.textContent=`Showing ${rows.length} row${rows.length===1?'':'s'}`
    +(viewLatest?' (latest per series)':' (all observations, exact duplicates collapsed)')
    +(cur!=='All'?` in ${cur}`:'')+`. ${O.length} observations stored in total.`;
  document.querySelectorAll('#filters button').forEach(b=>b.classList.toggle('active',b.textContent==cur));}
document.getElementById('filters').innerHTML=cats.map(c=>`<button onclick="setCat('${c.replace(/'/g,"\\'")}')">${esc(c)}</button>`).join('');
window.setCat=c=>{cur=c;render()};
const vAll=document.getElementById('view-all'),vLatest=document.getElementById('view-latest');
function setView(latest){viewLatest=latest;
  [[vAll,!latest],[vLatest,latest]].forEach(([b,on])=>{if(b){b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));}});
  render();}
if(vAll)vAll.onclick=()=>setView(false);
if(vLatest)vLatest.onclick=()=>setView(true);
render();
const qc=document.getElementById('quotes-count');if(qc)qc.textContent=O.length;
// series chart
const series=[...new Set(O.filter(x=>x.value!=null).map(x=>x.item+' · '+x.kind))];
const sel=document.getElementById('series');sel.innerHTML=series.map(s=>`<option>${s}</option>`).join('');
sel.value=series.find(s=>s.includes('DDR5 16Gb (2Gx8)')&&s.includes('spot'))||series[0];

// --- Period parsing / short axis labels -------------------------------------
// Raw periods arrive as "27 Nov 2026", "Nov 2026", "2H Oct 2026",
// "week of 7 Dec 2026" or "4Q25". Axis labels use one consistent short
// form: "27 Nov ’26", "Nov ’26", "Q4 ’25".
const MONTHS={Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
const MONTH_NAMES=Object.keys(MONTHS);
function parsePeriod(period){
  let m=String(period).match(/^([1-4])Q(\d{2})$/);
  if(m){const yr=2000+ +m[2],mon=(+m[1]-1)*3;
    return{sort:yr*372+mon*31+1,time:Date.UTC(yr,mon,1),label:`Q${m[1]} ’${m[2]}`};}
  m=String(period).match(/(?:week of |2H )?(\d{1,2})?\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})/);
  if(m){const day=m[1]?+m[1]:(String(period).startsWith('2H')?16:1),mon=MONTHS[m[2]],yr=+m[3];
    return{sort:yr*372+mon*31+day,time:Date.UTC(yr,mon,day),
      label:(m[1]?day+' ':'')+MONTH_NAMES[mon]+' ’'+String(yr).slice(2)};}
  return{sort:0,time:NaN,label:String(period)};
}
const shortLabel=period=>parsePeriod(period).label;

// ================= Phase 1: change-reporting layer =================
// Everything below is computed deterministically from the observations
// already in data.json. No prices are invented or interpolated as data;
// where history is too sparse the UI says "insufficient history".
const pct=(a,b)=>(a/b-1)*100;
const fmtPct=(v,dp=2)=>(v==null||!Number.isFinite(v))?'—':(v>0?'+':'')+v.toFixed(dp)+'%';
const fmtPp=v=>(v==null||!Number.isFinite(v))?'—':(v>0?'+':'')+v.toFixed(2)+' pp';
const dirCls=v=>v>0.005?'up':v<-0.005?'down':'';
const median=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;
  return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const fmtDateMs=t=>{const dt=new Date(t);
  return dt.getUTCDate()+' '+MONTH_NAMES[dt.getUTCMonth()]+' '+dt.getUTCFullYear();};

// Time-stamped priced series keyed by item+kind+unit.
const seriesMap=new Map();
O.filter(x=>x.value!=null).forEach(x=>{
  const pp=parsePeriod(x.period);if(!Number.isFinite(pp.time))return;
  const k=[x.item,x.kind,x.unit].join('|');
  if(!seriesMap.has(k))seriesMap.set(k,{cat:x.cat,item:x.item,kind:x.kind,unit:x.unit,pts:[]});
  seriesMap.get(k).pts.push({...x,time:pp.time});
});
seriesMap.forEach(s=>s.pts.sort((a,b)=>a.time-b.time));
const spotSeries=[...seriesMap.values()].filter(s=>s.kind==='spot');
const latestPt=s=>s.pts[s.pts.length-1];
const prevPt=s=>s.pts.length>1?s.pts[s.pts.length-2]:null;
// Move over a horizon: latest point vs last point on/before
// (latest - horizon). Rejected when that prior point is more than
// horizon+10 days before the latest, so a stale anchor is never
// dressed up as a 7/14/30-day move. Actual dates are always shown.
function horizonMove(s,days){
  const last=latestPt(s),target=last.time-days*DAY;
  let prior=null;
  for(const p of s.pts)if(p.time<=target)prior=p;
  if(!prior||(last.time-prior.time)/DAY>days+10)return null;
  const n=s.pts.filter(p=>p.time>=prior.time&&p.time<=last.time).length;
  return{value:pct(last.value,prior.value),from:prior,to:last,n,
         spanDays:Math.round((last.time-prior.time)/DAY)};
}
const latestMove=s=>{const p=prevPt(s),l=latestPt(s);
  return p?{value:pct(l.value,p.value),from:p,to:l}:null;};
const BENCHMARKS=[
  {label:'DDR5 16Gb spot',match:s=>s.item.startsWith('DDR5 16Gb (')&&s.kind==='spot'},
  {label:'DDR4 16Gb spot',match:s=>s.item.startsWith('DDR4 16Gb (')&&s.kind==='spot'},
  {label:'DDR4 8Gb spot',match:s=>s.item.startsWith('DDR4 8Gb (')&&s.kind==='spot'},
  {label:'512Gb TLC wafer spot',match:s=>s.item==='512Gb TLC wafer'&&s.kind==='spot'},
];
const benchSeries=BENCHMARKS.map(b=>({...b,s:spotSeries.find(b.match)})).filter(b=>b.s);
// Matched spot/contract pairs (same item+unit) for premium math.
function premiumPair(itemPrefix){
  const spot=spotSeries.find(s=>s.item.startsWith(itemPrefix));
  const contract=[...seriesMap.values()].find(s=>s.kind==='contract'&&spot&&s.item===spot.item&&s.unit===spot.unit);
  if(!spot||!contract)return null;
  const ct=latestPt(contract),sNow=latestPt(spot),sPrev=prevPt(spot);
  const now=pct(sNow.value,ct.value);
  const before=sPrev?pct(sPrev.value,ct.value):null;
  return{item:spot.item,unit:spot.unit,spot:sNow,spotPrev:sPrev,contract:ct,
         now,ppChange:before==null?null:now-before};
}
const premiums=['DDR5 16Gb (','DDR4 16Gb (','DDR4 8Gb ('].map(premiumPair).filter(Boolean);

// Forecast vintages grouped by item+quarter (latest wins in display).
const fcGroups=new Map();
O.filter(x=>x.kind==='forecast_qoq').forEach(x=>{
  const k=x.item+'|'+x.period;
  if(!fcGroups.has(k))fcGroups.set(k,[]);
  fcGroups.get(k).push(x);
});
fcGroups.forEach(v=>v.sort((a,b)=>(a.srcMs||0)-(b.srcMs||0)));
const fcMid=x=>x.chg??(x.lo!=null?(x.lo+(x.hi??x.lo))/2:null);
const revisionNotes=O.filter(x=>/cut from|revised|maintained/i.test(x.note||''))
  .sort((a,b)=>(b.srcMs||0)-(a.srcMs||0)).slice(0,4);

// Coverage / freshness aggregates (honest counts, not just stored rows).
const latestPerSeries=[...seriesMap.values()].map(s=>latestPt(s));
const comparableSpot=spotSeries.filter(s=>s.pts.length>1);
const latestObsByKey=new Map();
O.forEach(x=>{const k=[x.cat,x.item,x.kind,x.unit].join('|');
  if(!latestObsByKey.has(k)||(x.srcMs||0)>(latestObsByKey.get(k).srcMs||0))latestObsByKey.set(k,x);});
const staleLatest=[...latestObsByKey.values()].filter(x=>x.staleDays!=null&&x.staleDays>60);
const freshLatest=latestPerSeries.filter(x=>x.staleDays!=null&&x.staleDays<=30);
const recentObs=O.filter(x=>x.staleDays!=null&&x.staleDays<=7);

// ---- 1. Since-last-refresh diff strip + copy summary ----
const summaryLines=[];
(function renderDiff(){
  const el=document.getElementById('diff');if(!el)return;
  const benchHtml=benchSeries.map(b=>{
    const m=latestMove(b.s),h7=horizonMove(b.s,7),l=latestPt(b.s);
    summaryLines.push(`${b.label}: $${l.value} (${l.period}), ${m?fmtPct(m.value)+' vs '+m.from.period:'no prior quote'}`
      +(h7?`, 7D ${fmtPct(h7.value)} (${h7.from.period} → ${h7.to.period})`:''));
    return `<div class="diff-row"><span class="diff-label">${esc(b.label)}</span>`
      +`<span><b>$${l.value}</b> <small>${esc(l.period)}</small> · `
      +(m?`<span class="${dirCls(m.value)}">${fmtPct(m.value)}</span> <small>vs ${esc(m.from.period)}</small>`:'no prior quote')
      +(h7?` · 7D <span class="${dirCls(h7.value)}">${fmtPct(h7.value)}</span>`:' · 7D —')
      +`</span></div>`;
  }).join('');
  const premHtml=premiums.map(p=>{
    summaryLines.push(`${p.item} spot premium ${fmtPct(p.now,1)} (spot $${p.spot.value} ${p.spot.period} vs contract $${p.contract.value} ${p.contract.period}; ${fmtPp(p.ppChange)} since previous spot quote, contract held)`);
    return `<div class="diff-row"><span class="diff-label">Premium · ${esc(p.item.replace(/ \(.*$/,''))}</span>`
      +`<span><span class="${dirCls(p.now)}"><b>${fmtPct(p.now,1)}</b></span> `
      +`<small>spot ${esc(p.spot.period)} vs contract ${esc(p.contract.period)}</small> · ${fmtPp(p.ppChange)} <small>since prev spot</small></span></div>`;
  }).join('');
  const revHtml=revisionNotes.length?revisionNotes.map(x=>{
    summaryLines.push(`Forecast: ${x.item} ${x.period} ${fmtObsValue(x)} — ${x.note} (${x.src}, ${x.sdate})`);
    return `<div class="diff-row"><span class="diff-label">Forecast revision</span><span>${esc(x.item)} ${esc(x.period)} <b>${fmtObsValue(x)}</b> — ${esc(x.note)} <small>(${esc(x.sdate)})</small></span></div>`;
  }).join(''):'<div class="diff-row"><span class="diff-label">Forecast revisions</span><span>None recorded in this snapshot</span></div>';
  summaryLines.push(`${recentObs.length} observations source-dated within 7 days of snapshot; ${staleLatest.length} latest-per-series items stale (>60d source age)${staleLatest.length?': '+staleLatest.map(x=>x.item).join(', '):''}.`);
  const churnHtml=`<div class="diff-row"><span class="diff-label">New / stale</span><span>`
    +`${recentObs.length} observations source-dated within 7 days · `
    +`${staleLatest.length} latest series stale (&gt;60d)`
    +(staleLatest.length?`: ${staleLatest.map(x=>esc(x.item)+' ('+x.staleDays+'d)').join(', ')}`:'')
    +`</span></div>`;
  el.innerHTML=`<div class="diff-card"><h3>Benchmarks</h3>${benchHtml}</div>`
    +`<div class="diff-card"><h3>Spot premium</h3>${premHtml||'<p>No matched pairs</p>'}</div>`
    +`<div class="diff-card"><h3>Forecasts &amp; churn</h3>${revHtml}${churnHtml}</div>`;
  const btn=document.getElementById('copy-summary'),status=document.getElementById('copy-status');
  if(btn)btn.onclick=async()=>{
    const text=`Memory Price Dashboard — ${d.snapshotDate}\nSignal: ${d.signal}\n`+summaryLines.join('\n');
    try{await navigator.clipboard.writeText(text);
      if(status)status.textContent='Summary copied.';}
    catch(e){const ta=document.createElement('textarea');ta.value=text;document.body.appendChild(ta);
      ta.select();try{document.execCommand('copy');if(status)status.textContent='Summary copied.';}
      catch(_){if(status)status.textContent='Copy failed — select the diff text manually.';}
      ta.remove();}
  };
})();

// ---- 2. Fixed-basket cards with sparklines ----
(function renderBasket(){
  const el=document.getElementById('basket');if(!el)return;
  const method=document.getElementById('basket-method');
  if(method)method.textContent='Each card is one fixed benchmark series (no re-weighting as items come and go). '
    +'Horizon move = latest point vs last point on/before latest − horizon; rejected if that anchor is >horizon+10 days old. '
    +'Actual date range, span and point count are shown; sparse series say “insufficient history”.';
  el.innerHTML=benchSeries.map(b=>{
    const s=b.s,l=latestPt(s);
    const pts=s.pts.slice(-14);
    const vals=pts.map(p=>p.value),mn=Math.min(...vals),mx=Math.max(...vals),rg=(mx-mn)||1;
    const W=220,H=44;
    const line=pts.map((p,i)=>`${(i/(pts.length-1||1)*W).toFixed(1)},${(H-4-(p.value-mn)/rg*(H-8)).toFixed(1)}`).join(' ');
    const horizons=[7,14,30].map(days=>{
      const h=horizonMove(s,days);
      return `<div class="basket-h"><span>${days}D</span>`
        +(h?`<b class="${dirCls(h.value)}">${fmtPct(h.value)}</b><small>${esc(h.from.period)} → ${esc(h.to.period)} · ${h.spanDays}d span · n=${h.n}</small>`
           :`<b>—</b><small>insufficient history</small>`)
        +`</div>`;
    }).join('');
    return `<div class="card basket-card"><div class="basket-head"><b>${esc(b.label)}</b>`
      +`<span class="basket-price">$${l.value}</span></div>`
      +`<small>${esc(s.item)} · ${esc(s.unit)} · latest ${esc(l.period)} · ${s.pts.length} points</small>`
      +`<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sparkline of last ${pts.length} points for ${esc(b.label)}" preserveAspectRatio="none"><polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`
      +`<div class="basket-horizons">${horizons}</div></div>`;
  }).join('');
})();

// ---- 3. Breadth bar + category × horizon heatmap ----
const breadthMoves=comparableSpot.map(s=>({s,m:latestMove(s)})).filter(x=>x.m);
(function renderBreadth(){
  const el=document.getElementById('breadth');if(!el)return;
  const up=breadthMoves.filter(x=>x.m.value>0.005).length;
  const down=breadthMoves.filter(x=>x.m.value<-0.005).length;
  const flat=breadthMoves.length-up-down;
  const excluded=spotSeries.length-breadthMoves.length;
  const total=spotSeries.length||1;
  const seg=(n,cls,label)=>n?`<span class="breadth-seg ${cls}" style="width:${(n/total*100).toFixed(1)}%" title="${label}: ${n}"></span>`:'';
  el.innerHTML=`<p><b>Spot breadth, latest vs previous comparable quote:</b> `
    +`${breadthMoves.length} compared · ${up} up / ${flat} flat / ${down} down · ${excluded} excluded (single-point series, no prior quote)</p>`
    +`<div class="breadth-bar" role="img" aria-label="Breadth: ${down} down, ${flat} flat, ${up} up, ${excluded} excluded of ${total} spot series">`
    +seg(down,'seg-down','Down')+seg(flat,'seg-flat','Flat')+seg(up,'seg-up','Up')+seg(excluded,'seg-excluded','Excluded')
    +`</div><p class="chart-note"><span class="legend-dot seg-down"></span>Down ${down} · <span class="legend-dot seg-flat"></span>Flat ${flat} · <span class="legend-dot seg-up"></span>Up ${up} · <span class="legend-dot seg-excluded"></span>Excluded ${excluded}</p>`;
  const heat=document.getElementById('heatmap');if(!heat)return;
  const horizons=[['Latest',s=>latestMove(s)?.value],['7D',s=>horizonMove(s,7)?.value],['30D',s=>horizonMove(s,30)?.value]];
  const cell=v=>v==null?'<td class="heat-na">—</td>'
    :`<td class="heat ${v>0.005?'heat-up':v<-0.005?'heat-down':''}">${fmtPct(v,1)}</td>`;
  const rowsHtml=cats.slice(1).map(cat=>{
    const inCat=spotSeries.filter(s=>s.cat===cat);
    const cells=horizons.map(([,fn])=>cell(median(inCat.map(fn).filter(v=>v!=null)))).join('');
    // QoQ: median latest-vintage forecast midpoint for quarters >= snapshot quarter-ish (4Q26 onward by period sort)
    const qoqVals=[...fcGroups.entries()]
      .filter(([k,v])=>v[v.length-1].cat===cat&&parsePeriod(v[v.length-1].period).sort>=parsePeriod('4Q26').sort)
      .map(([,v])=>fcMid(v[v.length-1])).filter(v=>v!=null);
    return `<tr><td><button type="button" class="heat-cat" data-cat="${esc(cat)}">${esc(cat)}</button></td>${cells}${cell(median(qoqVals))}<td>${inCat.length} spot series</td></tr>`;
  }).join('');
  heat.innerHTML=`<table class="heat-table"><thead><tr><th>Category</th><th>Latest</th><th>7D</th><th>30D</th><th>QoQ fcst</th><th>Coverage</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
  heat.querySelectorAll('.heat-cat').forEach(b=>b.onclick=()=>{setCat(b.dataset.cat);activateTab('quotes');});
})();

// ---- 4. Spot-momentum drivers ----
(function renderDrivers(){
  const el=document.getElementById('drivers');if(!el)return;
  const moves=breadthMoves.map(x=>({item:x.s.item,cat:x.s.cat,value:x.m.value,from:x.m.from.period,to:x.m.to.period}))
    .sort((a,b)=>a.value-b.value);
  if(!moves.length){el.innerHTML='<p>No comparable spot series.</p>';return;}
  const vals=moves.map(m=>m.value);
  const biggest=[...moves].sort((a,b)=>Math.abs(b.value)-Math.abs(a.value))[0];
  const loo=vals.filter(v=>v!==biggest.value);
  el.innerHTML=`<p>Latest-move momentum across ${moves.length} comparable spot series: `
    +`median <b class="${dirCls(median(vals))}">${fmtPct(median(vals))}</b> · mean <b class="${dirCls(mean(vals))}">${fmtPct(mean(vals))}</b>. `
    +`Leave-one-out (excluding largest mover, ${esc(biggest.item)} ${fmtPct(biggest.value)}): `
    +`median ${fmtPct(median(loo))} · mean ${fmtPct(mean(loo))}.</p>`
    +`<ol class="drivers-list">`+moves.map(m=>
      `<li><span class="${dirCls(m.value)}"><b>${fmtPct(m.value)}</b></span> ${esc(m.item)} <small>${esc(m.cat)} · ${esc(m.from)} → ${esc(m.to)}</small></li>`).join('')
    +`</ol><p class="chart-note">Moves use each series’ own previous quote, so spans differ by series — dates shown per row. `
    +(Math.abs(mean(vals)-mean(loo))>1?'Mean is sensitive to the largest mover; median is the steadier headline.':'Median and mean agree closely; no single series dominates.')
    +`</p>`;
})();

// ---- 5. Relative-price panel ----
(function renderRelative(){
  const el=document.getElementById('relative');if(!el)return;
  const cards=[];
  premiums.forEach(p=>{
    cards.push(`<div class="card"><b>Premium · ${esc(p.item.replace(/ \(.*$/,''))}</b>`
      +`<div class="big ${dirCls(p.now)}">${fmtPct(p.now,1)}</div>`
      +`Spot $${p.spot.value} (${esc(p.spot.period)}) vs contract $${p.contract.value} (${esc(p.contract.period)})`
      +`<br>${fmtPp(p.ppChange)} since previous spot quote (contract held at latest published level)</div>`);
  });
  const perGb=(prefix,kind,gb)=>{const s=[...seriesMap.values()].find(x=>x.item.startsWith(prefix)&&x.kind===kind);
    if(!s)return null;const l=latestPt(s);return{usdGb:l.value/gb,period:l.period,value:l.value};};
  const d5=perGb('DDR5 16Gb (','spot',2),d4=perGb('DDR4 16Gb (','spot',2),d48=perGb('DDR4 8Gb (','spot',1);
  if(d5&&d4)cards.push(`<div class="card"><b>DDR5 vs DDR4 spot, $/GB</b>`
    +`<div class="big ${dirCls(pct(d5.usdGb,d4.usdGb))}">${fmtPct(pct(d5.usdGb,d4.usdGb),1)}</div>`
    +`DDR5 16Gb $${d5.usdGb.toFixed(2)}/GB (${esc(d5.period)}) vs DDR4 16Gb $${d4.usdGb.toFixed(2)}/GB (${esc(d4.period)})`
    +(d48?`<br>DDR4 8Gb $${d48.usdGb.toFixed(2)}/GB (${esc(d48.period)})`:'')
    +`<br><small>Chip price ÷ capacity (16Gb = 2GB, 8Gb = 1GB).</small></div>`);
  const hbmRows=O.filter(x=>x.cat==='HBM'&&x.unit==='USD/GB'&&x.value!=null)
    .sort((a,b)=>(b.srcMs||0)-(a.srcMs||0));
  const d5c=perGb('DDR5 16Gb (','contract',2);
  if(hbmRows.length&&d5c){
    const h=hbmRows[0];
    cards.push(`<div class="card"><b>HBM vs conventional DRAM, $/GB</b>`
      +`<div class="big">${fmtPct(pct(h.value,d5c.usdGb),0)}</div>`
      +`${esc(h.item)} $${h.value}/GB (${esc(h.period)}, ${esc(h.basis)}) vs DDR5 contract $${d5c.usdGb.toFixed(2)}/GB (${esc(d5c.period)})`
      +`<br><small>Estimate vs published contract, different dates — indicative only, not like-for-like.</small></div>`);
  }
  el.innerHTML=cards.join('')||'<p>No relative-price pairs in this snapshot.</p>';
})();

// ---- 6. Freshness, methodology, CSV, forecast revisions ----
(function renderFreshness(){
  const el=document.getElementById('freshness');if(!el)return;
  const rowsHtml=cats.slice(1).map(cat=>{
    const inCat=O.filter(x=>x.cat===cat);
    const latestSrc=inCat.filter(x=>Number.isFinite(x.srcMs)).sort((a,b)=>b.srcMs-a.srcMs)[0];
    const seriesInCat=[...seriesMap.values()].filter(s=>s.cat===cat);
    const staleInCat=[...latestObsByKey.values()].filter(x=>x.cat===cat&&x.staleDays>60).length;
    return `<tr><td>${esc(cat)}</td><td>${inCat.length}</td><td>${seriesInCat.length}</td>`
      +`<td>${latestSrc?esc(latestSrc.sdate):'—'}</td>`
      +`<td>${staleInCat?`<span class="badge stale">${staleInCat} stale</span>`:'—'}</td></tr>`;
  }).join('');
  el.innerHTML=`<p><b>${O.length}</b> observations stored · <b>${seriesMap.size}</b> priced series · `
    +`<b>${comparableSpot.length}</b> spot series with a prior comparable quote · `
    +`<b>${freshLatest.length}</b> latest series source-dated within 30 days · `
    +`<b>${staleLatest.length}</b> stale (&gt;60 days). Snapshot ${esc(d.snapshotDate)}. `
    +`Next refresh: Muse daily ~09:31 HKT, this GitHub page syncs daily late morning HKT.</p>`
    +`<div class="tablewrap"><table class="heat-table"><thead><tr><th>Category</th><th>Observations</th><th>Priced series</th><th>Latest source date</th><th>Stale latest</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
  const sig=document.getElementById('signal');
  if(sig)sig.innerHTML+=`<p>${comparableSpot.length} comparable spot series · ${freshLatest.length} fresh latest series · ${staleLatest.length} stale latest items (flagged, not dropped)</p>`;
  const meth=document.getElementById('methodology');
  if(meth)meth.innerHTML=`<ul class="method-list">
    <li><b>Sources:</b> every figure carries its source, source date, period and basis (reported / forecast / estimate) in Quotes; nothing is interpolated into the data.</li>
    <li><b>Premium:</b> latest spot ÷ latest contract for the same chip and unit, minus 1. Both dates are shown because contract is monthly and spot is session/weekly. Premium pp change holds the contract leg fixed at its latest published level.</li>
    <li><b>Basket &amp; horizons:</b> fixed benchmark series; horizon move uses the last point on/before latest − horizon and is rejected if that anchor is more than horizon+10 days old. Actual span and n are printed.</li>
    <li><b>Breadth &amp; drivers:</b> latest vs previous comparable quote per spot series; single-point series are excluded and counted. Momentum headline is the median; mean and leave-one-out are shown for concentration checks.</li>
    <li><b>Forecasts:</b> QoQ ranges plot at midpoint; only the latest vintage per item+quarter plots, earlier vintages stay in Forecast revisions and Quotes.</li>
    <li><b>Stale:</b> source date more than 60 days before the snapshot date. Stale rows are flagged, never silently dropped.</li>
    <li><b>Coverage honesty:</b> stored-observation count includes history and old forecasts; comparable/fresh counts above are the usable-now subset.</li>
    <li><b>HBF Watch:</b> milestone timeline curated at sync time (27 Dec 2026) with source links; indicators computed from stored NAND/enterprise-SSD QoQ forecasts and TLC wafer spot rows. The Muse version searches daily for HBF milestones; this static copy updates on sync.</li>
    <li><b>Sync:</b> Muse version refreshes daily ~09:31 HKT; this static GitHub copy syncs daily late morning. Data lives in <code>data/data.json</code>; the UI computes everything above in the browser from that file.</li>
    </ul>`;
  const csvBtn=document.getElementById('csv-export');
  if(csvBtn)csvBtn.onclick=()=>{
    const head=['category','item','kind','period','value','unit','change_pct','range_lo','range_hi','basis','note','source','source_date','url'];
    const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const lines=[head.join(',')].concat(O.map(x=>[x.cat,x.item,x.kind,x.period,x.value,x.unit,x.chg,x.lo,x.hi,x.basis,x.note,x.src,x.sdate,x.url].map(q).join(',')));
    const blob=new Blob([lines.join('\n')],{type:'text/csv'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download='memory-price-observations.csv';a.click();URL.revokeObjectURL(a.href);
  };
  const rev=document.getElementById('revisions');
  if(rev){
    const rowsHtml=[...fcGroups.values()].map(v=>{
      const last=v[v.length-1];
      return{last,n:v.length,sort:parsePeriod(last.period).sort};
    }).sort((a,b)=>b.sort-a.sort||a.last.item.localeCompare(b.last.item))
    .map(({last,n})=>`<tr><td>${esc(last.cat)}</td><td>${esc(last.item)}</td><td>${esc(last.period)}</td>`
      +`<td>${fmtObsValue(last)}</td><td>${esc(last.basis)}${staleBadge(last)}</td>`
      +`<td>${n>1?n+' vintages':'1 vintage'}</td><td>${esc(last.note)}</td>`
      +`<td><a href="${esc(last.url)}" target="_blank" rel="noopener">${esc(last.src)}</a><br>${esc(last.sdate)}</td></tr>`).join('');
    rev.innerHTML=`<table><thead><tr><th>Category</th><th>Item</th><th>Quarter</th><th>Latest vintage</th><th>Basis</th><th>Vintages</th><th>Note</th><th>Source</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
  }
})();


// ---- HBF Watch indicators (computed from stored observations) ----
(function renderHbf(){
  const el=document.getElementById('hbf-indicators');if(!el)return;
  const fmtRange=x=>x==null?'—':((x.lo>0?'+':'')+x.lo+' to '+(x.hi>0?'+':'')+x.hi+'% QoQ');
  const mid=x=>x==null||x.lo==null?null:(x.lo+x.hi)/2;
  const fmtMid=x=>{const m=mid(x);return m==null?'':`midpoint ${m>0?'+':''}${m.toFixed(1)}%`;};
  function latestForecasts(item,n){
    const rows=O.filter(x=>x.item===item&&x.kind==='forecast_qoq');
    const byPeriod=new Map();
    rows.forEach(x=>byPeriod.set(x.period,x)); // last stored vintage per quarter wins
    return [...byPeriod.values()].sort((a,b)=>parsePeriod(b.period).sort-parsePeriod(a.period).sort).slice(0,n);
  }
  const cards=[];
  // Headline = current quarter at snapshot date; next quarter shown beneath.
  const nandAll=latestForecasts('NAND flash contract',8);
  const nandCur=nandAll.find(x=>parsePeriod(x.period).time<=snapshotMs)||nandAll[0];
  const nandNext=nandAll.filter(x=>parsePeriod(x.period).time>snapshotMs).pop();
  const nand=nandCur?[nandCur]:[];
  if(nandCur){
    const latest=nandCur;
    cards.push(`<div class="card"><h3>NAND contract QoQ</h3><div class="hbf-ind-value">${fmtRange(latest)}</div>`
      +`<p>${esc(latest.period)} forecast · ${fmtMid(latest)}${staleBadge(latest)}<br><small>${esc(latest.note)} — <a href="${esc(latest.url)}" target="_blank" rel="noopener">${esc(latest.src)}</a>, ${esc(latest.sdate)}</small></p>`
      +(nandNext?`<p>Next quarter ${esc(nandNext.period)}: ${fmtRange(nandNext)} (${fmtMid(nandNext)})</p>`:'')+`</div>`);
  } else cards.push('<div class="card"><h3>NAND contract QoQ</h3><p>No NAND contract QoQ forecast in this snapshot.</p></div>');
  const essd=latestForecasts('Enterprise SSD contract',1)[0];
  if(essd){
    cards.push(`<div class="card"><h3>Enterprise SSD contract QoQ</h3><div class="hbf-ind-value">${fmtRange(essd)}</div>`
      +`<p>${esc(essd.period)} forecast · ${fmtMid(essd)}${staleBadge(essd)}<br><small>${esc(essd.note)} — <a href="${esc(essd.url)}" target="_blank" rel="noopener">${esc(essd.src)}</a>, ${esc(essd.sdate)}</small></p></div>`);
  } else cards.push('<div class="card"><h3>Enterprise SSD contract QoQ</h3><p>No enterprise SSD QoQ forecast in this snapshot.</p></div>');
  const tlc=O.filter(x=>x.item==='512Gb TLC wafer'&&x.kind==='spot'&&x.value!=null)
    .map(x=>({...x,_t:parseLooseDate(x.period)})).filter(x=>Number.isFinite(x._t))
    .sort((a,b)=>b._t-a._t);
  const tlcDedup=[];const seenT=new Set();
  tlc.forEach(x=>{const k=x._t+'|'+x.value;if(!seenT.has(k)){seenT.add(k);tlcDedup.push(x);}});
  if(tlcDedup.length){
    const [latest,prior]=tlcDedup;
    const chg=prior?((latest.value/prior.value-1)*100):null;
    cards.push(`<div class="card"><h3>512Gb TLC wafer spot</h3><div class="hbf-ind-value">$${latest.value}</div>`
      +`<p>${esc(latest.period)} · ${esc(latest.unit)}${staleBadge(latest)}`
      +(prior?`<br>${chg>0?'+':''}${chg.toFixed(1)}% vs $${prior.value} on ${esc(prior.period)}`:'')
      +`<br><small>${esc(latest.note)} — <a href="${esc(latest.url)}" target="_blank" rel="noopener">${esc(latest.src)}</a>, ${esc(latest.sdate)}</small></p></div>`);
  } else cards.push('<div class="card"><h3>512Gb TLC wafer spot</h3><p>No TLC wafer spot series in this snapshot.</p></div>');
  el.innerHTML=cards.join('');
  const teaser=document.getElementById('hbf-teaser');
  if(teaser&&nand.length&&essd&&tlcDedup.length){
    teaser.innerHTML+=`<p><b>Indicators:</b> NAND ${esc(nand[0].period)} ${fmtRange(nand[0])} (${fmtMid(nand[0])}) · Enterprise SSD ${esc(essd.period)} ${fmtRange(essd)} · 512Gb TLC wafer $${tlcDedup[0].value} (${esc(tlcDedup[0].period)}).</p>`;
  }
})();

// ---- Tabs (charts redraw when their panel becomes visible) ----
function activateTab(name){
  document.querySelectorAll('.tabs [data-tab]').forEach(b=>{
    const on=b.dataset.tab===name;b.classList.toggle('active',on);
    b.setAttribute('aria-selected',String(on));});
  document.querySelectorAll('.tab-panel').forEach(p=>{p.hidden=p.dataset.panel!==name;});
  if(window.__redrawCharts)requestAnimationFrame(window.__redrawCharts);
}
document.querySelectorAll('.tabs [data-tab]').forEach(b=>b.onclick=()=>activateTab(b.dataset.tab));
const openHbf=document.getElementById('open-hbf');if(openHbf)openHbf.onclick=()=>activateTab('hbf');

// Pick at most `max` evenly spaced tick indices, always including the
// first and last point, and never repeating the same label twice in a row.
function tickIndices(labels,max){
  const n=labels.length;if(n<=max)return labels.map((_,i)=>i);
  const idx=[];for(let k=0;k<max;k++)idx.push(Math.round(k*(n-1)/(max-1)));
  return [...new Set(idx)].filter((i,k,a)=>k===0||labels[i]!==labels[a[k-1]]);
}
// Clean calendar ticks for a time domain: month starts, stepped so labels
// never crowd (1Y -> every 2 months desktop, every 3 on phones).
function timeTicks(start,end,plotW,narrow){
  const spanMonths=(end-start)/(30.44*864e5);
  const maxTicks=Math.max(2,Math.floor(plotW/(narrow?58:76)));
  const steps=[1,2,3,4,6,12,24,36,60];
  const step=steps.find(st=>spanMonths/st<=maxTicks)||60;
  const d=new Date(start);
  let cur=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);
  if(cur<start)cur=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);
  const ticks=[];
  while(cur<=end){const cd=new Date(cur);
    ticks.push({time:cur,label:MONTH_NAMES[cd.getUTCMonth()]+' ’'+String(cd.getUTCFullYear()).slice(2)});
    cur=Date.UTC(cd.getUTCFullYear(),cd.getUTCMonth()+step,1);}
  return ticks;
}
function fmtVal(v){const a=Math.abs(v);
  if(a>=1000)return (v/1000).toFixed(a>=10000?0:1).replace(/\.0$/,'')+'k';
  return String(Math.round(v*10)/10);}

// Responsive canvas: backing store matches the rendered CSS size (x DPR),
// so axis text stays ~12px on mobile instead of shrinking with a fixed
// 1000px-wide bitmap.
function fitCanvas(cv){
  const dpr=window.devicePixelRatio||1;
  const w=cv.clientWidth||cv.parentElement.clientWidth||320;
  const h=cv.clientHeight||320;
  cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);
  const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);
  return{c,w,h};
}

// pts: [{label, value, group?}] — with group set, points sharing a group
// share one x position (slight jitter) and no line connects different
// series, which is how the QoQ forecasts (many items per quarter) plot.
function line(cv,pts,label,grouped,domain){
  const{c,w,h}=fitCanvas(cv);c.clearRect(0,0,w,h);if(!pts.length&&!domain)return;
  const cs=getComputedStyle(document.documentElement);
  const col=n=>cs.getPropertyValue(n).trim();
  const narrow=w<560;
  const mL=46,mR=14,mT=32,mB=narrow?52:38; // extra bottom room for rotated labels
  const plotW=w-mL-mR,plotH=h-mT-mB;
  let vals=pts.map(p=>p.value),mn=vals.length?Math.min(...vals):0,mx=vals.length?Math.max(...vals):1;
  if(mn>0)mn=0; if(mx===mn)mx=mn+1;
  const pad=(mx-mn)*0.08;mx+=pad;if(mn<0)mn-=pad;
  const y=v=>mT+plotH-(v-mn)/(mx-mn)*plotH;

  // x positions
  let groups=null,xOf;
  if(grouped){
    groups=[...new Set(pts.map(p=>p.group))];
    const step=plotW/Math.max(1,groups.length);
    const seen={};
    xOf=p=>{const gi=groups.indexOf(p.group);
      const total=pts.filter(q=>q.group===p.group).length;
      const k=seen[p.group]=(seen[p.group]||0)+1;
      const spread=Math.min(step*0.62,total*13);
      return mL+step*(gi+0.5)+(total>1?(k-1)/(total-1)-0.5:0)*spread;};
  }else if(domain){ // true time scale: blank stretches = no sourced data
    xOf=p=>mL+(p.time-domain[0])/(domain[1]-domain[0])*plotW;
  }else{
    xOf=(p,i)=>pts.length===1?mL+plotW/2:mL+i*plotW/(pts.length-1);
  }
  const xs=pts.map((p,i)=>xOf(p,i));

  c.font='12px system-ui,sans-serif';
  // Horizontal gridlines + y-axis labels (4 lines is enough)
  c.lineWidth=1;c.textAlign='right';c.textBaseline='middle';
  for(let g=0;g<=4;g++){const v=mn+(mx-mn)*g/4,gy=y(v);
    c.strokeStyle=col('--chart-grid')||'#2b364d';
    c.beginPath();c.moveTo(mL,gy);c.lineTo(w-mR,gy);c.stroke();
    c.fillStyle=col('--chart-text')||'#e8edf5';c.fillText(fmtVal(v),mL-7,gy);}
  // Zero line, if in range, slightly stronger
  if(mn<0&&mx>0){c.strokeStyle=col('--chart-text')||'#e8edf5';c.globalAlpha=.45;
    c.beginPath();c.moveTo(mL,y(0));c.lineTo(w-mR,y(0));c.stroke();c.globalAlpha=1;}

  // X-axis ticks: only as many as fit without crowding
  const calTicks=(!grouped&&domain)?timeTicks(domain[0],domain[1],plotW,narrow):null;
  const tickLabels=calTicks?calTicks.map(t=>t.label):(grouped?groups:pts.map(p=>p.label));
  const maxTicks=Math.max(2,Math.min(7,Math.floor(plotW/(narrow?64:92))));
  const ticks=calTicks?calTicks.map((_,i)=>i):tickIndices(tickLabels,maxTicks);
  const tickX=i=>calTicks?mL+(calTicks[i].time-domain[0])/(domain[1]-domain[0])*plotW
                :grouped?mL+plotW/groups.length*(i+0.5)
                         :(pts.length===1?mL+plotW/2:mL+i*plotW/(pts.length-1));
  c.strokeStyle=col('--chart-grid')||'#2b364d';
  ticks.forEach(i=>{const tx=tickX(i); // faint vertical guide per shown tick
    c.beginPath();c.moveTo(tx,mT);c.lineTo(tx,mT+plotH);c.stroke();});
  c.fillStyle=col('--chart-text')||'#e8edf5';c.textBaseline='top';
  ticks.forEach(i=>{const tx=tickX(i),t=tickLabels[i];
    if(narrow){ // rotate so short dates never collide on phones
      c.save();c.translate(tx,h-mB+8);c.rotate(-Math.PI/6);
      c.textAlign='center';c.fillText(t,0,0);c.restore();
    }else{
      c.textAlign=i===0?'left':(i===tickLabels.length-1?'right':'center');
      c.fillText(t,tx,h-mB+8);}});

  // Data
  c.strokeStyle=col('--chart-line')||'#8ec5ff';c.fillStyle=col('--chart-line')||'#8ec5ff';
  if(!grouped&&pts.length>1){c.lineWidth=2.5;c.lineJoin='round';c.beginPath();
    pts.forEach((p,i)=>i?c.lineTo(xs[i],y(p.value)):c.moveTo(xs[i],y(p.value)));c.stroke();}
  pts.forEach((p,i)=>{c.beginPath();c.arc(xs[i],y(p.value),grouped?3.5:3,0,7);c.fill();});
  // Value label only on the latest point (the rest is on the y-axis)
  if(!pts.length){c.fillStyle=col('--chart-text')||'#e8edf5';c.textAlign='center';
    c.textBaseline='middle';c.fillText('No sourced data in this range',mL+plotW/2,mT+plotH/2);}
  if(!grouped&&pts.length){const i=pts.length-1;c.fillStyle=col('--chart-text')||'#e8edf5';
    c.textAlign='right';c.textBaseline='bottom';
    c.fillText(fmtVal(pts[i].value),Math.min(xs[i]+4,w-mR),y(pts[i].value)-7);}
  // Title, truncated to fit
  c.fillStyle=col('--chart-text')||'#e8edf5';c.textAlign='left';c.textBaseline='alphabetic';
  c.font='600 13px system-ui,sans-serif';
  let title=label;while(title.length>4&&c.measureText(title).width>plotW)title=title.slice(0,-2);
  c.fillText(title+(title!==label?'…':''),mL,20);
}

// Spot vs contract on ONE chart per chip: same USD axis, two lines,
// gap shaded, latest premium labelled in the card header/legend.
function interpAt(pts,t){
  if(t<=pts[0].time)return pts[0].value;
  if(t>=pts[pts.length-1].time)return pts[pts.length-1].value;
  for(let i=1;i<pts.length;i++)if(t<=pts[i].time){
    const a=pts[i-1],b=pts[i];return a.value+(b.value-a.value)*(t-a.time)/(b.time-a.time);}
  return pts[pts.length-1].value;
}
function dualLine(cv,spot,contract,unit){
  const{c,w,h}=fitCanvas(cv);c.clearRect(0,0,w,h);
  const cs=getComputedStyle(document.documentElement),col=n=>cs.getPropertyValue(n).trim();
  const narrow=w<560,mL=48,mR=16,mT=18,mB=narrow?52:38,plotW=w-mL-mR,plotH=h-mT-mB;
  const all=[...spot,...contract];
  const t0=Math.min(...all.map(p=>p.time)),t1=Math.max(...all.map(p=>p.time));
  const vals=all.map(p=>p.value);let mn=Math.min(...vals),mx=Math.max(...vals);
  const padY=Math.max((mx-mn)*.12,1);mn=Math.max(0,mn-padY);mx+=padY;
  const x=t=>mL+(t-t0)/Math.max(1,t1-t0)*plotW, y=v=>mT+plotH-(v-mn)/(mx-mn)*plotH;
  c.font='12px system-ui,sans-serif';c.lineWidth=1;
  for(let g=0;g<=4;g++){const v=mn+(mx-mn)*g/4,gy=y(v);
    c.strokeStyle=col('--chart-grid');c.beginPath();c.moveTo(mL,gy);c.lineTo(w-mR,gy);c.stroke();
    c.fillStyle=col('--chart-text');c.textAlign='right';c.textBaseline='middle';
    c.fillText('$'+fmtVal(v),mL-7,gy);}
  const ticks=timeTicks(t0,t1,plotW,narrow);
  c.strokeStyle=col('--chart-grid');
  ticks.forEach(t=>{c.beginPath();c.moveTo(x(t.time),mT);c.lineTo(x(t.time),mT+plotH);c.stroke();});
  c.fillStyle=col('--chart-text');c.textBaseline='top';
  ticks.forEach((t,i)=>{const tx=x(t.time);
    if(narrow){c.save();c.translate(tx,h-mB+8);c.rotate(-Math.PI/6);c.textAlign='center';c.fillText(t.label,0,0);c.restore();}
    else{c.textAlign=i===0?'left':i===ticks.length-1?'right':'center';c.fillText(t.label,tx,h-mB+8);}});
  // Shade premium gap over the overlap of the two series (linear between
  // published points; no points are invented in the table/data).
  const o0=Math.max(spot[0].time,contract[0].time),o1=Math.min(spot[spot.length-1].time,contract[contract.length-1].time);
  if(o1>o0){const ts=[...new Set([o0,o1,...all.map(p=>p.time).filter(t=>t>o0&&t<o1)])].sort((a,b)=>a-b);
    c.fillStyle=col('--premium-fill');c.beginPath();
    ts.forEach((t,i)=>i?c.lineTo(x(t),y(interpAt(spot,t))):c.moveTo(x(t),y(interpAt(spot,t))));
    [...ts].reverse().forEach(t=>c.lineTo(x(t),y(interpAt(contract,t))));
    c.closePath();c.fill();}
  const drawSeries=(pts,color)=>{c.strokeStyle=color;c.fillStyle=color;c.lineWidth=2.5;c.lineJoin='round';
    c.beginPath();pts.forEach((p,i)=>i?c.lineTo(x(p.time),y(p.value)):c.moveTo(x(p.time),y(p.value)));c.stroke();
    pts.forEach(p=>{c.beginPath();c.arc(x(p.time),y(p.value),3,0,7);c.fill();});
    const last=pts[pts.length-1];c.fillStyle=col('--chart-text');c.textAlign='right';c.textBaseline='bottom';
    c.fillText('$'+fmtVal(last.value),Math.min(x(last.time)+4,w-mR),y(last.value)-7);};
  drawSeries(contract,col('--contract-line'));
  drawSeries(spot,col('--chart-line'));
  c.fillStyle=col('--chart-text');c.textAlign='left';c.textBaseline='alphabetic';
  c.fillText(unit,mL,13);
}
const spreadPairs=(()=>{
  const by={};
  O.filter(x=>x.value!=null&&(x.kind=='spot'||x.kind=='contract')).forEach(x=>{
    const k=x.item+'|'+x.unit;by[k]=by[k]||{item:x.item,unit:x.unit,spot:[],contract:[]};
    const pp=parsePeriod(x.period);
    if(Number.isFinite(pp.time))by[k][x.kind].push({...x,time:pp.time});});
  return Object.values(by).filter(v=>v.spot.length&&v.contract.length)
    .map(v=>{v.spot.sort((a,b)=>a.time-b.time);v.contract.sort((a,b)=>a.time-b.time);return v;})
    .sort((a,b)=>a.item.localeCompare(b.item));
})();
document.getElementById('spreads').innerHTML=spreadPairs.map((v,i)=>{
  const s=v.spot[v.spot.length-1],ct=v.contract[v.contract.length-1];
  const p=(s.value/ct.value-1)*100;
  return `<div class="spread-card"><div class="spread-head"><b>${v.item}</b><div class="spread-premium ${p>=0?'up':'down'}">${p>=0?'+':''}${p.toFixed(1)}%</div></div>`
   +`<div class="spread-legend"><span><i class="swatch"></i>Spot $${s.value} (${s.period})</span>`
   +`<span><i class="swatch contract"></i>Contract $${ct.value} (${ct.period})</span>`
   +`<span><i class="swatch premium"></i>Premium gap</span></div>`
   +`<canvas id="spread-${i}" role="img" aria-label="Spot and contract prices for ${v.item} on the same USD axis, latest premium ${p.toFixed(1)} percent"></canvas></div>`;
}).join('')||'No matched pairs';
function drawSpreads(){spreadPairs.forEach((v,i)=>{
  const cv=document.getElementById('spread-'+i);if(cv)dualLine(cv,v.spot,v.contract,v.unit);});}

let chartRange='1Y'; // default: show a full year, even if data starts later
const snapshotTime=parsePeriod(d.snapshotDate).time;
const allTimes=O.map(x=>parsePeriod(x.period).time).filter(Number.isFinite);
const dataEnd=Number.isFinite(snapshotTime)?snapshotTime:Math.max(...allTimes);
function rangeDomain(allPts){
  if(chartRange==='All'){
    if(!allPts.length)return[dataEnd-365*864e5,dataEnd];
    const lo=Math.min(...allPts.map(p=>p.time)),hi=Math.max(...allPts.map(p=>p.time));
    const pad=Math.max((hi-lo)*0.04,7*864e5);return[lo-pad,hi+pad];}
  const months={'3M':3,'6M':6,'1Y':12}[chartRange];
  const e=new Date(dataEnd);
  return[Date.UTC(e.getUTCFullYear(),e.getUTCMonth()-months,e.getUTCDate()),dataEnd];
}
function draw(){let [item,kind]=sel.value.split(' · ');
  const allPts=O.filter(x=>x.item==item&&x.kind==kind&&x.value!=null)
    .map(x=>{const pp=parsePeriod(x.period);
      return{label:pp.label,value:x.value,sort:pp.sort,time:pp.time};})
    .filter(p=>Number.isFinite(p.time)).sort((a,b)=>a.time-b.time);
  const domain=rangeDomain(allPts);
  const pts=allPts.filter(p=>p.time>=domain[0]&&p.time<=domain[1]);
  line(document.getElementById('chart'),pts,sel.value+' · '+chartRange,false,domain);
  const note=document.getElementById('chart-range-note');
  if(note){const f=t=>{const dt=new Date(t);
      return MONTH_NAMES[dt.getUTCMonth()]+' '+dt.getUTCFullYear();};
    note.textContent='Showing '+(chartRange==='All'?'all sourced data':chartRange==='1Y'?'1 year':chartRange)
      +' ('+f(domain[0])+' – '+f(domain[1])+'), '+pts.length+' of '+allPts.length
      +' points. Blank stretches mean no sourced data for that period — not a price of zero.';}}
sel.onchange=draw;
document.querySelectorAll('.range-toggle button').forEach(b=>{
  b.onclick=()=>{chartRange=b.dataset.range;
    document.querySelectorAll('.range-toggle button').forEach(x=>{
      const on=x===b;x.classList.toggle('active',on);
      x.setAttribute('aria-pressed',String(on));});
    draw();};});
// QoQ: one x slot per quarter; each dot is one item's forecast for that
// quarter (see table for which), instead of a line zig-zagging between
// unrelated items with a long label under every point.
const qLatest={};O.filter(x=>x.kind=='forecast_qoq').forEach(x=>{const k=x.item+'|'+x.period;
  if(!qLatest[k]||(x.srcMs||0)>(qLatest[k].srcMs||0))qLatest[k]=x;});
let q=Object.values(qLatest)
  .map(x=>({label:shortLabel(x.period),group:shortLabel(x.period),
            value:x.chg??((x.lo+(x.hi??x.lo))/2),sort:parsePeriod(x.period).sort}))
  .sort((a,b)=>a.sort-b.sort);
window.__redrawCharts=()=>{drawSpreads();draw();line(document.getElementById('qoq'),q,'Contract QoQ % (range midpoint)',true);};
window.__redrawCharts();
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);
  resizeTimer=setTimeout(window.__redrawCharts,120);});
});
