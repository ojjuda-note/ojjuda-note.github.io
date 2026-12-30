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
const lastFixKey = id => `ojjuda.park.last-fix-v2:${id}`;
const savedFix = ageMs => ({latitude:36.3501,longitude:127.4311,accuracy:40,capturedAt:Date.now() - ageMs});
const memoCard = {id:'12345678-1234-4123-8123-123456789def',kind:'memo',body:'공원 거리 확인 카드',
  tags:[],background_key:'10',created_at:'2026-12-10T06:00:00Z'};
const buttonByText = (doc, text) => [...doc.querySelectorAll('#feed-list button')]
  .find(button => button.textContent === text);

async function fixture(t, {linkedCard=null,earlyPageShow=false,permission='prompt', geo='ok', session:startSession=member,
  scripts=['note/preview.js','park/integration.js'], storage={}, optedIn=true, cards=[],
  distanceBand=()=>'3km', holdDistances=false, paginateCards=false} = {}) {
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
  if (optedIn) w.localStorage.setItem(`ojjuda-note-composer-settings-v1:${member.user.id}`, JSON.stringify({locationEnabled:true}));
  for (const [key, value] of Object.entries(storage)) w.localStorage.setItem(key, value);
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollTo = () => {};
  w.matchMedia = () => ({matches:false, addEventListener(){}, removeEventListener(){}});
  let session = startSession, authChanged = null;
  const calls = {position:0, feeds:[], details:[], distances:[], parkPreference:[]};
  const permissionListeners = new Set();
  const permissionStatus = {state:permission,
    addEventListener(name, callback) {if(name==='change')permissionListeners.add(callback);},
    removeEventListener(name, callback) {if(name==='change')permissionListeners.delete(callback);}};
  const withDistance = (card, args) => ({...card,
    distance_band:args.p_lat==null || args.p_lon==null ? null : distanceBand(args, card)});
  Object.defineProperty(w.navigator, 'permissions', {configurable:true,
    value:{query:async () => permissionStatus}});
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
      const rows = {select:()=>rows, eq:()=>rows, not:()=>rows, contains:()=>rows,
        lte:()=>rows, or:()=>rows, order:()=>rows, limit:async()=>({data:cards.map(card=>({...card}))})};
      return rows;
    },rpc:async (name, args) => {
      name = name.replace(/^(list_cards|guest_card_feed)_page$/, '$1');
      if (name==='get_card' && (linkedCard || cards.length)) {
        calls.details.push(args);
        const card=cards.find(card=>card.id===args.p_id)||{...memoCard,id:linkedCard};
        return {data:withDistance(card,args)};
      }
      if (name==='get_card_distances') {
        calls.distances.push({...args});
        const ids=args.p_ids||[];
        const result={data:ids.map(id=>({id,distance_band:withDistance({id},args).distance_band}))};
        const hold=typeof holdDistances==='function'?holdDistances(args,calls.distances.length-1):holdDistances;
        if(hold)return new Promise(resolve=>{calls.finishDistances=()=>resolve(result);});
        return result;
      }
      if (['list_cards','guest_card_feed'].includes(name)) {
        calls.feeds.push({name, args:{...args}});
        const offset=args.p_cursor?.offset||0;
        const page=paginateCards?cards.slice(offset,offset+(args.p_limit||20)):cards;
        return {data:page.map(card=>withDistance(card,args))};
      }
      return {data: name === 'get_note_state' ? {} : []};
    }})
  };
  w.OJJUDA_CONFIG = {supabaseUrl:'https://fixture.test',supabaseKey:'fixture'};
  w.supabase = {createClient:() => client};
  const run = code => new vm.Script(code).runInContext(dom.getInternalVMContext());
  run(read('shared/location/location.js'));
  run(read('shared/location/park.js'));
  for (const file of scripts) run(read(file));
  if (earlyPageShow) {
    // The browser can show the document before the deferred card navigation runs.
    w.receiveAuth(session);
    w.dispatchEvent(new w.Event('pageshow'));
  }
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
    async changePermission(next) {
      permissionStatus.state=next;
      for(const callback of [...permissionListeners])callback();
      await settle();
    },
    async changeUser(next) {session = next;authChanged(next ? 'SIGNED_IN' : 'SIGNED_OUT', next);await settle();}};
}

