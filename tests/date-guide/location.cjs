'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),path = require('node:path'),vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../../features/date-guide/location.js'),'utf8');
const NOW = Date.parse('2026-12-03T03:00:00Z');
const settle = () => new Promise(setImmediate);
function deferred() { let resolve,reject; const promise = new Promise((yes,no) => {resolve=yes;reject=no;}); return {promise,resolve,reject}; }
function fixture({permission = 'granted',query,geolocation = true,deviceThrow,bridge,parentOrigin = 'https://ojjuda.kr'} = {}) {
  let now = NOW,sequence = 0;
  const timers = new Map(),requests = [],status = {state:permission};
  const counts = {queries:0,bridge:0,storage:0,network:0};
  const FakeDate = class extends Date { constructor(...args){super(...(args.length ? args : [now]));} static now(){return now;} };
  const surface = {
    Date:FakeDate,location:{origin:'https://ojjuda.kr'},
    setTimeout(fn,ms) { const id = ++sequence;timers.set(id,{fn,at:now+ms});return id; },
    clearTimeout(id) { timers.delete(id); },
    localStorage:{setItem(){counts.storage++;}},sessionStorage:{setItem(){counts.storage++;}},
    fetch(){counts.network++;throw Error('Unexpected network request');},
    navigator:{
      permissions:permission === null ? undefined : {query(options) { counts.queries++;assert.equal(options.name,'geolocation');return query ? query() : Promise.resolve(status); }},
      geolocation:geolocation ? {getCurrentPosition(ok,fail,options) { if(deviceThrow)throw deviceThrow;requests.push({ok,fail,options}); }} : undefined
    }
  };
  surface.parent = bridge ? {location:{origin:parentOrigin},OjjudaFestivalLocation:{readPreparedPosition(){counts.bridge++;return bridge();}}} : surface;
  const context = vm.createContext({window:surface,Date:FakeDate,console});vm.runInContext(source,context);
  const native = (extra = {}) => ({coords:{latitude:37.5665,longitude:126.978,accuracy:35},timestamp:now,...extra});
  async function advance(ms) {
    const until = now+ms;
    while (true) {
      const next = [...timers].filter(([,timer]) => timer.at <= until).sort((a,b) => a[1].at-b[1].at || a[0]-b[0])[0];
      if (!next) break;
      now = next[1].at;timers.delete(next[0]);next[1].fn();await settle();
    }
    now = until;await settle();
  }
  return {api:surface.OjjudaDateLocation,surface,timers,requests,status,counts,native,advance,
    read:options => surface.OjjudaDateLocation.readPosition({surface,...options}),
    success:(value) => requests.at(-1).ok(value || native()),fail:code => requests.at(-1).fail({code})};
}
const prepared = (extra = {}) => ({latitude:37.57,longitude:126.98,accuracy:100,capturedAt:NOW-1000,...extra});

test('the module exports the same small CommonJS and browser API',() => {
  const node = require('../../features/date-guide/location.js'),f = fixture();
  assert.deepEqual(Object.keys(node).sort(),['MAX_AGE_MS','isRecent','readPosition']);
  assert.deepEqual(Object.keys(f.api).sort(),Object.keys(node).sort());
  assert.equal(node.MAX_AGE_MS,300000);assert.equal(f.counts.queries,0);assert.equal(f.requests.length,0);
});

test('recent positions require numeric global coordinates, finite accuracy and a current timestamp',() => {
  const {api} = fixture(),position = {lat:0,lng:0,accuracy:0,checkedAt:NOW};
  assert.equal(api.isRecent(position),true);
  assert.equal(api.isRecent({...position,lat:-90,lng:180,checkedAt:NOW-300000}),true);
  for (const change of [{lat:null},{lat:'0'},{lat:NaN},{lat:91},{lat:-91},{lng:'0'},{lng:Infinity},{lng:181},{lng:-181},
    {accuracy:null},{accuracy:-1},{accuracy:NaN},{checkedAt:null},{checkedAt:'2026-12-03'},{checkedAt:NOW+1},{checkedAt:NOW-300001}]) {
    assert.equal(api.isRecent({...position,...change}),false,JSON.stringify(change));
  }
  for (const value of [undefined,null,{},[]]) assert.equal(api.isRecent(value),false);
});

test('denied permission rejects before either the prepared bridge or the device is called',async () => {
  const f = fixture({permission:'denied',bridge:() => prepared()});
  await assert.rejects(f.read(),{code:'denied'});
  assert.equal(f.counts.bridge,0);assert.equal(f.requests.length,0);assert.equal(f.timers.size,0);
});

