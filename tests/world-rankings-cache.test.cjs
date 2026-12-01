const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const source = fs.readFileSync(process.env.OJJUDA_RANKINGS_JS || path.join(__dirname, '../shared/games/world-game-rankings.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const games = { tank: { name: '탱크게임', unit: '연승' }, chess: { name: '체스', unit: '연승' } };
const adultGames = {
  matgo: { name: '맞고', unit: 'G' }, poker: { name: '세븐포커', unit: 'G' },
  roulette: { name: '룰렛', unit: 'G' }, photo_ttang: { name: '포토땅따먹기', unit: '장' }
};

function fixture(t, options = {}) {
  const dom = new JSDOM('<main></main>', { url: 'https://fixture.test/world.html', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, requests = [], timers = new Map(), observers = new Set();
  let now = Date.parse('2026-10-20T00:00:00Z'), actor = 'member-a';
  let timerId = 0, rankingWidth = 360, hidden = false;
  w.Date.now = () => now;
  w.setTimeout = (fn, delay) => { const id = ++timerId; timers.set(id, { fn, at: now + delay }); return id; };
  w.clearTimeout = id => timers.delete(id);
  const motionListeners = new Set(), motion = { matches: options.reduced ?? true,
    addEventListener(type, listener) { if (type === 'change') motionListeners.add(listener); },
    removeEventListener(type, listener) { if (type === 'change') motionListeners.delete(listener); } };
  w.matchMedia = () => motion;
  Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => hidden });
  w.ResizeObserver = class {
    constructor(callback) { this.callback = callback; this.targets = new Set(); observers.add(this); }
    observe(target) { this.targets.add(target); }
    unobserve(target) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); observers.delete(this); }
  };
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
  w.HTMLElement.prototype.scrollTo = function ({ left = 0 }) { this.scrollLeft = left; };
  Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.classList.contains('board-rank-groups') ? rankingWidth : 0; } });
  Object.defineProperty(w.HTMLElement.prototype, 'offsetLeft', { configurable: true, get() { return this.matches('[data-rank-group]') ? [...this.parentElement.children].indexOf(this) * rankingWidth : 0; } });
  const client = { rpc(name, args) {
    assert.ok(['community_game_monthly_leaders', 'community_game_monthly_history'].includes(name));
    return new Promise((resolve, reject) => requests.push({ name, args, resolve, reject }));
  } };
  w.eval(source);
  t.after(() => { w.OjjudaGameRankings.mount(null); w.close(); });
  let host;
  const mount = (options = {}) => {
    host = w.document.createElement('section'); w.document.querySelector('main').replaceChildren(host);
    const owner = options.owner === undefined ? actor : options.owner;
    w.OjjudaGameRankings.mount(host, { client, owner, games, authorized: () => actor === owner, ...options });
    return host;
  };
  const reply = async (index, score, extra = {}) => {
    await tick();
    requests[index].resolve({ data: { tank: { nick: '회원 ' + score, score }, chess: null }, ...extra });
    await tick(); await tick();
  };
  const historyReply = async (index, data = {}, extra = {}) => {
    await tick();
    requests[index].resolve({ data: { month: '2026-10', currentMonth: '2026-10', startsAt: '2026-09-30T16:00:00Z', endsAt: '2026-10-31T16:00:00Z', closed: false,
      months: [{ month: '2026-10', hasRecords: true }, { month: '2026-09', hasRecords: true }, { month: '2026-08', hasRecords: false }],
      leaders: { tank: { nick: '월 우승자', score: 9 }, chess: null }, ...data }, ...extra });
    await tick(); await tick();
  };
  const pickMonth = async month => { const select = host.querySelector('.board-rank-month'); select.value = month; select.dispatchEvent(new w.Event('change', { bubbles: true })); await tick(); };
  const category = () => host.querySelector('.board-rank-groups')?.dataset.rankCategory || null;
  const next = () => host.querySelector('.board-rank-carousel-controls [aria-label="다음 게임 순위"]').click();
  const previous = () => host.querySelector('.board-rank-carousel-controls [aria-label="이전 게임 순위"]').click();
  const selectPage = (key, page = 0) => {
    const selected = () => category() === key && host.querySelector(`[data-rank-group=${key}]`).dataset.rankPage === String(page);
    for (let i = 0; !selected() && i <= host.querySelectorAll('[data-game]').length; i++) next();
    assert.equal(selected(), true, 'reach the requested page using only the shared next button');
  };
  const selectCategory = key => selectPage(key);
  const swipe = (dx, dy = 0, { cancel = false, target = host.querySelector('.board-rank-groups') } = {}) => {
    const pointer = (type, x, y) => {
      const event = new w.Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { pointerId: 7, isPrimary: true, pointerType: 'touch', button: 0, clientX: x, clientY: y });
      target.dispatchEvent(event); return event;
    };
    pointer('pointerdown', 200, 100);
    pointer('pointermove', 200 + dx, 100 + dy);
    pointer(cancel ? 'pointercancel' : 'pointerup', 200 + dx, 100 + dy);
  };
  const resize = async width => {
    rankingWidth = width;
    for (const observer of [...observers]) {
      const entries = [...observer.targets].filter(target => target.isConnected).map(target => ({ target, contentRect: { width: target.clientWidth } }));
      if (entries.length) observer.callback(entries, observer);
    }
    await new Promise(resolve => w.requestAnimationFrame(resolve)); await tick();
  };
  return { w, client, requests, mount, reply, historyReply, pickMonth, category, selectCategory, selectPage, next, previous, swipe, resize,
    score: () => host.querySelector('[data-game=tank] .board-leader-score')?.textContent,
    clock: value => { now = value; }, advance: value => { now += value; }, actor: value => { actor = value; },
    reduced: value => { motion.matches = value; for (const listener of motionListeners) listener({ matches: value }); },
    visibility: value => { hidden = value; w.document.dispatchEvent(new w.Event('visibilitychange')); },
    fireTimers: () => { for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); } },
    host: () => host
  };
}

test('ten shell remounts share one in-flight ranking read and paint only the current shell', async t => {
  const f = fixture(t), old = [];
  for (let i = 0; i < 10; i++) old.push(f.mount());
  await tick();
  t.diagnostic('RPCs for ten ranking remounts: ' + f.requests.length);
  assert.equal(f.requests.length, 1);
  await f.reply(0, 9);
  assert.equal(f.score(), '9연승');
  assert.equal(f.host().querySelectorAll('.board-leader').length, 2);
  for (const host of old.slice(0, -1)) assert.equal(host.querySelector('.board-leader-score').textContent, '—');
});

test('passive remounts briefly reuse successful data; explicit refresh and expiry read fresh data', async t => {
  const f = fixture(t); f.mount(); await f.reply(0, 9);
  f.mount(); await tick(); assert.equal(f.requests.length, 1); assert.equal(f.score(), '9연승');
  const refresh = f.w.OjjudaGameRankings.refresh(); await tick(); assert.equal(f.requests.length, 2);
  await f.reply(1, 10); await refresh; assert.equal(f.score(), '10연승');
  f.advance(15001); f.mount(); await tick(); assert.equal(f.requests.length, 3);
  await f.reply(2, 11); assert.equal(f.score(), '11연승');
});

