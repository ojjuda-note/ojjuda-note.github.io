'use strict';
// Full-module DOM integration: actual HTML script order, local published data,
// mocked network/device APIs, and a map renderer stub. No live writes are made.
// DOORI_TEST_NODE_MODULES=/path/to/node_modules node tests/doori/date-planner.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
function requireJsdom() {
  const paths = ['jsdom',
    process.env.DOORI_TEST_NODE_MODULES && path.join(process.env.DOORI_TEST_NODE_MODULES, 'jsdom'),
    process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES && path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'jsdom')];
  for (const candidate of paths.filter(Boolean)) {
    try { return require(candidate); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw Error('Set DOORI_TEST_NODE_MODULES to an installed jsdom node_modules directory.');
}
const {JSDOM, VirtualConsole} = requireJsdom();
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'doori/index.html'), 'utf8');
const dataFiles = new Map(['/games/festival-schedule/events.json', '/features/doori/stays.json',
  '/features/doori/walks.json', '/features/doori/transit-stations.json','/features/date-guide/drives.json','/features/date-guide/exclusions.json']
  .map(file => [file, JSON.parse(fs.readFileSync(path.join(root, file.slice(1)), 'utf8'))]));
const guidePath=path.join(root,'features/date-guide/places.json');
dataFiles.set('/features/date-guide/places.json',fs.existsSync(guidePath)?JSON.parse(fs.readFileSync(guidePath,'utf8')):{places:[]});
const user = {id:'00000000-0000-4000-8000-000000000001', name:'계정QA'};
const rooms = [
  {id:'10000000-0000-4000-8000-000000000001', partner:{id:'00000000-0000-4000-8000-000000000002', name:'공간A상대'}, archived_at:null},
  {id:'10000000-0000-4000-8000-000000000002', partner:{id:'00000000-0000-4000-8000-000000000003', name:'공간B상대'}, archived_at:null},
  {id:'10000000-0000-4000-8000-000000000003', partner:{id:'00000000-0000-4000-8000-000000000004', name:'보관상대'}, archived_at:'2026-12-01T00:00:00Z'}
];
const plain = value => JSON.parse(JSON.stringify(value));
const flush = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return {promise, resolve}; }
async function waitFor(predicate, label) {
  const deadline = Date.now() + 4000;
  do { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 1)); } while (Date.now() < deadline);
  assert.ok(predicate(),'Timed out: ' + label);
}

async function harness(options = {}) {
  const errors = [], requests = [], mounted = [], pickers = [], blobs = [], downloads = [], modelCreations = [], scrollCalls = [];
  const records = new Map(rooms.map(room => [room.id, [
    {kind:'settings', id:'settings', rev:1, data:{start:'2026-12-01', motto:'이 공간만의 기록'}},
    {kind:'goal', id:'goal', rev:1, data:{title:'우리 목표', target:100000, saved:0}}
  ]]));
  const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''), {
    url:options.url||'https://ojjuda.kr/doori/', runScripts:'outside-only', pretendToBeVisual:true, virtualConsole
  });
  const w = dom.window, context = dom.getInternalVMContext();
  Object.assign(w, {structuredClone, TextEncoder, AbortSignal, scrollTo(left, top){
    const position = typeof left === 'object' ? left : {left, top};
    w.scrollX = Number(position.left) || 0; w.scrollY = Number(position.top) || 0;
    scrollCalls.push({kind:'window', left:w.scrollX, top:w.scrollY});
  }, confirm:() => true,
    matchMedia:() => ({matches:false, addEventListener(){}})});
  w.setInterval = () => 1; w.clearInterval = () => {};
  w.HTMLElement.prototype.scrollIntoView = function(settings) { scrollCalls.push({kind:'element', element:this, settings}); };
  w.HTMLElement.prototype.getClientRects = function() { return this.isConnected && !this.closest('[hidden]') ? [{width:100,height:30}] : []; };
  w.HTMLAnchorElement.prototype.click = function() { downloads.push({href:this.href, download:this.download}); };
  w.URL.createObjectURL = blob => { blobs.push(blob); return 'blob:qa-' + blobs.length; };
  w.URL.revokeObjectURL = () => {};
  w.navigator.geolocation = {clearWatch(){}, watchPosition(){return 1;}, getCurrentPosition(){throw Error('Unexpected location request');}};
  w.Notification = {permission:'default'}; w.open = () => null;
  const response = data => ({ok:true,status:200,json:async () => structuredClone(data),text:async () => ''});
  function snapshot(id) {
    const room = rooms.find(item => item.id === id);
    return {user, spaces:rooms, pair:room ? {...room} : null, pair_id:room?.id || null,
      version:'qa-' + requests.length, records_version:'qa-' + requests.length,
      location:{mine:false,theirs:false,points:[]}, hearts:[], invite_version:null, invite_expires_at:null,
      records:room ? structuredClone(records.get(room.id)) : []};
  }
  w.fetch = async (url, init = {}) => {
    const pathname = new URL(url, w.location.href).pathname, payload = JSON.parse(init.body || '{}');
    requests.push({pathname, credentials:init.credentials, ...payload});
    if (dataFiles.has(pathname)||Object.hasOwn(options.dataOverrides||{},pathname)) {
      if (options.dataGate) await options.dataGate.promise;
      if (options.failDataPaths?.includes(pathname)) return {ok:false,status:503};
      return response(Object.hasOwn(options.dataOverrides||{},pathname)?options.dataOverrides[pathname]:dataFiles.get(pathname));
    }
    if (pathname.endsWith('/design-v4.txt')) return {ok:false};
    if (pathname.endsWith('/doori_spaces_ready')) return response(1);
    if (pathname.endsWith('/doori_members') && payload.action === 'requests') return response({incoming:[],outgoing:[]});
    if (pathname.endsWith('/doori_cycle') && payload.action === 'state') return response({
      pair_id:payload.payload.pair_id,
      mine:{settings:null,periods:[],intimacy:[],sharing:{periods:false,intimacy:false,rev:0}},
      partner:{...rooms.find(room => room.id === payload.payload.pair_id).partner,settings:null,periods:[],intimacy:[],sharing:{periods:false,intimacy:false}}
    });
    if (pathname.endsWith('/doori_spaces')) {
      if (['state','status'].includes(payload.action)) {
        if (payload.payload?.pair_id && options.selectionGate) await options.selectionGate.promise;
        if (payload.payload?.pair_id && options.failSelection) throw Error('모의 연결 실패');
        return response(snapshot(payload.payload?.pair_id));
      }
      if (payload.action === 'sync') {
        const room = rooms.find(item => item.id === payload.payload.pair_id);
        assert(room && !room.archived_at, 'only an active selected room accepts writes');
        for (const op of payload.payload.ops) {
          const list = records.get(room.id), index = list.findIndex(record => record.kind === op.kind && record.id === op.id);
          const prior = index < 0 ? null : list[index];
          assert.equal(op.rev, prior?.rev || 0, 'write keeps optimistic revisions');
          const next = {...op, rev:(prior?.rev || 0) + 1};
          if (index < 0) list.push(next); else list[index] = next;
        }
        return response(snapshot(room.id));
      }
    }
    throw Error('Unexpected mocked request: ' + pathname + ' ' + (payload.action || ''));
  };
  const run = code => vm.runInContext(code, context);
  const scripts = Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi))
    .map(match => new URL(match[1], w.location.href).pathname).filter(file => file.startsWith('/features/doori/') || ['/features/date-guide/model.js','/shared/brand/outing-data-sources.js','/shared/brand/doori-outings.js'].includes(file));
  for (const file of ['date-model.js','date-transport.js','date-map.js','date-storage.js','date-planner.js']) assert(scripts.some(value => value.endsWith('/' + file)));
  assert(scripts.findIndex(file => file.endsWith('/date-transport.js')) < scripts.findIndex(file => file.endsWith('/date-planner.js')));
  assert(scripts.findIndex(file => file.endsWith('/date-planner.js')) < scripts.findIndex(file => file.endsWith('/start.js')));
  for (const file of scripts) {
    vm.runInContext(fs.readFileSync(path.join(root, file.slice(1)), 'utf8'), context, {filename:file});
    if (file.endsWith('/date-model.js')) {
      const realModel = w.dooriDateModel;
      w.dooriDateModel = {...realModel, createCourses(...args) {
        modelCreations.push(plain(args[1] || {}));
        return realModel.createCourses(...args);
      }};
    }
    if (file.endsWith('/date-member-restaurants.js') && options.memberReader) w.dooriDateMemberRestaurants = {load:options.memberReader};
    if (file.endsWith('/date-weather.js')) w.dooriDateWeather = {...w.dooriDateWeather,getForecast:options.forecast || (async()=>({days:[]})),verifyRouteAreas:options.verifyAreas || (async()=>({areas:{},uncheckedKeys:[]}))};
    if (file.endsWith('/date-ranker.js')) w.dooriDateRanker = {...w.dooriDateRanker,rank:options.ranker || (async()=>null)};
    if (file.endsWith('/date-map.js')) {
      const realMap = w.dooriDateMap;
      w.dooriDateMap = {...realMap,
        async mount(container, settings) {
          const entry = {container, settings, destroyed:false, updates:[]}; mounted.push(entry);
          container.dataset.qaMap = 'mounted';
          return {destroy(){entry.destroyed = true;}, focus(){}, showDay(){}, updateDays(days){
            entry.updates.push(plain(days)); entry.settings = {...entry.settings, days};
          }};
        },
        async pick(container, settings) {
          const entry = {container, settings, destroyed:false}; pickers.push(entry);
          return {destroy(){entry.destroyed = true;}};
        }
      };
    }
  }
  await flush();
  const $ = selector => w.document.querySelector(selector);
  function click(selector) { const element = $(selector); assert(element, 'missing control ' + selector); element.click(); }
  function set(name, value, type = 'change', formId = '#dooriDateForm') {
    const form = $(formId); assert(form);
    let element = form.elements.namedItem(name); assert(element, name);
    if (name === 'transport') { element = form.querySelector('[name="transport"][value="' + value + '"]'); element.checked = true; }
    else element.value = value;
    element.dispatchEvent(new w.Event(type, {bubbles:true}));
  }
  async function open() {
    // The first page is now the person selector. Enter the existing local notebook
    // through its real settings control before opening a guest date plan.
    if (!$('[data-action="datePlanner"]') && !run('remote.user')) {
      click('header [aria-label="설정"]');
      click('[data-action="openDemoSpace"]');
    }
    click('[data-action="datePlanner"]');
    await waitFor(() => $('#dooriDateForm'), 'planner open');
    await flush();
  }
  async function generate(values = {}) {
    for (const [name, value] of Object.entries({date:'2026-12-05',startTime:'12:00',days:'2',transport:'car',...values})) set(name, value);
    $('#dooriDateForm').dispatchEvent(new w.Event('submit', {bubbles:true,cancelable:true}));
    await waitFor(() => $('#dooriDateResults') && !$('.dc-create').disabled, 'course generated');
    await flush();
  }
  async function signed(index = null) {
    w.localStorage.setItem('doori.account.v1', JSON.stringify({user:user.id,instance:'qa-session',access:'qa-token',refresh:'qa-refresh',expires:Date.now()/1000+3600}));
    w.fixture = snapshot(null); run('dooriActiveId=dooriGetSession().instance;apply(fixture);render()');
    if (index !== null) await run('dooriOpenSpace(' + JSON.stringify(rooms[index].id) + ')');
  }
  function events() { return JSON.parse(run('JSON.stringify(state.events)')); }
  function assertNoErrors() { assert.deepEqual(errors, [], 'no runtime errors from the full module chain'); }
  return {dom,w,run,$,click,set,open,generate,signed,events,requests,mounted,pickers,records,blobs,downloads,modelCreations,scrollCalls,assertNoErrors,
    close(){dom.window.close();}};
}

