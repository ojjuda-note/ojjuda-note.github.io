'use strict';
// Focused health-data privacy/date/race regression. Every HTTP and device request is mocked.
// Node 20+, jsdom 26.1.0. No production credentials, database, emails or browser session are used.
// npm install --prefix /tmp/doori-cycle-qa --no-save jsdom@26.1.0
// DOORI_TEST_NODE_MODULES=/tmp/doori-cycle-qa/node_modules node tests/doori/cycle.cjs
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
function requireJsdom() {
  for (const candidate of ['jsdom', process.env.DOORI_TEST_NODE_MODULES && path.join(process.env.DOORI_TEST_NODE_MODULES, 'jsdom'),
    process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES && path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'jsdom'), '/tmp/doori-spaces-domqa/node_modules/jsdom'].filter(Boolean)) {
    try { return require(candidate); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw Error('Install jsdom@26.1.0 and set DOORI_TEST_NODE_MODULES to its node_modules directory. See this test header.');
}
const {JSDOM, VirtualConsole} = requireJsdom();
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'doori/index.html'), 'utf8');
const modelSource = fs.readFileSync(path.join(root, 'features/doori/cycle-model.js'), 'utf8');
const model = vm.createContext({console}); vm.runInContext(modelSource, model);
function forecast(settings, periods, today) {
  Object.assign(model, {settings, periods, asOf:today}); return JSON.parse(vm.runInContext('JSON.stringify(dooriCycleForecast(settings,periods,asOf))', model));
}
function marks(person, month, today) {
  Object.assign(model, {person, month, asOf:today}); return JSON.parse(vm.runInContext('JSON.stringify(dooriCycleCalendarMarks(person,month,asOf))', model));
}
const sessionKey = 'doori.account.v1';
const user = {id:'00000000-0000-4000-8000-000000000001', name:'QA나'};
const rooms = [
  {id:'10000000-0000-4000-8000-000000000001', partner:{id:'00000000-0000-4000-8000-000000000002', name:'QA공간A상대'}, relation:null},
  {id:'10000000-0000-4000-8000-000000000002', partner:{id:'00000000-0000-4000-8000-000000000003', name:'QA공간B상대'}, relation:null}
];
const recordIds = ['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'];
const enabled = {cycle_days:28, period_days:5, prediction_enabled:true, rev:0};
const flush = () => new Promise(resolve => setImmediate(resolve));
function storageSnapshot(storage) { return Object.fromEntries(Array.from({length:storage.length}, (_, i) => storage.key(i)).sort().map(key => [key, storage.getItem(key)])); }