test('one shared pager traverses solo, multi and adult pages and retains records through history and Back', async t => {
  const f = fixture(t);
  const catalog = {
    runner: { name: '쭈 달리기', unit: '점' }, tank: games.tank, matgo: adultGames.matgo,
    mines: { name: '지뢰찾기', unit: '점' }, chess: games.chess, poker: adultGames.poker,
    screw_box: { name: '나사풀기 · 박스형', unit: '점' }, tour: { name: '마블', unit: '연승' }, roulette: adultGames.roulette,
    screw_flat: { name: '나사풀기 · 평면형', unit: '점' }, billiards: { name: '당구', unit: '연승' }, photo_ttang: adultGames.photo_ttang
  };
  const expected = { solo: ['runner', 'mines', 'screw_box', 'screw_flat'], multi: ['tank', 'chess', 'tour', 'billiards'], adult: Object.keys(adultGames) };
  const records = Object.fromEntries(Object.keys(catalog).map((id, i) => [id, { nick: '회원 ' + id, score: i + 1 }]));
  const group = key => f.host().querySelector(`[data-rank-group=${key}]`);
  const pages = () => Object.fromEntries(Object.keys(expected).map(key => [key, group(key).dataset.rankPage]));
  const checkGroups = () => {
    const history = f.w.OjjudaGameRankings.isHistoryOpen();
    assert.deepEqual([...f.host().querySelectorAll('[data-rank-group]')].map(card => card.dataset.rankGroup), Object.keys(expected));
    assert.equal(f.host().querySelectorAll('[data-rank-group][aria-hidden=false]').length, 1, 'only one category is exposed at a time');
    for (const [key, ids] of Object.entries(expected)) {
      assert.equal(group(key).inert, key !== f.category());
      assert.equal(group(key).getAttribute('aria-hidden'), String(key !== f.category()));
      const rendered = [...group(key).querySelectorAll('[data-game]')].map(row => row.dataset.game);
      assert.deepEqual(history ? [...rendered].sort() : rendered, history ? [...ids].sort() : ids, key + ' keeps exactly one row per game');
      if (history) {
        const visible = [...group(key).querySelectorAll('[data-game]:not([hidden])')];
        const start = Number(group(key).dataset.rankPage) * 3, expectedPage = ids.slice(start, start + 3);
        assert.deepEqual(visible.map(row => row.dataset.game), expectedPage, key + ' history shows only its remaining games in page order');
        assert.deepEqual(rendered.slice(0, expectedPage.length), expectedPage, 'visible rows precede hidden rows');
        for (const row of visible) {
          const id = row.dataset.game;
          assert.equal(row.querySelector('.board-leader-nick').textContent, records[id].nick);
          assert.equal(row.querySelector('.board-leader-score').textContent, records[id].score + catalog[id].unit);
        }
      } else {
        const cardPages = [...group(key).querySelectorAll('.board-rank-page')];
        assert.deepEqual(cardPages.map(page => [...page.querySelectorAll('[data-game]')].map(row => row.dataset.game)), [ids.slice(0, 3), ids.slice(3)], key + ' never fills the last page with repeated games');
      }
    }
    const rows = [...f.host().querySelectorAll('[data-game]')].map(row => row.dataset.game);
    assert.equal(new Set(rows).size, Object.keys(catalog).length);
    assert.equal(rows.length, Object.keys(catalog).length, 'both views retain exactly one row per game');
  };
  f.mount({ games: catalog }); await f.reply(0, null, { data: records });
  assert.equal(f.requests.length, 1, 'all three cards use one RPC');
  assert.deepEqual(Array.from(f.requests[0].args.p_games), Object.keys(catalog));
  assert.equal(f.host().querySelectorAll('.board-leaders > .board-rank-head').length, 1, 'the cards share one ranking header');
  checkGroups(); assert.deepEqual(pages(), { solo: '0', multi: '0', adult: '0' });
  assert.equal(f.category(), 'solo');
  for (const key of Object.keys(expected)) {
    const cardPages = [...group(key).querySelectorAll('.board-rank-page')];
    assert.equal(cardPages.length, 2); assert.deepEqual(cardPages.map(page => page.querySelectorAll('[data-game]').length), [3, 1]);
  }
  const controls = () => f.host().querySelector('.board-rank-carousel-controls');
  const counter = () => controls().querySelector('.board-rank-position').textContent;
  const assertSharedControls = () => {
    assert.equal(f.host().querySelectorAll('.board-rank-controls').length, 1, 'all categories share exactly one pager');
    assert.equal(f.host().querySelectorAll('.board-rank-group .board-rank-controls').length, 0, 'category cards have no nested pager');
    assert.equal(f.host().querySelector('[aria-label="다음 분류 순위"]'), null, 'there is no separate category skip button');
    assert.ok(controls().querySelector('[aria-label="이전 게임 순위"]'));
    assert.ok(controls().querySelector('[aria-label="다음 게임 순위"]'));
  };
  assertSharedControls();
  const traversal = Object.entries(expected).flatMap(([key, ids]) => [0, 1].map(page => ({ key, page, ids: ids.slice(page * 3, page * 3 + 3) })));
  const seen = [];
  for (const [index, entry] of traversal.entries()) {
    assert.equal(f.category(), entry.key); assert.equal(group(entry.key).dataset.rankPage, String(entry.page));
    assert.equal(counter(), `${index + 1} / 6`, 'the one counter includes every page across all categories');
    const visible = [...group(entry.key).querySelectorAll('.board-rank-page[aria-hidden=false] [data-game]')].map(row => row.dataset.game);
    assert.deepEqual(visible, entry.ids); seen.push(...visible); checkGroups(); f.next();
  }
  assert.deepEqual(seen, Object.values(expected).flat(), 'manual next visits every game once in category order');
  assert.equal(f.category(), 'solo'); assert.equal(group('solo').dataset.rankPage, '0'); assert.equal(counter(), '1 / 6');
  f.previous(); assert.equal(f.category(), 'adult'); assert.equal(group('adult').dataset.rankPage, '1'); assert.equal(counter(), '6 / 6');
  f.previous(); assert.equal(group('adult').dataset.rankPage, '0');
  f.previous(); assert.equal(f.category(), 'multi'); assert.equal(group('multi').dataset.rankPage, '1'); assert.equal(counter(), '4 / 6');
  f.next(); assert.equal(f.category(), 'adult'); assert.equal(group('adult').dataset.rankPage, '0');
  f.next(); assert.equal(group('adult').dataset.rankPage, '1'); checkGroups();
  for (const key of Object.keys(expected)) {
    const cardPages = [...group(key).querySelectorAll('.board-rank-page')], selected = Number(group(key).dataset.rankPage);
    assert.equal(group(key).querySelector('.board-rank-track').style.transform, `translateX(-${selected * 100}%)`);
    assert.equal(cardPages.filter(page => page.getAttribute('aria-hidden') === 'false').length, 1);
    cardPages.forEach((page, i) => assert.equal(page.inert, i !== selected, 'only the selected page is interactive in ' + key));
  }
  assert.equal(f.requests.length, 1, 'paging never reads ranking data again');
  const beforeSavedRecord = pages();

  f.w.dispatchEvent(new f.w.CustomEvent('ojjuda:game-record-saved', { detail: { owner: 'member-a', game: 'runner' } }));
  await f.reply(1, null, { data: records });
  assert.equal(f.requests.length, 2, 'a saved record refreshes the combined catalog once');
  assert.equal(f.category(), 'solo', 'a saved record selects its game category');
  assert.deepEqual(pages(), { ...beforeSavedRecord, solo: '0' }, 'record focus changes only the recorded game category');
  f.selectPage('adult', 1);
  const currentPages = pages();
  const historyButton = f.host().querySelector('.board-rank-history-open'); historyButton.click();
  await f.historyReply(2, { leaders: records });
  assert.equal(f.requests.length, 3); assert.deepEqual(Array.from(f.requests[2].args.p_games), Object.keys(catalog));
  checkGroups(); assertSharedControls();
  assert.equal(f.category(), 'adult', 'opening monthly history keeps the selected category');
  assert.deepEqual(pages(), { solo: '0', multi: '0', adult: '0' }, 'history starts each category on its first page');
  assert.equal(counter(), '5 / 6');
  f.selectCategory('solo');
  const archivedRows = new Map([...f.host().querySelectorAll('[data-game]')].map(row => [row.dataset.game, row]));
  const archivedSeen = [];
  for (const [index, entry] of traversal.entries()) {
    assert.equal(f.category(), entry.key); assert.equal(group(entry.key).dataset.rankPage, String(entry.page));
    assert.equal(counter(), `${index + 1} / 6`); checkGroups();
    for (const row of group(entry.key).querySelectorAll('[data-game]:not([hidden])')) {
      archivedSeen.push(row.dataset.game); assert.equal(row, archivedRows.get(row.dataset.game), 'history paging keeps the original row');
    }
    f.next();
  }
  assert.deepEqual(archivedSeen, Object.values(expected).flat(), 'monthly next visits every game exactly once');
  f.previous(); assert.equal(f.category(), 'adult'); assert.equal(group('adult').dataset.rankPage, '1'); assert.equal(counter(), '6 / 6');
  f.selectPage('multi', 1); checkGroups();
  const historyPages = pages();
  f.advance(6000); f.fireTimers(); await tick();
  assert.deepEqual(pages(), historyPages, 'monthly pages never advance automatically');
  assert.equal(f.requests.length, 3, 'monthly page changes do not query the server');
  await f.pickMonth('2026-09'); await f.historyReply(3, { month: '2026-09', closed: true, leaders: records });
  checkGroups(); assert.equal(f.host().querySelector('.board-rank-month').value, '2026-09');
  assert.equal(f.category(), 'multi', 'changing month keeps the selected category');
  assert.deepEqual(pages(), { solo: '0', multi: '0', adult: '0' }, 'choosing another month resets every history page');
  f.next(); checkGroups();
  const helpButton = f.host().querySelector('.board-rank-help-button'); helpButton.click();
  const help = f.w.document.querySelector('.board-rank-help-dialog');
  assert.ok(help.open); assert.equal(helpButton.getAttribute('aria-expanded'), 'true');
  assert.deepEqual([...help.querySelectorAll('[data-ranking-game]')].map(row => row.dataset.rankingGame), Object.keys(catalog));
  assert.match(help.textContent, /그달 최고 연승은 남아요/); assert.match(help.textContent, /0점·0연승/);
  assert.equal(f.w.OjjudaGameRankings.back(), true, 'Back closes the criteria dialog first');
  assert.equal(f.w.document.querySelector('.board-rank-help-dialog'), null); assert.equal(f.w.document.activeElement, helpButton);
  assert.equal(f.w.OjjudaGameRankings.isHistoryOpen(), true); assert.equal(f.host().querySelector('.board-rank-month').value, '2026-09');
  assert.deepEqual(pages(), { solo: '0', multi: '1', adult: '0' }, 'closing the criteria dialog preserves history pages');
  assert.equal(f.w.OjjudaGameRankings.back(), true); await tick(); await tick();
  assert.equal(f.w.OjjudaGameRankings.isHistoryOpen(), false); checkGroups();
  assert.equal(f.category(), 'multi', 'Back keeps the category selected in history');
  assert.deepEqual(pages(), currentPages, 'Back restores every current-ranking page');
  assert.equal(f.requests.length, 4, 'returning to the current ranking reuses the shared current-month response');
  assert.equal(f.w.document.activeElement, f.host().querySelector('.board-rank-history-open'));
});

