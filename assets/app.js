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
// spreads: latest spot vs latest contract same item+unit
const by={};O.filter(x=>x.value!=null&&(x.kind=='spot'||x.kind=='contract')).forEach(x=>{by[x.item+'|'+x.unit]=by[x.item+'|'+x.unit]||{};by[x.item+'|'+x.unit][x.kind]=x});
document.getElementById('spreads').innerHTML=Object.entries(by).filter(([k,v])=>v.spot&&v.contract).map(([k,v])=>{let p=(v.spot.value/v.contract.value-1)*100;return `<div class="card"><b>${v.spot.item}</b><div class="big ${p>=0?'up':'down'}">${p>=0?'+':''}${p.toFixed(1)}%</div>Spot $${v.spot.value} (${v.spot.period})<br>Contract $${v.contract.value} (${v.contract.period})<br><small>${v.spot.unit}</small></div>`}).join('')||'No matched pairs';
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
  if(m)return{sort:(2000+ +m[2])*372+(+m[1]-1)*93,label:`Q${m[1]} ’${m[2]}`};
  m=String(period).match(/(?:week of |2H )?(\d{1,2})?\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})/);
  if(m){const day=m[1]?+m[1]:1,mon=MONTHS[m[2]],yr=+m[3];
    return{sort:yr*372+mon*31+day,label:(m[1]?day+' ':'')+MONTH_NAMES[mon]+' ’'+String(yr).slice(2)};}
  return{sort:0,label:String(period)};
}
const shortLabel=period=>parsePeriod(period).label;

// Pick at most `max` evenly spaced tick indices, always including the
// first and last point, and never repeating the same label twice in a row.
function tickIndices(labels,max){
  const n=labels.length;if(n<=max)return labels.map((_,i)=>i);
  const idx=[];for(let k=0;k<max;k++)idx.push(Math.round(k*(n-1)/(max-1)));
  return [...new Set(idx)].filter((i,k,a)=>k===0||labels[i]!==labels[a[k-1]]);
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
function line(cv,pts,label,grouped){
  const{c,w,h}=fitCanvas(cv);c.clearRect(0,0,w,h);if(!pts.length)return;
  const cs=getComputedStyle(document.documentElement);
  const col=n=>cs.getPropertyValue(n).trim();
  const narrow=w<560;
  const mL=46,mR=14,mT=32,mB=narrow?52:38; // extra bottom room for rotated labels
  const plotW=w-mL-mR,plotH=h-mT-mB;
  let vals=pts.map(p=>p.value),mn=Math.min(...vals),mx=Math.max(...vals);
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
  const tickLabels=grouped?groups:pts.map(p=>p.label);
  const maxTicks=Math.max(2,Math.min(7,Math.floor(plotW/(narrow?64:92))));
  const ticks=tickIndices(tickLabels,maxTicks);
  const tickX=i=>grouped?mL+plotW/groups.length*(i+0.5)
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
  if(!grouped){const i=pts.length-1;c.fillStyle=col('--chart-text')||'#e8edf5';
    c.textAlign='right';c.textBaseline='bottom';
    c.fillText(fmtVal(pts[i].value),Math.min(xs[i]+4,w-mR),y(pts[i].value)-7);}
  // Title, truncated to fit
  c.fillStyle=col('--chart-text')||'#e8edf5';c.textAlign='left';c.textBaseline='alphabetic';
  c.font='600 13px system-ui,sans-serif';
  let title=label;while(title.length>4&&c.measureText(title).width>plotW)title=title.slice(0,-2);
  c.fillText(title+(title!==label?'…':''),mL,20);
}
function draw(){let [item,kind]=sel.value.split(' · ');
  const pts=O.filter(x=>x.item==item&&x.kind==kind&&x.value!=null)
    .map(x=>({label:shortLabel(x.period),value:x.value,sort:parsePeriod(x.period).sort}))
    .sort((a,b)=>a.sort-b.sort);
  line(document.getElementById('chart'),pts,sel.value,false);}
sel.onchange=draw;
// QoQ: one x slot per quarter; each dot is one item's forecast for that
// quarter (see table for which), instead of a line zig-zagging between
// unrelated items with a long label under every point.
let q=O.filter(x=>x.kind=='forecast_qoq')
  .map(x=>({label:shortLabel(x.period),group:shortLabel(x.period),
            value:x.chg??((x.lo+(x.hi??x.lo))/2),sort:parsePeriod(x.period).sort}))
  .sort((a,b)=>a.sort-b.sort);
window.__redrawCharts=()=>{draw();line(document.getElementById('qoq'),q,'Contract QoQ % (range midpoint)',true);};
window.__redrawCharts();
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);
  resizeTimer=setTimeout(window.__redrawCharts,120);});
});
