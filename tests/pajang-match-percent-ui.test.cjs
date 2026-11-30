const assert=require('node:assert/strict');
const path=require('node:path');
const {createRequire}=require('node:module');
const test=require('node:test');
const {JSDOM}=require('jsdom');

const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const turn=()=>new Promise(resolve=>setTimeout(resolve,10));
const wait=async(check,message='condition should be met')=>{
  for(let i=0;i<300;i++){if(check())return;await turn();}
  assert.ok(check(),message);
};
const clone=value=>JSON.parse(JSON.stringify(value));

let bundle;
function program(){
  bundle??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import StationApp from './src/app/station-app';
    let root;
    window.mountStationApp=()=>{root=createRoot(document.getElementById('root'));root.render(<StationApp initialStation={window.stationState}/>);};
    window.unmountStationApp=()=>{root?.unmount();root=null;};
    window.mountStationApp();
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'}}).then(result=>result.outputFiles[0].text);
  return bundle;
}

async function fixture(t){
  const dom=new JSDOM('<!doctype html><div id="root"></div>',
    {url:'https://match.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  w.scrollTo=()=>{};
  w.HTMLElement.prototype.scrollTo=()=>{};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){if(this.open){this.open=false;this.dispatchEvent(new w.Event('close'));}};
  w.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
  w.pajangArt={};
  const me={id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,gender:'male'};
  const state={day:'2026-11-30',slot:'pm',nextAt:new Date(Date.now()+3600000).toISOString(),
    question:{id:1,q:['오늘의 질문']},me,people:[],signals:[],messages:[],authenticated:true,
    remaining:2,freeRemaining:2,paidRemaining:0,purchasingEnabled:true,
    locationEnabled:false,locationVersion:0,radarOn:false};
  const matched={
    id:'pajang-a',name:'은하',region:'서울특별시',interest:'book',gender:'female',avatarId:9,
    sent:false,received:false,match:80,matchCommon:5,
    activity:{kind:'balance',text:'그쪽이 더 솔직해 보여서요.',day:'2026-11-30',at:'2026-11-30T10:00:00+00:00'}
  };
  const fresh={
    id:'pajang-b',name:'단비',region:'부산광역시',interest:'walk',gender:'male',avatarId:12,
    sent:false,received:false,match:null,matchCommon:0,
    activity:{kind:'intro',text:'주말엔 걷고 커피 마셔요.',day:null,at:'2026-11-29T09:00:00+00:00'}
  };
  const feedRows=[
    {...matched,choice:0,reason:'그쪽이 더 솔직해 보여서요.',at:'2026-11-30T10:00:00+00:00'},
    {...fresh,choice:1,reason:'',at:'2026-11-30T09:00:00+00:00',match:50,matchCommon:4},
  ];
  const calls=[];const unknown=new Set();
  const db={auth:{getSession:async()=>({data:{session:{access_token:'member-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc(name,args){
      calls.push({name,args:clone(args??{})});
      let payload;
      if(name==='pajang_member')payload=state;
      else if(name==='pajang_balance_day')payload={day:state.day,questionIndex:2,today:state.day,mine:{},
        total:0,skipped:0,choices:[{index:0,count:0},{index:1,count:0},{index:2,count:0},{index:3,count:0}],
        same:{count:0,items:[]},other:{count:0,items:[]},remaining:state.remaining};
      else if(name==='pajang_match_people')payload={day:state.day,windowDays:30,items:clone([matched,fresh]),
        total:2,next:null};
      else if(name==='pajang_match_of')payload={percent:80,common:5,agree:4};
      else if(name==='pajang_balance_feed')payload={day:state.day,questionIndex:2,mine:{choice:0},
        items:clone(feedRows),total:2,next:null};
      else if(name==='pajang_intros_list')payload={mine:null,items:[],total:0,next:null};
      else if(name==='pajang_match_signal'){
        state.remaining-=1;
        payload={sent:true,match:false,remaining:state.remaining};
      }else if(name==='is_admin')payload=false;
      else{unknown.add(name);return Promise.resolve({data:null,error:null});}
      return Promise.resolve({data:clone(payload),error:null});
    }};
  w.stationState=state;
  w.OjjudaGetClient=async()=>db;
  w.eval(await program());
  t.after(()=>{w.unmountStationApp();w.close();});
  await wait(()=>w.document.querySelector('.match-board'));
  const cards=()=>[...w.document.querySelectorAll('#matches .matchcard')];
  return {w,cards,calls,state,unknown,
    matchCalls:()=>calls.filter(call=>call.name==='pajang_match_people'),
    signalCalls:()=>calls.filter(call=>call.name==='pajang_match_signal'),
    slides:()=>[...w.document.querySelectorAll('.today-slide')],
    tabs:()=>[...w.document.querySelectorAll('.today-pager-bar .pager-tabs button')]};
}

test('the today screen opens on recently active members ranked by value compatibility',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  const [first,second]=f.cards();
  assert.match(first.textContent,/은하/);
  const badge=first.querySelector('.match-badge');
  assert.match(badge.textContent,/가치관 80% 일치/);
  assert.match(badge.textContent,/5문항/);
  assert.equal(badge.title,'함께 답한 질문 5개 기준');
  assert.match(first.querySelector('.match-activity').textContent,/^속마음 · /);
  assert.ok(first.querySelector('.sendlink'));
  assert.equal(first.querySelector('.match-when').textContent,'오늘 활동');
  assert.match(second.querySelector('.match-badge').textContent,/아직 비교 전/);
  assert.match(second.querySelector('.match-activity').textContent,/^자기소개 · /);
  assert.equal(f.w.document.querySelector('.match-next').textContent.includes('오늘의 질문 보기'),true);
  assert.deepEqual(f.matchCalls()[0].args,{p_gender:'all',p_order:'match',p_offset:0});
});

test('a member without a common question says so instead of showing 0 percent',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  const second=f.cards()[1];
  second.querySelector('.match-badge');
  const quiet=second.querySelector('.match-badge.empty');
  assert.ok(quiet,'a pair with no shared question keeps the dashed pill');
  assert.equal(quiet.textContent,'아직 비교 전');
});

test('the board re-reads in activity order when the member picks 최근 활동순',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  const select=f.w.document.querySelector('select[aria-label="활동 회원 정렬"]');
  assert.deepEqual([...select.options].map(option=>option.textContent),['궁합순','최근 활동순']);
  const setter=Object.getOwnPropertyDescriptor(f.w.HTMLSelectElement.prototype,'value').set;
  setter.call(select,'latest');
  select.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  await wait(()=>f.matchCalls().some(call=>call.args.p_order==='latest'));
});

test('both boards offer 궁합순 and the feed cards carry the same badge',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  const feedSort=f.w.document.querySelector('select[aria-label="선택 정렬"]');
  assert.deepEqual([...feedSort.options].map(option=>option.textContent),['최신순','궁합순','같은 지역순']);
  const setter=Object.getOwnPropertyDescriptor(f.w.HTMLSelectElement.prototype,'value').set;
  setter.call(feedSort,'match');
  feedSort.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  await wait(()=>f.calls.some(call=>call.name==='pajang_balance_feed'&&call.args.p_order==='match'));
  await wait(()=>f.w.document.querySelectorAll('#answers .choicecard').length===2);
  const card=f.w.document.querySelector('#answers .choicecard');
  assert.match(card.querySelector('.match-badge').textContent,/가치관 80% 일치/);
  const introSort=f.w.document.querySelector('select[aria-label="자기소개 정렬"]');
  assert.deepEqual([...introSort.options].map(option=>option.textContent),['최신순','궁합순','같은 지역순']);
});

test('a signal goes out from an activity card without today\'s answer and spends one free signal',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  f.cards()[0].querySelector('.sendlink').click();
  await wait(()=>f.w.document.querySelector('dialog[open] #editor'));
  const dialog=f.w.document.querySelector('dialog[open]');
  assert.match(dialog.textContent,/최근 활동/);
  assert.match(dialog.textContent,/그쪽이 더 솔직해 보여서요/);
  const note=dialog.querySelector('#editor');
  const setNote=Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set;
  setNote.call(note,'같이 걷고 싶어요');
  note.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  await wait(()=>!dialog.querySelector('form button').disabled);
  dialog.querySelector('form').requestSubmit();
  await wait(()=>f.signalCalls().length===1);
  assert.deepEqual(f.signalCalls()[0].args,{p_peer:'pajang-a',p_note:'같이 걷고 싶어요'});
  await wait(()=>f.w.document.querySelector('.toast'));
  assert.match(f.w.document.querySelector('.toast').textContent,/남은 신호 1개/);
});