test('swipes and arrow keys follow every game page and ignore vertical, short or canceled gestures in current and monthly rankings', async t => {
  const f = fixture(t), opened = [];
  const catalog = {
    runner: { name: '달리기', unit: '점' }, mines: { name: '지뢰찾기', unit: '점' },
    mole: { name: '두더지', unit: '점' }, stacker: { name: '탑', unit: '층' },
    ...games, tour: { name: '마블', unit: '연승' }, billiards: { name: '당구', unit: '연승' }, ...adultGames
  };
  const records = Object.fromEntries(Object.keys(catalog).map(id => [id, { nick: '회원', score: 1 }]));
  f.mount({ games: catalog, onOpenGame: id => opened.push(id) }); await f.reply(0, null, { data: records });
  const position = () => [f.category(), f.host().querySelector(`[data-rank-group=${f.category()}]`).dataset.rankPage];
  for (const history of [false, true]) {
    if (history) { f.host().querySelector('.board-rank-history-open').click(); await f.historyReply(1, { leaders: records }); }
    f.selectCategory('solo');
    f.swipe(-120); assert.deepEqual(position(), ['solo', '1'], 'one swipe reveals the remaining solo games before multiplayer');
    f.swipe(-120); assert.deepEqual(position(), ['multi', '0'], 'the next swipe crosses the category boundary');
    f.swipe(120); assert.deepEqual(position(), ['solo', '1'], 'reverse swipe opens the previous category last page');
    f.swipe(120); assert.deepEqual(position(), ['solo', '0']);
    f.swipe(120); assert.deepEqual(position(), ['adult', '1'], 'reverse swipe wraps into the final adult page');
    const before = position();
    for (const [dx, dy] of [[8, 120], [-70, 130], [-10, 0]]) {
      f.swipe(dx, dy); assert.deepEqual(position(), before, 'vertical scrolling and taps do not change the ranking page');
    }
    f.swipe(-120, 0, { cancel: true }); assert.deepEqual(position(), before, 'a canceled gesture does not turn a page');
    const viewport = f.host().querySelector('.board-rank-groups');
    for (const [key, expected] of [['ArrowRight', ['solo', '0']], ['ArrowLeft', ['adult', '1']]]) {
      const event = new f.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      viewport.dispatchEvent(event); assert.deepEqual(position(), expected, 'keyboard and swipe use the same ordered pages');
      assert.equal(event.defaultPrevented, true, 'handled horizontal arrows do not also scroll the document');
    }
    const down = new f.w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    viewport.dispatchEvent(down); assert.equal(down.defaultPrevented, false); assert.deepEqual(position(), before);
    if (!history) {
      f.selectCategory('solo');
      const swipedButton = f.host().querySelector('[data-game=runner] .board-game-open');
      f.swipe(-120, 0, { target: swipedButton });
      assert.deepEqual(position(), ['solo', '1'], 'a swipe that starts on a game button still turns the page');
      swipedButton.click(); await tick();
      assert.deepEqual(opened, [], 'the synthetic click after a swipe does not launch the touched game');
      const tappedButton = f.host().querySelector('[data-game=stacker] .board-game-open');
      f.swipe(0, 0, { target: tappedButton }); tappedButton.click(); await tick();
      assert.deepEqual(opened, ['stacker'], 'a fresh intentional tap immediately after a swipe can open its game');
    }
    assert.equal(f.requests.length, history ? 2 : 1, 'swiping and keyboard paging never reread current or archived rankings');
  }
  assert.deepEqual(opened, ['stacker'], 'only the deliberate game tap launches a game');
});

test('automatic traversal respects reading, pointer, visibility and gameplay pauses without extra reads', async t => {
  const f = fixture(t, { reduced: false });
  const catalog = {
    runner: { name: '쭈 달리기', unit: '점' }, mines: { name: '지뢰찾기', unit: '점' },
    mole: { name: '두더지잡기', unit: '점' }, stacker: { name: '탑 쌓기', unit: '층' },
    ...games, tour: { name: '마블', unit: '연승' }, billiards: { name: '당구', unit: '연승' }
  };
  const records = Object.fromEntries(Object.keys(catalog).map(id => [id, { nick: '회원', score: 1 }]));
  f.mount({ games: catalog, onOpenGame() {} }); await f.reply(0, null, { data: records });
  const solo = f.host().querySelector('[data-rank-group=solo]'), multi = f.host().querySelector('[data-rank-group=multi]'), section = f.host().querySelector('.board-leaders');
  for (const panel of [solo, multi]) panel.getBoundingClientRect = () => ({ top: 10, bottom: 200 });
  const hover = new f.w.Event('pointerenter'); hover.pointerType = 'mouse'; section.dispatchEvent(hover);
  f.advance(5000); f.fireTimers();
  assert.equal(solo.dataset.rankPage, '0', 'hover pauses the solo card');
  assert.equal(multi.dataset.rankPage, '0', 'the hidden multiplayer category never advances');
  section.dispatchEvent(new f.w.Event('pointerleave'));
  f.advance(5280); f.fireTimers();
  assert.equal(solo.dataset.rankPage, '1', 'the selected category resumes after hover');
  assert.equal(multi.dataset.rankPage, '0');
  f.selectCategory('multi');
  const focused = multi.querySelector('.board-rank-page[aria-hidden=false] button'); focused.focus();
  f.advance(5280); f.fireTimers();
  assert.equal(solo.dataset.rankPage, '1', 'the hidden solo category keeps its page');
  assert.equal(multi.dataset.rankPage, '0', 'keyboard focus pauses the selected category');
  focused.blur(); f.advance(5280); f.fireTimers();
  assert.equal(solo.dataset.rankPage, '1'); assert.equal(multi.dataset.rankPage, '1');
  f.selectPage('solo', 1); f.advance(5280); f.fireTimers();
  assert.equal(f.category(), 'multi', 'the last solo page advances to the next category');
  assert.equal(solo.dataset.rankPage, '1'); assert.equal(multi.dataset.rankPage, '0', 'entering another category starts at its first page');
  const position = () => [f.category(), solo.dataset.rankPage, multi.dataset.rankPage];
  const step = () => { f.advance(5280); f.fireTimers(); };
  let before = position();
  f.visibility(true); step(); assert.deepEqual(position(), before, 'a hidden tab does not advance');
  f.visibility(false); step(); assert.notDeepEqual(position(), before, 'a visible tab resumes');
  for (const release of ['pointerup', 'pointercancel']) {
    before = position(); section.dispatchEvent(new f.w.Event('pointerdown')); step();
    assert.deepEqual(position(), before, 'holding a pointer pauses traversal');
    f.w.document.dispatchEvent(new f.w.Event(release)); step();
    assert.notDeepEqual(position(), before, release + ' outside the section resumes traversal');
  }
  before = position();
  for (const panel of [solo, multi]) panel.getBoundingClientRect = () => ({ top: -200, bottom: -10 });
  step(); assert.deepEqual(position(), before, 'offscreen rankings do not advance');
  for (const panel of [solo, multi]) panel.getBoundingClientRect = () => ({ top: 10, bottom: 200 });
  step(); assert.notDeepEqual(position(), before, 'onscreen rankings resume');
  const dialog = f.w.document.createElement('dialog'); f.w.document.body.append(dialog); dialog.showModal();
  before = position(); step(); assert.deepEqual(position(), before, 'an open dialog pauses background movement');
  dialog.close(); step(); assert.notDeepEqual(position(), before);
  before = position(); f.w.document.body.classList.add('gaming'); await tick(); step();
  assert.deepEqual(position(), before, 'playing a game pauses ranking traversal');
  assert.equal(f.requests.length, 1, 'automatic paging makes no ranking requests');
});

