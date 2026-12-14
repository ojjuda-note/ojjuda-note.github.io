const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

test('Star releases orientation listeners on Stories and resumes once without asking again', async t => {
  const root = path.resolve(__dirname, '..');
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(8000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = path.join(root, url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname);
    const allowed = file.startsWith(path.join(root,'star')+path.sep)
      || file === path.join(root,'shared/pwa/push-notifications.js');
    if (url.hostname !== 'fixture.test' || !allowed || !fs.existsSync(file)) return route.abort();
    return route.fulfill({path:file});
  });
  await page.addInitScript(() => {
    localStorage.setItem('ojjuda.sky.show-satellites','false');
    window.motionListeners = new Set();
    window.permissionCalls = 0;
    for (const op of ['add','remove']) {
      const key = op+'EventListener', original = window[key];
      window[key] = function(type,fn,...rest) {
        if (type === 'deviceorientation') motionListeners[op==='add'?'add':'delete'](fn);
        return original.call(this,type,fn,...rest);
      };
    }
    window.DeviceOrientationEvent = class {
      static requestPermission() {
        permissionCalls++;
        return new Promise(resolve => {window.grantMotion = () => resolve('granted');});
      }
    };
  });
  await page.goto('https://fixture.test/star/stories.html');
  await page.locator('.map-return').click();
  await page.waitForFunction(() => !!document.getElementById('track')?.onclick);
  await page.evaluate(() => {
    const button = document.getElementById('track');
    button.click();
    button.click();
    grantMotion();
  });
  assert.equal(await page.evaluate(() => permissionCalls),1);
  await page.waitForFunction(() => motionListeners.size===1);
  await page.locator('.explore-nav a[href="./stories.html"]').click();
  await page.locator('.map-return').waitFor({state:'visible'});
  assert.equal(await page.evaluate(() => motionListeners.size),0);
  await page.locator('.map-return').click();
  await page.waitForFunction(() => motionListeners.size===1);
  assert.equal(await page.evaluate(() => permissionCalls),1);
  assert.equal(await page.locator('#mapTools #ojjuda-push-modal-btn').count(),1);
});
