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
function line(cv,pts,label){const c=cv.getContext('2d');c.clearRect(0,0,cv.width,cv.height);if(!pts.length)return;{const cs0=getComputedStyle(document.documentElement);c.strokeStyle=cs0.getPropertyValue('--chart-grid').trim()||'#2b364d';c.lineWidth=1;for(let g=0;g<=4;g++){let gy=50+g*(cv.height-100)/4;c.beginPath();c.moveTo(60,gy);c.lineTo(cv.width-40,gy);c.stroke();}}let vals=pts.map(p=>p[1]),mn=Math.min(...vals,0),mx=Math.max(...vals);const cs=getComputedStyle(document.documentElement);c.strokeStyle=cs.getPropertyValue('--chart-line').trim()||'#8ec5ff';c.fillStyle=cs.getPropertyValue('--chart-text').trim()||'#e8edf5';c.font='13px system-ui,sans-serif';c.lineWidth=3;c.beginPath();pts.forEach((p,i)=>{let x=60+i*(cv.width-100)/Math.max(1,pts.length-1),y=cv.height-50-(p[1]-mn)/(mx-mn||1)*(cv.height-100);i?c.lineTo(x,y):c.moveTo(x,y);c.fillText(p[0],x-20,cv.height-20);c.fillText(p[1],x-10,y-8)});c.stroke();c.fillText(label,60,25)}
function draw(){let [item,kind]=sel.value.split(' · ');line(document.getElementById('chart'),O.filter(x=>x.item==item&&x.kind==kind&&x.value!=null).map(x=>[x.period,x.value]),sel.value)}
sel.onchange=draw;
let q=O.filter(x=>x.kind=='forecast_qoq').map(x=>[x.period+' '+x.item.slice(0,18),x.chg??((x.lo+(x.hi??x.lo))/2)]);
window.__redrawCharts=()=>{draw();line(document.getElementById('qoq'),q,'Contract QoQ % (range midpoint)');};window.__redrawCharts();
});
