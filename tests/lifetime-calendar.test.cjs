const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const read=f=>readFileSync(path.resolve(__dirname,'..',f),'utf8');
const {execFileSync}=require('node:child_process');

const EXT='../features/lifetime/health/external.mjs?test=20261217-cal1';
const todayKst=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);

const sample=`BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Samsung//Calendar//KO
X-WR-CALNAME:내 일정
BEGIN:VEVENT
UID:exam-1
SUMMARY:치과 정기 검진
DTSTART;TZID=Asia/Seoul:20261220T093000
DTEND;TZID=Asia/Seoul:20261220T103000
END:VEVENT
BEGIN:VEVENT
UID:exam-2
SUMMARY:아주 긴 제목이 여러 줄로 접혀 있어요 그리고 한국어도 깨지지 않아
 야 해요
DTSTART;VALUE=DATE:20261224
RRULE:FREQ=YEARLY
END:VEVENT
BEGIN:VEVENT
UID:exam-3
SUMMARY:주간 회의
DTSTART:20261221T000000Z
DTEND:20261221T010000Z
RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4
EXDATE:20261223T000000Z
END:VEVENT
BEGIN:VEVENT
UID:exam-4
SUMMARY:취소한 일정
DTSTART;TZID=Asia/Seoul:20261222T120000
STATUS:CANCELLED
END:VEVENT
BEGIN:VEVENT
UID:exam-3
RECURRENCE-ID:20261228T000000Z
SUMMARY:주간 회의 (시간 변경)
DTSTART:20261228T050000Z
DTEND:20261228T060000Z
END:VEVENT
END:VCALENDAR`;

test('ICS import keeps Korean text, folded lines, all-day and cancelled rules',async()=>{
 const {parseIcs}=await import(EXT);
 const [calendar]=parseIcs(sample);
 assert.equal(calendar.name,'내 일정');
 const dental=calendar.events.find(e=>e.title==='치과 정기 검진');
 assert.equal(dental.date,'2026-12-20');
 assert.equal(dental.time,'09:30');
 assert.equal(dental.endTime,'10:30');
 const folded=calendar.events.find(e=>e.title.startsWith('아주 긴 제목'));
 assert.match(folded.title,/한국어도 깨지지 않아야 해요$/);
 assert.equal(folded.allDay,true);
 assert.equal(folded.recur.freq,'yearly');
 assert.equal(calendar.events.some(e=>e.title==='취소한 일정'),false);
 const meeting=calendar.events.find(e=>e.title==='주간 회의');
 assert.equal(meeting.date,'2026-12-21');
 assert.equal(meeting.time,'09:00');
 assert.deepEqual(meeting.recur.byday,[1,3]);
 assert.equal(meeting.recur.until,'2026-12-30');
 assert.deepEqual(meeting.skip,['2026-12-23','2026-12-28']);
});

test('UTC and Seoul times land on the same Korean day',async()=>{
 const {parseStamp}=await import(EXT);
 assert.deepEqual([parseStamp('20261221T000000Z').date,parseStamp('20261221T000000Z').time],['2026-12-21','09:00']);
 assert.deepEqual([parseStamp('20261220T235500Z').date,parseStamp('20261220T235500Z').time],['2026-12-21','08:55']);
 assert.deepEqual([parseStamp('20261220T093000',{TZID:'Asia/Seoul'}).date,parseStamp('20261220T093000',{TZID:'Asia/Seoul'}).time],['2026-12-20','09:30']);
 assert.equal(parseStamp('20261220',{VALUE:'DATE'}).allDay,true);
});

