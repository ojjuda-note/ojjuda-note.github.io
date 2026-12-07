'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const model=require('../../features/doori/date-model.js');
const themes=require('../../features/doori/date-themes.js');
const base={region:'서울',city:'종로구',date:'2026-12-05',theme:'auto',transport:'walk',startTime:'12:00',endTime:'20:00',days:1,seed:1};
const row=(id,name,more={})=>({id,name,region:'서울',city:'종로구',district:'종로구',lat:37.567,lng:126.981,status:'active',sourceUrl:'https://example.com/venue',...more});
const catalog=model.normalizeData({restaurants:[row('f','식당',{category:'한식'}),row('f2','다른 식당',{category:'중식'}),row('b','다방',{category:'카페'})]},
  {events:[{...row('event','밤하늘 빛축제',{indoor:false}),title:'밤하늘 빛축제',start:base.date,end:'2026-12-08',scheduleNote:'18:00~22:00'}]}, {},
  {walks:[row('park','숲길 공원',{indoor:false})]}, {places:[row('rides','놀이공원 롤러코스터',{category:'unique',indoor:false}),
  row('studio','도자기 공방',{category:'unique',indoor:true,scheduleNote:'10:00~18:00 / 쉬는 날 매주 월요일'}),
  row('museum','미술관',{category:'unique',indoor:true,scheduleNote:'10:00~18:00. 휴무: 매주 월요일, 화요일.'})]});
const weather=(condition,extra={})=>({date:base.date,condition,sourceUrl:'https://www.weather.go.kr/',...extra});
const ids=course=>course.days[0].stops.map(x=>x.sourceId);

test('rain and official cold warnings remove exposed rides, walks and outdoor events on the relevant date',()=>{
  for(const forecast of [weather('rain'),weather('fair',{severeCold:true}),weather('unknown',{outdoorRisk:'severe'})]){
    const options={...base,theme:'dynamic',forecastDays:[forecast]};
    const results=model.createCourses(catalog,options);
    assert.ok(results.flatMap(c=>ids(c)).includes('studio')||results.flatMap(c=>ids(c)).includes('museum'));
    assert.ok(results.every(c=>ids(c).every(id=>!['rides','park','event'].includes(id))));
    assert.ok(!model.suggestedThemes(catalog,options).includes('dynamic'));
    const ride=catalog.find(p=>p.sourceId==='rides');
    assert.throws(()=>model.createCourses(catalog,{...options,requiredPlaceId:ride.id}),/기상/);
    const course=results.find(c=>c.days[0].stops.some(s=>s.kind==='unique'));
    const stopIndex=course.days[0].stops.findIndex(s=>s.kind==='unique');
    assert.equal(model.replaceStop(catalog,course,{options,dayIndex:0,stopIndex,replacement:ride}).changed,false);
  }
  const dry={...base,theme:'dynamic',forecastDays:[{...weather('snow'),date:'2026-12-06'}]};
  assert.equal(model.createCourses(catalog,dry)[0].theme,'dynamic');
});

test('requested themes and grounded attire follow the visits, time window and date-specific closures',()=>{
  let courses=model.createCourses(catalog,{...base,theme:'craft',startTime:'14:15',endTime:'17:15'});
  assert.equal(courses[0].theme,'craft');assert.ok(ids(courses[0]).includes('studio'));
  const advice=model.styleAdvice(courses[0],0);
  assert.match(advice.reason,/공방/);assert.match(advice.outfit,/소매/);
  assert.ok(courses[0].days[0].stops.every(p=>p.slot!=='lunch'&&p.slot!=='dinner'));
  assert.ok(!model.suggestedThemes(catalog,{...base,endTime:'16:00'}).includes('night'));
  for(const item of ['studio','museum'])assert.equal(model.availableOn(catalog.find(p=>p.sourceId===item),'2026-12-07'),false);
  courses=model.createCourses(catalog,{...base,theme:'night',startTime:'18:00',endTime:'22:00'});
  assert.equal(courses[0].theme,'night');
  assert.ok(courses[0].days[0].stops.some(p=>p.sourceId==='event'&&p.time>='18:00'));
});

test('model suggestions cannot create venues or unsupported themes and rerolls never present identical routes',()=>{
  const candidates=model.suggestedThemes(catalog,base);
  assert.ok(candidates.includes('art')&&candidates.includes('craft')&&!candidates.includes('luxury'));
  const courses=model.createCourses(catalog,{...base,themeScores:{luxury:1,art:1,unrecognized:999}});
  assert.equal(courses[0].theme,'art');
  assert.equal(new Set(courses.map(c=>ids(c).join('|'))).size,courses.length);
  assert.ok(courses.every(c=>c.days[0].stops.some(p=>themes.matches(p,c.theme))));
});

