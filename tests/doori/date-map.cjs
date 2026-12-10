'use strict';
// URL contracts and map update/lifecycle behavior; no live service calls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'features/doori/date-map.js'), 'utf8');
const window = {document: {}, URL, setTimeout, clearTimeout};
vm.runInNewContext(source, {window, WeakMap, Promise, Map, Number, Object, String, Array, encodeURIComponent});
const api = window.dooriDateMap;
const a = {name: '맛집/<script>', lat: 37.5665, lng: 126.978};
const b = {name: '숙소', lat: 37.57, lng: 126.99};
assert.match(api.routeUrl([a, b], 'walk'), /^https:\/\/map\.kakao\.com\/link\/by\/walk\//);
assert(!api.routeUrl([a, b], 'walk').includes('<script>'));
assert(api.routeUrl([a, b], 'walk').includes('%2F%3Cscript%3E'));
assert.equal(api.routeUrl([a, b], 'car').split('/')[5], 'car');
assert.equal(api.routeUrl([a, b], 'traffic').split('/')[5], 'traffic');
assert.equal(api.routeUrl([a, b, a], 'traffic'), '');
assert.equal(api.routeUrl(Array(8).fill(a), 'car'), '');
assert(api.routeUrl(Array(7).fill(a), 'car'));
assert.equal(api.routeUrl([a, {lat: null, lng: 127}], 'walk'), '');
assert.equal(api.routeUrl([a, {lat: '37', lng: 127}], 'walk'), '');
assert.equal(api.routeUrl([a, {lat: 37, lng: NaN}], 'walk'), '');
assert.equal(api.routeUrl([a, {lat: 100, lng: 127}], 'walk'), '');
assert.equal(api.routeUrl([], 'walk'), '');
assert.equal(api.routeUrl(null, 'walk'), '');
assert.match(api.routeUrl([{place: a}], 'car'), /^https:\/\/map\.kakao\.com\/link\/to\//);
assert.equal(api.searchUrl({name: '서울 숙소', address: '중구'}), 'https://map.kakao.com/link/search/' + encodeURIComponent('서울 숙소 중구'));
assert.equal(api.searchUrl('   '), '');
assert.equal(api.searchUrl(null), '');
assert.equal(api.searchUrl({place: {name: '예약 숙소'}}), 'https://map.kakao.com/link/search/' + encodeURIComponent('예약 숙소'));

function loadJSDOM() {
  const candidates = [path.join(root, 'tests/node_modules'), process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, process.env.DOORI_TEST_NODE_MODULES,
    '/workspace/scratch/a5977c104112/agit/tests/node_modules'].filter(Boolean);
  for (const base of candidates) { try { return require(path.join(base, 'jsdom')).JSDOM; } catch {} }
  throw Error('jsdom is required for the map lifecycle regressions.');
}

async function staleMountTest() {
  const JSDOM = loadJSDOM();
  const dom = new JSDOM('<!doctype html><div id="map"></div>', {url: 'https://ojjuda.kr/doori/', runScripts: 'outside-only', pretendToBeVisual: true});
  const w = dom.window;
  let created = 0;
  w.L = {map() { created++; throw Error('A detached element must never create a Leaflet map'); }};
  vm.runInContext(source, dom.getInternalVMContext());
  const element = w.document.getElementById('map');
  const pending = w.dooriDateMap.mount(element, {days: []});
  element.remove();
  w.document.getElementById('doori-date-leaflet-style').dispatchEvent(new w.Event('load'));
  const controller = await pending;
  controller.destroy(); controller.focus(0, 0); controller.showDay(0); controller.updateDays([{stops: [a, b]}]);
  assert.equal(created, 0);
  dom.window.close();
}

function fakeLeaflet(w) {
  const state = {maps: [], markers: [], lines: []};
  function layer(kind, options = {}) {
    return {
      kind, options: {...options}, handlers: {}, removed: 0,
      addTo(map) { this.map = map; map.layers.add(this); return this; },
      on(type, listener) { this.handlers[type] = listener; return this; },
      off() { this.handlers = {}; return this; },
      remove() { this.removed++; this.map?.layers.delete(this); this.closePopup?.(); return this; }
    };
  }
  const L = {
    map(element) {
      const map = {
        element, layers: new Set(), moves: [], removed: 0,
        setView(point, zoom) { this.center = Array.from(point); this.zoom = zoom; this.moves.push('setView'); return this; },
        fitBounds(points) { this.moves.push('fitBounds'); this.center = Array.from(points[0]); this.zoom = 15; return this; },
        getZoom() { return this.zoom; },
        invalidateSize() {}, off() {},
        remove() { this.removed++; for (const item of this.layers) item.remove(); }
      };
      state.maps.push(map); return map;
    },
    control: {zoom: () => ({addTo() {}})},
    tileLayer: () => layer('tile'),
    divIcon: options => options,
    marker(point, options) {
      const marker = Object.assign(layer('marker', options), {
        point: Array.from(point), icon: w.document.createElement('div'), positionUpdates: 0, contentUpdates: 0, opacityUpdates: 0,
        bindPopup(content) { this.popup = content; return this; },
        openPopup() { this.popupOpen = true; return this; },
        closePopup() { this.popupOpen = false; return this; },
        setPopupContent(content) {
          if (this.popupOpen) this.map.moves.push('popup-auto-pan');
          this.popup = content; this.contentUpdates++; return this;
        },
        setLatLng(value) {
          if (this.popupOpen) this.map.moves.push('popup-auto-pan');
          this.point = Array.from(value); this.positionUpdates++; return this;
        },
        getElement() { return this.icon; },
        setOpacity(value) { this.opacity = value; this.opacityUpdates++; return this; },
        setZIndexOffset(value) { this.zIndexOffset = value; return this; }
      });
      state.markers.push(marker); return marker;
    },
    polyline(points, options) {
      const line = Object.assign(layer('line', options), {
        points: Array.from(points, point => Array.from(point)), styleUpdates: 0,
        setStyle(value) { Object.assign(this.options, value); this.styleUpdates++; return this; }
      });
      state.lines.push(line); return line;
    }
  };
  return {L, state};
}

async function updateDaysTest() {
  const JSDOM = loadJSDOM();
  const dom = new JSDOM('<!doctype html><div id="map"></div>', {url: 'https://ojjuda.kr/doori/', runScripts: 'outside-only', pretendToBeVisual: true});
  try {
    const w = dom.window, {L, state} = fakeLeaflet(w), clicks = [];
    w.L = L;
    vm.runInContext(source, dom.getInternalVMContext());
    const element = w.document.getElementById('map');
    const c = {name: '둘째 날 식당', lat: 37.55, lng: 126.97};
    const d = {name: '둘째 날 축제', lat: 37.56, lng: 126.98};
    const days = [{date: '2026-12-03', stops: [a, b]}, {date: '2026-12-04', stops: [c, d]}];
    const pending = w.dooriDateMap.mount(element, {days, activeDay: 1, onStopClick: (...args) => clicks.push(args)});
    w.document.getElementById('doori-date-leaflet-style').dispatchEvent(new w.Event('load'));
    const controller = await pending, map = state.maps[0];
    const [first, swapped, secondDayFirst, secondDayLast] = state.markers;
    const [firstLine, secondLine] = state.lines;
    const untouched = [first.positionUpdates, first.contentUpdates, first.opacityUpdates, secondLine.styleUpdates];
    map.setView([35.25, 128.2], 12); // The user has panned/zoomed away from the initial fit.
    const moveCount = map.moves.length;

    // Also covers callers mutating the existing days array instead of replacing it.
    swapped.openPopup();
    days[0].stops[1] = {name: '새 숙소', address: '새 주소', lat: 37.58, lng: 127.01};
    controller.updateDays(days);
    assert.equal(state.maps.length, 1);
    assert.equal(state.markers.length, 4, 'replacing a stop reuses its numbered marker');
    assert.deepEqual(swapped.point, [37.58, 127.01]);
    assert.equal(swapped.options.title, '2. 새 숙소');
    assert.equal(swapped.icon.title, '2. 새 숙소');
    assert.match(swapped.popup.textContent, /새 주소/);
    assert.deepEqual([first.positionUpdates, first.contentUpdates, first.opacityUpdates, secondLine.styleUpdates], untouched);
    assert.equal(firstLine.removed, 1);
    assert.equal(secondLine.removed, 0, 'the other day keeps its existing line');
    assert.equal(state.lines.at(-1).options.opacity, 0.2);
    assert.equal(swapped.opacity, 0.3);
    assert.equal(secondDayFirst.opacity, 1, 'the selected day stays selected');

    // Popup updates must not trigger Leaflet's usual automatic popup pan.
    secondDayFirst.openPopup();
    days[1].stops[0] = {...c, name: '<img src=x onerror=alert(1)>', address: '수정한 주소'};
    controller.updateDays(days);
    assert.equal(secondDayFirst.popupOpen, false);
    assert.equal(secondDayFirst.popup.querySelector('img'), null);
    assert.match(secondDayFirst.popup.textContent, /<img src=x onerror=alert\(1\)>/);
    assert.equal(secondDayFirst.positionUpdates, 0);
    assert.equal(secondLine.removed, 0, 'text-only edits retain route geometry');
    secondDayLast.handlers.click();
    assert.deepEqual(clicks, [[1, 1]]);

    // Missing coordinates break a line; new/deleted stops cannot leave old pins behind.
    const e = {name: '카페', lat: 37.59, lng: 127.02}, f = {name: '산책', lat: 37.60, lng: 127.03};
    days[0].stops = [a, {name: '위치 미확인', lat: null, lng: null}, e, f];
    controller.updateDays(days);
    assert.equal(swapped.removed, 1);
    const dayZeroLine = [...map.layers].find(item => item.kind === 'line' && item.options.color === '#bc586d');
    assert.deepEqual(dayZeroLine.points, [[37.59, 127.02], [37.60, 127.03]]);
    assert.equal(first.removed, 0);
    controller.updateDays([days[0]]);
    assert.equal(secondDayFirst.removed, 1);
    assert.equal(secondDayLast.removed, 1);
    assert.equal(first.opacity, 1, 'removing the active day selects the remaining day without moving');
    assert.equal(dayZeroLine.options.opacity, 0.9);
    controller.updateDays([null]);
    assert.equal([...map.layers].filter(item => item.kind !== 'tile').length, 0);
    controller.updateDays([]);
    assert.deepEqual(map.center, [35.25, 128.2]);
    assert.equal(map.zoom, 12);
    assert.equal(map.moves.length, moveCount, 'updates never fit, pan, zoom, or auto-pan');

    const hub = {name:'공식 도착역', lat:37.55, lng:126.96};
    controller.updateDays([{origin:hub,stops:[a,b],returnHub:{...hub,time:'17:40'}}]);
    const liveMarkers=Array.from(map.layers).filter(layer=>layer.kind==='marker');
    assert.equal(liveMarkers.length,3,'one shared round-trip marker for the same station');
    const station=liveMarkers.find(marker=>marker.options.title==='출발·귀환 · 공식 도착역');
    assert.ok(station);assert.match(station.popup.querySelector('a').href,/link\/to\//);
    station.handlers.click();assert.deepEqual(clicks,[[1,1]],'a station is not a numbered stop');
    const before=map.moves.length, next={...b,lat:b.lat+.002};
    controller.updateDays([{origin:hub,stops:[a,next],returnHub:hub}]);
    assert.equal(station.removed,0);assert.equal(map.moves.length,before);
    const latest=[...map.layers].find(layer=>layer.kind==='line');
    assert.deepEqual(latest.points,[[hub.lat,hub.lng],[a.lat,a.lng],[next.lat,next.lng],[hub.lat,hub.lng]]);
    controller.updateDays(Array.from({length:7},(_,day)=>({stops:[{...a,name:'날짜 '+(day+1)},b]})));
    const lastDayMarker=[...map.layers].find(item=>item.options?.title==='1. 날짜 7');
    assert.ok(lastDayMarker);
    lastDayMarker.handlers.click();
    assert.deepEqual(clicks.at(-1),[6,0]);
    assert.equal(lastDayMarker.opacity,1);
    const markerCount = state.markers.length;
    const movesBeforeDetach = map.moves.length;
    element.remove();
    controller.updateDays([{stops: [a, b]}]); controller.focus(0, 0); controller.showDay(0);
    assert.equal(state.markers.length, markerCount);
    assert.equal(map.moves.length, movesBeforeDetach);
    controller.destroy(); controller.updateDays([{stops: [a, b]}]);
    assert.equal(map.removed, 1);
    assert.equal(state.markers.length, markerCount);
  } finally { dom.window.close(); }
}

(async () => {
  await staleMountTest();
  await updateDaysTest();
  console.log('date-map: URL safety, detached lifecycle, selective updates, and viewport preservation passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
