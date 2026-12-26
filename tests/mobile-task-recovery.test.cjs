const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

let browser;
before(async () => {
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
});
after(async () => browser?.close());

async function screen(t, route, {popup=false, offlineSDK=false, setup, width=320, height=568}={}) {
  const page = await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  t.after(() => page.close());
  page.setDefaultTimeout(8000);
  const root = path.resolve(__dirname, '..');
  await page.route('**/*', r => {
    const url = new URL(r.request().url());
    if (offlineSDK && url.pathname.endsWith('/supabase.js')) return r.abort();
    if (url.hostname !== 'fixture.test') return r.abort();
    if (url.pathname === '/agit/app.html') {
      return r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><button id="before" autofocus>설정</button><script src="/features/home/tester-popup.js"></script>'});
    }
    const file = path.join(root, url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname);
    if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return r.abort();
    return r.fulfill({path:file});
  });
  if (!popup) await page.addInitScript(() => sessionStorage.setItem('ojjuda:tester-popup:session-closed','1'));
  if (setup) await setup(page);
  await page.goto('https://fixture.test'+route,{waitUntil:'domcontentloaded'});
  return page;
}

test('Agit Android tester card keeps dismissal and registration reachable and returns keyboard focus',async t=>{
  const page = await screen(t,'/agit/app.html',{popup:true,setup:page=>page.addInitScript(()=>{
    window.OjjudaGetClient=async()=>({auth:{getSession:async()=>({data:{session:null},error:null})}});
  })});
  await page.locator('#pop-x').waitFor();
  assert.equal(await page.locator('.is-current').getAttribute('href'),'/world.html?tab=hub');
  for (const selector of ['#pop-email','#pop-submit','#pop-close','#pop-hide-day']) {
    await page.locator(selector).click({trial:true});
    const r = await page.locator(selector).boundingBox();
    assert.ok(r.y>=0 && r.y+r.height<=568 && r.x>=0 && r.x+r.width<=320,selector);
  }
  await page.locator('#pop-email').focus();
  await page.keyboard.press('Escape');
  await page.locator('#pop-email').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>document.activeElement.id),'before');
});

test('Park recovers an unavailable writing status without reloading the document', async t=>{
  const page = await screen(t,'/park/');
  const retry = page.locator('.note-notice button');
  await retry.waitFor();
  await page.route('**/rpc/get_note_state', r=>r.fulfill({json:{is_restricted:false}}));
  await page.evaluate(()=>window.retryMarker=true);
  await retry.click();
  await page.locator('.note-notice').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.retryMarker),true);
});

for (const [app,route,selector] of [['Park','/park/','.note-notice button'],['Pajang','/features/pajang/?next=profile','#gate .pajang-retry']]) {
  test(app+' offers retry on an unavailable SDK without losing the entry URL', async t=>{
    const page = await screen(t,route,{offlineSDK:true});
    const retry = page.locator(selector);
    await retry.waitFor();
    assert.equal(await retry.textContent(),'다시 시도');
    assert.ok((await retry.boundingBox()).height>=44);
    const original = page.url();
    await Promise.all([page.waitForEvent('framenavigated',frame=>frame===page.mainFrame()),retry.click()]);
    assert.equal(page.url(),original);
    await retry.waitFor();
  });
}

test('Satellite retry, explanation and search do not overlap, including in landscape',async t=>{
  // Keep the real worker and orbit validation, using the bundled TLE epoch.
  const page = await screen(t,'/star/',{setup:page=>page.route('**/star/satellite-worker.js*',route=>{
    const worker=fs.readFileSync(path.join(__dirname,'../star/satellite-worker.js'),'utf8');
    const clock=`const RealDate=Date;
      globalThis.Date=class extends RealDate {
        static now(){return RealDate.parse('2026-12-13T17:30:00Z')}
        constructor(...args){super(...(args.length?args:[Date.now()]))}
      };
`;
    return route.fulfill({contentType:'text/javascript',body:clock+worker});
  })});
  await page.click('#satellitePicker');
  await page.locator('#retrySatellites').waitFor();
  await page.locator('#satelliteExtra').waitFor();
  for(const [width,height] of [[320,568],[640,320],[1024,768]]){
    await page.setViewportSize({width,height});
    const [retry,notice,search]=await Promise.all(['#retrySatellites','#satelliteExtra','#satelliteSearch'].map(id=>page.locator(id).boundingBox()));
    assert.ok(retry.y+retry.height<=notice.y && notice.y+notice.height<=search.y);
    await page.locator('#satelliteSearch').fill('ISS');
    await page.locator('#satelliteSearch').clear();
    await page.locator('#satelliteAllTab').click();
    await page.locator('#satelliteList button').last().click({trial:true});
  }
});

