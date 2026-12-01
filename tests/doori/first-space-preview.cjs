'use strict';
// Full-module DOM regression. All HTTP, device, and notification APIs are mocks.
// Requires Node 20+ and jsdom 26.x. Run from any directory:
//   npm install --prefix /tmp/doori-preview-qa --no-save jsdom@26.1.0
//   DOORI_TEST_NODE_MODULES=/tmp/doori-preview-qa/node_modules node tests/doori/first-space-preview.cjs
// A project-installed jsdom, the configured runtime, or the existing local QA install is also accepted.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function requireJsdom() {
  const candidates = [
    'jsdom',
    process.env.DOORI_TEST_NODE_MODULES && path.join(process.env.DOORI_TEST_NODE_MODULES, 'jsdom'),
    process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES && path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'jsdom'),
    '/tmp/doori-spaces-domqa/node_modules/jsdom'
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { return require(candidate); }
    catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw Error('jsdom is required. Install jsdom@26.1.0 in a temporary prefix, then set DOORI_TEST_NODE_MODULES to its node_modules directory. See the commands at the top of this test.');
}
const {JSDOM, VirtualConsole} = requireJsdom();
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'doori/index.html'), 'utf8');
const sessionKey = 'doori.account.v1';
const incomingKey = 'doori.invite.incoming.v1';
const inviteCode = 'a'.repeat(32);
const ownInviteCode = 'b'.repeat(32);
const user = {id:'00000000-0000-4000-8000-000000000001', name:'비공개내이름QA'};
const partner = {id:'00000000-0000-4000-8000-000000000002', name:'비공개상대이름QA'};
const room = {id:'10000000-0000-4000-8000-000000000001', partner, relation:'친구'};
const flush = () => new Promise(resolve => setImmediate(resolve));

function snapshot(id = null, actor = user) {
  const selected = id === room.id;
  const date = new Date().toISOString().slice(0, 10);
  return {
    user:actor, spaces:[room], pair:selected ? {id:room.id, partner} : null, pair_id:selected ? room.id : null,
    version:id || 'list', records_version:id || 'list',
    location:{mine:false, theirs:false, points:[]}, hearts:[], invite_version:null, invite_expires_at:null,
    records:selected ? [
      {kind:'diaries', id:'private-diary', rev:1, data:{title:'비공개일기QA', date, text:'비공개본문QA', mood:'좋아요', comments:[]}},
      {kind:'settings', id:'settings', rev:1, data:{start:date, motto:'비공개공간문구QA'}},
      {kind:'goal', id:'goal', rev:1, data:{title:'비공개목표QA', target:100000, saved:0}}
    ] : []
  };
}
function storageSnapshot(storage) {
  return Object.fromEntries(Array.from({length:storage.length}, (_, i) => storage.key(i)).sort().map(key => [key, storage.getItem(key)]));
}

