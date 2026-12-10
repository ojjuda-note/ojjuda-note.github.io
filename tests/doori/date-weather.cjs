'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const W=require('../../features/doori/date-weather.js');
const server=import('../../supabase/functions/date-forecast/forecast.mjs');
const H=3600000, t=Date.parse('2026-12-05T08:00:00+09:00'), d='2026-12-05';
const at=(date,h)=>Date.parse(date+'T00:00:00+09:00')+h*H;
const windowOptions={date:d,days:2,startTime:'12:30',endTime:'16:00',region:'서울',city:'종로구',point:{lat:37.576928,lng:126.983124}};
const hours=(date, values)=>values.map(([h,temp,pty=0,pop=0,wind=1])=>({at:at(date,h),temp,feels:temp,pty,pop,wind}));
const response=(h=[],changes={})=>({issuedAt:new Date(t-3*H).toISOString(),locationLabel:'서울 종로구 인근 예보',hours:h,
  alerts:[],alertStatus:'checked',alertCheckedAt:new Date(t).toISOString(),...changes});
function client(data) {
 const calls=[];
 return {calls, api:W.createClient({key:()=>'sb_publishable_test',now:()=>t,request:async(url,options)=>{
   calls.push({url,options});return typeof data==='function'?data():Response.json(data);
 }})};
}
test('only the chosen Korean meeting window influences the plan, with public cell and anonymous requests',async()=>{
 const f=client(response(hours(d,[[2,-20,3],[12,7],[13,8],[14,9,1,80],[15,6],[17,33]])));
 const {days}=await f.api.getForecast(windowOptions);const day=days[0];
 assert.equal(day.condition,'rain');assert.equal(day.minTemp,6);assert.equal(day.maxTemp,9);
 assert.equal(day.severeCold,false);assert.equal(day.outdoorRisk,'caution');assert.equal(day.alertStatus,'checked');
 assert.equal(days[1].condition,'unknown');assert.equal(days[1].alertStatus,'unknown');
 assert.deepEqual(day.hourly.map(x=>x.time),['12:00','13:00','14:00','15:00']);
 const req=f.calls[0],url=new URL(req.url);assert.deepEqual([...url.searchParams.keys()],['region','city','x','y']);
 assert(!req.url.includes('37.576928'));assert(!req.url.includes(d));assert.equal(req.options.credentials,'omit');
 await f.api.getForecast({...windowOptions,startTime:'14:00'});assert.equal(f.calls.length,1);
});
test('local advisory and forecast cold remain separate; a known future effective time is respected',async()=>{
 const tomorrow='2026-12-06', notices=[{code:'C',label:'한파주의보 · 서울 서북권',start:t-2*H,end:null}];
 const h=[...hours(d,[[12,8],[13,8],[14,8],[15,8]]),...hours(tomorrow,[[12,9],[13,9],[14,9],[15,9]])];
 const check=async a=>(await client(response(h,{alerts:a})).api.getForecast(windowOptions)).days;
 let [today,next]=await check(notices);assert(today.severeCold);assert.equal(today.outdoorRisk,'severe');assert(!next.severeCold);assert.equal(next.alertStatus,'unknown');
 [today,next]=await check([{...notices[0],start:at(tomorrow,14)}]);assert(!today.severeCold);assert(next.severeCold);
 assert(!(await check([{...notices[0],end:at(d,11)}]))[0].severeCold);
 [today]=await check([{...notices[0],start:at(d,18)}]);assert(!today.severeCold);
 const cold=(await client(response(hours(d,[[12,-13],[13,-12],[14,-11],[15,-11]]),{alertStatus:'unknown'})).api.getForecast(windowOptions)).days[0];
 assert(cold.severeCold);assert.equal(cold.alerts.length,0);assert.equal(cold.alertStatus,'unknown');
});
test('weather gaps, stale feeds, past dates and transport errors do not imply fair weather',async()=>{
 for(const body of [response(hours(d,[[14,11]])),response(hours(d,[[12,11],[13,12],[14,12],[15,12]]),{issuedAt:new Date(t-24*H).toISOString()}),()=>Promise.reject(Error('offline'))]) {
  const item=(await client(body).api.getForecast({...windowOptions,startTime:'09:00'})).days[0];assert.equal(item.condition,'unknown');
 }
 const c=client(response());const future=await c.api.getForecast({...windowOptions,date:'2027-01-01'});assert.equal(future.days[0].outdoorRisk,'unknown');
 await c.api.getForecast({...windowOptions,date:'2026-11-01'});assert.equal(c.calls.length,0);
});
test('KMA parser requires a fresh issue time, valid hourly values and short-term rows',async()=>{
 const {parseForecast}=await server;
 const day={date:d,midtermForecast:false,items:[{time:'13시',temp:'-4',chillTemp:'-9',pty:2,pop:'80',wsValue:3.5},
   {time:'14시',temp:null,pty:0},{time:'24시',temp:'2',pty:0}]};
 const html='<div>단기예보(현재부터 +<span>3</span>일까지): <b>12.05.(토) 05:00</b></div>\nconst rawDailyItems = '+JSON.stringify([day,{...day,midtermForecast:true}])+';';
 const v=parseForecast(html,t);assert.equal(v.hours.length,2);assert.equal(v.hours[1].at,at('2026-12-06',0));assert.equal(v.hours[0].temp,-4);
 assert.throws(()=>parseForecast(html,t+24*H),/Outdated/);
});
test('warning zones, future starts, cancellation and missing polygons are resolved precisely',async()=>{
 const {localAlerts}=await server;const box=(x,id,name)=>({properties:{code:'L1',regId:id,regKo:name},geometry:{type:'Polygon',
  coordinates:[[[x,37],[x+1,37],[x+1,38],[x,38],[x,37]]]}});
 const boundaries={features:[box(126,'L1A','서울 서부'),box(127,'L1B','서울 동부')]};
 const notice={regId:'L1A',wrn:'C',lvl:'2',cmd:'발표',effect:true,tmFc:'202612042000',tmEf:'202612050000'};
 const point={lat:37.5,lon:126.5}, notices=localAlerts([notice],boundaries,point,t);assert.equal(notices[0].label,'한파주의보 · 서울 서부');
 assert.equal(localAlerts([{...notice,regId:'L1B'}],boundaries,point,t).length,0);
 assert.equal(localAlerts([{...notice,cmd:'해제'}],boundaries,point,t).length,0);
 assert.equal(localAlerts([{...notice,regId:'L1B'}],boundaries,{...point,lon:126.99},t).length,1);
 assert.throws(()=>localAlerts([notice],null,point,t));
 assert.throws(()=>localAlerts([notice],boundaries,{lat:33.5,lon:125.5},t));assert.deepEqual(localAlerts([],null,point,t),[]);
});
test('public handler accepts only coarse local lookup, preserves no-forecast fallback and restricts CORS',async()=>{
 const {createHandler,resolvePoint}=await server;
 const root='https://example.com/functions/v1/date-forecast';
 for (const q of ['?x=126.93&y=37.56','?lat=37.567891&lon=126.912345','?region=경기&city=남극','?region=경기&region=서울','?x=9999&y=750']) assert.equal(resolvePoint(new URL(root+q)),null);
 assert.match(resolvePoint(new URL(root+'?region=광주')).label,/광주 대표/);
 assert.match(resolvePoint(new URL(root+'?region=경기&city=수원시')).label,/수원시/);
 const handle=createHandler({keys:['example'],request:async url=>url.includes('/api/wrn')?Response.json([]):new Response(null,{status:503}),now:()=>t});
 assert.equal((await handle(new Request(root+'?region=서울'))).status,401);
 assert.equal((await handle(new Request(root+'?region=서울',{headers:{origin:'https://example.org',apikey:'example'}}))).status,403);
 const reply=await handle(new Request(root+'?region=서울',{headers:{origin:'https://ojjuda.kr',apikey:'example'}}));
 assert.equal(reply.status,200);assert.equal(reply.headers.get('Access-Control-Allow-Origin'),'https://ojjuda.kr');assert.deepEqual((await reply.json()).hours,[]);
});

