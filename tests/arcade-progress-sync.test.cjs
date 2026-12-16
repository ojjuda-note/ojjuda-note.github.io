/* Arcade progress sync: which save wins, how a game's rank is measured, and the
   guest boundary. No browser needed; the module takes its storage and server. */
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const api = require(path.resolve(__dirname, '../shared/games/arcade-progress-sync.js'));

const { GAMES, gameFor, decide, createSync } = api;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() { return data.size; },
    key(index) { return [...data.keys()][index] ?? null; },
    getItem(name) { return data.has(name) ? data.get(name) : null; },
    setItem(name, value) { data.set(name, String(value)); },
    removeItem(name) { data.delete(name); }
  };
}

function accountServer() {
  const rows = new Map();
  let clock = Date.parse('2026-12-16T09:00:00Z');
  const copy = value => JSON.parse(JSON.stringify(value));
  return {
    rows,
    calls: [],
    tick(ms = 1000) { clock += ms; },
    async send(request) {
      this.calls.push(request.action);
      if (request.action === 'list') return [...rows.values()].map(copy);
      const stored = rows.get(request.game);
      if (stored && stored.rank > request.rank) {
        return { ok: true, status: 'stale', progress: copy(stored) };
      }
      clock += 1000;
      const row = { game: request.game, rank: request.rank, payload: copy(request.payload), updated_at: new Date(clock).toISOString() };
      rows.set(request.game, row);
      return { ok: true, status: 'saved', progress: copy(row) };
    }
  };
}

function sync(storage, server, now = { value: Date.parse('2026-12-16T09:00:00Z') }) {
  return createSync({
    storage,
    send: request => server.send(request),
    memoryKey: 'ojjuda.arcade.cloud.v1:member',
    now: () => now.value
  });
}

const sacheonStage10 = { 'ojjuda-sacheonseong-v1': JSON.stringify({ unlocked: 10, stage: 10, sound: true }) };
const sacheonStage1 = { 'ojjuda-sacheonseong-v1': JSON.stringify({ unlocked: 1, stage: 1, sound: false }) };

test('every account save belongs to exactly one game, and a guest save to none', () => {
  assert.equal(gameFor('ojjuda:ant-hunter:v1:8f1c4d5e-0000-4000-8000-000000000000')?.id, 'ant');
  assert.equal(gameFor('ojjuda:ant-hunter:v1:guest'), null);
  assert.equal(gameFor('ojjuda.saetbyeol.save.v1:guest'), null);
  assert.equal(gameFor('ojjuda-sacheonseong-records-v1')?.id, 'sacheonseong');
  assert.equal(gameFor('ojjuda-breakout-last-stage-v1')?.id, 'breakout');
  assert.equal(gameFor('ojjuda-screw-box-stage-v2:8f1c4d5e-0000-4000-8000-000000000000')?.id, 'screw');
  assert.equal(gameFor('jjuda-spot-six-v1')?.id, 'spot');
  assert.equal(gameFor('ojjuda-bang-practice-v1')?.id, 'bang');
  assert.equal(gameFor('ojjuda-tour-save-v1:guest'), null);
  assert.equal(gameFor('ojjuda:arcade:menu:1:guest'), null);
  assert.equal(gameFor('bang-sound'), null, 'a device setting stays on the device');
  assert.equal(gameFor('ojjuda.arcade.practice.v1.ant'), null, 'a tutorial visit stays on the device');
  assert.equal(new Set(GAMES.map(game => game.id)).size, GAMES.length);
});

