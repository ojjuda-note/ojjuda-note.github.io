'use strict';
// Full-module connection-launcher regression. All rooms open only after an explicit selection.
// All HTTP, device, and notification APIs are mocks.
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
const selectionKey = 'doori.space.selection.v1';
const incomingKey = 'doori.invite.incoming.v1';
const inviteCode = 'a'.repeat(32);
const ownInviteCode = 'b'.repeat(32);
const user = {id:'00000000-0000-4000-8000-000000000001', name:'비공개내이름QA'};
const partner = {id:'00000000-0000-4000-8000-000000000002', name:'비공개상대이름QA'};
const room = {id:'10000000-0000-4000-8000-000000000001', partner, relation:'친구'};
const session = {user:user.id, instance:'QA-SESSION', access:'fake-test-token', refresh:'fake-refresh', expires:Date.now()/1000 + 3600};
const flush = () => new Promise(resolve => setImmediate(resolve));

function snapshot(id = null, actor = user, spaces = []) {
  const selected = spaces.find(space => space.id === id);
  const now = new Date(), date = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  return {
    user:actor, spaces, pair:selected ? {id:selected.id, partner:selected.partner, archived_at:selected.archived_at || null} : null, pair_id:selected?.id || null,
    version:id || 'list', records_version:id || 'list',
    location:{mine:false, theirs:false, points:[]}, hearts:[], invite_version:null, invite_expires_at:null,
    records:selected ? [
      {kind:'diaries', id:'private-diary', rev:1, data:{title:selected.diaryTitle || '비공개일기QA', date, text:'비공개본문QA', mood:'좋아요', comments:[]}},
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
  // Timers are not advanced; choosing/searching locally must not trigger a background poll.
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
  w.HTMLElement.prototype.scrollIntoView = function() {};
  if (options.initialSession) w.localStorage.setItem(sessionKey, JSON.stringify(session));
  if (options.storedSelection) w.sessionStorage.setItem(selectionKey, JSON.stringify({user:session.user, instance:session.instance, id:options.storedSelection}));
  let availableSpaces = options.spaces || (options.hasRooms ? [room] : []);
  let actor = user;
  let selectionFailure = false;
  const response = data => ({ok:true, status:200, json:async () => structuredClone(data), text:async () => ''});
  w.fetch = async (url, init = {}) => {
    const pathname = new URL(url, w.location.href).pathname;
    const payload = JSON.parse(init.body || '{}');
    requests.push({pathname, ...payload});
    if (options.allowPublicCatalogs && ['/games/certified-restaurants/restaurants.json','/games/festival-schedule/events.json','/features/doori/stays.json','/features/doori/walks.json','/features/doori/transit-stations.json','/features/date-guide/places.json','/features/date-guide/drives.json','/features/date-guide/exclusions.json'].includes(pathname)) {
      assert.equal(init.credentials, 'omit', 'public browsing never sends the private room credential');
      return response({version:1,restaurants:[],events:[],stays:[],walks:[],stations:[],places:[],drives:[],exclusions:[]});
    }
    if (pathname === '/shared/app-icons/calendar.json') {
      assert.equal(init.credentials, 'omit', 'public holiday dates never send a private room credential');
      return response(JSON.parse(fs.readFileSync(path.join(root, 'shared/app-icons/calendar.json'), 'utf8')));
    }
    if (pathname.endsWith('/design-v4.txt')) return {ok:false};
    if (pathname.endsWith('/doori_spaces_ready')) return response(1);
    if (pathname.endsWith('/doori_members') && payload.action === 'requests') return response(options.memberRequests || {incoming:[],outgoing:[]});
    if (pathname.endsWith('/auth/v1/token')) return response({access_token:'fake-login-token',refresh_token:'fake-login-refresh',user:actor,expires_in:3600});
    if (pathname.endsWith('/doori_cycle') && payload.action === 'state') return response({
      pair_id:payload.payload?.pair_id,
      mine:{settings:{cycle_days:28,period_days:5,prediction_enabled:false,rev:0},periods:[],intimacy:[],sharing:{periods:false,intimacy:false,rev:0}},
      partner:{...partner,settings:null,periods:[],intimacy:[],sharing:{periods:false,intimacy:false}}
    });
    if (pathname.endsWith('/doori_spaces')) {
      if (payload.action === 'state' || payload.action === 'status') {
        if (payload.payload?.pair_id && options.selectionGate) await options.selectionGate;
        if (payload.payload?.pair_id && selectionFailure) throw Error('연결 실패 QA');
        return response(snapshot(payload.payload?.pair_id, actor, availableSpaces));
      }
      if (payload.action === 'join') { availableSpaces = [room]; return response(snapshot(room.id, actor, availableSpaces)); }
      if (payload.action === 'invite') return response({code:ownInviteCode, expires_at:new Date(Date.now() + 900000).toISOString(), invite_version:ownInviteCode.repeat(2)});
    }
    throw Error('Unexpected HTTP request in dial-first regression: ' + pathname + ' ' + (payload.action || ''));
  };
  const run = source => vm.runInContext(source, context);
  // Follow the actual index.html script order and execute all Doori modules.
  const scripts = Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi))
    .map(match => new URL(match[1], w.location.href).pathname)
    .filter(source => source.startsWith('/features/doori/') || source === '/shared/brand/doori-outings.js');
  const dialIndex = scripts.findIndex(source => source.endsWith('/dial.js'));
  assert(dialIndex >= 0, 'index.html must load the dial selector');
  assert(dialIndex > scripts.findIndex(source => source.endsWith('/members.js')), 'dial reuses existing space and membership actions');
  assert(dialIndex < scripts.findIndex(source => source.endsWith('/start.js')), 'dial clears stale room selection before the first request');
  assert(!scripts.some(source => source.endsWith('/first-space.js')), 'the sample landing is no longer loaded');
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
    const previous = run('dooriGetSession()?.user');
    w.localStorage.setItem(sessionKey, JSON.stringify({...session,user:actor.id,instance:actor.id===user.id?session.instance:'QA-'+actor.id}));
    if (previous && previous !== actor.id) run('dooriClearDisplay()');
    w.fixture = snapshot(null, actor, availableSpaces);
    run('dooriActiveId=dooriGetSession().instance;apply(fixture);render()');
    if (selected) await run('dooriOpenSpace(' + JSON.stringify(room.id) + ')');
    // Let the account-level invitation badge read settle before measuring whether
    // navigating the dial causes any new request.
    await flush();
  }
  function key(name, target = w.document.activeElement, extra = {}) {
    const event = new w.KeyboardEvent('keydown', {key:name, bubbles:true, cancelable:true, ...extra});
    (target || w.document).dispatchEvent(event);
    return event;
  }
  function assertNoErrors() { assert.deepEqual(errors, [], 'no runtime errors from actual modules'); }
  return {dom, w, run, $, requests, deviceCalls, confirmations, persistent, signed, key, assertNoErrors,
    changeActor(value,spaces) { actor = value; if (spaces) availableSpaces=spaces; },
    failSelection(value) { selectionFailure=value; },
    close() { dom.window.close(); }};
}

