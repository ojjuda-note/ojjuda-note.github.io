'use strict';
// Measured-location geometry, DOM safety and Leaflet lifecycle without network or device APIs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'features/doori/location-map.js'), 'utf8');
function loadJSDOM() {
  const candidates = [path.join(root, 'tests/node_modules'), process.env.DOORI_TEST_NODE_MODULES,
    process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, '/tmp/doori-members-qa/node_modules'].filter(Boolean);
  for (const base of candidates) { try { return require(path.join(base, 'jsdom')).JSDOM; } catch {} }
  throw Error('Set DOORI_TEST_NODE_MODULES to a directory containing jsdom 26.x.');
}
const JSDOM = loadJSDOM();
const baseTime = Date.parse('2026-12-04T01:00:00Z') / 1000;
function point(lat, lng, second = 0, segment = 'one', accuracy = 12) {
  return {lat, lng, updated: baseTime + second, segment, accuracy};
}
function person(id, current, trail = [], extras = {}) { return {id, name: id === 'a' ? '나' : '상대', current, trail, ...extras}; }

function fakeLeaflet(w) {
  const state = {maps: [], markers: [], circles: [], lines: [], tiles: [], controls: []};
  function layer(kind, options = {}) {
    return {
      kind, options: {...options}, handlers: {}, removed: 0,
      addTo(map) { this.map = map; map.layers.add(this); return this; },
      on(type, callback) { this.handlers[type] = callback; return this; },
      off() { this.handlers = {}; return this; },
      remove() { this.removed++; this.map?.layers.delete(this); this.closePopup?.(); return this; },
      setStyle(next) { Object.assign(this.options, next); this.styles = (this.styles || 0) + 1; return this; }
    };
  }
  const L = {
    map(element, options) {
      const map = {element, options, layers: new Set(), moves: [], removed: 0, sizes: 0,
        handlers: {}, on(type, callback) { this.handlers[type] = callback; return this; },
        setView(coords, zoom) { this.handlers.movestart?.(); this.center = Array.from(coords); this.zoom = zoom; this.moves.push('setView'); return this; },
        fitBounds(coords, options) { this.handlers.movestart?.(); this.center = Array.from(coords[0]); this.zoom = options.maxZoom; this.moves.push('fitBounds'); return this; },
        getZoom() { return this.zoom; },
        invalidateSize(options) { this.sizes++; assert.equal(options.pan, false); },
        off() {},
        remove() { this.removed++; for (const entry of [...this.layers]) entry.remove(); }
      };
      state.maps.push(map); return map;
    },
    control: {zoom(options) { state.controls.push(options); return {addTo() {}}; }},
    tileLayer(url, options) { const tile = layer('tile', options); tile.url = url; state.tiles.push(tile); return tile; },
    divIcon: options => options,
    marker(coords, options) {
      const entry = Object.assign(layer('marker', options), {point: Array.from(coords), element: w.document.createElement('div'), positions: 0, contents: 0, icons: 0,
        bindPopup(content, options) { this.popup = content; this.popupOptions = options; return this; },
        openPopup() { this.popupOpen = true; return this; },
        closePopup() { this.popupOpen = false; return this; },
        setPopupContent(content) { if (this.popupOpen) this.map.moves.push('popupAutoPan'); this.popup = content; this.contents++; return this; },
        setLatLng(value) { if (this.popupOpen) this.map.moves.push('popupAutoPan'); this.point = Array.from(value); this.positions++; return this; },
        setIcon(icon) { this.options.icon = icon; this.icons++; return this; },
        getElement() { return this.element; }
      });
      state.markers.push(entry); return entry;
    },
    circle(coords, options) {
      const entry = Object.assign(layer('circle', options), {point: Array.from(coords),
        setLatLng(value) { this.point = Array.from(value); return this; },
        setRadius(value) { this.options.radius = value; return this; }
      });
      state.circles.push(entry); return entry;
    },
    polyline(coords, options) {
      const entry = Object.assign(layer('line', options), {points: Array.from(coords, p => Array.from(p)), updates: 0,
        setLatLngs(value) { this.points = Array.from(value, p => Array.from(p)); this.updates++; return this; }
      });
      state.lines.push(entry); return entry;
    }
  };
  return {L, state};
}
function harness({ready = true, library = true} = {}) {
  const dom = new JSDOM('<!doctype html><div id="map"></div>', {url: 'https://ojjuda.kr/doori/', runScripts: 'outside-only', pretendToBeVisual: true});
  const w = dom.window, {L, state} = fakeLeaflet(w), calls = [];
  w.navigator.geolocation = {getCurrentPosition() { calls.push('getCurrentPosition'); }, watchPosition() { calls.push('watchPosition'); }};
  w.fetch = () => { calls.push('fetch'); throw Error('The renderer cannot fetch user locations.'); };
  if (library) w.L = L;
  if (ready) {
    const style = w.document.createElement('link'); style.id = 'doori-date-leaflet-style'; style.dataset.ready = '1'; w.document.head.append(style);
  }
  vm.runInContext(source, dom.getInternalVMContext());
  return {w, dom, state, calls, L, element: w.document.getElementById('map'), api: w.dooriLocationMap, close: () => dom.window.close()};
}
function active(map, kind) { return [...map.layers].filter(layer => layer.kind === kind); }
const tests = [];
function test(name, fn) { tests.push({name, fn}); }

