const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { chromium } = require('playwright');
const discovery = require('../features/doori/discovery.js');

const root = path.join(__dirname, '..');
const origin = 'https://maintenance-fixture.test';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

async function fixturePage(t, width) {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (['/features/home/tester-popup.js', '/shared/pwa/push-notifications.js'].includes(url.pathname)) {
      return route.fulfill({ contentType: 'text/javascript', body: '' });
    }
    const name = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    const file = path.resolve(root, '.' + name);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return route.fulfill({ status: 204 });
    }
    const contentType = /\.m?js$/.test(file) ? 'text/javascript' : undefined;
    return route.fulfill({ path: file, contentType });
  });
  return page;
}

test('Lifetime updates an open settings sheet after a denied GPS watch and rotates the KST daily tip', async t => {
  const page = await fixturePage(t, 390);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install({ time: new Date('2026-12-16T14:59:40Z') });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition(_ok, fail) { fail({ code: 1 }); },
      watchPosition(_ok, fail) { window.denyPosition = () => fail({ code: 1 }); return 47; },
      clearWatch(id) { window.clearedWatch = id; }
    } });
  });
  await page.goto(origin + '/lifetime/');
  const tip = page.locator('.tipCard b');
  await tip.waitFor({ timeout: 9000 }).catch(error => {
    throw new Error(errors.join('\n') || error.message);
  });
  const previous = await tip.textContent();
  await page.clock.fastForward(30000);
  assert.notEqual(await tip.textContent(), previous);
  await page.locator('[data-do="settings"]').first().click();
  const sheet = page.locator('#sheet[open]');
  await sheet.locator('[data-do="toggleGps"]').click();
  await sheet.locator('[data-gps-state="true"]').waitFor();
  await sheet.locator('.settingsAdvanced summary').click();
  await page.evaluate(() => window.denyPosition());
  await sheet.locator('[data-gps-state="false"]').waitFor();
  assert.match(await sheet.locator('[data-gps-state]').textContent(), /직접 시작/);
  assert.equal(await sheet.locator('.settingsAdvanced').getAttribute('open'), '');
  assert.equal(await page.evaluate(() => window.clearedWatch), 47);
  assert.equal((await page.locator('link[rel="icon"]').getAttribute('href')).split('?')[0], '/lifetime/icon-192.png');
  const adminIcon = /<link rel="icon" href="([^"]+)"/.exec(read('admin/launch-board/index.html'))[1];
  assert.equal(adminIcon.split('?')[0], '/admin/app/icon-192.png');
});

test('Tester copy avoids prize wording and keeps Korean words on one line at 320px', async t => {
  const page = await fixturePage(t, 320);
  await page.goto(origin + '/tester/');
  assert.doesNotMatch(await page.content(), /스타벅스|아메리카노|기프티콘|경품/);
  const measured = await page.evaluate(() => {
    const lineCount = (selector, word) => {
      const walker = document.createTreeWalker(document.querySelector(selector), NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const start = node.textContent.indexOf(word);
        if (start < 0) continue;
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, start + word.length);
        return new Set([...range.getClientRects()].map(rect => rect.top)).size;
      }
      return 0;
    };
    return {
      lead: lineCount('.hero-lead', '체험할'),
      please: lineCount('#emailHint', '주세요'),
      width: document.documentElement.scrollWidth
    };
  });
  assert.deepEqual(measured, { lead: 1, please: 1, width: 320 });
});

test('A partial outing load retries only the failed feeds and keeps successful ones available', async () => {
  const sources = { certifiedRestaurants: 'food', festivals: 'events', dateGuide: { walks: 'walks', exclusions: 'exclusions' } };
  const hits = {};
  const partials = [];
  const result = await discovery.load(sources, row => row, async key => {
    hits[key] = (hits[key] || 0) + 1;
    if (key === 'walks' || (key === 'events' && hits[key] === 1)) throw Error('offline');
    if (key === 'food') return [{ name: '식당', address: '대전 서구', lat: 36.3, lng: 127.4 }];
    return [];
  }, partial => partials.push(partial));
  assert.deepEqual(hits, { food: 1, events: 2, walks: 2, exclusions: 1 });
  assert.deepEqual(partials[0].failed, ['축제', '산책']);
  assert.deepEqual(result.failed, ['산책']);
  assert.equal(partials[0].index[0].p.name, '식당');
  assert.equal(result.index[0].p.name, '식당');
});

test('Doori permits a two-minute ordinary fix and forces a fresh measurement when requested', async () => {
  const ages = [];
  const now = Date.now();
  const position = { latitude: 36, longitude: 127, accuracy: 100 };
  const auth = {
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
  };
  const window = {
    document: { hidden: false, addEventListener() {} }, addEventListener() {},
    OjjudaGetClient: () => ({ auth }),
    OjjudaLocation: { app: 'doori' },
    navigator: {
      permissions: { query: async () => ({ state: 'granted' }) },
      geolocation: {
        getCurrentPosition(ok, _fail, options) {
          ages.push(options.maximumAge);
          ok({ coords: position, timestamp: options.maximumAge ? now - 90000 : now });
        }
      }
    }
  };
  vm.runInNewContext(read('shared/location/outing-position.js'), { window, AbortController, setTimeout, clearTimeout });
  const geo = window.OjjudaOutingPosition;
  assert.equal((await geo.read({ interactive: true })).timestamp, now - 90000);
  assert.equal((await geo.read({ interactive: true, force: true })).timestamp, now);
  assert.deepEqual(ages, [120000, 0]);
});