function captureSwapView(h) {
  const form = h.$('#dooriDateForm'), details = form.querySelector('details'); details.open = true;
  h.w.scrollY = 812;
  return {form, details, formValues:Object.fromEntries(new h.w.FormData(form)),
    map:h.$('#dooriDateMap'), controller:h.mounted.at(-1), mountCount:h.mounted.length, updateCount:h.mounted.at(-1).updates.length,
    creationCount:h.modelCreations.length, scrollCount:h.scrollCalls.length, days:plain(h.mounted.at(-1).settings.days),
    course:h.$('[data-date-action="course"][aria-selected="true"]').dataset.index,
    day:h.$('[data-date-action="day"][aria-pressed="true"]')?.dataset.index || '0',
    cards:Array.from(h.w.document.querySelectorAll('.dc-timeline > .dc-stop'), node => ({node,
      article:node.querySelector('article'), name:node.querySelector('.dc-place-name').textContent,
      time:node.querySelector('time').textContent}))};
}
function assertOnlyCardChanged(h, before, index) {
  const after = Array.from(h.w.document.querySelectorAll('.dc-timeline > .dc-stop'));
  assert.equal(after.length, before.cards.length, 'the number and order of visits stay fixed');
  assert.notEqual(after[index].querySelector('.dc-place-name').textContent, before.cards[index].name, 'the requested place changes');
  for (let i = 0; i < after.length; i++) {
    assert.equal(after[i].querySelector('time').textContent, before.cards[i].time, 'visit time stays fixed at slot ' + i);
    if (i === index) continue;
    assert.equal(after[i], before.cards[i].node, 'unrelated card DOM stays mounted at slot ' + i);
    assert.equal(after[i].querySelector('article'), before.cards[i].article, 'unrelated article stays mounted at slot ' + i);
    assert.equal(after[i].querySelector('.dc-place-name').textContent, before.cards[i].name, 'unrelated place stays fixed at slot ' + i);
  }
  assert.equal(h.$('#dooriDateForm'), before.form, 'conditions form is not rebuilt');
  assert.deepEqual(Object.fromEntries(new h.w.FormData(before.form)), before.formValues, 'conditions stay unchanged');
  assert.equal(h.$('#dooriDateForm details'), before.details); assert.equal(before.details.open, true);
  assert.equal(h.$('#dooriDateMap'), before.map, 'map element stays mounted');
  assert.equal(h.mounted.length, before.mountCount, 'map is updated without remounting');
  assert.equal(h.mounted.at(-1), before.controller); assert.equal(before.controller.destroyed, false);
  assert.ok(before.controller.updates.length > before.updateCount, 'the existing map receives this change');
  assert.equal(h.modelCreations.length, before.creationCount, 'single-place changes do not regenerate courses');
  assert.equal(h.$('[data-date-action="course"][aria-selected="true"]').dataset.index, before.course);
  assert.equal(h.$('[data-date-action="day"][aria-pressed="true"]')?.dataset.index || '0', before.day);
  assert.equal(h.w.scrollY, 812, 'the existing reading position is preserved');
  assert.ok(h.scrollCalls.slice(before.scrollCount).every(call => call.kind === 'window' && call.top === 812), 'no automatic scroll to another card');
  const activeDay = Number(before.day), updatedDays = h.mounted.at(-1).settings.days;
  for (let i = 0; i < before.days.length; i++) {
    if (i === activeDay) continue;
    const original = before.days[activeDay].stops[index], linkedDeparture = original.kind === 'stay' && i === activeDay + 1 && before.days[i].origin?.id === original.id;
    const updated = plain(updatedDays[i]);
    if (linkedDeparture) {
      const stay = updatedDays[activeDay].stops[index];
      for (const key of ['id','name','lat','lng']) assert.equal(updated.origin[key], stay[key], 'next morning departs from the replacement stay');
      updated.origin = before.days[i].origin;
      if (updated.stops[0] && before.days[i].stops[0]) {
        for (const key of ['travelDistanceKm','travelEstimateMinutes','travelIsEstimate']) {
          if (Object.hasOwn(before.days[i].stops[0], key)) updated.stops[0][key] = before.days[i].stops[0][key];
          else delete updated.stops[0][key];
        }
      }
      for (const key of ['travelDistanceKm','walkingDistanceEstimateKm','walkingDistanceIsPartial']) {
        if (Object.hasOwn(before.days[i], key)) updated[key] = before.days[i][key];
        else delete updated[key];
      }
    }
    assert.deepEqual(updated, before.days[i], 'other days keep every place, time and field except the linked departure, first travel leg and derived distance totals');
  }
}

function assertRouteLinks(h, mode, day) {
  const routeLabels = {walk:'도보 길찾기',traffic:'버스·지하철 노선',car:'자동차 길찾기'};
  const cards = Array.from(h.w.document.querySelectorAll('.dc-timeline > .dc-stop'));
  let verifiedLegs = 0;
  for (let i = 0; i < day.stops.length; i++) {
    const previous = i ? day.stops[i-1] : day.origin;
    if (!previous || !h.w.dooriDateModel.hasCoordinates(previous)) continue;
    const current = day.stops[i], link = cards[i].querySelector('.dc-stop-links a');
    assert(link, 'each known leg has a navigation link');
    assert.equal(link.textContent, routeLabels[mode]);
    const points = [previous,current].map(place => encodeURIComponent(place.name) + ',' + place.lat + ',' + place.lng);
    assert.equal(link.href, 'https://map.kakao.com/link/by/' + mode + '/' + points.join('/'), 'navigation uses the actual previous/current coordinates');
    assert.equal(link.target, '_blank'); assert.match(link.rel, /noopener/);
    assert.match(cards[i].querySelector('.dc-between').textContent, /직선/);
    verifiedLegs++;
  }
  assert.ok(verifiedLegs > 0, 'the fixture contains at least one real navigation leg');
  if (mode === 'traffic') assert.equal(h.$('.dc-map-caption a'), null, 'transit does not advertise an unsupported multi-stop route');
}

const cases = [];
function test(name, run) { cases.push({name, run}); }
test('each manners topic has a distinct scene and a failed image can be retried independently', async () => {
  const h = await harness();
  try {
    const scenes = Array.from(h.w.document.querySelectorAll('#dateManners details figure'));
    const images = scenes.map(scene => scene.querySelector('img'));
    assert.equal(new Set(images.map(image => image.src)).size, scenes.length);
    assert(images.every(image => image.alt.trim() && image.width > 0 && image.height > 0));
    const scene = scenes[0], image = images[0], caption = scene.querySelector('figcaption').textContent;
    image.dispatchEvent(new h.w.Event('error'));
    const retry = scene.querySelector('button');
    assert.equal(scene.querySelector('.dc-manners-image-description').textContent, image.alt);
    assert.equal(image.hidden, true);
    retry.click();
    assert(new URL(image.src).searchParams.has('retry'));
    image.dispatchEvent(new h.w.Event('error'));
    assert.equal(scene.querySelectorAll('button').length, 1);
    retry.click();
    image.dispatchEvent(new h.w.Event('load'));
    assert.equal(image.hidden, false);
    assert.equal(scene.querySelector('button'), null);
    assert.equal(scene.querySelector('figcaption').textContent, caption);
    assert(images.every(other => !other.hidden));
    h.assertNoErrors();
  } finally { h.close(); }
});
test('clicking a planner condition preserves the form and reading position', async () => {
  const h=await harness();
  try {
    await h.open();
    const form=h.$('#dooriDateForm'); h.w.scrollY=812;
    form.elements.date.click();
    assert.equal(h.$('#dooriDateForm'),form,'page metadata must not act as a navigation control');
    assert.equal(h.w.scrollY,812,'editing conditions does not return to the top');
    h.assertNoErrors();
  } finally {h.close();}
});
test('single-place replacement keeps other card nodes, times, order, selected course/day, form, map and scroll intact', async () => {
  const data = discoveryFixture();
  const meal = data[outingPaths[0]].restaurants[0];
  // Three food halls are outside one another's short-trip radius. Each has
  // spare restaurants with the same travel time as the selected meal.
  data[outingPaths[0]].restaurants = [126.84, 126.98, 127.12].flatMap((lng, hall) =>
    Array.from({length:8}, (_, unit) => ({
      ...meal, lng, id:'car-swap-' + hall + '-' + unit, name:'식당 QA ' + hall + '-' + unit,
      address:'서울 모임길 ' + (hall+1) + ', ' + (unit+1) + '호'
    })));
  const h = await harness({dataOverrides:data});
  try {
    await h.open();
    // Hold course selection fixed while checking the second tab and second day.
    h.w.Math.random = () => 0;
    await h.generate({range:'short'});
    assert.equal(h.$('#heading').textContent, '자동추천');
    assert.equal(h.w.document.querySelectorAll('[data-date-action="course"]').length, 3);
    assert.equal(h.w.document.querySelectorAll('[data-date-action="day"]').length, 2);
    assert.ok(h.$('.dc-timeline .dc-stop'));
    h.click('[data-date-action="course"][data-index="1"]');
    h.click('[data-date-action="day"][data-index="1"]'); await flush();
    assert.match(h.$('.dc-timeline-heading').textContent, /2026-12-06/);
    assert.equal(h.mounted.at(-1).settings.activeDay, 1);
    const before = captureSwapView(h);
    const index = before.days[1].stops.findIndex(stop => stop.kind === 'food');
    assert.notEqual(index, -1, 'the selected day contains a meal with nearby alternatives');
    h.click('[data-date-action="replace-stop"][data-index="' + index + '"]'); await flush();
    assertOnlyCardChanged(h, before, index);
    h.assertNoErrors();
  } finally {h.close();}
});