const cases = [];
function test(name, fn) { cases.push({name, fn}); }
const panes = {
  diary:'아직 일기가 없어요.', album:'아직 사진이 없어요.', calendar:'등록된 일정이 없어요.',
  location:'위치 공유 꺼짐', radio:'아직 마음 기록이 없어요.', wallet:'내역이 없어요.'
};
function dial(h) {
  const element = h.$('.doori-dial-page');
  assert(element, 'the dial is the first page');
  assert(h.w.document.body.classList.contains('doori-dial-mode'));
  return element;
}
function noPreviewUI(h) {
  assert.equal(h.$('[data-action="previewFirstSpace"],#dooriFirstSpacePreview,#dooriFirstSpacePreviewLayer,#dooriFirstSpaceCanvas'), null);
  assert.equal(h.$('dialog[open]'), null);
  assert.doesNotMatch(h.$('#page').textContent, /미리보기|메뉴를 눌러 첫 화면을/);
}
function assertNoWrite(h, baseline, requestCount, deviceCount) {
  assert.deepEqual(h.persistent(), baseline, 'dial navigation preserves real records, route, selected space and storage');
  assert.equal(h.requests.length, requestCount, 'local selection and search make no HTTP request');
  assert.equal(h.deviceCalls.length, deviceCount, 'dial navigation requests no location, vibration, permissions or external page');
}
async function submitLogin(h) {
  const form = h.$('#accountForm'); assert(form, 'the existing account form is shown');
  assert.equal(h.$('#sheetbody [data-action="previewFirstSpace"]'), null);
  form.elements.email.value = 'inline-test@example.test'; form.elements.password.value = 'fake-password';
  await form.onsubmit({preventDefault() {}}); await flush();
}

