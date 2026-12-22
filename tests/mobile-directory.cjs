const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const fs = require('node:fs');
const read = path => fs.readFileSync(path, 'utf8');
(async()=>{
  const browser=await chromium.launch(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN,args:['--disable-gpu','--disable-software-rasterizer','--disable-gpu-compositing']} : {});
  try {
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://fixture.test/**',route=>{
      const path=new URL(route.request().url()).pathname.slice(1);
      if(path.endsWith('.mjs'))return route.fulfill({contentType:'text/javascript',body:read(path)});
      if(path.endsWith('.json'))return route.fulfill({json:{}});
      if(path.endsWith('.svg'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg"/>'});
      return route.fulfill({contentType:'text/html',body:'<meta charset=utf-8><div id="healthDashboard"><dialog id="sheet"></dialog></div><div id="station" class="account-settings"><ojjuda-service-banners current="pajang"></ojjuda-service-banners></div>'});
    });
    await page.goto('https://fixture.test/');
    for(const style of ['features/account/settings-list.css','features/home/party-home.css','shared/brand/app-directory.css','shared/brand/mobile.css'])
      await page.addStyleTag({content:read(style)});
    for(const file of ['shared/brand/app-directory.js','shared/brand/service-banners.js','features/home/party-home.js'])
      await page.addScriptTag({content:read(file)});
    await page.evaluate(()=>{
      document.documentElement.dataset.oj='agit';
      document.body.insertAdjacentHTML('beforeend',['agit','park','star'].map(id=>'<ojjuda-directory current="'+id+'"></ojjuda-directory>').join(''));
      const sheet=document.querySelector('#sheet');
      sheet.innerHTML='<div><details class="settingsAppLinks"></details></div>';
      sheet.show();sheet.style='position:static;width:85%;box-sizing:border-box';
      window.OjjudaPartyRooms={markup:()=>''};
      const games={mole:{name:'두더지 잡기'},archery:{name:'활쏘기'},runner:{name:'러너'}};
      const home=()=>window.OjjudaPartyHome.markup({options:{guest:true},games});
      document.body.insertAdjacentHTML('beforeend',home());
      document.documentElement.dataset.playStoreAgit='true';
      window.OjjudaPlayScope={allowsFeature:id=>id!=='tank'};
      const el=document.createElement('div');el.innerHTML=home();
      if(el.querySelector('[data-v="tank"]'))throw Error('Restricted tile');
    });
    await page.waitForSelector('ojjuda-directory img[src]');
    assert.equal(await page.locator('ojjuda-directory').count(),5);
    assert.equal(await page.locator('.party-game,.party-meeting').count(),0);
    assert.equal(await page.locator('.settingsAppLinks').isVisible(),false);
    for(const width of [320,360,390,430,768]){
      await page.setViewportSize({width,height:820});
      for(const el of await page.locator('ojjuda-directory').all()){
        assert.equal(await el.locator('.od-grid a').count(),5);
        assert.equal(await el.locator('a[href^="https://play.google.com/store/"]').count(),1);
        assert.equal(await el.locator('[aria-current]').count(),1);
        assert.equal(await el.locator('.od-info a').count(),4);
        assert.equal(await el.locator('a[href="/tester/?from=focus"]').count(),1);
        assert.ok(await el.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
      }
      assert.ok(await page.locator('.party-meetings').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    }
    assert.deepEqual(errors,[]);
    console.log('Five web settings, guest meeting state, store filter and five widths passed.');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