test('새 회원은 기본 꺼짐이며 위치 권한을 미리 허용해도 GPS를 호출하지 않는다', async t => {
  const f = await fixture(t, {optedIn:false, permission:'granted'});
  assert.equal(f.calls.position, 0);
  assert.equal(f.positionedFeeds().length, 0);
  assert.equal(f.w.OjjudaLocation.parkChoice(member.user.id).enabled, false);
  assert.equal(parkStored(f.w, member.user.id), null);
  f.w.OjjudaParkFull.navigate('settings');
  await f.settle();
  assert.equal(f.doc.querySelector('[data-park-settings="location"]').getAttribute('aria-checked'), 'false');
});
test('공원에 들어오면 위치를 직접 켠 회원은 prompt 답에도 GPS를 한 번 잡는다', async t => {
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
  assert.equal(row.getAttribute('aria-checked'), 'true', 'saved opt-in is on');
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

test('최근 저장 위치로 최신·인기 카드 거리를 표시하며 브라우저 권한 팝업을 다시 띄우지 않는다', async t => {
  const fix = savedFix(60 * 60 * 1000);
  const f = await fixture(t, {permission:'prompt',cards:[memoCard],
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(fix)}});
  assert.equal(f.calls.position, 0, 'a saved area never raises the permission popup on entry');
  assert.equal(f.run('nearbyPosition.latitude'), fix.latitude, '최신 탭도 저장된 위치로 시작한다');
  const latest = f.calls.feeds.filter(({args}) => args.p_sort === 'recent');
  assert.ok(latest.length > 0, 'the latest feed is still read');
  assert.equal(latest.every(({args})=>args.p_lat==null),true,
    'saved coordinates do not authorize location-restricted event content');
  assert.ok(await f.until(()=>f.doc.querySelector('#feed-list article .meta-tail')?.textContent==='3km'));
  assert.ok(f.calls.distances.some(args=>args.p_lat===fix.latitude&&args.p_lon===fix.longitude),
    '최근 위치는 메모 거리 전용 요청에서 사용한다');
  assert.match(f.doc.getElementById('park-distance-status')?.textContent || '', /최근.*위치.*기준/,
    'the distance openly describes its saved location basis');
  const refresh=f.doc.getElementById('park-distance-refresh');
  assert.ok(refresh && !refresh.hidden && !refresh.disabled, '최신 탭에 직접 위치를 갱신하는 버튼이 있다');

  f.doc.querySelector('[data-sort="popular"]').click(); await f.settle();
  assert.equal(f.calls.feeds.filter(({args}) => args.p_sort === 'popular').at(-1).args.p_lat, null);
  assert.ok(await f.until(()=>f.doc.querySelector('#feed-list article .meta-tail')?.textContent==='3km'));
  assert.match(f.doc.getElementById('park-distance-status')?.textContent || '', /최근.*위치.*기준/);

  f.doc.querySelector('[data-sort="nearby"]').click(); await f.settle();
  const nearby = f.calls.feeds.filter(({args}) => args.p_sort === 'nearby');
  assert.ok(nearby.length > 0, '근처 opens on the saved area');
  assert.equal(nearby.at(-1).args.p_lat, fix.latitude);
  assert.equal(nearby.at(-1).args.p_lon, fix.longitude);
  assert.equal(f.calls.position, 0, 'opening 근처 does not ask the phone again either');
  assert.equal(f.buttons().includes('위치 확인'), false);
});

test('최신 카드에서 한 번 눌러 위치와 거리 기준을 함께 갱신한다', async t => {
  const old={...savedFix(60*60*1000),latitude:35.1796,longitude:129.0756};
  const f=await fixture(t,{permission:'prompt',geo:'hold',cards:[memoCard],
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(old)},
    distanceBand:args=>args.p_lat===old.latitude?'8km':'3km'});
  const band=()=>f.doc.querySelector('#feed-list article .meta-tail')?.textContent;
  assert.ok(await f.until(()=>band()==='8km'));
  assert.equal(f.calls.position,0);
  const refresh=f.doc.getElementById('park-distance-refresh');
  assert.ok(refresh && !refresh.hidden && !refresh.disabled);
  refresh.click();
  assert.ok(await f.until(()=>f.calls.finish),'the visible control asks the phone directly');
  assert.equal(f.calls.position,1);
  f.calls.finish();
  assert.ok(await f.until(()=>band()==='3km'),'the displayed card receives its new distance');
  assert.equal(f.run('feedSort'),'latest','the action keeps the current card tab');
  assert.equal(f.run('nearbyPosition.latitude'),36.3501);
  assert.match(f.doc.getElementById('park-distance-status')?.textContent || '',/현재.*위치.*기준/);
  assert.equal(f.calls.position,1,'one tap does not request multiple GPS readings');
});