test('repeats respect interval, weekday, month and modified instances',async()=>{
 const {eventsBetween,addCalendar}=await import(EXT);
 const state={v:1,calendars:[]};
 addCalendar(state,{source:'ics',name:'반복',events:[
  {title:'평일 출근',date:'2026-12-17',time:'09:00',endTime:'',allDay:false,recur:{freq:'weekly',interval:1,until:'',byday:[1,2,3,4,5]},skip:[]},
  {title:'월말 정산',date:'2026-01-31',time:'',endTime:'',allDay:true,recur:{freq:'monthly',interval:1,until:'',byday:null},skip:[]},
  {title:'매일 약',date:'2026-12-15',time:'08:00',endTime:'',allDay:false,recur:{freq:'daily',interval:2,until:'2026-12-21',byday:null},skip:['2026-12-19']},
 ]});
 const work=eventsBetween(state,'2026-12-14','2026-12-20').filter(e=>e.title==='평일 출근').map(e=>e.day);
 assert.deepEqual(work,['2026-12-17','2026-12-18']);
 const pills=eventsBetween(state,'2026-12-14','2026-12-22').filter(e=>e.title==='매일 약').map(e=>e.day);
 assert.deepEqual(pills,['2026-12-15','2026-12-17','2026-12-21']);
 const month=eventsBetween(state,'2026-02-01','2026-03-31').filter(e=>e.title==='월말 정산').map(e=>e.day);
 assert.deepEqual(month,['2026-03-31']);
});

test('phone calendar rows merge with imported ones and stay read-only',async()=>{
 const {eventsBetween,addCalendar}=await import(EXT);
 const state={v:1,calendars:[]};
 addCalendar(state,{source:'ics',name:'내 일정',events:[{title:'가져온 일정',date:'2026-12-18',time:'14:00',endTime:'',allDay:false,recur:null,skip:[]}]});
 const live=[{date:'2026-12-18',time:'',endTime:'',allDay:true,title:'삼성 캘린더 종일',calendar:'내 폰'}];
 const list=eventsBetween(state,'2026-12-18','2026-12-18',live);
 assert.deepEqual(list.map(e=>[e.title,e.source]),[['삼성 캘린더 종일','phone'],['가져온 일정','ics']]);
 assert.equal(list[0].label,'휴대폰 달력');
 assert.equal(eventsBetween(state,'2026-12-18','2026-12-18',null).length,1);
});

test('re-importing one calendar replaces it instead of duplicating',async()=>{
 const {addCalendar,removeCalendar,saveState,loadState,emptyState}=await import(EXT);
 const state=emptyState();
 addCalendar(state,{source:'ics',name:'직장',events:[{title:'A',date:'2026-12-18',time:'',endTime:'',allDay:true,recur:null,skip:[]}]});
 addCalendar(state,{source:'ics',name:'직장',events:[{title:'B',date:'2026-12-19',time:'',endTime:'',allDay:true,recur:null,skip:[]}]});
 assert.equal(state.calendars.filter(c=>c.name==='직장').length,1);
 assert.equal(state.calendars[0].events[0].title,'B');
 const store=new Map();
 const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 assert.equal(saveState(state,storage),true);
 assert.equal(loadState(storage).calendars.length,1);
 assert.equal(removeCalendar(state,state.calendars[0].id),true);
 assert.equal(state.calendars.length,0);
});

test('native bridge exposes a calendar request without storing anything',()=>{
 const ticket='c60ac521-e844-4c78-a91f-712d2bac24db';
 const w=new JSDOM('<!doctype html>',{runScripts:'outside-only',url:'https://ojjuda.kr/lifetime/#lt-device-'+ticket}).window;
 w.eval(read('features/lifetime/health/device-entry.js'));
 let ready=false;
 w.lifetimeDevice.onReady(()=>ready=true,()=>{});
 const events=[],port={postMessage:v=>events.push(v)};
 w.dispatchEvent(new w.MessageEvent('message',{origin:'https://ojjuda.kr',data:'ojjuda-lifetime-device-v1',ports:[port]}));
 assert.equal(ready,true);
 w.lifetimeDevice.calendar(124,'2026-11-16');
 w.lifetimeDevice.calendar(0,'2026-11-16');
 w.lifetimeDevice.calendar(124,'16-11-2026');
 assert.deepEqual(events,[ticket+'|cal|2026-11-16|124']);
 assert.equal(w.localStorage.length,0);
 w.close();
});

