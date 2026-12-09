// 공원은 회원이 위치를 따로 끄지 않았으면 들어올 때 스스로 GPS를 한 번 잡는다.
// 안드로이드 TWA·웹뷰는 위치를 허용해 두어도 permissions.query가 'prompt'로 답하므로
// 그 답으로 시도를 막지 않고, 거절·실패는 같은 화면에서 되풀이하지 않는다.
// 설정의 '내 위치'는 글을 쓰지 않고도 같은 스위치를 켜고 끈다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const member = {user:{id:'12345678-1234-4123-8123-123456789abc'}};
const parkKey = id => `ojjuda.park.location-enabled:${id}`;
const parkStored = (w, id) => JSON.parse(w.localStorage.getItem(parkKey(id)) || 'null');

async function fixture(t, {permission='prompt', geo='ok', session:startSession=member, scripts=['note/preview.js','park/integration.js']} = {}) {
  const dom = new JSDOM(read('park/index.html'), {
    url:'https://fixture.test/park/', runScripts:'outside-only', pretendToBeVisual:true
  });
  const w = dom.window, doc = w.document;
  // Park's settings report their state through a MutationObserver; stop it before
  // the fixture window closes so its queued microtask cannot outlive the test.
  const observers = new Set(), NativeMutationObserver = w.MutationObserver;
  w.MutationObserver = class extends NativeMutationObserver {
    constructor(callback) { super(callback); observers.add(this); }
    disconnect() { observers.delete(this); super.disconnect(); }
  };
  t.after(() => { for (const observer of observers) observer.disconnect(); dom.window.close(); });
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollTo = () => {};
  w.matchMedia = () => ({matches:false, addEventListener(){}, removeEventListener(){}});
  let session = startSession, authChanged = null;
  const calls = {position:0, feeds:[], parkPreference:[]};
  Object.defineProperty(w.navigator, 'permissions', {configurable:true,
    value:{query:async () => ({state:permission, addEventListener(){}, removeEventListener(){}})}});
  Object.defineProperty(w.navigator, 'geolocation', {configurable:true, value:{
    getCurrentPosition(ok, fail) {
      calls.position++;
      if (geo === 'ok') queueMicrotask(() => ok({coords:{latitude:36.3501,longitude:127.4311,accuracy:25},timestamp:Date.now()}));
      else queueMicrotask(() => fail({code:geo === 'denied' ? 1 : 3, message:'failed'}));
    },
    watchPosition(ok, fail) { calls.position++; return 1; },
    clearWatch() {}
  }});
  const client = {
    auth:{
      onAuthStateChange(callback) {authChanged = callback;},
      async getSession() {return {data:{session}};}
    },
    async rpc(name, args) {
      if (name === 'park_guardian_location_allowed') return {data:true};
      if (name === 'ojjuda_park_location_preference') {calls.parkPreference.push({...args});return {data:null};}
      return {data:null};
    },
    from: () => ({select: () => ({eq: () => ({maybeSingle:async () => ({data:null})})})}),
    schema: () => ({rpc:async (name, args) => {
      if (['list_cards','guest_card_feed'].includes(name)) calls.feeds.push({name, args:{...args}});
      return {data: name === 'get_note_state' ? {} : []};
    }})
  };
  w.OJJUDA_CONFIG = {supabaseUrl:'https://fixture.test',supabaseKey:'fixture'};
  w.supabase = {createClient:() => client};
  const run = code => new vm.Script(code).runInContext(dom.getInternalVMContext());
  run(read('shared/location/location.js'));
  for (const file of scripts) run(read(file));
  const settle = async (turns = 25) => {
    for (let i = 0; i < turns; i++) await new Promise(resolve => w.setTimeout(resolve, 0));
  };
  const until = async (check, turns = 60) => {
    for (let i = 0; i < turns; i++) {
      if (check()) return true;
      await new Promise(resolve => w.setTimeout(resolve, 10));
    }
    return check();
  };
  await settle();
  return {dom,w,doc,calls,settle,until,
    run,
    positionedFeeds: () => calls.feeds.filter(({args}) => args.p_lat != null),
    buttons: () => [...doc.querySelectorAll('#feed-list button')].map(button => button.textContent),
    async changeUser(next) {session = next;authChanged(next ? 'SIGNED_IN' : 'SIGNED_OUT', next);await settle();}};
}

test('공원에 들어오면 위치를 끄지 않은 회원은 prompt 답에도 GPS를 한 번 잡는다', async t => {
  const f = await fixture(t);
  assert.equal(f.calls.position, 1, 'the park asks for a fix without a tap');
  assert.ok(await f.until(() => f.positionedFeeds().length > 0), 'the feed is reloaded with the fix');
  await f.run('loadFeed(false, true)'); await f.settle();
  assert.equal(f.calls.position, 1, 'the same screen does not ask twice by itself');
  assert.equal(parkStored(f.w, member.user.id), null, 'an automatic fix is not a saved turn-off or turn-on');
});

