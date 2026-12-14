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

async function screen(t, route, {popup=false, offlineSDK=false, width=320, height=568}={}) {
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
  await page.goto('https://fixture.test'+route,{waitUntil:'domcontentloaded'});
  return page;
}

test('Agit Android tester card keeps dismissal and registration reachable and returns keyboard focus',async t=>{
  const page = await screen(t,'/agit/app.html',{popup:true});
  await page.locator('#pop-x').waitFor();
  assert.equal(await page.locator('.is-current').getAttribute('href'),'/tester/?from=agit');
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
  const page = await screen(t,'/star/');
  await page.click('#satellitePicker');
  await page.locator('#retrySatellites').waitFor();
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
  await page.click('#open-conditions');
  await page.click('#condition-form button[type="submit"]');
  await page.waitForFunction(()=>document.activeElement.id==='birth');
  await page.fill('#birth','2000-01-01');
  await page.click('#birth-form .apply');
  const change=page.getByText('생일 변경',{exact:true});
  await change.click();
  assert.equal(await page.inputValue('#birth'),'2000-01-01');
  assert.equal(await page.locator('details.more').evaluate(el=>el.open),false);
});