test('the three transport modes load official local data and produce distinct plans, access guidance and navigation links', async () => {
  const h = await harness(), signatures = [];
  try {
    await h.open();
    for (const mode of ['walk','traffic','car']) {
      await h.generate({days:'1',transport:mode});
      const mounted = h.mounted.at(-1), day = mounted.settings.days[0];
      assert.equal(mounted.settings.transport, mode);
      assert.equal(h.modelCreations.at(-1).transport, mode);
      assert.equal(h.$('.dc-mode-summary').dataset.transport, mode);
      assert.ok(day.stops.length >= 2, 'the actual data produces a useful day plan');
      signatures.push(JSON.stringify(day.stops.map(stop => stop.id)));
      assertRouteLinks(h, mode, day);
      if (mode === 'walk') {
        const walks = day.stops.filter(stop => stop.kind === 'walk');
        assert.ok(walks.length > 0, 'walking mode includes a real documented walking destination');
        assert.ok(walks.every(stop => /^https:\/\//.test(stop.sourceUrl)));
        assert.ok(day.walkingDistanceEstimateKm <= 4.5, 'walking distances stay inside the published daily planning limit');
        assert.match(h.$('.dc-mode-detail').textContent, /보행.*예상/);
        if(day.walkingDistanceIsPartial)assert.match(h.$('.dc-mode-detail').textContent, /거리 미확인 산책 구간/);
        assert.ok(Array.from(h.w.document.querySelectorAll('.dc-facts')).some(node => node.textContent.includes('산책')));
        assert.equal(h.$('.dc-parking'), null);
      } else if (mode === 'traffic') {
        const officialAccess = day.stops.flatMap(stop => stop.transitAccess || []).filter(access => access.sourceUrl === dataFiles.get('/features/doori/transit-stations.json').sourceUrl);
        assert.ok(officialAccess.length > 0, 'the published nationwide station data enriches actual recommended places');
        assert.ok(officialAccess.every(access => access.lines.length && access.sourceCheckedAt));
        const visibleAccess = Array.from(h.w.document.querySelectorAll('.dc-access')).map(node => node.textContent).join(' ');
        assert.ok(officialAccess.some(access => visibleAccess.includes(access.name) && (access.displayLines||access.lines).some(line => visibleAccess.includes(line))), 'a source-backed station and line are shown');
        assert.match(h.$('.dc-mode-detail').textContent, /승하차.*환승.*카카오맵/);
        assert.match(h.$('.dc-result-notes').textContent, /2022.*2026/);
        assert.equal(h.$('.dc-parking'), null);
      } else {
        const parking = Array.from(h.w.document.querySelectorAll('.dc-parking'));
        assert.equal(parking.length, day.stops.length, 'each car stop exposes parking guidance');
        assert.ok(parking.every(node => Array.from(node.querySelectorAll('a')).some(link => link.textContent === '주변 주차장 찾기' && decodeURIComponent(link.href).includes('주차장'))));
        day.stops.forEach((stop,index)=>{
          if(stop.parkingStatus==='unknown'&&!stop.parkingNote)assert.ok(!Array.from(parking[index].querySelectorAll('a')).some(link=>link.textContent==='주차 안내'),'a general venue page is not labeled as verified parking guidance');
        });
        assert.match(h.$('.dc-mode-summary').textContent, /주차/);
      }
    }
    assert.equal(new Set(signatures).size, 3, 'changing transport alters actual selected places, not only the label');
    for (const pathname of dataFiles.keys()) {
      const requests = h.requests.filter(request => request.pathname === pathname);
      assert.equal(requests.length, outingPaths.includes(pathname)?4:1, 'each generation revalidates public outing sources: ' + pathname);
      assert.equal(requests[0].credentials, 'omit', 'public travel data does not receive account credentials');
    }
    h.assertNoErrors();
  } finally {h.close();}
});

for (const mode of ['walk','traffic']) test(mode + ' single-place replacement keeps unrelated cards and updates only the necessary route endpoints', async () => {
  const data=discoveryFixture(), meals=data[outingPaths[0]].restaurants, first=meals[0];
  data[outingPaths[0]].restaurants=Array.from({length:8},(_,index)=>({...first,id:'swap-'+index,name:'이웃 식당 '+index,address:'서울 종로구 모임길 '+(index+1)}));
  const h = await harness({dataOverrides:data});
  try {
    await h.open(); await h.generate({days:'1',transport:mode});
    const before = captureSwapView(h);
    h.click('[data-date-action="replace-stop"][data-index="0"]'); await flush();
    assertOnlyCardChanged(h, before, 0);
    assertRouteLinks(h, mode, h.mounted.at(-1).settings.days[0]);
    assert.equal(h.$('.dc-mode-summary').dataset.transport, mode);
    h.assertNoErrors();
  } finally {h.close();}
});

test('changing transport invalidates the plan while preserving its old route mode until regeneration', async () => {
  const h = await harness();
  try {
    await h.open(); await h.generate({days:'1',transport:'traffic'});
    const before = h.events(), creationCount = h.modelCreations.length;
    const routes = Array.from(h.w.document.querySelectorAll('.dc-stop-links a'), link => link.href);
    h.set('transport','walk','input');
    assert.match(h.$('#dooriDateTransportHint').textContent, /가까운.*산책/);
    assert.equal(h.$('.dc-mode-summary').dataset.transport, 'traffic', 'the existing plan still accurately identifies its own mode');
    assert.deepEqual(Array.from(h.w.document.querySelectorAll('.dc-stop-links a'), link => link.href), routes);
    h.click('[data-date-action="save"]'); h.click('[data-date-action="calendar-file"]'); await flush();
    assert.deepEqual(h.events(), before); assert.equal(h.blobs.length, 0);
    assert.equal(h.modelCreations.length, creationCount, 'changing the control alone does not silently regenerate the plan');
    await h.generate({days:'1',transport:'walk'});
    assert.equal(h.$('.dc-mode-summary').dataset.transport, 'walk');
    assertRouteLinks(h, 'walk', h.mounted.at(-1).settings.days[0]);
    h.assertNoErrors();
  } finally {h.close();}
});

test('an unavailable station file leaves clear source guidance and working per-leg transit navigation', async () => {
  const h = await harness({failDataPaths:['/features/doori/transit-stations.json']});
  try {
    await h.open(); await h.generate({days:'1',transport:'traffic'});
    assert.match(h.$('.dc-result-notes').textContent, /가까운 역 정보를 불러오지 못했어요/);
    assertRouteLinks(h, 'traffic', h.mounted.at(-1).settings.days[0]);
    assert.ok(!h.mounted.at(-1).settings.days[0].stops.some(stop => (stop.transitAccess || []).some(access => access.sourceUrl === dataFiles.get('/features/doori/transit-stations.json').sourceUrl)), 'failed public data is not represented as a known station route');
    h.assertNoErrors();
  } finally {h.close();}
});

test('guest course saving reaches the existing local notebook and repeated saving adds no duplicates', async () => {
  const h = await harness();
  try {
    await h.open(); await h.generate(); const before = h.events().length;
    const expected = h.mounted.at(-1).settings.days.reduce((sum,day) => sum + day.stops.length, 0);
    h.click('[data-date-action="save"]'); await waitFor(() => /저장했어요/.test(h.$('#dooriDateSaved')?.textContent || ''), 'guest save');
    assert.equal(h.events().length, before + expected);
    const persisted = JSON.parse(h.w.localStorage.getItem('doori-v1'));
    assert.equal(persisted.events.length, before + expected);
    assert.ok(persisted.events.slice(before).every(event => event.category === '계획' && event.memo.startsWith('오쭈다 같이 코스: ')));
    h.click('[data-date-action="save"]'); await waitFor(() => /이미 저장/.test(h.$('#dooriDateSaved')?.textContent || ''), 'repeat save');
    assert.equal(h.events().length, before + expected);
    assert.equal(h.requests.filter(request => request.action === 'sync').length, 0);
    h.assertNoErrors();
  } finally {h.close();}
});

test('edited conditions remain stale through day/course redraws and cannot be saved or exported', async () => {
  const h = await harness();
  try {
    await h.open(); await h.generate(); const before = h.events();
    h.set('date','2026-12-10');
    h.click('[data-date-action="day"][data-index="1"]'); h.click('[data-date-action="course"][data-index="1"]');
    h.click('[data-date-action="save"]'); h.click('[data-date-action="calendar-file"]'); await flush();
    assert.deepEqual(h.events(), before); assert.equal(h.blobs.length, 0);
    assert.match(h.$('#toast').textContent, /다시/);
    await h.generate({date:'2026-12-10'}); h.click('[data-date-action="save"]');
    await waitFor(() => /저장했어요/.test(h.$('#dooriDateSaved')?.textContent || ''), 'save regenerated plan');
    assert.ok(h.events().slice(before.length).every(event => ['2026-12-10','2026-12-11'].includes(event.date)));
    h.assertNoErrors();
  } finally {h.close();}
});

test('an edited date cannot save the prior plan before a change/blur event fires', async () => {
  const h = await harness();
  try {
    await h.open(); await h.generate(); const before = h.events();
    h.set('date','2026-12-12','input'); h.click('[data-date-action="save"]'); await flush();
    assert.deepEqual(h.events(), before, 'a focused edited field must invalidate the generated plan');
    h.assertNoErrors();
  } finally {h.close();}
});

test('an asynchronous generation from space A is discarded after switching to space B', async () => {
  const gate = deferred(), h = await harness({dataGate:gate});
  try {
    await h.signed(0); await h.open(); h.set('date','2026-12-05'); h.set('startTime','12:00');
    h.$('#dooriDateForm').dispatchEvent(new h.w.Event('submit', {bubbles:true,cancelable:true}));
    await waitFor(() => h.requests.some(request => request.pathname.endsWith('/planner-catalog.json')), 'data load begins');
    await h.run('dooriOpenSpace(' + JSON.stringify(rooms[1].id) + ')'); gate.resolve(); await flush(); await flush();
    assert.equal(h.run('remote.pair.id'), rooms[1].id); assert.equal(h.$('#dooriDateResults'), null);
    assert.equal(h.events().length, 0); await h.open(); await flush();
    assert.equal(h.$('#dooriDateResults'), null, 'the new room begins with an empty plan');
    assert.equal(h.requests.filter(request => request.action === 'sync').length, 0);
    h.assertNoErrors();
  } finally {gate.resolve();h.close();}
});

test('nearby automatic recommendations accept a device position up to 60 seconds old', async () => {
  const h = await harness();
  try {
    await h.open();
    let geolocationOptions;
    h.w.navigator.geolocation.getCurrentPosition = (resolve, reject, options) => {
      geolocationOptions = options;
      resolve({coords:{latitude:37.5665,longitude:126.978}});
    };
    h.click('[data-date-action="nearby"]');
    assert.equal(geolocationOptions?.maximumAge, 60_000);
    await flush();
    h.assertNoErrors();
  } finally {h.close();}
});

test('a late location result does not overwrite a region chosen while location permission was pending', async () => {
  const h = await harness();
  try {
    await h.open(); await h.generate();
    let returnLocation;
    h.w.navigator.geolocation.getCurrentPosition = resolve => { returnLocation = resolve; };
    h.click('[data-date-action="nearby"]'); assert(returnLocation);
    h.set('region','부산');
    returnLocation({coords:{latitude:37.5665,longitude:126.978}}); await flush(); await flush();
    assert.equal(h.$('#dooriDateForm').elements.region.value, '부산', 'the newer manual region choice wins');
    h.assertNoErrors();
  } finally {h.close();}
});

test('an unassigned planner draft survives cancel and selection failure, then saves the chosen course once into the chosen room',async()=>{
  const options={url:'https://ojjuda.kr/doori/?view=date',failSelection:true};
  const h=await harness(options);
  try{
    await h.signed();await h.generate({days:'1'});
    const stopName=()=>h.$('#dc-stop-0-0 .dc-place-name').textContent;
    const firstStop=stopName(), choice='[data-dial-person="'+rooms[1].id+'"]';
    h.click('[data-date-action="save"]');assert.equal(h.$('#sheetTitle').textContent,'코스를 저장할 공간 선택');
    assert.equal(h.$('[data-dial-person="'+rooms[2].id+'"]'),null,'archived destinations are excluded');
    h.click('#sheet [data-action="close"]');assert.equal(stopName(),firstStop);
    h.click('[data-date-action="save"]');h.click(choice);
    await waitFor(()=>/코스를 유지/.test(h.$('#dooriDateSaved')?.textContent||''),'failed selection retains the course');
    assert.equal(stopName(),firstStop);assert.equal(h.requests.filter(r=>r.action==='sync').length,0);
    options.failSelection=false;h.click('[data-date-action="save"]');h.click(choice);
    await waitFor(()=>/저장했어요/.test(h.$('#dooriDateSaved')?.textContent||''),'selected room saved');
    assert.equal(h.run('current'),'date');assert.equal(h.run('remote.pair.id'),rooms[1].id);assert.equal(stopName(),firstStop);
    h.click('[data-date-action="save"]');await waitFor(()=>/이미 저장/.test(h.$('#dooriDateSaved')?.textContent||''),'repeat save deduplicated');
    assert.deepEqual(h.requests.filter(r=>r.action==='sync').map(r=>r.payload.pair_id),[rooms[1].id]);
    assert.equal(h.records.get(rooms[0].id).some(r=>r.kind==='events'),false);h.assertNoErrors();
  }finally{h.close();}
});

test('leaving the planner or switching identity during a slow explicit destination choice cancels the pending write',async()=>{
  for(const switchAccount of [false,true]){
    const selectionGate=deferred(),h=await harness({url:'https://ojjuda.kr/doori/?view=date',selectionGate});
    try{
      await h.signed();await h.generate({days:'1'});
      h.click('[data-date-action="save"]');h.click('[data-dial-person="'+rooms[0].id+'"]');
      await waitFor(()=>/선택한 공간을 여는/.test(h.$('#page').textContent),'space read pending');
      if(switchAccount)h.run('dooriStore(null);dooriClearDisplay()');
      else h.click('#left');
      selectionGate.resolve();await flush();await flush();
      assert.equal(h.requests.filter(r=>r.action==='sync').length,0);assert.equal(h.$('#dooriDateResults'),null);
      h.assertNoErrors();
    }finally{selectionGate.resolve();h.close();}
  }
});

test('rapid calendar export creates one file and can be repeated deliberately',async()=>{
  const h=await harness();
  try {
    await h.open(); await h.generate({days:'1'});
    let time=1000;
    Object.defineProperty(h.w.performance,'now',{value:()=>time,configurable:true});
    h.click('[data-date-action="calendar-file"]'); h.click('[data-date-action="calendar-file"]');
    assert.equal(h.downloads.length,1);
    time+=1100; h.click('[data-date-action="calendar-file"]');
    assert.equal(h.downloads.length,2);
  } finally { h.close(); }
});

test('the date directory opens the activity checklist and keeps the selection while places load',async()=>{
  const directory=fs.readFileSync(path.join(root,'date/index.html'),'utf8');
  const href=JSDOM.fragment(directory).querySelector('a[href$="#date-activities"]').getAttribute('href');
  const gate=deferred(),h=await harness({url:new URL(href,'https://ojjuda.kr').href,dataGate:gate});
  try{
    assert.equal(h.$('#date-activities').open,true);
    h.$('[name="activity-arcade"]').focus();
    h.set('activity-arcade','like');
    h.set('activity-skiing','avoid');
    const original=h.$('#date-activities');
    gate.resolve();
    await waitFor(()=>h.$('#date-activities')!==original,'catalog update');
    assert.equal(h.$('#date-activities').open,true);
    assert.equal(h.w.document.activeElement.name,'activity-arcade');
    assert.equal(h.$('[name="activity-arcade"]').value,'like');
    assert.equal(h.$('[name="activity-skiing"]').value,'avoid');
    assert.equal(h.w.location.hash,'');
    h.assertNoErrors();
  }finally{gate.resolve();h.close();}
});

test('direct planner entry returns to a reloadable home URL and keeps unrelated parameters',async()=>{
  const h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateSpot=example&other=keep#date'});
  try{
    assert.equal(h.run('current'),'date');h.click('#left');
    assert.equal(h.run('current'),'home');const reopen=await harness({url:h.w.location.href});
    try{assert.equal(reopen.run('current'),'home');}finally{reopen.close();}
    assert.equal(h.w.location.search,'?other=keep');assert.equal(h.w.location.hash,'');h.assertNoErrors();
  }finally{h.close();}
});

test('activity preferences are opt-in and isolated by space',async()=>{
  const h=await harness();
  try{
    await h.open(); assert.equal(h.$('[data-pref-save]'),null);
    await h.signed(0); await h.open();
    h.set('activity-cafe','like');h.set('activity-hiking','avoid');
    h.click('[data-pref-save]');h.set('activity-cafe','any');h.set('activity-hiking','any');
    h.click('[data-pref-load]');assert.match(h.$('[data-activity-hint]').textContent,/카페/);
    assert.equal(h.$('[name="activity-hiking"]').value,'avoid');
    await h.signed(1);await h.open();h.click('[data-pref-load]');
    assert.match(h.$('[data-pref-status]').textContent,/없어요/);
    await h.signed(0);await h.open();h.click('[data-pref-clear]');
    assert.match(h.$('[data-pref-status]').textContent,/삭제/);h.assertNoErrors();
  } finally {h.close();}
});

test('member plans save only in their selected room, while archived-room deep links cannot write', async () => {
  const h = await harness();
  try {
    await h.signed(0); await h.open(); await h.generate({days:'1'});
    h.click('[data-date-action="save"]'); await waitFor(() => /저장했어요/.test(h.$('#dooriDateSaved')?.textContent || ''), 'member save');
    const writes = h.requests.filter(request => request.action === 'sync');
    assert.equal(writes.length, 1); assert.equal(writes[0].payload.pair_id, rooms[0].id);
    assert.ok(h.records.get(rooms[0].id).some(record => record.kind === 'events'));
    assert.ok(!h.records.get(rooms[1].id).some(record => record.kind === 'events'));
    assert.equal(h.w.localStorage.getItem('doori-v1'), null, 'member plans never enter the guest notebook');
    await h.run('dooriOpenSpace(' + JSON.stringify(rooms[2].id) + ')');
    assert.equal(h.$('[data-action="datePlanner"]'), null, 'archive hides its create entry');
    h.run('setPage("date")'); await h.generate({days:'1'});
    h.click('[data-date-action="save"]'); await flush();
    assert.equal(h.requests.filter(request => request.action === 'sync').length, 1);
    assert.ok(!h.records.get(rooms[2].id).some(record => record.kind === 'events'));
    h.assertNoErrors();
  } finally {h.close();}
});

test('a manually pinned booked stay applies the entered check-in and check-out planning times', async () => {
  const h = await harness();
  try {
    await h.open(); await h.generate({endTime:'22:00'});
    h.click('[data-date-action="manual-stay"]'); await waitFor(() => h.pickers.length > 0, 'stay map');
    const form = h.$('#dooriDateStayForm');
    h.set('name','예약한 숙소 <안전한 글자>','input','#dooriDateStayForm');
    h.set('address','서울 중구','input','#dooriDateStayForm');
    h.set('checkin','20:30','change','#dooriDateStayForm'); h.set('checkout','15:00','change','#dooriDateStayForm');
    h.pickers.at(-1).settings.onChange({lat:37.5665,lng:126.978});
    const previousMounts = h.mounted.length;
    form.dispatchEvent(new h.w.Event('submit', {bubbles:true,cancelable:true}));
    await waitFor(() => h.mounted.length > previousMounts && !h.$('.dc-create').disabled, 'stay plan generated');
    const days = h.mounted.at(-1).settings.days, stay = days[0].stops.find(stop => stop.kind === 'stay');
    assert(stay, 'first day includes the selected stay'); assert.ok(stay.time >= '20:30', 'the entered check-in time is respected');
    assert.ok(days[1].stops.every(stop => stop.time >= '15:00'), 'the entered check-out time is respected');
    assert.equal(h.$('.dc-place-name 안전한'), null); assert.ok(h.pickers.at(-1).destroyed);
    h.assertNoErrors();
  } finally {h.close();}
});

test('changing one lodging card from the list or manual picker never regenerates courses or changes another night', async () => {
  const h = await harness();
  try {
    await h.open(); await h.generate({days:'3',endTime:'23:00'});
    const stays = h.w.dooriDateModel.normalizeData({}, {}, dataFiles.get('/features/doori/stays.json'));
    const anchor = stays.find(stay => stay.region === '서울' && h.w.dooriDateModel.hasCoordinates(stay)); assert(anchor);
    h.click('#dooriDateStayField [data-date-action="manual-stay"]');
    await waitFor(() => h.pickers.length > 0, 'initial booked-stay picker');
    h.set('name','처음 지정한 숙소','input','#dooriDateStayForm');
    h.set('address',anchor.address || '서울','input','#dooriDateStayForm');
    h.set('checkin','22:00','change','#dooriDateStayForm'); h.set('checkout','11:00','change','#dooriDateStayForm');
    h.pickers.at(-1).settings.onChange({lat:anchor.lat,lng:anchor.lng});
    const initialMounts = h.mounted.length;
    h.$('#dooriDateStayForm').dispatchEvent(new h.w.Event('submit', {bubbles:true,cancelable:true}));
    await waitFor(() => h.mounted.length > initialMounts && !h.$('.dc-create').disabled, 'initial three-day lodging plan');
    h.click('[data-date-action="course"][data-index="1"]'); h.click('[data-date-action="day"][data-index="1"]'); await flush();
    const index = h.mounted.at(-1).settings.days[1].stops.findIndex(stop => stop.kind === 'stay'); assert.ok(index >= 0);
    const before = captureSwapView(h);
    h.click('#dc-stop-1-' + index + ' [data-date-action="replace-stop"]');
    await waitFor(() => h.$('[data-stay-choice]'), 'lodging alternatives');
    h.click('[data-stay-choice="0"]'); await flush(); await flush();
    assertOnlyCardChanged(h, before, index);

    const secondBefore = captureSwapView(h), pickerCount = h.pickers.length;
    h.click('#dc-stop-1-' + index + ' [data-date-action="replace-stop"]');
    await waitFor(() => h.$('[data-date-sheet="stays"] [data-date-action="manual-stay"]'), 'lodging swap sheet');
    h.click('[data-date-sheet="stays"] [data-date-action="manual-stay"]');
    await waitFor(() => h.pickers.length > pickerCount, 'one-night manual picker');
    h.set('name','둘째 밤만 바꾼 숙소','input','#dooriDateStayForm');
    h.set('checkin','22:00','change','#dooriDateStayForm');
    h.pickers.at(-1).settings.onChange({lat:anchor.lat,lng:anchor.lng});
    h.$('#dooriDateStayForm').dispatchEvent(new h.w.Event('submit', {bubbles:true,cancelable:true}));
    await flush(); await flush();
    assertOnlyCardChanged(h, secondBefore, index);
    h.assertNoErrors();
  } finally {h.close();}
});

const guideFixture={places:[
  {id:'qa-cafe',name:'직접 고른 카페 QA',category:'cafe',region:'서울',city:'종로구',address:'서울 종로구 선정길 10',lat:37.57,lng:126.98,
    status:'active',sourceUrl:'https://example.com/cafe',sourceCheckedAt:'2026-12-03',suggestedStayMinutes:60,bookingNote:'자리와 운영시간은 방문 전 확인'},
  {id:'qa-unique',name:'직접 고른 체험 QA',category:'unique',region:'서울',city:'종로구',address:'서울 종로구 선정길 12',lat:37.571,lng:126.981,
    status:'active',sourceUrl:'https://example.com/experience',sourceCheckedAt:'2026-12-03',suggestedStayMinutes:60,bookingNote:'사전 예약 필수 · 예약처에서 가능 여부 확인'},
  {id:'qa-unmapped',name:'위치 미확인 QA',category:'unique',region:'서울',city:'종로구',address:'서울 종로구',lat:null,lng:null,
    status:'active',sourceUrl:'https://example.com/unmapped',sourceCheckedAt:'2026-12-03'}
]};
const guideOverrides={'/features/date-guide/places.json':guideFixture};

for(const [id,name] of [['qa-cafe','직접 고른 카페 QA'],['qa-unique','직접 고른 체험 QA']]) test(id+' public entry includes the selected place in each variant and saves its booking guidance',async()=>{
  const h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateSpot='+id,dataOverrides:guideOverrides});
  try {
    await waitFor(()=>h.$('#dooriDateGuideSelection')?.textContent.includes(name),'public selection loaded');
    assert.equal(h.w.document.querySelectorAll('#page a[href^="/date/"]').length,1);
    assert.equal(h.$('#page a[href^="/date/"]').textContent,'데이트코스');
    await h.generate({days:'1'});
    const previews=h.w.document.querySelectorAll('.dc-comparison [role="tab"]');
    assert.ok(previews.length>0);
    for(let i=0;i<previews.length;i++) {
      h.click('[data-date-action="course"][data-index="'+i+'"]');await flush();
      const stops=h.mounted.at(-1).settings.days[0].stops;
      assert.equal(stops.filter(stop=>stop.name===name).length,1);
      assert.match(h.$('.dc-timeline').textContent,/예약 안내/);
    }
    h.click('[data-date-action="save"]');await waitFor(()=>/저장했어요/.test(h.$('#dooriDateSaved')?.textContent||''),'selected place save');
    assert.ok(h.events().some(event=>event.title.includes(name)&&event.memo.includes('예약 안내')));
    h.assertNoErrors();
  } finally {h.close();}
});

test('a stop shows only its own credited photo and its public detail remains available when the image fails',async()=>{
  const source=guideFixture.places[0],dataset=discoveryFixture(),photo={url:'https://example.com/qa-original.jpg',thumbnailUrl:'https://example.com/qa-small.jpg',
    alt:'실제 장소 QA',credit:'사진가 QA',license:'공공누리 제1유형',title:'촬영 원제목',sourceUrl:'https://example.com/qa-source',
    licenseUrl:'https://www.kogl.or.kr/info/licenseType1.do',sourceCheckedAt:'2026-12-04'};
  dataset['/features/date-guide/places.json']={places:[{...source,photos:[{...photo,credit:''},photo,{...photo,url:'https://example.com/qa-extra.jpg'}]}]};
  const h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateSpot=qa-cafe',dataOverrides:dataset});
  try{
    await waitFor(()=>h.$('#dooriDateGuideSelection')?.textContent.includes(source.name),'selected place');
    await h.generate({days:'1',theme:'cafe'});
    const card=Array.from(h.w.document.querySelectorAll('.dc-stop')).find(node=>node.querySelector('.dc-place-name')?.textContent===source.name);
    const img=card.querySelector('.dc-place-photo img'),figure=img.closest('figure'),detail=card.querySelector('a[href^="/date/"]');
    assert.equal(h.w.document.querySelectorAll('.dc-place-photo').length,1);
    assert.equal(img.src,photo.thumbnailUrl);assert.equal(img.alt,photo.alt);assert.equal(img.parentElement.href,photo.url);
    assert.equal(figure.querySelector('figcaption a').href,photo.sourceUrl);assert.equal(figure.querySelectorAll('figcaption a')[1].href,photo.licenseUrl);
    assert.ok(figure.textContent.includes(photo.credit));assert.ok(figure.textContent.includes(photo.title));
    assert.equal(new URL(detail.href).searchParams.get('spot'),source.id);
    img.dispatchEvent(new h.w.Event('error'));assert.equal(img.src,photo.url);
    img.dispatchEvent(new h.w.Event('error'));assert.equal(figure.hidden,true);assert.ok(detail.isConnected);
    h.click('[data-date-action="save"]');await waitFor(()=>/저장했어요/.test(h.$('#dooriDateSaved')?.textContent||''),'saved itinerary');
    assert.ok(!JSON.stringify(h.events()).includes(photo.url));
    h.assertNoErrors();
  }finally{h.close();}
});

test('a public walking-place ID is included without treating it as a festival',async()=>{
  const walk=dataFiles.get('/features/doori/walks.json').walks[0];
  const h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateSpot='+encodeURIComponent(walk.id),dataOverrides:guideOverrides});
  try {
    await waitFor(()=>h.$('#dooriDateGuideSelection')?.textContent.includes(walk.name),'walk selection loaded');
    await h.generate({days:'1',transport:'walk'});
    assert.ok(h.mounted.at(-1).settings.days[0].stops.some(stop=>stop.sourceId===walk.id&&stop.kind==='walk'));
    h.assertNoErrors();
  } finally {h.close();}
});

test('replacing the originally selected public place releases only that selection and keeps the other cards fixed',async()=>{
  const extra={...guideFixture.places[0],id:'qa-alternative',name:'바꾼 카페 QA',address:'서울 종로구 다른길 20',lat:37.57001};
  const h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateSpot=qa-cafe',
    dataOverrides:{...guideOverrides,'/features/date-guide/places.json':{places:[...guideFixture.places,extra]}}});
  try {
    await waitFor(()=>h.$('#dooriDateGuideSelection')?.textContent.includes('직접 고른 카페 QA'),'selection loaded');
    await h.generate({days:'1'});
    const before=captureSwapView(h),index=before.days[0].stops.findIndex(stop=>stop.publicId==='qa-cafe');
    assert.ok(index>=0);h.click('#dc-stop-0-'+index+' [data-date-action="replace-stop"]');await flush();
    assertOnlyCardChanged(h,before,index);
    assert.equal(h.$('#dooriDateGuideSelection'),null);
    assert.equal(new URL(h.w.location.href).searchParams.has('dateSpot'),false);
    h.assertNoErrors();
  } finally {h.close();}
});

