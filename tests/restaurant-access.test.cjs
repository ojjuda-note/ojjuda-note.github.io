const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '..');
const origin = 'https://restaurant.test';
const parentPage = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/games/certified-restaurants/world-restaurant-guide.css">
<script src="/games/certified-restaurants/world-restaurant-guide.js"></script>
<body>
<script>
  let user = {id:'member'}, enabled = true;
  const client = {
    auth:{
      async getSession(){return {data:{session:{user}}}},
      onAuthStateChange(callback){window.changed=callback;return {data:{subscription:{unsubscribe(){}}}}}
    },
    async rpc(name, params){
      if(name!=='ojjuda_app_location_preference'||params.p_app!=='restaurants')throw Error('wrong app');
      return {data:{enabled,version:1}};
    }
  };
  window.OjjudaGetClient=async()=>client;
  OjjudaRestaurantGuide.open({owner:user.id,fromTogether:true});
</script>`;

async function setup(t, width, {android=false}={}) {
  // Intercept all network requests, including the Android app hostname.
  const fixtureOrigin = android ? 'https://ojjuda.kr' : origin;
  const browser = await chromium.launch({headless:true});
  t.after(() => browser.close());
  const context = await browser.newContext({viewport:{width,height:760},isMobile:true,hasTouch:true,
    ...(android ? {userAgent:'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/158.0.0.0 Mobile Safari/537.36'} : {}),
    geolocation:{latitude:36.35,longitude:127.43,accuracy:20}});
  await context.grantPermissions([], {origin:fixtureOrigin});
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== fixtureOrigin) return route.abort();
    if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:parentPage});
    const local = path.resolve(root, '.' + decodeURIComponent(url.pathname) + (url.pathname.endsWith('/') ? 'index.html' : ''));
    if (!local.startsWith(root + path.sep) || !fs.existsSync(local) || !fs.statSync(local).isFile()) return route.abort();
    return route.fulfill({path:local});
  });
  await page.goto(fixtureOrigin);
  const frame = page.frameLocator('.restaurant-guide-dialog iframe');
  await frame.locator('#cards .card-main').first().waitFor({state:'attached'});
  t.after(() => assert.deepEqual(errors, []));
  return {frame,page,context,dialog:frame.locator('.restaurant-location-access')};
}

for (const [width,control] of [[313,'#map-locate-direct'],[690,'#nearby']]) {
  test('A previously denied web permission cannot discard the Android reply at '+width+'px',async t=>{
    const {page,frame,dialog}=await setup(t,width,{android:true});
    // Open the same guide with browser permission denied before the native session arrives.
    if(control==='#map-locate-direct')await frame.locator('#map-expand').tap();
    await frame.locator(control).tap();
    await dialog.getByText('닫기').tap();
    await page.evaluate(()=>{
      sessionStorage.setItem('ojjuda:agit:settings-link','3');
      sessionStorage.setItem('ojjuda:play-store:agit:v1','1');
    });
    await page.addScriptTag({url:'/shared/location/agit-device.js'});
    await page.evaluate(()=>{
      const pair=new MessageChannel();
      window.replyPort=pair.port2;
      window.dispatchEvent(new MessageEvent('message',{origin:location.origin,ports:[pair.port1],
        data:JSON.stringify({type:'agit.gps.1',next:'00000000-0000-4000-8000-000000000001'})}));
    });
    await frame.locator(control).tap();
    await page.waitForFunction(()=>OjjudaAgitDevice.measuring(document.querySelector('iframe').contentWindow));
    await page.evaluate(()=>replyPort.postMessage(JSON.stringify({type:'agit.gps.1',
      id:'00000000-0000-4000-8000-000000000001',next:'00000000-0000-4000-8000-000000000002',
      feature:'restaurants',latitude:36.35,longitude:127.43,accuracy:20,capturedAt:Date.now()})));
    await frame.locator('.distance').first().waitFor({state:'attached'});
    assert.equal(await frame.locator('#nearby').getAttribute('aria-busy'),null);
    if(control==='#nearby')assert.equal(await frame.locator('#nearby').getAttribute('aria-pressed'),'true');
    else assert.match(await frame.locator('.restaurant-location-feedback').textContent(),/찾았어요/);
    assert.equal(await dialog.count(),0);
    assert.equal(page.url(),'https://ojjuda.kr/');
  });
}

for (const version of ['1','2']) test('Android '+version+' keeps recovery in Agit', async t=>{
  const {page,frame,dialog}=await setup(t,313,{android:true});
  await page.evaluate(v=>sessionStorage.setItem('ojjuda:agit:settings-link',v),version);
  await frame.locator('#map-expand').tap();
  await frame.locator('#map-locate-direct').tap();
  await dialog.waitFor({state:'visible'});
  assert.equal(await dialog.locator('geolocation, .restaurant-open-browser').count(),0);
  assert.doesNotMatch(await dialog.innerText(),/아래에서|Chrome/);
  if(version==='1') assert.match(await dialog.innerText(),/업데이트/);
  else assert.equal(await dialog.locator('[data-phone-location]').getAttribute('href'),
    'intent://agit-location/enable#Intent;scheme=ojjuda;package=kr.ojjuda.agit;end');
  const box=await dialog.getByText('다시 시도').boundingBox();
  assert.ok(box.height>=44 && box.x>=0 && box.x+box.width<=313 && box.y+box.height<=760);
  await dialog.getByText('닫기').tap();
  assert.equal(page.url(),'https://ojjuda.kr/');
});

for(const [width, control] of [[313,'#map-locate-direct'],[690,'#nearby']]){
  test('Blocked restaurant location can be granted in the Agit frame at '+width+'px', async t => {
    const {frame,context,dialog}=await setup(t, width);
    if(control==='#map-locate-direct')await frame.locator('#map-expand').tap();
    assert.equal(await dialog.count(), 0);
    await frame.locator(control).tap();
    await dialog.waitFor({state:'visible'});
    assert.equal(await frame.locator('.distance').count(), 0);
    assert.equal(await dialog.locator('geolocation').count(),0);
    await context.grantPermissions(['geolocation'], {origin});
    await dialog.waitFor({state:'detached'});
    await frame.locator('.distance').first().waitFor({state:'attached'});
    assert.equal(await frame.locator('#nearby').getAttribute('aria-busy'),null);
    if(control==='#nearby')assert.equal(await frame.locator('#nearby').getAttribute('aria-pressed'),'true');
    else assert.match(await frame.locator('.restaurant-location-feedback').textContent(),/찾았어요/);
  });
}

test('Closing, changing accounts and restricted profiles never trigger location recovery',async t=>{
  const {page,frame,dialog}=await setup(t,360);
  await frame.locator('#map-locate-direct').tap();
  await dialog.getByText('닫기').tap();
  await dialog.waitFor({state:'detached'});
  await frame.locator('#nearby').tap();
  await dialog.waitFor({state:'visible'});
  await page.evaluate(()=>{user={id:'second',role:'agit_junior'}; changed('SIGNED_IN',{user});});
  await dialog.waitFor({state:'detached'});
  await frame.locator('#nearby').tap();
  await frame.locator('#location-status').getByText(/이 앱의 위치 사용/).waitFor();
  assert.equal(await dialog.count(),0);
  assert.equal(await frame.locator('.distance').count(),0);
});