test('the profile sheet shows how the two of us line up',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  f.cards()[0].querySelector('.person').click();
  await wait(()=>f.w.document.querySelector('dialog[open] .match-sheet'));
  const sheet=f.w.document.querySelector('dialog[open] .match-sheet');
  assert.match(sheet.textContent,/가치관 80% 일치/);
  assert.ok(f.calls.some(call=>call.name==='pajang_match_of'&&call.args.p_peer==='pajang-a'));
  assert.match(f.w.document.querySelector('dialog[open]').textContent,/신호 보내기|보낸 신호 확인/);
});

test('the page bar moves between the member board and today\'s question',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  assert.equal(f.slides().length,2);
  const [memberTab,questionTab]=f.tabs();
  assert.equal(memberTab.textContent,'활동 회원(궁합순)');
  assert.equal(questionTab.textContent,'오늘 질문');
  assert.equal(memberTab.getAttribute('aria-selected'),'true');
  assert.equal(f.w.document.querySelector('.pager-step[aria-label="이전 장"]').disabled,true);
  questionTab.click();
  await wait(()=>questionTab.getAttribute('aria-selected')==='true');
  assert.equal(memberTab.getAttribute('aria-selected'),'false');
  assert.equal(f.w.document.querySelector('.pager-step[aria-label="이전 장"]').disabled,false);
  assert.equal(f.w.document.querySelector('.pager-step[aria-label="다음 장"]').disabled,true);
  assert.ok(f.w.document.querySelector('#today-slide-question .balance-hero'),
    'the question slide keeps the hero in place');
  f.w.document.querySelector('.pager-step[aria-label="이전 장"]').click();
  await wait(()=>memberTab.getAttribute('aria-selected')==='true');
});