test('device snapshot accepts a bounded calendar window and ignores broken rows',async()=>{
 const {JSDOM:Dom}=require('jsdom');
 const dom=new Dom('<!doctype html>',{url:'https://ojjuda.kr/lifetime/',pretendToBeVisual:true});
 const listeners={};
 let receive=null;
 const bridge={
  onReady(fn,cb){receive=cb;fn()},
  read(){},
  calendar(days,from){bridge.asked=[days,from]},
 };
 let changes=0;
 const realSetInterval=global.setInterval;
 global.window=dom.window;global.document=dom.window.document;global.setInterval=()=>0;
 const {deviceSnapshot}=await import('../features/lifetime/health/device.mjs?test=20261217-cal1');
 const selected=todayKst();
 const state=deviceSnapshot(bridge,()=>changes++,()=>selected,()=>true);
 assert.equal(state.calendar.supported,true);
 const from=new Date(Date.now()+32400000-31*86400000).toISOString().slice(0,10);
 assert.equal(bridge.asked,undefined,'activity request gets the first channel turn');
 receive(JSON.stringify({kind:'lifetime.activity.1',d:selected,rev:1,offset:0,points:[],steps:{}}));
 state.refresh();
 assert.deepEqual(bridge.asked,[124,from]);
 receive(JSON.stringify({kind:'lifetime.calendar.1',granted:true,events:[
  {d:'2026-12-18',tm:'09:00',end:'10:00',t:'치과',cal:'내 폰',all:false},
  {d:'2026-12-19',tm:'',end:'',t:'종일 일정',cal:'삼성 캘린더',all:true},
 ]}));
 assert.equal(state.calendar.granted,true);
 assert.deepEqual(state.calendar.events.map(e=>[e.date,e.title,e.allDay]),[['2026-12-18','치과',false],['2026-12-19','종일 일정',true]]);
 const before=state.calendar.events.length;
 receive(JSON.stringify({kind:'lifetime.calendar.1',granted:true,events:[{d:'어제',tm:'09:00',t:'깨진 값',all:false}]}));
 receive(JSON.stringify({kind:'lifetime.calendar.1',granted:true,events:[{d:'2026-12-20',tm:'9시',t:'잘못된 시각',all:false}]}));
 assert.equal(state.calendar.events.length,before);
 assert.equal(dom.window.localStorage.length,0);
 global.setInterval=realSetInterval;
 delete global.window;delete global.document;
 dom.window.close();
});

test('Android lifetime manifest asks for calendar reading and a calendar screen',()=>{
 const script=path.resolve(__dirname,'..','ops/android-apps/scripts/prepare_resources.py');
 const out=execFileSync(process.platform==='win32'?'python':'python3',['-c',`
import importlib.util,sys
sys.path.insert(0,r'${path.dirname(script)}')
spec=importlib.util.spec_from_file_location('prepare_resources',r'${script}')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
assert 'android.permission.READ_CALENDAR' in module.LIFETIME_PERMISSIONS
assert 'CalendarActivity' in module.LIFETIME_COMPONENTS
assert 'SleepReceiver' in module.LIFETIME_COMPONENTS and 'SleepReceiver' not in module.AGIT_LOCATION_COMPONENTS
assert 'RECORD_AUDIO' not in module.LIFETIME_PERMISSIONS
assert 'ojjuda' in module.LIFETIME_COMPONENTS and '/calendar' in module.LIFETIME_COMPONENTS
assert 'READ_CALENDAR' not in module.AGIT_LOCATION_PERMISSIONS
print('ok')
`],{encoding:'utf8'});
 assert.equal(out.trim(),'ok');
 const reader=read('ops/android-apps/app/src/lifetime/java/kr/ojjuda/lifetime/recording/CalendarReader.java');
 assert.match(reader,/READ_CALENDAR/);
 assert.match(reader,/CalendarContract\.Instances/);
 assert.equal(/EVENT_LOCATION/.test(reader),false);
 const snapshot=read('ops/android-apps/app/src/lifetime/java/kr/ojjuda/lifetime/recording/ActivitySnapshot.java');
 assert.match(snapshot,/"cal\|"/);
});

