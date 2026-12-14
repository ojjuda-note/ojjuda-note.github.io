'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const M=require('../../features/doori/date-model.js');

const day='2026-12-03';
const restaurant=(id,extra={})=>({id,name:id,category:'한식',region:'서울',district:'종로구',address:'서울 종로구',lat:37.57,lng:126.98,...extra});
const event=(id,extra={})=>({id,title:id,region:'서울',city:'종로구',lat:37.571,lng:126.981,start:day,end:'2026-12-06',status:'scheduled',...extra});

test('calendar arithmetic rejects rollover dates and preserves month/year boundaries',()=>{
  assert.equal(M.validDate('2026-02-30'),false);
  assert.equal(M.validDate('2028-02-29'),true);
  assert.equal(M.addDays('2026-12-31',1),'2027-01-01');
  assert.equal(M.addDays('2026-02-30',1),null);
});

test('normalization preserves missing coordinates and never turns null into a location',()=>{
  const p=M.normalizeData({restaurants:[restaurant('null',{lat:null,lng:null}),restaurant('half',{lat:37,lng:null}),restaurant('blank',{lat:'',lng:''}),restaurant('okay',{lat:'37.57',lng:'126.98'})]},{});
  assert.deepEqual(p.slice(0,3).map(x=>[x.lat,x.lng]),[[null,null],[null,null],[null,null]]);
  assert.equal(M.distanceKm(p[0],p[3]),null);
  assert.equal(p.filter(M.hasCoordinates).length,1);
  assert.equal(M.normalizeData({restaurants:[restaurant('same'),restaurant('same')]},{}).length,1);
});

test('unsafe source URLs and malformed rows are discarded',()=>{
  const p=M.normalizeData({restaurants:[null,{},restaurant('unsafe',{sourceUrl:'javascript:alert(1)'})]},{});
  assert.equal(p.length,1);
  assert.equal(p[0].sourceUrl,'');
  assert.equal(M.safeUrl('https://user:password@example.com/'),'');
  assert.equal(M.safeUrl('https://example.com/'),'https://example.com/');
});

test('city normalization keeps one administrative hierarchy and removes vague or combined areas',()=>{
  assert.equal(M.normalizeCity('서울 종로구','서울'),'종로구');
  assert.equal(M.normalizeCity('서울시 용산구','서울특별시'),'용산구');
  assert.equal(M.normalizeCity('서울특별시 영등포구','서울'),'영등포구');
  assert.equal(M.normalizeCity('경기도 성남시 분당구','경기'),'성남시 분당구');
  assert.equal(M.normalizeCity('포항시 기북면','경북'),'포항시');
  assert.equal(M.normalizeCity('의정부','경기'),'의정부시');
  assert.equal(M.normalizeCity('조치원읍','세종'),'조치원읍');
  for(const area of ['서울','서울시','서울 전역','종로구 등','강남구등','종로구·송파구','종로구 송파구','서울 일대','미정']) {
    assert.equal(M.normalizeCity(area,'서울'),'');
  }
  const places=M.normalizeData({restaurants:[restaurant('a',{district:'서울 종로구'}),restaurant('b',{district:'종로구 등'})]},{});
  assert.deepEqual(places.map(p=>p.city),['종로구','']);
  assert.deepEqual(places.filter(p=>p.city===M.normalizeCity("서울 종로구","서울")).map(p=>p.name),['a']);
});

test('visitor information prefers official pages and guides over coordinate source JSON',()=>{
  const coordinateSource={url:'https://github.com/ojjuda-note/repo/blob/main/places.json'};
  const places=M.normalizeData({restaurants:[
    restaurant('guide',{coordinateSource,addressSourceUrl:'https://example.com/address',guides:[{sourceUrl:'https://example.com/guide'}]}),
    restaurant('official',{officialUrl:'https://example.com/official',sourceUrl:'https://example.com/source',guides:[{sourceUrl:'https://example.com/guide'}]}),
    restaurant('broadcast',{coordinateSource,broadcasts:[{sourceUrl:'https://example.com/broadcast'}]}),
    restaurant('json-only',{coordinateSource,sourceUrl:'https://example.com/data.json'})
  ]},{});
  assert.deepEqual(places.map(p=>p.sourceUrl),['https://example.com/guide','https://example.com/official','https://example.com/broadcast','']);
});

