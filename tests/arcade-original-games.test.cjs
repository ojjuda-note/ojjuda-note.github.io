const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');

async function screen(t,route){
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:740}});
  const errors=[],blocked=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(/matgo-wallet|prompt-submissions|community-prompts|supabase|party-live\/truth.js/.test(url.href))blocked.push(url.pathname);
    const file=path.join(__dirname,'..',url.pathname);
    return url.hostname==='ojjuda.kr'&&fs.existsSync(file)?r.fulfill({path:file}):r.abort();
  });
  await page.goto('https://ojjuda.kr/'+route+'?play_store=1');
  t.after(()=>{assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);});
  return page;
}
test('Play party uses all original one-device games with local questions',async t=>{
  const p=await screen(t,'features/arcade/party.html');
  const ids=await p.locator('.table-card').evaluateAll(els=>els.map(e=>e.dataset.value));
  assert.equal(new Set(ids).size,16);
  for(const id of ids){
    await p.locator('[data-action=open][data-value='+id+']').click();
    await p.waitForSelector('.play-shell');
    const close=()=>p.locator('[data-drinking-close]:visible').evaluateAll(els=>els[0]?.click());
    await close();
    const start=p.locator('[data-action=start]:visible,[data-action=random-bomb-time]:visible').first();
    if(await start.count())await start.click({force:true});
    await close();
    if(id==='bomb')await p.locator('[data-action=start-bomb]').click();
    if(id==='truth'){
      await p.locator('[data-action=truth-pick]').first().click();
      await p.waitForSelector('.truth-mild');
      assert.equal(await p.locator('#truth-editor,.truth-spicy').count(),0);
    }
    if(['fingers','minority','imagevote','secretcount'].includes(id))await p.locator('.play-shell button[type=submit]').click();
    if(id==='king'){
      for(let i=0;i<4;i++){
        await p.locator('[data-action=reveal]').click();
        await p.locator('[data-action=hide]').click();
      }
      await p.locator('#king-second').selectOption({index:1});
      await p.locator('#king-order-form button[type=submit]').click();
      await p.waitForSelector('[data-action=king-yes]');
    }
    assert.ok(await p.locator('.play-shell').isVisible(),id);
    await p.goto('https://ojjuda.kr/features/arcade/party.html?play_store=1#menu');
    await p.waitForSelector('.table-card');
  }
});
test('Play Makgo deals the original board without account controls',async t=>{
  const p=await screen(t,'games/makgo-practice.html');
  await p.waitForSelector('#handMe .c.ok,.modal button');
  assert.equal(await p.locator('#handMe .c').count(),10);
  assert.equal(await p.locator('#handOp .c').count(),10);
  assert.ok(await p.locator('#fl .c').count()>=8);
  assert.equal(await p.locator('#money,#tazza-mode,#online,#stakeRate').count(),0);
  assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
});
