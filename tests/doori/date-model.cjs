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
  assert.deepEqual(result.course.days.map(d=>({date:d.date,stops:d.stops.map(s=>({time:s.time,duration:s.duration,slot:s.slot}))})),
    course.days.map(d=>({date:d.date,stops:d.stops.map(s=>({time:s.time,duration:s.duration,slot:s.slot}))})));
});

test('replacement reports a real empty result without changing the original course',()=>{
  const p=M.normalizeData({restaurants:[restaurant('one')]},{}),course=M.createCourses(p,options)[0];
  const result=M.replaceStop(p,course,{dayIndex:0,stopIndex:0,options});
  assert.equal(result.changed,false);assert.equal(result.course,course);assert.match(result.reason,/다른 장소/);
});

function fixedStop(id,kind,time,duration,lat=37.57,lng=126.98,extra={}) {
  return {id,name:id,kind,region:'서울',city:'종로구',lat,lng,time,duration,
    slot:kind==='stay'?'stay':kind==='cafe'?'cafe':kind==='event'?'visit':'lunch',
    timeIsPlanned:true,durationIsPlanned:true,travelDistanceKm:0,travelEstimateMinutes:0,travelIsEstimate:true,...extra};
}
function fixedCourse(stops,otherDays=[]) {
  return {id:'test',title:'고정 코스',anchor:{lat:37.57,lng:126.98},transport:'walk',warnings:[],
    days:[{date:day,origin:null,stops,warnings:[],travelDistanceKm:0},...otherDays]};
}
const fixedSchedule=course=>course.days.map(d=>({date:d.date,stops:d.stops.map(s=>({time:s.time,duration:s.duration,slot:s.slot}))}));
const withoutTravel=stop=>Object.fromEntries(Object.entries(stop).filter(([key])=>!key.startsWith('travel')));

test('automatic replacement skips alternatives already shown in the same slot',()=>{
  const coffee=fixedStop('coffee','cafe','13:00',45);
  const first=fixedStop('first','cafe','13:00',45,37.5702);
  const second=fixedStop('second','cafe','13:00',45,37.5703);
  const course=fixedCourse([coffee]),settings={dayIndex:0,stopIndex:0,options};
  const next=M.replaceStop([first,second],course,{...settings,excludeReplacementIds:['first']});
  assert.equal(next.course.days[0].stops[0].id,'second');
  const exhausted=M.replaceStop([first,second],next.course,{...settings,excludeReplacementIds:['first','coffee']});
  assert.equal(exhausted.changed,false);
});
test('a farther replacement is rejected instead of pushing the selected and following visits later',()=>{
  const course=fixedCourse([
    fixedStop('lunch','food','12:00',60),fixedStop('coffee','cafe','13:05',45,37.571),fixedStop('later','food','14:00',60,37.572)
  ]),before=JSON.stringify(course);
  const far=fixedStop('too-far','cafe','00:00',999,37.58);
  const result=M.replaceStop([far],course,{dayIndex:0,stopIndex:1,options,replacement:far});
  assert.equal(result.changed,false);
  assert.equal(result.course,course);assert.equal(JSON.stringify(course),before);assert.match(result.reason,/방문시간/);
  const automatic=M.replaceStop([far],course,{dayIndex:0,stopIndex:1,options});
  assert.equal(automatic.changed,false);assert.equal(automatic.course,course);
});

test('one explicit place changes while every scheduled time, duration, order and other place remains fixed',()=>{
  const course=fixedCourse([
    fixedStop('lunch','food','12:00',60),fixedStop('coffee','cafe','13:10',45,37.571),
    fixedStop('later','food','14:10',60,37.572),fixedStop('last','food','18:00',60,37.573)
  ]),before=JSON.stringify(course);
  const close=fixedStop('new-coffee','cafe','23:00',999,37.5715);
  const result=M.replaceStop([],course,{dayIndex:0,stopIndex:1,options,replacement:close});
  assert.equal(result.changed,true);assert.equal(JSON.stringify(course),before);
  assert.deepEqual(fixedSchedule(result.course),fixedSchedule(course));
  assert.equal(result.course.days[0].stops[1].id,'new-coffee');
  for(const index of [0,2,3])assert.deepEqual(withoutTravel(result.course.days[0].stops[index]),withoutTravel(course.days[0].stops[index]));
  assert.equal(result.course.days[0].stops[0],course.days[0].stops[0]);
  assert.equal(result.course.days[0].stops[3],course.days[0].stops[3]);
  assert.equal(result.course.days[0].stops[2].travelEstimateMinutes,5);
});

