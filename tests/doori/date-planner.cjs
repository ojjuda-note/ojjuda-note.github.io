'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const D=require('../../features/doori/discovery.js');
const M=require('../../features/doori/date-model.js');
const date='2026-12-14',next='2026-12-15';
const point={lat:36.35,lng:127.42,region:'대전',city:'중구',address:'대전 중구',sourceUrl:'https://example.org/place',status:'active'};
const place=(id,fields={})=>({...point,id,name:id,...fields});
const sources={certifiedRestaurants:'restaurants',festivals:'events',dateGuide:{places:'places',walks:'walks',drives:'drives',exclusions:'exclusions'}};
async function fixture(fail=[]){
  const data={restaurants:[place('먼 집',{lat:36.45}),place('가까운 집',{menu:['칼국수']}),place('주소만',{lat:null})],
    events:[place('지난 축제',{start:'2026-12-12',end:'2026-12-13'}),place('새 축제',{start:next,end:next}),place('취소',{status:'cancelled',start:date,end:next})],
    places:[place('전시관',{category:'unique'}),place('카페',{category:'cafe'})],exclusions:['제외'],walks:[place('산책'),place('제외')],drives:[]};
  return D.load(sources,p=>p,async key=>{if(fail.includes(key))throw Error();return data[key]||[];});
}
test('a single search covers restaurant menus, verified events and date places',async()=>{
  const {index}=await fixture(),find=o=>D.search(index,{now:date,...o}).map(x=>x.p.name);
  assert.deepEqual(find({q:'대전 칼국수'}),['가까운 집']);
  assert.deepEqual(find({kind:'event'}),['새 축제']);
  assert.deepEqual(find({kind:'event',date}),[]);
  assert.deepEqual(find({kind:'event',date:next}),['새 축제']);
  assert.deepEqual(find({kind:'date'}).sort(),['산책','전시관','카페'].sort());
  assert.deepEqual(find({region:'서울'}),[]);
  assert.deepEqual(find({kind:'food',point}),['가까운 집','먼 집','주소만']);
  assert.deepEqual(find({kind:'food',bounds:{contains:([lat])=>lat<36.4}}),['가까운 집']);
});
test('partial failures keep other categories, never bypass exclusions',async()=>{
  const data=await fixture(['events','exclusions']);
  assert.equal(data.failed.length,2);
  assert.deepEqual([...new Set(data.index.map(x=>x.kind))],['food']);
});
test('an expired or cancelled event cannot enter the itinerary',async()=>{
  const {all}=await fixture();
  assert.deepEqual(all.filter(x=>x.kind==='event'&&M.availableOn(x,next)).map(x=>x.name),['새 축제']);
});
test('fixed performances use the selected day and the next reachable show, never a guessed arrival',()=>{
  const event=place('무용 공연',{section:'performance',start:'2026-12-16',end:'2026-12-19',
    scheduleNote:'12/16 19:30, 12/17~18 11:00·19:30, 12/19 11:00·14:00, 총 7회'});
  const food=Array.from({length:10},(_,i)=>place('식당'+i,{lat:point.lat+i*.0001}));
  const all=M.normalizeData(food,[event]);
  const selected=all.find(p=>p.kind==='event');
  const opts={date:'2026-12-19',region:'대전',requiredPlaceId:selected.id,startTime:'12:00',endTime:'20:00',transport:'car',theme:'auto'};
  const times=M.createCourses(all,opts).flatMap(c=>c.days[0].stops.filter(p=>p.id===selected.id).map(p=>p.time));
  assert.ok(times.length);assert.deepEqual([...new Set(times)],['14:00']);
  const unscheduled={...selected,scheduleNote:'공식 홈페이지 참고'};
  assert.ok(M.availableOn(unscheduled,opts.date));
  assert.equal(M.filterCandidates([unscheduled],opts).length,0);
  assert.throws(()=>M.createCourses([...all.filter(p=>p.kind!=='event'),unscheduled],opts),/시작 시간/);
  const exhibition={...selected,name:'미술관 특별전',scheduleNote:'10:00~17:00'};
  assert.equal(M.filterCandidates([exhibition],opts).length,1);
});
test('reroll keeps a selected place, requires a majority of new stops and rejects empty days',()=>{
  const stop=(id,kind='food')=>({id,kind,sourceCollection:kind==='food'?'restaurants':'events'});
  const old={days:[{stops:[stop('a'),stop('b')]}]},fresh={days:[{stops:[stop('a'),stop('c','event')]}]};
  const used=new Set(['a','b']);
  assert.equal(D.choose([old,fresh],used,'a'),fresh);
  assert.equal(D.choose([old],used,'a'),undefined);
  assert.equal(D.choose([fresh],used,'b'),undefined);
  assert.equal(D.choose([{days:[...fresh.days,{stops:[]}]}],used,'a'),undefined);
});
test('the weather request contains no personal origin and cancellation stops planning',async()=>{
  const controller=new AbortController();
  const weather={getForecast:async options=>{assert.equal(options.origin,undefined);assert.equal(options.point,undefined);controller.abort();return {days:[]};}};
  await assert.rejects(D.itinerary([],{region:'대전',origin:point,date,days:7},new Set(),weather,controller.signal),e=>e.name==='AbortError');
});
test('seven days use real opening constraints, weather verification and distinct stops',async()=>{
  const restaurants=Array.from({length:60},(_,i)=>place('식당'+i,{lat:point.lat+i*.0001,category:i%3?'한식':'디저트'}));
  const walks=Array.from({length:30},(_,i)=>place('산책'+i,{lng:point.lng+i*.0001}));
  const all=M.normalizeData(restaurants,[],[],walks);
  let checked=false;
  const weather={getForecast:async()=>({days:[]}),verifyRouteAreas:async()=>{checked=true;return {areas:{}};}};
  const result=await D.itinerary(all,{region:'대전',date,days:7,transport:'car',startTime:'11:00',endTime:'20:00'},new Set(),weather,new AbortController().signal);
  assert.ok(checked);assert.equal(result.course.days.length,7);
  assert.equal(result.ids.length,new Set(result.ids).size);
  for(const day of result.course.days)for(const stop of day.stops)assert.ok(M.availableOn(stop,day.date));
});
