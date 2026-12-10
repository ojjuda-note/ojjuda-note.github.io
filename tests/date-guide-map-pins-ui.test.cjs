const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {chromium} = require('playwright');

async function openMap(t, names) {
  const root = path.resolve(__dirname,'..');
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args:['--no-sandbox']});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  const source = JSON.parse(fs.readFileSync(path.join(root,'features/date-guide/places.json'),'utf8')).places[0];
  const places = names.map((name,index) => ({...source,id:'map-test-'+index,name,lat:37.55,lng:127.01,address:name+' 1',photos:[]}));
  await page.route('**/*',route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://map.test') return route.abort();
    if (url.pathname.endsWith('/places.json')) return route.fulfill({json:{places}});
    if (url.pathname.endsWith('.json')) return route.fulfill({json:{drives:[],walks:[],exclusions:[]}});
    const file = path.join(root,url.pathname === '/date/' ? 'date/index.html' : url.pathname);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
    return route.fulfill({status:404,body:''});
  });
  await page.goto('https://map.test/date/?sort=balanced');
  return page;
}

test('overlapping date pins allow either place to be picked by touch or keyboard', async t => {
  const names = ['산책 입구','전시관 입구'];
  const page = await openMap(t, names);
  const pin = page.getByRole('button',{name:'이 주변 2곳 목록 열기'});
  const choices = page.getByRole('region',{name:'이 주변 장소 선택'});
  await pin.waitFor();
  assert.equal(await page.locator('#places-map').getAttribute('data-mapped-total'),'2');
  for (const name of names) {
    // Use physical hit testing on the shared marker.
    await pin.scrollIntoViewIfNeeded();
    const rect = await pin.boundingBox();
    await page.touchscreen.tap(rect.x + rect.width / 2,rect.y + rect.height / 2);
    await choices.getByRole('button',{name:new RegExp('^'+name)}).tap();
    assert.equal(await page.locator('#detail-title').innerText(),name);
    await page.getByRole('button',{name:'상세 닫기'}).click();
    await page.locator('#detail[open]').waitFor({state:'hidden'});
    await page.waitForURL(url => !url.searchParams.has('spot'));
  }
  await pin.press('Enter');
  const options = choices.locator('[data-place-id]');
  await page.waitForFunction(() => document.activeElement?.matches('.outing-pin-options button:first-child'));
  await page.keyboard.press('Tab');
  assert.equal(await options.nth(1).evaluate(button => button === document.activeElement),true);
  const selected = await options.nth(1).locator('span').innerText();
  await page.keyboard.press('Enter');
  await page.locator('#detail[open]').waitFor();
  assert.equal(await page.locator('#detail-title').innerText(),selected);
  await page.goBack();
  await page.locator('#detail[open]').waitFor({state:'hidden'});
  await page.waitForFunction(() => document.activeElement?.matches('.outing-place-pin'));
});

test('a nearby map group shows 25 choices per page and opens a remaining place', async t => {
  const names = Array.from({length:27}, (_, i) => '주변 장소 ' + String(i + 1).padStart(2,'0'));
  const page = await openMap(t, names);
  await page.getByRole('button', {name:'이 주변 27곳 목록 열기'}).click();
  const choices = page.getByRole('region', {name:'이 주변 장소 선택'});
  const options = choices.locator('[data-place-id]');
  const next = choices.getByRole('button', {name:'다음'});
  const previous = choices.getByRole('button', {name:'이전'});
  const aliases = () => options.locator('span').allTextContents();
  assert.equal(await options.count(), 25);
  assert.equal(await previous.isDisabled(), true);
  const firstPage = await aliases();
  await next.click();
  assert.equal(await options.count(), 2);
  assert.equal(await next.isDisabled(), true);
  const secondPage = await aliases();
  assert.deepEqual([...firstPage, ...secondPage].sort(), names);
  await previous.click();
  assert.deepEqual(await aliases(), firstPage);
  await next.click();
  await options.last().tap();
  assert.equal(await page.locator('#detail-title').innerText(), secondPage[1]);
});