test('next-week afternoon forecast uses the half-day source and does not invent an hourly temperature',async()=>{
 const date='2026-12-10', opts={...windowOptions,date,startTime:'15:00',endTime:'18:00',days:1};
 const periods=[{date,part:'오전',weather:'흐리고 눈',pop:80,min:-2,max:6},{date,part:'오후',weather:'구름많음',pop:20,min:-2,max:6}];
 const c=client(response([],{periods,mediumIssuedAt:new Date(t-H).toISOString()}));
 const result=(await c.api.getForecast(opts)).days[0];assert.equal(result.condition,'fair');assert.equal(result.precision,'half-day');
 assert.match(result.summary,/오후 구름많음/);assert.match(result.summary,/하루 -2~6℃/);assert(!result.summary.includes('눈'));assert.equal(result.hourly.length,0);
 const partial=client(response([],{periods:periods.slice(0,1),mediumIssuedAt:new Date(t-H).toISOString()}));
 assert.equal((await partial.api.getForecast({...opts,startTime:'10:00'})).days[0].condition,'unknown');
});
test('route verification deduplicates across plans, prioritises risky stops, bounds fan-out and skips future requests',async()=>{
 const row=(i,kind='cafe',name='카페')=>({name,kind,lat:36.5+i*.051,lng:127,region:'충북'});
 const items=Array.from({length:14},(_,i)=>row(i));items.push(row(15,'unique','옥외 놀이기구'));
 const courses=[{days:[{stops:items}]},{days:[{stops:items.slice().reverse()}]}];
 const f=client(response(hours(d,[[12,2],[13,2],[14,2],[15,2]])));
 const verified=await f.api.verifyRouteAreas(courses,windowOptions);
 assert.equal(f.calls.length,12);assert.equal(Object.keys(verified.areas).length,12);assert.equal(verified.uncheckedKeys.length,3);
 assert(verified.areas[W.keyForPlace(items[14])]);assert.equal(W.keyForPlace({lat:null,lng:127}),'');
 await f.api.verifyRouteAreas(courses,windowOptions);assert.equal(f.calls.length,12);
 const later=await f.api.verifyRouteAreas(courses,{...windowOptions,date:'2027-01-10'});assert.equal(Object.keys(later.areas).length,0);assert.equal(f.calls.length,12);
});