async function harness() {
  const errors = [], requests = [], deviceCalls = [], intervals = [], gates = new Map(), failures = new Map();
  const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''), {url:'https://ojjuda.kr/doori/', runScripts:'outside-only', pretendToBeVisual:true, virtualConsole});
  const w = dom.window, context = dom.getInternalVMContext();
  Object.assign(w, {structuredClone, TextEncoder, AbortSignal, scrollTo() {}, confirm:() => true, matchMedia:() => ({matches:false, addEventListener() {}})});
  let loadingModule = null;
  w.setInterval = (fn,delay) => {intervals.push({fn,delay,source:loadingModule});return intervals.length;}; w.clearInterval = () => {};
  w.navigator.geolocation = {clearWatch() {}, watchPosition() { deviceCalls.push('location'); return 1; }, getCurrentPosition() { deviceCalls.push('location'); }};
  w.navigator.vibrate = () => { deviceCalls.push('vibrate'); return true; };
  w.Notification = {permission:'default', requestPermission() { deviceCalls.push('notification'); return Promise.resolve('default'); }};
  w.HTMLElement.prototype.getClientRects = function() { return this.isConnected && !this.closest('[hidden]') ? [{x:0,y:0,width:100,height:30}] : []; };
  const database = {
    settings:{cycle_days:28, period_days:5, prediction_enabled:false, rev:0}, periods:[],
    intimacy:new Map(rooms.map(room => [room.id, []])), sharing:new Map(rooms.map(room => [room.id, {periods:false,intimacy:false,rev:0}])),
    partners:new Map(rooms.map(room => [room.id, {id:room.partner.id,name:room.partner.name,settings:null,periods:[],intimacy:[],sharing:{periods:false,intimacy:false}}]))
  };
  function mainSnapshot(id, actor=user) {
    const room = rooms.find(item => item.id === id), date = new Date().toISOString().slice(0,10);
    return {user:actor,spaces:rooms,pair:room?{id:room.id,partner:room.partner}:null,pair_id:room?.id||null,
      version:id||'list',records_version:id||'list',location:{mine:false,theirs:false,points:[]},hearts:[],invite_version:null,invite_expires_at:null,
      records:room ? [{kind:'events',id:'ordinary-calendar-event',rev:1,data:{title:'일반 일정은 그대로QA',date,category:'약속'}},
        {kind:'settings',id:'settings',rev:1,data:{start:date,motto:'일반 공간QA'}}] : []};
  }
  function healthSnapshot(id) {
    return structuredClone({pair_id:id,mine:{settings:database.settings,periods:database.periods,intimacy:database.intimacy.get(id)||[],sharing:database.sharing.get(id)||{periods:false,intimacy:false,rev:0}},partner:database.partners.get(id)});
  }
  const response = (data, status=200) => ({ok:status>=200&&status<300,status,json:async () => structuredClone(data),text:async () => ''});
  w.fetch = async (url, init={}) => {
    const parsed = new URL(url, w.location.href), pathname = parsed.pathname, body = JSON.parse(init.body || '{}');
    const name = pathname.endsWith('/doori_cycle') ? 'cycle:' + body.action : pathname.endsWith('/auth/v1/token') ? 'refresh' : body.action || pathname;
    requests.push({pathname,name,...body,headers:init.headers});
    if (pathname.endsWith('/design-v4.txt')) return {ok:false};
    if (pathname.endsWith('/doori_spaces_ready')) return response(1);
    if (pathname.endsWith('/auth/v1/token')) {
      if (gates.has('refresh')) await gates.get('refresh').promise;
      return response({access_token:'qa-renewed-token',refresh_token:'qa-renewed-refresh',user,expires_in:3600});
    }
    if (pathname.endsWith('/doori_spaces')) {
      if (body.action === 'state' || body.action === 'status') return response(mainSnapshot(body.payload?.pair_id));
      throw Error('Unexpected ordinary app mutation: ' + body.action);
    }
    if (pathname.endsWith('/doori_cycle')) {
      const failure = failures.get(body.action)?.shift();
      if (failure) return response({message:failure === 409 ? '다른 화면에서 수정됐어요.' : '다시 로그인해 주세요.'},failure);
      const payload = body.payload || {}, id = payload.pair_id;
      if (!rooms.some(room => room.id === id)) return response({message:'공간을 확인해 주세요.'},403);
      if (body.action === 'settings') database.settings = {cycle_days:payload.cycle_days,period_days:payload.period_days,prediction_enabled:payload.prediction_enabled,rev:database.settings.rev+1};
      if (body.action === 'sharing') database.sharing.set(id,{periods:payload.periods,intimacy:payload.intimacy,rev:database.sharing.get(id).rev+1});
      if (body.action === 'period_save' || body.action === 'intimacy_save') {
        const list = body.action === 'period_save' ? database.periods : database.intimacy.get(id), prior = list.find(row => row.id === payload.id);
        const row = body.action === 'period_save' ? {id:payload.id,start:payload.start,end:payload.end||null,rev:(prior?.rev||0)+1} : {id:payload.id,date:payload.date,rev:(prior?.rev||0)+1};
        if (prior) list.splice(list.indexOf(prior),1,row); else list.push(row);
      }
      if (body.action === 'period_delete') database.periods = database.periods.filter(row => row.id !== payload.id);
      if (body.action === 'intimacy_delete') database.intimacy.set(id,database.intimacy.get(id).filter(row => row.id !== payload.id));
      const result = healthSnapshot(id);
      if (gates.has(name)) await gates.get(name).promise;
      return response(result);
    }
    throw Error('Unexpected HTTP request: ' + pathname + ' ' + (body.action||''));
  };
  const run = source => vm.runInContext(source, context);
  const scripts = Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi)).map(match => new URL(match[1],w.location.href).pathname).filter(source => source.startsWith('/features/doori/'));
  for (const filename of ['cycle-model.js','cycle-api.js','cycle-ui.js']) assert(scripts.some(source => source.endsWith('/'+filename)), 'index loads '+filename);
  for (const source of scripts) {
    loadingModule = source;
    try { vm.runInContext(fs.readFileSync(path.join(root,source.slice(1)),'utf8'),context,{filename:source}); }
    finally { loadingModule = null; }
  }
  await flush();
  const $ = selector => w.document.querySelector(selector);
  async function signed(index=null) {
    w.localStorage.setItem(sessionKey,JSON.stringify({user:user.id,instance:'QA-SESSION',access:'qa-token',refresh:'qa-refresh',expires:Date.now()/1000+3600}));
    w.fixture = mainSnapshot(null); run('dooriActiveId=dooriGetSession().instance;apply(fixture);render()');
    if (index !== null) await select(index);
  }
  async function select(index) { return run('selectSpace('+JSON.stringify(index===null?null:rooms[index].id)+')'); }
  function persistent() { return {state:run('JSON.stringify(state)'),snapshot:run('JSON.stringify(remote.snap)'),local:storageSnapshot(w.localStorage),tab:storageSnapshot(w.sessionStorage)}; }
  function hold(name) { let release; const promise = new Promise(resolve => {release=resolve;}); gates.set(name,{promise,release}); }
  function release(name) { const pending=gates.get(name);gates.delete(name);pending?.release(); }
  function requestsFor(action) { return requests.filter(request => request.pathname.endsWith('/doori_cycle') && (!action || request.action===action)); }
  return {dom,w,run,$,requests,deviceCalls,intervals,database,signed,select,persistent,hold,release,requestsFor,
    fail(action,statuses) { failures.set(action,statuses.slice()); },
    assertNoErrors() { assert.deepEqual(errors,[]); }, close() { dom.window.close(); }};
}