test('위치 새로고침을 거절하면 prompt 상태여도 이전 카드 거리를 지운다',async t=>{
  const f=await fixture(t,{permission:'prompt',geo:'denied',cards:[memoCard],
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(savedFix(60*60*1000))}});
  assert.ok(await f.until(()=>f.doc.querySelector('#feed-list article .meta-tail')?.textContent==='3km'));
  f.doc.getElementById('park-distance-refresh').click();
  assert.ok(await f.until(()=>f.calls.position===1));
  await f.settle();
  assert.equal(f.run('nearbyPosition'),null,'the location service reports callback code 1 as denied');
  assert.equal(f.w.localStorage.getItem(lastFixKey(member.user.id)),null);
  assert.equal(f.doc.querySelector('#feed-list article .meta-tail'),null);
  assert.match(f.doc.getElementById('park-distance-status')?.textContent || '',/권한|허용/);
  await f.run('loadFeed(false,false)'); await f.settle();
  assert.equal(f.calls.position,1,'a refused direct request is not repeated by the next feed render');
});

test('위치를 아직 못 잡은 최신 카드에도 바로 위치 확인 버튼이 보인다',async t=>{
  const f=await fixture(t,{cards:[memoCard],storage:{[autoFixKey(member.user.id)]:JSON.stringify({
    triedAt:Date.now()-600000,grantedAt:Date.now()-600000})}});
  assert.equal(f.calls.position,0,'an earlier attempt never repeats its permission popup on entry');
  assert.equal(f.doc.querySelector('#feed-list article .meta-tail'),null);
  const status=f.doc.getElementById('park-distance-status');
  assert.ok(status && !status.hidden && /위치|확인/.test(status.textContent));
  const refresh=f.doc.getElementById('park-distance-refresh');
  assert.ok(refresh && !refresh.hidden && !refresh.disabled,'latest has a direct recovery control');
  refresh.click();
  assert.ok(await f.until(()=>f.doc.querySelector('#feed-list article .meta-tail')?.textContent==='3km'));
  assert.equal(f.calls.position,1);
});

test('24시간이 지난 위치는 거리에 쓰지 않고 직접 갱신을 기다린다',async t=>{
  const f=await fixture(t,{cards:[memoCard],storage:{
    [lastFixKey(member.user.id)]:JSON.stringify(savedFix(25*60*60*1000)),
    [autoFixKey(member.user.id)]:JSON.stringify({triedAt:Date.now()-25*60*60*1000})}});
  assert.equal(f.calls.position,0);
  assert.equal(f.positionedFeeds().length,0);
  assert.equal(f.doc.querySelector('#feed-list article .meta-tail'),null);
  assert.doesNotMatch(f.doc.getElementById('park-distance-status')?.textContent || '',/최근.*위치.*기준/);
  assert.ok(f.doc.getElementById('park-distance-refresh'));
});

test('링크로 연 상세 카드도 최근 위치 거리를 표시하며 다시 권한을 묻지 않는다',async t=>{
  const fix=savedFix(60*60*1000);
  const f=await fixture(t,{linkedCard:memoCard.id,permission:'prompt',cards:[memoCard],
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(fix)}});
  assert.ok(await f.until(()=>f.doc.querySelector('#detail-card-slot article .meta-tail')?.textContent==='3km'));
  assert.equal(f.calls.position,0);
  assert.ok(f.calls.details.every(args=>args.p_lat==null), 'a saved location does not authorize event details');
  assert.ok(f.calls.distances.some(args=>args.p_lat===fix.latitude&&args.p_lon===fix.longitude));
  assert.match(f.doc.getElementById('park-distance-status')?.textContent || '',/최근.*위치.*기준/);
});

test('위치 없이 작성된 카드에는 내 GPS가 있어도 거리 숫자를 만들지 않는다',async t=>{
  const f=await fixture(t,{permission:'prompt',cards:[memoCard],distanceBand:()=>null,
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(savedFix(60*60*1000))}});
  assert.ok(f.doc.querySelector('#feed-list article'));
  assert.equal(f.doc.querySelector('#feed-list article .meta-tail'),null);
  assert.equal(f.calls.position,0);
});