test('device reads use low accuracy and the five minute cache without persisting location',async () => {
  const f = fixture({permission:'prompt'}),request = f.read();await settle();
  assert.equal(f.requests.length,1);
  assert.deepEqual({...f.requests[0].options},{enableHighAccuracy:false,timeout:12000,maximumAge:300000});
  const value = f.native({coords:{latitude:-40.7,longitude:-74,accuracy:2500}}),before = JSON.stringify(value);
  f.success(value);const result = await request;
  assert.deepEqual({...result},{lat:-40.7,lng:-74,accuracy:2500,checkedAt:NOW});
  assert.equal(JSON.stringify(value),before);assert.equal(f.timers.size,0);
  assert.equal(f.counts.storage,0);assert.equal(f.counts.network,0);
});

test('an explicit refresh bypasses prepared and native caches while still honoring permission denial',async () => {
  const f = fixture({bridge:() => prepared()}),request = f.read({force:true});await settle();
  assert.equal(f.counts.bridge,0);assert.equal(f.requests.length,1);
  assert.deepEqual({...f.requests[0].options},{enableHighAccuracy:false,timeout:12000,maximumAge:0});
  f.success();assert.equal((await request).lat,37.5665);assert.equal(f.timers.size,0);
  const denied = fixture({permission:'denied',bridge:() => prepared()});
  await assert.rejects(denied.read({force:true}),{code:'denied'});
  assert.equal(denied.counts.bridge,0);assert.equal(denied.requests.length,0);assert.equal(denied.timers.size,0);
});

test('unsupported and rejected Permissions queries still allow an explicit device read',async () => {
  for (const options of [{permission:null},{query:() => {throw Error('unsupported');}},{query:() => Promise.reject(Error('unsupported'))}]) {
    const f = fixture(options),request = f.read();await settle();assert.equal(f.requests.length,1);
    f.success();assert.equal((await request).lat,37.5665);assert.equal(f.timers.size,0);
  }
});

test('only a same-origin parent may supply a recent consent-checked prepared position',async () => {
  const value = Object.freeze(prepared({accuracy:2000})),f = fixture({bridge:() => Promise.resolve(value)});
  const result = await f.read();assert.deepEqual({...result},{lat:value.latitude,lng:value.longitude,accuracy:2000,checkedAt:value.capturedAt});
  assert.equal(f.counts.bridge,1);assert.equal(f.requests.length,0);assert.equal(f.timers.size,0);
  for (const origin of ['https://elsewhere.example','null','']) {
    const blocked = fixture({bridge:() => prepared(),parentOrigin:origin}),request = blocked.read();await settle();
    assert.equal(blocked.counts.bridge,0);assert.equal(blocked.requests.length,1);blocked.success();await request;
  }
  const inaccessible = fixture();Object.defineProperty(inaccessible.surface,'parent',{get(){throw Error('cross origin');}});
  const request = inaccessible.read();await settle();assert.equal(inaccessible.requests.length,1);inaccessible.success();await request;
});

test('old, inaccurate or malformed prepared positions fall back to one device read',async () => {
  for (const value of [null,prepared({capturedAt:NOW-120000}),prepared({capturedAt:NOW+1}),prepared({accuracy:2000.1}),
    prepared({accuracy:-1}),prepared({accuracy:null}),prepared({latitude:'37.57'}),prepared({longitude:181})]) {
    const f = fixture({bridge:() => value}),request = f.read();await settle();assert.equal(f.requests.length,1);
    f.success();await request;assert.equal(f.timers.size,0);
  }
  const f = fixture({bridge:() => prepared({capturedAt:NOW-119999})});
  await f.read();assert.equal(f.requests.length,0);
});

test('a hanging bridge falls back after three seconds and its late result cannot replace the device',async () => {
  const bridge = deferred(),f = fixture({bridge:() => bridge.promise}),request = f.read();let finished = false;
  request.then(() => {finished=true;},() => {finished=true;});await settle();
  await f.advance(2999);assert.equal(f.requests.length,0);assert.equal(finished,false);
  await f.advance(1);assert.equal(f.requests.length,1);
  bridge.resolve(prepared());await settle();assert.equal(finished,false);assert.equal(f.requests.length,1);
  f.success();assert.equal((await request).lat,37.5665);assert.equal(f.timers.size,0);
});

test('thrown or rejected bridge errors promptly fall back without leaving a timer',async () => {
  for (const bridge of [() => {throw Error('closed frame');},() => Promise.reject(Error('closed frame'))]) {
    const f = fixture({bridge}),request = f.read();await settle();assert.equal(f.requests.length,1);
    f.success();await request;assert.equal(f.timers.size,0);
  }
});