test('Lifetime leads back to missing birthday and exposes changes without opening More',async t=>{
  const page = await screen(t,'/lifetime/');
  const card = page.locator('#app [data-do="clock"]');
  await card.waitFor();
  assert.equal(await page.locator('#nav button').count(),5);
  assert.equal(await page.locator('#nav [data-do="nav5"]').count(),0);
  assert.match(await card.innerText(),/생일 입력하고/);
  assert.equal(await page.locator('#originalClock').isVisible(),false,'the clock page stays off the today tab');
  await card.click();
  assert.equal(await page.locator('#originalClock').isVisible(),true);
  await page.click('#clockBar [data-do="nav0"]');
  assert.equal(await page.locator('#originalClock').isVisible(),false);
  await card.click();
  assert.equal(await page.locator('#originalClock').isVisible(),true);
  await page.click('#open-conditions');
  await page.click('#condition-form button[type="submit"]');
  await page.waitForFunction(()=>document.getElementById('originalClock').shadowRoot?.activeElement?.id==='birth');
  await page.fill('#birth','2000-01-01');
  await page.click('#birth-form .apply');
  const change=page.getByText('생일 변경',{exact:true});
  await change.click();
  assert.equal(await page.inputValue('#birth'),'2000-01-01');
  assert.equal(await page.locator('details.more').evaluate(el=>el.open),false);
  await page.click('#clockBar [data-do="nav0"]');
  const ready = page.locator('#app .lifeCard[data-state="ready"]');
  await ready.waitFor();
  const first = await ready.locator('[data-life="clock"]').textContent();
  assert.match(first,/^\d\d:\d\d:\d\d$/);
  await page.waitForFunction(prev=>document.querySelector('#app .lifeCard [data-life="clock"]')?.textContent!==prev,first);
});

test('Tester registration accepts a second account and recovers from a stalled submission',async t=>{
  const page = await screen(t,'/tester/?from=agit');
  let requests=0;
  await page.route('https://docs.google.com/**',route=>{
    requests++;
    return route.fulfill({status:200,body:'ok'});
  });
  const submit=page.locator('#submitBtn');
  await page.fill('#email','one@example.invalid');
  await submit.click();
  await page.click('#resetBtn');
  assert.equal(await submit.isEnabled(),true);
  assert.equal(await page.inputValue('#email'),'');
  await page.fill('#email','two@example.invalid');
  await page.evaluate(()=>{
    const send=window.fetch;
    window.fetch=(_,options)=>{
      window.fetch=send;
      return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason)));
    };
  });
  await page.clock.install();
  await submit.click();
  await page.clock.fastForward(16000);
  await page.locator('#formError').waitFor();
  assert.equal(await page.inputValue('#email'),'two@example.invalid');
  assert.ok(await page.locator('#email').isEditable());
  await submit.click();
  await page.locator('#done').waitFor();
  assert.match(await page.innerText('#doneMeta'),/two@example.invalid/);
  assert.equal(requests,2);
});

test('Park guest copy stays clear of the paper artwork on small displays', async t=>{
  const page=await screen(t,'/park/');
  await page.locator('#park-guest-entry').waitFor();
  for (const width of [320,360,390,768]) {
    await page.setViewportSize({width,height:740});
    const write=await page.locator('#park-guest-entry [data-compose="new"]').boundingBox();
    assert.ok(write.y>=0&&write.y+write.height<=740,'card write visible at '+width);
    const [copy,art]=await Promise.all(['.park-entry-description','.park-entry-paper-front'].map(s=>page.locator(s).boundingBox()));
    const textEnd=await page.locator('.park-entry-description').evaluate(el=>{
      const range=document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().right;
    });
    assert.ok(textEnd < art.x && copy.y+copy.height<art.y+art.height+50, String(width));
  }
  await page.click('#park-entry-browse');
  await page.locator('#park-feed-sort').click({trial:true});
});

test('Pajang guest can recover when the question preview module was unavailable',async t=>{
  const page=await screen(t,'/features/pajang/',{setup:async page=>{
    await page.route('**/*supabase-js*',r=>r.fulfill({contentType:'application/javascript',
      body:'window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}},rpc:async()=>({data:null})})}'}));
    await page.route('**/public-landing.mjs*',r=>r.abort(),{times:1});
  }});
  const retry=page.getByRole('button',{name:/질문 다시 불러오기/});
  await retry.click();
  await page.locator('[data-pajang-landing="on"] [data-pajang-questions]').waitFor();
  assert.equal(new URL(page.url()).pathname,'/features/pajang/');
});

test('Star map recovery loads the module after a transient download failure',async t=>{
  const page=await screen(t,'/star/',{
    setup:async page=>{
      // Block both the preload and import until the user explicitly retries.
      await page.route('**/star/app.js*',r=>r.abort());
    }
  });
  await page.locator('#skyLoadRetry').waitFor();
  assert.match(await page.locator('#skyLoadMessage').innerText(),/불러오지 못했어요/);
  await page.unroute('**/star/app.js*');
  await Promise.all([page.waitForEvent('load'),page.click('#skyLoadRetry')]);
  await page.waitForFunction(()=>typeof document.querySelector('#openMapTools').onclick==='function');
  await page.click('#openMapTools',{timeout:2500});
  await page.locator('#mapTools[open]').waitFor({timeout:2500});
  assert.equal(await page.locator('#skyLoad').isVisible(),false);
});