const cases=[];
function test(name,fn) { cases.push({name,fn}); }
function datesAreNull(value) { for (const key of ['next_period_start','next_period_end','ovulation_date','ovulation_from','ovulation_to']) assert.equal(value[key],null,key); }

test('civil-date prediction is stable through leap day, year boundaries, and DST timezones',async()=>{
  const examples=[
    ['2024-02-01','2024-02-20','2024-02-29','2024-03-04'],
    ['2026-12-20','2026-12-31','2027-01-17','2027-01-21'],
    ['2026-10-20','2026-10-21','2026-11-17','2026-11-21']
  ];
  const original=process.env.TZ;
  try {
    for (const zone of ['UTC','America/New_York','Asia/Seoul']) {
      process.env.TZ=zone;
      for (const [start,today,next,end] of examples) {
        const result=forecast(enabled,[{start}],today);assert.equal(result.next_period_start,next);assert.equal(result.next_period_end,end);assert.equal(result.overdue,false);
      }
    }
  } finally { if(original===undefined)delete process.env.TZ;else process.env.TZ=original; }
  const leap=forecast(enabled,[{start:'2024-02-01'}],'2024-02-20');
  assert.equal(leap.ovulation_date,'2024-02-15');assert.equal(leap.ovulation_from,'2024-02-13');assert.equal(leap.ovulation_to,'2024-02-19');
});

