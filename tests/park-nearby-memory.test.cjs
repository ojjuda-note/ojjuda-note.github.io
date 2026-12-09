// 공원 '근처' 탭: 앱을 다시 열어도 하루 안에 확인한 위치로 바로 카드를 보여 주고,
// 브라우저가 이미 위치를 허용한 경우에만 조용히 최신 위치와 비교한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const member = {user:{id:'12345678-1234-4123-8123-123456789abc'}};
const hour = 60 * 60 * 1000;
const stored = (latitude, longitude, ageMs) => ({latitude, longitude, accuracy:40, capturedAt:Date.now() - ageMs});

async function fixture(t, {
  enabled = true, repair = null, permission = 'prompt', nextFix = () => ({latitude:37.5,longitude:127,accuracy:25,capturedAt:Date.now()})
} = {}) {
  const dom = new JSDOM(read('park/index.html'), {
    url:'https://fixture.test/park/', runScripts:'outside-only', pretendToBeVisual:true
  });
  t.after(() => dom.window.close());
  const w = dom.window, doc = w.document;
  w.scrollTo = () => {};
  w.matchMedia = () => ({matches:false});
  let session = member, authChanged;
  const calls = {position:0, preferences:0, feeds:[], cleared:[]};
  Object.defineProperty(w.navigator, 'permissions', {configurable:true,
    value:{query:async () => ({state:permission, addEventListener(){}, removeEventListener(){}})}});
  Object.defineProperty(w.navigator, 'geolocation', {configurable:true,
    value:{getCurrentPosition(){}, watchPosition(){return 1;}, clearWatch(){}}});
  const client = {
    auth:{
      onAuthStateChange(callback) {authChanged = callback;},
      async getSession() {return {data:{session}};}
    },
    async rpc() {return {data:{}};},
    from:() => ({select:() => ({eq:() => ({maybeSingle:async() => ({data:null})})})}),
    schema:() => ({rpc:async(name, args) => {
      if (['list_cards','guest_card_feed'].includes(name)) calls.feeds.push({name,args:{...args}});
      return {data:name === 'get_note_state' ? {} : []};
    }})
  };
  w.OjjudaLocation = {
    current:() => ({enabled}), observe:() => () => {}, forget() {},
    parkChoice() {return {enabled,version:0};},
    observePark() {return () => {};},
    async authorizePosition() {},
    async preference() {return {enabled,version:0};},
    lastParkFix(accountId) {return accountId === member.user.id && repair ? {...repair} : null;},
    clearParkFix(accountId) {calls.cleared.push(accountId);},
    async readPosition() {
      calls.position++;
      return nextFix(calls.position);
    },
    setParkChoice(_id, next) {calls.preferences++;enabled = next;return {enabled,version:1};},
    async setPreference(_client, _id, next) {calls.preferences++;enabled = next;}
  };
  w.OJJUDA_CONFIG = {supabaseUrl:'https://fixture.test',supabaseKey:'fixture'};
  w.supabase = {createClient:() => client};
  w.eval(read('note/preview.js'));
  const settle = async(turns = 20) => {
    for (let i = 0; i < turns; i++) await new Promise(resolve => w.setTimeout(resolve, 0));
  };
  const until = async(check, turns = 40) => {
    for (let i = 0; i < turns; i++) {
      if (check()) return true;
      await new Promise(resolve => w.setTimeout(resolve, 10));
    }
    return check();
  };
  await settle();
  return {w,doc,calls,settle,until,
    nearbyFeeds:() => calls.feeds.filter(({name,args}) => name === 'list_cards' && args.p_sort === 'nearby'),
    openNearby:() => {doc.querySelector('[data-sort="nearby"]').click();},
    banner:() => doc.getElementById('connection-message')?.textContent || '',
    confirmButtons:() => [...doc.querySelectorAll('#feed-list button')].map(button => button.textContent),
    async signOut() {session = null;authChanged('SIGNED_OUT', null);await settle();}
  };
}

test('근처 opens on the last confirmed fix while the browser still only prompts', async t => {
  const fix = stored(36.3501, 127.4311, 40 * 60 * 1000);
  const f = await fixture(t, {repair:fix});
  f.openNearby();await f.settle();
  const feed = f.doc.getElementById('feed-list');
  assert.equal(f.confirmButtons().includes('위치 확인'), false, 'no 위치 확인 button is needed');
  const nearby = f.nearbyFeeds();
  assert.ok(nearby.length > 0);
  assert.equal(nearby[0].args.p_lat, fix.latitude);
  assert.equal(nearby[0].args.p_lon, fix.longitude);
  assert.equal(nearby[0].args.p_radius_m, 30000);
  assert.match(f.banner(), /최근 확인한 위치 기준 · 반경 30km/);
  assert.equal(f.calls.position, 0, 'an unanswered prompt is never requested in the background');
});

test('a fix older than a day asks again instead of showing another area', async t => {
  const f = await fixture(t, {repair:stored(36.3501, 127.4311, 25 * hour)});
  f.openNearby();await f.settle();
  const feed = f.doc.getElementById('feed-list');
  assert.equal(feed.querySelector('button').textContent, '위치 확인');
  assert.equal(f.nearbyFeeds().length, 0);
});

test('a browser that already allows location quietly swaps in a fix from another area', async t => {
  const f = await fixture(t, {
    repair:stored(37.7519, 128.8761, 3 * hour),
    permission:'granted',
    // The warm-up fix fails, so 근처 opens on the stored one, then a later fix shows another area.
    nextFix:call => call === 1 ? Promise.reject(Object.assign(Error('위치 신호를 받지 못했어요.'), {code:'unavailable'}))
      : {latitude:36.3501,longitude:127.4311,accuracy:25,capturedAt:Date.now()}
  });
  f.openNearby();await f.settle();
  assert.equal(f.confirmButtons().includes('위치 확인'), false);
  const moved = await f.until(() => f.nearbyFeeds().some(({args}) => args.p_lat === 36.3501));
  assert.ok(moved, 'the feed is reloaded for the current area');
  assert.ok(f.calls.position >= 2);
  assert.match(f.banner(), /현재 위치 기준 · 반경 30km/);
});

test('a quiet re-check that stays in the same area does not reload the feed', async t => {
  const f = await fixture(t, {
    repair:stored(36.3501, 127.4311, 3 * hour),
    permission:'granted',
    nextFix:call => call === 1 ? Promise.reject(Object.assign(Error('위치 신호를 받지 못했어요.'), {code:'unavailable'}))
      : {latitude:36.352,longitude:127.434,accuracy:25,capturedAt:Date.now()}
  });
  f.openNearby();await f.settle();
  assert.ok(f.calls.position >= 2, 'the stored fix is still re-checked');
  await f.settle(20);
  assert.equal(f.nearbyFeeds().filter(({args}) => args.p_lat === 36.352).length, 0);
  assert.match(f.banner(), /최근 확인한 위치 기준 · 반경 30km/);
  assert.equal(f.confirmButtons().includes('위치 확인'), false);
});

test('signing out forgets the stored fix', async t => {
  const f = await fixture(t, {repair:stored(36.3501, 127.4311, hour)});
  f.openNearby();await f.settle();
  await f.signOut();
  assert.deepEqual(f.calls.cleared, [member.user.id]);
});
