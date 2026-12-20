const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {chromium}=require('playwright');
test('public party fits 16 games, rotates by seat count and shields the next player',async t=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:411,height:726},hasTouch:true,isMobile:true});
 p.setDefaultTimeout(4000);
 const root=path.resolve(__dirname,'..');
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',route=>{
   const url=new URL(route.request().url());
   const file=path.resolve(root,'.'+url.pathname);
   return url.host==='party.test'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.abort();
 });
 await p.goto('http://party.test/features/arcade/party.html');
 const tiles=p.locator('#app .table-card');
 assert.equal(await tiles.count(),16);
 assert.ok(await tiles.last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
 const tap=a=>p.locator('#app [data-action="'+a+'"]').first().tap();
 await tap('people');
 await p.locator('#less').tap();await p.locator('#less').tap();
 await p.locator('#player-form [type=submit]').tap();
 const available=await p.evaluate(()=>DrinkingTableView.localGames.filter(g=>g.min<=2).map(g=>g.id));
 const seen=new Set();
 for(let i=0;i<available.length;i++){
   await tap('random');await p.waitForSelector('.play-shell');
   const id=await p.evaluate(()=>location.hash.slice(1));
   assert.ok(available.includes(id));assert.ok(!seen.has(id));seen.add(id);
   await p.locator('#local-back').tap();await tiles.first().waitFor();
 }
 await tap('people');await p.locator('#more').tap();await p.locator('#more').tap();
 await p.locator('#player-form [type=submit]').tap();
 await p.locator('.table-card[data-value=king]').tap();
 await tap('start');await tap('reveal');await tap('hide');await tap('reveal');
 assert.equal(await p.locator('[data-action=reveal]').count(),1);
 await p.waitForTimeout(520);await tap('reveal');
 assert.equal(await p.locator('[data-action=hide]').count(),1);
 await p.locator('#local-back').tap();
 await p.locator('.table-card[data-value=updown]').tap();
 await tap('start');
 for(let i=0;i<8;i++){
   const numbers=await p.locator('#updown-range strong').innerText();
   const [lo,hi=lo]=numbers.match(/\d+/g).map(Number);
   await p.locator('#updown-value').fill(String(Math.floor((lo+hi)/2)));
   await p.locator('#updown-form button[type=submit]').tap();
   if(await p.locator('[data-action=relay]').count())break;
 }
 await tap('relay');
 assert.notEqual(await p.evaluate(()=>location.hash),'#updown');
 assert.equal(await p.locator('.play-shell').count(),1);
 assert.deepEqual(errors,[]);
});