test('최신 탭의 위치 켜기는 꺼진 공원 위치와 카드 거리를 한 번에 되살린다',async t=>{
  const f=await fixture(t,{cards:[memoCard],storage:{[parkKey(member.user.id)]:'false'}});
  assert.equal(f.calls.position,0);
  assert.equal(f.doc.querySelector('#feed-list article .meta-tail'),null);
  const refresh=f.doc.getElementById('park-distance-refresh');
  assert.ok(refresh && !refresh.hidden && !refresh.disabled);
  assert.match(refresh.textContent,/켜/);
  refresh.click();
  assert.ok(await f.until(()=>f.doc.querySelector('#feed-list article .meta-tail')?.textContent==='3km'));
  assert.equal(f.run('locationIsEnabled()'),true);
  assert.equal(f.calls.position,1);
});

test('이미 허용한 회원은 저장 위치가 같은 지역이어도 최신 카드 거리만 한 번 갱신한다', async t => {
  const old=savedFix(2*60*1000);
  const f=await fixture(t,{permission:'granted',geo:'hold',storage:{[lastFixKey(member.user.id)]:JSON.stringify(old)}});
  assert.ok(await f.until(()=>f.calls.finish));
  assert.ok(f.calls.feeds.some(({args})=>args.p_sort==='recent'&&args.p_lat==null),'cards appear before fresh GPS');
  const before=f.positionedFeeds().length;
  f.calls.finish();
  assert.ok(await f.until(()=>f.positionedFeeds().length===before+1));
  assert.equal(f.positionedFeeds().at(-1).args.p_sort,'recent');
  assert.equal(f.positionedFeeds().at(-1).args.p_lat,old.latitude);
  assert.ok(f.run('positionIsFresh(nearbyPosition)'));
  assert.equal(f.calls.position,1);
  f.doc.querySelector('[data-sort="popular"]').click();await f.settle();
  assert.equal(f.positionedFeeds().at(-1).args.p_sort,'popular');
  assert.equal(f.calls.position,1,'the refreshed fix is reused');
});

for(const earlyPageShow of [false,true])for(const sort of ['popular','nearby'])
test((earlyPageShow?'빠른 pageshow 이후 ':'')+'위치 측정 중 '+sort+' 전환은 한 번만 측정하고 같은 지역의 근처 목록을 보존한다',async t=>{
  const old=savedFix(60*60*1000);old.latitude+=0.001;
  const f=await fixture(t,{earlyPageShow,permission:'granted',geo:'hold',storage:{[lastFixKey(member.user.id)]:JSON.stringify(old)}});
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
  const denied=await fixture(t,{permission:'denied',storage,cards:[memoCard]});
  assert.ok(await denied.until(()=>!denied.run('nearbyPosition')));
  assert.equal(denied.calls.position,0);
  assert.equal(denied.w.localStorage.getItem(lastFixKey(member.user.id)),null);
  assert.match(denied.doc.getElementById('park-distance-status')?.textContent || '', /권한|허용/);
  assert.ok(denied.doc.getElementById('park-distance-refresh'), '권한이 막혀도 위치 조작을 찾을 수 있다');
  const off=await fixture(t,{permission:'granted',storage:{...storage,[parkKey(member.user.id)]:'false'},cards:[memoCard]});
  assert.equal(off.calls.position,0);
  assert.match(off.doc.getElementById('park-distance-status')?.textContent || '', /꺼|끄/);
  assert.ok(off.doc.getElementById('park-distance-refresh'), '위치 꺼짐도 최신 탭에서 바로 해결할 수 있다');
  const signedOut=await fixture(t,{permission:'granted',geo:'hold',storage,cards:[memoCard]});
  assert.ok(await signedOut.until(()=>signedOut.calls.finish));
  const requestsBeforeLogout=signedOut.calls.feeds.length;
  await signedOut.changeUser(null);signedOut.calls.finish();await signedOut.settle();
  assert.equal(signedOut.run('nearbyPosition'),null);
  assert.equal(signedOut.calls.feeds.slice(requestsBeforeLogout).some(({args})=>args.p_lat!=null),false,
    '로그아웃 뒤 도착한 위치는 새 피드에 실리지 않는다');
  for(const page of [denied,off])assert.equal(page.positionedFeeds().length,0);
  for(const page of [denied,off,signedOut])assert.equal(page.doc.querySelector('#feed-list article .meta-tail'),null,
    'a denied, disabled or signed-out screen keeps no old distance');
});