test('a further save measures higher than an earlier one, and an empty device is zero', () => {
  const ant = api.gameById('ant');
  const early = { 'ojjuda:ant-hunter:v1:member': JSON.stringify({ kills: 20, huntLevel: 2, weaponTier: 1, tracks: { power: 1 } }) };
  const later = { 'ojjuda:ant-hunter:v1:member': JSON.stringify({ kills: 60, huntLevel: 3, weaponTier: 2, tracks: { power: 4 } }) };
  assert.equal(ant.rank({}), 0);
  assert.ok(ant.rank(later) > ant.rank(early));
  const saetbyeol = api.gameById('saetbyeol');
  assert.equal(saetbyeol.rank({}), 0);
  assert.ok(saetbyeol.rank({ 'ojjuda.saetbyeol.save.v1:member': JSON.stringify({ stage: 6, maxStage: 6, lv: { a: 2 }, mem: [1, 1] }) })
    > saetbyeol.rank({ 'ojjuda.saetbyeol.save.v1:member': JSON.stringify({ stage: 3, maxStage: 3, lv: { a: 2 }, mem: [1, 1] }) }));
  const archery = api.gameById('archery');
  assert.ok(archery.rank({ 'forest-archer-progress-distance-v5': JSON.stringify({ unlocked: 39, mainRounds: 5 }) })
    > archery.rank({ 'forest-archer-progress-distance-v5': JSON.stringify({ unlocked: 12, mainRounds: 5 }) }));
  const mines = api.gameById('mines');
  assert.ok(mines.rank({ 'ojjuda.mines.save.v1:member': JSON.stringify({ best: [37, null, 90], cb: {} }) })
    > mines.rank({ 'ojjuda.mines.save.v1:member': JSON.stringify({ best: [37, null, null], cb: {} }) }));
  assert.equal(api.gameById('solitaire').rank({ 'ojjuda-solitaire-v1:member': '{}' }), 0, 'a round in progress has no rank');
});

test('a new device takes the account save, and a further local save is uploaded', async () => {
  const server = accountServer();
  server.rows.set('sacheonseong', { game: 'sacheonseong', rank: 10e6 + 10e3, payload: sacheonStage10, updated_at: '2026-12-16T08:00:00.000Z' });
  const fresh = memoryStorage();
  await sync(fresh, server).load();
  assert.equal(JSON.parse(fresh.getItem('ojjuda-sacheonseong-v1')).unlocked, 10, 'the first level does not appear on a new device');

  const carried = memoryStorage(sacheonStage10);
  carried.setItem('ojjuda-sacheonseong-v1', JSON.stringify({ unlocked: 14, stage: 14, sound: true }));
  await sync(carried, server).load();
  assert.equal(server.rows.get('sacheonseong').rank, 14e6 + 14e3, 'a save further along is the one kept');
});

test('a stale save cannot replace progress the account already reached', async () => {
  const server = accountServer();
  server.rows.set('sacheonseong', { game: 'sacheonseong', rank: 10e6 + 10e3, payload: sacheonStage10, updated_at: '2026-12-16T08:00:00.000Z' });
  // Two devices reach the same stage. The other one then plays on and saves
  // first, so this device's copy is behind when it arrives.
  const storage = memoryStorage({ ...sacheonStage10, 'ojjuda.arcade.cloud.v1:member': JSON.stringify({ sacheonseong: { rank: 10e6 + 10e3, at: Date.parse('2026-12-16T08:00:00.000Z') } }) });
  const state = sync(storage, server);
  await state.load();
  const ahead = { 'ojjuda-sacheonseong-v1': JSON.stringify({ unlocked: 16, stage: 16, sound: true }) };
  await server.send({ action: 'save', game: 'sacheonseong', rank: 16e6 + 16e3, payload: ahead });
  await state.push(api.gameById('sacheonseong'));
  assert.equal(server.rows.get('sacheonseong').rank, 16e6 + 16e3, 'the server keeps the further save');
  assert.equal(JSON.parse(storage.getItem('ojjuda-sacheonseong-v1')).unlocked, 16, 'and the device shows it instead of losing it');
});