test('guest and signed-in empty accounts see one add button with no fake people, sample or private records', async () => {
  for (const signed of [false, true]) {
    const h = await harness();
    try {
      if (signed) await h.signed();
      const home = dial(h);
      assert.equal(h.$('#heading').textContent,'오쭈다 같이');
      assert.equal(h.w.document.querySelectorAll('ojjuda-outings[variant="banners"]').length,1,'one set of outing banners');
      assert.deepEqual([...h.$('.doori-outings').querySelectorAll('.doori-outing-label')].map(item=>item.textContent),['인증맛집','축제일정','데이트코스','자동추천']);
      assert.match(home.querySelector('.doori-launcher-toolbar h2').textContent, /연결 0/);
      assert.equal(home.querySelector('.doori-dial-intro'),null,'launcher opens directly with functional selection controls');
      assert.equal(home.querySelectorAll('.doori-dial-add[data-action="newSpace"]').length, 1);
      assert.equal(home.querySelectorAll('.doori-dial-contact').length, 0);
      assert.equal(h.$('#nav').hidden, true);
      assert.equal(h.$('header [aria-label="사람 추가"]'), null, 'the add action is not duplicated in the header');
      assert(h.$('header [aria-label="설정"]'));
      assert.equal(h.$('.dc-entry'), null, 'the outing banner does not duplicate the former planner promotion');
      assert.equal(h.$('#sheet').hidden, true);
      assert.equal(h.$('#page [data-action="openDemoSpace"]'), null);
      assert.doesNotMatch(home.textContent, /민준|지연|비공개일기QA|제주 여행|오늘도, 우리/);
      noPreviewUI(h); h.assertNoErrors();
    } finally { h.close(); }
  }
});

test('outing banners open automatic planning without selecting or reading a private room', async () => {
  const h = await harness({spaces:[room],allowPublicCatalogs:true});
  try {
    await h.signed();
    const nav = h.$('.doori-outings-banners'); assert(nav);
    assert.deepEqual(Array.from(nav.querySelectorAll('.doori-outing-label'),node=>node.textContent),['인증맛집','축제일정','데이트코스','자동추천']);
    const covers=Array.from(nav.querySelectorAll('.agit-life-art img'),img=>img.getAttribute('src'));
    assert.deepEqual(covers,[
      '/features/home/daily-restaurants.webp','/features/home/daily-festival.webp',
      '/features/home/theme-illustrations/valentine.webp','/features/home/daily-itinerary.webp'
    ]);
    assert.equal(nav.querySelectorAll('.agit-life-title small').length,4);
    assert.deepEqual(Array.from(nav.querySelectorAll('a'),node=>new URL(node.href).pathname),['/world.html','/games/festival-schedule/index.html','/date/']);
    for (const link of nav.querySelectorAll('a')) assert.equal(new URL(link.href).searchParams.get('from'),'together');
    const before = h.persistent();
    nav.querySelector('[data-action="datePlanner"]').click(); await flush(); await flush();
    assert.equal(h.run('current'),'date'); assert(h.$('#dooriDateForm'));
    assert.equal(h.$('#sheet').hidden,true,'opening recommendations does not show a login or consent dialog');
    assert.equal(h.run('remote.pair'),null);
    assert.equal(h.requests.filter(request=>request.pathname.endsWith('/doori_spaces') && request.payload?.pair_id).length,0);
    h.$('#left').click(); await flush(); dial(h);
    assert.equal(h.persistent().remote,before.remote,'returning preserves the existing connection list');
    assert.equal(h.persistent().selection,before.selection,'no private room was implicitly selected');
    h.assertNoErrors();
  } finally { h.close(); }
});