test('an unknown or unmapped public place is rejected until the visitor clears that selection',async()=>{
  for(const id of ['not-a-real-place','qa-unmapped']) {
    const h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateSpot='+id,dataOverrides:guideOverrides});
    try {
      await waitFor(()=>h.$('#dooriDateGuideSelection [role="alert"]'),'invalid selection explanation');
      h.set('startTime','12:00');
      h.$('#dooriDateForm').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
      await waitFor(()=>!h.$('.dc-create').disabled,'invalid generation completed');
      assert.equal(h.$('#dooriDateResults'),null);assert.match(h.$('#dooriDateStatus').textContent,/선택한 장소/);
      h.click('[data-date-action="clear-guide"]');
      assert.equal(new URL(h.w.location.href).searchParams.has('dateSpot'),false);
      await h.generate({days:'1'});assert.ok(h.$('#dooriDateResults'));
      h.assertNoErrors();
    } finally {h.close();}
  }
});

test('a drive link uses its first point and car mode without injecting its other route points',async()=>{
  const first={name:'드라이브 첫 출발지 QA',address:'서울 종로구',lat:37.57,lng:126.98,sourceUrl:'https://example.com/start'};
  const drive={id:'qa-drive',name:'드라이브 QA',region:'서울',city:'다른 행정구역',status:'active',category:'drive',
    route:[first,{name:'자동으로 넣지 않을 도착지 QA',lat:35.16,lng:129.16,sourceUrl:'https://example.com/end'}]};
  const h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateDrive=qa-drive',
    dataOverrides:{...guideOverrides,'/features/date-guide/drives.json':{drives:[drive]}}});
  try {
    await waitFor(()=>h.$('#dooriDateGuideSelection')?.textContent.includes(drive.name),'drive selection loaded');
    assert.equal(h.$('#dooriDateForm').elements.transport.value,'car');
    assert.equal(h.$('#dooriDateForm').elements.city.value,'');
    assert.match(h.$('#dooriDateGuideSelection').textContent,/출발해 시간·거리에 맞는 장소를 새로 골라요/);
    await h.generate({days:'1'});
    assert.deepEqual(h.modelCreations.at(-1).origin,{name:first.name,address:first.address,lat:first.lat,lng:first.lng});
    const day=h.mounted.at(-1).settings.days[0];
    assert.equal(day.origin.name,first.name);
    assert.equal(day.stops.some(stop=>stop.name===drive.route[1].name),false);
    h.assertNoErrors();
  } finally {h.close();}
});

