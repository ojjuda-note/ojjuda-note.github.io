const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { detailFixture, detailRoot, detailUrl, checkDetail } = require('./fixtures/pajang-character-detail.cjs');

const winterOutfits = require('./fixtures/pajang-winter-collection.cjs');
const photoManifest = require('../features/pajang/src/lib/character-photo-manifest.json');
const photoIds = new Set(photoManifest.ids);

const root = path.resolve(__dirname, '..');
const origin = 'https://gallery.test';
const assets = '/features/pajang/assets/';
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/admin/style.css">
</head><body><main id="host"></main><script type="module">
import { mountCharacterGallery } from '/admin/pajang-characters.mjs';
window.closeGallery = await mountCharacterGallery(document.getElementById('host'));
</script></body></html>`;

async function fixture(browser, width, bundle, files) {
  const context = await browser.newContext({ viewport: { width, height: 812 }, deviceScaleFactor: width === 320 ? 2 : 1 });
  const page = await context.newPage();
  const errors = [], detailRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== 'GET') {
      errors.push('Unexpected gallery request: ' + request.method() + ' ' + url.href);
      return route.abort();
    }
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
    if (url.pathname.startsWith(detailRoot)) {
      detailRequests.push(url.pathname);
      const body = files.get(url.pathname);
      return route.fulfill(body ? { contentType: 'image/webp', body } : { status: 404, body: '' });
    }
    const built = url.pathname === '/admin/pajang-characters.mjs';
    const file = built ? path.join(bundle, path.basename(url.pathname)) : path.resolve(root, '.' + decodeURIComponent(url.pathname));
    assert.ok(built || file.startsWith(root + path.sep));
    const contentType = { '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp' }[path.extname(file)];
    try {
      await route.fulfill({ contentType, body: await fs.readFile(file) });
    } catch {
      errors.push('Missing fixture asset: ' + url.pathname);
      await route.fulfill({ status: 404, body: '' });
    }
  });
  await page.goto(origin);
  await page.waitForFunction(() => typeof window.closeGallery === 'function');
  return { page, context, errors, detailRequests };
}

function expectedSprite(id, full) {
  const column = Number(full);
  if (id === 201) return ['avatar-tree-20261125.webp', column, 0];
  if (id === 153 && full) return ['avatar-153-full-20261126.webp', 0, 0];
  if (id === 204 && full) return ['avatar-204-full-20261129.webp', 0, 0];
  const paired = ['avatars-city-walk-20261127.webp', 'avatars-pinstripe-20261128.webp', 'avatars-mocha-20261128.webp', ...winterOutfits.map(look => look.sheet)];
  if (id >= 206) return [paired[Math.floor((id - 206) / 2)], 2 * (id % 2) + column, 0];
  const male = id > 100 && (id <= 200 || id % 2 === 1);
  const slot = id >= 202 ? 100 + Math.floor((id - 202) / 2) : id - (male ? 101 : 1);
  const revision = id >= 202 && (male || !full) ? '20261126' : '20261125';
  const atlas = String(Math.floor(slot / 4) + 1).padStart(2, '0');
  return [`avatars-${male ? 'male-' : ''}${revision}-${atlas}.webp`, (slot % 2) * 2 + column, Math.floor(slot % 4 / 2)];
}

const cards = 'article[data-character-id]';
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const search = page => page.getByRole('searchbox', { name: '캐릭터 검색' });
const filter = page => page.getByRole('combobox', { name: '캐릭터 분류' });

async function readSprites(figures) {
  return figures.evaluateAll(async elements => {
    // Decode the real sheet once and sample each cell's alpha. Using its CSS
    // background rectangle also detects a valid image painted from the wrong cell.
    window.gallerySheets ??= new Map();
    async function decode(url) {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = url.includes('/hd/') ? 2 : 1;
      const cols = image.naturalWidth / (312 * scale), rows = image.naturalHeight / (492 * scale);
      const canvas = document.createElement('canvas');
      canvas.width = 16 * cols;
      canvas.height = 24 * rows;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const alpha = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const painted = Array(cols * rows).fill(0);
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++)
          if (alpha[4 * (y * canvas.width + x) + 3] > 64)
            painted[Math.floor(y / 24) * cols + Math.floor(x / 16)]++;
      return { cols, rows, painted };
    }
    return Promise.all(elements.map(async el => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if(el.classList.contains('pj-character-photo')){
        const img=el.querySelector('img');await img.decode();
        return {id:Number(el.closest('article')?.dataset.characterId),full:true,photo:true,
          pathname:new URL(img.currentSrc).pathname,natural:[img.naturalWidth,img.naturalHeight],
          left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height};
      }
      const url = /^url\(["']?(.*?)["']?\)$/.exec(style.backgroundImage)?.[1];
      if (!url) throw Error('Sprite has no image');
      if (!window.gallerySheets.has(url)) window.gallerySheets.set(url, decode(url));
      const { cols, rows, painted } = await window.gallerySheets.get(url);
      const position = [style.backgroundPositionX, style.backgroundPositionY].map(parseFloat);
      const size = style.backgroundSize.split(/\s+/).map(parseFloat);
      const center = (axis, cells) => Math.floor(cells * ((size[axis] - 100) * position[axis] / 100 + 50) / size[axis]);
      const col = center(0, cols), row = center(1, rows);
      const { left, top, width, height } = el.getBoundingClientRect();
      return { id: Number(el.closest('article')?.dataset.characterId), full: el.classList.contains('full'),
        pathname: new URL(url).pathname, col, row, painted: painted[row * cols + col], left, top, width, height,
        right:rect.right,bottom:rect.bottom,radius:style.borderRadius };
    }));
  });
}

function checkSprite(sprite, id, full, high = false) {
  if(sprite.photo){
    assert.equal(full,true,'only full forms use photographs');
    assert.ok(photoIds.has(id)&&id!==201,'only reviewed visible identities have photographs');
    const revision=photoManifest.revisions?.[id]??photoManifest.revision;
    assert.ok([
      assets+'character-photos-'+revision+'/'+id+'.webp',
      assets+'character-photos-'+revision+'/'+id+'-thumb.webp',
    ].includes(sprite.pathname),'reviewed same-ID photograph revision for #'+id);
    assert.deepEqual(sprite.natural,sprite.pathname.endsWith('-thumb.webp')?[480,720]:[1024,1536]);
    assert.ok(sprite.width>0&&sprite.height>0,'photograph is visible for #'+id);
    return;
  }
  const [file, col, row] = expectedSprite(id, full);
  assert.equal(sprite.full, full, 'body form for #' + id);
  assert.equal(sprite.pathname.replace(assets + 'hd/', assets), assets + file, 'atlas for #' + id);
  if (high) assert.ok(sprite.pathname.startsWith(assets + 'hd/'), 'HD detail for #' + id);
  assert.deepEqual([sprite.col, sprite.row], [col, row], 'atlas cell for #' + id);
  assert.ok(sprite.painted > 10 && sprite.width > 0 && sprite.height > 0, 'visible art for #' + id);
}

async function catalogue(page) {
  const ids = [];
  const next = button(page, '다음 페이지');
  const total = 223, pageSize = 12, pages = Math.ceil(total / pageSize);
  for (let index = 0; index < pages; index++) {
    const sprites = await readSprites(page.locator(cards + ' .pj-character-figure, '+cards+' .pj-avatar-mini-inset .pj-character-portrait'));
    assert.equal(sprites.length, 2 * Math.min(pageSize, total - index * pageSize), 'two forms per character on page ' + (index + 1));
    for (let at = 0; at < sprites.length; at += 2) {
      const [full, mini] = sprites.slice(at, at + 2);
      checkSprite(mini, mini.id, false);
      checkSprite(full, mini.id, true);
      assert.equal(full.id, mini.id);
      assert.ok(mini.width>=60&&Math.abs(mini.width-mini.height)<=1,'visible circular upper-body crop for #'+mini.id);
      if(full.photo){
        assert.ok(mini.left>full.left&&mini.right<full.left+full.width*.55,'chibi inset stays at left for #'+mini.id);
        assert.ok(mini.top>full.top+full.height*.5&&mini.bottom<=full.bottom,'chibi inset stays at bottom for #'+mini.id);
      }
      ids.push(mini.id);
    }
    if (index === 0) {
      assert.deepEqual(ids, winterOutfits.toReversed().flatMap(look => [look.female, look.male]), 'latest six pairs appear first');
    }
    if (index + 1 < pages) {
      const first = page.locator(cards).first();
      const previousId = await first.getAttribute('data-character-id');
      await next.click();
      assert.notEqual(await first.getAttribute('data-character-id'), previousId);
    }
  }
  const lastId = await page.locator(cards).first().getAttribute('data-character-id');
  await next.click();
  assert.equal(await page.locator(cards).first().getAttribute('data-character-id'), String(ids[0]), 'last page wraps to first');
  await button(page, '이전 페이지').click();
  assert.equal(await page.locator(cards).first().getAttribute('data-character-id'), lastId, 'first page wraps to last');
  assert.deepEqual(ids.sort((a, b) => a - b), Array.from({ length: total }, (_, i) => i + 1));
}

async function details(page, proof, detailRequests) {
  const dialog = page.getByRole('dialog', { name: '캐릭터 미리보기' });
  const figure = dialog.locator('.pj-character-figure');
  for (const [value, count] of [['female', 111], ['male', 111], ['hidden', 1]]) {
    await filter(page).selectOption(value);
    assert.match(await page.locator('.pj-admin-count').innerText(), new RegExp('(?:^|\\D)' + count + '\\s*종'));
    const results = await page.locator(cards).evaluateAll(entries => entries.map(entry => Number(entry.dataset.characterId)));
    assert.ok(results.every(id => value === 'female' ? (id <= 100 || (id >= 202 && id % 2 === 0)) :
      value === 'male' ? (id > 100 && id <= 200 || id > 201 && id % 2 === 1) : id === 201));
  }
  const tree = page.locator(cards + '[data-character-id="201"]');
  await tree.getByRole('button', { name: /나무 분장 대두형/ }).click();
  await checkDetail(figure, 201, 'mini');
  await button(dialog, '전신형').click();
  await checkDetail(figure, 201, 'full');
  await button(dialog, '닫기').click();
  await filter(page).selectOption('male');
  await search(page).fill('물리치료사');
  await page.locator(cards + '[data-character-id="153"]').getByRole('button', { name: /전신형$/ }).click();
  if(photoIds.has(153))await checkDetail(figure,153,'full');
  else{
    await figure.locator('img').waitFor({ state: 'detached' });
    checkSprite((await readSprites(figure))[0], 153, true, true);
    assert.ok(detailRequests.includes(detailUrl(153, 'full')), '404 for the corrected therapist uses its HD fallback');
  }
  await button(dialog, '닫기').click();
  await filter(page).selectOption('all');
  await search(page).fill('겨울 커플룩');
  assert.equal(await page.locator(cards).count(), 12);
  if (page.viewportSize().width === 320) {
    for (const { name, female, male } of winterOutfits) {
      for (const [id, label] of [[female, '여성'], [male, '남성']]) {
        const card = page.locator(cards + '[data-character-id="' + id + '"]');
        assert.equal(await card.getByRole('heading').innerText(), name);
        await button(card, label + ' ' + name + ' 대두형').click();
        await checkDetail(figure, id, 'mini');
        await button(dialog, '전신형').click();
        await checkDetail(figure, id, 'full');
        await button(dialog, '닫기').click();
      }
    }
  }
  await search(page).fill('차콜과아이보리');
  const ids = await page.locator(cards).evaluateAll(nodes => nodes.map(node => Number(node.dataset.characterId)));
  assert.deepEqual([...ids].sort((a, b) => a - b), [222, 223]);
  await page.locator(cards).first().getByRole('button', { name: /전신형$/ }).click();
  await checkDetail(figure, ids[0], 'full');
  const rect = await dialog.boundingBox();
  assert.ok(rect.x >= -1 && rect.x + rect.width <= page.viewportSize().width + 1);
  if (proof) await page.screenshot({ path: path.join(proof, 'viewer-' + page.viewportSize().width + '.png') });
  for (const id of [ids[1], ids[0]]) {
    await button(dialog, '다음 캐릭터').click();
    await checkDetail(figure, id, 'full');
  }
  await dialog.press('ArrowLeft');
  await checkDetail(figure, ids[1], 'full');
  await button(dialog, '대두형').click();
  await checkDetail(figure, ids[1], 'mini');
  const beforeZoom = detailRequests.length;
  const canvas = dialog.locator('.pj-viewer-canvas');
  const fit = await canvas.boundingBox();
  await button(dialog, '3배 확대').click();
  await checkDetail(figure, ids[1], 'mini');
  assert.equal(detailRequests.length, beforeZoom, '3× zoom reuses the decoded per-form detail');
  const zoom = await canvas.boundingBox();
  assert.ok(zoom.width >= fit.width * 2.95 && zoom.height >= fit.height * 2.95, 'preview really enlarges 3×');
  await button(dialog, '전신 보기').click();
  assert.equal(await dialog.getByRole('button', { name: /구매|선택|저장/ }).count(), 0);
  await dialog.press('Escape');
  assert.equal(await search(page).inputValue(), '차콜과아이보리');
  await search(page).fill('없는캐릭터qyz');
  assert.equal(await page.locator(cards).count(), 0);
  await search(page).fill('');
  assert.equal(await page.locator(cards).count(), 12);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
}

test('read-only administrator gallery presents every live Pajang character and both forms', async () => {
  const bundle = await fs.mkdtemp(path.join(os.tmpdir(), 'pajang-character-gallery-'));
  let browser;
  try {
    execFileSync('npm', ['run', 'build:admin-characters', '--', '--outfile=' + path.join(bundle, 'pajang-characters.mjs')],
      { cwd: path.join(root, 'features/pajang'), stdio: 'pipe' });
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_PATH || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const files = await detailFixture([201, ...winterOutfits.flatMap(look => [look.female, look.male])]);
    const proof = process.env.PAJANG_CHARACTER_GALLERY_PROOF;
    if (proof) await fs.mkdir(proof, { recursive: true });
    for (const width of [320, 1280]) {
      const { page, context, errors, detailRequests } = await fixture(browser, width, bundle, files);
      await page.locator(cards).first().waitFor();
      if (proof) await page.screenshot({ path: path.join(proof, 'gallery-' + width + '.png') });
      const [thumbnail] = await readSprites(page.locator(cards).first().locator('.pj-avatar-mini-inset .pj-character-portrait'));
      assert.equal(thumbnail.pathname.startsWith(assets + 'hd/'), true, 'upper-body insets use the sharp HD character sheet');
      if (width === 1280) await catalogue(page);
      assert.deepEqual(detailRequests, [], 'browsing the catalogue does not request detail images');
      await details(page, proof, detailRequests);
      await page.evaluate(() => window.closeGallery());
      assert.equal(await page.locator('.pj-admin-gallery').count(), 0);
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser?.close();
    await fs.rm(bundle, { recursive: true, force: true });
  }
});
