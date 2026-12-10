const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'world.html'), 'utf8');
const start = source.indexOf('let boardInviteReader=');
const end = source.indexOf('async function j0(', start);
assert.ok(start >= 0 && end > start, 'board invitation receiver is present');
const receiver = source.slice(start, end);
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {resolve = yes; reject = no;});
  return {promise, resolve, reject};
};
const invite = (id, p2 = 'receiver') => ({id, p1: 'sender', p2, p1_nick: '친구', p2_nick: '나', kind: 'janggi', status: 'invited'});

function fixture({rows = [], hidden = false, availability = async () => true} = {}) {
  const document = new EventTarget(), window = new EventTarget();
  const popups = [], messages = [], opened = [], reads = [], channels = [], removed = [], tasks = new Map(), errors = [];
  let modal = false, nextRead, timer = 0;
  document.hidden = hidden;
  document.querySelector = () => modal ? {} : null;
  document.getElementById = () => null;
  function makeClient() {
    const authListeners = new Set();
    const client = {
      auth: {
        onAuthStateChange(callback) {
          authListeners.add(callback);
          return {data: {subscription: {unsubscribe() {authListeners.delete(callback);}}}};
        }
      },
      authListeners,
      authEvent(event, session) {for (const callback of [...authListeners]) callback(event, session);},
      channel(name) {
        const channel = {name, handlers: [], on(type, filter, callback) {this.handlers.push({filter, callback}); return this;},
          subscribe(callback) {this.status = callback; return this;}};
        channels.push(channel); return channel;
      },
      removeChannel(channel) {removed.push(channel); return Promise.resolve('ok');},
      from(table) {
        assert.equal(table, 'board_games');
        const filters = [];
        const query = {
          select() {return this;},
          eq(key, value) {filters.push([key, value]); return this;},
          order() {return this;},
          limit() {return this;},
          maybeSingle() {this.single = true; return this;},
          then(resolve, reject) {
            reads.push({client, filters: [...filters]});
            const pause = nextRead; nextRead = null;
            const found = rows.filter(row => filters.every(([key, value]) => row[key] === value));
            return (pause || Promise.resolve({data: this.single ? found[0] || null : found})).then(resolve, reject);
          }
        };
        return query;
      }
    };
    return client;
  }
  const client = makeClient();
  const context = vm.createContext({window, document, D: {online: true, user: {id: 'receiver'}}, S: client, g: {}, R0: false, worldAuthEpoch: 0,
    console: {error: (...args) => errors.push(args)},
    worldPlayFeatureAllowed: () => true, installWorldFriendInvites() {}, Xs: availability,
    kh: row => {popups.push(row); modal = true;}, M: text => messages.push(text),
    ra: () => ({name: '장기', open: row => opened.push(row)}), Ua() {},
    setTimeout: (fn, ms) => {tasks.set(++timer, {fn, ms}); return timer;}, clearTimeout: id => tasks.delete(id)
  });
  vm.runInContext(receiver, context);
  const live = row => channels.at(-1).handlers.find(({filter}) => filter.event === (row.p2 === context.D.user?.id ? 'INSERT' : 'UPDATE')).callback({new: row});
  return {context, client, document, window, popups, messages, opened, reads, channels, removed, tasks, errors, live, makeClient,
    setRows(next) {rows = next;}, pauseRead(promise) {nextRead = promise;}, closeModal() {modal = false;},
    start: () => context.Q0(),
    async show() {document.hidden = false; document.dispatchEvent(new Event('visibilitychange')); await tick();},
    async status(status) {channels.at(-1).status(status); await tick();}
  };
}

test('initial entry restores only pending received invitations and deduplicates live/reconnect delivery', async () => {
  const row = invite('missed-before-entry');
  const f = fixture({rows: [row, invite('foreign', 'other'), {...invite('finished'), status: 'playing'}]});
  await f.start();
  assert.deepEqual(f.popups.map(item => item.id), [row.id]);
  assert.equal(f.context.g.bdInvites, 1);
  assert.deepEqual(f.reads[0].filters, [['p2', 'receiver'], ['status', 'invited']]);
  f.live(row); await f.status('SUBSCRIBED');
  assert.equal(f.popups.length, 1);
  assert.equal(f.context.g.bdInvites, 1, 'recovered and realtime copies count once');
  assert.equal(f.tasks.size, 0, 'receiving does not start periodic polling');
});

test('a reconnect during an in-flight snapshot schedules one trailing read', async () => {
  const snapshot = deferred(), row = invite('between-read-and-subscribe');
  const f = fixture(); f.pauseRead(snapshot.promise);
  const starting = f.start(); await tick();
  assert.equal(f.reads.length, 1);
  f.setRows([row]);
  f.channels[0].status('SUBSCRIBED');
  f.channels[0].status('SUBSCRIBED');
  snapshot.resolve({data: []}); await starting; await tick();
  assert.equal(f.reads.length, 2);
  assert.deepEqual(f.popups.map(item => item.id), [row.id]);
  assert.equal(f.tasks.size, 0);
});

