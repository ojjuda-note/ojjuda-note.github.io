const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {chromium} = require('playwright');

test('overlapping date pins allow either place to be picked by touch or keyboard', async t => {
  const root = path.resolve(__dirname,'..');
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args:['--no-sandbox']});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  const names = ['산책 입구','전시관 입구'];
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
  const pins = page.locator('.date-marker[role=button]');
  await pins.nth(1).waitFor();
  for (const name of names) {
    // Physically touch the shared center; a click targeted at a named DOM
    // element would miss the obscured marker or bypass Leaflet hit testing.
    await pins.first().scrollIntoViewIfNeeded();
    const rect = await pins.first().boundingBox();
    await page.touchscreen.tap(rect.x + rect.width / 2,rect.y + rect.height / 2);
    const choices = page.getByRole('group',{name:'겹친 장소 선택'});
    await choices.getByRole('button',{name,exact:true}).click();
    assert.equal(await page.locator('#detail-title').innerText(),name);
    await page.getByRole('button',{name:'상세 닫기'}).click();
    await page.locator('#detail[open]').waitFor({state:'hidden'});
    await page.waitForURL(url => !url.searchParams.has('spot'));
  }
  await page.locator('.date-marker[title="산책 입구"]').press('Enter');
  await page.locator('#detail[open]').waitFor();
  assert.equal(await page.locator('#detail-title').innerText(),names[0]);
});