test('공원 위치가 켜져 있으면 브라우저 권한 허용 복귀로 새 위치와 거리를 바로 잡는다',async t=>{
  const f=await fixture(t,{permission:'denied',cards:[memoCard]});
  assert.equal(f.run('locationIsEnabled()'),true);
  assert.equal(f.calls.position,0);
  assert.equal(f.doc.querySelector('#feed-list article .meta-tail'),null);
  await f.changePermission('granted');
  assert.ok(await f.until(()=>f.doc.querySelector('#feed-list article .meta-tail')?.textContent==='3km'));
  assert.equal(f.calls.position,1,'a recovered grant starts one fresh Park location reading');
  assert.equal(f.run('nearbyPosition.latitude'),36.3501);
  assert.equal(f.run('positionIsFresh(nearbyPosition)'),true);
  assert.match(f.doc.getElementById('park-distance-status')?.textContent || '',/현재.*위치.*기준/);
});

test('공원 위치가 꺼져 있으면 브라우저 권한만 허용되어도 위치를 켜지 않는다',async t=>{
  const f=await fixture(t,{permission:'denied',cards:[memoCard],
    storage:{[parkKey(member.user.id)]:'false'}});
  assert.equal(f.run('locationIsEnabled()'),false);
  assert.equal(f.calls.position,0);
  await f.changePermission('granted'); await f.settle();
  assert.equal(f.calls.position,0,'browser permission alone does not override the Park switch');
  assert.equal(f.run('locationIsEnabled()'),false);
  assert.equal(f.w.OjjudaLocation.parkChoice(member.user.id).enabled,false);
  assert.equal(f.run('nearbyPosition'),null);
  assert.equal(f.positionedFeeds().length,0);
  assert.equal(f.calls.distances.length,0);
  assert.equal(f.doc.querySelector('#feed-list article .meta-tail'),null);
});

for(const change of ['off','denied','logout'])test('거리 응답을 기다리다 '+change+' 상태가 되면 늦은 거리를 되살리지 않는다',async t=>{
  const f=await fixture(t,{permission:'prompt',cards:[memoCard],holdDistances:true,
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(savedFix(60*60*1000))}});
  assert.ok(await f.until(()=>f.calls.finishDistances));
  const finish=f.calls.finishDistances;
  if(change==='off')f.w.OjjudaLocation.setParkChoice(member.user.id,false);
  else if(change==='denied')await f.changePermission('denied');
  else await f.changeUser(null);
  await f.settle();
  finish(); await f.settle();
  assert.equal(f.doc.querySelector('#feed-list article .meta-tail'),null);
  if(change!=='logout')assert.match(f.doc.getElementById('park-distance-status')?.textContent || '',change==='off'?/꺼|끄/:/권한|허용/);
});

test('거리 응답 중 허용 권한이 prompt로 회수되면 이전 위치와 늦은 거리를 지운다',async t=>{
  const f=await fixture(t,{permission:'granted',geo:'hold',cards:[memoCard],holdDistances:true,
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(savedFix(60*60*1000))}});
  assert.ok(await f.until(()=>f.calls.finishDistances));
  const finish=f.calls.finishDistances;
  await f.changePermission('prompt');
  finish(); await f.settle();
  assert.equal(f.run('nearbyPosition'),null);
  assert.equal(f.w.localStorage.getItem(lastFixKey(member.user.id)),null);
  assert.equal(f.doc.querySelector('#feed-list article .meta-tail'),null,
    'an in-flight distance cannot restore a withdrawn location grant');
  assert.match(f.doc.getElementById('park-distance-status')?.textContent || '',/권한|허용/);
});

test('더 보기로 다음 페이지를 연 뒤에도 첫 페이지의 늦은 카드 거리가 채워진다',async t=>{
  const cards=Array.from({length:21},(_,index)=>({...memoCard,
    id:'12345678-1234-4123-8123-'+String(index+1).padStart(12,'0'),body:'거리 확인 카드 '+(index+1)}));
  const f=await fixture(t,{permission:'prompt',cards,paginateCards:true,
    holdDistances:(_,index)=>index===0,
    distanceBand:(_,card)=>card.id===cards[20].id?'8km':'3km',
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(savedFix(60*60*1000))}});
  assert.ok(await f.until(()=>f.calls.finishDistances));
  const finishFirst=f.calls.finishDistances;
  const band=id=>f.doc.querySelector(`#feed-list article[data-card-id="${id}"] .meta-tail`)?.textContent;
  assert.equal(f.doc.querySelectorAll('#feed-list article').length,20);
  assert.equal(band(cards[0].id),undefined,'the first distance response is still pending');
  const more=f.doc.querySelector('[data-more-feed]');
  assert.ok(more); more.click();
  assert.ok(await f.until(()=>f.doc.querySelectorAll('#feed-list article').length===21));
  assert.ok(await f.until(()=>band(cards[20].id)==='8km'));
  finishFirst();
  assert.ok(await f.until(()=>band(cards[0].id)==='3km'),
    'loading another page must not invalidate distances for cards still on screen');
  assert.equal(band(cards[19].id),'3km');
  assert.equal(band(cards[20].id),'8km');
  assert.equal(f.calls.position,0);
});

