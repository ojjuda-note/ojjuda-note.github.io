'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const M=require('../../features/doori/date-model.js');

const day='2026-12-03';
const restaurant=(id,extra={})=>({id,name:id,category:'한식',region:'서울',district:'종로구',address:'서울 종로구',lat:37.57,lng:126.98,...extra});
const event=(id,extra={})=>({id,title:id,region:'서울',city:'종로구',lat:37.571,lng:126.981,start:day,end:'2026-12-06',status:'scheduled',...extra});
const options={date:day,days:1,region:'서울',city:'종로구',startTime:'12:00',endTime:'20:00',transport:'walk'};
const fixtures=()=>M.normalizeData({restaurants:Array.from({length:15},(_,i)=>restaurant('r'+i,{lat:37.57+i*.0002,lng:126.98+i*.0002})).concat(Array.from({length:8},(_,i)=>restaurant('c'+i,{category:'디저트',lat:37.571+i*.0002,lng:126.98+i*.0002})))}, {events:Array.from({length:4},(_,i)=>event('e'+i,{lat:37.572+i*.0002,lng:126.98+i*.0002}))});

test('calendar arithmetic rejects rollover dates and preserves month/year boundaries',()=>{
  assert.equal(M.validDate('2026-02-30'),false);
  assert.equal(M.validDate('2028-02-29'),true);
  assert.equal(M.addDays('2026-12-31',1),'2027-01-01');
  assert.equal(M.addDays('2026-02-30',1),null);
  assert.throws(()=>M.createCourses([],{...options,date:'2026-02-30'}),/날짜/);
  assert.throws(()=>M.createCourses([],{...options,startTime:'18:00',endTime:'17:00'}),/시간/);
});

