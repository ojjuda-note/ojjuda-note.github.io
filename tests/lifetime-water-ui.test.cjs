const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const fitness = 'ojjuda:lifetime:fitness:v1:my';
const journal = 'ojjuda:lifetime:health:v2:my';

async function open(t, url, records, options = {}) {
  const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  t.after(() => browser.close());
  const context = await browser.newContext({viewport:{width:320,height:710}, timezoneId:'Asia/Seoul', serviceWorkers:'block', ...options});
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.clock.setFixedTime(new Date('2026-12-22T00:05:00+09:00'));
  await page.context().route('**/*', route => {
    const {origin,pathname} = new URL(route.request().url());
    if (origin !== 'https://fixture.test') return route.abort();
    const file = path.join(root, pathname.endsWith('/') ? pathname+'index.html' : pathname);
    return fs.existsSync(file) ? route.fulfill({path:file}) : route.abort();
  });
  await page.addInitScript(({fitness,records}) => {
    localStorage.setItem('ojjuda:tester-popup:hide-until','9007199254740991');
    if (!localStorage.getItem(fitness)) localStorage.setItem(fitness,JSON.stringify({entries:records}));
  }, {fitness,records});
  await page.goto('https://fixture.test'+url);
  await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'});
  return {
    page,
    click: id => page.locator('[data-do="'+id+'"]:visible').first().click(),
    saved: key => page.evaluate(k => JSON.parse(localStorage.getItem(k))?.entries, key)
  };
}

