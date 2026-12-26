const assert=require('node:assert/strict');
const path=require('node:path');
const {createRequire}=require('node:module');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');
const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const catalogue=require('../features/pajang/content/balance-365.json');
const clone=value=>JSON.parse(JSON.stringify(value));
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
async function wait(check,message='expected UI state'){
  for(let index=0;index<200;index++){if(check())return;await tick();}
  assert.ok(check(),message);
}
const noop=()=>{};
let bundle;
function program(){
  return bundle??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import StationApp from './src/app/station-app';
    import {BalanceHero} from './src/app/balance';
    import NearbyRadar from './src/app/nearby-radar';
    const root=createRoot(document.getElementById('root'));
    window.paint=()=>root.render(window.component==='app'?<StationApp initialStation={window.state}/>
      :window.component==='radar'?<NearbyRadar {...window.props}/>:<BalanceHero {...window.props}/>);
    window.unmount=()=>root.unmount();window.paint();
  `},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'}}).then(result=>result.outputFiles[0].text);
}
const emptyBalance=(state,extra={})=>({day:state.day,slot:state.slot,today:state.day,questionIndex:null,question:null,
  mine:{},total:0,skipped:0,choices:[],same:{count:0,items:[]},other:{count:0,items:[]},remaining:2,...extra});
async function fixture(t,{component='hero',question=null,rpc,state:extra={}}={}){
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'https://pajang.test/features/pajang/station.html',
    runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,calls=[],intervals=new Map();let timer=0;
  w.scrollTo=noop;w.HTMLElement.prototype.scrollIntoView=noop;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){if(this.open){this.open=false;this.dispatchEvent(new w.Event('close'));}};
  w.setInterval=(callback,delay)=>{intervals.set(++timer,{callback,delay});return timer;};
  w.clearInterval=id=>intervals.delete(id);
  w.OjjudaLocation={acceptPreference:noop,subscribe:()=>noop};w.pajangArt={};
  w.state={day:'2026-12-10',slot:'am',nextAt:new Date(Date.now()+3600000).toISOString(),question,
    me:{id:'member-me',name:'회원',region:'서울',interest:'book',avatarId:101},people:[],signals:[],messages:[],
    authenticated:true,remaining:2,locationEnabled:false,radarOn:false,...extra};
  const state=w.state;
  const db={auth:{getSession:async()=>({data:{session:{access_token:'test-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
    onAuthStateChange:()=>({data:{subscription:{unsubscribe:noop}}})},rpc(name,args={}){
      calls.push({name,args:clone(args)});
      let response=rpc?.(name,args,state);
      if(response===undefined){
        if(name==='pajang_member'){
          if(['answer','edit-answer'].includes(args.p_action))state.me.body=args.p_data.body;
          response={data:clone(state),error:null};
        }else if(name==='pajang_balance_day'||name==='pajang_balance_vote_with_location')response={data:emptyBalance(state),error:null};
        else if(name==='pajang_past_questions')response={data:{items:[],nextCursor:null},error:null};
        else if(name==='pajang_pick_days')response={data:{today:state.day,firstDay:'2026-11-17',items:[]},error:null};
        else response={data:null,error:null};
      }
      const pending=Promise.resolve(response);pending.setHeader=()=>pending;pending.abortSignal=()=>pending;return pending;
    }};
  w.OjjudaGetClient=async()=>db;
  w.component=component;w.props={station:state,active:true,sample:true,onToast:noop,onBuySignals:noop,onPastQuestions:noop,
    onSuggestion:noop,onNearby:noop,onShowSide:noop,onVoted:noop,onSetup:noop,onAnswer:async()=>true,
    onProfile:noop,onJoin:noop,onSettings:async()=>true};
  w.eval(await program());t.after(()=>{w.unmount();w.close();});
  await wait(()=>w.document.getElementById('root').children.length);
  return {w,state,calls,
    update(patch){Object.assign(state,patch);w.props={...w.props,station:clone(state)};w.paint();},
    async refresh(patch){Object.assign(state,patch);for(const value of intervals.values())if(value.delay===12000)value.callback();await tick();},
    async input(selector,text){const field=w.document.querySelector(selector);assert.ok(field,selector);
      Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(field,text);
      field.dispatchEvent(new w.Event('input',{bubbles:true}));await tick();},
  };
}
const readyMessage=f=>f.w.document.querySelector('.balance-hero')?.textContent.includes('새 질문을 준비하고 있어요.');
const mutations=f=>f.calls.filter(call=>call.name==='pajang_balance_vote_with_location'||call.name==='pajang_member'&&['answer','edit-answer'].includes(call.args.p_action));

test('missing, exhausted, blank or unidentified current questions never expose demonstration answers or voting',async t=>{
  for(const question of [null,undefined,{id:7,kind:'question',q:[],answers:['지난 예시 답변']},
    {id:7,kind:'question',q:['   '],answers:[]},{kind:'question',q:['식별자가 없는 질문'],answers:[]}]){
    const f=await fixture(t,{question});await wait(()=>readyMessage(f));
    assert.equal(f.w.document.querySelector('.balance-hero h1'),null);
    assert.equal(f.w.document.querySelector('#today-answer-body'),null);
    assert.equal(f.w.document.querySelector('.balance-choice'),null);
    assert.equal(f.w.document.querySelector('.balance-skeleton'),null);
    assert.equal(f.w.document.querySelector('.pj-question-scene'),null);
    assert.equal(f.calls.filter(call=>call.name==='pajang_balance_day').length,0);
    assert.equal(mutations(f).length,0);
  }
  const joining=await fixture(t,{state:{me:null}});
  assert.match(joining.w.document.querySelector('.balance-join').textContent,/오쭈다 소개팅에 참여하기/);
  assert.equal(joining.w.document.querySelector('#today-answer-body,.balance-choice'),null);
});

test('a member window transitions null to valid to changed to null without carrying drafts or posting missing question variables',async t=>{
  const f=await fixture(t,{component:'app'});await wait(()=>readyMessage(f));
  const first={id:71,kind:'question',q:['서버에서 배정한 새 질문'],answers:[]};
  await f.refresh({question:first});await wait(()=>f.w.document.querySelector('#today-answer-body'));
  assert.equal(f.w.document.querySelector('.balance-hero h1').textContent,first.q[0]);
  await f.input('#today-answer-body','첫 질문에서 쓰던 초안');
  await f.refresh({question:{...first,q:['같은 ID라도 내용이 교체된 질문']}});
  await wait(()=>f.w.document.querySelector('#today-answer-body')?.value==='');
  await f.input('#today-answer-body','교체 질문의 초안');
  const obsoleteButton=f.w.document.querySelector('.balance-actions .primary');
  await f.refresh({question:null});await wait(()=>readyMessage(f));
  obsoleteButton.click();await tick();assert.equal(mutations(f).length,0);
  await f.refresh({question:first});await wait(()=>f.w.document.querySelector('#today-answer-body'));
  assert.equal(f.w.document.querySelector('#today-answer-body').value,'');
  await f.input('#today-answer-body','이 질문에 남기는 정상 답변');
  f.w.document.querySelector('.balance-actions .primary').click();await wait(()=>mutations(f).length===1);
  assert.deepEqual(mutations(f)[0].args,{p_action:'answer',p_data:{action:'answer',body:'이 질문에 남기는 정상 답변',
    day:'2026-12-10',slot:'am',questionId:71,archive:true,publicationPolicy:'year-v1',answerLocation:null,expectedPerson:'member-me'}});
});

test('explicit empty balance responses suppress bundled questions while an omitted payload may use its server index',async t=>{
  let response='empty',finish;
  const assigned={id:900001,kind:'balance',q:['서버 선택 질문'],answers:[],balanceIndex:1};
  const f=await fixture(t,{question:assigned,rpc(name,args,state){
    if(name!=='pajang_balance_day')return;
    if(response==='late')return new Promise(resolve=>{finish=()=>resolve({data:emptyBalance(state,{question:undefined,questionIndex:1}),error:null});});
    return {data:emptyBalance(state,{question:response==='empty'?null:undefined,questionIndex:1}),error:null};
  }});
  await wait(()=>f.calls.some(call=>call.name==='pajang_balance_day'));await wait(()=>readyMessage(f));
  assert.equal(f.w.document.querySelector('.balance-choice'),null);
  assert.equal(f.w.document.querySelector('.balance-hero h1'),null);
  response='legacy';f.update({question:{...assigned,id:900002}});
  await wait(()=>f.w.document.querySelector('.balance-choice'));
  assert.equal(f.w.document.querySelector('.balance-hero h1').textContent,catalogue.find(item=>item.index===1).prompt);
  response='late';f.update({question:{...assigned,id:900003}});await wait(()=>finish);
  f.update({question:null});await wait(()=>readyMessage(f));finish();await tick();await tick();
  assert.equal(f.w.document.querySelector('.balance-choice'),null);
  assert.equal(f.w.document.querySelector('.balance-hero h1'),null);
  assert.equal(mutations(f).length,0);
});

test('an open current-answer dialog closes when its question disappears and historical answers remain accessible',async t=>{
  const current={id:71,kind:'question',q:['정상 현재 질문'],answers:[]};
  let past={day:'2026-12-10',slot:'am',kind:'question',question:current.q[0],answered:true,canEdit:true,body:'저장했던 현재 답변',samples:[]};
  const f=await fixture(t,{component:'app',question:current,rpc(name){
    if(name==='pajang_past_questions')return {data:{items:[clone(past)],nextCursor:null},error:null};
  }});
  f.w.document.querySelector('.past-questions-open').click();await wait(()=>f.w.document.querySelector('.past-question-list button'));
  f.w.document.querySelector('.past-question-list button').click();await wait(()=>f.w.document.querySelector('dialog #editor'));
  assert.equal(f.w.document.querySelector('dialog .questionbox').textContent,current.q[0]);
  const obsoleteForm=f.w.document.querySelector('dialog form');
  await f.refresh({question:null});await wait(()=>!f.w.document.querySelector('dialog #editor'));
  obsoleteForm.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));await tick();
  assert.equal(mutations(f).length,0);
  await wait(()=>f.w.document.querySelector('.past-questions'));
  f.w.document.querySelector('dialog button[aria-label="닫기"]').click();
  await wait(()=>!f.w.document.querySelector('dialog'));
  past={...past,day:'2026-12-09',question:'지난날 실제 출제 질문',body:'보존할 과거 답변'};
  f.w.document.querySelector('.past-questions-open').click();await wait(()=>f.w.document.querySelector('.past-question-list button'));
  assert.match(f.w.document.querySelector('.past-question-list').textContent,/지난날 실제 출제 질문/);
  f.w.document.querySelector('.past-question-list button').click();await wait(()=>f.w.document.querySelector('.answer-edit-form textarea'));
  assert.equal(f.w.document.querySelector('.answer-edit-form textarea').value,'보존할 과거 답변');
});

test('radar keeps real answer bodies and published historical questions without inventing a current question',async t=>{
  const peer={id:'peer',name:'이웃',region:'서울',interest:'book',range:1,bearing:0,body:'서버가 돌려준 실제 답변',at:1};
  const f=await fixture(t,{component:'radar',state:{people:[peer]}});
  await wait(()=>f.w.document.querySelector('.radar-quote'));
  assert.equal(f.w.document.querySelector('.radar-quote').textContent,peer.body);
  assert.equal(f.w.document.querySelector('.radar-answer-question'),null);
  assert.doesNotMatch(f.w.document.querySelector('.radar-answer-meta').textContent,/현재 질문/);
  const answer={day:'2026-12-09',slot:'pm',question:'실제로 출제된 과거 질문',body:'실제 과거 답변',at:2};
  f.update({people:[{...peer,answers:[answer]}]});await wait(()=>f.w.document.querySelector('.radar-answer-question'));
  assert.equal(f.w.document.querySelector('.radar-answer-question').textContent,answer.question);
  assert.equal(f.w.document.querySelector('.radar-quote').textContent,answer.body);
});
