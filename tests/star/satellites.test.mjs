import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import satellite from '../../star/vendor/satellite-6.0.2.min.js';
import {catalogOrbits,groupRows,readOrbit,usableOrbit,skyPosition,observerAt} from '../../star/satellite-orbits.js';
import {featuredIds,loadActive,loadFeatured} from '../../star/satellite-catalog.js';
import {satelliteLayer} from '../../star/satellites.js';

globalThis.satellite=satellite;
const seed=await readFile(new URL('../../star/assets/featured-satellites.tle',import.meta.url),'utf8');
const rows=groupRows(seed,featuredIds);
const now=Date.parse('2026-12-13T17:30:00Z');
const site={lat:36.35,lon:127.38};
const csv='OBJECT_NAME,NORAD_CAT_ID,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY,BSTAR,MEAN_MOTION_DOT,MEAN_MOTION_DDOT\nSTARLINK-40096,101358,2026-12-12T22:00:01.999584,15.74678615,0.00002556,30.4998,324.1558,105.7823,248.1248,-0.00083727834,-0.00125803,0';

test('대표 위성의 검증된 궤도로 대전 하늘에서 천리안 방향과 고도를 구한다',()=>{
 const objects=rows.map(row=>readOrbit(row,now));
 assert.equal(new Set(objects.map(o=>o.id)).size,46);
 const date=new Date(now);
 for(const id of [43823,45246]){
  const p=skyPosition(objects.find(o=>o.id===id),date,observerAt(site),satellite.gstime(date));
  assert.ok(p.alt>47&&p.alt<49&&p.az>177&&p.az<180);
  assert.ok(p.range>37000&&p.range<38000);
 }
});

test('만료된 자료와 체크섬 오류를 숨기고 6자리 NORAD 번호를 구분한다',()=>{
 const iss=rows.find(r=>r.line1.startsWith('1 25544'));
 assert.equal(readOrbit(iss,now+8*86400000),null);
 assert.equal(readOrbit({...iss,line1:iss.line1.slice(0,68)+'x'},now),null);
 const o=catalogOrbits(csv,now).get(101358);
 assert.ok(usableOrbit(o,now));
 assert.ok(!usableOrbit(o,now+8*86400000));
 assert.throws(()=>catalogOrbits('<html>error</html>',now));
});

test('기본 파일이 없어도 미러에서 대표 위성을 읽는다',async t=>{
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'fetch',async url=>url.endsWith('/weather.tle')?new Response(seed):new Response('',{status:404}));
 const items=[];
 await loadFeatured(rows=>items.push(...rows));
 assert.ok(items.some(o=>o.id===43823));
});

test('전체 목록 원본이 잘못되면 일일 예비 자료를 읽는다',async t=>{
 t.mock.method(Date,'now',()=>now);
 const [header,line]=csv.split('\n');
 const item=Object.fromEntries(header.split(',').map((key,i)=>[key,line.split(',')[i]]));
 item.CONSTELLATION_ID='active';
 t.mock.method(globalThis,'fetch',async url=>new Response(url.includes('gp.php')?'bad':JSON.stringify({satellites:[item]})));
 let catalog;
 await loadActive(data=>{catalog=data;});
 assert.ok(catalog.has(101358));
});

test('외부 연결 없이도 화면 진입, 검색, 선택, 위치 변경, 일시정지가 동작한다',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const calls=[],messages=[];
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  if(!url.startsWith('file:'))throw Error('offline');
  return new Response(await readFile(new URL(url)));
 });
 globalThis.self={};
 globalThis.postMessage=m=>messages.push(m);
 await import('../../star/satellite-worker.js');
 const send=(type,props={})=>self.onmessage({data:{type,...props}});
 t.after(()=>{send('pause');delete globalThis.self;delete globalThis.postMessage;});
 send('start',{...site,finder:false});
 for(let i=0;messages.at(-1).busy&&i<100;i++)await new Promise(resolve=>setTimeout(resolve,5));
 const initial=messages.at(-1);
 assert.equal(initial.validCount,46);
 assert.ok(initial.sky.every(row=>row[3]>=0));
 assert.ok(initial.sky.some(row=>row[0]===43823));
 assert.ok(!calls.some(url=>url.includes('GROUP=active')));
 send('start',{...site,finder:true});
 send('query',{query:'천리안',page:0,revision:4,scope:'sky'});
 const list=messages.at(-1).list;
 assert.equal(list.count,2);
 assert.equal(list.revision,4);
 send('pick',{id:43823});
 const target=messages.at(-1).obj;
 assert.ok(target.satellite&&target.local.every(Number.isFinite)&&target.range>37000);
 send('start',{lat:37.5665,lon:126.978,finder:true});
 assert.notEqual(messages.at(-1).focus.alt,target.alt);
 send('query',{query:'ISS',page:0,revision:5,scope:'all'});
 assert.ok(messages.at(-1).list.items.some(row=>row[0]===25544));
 assert.ok(calls.every(url=>!url.includes('36.35')&&!url.includes('127.38')));
 send('pause');
 const count=messages.length;
 send('query',{query:'',page:0,revision:6,scope:'sky'});
 assert.equal(messages.length,count);
});

test('지도에서 대표 위성 아이콘을 그리고 사용자 설정으로 숨길 수 있다',t=>{
 const elems=new Map(),storage=new Map();
 function element(id){
  if(!elems.has(id))elems.set(id,{value:'',classList:{toggle(){}},toggleAttribute(){},setAttribute(){},addEventListener(){},close(){},replaceChildren(){}});
  return elems.get(id);
 }
 let worker;
 globalThis.document={getElementById:element};
 globalThis.localStorage={getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v)};
 globalThis.Worker=class{
  constructor(url){assert.equal(url.pathname.split('/').at(-1),'satellite-worker.js');worker=this;}
  postMessage(){} terminate(){worker=null;}
 };
 t.after(()=>{delete globalThis.document;delete globalThis.Worker;delete globalThis.localStorage;});
 const options={place:site,isActive:()=>true,redraw(){},onRemove(){}};
 const layer=satelliteLayer(options);
 layer.resume();
 worker.onmessage({data:{type:'sky',sky:[[43823,'천리안 2A호',178,48,true]],count:1,validCount:1,activeCount:0}});
 let lines=0;
 const hit=[],ctx={save(){},restore(){},translate(){},rotate(){},fillRect(){},strokeRect(){lines++;}};
 layer.draw(ctx,()=>[45,50],()=>true,()=>true,hit);
 assert.equal(hit[0].obj.id,43823);
 assert.equal(lines,3);
 const toggle=element('satelliteLayer');
 toggle.checked=false;toggle.onchange();
 assert.equal(worker,null);
 satelliteLayer(options).resume();
 assert.equal(worker,null);
});