test('driving adds an actual published segment in its recorded order and never leaks into pedestrian or transit plans',()=>{
  const guide={id:'coast',name:'해안 드라이브',region:'서울',city:'종로구',category:'drive',status:'active',sourceUrl:'https://example.com/route',
    route:[row('a','포구'),row('b','등대',{lat:37.61,lng:126.99})]};
  const places=catalog.concat(model.normalizeData({},{},{},{},{drives:[guide]}));
  const car={...base,transport:'car',range:'long',theme:'drive'};
  const selected=model.createCourses(places,car)[0];
  assert.equal(selected.theme,'drive');assert.deepEqual(selected.days[0].driveSegment.stops,['포구','등대']);
  assert.equal(selected.days[0].driveSegment.sourceUrl,guide.sourceUrl);
  for(const mode of ['walk','traffic']){
    const plans=model.createCourses(places,{...base,range:'long',origin:{name:'출발점',lat:37.567,lng:126.981},transport:mode});
    assert.ok(plans.every(c=>c.days.every(d=>!d.driveSegment&&d.stops.every(s=>s.kind!=='drive'))));
  }
  assert.ok(model.createCourses(places,{...car,forecastDays:[weather('rain')]}).every(c=>!c.days[0].driveSegment));
});

test('the verified weather around an attraction overrides a broad clear forecast and does not affect other dates',()=>{
  const weatherApi=require('../../features/doori/date-weather.js');
  const ride=catalog.find(p=>p.sourceId==='rides'),location=weatherApi.keyForPlace(ride);
  assert.throws(()=>model.createCourses(catalog,{...base,requiredPlaceId:ride.id,
    forecastDays:[weather('fair')],areaForecasts:{[location]:[weather('fair',{severeCold:true})]}}),/기상/);
  const later={...base,theme:'dynamic',areaForecasts:{},forecastDays:[weather('unknown')]};
  assert.equal(model.createCourses(catalog,later)[0].theme,'dynamic');
});

test('seasonal activity dates, winter warnings, indoor water zones and long trail durations constrain the actual itinerary',()=>{
  const sport=(id,name,more)=>row(id,name,{category:'unique',...more});
  const open={start:'2026-12-10',end:'2027-02-21',sourceUrl:'https://example.com/season'};
  const sports=model.normalizeData({},{},{},{walks:[row('summit','정상 등산로',{tags:['등산'],suggestedStayMinutes:270,pathDistanceKm:11})]},
    {places:[sport('snow','눈썰매장',{seasonal:true,operatingPeriods:[open],tags:['눈썰매'],indoor:false}),
      sport('ice','실내 아이스링크',{indoor:true,tags:['스케이트']}),sport('mixed','실내외 워터파크',{indoor:true,tags:['워터파크'],summary:'실내외를 모두 이용하는 코스'}),
      sport('pier','바다낚시터',{tags:['낚시'],indoor:false,closedWeekdays:[{day:1,weeks:[1,3]}]})]});
  const pick=id=>sports.find(p=>p.sourceId===id);
  assert.equal(model.availableOn(pick('snow'),'2026-12-09'),false);
  assert.equal(model.availableOn(pick('snow'),'2026-12-10'),true);
  assert.equal(model.availableOn(pick('snow'),'2027-12-20'),false);
  assert.equal(model.availableOn(pick('pier'),'2026-12-07'),false);
  assert.equal(model.availableOn(pick('pier'),'2026-12-14'),true);
  const day='2026-12-20';
  const rainy=model.filterCandidates(sports,{...base,date:day,forecastDays:[{...weather('rain'),date:day}]});
  assert.deepEqual(rainy.map(p=>p.sourceId),['ice']);
  const cold={...weather('cold'),date:day,precision:'hourly',outdoorRisk:'caution',alertStatus:'checked',alerts:[]};
  assert.ok(model.filterCandidates(sports,{...base,date:day,forecastDays:[cold]}).includes(pick('snow')));
  assert.ok(!model.filterCandidates(sports,{...base,date:day,forecastDays:[{...cold,severeCold:true}]}).includes(pick('snow')));
  const hikes=catalog.concat(sports);
  const pin={...base,transport:'car',theme:'hiking',requiredPlaceId:pick('summit').id};
  assert.throws(()=>model.createCourses(hikes,{...pin,startTime:'14:00',endTime:'17:00'}),/시간/);
  assert.equal(model.createCourses(hikes,pin)[0].days[0].stops.find(s=>s.sourceId==='summit').duration,270);
});