test('Morning briefing and 30 day comparison fit a 320px screen',async t=>{
 const {page,click}=await open(t,'/lifetime/',[{id:'a',d:'2026-12-21',tm:'19:00',k:'steps',v:8400}]);
 await page.locator('.advisor').waitFor();
 assert.match(await page.locator('.advisor').innerText(),/아침 요약/);
 await click('monthReport');
 assert.match(await page.locator('#sheet').innerText(),/목표 달성 1일/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.locator('#sheet [data-do=week]').click();
 assert.match(await page.locator('#sheet').innerText(),/일주일 건강 요약/);
});

test('A saved route plays, stops and restores the map without sending coordinates', async t=>{
 const {page,click}=await open(t,'/lifetime/',[]);
 const key='ojjuda:lifetime:health:v2:track/2026-12-22';
 await page.evaluate(key=>{
  const start=Date.parse('2026-12-22T00:00:00+09:00');
  localStorage.setItem(key,JSON.stringify(Array.from({length:26},(_,i)=>({lat:36+i*.00012,lng:127,t:start+10000*i,cut:i===0}))));
 },key);
 await click('route');
 const play=page.locator('#sheet [data-do=playRoute]');
 await play.click();
 await page.getByText(/· 정지$/).waitFor({timeout:3000});
 await play.click();
 assert.equal(await play.innerText(),'경로 재생');
 assert.match(await page.locator('#trackReadings').innerText(),/걷기/);
});

for (const [width,height] of [[320,568],[390,844],[768,1024],[1024,768]]) {
  test(`Water actions fit and respond to taps after +200 mL at ${width}x${height}`, async t => {
    const {page,click,saved} = await open(t,'/lifetime/',[],{viewport:{width,height},hasTouch:true});
    const actions = page.locator('#sheet .inlineActions');
    async function checkActions(count) {
      await click('metric:water');
      assert.equal(await actions.locator(':scope > *').count(),count);
      const overflow = await actions.evaluate(row =>
        [document.documentElement,row.closest('dialog'),row,...row.children]
          .filter(el => el.scrollWidth > el.clientWidth)
          .map(el => [el.id || el.dataset.do || el.tagName,el.scrollWidth,el.clientWidth]));
      assert.deepEqual(overflow,[]);
    }

    await page.locator('.overview').waitFor();
    assert.equal(await page.locator('.overview [data-do="metric:water"]').count(),0,'missing measurements do not fill the home with empty cards');
    assert.equal(await page.locator('.overview [data-do="log:water"]').count(),1,'missing water is a direct entry action, not a fake measurement');
    assert.match(await page.locator('.overview [data-do="log:water"]').innerText(),/오늘 물 한 잔 기록하기/);
    assert.ok(await page.locator('.overview [data-do="log:water"].core-record-primary').count());
    await click('add');
    await page.locator('#sheet [data-do="metric:water"]').click();
    await actions.locator('[data-do="water"]').tap();
    await checkActions(4);
    // Keep the sheet open after the mission request so the same record can be edited.
    const hub = 'https://fixture.test/world.html?tab=hub';
    await page.route('**/world.html*',route => route.fulfill({status:204}));
    await Promise.all([page.waitForRequest(hub),actions.getByRole('link',{name:/오늘의 미션 보기/}).tap()]);
    await actions.getByRole('button',{name:'기록 수정'}).tap();
    assert.equal(await page.locator('#sheet [name=v]').inputValue(),'200');
    await page.keyboard.press('Escape');

    await page.evaluate(() => document.documentElement.classList.add('od-installed'));
    await checkActions(3);
    await actions.locator('[data-do="undoWater"]').tap();
    assert.deepEqual(await saved(fitness),[]);
  });
}

test('Water uses unrounded daily totals, gaps break streaks and edits survive reload', async t => {
  const records = [1200,2200,2000,null,2000,2500,1999].flatMap((v,i) =>
    v == null ? [] : [{id:'w'+i,k:'water',v,d:'2026-12-'+(16+i),tm:'00:01',note:'메모'}]);
  const {page,click,saved} = await open(t,'/lifetime/',records);
  await click('metric:water');
  const pct = page.locator('.metricSummary .goal b:visible');
  assert.equal(await pct.innerText(),'99%');
  await click('stats:water');
  const progress = page.locator('.waterProgress b');
  assert.match(await page.locator('.barInfo').innerText(),/6일 기록 기준/);
  assert.equal(await progress.innerText(),'7일 중 4일 달성 · 최장 2일 연속');
  assert.equal(await page.locator('.graph [aria-label*="목표 달성"]').count(),4);
  assert.equal(await page.locator('.graph [aria-label*="기록 없음"]').count(),1);
  for (const width of [320,390,768,1280]) {
    await page.setViewportSize({width,height:740});
    for (const period of [30,7]) {
      await click('range:'+period);
      assert.equal(await progress.innerText(),period+'일 중 4일 달성 · 최장 2일 연속');
      const result = await page.locator('.graph').evaluate(graph => {
        const line = graph.getBoundingClientRect().bottom - parseFloat(getComputedStyle(graph,'::after').bottom);
        const bar = graph.querySelector('[data-do="bar:water:2026-12-20"] i');
        return {error:Math.abs(line-bar.getBoundingClientRect().top),
          fits:document.documentElement.scrollWidth<=innerWidth && graph.parentElement.scrollWidth<=graph.parentElement.clientWidth};
      });
      assert.ok(result.fits && result.error<2,JSON.stringify({width,period,result}));
    }
  }
  await click('bar:water:2026-12-21');
  assert.equal(await pct.innerText(),'125%');
  await click('today');
  await click('log:water');
  const input = page.locator('#sheet [name=v]');
  await input.fill('2100');
  await page.keyboard.press('Escape');
  assert.equal(await pct.innerText(),'99%');
  await click('log:water');
  assert.equal(await input.inputValue(),'1999');
  await input.fill('2000');
  const date = page.locator('#sheet [name=d]');
  await date.fill('2026-12-21');
  const submit = page.locator('form[data-form=entry] button[type=submit]');
  await submit.click();
  assert.match(await date.evaluate(el=>el.validationMessage),/이미 기록/);
  assert.equal(await input.inputValue(),'2000');
  await date.fill('2026-12-22');
  await submit.click();
  assert.equal(await pct.innerText(),'100%');
  assert.equal(await progress.innerText(),'7일 중 5일 달성 · 최장 3일 연속');
  await click('water');
  await page.reload();
  await click('metric:water');
  assert.equal(await pct.innerText(),'110%');
  const entries = (await saved(fitness)).filter(e=>e.d==='2026-12-22');
  assert.deepEqual(entries.map(e=>[e.v,e.note]),[[2200,'메모']]);
  assert.equal(await saved(journal),undefined);
});

test('Empty web journal offers entry without counting fitness data', async t => {
  const records = [{id:'fitness',k:'water',v:2000,d:'2026-12-22',tm:'00:01',note:''}];
  const {page,click,saved} = await open(t,'/lifetime-journal/',records);
  await page.locator('.overview').waitFor();
  assert.equal(await page.locator('.overview [data-do="metric:water"]').count(),0);
  await click('add');
  await page.locator('#sheet [data-do="metric:water"]').click();
  await click('stats:water');
  assert.match(await page.locator('.bars').innerText(),/입력한 기록이 없어요/);
  assert.equal(await page.locator('.waterProgress').count(),0);
  await page.locator('.bars [data-do="log:water"]').click();
  await page.locator('#sheet [name=v]').fill('200');
  await page.locator('form[data-form=entry] button[type=submit]').click();
  assert.equal(await page.locator('.waterProgress b').innerText(),'7일 중 0일 달성');
  await click('goals');
  await page.locator('form[data-form=goals] [name=water]').fill('200');
  await page.locator('form[data-form=goals] button[type=submit]').click();
  assert.equal(await page.locator('.waterProgress b').innerText(),'7일 중 1일 달성');
  assert.match(await page.locator('.waterProgress span').innerText(),/현재 목표 200mL/);
  assert.deepEqual(await saved(fitness),records);
  assert.equal((await saved(journal))[0].v,200);
});

test('Phone totals, waking date and GPS stay consistent across reading and navigation',async t=>{
 const manual=[{d:'2026-12-22',id:'s',k:'steps',v:33,tm:'00:01'}];
 const {page,click,saved}=await open(t,'/lifetime/',manual);
 await page.addInitScript(()=>{
  const stamp=Date.parse('2026-12-22T00:00:00+09:00');
  window.lifetimeDevice={
   onReady(ready,receive){this.receive=receive;setTimeout(ready,0)},
   read(d){
    this.receive(JSON.stringify({
     kind:'lifetime.activity.1',d,offset:0,rev:1,walking:true,gps:true,sleepState:'on',
     steps:{'2026-12-20':{v:3600},'2026-12-21':{v:3600},'2026-12-22':{v:7999}},
     points:d==='2026-12-22'?[{lat:36,lng:127,t:stamp},{lat:36.0003,lng:127,t:stamp+20000}]:[],
     sleep:[[stamp-465*60000,stamp,15]]
    }));
   }
  };
 });
 await page.reload();
 await page.locator('.stepHint').waitFor();
 assert.match(await page.locator('.hero').innerText(),/99%[\s\S]*1걸음 남음/);
 await click('metric:sleep');
 assert.match(await page.locator('#sheet .nightRow').innerText(),/16:15.*00:00[\s\S]*7시간 30분/s);
 await page.keyboard.press('Escape');
 for(const tab of ['nav2','nav3']){
  await click(tab);
  const summary=page.locator('.dayReview');
  assert.match(await summary.innerText(),/7,999[\s\S]*추정[\s\S]*휴대폰 GPS[\s\S]*33 m/);
  for(const width of [320,360,390,1280]){
   await page.setViewportSize({width,height:740});
   assert.ok(await summary.evaluate(n=>document.documentElement.scrollWidth<=innerWidth&&
    [...n.querySelectorAll('button')].every(b=>b.scrollWidth<=b.clientWidth+1)));
  }
 }
 await click('day:2026-12-21');
 await click('stats:steps');
 assert.match(await page.locator('.compareCard').innerText(),/전날과 같아요/);
 await click('coach');
 await click('ask:몇 걸음 걸었어?');
 assert.match(await page.locator('.reply p').innerText(),/7,999/);
 await page.locator('.reply button').click();
 assert.match(await page.locator('.stepStat').innerText(),/7,999/);
 await click('nav2');
 await click('week');
 await page.locator('#sheet [data-do="trend:sleep:7"]').click();
 assert.equal(await page.locator('.switch .chosen').first().innerText(),'7일');
 await click('nav0');
 await click('monthReport');
 await page.locator('#sheet [data-do="trend:steps:30"]').click();
 assert.equal(await page.locator('.switch .chosen').first().innerText(),'30일');
 await click('nav4');
 await click('article:0');
 await page.locator('#sheet [data-do="stats:sleep"]').click();
 assert.match(await page.locator('.metricSummary').innerText(),/휴대폰 추정/);
 assert.deepEqual(await saved(fitness),manual);
 assert.equal(await saved(journal),undefined);
});

test('A stale water edit preserves the newer total and the draft until explicit review',async t=>{
 const {page,click,saved}=await open(t,'/lifetime/',[
  {d:'2026-12-22',id:'water',k:'water',v:720,tm:'00:01',note:'메모'}
 ]);
 const b=await page.context().newPage();
 await b.clock.setFixedTime(new Date('2026-12-22T00:05:00+09:00'));
 await b.goto('https://fixture.test/lifetime/');
 await click('metric:water');await click('log:water');
 const input=page.locator('#sheet [name=v]');
 await input.fill('800');
 await b.locator('[data-do="metric:water"]').click();
 await b.locator('[data-do="water"]').click();
 const submit=page.locator('form[data-form=entry] button[type=submit]');
 await submit.click();
 assert.match(await page.locator('.waterConflict').innerText(),/920 mL/);
 assert.equal((await saved(fitness))[0].v,920);
 assert.equal(await input.inputValue(),'800');
 await page.locator('.waterConflict button').click();
 await submit.click();
 assert.equal((await saved(fitness))[0].v,800);
 assert.equal((await saved(fitness))[0].note,'메모');
});