test('normalization preserves missing coordinates and never turns null into a location',()=>{
  const p=M.normalizeData({restaurants:[restaurant('null',{lat:null,lng:null}),restaurant('half',{lat:37,lng:null}),restaurant('blank',{lat:'',lng:''}),restaurant('okay',{lat:'37.57',lng:'126.98'})]},{});
  assert.deepEqual(p.slice(0,3).map(x=>[x.lat,x.lng]),[[null,null],[null,null],[null,null]]);
  assert.equal(M.distanceKm(p[0],p[3]),null);
  assert.equal(M.filterCandidates(p,options).length,1);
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
  assert.deepEqual(M.filterCandidates(places,{...options,city:'서울 종로구'}).map(p=>p.name),['a']);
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

test('only confirmed in-range event dates and mapped locations enter automatic courses',()=>{
  const p=M.normalizeData({}, {events:[event('valid'),event('cancelled',{status:'cancelled'}),event('uncertain',{dateStatus:'undecided'}),event('planned',{locationStatus:'planned'}),event('future',{start:'2026-12-04'}),event('past',{end:'2026-12-02'}),event('null-date',{start:null}),event('reversed',{start:'2026-12-05',end:'2026-12-01'})]});
  assert.deepEqual(M.filterCandidates(p,options).map(x=>x.name),['valid']);
  assert.equal(M.availableOn(p[0],'2026-12-06'),true);
  assert.equal(M.availableOn(p[0],'2026-12-07'),false);
});

test('three course variants fit the selected time window and contain no invented prices',()=>{
  const courses=M.createCourses(fixtures(),options);
  assert.deepEqual(courses.map(x=>x.title),['맛집 중심','축제 중심','여유롭게']);
  for(const course of courses){
    assert.ok(course.days[0].stops.length>=2);
    let lastEnd=720;
    for(const s of course.days[0].stops){
      const at=M.timeMinutes(s.time,0);
      assert.ok(at>=lastEnd);
      assert.ok(at+s.duration<=1200);
      assert.equal(s.timeIsPlanned,true);
      assert.equal(s.travelIsEstimate,true);
      assert.equal(s.priceNote,'');
      lastEnd=at+s.duration;
    }
    assert.equal(course.budgetVerified,false);
  }
});

test('multi-day courses do not repeat food, cafés or events, but keep the chosen overnight stay',()=>{
  const stay={id:'hotel',name:'예약한 숙소',lat:37.5701,lng:126.98,address:'서울 종로구'};
  const courses=M.createCourses(fixtures(),{...options,days:3,stay});
  for(const course of courses){
    assert.equal(course.days.length,3);
    const visits=course.days.flatMap(x=>x.stops).filter(x=>x.kind!=='stay');
    assert.equal(visits.length,new Set(visits.map(x=>x.id)).size);
    assert.equal(course.days[0].stops.at(-1).id,'hotel');
    assert.equal(course.days[1].stops.at(-1).id,'hotel');
    assert.equal(course.days[2].stops.some(s=>s.kind==='stay'),false);
    assert.equal(course.days[1].origin.id,'hotel');
    assert.deepEqual(course.anchor,{lat:stay.lat,lng:stay.lng});
  }
});

test('walking routes never fill sparse days with distant places or fabricated venues',()=>{
  const p=M.normalizeData({restaurants:[restaurant('close'),restaurant('far',{lat:37.67,lng:127.08,category:'디저트'})]},{});
  const courses=M.createCourses(p,{...options,origin:{lat:37.57,lng:126.98},days:2});
  for(const course of courses){
    assert.equal(course.days.flatMap(x=>x.stops).some(x=>x.name==='far'),false);
    assert.ok(course.days.flatMap(x=>x.warnings).some(x=>x.includes('숙소')));
    assert.ok(course.days.flatMap(x=>x.stops).every(x=>x.name==='close'));
  }
  const empty=M.createCourses([],options);
  assert.ok(empty.every(x=>x.days[0].stops.length===0&&x.warnings[0].includes('부족')));
});

test('explicit evening operating windows prevent afternoon visits and insufficient windows are skipped',()=>{
  const p=M.normalizeData({restaurants:[restaurant('food'),restaurant('cafe',{category:'디저트'})]}, {events:[event('빛축제',{scheduleNote:'17:00~22:00'}),event('too-late',{scheduleNote:'23:00~23:50'})]});
  const courses=M.createCourses(p,options);
  for(const c of courses){
    const light=c.days[0].stops.find(x=>x.name==='빛축제');
    if(light)assert.ok(M.timeMinutes(light.time,0)>=1020);
    assert.equal(c.days[0].stops.some(x=>x.name==='too-late'),false);
  }
});

test('a replacement preserves the input and other stops, and cannot repeat a chosen place',()=>{
  const p=fixtures(),course=M.createCourses(p,options)[0],before=JSON.stringify(course);
  const result=M.replaceStop(p,course,{dayIndex:0,stopIndex:0,options});
  assert.equal(result.changed,true);
  assert.equal(JSON.stringify(course),before);
  assert.notEqual(result.course.days[0].stops[0].id,course.days[0].stops[0].id);
  const ids=result.course.days.flatMap(x=>x.stops.map(s=>s.id));
  assert.equal(ids.length,new Set(ids).size);
  assert.deepEqual(result.course.days[0].stops.slice(1).map(x=>x.id),course.days[0].stops.slice(1).map(x=>x.id));
});

test('replacement reports a real empty result without changing the original course',()=>{
  const p=M.normalizeData({restaurants:[restaurant('one')]},{}),course=M.createCourses(p,options)[0];
  const result=M.replaceStop(p,course,{dayIndex:0,stopIndex:0,options});
  assert.equal(result.changed,false);assert.equal(result.course,course);assert.match(result.reason,/다른 장소/);
});

test('production data supports a coordinate-backed Korean course without duplicate stops',()=>{
  const root=path.resolve(__dirname,'../..');
  const restaurants=JSON.parse(fs.readFileSync(path.join(root,'games/certified-restaurants/restaurants.json')));
  const events=JSON.parse(fs.readFileSync(path.join(root,'games/festival-schedule/events.json')));
  const places=M.normalizeData(restaurants,events),courses=M.createCourses(places,{...options,city:'',transport:'traffic'});
  assert.ok(places.length>100);
  assert.ok(courses.some(course=>course.days[0].stops.length>1));
  for(const course of courses)for(const currentDay of course.days){
    assert.ok(currentDay.stops.every(M.hasCoordinates));
    assert.equal(currentDay.stops.length,new Set(currentDay.stops.map(s=>s.id)).size);
    assert.ok(currentDay.stops.filter(s=>s.kind==='event').every(s=>M.availableOn(s,currentDay.date)));
  }
});