test('위치를 거절하면 스스로 되풀이하지 않고 위치 확인 버튼을 남긴다', async t => {
  const f = await fixture(t, {geo:'denied'});
  assert.equal(f.calls.position, 1);
  await f.run('loadFeed(false, true)'); await f.settle();
  assert.equal(f.calls.position, 1, 'a refused ask is not repeated by itself');
  f.doc.querySelector('[data-sort="nearby"]').click(); await f.settle();
  assert.equal(f.buttons().includes('위치 확인'), true, 'the member is left a way to ask directly');
});

test('공원 설정의 내 위치에서 위치를 끄고 켤 수 있다', async t => {
  const f = await fixture(t);
  assert.equal(f.w.OjjudaParkFull.navigate('settings'), true);
  await f.settle();
  const row = f.doc.querySelector('[data-park-settings="location"]');
  assert.ok(row, '공원 설정 has 내 위치');
  assert.equal(row.getAttribute('role'), 'switch');
  assert.equal(row.getAttribute('aria-checked'), 'true', 'location is on by default');
  const help = f.doc.getElementById('park-settings-location-help');
  assert.equal(help.hidden, true, 'the row stays one line without a description');
  assert.equal(help.textContent, '', 'no description text is written under the switch');
  assert.equal(row.hasAttribute('aria-describedby'), false, 'nothing describes the switch until it fails');

  row.click(); await f.settle(); await f.settle();
  assert.deepEqual(parkStored(f.w, member.user.id), {enabled:false, version:1}, 'the Park switch is saved off');
  assert.equal(row.getAttribute('aria-checked'), 'false');
  assert.equal(row.querySelector('.note-switch-state').textContent, '꺼짐');
  assert.equal(help.hidden, true, 'turning it off adds no note');
  assert.equal(help.textContent, '');
  assert.deepEqual(f.calls.parkPreference.at(-1), {p_account_id:member.user.id, p_enabled:false},
    'the account row follows the browser switch');
  assert.equal(f.run('nearbyPosition'), null, 'the fix in use is dropped at once');

  const before = f.calls.position;
  row.click(); await f.settle(); await f.settle();
  assert.equal(row.getAttribute('aria-checked'), 'true');
  assert.equal(row.querySelector('.note-switch-state').textContent, '켜짐');
  assert.ok(f.calls.position > before, 'turning it on asks the phone right away');
  assert.equal(parkStored(f.w, member.user.id).enabled, true);
  assert.equal(f.run('nearbyPosition.latitude'), 36.3501, 'the new fix is used by the feed');
  assert.equal(help.hidden, true, 'turning it on adds no note either');
  assert.equal(help.textContent, '');
});

test('위치를 켜다 실패하면 그때만 스위치 아래에 안내를 남긴다', async t => {
  const f = await fixture(t, {geo:'denied'});
  f.w.OjjudaParkFull.navigate('settings'); await f.settle();
  const row = f.doc.querySelector('[data-park-settings="location"]');
  const help = f.doc.getElementById('park-settings-location-help');
  row.click(); await f.settle(); await f.settle();
  row.click(); await f.settle(); await f.settle();
  assert.equal(row.getAttribute('aria-checked'), 'true', 'a refused fix leaves the switch on');
  assert.equal(help.hidden, false, 'the failure tells the member what to fix');
  assert.match(help.textContent, /위치 권한이 막혀 있어요/);
  assert.equal(row.getAttribute('aria-describedby'), 'park-settings-location-help');
  row.click(); await f.settle(); await f.settle();
  assert.equal(help.hidden, true, 'turning it off clears the note and its space');
  assert.equal(help.textContent, '');
  assert.equal(row.hasAttribute('aria-describedby'), false);
});

test('위치를 끄면 근처 탭도 꺼진 상태로 바뀌고 게스트에게는 메뉴가 없다', async t => {
  const f = await fixture(t);
  f.doc.querySelector('[data-sort="nearby"]').click(); await f.settle();
  assert.ok(f.positionedFeeds().length > 0, '근처 starts from the entry fix');
  f.w.OjjudaParkFull.navigate('settings'); await f.settle();
  f.doc.querySelector('[data-park-settings="location"]').click(); await f.settle(); await f.settle();
  assert.equal(f.run('locationIsEnabled()'), false);
  assert.equal(f.buttons().includes('위치 켜기'), true, '근처 waits for the switch instead of a fix');
  await f.changeUser(null);
  f.w.OjjudaParkFull.navigate('settings'); await f.settle();
  assert.equal(f.doc.querySelector('[data-park-settings="location"]'), null, 'a guest has no Park location switch');
});