test('saved guest notebook remains reachable from settings and can return to the dial', async () => {
  const h = await harness();
  try {
    h.$('header [aria-label="설정"]').click();
    assert.equal(h.run('current'), 'more');
    assert(!h.w.document.body.classList.contains('doori-dial-mode'));
    assert.equal(h.$('#nav').hidden, false);
    const demo = h.$('#page [data-action="openDemoSpace"]'); assert(demo);
    demo.click(); assert.equal(h.run('dooriDemoRoomOpen'), true); assert.match(h.$('#heading').textContent, /지연/);
    assert(h.$('#nav [data-page="diary"]'), 'the room keeps a direct route to the shared diary');
    await h.run('actions.dial()'); dial(h);
    assert.equal(h.run('dooriDemoRoomOpen'), false); h.assertNoErrors();
  } finally { h.close(); }
});

test('add opens member search and keeps reusable invitation links without connecting implicitly', async () => {
  const h = await harness();
  try {
    await h.signed(); dial(h); noPreviewUI(h);
    h.$('.doori-dial-add').click(); await flush();
    assert(h.$('#dooriMembersPanel'));
    assert.equal(h.requests.filter(request => ['invite','join','request','accept'].includes(request.action)).length, 0);
    h.$('#dooriMemberInviteLink').click(); await flush();
    assert(h.$('#dooriSendPanel')); assert(h.$('#joinForm')); assert.equal(h.run('dooriOwnInvite().code'), ownInviteCode);
    assert.equal(h.requests.filter(request => request.action === 'invite').length, 1);
    const manual = h.$('#joinForm').elements.code; manual.value = 'c'.repeat(32);
    assert.equal(h.requests.filter(request => request.action === 'join').length, 0);
    h.run('close();render()'); h.$('.doori-dial-add').click(); await flush();
    h.$('#dooriMemberInviteLink').click(); await flush();
    assert.equal(h.run('dooriOwnInvite().code'), ownInviteCode);
    assert.equal(h.requests.filter(request => request.action === 'invite').length, 1); h.assertNoErrors();
  } finally { h.close(); }
});

test('Back from room settings closes only its editor, respects a draft, and Forward reopens it', async () => {
  const h=await harness({spaces:[room]});
  try {
    await h.signed(true);h.$('#nav [data-page="more"]').click();
    const wait=()=>new Promise(resolve=>h.w.addEventListener('popstate',resolve,{once:true}));
    const before=h.w.history.length;
    h.$('[data-action="profile"]').click();h.$('[data-action="profile"]').click();
    assert.equal(h.w.history.length,before+1);
    const field=h.$('#f_motto');field.value='보존할 초안';
    h.w.confirm=()=>false;
    let movement=wait();h.w.history.back();await movement;
    assert.equal(h.$('#sheet').hidden,false);assert.equal(field.value,'보존할 초안');
    h.w.confirm=()=>true;
    movement=wait();h.w.history.back();await movement;
    assert.equal(h.$('#sheet').hidden,true);assert.equal(h.run('current'),'more');
    movement=wait();h.w.history.forward();await movement;
    assert.equal(h.$('#sheet').hidden,false);assert.notEqual(h.$('#f_motto').value,'보존할 초안');
    movement=wait();h.$('#sheet [data-action="close"]').click();await movement;
    assert.equal(h.run('current'),'more');
    movement=wait();h.w.history.back();await movement;assert.equal(h.run('current'),'home');
  } finally {h.close();}
});

