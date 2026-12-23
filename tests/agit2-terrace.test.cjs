const {test}=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{chromium}=require('playwright');

test('Retired Agit 2 direct URLs lead only to current Agit, even without JavaScript',async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 try{
  for(const javascriptEnabled of [true,false]){
   const page=await browser.newPage({javascriptEnabled,viewport:{width:360,height:740},isMobile:true,hasTouch:true});
   const requests=[];
   await page.route('https://ojjuda.kr/**',r=>{
    const url=new URL(r.request().url());requests.push(url.pathname);
    if(url.pathname==='/world.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<title>현재 아지트</title><main>현재 아지트</main>'});
    if(['/agit2/','/agit2/index.html','/agit2/app.js'].includes(url.pathname))return r.fulfill({path:path.join(__dirname,'../agit2',url.pathname.endsWith('app.js')?'app.js':'index.html')});
    return r.abort();
   });
   for(const entry of ['/agit2/','/agit2/index.html?play_store=1#roof']){
    await page.goto('https://ojjuda.kr'+entry);
    await page.waitForURL('https://ojjuda.kr/world.html?tab=hub');
    assert.equal(await page.title(),'현재 아지트');
   }
   assert.ok(requests.every(p=>['/agit2/','/agit2/index.html','/agit2/app.js','/world.html','/favicon.ico'].includes(p)),requests.join(','));
   await page.close();
  }
  const js=fs.readFileSync(path.join(__dirname,'../agit2/app.js'),'utf8');
  assert.match(js,/window\.location\.replace\('\/world\.html\?tab=hub'\)/);
  assert.doesNotMatch(js,/fetch\(|supabase|canvas|localStorage|import /);
 }finally{await browser.close()}
});