test('late public-place generation cannot populate or save into a different account space',async()=>{
  const gate=deferred(),h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateSpot=qa-unique',dataOverrides:guideOverrides,dataGate:gate});
  try {
    await h.signed(0);await h.open();h.set('date','2026-12-05');h.set('startTime','12:00');
    h.$('#dooriDateForm').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
    await h.run('dooriOpenSpace('+JSON.stringify(rooms[1].id)+')');
    gate.resolve();await flush();await flush();
    assert.equal(h.run('remote.pair.id'),rooms[1].id);
    assert.equal(h.$('#dooriDateResults'),null);assert.equal(h.events().length,0);
    assert.equal(h.requests.filter(request=>request.action==='sync').length,0);
    h.assertNoErrors();
  } finally {gate.resolve();h.close();}
});

const outingPaths=['/games/certified-restaurants/planner-catalog.json','/games/festival-schedule/events.json','/features/doori/walks.json','/features/date-guide/places.json','/features/date-guide/drives.json','/features/date-guide/exclusions.json'];
function discoveryFixture() {
  const point={region:'서울',city:'종로구',address:'서울 종로구 테스트길 1',lat:37.571,lng:126.981,status:'active',sourceUrl:'https://example.com/qa'};
  return {
    '/games/certified-restaurants/planner-catalog.json':{restaurants:[1,2].map(index=>({...point,id:'qa-meal-'+index,name:'식사 QA '+index,district:'종로구',category:'한식'}))},
    '/games/festival-schedule/events.json':{events:[]},'/features/doori/stays.json':{stays:[]},
    '/features/doori/walks.json':{walks:[{...point,id:'qa-walk',name:'산책 QA',suggestedStayMinutes:45}]},
    '/features/doori/transit-stations.json':{stations:[]},
    '/features/date-guide/places.json':{places:[...plain(guideFixture.places.slice(0,2)),
      ...[1,2].map(index=>({...point,id:'qa-cafe-alt-'+index,name:'새 카페 QA '+index,category:'cafe',suggestedStayMinutes:60}))]},
    '/features/date-guide/drives.json':{drives:[{...point,id:'qa-drive-general',name:'풍경 드라이브 QA',category:'drive',
      routeNote:'방문지 순서이며 실제 도로 형상이 아니에요.',
      route:[1,2].map(index=>({...point,name:'전망대 QA '+index,address:'서울 종로구 전망길 '+index,lat:37.572+index*.00001}))}]},
    '/features/date-guide/exclusions.json':{version:1,exclusions:[]}
  };
}

