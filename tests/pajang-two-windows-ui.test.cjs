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

let appBundle,formBundle;
function appProgram(){
  appBundle??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import StationApp from './src/app/station-app';
    let root;
    window.mountStationApp=()=>{root=createRoot(document.getElementById('root'));root.render(<StationApp initialStation={window.stationState}/>);};
    window.unmountStationApp=()=>{root?.unmount();root=null;};
    window.mountStationApp();
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'}}).then(result=>result.outputFiles[0].text);
  return appBundle;
}
function formProgram(){
  formBundle??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import {PastAnswerForm} from './src/app/past-questions';
    let root;
    window.mountPastForm=()=>{root=createRoot(document.getElementById('root'));
      root.render(<PastAnswerForm question={window.pastQuestion} owner={window.pastOwner}
        onBusyChange={()=>{}} onDirtyChange={()=>{}} onSaved={()=>true}
        onExisting={()=>{}} onMyAnswers={()=>{}}/>);};
    window.unmountPastForm=()=>{root?.unmount();root=null;};
    window.mountPastForm();
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'}}).then(result=>result.outputFiles[0].text);
  return formBundle;
}

// One screen of the real StationApp with a synthetic transport: the server
// answers with the window the test wants to look at.
async function station(t,{question,day='2026-12-01',slot='pm'}={}){
  const dom=new JSDOM('<!doctype html><div id="root"></div>',
    {url:'https://windows.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  w.scrollTo=()=>{};w.HTMLElement.prototype.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){if(this.open){this.open=false;this.dispatchEvent(new w.Event('close'));}};
  w.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
  w.pajangArt={};
  const me={id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,gender:'male',body:null};
  const state={day,slot,nextAt:new Date(Date.now()+3600000).toISOString(),question,me,
    people:[],signals:[],messages:[],authenticated:true,remaining:2,freeRemaining:2,paidRemaining:0,
    purchasingEnabled:true,locationEnabled:false,locationVersion:0,radarOn:false};
  const calls=[];const unknown=new Set();const vote={choice:null,skipped:false,reason:''};
  const db={auth:{getSession:async()=>({data:{session:{access_token:'member-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc(name,args){
      calls.push({name,args:clone(args??{})});
      let payload;
      if(name==='pajang_member')payload=state;
      else if(name==='pajang_balance_day')payload={day,slot,questionIndex:1,question:{index:1,kind:'가치관',category:'연애',
        prompt:'마음에 드는 사람이 생겼어요. 먼저 움직이는 쪽은?',choices:['내가 먼저 고백한다','상대가 올 때까지 기다린다','티만 내고 상대 반응을 본다','친구로 지내며 마음을 살핀다']},
        mine:vote.choice===null&&!vote.skipped?{}:{choice:vote.choice,skipped:vote.skipped,reason:vote.reason},
        total:1,skipped:0,choices:[{index:0,count:1},{index:1,count:0},{index:2,count:0},{index:3,count:0}],
        same:{count:0,items:[]},other:{count:0,items:[]},remaining:2};
      else if(name==='pajang_balance_vote_with_location'){vote.choice=args.p_skip?null:args.p_choice;vote.skipped=Boolean(args.p_skip);vote.reason=args.p_reason??'';
        payload={day,slot,questionIndex:1,mine:{choice:vote.choice,skipped:vote.skipped,reason:vote.reason},total:1,skipped:0,
          choices:[{index:0,count:1},{index:1,count:0},{index:2,count:0},{index:3,count:0}],same:{count:0,items:[]},other:{count:0,items:[]},remaining:2};}
      else if(name==='pajang_balance_feed')payload={day,slot,questionIndex:1,mine:{choice:vote.choice},items:[],total:0,next:null};
      else if(name==='pajang_pick_days')payload={today:day,firstDay:day,items:[]};
      else if(name==='pajang_pick_day')payload={day:args.p_day,today:day,kind:'question',questionIndex:null,choices:[],
        questions:[],windows:[{slot:args.p_slot,kind:'question',questionIndex:null,question:question.q[0],count:0}],total:0,offset:0,next:null,items:[]};
      else if(name==='pajang_match_people')payload={day,windowDays:30,items:[],total:0,next:null};
      else if(name==='is_admin')payload=false;
      else{unknown.add(name);return Promise.resolve({data:null,error:null});}
      return Promise.resolve({data:clone(payload),error:null});
    }};
  const callRpc=db.rpc.bind(db);
  db.rpc=(...args)=>{const query=callRpc(...args);query.setHeader=()=>query;query.abortSignal=()=>query;return query;};
  w.stationState=state;
  w.OjjudaGetClient=async()=>db;
  w.eval(await appProgram());
  t.after(()=>{w.unmountStationApp();w.close();});
  await wait(()=>w.document.querySelector('.balance-hero'));
  return {w,calls,unknown,state,
    hero:()=>w.document.querySelector('.balance-hero'),
    answerCalls:()=>calls.filter(call=>call.name==='pajang_member'&&call.args.p_action==='answer'),
    voteCalls:()=>calls.filter(call=>call.name==='pajang_balance_vote_with_location')};
}

const openQuestion={id:5,kind:'question',q:['친구에게 서운한 일이 생기면 어떻게 표현하나요?'],
  answers:['그때 어떤 말이 서운했는지 바로 말해요.','마음이 정리된 뒤 따로 이야기해요.','가벼운 말로 먼저 반응을 살펴봐요.']};
const balanceQuestion={id:900001,kind:'balance',balanceIndex:1,q:['마음에 드는 사람이 생겼어요. 먼저 움직이는 쪽은?'],
  answers:['내가 먼저 고백한다','상대가 올 때까지 기다린다','티만 내고 상대 반응을 본다','친구로 지내며 마음을 살핀다'],label:'가치관',category:'연애'};

test('an open question window asks in place with its three samples',async t=>{
  const f=await station(t,{question:openQuestion,slot:'pm'});
  const hero=f.hero();
  assert.equal(hero.querySelector('.letter-date-name').textContent,'오늘의 질문');
  assert.match(hero.querySelector('.letter-date time').textContent,/2026\.12\.01 · 오후/);
  assert.equal(hero.querySelector('h1').textContent,openQuestion.q[0]);
  const questionCard=hero.querySelector('.pajang-question-card'),answerCard=hero.querySelector('.pajang-answer-card');
  assert.equal(questionCard.nextElementSibling,answerCard,'the themed question and paper answer are separate sibling cards');
  assert.equal(questionCard.parentElement.className,'letter-copy');
  assert.equal(questionCard.querySelector('.letter-date'),hero.querySelector('.letter-date'));
  assert.equal(questionCard.querySelector('h1'),hero.querySelector('h1'));
  assert.equal(hero.querySelectorAll('h1').length,1,'the answer component does not repeat the question heading');
  assert.equal(questionCard.querySelector('textarea,fieldset,.balance-actions'),null,'answer controls stay off the theme artwork');
  const options=[...hero.querySelectorAll('.pajang-option:not(.pj-answer-custom)')];
  assert.deepEqual(options.map(option=>option.textContent.trim()),openQuestion.answers);
  assert.equal(hero.querySelectorAll('.pj-answer-custom').length,1);
  assert.equal(hero.querySelector('.pajang-written textarea'),null,'sample answers do not create a duplicate text editor');
  hero.querySelector('.pj-answer-custom input').click();
  await wait(()=>hero.querySelector('.pajang-written textarea'));
  const box=hero.querySelector('.pajang-written textarea');
  assert.ok(box,'the member can write their own answer');
  assert.equal(answerCard.querySelector('#today-answer-body'),box);
  assert.ok(options.every(option=>answerCard.contains(option)));
  assert.equal(box.hasAttribute('maxlength'),false,'native UTF-16 limits must not truncate Unicode answers');
  Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set.call(box,'한'.repeat(221));
  box.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  await wait(()=>hero.querySelector('.balance-actions .primary').disabled,'the logical 220-character limit prevents saving');
  assert.equal(box.value,'한'.repeat(221),'an over-limit draft stays available to edit');
  // Samples and a custom draft are separate alternatives.
  options[1].querySelector('input').click();
  await wait(()=>!hero.querySelector('.pajang-written textarea'),'choosing a sample hides the custom editor');
  assert.equal(options[1].querySelector('input').checked,true);
  hero.querySelector('.balance-actions .primary').click();
  await wait(()=>f.answerCalls().length===1,'the answer is sent to the server');
  const call=f.answerCalls()[0].args;
  assert.equal(call.p_data.day,'2026-12-01');
  assert.equal(call.p_data.slot,'pm');
  assert.equal(call.p_data.questionId,5);
  assert.equal(call.p_data.body,openQuestion.answers[1]);
  assert.equal(call.p_data.archive,true);
  assert.equal(answerCard.querySelector('#today-answer-body'),null,'the selected sample remains the sole answer control');
  assert.equal(hero.querySelector('.pajang-question-card'),questionCard);
});

test('a balance window keeps a 200 character heart with line breaks',async t=>{
  const f=await station(t,{question:balanceQuestion,slot:'pm'});
  const hero=f.hero();
  await wait(()=>hero.querySelector('.balance-choice'),'the balance choices render');
  assert.equal(hero.querySelector('.letter-date-name').textContent,'오늘의 가치관');
  assert.match(hero.querySelector('.letter-date time').textContent,/2026\.12\.01 · 오후 · 연애/);
  const questionCard=hero.querySelector('.pajang-question-card'),answerCard=hero.querySelector('.pajang-answer-card');
  assert.equal(questionCard.nextElementSibling,answerCard);
  assert.equal(questionCard.querySelector('h1').textContent,balanceQuestion.q[0]);
  assert.equal(hero.querySelectorAll('h1').length,1);
  assert.equal(questionCard.querySelector('.balance-choices,.balance-results,textarea'),null);
  assert.equal(answerCard.querySelectorAll('.balance-choice').length,4);
  [...hero.querySelectorAll('.balance-choice')][0].click();
  for(let i=0;i<40&&!hero.querySelector('.balance-reason textarea');i++) await turn();
  if(!hero.querySelector('.balance-reason textarea')) throw Error('HERO '+hero.innerHTML.slice(0,900));
  const heart=hero.querySelector('.balance-reason textarea');
  assert.ok(answerCard.contains(hero.querySelector('.balance-results')),'the tally stays on the answer card after voting');
  assert.equal(hero.querySelector('.balance-label > b').textContent,'1명');
  assert.equal(hero.querySelector('.balance-results .balance-bar'),null);
  assert.match(hero.querySelector('.balance-small-sample').textContent,/아직 1명만 참여했어요/);
  assert.ok(answerCard.contains(heart));
  assert.equal(hero.querySelector('.pajang-question-card'),questionCard,'voting leaves the heading card mounted');
  assert.equal(heart.hasAttribute('maxlength'),false,'the 200-character limit counts masks and Unicode rather than UTF-16 units');
  assert.equal(heart.getAttribute('rows'),'2');
  const long='첫 줄은 마음이 생겼다는 말\n둘째 줄은 천천히 알아가고 싶다는 말\n'+'가'.repeat(150);
  const write=Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set;
  write.call(heart,long);
  heart.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  await wait(()=>!hero.querySelector('.balance-reason button').disabled);
  hero.querySelector('.balance-reason button').click();
  await wait(()=>f.voteCalls().length===2,'the heart rides with the choice');
  const saved=f.voteCalls()[1].args;
  assert.equal(saved.p_choice,0);
  assert.equal(saved.p_slot,'pm');
  assert.equal(saved.p_expected_person,f.state.me.id);
  assert.equal(saved.p_location,null);
  assert.match(saved.p_reason,/첫 줄은 마음이 생겼다는 말\n둘째 줄은/);
  await wait(()=>heart.value.startsWith('첫 줄은 마음이 생겼다는 말'),'the saved heart fills the box again');
});

test('a past open question shows its 객관식 samples again',async t=>{
  const dom=new JSDOM('<!doctype html><div id="root"></div>',
    {url:'https://windows.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.pastQuestion={day:'2026-11-28',slot:'am',question:'친구에게 서운한 일이 생기면 어떻게 표현하나요?',
    kind:'question',answered:false,samples:['그때 어떤 말이 서운했는지 바로 말해요.','마음이 정리된 뒤 따로 이야기해요.','가벼운 말로 먼저 반응을 살펴봐요.']};
  w.pastOwner='pajang-me';
  const db={auth:{getSession:async()=>({data:{session:{access_token:'member-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
    onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc(name){return Promise.resolve({data:name==='pajang_my_answers'?[]:null,error:null});}};
  w.OjjudaGetClient=async()=>db;
  w.eval(await formProgram());
  t.after(()=>{w.unmountPastForm();w.close();});
  for(let i=0;i<40&&!w.document.querySelector('.past-answer-form .pajang-option');i++) await turn();
  if(!w.document.querySelector('.past-answer-form .pajang-option')) throw Error('DOM '+w.document.body.innerHTML.slice(0,500));
  const options=[...w.document.querySelectorAll('.past-answer-form .pajang-option')];
  assert.equal(options.length,3);
  const box=w.document.querySelector('.past-answer-form textarea');
  await wait(()=>!options[0].closest('fieldset').disabled,'the account check finishes');
  options[2].querySelector('input').click();
  await wait(()=>box.value.includes('가벼운 말로'));
  assert.equal(w.document.querySelector('.past-answer-form .counter').textContent,
    `${[...box.value].length} / 220`,'the counter follows the filled sample');
});
