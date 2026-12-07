'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const model = require('../../features/doori/date-model.js');
const source = fs.readFileSync(path.join(__dirname, '../../features/doori/date-member-restaurants.js'), 'utf8');

function fixture(read, user = {id:'member'}) {
  const calls = [];
  const context = {userId:'member', pairId:'pair'};
  let active = true;
  const globals = {dooriDateModel:model, AbortSignal, OjjudaGetClient:async () => ({
    auth:{getSession:async () => ({data:{session:{user}}})},
    rpc(name, args) { calls.push({name, args}); return Promise.resolve(read(args)); }
  })};
  vm.runInNewContext(source, globals);
  const load = () => globals.dooriDateMemberRestaurants.load({context, isCurrent:() => active,region:'경기'});
  return {calls, context, load, changeRoom:() => { active = false; }};
}
function row(n, changes = {}) {
  return {id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),
    name:'가게 '+n, address:'경기도 성남시 분당구 시험로 1', region:'경기', category:'한식',
    latitude:37.4, longitude:127.1, menu:'추천요리', author_name:'테스트', owner_id:'private-id',
    reason:'작성 내용', photos:['private/path'], request_id:'private-request', ...changes};
}
function page(rows, total, offset) { return {data:{rows,total,offset}}; }

test('a generated course can use later pages and newly edited rows without leaking post details', async () => {
  let rows = Array.from({length:54},(_,i)=>row(i));
  rows[50] = row(50, {latitude:null});
  rows[51] = row(49);
  rows[52] = row(52,{region:'서울'});
  const f = fixture(({p_offset,p_limit})=>page(rows.slice(p_offset,p_offset+p_limit),rows.length,p_offset));
  const result = await f.load();
  assert.equal(result.length,51);
  assert.equal(f.calls.every(call=>call.name==='list_restaurant_recommendations' && call.args.p_region==='경기' && !call.args.p_mine), true);
  assert.deepEqual(f.calls.map(c=>c.args.p_offset),[0,50]);
  const restaurant = result.find(p=>p.id.endsWith('000053'));
  assert.equal(restaurant.district,'성남시 분당구');
  const places = model.normalizeData([restaurant],[]);
  const options = {date:'2026-12-04',region:'경기',city:'성남시 분당구',transport:'walk',startTime:'12:00',endTime:'15:00'};
  assert.ok(model.createCourses(places,options).some(c=>c.days[0].stops.some(s=>s.sourceId===restaurant.id)));
  for (const key of ['reason','photos','author_name','owner_id','request_id']) assert.equal(key in restaurant,false);
  rows = [row(100,{name:'새 디저트 가게',category:'디저트'})];
  const updated = await f.load();
  assert.equal(updated.length,1);
  assert.equal(model.normalizeData(updated,[])[0].kind,'cafe');
});

test('guest, anonymous and stale sessions never expose member rows, even after a page resolves', async () => {
  const never = () => { throw Error('unexpected RPC'); };
  for (const user of [{id:'member',is_anonymous:true},{id:'other'}]) {
    const f=fixture(never,user); assert.equal((await f.load()).length,0);
    assert.equal(f.calls.length,0);
  }
  const guest=fixture(never);
  guest.context.userId=null;
  assert.equal((await guest.load()).length,0);
  assert.equal(guest.calls.length,0);

  let release;
  const switched=fixture(()=>new Promise(resolve=>{ release=resolve; }));
  const pending=switched.load();
  await new Promise(resolve=>setImmediate(resolve));
  switched.changeRoom();
  release(page([row(8)],1,0));
  assert.equal((await pending).length,0);
});

test('region listings above the RPC offset limit are paged by category; partial failures are not returned', async () => {
  const f=fixture(({p_category,p_offset})=>{
    if (!p_category) return page([row(7)],10100,p_offset);
    const rows=p_category==='분식'?[row(22,{category:p_category})]:[];
    return page(rows,rows.length,p_offset);
  });
  const result=await f.load();
  assert.equal(f.calls.length,8);
  assert.equal(result.length,1);
  assert.equal(result[0].name,'가게 22');
  const failed=fixture(({p_offset})=>p_offset===0?page(Array.from({length:50},(_,i)=>row(i)),51,0):{error:new Error('offline')});
  await assert.rejects(failed.load(),/offline/);
});
