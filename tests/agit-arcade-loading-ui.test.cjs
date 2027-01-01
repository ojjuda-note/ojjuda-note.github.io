const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { chromium } = require('playwright');
const hub = require('../features/home/agit-hub.js');

const root = path.join(__dirname, '..');
const origin = 'https://arcade-fixture.test';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

async function testPage(t) {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  return page;
}

function serve(route) {
  const url = new URL(route.request().url());
  const file = path.resolve(root, '.' + url.pathname);
  return url.origin === origin && file.startsWith(root + path.sep) &&
    fs.existsSync(file) && fs.statSync(file).isFile() ? route.fulfill({ path: file }) : route.fulfill({ status: 204 });
}

test('Ant first entry paints the rank before slow game artwork, and retries a hung RPC', async t => {
  const page = await testPage(t);
  let unlock;
  let releaseFrame;
  let frameRequested;
  const heldArt = new Promise(resolve => { unlock = resolve; });
  const heldFrame = new Promise(resolve => { releaseFrame = resolve; });
  const frameStarted = new Promise(resolve => { frameRequested = resolve; });
  t.after(unlock);
  t.after(releaseFrame);
  let requestedArt = 0;
  await page.route('**/*', async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/world.html') {
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><main></main>
        <link rel="stylesheet" href="/shared/games/world-tour-game.css">
        <link rel="stylesheet" href="/games/ant-hunter/world-ant-game.css">
        <script src="/games/ant-hunter/world-ant-game.js"></script>` });
    }
    if (pathname.startsWith('/games/ant-hunter/art/')) {
      requestedArt++;
      await heldArt;
    }
    if (pathname === '/games/ant-hunter/index.html') {
      frameRequested();
      await heldFrame;
    }
    return serve(route);
  });
  await page.goto(origin + '/world.html');
  await page.evaluate(() => {
    window.reads = 0;
    window.startAnt = hang => OjjudaAntGame.open({
      owner: 'fixture-member',
      onRanking(signal) {
        reads++;
        if (hang && reads === 2) return new Promise(() => {
          signal.addEventListener('abort', () => { window.rankAborted = true; });
        });
        return new Promise(resolve => setTimeout(() => resolve([{ nick: '나', me: true, score: 44 }]), 160));
      }
    });
  });
  const frame = page.frameLocator('.ant-game-dialog iframe');
  const leader = frame.getByText('내 순위 1위 · 44 P', { exact: true });
  const started = performance.now();
  await page.evaluate(() => startAnt(false));
  await frameStarted;
  await page.waitForFunction(() => reads === 1, null, { timeout: 1500 });
  releaseFrame();
  await leader.waitFor({ timeout: 5000 });
  const loaded = performance.now() - started;
  t.diagnostic(`First opening to visible rank with artwork still pending: ${Math.round(loaded)} ms`);
  assert.ok(loaded < 5000);
  assert.ok(requestedArt > 0, 'game artwork was requested and still held');
  await page.evaluate(() => { OjjudaAntGame.close(); startAnt(true); });
  const retry = frame.getByRole('button', { name: '순위 다시 불러오기' });
  await retry.waitFor({ timeout: 5500 });
  assert.equal(await page.evaluate(() => rankAborted), true);
  assert.equal(await frame.locator('#ant-ladder-me').textContent(), '순위를 불러오지 못했어요.');
  await retry.click();
  await leader.waitFor({ timeout: 5000 });
  assert.equal(await page.evaluate(() => reads), 3);
  unlock();
});

test('Agit push prompt resumes after the game without covering the board or dismissing permissions', async t => {
  const page = await testPage(t);
  await page.addInitScript(() => {
    window.PushManager = class {};
    window.Notification = { permission: 'default' };
    Object.defineProperty(navigator, 'serviceWorker', { value: {
      register: async () => ({}), getRegistration: async () => null
    } });
  });
  await page.route('**/*', route => new URL(route.request().url()).pathname === '/world.html'
    ? route.fulfill({ contentType: 'text/html', body: `<!doctype html><body>
        <link rel="stylesheet" href="/shared/games/world-game-screen.css">
        <script src="/shared/pwa/push-notifications.js" defer></script>` })
    : serve(route));
  await page.goto(origin + '/world.html');
  const prompt = page.locator('#ojjuda-push-banner');
  await prompt.waitFor();
  await page.evaluate(() => {
    document.body.classList.add('gaming');
    document.body.insertAdjacentHTML('beforeend', '<div id="gov" class="gov world-game-screen" data-game="mole"><div class="gbox"><div class="gcan"><canvas id="gcv"></canvas></div></div></div>');
  });
  await prompt.waitFor({ state: 'hidden' });
  assert.equal(await prompt.count(), 1, 'the prompt is only paused while the board is open');
  await page.evaluate(() => {
    document.querySelector('#gov').remove();
    document.body.classList.remove('gaming');
  });
  await prompt.waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('ojjuda_push_prompt_dismissed_v2:agit')), null);
});

test('weekly card fits the member home on mobile and desktop using the verified DB response', async t => {
  const page = await testPage(t);
  const proof = process.env.AGIT_WEEK_PROOF_DIR;
  if (proof) fs.mkdirSync(proof, { recursive: true });
  const markup = hub.markup({}, { sacheonseong: { name: '사천성' } }, '2026-12-14', { weekly: true, owner: 'fixture-member' });
  const styles = Array.from(read('world.html').matchAll(/<link rel="stylesheet" href="([^"?]+\.css)[^"]*">/g), ([, url]) => url)
    .filter(url => url.startsWith('/app/world/') || url.startsWith('/features/home/'));
  const baseStyle = read('world.html').match(/<style>:root\{box-sizing:border-box;[\s\S]+?<\/style>/)?.[0] || '';
  await page.route('**/*', route => new URL(route.request().url()).pathname === '/world.html'
    ? route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      ${baseStyle}${styles.map(url => `<link rel="stylesheet" href="${url}">`).join('')}
      <body class="world-redesign"><main>${markup}</main><script src="/features/home/stack-week.js"></script>` })
    : serve(route));
  await page.addInitScript(() => { Date.now = () => Date.parse('2026-12-14T10:50:00+09:00'); });
  await page.goto(origin + '/world.html?tab=hub');
  await page.evaluate(() => OjjudaStackWeek.mount('fixture-member',
    () => ({ data: { week: '2026-12-14', players: 1, top: 6, best: 0, place: null } }), () => true));
  const card = page.locator('[data-stack-week]');
  assert.equal(await card.isVisible(), false);
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 640 });
    const rows = page.locator('.agit-actions .agit-row');
    const colors = await rows.locator('svg').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).color));
    assert.equal(new Set(colors).size, 4);
    assert.ok(await rows.evaluateAll(nodes => nodes.every(row => row.scrollWidth <= row.clientWidth && row.clientHeight >= 44)));
    const calendar = page.locator('#agit-calendar summary');
    const stamp = page.locator('.agit-stamp-button');
    const [label, action] = await Promise.all([calendar.boundingBox(), stamp.boundingBox()]);
    assert.ok(label.x + label.width <= action.x);
    await stamp.click();
    for (const [id, content] of [['agit-calendar', '.agit-stamp-days'], ['agit-missions', '.agit-quest-grid']]) {
      const panel = page.locator('#' + id);
      assert.equal(await panel.locator(content).isVisible(), false);
      await panel.locator('summary').click();
      assert.equal(await panel.locator(content).isVisible(), true);
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
      await panel.locator('summary').click();
    }
  }
  assert.match(hub.markup({}, {}, '2026-12-14', { weekly: true, challenge: true }), /id="agit-competition" open/);
  await page.locator('#agit-competition summary').click();
  await card.getByText('1명 참여 · 선두 6층').waitFor();
  assert.equal(await card.locator('[data-week-best]').textContent(), '도전 전');
  assert.equal(await card.getByRole('button', { name: '한 판 도전' }).getAttribute('data-act'), 'agit-week');
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await card.scrollIntoViewIfNeeded();
    assert.ok(await card.evaluate(element => element.scrollWidth <= element.clientWidth));
    if (proof) await card.screenshot({ path: path.join(proof, `stack-week-preview-${width}.png`) });
  }
});

