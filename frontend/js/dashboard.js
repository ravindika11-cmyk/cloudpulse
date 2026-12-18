function theme(dark){
 document.documentElement.classList.toggle('dark',dark);
 $('scheme').selectedIndex=dark?1:0;
 $('theme').innerHTML=icon(dark?11:10);
 pref('theme',dark?'dark':'light');
}
theme(pref('theme')==='dark');
$('theme').onclick=()=>theme(!$('scheme').selectedIndex);
$('scheme').onchange=()=>theme($('scheme').selectedIndex===1);
document.querySelector('nav').innerHTML=pages.map((p,i)=>'<button>'+icon(i)+p+'</button>').join('');
function navigate(i){
 page=i;
 document.querySelectorAll('nav button').forEach((b,k)=>{
  b.classList.toggle('active',k===i);
  b.setAttribute('aria-pressed',k===i);
 });
 const heading=i?pages[i]:'Service overview';
 $('pageTitle').textContent=heading;
 document.title='CloudPulse · '+heading;
 $('cards').hidden=i!==0&&i!==3;
 $('middle').hidden=i===1||i===4;
 $('middle').style.gridTemplateColumns=i?'minmax(0,1fr)':'';
 $('analytics').hidden=i===2;
 $('activity').hidden=i===3;
 $('activity').firstElementChild.textContent=i===2?'Incident history':'Recent activity';
 $('monitors').hidden=i!==0&&i!==1;
 $('settings').hidden=i!==4;
 render();
}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>navigate(i));
function samples(){
 return Array.from({length:28},(_,i)=>({t:Math.floor(Date.now()/1000)-(27-i)*300,
 checks:names.map((_,j)=>({ok:i!==20||j!==names.length-1,ms:Math.round(116+8*j+22*Math.sin(i*.83+j*2)+7*Math.cos(i*1.8))}))}));
}
// Draw separate segments when a check fails. Keep the points at measured values.
function curve(points,base,color,id){
 let out='<defs><linearGradient id="'+id+'" x2="0" y2="1"><stop stop-color="'+color+'" stop-opacity=".22"/><stop offset="1" stop-color="'+color+'" stop-opacity=".01"/></linearGradient></defs>';
 let start,prev,d='';
 function finish(){
  if(!prev)return;
  out+='<path d="'+d+'V'+base+'H'+start+'Z" fill="url(#'+id+')"/><path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="2.4" vector-effect="non-scaling-stroke"/>';
  if(start===prev[0])out+='<circle cx="'+start+'" cy="'+prev[1]+'" r="3" fill="'+color+'"/>';
  prev=null;
 }
 for(const point of points){
  if(!point){finish();continue}
  const [x,y]=point;
  if(!prev){start=x;d='M'+x+' '+y}
  else{const mid=(prev[0]+x)/2;d+=' C'+mid+' '+prev[1]+' '+mid+' '+y+' '+x+' '+y}
  prev=point;
 }
 finish();
 return out;
}
const slowMs=1000;
function health(check,stale){
 if(error||stale)return 'Unknown';
 if(!check)return 'Pending';
 return !check.ok?'Down':check.ms>=slowMs?'Slow':'Healthy';
}
function overall(stale){
 if(error||stale)return 'Unknown';
 if(emptyView())return owned.some(s=>s.state==='Pending')?'Pending':owned.length?'Paused':'No sites';
 const checks=rows.at(-1)?.checks;
 if(!checks?.length)return 'Pending';
 if(checks.every(c=>!c.ok))return 'Down';
 if(checks.some(c=>!c.ok))return 'Partial';
 return checks.some(c=>c.ms>=slowMs)?'Slow':'Healthy';
}
function mean(checks){
 const good=checks.filter(c=>c.ok);
 return good.length?good.reduce((sum,c)=>sum+c.ms,0)/good.length:null;
}
$('series').onchange=plot;
function movingAverage(checks){
 // Only plot complete three-check windows. Leave gaps across failures.
 return checks.map((_,i)=>{
  const window=checks.slice(Math.max(0,i-2),i+1);
  return window.length===3&&window.every(c=>c.ok)?mean(window):null;
 });
}
function plot(){
 const box=$('chart'),picker=$('series'),personal=personalView();
 const j=Math.max(0,sites.findIndex(s=>s.id===picker.value));
 const checks=rows.map(r=>r.checks[j]),rolling=movingAverage(checks);
 const labels=personal?(sites.length?[names[j],...(rolling.every(v=>v===null)?[]:['3-check average'])]:[]):names;
 const key=document.querySelector('.key');
 key.replaceChildren();
 labels.forEach(label=>{
  const entry=document.createElement('span');
  const dot=document.createElement('i');
  entry.textContent=label;
  entry.prepend(dot);
  key.append(entry);
 });
 box.onpointermove=null;
 if(!rows.length){box.textContent=error?'History unavailable':'Waiting for measurements';return}
 const w=Math.max(210,box.clientWidth),h=box.clientHeight-28;
 const columns=personal?[j]:names.map((_,i)=>i);
 const max=Math.max(50,Math.ceil(Math.max(...rows.flatMap(r=>columns.map(k=>r.checks[k].ok?r.checks[k].ms:0)))/50)*50);
 const x=i=>rows.length===1?w/2:56+(w-79)*i/(rows.length-1);
 let svg='<svg role="img" aria-label="Response time in milliseconds">';
 for(let i=0;i<=5;i++){
  const y=8+(h-8)*i/5;
  svg+='<path stroke="var(--line)" d="M55 '+y+'H'+(w-20)+'"/><text x="0" y="'+(y+4)+'" font-size="12" fill="var(--dim)">'+Math.round(max*(5-i)/5)+' ms</text>';
 }
 const ticks=Math.min(rows.length,Math.max(2,Math.floor((w-50)/76)));
 for(let i=0;i<ticks;i++){
  const k=Math.round(i*(rows.length-1)/Math.max(1,ticks-1));
  svg+='<text x="'+x(k)+'" y="'+(h+21)+'" font-size="12" text-anchor="middle" fill="var(--dim)">'+clock(rows[k].t)+'</text>';
 }
 columns.forEach((j,index)=>{
  svg+=curve(rows.map((r,i)=>r.checks[j].ok?[x(i),h-(h-8)*r.checks[j].ms/max]:null),h,['var(--plot)','var(--teal)','var(--blue)','#ee973c'][index],'area'+j);
 });
 if(personal&&rolling.some(v=>v!==null)){
  const points=rolling.map((v,i)=>v===null?null:[x(i),h-(h-8)*v/max]);
  svg+=curve(points,h,'var(--teal)','movingAverage');
 }
 box.innerHTML=svg+'</svg><div id="tip" hidden></div>';
 box.onpointermove=e=>{
  const offset=e.clientX-box.getBoundingClientRect().left;
  const r=rows[Math.min(rows.length-1,Math.max(0,Math.round((offset-56)*(rows.length-1)/(w-79))))];
  if(!r)return;
  const tip=$('tip');
  const average=personal?rolling[rows.indexOf(r)]:null;
  tip.textContent=[clock(r.t),...columns.map(k=>names[k]+' · '+(r.checks[k].ok?r.checks[k].ms+' ms':'Failed'))].join('\n');
  if(average!=null)tip.textContent+='\n3-check average · '+Math.round(average)+' ms';
  tip.hidden=false;
  tip.style.left=Math.max(0,Math.min(offset+10,w-tip.offsetWidth))+'px';
 };
 box.onpointerleave=()=>{if($('tip'))$('tip').hidden=true};
}
function stats(stale){
 const status=overall(stale);
 const summary='<article class="stat health '+status.split(' ')[0]+'"><span class="tile">'+icon(7)+'</span><div><b>Website health</b><strong>'+status+'</strong></div></article>';
 const all=rows.flatMap(r=>r.checks), good=all.filter(c=>c.ok);
 const values=[stale?'—':rows.at(-1)?.checks.filter(c=>c.ok).length+' / '+names.length,
  (100*good.length/all.length).toFixed(1)+'%',
  good.length?Math.round(good.reduce((s,c)=>s+c.ms,0)/good.length)+' ms':'—'];
 $('cards').innerHTML=summary+['Monitors online','Availability','Avg. response time'].map((label,i)=>{
  const series=rows.map(r=>{
   const ok=r.checks.filter(c=>c.ok);
   if(i===2)return ok.length?ok.reduce((s,c)=>s+c.ms,0)/ok.length:null;
   return i===0?ok.length:ok.length/r.checks.length*100;
  });
  const max=Math.max(1,...series);
  const pts=series.map((v,k)=>v===null?null:[k*120/Math.max(1,series.length-1),47-v/max*39]);
  const color=['green','purple','blue'][i];
  return '<article class="stat" style="--c:var(--'+color+');--light:var(--'+['mint','tint','sky'][i]+')"><span class="tile">'+icon([1,5,6][i])+'</span><div><b>'+label+'</b><strong>'+(rows.length?values[i]:emptyView()?(i===0?'0 / 0':'N/A'):'—')+'</strong></div><svg class="spark" viewBox="0 0 120 50" preserveAspectRatio="none" aria-hidden="true">'+curve(pts,50,'var(--c)','spark'+i)+'</svg></article>';
 }).join('');
}
function historyList(stale){
 const events=[];
 function add(r,title,failed){
  events.push('<div class="event '+(failed?'fail':'')+'"><span class="tile">'+icon(failed?2:8)+'</span><div><b>'+title+'</b><time>'+clock(r.t)+'</time></div></div>');
 }
 const last=rows.at(-1);
 if(page!==2&&last&&!stale&&last.checks.every(c=>c.ok))add(last,'All monitors online',false);
 for(let k=rows.length-1;k>=0;k--){
  rows[k].checks.forEach((c,j)=>{
   const previous=rows[k-1]?.checks[j];
   if(!c.ok&&previous?.ok!==false)add(rows[k],names[j]+' failed',true);
   if(c.ok&&previous?.ok===false)add(rows[k],names[j]+' recovered',false);
  });
 }
 $('events').innerHTML=events.slice(0,page===2?Infinity:3).join('')||'<p class="row">'+(rows.length?'No incidents in recorded checks.':'No history available.')+'</p>';
}
$('first').onclick=()=>{
 navigate(1);
 if(!owned.length)form();
};
function personalView(){return demo?previewUser:!!token}
function emptyView(){return personalView()&&!error&&!sites.length}
function overdue(){return !!rows.length&&Date.now()/1000-rows.at(-1).t>660}
function updateStamp(){
 const last=rows.at(-1);
 const mins=last?Math.max(0,Math.floor((Date.now()/1000-last.t)/60)):0;
 $('stamp').textContent=error?'History unavailable. Retrying automatically.':emptyView()?'No active personal monitors':
  last?'Last checked '+(mins===0?'just now':mins+' min ago')+' · '+clock(last.t):'Waiting for the first scheduled check (about 5 minutes).';
}
function render(){
 const empty=emptyView(),pending=owned.some(s=>s.state==='Pending');
 $('empty').hidden=!empty||![0,3].includes(page);
 $('middle').hidden=page===1||page===4||(empty&&page!==2);
 $('table').hidden=empty;
 $('emptyTitle').textContent=!owned.length?'Your dashboard is ready':pending?'Verification pending':'Monitoring paused';
 $('emptyBody').textContent=!owned.length?'Add a website you control to track its availability and response time.':pending?'Verify your website in Monitors to start collecting results.':'Resume a monitor to start checking again.';
 $('first').textContent=owned.length?'Manage monitors':'Add your first monitor';
 const last=rows.at(-1),stale=overdue();
 $('mode').textContent=demo?'Demo data':error?'Unavailable':stale?'Checks overdue':token?'My dashboard':'AWS';
 updateStamp();
 stats(stale);historyList(stale);
 const picker=$('series'),selection=picker.value;
 picker.hidden=!personalView()||sites.length<2;
 picker.replaceChildren();
 sites.forEach(s=>{
  const option=document.createElement('option');
  option.value=s.id;option.textContent=s.name;picker.append(option);
 });
 if(sites.some(s=>s.id===selection))picker.value=selection;
 if(!page||page===3)plot();
 $('table').innerHTML='<div class="table labels"><span>Monitor</span><span>Health</span><span>Response time</span><span>Uptime (last 36 checks)</span></div>'+names.map((name,j)=>{
  const c=last?.checks[j],state=health(c,stale);
  const bars='<i title="No sample"></i>'.repeat(36-rows.length)+rows.map(r=>{
   const v=r.checks[j];
   return '<i class="'+(v.ok?'up':'down')+'" title="'+clock(r.t)+' · '+(v.ok?v.ms+' ms':'Failed')+'"></i>';
  }).join('');
  const tone={Healthy:'ok',Slow:'slow',Down:'fail'}[state]||'';
  return '<div class="table"><div class="cell">'+icon(sites[j]||!j?1:7)+'<b>'+name+'</b><small>'+(sites[j]?.url||(j?'/health':'/'))+'</small></div><span class="tag '+tone+'">● '+state+'</span><b>'+(c?.ok&&!stale?c.ms+' ms':'—')+'</b><div class="bars">'+bars+'</div>'+
   (sites[j]?'<div class="actions rowActions" id="actions'+j+'"></div>':'')+'</div>';
 }).join('');
 sites.forEach((site,j)=>monitorActions(site,$('actions'+j)));
}
let historyError='';
async function refresh(){
 if(busy||screen)return;
 busy=true;
 try{
  const data=token?await personal():null;
  if(data){revision=data.revision;owned=data.sites}
  sites=owned.filter(s=>s.state==='Active');
  names=personalView()?sites.map(s=>s.name):['Dashboard','Health endpoint'];
  if(personalView()&&!sites.length)rows=[];
  else if(demo)rows=samples();
  else if(sites.length){
   rows=data.rows.map(r=>({t:r.t,checks:sites.map(s=>r.values[s.id])})).filter(r=>r.checks.every(Boolean));
  }else{
   const result=await fetch('/history',{cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(!result.ok)throw Error('History unavailable.');
   rows=await result.json();
  }
  if(historyError&&$('alert').textContent===historyError)$('alert').textContent='';
  historyError='';error=false;
 }catch(e){
  rows=[];error=true;
  if(!personalView())names=['Dashboard','Health endpoint'];
  historyError=e.message;$('alert').textContent=historyError;
 }
 finally{busy=false}

 controls();render();
}
function schedule(){
 clearInterval(timer);
 const seconds=$('period').value==='300'?300:60;
 $('auto').textContent=demo?'Local preview':'Auto-refresh enabled · Every '+(seconds/60===1?'minute':'5 minutes');
 pref('period',String(seconds));
 if(seconds&&!demo)timer=setInterval(refresh,seconds*1000);
}
$('period').value=pref('period')==='300'?'300':'60';
$('period').onchange=schedule;
if(!demo)setInterval(()=>{
 if(screen)return;
 if(overdue()&&!error&&$('mode').textContent!=='Checks overdue')render();
 else updateStamp();
},30000);
window.addEventListener('pageshow',e=>{if(e.persisted&&!demo)location.reload()});
window.addEventListener('resize',()=>{if(!page||page===3)plot()});
boot();