async function harness(options = {}) {
  const errors = [], requests = [], deviceCalls = [], confirmations = [], dialogCalls = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''), {
    url:options.url || 'https://ojjuda.kr/doori/', runScripts:'outside-only', pretendToBeVisual:true, virtualConsole
  });
  const w = dom.window, context = dom.getInternalVMContext();
  Object.assign(w, {
    structuredClone, TextEncoder, AbortSignal, scrollTo() {},
    confirm(message) { confirmations.push(message); return true; },
    matchMedia:() => ({matches:false, addEventListener() {}})
  });
  // Timers are not advanced; preview input must never trigger a background poll as a side effect.
  w.setInterval = () => 1;
  w.clearInterval = () => {};
  w.navigator.geolocation = {
    clearWatch() { deviceCalls.push('clearWatch'); },
    watchPosition() { deviceCalls.push('watchPosition'); return 1; },
    getCurrentPosition() { deviceCalls.push('getCurrentPosition'); }
  };
  w.navigator.vibrate = () => { deviceCalls.push('vibrate'); return true; };
  w.open = () => { deviceCalls.push('window.open'); return null; };
  w.Notification = {permission:'default', requestPermission() { deviceCalls.push('notificationPermission'); return Promise.resolve('default'); }};
  // jsdom has no layout. Make connected, visible controls discoverable to the real focus traps.
  w.HTMLElement.prototype.getClientRects = function() {
    return this.isConnected && !this.closest('[hidden]') ? [{x:0, y:0, width:100, height:30}] : [];
  };
  if (options.nativeDialog) {
    // jsdom has no native modal implementation: model only its documented open/close events.
    w.HTMLDialogElement.prototype.showModal = function() { dialogCalls.push('showModal'); this.open = true; };
    w.HTMLDialogElement.prototype.close = function() {
      dialogCalls.push('close'); this.open = false;
      const dialog = this; w.queueMicrotask(() => dialog.dispatchEvent(new w.Event('close')));
    };
  }
  let actor = user;
  const response = data => ({ok:true, status:200, json:async () => structuredClone(data), text:async () => ''});
  w.fetch = async (url, init = {}) => {
    const pathname = new URL(url, w.location.href).pathname;
    const payload = JSON.parse(init.body || '{}');
    requests.push({pathname, ...payload});
    if (pathname.endsWith('/design-v4.txt')) return {ok:false};
    if (pathname.endsWith('/doori_spaces_ready')) return response(1);
    if (pathname.endsWith('/doori_spaces')) {
      if (payload.action === 'state' || payload.action === 'status') return response(snapshot(payload.payload?.pair_id, actor));
      if (payload.action === 'invite') return response({code:ownInviteCode, expires_at:new Date(Date.now() + 900000).toISOString(), invite_version:ownInviteCode.repeat(2)});
    }
    throw Error('Unexpected HTTP request in preview regression: ' + pathname + ' ' + (payload.action || ''));
  };
  const run = source => vm.runInContext(source, context);
  // Follow the actual index.html script order; no duplicate miniature preview implementation.
  const scripts = Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi))
    .map(match => new URL(match[1], w.location.href).pathname)
    .filter(source => source.startsWith('/features/doori/'));
  assert(scripts.some(source => source.endsWith('/preview.js')), 'index.html must load the preview module');
  for (const source of scripts) {
    vm.runInContext(fs.readFileSync(path.join(root, source.slice(1)), 'utf8'), context, {filename:source});
  }
  await flush();
  const $ = selector => w.document.querySelector(selector);
  function persistent() {
    return {
      state:run('JSON.stringify(state)'),
      remote:run('JSON.stringify({user:remote.user,pair:remote.pair,spaces:remote.spaces,snap:remote.snap})'),
      selection:run('JSON.stringify(dooriContext())'),
      current:run('current'),
      local:storageSnapshot(w.localStorage), tab:storageSnapshot(w.sessionStorage)
    };
  }
  async function signed(selected = false) {
    const session = {user:user.id, instance:'QA-SESSION', access:'fake-test-token', refresh:'fake-refresh', expires:Date.now()/1000 + 3600};
    w.localStorage.setItem(sessionKey, JSON.stringify(session));
    w.fixture = snapshot(null);
    run('dooriActiveId=dooriGetSession().instance;apply(fixture);render()');
    if (selected) await run('dooriOpenSpace(' + JSON.stringify(room.id) + ')');
  }
  function key(name, target = w.document.activeElement, extra = {}) {
    const event = new w.KeyboardEvent('keydown', {key:name, bubbles:true, cancelable:true, ...extra});
    (target || w.document).dispatchEvent(event);
    return event;
  }
  function assertNoErrors() { assert.deepEqual(errors, [], 'no runtime errors from actual modules'); }
  return {dom, w, run, $, requests, deviceCalls, confirmations, dialogCalls, persistent, signed, key, assertNoErrors,
    changeActor(value) { actor = value; },
    close() { dom.window.close(); }};
}

const cases = [];
function test(name, fn) { cases.push({name, fn}); }
// Cases follow the preview module's public DOM contract; each harness loads every production module.

