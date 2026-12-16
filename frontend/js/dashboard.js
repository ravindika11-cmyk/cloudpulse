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
 document.querySelector('h1').textContent=i?pages[i]:'Service overview';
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
function plot(){
 const box=$('chart');
 if(!rows.length){box.textContent=error?'History unavailable':'Waiting for measurements';return}
 const w=Math.max(210,box.clientWidth),h=box.clientHeight-28;
 const max=Math.max(50,Math.ceil(Math.max(...rows.flatMap(r=>r.checks.map(c=>c.ok?c.ms:0)))/50)*50);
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
 names.forEach((_,j)=>{
  svg+=curve(rows.map((r,i)=>r.checks[j].ok?[x(i),h-(h-8)*r.checks[j].ms/max]:null),h,['var(--plot)','var(--teal)','var(--blue)','#ee973c'][j],'area'+j);
 });
 box.innerHTML=svg+'</svg><div id="tip" hidden></div>';
 box.onpointermove=e=>{
  const offset=e.clientX-box.getBoundingClientRect().left;
  const r=rows[Math.min(rows.length-1,Math.max(0,Math.round((offset-56)*(rows.length-1)/(w-79))))];
  if(!r)return;
  const tip=$('tip');
  tip.textContent=[clock(r.t),...r.checks.map((c,j)=>names[j]+' · '+(c.ok?c.ms+' ms':'Failed'))].join('\n');
  tip.hidden=false;
  tip.style.left=Math.max(0,Math.min(offset+10,w-tip.offsetWidth))+'px';
 };
 box.onpointerleave=()=>{if($('tip'))$('tip').hidden=true};
}
function stats(){
 const all=rows.flatMap(r=>r.checks), good=all.filter(c=>c.ok);
 const values=[rows.at(-1)?.checks.filter(c=>c.ok).length+' / '+names.length,
  (100*good.length/all.length).toFixed(1)+'%',
  good.length?Math.round(good.reduce((s,c)=>s+c.ms,0)/good.length)+' ms':'—'];
 $('cards').innerHTML=['Monitors online','Availability','Avg. response time'].map((label,i)=>{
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
function render(){
 const empty=emptyView(),pending=owned.some(s=>s.state==='Pending');
 $('empty').hidden=!empty||![0,3].includes(page);
 $('middle').hidden=page===1||page===4||(empty&&page!==2);
 $('table').hidden=empty;
 $('emptyTitle').textContent=!owned.length?'Your dashboard is ready':pending?'Verification pending':'Monitoring paused';
 $('emptyBody').textContent=!owned.length?'Add a website you control to track its availability and response time.':pending?'Verify your website in Monitors to start collecting results.':'Resume a monitor to start checking again.';
 $('first').textContent=owned.length?'Manage monitors':'Add your first monitor';
 const last=rows.at(-1),stale=last&&Date.now()/1000-last.t>660;
 $('mode').textContent=demo?'Demo data':error?'Unavailable':stale?'Checks overdue':token?'My dashboard':'AWS';
 $('stamp').textContent=error?'Cannot load history. Try Refresh.':empty?'No active personal monitors':last?'Last checked at '+clock(last.t):'Waiting for the first scheduled check (about 5 minutes).';
 stats();historyList(stale);
 if(!page||page===3)plot();
 $('table').innerHTML='<div class="table labels"><span>Monitor</span><span>Status</span><span>Response time</span><span>Uptime (last 36 checks)</span></div>'+names.map((name,j)=>{
  const c=last?.checks[j];
  const bars='<i title="No sample"></i>'.repeat(36-rows.length)+rows.map(r=>{
   const v=r.checks[j];
   return '<i class="'+(v.ok?'up':'down')+'" title="'+clock(r.t)+' · '+(v.ok?v.ms+' ms':'Failed')+'"></i>';
  }).join('');
  return '<div class="table"><div class="cell">'+icon(j?7:1)+'<b>'+name+'</b><small>'+(sites[j]?.url||(j?'/health':'/'))+'</small></div><span class="tag '+(!c||stale?'':c.ok?'ok':'fail')+'">● '+(error||stale?'Unknown':!c?'Waiting':c.ok?'Online':'Failed')+'</span><b>'+(c?.ok?c.ms+' ms':'—')+'</b><div class="bars">'+bars+'</div></div>';
 }).join('');
}
async function refresh(){
 if(busy||screen)return;
 busy=true;$('refresh').disabled=true;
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
  error=false;
 }catch(e){rows=[];error=true;$('alert').textContent=e.message}
 finally{busy=false;$('refresh').disabled=false}
 document.querySelector('.key').innerHTML=names.map(n=>'<i></i> '+n).join('');
 controls();render();
}
function schedule(){
 clearInterval(timer);
 const seconds=Number($('period').value);
 pref('period',String(seconds));
 if(seconds&&!demo)timer=setInterval(refresh,seconds*1000);
}
$('period').value=pref('period')||'60';
$('period').onchange=schedule;
$('refresh').innerHTML=icon(9)+'Refresh';
$('refresh').onclick=refresh;
window.addEventListener('pageshow',e=>{if(e.persisted&&!demo)location.reload()});
window.addEventListener('resize',()=>{if(!page||page===3)plot()});
boot();
