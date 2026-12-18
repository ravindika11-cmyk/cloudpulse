const assert=require('assert'),fs=require('fs');
const elements={},buttons=Array.from({length:5},()=>node());
function node(){return {cloneNode(){return node()},reportValidity(){return true},reset(){},children:[{},{},{}],append(...nodes){this.nodes=[...(this.nodes||[]),...nodes]},prepend(){},replaceChildren(){this.nodes=[]},style:{},classList:{toggle(){}},setAttribute(){},clientWidth:640,clientHeight:250,firstElementChild:{}}}
global.document={createElement:node,documentElement:node(),getElementById:id=>elements[id]??=node(),querySelector:id=>elements[id]??=node(),querySelectorAll:()=>buttons};
global.window={scrollTo(){},addEventListener(){}};
global.location={hash:'',protocol:'https:'};
let requests=[],data;
global.fetch=async(path)=>{requests.push(path);return {ok:true,json:async()=>path==='/me'?data:[]}};
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '../frontend');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const context = vm.createContext({html,AbortSignal,window,document,location,setInterval:()=>0,clearInterval,requests, setData: value => {data=value}, assert, console, fetch, crypto:require('node:crypto')});
for (const [,src] of html.matchAll(/<script src="(js\/[\w.-]+)">/g)) {
  const script = fs.readFileSync(path.join(root, src), 'utf8');
  vm.runInContext(script.replace('boot();',''), context, {filename:src});
}
vm.runInContext(`
(async()=>{
await refresh();assert.equal(requests.join(), '/history');requests.length=0;
assert(html.includes('<h1 id="pageTitle">'));
$('title').textContent='Welcome back';
for(const i of [1,2,3,4,0]){
 navigate(i);
 const heading=['Service overview','Monitors','Incidents','Analytics','Settings'][i];
 assert.equal($('pageTitle').textContent,heading);
 assert.equal(document.title,'CloudPulse · '+heading);
 assert.equal($('title').textContent,'Welcome back');
}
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
const now=Math.floor(Date.now()/1000);
const sitesFixture=["Alpha","Beta"].map((name,i)=>({name,id:String(i),state:"Active",url:"https://test"+i+".pages.dev/"}));
const sample=(a,b,t)=>({t,values:{0:{ok:a!=null,ms:a},1:{ok:b!=null,ms:b}}});
setData({sites:sitesFixture,rows:[sample(100,50,now-600),sample(null,20,now-300),sample(300,1000,now)]});
await refresh();
assert.equal(overall(false),"Slow");
assert.equal($("actions1").nodes.slice(-3).map(n=>n.textContent).join(), "Pause,Edit,Delete");
assert($("cards").innerHTML.includes("Website health"));
assert.equal(document.querySelector(".key").nodes.length,1);
$("period").value="0";schedule();
assert($("auto").textContent.includes("Every minute"));
$("period").value="300";schedule();
assert($("auto").textContent.includes("5 minutes"));
assert.equal(health({ok:true,ms:999},false),"Healthy");
assert.equal(health(null,false),"Pending");
assert.equal(overall(true),"Unknown");
assert.equal($("series").hidden,false);
assert.equal(movingAverage([100,200,300,400].map(ms=>({ok:true,ms}))).join(),',,200,300');
assert(movingAverage([{ok:true,ms:10},{ok:false},{ok:true,ms:20}]).every(v=>v===null));
$("series").value="1";plot();
assert.equal(document.querySelector(".key").nodes[1].textContent,'3-check average');
assert($('chart').innerHTML.includes('var(--teal)'));
assert($("table").innerHTML.includes("actions1"));
setData({sites:sitesFixture,rows:[1,2,3,4].map(i=>sample(i*50,i*20,now-300*(4-i)))});
await refresh();
assert($('chart').innerHTML.includes('url(#movingAverage)'));
assert(!$('chart').innerHTML.includes('stroke-dasharray'));
assert($('chart').innerHTML.includes('stroke="var(--teal)"'));
setData({sites:sitesFixture,rows:[sample(null,null,now)]});
await refresh();assert.equal(overall(false),"Down");
assert.equal(document.querySelector(".key").nodes.length,1);
setData({sites:sitesFixture,rows:[sample(50,null,now)]});
await refresh();assert.equal(overall(false),"Partial");
assert(!html.includes('id="refresh"'));
console.log("Health, actions and per-site averages passed");
})()`,context);
if(process.env.GITHUB_ACTIONS==='true'||process.env.CHROME_BIN)require('./browser.cjs');