const previewMenus = ['diary','album','calendar','location','radio','wallet'];
function shown(h) {
  const dialog = h.$('#dooriFirstSpacePreview');
  assert(dialog?.open, 'the independent preview dialog is open');
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  return dialog;
}
function assertClosed(h) { assert(!h.$('#dooriFirstSpacePreview')?.open, 'preview has closed'); }
async function open(h, trigger) {
  trigger ||= h.$('[data-action="previewFirstSpace"]');
  assert(trigger, 'the real app exposes a preview entry button');
  trigger.focus(); trigger.click(); await flush();
  return shown(h);
}
async function closePreview(h) {
  const close = shown(h).querySelector('[data-preview-close]');
  assert(close, 'the preview has its own close control'); close.click(); await flush(); assertClosed(h);
}
async function visitMenus(h) {
  for (const menu of previewMenus) {
    let dialog = shown(h);
    const button = dialog.querySelector('[data-preview-page="' + menu + '"]');
    assert(button, menu + ' preview is available'); button.click(); await flush(); dialog = shown(h);
    assert(dialog.textContent.trim().length > 60, menu + ' has visible preview content');
    assert.equal(dialog.querySelector('[data-action],[data-page]'), null, 'preview controls cannot use the live app dispatcher');
    const back = dialog.querySelector('[data-preview-page="home"]');
    assert(back, menu + ' provides a route back to preview home'); back.click(); await flush();
  }
}
function assertUnchanged(h, baseline, requestCount, deviceCount) {
  assert.deepEqual(h.persistent(), baseline, 'real data, selected space, route, and both storage areas stay unchanged');
  assert.equal(h.requests.length, requestCount, 'preview gestures make no HTTP request');
  assert.equal(h.deviceCalls.length, deviceCount, 'preview requests no location, vibration, permission, or external window');
}

test('guest opens six feature previews, closes, and returns focus without state or storage writes', async () => {
  const h = await harness();
  try {
    const trigger = h.$('[data-action="previewFirstSpace"]');
    const baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length;
    const initialPage = h.$('#page'), initialHTML = initialPage.innerHTML;
    await open(h, trigger); await visitMenus(h); await closePreview(h);
    assert.equal(h.w.document.activeElement, trigger); assert.equal(h.$('#page'), initialPage); assert.equal(initialPage.innerHTML, initialHTML);
    assertUnchanged(h, baseline, requestCount, deviceCount); h.assertNoErrors();
  } finally { h.close(); }
});

test('reopening preview resets to the initial connected-space home', async () => {
  const h = await harness();
  try {
    const first = await open(h), initial = first.textContent;
    first.querySelector('[data-preview-page="wallet"]').click(); await flush(); assert.notEqual(shown(h).textContent, initial);
    await closePreview(h); await open(h); assert.equal(shown(h).textContent, initial);
    assert.equal(shown(h).querySelectorAll('[data-preview-page]').length >= 6, true); await closePreview(h); h.assertNoErrors();
  } finally { h.close(); }
});

test('signed-in room data stays untouched and preview never displays actual names or records', async () => {
  const h = await harness();
  try {
    await h.signed(true); h.run("setPage('diary')"); const baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length;
    const pageNode = h.$('#page'), pageHTML = pageNode.innerHTML;
    h.run('actions.previewFirstSpace()'); await flush();
    for (const menu of ['home', ...previewMenus]) {
      if (menu !== 'home') shown(h).querySelector('[data-preview-page="' + menu + '"]').click();
      await flush(); assert.doesNotMatch(shown(h).textContent, /비공개/);
      assert(!shown(h).innerHTML.includes(room.id), 'preview never reads the real room identifier');
      if (menu !== 'home') shown(h).querySelector('[data-preview-page="home"]').click();
    }
    await closePreview(h); assert.equal(h.$('#page'), pageNode); assert.equal(pageNode.innerHTML, pageHTML);
    assertUnchanged(h, baseline, requestCount, deviceCount); h.assertNoErrors();
  } finally { h.close(); }
});

test('preview preserves an unsaved record form, selection, and original modal focus', async () => {
  const h = await harness();
  try {
    await h.signed(true); h.run('diaryForm()');
    const original = h.$('#v4form'), title = original.elements.title, body = original.elements.text;
    title.value = '작성 중인 비공개 초안QA'; body.value = '아직 저장하지 않은 본문QA'; body.focus(); body.setSelectionRange(3, 8);
    const markup = h.$('#sheetbody').innerHTML, classes = h.w.document.documentElement.className;
    const baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length;
    h.run('actions.previewFirstSpace()'); await flush(); await visitMenus(h); await closePreview(h);
    assert.equal(h.$('#v4form'), original); assert.equal(h.$('#sheetbody').innerHTML, markup); assert.equal(h.$('#sheet').hidden, false);
    assert.equal(title.value, '작성 중인 비공개 초안QA'); assert.equal(body.value, '아직 저장하지 않은 본문QA');
    assert.equal(h.w.document.activeElement, body); assert.equal(body.selectionStart, 3); assert.equal(body.selectionEnd, 8);
    assert.equal(h.$('#app').inert, true); assert.equal(!!h.$('#sheet').inert, false); assert.equal(h.w.document.documentElement.className, classes);
    assert.equal(h.confirmations.length, 0); assertUnchanged(h, baseline, requestCount, deviceCount); h.assertNoErrors();
  } finally { h.close(); }
});