test('empty live map has no invented markers, shares pinned assets and accessible attribution', async () => {
  const h = harness();
  try {
    const controller = await h.api.mount(h.element, {people: [], mode: 'live'}), map = h.state.maps[0];
    assert.equal(h.state.maps.length, 1); assert.equal(h.state.markers.length, 0); assert.equal(h.state.circles.length, 0);
    assert.deepEqual(map.center, [36.35, 127.85]); assert.equal(map.zoom, 7);
    assert.equal(h.element.getAttribute('role'), 'region'); assert.match(h.element.getAttribute('aria-label'), /위치 지도/);
    assert.equal(h.state.tiles[0].url, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    assert.equal(h.state.tiles[0].options.referrerPolicy, 'strict-origin-when-cross-origin');
    assert.match(h.state.tiles[0].options.attribution, /openstreetmap.org\/copyright/);
    assert(!('fetchOptions' in h.state.tiles[0].options));
    assert.equal(h.w.document.querySelectorAll('#doori-date-leaflet-style').length, 1);
    assert.match(h.element.textContent, /공유된 위치가 도착하면/);
    controller.fit(); controller.focus('missing'); assert.equal(map.moves.length, 1);
    assert.deepEqual(h.calls, []); assert.equal(h.w.localStorage.length, 0);
    controller.destroy(); assert.equal(map.removed, 1);
  } finally { h.close(); }
});

test('late first and partner markers enter the viewport unless the viewer already moved it', async () => {
  for (const manual of [false, true]) {
    const h = harness();
    try {
      const controller = await h.api.mount(h.element, {people: [], mode: 'live'}), map = h.state.maps[0];
      const a = person('a', point(37.5, 127)), b = person('b', point(35.1, 129));
      controller.update({people: [a], mode: 'live'}); assert.deepEqual(map.center, [37.5, 127]);
      if (manual) map.setView([36, 128], 12);
      const moves = map.moves.length;
      controller.update({people: [a, b], mode: 'live'});
      assert.equal(map.moves.length, moves + (manual ? 0 : 1));
      if (manual) assert.deepEqual(map.center, [36, 128]); else assert.equal(map.moves.at(-1), 'fitBounds');
      controller.destroy();
    } finally { h.close(); }
  }
});

test('real people keep distinct markers and accuracy circles, safe names and KST timestamps', async () => {
  const h = harness();
  try {
    const a = person('a', point(37.5665, 126.978)), b = person('b', {...point(37.567, 126.979), updated: '2026-12-04T01:00:00Z'}, [], {name: '<img src=x onerror=alert(1)>', color: '#aa536a'});
    const controller = await h.api.mount(h.element, {people: [a, b], mode: 'live'}), map = h.state.maps[0];
    assert.equal(active(map, 'marker').length, 2); assert.equal(active(map, 'circle').length, 2); assert.equal(active(map, 'line').length, 0);
    const [first, second] = h.state.markers;
    assert.notEqual(first.options.icon.html.querySelector('span').style.backgroundColor, second.options.icon.html.querySelector('span').style.backgroundColor);
    assert.equal(second.popup.querySelector('img'), null); assert.match(second.popup.textContent, /<img src=x onerror=alert\(1\)>/);
    assert.match(first.popup.textContent, /10:00.*한국시간/); assert.match(first.popup.textContent, /오차 약 12m/);
    assert.equal(first.popupOptions.autoPan, false); assert.equal(h.state.circles[0].options.radius, 12);
    controller.focus('b'); assert.deepEqual(map.center, [37.567, 126.979]); assert(second.popupOpen);
    controller.destroy();
  } finally { h.close(); }
});

test('today only connects measured neighbors, splitting gaps, sessions, jumps and invalid samples', async () => {
  const h = harness();
  try {
    const trail = [point(37.5, 127, 0), point(37.5001, 127.0001, 30),
      point(37.5002, 127.0002, 1531), point(37.5003, 127.0003, 1561),
      point(37.5004, 127.0004, 1591, 'two'), point(37.5005, 127.0005, 1621, 'two'),
      point(38.5, 128, 1651, 'two'), point(38.5001, 128.0001, 1681, 'two'),
      {lat: null, lng: 128, updated: baseTime + 1700, segment: 'two'},
      point(38.5002, 128.0002, 1711, 'two'), point(38.5003, 128.0003, 1741, 'two')];
    const controller = await h.api.mount(h.element, {people: [person('a', null, trail)], mode: 'today'}), map = h.state.maps[0];
    const lines = active(map, 'line'); assert.equal(lines.length, 5);
    assert.deepEqual(lines.map(line => line.points), [
      [[37.5, 127], [37.5001, 127.0001]], [[37.5002, 127.0002], [37.5003, 127.0003]],
      [[37.5004, 127.0004], [37.5005, 127.0005]], [[38.5, 128], [38.5001, 128.0001]],
      [[38.5002, 128.0002], [38.5003, 128.0003]]]);
    assert.equal(active(map, 'marker').length, 10);
    assert.match(h.state.markers[0].popup.textContent, /오늘 동선 시작.*10:00/s);
    assert.match(h.state.markers.at(-1).popup.textContent, /오늘 동선 끝.*10:29/s);
    assert(lines.every(line => line.options.color === '#aa536a'));
    controller.update({people: [person('a', point(37.5, 127))], mode: 'live'});
    assert.equal(active(map, 'line').length, 0); assert.equal(active(map, 'marker').length, 1);
    controller.destroy();
  } finally { h.close(); }
});

test('ten-minute samples connect and only gaps longer than twenty-five minutes split', async () => {
  const h = harness();
  try {
    const trail = [point(37.5, 127, 0), point(37.501, 127.001, 600), point(37.502, 127.002, 1200),
      point(37.503, 127.003, 2700), point(37.504, 127.004, 4201), point(37.505, 127.005, 4801)];
    const controller = await h.api.mount(h.element, {people: [person('a', null, trail)], mode: 'today'});
    assert.equal(h.state.lines.length, 2);
    assert.deepEqual(h.state.lines.map(line => line.points.length), [4, 2]);
    assert.deepEqual(h.state.lines[0].points.at(-1), [37.503, 127.003]);
    assert.deepEqual(h.state.lines[1].points[0], [37.504, 127.004]);
    controller.destroy();
  } finally { h.close(); }
});

test('duplicate, reversed and missing timestamps never invent connecting segments', async () => {
  const h = harness();
  try {
    const trail = [point(37.5, 127, 0), point(37.5, 127, 0), point(37.5001, 127.0001, 30),
      point(37.5002, 127.0002, 20), point(37.5003, 127.0003, 50),
      {...point(37.5004, 127.0004, 70), updated: '2026-12-04T01:01:10'},
      point(37.5005, 127.0005, 90), point(37.5006, 127.0006, 120)];
    const controller = await h.api.mount(h.element, {people: [person('a', null, trail)], mode: 'today'});
    assert.equal(h.state.lines.length, 3); assert(h.state.lines.every(line => line.points.length === 2));
    controller.destroy();
  } finally { h.close(); }
});

test('updates retain map, viewport and existing layers, and remove revoked people immediately', async () => {
  const h = harness();
  try {
    const p0 = point(37.5, 127, 0), p1 = point(37.5001, 127.0001, 30);
    let a = person('a', p1, [p0, p1]), b = person('b', point(37.6, 127.1, 0));
    const controller = await h.api.mount(h.element, {people: [a, b], mode: 'today'}), map = h.state.maps[0];
    const current = h.state.markers.find(item => item.options.title.startsWith('나 · 오늘 동선 끝'));
    const circle = h.state.circles[0], line = h.state.lines[0];
    current.openPopup(); const before = {icons: current.icons, contents: current.contents, positions: current.positions};
    controller.update({people: [a, b], mode: 'today'});
    assert(current.popupOpen, 'unchanged data does not close the open popup');
    assert.deepEqual({icons: current.icons, contents: current.contents, positions: current.positions}, before);
    map.setView([35.2, 128.2], 12); const moves = map.moves.length;
    const p2 = point(37.5002, 127.0002, 60, 'one', 25); a = {...a, current: p2, trail: [p0, p1, p2]};
    controller.update({people: [a, b], mode: 'today'});
    assert.equal(h.state.maps.length, 1); assert.equal(map.moves.length, moves);
    assert.deepEqual(map.center, [35.2, 128.2]); assert.equal(map.zoom, 12);
    assert.equal(h.state.lines[0], line); assert.equal(line.updates, 1); assert.equal(line.points.length, 3);
    assert.deepEqual(current.point, [p2.lat, p2.lng]); assert.equal(current.popupOpen, false);
    assert.equal(h.state.circles[0], circle); assert.equal(circle.options.radius, 25);
    const partner = h.state.markers.find(item => item.options.title.startsWith('상대 ·'));
    controller.update({people: [a], mode: 'today'}); assert.equal(partner.removed, 1);
    controller.update({people: [], mode: 'today'});
    assert.equal(active(map, 'marker').length, 0); assert.equal(active(map, 'circle').length, 0); assert.equal(active(map, 'line').length, 0);
    assert.equal(map.moves.length, moves); assert.match(h.element.textContent, /오늘 기록된 동선이 없어요/);
    controller.destroy(); controller.update({people: [a], mode: 'today'}); controller.fit(); controller.focus('a'); controller.destroy();
    assert.equal(map.removed, 1); assert.equal(map.moves.length, moves); assert.equal(map.layers.size, 0);
    assert.deepEqual(h.calls, []); assert.equal(h.w.localStorage.length, 0);
  } finally { h.close(); }
});

test('a detached pending mount and a superseded account mount never initialize old map data', async () => {
  const h = harness({ready: false});
  try {
    const pending = h.api.mount(h.element, {people: [person('a', point(37.5, 127))], mode: 'today'});
    h.element.remove(); h.w.document.getElementById('doori-date-leaflet-style').dispatchEvent(new h.w.Event('load'));
    const old = await pending; old.destroy(); old.update({people: [], mode: 'live'});
    assert.equal(h.state.maps.length, 0);
    h.w.document.body.append(h.element);
    const first = h.api.mount(h.element, {people: [person('a', point(37.5, 127))], mode: 'today'});
    const second = h.api.mount(h.element, {people: [], mode: 'live'});
    const [obsolete, current] = await Promise.all([first, second]);
    assert.equal(h.state.maps.length, 1); assert.equal(h.state.markers.length, 0);
    obsolete.update({people: [person('a', point(37.5, 127))], mode: 'live'}); obsolete.fit(); obsolete.destroy();
    assert.equal(h.state.maps[0].removed, 0); current.destroy(); assert.equal(h.state.maps[0].removed, 1);
  } finally { h.close(); }
});

test('detached initialized maps dispose layers and ignore later updates', async () => {
  const h = harness();
  try {
    const controller = await h.api.mount(h.element, {people: [person('a', point(37.5, 127))], mode: 'live'}), map = h.state.maps[0];
    h.element.remove(); controller.update({people: [person('b', point(37.6, 127.1))], mode: 'live'});
    assert.equal(map.removed, 1); assert.equal(map.layers.size, 0); assert.equal(h.state.markers.length, 1);
    controller.focus('b'); controller.fit(); assert.equal(map.removed, 1);
  } finally { h.close(); }
});

test('load failure is understandable and retry succeeds without duplicate asset nodes', async () => {
  const h = harness({ready: false, library: false});
  try {
    const failed = h.api.mount(h.element, {people: [], mode: 'live'});
    const script = h.w.document.getElementById('doori-date-leaflet-script');
    assert.match(script.src, /games\/festival-schedule\/assets\/vendor\/leaflet.js$/);
    h.w.document.getElementById('doori-date-leaflet-style').dispatchEvent(new h.w.Event('load'));
    script.dispatchEvent(new h.w.Event('error')); await assert.rejects(failed, /지도를 불러오지 못했어요/);
    assert.match(h.element.textContent, /인터넷 연결/); assert.equal(h.state.maps.length, 0);
    const retry = h.api.mount(h.element, {people: [], mode: 'live'});
    h.w.L = h.L; h.w.document.getElementById('doori-date-leaflet-script').dispatchEvent(new h.w.Event('load'));
    const controller = await retry;
    assert.equal(h.state.maps.length, 1); assert.equal(h.element.querySelector('.doori-location-map-error'), null);
    assert.equal(h.w.document.querySelectorAll('#doori-date-leaflet-script').length, 1);
    const tile = h.state.tiles[0]; for (let n = 0; n < 4; n++) tile.handlers.tileerror();
    assert.match(h.element.textContent, /지도 배경을 불러오지 못했어요/);
    tile.handlers.tileload(); assert.match(h.element.textContent, /공유된 위치가 도착하면/);
    controller.destroy();
  } finally { h.close(); }
});

(async () => {
  let failures = 0;
  for (const item of tests) {
    try { await item.fn(); console.log('PASS ' + item.name); }
    catch (error) { failures++; console.error('FAIL ' + item.name + '\n' + error.stack); }
  }
  console.log((tests.length - failures) + '/' + tests.length + ' location-map regressions passed');
  if (failures) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