test('meeting time is required before weather or ranking, and the generated advice survives draft edits',async()=>{
  const requests=[],rankings=[];
  const h=await harness({dataOverrides:discoveryFixture(),forecast:async args=>{
    requests.push(plain(args));
    return {days:[{date:args.date,condition:'fair',locationLabel:'서울 종로구',summary:'맑음 · 18°C',
      sourceName:'기상청 날씨누리',sourceUrl:'https://www.weather.go.kr/',issuedAt:'2026-12-05T00:00:00Z',alerts:[],alertStatus:'unknown'}]};
  },ranker:async args=>{rankings.push(plain(args));return {scores:{cafe:.9}};}});
  try{
    await h.open();
    const start=h.$('[name="startTime"]');assert.equal(start.value,'');
    h.$('#dooriDateForm').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));await flush();
    assert.equal(h.w.document.activeElement,start);assert.equal(requests.length,0);assert.equal(rankings.length,0);
    h.set('activity-cafe','like');h.set('activity-hiking','like');h.set('activity-hiking','avoid');
    assert.match(h.$('#dooriDateActivitySummary').textContent,/좋아요 1 · 피하고 싶어요 1/);
    await h.generate({days:'1',transport:'walk',startTime:'13:30',theme:'cafe',pace:'slow',range:'short'});
    assert.deepEqual(h.modelCreations.at(-1).likes,['cafe']);assert.deepEqual(h.modelCreations.at(-1).avoids,['hiking']);
    assert.equal(h.$('[name="activity-hiking"]').value,'avoid');assert.equal(h.$('[name="activity-cafe"]').value,'like');
    assert.equal(requests.length,1);assert.equal(requests[0].startTime,'13:30');
    assert.equal(rankings.length,1);assert.equal(rankings[0].theme,'cafe');
    assert.deepEqual(Object.keys(rankings[0]).sort(),['availableThemes','budget','conditions','endTime','likedActivities','pace','startTime','theme','transport']);
    assert.deepEqual(rankings[0].likedActivities,['cafe']);
    assert.equal(h.modelCreations.at(-1).themeScores.cafe,.9);assert.equal(h.modelCreations.at(-1).range,'short');
    const result=h.$('.dc-course-advice');assert.match(result.textContent,/13:30/);assert.match(result.textContent,/맑음 · 18°C/);
    assert.match(result.textContent,/드레스코드/);assert.match(result.textContent,/직선 합계 약/);assert.equal(result.querySelector('.dc-forecast a').href,'https://www.weather.go.kr/');
    assert.match(h.$('.dc-course-tabs [aria-selected="true"]').textContent,/카페/);
    h.set('startTime','15:00');assert.match(result.textContent,/13:30/);assert.ok(h.$('.dc-outdated'));
    await h.generate({days:'1',theme:'luxury'});
    assert.match(h.$('#dooriDateThemeNote').textContent,/럭셔리/);
    h.assertNoErrors();
  }finally{h.close();}
});

