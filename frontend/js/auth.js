const login='__LOGIN__',client='__CLIENT__',home=location.origin+'/';
let token='',revision='',owned=[],sites=[],editing='',busy=false;
const random=()=>crypto.randomUUID().replaceAll('-','');
const screens={
 login:['Welcome back','Sign in to manage your monitors.','Sign in'],
 register:['Create your account','Start monitoring your own websites.','Create account'],
 verify:['Check your inbox','Enter the code sent to your email address.','Verify email'],
 forgot:['Reset your password','Request a password reset code by email.','Send reset code'],
 reset:['Choose a new password','Enter the reset code and your new password.','Update password']
};
let previewUser=false;
let screen='',sending=false;
function route(){
 const key=location.hash.slice(1);
 screen=!token&&Object.hasOwn(screens,key)?key:'';
 $('account').hidden=!screen;
 document.querySelector('aside').hidden=!!screen;
 document.querySelector('main').hidden=!!screen;
 $('password').value=$('repeat').value=$('pin').value='';
 $('feedback').textContent='';
 if(!screen){if(personalView()&&!sites.length){rows=[];names=[];document.querySelector('.key').replaceChildren()}document.title='CloudPulse · Service overview';navigate(0);return}
 const [title,hint,submit]=screens[screen];
 document.title=title+' · CloudPulse';
 $('title').textContent=title;
 $('intro').textContent=demo?'Local preview · Sample details only. No account or email will be created.':hint;
 $('submitAccess').textContent=demo?'Preview · '+submit:submit;
 const fresh=['register','reset'].includes(screen);
 const secret=fresh||screen==='login',code=['verify','reset'].includes(screen);
 $('passwordRow').hidden=!secret;$('password').required=secret;
 $('password').type='password';$('reveal').textContent='Show';
 $('password').autocomplete=fresh?'new-password':'current-password';
 $('passLabel').textContent=screen==='reset'?'New password':'Password';
 $('repeatRow').hidden=$('rule').hidden=!fresh;$('repeat').required=fresh;
 $('codeRow').hidden=!code;$('pin').required=code;
 $('forgot').hidden=screen!=='login';$('resend').hidden=screen!=='verify';
 $('swap').innerHTML=screen==='login'?'New to CloudPulse? <a href="#register">Create account</a>':'<a href="#login">Back to sign in</a>';
 for(const id of ['email','password','repeat','pin'])$(id).readOnly=demo;
 if(demo){
  $('email').value='demo@example.com';
  if(secret)$('password').value='Preview123!';
  if(fresh)$('repeat').value='Preview123!';
  if(code)$('pin').value='123456';
 }
 window.scrollTo(0,0);
}
window.addEventListener('hashchange',()=>{route();if(!screen)refresh()});
$('wordmark').append(document.querySelector('.brand').cloneNode(true));
$('reveal').onclick=()=>{
 const show=$('password').type==='password';
 $('password').type=show?'text':'password';
 $('reveal').textContent=show?'Hide':'Show';
};
async function cognito(action,params){
 if(demo)throw Error('Local preview only.');
 const response=await fetch(login+'/',{method:'POST',headers:{
  'Content-Type':'application/x-amz-json-1.1',
  'X-Amz-Target':'AWSCognitoIdentityProviderService.'+action
 },body:JSON.stringify(action==='GetUser'?params:{ClientId:client,...params}),signal:AbortSignal.timeout(15000)});
 const result=await response.json();
 if(!response.ok){
  const type=(result.__type||'').split('#').pop();
  const message={
   UsernameExistsException:'Try signing in or resetting your password.',
   InvalidPasswordException:'Use a stronger password that meets all the requirements.',
   CodeMismatchException:'Incorrect code. Check your inbox and try again.',
   ExpiredCodeException:'This code expired. Request another code.',
   NotAuthorizedException:'Check your email address and password.',
   LimitExceededException:'Please wait before requesting another code.',
   TooManyRequestsException:'Please wait a moment and try again.'
  }[type];
  throw Object.assign(Error(message||'Could not complete the request. Please try again.'),{type});
 }
 return result;
}
async function submitAccount(resend){
 if(sending)return;
 const current=screen,Username=$('email').value.trim(),Password=$('password').value,ConfirmationCode=$('pin').value.trim();
 const say=msg=>$('feedback').textContent=msg;
 if(!$('email').reportValidity())return;
 if(['register','reset'].includes(current)&&Password!==$('repeat').value)return say('Passwords do not match.');
 sending=$('submitAccess').disabled=$('resend').disabled=true;
 say('');
 try{
  if(demo){
   if(resend)return say('Sample code: 123456');
   if(current==='login'){previewUser=true;try{owned=JSON.parse(pref('cpPreview')||'[]').filter(s=>validSite(s)&&['Active','Paused'].includes(s.state)).slice(0,2)}catch{owned=[]}}
   location.hash=({login:'overview',register:'verify',verify:'login',forgot:'reset',reset:'login'})[current];
   return;
  }
  if(resend){await cognito('ResendConfirmationCode',{Username});return say('Check your inbox for a new code.')}
  let next='login';
  if(current==='login'){
   const result=await cognito('InitiateAuth',{AuthFlow:'USER_PASSWORD_AUTH',AuthParameters:{USERNAME:Username,PASSWORD:Password}});
   if(!result.AuthenticationResult?.AccessToken)throw Error('This account requires an additional sign-in step.');
   sessionStorage.setItem('cpAccess',result.AuthenticationResult.AccessToken);
   location.replace(home);return;
  }else if(current==='register'){
   const result=await cognito('SignUp',{Username,Password,UserAttributes:[{Name:'email',Value:Username}]});
   next=result.UserConfirmed?'login':'verify';
  }else if(current==='verify')await cognito('ConfirmSignUp',{Username,ConfirmationCode});
  else if(current==='forgot'){await cognito('ForgotPassword',{Username});next='reset'}
  else if(current==='reset')await cognito('ConfirmForgotPassword',{Username,Password,ConfirmationCode});
  if(screen===current)location.hash=next;
 }catch(e){
  if(e.type==='UserNotConfirmedException')location.hash='verify';
  else say(e.message);
 }finally{sending=$('submitAccess').disabled=$('resend').disabled=false}
}
$('access').onsubmit=e=>{e.preventDefault();submitAccount(false)};
$('resend').onclick=()=>submitAccount(true);
function clearSession(){
 token='';owned=[];sites=[];rows=[];editing='';revision='';
 $('manager').hidden=true;
 $('entry').reset();
 $('notice').textContent='';
 sessionStorage.removeItem('cpAccess');
}
async function boot(){
 if(!demo){
  token=sessionStorage.getItem('cpAccess')||'';
 }
 route();schedule();await refresh();
}