test('hidden pages defer reads and live popups until visibility or page restoration', async () => {
  const row = invite('while-hidden'), f = fixture({rows: [row], hidden: true});
  await f.start(); f.live(row); await f.status('SUBSCRIBED');
  assert.equal(f.reads.length, 0); assert.equal(f.popups.length, 0); assert.equal(f.tasks.size, 0);
  await f.show();
  assert.deepEqual(f.popups.map(item => item.id), [row.id]);
  f.closeModal(); f.window.dispatchEvent(new Event('pagehide'));
  const next = invite('while-away'); f.setRows([row, next]); f.live(next);
  f.window.dispatchEvent(new Event('focus')); await tick();
  assert.equal(f.reads.length, 1); assert.equal(f.popups.length, 1);
  f.window.dispatchEvent(new Event('pageshow')); await tick();
  assert.deepEqual(f.popups.map(item => item.id), [row.id, next.id]);
  assert.equal(f.tasks.size, 0);
});

test('logout during availability setup prevents an obsolete subscription and supports a later login', async () => {
  const ready = deferred(), f = fixture({availability: () => ready.promise});
  const starting = f.start();
  f.client.authEvent('SIGNED_OUT', null);
  f.context.D.online = false; f.context.D.user = null; f.context.worldAuthEpoch++;
  ready.resolve(true); await starting;
  assert.equal(f.channels.length, 0); assert.equal(f.reads.length, 0); assert.equal(f.client.authListeners.size, 0);
  f.context.D.online = true; f.context.D.user = {id: 'receiver'};
  f.setRows([invite('after-sign-in')]); await f.start();
  assert.equal(f.channels.length, 1); assert.equal(f.popups[0].id, 'after-sign-in');
});

test('concurrent initial callers share availability and create a single receiver', async () => {
  const ready = deferred(); let checks = 0;
  const f = fixture({availability: () => {checks++; return ready.promise;}});
  const first = f.start(), second = f.start();
  assert.equal(checks, 1); ready.resolve(true); await Promise.all([first, second]);
  assert.equal(f.channels.length, 1); assert.equal(f.reads.length, 1); assert.equal(f.client.authListeners.size, 1);
});

test('an account/client change ignores late reads and removes the previous receiver', async () => {
  const pending = deferred(), f = fixture(); f.pauseRead(pending.promise);
  const old = f.start(); await tick();
  const oldChannel = f.channels[0], oldEvent = oldChannel.handlers[0].callback;
  f.context.D.user = {id: 'new-owner'}; f.context.worldAuthEpoch++;
  f.context.S = f.makeClient(); f.setRows([invite('new-account', 'new-owner')]);
  await f.start();
  oldEvent({new: invite('old-live')});
  pending.resolve({data: [invite('old-snapshot')]}); await old; await tick();
  assert.deepEqual(f.popups.map(item => item.id), ['new-account']);
  assert.deepEqual(f.removed, [oldChannel]);
  assert.equal(f.client.authListeners.size, 0);
});

test('same-account token refresh retains the receiver but signout cancels pending work', async () => {
  const f = fixture(); await f.start();
  f.client.authEvent('TOKEN_REFRESHED', {user: {id: 'receiver'}});
  f.client.authEvent('INITIAL_SESSION', null);
  await f.start(); assert.equal(f.channels.length, 1); assert.equal(f.removed.length, 0);
  const snapshot = deferred(); f.pauseRead(snapshot.promise);
  f.channels[0].status('SUBSCRIBED'); await tick();
  f.context.setPendingBoardInvite('outbound'); assert.equal(f.tasks.size, 1);
  f.client.authEvent('SIGNED_OUT', null);
  snapshot.resolve({data: [invite('late-after-signout')]}); await tick();
  f.channels[0].handlers[0].callback({new: invite('late-live')});
  assert.equal(f.popups.length, 0); assert.equal(f.tasks.size, 0);
  assert.equal(f.removed.length, 1); assert.equal(f.client.authListeners.size, 0);
});

test('a failed initial read retries after reconnect without duplicating a delivered invitation', async () => {
  const failed = deferred(), f = fixture(); f.pauseRead(failed.promise);
  const starting = f.start(); await tick();
  failed.reject(Error('temporary network failure')); await starting;
  assert.equal(f.errors.length, 1); assert.equal(f.popups.length, 0);
  const row = invite('recovered'); f.setRows([row]); await f.status('SUBSCRIBED');
  assert.equal(f.popups.length, 1); f.live(row); assert.equal(f.popups.length, 1);
});

test('the existing sender timer still runs only for a foreground outstanding invitation', async () => {
  const f = fixture(); await f.start(); assert.equal(f.tasks.size, 0);
  f.context.setPendingBoardInvite('outbound'); assert.equal(f.tasks.size, 1);
  f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange')); assert.equal(f.tasks.size, 0);
  f.document.hidden = false; f.document.dispatchEvent(new Event('visibilitychange')); await tick();
  const [id, task] = [...f.tasks][0]; assert.equal(task.ms, 3000);
  f.setRows([{...invite('outbound', 'friend'), p1: 'receiver', status: 'playing'}]);
  f.tasks.delete(id); await task.fn();
  assert.equal(f.opened[0].id, 'outbound'); assert.equal(f.context.g.bdWaiting, null); assert.equal(f.tasks.size, 0);
});