test('automatic traversal visits all twenty-one games once across categories at 3, 6 and 9 capacity; monthly history stays manual', async t => {
  const expected = {
    solo: ['sacheonseong', 'saetbyeol', 'mines', 'screw_box', 'screw_flat', 'spot', 'mole', 'runner', 'stacker', 'breakout'],
    multi: ['bang', 'tank', 'tour', 'billiards', 'janggi', 'chess', 'ttang'], adult: Object.keys(adultGames)
  };
  const ids = Object.values(expected).flat(), catalog = Object.fromEntries(ids.map(id => [id, { name: id, unit: '점' }]));
  const records = Object.fromEntries(ids.map((id, index) => [id, { nick: '회원', score: index + 1 }]));
  for (const [width, capacity] of [[390, 3], [768, 6], [1200, 9]]) {
    const f = fixture(t, { reduced: false }); f.mount({ games: catalog }); await f.reply(0, null, { data: records }); await f.resize(width);
    const group = key => f.host().querySelector(`[data-rank-group=${key}]`);
    for (const key of Object.keys(expected)) group(key).getBoundingClientRect = () => ({ top: 10, bottom: 200 });
    const traversal = Object.entries(expected).flatMap(([key, games]) => Array.from({ length: Math.ceil(games.length / capacity) }, (_, page) => ({ key, page, games: games.slice(page * capacity, (page + 1) * capacity) })));
    const seen = [];
    assert.equal(f.host().querySelector('.board-rank-autoplay').getAttribute('aria-pressed'), 'true');
    assert.equal(f.host().querySelector('.board-rank-carousel-controls .board-rank-position').getAttribute('aria-live'), 'off');
    for (const expectedPage of traversal) {
      assert.equal(f.category(), expectedPage.key, 'category order at width ' + width);
      assert.equal(Number(group(expectedPage.key).dataset.rankPage), expectedPage.page);
      const active = [...group(expectedPage.key).querySelectorAll('.board-rank-page[aria-hidden=false] [data-game]')].map(row => row.dataset.game);
      assert.deepEqual(active, expectedPage.games, 'the next automatic page never skips or repeats a game'); seen.push(...active);
      f.advance(5280); f.fireTimers(); await tick();
    }
    assert.deepEqual(seen, ids); assert.equal(new Set(seen).size, 21);
    assert.equal(f.category(), 'solo'); assert.equal(group('solo').dataset.rankPage, '0', 'the final category wraps to the first page of the first category');
    assert.equal(f.requests.length, 1, 'a full automatic cycle has no additional RPCs');
    if (capacity === 3) {
      f.host().querySelector('.board-rank-history-open').click(); await f.historyReply(1, { leaders: records });
      f.selectCategory('multi'); f.next();
      const pages = () => [f.category(), ...Object.keys(expected).map(key => group(key).dataset.rankPage)];
      const before = pages();
      for (let i = 0; i < traversal.length; i++) { f.advance(5280); f.fireTimers(); await tick(); }
      assert.deepEqual(pages(), before, 'an enabled current-ranking autoplay never advances monthly history');
      assert.equal(f.host().querySelector('.board-rank-autoplay'), null);
      assert.equal(f.requests.length, 2, 'monthly history reads once and its idle timer makes no requests');
    }
  }
});

test('automatic traversal handles allowed categories with one page, a single multi-page category and a single total page', async t => {
  const solo = { runner: { name: '달리기', unit: '점' }, mines: { name: '지뢰찾기', unit: '점' }, mole: { name: '두더지잡기', unit: '점' }, stacker: { name: '쌓기', unit: '층' } };
  for (const [catalog, expected] of [
    [{ ...solo, ...games }, [['solo', '0'], ['solo', '1'], ['multi', '0']]],
    [solo, [['solo', '0'], ['solo', '1']]],
    [games, [['multi', '0']]]
  ]) {
    const f = fixture(t, { reduced: false }); f.mount({ games: catalog }); await f.reply(0, 1);
    for (const panel of f.host().querySelectorAll('[data-rank-group]')) panel.getBoundingClientRect = () => ({ top: 10, bottom: 200 });
    assert.equal(f.host().querySelector('[data-rank-group=adult]'), null, 'unavailable adult games never enter the traversal');
    const autoplay = f.host().querySelector('.board-rank-autoplay');
    assert.equal(autoplay.hidden, expected.length === 1, 'one total page has no autoplay control');
    for (const [category, page] of expected) {
      assert.equal(f.category(), category);
      assert.equal(f.host().querySelector(`[data-rank-group=${category}]`).dataset.rankPage, page);
      f.advance(5280); f.fireTimers(); await tick();
    }
    assert.equal(f.category(), expected[0][0]);
    assert.equal(f.host().querySelector(`[data-rank-group=${f.category()}]`).dataset.rankPage, '0');
    assert.equal(f.requests.length, 1);
  }
});

test('autoplay starts paused for reduced motion, honors an explicit override and remains operable with keyboard focus', async t => {
  const f = fixture(t), catalog = { runner: { name: '달리기', unit: '점' }, tank: games.tank };
  f.mount({ games: catalog }); await f.reply(0, 1);
  for (const panel of f.host().querySelectorAll('[data-rank-group]')) panel.getBoundingClientRect = () => ({ top: 10, bottom: 200 });
  const autoplay = f.host().querySelector('.board-rank-autoplay');
  assert.equal(autoplay.getAttribute('aria-label'), '자동 넘김'); assert.equal(autoplay.getAttribute('aria-pressed'), 'false');
  assert.equal(autoplay.title, '자동 넘김 시작'); assert.equal(autoplay.textContent, '▶');
  f.advance(6000); f.fireTimers(); assert.equal(f.category(), 'solo');
  autoplay.focus(); autoplay.click();
  assert.equal(autoplay.getAttribute('aria-pressed'), 'true'); assert.equal(autoplay.title, '자동 넘김 일시정지'); assert.equal(autoplay.textContent, 'Ⅱ');
  assert.equal(f.w.document.activeElement, autoplay);
  f.advance(5280); f.fireTimers(); assert.equal(f.category(), 'multi', 'focus on the play control does not immediately pause it');
  f.reduced(false); f.reduced(true); f.advance(5280); f.fireTimers();
  assert.equal(f.category(), 'solo', 'an explicit play choice survives OS motion preference changes');
  autoplay.click(); const before = f.category();
  assert.equal(autoplay.getAttribute('aria-pressed'), 'false'); assert.equal(autoplay.getAttribute('aria-label'), '자동 넘김');
  assert.equal(f.host().querySelector('.board-rank-carousel-controls .board-rank-position').getAttribute('aria-live'), 'polite');
  f.advance(20000); f.fireTimers(); assert.equal(f.category(), before, 'explicit pause cancels further traversal');
  assert.equal(f.requests.length, 1);
});

