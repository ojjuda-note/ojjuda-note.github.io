const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const origin = 'https://agit-navigation.test';
const homeURL = origin + '/world.html?tab=hub';

test('daily service headers return to Agit and date map controls stay usable on small screens', async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 800 }, hasTouch: true });
    await page.route('**/*', route => {
      const { origin: requestOrigin, pathname } = new URL(route.request().url());
      if (requestOrigin !== origin) return route.abort();
      if (pathname === '/world.html') return route.fulfill({ contentType: 'text/html', body: '<main>아지트</main>' });
      const file = path.join(root, pathname.endsWith('/') ? pathname + 'index.html' : pathname);
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
      return route.fulfill({ path: file });
    });
    for (const width of [320, 390, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      for (const url of ['/date/', '/features/biorhythm/']) {
        await page.goto(origin + url, { waitUntil: 'domcontentloaded' });
        const header = page.getByRole('banner');
        const back = header.getByRole('link', { name: '오쭈다 라운지로 돌아가기', exact: true });
        const rect = await back.boundingBox();
        assert.ok(rect && rect.width >= 44 && rect.height >= 44, url + ' return target');
        const links = header.getByRole('link');
        assert.equal(await links.first().getAttribute('href'), '/world.html?tab=hub');
        const controls = await header.locator('a,button').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect())
          .filter(box => box.width && box.height).map(box => [box.left, box.right]));
        assert.ok(controls.every(([left, right]) => left >= rect.x - 1 && right <= width + 1), url + ' header fits at ' + width + 'px: ' + JSON.stringify(controls));
        if (url === '/date/') {
          const list = page.getByRole('button', { name: '목록', exact: true });
          const map = page.getByRole('button', { name: '지도', exact: true });
          await page.locator('#filter-toggle').click();
          const photos = page.getByRole('button', { name: '사진 있는 곳', exact: true });
          for (const control of [list, map, photos]) {
            const size = await control.boundingBox();
            assert.ok(size.width >= 44 && size.height >= 44, 'date filter touch target');
          }
          await page.locator('#query').fill('서울숲');
          await page.locator('#query').press('Enter');
          await list.tap();
          assert.equal(await list.getAttribute('aria-pressed'), 'true');
          await photos.tap();
          assert.equal(await photos.getAttribute('aria-pressed'), 'true');
          await map.tap();
          assert.equal(await map.getAttribute('aria-pressed'), 'true');
        }
        if (width === 1024) await back.press('Enter');
        else await back.tap();
        await page.waitForURL(homeURL);
        if (url === '/date/') {
          await page.goBack({ waitUntil: 'domcontentloaded' });
          assert.equal(await page.locator('#query').inputValue(), '서울숲');
          if (!await page.locator('#photo-filter').isVisible()) await page.locator('#filter-toggle').click();
          assert.equal(await page.getByRole('button', { name: '사진 있는 곳' }).getAttribute('aria-pressed'), 'true');
        }
      }
    }
  } finally {
    await browser.close();
  }
});