test('selecting a person loads only that room and settings returns to a record-free dial', async () => {
  const other = {id:'10000000-0000-4000-8000-000000000003', partner:{id:'00000000-0000-4000-8000-000000000003',name:'다른상대QA'}, diaryTitle:'다른사람일기QA'};
  const h = await harness({spaces:[room,other]});
  try {
    await h.signed(); dial(h);
    assert.equal(h.$('#page').querySelectorAll('.doori-dial-contact').length, 2);
    assert.doesNotMatch(h.$('#page').textContent, /비공개일기QA|다른사람일기QA|비공개공간문구QA/);
    h.$('.doori-dial-contact[data-id="'+room.id+'"]').click(); await flush();
    assert.equal(h.run('remote.pair.id'), room.id);
    assert(!h.w.document.body.classList.contains('doori-dial-mode'));
    assert.equal(h.$('#nav').hidden, false);
    assert(h.$('#nav [data-page="diary"]'), 'the room keeps a direct route to the shared diary');
    // Additional tools remain reachable from the room settings.
    h.run("setPage('diary')"); assert.match(h.$('#page').textContent, /비공개일기QA/);
    assert.doesNotMatch(h.$('#page').textContent, /다른사람일기QA/);
    for (const target of Object.keys(panes)) {
      h.run('setPage('+JSON.stringify(target)+')');
      assert.equal(h.$('.doori-dial-page'), null); assert.match(h.$('#heading').textContent, /비공개상대이름QA/);
    }
    await flush();
    h.run("setPage('more')"); const back = h.$('#page [data-action="dial"]');
    assert.match(back.textContent, /공간 전환|다이얼/); back.click(); await flush(); dial(h);
    assert.equal(h.run('remote.pair'), null); assert.equal(h.run('state.diaries.length'), 0);
    assert.doesNotMatch(h.$('#page').textContent, /비공개일기QA|비공개공간문구QA/);
    h.$('.doori-dial-contact[data-id="'+other.id+'"]').click(); await flush();
    assert.equal(h.run('remote.pair.id'), other.id);
    h.run("setPage('diary')"); assert.match(h.$('#page').textContent, /다른사람일기QA/);
    assert.doesNotMatch(h.$('#page').textContent, /비공개일기QA/);
    const reads = h.requests.filter(request => request.pathname.endsWith('/doori_spaces') && request.action === 'state');
    assert.deepEqual(reads.map(request => request.payload.pair_id), [room.id,null,other.id]); h.assertNoErrors();
  } finally { h.close(); }
});

test('all fifty-two connections are directly available and searched locally; only the chosen room is requested', async () => {
  const spaces = Array.from({length:52},(_,index) => ({id:'room-'+index,partner:{id:'person-'+index,name:index===51?'<img src=x onerror=alert(1)> 긴 이름':'연결된 사람 '+(index+1)}}));
  const h = await harness({spaces});
  try {
    await h.signed();
    const banners=h.$('ojjuda-outings[variant="banners"]');
    assert(banners.compareDocumentPosition(h.$('.doori-launcher-people')) & h.w.Node.DOCUMENT_POSITION_FOLLOWING);
    assert.equal(new URL(h.$('header .doori-agit-return').href).search,'?tab=hub');
    assert.equal(dial(h).querySelectorAll('.doori-dial-contact').length,52);
    assert([...dial(h).querySelectorAll('.doori-dial-contact')].every(control=>control.dataset.action==='openSpace'), 'every person opens with a single tap');
    const baseline=h.persistent(),requestCount=h.requests.length,deviceCount=h.deviceCalls.length;
    const input=h.$('.doori-launcher-search input'); assert(input); input.focus();
    const search=value=>{input.value=value;input.dispatchEvent(new h.w.Event('input',{bubbles:true}));assert.equal(h.w.document.activeElement,input);};
    search('연결된 사람 50');
    assert.equal(h.$('.doori-launcher-people').querySelectorAll('.doori-dial-contact').length,1);
    assert.equal(h.$('.doori-launcher-people .doori-dial-contact').dataset.id,'room-49');
    assert.equal(dial(h).querySelectorAll('.doori-dial-contact').length,1);
    search('없는 이름'); assert(h.$('.doori-launcher-people .doori-dial-empty'));
    assert.equal(h.$('.doori-launcher-people').querySelectorAll('.doori-dial-contact').length,0);
    search('<img');
    const escaped=h.$('.doori-launcher-people .doori-dial-contact');assert.equal(escaped.querySelector('img'),null);
    assert.equal(escaped.title,spaces[51].partner.name);
    assert.equal(escaped.querySelector('.doori-dial-person-name').textContent,spaces[51].partner.name);
    assert.equal(escaped.getAttribute('aria-label'),spaces[51].partner.name+'님과 둘만의 공간 열기');
    search(''); assert.equal(dial(h).querySelectorAll('.doori-dial-contact').length,52);
    assert.equal(dial(h).querySelectorAll('.doori-dial-contact').length,52);
    assertNoWrite(h,baseline,requestCount,deviceCount);
    search('연결된 사람 50');h.$('.doori-launcher-people .doori-dial-contact').click();await flush();
    assert.equal(h.run('remote.pair.id'),'room-49');
    const reads=h.requests.filter(item=>item.pathname.endsWith('/doori_spaces')&&item.action==='state');
    assert.deepEqual(reads.map(item=>item.payload.pair_id),['room-49']);
    assert.equal(h.requests.filter(item=>['invite','join','accept','request'].includes(item.action)).length,0);
    await h.run('actions.dial()');await flush();
    assert.equal(h.$('.doori-dial-contact').dataset.id,'room-49');
    assert.equal(h.$('.doori-launcher-search input').value,''); h.assertNoErrors();
  } finally { h.close(); }
});