test('ranking widths retain 3, 6 or 9 capacity and show each game once per cycle, including shared winners', async t => {
  const f = fixture(t);
  const expected = {
    solo: ['sacheonseong', 'saetbyeol', 'mines', 'screw_box', 'screw_flat', 'spot', 'mole', 'runner', 'stacker', 'breakout'],
    multi: ['bang', 'tank', 'tour', 'billiards', 'janggi', 'chess', 'ttang'],
    adult: Object.keys(adultGames)
  };
  const ids = Object.values(expected).flat(), catalog = Object.fromEntries(ids.map(id => [id, { name: id, unit: '점' }]));
  const records = Object.fromEntries(ids.map((id, index) => [id, { nick: '여러 게임 우승자', score: index + 1 }]));
  const group = key => f.host().querySelector(`[data-rank-group=${key}]`);
  const page = key => group(key).querySelector(f.w.OjjudaGameRankings.isHistoryOpen() ? '.board-rank-history-table' : '.board-rank-page[aria-hidden=false]');
  const rows = key => [...page(key).querySelectorAll('[data-game]:not([hidden])')];
  const exerciseSizes = async requestCount => {
    for (const [width, capacity] of [[639, 3], [640, 6], [959, 6], [960, 9], [1200, 9], [390, 3]]) {
      f.selectPage('solo', Number(group('solo').dataset.rankPage));
      const anchor = rows('solo')[0].dataset.game;
      await f.resize(width);
      assert.equal(f.category(), 'solo', 'resizing keeps the selected category');
      assert.ok(rows('solo').some(row => row.dataset.game === anchor), 'resizing keeps the first visible game in view');
      const totalPages = Object.values(expected).reduce((total, games) => total + Math.ceil(games.length / capacity), 0);
      let globalPage = 0;
      for (const [key, categoryIds] of Object.entries(expected)) {
        f.selectCategory(key);
        const pageCount = Math.ceil(categoryIds.length / capacity), seen = [];
        for (let turn = 0; turn < pageCount; turn++) {
          assert.equal(f.category(), key, 'the shared pager stays within this category until its last page');
          const index = Number(group(key).dataset.rankPage), activeRows = rows(key), activeIds = activeRows.map(row => row.dataset.game);
          assert.equal(index, turn);
          assert.equal(f.host().querySelector('.board-rank-carousel-controls .board-rank-position').textContent, `${++globalPage} / ${totalPages}`, 'the global page counter follows the responsive capacity');
          const expectedIds = categoryIds.slice(index * capacity, (index + 1) * capacity), count = expectedIds.length;
          assert.deepEqual(activeIds, expectedIds, key + ' keeps page order at width ' + width);
          assert.equal(activeRows.length, count); assert.equal(new Set(activeIds).size, count, 'one page never repeats a game');
          const tables = [...page(key).querySelectorAll('table')].filter(table => table.querySelector('[data-game]:not([hidden])'));
          assert.equal(tables.length, Math.ceil(count / 3), 'wide pages use adjacent three-row tables');
          assert.ok(page(key).classList.contains('board-rank-page-columns'));
          assert.equal(page(key).style.getPropertyValue('--board-rank-columns'), String(tables.length), 'the CSS grid receives the actual number of adjacent tables');
          assert.ok(tables.every(table => table.querySelectorAll('[data-game]:not([hidden])').length <= 3), 'no table grows taller than three visible games');
          for (const row of activeRows) {
            const id = row.dataset.game; seen.push(id);
            assert.equal(row.querySelector('.board-leader-nick').textContent, records[id].nick);
            assert.equal(row.querySelector('.board-leader-score').textContent, records[id].score + '점');
          }
          f.next();
        }
        const nextKey = Object.keys(expected)[(Object.keys(expected).indexOf(key) + 1) % Object.keys(expected).length];
        assert.equal(f.category(), nextKey, 'the final page advances to the following category at every width');
        assert.equal(group(nextKey).dataset.rankPage, '0');
        assert.deepEqual([...seen].sort(), [...categoryIds].sort(), 'a complete cycle shows every game exactly once at width ' + width);
        assert.equal(new Set(seen).size, seen.length, 'later pages never repeat an earlier game');
        const all = [...f.host().querySelectorAll('[data-game]')].map(row => row.dataset.game);
        assert.equal(new Set(all).size, 21);
        assert.equal(all.length, 21, 'both responsive views retain one unique row per game');
      }
      assert.equal(f.requests.length, requestCount, 'resizing and paging do not reread the rankings');
      f.selectCategory('solo');
      if (Math.ceil(expected.solo.length / capacity) > 1) f.next();
    }
  };
  f.mount({ games: catalog }); await f.reply(0, null, { data: records });
  await exerciseSizes(1);
  f.selectCategory('adult');
  const savedSoloRows = rows('solo').map(row => row.dataset.game);
  f.host().querySelector('.board-rank-history-open').click();
  await f.historyReply(1, { leaders: records });
  assert.equal(f.category(), 'adult', 'responsive history retains the selected category');
  await exerciseSizes(2);
  assert.deepEqual(Array.from(f.requests[0].args.p_games), ids); assert.deepEqual(Array.from(f.requests[1].args.p_games), ids);
  assert.equal(f.w.OjjudaGameRankings.back(), true); await tick(); await tick();
  assert.equal(f.category(), 'solo');
  assert.deepEqual(rows('solo').map(row => row.dataset.game), savedSoloRows, 'Back restores the exact current-ranking page last visited during shared navigation');
  assert.equal(f.requests.length, 2);
});

test('a forced refresh invalidates an older pending response and its cached result', async t => {
  const f = fixture(t); f.mount();
  const refresh = f.w.OjjudaGameRankings.refresh(); await tick(); assert.equal(f.requests.length, 2);
  await f.reply(1, 20); await refresh;
  await f.reply(0, 3); assert.equal(f.score(), '20연승');
  f.mount(); await tick(); assert.equal(f.requests.length, 2); assert.equal(f.score(), '20연승');
});

test('concurrent forced refreshes keep the newest response when they arrive in reverse order', async t => {
  const f = fixture(t); f.mount(); await f.reply(0, 1);
  const first = f.w.OjjudaGameRankings.refresh(), latest = f.w.OjjudaGameRankings.refresh();
  await tick(); assert.equal(f.requests.length, 3);
  await f.reply(2, 25); await latest; await f.reply(1, 5); await first;
  f.mount(); await tick(); assert.equal(f.requests.length, 3); assert.equal(f.score(), '25연승');
});

test('account, sign-out and client transitions never reuse an older session cache', async t => {
  const f = fixture(t); f.mount();
  f.actor('member-b'); f.mount(); await f.reply(1, 20);
  await f.reply(0, 3); assert.equal(f.score(), '20연승');
  f.actor('member-a'); f.mount(); await tick(); assert.equal(f.requests.length, 3);
  await f.reply(2, 30);
  f.mount({ owner: null }); assert.match(f.host().textContent, /로그인하면/);
  f.mount(); await tick(); assert.equal(f.requests.length, 4); await f.reply(3, 40);
  f.mount({ client: { rpc: f.client.rpc } }); await tick(); assert.equal(f.requests.length, 5);
  await f.reply(4, 50); assert.equal(f.score(), '50연승');
});

test('refresh keeps the guest login prompt and does no work for an unauthorized old view', async t => {
  const f = fixture(t); f.mount({ owner: null, games: { ...games, ...adultGames } });
  assert.equal(await f.w.OjjudaGameRankings.refresh(), false);
  assert.equal(f.requests.length, 0); assert.match(f.host().textContent, /로그인하면/);
  assert.equal(f.host().querySelector('[data-rank-group=adult]'), null, 'guests have no adult ranking card');
  f.mount(); await f.reply(0, 4);
  const row = f.host().querySelector('[data-game=tank]'); f.actor('member-b');
  assert.equal(await f.w.OjjudaGameRankings.refresh(), false);
  assert.equal(f.requests.length, 1); assert.equal(f.host().querySelector('[data-game=tank]'), row);
});