test('only confirmed in-range event dates and mapped locations are available',()=>{
  const p=M.normalizeData({}, {events:[event('valid'),event('cancelled',{status:'cancelled'}),event('uncertain',{dateStatus:'undecided'}),event('planned',{locationStatus:'planned'}),event('future',{start:'2026-12-04'}),event('past',{end:'2026-12-02'}),event('null-date',{start:null}),event('reversed',{start:'2026-12-05',end:'2026-12-01'})]});
  assert.deepEqual(p.filter(place=>M.availableOn(place,day)).map(x=>x.name),['valid']);
  assert.equal(M.availableOn(p[0],'2026-12-06'),true);
  assert.equal(M.availableOn(p[0],'2026-12-07'),false);
});
const walkPlace=(id,extra={})=>({id,name:id,region:'서울',city:'종로구',address:'서울 종로구',lat:37.572,lng:126.98,
  sourceUrl:'https://example.com/official-park',sourceCheckedAt:day,suggestedStayMinutes:40,...extra});
const railAccess=(station,line='서울 1호선',distanceKm=.1)=>({type:'subway',station,name:station+'역',lines:[line],distanceKm,
  sourceUrl:'https://example.com/official-stations',sourceCheckedAt:day});

test('walking and transport metadata retain published evidence without inventing parking availability',()=>{
  const p=M.normalizeData({restaurants:[restaurant('no-parking-evidence',{accessNote:'주차비 지원 없음',parkingStatus:'available'})]}, {},
    {walks:[walkPlace('park',{pathDistanceKm:.95,parkingStatus:'available',parkingNote:'공영주차장 안내',
      transitAccess:[{...railAccess('입구'),distanceKm:undefined,distanceM:250,note:'2번 출구'},
        {...railAccess('unsafe'),sourceUrl:'javascript:alert(1)',lines:[1,null]}]}),walkPlace('unsourced',{sourceUrl:''}),
      walkPlace('unmapped',{lat:null,lng:null})]});
  assert.equal(p[0].parkingStatus,'unknown');
  const park=p.find(place=>place.name==='park');
  assert.equal(park.kind,'walk');assert.equal(park.suggestedStayMinutes,40);assert.equal(park.pathDistanceKm,.95);
  assert.equal(park.transitAccess.length,1);
  assert.equal(park.transitAccess[0].distanceKm,.25);assert.equal(park.transitAccess[0].note,'2번 출구');
  assert.equal(park.parkingStatus,'available');
});

const guidePlace=(id,category='unique',extra={})=>({id,name:id,category,region:'서울',city:'종로구',address:'서울 종로구 체험길 12',
  lat:37.571,lng:126.981,summary:'공식 체험 안내',status:'active',sourceUrl:'https://example.com/experience',
  sourceCheckedAt:day,suggestedStayMinutes:60,bookingNote:'사전 예약 필요 · 예약처에서 가능 여부 확인',...extra});

test('six published museum schedules close on Monday without treating holiday words as Sunday',()=>{
  const data=JSON.parse(fs.readFileSync(path.join(__dirname,'../../features/date-guide/places.json')));
  const places=M.normalizeData({},{},{},data);
  const ids=['date-seoul-craft-museum','date-national-science-museum','date-gwangju-museum-art',
    'date-presidential-archives-sejong','date-jangsaengpo-whale-museum','date-samrye-culture-village'];
  for(const publicId of ids) {
    const target=places.find(place=>place.publicId===publicId),raw=data.places.find(place=>place.id===publicId);
    assert.ok(target,publicId);
    assert.equal(M.availableOn(target,'2026-12-06'),true,target.name+' Sunday');
    assert.equal(M.availableOn(target,'2026-12-07'),false,target.name+' Monday');
    assert.equal(M.availableOn(target,'2026-12-08'),true,target.name+' Tuesday');
    assert.equal(target.scheduleNote,raw.scheduleNote);
    assert.equal(target.bookingNote,raw.bookingNote);
  }
});

