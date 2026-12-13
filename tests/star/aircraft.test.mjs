import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readFlights,skyFlights,region,routeLabel} from '../../star/aircraft-data.js';
import {aircraftLayer} from '../../star/aircraft.js';

const now=Date.parse('2026-12-13T18:00:00Z');
const site={lat:36.3524,lon:127.3845,live:true};
const row={hex:'abc123',flight:'KAL123  ',category:'A3',t:'A321',lat:site.lat+.09,lon:site.lon,alt_geom:32808,alt_baro:32500,seen_pos:0,gs:450,track:90};
const data=(...ac)=>({now:now/1000,ac});
const point=(extra={},place=site,delay=0)=>skyFlights(readFlights(data({...row,...extra}),now),place,now+delay)[0];

test('한국 관측 시에는 관측자 좌표와 관계없이 같은 지역을 조회한다',()=>{
 for(const [lat,lon] of [[37.5665,126.978],[36.35,127.38],[33.4,126.42],[35.18,129.08],[37.51,130.9]])
  assert.equal(region({lat,lon}),'36/128');
 assert.equal(region({lat:51.543,lon:-.2934}),'52/0');
});
test('북쪽 비행기의 고도각, 직선거리와 단위 변환을 검산한다',()=>{
 const f=point();
 assert.ok(Math.min(f.az,360-f.az)<.001);
 assert.ok(Math.abs(f.alt-45)<.12);
 assert.ok(Math.abs(f.range-Math.sqrt(200))<.04);
 assert.ok(Math.abs(f.height-10000)<1);
 assert.ok(Math.abs(f.speed-833.4)<1e-8);
 assert.equal(f.airline,'대한항공');
 assert.equal(f.callsign,'KAL123');
 assert.ok(point({},{...site,height:1800}).alt<f.alt);
});
test('지도에 투영할 방향이 이동에 따라 바뀌며 좌표는 새로 계산한다',()=>{
 const later=point({},site,10000);
 assert.ok(later.az>12&&later.az<14);
 assert.ok(later.ahead[0]>later.local[0]);
 assert.ok(Math.abs(point({lat:site.lat,lon:site.lon+.1}).az-90)<.1);
 assert.ok(Math.abs(point({lat:site.lat,lon:site.lon}).alt-90)<.01);
 assert.ok(point({},{...site,lat:site.lat+.16}).alt>45);
});
test('지상, 잘못된 좌표, 비공개, 군용, 오래된 기록, 먼 항공기를 걸러낸다',()=>{
 for(const patch of [{lat:null},{lon:181},{lat:0},{flight:''},{hex:'bad'},{category:'C1'},
  {alt_baro:'ground'},{alt_baro:null,alt_geom:null},{seen_pos:32},{dbFlags:1},{dbFlags:4},{dbFlags:8}])
  assert.equal(point(patch),undefined);
 assert.equal(point({},site,30001),undefined);
 assert.equal(point({gs:undefined},site,16000),undefined);
 assert.equal(point({alt_geom:null}).height,row.alt_baro*.3048);
 assert.equal(point({gs:null}).speed,null);
 assert.throws(()=>readFlights(data(row),now+31000),/stale/);
 assert.throws(()=>readFlights(data(row),now-11000),/stale/);
 assert.throws(()=>readFlights({ac:[row]},now),/format/);
});
test('중복 항공기는 최신 관측을 쓰고, 밀리초 시각도 처리한다',()=>{
 const flights=readFlights({now,ac:[row,{...row,seen_pos:2,gs:1}]},now);
 assert.equal(flights.length,1);assert.ok(Math.abs(flights[0].speed-833.4)<1e-8);
});
test('호출부호가 일치하고 경로와 부합할 때만 추정 노선을 제공한다',()=>{
 const route={callsign:'KAL123',_airport_codes_iata:'ICN-NRT',_airports:[{lat:37.47,lon:126.45},{lat:35.77,lon:140.39}]};
 const east={lat:36.9,lon:130};
 assert.equal(routeLabel(route,'KAL123',{lat:51,lon:.1}),'');
 assert.equal(routeLabel(route,'KAL123',null),'');
 assert.equal(routeLabel({...route,_airports:null},'KAL123',east),'');

 assert.equal(routeLabel(route,'KAL123',east),'인천 (ICN) → 도쿄 나리타 (NRT)');
 assert.equal(routeLabel(route,'KAL456',east),'');
 assert.equal(routeLabel({...route,plausible:false},'KAL123',east),'');
 assert.equal(routeLabel({...route,_airport_codes_iata:'unknown'},'KAL123',east),'');
});

