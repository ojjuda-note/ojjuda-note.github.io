const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const {JSDOM} = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('photo-ttang.html');
const basic = read('features/arcade/basic.html');
const adult = {age: 35, adult_eligible: true, locked: true};
const member = {id: 'member-a', user_metadata: {nickname: '회원'}};
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 2)); };

function fixture({play = false, shared = false, user = member, identity = adult, delayIdentity = false, authError = null, authErrorAfter = 0, identityError = null} = {}) {
  const dom = new JSDOM(page, {url: 'https://fixture.test/photo-ttang.html' + (play ? '?play_store=1' : ''), runScripts: 'outside-only'});
  const w = dom.window, d = w.document, callbacks = [];
  const state = {user, identity, authError, identityError, creates: 0, authReads: 0, identityReads: 0, finishIdentity: null};
  w.setInterval = () => 0;
  w.eval(read('config.js'));
  w.OJJUDA_CONFIG = {supabaseUrl: 'https://fixture.invalid', supabaseKey: 'fixture'};
  if (play) d.documentElement.dataset.playStoreAgit = 'true';
  const client = {
    auth: {
      getUser: async () => { state.authReads++; return {data: {user: state.user}, error: state.authReads > authErrorAfter ? state.authError : null}; },
      onAuthStateChange: callback => { callbacks.push(callback); return {data: {subscription: {unsubscribe() {}}}}; }
    },
    rpc: async name => {
      assert.equal(name, 'get_my_member_identity');
      state.identityReads++;
      if (delayIdentity && state.identityReads === 1) return new Promise(resolve => { state.finishIdentity = resolve; });
      return {data: state.identity, error: state.identityError};
    }
  };
  w.supabase = {createClient: () => { state.creates++; return client; }};
  if (shared) w.ojjudaSupabase = client;
  w.eval(read('games/matgo/matgo-access.js'));
  w.eval(read('games/photo-ttang/photo-ttang-access.js'));
  return {
    dom, w, d, state, client,
    boot() { w.eval(read('games/photo-ttang/photo-ttang-page.js')); },
    emit(event, nextUser) {
      state.user = nextUser;
      for (const callback of [...callbacks]) callback(event, nextUser ? {user: nextUser} : null);
    },
    close() { w.close(); }
  };
}

test('legacy photo bookmarks reach the member-aware entrance in web and Play without creating a forced demo', () => {
  for (const play of [false, true]) {
    const dom = new JSDOM(basic, {url: 'https://fixture.test/features/arcade/basic.html?game=photo_ttang'});
    const w = dom.window, navigations = [];
    if (play) w.document.documentElement.dataset.playStoreAgit = 'true';
    try {
      const location = {href: w.location.href, origin: w.location.origin, hash: '', replace: value => navigations.push(value), reload() {}};
      vm.runInNewContext(read('features/arcade/basic.js'), {window: w, document: w.document, location, URL, crypto: w.crypto});
      assert.equal(navigations.length, 1);
      const destination = new URL(navigations[0], location.origin);
      assert.equal(destination.pathname, '/photo-ttang.html');
      assert.equal(destination.searchParams.get('play_store'), play ? '1' : null);
      assert.equal(destination.searchParams.has('demo'), false);
      assert.equal(w.document.querySelectorAll('iframe').length, 0);
    } finally { w.close(); }
  }
});