test('a long public transport trip can start and finish at a chosen arrival hub',async()=>{
  const data=discoveryFixture(),h=await harness({dataOverrides:data});
  try{
    await h.open();assert.equal(h.$('[name="arrivalHubId"]'),null);
    h.set('range','long');
    const [hub]=h.w.dooriDateModel.arrivalHubs('서울','','walk','long');
    assert.ok(hub?.id);assert.ok(h.$('[name="arrivalHubId"] option[value="'+hub.id+'"]'));
    h.set('transport','car');assert.equal(h.$('[name="arrivalHubId"]'),null);
    h.set('transport','traffic');h.set('arrivalHubId',hub.id);
    for(const catalog of Object.values(data)){
      const records=catalog.restaurants||catalog.places||catalog.walks||[];
      records.forEach((place,i)=>Object.assign(place,{region:hub.region,city:hub.city,district:hub.city,address:hub.region+' '+hub.city+' 여행길 '+i,lat:hub.lat+.0002*(i+1),lng:hub.lng+.0001*i}));
    }
    await h.generate({days:'1',transport:'traffic',range:'long',arrivalHubId:hub.id});
    assert.equal(h.modelCreations.at(-1).arrivalHubId,hub.id);
    const advice=h.$('.dc-course-advice');
    assert.match(advice.textContent,/돌아오는 길/);assert.match(advice.textContent,/귀환 길찾기/);
    assert.ok(advice.textContent.includes(hub.name));assert.equal(h.$('[name="arrivalHubId"]').value,hub.id);
    h.set('range','short');assert.equal(h.$('[name="arrivalHubId"]'),null);assert.ok(h.$('.dc-outdated'));
    h.assertNoErrors();
  }finally{h.close();}
});

test('a late weather response after a form edit cannot rank or replace the itinerary',async()=>{
  const entered=deferred(),gate=deferred(),rankings=[];let requestSignal;
  const h=await harness({dataOverrides:discoveryFixture(),forecast:async(_,context)=>{
    requestSignal=context.signal;entered.resolve();await gate.promise;return {days:[]};
  },ranker:async a=>{rankings.push(a);return null;}});
  try{
    await h.open();h.set('startTime','14:00');
    h.$('#dooriDateForm').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));await entered.promise;
    h.set('startTime','15:30');assert.equal(requestSignal.aborted,true);
    gate.resolve();await flush();assert.equal(rankings.length,0);assert.equal(h.modelCreations.length,0);
    assert.equal(h.$('#dooriDateResults'),null);assert.equal(h.$('.dc-create').disabled,false);
  }finally{gate.resolve();h.close();}
});

test('verified route weather is applied only to the current meeting request',async()=>{
  const entered=deferred(),gate=deferred();let routeSignal,hold=false;
  const h=await harness({dataOverrides:discoveryFixture(),verifyAreas:async(courses,settings,{signal})=>{
    assert.ok(courses.some(course=>course.days.some(day=>day.stops.length)));
    assert.equal(settings.startTime,'12:00');
    if(hold){routeSignal=signal;entered.resolve();await gate.promise;}
    return {areas:{'60,127':[{date:settings.date,condition:'cold',outdoorRisk:'caution',summary:'쌀쌀함',sourceUrl:'https://www.weather.go.kr/'}]},uncheckedKeys:[]};
  }});
  try{
    await h.open();await h.generate({days:'1',transport:'walk',range:'long'});
    assert.ok(h.modelCreations.at(-1).areaForecasts['60,127']);
    assert.match(h.$('#dooriDateTransportHint').textContent,/가까운 방문지/);
    const count=h.modelCreations.length;hold=true;
    h.$('#dooriDateForm').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));await entered.promise;
    h.set('range','short');assert.equal(routeSignal.aborted,true);
    gate.resolve();await flush();assert.equal(h.modelCreations.length,count+1);assert.ok(h.$('.dc-outdated'));
    h.assertNoErrors();
  }finally{gate.resolve();h.close();}
});

test('newly published meal, event and date cafe appear when making a course from an already open form', async () => {
  const data=discoveryFixture();
  const foodPath=outingPaths[0], eventPath=outingPaths[1], cafePath='/features/date-guide/places.json';
  const meal=data[foodPath].restaurants[0], cafe=data[cafePath].places[0];
  data[cafePath].places=[]; data['/features/doori/walks.json'].walks=[]; data['/features/date-guide/drives.json'].drives=[];
  const h=await harness({dataOverrides:data});
  try {
    await h.open();
    const saved=h.events();
    for (const edition of ['first','updated']) {
      data[foodPath].restaurants=[{...meal,id:'meal-'+edition,name:'식사 '+edition}];
      data[eventPath].events=[{...meal,id:'event-'+edition,title:'행사 '+edition,name:'행사 '+edition,
        start:'2026-12-05',end:'2026-12-05',address:'서울 종로구 행사길 2'}];
      data[cafePath].places=[{...cafe,category:'cafe',id:'cafe-'+edition,name:'카페 '+edition,address:'서울 종로구 카페길 3'}];
      await h.generate({days:'1',transport:'walk',theme:'festival'});
      const stops=h.mounted.at(-1).settings.days[0].stops;
      for(const kind of ['meal','event','cafe']) assert.ok(stops.some(stop=>stop.sourceId===kind+'-'+edition),kind+' '+edition);
      assert.deepEqual(h.events(),saved);
    }
    h.assertNoErrors();
  } finally {h.close();}
});

test('changing region during a member lookup discards the earlier request and enables another generation', async () => {
  const gate=deferred(), started=deferred(), regions=[];
  const h=await harness({dataOverrides:discoveryFixture(),memberReader:async ({region})=>{
    regions.push(region);
    if (regions.length === 1) { started.resolve(); await gate.promise; }
    return [];
  }});
  try {
    await h.signed(0); await h.open(); h.set('startTime','12:00');
    h.$('#dooriDateForm').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
    await started.promise;
    h.set('region','부산'); gate.resolve(); await flush();
    assert.equal(h.modelCreations.length,0); assert.equal(h.$('.dc-create').disabled,false);
    await h.generate({region:'부산',days:'1',transport:'walk'});
    assert.deepEqual(regions,['서울','부산']); assert.equal(h.modelCreations.at(-1).region,'부산');
    h.assertNoErrors();
  } finally {gate.resolve();h.close();}
});

test('member restaurant candidates refresh and are discarded when the signed-in room changes', async () => {
  const data=discoveryFixture(), template=data[outingPaths[0]].restaurants[0];
  data[outingPaths[0]].restaurants=[];
  let reads=0;
  const h=await harness({dataOverrides:data,memberReader:async ({context,isCurrent,region})=>{
    assert.equal(isCurrent(context),true); assert.equal(region,'서울'); reads++;
    return context.pairId===rooms[0].id ? [{...template,id:'member-'+reads,name:'회원 맛집 '+reads}] : [];
  }});
  try {
    await h.signed(0);await h.open();
    for (const expected of [1,2]) {
      await h.generate({days:'1',transport:'walk'});
      const stops=h.mounted.at(-1).settings.days[0].stops;
      assert.ok(stops.some(place=>place.sourceCollection==='member-restaurants'&&place.sourceId==='member-'+expected));
    }
    await h.run('dooriOpenSpace('+JSON.stringify(rooms[1].id)+')'); await h.open();
    await h.generate({days:'1',transport:'walk'});
    assert.equal(h.mounted.at(-1).settings.days[0].stops.some(place=>place.sourceCollection==='member-restaurants'),false);
    assert.equal(reads,3);h.assertNoErrors();
  } finally {h.close();}
});

test('same-condition reroll recommends at least one new stop',async()=>{
  const h=await harness({dataOverrides:discoveryFixture()});
  try {
    await h.open();
    const form={days:'1',transport:'walk',theme:'auto'};
    await h.generate(form);
    const firstDay=h.mounted.at(-1).settings.days[0];
    const card=h.$('.dc-comparison [aria-selected="true"]');
    assert.ok(card.querySelector('strong').textContent.includes(firstDay.stops[0].name));
    assert.match(card.textContent,/체류 .+ · 이동 약/);
    assert.equal(h.$('.dc-search-conditions').open,false);
    assert.ok(h.$('#dooriDateResults [data-date-action="new-course"]'));
    const before=new Set(firstDay.stops.map(stop=>stop.id));
    await h.generate(form);
    const after=h.mounted.at(-1).settings.days[0].stops;
    const exhausted=h.$('#dooriDateStatus').textContent.includes('새로 추천할 코스를 찾지 못했어요');
    assert.ok(after.some(stop=>!before.has(stop.id))||exhausted);
    if (exhausted) assert.deepEqual(Array.from(after,stop=>stop.id),[...before]);
    h.assertNoErrors();
  } finally {h.close();}
});

test('a sparse course offers a one-click wider search',async()=>{
  const h=await harness({dataOverrides:discoveryFixture()});
  try {
    await h.open();
    const form={days:'1',transport:'walk',theme:'auto',city:'종로구'};
    for (let i=0;i<6&&!h.$('[data-date-action="wider-course"]');i++) await h.generate(form);
    assert.match(h.$('[data-date-action="wider-course"]').textContent,/서울 전체/);
    assert.ok(h.$('[data-date-action="other-theme"][data-theme]')||h.$('[data-date-action="adjust-date"]'));
    const count=h.modelCreations.length;
    h.click('[data-date-action="wider-course"]');
    await waitFor(()=>h.modelCreations.length>count,'wider course generation');
    assert.equal(h.modelCreations.at(-1).city,'');
    assert.equal(h.modelCreations.at(-1).transport,'walk');
  } finally {h.close();}
});