test('prediction requires explicit opt-in, strict civil dates, a valid past start and valid settings',async()=>{
  datesAreNull(forecast({...enabled,prediction_enabled:false},[{start:'2026-02-01'}],'2026-02-10'));
  datesAreNull(forecast(enabled,[],'2026-02-10'));
  for (const start of ['2026-02-30','2026-2-01','2026-02-01T00:00:00Z','2026-13-01','2026-02-11']) datesAreNull(forecast(enabled,[{start}],'2026-02-10'));
  for (const settings of [{...enabled,cycle_days:14},{...enabled,cycle_days:91},{...enabled,period_days:0},{...enabled,period_days:31},{...enabled,cycle_days:28.5}]) datesAreNull(forecast(settings,[{start:'2026-02-01'}],'2026-02-10'));
  datesAreNull(forecast(enabled,[{start:'2026-02-01'}],'2026-02-30'));
  assert.equal(forecast(enabled,[{start:'2026-01-01'},{start:'2026-02-30'},{start:'2026-02-08'},{start:'2026-03-01'}],'2026-02-10').next_period_start,'2026-03-08');
});

test('overdue prediction preserves the last actual cycle and never rolls imaginary future cycles',async()=>{
  const result=forecast(enabled,[{start:'2026-01-01'}],'2026-05-01');
  assert.equal(result.next_period_start,'2026-01-29');assert.equal(result.next_period_end,'2026-02-02');assert.equal(result.ovulation_date,'2026-01-15');assert.equal(result.overdue,true);
});

test('calendar marks are confined to the requested month and future dates are never marked as actual records',async()=>{
  const person={settings:{...enabled,prediction_enabled:false},periods:[{start:'2024-02-27',end:'2024-03-02'},{start:'2024-03-12',end:'2024-03-15'},{start:'not-a-date',end:'2024-03-10'}],intimacy:[{date:'2024-03-05'},{date:'2024-03-12'}]};
  assert.deepEqual(marks(person,'2024-03','2024-03-10'),[{date:'2024-03-01',kind:'period'},{date:'2024-03-02',kind:'period'},{date:'2024-03-05',kind:'intimacy'}]);
  const long=marks({periods:[{start:'1900-01-01',end:'2099-12-31'}]},'2024-02','2024-03-10');assert.equal(long.length,29);assert(long.every(mark=>mark.date.startsWith('2024-02-')));
  const expected=marks({settings:enabled,periods:[{start:'2024-02-01',end:'2024-02-05'}],intimacy:[]},'2024-02','2024-02-20');
  assert(expected.some(mark=>mark.date==='2024-02-29'&&mark.kind==='period_expected'));assert(expected.some(mark=>mark.date==='2024-02-15'&&mark.kind==='ovulation_expected'));
  assert.deepEqual(marks(person,'2024-13','2024-03-10'),[]);assert.deepEqual(marks(person,'2024-3','2024-03-10'),[]);
});

test('cycle API rejects guests, unselected accounts and explicit wrong-room writes before dispatch',async()=>{
  const h=await harness();try {
    await assert.rejects(h.run("dooriCycleRequest('period_save',{start:'2025-01-01',rev:0})"));assert.equal(h.requestsFor().length,0);
    await h.signed();await assert.rejects(h.run("dooriCycleRequest('settings',{cycle_days:28,period_days:5,prediction_enabled:true,rev:0})"));assert.equal(h.requestsFor().length,0);
    await h.select(0);await assert.rejects(h.run("dooriCycleRequest('sharing',{pair_id:"+JSON.stringify(rooms[1].id)+",periods:true,intimacy:true,rev:0})"),/공간/);assert.equal(h.requestsFor().length,0);
    await h.run("dooriCycleRequest('state')");assert.equal(h.requestsFor('state')[0].payload.pair_id,rooms[0].id);h.assertNoErrors();
  }finally{h.close();}
});

test('cycle API rejects late A to B to A and changed-session responses even for the same account',async()=>{
  const h=await harness();try {
    await h.signed(0);h.hold('cycle:state');
    const pending=h.run("dooriCycleRequest('state')").then(()=>null,error=>error);await flush();await h.select(1);await h.select(0);h.release('cycle:state');assert.match((await pending).message,/공간/);
    h.hold('cycle:state');const changed=h.run("dooriCycleRequest('state')").then(()=>null,error=>error);await flush();
    const session=JSON.parse(h.w.localStorage.getItem(sessionKey));session.instance='OTHER-SESSION';h.w.localStorage.setItem(sessionKey,JSON.stringify(session));h.release('cycle:state');assert.match((await changed).message,/계정|공간/);h.assertNoErrors();
  }finally{h.close();}
});