test('pre-aborted and cancelled requests ignore late permission, bridge and native callbacks',async () => {
  const cancelled = new AbortController();cancelled.abort();const pre = fixture();
  await assert.rejects(pre.read({signal:cancelled.signal}),{code:'cancelled'});
  assert.equal(pre.counts.queries,0);assert.equal(pre.requests.length,0);assert.equal(pre.timers.size,0);
  for (const stage of ['permission','bridge','device']) {
    const pending = deferred(),controller = new AbortController();
    const f = fixture(stage === 'permission' ? {query:() => pending.promise} : stage === 'bridge' ? {bridge:() => pending.promise} : {});
    const request = f.read({signal:controller.signal}),rejected = assert.rejects(request,{code:'cancelled'});await settle();
    controller.abort();await rejected;assert.equal(f.timers.size,0);
    if(stage === 'permission')pending.resolve({state:'granted'});
    else if(stage === 'bridge')pending.resolve(prepared());
    else {f.success();f.fail(1);}
    await settle();await f.advance(60000);
    assert.equal(f.requests.length,stage === 'device' ? 1 : 0);assert.equal(f.timers.size,0);
  }
});

test('permission and native requests have one sixty-second overall deadline',async () => {
  for (const stage of ['permission','device','bridge']) {
    const pending = deferred(),f = fixture(stage === 'permission' ? {query:() => pending.promise} : stage === 'bridge' ? {bridge:() => pending.promise} : {});
    const request = f.read(),rejected = assert.rejects(request,{code:'timeout'});await settle();
    await f.advance(59999);assert.ok(f.timers.size);
    await f.advance(1);await rejected;assert.equal(f.timers.size,0);
    if(stage === 'permission')pending.resolve({state:'granted'});else {if(stage === 'bridge')pending.resolve(prepared());f.success();}
    await settle();assert.equal(f.requests.length,stage === 'permission' ? 0 : 1);
  }
});

test('native failures and unusable position payloads return the documented error codes',async () => {
  for (const [code,expected] of [[1,'denied'],[2,'unavailable'],[3,'timeout'],[99,'unavailable']]) {
    const f = fixture(),request = f.read(),rejected = assert.rejects(request,{code:expected});await settle();f.fail(code);await rejected;
    assert.equal(f.timers.size,0);
  }
  const empty = fixture({geolocation:false});await assert.rejects(empty.read(),{code:'unavailable'});assert.equal(empty.timers.size,0);
  for (const name of ['SecurityError','NotAllowedError','Error']) {
    const f = fixture({deviceThrow:Object.assign(new Error('blocked'),{name})});
    await assert.rejects(f.read(),{code:name === 'Error' ? 'unavailable' : 'denied'});assert.equal(f.timers.size,0);
  }
  for (const change of [{timestamp:undefined},{timestamp:NOW+1},{timestamp:NOW-300001},{timestamp:'now'},
    {coords:{latitude:null,longitude:127,accuracy:0}},{coords:{latitude:37,longitude:'127',accuracy:0}},
    {coords:{latitude:91,longitude:127,accuracy:0}},{coords:{latitude:37,longitude:-181,accuracy:0}},
    {coords:{latitude:37,longitude:127,accuracy:-1}},{coords:{latitude:37,longitude:127,accuracy:Infinity}}]) {
    const f = fixture(),request = f.read(),rejected = assert.rejects(request,{code:'invalid'});await settle();
    f.success(f.native(change));await rejected;assert.equal(f.timers.size,0);
  }
});

test('a revoked permission cannot accept a previously pending prepared or native position',async () => {
  const pending = deferred(),f = fixture({bridge:() => pending.promise}),request = f.read();
  const rejected = assert.rejects(request,{code:'denied'});await settle();f.status.state='denied';pending.resolve(prepared());await rejected;
  assert.equal(f.requests.length,0);assert.equal(f.timers.size,0);
  const device = fixture(),reading = device.read(),denied = assert.rejects(reading,{code:'denied'});await settle();
  device.status.state='denied';device.success();await denied;assert.equal(device.timers.size,0);
});

test('automatic entry requires a grant, while a managed account refusal never falls back to the device',async()=>{
  for(const permission of ['prompt',null]){
    const f=fixture({permission});
    await assert.rejects(f.read({interactive:false}),{code:'prompt'});
    assert.equal(f.requests.length,0);
  }
  const f=fixture({permission:'granted'});
  f.surface.OjjudaOutingPosition={hasContext:()=>true,read:async()=>{throw Object.assign(Error('disabled'),{code:'disabled'});}};
  await assert.rejects(f.read(),{code:'disabled'});
  assert.equal(f.requests.length,0);
});