test('Escape closes only preview and never invokes the underlying dirty-sheet confirmation', async () => {
  const h = await harness();
  try {
    await h.signed(true); h.run('diaryForm()'); const form = h.$('#v4form'); form.elements.title.value = '미저장 제목QA'; form.elements.title.focus();
    h.run('actions.previewFirstSpace()'); await flush();
    const event = h.key('Escape'); await flush(); assert.equal(event.defaultPrevented, true); assertClosed(h);
    assert.equal(h.$('#v4form'), form); assert.equal(h.$('#sheet').hidden, false); assert.equal(form.elements.title.value, '미저장 제목QA'); assert.equal(h.confirmations.length, 0);
    h.key('Escape'); await flush(); assert.equal(h.confirmations.length, 1); assert.equal(h.$('#sheet').hidden, true); h.assertNoErrors();
  } finally { h.close(); }
});

test('Tab and Shift+Tab stay inside preview even when an original sheet is open', async () => {
  const h = await harness();
  try {
    await h.signed(true); h.run('diaryForm();actions.previewFirstSpace()'); await flush();
    const dialog = shown(h), controls = Array.from(dialog.querySelectorAll('button,input,textarea,select,a[href],[tabindex]'))
      .filter(element => element.tabIndex >= 0 && !element.disabled && !element.closest('[hidden]'));
    assert(controls.length > 2); const first = controls[0], last = controls.at(-1);
    last.focus(); const forward = h.key('Tab'); assert(forward.defaultPrevented); assert.equal(h.w.document.activeElement, first);
    first.focus(); const backward = h.key('Tab', first, {shiftKey:true}); assert(backward.defaultPrevented); assert.equal(h.w.document.activeElement, last);
    assert.equal(h.$('#sheet').hidden, false); await closePreview(h); h.assertNoErrors();
  } finally { h.close(); }
});

test('pending invitation and entered login credentials survive preview without joining or preparing another invitation', async () => {
  const h = await harness({url:'https://ojjuda.kr/doori/#invite=' + inviteCode});
  try {
    if (!h.$('#accountForm')) { await h.run('account()'); await flush(); }
    const form = h.$('#accountForm'); assert(form, 'the actual login form is open');
    form.elements.email.value = 'preview-only@example.test'; form.elements.password.value = 'unsent-preview-password';
    const pending = h.w.sessionStorage.getItem(incomingKey), baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length;
    const trigger = h.$('#sheetbody [data-action="previewFirstSpace"]');
    await open(h, trigger); await visitMenus(h); h.key('Escape'); await flush();
    assertClosed(h); assert.equal(h.$('#accountForm'), form); assert.equal(form.elements.email.value, 'preview-only@example.test'); assert.equal(form.elements.password.value, 'unsent-preview-password');
    assert.equal(h.w.sessionStorage.getItem(incomingKey), pending); assert.equal(h.run('dooriPendingInvite().code'), inviteCode); assert.equal(h.w.document.activeElement, trigger);
    assertUnchanged(h, baseline, requestCount, deviceCount); assert.equal(h.requests.filter(request => request.action === 'join').length, 0); h.assertNoErrors();
  } finally { h.close(); }
});

test('incoming invitation acceptance sheet and code remain intact after preview', async () => {
  const h = await harness({url:'https://ojjuda.kr/doori/#invite=' + inviteCode});
  try {
    await h.signed(); await h.run('account()'); await flush(); const accept = h.$('#dooriAcceptInvite'); assert(accept);
    const baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length, markup = h.$('#sheetbody').innerHTML;
    await open(h, h.$('#sheetbody [data-action="previewFirstSpace"]')); await closePreview(h);
    assert.equal(h.$('#dooriAcceptInvite'), accept); assert.equal(h.$('#sheetbody').innerHTML, markup); assert.equal(accept.disabled, false);
    assert.equal(h.run('dooriPendingInvite().code'), inviteCode); assertUnchanged(h, baseline, requestCount, deviceCount); h.assertNoErrors();
  } finally { h.close(); }
});