test('explicit alternatives cannot steal another stop or disregard an event opening window',()=>{
  const first=fixedStop('meal','food','12:00',60),existing=fixedStop('other-meal','food','18:00',60);
  const course=fixedCourse([first,existing]);
  assert.equal(M.replaceStop([],course,{dayIndex:0,stopIndex:0,options,replacement:existing}).changed,false);
  const oldEvent=fixedStop('old-event','event','14:00',90,37.57,126.98,{start:day,end:day});
  const eventCourse=fixedCourse([oldEvent]);
  const laterEvent={...oldEvent,id:'evening',name:'저녁 행사',scheduleNote:'17:00~22:00'};
  const result=M.replaceStop([],eventCourse,{dayIndex:0,stopIndex:0,options,replacement:laterEvent});
  assert.equal(result.changed,false);assert.equal(result.course,eventCourse);
  assert.equal(M.replaceStop([],course,{dayIndex:0,stopIndex:0,options,replacement:{...first,id:'bad',lat:null}}).changed,false);
});

test('automatic replacement skips an incompatible opening window and uses a candidate that fits the fixed slot',()=>{
  const visit=fixedStop('old','event','14:00',90,37.57,126.98,{start:day,end:day});
  const course=fixedCourse([visit]);
  const tooLate={...visit,id:'too-late',name:'늦게 여는 행사',scheduleNote:'17:00~22:00'};
  const valid={...visit,id:'available',name:'낮 행사',scheduleNote:'10:00~18:00'};
  const result=M.replaceStop([tooLate,valid],course,{dayIndex:0,stopIndex:0,options});
  assert.equal(result.changed,true);assert.equal(result.course.days[0].stops[0].id,'available');
  assert.deepEqual(fixedSchedule(result.course),fixedSchedule(course));
});

function overnightFixture() {
  const hotel=fixedStop('hotel-a','stay','19:00',0,37.57,126.98,{checkin:'15:00',checkout:'11:00'});
  const course=fixedCourse([fixedStop('meal-1','food','12:00',60),hotel],[
    {date:'2026-12-04',origin:{...hotel},stops:[fixedStop('meal-2','food','12:30',60,37.572),{...hotel}],warnings:[],travelDistanceKm:0},
    {date:'2026-12-05',origin:{...hotel},stops:[fixedStop('meal-3','food','12:30',60,37.573)],warnings:[],travelDistanceKm:0}
  ]);
  return {hotel,course,opts:{...options,days:3,stay:hotel}};
}

test('replacing one overnight stay updates only that night and the linked next-day departure leg',()=>{
  const {hotel,course,opts}=overnightFixture(),before=JSON.stringify(course),beforeOptions=JSON.stringify(opts);
  const replacement={...hotel,id:'hotel-b',name:'다른 숙소',lat:37.571,checkin:'18:00',checkout:'11:00'};
  const result=M.replaceStop([],course,{dayIndex:0,stopIndex:1,options:opts,replacement});
  assert.equal(result.changed,true);assert.equal(JSON.stringify(course),before);assert.equal(JSON.stringify(opts),beforeOptions);
  assert.deepEqual(fixedSchedule(result.course),fixedSchedule(course));
  assert.equal(result.course.days[0].stops[1].id,'hotel-b');
  assert.equal(result.course.days[1].origin.id,'hotel-b');
  assert.deepEqual(withoutTravel(result.course.days[1].stops[0]),withoutTravel(course.days[1].stops[0]));
  assert.equal(result.course.days[1].stops[0].travelEstimateMinutes,5);
  assert.equal(result.course.days[1].stops[1],course.days[1].stops[1]);
  assert.equal(result.course.days[1].stops[1].id,'hotel-a');
  assert.equal(result.course.days[2],course.days[2]);
  assert.equal(result.course.days[2].origin.id,'hotel-a');
});

test('a new hotel cannot shift check-in or the next morning to make itself fit',()=>{
  const {hotel,course,opts}=overnightFixture();
  for(const change of [{checkin:'20:00'},{checkout:'13:00'},{lat:37.63}]) {
    const result=M.replaceStop([],course,{dayIndex:0,stopIndex:1,options:opts,replacement:{...hotel,id:'hotel-b',name:'다른 숙소',...change}});
    assert.equal(result.changed,false);assert.equal(result.course,course);assert.ok(result.reason);
  }
  const tight={...course,days:course.days.map((d,index)=>index===1?{...d,stops:[{...d.stops[0],time:'12:05'},...d.stops.slice(1)]}:d)};
  const result=M.replaceStop([],tight,{dayIndex:0,stopIndex:1,options:opts,replacement:{...hotel,id:'hotel-b',name:'다른 숙소',lat:37.565}});
  assert.equal(result.changed,false);assert.equal(result.course,tight);assert.match(result.reason,/다음 날/);
});

