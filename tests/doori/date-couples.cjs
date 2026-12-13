'use strict';

const assert = require('node:assert/strict');
const model = require('../../features/doori/date-model.js');

const date = '2026-12-08';
const place = (id, name, offset, attributes = {}) => ({
  id, name, region:'서울', city:'종로구', district:'종로구',
  lat:37.57, lng:126.98 + offset * .00035, status:'active', sourceUrl:'https://example.com/fixture', ...attributes,
});
const restaurants = Array.from({length:28}, (_, i) =>
  place('food'+i, '검증 식당 '+i, i, {category:i%3===0?'카페':'한식'}));
const visits = [
  place('science','검증 과학관',3,{category:'unique',indoor:true,suggestedStayMinutes:60,scheduleNote:'10:00~17:30'}),
  place('aquarium','검증 아쿠아리움',7,{category:'unique',indoor:true,suggestedStayMinutes:60,scheduleNote:'10:00~18:00'}),
  place('large','검증 대형 과학관',9,{category:'unique',indoor:true,suggestedStayMinutes:210,scheduleNote:'10:00~18:00'}),
];
const walks = Array.from({length:8}, (_, i) => place('park'+i,'검증 산책길 '+i,i,{indoor:false}));
const catalog = model.normalizeData({restaurants},{},{},{walks},{places:visits});
const targets = {science:150,aquarium:120,large:210};
const stats = {couples:0,courses:0,days:0,visits:0,legs:0,science:0,aquarium:0,large:0,shortWindows:0};
for (let i=0; i<100; i++) {
  const days = i%7+1;
  const shortWindow = i%10===9;
  const target = catalog.find(p => p.sourceId === visits[i%3].id);
  const options = {
    date,days,seed:i,budget:i<50?'mid':'low',region:'서울',city:'종로구',
    requiredPlaceId:target.id,theme:['auto','art','healing','food','dynamic'][i%5],
    transport:['walk','traffic','car'][Math.floor(i/3)%3],pace:i%2?'slow':'normal',
    startTime:shortWindow?'16:45':['10:15','11:30','12:45'][i%3],
    endTime:shortWindow?'17:45':['18:00','19:00','20:15'][i%3],
    forecastDays:Array.from({length:days},(_,d)=>({date:model.addDays(date,d),condition:(i+d)%3?'fair':'rain',sourceUrl:'https://www.weather.go.kr/'})),
  };
  stats.couples++;
  if (shortWindow) {
    assert.throws(() => model.createCourses(catalog,options), /시간|코스/);
    stats.shortWindows++;
    continue;
  }
  const courses=model.createCourses(catalog,options);
  assert.ok(courses.length,`커플 ${i+1}`);
  for (const course of courses) {
    stats.courses++;
    assert.equal(course.days.length,days);
    assert.ok(course.days.some(day=>day.stops.some(stop=>stop.id===target.id)));
    for (const day of course.days) {
      stats.days++;
      let previous=null;
      for (const stop of day.stops) {
        if (stop.kind==='stay') continue;
        stats.visits++;
        const at=model.timeMinutes(stop.time,NaN);
        assert.ok(Number.isFinite(at) && stop.duration>0);
        assert.ok(at+stop.duration<=model.timeMinutes(options.endTime,NaN));
        if (targets[stop.sourceId]) {
          assert.ok(stop.duration>=targets[stop.sourceId]);
          assert.ok(at+stop.duration<=model.timeMinutes(stop.sourceId==='science'?'17:30':'18:00',NaN));
          stats[stop.sourceId]++;
        }
        if (day.date && options.forecastDays.find(f=>f.date===day.date)?.condition==='rain') {
          assert.notEqual(stop.kind,'walk');
        }
        if (previous) {
          const estimate=model.travelEstimate(previous,stop,options.transport).travelEstimateMinutes;
          assert.equal(stop.travelEstimateMinutes,estimate);
          assert.ok(at>=model.timeMinutes(previous.time,NaN)+previous.duration+estimate);
          if (stop.kind==='cafe') assert.ok(estimate<=(options.transport==='walk'?20:30));
          stats.legs++;
        }
        previous=stop;
      }
    }
  }
}
console.log(JSON.stringify(stats,null,2));