test('outbound invitation preparation and typed manual code are preserved without another request', async () => {
  const h = await harness();
  try {
    await h.signed(); h.run('dooriConnectAccount()'); await flush();
    const form = h.$('#joinForm'), input = form.elements.code; input.value = 'c'.repeat(32);
    const own = h.run('dooriOwnInvite().code'); assert.equal(own, ownInviteCode);
    const baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length;
    await open(h, h.$('#sheetbody [data-action="previewFirstSpace"]')); await visitMenus(h); await closePreview(h);
    assert.equal(h.$('#joinForm'), form); assert.equal(input.value, 'c'.repeat(32)); assert.equal(h.run('dooriOwnInvite().code'), own);
    assertUnchanged(h, baseline, requestCount, deviceCount); h.assertNoErrors();
  } finally { h.close(); }
});

test('a restored but unresolved account can click the read-only preview without the login blocker', async () => {
  const h = await harness();
  try {
    h.w.localStorage.setItem(sessionKey, JSON.stringify({user:user.id, instance:'RESTORING', access:'mock', refresh:'mock', expires:Date.now()/1000 + 3600}));
    h.run('render()'); assert.equal(h.run('remote.user'), null); const baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length;
    await open(h); assert.equal(h.$('#dooriReconnect'), null); await visitMenus(h); await closePreview(h);
    assertUnchanged(h, baseline, requestCount, deviceCount); h.assertNoErrors();
  } finally { h.close(); }
});

test('account change during preview exposes no real name and closing does not lock the new account screen', async () => {
  const h = await harness();
  try {
    await h.signed(true); h.run('diaryForm()'); h.$('#v4form').elements.title.value = '다른 계정에 보이면 안 되는 초안QA';
    h.run('actions.previewFirstSpace()'); await flush();
    h.w.localStorage.removeItem(sessionKey);
    h.w.dispatchEvent(new h.w.StorageEvent('storage', {key:sessionKey, storageArea:h.w.localStorage})); await flush();
    assert.equal(h.run('remote.user'), null); assert.equal(h.$('#sheet').hidden, true);
    const dialog = h.$('#dooriFirstSpacePreview');
    if (dialog?.open) {
      assert.doesNotMatch(dialog.textContent, /비공개|다른 계정에/); await visitMenus(h); await closePreview(h);
    }
    assert.equal(!!h.$('#app').inert, false, 'the new guest screen must remain interactive');
    assert.equal(!!h.$('#sheet').inert, false); assert.doesNotMatch(h.$('#page').textContent, /비공개/); h.assertNoErrors();
  } finally { h.close(); }
});

test('native dialog cancel preserves the old sheet and a delayed close cannot dismiss a reopened preview', async () => {
  const h = await harness({nativeDialog:true});
  try {
    await h.signed(true); h.run('diaryForm()'); const form = h.$('#v4form'); form.elements.title.value = '원래 초안QA'; form.elements.title.focus();
    const baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length;
    h.run('actions.previewFirstSpace()'); await flush(); const first = shown(h);
    assert.equal(h.dialogCalls.filter(value => value === 'showModal').length, 1);
    assert.equal(h.$('#dooriFirstSpacePreviewLayer').classList.contains('doori-preview-fallback'), false);
    h.$('#left').focus(); assert(first.contains(h.w.document.activeElement), 'focus cannot escape the preview');
    const cancel = new h.w.Event('cancel', {cancelable:true}); first.dispatchEvent(cancel); assert(cancel.defaultPrevented);
    assert.equal(h.$('#v4form'), form); assert.equal(h.$('#sheet').hidden, false); assert.equal(h.w.document.activeElement, form.elements.title);
    h.run('actions.previewFirstSpace()'); const second = shown(h); assert.notEqual(second, first);
    await flush(); assert.equal(shown(h), second, 'the earlier native close event cannot close the new dialog');
    await closePreview(h); assert.equal(form.elements.title.value, '원래 초안QA'); assert.equal(h.$('#app').inert, true);
    assertUnchanged(h, baseline, requestCount, deviceCount); h.assertNoErrors();
  } finally { h.close(); }
});

(async () => {
  let failures = 0;
  for (const {name, fn} of cases) {
    try { await fn(); console.log('PASS ' + name); }
    catch (error) { failures++; console.error('FAIL ' + name + '\n' + error.stack); }
  }
  if (!cases.length) throw Error('Preview regression cases have not been added.');
  console.log(`${cases.length - failures}/${cases.length} preview regressions passed`);
  process.exitCode = failures ? 1 : 0;
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