function controls(t,fetch){
 const elements=new Map();
 class El{
  constructor(){this.dataset={};this.value='';this.children=[];this.classList={toggle(){}};}
  toggleAttribute(){}
  get firstChild(){return this.children[0];}
  get lastChild(){return this.children.at(-1);}
  append(...items){this.children.push(...items);}
  replaceChildren(f){this.children=f?.children||[];}
  showModal(){this.open=true;}
  close(){this.open=false;}
  closest(){return this;}
 }
 function element(id){if(!elements.has(id))elements.set(id,new El());return elements.get(id);}
 globalThis.document={getElementById:element,createElement:()=>new El(),createDocumentFragment:()=>new El()};
 globalThis.Path2D=class{};
 t.mock.method(globalThis,'fetch',fetch);
 t.mock.timers.enable({apis:['Date','setInterval'],now});
 let layer,selected=null;
 layer=aircraftLayer({place:site,isActive:()=>true,redraw(){},
  onPick(o){selected=o;layer.track(o);},onRemove(){selected=null;},onChange(o){selected=o;}});
 t.after(()=>{layer.pause();delete globalThis.document;delete globalThis.Path2D;});
 return {layer,element,selected:()=>selected};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('열 때만 불러오며 지도 선택, 검색, 노선, 백그라운드 중단과 표시 해제를 처리한다',async t=>{
 const urls=[];
 const {layer,element,selected}=controls(t,async (url,opt)=>{
  urls.push(url);assert.equal(opt.credentials,'omit');
  if(url.includes('/routes/'))assert.equal(opt.headers,undefined);
  else assert.match(opt.headers.apikey,/^sb_publishable_/);
  return Response.json(url.includes('/routes/')?{callsign:'KAL123',_airport_codes_iata:'GMP-CJU',_airports:[{lat:37.56,lon:126.79},{lat:33.51,lon:126.49}]}:data(row));
 });
 assert.equal(urls.length,0);
 layer.open();await settle();
 assert.equal(urls[0],'https://ziezbdjofcugznowiuda.supabase.co/functions/v1/star-aircraft?region=36/128');
 const list=element('aircraftList'),search=element('aircraftSearch');
 assert.equal(list.children.length,1);search.value='없음';search.oninput();
 assert.equal(list.children.length,0);search.value='kal';search.oninput();assert.equal(list.children.length,1);
 const hit=[],ctx={save(){},translate(){},rotate(){},stroke(){},fill(){},restore(){}};
 layer.draw(ctx,o=>[o[0],o[1]],()=>true,()=>true,hit);assert.equal(hit[0].obj.callsign,'KAL123');
 list.onclick({target:list.firstChild});await settle();
 assert.match(layer.details(selected()).route,/김포.*제주/);
 assert.equal(urls.length,2);assert.equal(urls[1],'https://vrs-standing-data.adsb.lol/routes/KA/KAL123.json');
 layer.pause();t.mock.timers.tick(32000);assert.equal(urls.length,2);
 layer.resume();await settle();assert.equal(selected(),null);
 const toggle=element('aircraftLayer');toggle.checked=false;toggle.onchange();
 t.mock.timers.tick(60000);assert.equal(urls.length,3);assert.equal(list.children.length,0);
});
test('조회 한도가 걸리면 대기 시간 동안 요청하지 않는다',async t=>{
 let calls=0;
 const {layer,element}=controls(t,async()=>{calls++;return new Response('',{status:429,headers:{'Retry-After':'120'}});});
 layer.open();await settle();assert.match(element('aircraftEmpty').textContent,/한도/);
 t.mock.timers.tick(90000);assert.equal(calls,1);
 t.mock.timers.tick(30000);await settle();assert.equal(calls,2);
});
test('화면이 닫힌 뒤 늦게 도착한 응답으로 비행기가 다시 그려지지 않는다',async t=>{
 let finish;
 const {layer,element}=controls(t,()=>new Promise(resolve=>{finish=resolve;}));
 layer.open();layer.pause();finish(Response.json(data(row)));await settle();
 assert.equal(element('aircraftList').children.length,0);
});
test('두 진입점에서 지도와 스타일의 새 버전을 읽고 비행기 메뉴를 제공한다',async()=>{
 const file=name=>readFile(new URL('../../star/'+name,import.meta.url),'utf8');
 const map=await file('index.html'),stories=await file('stories.html');
 for(const html of [map,stories]){
  assert.match(html,/navigation\.js\?v=20261214-switch1/);
  assert.match(html,/orbit\.css\?v=20261214-switch1/);
 }
 assert.equal(new Set([...map.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])).size,[...map.matchAll(/ id="([^"]+)"/g)].length);
 assert.match(map,/id="aircraftPicker".*비행기/);
 assert.match(map,/ODbL 1.0/);
 assert.match(await file('app.js'),/aircraft\?\.pause\(\)/);
});