test('avoided activities stay excluded across themes, rerolls, pins, and explicit replacements',()=>{
  const allowed=catalog.find(p=>p.sourceId==='studio'),avoided=catalog.find(p=>p.sourceId==='museum');
  for (const seed of [0,1,2]) {
    const options={...base,theme:'art',likes:['art','craft'],avoids:['art'],seed};
    const courses=model.createCourses(catalog,options);
    for(const course of courses) {
      assert.ok(!ids(course).includes('museum'));
      assert.deepEqual(course.likes,['craft']);
    }
    assert.throws(()=>model.createCourses(catalog,{...options,requiredPlaceId:avoided.id}),/체크리스트/);
    const chosen=courses.find(c=>c.days[0].stops.some(s=>s.id===allowed.id));
    assert.ok(chosen);
    const stopIndex=chosen.days[0].stops.findIndex(s=>s.id===allowed.id);
    const result=model.replaceStop(catalog,chosen,{options,dayIndex:0,stopIndex,replacement:avoided});
    assert.equal(result.changed,false);assert.match(result.reason,/피하고/);
  }
});

test('long multi-day trips for pedestrians return to the chosen real terminal and remain local on each day',()=>{
  const hub=model.arrivalHubs('서울','광진구','walk','long').find(h=>h.name.includes('동서울'));
  assert.ok(hub);
  const local=(id,name,category)=>row(id,name,{lat:hub.lat+.0004,lng:hub.lng,city:hub.city,category,indoor:true});
  const places=model.normalizeData({restaurants:[1,2,3,4,5,6].map(i=>local('f'+i,'식당 '+i,'한식'))},{},{},{},
    {places:[1,2,3,4].map(i=>local('a'+i,'미술관 '+i,'unique'))});
  for (const transport of ['walk','traffic']) {
    const [course]=model.createCourses(places,{...base,city:hub.city,theme:'art',days:3,range:'long',transport,arrivalHubId:hub.id});
    assert.equal(course.days[0].origin.name,hub.name);assert.equal(course.days[2].returnHub.name,hub.name);
    assert.ok(course.days.every(d=>d.travelDistanceKm<=1));
    assert.equal(course.days[1].origin.name,course.days[0].stops.at(-1).name);
    assert.equal(course.days[2].origin.name,course.days[1].stops.at(-1).name);
  }
});

test('a seven-day itinerary selects visits using the forecast of each day through the last day',()=>{
  const conditions=['fair','rain','snow','fair','rain','fair','snow'];
  const dates=conditions.map((_,i)=>model.addDays(base.date,i));
  const forecastDays=conditions.map((condition,i)=>weather(condition,{date:dates[i]}));
  const events=dates.map((date,i)=>({...row('outdoor'+i,'공원 야외축제 '+i,{indoor:false}),title:'공원 야외축제 '+i,start:date,end:date}));
  const restaurants=Array.from({length:20},(_,i)=>row('meal'+i,'식당 '+i,{category:'한식'}));
  const venues=dates.map((_,i)=>row('art'+i,'실내 미술관 '+i,{category:'unique',indoor:true}));
  const places=model.normalizeData({restaurants},{events},{},{},{places:venues});
  const courses=model.createCourses(places,{...base,theme:'festival',days:7,forecastDays});
  const course=courses.find(c=>c.theme==='festival');
  assert.ok(course);
  assert.deepEqual(course.days.map(day=>day.date),dates);
  for(const [i,day] of course.days.entries()){
    assert.equal(day.forecast.condition,conditions[i]);
    assert.ok(day.stops.length);
    assert.equal(day.stops.some(stop=>stop.kind==='event'),conditions[i]==='fair',day.date);
  }
  const W=require('../../features/doori/date-weather.js');
  const outdoor=places.find(p=>p.sourceId==='outdoor6');
  const local={...weather('unknown'),date:dates[6]};
  assert.ok(!model.filterCandidates([outdoor],{...base,date:dates[6],forecastDays,
    areaForecasts:{[W.keyForPlace(outdoor)]:[local]}}).length);
  assert.equal(model.createCourses(places,{...base,days:8})[0].days.length,7);
});

test('a single requested theme can offer separate walkable neighbourhood routes',()=>{
  const restaurants=[],places=[];
  for(const [i,lng] of [126.975,127.01,127.05].entries()){
    restaurants.push(row('meal'+i,'한식당 '+i,{lng,category:'한식'}));
    places.push(row('art'+i,'동네 미술관 '+i,{lng,category:'unique',indoor:true}));
  }
  const local=model.normalizeData({restaurants},{},{},{},{places});
  const routes=model.createCourses(local,{...base,theme:'art',startTime:'10:00',endTime:'15:00'});
  assert.equal(routes.length,3);
  assert.equal(new Set(routes.flatMap(course=>ids(course).filter(id=>id.startsWith('art')))).size,3);
  for(const course of routes) assert.equal(new Set(ids(course).map(id=>id.slice(-1))).size,1);
});