test('the game catalog and ranking month at 01:00 Korean time are part of the cache key', async t => {
  const f = fixture(t); f.clock(Date.parse('2026-10-31T15:59:59.990Z'));
  f.mount(); await f.reply(0, 7);
  f.mount({ games: { chess: games.chess, tank: games.tank } }); await tick(); assert.equal(f.requests.length, 1, 'catalog order is not a different query');
  f.clock(Date.parse('2026-10-31T16:00:00.001Z')); f.mount(); await tick(); assert.equal(f.requests.length, 2, '01:00 starts a new ranking month');
  await f.reply(1, 0);
  assert.equal(f.score(), '—'); assert.equal(f.host().querySelector('[data-game=tank] .board-leader-nick').textContent, '이번 달 기록 없음');
  f.mount(); await tick(); assert.equal(f.requests.length, 2, 'cached zero results stay empty without an extra read'); assert.equal(f.score(), '—');
  f.mount({ games: { ...games, matgo: { name: '맞고', unit: 'G' } } }); await tick(); assert.equal(f.requests.length, 3);
  assert.ok(f.requests[2].args.p_games.includes('matgo')); await f.reply(2, 1);
  assert.equal(f.host().querySelectorAll('.board-leader').length, 3);
  assert.equal(f.host().querySelector('[data-rank-group=multi]').querySelectorAll('[data-game]').length, 2, 'a two-game category does not duplicate games to fill a row');
  assert.equal(f.host().querySelector('[data-rank-group=adult]').querySelectorAll('[data-game]').length, 1, 'a one-game category stays singular');
  f.host().querySelector('.board-rank-history-open').click();
  await f.historyReply(3, { month: '2026-11', currentMonth: '2026-11', months: [{ month: '2026-11' }] });
  for (const [key, count] of [['multi', 2], ['adult', 1]]) {
    const panel = f.host().querySelector(`[data-rank-group=${key}]`);
    assert.equal(panel.querySelectorAll('[data-game]').length, count);
    assert.equal(panel.querySelectorAll('[data-game]:not([hidden])').length, count, 'a small history catalog shows each game once');
    assert.equal(panel.querySelector('.board-rank-controls'), null, 'a one-page history catalog needs no pager');
  }
});

test('failed reads are not cached and the visible retry button still loads an individual game', async t => {
  const f = fixture(t); f.mount(); await f.reply(0, null, { data: null, error: { message: 'offline' } });
  assert.equal(f.host().querySelectorAll('.board-leader-retry').length, 2);
  f.mount(); await tick(); assert.equal(f.requests.length, 2, 'a failed response is retried on re-entry');
  await f.reply(1, null, { data: null, error: { message: 'offline' } });
  f.host().querySelector('[data-game=tank] .board-leader-retry').click(); await tick();
  assert.deepEqual(Array.from(f.requests[2].args.p_games), ['tank']);
  await f.reply(2, 12); assert.equal(f.score(), '12연승');
});

test('unique rows keep retry, score details and game actions across paging and resizing', async t => {
  const f = fixture(t), opened = [];
  const catalog = {
    tank: { ...games.tank, rankingBasis: 'opponents_streak' }, chess: games.chess,
    tour: { name: '마블', unit: '연승' }, billiards: { name: '당구', unit: '연승' }
  };
  f.mount({ games: catalog, onOpenGame: id => opened.push(id) });
  await f.reply(0, null, { data: null, error: { message: 'offline' } });
  assert.deepEqual(Array.from(f.requests[0].args.p_games), Object.keys(catalog));
  const tank = f.host().querySelector('[data-game=tank]');
  assert.equal(f.host().querySelectorAll('[data-game=tank]').length, 1, 'Tank has one row across every page');
  tank.querySelector('.board-leader-retry').click(); await tick();
  assert.equal(f.requests.length, 2); assert.deepEqual(Array.from(f.requests[1].args.p_games), ['tank']);
  assert.equal(tank.querySelector('.board-leader-retry'), null, 'retry cannot be submitted twice while pending');
  await f.reply(1, null, { data: null, error: { message: 'still offline' } });
  assert.ok(tank.querySelector('.board-leader-retry'), 'a failed retry remains available');
  tank.querySelector('.board-leader-retry').click(); await tick();
  assert.equal(f.requests.length, 3); assert.deepEqual(Array.from(f.requests[2].args.p_games), ['tank']);
  await f.reply(2, null, { data: { tank: { nick: '새 우승자', score: 12, opponents: 7 } } });
  assert.equal(tank.querySelector('.board-leader-nick').textContent, '새 우승자');
  assert.equal(tank.querySelector('.board-leader-score').textContent, '12연승');
  assert.match(tank.querySelector('.board-leader-game').textContent, /7명 상대/);
  assert.equal(tank.querySelector('.board-leader-retry'), null);
  const panel = f.host().querySelector('[data-rank-group=multi]');
  panel.querySelector('.board-rank-page[aria-hidden=false] [data-game=tank] .board-game-open').click(); await tick();
  f.next();
  const activeRows = [...panel.querySelectorAll('.board-rank-page[aria-hidden=false] [data-game]')];
  assert.deepEqual(activeRows.map(row => row.dataset.game), ['billiards']);
  activeRows[0].querySelector('.board-game-open').click(); await tick();
  await f.resize(960);
  assert.equal(f.host().querySelector('[data-game=tank]'), tank, 'resizing moves the original row instead of cloning it');
  assert.equal(f.host().querySelectorAll('[data-game=tank]').length, 1);
  tank.querySelector('.board-game-open').click(); await tick();
  assert.deepEqual(opened, ['tank', 'billiards', 'tank'], 'both the last page and the resized row still open the right game');
  assert.equal(f.requests.length, 3, 'paging, resizing and opening do not duplicate reads');
});

test('a saved result and return from gameplay bypass the passive cache', async t => {
  const f = fixture(t); f.mount(); await f.reply(0, 9);
  f.w.dispatchEvent(new f.w.CustomEvent('ojjuda:game-record-saved', { detail: { owner: 'member-a', game: 'tank' } }));
  await tick(); assert.equal(f.requests.length, 2); await f.reply(1, 10); assert.equal(f.score(), '10연승');
  f.w.document.body.classList.add('gaming'); await tick();
  f.w.dispatchEvent(new f.w.CustomEvent('ojjuda:game-record-saved', { detail: { owner: 'member-a', game: 'tank' } }));
  await tick(); assert.equal(f.requests.length, 2, 'saving a result does not rebuild the hidden ranking while playing');
  f.w.document.body.classList.remove('gaming'); await tick(); assert.equal(f.requests.length, 3);
  await f.reply(2, 11); assert.equal(f.score(), '11연승');
});

test('a delayed adult-access result cannot add restricted rows to a different member view', async t => {
  const f = fixture(t); let allow;
  f.w.OjjudaMatgoAccess = { visible: () => true, check: () => new Promise(resolve => { allow = resolve; }) };
  f.mount(); const oldAllow = allow;
  f.actor('member-b'); f.mount();
  oldAllow({ userId: 'member-a' }); await tick();
  assert.equal(f.requests.length, 2); assert.equal(f.host().querySelector('[data-game=matgo]'), null);
  assert.equal(f.host().querySelector('[data-rank-group=adult]'), null, 'late access cannot create another member\'s adult card');
  await f.reply(1, 6); await f.reply(0, 1); assert.equal(f.score(), '6연승');
});

test('explicit refresh reads the current catalog after adult access recovers or is revoked', async t => {
  const f = fixture(t); let allowed = false;
  const adult = adultGames;
  f.w.OjjudaMatgoAccess = { visible: () => allowed, check: async () => { throw Error('offline'); } };
  const getGames = () => ({ ...games, ...(allowed ? adult : {}) });
  f.mount({ getGames }); await f.reply(0, 5);
  assert.equal(f.host().querySelector('[data-rank-group=adult]'), null);
  allowed = true;
  const recovered = f.w.OjjudaGameRankings.refresh(); await tick();
  assert.deepEqual(Array.from(f.requests[1].args.p_games), Object.keys(getGames()));
  await f.reply(1, 6); await recovered;
  for (const id of Object.keys(getGames())) assert.ok(f.host().querySelector(`[data-game="${id}"]`), id + ' remains in the current catalog');
  assert.deepEqual([...new Set([...f.host().querySelectorAll('[data-rank-group=adult] [data-game]')].map(row => row.dataset.game))], Object.keys(adult));
  f.selectCategory('adult');
  const retained = f.w.OjjudaGameRankings.refresh(); await tick();
  assert.equal(f.category(), 'adult', 'refresh preserves the selected allowed category');
  await f.reply(2, 6); await retained;
  assert.equal(f.category(), 'adult');
  allowed = false;
  const revoked = f.w.OjjudaGameRankings.refresh(); await tick();
  assert.equal(f.host().querySelector('[data-rank-group=adult]'), null, 'revocation removes the heading before its read completes');
  assert.equal(f.category(), 'multi', 'revocation selects an allowed category');
  assert.deepEqual(Array.from(f.requests[3].args.p_games), Object.keys(games));
  await f.reply(3, 7); await revoked;
  for (const id of Object.keys(adult)) assert.equal(f.host().querySelector(`[data-game="${id}"]`), null);
  assert.equal(f.score(), '7연승');
});