test('a save written on another device since this one last looked is taken', async () => {
  const server = accountServer();
  server.rows.set('sacheonseong', { game: 'sacheonseong', rank: 10e6 + 10e3, payload: sacheonStage10, updated_at: '2026-12-16T08:00:00.000Z' });
  const seenAt = Date.parse('2026-12-16T07:00:00.000Z');
  const local = { 'ojjuda-sacheonseong-v1': JSON.stringify({ unlocked: 10, stage: 10, sound: false }) };
  assert.equal(decide(api.gameById('sacheonseong'), local, server.rows.get('sacheonseong'), seenAt), 'adopt');
  assert.equal(decide(api.gameById('sacheonseong'), local, server.rows.get('sacheonseong'), Date.parse('2026-12-16T08:00:00.000Z')), 'push',
    'nothing changed on the account, so this device keeps its own settings');
  assert.equal(decide(api.gameById('sacheonseong'), sacheonStage10, server.rows.get('sacheonseong'), 0), 'idle');
});

test('a round in progress follows the account, and finishing it clears the other device', async () => {
  const server = accountServer();
  const storage = memoryStorage({ 'ojjuda-onecard-solo-v1': JSON.stringify({ state: { status: 'playing' }, opponents: 4 }) });
  const state = sync(storage, server);
  await state.load();
  await state.push(api.gameById('onecard'));
  assert.equal(server.rows.get('onecard').payload['ojjuda-onecard-solo-v1'] !== undefined, true);

  const other = memoryStorage();
  await sync(other, server).load();
  assert.ok(other.getItem('ojjuda-onecard-solo-v1'), 'the other device continues the same round');
  other.removeItem('ojjuda-onecard-solo-v1');
  const cleared = sync(other, server);
  await cleared.load();
  await cleared.push(api.gameById('onecard'));
  assert.equal(server.rows.get('onecard').payload['ojjuda-onecard-solo-v1'], undefined, 'a finished round does not come back elsewhere');
  const third = memoryStorage();
  await sync(third, server).load();
  assert.equal(third.getItem('ojjuda-onecard-solo-v1'), null, 'and a new device does not start a finished round');
});

test('a round cleared on the account also clears the device that still held it', async () => {
  const server = accountServer();
  const row = { game: 'solitaire', rank: 0, payload: {}, updated_at: '2026-12-16T09:30:00.000Z' };
  server.rows.set('solitaire', row);
  const storage = memoryStorage({
    'ojjuda-solitaire-v1:member': '{"table":1}',
    'ojjuda.arcade.cloud.v1:member': JSON.stringify({ solitaire: { rank: 0, at: Date.parse('2026-12-16T09:00:00.000Z') } })
  });
  const state = sync(storage, server);
  await state.load();
  assert.equal(storage.getItem('ojjuda-solitaire-v1:member'), null, 'the finished round does not come back on this device');
  assert.equal(server.calls.includes('save'), false, 'and it is not uploaded again');
});

test('a write by a game is uploaded once, shortly after it lands', async () => {
  const server = accountServer();
  const storage = memoryStorage();
  const state = sync(storage, server);
  await state.load();
  server.calls.length = 0;
  storage.setItem('ojjuda-breakout-last-stage-v1', '12');
  state.touch('ojjuda-breakout-last-stage-v1');
  storage.setItem('ojjuda-breakout-last-stage-v1', '13');
  state.touch('ojjuda-breakout-last-stage-v1');
  state.flush();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(server.calls.filter(call => call === 'save').length, 1, 'two writes share one save');
  assert.equal(server.rows.get('breakout').rank, 13);
});

test('a failed upload is retried rather than dropped', async () => {
  const server = accountServer();
  let offline = false;
  const storage = memoryStorage({
    'ojjuda.arcade.cloud.v1:member': JSON.stringify({ breakout: { rank: 0, at: 0 } })
  });
  const state = createSync({
    storage,
    memoryKey: 'ojjuda.arcade.cloud.v1:member',
    send: async request => {
      if (offline) throw Error('offline');
      return server.send(request);
    }
  });
  await state.load();
  offline = true;
  storage.setItem('ojjuda-breakout-last-stage-v1', '40');
  state.touch('ojjuda-breakout-last-stage-v1');
  state.flush();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(server.rows.has('breakout'), false);
  offline = false;
  state.flush();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(server.rows.get('breakout').rank, 40);
});