test('cycle refresh cancels stale writes before dispatch, retries one 401, and never retries conflicts',async()=>{
  const h=await harness();try {
    await h.signed(0);const session=JSON.parse(h.w.localStorage.getItem(sessionKey));session.expires=0;h.w.localStorage.setItem(sessionKey,JSON.stringify(session));h.hold('refresh');
    const writing=h.run("dooriCycleRequest('intimacy_save',{id:"+JSON.stringify(recordIds[0])+",date:'2025-01-01',rev:0})").then(()=>null,error=>error);await flush();
    const switching=h.select(1);await flush();h.release('refresh');assert.match((await writing).message,/공간/);await switching;assert.equal(h.requestsFor('intimacy_save').length,0);
    h.fail('state',[401]);const before=h.requestsFor('state').length;await h.run("dooriCycleRequest('state')");assert.equal(h.requestsFor('state').length-before,2);
    h.fail('state',[401,401]);const retryStart=h.requestsFor('state').length,refreshStart=h.requests.filter(request=>request.name==='refresh').length;
    await assert.rejects(h.run("dooriCycleRequest('state')"));assert.equal(h.requestsFor('state').length-retryStart,2);assert.equal(h.requests.filter(request=>request.name==='refresh').length-refreshStart,1);
    const authBefore=h.requests.filter(request=>request.name==='refresh').length;h.fail('settings',[409]);
    await assert.rejects(h.run("dooriCycleRequest('settings',{cycle_days:28,period_days:5,prediction_enabled:true,rev:0})"));assert.equal(h.requestsFor('settings').length,1);assert.equal(h.requests.filter(request=>request.name==='refresh').length,authBefore);h.assertNoErrors();
  }finally{h.close();}
});

function relativeDate(h,days=0) { return h.run('dooriCycleDate(dooriCycleDay(dooriCycleToday())+'+days+')'); }
async function submit(form) { assert(form,'the real health form exists');return form.onsubmit({preventDefault(){},target:form}); }
async function openRecords(h) { await h.run('actions.cycleRecords()');await flush();assert(h.$('#dooriCycleSheet')); }
function healthTimer(h) {
  const timers=h.intervals.filter(value=>value.source==='/features/doori/cycle-ui.js' && value.delay===30000);
  assert.equal(timers.length,1,'the health module installs exactly one background refresh timer');
  return timers[0].fn;
}
function noHealthPersistence(h,baseline) {
  assert.deepEqual(h.persistent(),baseline,'health records never enter ordinary state, its snapshot, localStorage or sessionStorage');
  assert.equal(h.requests.filter(request=>request.pathname.includes('/functions/')).length,0,'health edits never dispatch push notifications');
}

test('health UI blocks guests/unselected accounts and starts with prediction and both sharing choices off',async()=>{
  const h=await harness();try {
    await h.run('actions.cycleRecords()');assert.equal(h.$('#dooriCyclePeriodForm'),null);assert.equal(h.requestsFor().length,0);
    h.run('actions.cycleAddPeriod()');assert.equal(h.$('#dooriCyclePeriodForm'),null);assert.equal(h.requestsFor().length,0);
    await h.signed();await h.run('actions.cycleRecords()');assert.equal(h.$('#dooriCyclePeriodForm'),null);assert.equal(h.requestsFor().length,0);
    await h.select(0);const partner=h.database.partners.get(rooms[0].id),date=relativeDate(h);
    Object.assign(partner,{settings:enabled,periods:[{start:date,end:date}],intimacy:[{date}],sharing:{periods:false,intimacy:false}});
    await openRecords(h);const sharing=h.$('#dooriCycleSharingForm');assert.equal(sharing.elements.periods.checked,false);assert.equal(sharing.elements.intimacy.checked,false);
    assert.match(h.$('#dooriCycleSheet').textContent,/예상일 표시 꺼짐/);h.run('actions.cycleSettings()');assert.equal(h.$('#dooriCycleSettingsForm').elements.prediction_enabled.checked,false);
    await openRecords(h);h.run("actions.cycleTab('partner')");assert.doesNotMatch(h.$('#dooriCycleSheet').textContent,new RegExp(date.replaceAll('-','\\.')));
    assert.equal(h.$('#dooriCycleSheet [data-action="cycleAddPeriod"]'),null);assert.equal(h.requestsFor().filter(request=>request.action!=='state').length,0);h.assertNoErrors();
  }finally{h.close();}
});

