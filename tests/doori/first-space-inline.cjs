'use strict';
// Full-module DOM regression. All HTTP, device, and notification APIs are mocks.
// Requires Node 20+ and jsdom 26.x. Run from any directory:
//   npm install --prefix /tmp/doori-inline-qa --no-save jsdom@26.1.0
//   DOORI_TEST_NODE_MODULES=/tmp/doori-inline-qa/node_modules node tests/doori/first-space-inline.cjs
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

function snapshot(id = null, actor = user, spaces = []) {
  const selected = spaces.some(space => space.id === id);
  const date = new Date().toISOString().slice(0, 10);
  return {
    user:actor, spaces, pair:selected ? {id:room.id, partner} : null, pair_id:selected ? room.id : null,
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
  const errors = [], requests = [], deviceCalls = [], confirmations = [];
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
  // Timers are not advanced; inline navigation must never trigger a background poll as a side effect.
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
  let availableSpaces = options.hasRooms ? [room] : [];
  let actor = user;
  const response = data => ({ok:true, status:200, json:async () => structuredClone(data), text:async () => ''});
  w.fetch = async (url, init = {}) => {
    const pathname = new URL(url, w.location.href).pathname;
    const payload = JSON.parse(init.body || '{}');
    requests.push({pathname, ...payload});
    if (pathname.endsWith('/design-v4.txt')) return {ok:false};
    if (pathname.endsWith('/doori_spaces_ready')) return response(1);
    if (pathname.endsWith('/doori_members') && payload.action === 'requests') return response({incoming:[],outgoing:[]});
    if (pathname.endsWith('/auth/v1/token')) return response({access_token:'fake-login-token',refresh_token:'fake-login-refresh',user:actor,expires_in:3600});
    if (pathname.endsWith('/doori_cycle') && payload.action === 'state') return response({
      pair_id:payload.payload?.pair_id,
      mine:{settings:{cycle_days:28,period_days:5,prediction_enabled:false,rev:0},periods:[],intimacy:[],sharing:{periods:false,intimacy:false,rev:0}},
      partner:{...partner,settings:null,periods:[],intimacy:[],sharing:{periods:false,intimacy:false}}
    });
    if (pathname.endsWith('/doori_spaces')) {
      if (payload.action === 'state' || payload.action === 'status') return response(snapshot(payload.payload?.pair_id, actor, availableSpaces));
      if (payload.action === 'join') { availableSpaces = [room]; return response(snapshot(room.id, actor, availableSpaces)); }
      if (payload.action === 'invite') return response({code:ownInviteCode, expires_at:new Date(Date.now() + 900000).toISOString(), invite_version:ownInviteCode.repeat(2)});
    }
    throw Error('Unexpected HTTP request in inline-first-space regression: ' + pathname + ' ' + (payload.action || ''));
  };
  const run = source => vm.runInContext(source, context);
  // Follow the actual index.html script order and execute all Doori modules.
  const scripts = Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi))
    .map(match => new URL(match[1], w.location.href).pathname)
    .filter(source => source.startsWith('/features/doori/'));
  const inlineIndex = scripts.findIndex(source => source.endsWith('/first-space.js'));
  assert(inlineIndex >= 0, 'index.html must load the inline empty-space module');
  assert(inlineIndex < scripts.findIndex(source => source.endsWith('/spaces.js')), 'inline home helper loads before spaces rendering');
  assert(!scripts.some(source => source.endsWith('/preview.js')), 'the removed modal module is not loaded');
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
    w.fixture = snapshot(null, actor, availableSpaces);
    run('dooriActiveId=dooriGetSession().instance;apply(fixture);render()');
    if (selected) await run('dooriOpenSpace(' + JSON.stringify(room.id) + ')');
    // Let the account-level invitation badge read settle before measuring whether
    // navigating the inline empty notebook causes any new request.
    await flush();
  }
  function key(name, target = w.document.activeElement, extra = {}) {
    const event = new w.KeyboardEvent('keydown', {key:name, bubbles:true, cancelable:true, ...extra});
    (target || w.document).dispatchEvent(event);
    return event;
  }
  function assertNoErrors() { assert.deepEqual(errors, [], 'no runtime errors from actual modules'); }
  return {dom, w, run, $, requests, deviceCalls, confirmations, persistent, signed, key, assertNoErrors,
    changeActor(value) { actor = value; },
    close() { dom.window.close(); }};
}