test('verified members reuse one auth client and wait for the server gate before full play in web and Play', async () => {
  for (const play of [false, true]) for (const shared of [false, true]) {
    const f = fixture({play, shared, delayIdentity: true});
    try {
      f.boot();
      await settle();
      assert.equal(f.d.querySelector('iframe'), null, 'a pending age check cannot start either member play or a demo');
      assert.equal(f.d.getElementById('hero-wrap').hidden, true);
      assert.equal(f.w.ojjudaSupabase, f.client);
      assert.equal(await f.w.OjjudaGetClient(), f.client);
      assert.equal(f.state.creates, shared ? 0 : 1, 'navigation and the game share one default-session auth client');
      assert.equal(typeof f.state.finishIdentity, 'function');
      f.state.finishIdentity({data: adult, error: null});
      await settle();
      const frame = f.d.querySelector('iframe');
      assert.ok(frame, 'a server-approved member reaches full play');
      assert.equal(frame.dataset.demo, '0');
      assert.equal(new URL(frame.src).searchParams.has('demo'), false);
      assert.equal(f.w.OjjudaPhotoTtangBridge.client, f.client);
      assert.equal(f.d.getElementById('header-login').hidden, true);
    } finally { f.close(); }
  }
});

test('guest, anonymous, minor and incomplete identity states cannot open member play or retain a previous account', async () => {
  for (const options of [
    {user: null, authError: {name: 'AuthSessionMissingError'}},
    {user: {id: 'anonymous', is_anonymous: true}},
    {identity: {age: 18, adult_eligible: false, locked: true}},
    {identity: null}
  ]) {
    const f = fixture(options);
    try {
      f.boot(); await settle();
      assert.equal(f.d.querySelector('iframe[data-demo="0"]'), null);
      assert.equal(f.w.OjjudaPhotoTtangBridge.client, null);
      assert.equal(f.w.OjjudaPhotoTtangAccess.allowed(), false);
    } finally { f.close(); }
  }
  const f = fixture();
  try {
    f.boot(); await settle();
    assert.ok(f.d.querySelector('iframe[data-demo="0"]'));
    f.state.identity = {age: 18, adult_eligible: false, locked: true};
    f.emit('SIGNED_IN', {id: 'minor'});
    assert.equal(f.d.querySelector('iframe'), null, 'an account switch immediately disposes the prior member frame');
    await settle();
    assert.equal(f.w.OjjudaPhotoTtangBridge.client, null);
    assert.equal(f.d.querySelector('iframe[data-demo="0"]'), null);
    f.emit('SIGNED_OUT', null); await settle();
    assert.equal(f.d.getElementById('header-login').hidden, false);
  } finally { f.close(); }
});

test('Auth and member-identity connection failures stay retry states without a false guest login or demo', async () => {
  for (const failure of ['auth', 'identity-auth', 'identity-rpc']) for (const recovery of ['retry', 'online', 'visible']) {
    const f = fixture({
      authError: failure === 'identity-rpc' ? null : {name: 'AuthRetryableFetchError', status: 0},
      authErrorAfter: failure === 'identity-auth' ? 1 : 0,
      identityError: failure === 'identity-rpc' ? {message: 'temporary network error'} : null
    });
    try {
      f.boot(); await settle();
      assert.equal(f.d.querySelector('iframe'), null);
      assert.equal(f.d.getElementById('start-demo').hidden, true);
      assert.equal(f.d.getElementById('header-login').hidden, true);
      assert.equal(f.d.getElementById('continue-login').hidden, true);
      assert.equal(f.d.getElementById('retry-age').hidden, false);
      assert.match(f.d.getElementById('page-status').textContent, /확인/);
      f.d.getElementById('start-demo').click();
      assert.equal(f.d.querySelector('iframe'), null, failure + ' blocks a stale start action as well as hiding the button');
      f.state.authError = null; f.state.identityError = null;
      if (recovery === 'retry') f.d.getElementById('retry-age').click();
      if (recovery === 'online') f.w.dispatchEvent(new f.w.Event('online'));
      if (recovery === 'visible') {
        Object.defineProperty(f.d, 'hidden', {value: false, configurable: true});
        f.d.dispatchEvent(new f.w.Event('visibilitychange'));
      }
      await settle();
      assert.ok(f.d.querySelector('iframe[data-demo="0"]'), recovery + ' rechecks the saved member session and server eligibility');
      assert.equal(f.w.OjjudaPhotoTtangBridge.client, f.client);
    } finally { f.close(); }
  }
});
