const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {chromium} = require('playwright');
const root = path.resolve(__dirname,'..');

test('direct menus open services separately from tester recruitment',t=>{
  const routes = {agit:'/world.html?tab=hub',park:'/park/',pajang:'/pajang/',star:'/star/',lifetime:'/lifetime/',focus:'/tester/?from=focus'};
  for(const current of ['park','pajang','star']){
    const dir = current==='pajang'?'features/pajang':current;
    const {window:w} = new JSDOM(fs.readFileSync(path.join(root,dir,'index.html'),'utf8'),{runScripts:'outside-only'});
    t.after(()=>w.close());
    const doc = w.document;
    const entries = Object.keys(routes).filter(id=>id!==current);
    if(current!=='star'){
      w.eval(fs.readFileSync(path.join(root,'shared/brand/service-banners.js'),'utf8'));
      const el=doc.createElement('ojjuda-service-banners');
      el.setAttribute('current',current);
      doc.body.append(el);
    }
    const nav = doc.querySelector('.ojjuda-direct-services');
    assert.deepEqual([...nav.querySelectorAll('a')].map(a=>a.getAttribute('href')).sort(),entries.map(id=>routes[id]).sort());
    const banners = doc.querySelector('#groundBanners,.ojjuda-service-banners');
    for(const id of entries)assert.ok(banners.querySelector('a[href="/tester/?from='+id+'"]'),current+' to '+id);
  }
});

test('mobile sky map shows progress, retries a failed catalog and enables weather',async t=>{
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:320,height:640},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  page.setDefaultTimeout(10000);
  await page.addInitScript(()=>sessionStorage.setItem('ojjuda:tester-popup:session-closed','1'));
  let calls=0, release;
  const pending = new Promise(resolve=>{release=resolve;});
  await page.route('**/*',async route=>{
    const url = new URL(route.request().url());
    if(url.origin!=='https://sky.test')return route.abort();
    if(url.pathname==='/star/assets/catalog.json'&&++calls===1){
      await pending;
      return route.fulfill({status:503,body:''});
    }
    const file = path.join(root,url.pathname==='/star/'?'star/index.html':url.pathname);
    return fs.statSync(file,{throwIfNoEntry:false})?.isFile()?route.fulfill({path:file}):route.abort();
  });
  await page.goto('https://sky.test/star/',{waitUntil:'commit'});
  await page.locator('#skyLoadMessage').waitFor();
  assert.equal(await page.locator('#skyLoadRetry').isVisible(),false);
  release();
  await page.locator('#skyLoadRetry').click();
  await page.locator('#weatherOpen:enabled').waitFor();
  await page.locator('#skyLoad').waitFor({state:'hidden'});
  assert.equal(calls,2);
});
