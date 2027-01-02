const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const flush=()=>new Promise(resolve=>setTimeout(resolve,20));
test('the identical six app directory renders once with one current app and one Focus entry',async t=>{
 const {window:w}=new JSDOM('<body></body>',{url:'https://ojjuda.kr/world.html',runScripts:'outside-only'});
 t.after(()=>w.close());w.eval(read('shared/brand/app-directory.js'));
 for(const app of ['agit','park','pajang','star','lifetime','focus']){
  const directory=w.document.createElement('ojjuda-directory');
  directory.setAttribute('current',app);w.document.body.append(directory);
  assert.equal(directory.querySelectorAll('.od-grid > *').length,6);
  assert.equal(directory.querySelectorAll('[aria-current="page"]').length,1);
  assert.equal(directory.querySelectorAll('.od-grid a').length,5);
  assert.equal(directory.querySelectorAll('.od-grid > *').length,6);
  assert.equal(directory.querySelectorAll('.od-info a[href*="tester"]').length,0);
  assert.equal([...directory.querySelectorAll('.od-grid > *')].filter(e=>e.textContent.startsWith('오쭈다 카메라')).length,1);
  assert.ok(!directory.querySelector('[href*="agit2"]'));
  directory.remove();
 }
 await flush();
});
test('member taps on a gift and an event reach a new detail, not a silent list',async t=>{
 const {window:w}=new JSDOM('<body><div data-notifications-slot></div></body>',{url:'https://ojjuda.kr/world.html',runScripts:'outside-only',pretendToBeVisual:true});
 t.after(()=>w.close());
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 const stamp='2026-12-24T10:02:00Z',calls=[];
 const items=[{id:'gift',kind:'visit_gift',origin_app:'common',created_at:stamp,first_visit_ju:10,launch_ju:5,claimed:false},
 {id:'news',kind:'broadcast_update',origin_app:'common',source:'updates',created_at:stamp,summary:'크리스마스 이벤트 안내'}];
 const client={schema(){return this},auth:{onAuthStateChange(){}},async rpc(name,args){calls.push([name,args]);
  if(name==='list_app_notifications')return {data:{app:'agit',items,unread_count:2}};
  if(name==='app_notification_summary')return {data:{app:'agit',unread_count:2}};
  if(name==='mark_app_notifications_read_state')return {data:{app:'agit',changed:1,shared:true}};
  if(name==='claim_visit_gift'){items[0].claimed=true;return {data:{amount:15,replayed:false}};}
  return {data:0};
 }};
 let wallet=0;w.OjjudaCharge={open:()=>wallet++};w.eval(read('note/notifications.js'));
 const api=w.OjjudaNotifications.install({app:'agit',client,getUserId:()=> 'member'});
 api.open();await flush();
 const row=id=>w.document.querySelector('[data-notification-id="'+id+'"]');
 row('gift').click();
 const detail=()=>w.document.querySelector('.nn-detail-dialog[open]');
 assert.equal(api.isOpen(),false);assert.match(detail().textContent,/15 ZU/);
 assert.equal(calls.filter(([name])=>name==='claim_visit_gift').length,0);
 [...detail().querySelectorAll('button')].find(b=>b.textContent==='선물 받기').click();await flush();
 assert.equal(calls.filter(([name])=>name==='claim_visit_gift').length,1);
 [...detail().querySelectorAll('button')].find(b=>b.textContent==='ZU 잔액·내역 보기').click();assert.equal(wallet,1);
 api.open();await flush();row('news').click();
 assert.equal(api.isOpen(),false);assert.match(detail().textContent,/크리스마스 이벤트 안내/);
 await flush();assert.ok(calls.some(([name])=>name==='mark_app_notifications_read_state'));
});
test('regional weather shares a single fixed default and never presents it as GPS',async t=>{
 const m=await import('../shared/location/regional-weather.mjs');
 assert.equal(m.defaultCity[1],'대전');
 assert.equal(m.locationLabel({live:false,lat:0,lon:0}),'대전 기준 · GPS 미사용');
 assert.equal(m.locationLabel({live:true,lat:36.3504,lon:127.3845}),'대전 기준 · GPS 사용');
 assert.equal(m.locationLabel({pending:true}),'위치 확인 중');
 let count=0;const old=global.fetch;t.after(()=>global.fetch=old);
 global.fetch=async url=>{count++;assert.equal(url.searchParams.get('latitude'),'36.3504');return {ok:true,json:async()=>({current:{temperature_2m:4.3,weather_code:2,is_day:0}})};};
 const [a,b]=await Promise.all([m.currentWeather(),m.currentWeather(m.defaultCity)]);
 assert.equal(a.temp,4);assert.equal(b.label,'흐림');assert.equal(count,1);
 assert.equal((await m.currentWeather()).temp,4);assert.equal(count,1);
});

test('closed camera testing does not send unregistered users to a public-store dead end',()=>{
 const files=['shared/brand/app-directory.js','park/integration.js','features/pajang/src/app/account-settings.tsx','features/lifetime/health/dashboard-ui.mjs','star/index.html','download.html'];
 for(const f of files){
  const source=read(f);
  assert.ok(source.includes('/focus/'),f);
  assert.ok(!source.includes('store/apps/details?id=kr.framenote.camera.studio'),f);
 }
 const landing=read('focus/index.html');
 assert.match(landing,/비공개 테스트 설치/);
 assert.match(landing,/https:\/\/play\.google\.com\/apps\/testing\/kr\.framenote\.camera\.studio/);
 assert.ok(landing.includes('/tester/?from=focus'));
 assert.ok(!landing.includes('store/apps/details?id=kr.framenote.camera.studio'));
});
