function validSite(s){
 return typeof s.name==='string'&&/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,27}$/.test(s.name)&&typeof s.url==='string'&&s.url.length<=220&&/^https:\/\/[a-z0-9-]{1,63}\.(github\.io|netlify\.app|vercel\.app|pages\.dev)\/([A-Za-z0-9_-]+\/)*$/.test(s.url);
}
function button(parent,text,action){
 const el=document.createElement('button');el.textContent=text;el.onclick=action;
 parent.append(el);
}
function form(site){
 editing=site?.id||'';
 $('label').value=site?.name||'';
 $('url').value=site?.url||'';
 $('save').textContent=editing?'Save changes':demo?'Save preview':'Add monitor';
 $('manager').hidden=false;
 $('notice').textContent='';
 $('label').focus();
}
$('cancel').onclick=()=>{$('manager').hidden=true;editing=''};
$('add').onclick=()=>form();
function download(s){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([s.token],{type:'text/plain'}));
 a.download='cloudpulse-'+s.token+'.txt';a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
$('signIn').onclick=()=>location.hash='login';
$('register').onclick=()=>location.hash='register';
$('signOut').onclick=()=>{
 $('profile').open=false;
 if(demo){previewUser=false;owned=[];sites=[];$('cancel').onclick();navigate(0);refresh();return}
 clearSession();location.replace(home);
};
$('preferences').onclick=()=>{$('profile').open=false;navigate(4)};
$('myProfile').onclick=async()=>{
 $('profile').open=false;
 $('identity').textContent=demo?'Demo account · demo@example.com':'Loading email…';
 $('counts').textContent=owned.length+' of 2 monitors · '+sites.length+' active';
 $('profileDialog').showModal();
 if(demo)return;
 try{
  const user=await cognito('GetUser',{AccessToken:token});
  $('identity').textContent=user.UserAttributes.find(a=>a.Name==='email')?.Value||'Email unavailable';
 }catch{$('identity').textContent='Unable to load email. Please try signing in again.'}
};
window.addEventListener('click',event=>{
 if(!$('profile').contains(event.target))$('profile').open=false;
});
window.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&$('profile').open){
  $('profile').open=false;$('profile').querySelector('summary').focus();
 }
});
function controls(){
 const signedIn=demo?previewUser:!!token;
 $('auth').hidden=signedIn;
 $('profile').hidden=!signedIn;
 if(!signedIn){
  $('profile').open=false;
  if($('profileDialog').open)$('profileDialog').close();
 }
 $('add').hidden=!signedIn||owned.length>=2;
 $('hint').textContent=demo?'Local preview · Sample data only. Sign in on the AWS site for real monitoring.':
  !token?'Public system checks. Sign in to manage private monitors.':
  sites.length?'Your private checks · Every 5 minutes':'Only your personal monitors appear here.';
 $('sites').replaceChildren();
 owned.forEach(s=>{
  const item=document.createElement('div');item.className='manageRow';
  const title=document.createElement('b');title.textContent=s.name+' · '+s.state;
  const desc=document.createElement('p');desc.textContent=s.url;
  item.append(title,desc);
  const actions=document.createElement('div');actions.className='actions';item.append(actions);
  if(s.state==='Active')return;
  monitorActions(s,actions,desc);
  $('sites').append(item);
 });
}
async function personal(payload){
 const result=await fetch('/me',{method:payload?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:payload?JSON.stringify({...payload,revision}):undefined,cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(result.status===401||result.status===403){clearSession();throw Error('Session expired. Sign in again.')}
 const data=await result.json();
 if(!result.ok)throw Error(typeof data==='string'?data:'Request failed. Refresh and retry.');
 return data;
}
async function mutate(payload){
 if(busy)return;
 busy=true;
 $('alert').textContent='Saving…';
 try{
  if(demo){
   const s=owned.find(x=>x.id===payload.id);
   if(payload.op==='add')owned.push({...payload,id:random(),state:'Active'});
   else if(payload.op==='delete')owned=owned.filter(x=>x!==s);
   else if(payload.op==='edit')Object.assign(s,payload);
   else s.state=payload.op==='pause'?'Paused':'Active';
   pref('cpPreview',JSON.stringify(owned));
  }else await personal(payload);
  $('cancel').onclick();$('alert').textContent='';
 }catch(e){$('alert').textContent=e.message}
 finally{busy=false;await refresh()}
}
$('entry').onsubmit=e=>{
 e.preventDefault();
 const name=$('label').value.trim();
 let url=$('url').value.trim();if(!url.endsWith('/'))url+='/';
 if(!validSite({name,url})){
  $('notice').textContent='Use a short name and an HTTPS directory on GitHub Pages, Vercel, Netlify or Cloudflare Pages.';return;
 }
 if(['dashboard','health endpoint'].includes(name.toLowerCase())||owned.some(s=>s.id!==editing&&(s.url===url||s.name.toLowerCase()===name.toLowerCase()))){
  $('notice').textContent='Use a unique name and URL.';return;
 }
 mutate({op:editing?'edit':'add',id:editing,name,url});
};

function monitorActions(s,actions,desc){
  const run=op=>mutate({op,id:s.id});
  if(s.state==='Pending'){
   desc.textContent+=' — Upload the verification file to this directory, publish it and click Verify. Keep it for future verification.';
   button(actions,'Download verification file',()=>download(s));
   button(actions,'Verify',()=>run('verify'));
  }else{
   const active=s.state==='Active';
   button(actions,active?'Pause':'Resume',()=>run(active?'pause':'resume'));
  }
  button(actions,'Edit',()=>form(s));
  button(actions,'Delete',()=>{if(confirm('Delete '+s.name+' and its saved history? This cannot be undone.'))run('delete')});
}