test('weekly closure lists stay compatible while dates and holiday exceptions remain unguessed',()=>{
  const cases=[
    ['매주 월요일 휴무','월'],['매주월요일휴관','월'],['월·화 휴관','월화'],
    ['매주 화ㆍ목요일 휴무','화목'],['월~수 휴무','월화수'],['일요일 휴관','일'],
    ['월요일과 화요일 휴관','월화'],['월요일 정상 운영, 화요일 휴무','화'],
    ['월요일·1월1일/설·추석 당일 휴관','월'],['월요일·법정공휴일 휴관','월'],
    ['1월 1일 휴관',''],['설날과 추석 당일 휴관',''],['법정공휴일 휴관',''],
    ['월요일이 공휴일이면 다음 날 휴관',''],['매월 첫째 월요일 휴관',''],
    ['월요일 휴관하지 않아요. 연중무휴.',''],['월요일 휴무 없음','']
  ];
  for(const [scheduleNote,closedDays] of cases)for(let offset=0;offset<7;offset++) {
    const date=M.addDays('2026-12-06',offset),weekday='일월화수목금토'[offset];
    assert.equal(M.availableOn({kind:'food',scheduleNote},date),!closedDays.includes(weekday),scheduleNote+' '+weekday);
  }
});

test('confirmed closure dates and every Wednesday are unavailable without reopening a closed place',()=>{
  const extra={closedDates:['2027-01-05','2027-01-06'],closedWeekdays:[{day:3,weeks:[1,2,3,4,5]}],
    scheduleNote:'수요일 정기휴무. 2027년 1월 5~6일 임시휴업·정기휴무.'};
  const places=M.normalizeData({},{},{},{places:[guidePlace('spa','unique',extra),
    guidePlace('still-closed','unique',{...extra,status:'temporarily_closed'})]});
  for(const [date,available] of [['2027-01-04',true],['2027-01-05',false],['2027-01-06',false],
    ['2027-01-07',true],['2027-01-13',false],['2027-03-31',false]]) {
    assert.equal(M.availableOn(places[0],date),available,date);
  }
  assert.equal(M.availableOn(places[1],'2027-01-07'),false,'a passed closure date does not override the listing status');
  const malformed=M.normalizeData({},{},{},{places:[guidePlace('invalid-dates','unique',{
    closedDates:['2027-01-05','2027-01-05','2027-02-30',null,'2027-1-6']})]})[0];
  assert.deepEqual(malformed.closedDates,['2027-01-05']);
  assert.equal(M.availableOn(malformed,'2027-03-02'),true,'an impossible date must not roll over into another closure');
});

test('last weekday closures follow four- and five-occurrence months while integer weeks remain distinct',()=>{
  const [last,firstThird,fifth]=M.normalizeData({},{},{walks:[
    walkPlace('last-monday',{closedWeekdays:[{day:1,weeks:['last']}],scheduleNote:'매월 마지막 월요일 휴무.'}),
    walkPlace('first-third',{closedWeekdays:[{day:1,weeks:[1,3]}]}),
    walkPlace('fifth-monday',{closedWeekdays:[{day:1,weeks:[5]}]})
  ]});
  for(const date of ['2026-12-28','2027-01-25','2027-03-29'])
    assert.equal(M.availableOn(last,date),false,date+' last Monday');
  for(const date of ['2026-12-07','2026-12-21','2027-01-18','2027-03-22','2027-03-30'])
    assert.equal(M.availableOn(last,date),true,date+' remains available');
  assert.equal(M.availableOn(firstThird,'2026-12-07'),false,'first Monday');
  assert.equal(M.availableOn(firstThird,'2026-12-21'),false,'third Monday');
  assert.equal(M.availableOn(firstThird,'2026-12-14'),true,'second Monday');
  assert.equal(M.availableOn(firstThird,'2026-12-28'),true,'fourth Monday');
  assert.equal(M.availableOn(fifth,'2026-12-28'),true,'the last Monday is not always the fifth');
  assert.equal(M.availableOn(fifth,'2027-03-29'),false,'fifth Monday');
});

const driveGuide=(id,extra={})=>({id,name:id+' 드라이브',category:'drive',region:'서울',city:'종로구',
  status:'active',sourceUrl:'https://example.com/drive/'+id,sourceCheckedAt:day,
  routeNote:'방문지 순서이며 실제 도로 형상이 아니에요.',
  route:[{name:id+' 전망대',address:'서울 종로구 풍경길 1',lat:37.571,lng:126.981,sourceUrl:'https://example.com/point/a'},
    {name:id+' 공원',address:'서울 종로구 풍경길 2',lat:37.57101,lng:126.98101,sourceUrl:'https://example.com/point/b'}],...extra});

