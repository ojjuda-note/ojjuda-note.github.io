// 공원은 회원이 위치를 따로 끄지 않았으면 들어올 때 스스로 GPS를 한 번 잡는다.
// 안드로이드 TWA·웹뷰는 위치를 허용해 두어도 permissions.query가 'prompt'로 답하므로
// 그 답을 근거로 매번 다시 묻지 않고, 저장된 위치나 이 기기에서 이미 준 답이 있으면
// 브라우저의 허용 팝업을 다시 띄우지 않는다. 거절·실패는 기억하고, 직접 조작하면 바로 잡는다.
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
const autoFixKey = id => `ojjuda.park.auto-fix:${id}`;
const lastFixKey = id => `ojjuda.park.last-fix:${id}`;
const savedFix = ageMs => ({latitude:36.3501,longitude:127.4311,accuracy:40,capturedAt:Date.now() - ageMs});
const buttonByText = (doc, text) => [...doc.querySelectorAll('#feed-list button')]
  .find(button => button.textContent === text);

async function fixture(t, {linkedCard=null,permission='prompt', geo='ok', session:startSession=member, scripts=['note/preview.js','park/integration.js'], storage={}} = {}) {
  const dom = new JSDOM(read('park/index.html'), {
    url:'https://fixture.test/park/' + (linkedCard ? '?card='+linkedCard : ''), runScripts:'outside-only', pretendToBeVisual:true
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
  for (const [key, value] of Object.entries(storage)) w.localStorage.setItem(key, value);
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollTo = () => {};
  w.matchMedia = () => ({matches:false, addEventListener(){}, removeEventListener(){}});
  let session = startSession, authChanged = null;
  const calls = {position:0, feeds:[], details:[], parkPreference:[]};
  Object.defineProperty(w.navigator, 'permissions', {configurable:true,
    value:{query:async () => ({state:permission, addEventListener(){}, removeEventListener(){}})}});
  Object.defineProperty(w.navigator, 'geolocation', {configurable:true, value:{
    getCurrentPosition(ok, fail) {
      calls.position++;
      if (geo === 'hold') { calls.finish = () => ok({coords:{latitude:36.3501,longitude:127.4311,accuracy:25},timestamp:Date.now()}); return; }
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
    schema: () => ({from: () => {
      const rows = {select:()=>rows, eq:()=>rows, not:()=>rows, order:()=>rows, limit:async()=>({data:[]})};
      return rows;
    },rpc:async (name, args) => {
          name = name.replace(/^(list_cards|guest_card_feed)_page$/, '$1');
      if (name==='get_card' && linkedCard) {
        calls.details.push(args);
        return {data:{id:linkedCard,kind:'memo',body:'공원 카드',tags:[],background_key:'10',
          created_at:new Date().toISOString(),distance_band:args.p_lat==null ? null : '3km'}};
      }
      if (['list_cards','guest_card_feed'].includes(name)) calls.feeds.push({name, args:{...args}});
      return {data: name === 'get_note_state' ? {} : []};
    }})
  };
  w.OJJUDA_CONFIG = {supabaseUrl:'https://fixture.test',supabaseKey:'fixture'};
  w.supabase = {createClient:() => client};
  const run = code => new vm.Script(code).runInContext(dom.getInternalVMContext());
  run(read('shared/location/location.js'));
  run(read('shared/location/park.js'));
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
    stored: () => Object.fromEntries(Object.keys(w.localStorage).map(key => [key, w.localStorage.getItem(key)])),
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

test('저장된 위치가 있으면 최신 탭에서도 브라우저 권한 팝업을 다시 띄우지 않는다', async t => {
  const fix = savedFix(60 * 60 * 1000);
  const f = await fixture(t, {permission:'prompt',
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(fix)}});
  assert.equal(f.calls.position, 0, 'a saved area never raises the permission popup on entry');
  assert.equal(f.run('nearbyPosition.latitude'), fix.latitude, '최신 탭도 저장된 위치로 시작한다');
  const latest = f.calls.feeds.filter(({args}) => args.p_sort === 'recent');
  assert.ok(latest.length > 0, 'the latest feed is still read');
  assert.equal(latest.every(({args}) => args.p_lat == null), true,
    'an area from an hour ago never adds distance bands or nearby event ads to 최신');

  f.doc.querySelector('[data-sort="nearby"]').click(); await f.settle();
  const nearby = f.calls.feeds.filter(({args}) => args.p_sort === 'nearby');
  assert.ok(nearby.length > 0, '근처 opens on the saved area');
  assert.equal(nearby.at(-1).args.p_lat, fix.latitude);
  assert.equal(nearby.at(-1).args.p_lon, fix.longitude);
  assert.equal(f.calls.position, 0, 'opening 근처 does not ask the phone again either');
  assert.equal(f.buttons().includes('위치 확인'), false);
});

test('이미 허용한 회원은 저장 위치가 같은 지역이어도 최신 카드 거리만 한 번 갱신한다', async t => {
  const old=savedFix(2*60*1000);
  const f=await fixture(t,{permission:'granted',geo:'hold',storage:{[lastFixKey(member.user.id)]:JSON.stringify(old)}});
  assert.ok(await f.until(()=>f.calls.finish));
  assert.ok(f.calls.feeds.some(({args})=>args.p_sort==='recent'&&args.p_lat==null),'cards appear before GPS');
  assert.equal(f.positionedFeeds().length,0);
  f.calls.finish();
  assert.ok(await f.until(()=>f.positionedFeeds().length===1));
  assert.equal(f.positionedFeeds()[0].args.p_sort,'recent');
  assert.equal(f.positionedFeeds()[0].args.p_lat,old.latitude);
  assert.ok(f.run('positionIsFresh(nearbyPosition)'));
  assert.equal(f.calls.position,1);
  f.doc.querySelector('[data-sort="popular"]').click();await f.settle();
  assert.equal(f.positionedFeeds().at(-1).args.p_sort,'popular');
  assert.equal(f.calls.position,1,'the refreshed fix is reused');
});

for(const sort of ['popular','nearby'])test('위치 측정 중 '+sort+' 전환은 한 번만 측정하고 같은 지역의 근처 목록을 보존한다',async t=>{
  const old=savedFix(60*60*1000);old.latitude+=0.001;
  const f=await fixture(t,{permission:'granted',geo:'hold',storage:{[lastFixKey(member.user.id)]:JSON.stringify(old)}});
  assert.ok(await f.until(()=>f.calls.finish));
  f.doc.querySelector('[data-sort="'+sort+'"]').click();await f.settle();
  const requests=()=>f.calls.feeds.filter(({args})=>args.p_sort===sort);
  assert.equal(requests().length,1);
  assert.equal(requests()[0].args.p_lat,sort==='nearby'?old.latitude:null);
  f.calls.finish();
  assert.ok(await f.until(()=>f.run('positionIsFresh(nearbyPosition)')));
  assert.equal(f.run('nearbyPosition.latitude'),36.3501,'details receive the new fix even if the area is unchanged');
  assert.equal(f.calls.position,1);
  assert.equal(requests().length,sort==='nearby'?1:2);
  if(sort==='popular')assert.equal(requests().at(-1).args.p_lat,36.3501);
});

test('위치 권한 거절·공원 위치 꺼짐·로그아웃 시 저장 위치를 다시 보내지 않는다',async t=>{
  const storage={[lastFixKey(member.user.id)]:JSON.stringify(savedFix(60*60*1000))};
  const denied=await fixture(t,{permission:'denied',storage});
  assert.ok(await denied.until(()=>!denied.run('nearbyPosition')));
  assert.equal(denied.calls.position,0);
  assert.equal(denied.w.localStorage.getItem(lastFixKey(member.user.id)),null);
  const off=await fixture(t,{permission:'granted',storage:{...storage,[parkKey(member.user.id)]:'false'}});
  assert.equal(off.calls.position,0);
  const signedOut=await fixture(t,{permission:'granted',geo:'hold',storage});
  assert.ok(await signedOut.until(()=>signedOut.calls.finish));
  await signedOut.changeUser(null);signedOut.calls.finish();await signedOut.settle();
  assert.equal(signedOut.run('nearbyPosition'),null);
  for(const page of [denied,off,signedOut])assert.equal(page.positionedFeeds().length,0);
});

test('한 번 물어본 위치는 앱을 다시 열어도 스스로 다시 묻지 않는다', async t => {
  const first = await fixture(t, {geo:'denied'});
  assert.equal(first.calls.position, 1, 'the first entry asks once');
  const memory = JSON.parse(first.w.localStorage.getItem(autoFixKey(member.user.id)));
  assert.equal(memory.refused, true, 'the answer is kept on this device');
  assert.ok(Number.isFinite(memory.triedAt));

  const second = await fixture(t, {storage:first.stored()});
  assert.equal(second.calls.position, 0, 're-opening Park raises no popup of its own');
  second.doc.querySelector('[data-sort="nearby"]').click(); await second.settle();
  const locate = buttonByText(second.doc, '위치 확인');
  assert.ok(locate, 'the member keeps a direct way to take a fix');
  locate.click(); await second.settle(); await second.settle();
  assert.ok(second.calls.position > 0, 'a direct tap still takes a fix');
  assert.ok(await second.until(() => second.positionedFeeds().length > 0), 'and 근처 opens on it');
});

test('설정에서 위치를 껐다 켜면 자동 측위 기억을 지우고 바로 잡는다', async t => {
  const f = await fixture(t, {geo:'denied'});
  assert.equal(f.calls.position, 1);
  assert.ok(f.w.localStorage.getItem(autoFixKey(member.user.id)), 'the refusal is remembered');
  f.w.OjjudaParkFull.navigate('settings'); await f.settle();
  const row = f.doc.querySelector('[data-park-settings="location"]');
  row.click(); await f.settle(); await f.settle();
  assert.equal(f.w.localStorage.getItem(autoFixKey(member.user.id)), null,
    'turning it off forgets the answer, like the saved fix');
  const before = f.calls.position;
  row.click(); await f.settle(); await f.settle();
  assert.ok(f.calls.position > before, 'turning it on asks the phone right away');
});

test('로그아웃하면 저장된 위치와 자동 측위 기억을 함께 지운다', async t => {
  const f = await fixture(t);
  assert.ok(f.w.localStorage.getItem(autoFixKey(member.user.id)), 'the answer is remembered');
  assert.ok(f.w.localStorage.getItem(lastFixKey(member.user.id)), 'the fix is saved');
  await f.changeUser(null);
  assert.equal(f.w.localStorage.getItem(autoFixKey(member.user.id)), null);
  assert.equal(f.w.localStorage.getItem(lastFixKey(member.user.id)), null);
});

test('linked memo paints without waiting, then adds only its distance on an existing grant',async t=>{
  const linkedCard='12345678-1234-4123-8123-123456789def';
  const f=await fixture(t,{linkedCard,permission:'granted',geo:'hold'});
  assert.ok(await f.until(()=>f.calls.finish));
  const article=f.doc.querySelector('#detail-card-slot article');
  assert.ok(article);
  assert.equal(article.querySelector('.meta-tail'),null);
  f.calls.finish();
  assert.ok(await f.until(()=>article.querySelector('.meta-tail')?.textContent==='3km'));
  assert.equal(f.doc.querySelector('#detail-card-slot article'),article);
  assert.deepEqual(f.calls.details.map(a=>a.p_lat),[null,36.3501]);
  const prompt=await fixture(t,{linkedCard});
  assert.equal(prompt.calls.position,0);
  assert.deepEqual(prompt.calls.details.map(a=>a.p_lat),[null]);
  const off=await fixture(t,{linkedCard,permission:'granted',storage:{[parkKey(member.user.id)]:'false'}});
  assert.equal(off.calls.position,0);
  assert.deepEqual(off.calls.details.map(a=>a.p_lat),[null]);
});
