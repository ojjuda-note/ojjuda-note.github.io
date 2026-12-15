const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(process.env.OJJUDA_ROOMS_JS || path.join(__dirname, '../features/arcade/arcade-rooms.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const room = (patch = {}) => ({
  room_no: 23, kind: 'matgo', title: '막고 같이 해요', host_name: '방장',
  players: 1, capacity: 2, status: 'waiting', is_member: false, is_host: false,
  match_id: null, ...patch
});

function fixture(t, { adult = true, actor = 'member-a', play = true, rooms = [] } = {}) {
  const dom = new JSDOM('<button data-arcade-action="available"></button><main><section data-arcade-rooms></section></main><div id="modal-root"></div>', {
    url: 'https://fixture.test/world.html', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window, doc = w.document, calls = [], launches = [], notifications = [];
  const state = { adult, actor, data: { ok: true, rooms, mine: null, can_matgo: adult }, arcadeVisits: 0 };
  if (play) doc.documentElement.dataset.playStoreAgit = 'true';
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.openMatgo = async options => { launches.push(JSON.parse(JSON.stringify(options))); };
  w.eval(source);
  const app = w.OjjudaArcadeRooms.create({
    client: { rpc(name, params) {
      calls.push({ name, params: JSON.parse(JSON.stringify(params)) });
      assert.equal(name, 'arcade_room_service');
      assert.equal(params.p_action, 'list', 'Matgo entry must retain the existing access and wallet flow');
      return Promise.resolve({ data: JSON.parse(JSON.stringify(state.data)), error: null });
    } },
    getUserId: () => state.actor,
    matgoAllowed: () => Boolean(state.actor && state.adult),
    notify: text => notifications.push(text),
    canOpen: () => true,
    onOpen() {}, onFreshGame() {},
    goArcade() { state.arcadeVisits++; },
    closeModal() { doc.getElementById('modal-root').replaceChildren(); },
    renderModal(html) { doc.getElementById('modal-root').innerHTML = html; }
  });
  t.after(() => { app.dispose(); w.close(); });
  return {
    w, doc, app, state, calls, launches, notifications,
    list: () => doc.querySelector('[data-arcade-rooms]'),
    form: () => doc.getElementById('arcade-room-form'),
    async start() { app.sync(); await tick(); await tick(); }
  };
}

test('eligible Play members see and join waiting Matgo rooms through the existing online entry', async t => {
  const f = fixture(t, { rooms: [room(), room({ room_no: 24, kind: 'chess', title: '체스 같이 해요' })] });
  await f.start();
  assert.deepEqual(Array.from(f.list().querySelectorAll('.arcade-room-copy h4'), node => node.textContent), ['막고 같이 해요', '체스 같이 해요']);
  assert.equal(f.doc.querySelector('[data-arcade-action="available"]').textContent, '참여 가능 2개');

  const filter = f.list().querySelector('[data-room-filter]');
  assert.ok(filter.querySelector('option[value="matgo"]'));
  filter.value = 'matgo';
  filter.dispatchEvent(new f.w.Event('change', { bubbles: true }));
  assert.equal(f.list().querySelectorAll('.arcade-room-card').length, 1);
  const join = f.list().querySelector('[data-arcade-action="join"][data-room="23"]');
  assert.equal(join.disabled, false);
  join.click();
  await tick();
  assert.deepEqual(f.launches, [{ joinRoom: 23 }]);
  assert.ok(f.calls.every(call => call.params.p_action === 'list'), 'the room list does not bypass online access checks with a direct join');
});

test('eligible Play members can select Matgo and submit a multiplayer room title', async t => {
  const f = fixture(t);
  await f.start();
  f.app.openCreate('matgo');
  const form = f.form();
  assert.ok(form);
  assert.equal(form.elements.kind.value, 'matgo');
  assert.ok(form.elements.kind.querySelector('option[value="matgo"]'));
  assert.equal(form.elements.kind.querySelector('option[value="drinking"]'), null);
  form.elements.title.value = '  친구와 막고 한 판  ';
  await form.onsubmit(new f.w.Event('submit', { cancelable: true }));
  assert.equal(f.launches.length, 1);
  assert.equal(f.launches[0].createTitle, '친구와 막고 한 판');
  assert.match(f.launches[0].createRequest, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
  assert.equal(f.form(), null);
  assert.equal(f.state.arcadeVisits, 1);
  assert.ok(f.calls.every(call => call.params.p_action === 'list'), 'creation delegates to the original Matgo access and wallet flow');
});

test('server-ineligible Play members cannot choose Matgo creation or find it as an available room', async t => {
  const f = fixture(t, { adult: false, rooms: [room(), room({ room_no: 24, kind: 'chess', title: '체스 같이 해요' })] });
  await f.start();
  assert.equal(f.list().querySelector('[data-room-filter] option[value="matgo"]'), null);
  assert.equal(f.doc.querySelector('[data-arcade-action="available"]').textContent, '참여 가능 1개');
  f.doc.querySelector('[data-arcade-action="available"]').click();
  assert.equal(f.list().querySelector('[data-room="23"]'), null);
  assert.ok(f.list().querySelector('[data-room="24"]'));

  f.app.openCreate('matgo');
  assert.ok(f.form());
  assert.equal(f.form().elements.kind.querySelector('option[value="matgo"]'), null);
  assert.notEqual(f.form().elements.kind.value, 'matgo');
  assert.deepEqual(f.launches, []);
});

test('restoring Play Matgo keeps party rooms, shortcuts and creation blocked', async t => {
  const f = fixture(t, { rooms: [room(), room({ room_no: 25, kind: 'drinking', title: '파티게임' })] });
  const shortcut = f.doc.createElement('a');
  shortcut.dataset.drinkingShortcut = '';
  shortcut.href = '/games/drinking/?mode=multi';
  f.doc.body.append(shortcut);
  await f.start();
  assert.ok(f.list().querySelector('[data-room="23"]'));
  assert.equal(f.list().querySelector('[data-room="25"]'), null);
  assert.equal(f.list().querySelector('option[value="drinking"]'), null);
  assert.equal(f.doc.querySelector('[data-drinking-shortcut]'), null);

  f.app.openCreate('drinking');
  assert.equal(f.form(), null);
  assert.equal(f.notifications.length, 1);
  assert.deepEqual(f.launches, []);
});

test('guests still need login before opening a Matgo multiplayer creation form', async t => {
  const f = fixture(t, { actor: null });
  await f.start();
  assert.equal(f.list().querySelector('[data-arcade-action="create"]').disabled, true);
  f.app.openCreate('matgo');
  assert.equal(f.form(), null);
  assert.match(f.notifications[0], /로그인/);
  assert.deepEqual(f.launches, []);
  assert.deepEqual(f.calls, []);
});