test('inline search handles compatibility characters and old page handlers cannot alter a replacement account', async () => {
  const spaces=[{id:'room-0',partner:{id:'person-0',name:'ＡＢＣ 친구'}},{id:'room-1',partner:{id:'person-1',name:'다른 사람'}}];
  const h=await harness({spaces});
  try {
    await h.signed();const baseline=h.persistent(),requestCount=h.requests.length,deviceCount=h.deviceCalls.length;
    const input=h.$('.doori-launcher-search input'); input.value='abc';input.oninput();
    assert.equal(h.$('.doori-launcher-people .doori-dial-contact').dataset.id,'room-0');
    assertNoWrite(h,baseline,requestCount,deviceCount);
    const oldHandler=input.oninput,oldChoice=h.$('.doori-launcher-people .doori-dial-contact');
    h.changeActor({id:'account-b',name:'새 계정'},[{id:'room-b',partner:{id:'person-b',name:'새 사람'}}]);await h.signed();
    const after=h.persistent(),requestsAfter=h.requests.length;
    input.value='이전';oldHandler();oldChoice.click();await flush();
    assert.deepEqual(h.persistent(),after);assert.equal(h.requests.length,requestsAfter);
    assert.equal(h.run('remote.pair'),null);assert.equal(h.$('.doori-dial-contact').dataset.id,'room-b');
    assert.doesNotMatch(h.$('#page').textContent,/ＡＢＣ|다른 사람/);h.assertNoErrors();
  } finally {h.close();}
});

test('only successful explicit selections become the eight recent rooms, without storing names or records', async () => {
  const spaces=Array.from({length:12},(_,index)=>({id:'room-'+index,partner:{id:'person-'+index,name:'사람 '+index}}));
  const h=await harness({spaces});
  try {
    await h.signed();h.failSelection(true);
    await h.run('actions.openSpace("room-9")');await flush();
    assert.equal(h.w.sessionStorage.getItem('doori.dial.recent.v1:'+user.id),null);
    h.failSelection(false);
    for(let index=0;index<10;index++) {
      await h.run('actions.openSpace('+JSON.stringify('room-'+index)+')');
      await h.run('actions.dial()');
    }
    await flush();
    const saved=JSON.parse(h.w.sessionStorage.getItem('doori.dial.recent.v1:'+user.id));
    assert.deepEqual(saved,{user:user.id,ids:['room-9','room-8','room-7','room-6','room-5','room-4','room-3','room-2']});
    assert.equal(h.$('.doori-dial-contact').dataset.id,'room-9');
    const ordered=JSON.parse(h.run('JSON.stringify(dooriDialContacts(dooriDialSpaces()).map(space=>space.id))'));
    assert.deepEqual(ordered,[...saved.ids,'room-0','room-1','room-10','room-11']);
    h.w.sessionStorage.setItem('doori.dial.recent.v1:'+user.id,JSON.stringify({user:user.id,ids:['foreign-room','room-10']}));
    const filtered=JSON.parse(h.run('JSON.stringify(dooriDialContacts(dooriDialSpaces()).map(space=>space.id))'));
    assert.equal(filtered[0],'room-10');assert(!filtered.includes('foreign-room'));h.assertNoErrors();
  } finally {h.close();}
});