test('a hotel swap leaves an independently chosen next-day origin and every later night untouched',()=>{
  const {hotel,course,opts}=overnightFixture();
  course.days[1].origin={id:'station',name:'만날 역',kind:'meeting',lat:37.573,lng:126.98};
  const replacement={...hotel,id:'hotel-b',name:'다른 숙소',lat:37.571,checkout:'23:00'};
  const result=M.replaceStop([],course,{dayIndex:0,stopIndex:1,options:opts,replacement});
  assert.equal(result.changed,true);assert.equal(result.course.days[1],course.days[1]);assert.equal(result.course.days[2],course.days[2]);
});

test('a later place replacement cannot move an already fixed hotel departure earlier',()=>{
  const {hotel,course,opts}=overnightFixture();
  const result=M.replaceStop([],course,{dayIndex:0,stopIndex:1,options:opts,replacement:{...hotel,id:'hotel-b',name:'다른 숙소',lat:37.571,checkout:'12:20'}});
  assert.equal(result.changed,true);assert.equal(result.course.days[1].origin.departureTime,'12:20');
  const farMeal={...course.days[1].stops[0],id:'far-meal',name:'조금 먼 식당',lat:37.582};
  const second=M.replaceStop([],result.course,{dayIndex:1,stopIndex:0,options:opts,replacement:farMeal});
  assert.equal(second.changed,false);assert.equal(second.course,result.course);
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

const walkPlace=(id,extra={})=>({id,name:id,region:'서울',city:'종로구',address:'서울 종로구',lat:37.572,lng:126.98,
  sourceUrl:'https://example.com/official-park',sourceCheckedAt:day,suggestedStayMinutes:40,...extra});
const railAccess=(station,line='서울 1호선',distanceKm=.1)=>({type:'subway',station,name:station+'역',lines:[line],distanceKm,
  sourceUrl:'https://example.com/official-stations',sourceCheckedAt:day});

test('walking and transport metadata retain published evidence without inventing parking availability',()=>{
  const p=M.normalizeData({restaurants:[restaurant('no-parking-evidence',{accessNote:'주차비 지원 없음',parkingStatus:'available'})]}, {},{},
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
  assert.deepEqual(M.filterCandidates(p,{...options,kind:'walk'}).map(place=>place.name),['park']);
  assert.equal(M.transitAccess({...park,transitAccess:[{...railAccess('far'),distanceKm:1.2}]}).length,0);
  assert.equal(M.transitAccess({...park,transitAccess:[{...railAccess('unsafe'),sourceUrl:'javascript:alert(1)'}]}).length,0);
});

test('walking selects a short local walk and counts published trail length in its daily limit',()=>{
  const p=M.normalizeData({restaurants:[restaurant('meal'),restaurant('cafe',{category:'디저트',lat:37.573})]}, {},{},
    {walks:[walkPlace('local',{pathDistanceKm:.8}),walkPlace('too-long',{lat:37.5701,pathDistanceKm:4.6}),
      walkPlace('far',{lat:37.60,pathDistanceKm:.1})]});
  const courses=M.createCourses(p,{...options,origin:{lat:37.57,lng:126.98}});
  for(const course of courses) {
    const current=course.days[0];
    assert.ok(current.stops.some(stop=>stop.name==='local'));
    assert.equal(current.stops.some(stop=>['too-long','far'].includes(stop.name)),false);
    assert.ok(current.walkingDistanceEstimateKm<=M.LIMITS.walk.dayDistance);
    assert.ok(current.walkingDistanceEstimateKm>=current.travelDistanceKm*M.LIMITS.walk.factor+.79);
    assert.equal(current.walkingDistanceIsPartial,false);
    assert.equal(current.stops.find(stop=>stop.kind==='walk').duration,40);
    assert.ok(current.stops.every(stop=>stop.travelDistanceKm<=M.LIMITS.walk.leg));
    assert.equal(current.travelDistanceBasis,'straight-line');
  }
  const withoutLength=p.map(place=>place.kind==='walk'&&place.name==='local'?{...place,pathDistanceKm:null}:place);
  const partial=M.createCourses(withoutLength,{...options,origin:{lat:37.57,lng:126.98}})[0].days[0];
  assert.equal(partial.walkingDistanceIsPartial,true);
  assert.ok(partial.warnings.some(note=>note.includes('산책장 안')));
});

test('a nearby walk can cross a district boundary without admitting distant places',()=>{
  const p=M.normalizeData({restaurants:[restaurant('meal')]},{},{},{walks:[walkPlace('nearby',{city:'중구'}),walkPlace('far',{city:'중구',lat:37.61})]});
  const course=M.createCourses(p,{...options,origin:{lat:37.57,lng:126.98}})[0];
  assert.ok(course.days[0].stops.some(stop=>stop.name==='nearby'));
  assert.equal(course.days[0].stops.some(stop=>stop.name==='far'),false);
});

test('walking, transit and driving choose different evidence-backed candidates from the same starting point',()=>{
  const p=M.normalizeData({restaurants:[
    restaurant('walk-meal',{lat:37.5701}),
    restaurant('rail-meal',{lat:37.587,transitAccess:[railAccess('가까운')]}),
    restaurant('car-meal',{lat:37.62,parkingStatus:'available',parkingNote:'주차장 있음',sourceUrl:'https://example.com/parking'})
  ]},{});
  const chosen={};
  for(const transport of ['walk','traffic','car']) {
    const course=M.createCourses(p,{...options,transport,origin:{lat:37.57,lng:126.98}})[0];
    chosen[transport]=course.days[0].stops[0].name;
    assert.equal(typeof course.transportSummary,'string');
    assert.ok(course.days[0].stops[0].transportReason);
    if(transport==='traffic')assert.ok(M.transitAccess(course.days[0].stops[0]).length);
    if(transport==='car')assert.equal(course.days[0].stops[0].parkingStatus,'available');
  }
  assert.deepEqual(chosen,{walk:'walk-meal',traffic:'rail-meal',car:'car-meal'});
});

test('transit priorities use access distance and never infer a through service from railway facility names',()=>{
  const p=M.normalizeData({restaurants:[
    restaurant('meal',{transitAccess:[railAccess('출발','경원선')]}),
    restaurant('better-access',{category:'디저트',lat:37.575,transitAccess:[railAccess('가까운역','다른 시설노선',.05)]}),
    restaurant('same-facility-line',{category:'디저트',lat:37.574,transitAccess:[railAccess('먼역','경원선',.65)]})
  ]},{});
  const course=M.createCourses(p,{...options,transport:'traffic',origin:{lat:37.57,lng:126.98}})[0];
  const cafe=course.days[0].stops.find(stop=>stop.kind==='cafe');
  assert.equal(cafe.name,'better-access');
  assert.equal(cafe.travelMode,'walk');
  assert.equal(cafe.travelIsEstimate,true);
  assert.equal(Object.hasOwn(cafe,'transfers'),false);
  assert.equal(Object.hasOwn(cafe,'geometry'),false);
  const renamed=p.map(place=>({...place,transitAccess:place.transitAccess.map(access=>({...access,lines:['경원선']}))}));
  const changed=M.createCourses(renamed,{...options,transport:'traffic',origin:{lat:37.57,lng:126.98}})[0];
  assert.deepEqual(changed.days[0].stops.map(stop=>stop.id),course.days[0].stops.map(stop=>stop.id));
});

test('unknown transit and parking details stay unknown and produce a specific follow-up note',()=>{
  const p=M.normalizeData({restaurants:[restaurant('unknown',{accessNote:'주차비 지원 없음. 버스킹 공연.'})]},{});
  for(const transport of ['traffic','car']) {
    const dayResult=M.createCourses(p,{...options,transport})[0].days[0];
    assert.equal(dayResult.stops[0].parkingStatus,'unknown');
    assert.deepEqual(dayResult.stops[0].transitAccess,[]);
    assert.ok(dayResult.warnings.some(note=>transport==='traffic'?note.includes('접근 정보가 없는'):note.includes('주차 정보가 없는')));
  }
});

test('a replacement cannot exceed the walking limit by adding a long published trail',()=>{
  const oldWalk={...walkPlace('old'),id:'walk:old',kind:'walk',pathDistanceKm:.2,time:'13:15',duration:40,slot:'visit'};
  const course=fixedCourse([fixedStop('meal','food','12:00',60),oldWalk,fixedStop('cafe','cafe','14:10',45,37.573)]);
  const replacement={...oldWalk,id:'walk:long',name:'long',pathDistanceKm:4.6};
  const result=M.replaceStop([],course,{dayIndex:0,stopIndex:1,options,replacement});
  assert.equal(result.changed,false);assert.equal(result.course,course);assert.match(result.reason,/하루 이동/);
});

test('one-place replacement preserves the fixed schedule under all three transport modes',()=>{
  for(const transport of ['walk','traffic','car']) {
    const course={...fixedCourse([fixedStop('meal','food','12:00',60),fixedStop('coffee','cafe','13:15',45,37.571),
      fixedStop('last','food','14:25',60,37.572)]),transport};
    const before=JSON.stringify(course),replacement={...course.days[0].stops[1],id:'new',name:'new',lat:37.5715,
      transitAccess:[railAccess('근처')],parkingStatus:'available',sourceUrl:'https://example.com/parking'};
    const result=M.replaceStop([],course,{dayIndex:0,stopIndex:1,options:{...options,transport},replacement});
    assert.equal(result.changed,true);assert.equal(JSON.stringify(course),before);
    assert.deepEqual(fixedSchedule(result.course),fixedSchedule(course));
    assert.equal(result.course.days[0].stops[0],course.days[0].stops[0]);
    assert.deepEqual(withoutTravel(result.course.days[0].stops[2]),withoutTravel(course.days[0].stops[2]));
  }
});

test('published Seoul and Busan data produce local walks and different transport recommendations',()=>{
  const root=path.resolve(__dirname,'../..'),load=file=>JSON.parse(fs.readFileSync(path.join(root,file)));
  const T=require('../../features/doori/date-transport.js');
  const places=T.enrichPlaces(M.normalizeData(load('games/certified-restaurants/restaurants.json'),load('games/festival-schedule/events.json'),
    load('features/doori/stays.json'),load('features/doori/walks.json')),load('features/doori/transit-stations.json'));
  for(const region of ['서울','부산']) {
    const courses=['walk','traffic','car'].map(transport=>M.createCourses(places,{...options,city:'',region,transport})[0]);
    assert.equal(new Set(courses.map(course=>course.days[0].stops.map(stop=>stop.id).join('|'))).size,3);
    assert.ok(courses[0].days[0].stops.some(stop=>stop.kind==='walk'));
    assert.ok(courses[0].days[0].stops.length>=2);
    assert.ok(courses[0].days[0].walkingDistanceEstimateKm<=4.5);
    assert.ok(courses[1].days[0].stops.some(stop=>M.transitAccess(stop).length));
    if(region==='부산')assert.ok(courses[2].days[0].stops.some(stop=>M.parkingStatus(stop)==='available'));
  }
});

const guidePlace=(id,category='unique',extra={})=>({id,name:id,category,region:'서울',city:'종로구',address:'서울 종로구 체험길 12',
  lat:37.571,lng:126.981,summary:'공식 체험 안내',status:'active',sourceUrl:'https://example.com/experience',
  sourceCheckedAt:day,suggestedStayMinutes:60,bookingNote:'사전 예약 필요 · 예약처에서 가능 여부 확인',...extra});

test('date-guide cafes and experiences join normal recommendations with booking and source details',()=>{
  const p=M.normalizeData({restaurants:[restaurant('meal')]},{},{},{},{places:[
    guidePlace('coffee','cafe'),guidePlace('craft'),guidePlace('inactive','unique',{status:'inactive'}),
    guidePlace('unknown-location','unique',{lat:null,lng:null}),guidePlace('unverified','unique',{sourceUrl:''})
  ]});
  assert.equal(p.find(place=>place.publicId==='coffee').kind,'cafe');
  assert.equal(p.find(place=>place.publicId==='craft').kind,'unique');
  assert.equal(p.find(place=>place.publicId==='craft').bookingNote,'사전 예약 필요 · 예약처에서 가능 여부 확인');
  const courses=M.createCourses(p,options);
  for(const course of courses) {
    const ids=course.days[0].stops.map(stop=>stop.publicId).filter(Boolean);
    assert.ok(ids.includes('coffee'));assert.ok(ids.includes('craft'));
    assert.equal(ids.some(id=>['inactive','unknown-location','unverified'].includes(id)),false);
  }
});

test('a selected cafe, experience or walk is included once on day one in every course variant',()=>{
  const p=[...fixtures(),...M.normalizeData({},{},{},{walks:[walkPlace('chosen-walk')]},{places:[guidePlace('coffee','cafe'),guidePlace('craft')]})];
  for(const target of p.filter(place=>place.publicId||place.name==='chosen-walk'))for(const transport of ['walk','traffic','car']) {
    const settings={...options,transport,days:3,requiredPlaceId:target.id},before=JSON.stringify(settings);
    const courses=M.createCourses(p,settings);
    assert.equal(JSON.stringify(settings),before);
    for(const course of courses) {
      assert.equal(course.days[0].stops.filter(stop=>stop.id===target.id).length,1);
      assert.equal(course.days.flatMap(current=>current.stops).filter(stop=>stop.id===target.id).length,1);
      assert.equal(course.requiredPlaceId,target.id);
      assert.deepEqual(course.anchor,{lat:target.lat,lng:target.lng});
    }
  }
});

test('optional meals and visits cannot crowd a selected place out of its valid opening window',()=>{
  for(const category of ['cafe','unique']) {
    const p=[...fixtures(),...M.normalizeData({},{},{},{},{places:[guidePlace('early',category,{scheduleNote:'12:00~13:00',suggestedStayMinutes:60})]})];
    const target=p.find(place=>place.publicId==='early');
    const courses=M.createCourses(p,{...options,endTime:'13:00',requiredPlaceId:target.id});
    for(const course of courses) {
      const selected=course.days[0].stops.find(stop=>stop.id===target.id);
      assert.ok(selected);assert.equal(selected.time,'12:00');assert.equal(selected.duration,60);
    }
  }
});

test('an unavailable selected place is rejected instead of silently substituting a different course',()=>{
  for(const change of [{lat:null,lng:null},{status:'inactive'},{scheduleNote:'목요일 휴무'},
    {scheduleNote:'21:00~23:00'},{region:'부산',city:'수영구'}]) {
    const p=[...fixtures(),...M.normalizeData({},{},{},{},{places:[guidePlace('selected','unique',change)]})];
    assert.throws(()=>M.createCourses(p,{...options,requiredPlaceId:p.find(place=>place.publicId==='selected').id}),/선택한 장소/);
  }
  assert.throws(()=>M.createCourses(fixtures(),{...options,requiredPlaceId:'missing'}),/선택한 장소/);
});

test('the same venue from another source is neither repeated nor offered as a different place',()=>{
  const same=restaurant('legacy',{name:'같은 카페',address:'서울 종로구 체험길 12',lat:37.571,lng:126.981});
  const p=M.normalizeData({restaurants:[same,restaurant('different')]},{},{},{},{places:[
    guidePlace('guide-cafe','cafe',{name:'같은카페',address:'서울  종로구 체험길 12'})
  ]});
  const target=p.find(place=>place.publicId),courses=M.createCourses(p,{...options,days:2,requiredPlaceId:target.id});
  for(const course of courses) {
    assert.equal(course.days.flatMap(d=>d.stops).filter(stop=>/같은\s*카페/.test(stop.name)).length,1);
    assert.ok(course.days[0].stops.some(stop=>stop.id===target.id));
  }
  const course=courses[0],index=course.days[0].stops.findIndex(stop=>stop.id===target.id);
  const alias={...target,id:'cafe:another-record',name:'같은 카페'};
  const swap=M.replaceStop([alias],course,{dayIndex:0,stopIndex:index,options});
  assert.equal(swap.changed,false);assert.equal(swap.course,course);
  const explicit=M.replaceStop([],course,{dayIndex:0,stopIndex:index,options,replacement:alias});
  assert.equal(explicit.changed,false);assert.equal(explicit.course,course);
});

test('six published museum schedules close on Monday without treating holiday words as Sunday',()=>{
  const data=JSON.parse(fs.readFileSync(path.join(__dirname,'../../features/date-guide/places.json')));
  const places=M.normalizeData({},{},{},{},data);
  const ids=['date-seoul-craft-museum','date-national-science-museum','date-gwangju-museum-art',
    'date-presidential-archives-sejong','date-jangsaengpo-whale-museum','date-samrye-culture-village'];
  for(const publicId of ids) {
    const target=places.find(place=>place.publicId===publicId),raw=data.places.find(place=>place.id===publicId);
    assert.ok(target,publicId);
    assert.equal(M.availableOn(target,'2026-12-06'),true,target.name+' Sunday');
    assert.equal(M.availableOn(target,'2026-12-07'),false,target.name+' Monday');
    assert.equal(M.availableOn(target,'2026-12-08'),true,target.name+' Tuesday');
    const settings={...options,date:'2026-12-06',region:target.region,city:target.city,requiredPlaceId:target.id};
    for(const course of M.createCourses(places,settings)) {
      const selected=course.days[0].stops.find(stop=>stop.id===target.id);
      assert.ok(selected,target.name);
      assert.equal(selected.scheduleNote,raw.scheduleNote);
      assert.equal(selected.bookingNote,raw.bookingNote);
      assert.ok(course.warnings.some(note=>note.includes('영업시간·입장·예약 조건을 확인')));
    }
    assert.throws(()=>M.createCourses(places,{...settings,date:'2026-12-07'}),/선택한 장소.*날짜/);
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

test('overnight closing notation preserves the opening hour for the selected planning day',()=>{
  const data=JSON.parse(fs.readFileSync(path.join(__dirname,'../../features/date-guide/places.json')));
  const real=M.normalizeData({},{},{},{},data).find(place=>place.publicId==='date-raonsum-namyangju');
  assert.ok(real);
  const alternatives=M.normalizeData({},{},{},{},{places:[
    guidePlace('next-day','cafe',{scheduleNote:'10:00~다음날 01:00'}),
    guidePlace('following-day','cafe',{scheduleNote:'10:00~익일 01:00'}),
    guidePlace('crossing-midnight','cafe',{scheduleNote:'10:00~01:00'})
  ]});
  for(const target of [real,...alternatives]) {
    const settings={...options,region:target.region,city:target.city,requiredPlaceId:target.id};
    assert.throws(()=>M.createCourses([target],{...settings,startTime:'07:00',endTime:'09:00'}),/선택한 장소/);
    for(const [startTime,endTime] of [['07:00','12:00'],['22:00','23:59']]) {
      for(const course of M.createCourses([target],{...settings,startTime,endTime})) {
        const selected=course.days[0].stops.find(stop=>stop.id===target.id);
        assert.ok(selected,target.scheduleNote);
        assert.ok(selected.time>='10:00',target.scheduleNote+' '+selected.time);
        assert.ok(M.timeMinutes(selected.time)+selected.duration<=M.timeMinutes(endTime));
        assert.equal(selected.scheduleNote,target.scheduleNote);
        assert.equal(selected.bookingNote,target.bookingNote);
      }
    }
  }
});

test('a published midnight closing time still enforces the park opening time',()=>{
  const data=JSON.parse(fs.readFileSync(path.join(__dirname,'../../features/doori/walks.json')));
  const target=M.normalizeData({},{},{},data).find(place=>place.sourceId==='official:seoul-seonyudo');
  assert.ok(target);assert.match(target.scheduleNote,/06:00~24:00/);
  const settings={...options,region:target.region,city:target.city,requiredPlaceId:target.id};
  assert.throws(()=>M.createCourses([target],{...settings,startTime:'03:00',endTime:'05:00'}),/선택한 장소/);
  for(const [startTime,endTime] of [['05:00','08:00'],['22:00','23:59']]) {
    for(const course of M.createCourses([target],{...settings,startTime,endTime})) {
      const selected=course.days[0].stops.find(stop=>stop.id===target.id);
      assert.ok(selected);assert.ok(selected.time>='06:00');
      assert.ok(M.timeMinutes(selected.time)+selected.duration<=M.timeMinutes(endTime));
    }
  }
});

test('an overnight cafe replacement cannot move fixed visits before its opening time',()=>{
  const replacement=M.normalizeData({},{},{},{},{places:[guidePlace('late-cafe','cafe',{scheduleNote:'10:00~다음 날 01:00'})]})[0];
  for(const time of ['07:00','22:00']) {
    const later=time==='07:00'?'08:00':'23:00';
    const course=fixedCourse([fixedStop('old-cafe','cafe',time,45,37.571,126.981),fixedStop('later','food',later,45,37.571,126.981)]);
    const before=JSON.stringify(course),settings={...options,startTime:time,endTime:time==='07:00'?'09:00':'23:59'};
    const result=M.replaceStop([],course,{dayIndex:0,stopIndex:0,options:settings,replacement});
    assert.equal(JSON.stringify(course),before);
    if(time==='07:00') {
      assert.equal(result.changed,false);assert.equal(result.course,course);assert.match(result.reason,/기존 방문 시간/);
    } else {
      assert.equal(result.changed,true);assert.equal(result.course.days[0].stops[0].id,replacement.id);
      assert.deepEqual(fixedSchedule(result.course),fixedSchedule(course));
      assert.deepEqual(withoutTravel(result.course.days[0].stops[1]),withoutTravel(course.days[0].stops[1]));
    }
  }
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
  const places=M.normalizeData({restaurants:[restaurant('hidden-cafe')]},{},{},walks,guide);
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
  const places=M.normalizeData({},{},{},{},{drives:[guide,driveGuide('closed',{status:'closed'}),driveGuide('unsafe',{sourceUrl:'javascript:alert(1)'})]});
  assert.equal(places.length,2);
  assert.deepEqual(places.map(place=>place.city),['부안군','김제시']);
  assert.deepEqual(places.map(place=>place.driveRouteIndex),[0,1]);
  assert.deepEqual(places[1].driveRouteNames,guide.route.map(point=>point.name));
  assert.equal(places[0].scheduleNote,guide.scheduleNote);assert.equal(places[1].scheduleNote,'');
  assert.equal(M.availableOn(places[0],'2026-12-07'),false);assert.equal(M.availableOn(places[1],'2026-12-07'),true);
  assert.ok(places.every(place=>place.parkingStatus==='unknown'&&!place.parkingNote));
  assert.ok(places.every(place=>place.driveParkingNote===guide.parkingNote));
  assert.ok(places.every(place=>!('geometry' in place)&&!('distanceKm' in place)));
  assert.equal(M.filterCandidates(places,{date:day,transport:'walk'}).length,0);
  assert.equal(M.filterCandidates(places,{date:day,transport:'traffic'}).length,0);
  assert.equal(M.filterCandidates(places,{date:day,transport:'car'}).length,2);
});

test('normal recommendations and new seeds use nearby guide visits under the existing transport and time limits',()=>{
  const places=M.normalizeData({restaurants:[restaurant('meal')]},{},{},{walks:[walkPlace('park')]},
    {places:[guidePlace('coffee','cafe'),guidePlace('craft')],drives:[driveGuide('scenic')]});
  for(const transport of ['walk','traffic','car'])for(const seed of [0,1]) {
    const settings={...options,transport,seed},course=M.createCourses(places,settings).find(item=>item.id==='relax');
    const stops=course.days[0].stops;
    assert.ok(stops.some(stop=>stop.publicId==='coffee'));
    assert.ok(stops.some(stop=>transport==='car'?stop.kind==='drive':stop.publicId==='craft'));
    assert.equal(stops.some(stop=>stop.kind==='drive'),transport==='car');
    assert.ok(stops.every(stop=>M.timeMinutes(stop.time)+stop.duration<=M.timeMinutes(options.endTime)));
    assert.ok(stops.every(stop=>stop.travelDistanceKm<=M.LIMITS[transport].leg));
    if(transport==='walk')assert.ok(course.days[0].walkingDistanceEstimateKm<=M.LIMITS.walk.dayDistance);
    assert.equal(new Set(stops.map(stop=>stop.id)).size,stops.length);
  }
});

test('a drive point replacement changes one place while preserving visits, lodging and scheduled times',()=>{
  const points=M.normalizeData({},{},{},{},{drives:[driveGuide('scenic')]});
  const visit={...points[0],slot:'visit',time:'14:00',duration:45,timeIsPlanned:true,durationIsPlanned:true};
  const course={...fixedCourse([fixedStop('lunch','food','12:00',60),visit,
    fixedStop('cafe','cafe','15:15',45),fixedStop('hotel','stay','19:00',0)]),transport:'car'};
  const before=JSON.stringify(course),result=M.replaceStop(points,course,{dayIndex:0,stopIndex:1,options:{...options,transport:'car'}});
  assert.equal(result.changed,true);assert.equal(JSON.stringify(course),before);
  assert.deepEqual(fixedSchedule(result.course),fixedSchedule(course));
  assert.equal(result.course.days[0].stops[1].id,points[1].id);
  for(const index of [0,2,3])assert.deepEqual(withoutTravel(result.course.days[0].stops[index]),withoutTravel(course.days[0].stops[index]));
  assert.equal(result.course.days[0].stops[3],course.days[0].stops[3]);
  assert.equal(M.replaceStop([],course,{dayIndex:0,stopIndex:1,options,replacement:{...points[1],scheduleNote:'18:00~21:00'}}).changed,false);
  assert.equal(M.replaceStop(points,{...course,transport:'walk'},{dayIndex:0,stopIndex:1,options,replacement:points[1]}).changed,false);
});

test('published date data excludes duplicate venues and preserves official drive coordinates',()=>{
  const read=file=>JSON.parse(fs.readFileSync(path.join(__dirname,'../../'+file)));
  const drives=read('features/date-guide/drives.json').drives,exclusions=read('features/date-guide/exclusions.json').exclusions;
  const places=M.normalizeData({},{},{},read('features/doori/walks.json'),{...read('features/date-guide/places.json'),drives,exclusions});
  const expected=drives.filter(drive=>drive.status==='active'&&!exclusions.some(item=>item.id===drive.id))
    .flatMap(drive=>drive.route).filter(point=>Number.isFinite(point.lat)&&Number.isFinite(point.lng));
  assert.equal(places.filter(place=>place.kind==='drive').length,expected.length);
  for(const point of places.filter(place=>place.kind==='drive')) {
    const source=drives.find(drive=>drive.id===point.driveId).route[point.driveRouteIndex];
    assert.deepEqual([point.name,point.address,point.lat,point.lng,point.sourceUrl],[source.name,source.address,source.lat,source.lng,source.sourceUrl]);
  }
  assert.ok(places.every(place=>!exclusions.some(item=>item.id===(place.driveId||place.publicId||place.sourceId))));
  for(const status of ['unverified','removed','closed','temporarily_closed']) {
    const walk=M.normalizeData({},{},{},{walks:[walkPlace('inactive',{status})]})[0];
    assert.equal(M.availableOn(walk,day),false);
  }
});

test('rerolls require a majority of new flexible stops, including aliases in the history',()=>{
  const original={id:'first',name:'아침 카페',address:'대전 유성구 대학로 1'};
  const prior=M.expandPrevious([original,{...original,id:'alias',name:'아침카페'}],['first','fixed']);
  assert.equal(M.novelty(new Set(['fixed','alias','new']),prior,'fixed').majority,false);
  assert.equal(M.novelty(new Set(['fixed','alias','new','other']),prior,'fixed').majority,true);
  assert.equal(M.novelty(new Set(['fixed']),prior,'fixed').majority,false);
});