test('settings and independent sharing controls submit current revisions only after explicit save',async()=>{
  const h=await harness();try {
    await h.signed(0);const baseline=h.persistent();await openRecords(h);h.run('actions.cycleSettings()');let form=h.$('#dooriCycleSettingsForm');
    form.elements.cycle_days.value='14';await submit(form);assert.equal(h.requestsFor('settings').length,0);
    form.elements.cycle_days.value='30';form.elements.period_days.value='6';form.elements.prediction_enabled.checked=true;await submit(form);
    const settings=h.requestsFor('settings')[0].payload;assert.equal(settings.rev,0);assert.equal(settings.prediction_enabled,true);assert.equal(settings.pair_id,rooms[0].id);
    form=h.$('#dooriCycleSharingForm');form.elements.periods.checked=true;assert.equal(h.requestsFor('sharing').length,0);await submit(form);
    assert.deepEqual(h.requestsFor('sharing')[0].payload,{rev:0,periods:true,intimacy:false,pair_id:rooms[0].id});
    form=h.$('#dooriCycleSharingForm');form.elements.periods.checked=false;form.elements.intimacy.checked=true;await submit(form);
    assert.equal(h.requestsFor('sharing')[1].payload.rev,1);assert.equal(h.database.sharing.get(rooms[1].id).periods,false);assert.equal(h.database.sharing.get(rooms[1].id).intimacy,false);
    noHealthPersistence(h,baseline);h.assertNoErrors();
  }finally{h.close();}
});

test('period form rejects invalid/future/reversed dates, then creates, edits and deletes the same UUID with revisions',async()=>{
  const h=await harness();try {
    await h.signed(0);const baseline=h.persistent();await openRecords(h);h.run('actions.cycleAddPeriod()');let form=h.$('#dooriCyclePeriodForm');
    form.elements.start.value='2026-02-30';await submit(form);assert.equal(h.requestsFor('period_save').length,0);
    form.elements.start.value=relativeDate(h,1);await submit(form);assert.equal(h.requestsFor('period_save').length,0);
    form.elements.start.value=relativeDate(h);form.elements.end.value=relativeDate(h,-1);await submit(form);assert.equal(h.requestsFor('period_save').length,0);
    form.elements.start.value=relativeDate(h,-5);form.elements.end.value=relativeDate(h,-2);await submit(form);
    const created=h.requestsFor('period_save')[0].payload;assert.match(created.id,/^[a-f0-9-]{36}$/i);assert.equal(created.rev,0);assert.equal(h.database.periods.length,1);
    h.run('actions.cycleEditPeriod('+JSON.stringify(created.id)+')');form=h.$('#dooriCyclePeriodForm');form.elements.end.value=relativeDate(h);await submit(form);
    assert.equal(h.requestsFor('period_save')[1].payload.id,created.id);assert.equal(h.requestsFor('period_save')[1].payload.rev,1);
    await h.run('actions.cycleDeletePeriod('+JSON.stringify(created.id)+')');assert.equal(h.requestsFor('period_delete')[0].payload.rev,2);assert.equal(h.database.periods.length,0);
    noHealthPersistence(h,baseline);h.assertNoErrors();
  }finally{h.close();}
});

