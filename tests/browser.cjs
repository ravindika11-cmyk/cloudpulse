// Exercise the packaged Lambda page in Chrome using only local sample data.
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const assert = require('node:assert/strict');
const template = require('../infrastructure/cloudpulse.json');
const code = template.Resources.Web.Properties.Code.ZipFile;
const packed = code.match(/b64decode\('([A-Za-z0-9+/=]+)'\)/)[1];
const page = require('node:zlib').inflateSync(Buffer.from(packed,'base64')).toString();
const folder = fs.mkdtempSync(path.join(os.tmpdir(),'cloudpulse-'));

async function checkPage(){
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 try{
  await boot();
  check(demo,'expected local preview');
  check(document.querySelectorAll('.key span').length===2,'public legend');
  previewUser=true;
  owned=[{id:'petal',name:'Petal Focus Timer',url:'https://example.github.io/cloudpulse/',state:'Active'}];
  await refresh();
  for(const dark of [true,false]){
   theme(dark);
   for(const i of [0,1,2,3,4,0]){
    document.querySelectorAll('nav button')[i].click();
    const heading=i?pages[i]:'Service overview';
    check($('pageTitle').innerText===heading && document.title.endsWith(heading),'title '+i);
    check(document.documentElement.scrollWidth<=innerWidth+1,'overflow '+i);
    if(i===0||i===3){
     const green=$('chart').querySelector('path[stroke="var(--teal)"]');
     check(green && green.getAttribute('d').includes('C') && !green.hasAttribute('stroke-dasharray'),'green curve');
     check(document.querySelector('.key').innerText.includes('3-check average'),'legend');
     for(const spark of document.querySelectorAll('.spark')){
      check(!spark.clientWidth||spark.clientWidth>=36,'narrow spark');
     }
    }
    if(i===1)check($('actions0').querySelectorAll('button').length===3,'monitor controls');
   }
  }
  document.body.dataset.result='passed';
 }catch(e){document.body.dataset.result='failed '+e.message}
}

try{
 const file=path.join(folder,'preview.html');
 fs.writeFileSync(file,page.replace('</body>', '<script>('+checkPage.toString()+')()</script></body>'));
 for(const size of ['1536,730','390,844']){
  const output=execFileSync(process.env.CHROME_BIN||'google-chrome',[
   '--headless','--disable-gpu','--disable-background-networking','--user-data-dir='+folder+'/profile',
   '--window-size='+size,'--virtual-time-budget=2000','--dump-dom',pathToFileURL(file).href
  ],{encoding:'utf8',timeout:30000});
  const result=output.match(/<body[^>]*data-result="([^"]+)"/)?.[1];
  assert.equal(result,'passed',size+' '+result);
  console.log(size,'Chrome dashboard passed');
 }
}finally{fs.rmSync(folder,{recursive:true,force:true})}
