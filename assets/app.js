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
const cats=['All',...new Set(O.map(x=>x.cat))];let cur='All';
function render(){document.getElementById('rows').innerHTML=O.filter(x=>cur=='All'||x.cat==cur).map(x=>`<tr><td>${x.cat}</td><td>${x.item}</td><td>${x.kind}</td><td>${x.period}</td><td>${x.value==null?(x.lo!=null?x.lo+'–'+(x.hi??'')+' % QoQ':'—'):'$'+x.value+' '+x.unit}</td><td>${x.chg==null?'':x.chg+'%'}</td><td>${x.basis}</td><td>${x.note}</td><td><a href="${x.url}" target="_blank" rel="noopener">${x.src}</a><br>${x.sdate}</td></tr>`).join('');
document.querySelectorAll('#filters button').forEach(b=>b.classList.toggle('active',b.textContent==cur));}
document.getElementById('filters').innerHTML=cats.map(c=>`<button onclick="setCat('${c.replace(/'/g,"\\'")}')">${c}</button>`).join('');
window.setCat=c=>{cur=c;render()};render();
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
let q=O.filter(x=>x.kind=='forecast_qoq')
  .map(x=>({label:shortLabel(x.period),group:shortLabel(x.period),
            value:x.chg??((x.lo+(x.hi??x.lo))/2),sort:parsePeriod(x.period).sort}))
  .sort((a,b)=>a.sort-b.sort);
window.__redrawCharts=()=>{drawSpreads();draw();line(document.getElementById('qoq'),q,'Contract QoQ % (range midpoint)',true);};
window.__redrawCharts();
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);
  resizeTimer=setTimeout(window.__redrawCharts,120);});
});
