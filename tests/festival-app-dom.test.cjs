/* DOM behavior only: real app/core/HTML, without a browser or external requests. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const directory = path.resolve(__dirname, '../games/festival-schedule');
const html = fs.readFileSync(path.join(directory, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(directory, 'app.js'), 'utf8');
const core = fs.readFileSync(path.join(directory, 'core.js'), 'utf8');
const coreNames = [...core.matchAll(/^export (?:const|function) (\w+)/gm)].map(match => match[1]);
const savedKey = 'ojjuda.festival.saved.v1';
const common = {
  region: '서울', city: '', venue: '장소 발표 전', address: '', lat: null, lng: null,
  status: 'scheduled', sourceUrl: 'https://official.example.test/festival',
  sourceName: '주최 측 공식 안내', sourceCheckedAt: '2026-11-03', summary: '공식 개최 계획',
  scheduleNote: '세부 시간 추후 안내', accessNote: '입장 안내 추후 공개'
};
const records = [
  { ...common, id: 'confirmed', title: '날짜 확정 축제', category: 'local', start: '2026-11-04', end: '2026-11-06', lat: 37.57, lng: 126.98, venue: '확정 행사장' },
  { ...common, id: 'undated-film', title: '날짜 미정 영화제', category: 'film', start: null, end: null, dateStatus: 'undecided', dateNote: '2026년 12월 예정 · 날짜 미정' },
  { ...common, id: 'undated-campus', title: '날짜 미정 대학축제', category: 'campus', start: null, end: null, dateStatus: 'undecided', dateNote: '2027년 개최 준비 중' },
  { ...common, id: 'ended', title: '지난 축제', category: 'local', start: '2026-10-01', end: '2026-10-03' }
];

async function fixture(t, { compact = false, query = '', saved = [], embedded = false, eventRecords = records, geolocation = null, deferLocation = false, permission = null, preparedPosition = null } = {}) {
  const errors = [], virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error.message));
  virtualConsole.on('warn', (...messages) => errors.push(messages.join(' ')));
  const dom = new JSDOM(html, {
    url: `https://fixture.test/games/festival-schedule/index.html${query}`,
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole
  });
  if (embedded) dom.reconfigure({ windowTop: {} });
  const { window } = dom;
  if (compact) window.matchMedia = () => ({matches:true, addEventListener() {}});
  t.after(() => { window.close(); assert.deepEqual(errors, [], 'no runtime errors or failed data loads'); });
  const NativeDate = window.Date;
  window.Date = class FixedDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : ['2026-11-03T03:00:00Z'])); }
    static now() { return NativeDate.parse('2026-11-03T03:00:00Z'); }
  };
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  window.localStorage.setItem(savedKey, JSON.stringify(saved));
  const locationCalls = [];
  const permissionState = new window.EventTarget();
  permissionState.state = permission;
  if (permission) Object.defineProperty(window.navigator, 'permissions', { value: { query: async () => permissionState } });
  if (preparedPosition) Object.defineProperty(window, 'parent', { value: {
    location: { origin: window.location.origin },
    OjjudaFestivalLocation: { readPreparedPosition: () => Promise.resolve(preparedPosition) }
  } });
  if (geolocation || deferLocation) Object.defineProperty(window.navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: (success, failure, settings) => { locationCalls.push({ success, failure, settings }); if (!deferLocation) success({ coords: geolocation }); } }
  });
  const requests = [];
  window.fetch = async requested => {
    const url = new URL(String(requested));
    requests.push(url.href);
    assert.equal(url.href, 'https://fixture.test/games/festival-schedule/events.json');
    return { ok: true, json: async () => ({ updatedAt: '2026-11-03', events: structuredClone(eventRecords) }) };
  };
  // Keep all core date operations in the same realm as the app's fixed Date.
  const context = dom.getInternalVMContext();
  const sourceScript = window.document.querySelector('script[src^="/shared/brand/outing-data-sources.js?"]');
  assert.ok(sourceScript, 'festival entry loads the shared data sources');
  const sourcePath = new URL(sourceScript.src).pathname.slice(1);
  vm.runInContext(fs.readFileSync(path.resolve(directory, '../..', sourcePath), 'utf8'), context, { filename: sourcePath });
  vm.runInContext(fs.readFileSync(path.resolve(directory, '../../shared/brand/outing-map-pins.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.resolve(directory, '../../shared/brand/outing-map.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.resolve(directory, '../../shared/brand/outing-search.js'), 'utf8'), context);
  window.__festivalCore = vm.runInContext(`(() => {\n${core.replace(/^export /gm, '')}\nreturn { ${coreNames.join(', ')} };\n})()`, context);
  const code = app
    .replace(/^import\s*\{([\s\S]*?)\}\s*from\s*['"][^'"]+['"];?/, 'const {$1} = window.__festivalCore;')
    .replace(/import\.meta\.url/g, "'https://fixture.test/games/festival-schedule/app.js'");
  await vm.runInContext(`(async () => {\n${code}\n})()`, context, { filename: 'festival-app-under-test.js' });
  assert.equal(requests.length, 1, 'Leaflet fallback leaves data browsing available without external fetches');
  const $ = selector => window.document.querySelector(selector);
  const click = selector => { const node = $(selector); assert.ok(node, `${selector} exists`); node.click(); };
  const change = (selector, value) => { $(selector).value = value; $(selector).dispatchEvent(new window.Event('change', { bubbles: true })); };
  const ids = () => [...window.document.querySelectorAll('#event-list [data-event-card]')].map(node => node.dataset.eventCard).sort();
  return { window, $, click, change, ids, locationCalls, permissionState, order: () => [...window.document.querySelectorAll('#event-list [data-event-card]')].map(node => node.dataset.eventCard), query: () => new URLSearchParams(window.location.search) };
}

test('nearby is the default for sports and festivals and an explicit date sort stays shareable', async t => {
  const scheduled = (id, title, category, lat, lng, start) => ({
    ...common, id, title, category, lat, lng, start, end: start,
    region: lat > 37 ? '서울' : '대전', venue: '경기장'
  });
  const f = await fixture(t, {
    eventRecords: [
      scheduled('seoul-festival', '서울 축제', 'local', 37.57, 126.98, '2026-11-04'),
      scheduled('daejeon-sport', '대전 경기', 'sport', 36.36, 127.38, '2026-11-08'),
      scheduled('distant-festival', '먼 축제', 'local', 35.16, 126.85, '2026-11-06')
    ],
    permission: 'granted', geolocation: { latitude: 36.35, longitude: 127.38 }
  });
  assert.equal(f.locationCalls.length, 1, 'the first view starts one location request');
  f.click('#view-list');
  const order = [...f.window.document.querySelectorAll('#event-list [data-event-card]')].map(node => node.dataset.eventCard);
  assert.deepEqual(order, ['daejeon-sport', 'seoul-festival', 'distant-festival']);
  assert.match(f.$('[data-event-card="daejeon-sport"] .card-distance').textContent, /내 위치에서 1\.1km/);
  assert.equal(f.$('#nearby-search').getAttribute('aria-pressed'), 'false', 'passive sorting leaves nearby list as an explicit action');
  assert.match(f.$('#list-label').textContent, /직선거리/);
  assert.equal(f.query().has('sort'), false, 'coordinates are not stored in shareable URLs');
  f.click('#nearby-search');
  assert.equal(f.$('#nearby-search').getAttribute('aria-pressed'), 'true');
  f.click('#nearby-search');
  assert.equal(f.$('#sort').value, 'date');
  assert.equal(f.$('#nearby-search').getAttribute('aria-pressed'), 'false');
  assert.equal(f.query().get('sort'), 'date', 'a chosen date order survives sharing now that nearby is the default');
});

test('visible map location button keeps date sorting while nearby search remains optional', async t => {
  const f = await fixture(t, { query: '?sort=date', geolocation: { latitude: 36.35, longitude: 127.38 } });
  assert.equal(f.locationCalls.length, 0, 'an explicit date route does not request location automatically');
  assert.match(f.$('#map-locate-direct').getAttribute('aria-label'), /내 위치/);
  f.click('#map-locate-direct');
  assert.equal(f.$('#sort').value, 'date', 'moving the map to my location does not change search order');
  assert.equal(f.$('#nearby-search').getAttribute('aria-pressed'), 'false');
  f.click('#nearby-search');
  assert.equal(f.$('#sort').value, 'distance', 'nearby search can reuse the acquired location');
  assert.equal(f.$('#view-map').getAttribute('aria-pressed'), 'true');
  assert.equal(f.$('#results-panel').hidden,false);
  assert.equal(f.locationCalls.length, 1);
  f.click('#view-map');
  f.click('#map-locate-direct');
  assert.equal(f.$('#sort').value, 'distance', 'the location control remains available in distance order');
});

test('explicit nearby lists the closest 25 eligible events and keeps unknown locations in the ordinary list', async t => {
  const local = Array.from({length:31}, (_, i) => ({
    ...records[0], id:'near-' + i, title:'테스트 축제 ' + i, lat:37.5 + i * .004, lng:127
  }));
  const first = local[0];
  const others = [
    {...first, id:'unknown', lat:null, lng:null},
    {...first, id:'other-region', region:'경기'},
    {...first, id:'other-category', category:'sport'},
    {...first, id:'past', start:'2026-10-01', end:'2026-10-03'}
  ];
  const f = await fixture(t, {query:'?region=서울&category=festival', compact:true,
    eventRecords:[...others,...[...local].reverse()], permission:'granted', deferLocation:true});
  f.click('#nearby-search');
  assert.equal(f.locationCalls.length, 1, 'reuse the ongoing passive GPS measurement');
  assert.equal(f.$('#view-map').getAttribute('aria-pressed'), 'true', 'stay on the map until a location succeeds');
  f.locationCalls[0].success({coords:{latitude:37.5, longitude:127}});
  assert.equal(f.$('#workspace').dataset.view,'map');
  assert.equal(f.$('#map-panel').hidden,false);
  assert.equal(f.query().get('region'), '서울');
  assert.equal(f.query().get('category'), 'festival');
  assert.equal(f.$('#result-count').textContent, '31');
  assert.deepEqual(f.order(), local.slice(0,25).map(row=>row.id));
  f.click('#next-page');
  assert.deepEqual(f.order(), local.slice(25).map(row=>row.id));
  const nearbyUrl = f.window.location.href;
  f.click('#event-list [data-open-event]');
  assert.equal(f.$('#event-dialog').open,true);
  f.window.history.replaceState({},'',nearbyUrl);
  f.window.dispatchEvent(new f.window.PopStateEvent('popstate'));
  assert.equal(f.$('#event-dialog').open,false);
  assert.deepEqual(f.order(),local.slice(25).map(row=>row.id),'Back restores the same nearby page');
  assert.equal(f.$('#nearby-search').getAttribute('aria-pressed'),'true');
  f.click('#nearby-search');
  assert.deepEqual(f.order(), local.slice(0,25).map(row=>row.id), 'repeat from page two resets to closest 25');
  assert.equal(f.locationCalls.length, 1);
  f.click('#view-list');
  assert.equal(f.$('#map-panel').hidden,true);
  assert.equal(f.$('#nearby-search').getAttribute('aria-pressed'),'true');
  assert.deepEqual(f.order(), local.slice(0,25).map(row=>row.id));
  f.click('#nearby-search');
  const regularFirst = f.order();
  f.click('#next-page');
  assert.ok([...regularFirst,...f.order()].includes('unknown'), 'leaving nearby mode restores records without coordinates');
});

test('empty nearby results retain the filters and offer the ordinary list', async t => {
  const f = await fixture(t, {query:'?sort=name&region=서울', geolocation:{latitude:37.5,longitude:127},
    eventRecords:[{...records[0],lat:null,lng:null}]});
  f.click('#nearby-search');
  assert.equal(f.$('#result-count').textContent,'0');
  assert.equal(f.order().length,0);
  f.click('#event-list [data-action="ordinary-results"]');
  assert.equal(f.query().get('region'),'서울');
  assert.deepEqual(f.ids(),['confirmed']);
});

test('late nearby position does not reopen the list after choosing the calendar', async t => {
  const f = await fixture(t, {query:'?sort=date', deferLocation:true});
  f.click('#nearby-search');
  f.click('#view-calendar');
  f.locationCalls[0].success({coords:{latitude:37.5,longitude:127}});
  assert.equal(f.$('#view-calendar').getAttribute('aria-pressed'),'true');
  assert.equal(f.$('#sort').value,'date');
});

test('automatic nearby keeps the chosen region and ignores a late result after another sort', async t => {
  const f = await fixture(t, { query: '?region=서울&view=list', deferLocation: true, permission: 'granted' });
  assert.equal(f.locationCalls.length, 1);
  assert.equal(f.$('#sort').value, 'pending');
  assert.match(f.$('#list-label').textContent, /위치 확인 전/);
  f.change('#sort', 'name');
  f.locationCalls[0].success({ coords: { latitude: 36.35, longitude: 127.38 } });
  assert.equal(f.$('#sort').value, 'name');
  assert.equal(f.$('#region').value, '서울');
  assert.equal(f.$('.card-distance'), null, 'a cancelled location response does not install a position');
  f.change('#sort', 'distance');
  f.locationCalls[1].success({ coords: { latitude: 36.35, longitude: 127.38 } });
  assert.equal(f.$('#region').value, '서울', 'nearby sorts within the selected region');
  assert.equal(f.query().get('region'), '서울');
  assert.equal(f.query().has('lat'), false);
});

test('denied location explains the fallback and offers region selection without a new prompt', async t => {
  const f = await fixture(t, { permission: 'denied', deferLocation: true });
  assert.equal(f.locationCalls.length, 0);
  assert.equal(f.$('#sort').value, 'pending');
  assert.match(f.$('#list-label').textContent, /위치 확인 전 · 일정순/);
  assert.equal(f.$('#location-feedback').hidden, true, 'automatic denial leaves the map in place');
  f.click('#nearby-search');
  assert.match(f.$('#location-feedback-text').textContent, /권한/);
  assert.equal(f.locationCalls.length, 0);
  assert.equal(f.$('#location-region').hidden, false);
  assert.equal(f.$('#map-panel').hidden,false);
  assert.deepEqual(f.ids(), ['confirmed','undated-campus','undated-film']);
  assert.equal(f.$('.card-distance'), null);
});

test('festival events require a new fix even when the parent has a recent position', async t => {
  const f = await fixture(t, {
    permission: 'granted', deferLocation: true,
    preparedPosition: { latitude: 37.5665, longitude: 126.978, accuracy: 30, capturedAt: Date.parse('2026-11-03T03:00:00Z') }
  });
  assert.equal(f.locationCalls.length, 1);
  assert.equal(f.locationCalls[0].settings.maximumAge, 60000);
  f.locationCalls[0].success({coords:{latitude:35.1796,longitude:129.0756,accuracy:20}});
  assert.equal(f.$('#nearby-search-label').textContent, '내 주변');
  assert.equal(f.$('#view-map').getAttribute('aria-pressed'), 'true');
  assert.match(f.$('#list-label').textContent, /직선거리/);
  assert.equal(f.window.localStorage.length, 1, 'only the existing saved-place key is stored');
});

test('permission revocation and five-minute expiry remove previously displayed distances', async t => {
  const f = await fixture(t, { permission: 'granted', geolocation: { latitude: 37.5665, longitude: 126.978 } });
  f.click('#view-list');
  assert.ok(f.$('.card-distance'));
  f.permissionState.state = 'denied';
  f.permissionState.dispatchEvent(new f.window.Event('change'));
  assert.equal(f.$('.card-distance'), null);
  assert.equal(f.$('#nearby-search').getAttribute('aria-pressed'), 'false');
  assert.equal(f.$('#location-feedback').hidden, true);
  const expired = await fixture(t, { permission: 'granted', geolocation: { latitude: 37.5665, longitude: 126.978 } });
  expired.click('#view-list');
  expired.window.Date.now = () => Date.parse('2026-11-03T03:05:01Z');
  expired.window.document.dispatchEvent(new expired.window.Event('visibilitychange'));
  assert.equal(expired.$('.card-distance'), null);
  assert.match(expired.$('#list-label').textContent, /위치 확인 전/);
});

test('festival map expansion fills its container and can close using Escape', async t => {
  const f = await fixture(t);
  f.click('#map-expand');
  assert.equal(f.$('#map-panel').classList.contains('is-expanded'), true);
  assert.equal(f.$('#map-expand').getAttribute('aria-label'), '지도 작게 보기');
  f.window.document.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(f.$('#map-panel').classList.contains('is-expanded'), false);
});

test('initial load retains officially planned records with null dates and no map coordinates', async t => {
  const f = await fixture(t);
  assert.equal(f.$('#results-panel').hidden,false);
  f.click('#view-list');
  assert.deepEqual(f.ids(), ['confirmed', 'undated-campus', 'undated-film']);
  assert.equal(f.$('#result-count').textContent, '3');
  assert.match(f.$('[data-event-card="undated-film"]').textContent, /2026년 12월 예정 · 날짜 미정/);
  assert.match(f.$('[data-event-card="undated-campus"]').textContent, /2027년 개최 준비 중/);
  assert.doesNotMatch(f.$('#event-list').textContent, /Invalid Date|undefined|NaN/);
  assert.equal(f.$('#planning-bar').hidden, false);
  assert.match(f.$('#undecided-toggle').textContent, /2개/);
  f.click('#view-map');
  assert.match(f.$('#map-coverage').textContent, /지도 표시 0 \/ 전체 3/, 'an unavailable map must not claim to display eligible venues');
  assert.equal(f.$('#map-message').hidden, false);
  f.$('#map-coverage button').click();
  assert.equal(f.$('#event-list').querySelectorAll('.event-card').length, 3);
});

test('both the undecided shortcut and period selector show only undated records', async t => {
  const f = await fixture(t);
  f.click('#undecided-toggle');
  assert.deepEqual(f.ids(), ['undated-campus', 'undated-film']);
  assert.equal(f.$('#workspace').dataset.view, 'list');
  assert.equal(f.$('#period').value, 'undecided');
  assert.equal(f.query().get('period'), 'undecided');
  f.click('#view-map');
  assert.equal(f.query().get('view'), 'map', 'undecided maps retain an explicit view in share/reload routes');
  const reloaded = await fixture(t, { query: f.window.location.search });
  assert.equal(reloaded.$('#workspace').dataset.view, 'map');
  f.click('#undecided-toggle');
  assert.equal(f.$('#period').value, 'upcoming');
  f.click('#view-list');
  assert.ok(f.ids().includes('confirmed'));
  f.change('#period', 'undecided');
  f.click('[data-category="performance"]');
  assert.deepEqual(f.ids(), ['undated-film']);
});

test('undated detail shows the official date note and disables calendar export and unknown-location links', async t => {
  const f = await fixture(t);
  f.click('#view-list');
  f.click('[data-open-event="undated-film"]');
  assert.equal(f.$('#event-dialog').open, true);
  assert.match(f.$('#event-detail').textContent, /2026년 12월 예정 · 날짜 미정/);
  assert.equal(f.$('[data-download-event="undated-film"]').disabled, true);
  assert.equal(f.$('#event-detail .venue-link'), null);
  assert.equal(f.$('#event-detail a[href*="map.naver.com"]'), null);
  assert.ok(f.$('#event-detail a[href="https://official.example.test/festival"]'));
  assert.equal(f.query().get('event'), 'undated-film');
  f.click('[data-action="close-event"]');
  assert.equal(f.$('#event-dialog').open, false);
  assert.equal(f.query().has('event'), false);
});

test('bookmarks persist undated records and the saved view includes them', async t => {
  const f = await fixture(t);
  f.click('#view-list');
  f.click('[data-save-event="undated-film"]');
  assert.deepEqual(JSON.parse(f.window.localStorage.getItem(savedKey)), ['undated-film']);
  f.change('#period', 'month');
  assert.deepEqual(f.ids(), ['confirmed']);
  f.click('#saved-toggle');
  assert.deepEqual(f.ids(), ['undated-film']);
  assert.equal(f.$('#saved-toggle').getAttribute('aria-pressed'), 'true');
  assert.equal(f.query().get('saved'), '1');
  assert.equal(f.$('#workspace').dataset.view, 'list');
  const reopened = await fixture(t, { query: '?saved=1&period=all&view=list', saved: JSON.parse(f.window.localStorage.getItem(savedKey)) });
  assert.deepEqual(reopened.ids(), ['undated-film']);
});

test('calendar cells exclude undated records but its shortcut opens their list and clears selected dates', async t => {
  const f = await fixture(t);
  f.click('#view-calendar');
  assert.equal(f.$('#calendar-panel').hidden, false);
  assert.deepEqual(f.ids(), ['confirmed']);
  assert.match(f.$('#calendar-grid').textContent, /날짜 확정 축제/);
  assert.doesNotMatch(f.$('#calendar-grid').textContent, /날짜 미정 영화제|날짜 미정 대학축제/);
  f.click('[data-calendar-date="2026-11-04"]');
  assert.equal(f.query().get('date'), '2026-11-04');
  f.click('#undecided-toggle');
  assert.deepEqual(f.ids(), ['undated-campus', 'undated-film']);
  assert.equal(f.$('#workspace').dataset.view, 'list');
  assert.equal(f.query().has('date'), false);
  f.click('#view-calendar');
  assert.equal(f.$('#period').value, 'upcoming');
  assert.deepEqual(f.ids(), ['confirmed']);
});

test('undecided deep links normalize calendar to list and history restores saved detail routes', async t => {
  const f = await fixture(t, { query: '?period=undecided&view=calendar&event=undated-film' });
  assert.equal(f.$('#workspace').dataset.view, 'list');
  assert.deepEqual(f.ids(), ['undated-campus', 'undated-film']);
  assert.equal(f.$('#event-dialog').open, true);
  assert.equal(f.$('#detail-title').textContent, '날짜 미정 영화제');
  f.click('#event-detail [data-save-event="undated-film"]');
  f.click('[data-action="close-event"]');
  f.change('#period', 'month');
  assert.deepEqual(f.ids(), ['confirmed']);
  f.window.history.pushState({}, '', '?period=undecided&view=calendar&saved=1&event=undated-film');
  f.window.dispatchEvent(new f.window.PopStateEvent('popstate'));
  assert.equal(f.$('#workspace').dataset.view, 'list');
  assert.deepEqual(f.ids(), ['undated-film']);
  assert.equal(f.$('#event-dialog').open, true);
  assert.equal(f.$('#saved-toggle').getAttribute('aria-pressed'), 'true');
});


test('visitor size filter and sorting are shareable and excluded from sports', async t => {
 const f=await fixture(t);
 f.click('#view-list');
 f.click('[data-category="festival"]');
 assert.equal(f.$('#scale-filter').hidden,false);
 f.change('#scale','unknown');
 assert.deepEqual(f.ids(),['confirmed','undated-campus']);
 assert.equal(f.query().get('scale'),'unknown');
 f.change('#scale','over1m');
 assert.deepEqual(f.ids(),[]);
 assert.match(f.$('#event-list').textContent,/공식 방문객 자료/);
 f.change('#scale','all');
 f.change('#sort','scale_desc');
 assert.equal(f.query().get('sort'),'scale_desc');
 f.click('[data-category="sports"]');
 assert.equal(f.$('#scale-filter').hidden,true);
 assert.equal(f.query().get('scale'),null);
 assert.equal(f.query().get('sort'),null);
 const shared=await fixture(t,{query:'?category=festival&scale=unknown&sort=scale_asc&view=list'});
 assert.equal(shared.$('#scale').value,'unknown');
 assert.equal(shared.$('#sort').value,'scale_asc');
 assert.equal(shared.$('#scale-filter').hidden,false);
});
test('festival, sports and performance top-level chips filter events and retain a shareable route', async t => {
  const f = await fixture(t);
  f.click('#view-list');
  f.click('[data-category="festival"]');
  assert.deepEqual(f.ids(), ['confirmed', 'undated-campus']);
  assert.equal(f.query().get('category'), 'festival');
  f.click('[data-category="performance"]');
  assert.deepEqual(f.ids(), ['undated-film']);
  f.click('[data-category="sports"]');
  assert.deepEqual(f.ids(), []);
  assert.equal(f.query().get('category'), 'sports');
  f.click('[data-category="all"]');
  assert.deepEqual(f.ids(), ['confirmed','undated-campus','undated-film']);
});


test('map search has one filtered list below the map and returns keyboard focus to the event', async t => {
  const f = await fixture(t, { query: '?sort=name&q=축제' });
  const open = f.$('#event-list [data-open-event]');
  assert.ok(f.$('#map-panel').compareDocumentPosition(open) & f.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(f.$('#search-match'),null);
  assert.deepEqual(f.ids(), ['confirmed','undated-campus']);
  const matched = records.find(row => row.id === open.dataset.openEvent);
  open.focus(); open.click();
  assert.equal(f.$('#detail-title').textContent, matched.title);
  f.click('[data-action="close-event"]');
  assert.equal(f.window.document.activeElement, open);
  f.change('#region', '부산');
  assert.equal(f.order().length,0);
  assert.ok(f.$('#event-list .empty-state'));
  assert.equal(f.$('#map-panel').hidden,false);
});

test('embedded event details keep the arcade as the previous history entry', async t => {
  for (const embedded of [true, false]) {
    const f = await fixture(t, { embedded });
    f.click('#view-list');
    const before = f.window.history.length;
    f.click('[data-open-event="confirmed"]');
    assert.equal(f.query().get('event'), 'confirmed');
    assert.equal(f.window.history.length, before + (embedded ? 0 : 1));
  }
});


test('daily source checks and the data modification date are described separately', () => {
  const document = new JSDOM(html).window.document;
  assert.match(document.querySelector('.data-note').textContent, /매일 공식 일정을 점검합니다/);
  assert.match(document.querySelector('.data-note').textContent, /자료 업데이트/);
  assert.equal(document.querySelector('#checked-at').textContent, '확인 중');
  assert.match(document.querySelector('#about-dialog').textContent, /자료가 마지막으로 바뀐 날/);
  assert.doesNotMatch(document.querySelector('#about-dialog').textContent, /오전 6시/);
});

test('mobile map keeps its full catalog searchable and pages results without hidden cards', async t => {
  const entries = Array.from({length:61}, (_,i) => ({
    ...records[0], id:'event-'+i, title:'행사 '+String(i).padStart(2,'0')
  }));
  const f = await fixture(t, {compact:true,query:'?sort=name',eventRecords:entries});
  assert.equal(f.$('#result-count').textContent,'61');
  assert.equal(f.$('#map-panel').hidden,false);
  assert.equal(f.order().length,25);
  const firstPage=f.order();
  f.click('#next-page');
  assert.equal(f.order().length,25);
  assert.ok(f.order().every(id=>!firstPage.includes(id)));
  f.click('#next-page');
  assert.equal(f.order().length,11);
  assert.equal(f.$('#next-page').disabled,true);
  const lastPage = f.order();
  f.click('#view-list');
  assert.equal(f.$('#map-panel').hidden,true);
  assert.deepEqual(f.order(),lastPage);
  f.click('#view-map');
  assert.equal(f.$('#map-panel').hidden,false);
  assert.deepEqual(f.order(),lastPage);
  f.click('#prev-page'); f.click('#prev-page');
  assert.deepEqual(f.order(),firstPage);
});

test('distance can be selected directly before the first fix', async t => {
  const f = await fixture(t, {permission:'prompt', deferLocation:true});
  assert.equal(f.locationCalls.length, 0);
  assert.notEqual(f.$('#sort').value, 'distance');
  f.change('#sort','distance');
  assert.equal(f.locationCalls.length, 1);
  f.locationCalls[0].success({coords:{latitude:36.35,longitude:127.38}});
  assert.equal(f.$('#sort').value, 'distance');
  assert.match(f.$('#list-label').textContent, /가까운 순/);
});