const cases = [];
function test(name, fn) { cases.push({name, fn}); }
const panes = {
  diary:'아직 일기가 없어요.', album:'아직 사진이 없어요.', calendar:'등록된 일정이 없어요.',
  location:'위치 공유 꺼짐', radio:'아직 마음 기록이 없어요.', wallet:'내역이 없어요.'
};
function canvas(h) {
  const element = h.$('#dooriFirstSpaceCanvas');
  assert(element, 'the empty-space home is already visible inline');
  return element;
}
function noPreviewUI(h) {
  assert.equal(h.$('[data-action="previewFirstSpace"],#dooriFirstSpacePreview,#dooriFirstSpacePreviewLayer'), null);
  assert.equal(h.$('dialog[open]'), null);
  assert.doesNotMatch(h.$('#page').textContent, /미리보기|메뉴를 눌러 첫 화면을/);
}
function assertNoWrite(h, baseline, requestCount, deviceCount) {
  assert.deepEqual(h.persistent(), baseline, 'inline navigation preserves real records, route, selected space and storage');
  assert.equal(h.requests.length, requestCount, 'inline navigation makes no HTTP request');
  assert.equal(h.deviceCalls.length, deviceCount, 'inline navigation requests no location, vibration, permissions or external page');
}
async function submitLogin(h) {
  const form = h.$('#accountForm'); assert(form, 'the existing account form is shown');
  assert.equal(h.$('#sheetbody [data-action="previewFirstSpace"]'), null);
  form.elements.email.value = 'inline-test@example.test'; form.elements.password.value = 'fake-password';
  await form.onsubmit({preventDefault() {}}); await flush();
}

test('guest sees the first empty-space home directly; legacy demo remains available only from More', async () => {
  const h = await harness();
  try {
    assert.match(h.$('#page').textContent, /첫 공간을 만들어보세요/);
    const home = canvas(h);
    assert.equal(home.querySelectorAll('[data-action="firstSpacePage"]').length, 6);
    assert.equal(h.$('#page').querySelectorAll('[data-action="newSpace"]').length, 1);
    assert.equal(h.$('#page [data-action="openDemoSpace"]'), null);
    assert.doesNotMatch(home.textContent, /민준|지연|제주 여행|오늘도, 우리|먼저 둘러보세요/);
    assert.equal(h.$('#sheet').hidden, true); noPreviewUI(h);
    h.run("setPage('more')"); const demo = h.$('#page [data-action="openDemoSpace"]'); assert(demo, 'the saved guest notebook remains reachable');
    demo.click(); assert.equal(h.run('dooriDemoRoomOpen'), true); assert.match(h.$('#heading').textContent, /지연/); h.assertNoErrors();
  } finally { h.close(); }
});

test('all six empty panes stay inline and write nothing for guests and signed-in accounts without spaces', async () => {
  for (const signed of [false, true]) {
    const h = await harness();
    try {
      if (signed) { await h.signed(); assert.equal(h.run('remote.spaces.length'), 0); assert.equal(h.run('state.diaries.length'), 0); }
      const baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length;
      const main = h.$('#page'), initial = canvas(h).innerHTML;
      for (const [id, message] of Object.entries(panes)) {
        canvas(h).querySelector('[data-action="firstSpacePage"][data-id="' + id + '"]').click(); await flush();
        assert.equal(h.$('#page'), main); assert(canvas(h).textContent.includes(message), id + ' shows its empty state');
        assert.equal(h.$('#sheet').hidden, true); noPreviewUI(h);
        assert.doesNotMatch(canvas(h).textContent, /민준|지연|비공개일기QA|제주 여행/);
        const back = canvas(h).querySelector('[data-action="firstSpacePage"][data-id="home"]'); assert(back, 'there is an inline return route');
        back.click(); await flush(); assert.equal(canvas(h).innerHTML, initial);
      }
      assertNoWrite(h, baseline, requestCount, deviceCount); h.assertNoErrors();
    } finally { h.close(); }
  }
});

test('signed-in empty landing opens member search and keeps the existing invitation link available', async () => {
  const h = await harness();
  try {
    await h.signed(); assert.match(h.$('#page').textContent, /첫 공간을 만들어보세요/); canvas(h); noPreviewUI(h);
    h.$('#page [data-action="newSpace"]').click(); await flush();
    assert(h.$('#dooriMembersPanel')); h.$('#dooriMemberInviteLink').click(); await flush();
    assert(h.$('#dooriSendPanel')); assert(h.$('#joinForm')); assert.equal(h.run('dooriOwnInvite().code'), ownInviteCode);
    assert.equal(h.$('#sheetbody [data-action="previewFirstSpace"]'), null); assert.equal(h.requests.filter(request => request.action === 'invite').length, 1);
    const manual = h.$('#joinForm').elements.code; manual.value = 'c'.repeat(32); assert.equal(h.requests.filter(request => request.action === 'join').length, 0);
    h.run('close();render()'); h.$('#page [data-action="newSpace"]').click(); await flush();
    assert(h.$('#dooriMembersPanel')); h.$('#dooriMemberInviteLink').click(); await flush();
    assert.equal(h.run('dooriOwnInvite().code'), ownInviteCode); assert.equal(h.requests.filter(request => request.action === 'invite').length, 1); h.assertNoErrors();
  } finally { h.close(); }
});