test('account changes isolate recent rooms and invalidate the previous directory handlers', async () => {
  const spaces=Array.from({length:12},(_,index)=>({id:'a-room-'+index,partner:{id:'a-person-'+index,name:'이전 계정 사람 '+index}}));
  const other={id:'00000000-0000-4000-8000-000000000005',name:'다른 계정'};
  const otherSpaces=Array.from({length:12},(_,index)=>({id:'b-room-'+index,partner:{id:'b-person-'+index,name:'현재 계정 사람 '+index}}));
  const h=await harness({spaces});
  try {
    await h.signed();await h.run('actions.openSpace("a-room-10")');await h.run('actions.dial()');await flush();
    const stored=h.w.sessionStorage.getItem('doori.dial.recent.v1:'+user.id);assert(stored);
    h.run('actions.dialDirectory()');
    const oldInput=h.$('.doori-dial-search input'),oldHandler=oldInput.oninput,oldChoice=h.$('.doori-dial-person');
    h.changeActor(other,otherSpaces);await h.signed();
    const requestCount=h.requests.length;
    oldInput.value='이전';oldHandler();oldChoice.click();await flush();
    assert.equal(h.requests.length,requestCount);assert.equal(h.run('remote.pair'),null);
    assert.equal(h.w.sessionStorage.getItem('doori.dial.recent.v1:'+other.id),null);
    assert.equal(h.w.sessionStorage.getItem('doori.dial.recent.v1:'+user.id),stored);
    assert.equal(h.$('.doori-dial-contact').dataset.id,'b-room-0');
    assert.doesNotMatch(h.$('#page').textContent,/이전 계정 사람/);
    h.run('actions.dialDirectory()');
    assert.equal(h.$('.doori-dial-people').querySelectorAll('.doori-dial-person').length,12);
    assert.doesNotMatch(h.$('.doori-dial-people').textContent,/이전 계정 사람/);
    h.assertNoErrors();
  } finally {h.close();}
});

test('a delayed room selection acknowledges the click immediately and blocks duplicate actions', async () => {
  let release;
  const selectionGate = new Promise(resolve => { release=resolve; });
  const h = await harness({hasRooms:true,selectionGate});
  try {
    await h.signed(); h.$('.doori-dial-contact').click(); await flush();
    const home=dial(h);
    assert.match(home.querySelector('[role="status"]').textContent,/공간을 여는 중이에요/);
    assert.equal(home.getAttribute('aria-busy'),'true');
    assert([...home.querySelectorAll('button')].every(button=>button.disabled));
    assert.equal(h.run('remote.pair'),null); assert.equal(h.run('state.diaries.length'),0);
    h.$('.doori-dial-contact').click(); h.$('.doori-dial-add').click(); await flush();
    assert.equal(h.requests.filter(item=>item.action==='state').length,1);
    assert.equal(h.$('#sheet').hidden,true);
    release(); await flush();
    assert.equal(h.run('remote.pair.id'),room.id); assert.equal(h.$('.doori-dial-page'),null); h.assertNoErrors();
  } finally { release(); h.close(); }
});

