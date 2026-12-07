'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = fs.readFileSync(require.resolve('../../features/doori/date-arrivals.js'),'utf8');
const sourceUrl = 'https://www.data.go.kr/';
const region = '충북', city = '청주시';
const fixtures = [
  {name:'가역', region:'충청북도', city, address:'충청북도 청주시 흥덕구 역로 10', lat:36.6, lng:127.4, type:'rail', sourceUrl},
  {name:'나터미널', region, city, address:'충청북도 청주시 상당구 길 20', lat:36.6, lng:127.5, type:'bus-terminal', sourceUrl},
  {name:'서울역', region:'서울', city:'용산구', lat:37.55, lng:126.97, type:'rail', sourceUrl}
];
function api() {
  const context = {dooriDateArrivalHubs:[...fixtures, fixtures[0], {...fixtures[0],name:'미확인역',sourceUrl:''}]};
  vm.runInNewContext(script,context);
  return context.dooriDateArrivals;
}
const km = (a,b) => Math.hypot(a.lat-b.lat,a.lng-b.lng)*100;
const options = {region, city, range:'long', transport:'walk'};
const stop = (id,kind,lng,extra={}) => ({id,kind,name:id,region,city,lat:36.6,lng,...extra});
const catalog = [
  stop('식당A','food',127.403), stop('전시','unique',127.406,{theme:'art'}),
  stop('식당B','food',127.501), stop('산책','walk',127.503)
];
const match = (p,id) => p.theme === id;

test('only local published rail and terminal records are offered for long transit or walking dates', () => {
  const {arrivalHubs} = api();
  assert.deepEqual(Array.from(arrivalHubs('충청북도',city,'traffic','long'),h=>h.id),['rail:충북:가역','bus-terminal:충북:나터미널']);
  const [hub] = arrivalHubs(region,'충북 청주시 흥덕구','walk','long');
  assert.equal(hub.kind,'arrival');
  assert.equal(hub.region,region);
  assert.equal(hub.type,'rail');
  assert.equal(hub.sourceUrl,sourceUrl);
  assert.equal(arrivalHubs(region,'청주시 청원구','walk','long').length,0);
  for (const [transport,range] of [['car','long'],['walk','auto'],['traffic','short']]) {
    assert.equal(arrivalHubs(region,city,transport,range).length,0);
  }
  assert.equal(arrivalHubs('전체','','walk','long').length,0);
});

test('an official explicit hub is honored, while a manual origin or stale selection cannot silently move', () => {
  const {chooseArrivalHub} = api(), explicit = {...options, arrivalHubId:'rail:충북:가역'};
  assert.equal(chooseArrivalHub(explicit,[],match,km)?.name,'가역');
  assert.equal(chooseArrivalHub({...explicit,origin:{lat:36.7,lng:127.4}},catalog,match,km),null);
  for (const arrivalHubId of ['rail:충북:미확인역','rail:서울:서울역']) {
    assert.equal(chooseArrivalHub({...options,arrivalHubId},catalog,match,km),null);
  }
  assert.equal(chooseArrivalHub({...explicit,range:'short'},catalog,match,km),null);
});

test('selection favors a compact meal-and-visit pair, or a pair near requested stops and matching the theme', () => {
  const {chooseArrivalHub} = api();
  const manyMeals = Array.from({length:30},(_,i)=>stop('식당'+i,'food',127.404));
  const rows = [...catalog,...manyMeals];
  assert.equal(chooseArrivalHub(options,rows,match,km)?.name,'나터미널');
  assert.equal(chooseArrivalHub({...options,seed:54},rows.slice().reverse(),match,km)?.name,'나터미널');
  assert.equal(chooseArrivalHub({...options,theme:'art'},rows,match,km)?.name,'가역');
  assert.equal(chooseArrivalHub({...options,theme:'art',requiredPlaceId:'산책'},rows,match,km)?.name,'나터미널');
  assert.equal(chooseArrivalHub({...options,region:'전체',stay:stop('숙소','stay',127.401)},rows,match,km)?.name,'가역');
  assert.equal(chooseArrivalHub({...options,requiredPlaceId:'등록 안 됨'},rows,match,km),null);
  assert.equal(chooseArrivalHub({...options,requiredPlace:catalog[1],stay:stop('숙소','stay',127.502)},rows,match,km),null);
  assert.equal(chooseArrivalHub({...options,region:'전체'},rows,match,km),null);
});

test('a hub needs two distinct, connected stops within reach of the chosen transport', () => {
  const {chooseArrivalHub} = api();
  const meal = stop('식당','food',127.408), across = stop('공원','walk',127.392);
  assert.equal(chooseArrivalHub(options,[meal],match,km),null);
  assert.equal(chooseArrivalHub(options,[meal,{...meal,kind:'cafe'}],match,km),null);
  assert.equal(chooseArrivalHub(options,[meal,across],match,km),null);
  assert.equal(chooseArrivalHub({...options,transport:'traffic'},[meal,across],match,km)?.name,'가역');
  const distant = [stop('식당2','food',127.424),stop('카페','cafe',127.425)];
  assert.equal(chooseArrivalHub(options,distant,match,km),null);
  assert.equal(chooseArrivalHub({...options,transport:'traffic'},distant,match,km)?.name,'가역');
  assert.equal(chooseArrivalHub(options,catalog,match,()=>null),null);
  assert.equal(chooseArrivalHub(options,[meal,{...across,region:'세종'}],match,km),null);
});
