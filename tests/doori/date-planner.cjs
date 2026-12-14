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
test('restaurant and event albums never cross collections, moves or similarly named branches',async()=>{
  const shared={id:'same',name:'별빛',address:'대전 중구 길 5',venue:'빛 공원'};
  const {index}=await D.load(sources,p=>p,async key=>['restaurants','events','places'].includes(key)
    ?[place('same',{...shared,category:'cafe',start:date,end:next})]:[]);
  const pic={file:'11/2211_image2_1.jpg',title:'겨울',type:1,preview:true};
  const catalog={sourceCheckedAt:date,restaurants:{same:{name:'별빛',location:shared.address,album:'101'}},
    events:{same:{name:'별빛',location:shared.venue,album:'202',venueOnly:true}},albums:{
      101:[pic,pic,{...pic,file:'11/3311_image2_1.jpg',type:4},{...pic,file:'../bad.jpg'}],
      202:[{...pic,file:'11/4411_image2_1.jpg',type:3}]}};
  const food=index.find(x=>x.kind==='food').p;
  for(const change of [{name:'다른 지점'},{address:'다른 주소'}]){
    const moved={...food,...change};
    D.attachPhotos(moved,catalog);
    assert.equal(moved.photos,undefined);
  }
  for(const {p} of index)D.attachPhotos(p,catalog);
  assert.equal(food.photos.length,1);
  assert.match(food.photos[0].thumbnailUrl,/2211_image3_1.jpg$/);
  assert.match(food.photos[0].sourceUrl,/contentId=101&/);
  const event=index.find(x=>x.kind==='event').p;
  assert.equal(event.photoLabel,'행사장');
  assert.match(event.photos[0].license,/제3유형/);
  assert.match(event.photos[0].url,/4411_image2_1.jpg$/);
  assert.ok(!index.find(x=>x.kind==='date').p.photos?.length);
});
test('every published outing photo has a valid source, license and gallery entry',()=>{
  const catalog=require('../../features/doori/catalog-photos.json');
  for(const collection of ['restaurants','events']){
    const entries=Object.entries(catalog[collection]);
    assert.ok(entries.length);
    for(const [sourceId,entry] of entries){
      const p={sourceId,sourceCollection:collection,name:entry.name,kind:collection==='events'?'event':'food',
        address:entry.location,venue:entry.location};
      D.attachPhotos(p,catalog);
      assert.ok(p.photos?.length,sourceId);
      assert.equal(p.photos.length,catalog.albums[entry.album].length,sourceId);
      for(const photo of p.photos){
        assert.ok(photo.title&&photo.sourceCheckedAt&&photo.credit);
        assert.equal(new URL(photo.url).hostname,'tong.visitkorea.or.kr');
        assert.match(photo.licenseUrl,/licenseType[13]\.do$/);
      }
    }
  }
});
