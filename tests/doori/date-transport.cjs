'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const maps=require('../../features/date-guide/model.js');
const M=require('../../features/doori/date-model.js');

test('directions use only the selected destination with encoded name and verified coordinates',()=>{
  const [p]=M.normalizeData([{id:'food',name:'한 끼 / 별&달',lat:36.35,lng:127.42}]);
  const url=new URL(maps.routeUrl([p]));
  assert.equal(url.origin,'https://map.kakao.com');
  assert.equal(url.pathname,'/link/to/'+encodeURIComponent(p.name)+',36.35,127.42');
  assert.equal(url.search,'');
});
test('an unmapped location has an address search but cannot create false directions',()=>{
  const [p]=M.normalizeData([],[{name:'겨울 잔치',address:'대전 중구',lat:null,lng:null}]);
  assert.equal(maps.routeUrl([p]),'');
  assert.equal(decodeURIComponent(maps.mapSearchUrl(p)),'https://map.kakao.com/link/search/겨울 잔치 대전 중구');
});