test('Lifetime reopens the latest saved conditions without erasing a birthday draft', async t=>{
  const page=await screen(t,'/lifetime/');
  await page.click('#app [data-do="clock"]');
  await page.fill('#birth','2000-01-01');
  await page.click('#birth-form .apply');
  await page.click('#birth-settings summary');
  await page.fill('#birth','1999-01-01');
  await page.evaluate(()=>{
    const key='life-clock-activity-v1';
    const data=JSON.parse(localStorage.getItem(key));
    data.birth='1980-01-01';
    data.fields.basis='women';
    localStorage.setItem(key,JSON.stringify(data));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  });
  await page.click('#open-conditions');
  assert.equal(await page.inputValue('#input-basis'),'women');
  await page.click('#cancel-x');
  assert.equal(await page.inputValue('#birth'),'1999-01-01');
});

test('Tester links lead with the requested app on first visit and after registration', async t=>{
  const page=await screen(t,'/tester/?from=AGIT');
  const cards=page.locator('.app-card');
  const first=cards.first();
  assert.equal(await first.getAttribute('data-app'),'agit');
  assert.ok(await page.locator('#email').isEditable());
  let request;
  await page.route('https://docs.google.com/**',route=>{
    request=route.request();
    return route.fulfill({body:'ok'});
  });
  await page.fill('#email','one@example.invalid');
  await page.click('#submitBtn');
  await page.click('.done-jump');
  assert.match(request.postData(),/\/tester\/\?from=agit/);
  assert.equal(request.headers().referer,undefined);
  const link=first.getByRole('link',{name:'오쭈다 라운지 테스트 참여'});
  await page.waitForURL(/#install$/);
  const rect=await link.boundingBox();
  assert.ok(rect.y>=0 && rect.y+rect.height<=568);
  for (const [index,app] of ['park','pajang','focus','star','lifetime','agit'].entries()) {
    const width=[320,360,390,620,768,1280][index];
    await page.setViewportSize({width,height:740});
    await page.goto('https://fixture.test/tester/?from='+app);
    assert.equal(await cards.count(),6);
    assert.equal(await first.getAttribute('data-app'),app);
    assert.equal(await page.locator('.is-from').count(),1);
    assert.ok(await page.locator('#done').isVisible());
    const pkg=app==='focus'?'kr.framenote.camera.studio':'kr.ojjuda.'+app;
    const target=new URL('https://play.google.com/apps/testing/'+pkg);
    if(app==='focus') target.searchParams.set('hl','ko');
    assert.equal(await first.locator('a').getAttribute('href'),target.href);
    const box=await first.boundingBox();
    assert.ok(box.y>=0 && box.y+box.height<=740 && box.x>=0 && box.x+box.width<=width,app);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
});

test('Unknown tester sources are not sent and the native fallback omits the email',async t=>{
  const page=await screen(t,'/tester/?from=unlisted-code');
  assert.equal(await page.locator('.is-from').count(),0);
  assert.equal(await page.locator('.app-card').first().getAttribute('data-app'),'park');
  let body;
  await page.route('https://docs.google.com/**',route=>{
    body=route.request().postData();
    return route.fulfill({body:'ok'});
  });
  await page.fill('#email','one@example.invalid');
  assert.deepEqual(await page.locator('form').evaluate(form=>Array.from(new FormData(form).values())),[]);
  await page.click('#submitBtn');
  await page.locator('#done').waitFor();
  assert.doesNotMatch(body,/unlisted-code/);
  assert.match(body,/one@example\.invalid/);
  assert.match(body,/\/tester\/\r?\n/);
});


test('Pajang guest sees age notice and member menu without scrolling',async t=>{
  const page=await screen(t,'/features/pajang/',{width:360,height:640,setup:async page=>{
    await page.route('**/*supabase-js*',r=>r.fulfill({contentType:'application/javascript',
      body:'window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}},rpc:async()=>({data:null})})}'}));
  }});
  const age=page.locator('#gate .pajang-entry-access');
  await age.waitFor();
  const box=await age.boundingBox();
  assert.ok(box.y>=0&&box.y+box.height<=640);
  const menu=page.locator('#gate .pajang-entry-member-menu');
  assert.match(await menu.textContent(),/회원 전용/);
  assert.equal(await menu.locator('a').count(),3);
  await page.locator('#pajang-public-settings summary').click();
  assert.ok(await page.locator('#pajang-public-settings details').evaluate(d=>d.open));
});