test('the health screen shows imported events in 오늘·건강 달력 with a read-only badge',async t=>{
 const {addCalendar}=await import(EXT);
 const day=todayKst();
 const dom=new JSDOM(read('lifetime/index.html'),{url:'https://ojjuda.kr/lifetime/',runScripts:'outside-only',pretendToBeVisual:true});
 t.after(()=>dom.window.close());
 const w=dom.window;
 w.matchMedia=()=>({matches:true});
 w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
 for(const [id,url] of [['healthStyle','style.css'],['faceStyle','clock.css']]){
  const style=w.document.createElement('style');style.textContent=read('features/lifetime/health/'+url);w.document.head.append(style);
  Object.defineProperty(w.document.getElementById(id),'sheet',{value:style.sheet});
 }
 w.eval(['population','research','estimate','conditions','survival','clock-scenery','clock-display','clock'].map(f=>read('features/lifetime/'+f+'.js')).join('\n'));
 w.localStorage.setItem('life-clock-settings-v3',JSON.stringify({birth:'2004-03-15',birthTime:'08:45',referenceDay:day,fields:{basis:'women',region:'대전',sleepBand:'1'},play:[]}));
 const state={v:1,calendars:[]};
 addCalendar(state,{source:'google',name:'직장',events:[{title:'구글 주간 회의',date:day,time:'10:00',endTime:'11:00',allDay:false,recur:null,skip:[]}]});
 w.localStorage.setItem('ojjuda:lifetime:calendar:v1',JSON.stringify({v:1,calendars:state.calendars}));
 const old={};
 for(const k of ['window','document','localStorage','FormData','StorageEvent','setInterval']){
  old[k]=global[k];global[k]=k==='window'?w:k==='setInterval'?w.setInterval.bind(w):w[k];
 }
 t.after(()=>Object.assign(global,old));
 await import('../features/lifetime/health/app.mjs?test=20261217-cal1');
 await new Promise(r=>setImmediate(r));
 const doc=w.document;
 const click=v=>{const p=doc.querySelector('dialog#sheet[open]')||doc;const btn=p.querySelector('[data-do="'+v+'"]');assert(btn,v);btn.click()};
 const row=doc.querySelector('#app .eventrow.ext');
 assert(row,'today tab lists the linked event');
 assert.match(row.textContent,/구글 주간 회의/);
 assert.match(row.querySelector('.extTag').textContent,/구글 · 직장/);
 assert.equal(row.querySelector('.tick'),null,'linked events are read-only');
 row.querySelector('[data-do="calendars"]').click();
 assert.match(doc.querySelector('#sheet').textContent,/휴대폰 달력/);
 assert.match(doc.querySelector('#sheet').textContent,/구글 캘린더/);
 assert.match(doc.querySelector('#sheet').textContent,/파일에서 가져오기/);
 assert(doc.querySelector('#calendarFile'),'file import control');
 click('close');
 click('nav3');
 const chosen=doc.querySelector('#app .calGrid button.chosen');
 assert(chosen,'selected day');
 assert(chosen.querySelector('em.ext'),'calendar grid marks the linked day');
 assert.match(doc.querySelector('#app').textContent,/일정 연동 관리/);
 click('settings');
 const setting=[...doc.querySelectorAll('#sheet [data-do="calendars"]')][0];
 assert(setting,'settings row');
 assert.match(setting.textContent,/구글/);
});
