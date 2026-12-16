const assert=require('assert'),fs=require('fs');
const elements={},buttons=Array.from({length:5},()=>node());
function node(){return {cloneNode(){return node()},reportValidity(){return true},reset(){},children:[{},{},{}],append(){},replaceChildren(){},style:{},classList:{toggle(){}},setAttribute(){},clientWidth:640,clientHeight:250,firstElementChild:{}}}
global.document={createElement:node,documentElement:node(),getElementById:id=>elements[id]??=node(),querySelector:id=>elements[id]??=node(),querySelectorAll:()=>buttons};
global.window={scrollTo(){},addEventListener(){}};
global.location={hash:'',protocol:'https:'};
let requests=[],data;
global.fetch=async(path)=>{requests.push(path);return {ok:true,json:async()=>path==='/me'?data:[]}};
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '../frontend');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const context = vm.createContext({AbortSignal,window,document,location,setInterval,clearInterval,requests, setData: value => {data=value}, assert, console, fetch, crypto:require('node:crypto')});
for (const [,src] of html.matchAll(/<script src="(js\/[\w.-]+)">/g)) {
  const script = fs.readFileSync(path.join(root, src), 'utf8');
  vm.runInContext(script.replace('boot();',''), context, {filename:src});
}
vm.runInContext(`
(async()=>{
await refresh();assert.equal(requests.join(), '/history');requests.length=0;
token='mock';
for(const state of ['empty','Pending','Paused','Active','deleted']){
 setData({sites:['empty','deleted'].includes(state)?[]:[{id:'x',name:'MySite',url:'https://example.pages.dev/',state}],rows:[{t:123,values:{x:{ok:true,ms:91}}}]});
 await refresh();
 assert.equal(requests.pop(),'/me');assert(!requests.length);
 assert(!names.includes('Dashboard'));
 if(state==='Active'){assert.equal(rows.length,1);assert($('cards').innerHTML.includes('91 ms'))}
 else{assert(!rows.length);assert(!$('empty').hidden);assert($('cards').innerHTML.includes('0 / 0'));assert($('cards').innerHTML.includes('N/A'))}
 console.log(state,$('first').textContent);
}
})()`,context);
