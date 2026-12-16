const $=id=>document.getElementById(id);
const paths=[
'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
'M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M12 17v4m-4 0h8',
'M12 3 1.5 21h21ZM12 9v5m0 3v.3',
'M4 21v-6m5 6V9m5 12V4m5 17V12',
'M10 2h4l1 3 3-1 3 4-2 2v4l2 2-3 4-3-1-1 3h-4l-1-3-3 1-3-4 2-2v-4L3 8l3-4 3 1ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
'M12 2 3 6v6q1 7 9 10 8-3 9-10V6ZM8 12l3 3 5-6',
'M9 2h6m-3 0v3m6 2 2-2M12 9v5m8-1a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
'M1 12h6l3-9 4 18 3-9h6',
'M4 12l5 5L20 6',
'M21 10a9 9 0 1 0-2 8M21 4v6h-6',
'M21 14A9 9 0 0 1 10 3 9 9 0 1 0 21 14Z',
'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0'];
const icon=n=>'<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[n]+'"/></svg>';
const pages=['Overview','Monitors','Incidents','Analytics','Settings'];
let names=['Dashboard','Health endpoint'];
const demo=location.protocol==='file:';
let page=0, rows=[], timer, error=false;
const clock=t=>new Date(t*1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
function pref(key,value){
 try{if(value!==undefined)localStorage.setItem(key,value);return localStorage.getItem(key)}catch{return null}
}
