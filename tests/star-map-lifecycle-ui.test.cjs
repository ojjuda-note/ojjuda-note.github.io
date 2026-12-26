const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

async function mapPage(t) {
  const root = path.resolve(__dirname, '..');
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(8000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = path.join(root, url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname);
    const allowed = file.startsWith(path.join(root,'star')+path.sep)
      || file === path.join(root,'shared/location/regional-weather.mjs')
      || file === path.join(root,'shared/pwa/push-notifications.js');
    if (url.hostname !== 'fixture.test' || !allowed || !fs.existsSync(file)) return route.abort();
    return route.fulfill({path:file});
  });
  return page;
}

test('Star releases orientation listeners on Stories and resumes once without asking again', async t => {
  const page = await mapPage(t);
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

test('Star shows why a planet is out of view without covering the altitude marker', async t => {
  const page = await mapPage(t);
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('ojjuda.sky.show-satellites','false'));
  await page.goto('https://fixture.test/star/');
  for (const [width,height] of [[320,568],[390,844],[1280,820]]) {
    await page.setViewportSize({width,height});
    await page.locator('#planetPicker').click();
    const mercury = page.locator('[data-body="Mercury"]');
    assert.match(await mercury.innerText(), /지평선 아래/);
    await mercury.click();
    assert.match(await page.locator('#objectDetails').innerText(), /지평선 아래/);
    assert.match(await page.locator('#objectStory').innerText(), /다음에 뜨는 시각/);
    const sign = page.locator('#awaySign');
    if (height === 568) {
      assert.ok(await sign.isHidden());
      await page.locator('.target-label').waitFor({state:'visible'});
      assert.match(await page.locator('.target-label').innerText(), /지평선 아래/);
    } else {
      assert.ok(await sign.isVisible());
      assert.match(await sign.innerText(), /지금 출장 중/);
    }
    await page.locator('#closeObject').click();
    await page.locator('#planetPicker').click();
    await page.locator('[data-body="Saturn"]').click();
    assert.match(await page.locator('#objectDetails').innerText(), /지평선 위/);
    assert.ok(await sign.isHidden());
    await page.locator('#closeObject').click();
  }
});

test('Selected constellation and Milky Way follow the sky on resume, until manual movement', async t => {
  const page = await mapPage(t);
  await page.setViewportSize({width:320,height:568});
  const time = hour => page.clock.setFixedTime(new Date(Date.UTC(2026,11,26,hour)));
  const heading = () => page.locator('#angle').textContent();
  const resume = async hour => {
    await time(hour);
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
  };
  const centered = async () => {
    await page.waitForFunction(() => document.querySelector('#objectDetails').textContent
      .split(' · ')[0].endsWith(' '+document.querySelector('#angle').textContent));
    return heading();
  };
  await time(12);
  await page.goto('https://fixture.test/star/');
  await page.locator('#picker').click();
  await page.locator('#cards button').filter({hasText:'오리온'}).first().click();
  const start = await centered();
  await page.locator('#targetGuide[data-kind="target"]').waitFor({state:'visible'});
  await resume(14);
  assert.notEqual(await centered(),start);
  await resume(12);
  assert.equal(await centered(),start);
  for (const name of ['오리온','은하수']) {
    if (name==='은하수') await page.locator('#milkyWayPicker').click();
    assert.match(await page.locator('#objectName').innerText(),new RegExp(name));
    const before = await centered();
    await resume(14);
    assert.notEqual(await centered(),before);
    await page.locator('#chart').press('ArrowRight');
    await page.waitForFunction(() => !document.querySelector('#objectDetails').textContent
      .split(' · ')[0].endsWith(' '+document.querySelector('#angle').textContent));
    const manual = await heading();
    await resume(15);
    assert.equal(await heading(),manual);
    for (const id of ['centerObject','closeObject']) {
      const box = await page.locator('#'+id).boundingBox();
      assert.ok(box.width>=44 && box.height>=44 && box.x+box.width<=320);
    }
    await page.locator('#centerObject').click();
    assert.notEqual(await centered(),manual);
    await page.locator('#closeObject').click();
    const released = await heading();
    await resume(12);
    assert.equal(await heading(),released);
    assert.ok(await page.locator('#object').isHidden());
  }
});
