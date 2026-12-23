const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN,args:['--disable-gpu','--disable-software-rasterizer','--disable-gpu-compositing']}:{});
 try{
 const page=await browser.newPage({viewport:{width:320,height:760}});
 await page.route('**/*',route=>{
   const u=new URL(route.request().url()),p=u.pathname.slice(1);
   if(u.hostname!=='fixture.test'||!fs.existsSync(p))return route.abort();
   if(p.endsWith('.css'))return route.fulfill({contentType:'text/css',path:p});
   if(p.endsWith('.html'))return route.fulfill({contentType:'text/html',body:fs.readFileSync(p,'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')});
   return route.abort();
 });
 for(const [path,selector] of [['park/index.html','.park-entry-browse'],['features/pajang/index.html','.pajang-entry-start'],['features/pajang/station.html','.pj-visual-choice'],['lifetime/index.html','.panel'],['star/index.html','#mapTools'],['admin/index.html','#status'],['doori/index.html','.search label'],['world.html','.bottomnav button']]){
  await page.goto('https://fixture.test/'+path,{waitUntil:'domcontentloaded',timeout:5500});await page.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue('--oj-key'));
  await page.evaluate(path=>{
    const q=s=>document.querySelector(s);
    function reveal(e){for(;e;e=e.parentElement)e.hidden=false}
    if(path==='features/pajang/index.html')q('#gate').replaceChildren(q('#pajang-public-invitation').content.cloneNode(true));
    if(path==='park/index.html')reveal(q('#park-guest-entry'));
    if(path.endsWith('station.html')){
      q('#gate').hidden=true;reveal(q('#station'));
      q('#station').innerHTML='<section class="pj-visual-today"><button class="pj-visual-choice" aria-pressed="true">먼저 물어봐요</button></section>';
    }
    if(path==='lifetime/index.html'){q('#classicTheme').disabled=true;q('#healthStyle').media='all';reveal(q('#healthDashboard'));q('#app').innerHTML='<section class="panel"><h2>건강 기록</h2></section>'}
    if(path==='world.html')document.body.innerHTML='<nav class="bottomnav"><button aria-current="page">아지트</button></nav>';
    if(path==='star/index.html')q('#mapTools').showModal();
    if(path==='admin/index.html')reveal(q('#status'));
    if(path==='doori/index.html')reveal(q('.search'));
  },path);
  assert.ok(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--oj-key')),path);
  for(const width of [320,360,390,430,768]){
    await page.setViewportSize({width,height:760});
    if(path==='park/index.html'){const buttons=await page.locator('.park-entry-footer > button').evaluateAll(items=>items.map(i=>[i.offsetTop,i.offsetHeight,i.scrollWidth-i.clientWidth]));assert.equal(buttons.length,2);assert.equal(buttons[0][0],buttons[1][0]);assert.ok(buttons.every(b=>b[2]<=1),JSON.stringify(buttons))}
    const r=await page.locator(selector).first().evaluate(e=>{const a=e.getBoundingClientRect();return [a.left,a.right,a.height,getComputedStyle(e).borderRadius]});
    assert.ok(r[0]>=-1&&r[1]<=width+1&&r[2]>0,path+' '+width+' '+r);assert.match(r[3],/^(14|18)px$/,path+' '+r);
  }
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
