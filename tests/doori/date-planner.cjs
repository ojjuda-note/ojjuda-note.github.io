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
test('an expired or cancelled event cannot appear on the map',async()=>{
  const {index}=await fixture();
  assert.deepEqual(index.map(row=>row.p).filter(x=>x.kind==='event'&&M.availableOn(x,next)).map(x=>x.name),['새 축제']);
});
test('only published map sources are fetched',async()=>{
  const requested=[];
  await D.load(sources,p=>p,async key=>{requested.push(key);return [];});
  assert.deepEqual(requested.sort(),['drives','events','exclusions','places','restaurants','walks']);
  assert.equal(D.itinerary,undefined);
  assert.equal(M.createCourses,undefined);
});
test('named venues without coordinates are searchable by event tags but stay off the map',async()=>{
  const event=(id,fields)=>place(id,{lat:null,lng:null,address:'',venue:'온천공원',locationStatus:'unmapped',
    start:date,end:next,status:'scheduled',tags:['유성 크리스마스 축제'],...fields});
  const events=[event('빛의 거리'),event('미확정',{locationStatus:'undecided',venue:'장소 미정'}),
    event('빈 장소',{venue:''}),event('취소',{status:'cancelled'}),event('종료',{start:'2026-12-12',end:'2026-12-13'})];
  const {index}=await D.load(sources,p=>p,async key=>key==='events'?events:[]);
  const find=o=>D.search(index,{kind:'event',now:date,point,...o});
  for(const q of ['온천공원','유성 크리스마스 축제','유성크리스마스축제']){
    assert.deepEqual(find({q}).map(x=>[x.p.name,x.km]),[['빛의 거리',null]]);
  }
  assert.deepEqual(find({bounds:{contains:()=>true}}),[]);
  assert.deepEqual(find({date:'2026-12-16'}),[]);
});