test('Janggi starts in 2D without 3D downloads and stays playable while the renderer loads', async t => {
  const page = await testPage(t);
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  // Hold only the optional renderer. Every move and screen is the real page.
  let release, requests = 0;
  const held = new Promise(resolve => { release = resolve; });
  t.after(release);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/games/janggi/board-3d.mjs') {
      requests++;
      await held;
    }
    if (url.pathname.startsWith('/games/janggi/') && url.pathname.endsWith('.mjs')) {
      const file = path.resolve(root, '.' + url.pathname);
      if (file.startsWith(root + path.sep) && fs.existsSync(file)) {
        return route.fulfill({ path: file, contentType: 'application/javascript' });
      }
    }
    return serve(route);
  });
  await page.goto(origin + '/world.html?game=janggi', { waitUntil: 'domcontentloaded' });
  await page.locator('.jg-material').selectOption('flat');
  await page.locator('[data-act="bd-start"][data-mode="ai"]:not([data-hints])').click();
  await page.locator('.bd-svg[data-surface="flat"]').waitFor();
  assert.equal(requests, 0);
  assert.equal(await page.locator('.jg-scene').count(), 0);
  assert.equal(await page.locator('.bd-svg .bd-pc').count(), 32);
  const requested = page.waitForRequest(request => new URL(request.url()).pathname === '/games/janggi/board-3d.mjs');
  await page.locator('.jg-turn-view').selectOption('oak');
  await requested;
  for (const square of [54, 45]) {
    await page.locator('[data-act="bd-sq"][data-i="' + square + '"]').click();
  }
  await page.locator('.bd-pc[data-sq="45"]').waitFor();
  assert.equal(await page.locator('.bd-pc[data-sq="54"]').count(), 0);
  assert.equal(requests, 1);
  release();
  await page.locator('.jg-turn-view').selectOption('jade');
  await page.locator('.bd-svg[data-surface="jade"]').waitFor();
  for (const finish of ['cyber', 'classic', 'plastic']) {
    await page.locator('.jg-turn-view').selectOption(finish);
    await page.locator('.bd-svg[data-surface="' + finish + '"]').waitFor();
    assert.equal(await page.locator('.bd-pc[data-sq="45"]').count(), 1);
    assert.equal(await page.evaluate(() => localStorage.getItem('jg.material')), finish);
  }
  await page.locator('.jg-turn-view').selectOption('flat');
  await page.locator('.bd-svg[data-surface="flat"]').waitFor();
  assert.equal(await page.locator('.jg-scene').count(), 0);
  assert.deepEqual(failures, []);
});