test('the exclusion manifest removes date cafes, experiences, walks and complete drive entries without editing sources',()=>{
  const walks={walks:[walkPlace('hidden-walk'),walkPlace('visible-walk')]};
  const guide={places:[guidePlace('hidden-cafe','cafe'),guidePlace('hidden-unique'),guidePlace('visible-unique')],
    drives:[driveGuide('hidden-drive'),driveGuide('visible-drive')],
    exclusions:['hidden-walk','hidden-cafe','hidden-unique','hidden-drive'].map(id=>({id,catalog:'restaurants'}))};
  const before=JSON.stringify({walks,guide});
  const places=M.normalizeData({restaurants:[restaurant('hidden-cafe')]},{},walks,guide);
  assert.equal(JSON.stringify({walks,guide}),before);
  assert.ok(places.some(place=>place.id==='food:hidden-cafe'),'an exclusion applies to the independent date entry, not its source restaurant');
  assert.equal(places.filter(place=>place.kind!=='food').some(place=>/hidden/.test(place.sourceId)),false);
  assert.equal(places.filter(place=>place.kind==='drive').length,2);
  assert.ok(places.some(place=>place.publicId==='visible-unique'));
});

test('drive candidates keep verified points and course order while applying hours and city only to the named point',()=>{
  const guide=driveGuide('source',{region:'전북',city:'부안군',scheduleNote:'전시관 공식 안내: 10:00~17:30. 매주 월요일 휴관.',
    parkingNote:'공원은 주차 안내를 확인해 주세요.',
    route:[{name:'전시관',address:'전북특별자치도 부안군 변산면 새만금로 6',lat:35.69,lng:126.55,sourceUrl:'https://example.com/museum'},
      {name:'공원',address:'전북특별자치도 김제시 진봉면 새만금로 1502',lat:35.81,lng:126.48,sourceUrl:'https://example.com/park'},
      {name:'미확인 좌표',address:'전북',lat:null,lng:null,sourceUrl:'https://example.com/unknown'}]});
  const places=M.normalizeData({},{},{},{drives:[guide,driveGuide('closed',{status:'closed'}),driveGuide('unsafe',{sourceUrl:'javascript:alert(1)'})]});
  assert.equal(places.length,2);
  assert.deepEqual(places.map(place=>place.city),['부안군','김제시']);
  assert.deepEqual(places.map(place=>place.driveRouteIndex),[0,1]);
  assert.deepEqual(places[1].driveRouteNames,guide.route.map(point=>point.name));
  assert.equal(places[0].scheduleNote,guide.scheduleNote);assert.equal(places[1].scheduleNote,'');
  assert.equal(M.availableOn(places[0],'2026-12-07'),false);assert.equal(M.availableOn(places[1],'2026-12-07'),true);
  assert.ok(places.every(place=>place.parkingStatus==='unknown'&&!place.parkingNote));
  assert.ok(places.every(place=>place.driveParkingNote===guide.parkingNote));
  assert.ok(places.every(place=>!('geometry' in place)&&!('distanceKm' in place)));
});

test('published date data excludes duplicate venues and preserves official drive coordinates',()=>{
  const read=file=>JSON.parse(fs.readFileSync(path.join(__dirname,'../../'+file)));
  const drives=read('features/date-guide/drives.json').drives,exclusions=read('features/date-guide/exclusions.json').exclusions;
  const places=M.normalizeData({},{},read('features/doori/walks.json'),{...read('features/date-guide/places.json'),drives,exclusions});
  const expected=drives.filter(drive=>drive.status==='active'&&!exclusions.some(item=>item.id===drive.id))
    .flatMap(drive=>drive.route).filter(point=>Number.isFinite(point.lat)&&Number.isFinite(point.lng));
  assert.equal(places.filter(place=>place.kind==='drive').length,expected.length);
  for(const point of places.filter(place=>place.kind==='drive')) {
    const source=drives.find(drive=>drive.id===point.driveId).route[point.driveRouteIndex];
    assert.deepEqual([point.name,point.address,point.lat,point.lng,point.sourceUrl],[source.name,source.address,source.lat,source.lng,source.sourceUrl]);
  }
  assert.ok(places.every(place=>!exclusions.some(item=>item.id===(place.driveId||place.publicId||place.sourceId))));
  for(const status of ['unverified','removed','closed','temporarily_closed']) {
    const walk=M.normalizeData({},{},{walks:[walkPlace('inactive',{status})]})[0];
    assert.equal(M.availableOn(walk,day),false);
  }
});