test('access invalidation removes restricted rows and ignores their pending response', async t => {
  const f = fixture(t), listeners = new Set(); let allowed = true;
  const adult = adultGames;
  const getGames = () => ({ ...games, ...(allowed ? adult : {}) });
  f.w.OjjudaMatgoAccess = { visible: () => allowed, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); } };
  f.mount({ games: getGames(), getGames }); await tick();
  f.selectCategory('adult');
  allowed = false; for (const fn of listeners) fn(Error('unavailable'));
  assert.equal(f.host().querySelector('[data-rank-group=adult]'), null, 'access loss synchronously removes the complete adult card');
  assert.equal(f.category(), 'multi', 'a removed active category cannot leave the carousel blank');
  await tick();
  assert.equal(f.host().querySelector('[data-game=matgo]'), null, 'revocation removes the row before either read finishes');
  assert.equal(f.requests.length, 2);
  await f.reply(1, 8); await f.reply(0, 99, { data: { tank: { nick: 'old account data', score: 99 }, matgo: { nick: 'old winner', score: 1000 } } });
  assert.equal(f.score(), '8연승'); assert.equal(f.host().querySelector('[data-game=matgo]'), null);
  assert.equal(f.host().querySelector('[data-rank-group=adult]'), null, 'a late response never restores the adult card');
  f.w.OjjudaGameRankings.mount(null); assert.equal(listeners.size, 0, 'disposing releases the access listener');
});

test('catalog synchronization ignores the wrong owner and callbacks from a disposed mount', async t => {
  const f = fixture(t), listeners = new Set(), checks = []; let allowed = false;
  const getGames = () => ({ ...games, ...(allowed ? { matgo: { name: '맞고', unit: 'G' } } : {}) });
  f.w.OjjudaMatgoAccess = {
    visible: () => allowed,
    check: () => new Promise(resolve => checks.push(resolve)),
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); }
  };
  const oldHost = f.mount({ getGames }), oldListener = [...listeners][0];
  f.mount({ getGames }); await f.reply(0, 4);
  assert.equal(listeners.size, 1, 'remount replaces the old access subscription');
  const oldMarkup = oldHost.innerHTML;
  allowed = true; checks[0]({ userId: 'member-a' }); oldListener(); await tick();
  assert.equal(oldHost.innerHTML, oldMarkup, 'the disposed ranking remains untouched');
  assert.equal(f.host().querySelector('[data-game=matgo]'), null, 'old callbacks cannot change the replacement mount');
  assert.equal(await f.w.OjjudaGameRankings.syncCatalog('member-b'), false);
  assert.equal(f.requests.length, 1, 'wrong-owner synchronization makes no request');
  checks[1]({ userId: 'member-a' }); await tick();
  assert.equal(f.requests.length, 2); await f.reply(1, 5);
  assert.ok(f.host().querySelector('[data-game=matgo]'));
  f.actor('member-b'); allowed = false;
  assert.equal(await f.w.OjjudaGameRankings.syncCatalog('member-a'), false);
  for (const fn of listeners) fn(Error('signed_out')); await tick();
  assert.equal(f.host().querySelector('[data-game]'), null, 'account changes remove the previous owner\'s ranking rows');
  assert.equal(f.host().querySelector('[data-rank-group=adult]'), null, 'the previous owner\'s adult card and heading are removed');
  assert.equal(f.requests.length, 2);
  f.actor('member-a'); allowed = true;
  await f.w.OjjudaGameRankings.syncCatalog('member-a');
  assert.ok(f.host().querySelector('[data-rank-group=adult]'), 'reauthorizing the same owner restores even an unchanged catalog');
  assert.equal(f.requests.length, 2, 'restoration reuses the allowed owner\'s recent ranking result');
});

test('the ranking title opens monthly winners and cached month changes preserve empty games and the carousel', async t => {
  const f = fixture(t); f.mount(); await f.reply(0, 4);
  const title = f.host().querySelector('.board-rank-history-open');
  assert.ok(title, 'the ranking heading is an accessible history button');
  assert.equal(title.tagName, 'BUTTON');
  title.click(); await tick();
  assert.equal(f.requests[1].name, 'community_game_monthly_history');
  assert.equal(f.requests[1].args.p_month, null);
  assert.deepEqual(Array.from(f.requests[1].args.p_games), Object.keys(games));
  await f.historyReply(1);
  assert.equal(f.w.OjjudaGameRankings.isHistoryOpen(), true);
  assert.equal(f.host().querySelector('.board-rank-help-button')?.getAttribute('aria-expanded'), 'false');
  assert.equal(f.host().querySelectorAll('[data-game]').length, 2);
  assert.match(f.host().querySelector('[data-game=chess]').textContent, /이번 달 기록 없음/);
  await f.pickMonth('2026-09');
  assert.equal(f.requests[2].args.p_month, '2026-09-01');
  await f.historyReply(2, { month: '2026-09', closed: true, leaders: { tank: { nick: '지난달 우승자', score: 15 }, chess: null } });
  assert.equal(f.score(), '15연승');
  assert.match(f.host().querySelector('[data-game=chess]').textContent, /기록 없음/);
  await f.pickMonth('2026-09');
  assert.equal(f.requests.length, 3, 'choosing the selected month does not read twice');
  await f.pickMonth('2026-10');
  assert.equal(f.requests.length, 3, 'returning to the current month reuses its recent result');
  assert.equal(f.score(), '9연승');
  assert.equal(f.w.OjjudaGameRankings.back(), true); await tick();
  assert.equal(f.w.OjjudaGameRankings.isHistoryOpen(), false);
  assert.ok(f.host().querySelector('.board-rank-track'));
  assert.equal(f.score(), '9연승');
  assert.equal(f.requests.length, 3, 'history shares the current-month result with the carousel');
  assert.equal(f.w.OjjudaGameRankings.back(), false);
});

test('an open ranking rolls over exactly once at 01:00 Korean time', async t => {
  const f = fixture(t); f.clock(Date.parse('2026-12-31T14:59:59.990Z'));
  f.mount(); await f.reply(0, 7);
  f.clock(Date.parse('2026-12-31T15:00:00.001Z')); f.mount(); await tick();
  assert.equal(f.requests.length, 1, 'midnight retains the previous ranking month');
  f.clock(Date.parse('2026-12-31T15:59:59.999Z')); f.fireTimers(); await tick();
  assert.equal(f.requests.length, 1, '00:59:59 retains the previous ranking month');
  f.clock(Date.parse('2026-12-31T16:00:00.001Z')); f.fireTimers(); await tick();
  assert.equal(f.requests.length, 2, 'the open December ranking refreshes at January 1, 01:00');
  f.w.dispatchEvent(new f.w.Event('focus'));
  f.w.document.dispatchEvent(new f.w.Event('visibilitychange'));
  f.w.dispatchEvent(new f.w.PageTransitionEvent('pageshow', { persisted: true }));
  await tick(); assert.equal(f.requests.length, 2, 'resume events do not duplicate the boundary read');
  await f.reply(1, null, { data: { tank: null, chess: null } });
  assert.equal(f.score(), '—');
  assert.match(f.host().querySelector('[data-game=tank]').textContent, /이번 달 기록 없음/);
});

test('month responses cannot overwrite a later selection or a restored carousel', async t => {
  const f = fixture(t); f.mount(); await f.reply(0, 4);
  f.host().querySelector('.board-rank-history-open').click(); await f.historyReply(1);
  await f.pickMonth('2026-09'); await f.pickMonth('2026-08');
  await f.historyReply(3, { month: '2026-08', closed: true, leaders: { tank: null, chess: null } });
  assert.equal(f.host().querySelector('.board-rank-month').value, '2026-08');
  assert.match(f.host().textContent, /이 달에는 등록된 기록이 없어요/);
  await f.historyReply(2, { month: '2026-09', closed: true, leaders: { tank: { nick: '늦은 9월 응답', score: 99 } } });
  assert.equal(f.host().querySelector('.board-rank-month').value, '2026-08'); assert.equal(f.score(), '—');
  const pending = f.w.OjjudaGameRankings.refresh(); await tick();
  assert.equal(f.requests[4].args.p_month, '2026-08-01');
  f.host().querySelector('.board-rank-back').click(); await tick();
  await f.reply(5, 12);
  await f.historyReply(4, { month: '2026-08', closed: true, leaders: { tank: { nick: '늦은 8월 응답', score: 88 } } }); await pending;
  assert.ok(f.host().querySelector('.board-rank-track')); assert.equal(f.score(), '12연승');
});