test('ordinary generation and reroll use refreshed date places, respect exclusions and preserve saved records',async()=>{
  const overrides=discoveryFixture();
  overrides['/features/date-guide/places.json'].places.find(place=>place.id==='qa-unique').tags=['도자기 공방'];
  const h=await harness({dataOverrides:overrides});
  try {
    await h.open();await h.generate({days:'1',transport:'walk',theme:'craft'});
    assert.ok(h.mounted.at(-1).settings.days[0].stops.some(stop=>stop.publicId==='qa-unique'));
    assert.ok(h.mounted.at(-1).settings.days[0].stops.some(stop=>stop.kind==='cafe'&&stop.sourceCollection==='date-guide'));
    h.click('[data-date-action="save"]');await flush();const saved=h.events();assert.ok(saved.length);
    overrides['/features/date-guide/places.json'].places.find(place=>place.id==='qa-unique').status='closed';
    overrides['/features/date-guide/places.json'].places.push({...plain(guideFixture.places[1]),id:'qa-new-experience',name:'새로 확인한 체험 QA',tags:['도자기 공방']});
    overrides['/features/date-guide/exclusions.json'].exclusions=[{id:'qa-cafe'}];
    await h.generate({days:'1',transport:'walk',theme:'craft'});
    const day=h.mounted.at(-1).settings.days[0];
    assert.ok(day.stops.some(stop=>stop.publicId==='qa-new-experience'));
    assert.equal(day.stops.some(stop=>['qa-cafe','qa-unique'].includes(stop.publicId)),false);
    assert.equal(h.modelCreations.at(-1).seed,1);assert.deepEqual(h.events(),saved,'regeneration does not modify saved dates');
    for(const pathname of dataFiles.keys())assert.equal(h.requests.filter(request=>request.pathname===pathname).length,outingPaths.includes(pathname)?3:1,pathname);
    const index=day.stops.findIndex(stop=>stop.kind==='cafe'),before=captureSwapView(h),requestCount=h.requests.length;
    h.click('[data-date-action="replace-stop"][data-index="'+index+'"]');await flush();
    assertOnlyCardChanged(h,before,index);assert.equal(h.requests.length,requestCount,'single-place replacement does not fetch catalogs again');
    assert.deepEqual(h.events(),saved);h.assertNoErrors();
  } finally {h.close();}
});

test('a general car course uses real drive points with original course context and one-place replacement',async()=>{
  const overrides=discoveryFixture(),drive=overrides['/features/date-guide/drives.json'].drives[0];
  drive.route.push({...drive.route[1],name:'대체 전망대 QA',address:'서울 종로구 전망길 3',lat:37.5721});
  const h=await harness({dataOverrides:overrides});
  try {
    await h.open();await h.generate({days:'1',transport:'car',range:'long',theme:'drive'});
    const day=h.mounted.at(-1).settings.days[0],index=day.stops.findIndex(stop=>stop.kind==='drive');assert.ok(index>=0);
    assert.ok(day.driveSegment.stops.length>=2);
    assert.ok(h.$('.dc-course-advice').textContent.includes(day.driveSegment.stops.join(' → ')));
    const info=h.$('#dc-stop-0-'+index);
    assert.match(info.textContent,/드라이브 방문지/);assert.ok(info.textContent.includes(drive.name));
    assert.ok(info.textContent.includes(drive.route.map(point=>point.name).join(' → ')));
    assert.match(info.textContent,/실제 도로 형상이 아니에요/);assert.match(info.textContent,/머무는 시간 45분 계획/);
    assert.equal(info.querySelector('.dc-drive-context a').href,drive.sourceUrl);assertRouteLinks(h,'car',day);
    const before=captureSwapView(h),requests=h.requests.length;
    h.click('[data-date-action="replace-stop"][data-index="'+index+'"]');await flush();
    assertOnlyCardChanged(h,before,index);assert.equal(h.requests.length,requests);
    const updated=h.mounted.at(-1).settings.days[0];
    if(updated.driveSegment)assert.ok(h.$('.dc-course-advice').textContent.includes(updated.driveSegment.stops.join(' → ')));
    else assert.equal(Array.from(h.$('.dc-course-advice').querySelectorAll('dt')).some(node=>node.textContent==='드라이브'),false);
    for(const transport of ['walk','traffic']) {
      await h.generate({days:'1',transport,range:'auto'});
      for(const tab of h.w.document.querySelectorAll('[data-date-action="course"]')){
        h.click('[data-date-action="course"][data-index="'+tab.dataset.index+'"]');await flush();
        assert.equal(h.mounted.at(-1).settings.days[0].stops.some(stop=>stop.kind==='drive'),false);
      }
    }
    h.assertNoErrors();
  } finally {h.close();}
});

test('missing or invalid exclusion manifests withhold date candidates and explain the reduced results',async()=>{
  for(const invalid of [false,true]) {
    const overrides=discoveryFixture();if(invalid)overrides['/features/date-guide/exclusions.json']={version:1,exclusions:[null]};
    const h=await harness({dataOverrides:overrides,failDataPaths:invalid?[]:['/features/date-guide/exclusions.json']});
    try {
      await h.open();await h.generate({days:'1',transport:'car'});
      assert.match(h.$('.dc-result-notes').textContent,/제외 목록을 확인하지 못해 새 데이트 장소는 이번 추천에서 뺐어요/);
      for(const tab of h.w.document.querySelectorAll('[data-date-action="course"]')) {
        h.click('[data-date-action="course"][data-index="'+tab.dataset.index+'"]');await flush();
        assert.ok(h.mounted.at(-1).settings.days[0].stops.every(stop=>stop.sourceCollection==='restaurants'));
      }
      h.assertNoErrors();
    } finally {h.close();}
  }
});

test('a newly excluded deep-linked place is rejected on reroll without replacing or saving the existing course',async()=>{
  const overrides=discoveryFixture(),h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateSpot=qa-unique',dataOverrides:overrides});
  try {
    await waitFor(()=>h.$('#dooriDateGuideSelection')?.textContent.includes('직접 고른 체험 QA'),'selected experience');
    await h.generate({days:'1',transport:'walk'});const before=plain(h.mounted.at(-1).settings.days),count=h.modelCreations.length,saved=h.events();
    overrides['/features/date-guide/exclusions.json'].exclusions=[{id:'qa-unique'}];
    h.$('#dooriDateForm').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
    await waitFor(()=>h.$('#dooriDateStatus')?.textContent.includes('선택한 장소를 찾지 못했어요'),'excluded selection message');
    assert.equal(h.modelCreations.length,count);assert.deepEqual(plain(h.mounted.at(-1).settings.days),before);
    assert.deepEqual(h.events(),saved);h.assertNoErrors();
  } finally {h.close();}
});

test('course creation checks every outing source and refreshes supporting logistics after thirty minutes',async()=>{
  const h=await harness({dataOverrides:discoveryFixture()});
  try {
    await h.open();await waitFor(()=>h.$('[name="city"] option[value="종로구"]'),'initial catalog ready');
    const start=h.w.Date.now();h.w.Date.now=()=>start+6*60*1000;
    await h.generate({days:'1',transport:'car'});
    for(const pathname of dataFiles.keys())assert.equal(h.requests.filter(request=>request.pathname===pathname).length,outingPaths.includes(pathname)?2:1,pathname);
    h.w.Date.now=()=>start+31*60*1000;await h.generate({days:'1',transport:'car'});
    for(const pathname of dataFiles.keys())assert.equal(h.requests.filter(request=>request.pathname===pathname).length,outingPaths.includes(pathname)?3:2,pathname);
    h.assertNoErrors();
  } finally {h.close();}
});

test('a missing or excluded deep link applies its region and required place when a refreshed catalog first makes it available',async()=>{
  for(const initialState of ['missing','excluded']) {
    const overrides=discoveryFixture(),target={...plain(guideFixture.places[1]),id:'qa-recovered',name:'다시 확인된 부산 체험 QA',
      region:'부산',city:'해운대구',address:'부산 해운대구 체험길 1',lat:35.16,lng:129.16};
    overrides['/games/certified-restaurants/planner-catalog.json'].restaurants.push({...target,id:'qa-busan-meal',name:'부산 식사 QA',district:'해운대구',category:'한식'});
    if(initialState==='excluded') {
      overrides['/features/date-guide/places.json'].places.push(target);
      overrides['/features/date-guide/exclusions.json'].exclusions=[{id:target.id}];
    }
    const h=await harness({url:'https://ojjuda.kr/doori/?view=date&dateSpot='+target.id,dataOverrides:overrides});
    try {
      await waitFor(()=>h.$('#dooriDateGuideSelection')?.textContent.includes('선택한 장소를 찾지 못했어요'),'initial unavailable choice');
      assert.equal(h.$('#dooriDateForm').elements.region.value,'서울');
      if(initialState==='missing')overrides['/features/date-guide/places.json'].places.push(target);
      overrides['/features/date-guide/exclusions.json'].exclusions=[];
      const time=h.w.Date.now();h.w.Date.now=()=>time+6*60*1000;
      await h.generate({days:'1',transport:'walk'});
      assert.equal(h.modelCreations.at(-1).region,'부산');assert.equal(h.modelCreations.at(-1).requiredPlaceId,'unique:guide:'+target.id);
      assert.equal(h.$('#dooriDateForm').elements.region.value,'부산');
      for(const tab of h.w.document.querySelectorAll('[data-date-action="course"]')) {
        h.click('[data-date-action="course"][data-index="'+tab.dataset.index+'"]');await flush();
        assert.ok(h.mounted.at(-1).settings.days[0].stops.some(stop=>stop.publicId===target.id));
      }
      h.assertNoErrors();
    } finally {h.close();}
  }
});

(async () => {
  const certified = '/games/certified-restaurants/planner-catalog.json';
  const stagedCatalog = path.join(root, certified.slice(1));
  const restaurants = fs.existsSync(stagedCatalog) ? JSON.parse(fs.readFileSync(stagedCatalog, 'utf8')) :
    await require('../../scripts/build-certified-restaurant-catalog.cjs').buildPlannerCatalog();
  dataFiles.set(certified, restaurants);
  let failures = 0;
  for (const {name, run} of cases) {
    try { await run(); console.log('PASS ' + name); }
    catch (error) { failures++; console.error('FAIL ' + name); console.error(error); }
  }
  console.log(`${cases.length - failures}/${cases.length} date planner integration checks passed`);
  process.exitCode = failures ? 1 : 0;
})();