test('a week combines hourly and medium-range forecasts by Korean date without filling a missing day',async()=>{
  const dates=Array.from({length:7},(_,i)=>'2026-12-'+String(5+i).padStart(2,'0'));
  const short=dates.slice(0,3).flatMap((date,i)=>hours(date,[12,13,14,15].map(h=>[h,12,i===1?1:0])));
  const periods=[
    {date:dates[3],part:'오후',weather:'눈',min:-3,max:2},
    {date:dates[4],part:'오후',weather:'맑음',min:5,max:15},
    {date:dates[6],part:'종일',weather:'비',min:6,max:10}
  ];
  const c=client(response(short,{periods,mediumIssuedAt:new Date(t-H).toISOString()}));
  const {days}=await c.api.getForecast({...windowOptions,days:7});
  assert.deepEqual(days.map(day=>day.date),dates);
  assert.deepEqual(days.map(day=>day.condition),['fair','rain','fair','snow','fair','unknown','rain']);
  assert.deepEqual(days.slice(3).map(day=>day.precision),['half-day','half-day',undefined,'daily']);
  assert.equal(c.calls.length,1);
});

test('route verification includes sites from the last day when the first day has many weather cells',async()=>{
  const site=i=>({name:'야외 놀이공원',kind:'unique',indoor:false,lat:36+i*.052,lng:127,region:'충북'});
  const sites=Array.from({length:19},(_,i)=>site(i));
  const days=[{stops:sites.slice(0,13)},...sites.slice(13).map(p=>({stops:[p]}))];
  const f=client(response(hours(d,[[12,10],[13,10],[14,10],[15,10]])));
  const result=await f.api.verifyRouteAreas([{days}],{...windowOptions,days:7});
  for(const day of days) assert.ok(result.areas[W.keyForPlace(day.stops[0])]);
  assert.equal(f.calls.length,12);
});