test('pending connection requests remain visible on the dial and require explicit acceptance', async () => {
  const h = await harness({memberRequests:{incoming:[{id:'request-one',user_id:partner.id,name:partner.name}],outgoing:[]}});
  try {
    await h.signed(); const request = h.$('.doori-dial-requests'); assert(request);
    assert.match(request.textContent, /연결 요청/);
    assert.equal(request.querySelector('[data-doori-request-count]').textContent,'1');
    assert.equal(request.querySelector('[data-doori-request-count]').hidden,false);
    request.click(); await flush();
    assert(h.$('#dooriMembersPanel')); assert(h.$('[data-member-action="accept"]'));
    assert.equal(h.requests.filter(item=>['accept','request','join','invite'].includes(item.action)).length,0);
    assert.equal(h.run('remote.pair'),null); h.assertNoErrors();
  } finally { h.close(); }
});

test('archived spaces stay collapsed below the dial and preserve read-only records and the return action', async () => {
  const archived = {...room,archived_at:'2026-01-01T00:00:00Z'};
  const h = await harness({spaces:[archived]});
  try {
    await h.signed(); const home = dial(h);
    assert.equal(home.querySelectorAll('.doori-dial-contact').length,0);
    const archive = h.$('.doori-dial-archive'); assert(archive); assert.equal(archive.open,false);
    assert.match(archive.querySelector('summary').textContent,/보관된 공간/);
    archive.open=true; archive.querySelector('[data-action="openSpace"]').click(); await flush();
    assert.equal(h.run('dooriArchiveOpen()'),true);
    h.run("setPage('diary')"); assert.match(h.$('#page').textContent,/비공개일기QA/);
    assert.equal(h.$('#right').hidden,true);
    h.run("setPage('more')"); const back=h.$('#page [data-action="dial"]'); assert(back);
    assert.equal(h.$('#page [data-action="newSpace"]'),null, 'archived room remains read-only');
    back.click(); await flush(); dial(h);
    assert.equal(h.run('remote.pair'),null); assert.equal(h.run('state.diaries.length'),0);
    assert.equal(h.requests.filter(item=>['put','remove','heart','location','join'].includes(item.action)).length,0); h.assertNoErrors();
  } finally { h.close(); }
});

test('a fresh app with a remembered room reads the connection list before any private room records', async () => {
  const h = await harness({hasRooms:true,initialSession:true,storedSelection:room.id});
  try {
    await flush(); dial(h);
    assert.equal(h.run('remote.user.id'),user.id); assert.equal(h.run('remote.pair'),null);
    assert.equal(h.run('dooriSelectedSpace'),null); assert.equal(h.w.sessionStorage.getItem(selectionKey),null);
    assert.equal(h.run('state.diaries.length'),0);
    assert.doesNotMatch(h.$('#page').textContent,/비공개일기QA|비공개공간문구QA/);
    const reads=h.requests.filter(item=>item.pathname.endsWith('/doori_spaces') && item.action==='state');
    assert.equal(reads.length,1); assert.equal(reads[0].payload.pair_id,null); h.assertNoErrors();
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
    assert.equal(h.run('remote.pair.id'), room.id); assert.equal(h.run('dooriPendingInvite()'), null); assert.equal(h.$('.doori-dial-page'), null); h.assertNoErrors();
  } finally { h.close(); }
});

test('guest add keeps the normal login path and resumes member search over the dial', async () => {
  const h = await harness();
  try {
    dial(h); h.$('.doori-dial-add').click(); await flush();
    assert(h.$('#accountForm')); assert(h.$('#sheetbody a[href="https://ojjuda.kr/?auth=signup"]')); await submitLogin(h);
    assert.equal(h.run('remote.user.id'), user.id); assert.equal(h.run('remote.spaces.length'), 0); dial(h);
    assert(h.$('#dooriMembersPanel')); noPreviewUI(h);
    h.run('close()'); assert.equal(h.$('#sheet').hidden, true); dial(h);
    assert.equal(h.requests.filter(request => request.action === 'invite' || request.action === 'join').length, 0); h.assertNoErrors();
  } finally { h.close(); }
});

(async () => {
  let failures = 0;
  for (const {name, fn} of cases) {
    try { await fn(); console.log('PASS ' + name); }
    catch (error) { failures++; console.error('FAIL ' + name + '\n' + error.stack); }
  }
  console.log(`${cases.length - failures}/${cases.length} launcher regressions passed`);
  process.exitCode = failures ? 1 : 0;
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