test('intimacy dates stay in their room, stale editors cannot save elsewhere, and shared partner rows are read-only',async()=>{
  const h=await harness();try {
    await h.signed(0);await openRecords(h);h.run('actions.cycleAddIntimacy()');let form=h.$('#dooriCycleIntimacyForm');
    form.elements.date.value=relativeDate(h,1);await submit(form);assert.equal(h.requestsFor('intimacy_save').length,0);
    form.elements.date.value=relativeDate(h,-3);await submit(form);const created=h.requestsFor('intimacy_save')[0].payload;
    assert.equal(created.rev,0);assert.equal(h.database.intimacy.get(rooms[0].id).length,1);assert.equal(h.database.intimacy.get(rooms[1].id).length,0);
    h.run('actions.cycleEditIntimacy('+JSON.stringify(created.id)+')');form=h.$('#dooriCycleIntimacyForm');form.elements.date.value=relativeDate(h,-2);await submit(form);
    assert.equal(h.requestsFor('intimacy_save')[1].payload.rev,1);h.run('actions.cycleEditIntimacy('+JSON.stringify(created.id)+')');const stale=h.$('#dooriCycleIntimacyForm');
    await h.select(1);stale.elements.date.value=relativeDate(h,-1);await submit(stale);assert.equal(h.requestsFor('intimacy_save').length,2);assert.equal(h.database.intimacy.get(rooms[1].id).length,0);
    const date=relativeDate(h),partner=h.database.partners.get(rooms[1].id);Object.assign(partner,{settings:enabled,periods:[{start:date,end:date}],intimacy:[{date}],sharing:{periods:true,intimacy:true}});
    await openRecords(h);h.run("actions.cycleTab('partner')");assert(h.$('#dooriCycleSheet').textContent.includes(date.replaceAll('-','.')));
    assert.equal(h.$('#dooriCycleSheet [data-action^="cycleAdd"],#dooriCycleSheet [data-action^="cycleEdit"],#dooriCycleSheet [data-action^="cycleDelete"],#dooriCycleSharingForm'),null);h.assertNoErrors();
  }finally{h.close();}
});

test('late health loads cannot overwrite a new room and cross-tab logout clears visible private data',async()=>{
  const h=await harness();try {
    await h.signed(0);const oldDate=relativeDate(h,-10),newDate=relativeDate(h,-2);
    h.database.intimacy.set(rooms[0].id,[{id:recordIds[0],date:oldDate,rev:1}]);h.database.intimacy.set(rooms[1].id,[{id:recordIds[1],date:newDate,rev:1}]);
    h.hold('cycle:state');const old=h.run('actions.cycleRecords()');await flush();assert.equal(await h.select(1),true);const fresh=h.run('actions.cycleRecords()');await flush();
    h.release('cycle:state');await Promise.all([old,fresh]);await flush();const text=h.$('#dooriCycleSheet').textContent;
    assert(text.includes(newDate.replaceAll('-','.')));assert(!text.includes(oldDate.replaceAll('-','.')));assert(text.includes(rooms[1].partner.name));
    h.w.localStorage.removeItem(sessionKey);h.w.dispatchEvent(new h.w.StorageEvent('storage',{key:sessionKey,storageArea:h.w.localStorage}));await flush();
    assert.equal(h.run('remote.user'),null);assert.equal(h.$('#dooriCycleSheet'),null);assert.equal(h.$('.doori-cycle-health'),null);h.assertNoErrors();
  }finally{h.close();}
});

