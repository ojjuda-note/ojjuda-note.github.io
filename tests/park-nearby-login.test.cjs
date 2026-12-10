const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const member = {user:{id:'12345678-1234-4123-8123-123456789abc'}};

async function fixture(t, initialSession) {
  const dom = new JSDOM(read('park/index.html'), {
    url:'https://fixture.test/park/', runScripts:'outside-only', pretendToBeVisual:true
  });
  t.after(() => dom.window.close());
  const w = dom.window, doc = w.document;
  w.scrollTo = () => {};
  w.matchMedia = () => ({matches:false});
  let session = initialSession, authChanged, enabled = false, positionError = null;
  const calls = {position:0, preferences:0, feeds:[]};
  const client = {
    auth:{
      onAuthStateChange(callback) {authChanged = callback;},
      async getSession() {return {data:{session}};}
    },
    async rpc() {return {data:{}};},
    from:() => ({select:() => ({eq:() => ({maybeSingle:async() => ({data:null})})})}),
    schema:() => ({rpc:async(name, args) => {
          name = name.replace(/^(list_cards|guest_card_feed)_page$/, '$1');
      if (['list_cards','guest_card_feed'].includes(name)) calls.feeds.push({name,args});
      return {data:name === 'get_note_state' ? {} : []};
    }})
  };
  w.OjjudaLocation = {
    current:() => ({enabled}), observe:() => () => {}, forget() {},
    parkChoice() {return {enabled,version:0};},
    observePark() {return () => {};},
    async authorizePosition() {},
    async preference() {return {enabled,version:0};},
    async readPosition() {
      calls.position++;
      if (positionError) throw positionError;
      return {latitude:37.5,longitude:127,capturedAt:Date.now()};
    },
    setParkChoice(_id, next) {calls.preferences++;enabled = next;return {enabled,version:1};},
    async setPreference(_client, _id, next) {calls.preferences++;enabled = next;}
  };
  w.OJJUDA_CONFIG = {supabaseUrl:'https://fixture.test',supabaseKey:'fixture'};
  w.supabase = {createClient:() => client};
  w.eval(read('note/preview.js') + '\nwindow.nearbyFixture={currentPosition,locationErrorText};');
  const settle = async() => {
    await new Promise(resolve => w.setTimeout(resolve,0));
    await new Promise(resolve => w.setTimeout(resolve,0));
  };
  await settle();
  return {w,doc,calls,settle,
    openNearby:() => doc.querySelector('[data-sort="nearby"]').click(),
    locationError:error => {positionError = error;},
    async changeSession(next) {session = next;authChanged(next ? 'SIGNED_IN' : 'SIGNED_OUT',next);await settle();}
  };
}

for (const visitor of [null,{user:{id:member.user.id,is_anonymous:true}}]) {
  test(`nearby cards explain login for ${visitor ? 'anonymous accounts' : 'guests'} without requesting location`, async t => {
    const f = await fixture(t,visitor);
    f.openNearby();await f.settle();
    const feed = f.doc.getElementById('feed-list');
    assert.match(feed.textContent,/로그인하면 현재 위치에서 30km 안의 카드를 볼 수 있어요/);
    const login = feed.querySelector('a');
    assert.equal(login.textContent,'로그인하고 근처 카드 보기');
    assert.equal(login.getAttribute('href'),'/?auth=login&next=note');
    assert.equal(login.getAttribute('href'),f.doc.querySelector('#park-guest-entry a[href*="auth=login"]').getAttribute('href'));
    assert.equal(login.target,'_top','legacy embedded Park also opens the common login page');
    assert.equal(feed.querySelector('button'),null,'guests are not sent into a location retry loop');
    assert.equal(f.calls.position,0);
    assert.equal(f.calls.preferences,0);
    await assert.rejects(f.w.nearbyFixture.currentPosition(true,true),error => {
      assert.equal(error.code,'location_login_required');
      assert.equal(f.w.nearbyFixture.locationErrorText(error),'로그인 후 위치를 이용해 주세요.');
      return true;
    });
  });
}

test('signing in replaces the nearby login entry with working location controls', async t => {
  const f = await fixture(t,null);
  f.openNearby();await f.settle();
  await f.changeSession(member);
  const feed = f.doc.getElementById('feed-list');
  assert.equal(feed.querySelector('a'),null);
  const locate = feed.querySelector('button');
  assert.equal(locate.textContent,'위치 켜기');
  locate.click();await f.settle();
  assert.equal(f.calls.position,1);
  assert.equal(f.calls.preferences,1);
  assert.ok(f.calls.feeds.some(({name,args}) => name === 'list_cards' && args.p_sort === 'nearby'
    && args.p_lat === 37.5 && args.p_lon === 127));
  assert.match(feed.textContent,/현재 위치에서 30km 안에 공개된 카드가 없어요/);
});

test('member permission failures retain the permission guidance and retry control', async t => {
  const f = await fixture(t,member);
  f.locationError({code:1,message:'Permission denied'});
  f.openNearby();await f.settle();
  const locate = f.doc.querySelector('#feed-list button');
  locate.click();await f.settle();
  assert.match(f.doc.querySelector('.note-feature-message').textContent,/위치 권한을 허용한 뒤 다시 눌러 주세요/);
  assert.equal(locate.disabled,false);
  assert.equal(locate.textContent,'위치 켜기');
  assert.equal(f.calls.position,1);
  assert.equal(f.calls.preferences,1,'a denied fix still records the member on choice');
});
