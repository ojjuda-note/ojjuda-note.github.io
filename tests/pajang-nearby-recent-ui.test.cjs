const assert=require('node:assert/strict');
const path=require('node:path');
const test=require('node:test');
const {JSDOM,VirtualConsole}=require('jsdom');
const {buildSync}=require('../features/pajang/node_modules/esbuild');

const program=buildSync({stdin:{contents:`
  import React from 'react';
  import {createRoot} from 'react-dom/client';
  import NearbyRadar from './src/app/nearby-radar';
  const root=createRoot(document.getElementById('radar'));
  window.renderRadar=(station,sample=false)=>root.render(<NearbyRadar station={station} sample={sample}
    onProfile={(...args)=>window.profiles.push(args)} onJoin={()=>{}} onSettings={async()=>true}/>);
`,resolveDir:path.resolve(__dirname,'../features/pajang'),loader:'tsx'},bundle:true,write:false,
  format:'iife',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text;

const now=Date.parse('2026-11-19T01:00:00Z');
const current={kind:'question',day:'2026-11-19',slot:'am',question:'친구에게 서운하면 어떻게 표현하나요?',body:'직접 말해요.',at:Date.parse('2026-11-19T00:30:00Z'),liked:true,likeCount:2};
const previous={kind:'question',day:'2026-11-18',slot:'pm',question:'하루가 바쁠 때 무엇을 먼저 하나요?',body:'급한 일부터 해요.',at:Date.parse('2026-11-18T07:30:00Z')};
const oldest={kind:'question',day:'2026-11-18',slot:'am',question:'쉬는 날은 어떻게 보내나요?',body:'혼자 쉬어요.',at:Date.parse('2026-11-18T01:00:00Z')};
const person={id:'peer',name:'라온',region:'서울',interest:'walk',body:current.body,at:current.at,range:3,bearing:315,locationBasis:'last-answer',locationAt:current.at};
const historyOnly={id:'past-peer',name:'도담',region:'서울',interest:'book',body:previous.body,at:previous.at,range:1,sameCell:true,locationBasis:'last-answer',locationAt:previous.at,answers:[previous,oldest]};
const base={day:current.day,slot:current.slot,question:{id:1,q:[current.question],answers:[]},nextAt:'2026-11-19T09:00:00Z',
  me:{id:'me',name:'보리',region:'서울',interest:'coffee'},people:[person],signals:[],messages:[],remaining:3,
  authenticated:true,locationEnabled:true,radarOn:true};

function fixture(t){
  const errors=[],console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<!doctype html><div id="radar"></div>',{url:'https://ojjuda.test',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  const w=dom.window;t.after(()=>w.close());w.Date.now=()=>now;w.profiles=[];w.pajangArt={};w.eval(program);
  async function until(check){for(let n=0;n<100;n++){if(check())return;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail('Radar DOM did not settle: '+w.document.body.textContent+'\n'+errors.join('\n'));}
  const markers=()=>[...w.document.querySelectorAll('.scope-person')];
  const answers=()=>[...w.document.querySelectorAll('.radar-answer')];
  return {w,errors,until,markers,answers,render:(value,sample=false)=>w.renderRadar(value,sample)};
}

test('recent answers share one marker and a past-only writer opens the correct dated answer',async t=>{
  const f=fixture(t),{w}=f;
  f.render({...base,nearbyPeople:[{...person,answers:[current,previous,oldest]},historyOnly]});
  await f.until(()=>f.markers().length===2&&f.answers().length===2);
  f.markers().find(marker=>marker.getAttribute('aria-label').startsWith('라온,')).click();
  await f.until(()=>f.answers().length===3);
  assert.deepEqual(f.answers().map(answer=>answer.querySelector('.radar-quote').textContent),[current.body,previous.body,oldest.body]);
  assert.deepEqual(f.answers().map(answer=>answer.querySelector('h3').textContent),[current.question,previous.question,oldest.question]);
  assert.deepEqual(f.answers().map(answer=>answer.querySelector('time').getAttribute('datetime')),['2026-11-19','2026-11-18','2026-11-18']);
  assert.equal(w.document.querySelectorAll('.radar-answer-meta span').length,1);
  f.markers().find(marker=>marker.getAttribute('aria-label').startsWith('도담,')).click();
  await f.until(()=>f.answers().length===2);
  assert.equal(w.document.querySelector('.radar-identity h2').textContent,'도담');
  assert.equal(w.document.querySelectorAll('.radar-answer-meta span').length,0,'past replies do not carry the current label');
  w.document.querySelector('.radar-primary').click();
  assert.equal(w.profiles[0][0],'past-peer');
  assert.deepEqual(JSON.parse(JSON.stringify(w.profiles[0][1])),previous);
  assert.equal(w.document.querySelector('.nearby-heading p').textContent,'최근 7일');
  assert.equal(w.document.querySelector('.radar-location-time time').getAttribute('datetime'),new Date(previous.at).toISOString());
  assert.ok(w.document.querySelector('.radar-location-time').textContent.includes('마지막 답변 위치'));
  assert.deepEqual(f.errors,[]);
});

test('an explicit empty nearby feed and disabled location never fall back to current people',async t=>{
  const f=fixture(t),{w}=f;
  f.render({...base,nearbyPeople:[]});
  await f.until(()=>w.document.querySelector('.radar-empty'));
  assert.equal(f.markers().length,0);
  assert.equal(f.answers().length,0);
  f.render({...base,nearbyPeople:[historyOnly],locationEnabled:false});
  await f.until(()=>w.document.querySelector('.radar-empty h2')?.textContent==='위치를 숨겼어요');
  assert.equal(f.markers().length,0);
  assert.equal(f.answers().length,0);
  assert.deepEqual(f.errors,[]);
});

test('current-only member responses never substitute a present location for an absent answer snapshot',async t=>{
  const f=fixture(t),{w}=f;f.render(base);
  await f.until(()=>w.document.querySelector('.radar-empty'));
  assert.equal(f.markers().length,0);assert.equal(f.answers().length,0);
  assert.equal(w.document.querySelector('.radar-primary'),null);
  assert.ok(w.document.querySelector('.radar-empty').textContent.includes('최근 7일'));
  assert.deepEqual(f.errors,[]);
});

test('an explicitly marked demonstration may retain the sample-only current-person fallback',async t=>{
  const f=fixture(t),{w}=f;f.render(base,true);
  await f.until(()=>f.answers().length===1);
  assert.equal(f.answers()[0].querySelector('h3').textContent,current.question);
  assert.equal(f.answers()[0].querySelector('.radar-quote').textContent,current.body);
  assert.ok(w.document.querySelector('.radar-consent').textContent.includes('예시'));
  w.document.querySelector('.radar-primary').click();
  assert.equal(w.profiles[0][0],person.id);
  assert.equal(w.profiles[0][1],undefined);
  assert.deepEqual(f.errors,[]);
});

test('the latest balance answer keeps its selected text, reason, original question date and actual location timestamp together',async t=>{
  const f=fixture(t),{w}=f;
  const answer={kind:'balance',day:'2026-11-18',slot:'pm',question:'쉬는 날 어디로 가고 싶나요?',
    body:'가까운 바다',choice:1,questionIndex:71,reason:'천천히 걷고 싶어서요.',at:now-60000,likeCount:1,liked:false};
  f.render({...base,nearbyPeople:[{...person,locationAt:answer.at,answers:[answer,previous]}]});
  await f.until(()=>f.answers().length===2);
  assert.equal(f.answers()[0].querySelector('.radar-quote').textContent,answer.body);
  assert.equal(f.answers()[0].querySelector('.radar-answer-reason').textContent,answer.reason);
  assert.ok(f.answers()[0].querySelector('.radar-answer-meta').textContent.includes('모두의 선택'));
  assert.equal(f.answers()[0].querySelector('time').getAttribute('datetime'),'2026-11-18');
  assert.equal(w.document.querySelector('.radar-location-time time').getAttribute('datetime'),new Date(answer.at).toISOString());
  w.document.querySelector('.radar-primary').click();
  assert.deepEqual(JSON.parse(JSON.stringify(w.profiles[0])),[person.id,answer]);
  assert.deepEqual(f.errors,[]);
});

test('the current question label requires the same round, kind and exact prompt',async t=>{
  const f=fixture(t),{w}=f;
  const currentLabel=()=>[...w.document.querySelectorAll('.radar-answer-meta span')].filter(span=>span.textContent==='현재 질문');
  for(const [question,answer,expected] of [
    [base.question,current,1],
    [{...base.question,kind:'balance'},current,0],
    [{...base.question,q:['교체된 질문이에요.']},current,0],
    [{...base.question,kind:'balance'},{...current,kind:'balance',choice:0},1],
    [{...base.question,kind:'balance'},{...current,kind:'balance',question:'이전 선택 질문이에요.',choice:0},0],
    [base.question,{...current,slot:'pm'},0],
  ]){
    f.render({...base,question,nearbyPeople:[{...person,answers:[answer]}]});
    await new Promise(resolve=>setTimeout(resolve,20));
    await f.until(()=>f.answers().length===1);
    assert.equal(currentLabel().length,expected);
  }
  assert.deepEqual(f.errors,[]);
});

test('missing, mismatched, future and expired answer locations are hidden and the exact 168-hour boundary expires',async t=>{
  const f=fixture(t),{w}=f;
  for(const candidate of [
    {...person,answers:[current],locationBasis:undefined},
    {...person,answers:[current],locationAt:undefined},
    {...person,answers:[current],locationAt:previous.at},
    {...person,answers:[{...current,at:now+1}],locationAt:now+1},
    {...person,answers:[{...current,at:now-7*86400000-1}],locationAt:now-7*86400000-1},
    {...person,answers:[{...current,at:now-1000},previous],locationAt:previous.at},
    {...person,answers:[current],range:99},
  ]){
    f.render({...base,nearbyPeople:[candidate]});
    await new Promise(resolve=>setTimeout(resolve,20));
    await f.until(()=>w.document.querySelector('.radar-empty'));
    assert.equal(f.markers().length,0);assert.equal(f.answers().length,0);
    assert.equal(w.document.querySelector('.radar-primary'),null);
  }
  const at=now-7*86400000+1;
  f.render({...base,nearbyPeople:[{...person,locationAt:at,answers:[{...current,at}]}]});
  await f.until(()=>f.markers().length===1);
  w.Date.now=()=>now+1;
  f.render({...base,nearbyPeople:[{...person,locationAt:at,answers:[{...current,at}]}]});
  await f.until(()=>w.document.querySelector('.radar-empty'));
  assert.equal(f.markers().length,0);assert.equal(f.answers().length,0);
  assert.deepEqual(f.errors,[]);
});

test('loss of the viewer current position immediately hides the retained answer-location feed',async t=>{
  const f=fixture(t),{w}=f;
  f.render({...base,nearbyPeople:[historyOnly]});
  await f.until(()=>f.markers().length===1);
  f.render({...base,nearbyPeople:[historyOnly],radarOn:false});
  await f.until(()=>w.document.querySelector('.radar-empty h2')?.textContent==='현재 위치를 확인해 주세요');
  assert.equal(f.markers().length,0);assert.equal(f.answers().length,0);
  assert.deepEqual(f.errors,[]);
});

// Exercise the actual station lifecycle in memory so the date-change checks do
// not depend on a generated release bundle or a live geolocation/account.
const stationProgram=buildSync({entryPoints:[path.resolve(__dirname,'../features/pajang/src/main.tsx')],
  bundle:true,write:false,format:'iife',target:'es2022',jsx:'automatic',
  define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text;

function stationFixture(t,{enabled=true,checked=true,holdWrites=0}={}){
  const errors=[],console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<!doctype html><div id="station"></div>',{
    url:'https://ojjuda.test/features/pajang/station.html?view=radar',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  const w=dom.window;t.after(()=>w.close());
  w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  let state={...structuredClone(base),slot:'pm',nextAt:new Date(Date.now()+3600000).toISOString(),
    locationEnabled:enabled,locationVersion:0,locationChecked:checked,radarOn:enabled&&checked,
    nearbyPeople:enabled&&checked?[{...person,answers:[current]}]:[]};
  w.Date.now=()=>Date.parse(state.day+(state.slot==='pm'?'T06:00:00Z':'T01:00:00Z'));
  let session={access_token:'test-token',user:{id:'account',is_anonymous:false}};
  const positions=[],writes=[],held=[],calls=[],subscribers=new Set(),authListeners=new Set();
  w.pajangState=structuredClone(state);w.pajangArt={};
  w.OjjudaLocation={
    acceptPreference(){},
    subscribe(_account,listener){subscribers.add(listener);return()=>subscribers.delete(listener);},
    readPosition(options){return new Promise((resolve,reject)=>{
      const item={signal:options.signal,resolve,reject};positions.push(item);
      options.signal?.addEventListener('abort',()=>reject(new w.DOMException('cancelled','AbortError')),{once:true});
    });}
  };
  const db={auth:{
    getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session?.user}}),
    onAuthStateChange(listener){authListeners.add(listener);return {data:{subscription:{unsubscribe(){authListeners.delete(listener);}}}};}
  },rpc(name,params={}){
    calls.push({name,params});let data,pending;
    if(name==='pajang_member'){
      if(params.p_action==='radar-enable'){
        writes.push({day:state.day,params});
        const answer={...current,day:state.day,slot:state.slot,body:state.day+' 답변',at:w.Date.now()};
        state={...state,radarOn:true,nearbyPeople:[{...person,body:answer.body,locationAt:answer.at,answers:[answer]}]};
        data=structuredClone(state);
        if(holdWrites-->0)pending=new Promise(resolve=>held.push(()=>resolve({data})));
      }else data=state;
    }else if(name==='pajang_discovery_feed')data={items:[],nextCursor:null,total:0,remaining:3};
    else if(name==='is_admin')data=false;
    else throw Error('Unexpected RPC '+name);
    const result=pending??Promise.resolve({data:structuredClone(data)});result.abortSignal=()=>result;return result;
  }};
  w.OjjudaGetClient=async()=>db;w.eval(stationProgram);
  async function until(check){for(let n=0;n<100;n++){if(check())return;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail('Station did not settle: '+w.document.body.textContent+'\n'+errors.join('\n'));}
  async function pulse(patch={}){
    state={...state,...patch};const reads=calls.filter(call=>call.name==='pajang_member'&&call.params.p_action==='state').length;
    w.document.dispatchEvent(new w.Event('visibilitychange'));
    await until(()=>calls.filter(call=>call.name==='pajang_member'&&call.params.p_action==='state').length>reads);
    await new Promise(resolve=>setTimeout(resolve,30));
  }
  function moveDay(day){return pulse({day,slot:'am',radarOn:false,nearbyPeople:[],locationChecked:true});}
  function completePosition(index){positions[index].resolve({latitude:37.5,longitude:127});}
  function changeAccount(id){session={...session,user:{id,is_anonymous:false}};for(const listener of authListeners)listener('SIGNED_IN',session);}
  return {w,errors,positions,writes,held,calls,until,pulse,moveDay,completePosition,changeAccount};
}

test('an open station refreshes location once after midnight and retains the returned nearby feed',async t=>{
  const f=stationFixture(t);
  await f.until(()=>f.w.document.querySelector('.scope-person'));
  await f.pulse();assert.equal(f.positions.length,0,'the initial checked location is reused');
  await f.moveDay('2026-11-20');
  await f.until(()=>f.positions.length===1);
  f.completePosition(0);
  await f.until(()=>f.writes.length===1&&f.w.document.querySelector('.radar-quote')?.textContent==='2026-11-20 답변');
  assert.equal(f.writes[0].day,'2026-11-20');
  assert.equal(f.writes[0].params.p_data.accountId,'account');
  await f.pulse();await f.pulse({slot:'pm'});await f.pulse();
  assert.equal(f.positions.length,1,'same-day polls and the noon question do not request GPS again');
  assert.equal(f.writes.length,1);
  assert.deepEqual(f.errors,[]);
});

test('a held previous-day location response cannot block or replace the new day lookup',async t=>{
  const f=stationFixture(t,{checked:false,holdWrites:1});
  await f.until(()=>f.positions.length===1);f.completePosition(0);
  await f.until(()=>f.held.length===1);
  await f.moveDay('2026-11-20');
  await f.until(()=>f.positions.length===2);
  assert.equal(f.positions[0].signal.aborted,true,'day cleanup cancels the previous location attempt');
  f.completePosition(1);
  await f.until(()=>f.w.document.querySelector('.radar-quote')?.textContent==='2026-11-20 답변');
  f.held[0]();await new Promise(resolve=>setTimeout(resolve,40));
  assert.equal(f.w.document.querySelector('.radar-quote').textContent,'2026-11-20 답변','the late response never restores yesterday');
  assert.equal(f.writes.length,2);
  assert.deepEqual(f.errors,[]);
});

test('midnight keeps sharing off and a denied daily lookup is not retried by same-day polls',async t=>{
  const off=stationFixture(t,{enabled:false});
  await off.until(()=>off.w.document.querySelector('.radar-empty'));
  await off.moveDay('2026-11-20');await off.pulse({slot:'pm'});
  assert.equal(off.positions.length,0);assert.equal(off.writes.length,0);
  const denied=stationFixture(t,{checked:false});
  await denied.until(()=>denied.positions.length===1);
  denied.positions[0].reject(Error('위치 권한이 꺼져 있어요.'));
  await denied.until(()=>denied.w.document.querySelector('.radar-feedback')?.textContent.includes('위치 권한'));
  await denied.pulse();await denied.pulse({slot:'pm'});
  assert.equal(denied.positions.length,1);assert.equal(denied.writes.length,0);
  assert.deepEqual(off.errors,[]);assert.deepEqual(denied.errors,[]);
});

test('changing accounts during the new-day lookup never saves that location under another account',async t=>{
  const f=stationFixture(t);await f.until(()=>f.w.document.querySelector('.scope-person'));
  await f.moveDay('2026-11-20');await f.until(()=>f.positions.length===1);
  f.changeAccount('another-account');f.completePosition(0);
  await f.until(()=>f.w.document.querySelector('.radar-feedback')?.textContent.includes('회원 정보'));
  assert.equal(f.writes.length,0);
  await f.moveDay('2026-11-21');
  assert.equal(f.positions.length,1,'an old member view does not restart GPS for a different signed-in account');
  assert.equal(f.writes.length,0);
  assert.deepEqual(f.errors,[]);
});
