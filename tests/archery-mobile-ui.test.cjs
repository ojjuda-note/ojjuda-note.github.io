const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const proof = process.env.ARCHERY_MOBILE_PROOF_DIR;

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})
  });
  try {
    for (const viewport of [
      {width: 320, height: 640},
      {width: 360, height: 780},
      {width: 390, height: 844},
      {width: 768, height: 900},
      {width: 1280, height: 800}
    ]) {
      const host = await browser.newPage({viewport, isMobile: viewport.width < 800, hasTouch: true, reducedMotion: 'reduce'});
      const errors = [];
      host.on('pageerror', error => errors.push(error.message));
      await host.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname !== 'fixture.test') return route.abort();
        if(url.pathname==='/host')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>dialog{padding:0;border:0;max-width:100vw;max-height:100vh;width:100%;height:100%}header{display:none}iframe{width:100%;height:100%;border:0;display:block}</style><body><script src="/games/forest-archer/world-archery-game.js"></script><script>OjjudaArcheryGame.open()</script>'});
        const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
        return route.fulfill({path: file});
      });
      // Direct visits redirect to the arcade. Exercise the same embedded layout.
      await host.goto('https://fixture.test/host');
      const page = await (await host.waitForSelector('iframe')).contentFrame();
      await page.locator('#gameCanvas').waitFor({state: 'visible'});
      await page.locator('#stageName').waitFor({state: 'visible'});

      const boxes = await page.evaluate(() => {
        const box = selector => {
          const rect = document.querySelector(selector)?.getBoundingClientRect();
          return rect && {x: rect.x, width: rect.width, right: rect.right, height: rect.height};
        };
        return {
          pageWidth: document.documentElement.scrollWidth,
          headingCount: document.querySelectorAll('.page-heading').length,
          layout: box('.game-layout'),
          field: box('#field'),
          canvas: box('#gameCanvas'),
          ranking: box('.monthly-game-link')
        };
      });
      assert.equal(boxes.headingCount, 0, 'a decorative heading cannot steal mobile playfield width');
      assert.ok(boxes.pageWidth <= viewport.width + 1, `${viewport.width}px: no horizontal page overflow`);
      for (const key of ['layout', 'field', 'canvas']) {
        const rect = boxes[key];
        assert.ok(rect && rect.width >= viewport.width * .90 && rect.x <= viewport.width * .06
          && rect.right <= viewport.width + 1, `${viewport.width}px: ${key} uses the full play width: ${JSON.stringify(rect)}`);
      }
      assert.ok(boxes.field.height >= 230, `${viewport.width}px: the aiming field is usable`);
      assert.ok(boxes.ranking && boxes.ranking.x >= 0 && boxes.ranking.right <= viewport.width,
        `${viewport.width}px: monthly ranking stays inside the stage heading`);
      assert.equal(await page.locator('.monthly-game-link').getAttribute('href'),
        '/features/arcade/monthly-ranking.html?game=archery');
      assert.ok(await page.locator('.monthly-game-link').isVisible());
      await page.locator('#menuBtn').click();
      assert.equal(await page.locator('#modalTitle').innerText(), '게임 메뉴');
      await page.locator('#modalClose').click();
      assert.equal(await page.locator('#modalBackdrop').isVisible(), false, 'menu closes without hiding the game');
      if (viewport.width === 390) {
        const pad = page.locator('#aimTouchpad');
        await page.waitForSelector('#aimTouchpad[aria-disabled="false"]');
        const bounds = await pad.boundingBox();
        const finger = {x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2};
        const input = await host.context().newCDPSession(host);
        await input.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [finger]});
        await page.waitForSelector('#aimTouchpad[data-active="true"]');
        // A changing browser toolbar relays a height-only resize to the playfield.
        const oldHeight = await page.locator('#field').evaluate(field => {
          const height = field.getBoundingClientRect().height;
          field.style.height = (height - 40) + 'px';
          return height;
        });
        await page.waitForFunction(height => document.querySelector('#gameCanvas').getBoundingClientRect().height < height - 20, oldHeight);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await pad.getAttribute('data-active'), 'true', 'resizing the field keeps the finger captured');
        await input.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: finger.x + 12, y: bounds.y - 12}]});
        await input.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
        await page.waitForSelector('#gameCanvas[data-shots="1"]');
        assert.equal(await pad.getAttribute('data-active'), 'false');
        await input.detach();
      }
      assert.deepEqual(errors, [], `${viewport.width}px: no game runtime errors`);

      if (proof) {
        fs.mkdirSync(proof, {recursive: true});
        await host.screenshot({path: path.join(proof, `archery-${viewport.width}.png`)});
      }
      await host.close();
    }
    console.log('PASS: archery range, ranking shortcut and menu fit 320/360/390/768/1280px screens');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