test('history retries failed reads and keeps its archived month on refresh and game return', async t => {
  const f = fixture(t); f.mount(); await f.reply(0, 3);
  f.host().querySelector('.board-rank-history-open').click(); await f.historyReply(1);
  await f.pickMonth('2026-09'); await f.historyReply(2, {}, { data: null, error: { message: 'offline' } });
  assert.match(f.host().textContent, /월별 순위를 불러오지 못했어요/);
  const retry = f.host().querySelector('.board-leader-retry'); retry.click(); retry.click(); await tick();
  assert.equal(f.requests.length, 4, 'one retry action cannot produce duplicate requests');
  assert.equal(f.requests[3].args.p_month, '2026-09-01');
  await f.historyReply(3, { month: '2026-09', closed: true, leaders: { tank: { nick: '9월 우승자', score: 20 }, chess: null } });
  const refreshed = f.w.OjjudaGameRankings.refresh(); await tick();
  assert.equal(f.requests[4].name, 'community_game_monthly_history'); assert.equal(f.requests[4].args.p_month, '2026-09-01');
  await f.historyReply(4, { month: '2026-09', closed: true, leaders: { tank: { nick: '9월 우승자', score: 20 } } }); await refreshed;
  f.w.document.body.classList.add('gaming'); await tick();
  f.w.dispatchEvent(new f.w.CustomEvent('ojjuda:game-record-saved', { detail: { owner: 'member-a', game: 'tank' } }));
  await tick(); assert.equal(f.requests.length, 5);
  f.w.document.body.classList.remove('gaming'); await tick();
  assert.equal(f.requests[5].args.p_month, '2026-09-01');
  await f.historyReply(5, { month: '2026-09', closed: true, leaders: { tank: { nick: '9월 우승자', score: 20 } } });
  assert.equal(f.score(), '20연승'); assert.equal(f.host().querySelector('.board-rank-month').value, '2026-09');
});

test('historical rows follow access changes without losing their month or accepting an old account response', async t => {
  const f = fixture(t), listeners = new Set(); let allowed = true;
  const adult = adultGames;
  const getGames = () => ({ ...games, ...(allowed ? adult : {}) });
  f.w.OjjudaMatgoAccess = { visible: () => allowed, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); } };
  f.mount({ getGames }); await f.reply(0, 4);
  f.selectCategory('adult');
  f.host().querySelector('.board-rank-history-open').click(); await f.historyReply(1);
  assert.equal(f.category(), 'adult');
  await f.pickMonth('2026-09');
  allowed = false; for (const fn of listeners) fn(); await tick();
  assert.equal(f.host().querySelectorAll('[data-game]').length, 2, 'restricted rows disappear immediately');
  assert.equal(f.host().querySelector('[data-rank-group=adult]'), null, 'the historical adult card and heading disappear together');
  assert.equal(f.category(), 'multi', 'historical revocation selects the remaining allowed category');
  assert.equal(f.requests[3].args.p_month, '2026-09-01');
  assert.deepEqual(Array.from(f.requests[3].args.p_games), Object.keys(games));
  await f.historyReply(3, { month: '2026-09', closed: true });
  await f.historyReply(2, { month: '2026-09', closed: true, leaders: { tank: { nick: '9월 우승', score: 9 }, matgo: { nick: '맞고 우승', score: 100 } } });
  assert.equal(f.score(), '9연승'); assert.equal(f.host().querySelector('[data-game=matgo]'), null);
  assert.equal(f.host().querySelector('[data-rank-group=adult]'), null, 'a revoked archive response cannot restore the card');
  allowed = true; await f.w.OjjudaGameRankings.syncCatalog('member-a'); await tick();
  assert.equal(f.requests.length, 4, 'restored access can reuse the same recently archived month for the same account and allowed catalog');
  assert.ok(f.host().querySelector('[data-game=matgo]')); assert.equal(f.host().querySelector('.board-rank-month').value, '2026-09');
  assert.deepEqual([...f.host().querySelectorAll('[data-rank-group=adult] [data-game]')].map(row => row.dataset.game), Object.keys(adult));
  const oldHost = f.host(), late = f.w.OjjudaGameRankings.refresh(); await tick();
  const markup = oldHost.innerHTML; f.actor('member-b'); f.mount({ getGames }); await f.reply(5, 2);
  await f.historyReply(4, { month: '2026-09', closed: true, leaders: { tank: { nick: 'old account', score: 999 } } }); await late;
  assert.equal(oldHost.innerHTML, markup, 'the disposed historical view stays untouched'); assert.equal(f.score(), '2연승');
  f.host().querySelector('.board-rank-history-open').click(); await tick();
  assert.equal(f.requests.length, 7, 'the new account cannot reuse the previous account history');
  await f.historyReply(6, { leaders: { tank: { nick: '새 회원', score: 2 } } }); assert.equal(f.score(), '2연승');
});

test('rollover refreshes current history, preserves archived selections and ignores the prior month in flight', async t => {
  const f = fixture(t); f.clock(Date.parse('2026-10-31T15:59:59.990Z')); f.mount(); await f.reply(0, 7);
  f.host().querySelector('.board-rank-history-open').click(); await tick();
  f.clock(Date.parse('2026-10-31T16:00:00.001Z')); f.fireTimers(); await tick();
  assert.equal(f.requests[2].args.p_month, null);
  const november = { month: '2026-11', currentMonth: '2026-11', months: [{ month: '2026-11', hasRecords: false }, { month: '2026-10', hasRecords: true }], leaders: { tank: null, chess: null } };
  await f.historyReply(2, november); await f.historyReply(1);
  assert.equal(f.host().querySelector('.board-rank-month').value, '2026-11'); assert.equal(f.score(), '—');
  await f.pickMonth('2026-10'); await f.historyReply(3, { ...november, month: '2026-10', closed: true, leaders: { tank: { nick: '10월 우승', score: 7 } } });
  f.clock(Date.parse('2026-11-30T16:00:00.001Z')); f.w.dispatchEvent(new f.w.Event('focus')); await tick();
  assert.equal(f.requests[4].args.p_month, '2026-10-01', 'returning after rollover preserves the archived selection');
  await f.historyReply(4, { ...november, month: '2026-10', currentMonth: '2026-12', closed: true, months: [{ month: '2026-12', hasRecords: false }, { month: '2026-11', hasRecords: false }, { month: '2026-10', hasRecords: true }], leaders: { tank: { nick: '10월 우승', score: 7 } } });
  assert.equal(f.score(), '7연승'); assert.equal(f.host().querySelector('.board-rank-month').value, '2026-10');
  assert.equal(f.host().querySelector('.board-rank-month option').value, '2026-12');
});

test('an archive still being saved is distinct from a completed month with no records', async t => {
  const f = fixture(t); f.mount(); await f.reply(0, 7);
  f.host().querySelector('.board-rank-history-open').click(); await f.historyReply(1);
  await f.pickMonth('2026-09');
  await f.historyReply(2, { month: '2026-09', closed: true, pending: true, leaders: {} });
  assert.match(f.host().textContent, /이 달의 순위를 보관하고 있어요. 잠시 후 다시 불러와 주세요/);
  assert.equal(f.host().querySelector('.board-rank-history-table').hidden, true);
  assert.equal(f.host().querySelectorAll('.board-leader-empty').length, 0, 'a pending archive is never presented as empty');
  assert.equal(f.host().querySelector('.board-rank-month').value, '2026-09');
  f.host().querySelector('.board-leader-retry').click(); await tick();
  assert.equal(f.requests[3].args.p_month, '2026-09-01');
  await f.historyReply(3, { month: '2026-09', closed: true, leaders: { tank: null, chess: null } });
  assert.equal(f.host().querySelector('.board-rank-history-table').hidden, false);
  assert.equal(f.host().querySelectorAll('.board-leader-empty').length, 2);
  assert.match(f.host().textContent, /이 달에는 등록된 기록이 없어요/);
  assert.doesNotMatch(f.host().textContent, /보관하고 있어요/);
});