test('상세를 보고 돌아와도 그동안 도착한 다른 카드의 거리가 남는다',async t=>{
  const other={...memoCard,id:'12345678-1234-4123-8123-123456789ef0',body:'목록에 남아 있는 카드'};
  const f=await fixture(t,{permission:'prompt',cards:[memoCard,other],
    holdDistances:(_,index)=>index===0,
    distanceBand:(_,card)=>card.id===other.id?'8km':'3km',
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(savedFix(60*60*1000))}});
  assert.ok(await f.until(()=>f.calls.finishDistances));
  const finishFeed=f.calls.finishDistances;
  const otherBand=()=>f.doc.querySelector(`#feed-list article[data-card-id="${other.id}"] .meta-tail`)?.textContent;
  f.doc.querySelector(`#feed-list [data-open="${memoCard.id}"]`).click();
  assert.ok(await f.until(()=>f.doc.querySelector('#detail-card-slot article .meta-tail')?.textContent==='3km'));
  assert.equal(f.doc.getElementById('feed').hidden,true);
  assert.equal(otherBand(),undefined,'the unopened card is waiting for its original feed response');
  finishFeed();
  assert.ok(await f.until(()=>otherBand()==='8km'),'a temporarily hidden feed keeps its current distance request');
  f.doc.querySelector('.back-button').click(); await f.settle();
  assert.equal(f.doc.getElementById('feed').hidden,false);
  assert.equal(otherBand(),'8km');
  assert.equal(f.calls.feeds.length,1,'returning to the existing list needs no replacement feed read');
  assert.equal(f.calls.position,0);
});

for(const mode of ['mine','saved','tag'])test(mode+' 목록도 최근 공원 위치로 메모 거리를 보충한다',async t=>{
  const fix=savedFix(60*60*1000);
  const f=await fixture(t,{permission:'prompt',cards:[memoCard],
    storage:{[lastFixKey(member.user.id)]:JSON.stringify(fix)}});
  const before=f.calls.distances.length;
  await f.run(`feedMode=${JSON.stringify(mode==='tag'?'all':mode)};
    feedTerm=${JSON.stringify(mode==='tag'?'산책':'')};loadFeed(false,true);`);
  assert.ok(await f.until(()=>f.calls.distances.length>before));
  assert.equal(f.calls.distances.at(-1).p_lat,fix.latitude);
  assert.ok(await f.until(()=>f.doc.querySelector('#feed-list article .meta-tail')?.textContent==='3km'));
  assert.equal(f.calls.position,0,'personal collections never prompt just to show saved-location distance');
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

test('pageshow before linked memo navigation does not ask for GPS', async t => {
  const f = await fixture(t, {linkedCard:memoCard.id, earlyPageShow:true});
  assert.equal(f.calls.position, 0);
  assert.equal(f.w.localStorage.getItem(autoFixKey(member.user.id)), null);
  assert.ok(f.doc.querySelector('#detail-card-slot article'));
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
  assert.deepEqual(f.calls.details.map(a=>a.p_lat),[null], 'the public card is read once');
  assert.deepEqual(f.calls.distances.map(a=>({ids:[...a.p_ids],lat:a.p_lat,lon:a.p_lon})),
    [{ids:[linkedCard],lat:36.3501,lon:127.4311}], 'only the fresh memo distance is requested afterward');
  const prompt=await fixture(t,{linkedCard});
  assert.equal(prompt.calls.position,0);
  assert.deepEqual(prompt.calls.details.map(a=>a.p_lat),[null]);
  const off=await fixture(t,{linkedCard,permission:'granted',storage:{[parkKey(member.user.id)]:'false'}});
  assert.equal(off.calls.position,0);
  assert.deepEqual(off.calls.details.map(a=>a.p_lat),[null]);
});