test('current calendar shows owned/shared actual and estimated marks without copying health data into events or storage',async()=>{
  const h=await harness();try {
    await h.signed(0);const today=relativeDate(h),month=today.slice(0,7),first=month+'-01';h.database.settings={...enabled};
    h.database.periods=[{id:recordIds[0],start:first,end:first,rev:1}];h.database.intimacy.set(rooms[0].id,[{id:recordIds[1],date:today,rev:1}]);
    const partner=h.database.partners.get(rooms[0].id);Object.assign(partner,{settings:{...enabled,prediction_enabled:false},periods:[{start:today,end:today}],intimacy:[{date:today}],sharing:{periods:true,intimacy:true}});
    const baseline=h.persistent();h.run("setPage('calendar')");await flush();
    const day=h.$('.calendar [data-action="selectDay"][data-id="'+today+'"]');assert(day);assert.match(day.getAttribute('aria-label'),/나 잠자리/);assert(day.getAttribute('aria-label').includes(rooms[0].partner.name+' 생리 기록'));
    assert(day.querySelector('.doori-cycle-mark[data-kind="intimacy"]'));assert(h.$('.calendar [data-id="'+first+'"] .doori-cycle-mark[data-kind="period"]'));
    const estimate=forecast(enabled,[{start:first,end:first}],today);assert(h.$('.calendar [data-id="'+estimate.ovulation_date+'"] .doori-cycle-mark[data-kind="ovulation_expected"]'));
    if(estimate.next_period_start.startsWith(month))assert(h.$('.calendar [data-id="'+estimate.next_period_start+'"] .doori-cycle-mark[data-kind="period_expected"]'));
    assert.equal(h.run('state.events.length'),1);assert.equal(h.run('state.events[0].id'),'ordinary-calendar-event');
    partner.sharing={periods:false,intimacy:false};await h.run('actions.cycleRefresh()');
    assert(!h.$('.calendar [data-id="'+today+'"]').getAttribute('aria-label').includes(rooms[0].partner.name));noHealthPersistence(h,baseline);h.assertNoErrors();
  }finally{h.close();}
});

test('background health access denial purges prior records, estimates, and calendar marks for 401 and 403',async()=>{
  for(const code of [401,403]) {
    const h=await harness();try {
      await h.signed(0);const date=relativeDate(h);h.database.settings={...enabled};h.database.periods=[{id:recordIds[0],start:date,end:date,rev:1}];
      h.run("setPage('calendar')");await flush();await openRecords(h);assert(h.$('.calendar .doori-cycle-mark'));assert(h.$('#dooriCycleSheet .doori-cycle-record'));
      h.fail('state',code===401?[401,401]:[403]);healthTimer(h)();await flush();await flush();
      assert.equal(h.$('.calendar .doori-cycle-mark'),null);assert.equal(h.$('#dooriCycleSheet .doori-cycle-record'),null);assert.equal(h.$('.doori-cycle-entry-summary'),null);
      assert.match(h.$('#dooriCycleSheet').textContent,/다시|권한|로그인/);h.assertNoErrors();
    }finally{h.close();}
  }
});

test('background refresh preserves focused controls but promptly removes revoked partner health content',async()=>{
  const h=await harness();try {
    await h.signed(0);const date=relativeDate(h);h.database.periods=[{id:recordIds[0],start:date,end:date,rev:1}];
    const partner=h.database.partners.get(rooms[0].id);Object.assign(partner,{settings:enabled,periods:[{start:date,end:date}],intimacy:[{date}],sharing:{periods:true,intimacy:true}});
    await openRecords(h);const edit=h.$('#dooriCycleSheet [data-action="cycleEditPeriod"]');edit.focus();healthTimer(h)();await flush();
    assert.equal(h.w.document.activeElement,edit);assert.equal(edit.isConnected,true);
    h.run("actions.cycleTab('partner')");const tab=h.$('#dooriCycleSheet [data-action="cycleTab"][data-id="partner"]');tab.focus();healthTimer(h)();await flush();
    assert.equal(h.w.document.activeElement,tab);assert.equal(tab.isConnected,true);assert(h.$('#dooriCycleSheet .doori-cycle-record'));
    partner.sharing={periods:false,intimacy:false};healthTimer(h)();await flush();
    assert.equal(h.$('#dooriCycleSheet .doori-cycle-record'),null,'known-revoked partner records cannot remain visible because a tab button has focus');h.assertNoErrors();
  }finally{h.close();}
});


(async()=>{let failures=0;for(const {name,fn} of cases){try{await fn();console.log('PASS '+name);}catch(error){failures++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${cases.length-failures}/${cases.length} cycle regressions passed`);process.exitCode=failures?1:0;})().catch(error=>{console.error(error.stack);process.exitCode=1;});
