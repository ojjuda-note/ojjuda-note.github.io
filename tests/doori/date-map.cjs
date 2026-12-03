'use strict';
// Pure URL contracts and stale map lifecycles; no live service calls.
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

async function staleMountTest() {
  const candidates = [process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, process.env.DOORI_TEST_NODE_MODULES,
    '/workspace/scratch/a5977c104112/agit/tests/node_modules'].filter(Boolean);
  let JSDOM;
  for (const base of candidates) { try { ({JSDOM} = require(path.join(base, 'jsdom'))); break; } catch {} }
  if (!JSDOM) throw Error('jsdom is required for the detached-map regression.');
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
  controller.destroy(); controller.focus(0, 0); controller.showDay(0);
  assert.equal(created, 0);
  dom.window.close();
}
staleMountTest().then(() => console.log('date-map: URL contracts, invalid coordinates, XSS encoding, and detached load passed')).catch(error => { console.error(error); process.exitCode = 1; });
