const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const html = read('park/index.html');
const settle = () => new Promise(resolve => setImmediate(resolve));

function park(t) {
  const dom = new JSDOM(html, { url: 'https://park.test/park/', runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => dom.window.close());
  const w = dom.window, doc = w.document;
  const run = code => new vm.Script(code).runInContext(dom.getInternalVMContext());
  w.scrollTo = w.HTMLElement.prototype.scrollTo = () => {};
  w.matchMedia = () => ({ matches: false });
  w.ResizeObserver = class { observe() {} disconnect() {} };
  run(read('note/preview.js'));
  run("session = {user:{id:'member'}}; authKnown = ready = myIdentityReady = true; myIdentity = {gender:'private'}; noteRpc = async () => [];");
  const asset = file => doc.querySelector('script[src^="/note/' + file + '?"]') || doc.querySelector('link[href^="/note/' + file + '?"]');
  function complete(file, ok = true) {
    const item = asset(file);
    assert.ok(item, file + ' requested');
    if (ok && file.endsWith('.js')) run(read('note/' + file));
    item.dispatchEvent(new w.Event(ok ? 'load' : 'error'));
  }
  return { doc, run, asset, complete };
}

test('opening the writer focuses the input immediately and lazy tools preserve typing across a close and retry', async t => {
  const {doc, run, asset, complete} = park(t);
  for (const file of ['composer-tools.js','composer-tools.css','map.js','map.css','share-image.js']) assert.equal(asset(file), null, file);
  const open = doc.querySelector('[data-compose="new"]');
  open.focus(); open.click();
  const field = doc.getElementById('compose-text');
  assert.equal(doc.activeElement, field);
  assert.equal(asset('map.js'), null);
  complete('composer-tools.js', false);
  complete('composer-tools.css');
  await settle();
  assert.equal(asset('composer-tools.js'), null, 'a failed first request can be retried');
  run('closeComposer(false)');
  assert.equal(doc.activeElement, open);
  open.click();
  assert.equal(doc.activeElement, field);
  field.value = '쓰던 문장'; field.setSelectionRange(1, 2);
  assert.equal(doc.querySelectorAll('link[href^="/note/composer-tools.css?"]').length, 1, 'a successful style is reused');
  complete('composer-tools.js');
  await settle();
  assert.equal(doc.activeElement, field);
  assert.deepEqual([field.selectionStart, field.selectionEnd], [1, 2]);
  const font = doc.querySelector('[data-compose-tool="font"]');
  font.click();
  assert.equal(font.getAttribute('aria-expanded'), 'true');
  assert.equal(doc.querySelector('[data-compose-panel="font"]').hidden, false);
  run('closeComposer(false)');
  open.click();
  assert.equal(doc.querySelectorAll('[data-compose-tool="font"]').length, 1);
});

test('event map retries in place and a response arriving after close cannot reopen the map', async t => {
  const {doc, run, asset, complete} = park(t);
  await run("openComposer('event')");
  const choose = doc.getElementById('event-select-center');
  complete('map.css'); complete('map.js', false);
  await settle();
  assert.match(choose.textContent, /다시/);
  choose.click();
  assert.ok(asset('map.js'));
  run('closeComposer(false)');
  complete('map.js'); await settle();
  assert.equal(run('eventMap'), null);
  await run("openComposer('event')"); await settle();
  assert.ok(run('eventMap')); assert.equal(choose.disabled, false);
  choose.click();
  assert.ok(run('Number.isFinite(eventPosition?.latitude)'));
  assert.equal(doc.querySelectorAll('link[href^="/note/map.css?"]').length, 1);
});

test('sharing an event only exposes its link, while ordinary cards retry image preparation on demand', async t => {
  const {doc, run, asset, complete} = park(t);
  const id = '00000000-0000-4000-8000-000000000001';
  run(`cache.set('${id}', {id:'${id}',kind:'event'}); shareCard('${id}')`);
  assert.equal(asset('share-image.js'), null);
  assert.ok(doc.querySelector('[data-card-share-action="copy"]'));
  run(`closeManagement(); cache.set('${id}',{id:'${id}',kind:'memo',body:'공유용'}); list.append(cardElement(cache.get('${id}')))`);
  doc.querySelector('article .photo').getBoundingClientRect = () => ({width:200, height:200});
  run(`shareCard('${id}')`);
  complete('share-image.js', false); await settle();
  doc.querySelector('[data-card-share-action="retry"]').click();
  assert.ok(asset('share-image.js'));
  run('window.OjjudaCardShareImage = {prepare:async () => new File([], "card.png")}');
  asset('share-image.js').dispatchEvent(new doc.defaultView.Event('load'));
  await settle();
  assert.equal(doc.querySelector('[data-card-share-action="save"]').disabled, false);
});
