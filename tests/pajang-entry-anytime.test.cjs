const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const directory=path.join(__dirname,'../features/pajang');
const entry=fs.readFileSync(path.join(directory,'entry.mjs'),'utf8');
const member=fs.readFileSync(path.join(directory,'member.mjs'),'utf8');
const main=fs.readFileSync(path.join(directory,'member-main.mjs'),'utf8');

// The door of the member screen: from the server check to the first paint.
const arrival=entry.slice(entry.indexOf('let entry = await confirmPublicVisit()'),
  entry.indexOf('} else {\n  enhanceGuestGate();')+1);

function arrive(t,state,{view}={}){
  const seen={entered:[],started:[],called:[],gated:[]};
  const sandbox={
    view,
    main:{href:'https://ojjuda.kr/features/pajang/station.html'},
    feed:{href:'https://ojjuda.kr/features/pajang/station.html#answers',searchParams:{set(){}},hash:''},
    confirmPublicVisit:async()=>false,
    requireMember:async()=>state,
    enterMain:async(destination,station)=>{seen.entered.push({destination,station});},
    call:async action=>{seen.called.push(action);return {joined:false,day:'2026-12-01',slot:'pm'};},
    start:async current=>{seen.started.push(current);},
    showGate:message=>{seen.gated.push(message);},
  };
  t.after?.(()=>{});
  const run=vm.runInNewContext(`(async()=>{${arrival}})()`,sandbox);
  return {seen,run};
}

// One balance·psychology question a day is answered inside the station. A member
// whose answer for today is still empty walks straight into every board.
test('a member enters with today\'s question still unanswered',async t=>{
  const {seen,run}=arrive(t,{authenticated:true,day:'2026-12-01',slot:'pm',
    question:{id:1,q:['오늘의 질문']},me:{id:'pajang-me',name:'보리',body:undefined}});
  await run;
  assert.equal(seen.started.length,0,'the answer form at the door is not a condition of entry');
  assert.equal(seen.entered.length,1);
  assert.equal(seen.entered[0].destination.href,'https://ojjuda.kr/features/pajang/station.html','정오가 지나도 the station opens');
  assert.equal(seen.entered[0].station.me.body,undefined);
  assert.deepEqual(seen.gated,[]);
});

test('a member with today\'s answer also enters, and the browse link opens the deck',async t=>{
  const answered=arrive(t,{authenticated:true,me:{id:'pajang-me',body:'어제 남긴 답변'}});
  await answered.run;
  assert.equal(answered.seen.entered.length,1);
  assert.equal(answered.seen.started.length,0);

  const feed=arrive(t,{authenticated:true,me:{id:'pajang-me',body:undefined}},{view:'feed'});
  await feed.run;
  assert.equal(feed.seen.entered[0].destination.href,
    'https://ojjuda.kr/features/pajang/station.html#answers','모두의 답변 둘러보기 lands on the deck');
});

test('a first visit keeps the nickname and consent form',async t=>{
  const {seen,run}=arrive(t,{joined:false});
  await run;
  assert.equal(seen.entered.length,0);
  assert.deepEqual(seen.called,['entry']);
  assert.equal(seen.started.length,1);
  assert.equal(seen.started[0].joined,false);
});

// The old half-day gate and its remembered round are gone everywhere the door is.
test('no answered-round hint or answer gate is left in the entry modules',async t=>{
  assert.equal(entry.includes('answeredRound'),false);
  assert.equal(member.includes('answered-round'),false);
  assert.equal(arrival.includes('me?.body'),false,'entry no longer reads today\'s answer');
  assert.equal(main.includes('!station.me?.body'),false,'the Agit entry no longer redirects to the answer form');
  assert.equal(/entry=agit|'agit'/.test(main),false,
    'the Agit entry no longer checks today\'s answer before opening the station');
});

test('participation in an attached embed returns to the host while a removed embed stays inactive',()=>{
  const handoff=entry.slice(entry.indexOf('function enterMain('),entry.indexOf('\nfunction setupProfile('));
  for(const attached of [true,false]){
    const assigned=[];let disposed=0;
    const destination={href:'https://ojjuda.kr/features/pajang/station.html?tab=profile'};
    const sandbox={window:{top:{location:{assign:url=>assigned.push(url)}},frameElement:{isConnected:attached}},
      params:new URLSearchParams('embed=1'),leaveEntry:()=>disposed++,main:destination};
    vm.runInNewContext(handoff+';enterMain();',sandbox);
    assert.deepEqual(assigned,attached?[destination.href]:[]);
    assert.equal(disposed,attached?1:0);
  }
});
