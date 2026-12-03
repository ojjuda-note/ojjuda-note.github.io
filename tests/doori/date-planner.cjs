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
const dataFiles = new Map(['/games/certified-restaurants/restaurants.json', '/games/festival-schedule/events.json', '/features/doori/stays.json']
  .map(file => [file, JSON.parse(fs.readFileSync(path.join(root, file.slice(1)), 'utf8'))]));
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
  assert.fail('Timed out: ' + label);
}

async function harness(options = {}) {
  const errors = [], requests = [], mounted = [], pickers = [], blobs = [], downloads = [], modelCreations = [], scrollCalls = [];
  const records = new Map(rooms.map(room => [room.id, [
    {kind:'settings', id:'settings', rev:1, data:{start:'2026-12-01', motto:'이 공간만의 기록'}},
    {kind:'goal', id:'goal', rev:1, data:{title:'우리 목표', target:100000, saved:0}}
  ]]));
  const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''), {
    url:'https://ojjuda.kr/doori/', runScripts:'outside-only', pretendToBeVisual:true, virtualConsole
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
    requests.push({pathname, ...payload});
    if (dataFiles.has(pathname)) {
      if (options.dataGate) await options.dataGate.promise;
      return response(dataFiles.get(pathname));
    }
    if (pathname.endsWith('/design-v4.txt')) return {ok:false};
    if (pathname.endsWith('/doori_spaces_ready')) return response(1);
    if (pathname.endsWith('/doori_cycle') && payload.action === 'state') return response({
      pair_id:payload.payload.pair_id,
      mine:{settings:null,periods:[],intimacy:[],sharing:{periods:false,intimacy:false,rev:0}},
      partner:{...rooms.find(room => room.id === payload.payload.pair_id).partner,settings:null,periods:[],intimacy:[],sharing:{periods:false,intimacy:false}}
    });
    if (pathname.endsWith('/doori_spaces')) {
      if (['state','status'].includes(payload.action)) return response(snapshot(payload.payload?.pair_id));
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
    .map(match => new URL(match[1], w.location.href).pathname).filter(file => file.startsWith('/features/doori/'));
  for (const file of ['date-model.js','date-map.js','date-storage.js','date-planner.js']) assert(scripts.some(value => value.endsWith('/' + file)));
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
  async function open() { click('[data-action="datePlanner"]'); await waitFor(() => $('#dooriDateForm'), 'planner open'); }
  async function generate(values = {}) {
    for (const [name, value] of Object.entries({date:'2026-12-05',days:'2',transport:'car',...values})) set(name, value);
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
    }
    assert.deepEqual(updated, before.days[i], 'other days keep every place, time and field except the linked departure and first travel leg');
  }
}

const cases = [];
function test(name, run) { cases.push({name, run}); }
test('single-place replacement keeps other card nodes, times, order, selected course/day, form, map and scroll intact', async () => {
  const h = await harness();
  try {
    await h.open(); await h.generate();
    assert.equal(h.$('#heading').textContent, '오늘 뭐 할까?');
    assert.equal(h.w.document.querySelectorAll('[data-date-action="course"]').length, 3);
    assert.equal(h.w.document.querySelectorAll('[data-date-action="day"]').length, 2);
    assert.ok(h.$('.dc-timeline .dc-stop'));
    h.click('[data-date-action="course"][data-index="1"]');
    h.click('[data-date-action="day"][data-index="1"]'); await flush();
    assert.match(h.$('.dc-timeline-heading').textContent, /2026-12-06/);
    assert.equal(h.mounted.at(-1).settings.activeDay, 1);
    const before = captureSwapView(h);
    h.click('[data-date-action="replace-stop"][data-index="0"]'); await flush();
    assertOnlyCardChanged(h, before, 0);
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
    assert.ok(persisted.events.slice(before).every(event => event.category === '계획' && event.memo.startsWith('둘이 코스: ')));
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
    await h.signed(0); await h.open(); h.set('date','2026-12-05');
    h.$('#dooriDateForm').dispatchEvent(new h.w.Event('submit', {bubbles:true,cancelable:true}));
    await waitFor(() => h.requests.some(request => request.pathname.endsWith('/restaurants.json')), 'data load begins');
    await h.run('dooriOpenSpace(' + JSON.stringify(rooms[1].id) + ')'); gate.resolve(); await flush(); await flush();
    assert.equal(h.run('remote.pair.id'), rooms[1].id); assert.equal(h.$('#dooriDateResults'), null);
    assert.equal(h.events().length, 0); await h.open(); await flush();
    assert.equal(h.$('#dooriDateResults'), null, 'the new room begins with an empty plan');
    assert.equal(h.requests.filter(request => request.action === 'sync').length, 0);
    h.assertNoErrors();
  } finally {gate.resolve();h.close();}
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

(async () => {
  let failures = 0;
  for (const {name, run} of cases) {
    try { await run(); console.log('PASS ' + name); }
    catch (error) { failures++; console.error('FAIL ' + name); console.error(error); }
  }
  console.log(`${cases.length - failures}/${cases.length} date planner integration checks passed`);
  process.exitCode = failures ? 1 : 0;
})();
