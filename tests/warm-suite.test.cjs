const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const warm='rgb(243, 234, 220)', mocha='rgb(68, 56, 46)';
function contrast(a,b){
 const lum=s=>s.match(/\d+/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
 const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('Park, Pajang and Lifetime shell text is readable on warm light and low-light backgrounds; star keeps the sky canvas',async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 try{
  for(const app of ['park','pajang','lifetime','star']){
   const page=await browser.newPage();
   await page.setContent('<html data-oj="'+app+'"><body class="pj3"><main><header>제목</header><canvas style="background:#080e20"></canvas><div id="mapTools">별보기 설정</div></main></body></html>');
   await page.addStyleTag({content:read('shared/brand/mobile.css')});
   for(const theme of ['light','dark']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    const target=page.locator(app==='star'?'#mapTools':'body');
    const pair=await target.evaluate(e=>{const s=getComputedStyle(e);return [s.backgroundColor,s.color]});
    assert.equal(pair[0],app==='star'?'rgb(81, 67, 56)':theme==='light'?warm:mocha,app+' '+theme);
    assert.ok(contrast(...pair)>=4.5,app+' '+theme+' '+pair);
    assert.equal(await page.locator('canvas').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(8, 14, 32)');
   }
   await page.close();
  }
 }finally{await browser.close()}
});
test('All five web shells and lifetime journal load the warm theme; Focus camera keeps recording semantics',()=>{
 for(const file of ['world.html','park/index.html','features/pajang/index.html','features/pajang/station.html','star/index.html','lifetime/index.html','lifetime-journal/index.html']){
  assert.match(read(file),/\/shared\/brand\/mobile\.css\?v=20261223-warm2/,file);
 }
 const focus=read('features/focus/app/src/main/java/kr/framenote/camera/Skin.java');
 assert.match(focus,/DARK=0xff44382e/);assert.match(focus,/PAPER=0xfff3eadc/);
 assert.match(focus,/0xffed5957/);
});
