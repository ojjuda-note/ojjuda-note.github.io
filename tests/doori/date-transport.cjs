'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const transport=require('../../features/doori/date-transport.js');
const sourceUrl='https://data.kric.go.kr/rips/M_01_01/detail.do?id=32';
const data={sourceUrl,dataDate:'2026-06-18',stations:[
  {id:'a',name:'시청',lines:['서울 1호선'],lat:37.5657,lng:126.9770},
  {id:'b',name:'시청',lines:['서울 2호선'],lat:37.5658,lng:126.9768},
  {id:'c',name:'시청',lines:['먼 노선'],lat:35.1,lng:129.1},
  {id:'d',name:'예정역',lines:['예정선'],lat:37.5657,lng:126.9770,status:'planned'}
]};
test('nearby official station records merge interchange lines without inventing a route',()=>{
  const [place]=transport.enrichPlaces([{id:'p',lat:37.566,lng:126.978}],data);
  assert.equal(place.transitAccess.length,1);
  assert.equal(place.transitAccess[0].name,'시청역');
  assert.deepEqual(place.transitAccess[0].lines,['서울 1호선','서울 2호선']);
  assert(place.transitAccess[0].distanceKm<0.1);
  assert(!('route' in place.transitAccess[0]));
});
test('unknown, approximate or distant positions do not claim station access',()=>{
  for(const point of [{lat:null,lng:null},{lat:37.566,lng:126.978,geoApprox:true},{lat:33.5,lng:126.5}]){
    assert.deepEqual(transport.enrichPlaces([point],data)[0].transitAccess,[]);
  }
});
test('documented bus guidance survives enrichment without changing its source',()=>{
  const place={lat:37.566,lng:126.978,transitAccess:[{type:'bus',name:'시청 정류장',lines:['100'],note:'공식 안내',sourceUrl}]};
  const before=JSON.stringify(place),[result]=transport.enrichPlaces([place],data);
  assert.equal(result.transitAccess[0].type,'bus');
  assert.equal(result.transitAccess[0].note,'공식 안내');
  assert.equal(JSON.stringify(place),before);
});
test('missing sources and unsafe URLs cannot become route information',()=>{
  const places=[{lat:37.566,lng:126.978,transitAccess:[{type:'bus',lines:['100'],sourceUrl:'javascript:alert(1)'}]}];
  assert.deepEqual(transport.enrichPlaces(places,{stations:[{name:'시청',lines:['1호선'],lat:37.566,lng:126.978}]})[0].transitAccess,[]);
});
test('station aliases keep one station suffix and an unknown record date stays unknown',()=>{
  const [place]=transport.enrichPlaces([{lat:37.566,lng:126.978}],{...data,stations:[
    {name:'서울역(경의선)',lines:['경의중앙선'],lat:37.566,lng:126.978,dataDate:null}
  ]});
  assert.equal(place.transitAccess[0].name,'서울역(경의선)');
  assert.equal(place.transitAccess[0].dataDate,'');
});
test('verified passenger labels preserve raw rail names and leave ambiguous services unmapped',()=>{
  const [place]=transport.enrichPlaces([{lat:37.566,lng:126.978}],{...data,stations:[
    {name:'검증역',lines:['분당선','수인선','경원선'],lat:37.566,lng:126.978}
  ]});
  assert.deepEqual(place.transitAccess[0].lines,['분당선','수인선','경원선']);
  assert.deepEqual(place.transitAccess[0].displayLines,['수인분당선','경원선']);
});
