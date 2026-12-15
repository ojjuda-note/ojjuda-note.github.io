const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../games/matgo/matgo-access.js'), 'utf8');
function createFixture(age = 19, playStore = false) {
  const values = new Map(); let callback;
  const state = { user: { id: 'member-a' }, identity: { age, adult_eligible: age >= 19, locked: true }, error: null, rpcCalls: 0 };
  const root = { location: { origin: 'https://fixture.test' },
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } };
  root.document = { documentElement: { dataset: playStore ? { playStoreAgit: 'true' } : {},
    setAttribute() {}, removeAttribute() {} }, querySelectorAll: () => [] };
  root.parent = root;
  vm.runInNewContext(source, { window: root, setTimeout, clearTimeout });
  const client = { auth: { getUser: async () => ({ data: { user: state.user } }),
    onAuthStateChange: cb => { callback = cb; return { data: { subscription: { unsubscribe() {} } } }; } },
    rpc: async name => { assert.equal(name, 'get_my_member_identity'); state.rpcCalls++; return { data: state.identity, error: state.error }; } };
  root.OjjudaMatgoAccess.configure(client);
  return { root, api: root.OjjudaMatgoAccess, state, values, client, event: (name, user) => callback(name, user ? { user } : null) };
}
async function verifyEnvironment(playStore) {
  const fixture = age => createFixture(age, playStore);
  for (const age of [19, 20, 35, 90]) {
    const f = fixture(age);
    assert.equal(f.api.visible(), false, 'membership must be checked before showing Matgo');
    await f.api.check();
    assert.equal(f.api.allowed(), true); assert.equal(f.api.visible(), true);
    assert.equal(f.state.rpcCalls, 1, 'both web and Play require the server eligibility response');
  }
  for (const age of [0, 14, 18]) { const f = fixture(age); await assert.rejects(f.api.check(), e => e.code === 'underage'); assert.equal(f.api.allowed(), false); assert.equal(f.api.visible(), false); }
  for (const age of [null, '19', 19.1, NaN, 151]) { const f = fixture(age); await assert.rejects(f.api.check()); }
  const beforeBirthday = fixture(18);
  beforeBirthday.state.identity.adult_eligible = true;
  const eligible = await beforeBirthday.api.check();
  assert.equal(eligible.adultEligible, true);
  assert.equal(eligible.age, 18, 'the server returns birthday-based age separately');
  assert.equal(beforeBirthday.api.visible(19), true, 'the adult menu uses the server eligibility decision');
  assert.equal(beforeBirthday.api.visible(20), false);
  for (const flag of [undefined, null, 'true', 1]) {
    const incomplete = fixture(25);
    incomplete.state.identity.adult_eligible = flag;
    await assert.rejects(incomplete.api.check(), e => e.code === 'unavailable');
    assert.equal(incomplete.api.visible(), false);
  }
  const guest = fixture(); guest.state.user = null;
  await assert.rejects(guest.api.check(), e => e.code === 'login'); assert.equal(guest.state.rpcCalls, 0);
  assert.equal(guest.api.visible(), false);
  const anonymous = fixture(); anonymous.state.user = { id: 'anonymous-guest', is_anonymous: true };
  await assert.rejects(anonymous.api.check(), e => e.code === 'login'); assert.equal(anonymous.state.rpcCalls, 0);
  assert.equal(anonymous.api.visible(), false);
  const missing = fixture(); missing.state.identity = null;
  await assert.rejects(missing.api.check(), e => e.code === 'identity');
  assert.equal(missing.api.visible(), false);
  const spoof = fixture(18); spoof.state.user.user_metadata = { age: 30, adult: true }; spoof.values.set('adultVerified', 'true');
  await assert.rejects(spoof.api.check(), e => e.code === 'underage');
  const outage = fixture(); outage.state.error = new Error('offline');
  await assert.rejects(outage.api.check(), e => e.code === 'unavailable'); assert.equal(outage.api.visible(), false);
  const unlocked = fixture(); unlocked.state.identity.locked = false; await assert.rejects(unlocked.api.check());
  const f = fixture(); await f.api.check(); assert.equal(f.api.visible(),true);
  let revoked = 0; f.api.subscribe(() => revoked++);
  f.event('SIGNED_OUT'); assert.equal(f.api.allowed(), false); assert.equal(f.api.visible(),false); assert.equal(revoked, 1);
  f.state.user = { id: 'member-b' }; await f.api.check();
  f.state.user = { id: 'member-a' }; f.event('SIGNED_IN', f.state.user);
  assert.equal(f.api.allowed(), false); await f.api.check();
  const race = fixture(); let resolve;
  race.client.rpc = () => new Promise(r => { resolve = r; });
  const check = race.api.check();
  while (!resolve) await new Promise(r => setImmediate(r));
  race.event('SIGNED_OUT'); resolve({ data: { age: 19, adult_eligible: true, locked: true } });
  await assert.rejects(check, e => e.code === 'login'); assert.equal(race.api.allowed(), false);
  const saved = fixture(); saved.state.identity = null;
  await assert.rejects(saved.api.check(), e => e.code === 'identity');
  saved.state.identity = { age: 35, adult_eligible: true, locked: true };
  await saved.api.refresh(); assert.equal(saved.api.visible(), true, 'saved identity is rechecked without a login');
  const stale = fixture(); let finishOld, reads = 0;
  stale.client.rpc = () => ++reads === 1 ? new Promise(resolve => { finishOld = resolve; })
    : Promise.resolve({ data: { age: 35, adult_eligible: true, locked: true } });
  const old = assert.rejects(stale.api.check(), e => e.code === 'identity');
  while (!finishOld) await new Promise(r => setImmediate(r));
  const fresh = stale.api.refresh();
  finishOld({ data: null });
  await old; await fresh;
  assert.equal(reads, 2, 'save refresh does not reuse a check started before the save');
  assert.equal(stale.api.visible(), true);
  stale.client.rpc = async () => ({ data: { age: 18, adult_eligible: false, locked: true } });
  await assert.rejects(stale.api.refresh(), e => e.code === 'underage');
  assert.equal(stale.api.visible(), false, 'refresh still enforces the server age restriction');
  const resume = fixture(); let finishResume;
  resume.client.rpc = () => new Promise(resolve => { finishResume = resolve; });
  const resumed = resume.api.check();
  while (!finishResume) await new Promise(r => setImmediate(r));
  resume.event('SIGNED_IN', resume.state.user);
  resume.event('TOKEN_REFRESHED', resume.state.user);
  finishResume({ data: { age: 35, adult_eligible: true, locked: true } });
  await resumed;
  assert.equal(resume.api.visible(), true, 'same-user resume events must not cancel an age check');
  const switched = fixture(); let finishPrevious;
  switched.client.rpc = () => new Promise(resolve => { finishPrevious = resolve; });
  const previous = assert.rejects(switched.api.check(), e => e.code === 'login');
  while (!finishPrevious) await new Promise(r => setImmediate(r));
  switched.event('SIGNED_OUT');
  switched.state.user = { id: 'new-adult' };
  switched.event('SIGNED_IN', switched.state.user);
  switched.client.rpc = async () => ({ data: { age: 35, adult_eligible: true, locked: true } });
  await switched.api.check();
  finishPrevious({ data: { age: 35, adult_eligible: true, locked: true } });
  await previous;
  assert.equal(switched.api.visible(), true, 'an old account response must not hide the new account games');
  const reconnect = fixture();
  reconnect.client.auth.getUser = async () => ({ error: { name: 'AuthRetryableFetchError', status: 0 } });
  await assert.rejects(reconnect.api.check(), e => e.code === 'unavailable');
  assert.equal(reconnect.api.visible(), false, 'network errors never grant adult access');
}
(async () => {
  for (const playStore of [false, true]) await verifyEnvironment(playStore);
  console.log('PASS: web and Play adult/minor boundaries, guest, missing identity, server error, local spoof, logout race and age-based button visibility');
})().catch(error => { console.error(error); process.exitCode = 1; });