test('existing space cards and active rooms keep their real records and feature routes', async () => {
  const h = await harness({hasRooms:true});
  try {
    await h.signed(); assert.equal(h.$('#dooriFirstSpaceCanvas'), null); assert.equal(h.$('#page').querySelectorAll('[data-action="openSpace"]').length, 1);
    assert.match(h.$('#page').textContent, /비공개상대이름QA/); noPreviewUI(h);
    await h.run('dooriOpenSpace(' + JSON.stringify(room.id) + ')');
    assert.equal(h.run('remote.pair.id'), room.id); assert.equal(h.$('#dooriFirstSpaceCanvas'), null);
    h.run("setPage('diary')"); assert.match(h.$('#page').textContent, /비공개일기QA/);
    for (const page of Object.keys(panes)) {
      h.run('setPage(' + JSON.stringify(page) + ')'); assert.equal(h.$('#dooriFirstSpaceCanvas'), null); assert.match(h.$('#heading').textContent, /비공개상대이름QA/);
    }
    // The selected room's calendar may load its own health records; settle that read
    // before proving that the unrelated empty-space action does nothing here.
    await flush();
    const baseline = h.persistent(), requestCount = h.requests.length, deviceCount = h.deviceCalls.length;
    h.run("actions.firstSpacePage('diary')"); await flush(); assertNoWrite(h, baseline, requestCount, deviceCount);
    assert.equal(h.run('state.diaries[0].title'), '비공개일기QA'); h.assertNoErrors();
  } finally { h.close(); }
});

test('received invitation survives login and connects only through the existing explicit accept button', async () => {
  const h = await harness({url:'https://ojjuda.kr/doori/#invite=' + inviteCode});
  try {
    if (!h.$('#accountForm')) { await h.run('account()'); await flush(); }
    const pending = h.w.sessionStorage.getItem(incomingKey); assert(pending); assert.equal(h.run('dooriPendingInvite().code'), inviteCode);
    await submitLogin(h); assert.equal(h.run('dooriPendingInvite().code'), inviteCode); assert.equal(h.requests.filter(request => request.action === 'join').length, 0);
    const accept = h.$('#dooriAcceptInvite'); assert(accept); assert.equal(h.$('#sheetbody [data-action="previewFirstSpace"]'), null);
    await accept.onclick(); await flush(); assert.equal(h.requests.filter(request => request.action === 'join').length, 1);
    assert.equal(h.run('remote.pair.id'), room.id); assert.equal(h.run('dooriPendingInvite()'), null); assert.equal(h.$('#dooriFirstSpaceCanvas'), null); h.assertNoErrors();
  } finally { h.close(); }
});

test('guest invitation CTA keeps the normal login path and resumes member search over the inline home', async () => {
  const h = await harness();
  try {
    canvas(h); h.$('#page [data-action="newSpace"]').click(); await flush();
    assert(h.$('#accountForm')); assert(h.$('#sheetbody a[href="https://ojjuda.kr/?auth=signup"]')); await submitLogin(h);
    assert.equal(h.run('remote.user.id'), user.id); assert.equal(h.run('remote.spaces.length'), 0); canvas(h);
    assert(h.$('#dooriMembersPanel')); noPreviewUI(h);
    h.run('close()'); assert.equal(h.$('#sheet').hidden, true); canvas(h);
    assert.equal(h.requests.filter(request => request.action === 'invite' || request.action === 'join').length, 0); h.assertNoErrors();
  } finally { h.close(); }
});

(async () => {
  let failures = 0;
  for (const {name, fn} of cases) {
    try { await fn(); console.log('PASS ' + name); }
    catch (error) { failures++; console.error('FAIL ' + name + '\n' + error.stack); }
  }
  console.log(`${cases.length - failures}/${cases.length} inline-first-space regressions passed`);
  process.exitCode = failures ? 1 : 0;
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
