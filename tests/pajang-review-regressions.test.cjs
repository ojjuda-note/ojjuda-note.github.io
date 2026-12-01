const assert=require('node:assert/strict');
const path=require('node:path');
const {createRequire}=require('node:module');
const test=require('node:test');
const {JSDOM}=require('jsdom');

const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const clone=value=>JSON.parse(JSON.stringify(value));
const turn=()=>new Promise(resolve=>setTimeout(resolve,10));
async function wait(check,message='expected component state'){
  for(let i=0;i<200;i++){if(check())return;await turn();}
  assert.ok(check(),message);
}
let program;
function bundle(){
  return program??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import {BalanceHero} from './src/app/balance';
    import {PickDaySlide} from './src/app/pick-day';
    const root=createRoot(document.getElementById('root'));
    window.paint=()=>root.render(window.component==='hero'
      ?<BalanceHero {...window.props}/>:<PickDaySlide {...window.props}/>);
    window.unmount=()=>root.unmount();window.paint();
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
    // Keep React's duplicate-key warning enabled: the two kinds can belong to
    // the same member and slot in real mixed-day responses.
    define:{'process.env.NODE_ENV':'"development"'}}).then(result=>result.outputFiles[0].text);
}
const noop=()=>{};
const heroActions={onToast:noop,onBuySignals:noop,onPastQuestions:noop,onSuggestion:noop,
  onNearby:noop,onShowSide:noop,onVoted:noop,onSetup:noop,onAnswer:async()=>false};
const dayActions={onPeople:noop,onProfile:noop,onBalanceSignal:noop,onChat:noop};
const station={day:'2026-12-01',slot:'am',nextAt:'2026-12-02T00:00:00Z',
  question:{id:900001,kind:'balance',q:['테스트 선택 질문'],answers:[]},
  me:{id:'member-me',name:'테스트',region:'서울특별시',interest:'book',gender:'male'},
  people:[],signals:[],messages:[],authenticated:true,remaining:2,purchasingEnabled:true};
const balance={day:station.day,slot:'am',questionIndex:1,today:station.day,
  question:{index:1,kind:'가치관',category:'테스트',prompt:'테스트 선택 질문',choices:['A','B','C','D']},
  mine:{choice:0,reason:'서버에 저장한 속마음'},total:1,skipped:0,choices:[{index:0,count:1}],
  same:{count:0,items:[]},other:{count:0,items:[]},remaining:2};
const windows=[
  {slot:'am',kind:'balance',questionIndex:334,question:'선택 질문',count:1,mine:{choice:1}},
  {slot:'am',kind:'question',questionIndex:null,question:'오전 질문',count:2,mine:{answered:true}},
  {slot:'pm',kind:'question',questionIndex:null,question:'오후 질문',count:4,mine:{answered:true}}];
const day={day:'2026-11-30',kind:'mixed',questionIndex:334,answers:7,choices:[],questions:[],windows,mine:{choice:1}};
const person={id:'member-peer',name:'테스트 상대',region:'서울특별시',interest:'book',gender:'female',
  sent:false,received:false,at:1,own:false,slot:'am'};
const row=(id,extra={})=>({...person,id,kind:'question',body:id,...extra});
const page=(items=[],extra={})=>({day:day.day,today:station.day,kind:'mixed',questionIndex:334,
  choices:[],questions:[],windows:windows.map(({count,mine,...rest})=>rest),
  total:items.length,offset:0,next:null,items,...extra});

async function fixture(t,{component='day',props={},rpc=()=>({data:page(),error:null})}={}){
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{
    url:'https://pajang.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,calls=[],errors=[],intervals=new Map();let timer=0;
  w.console.error=(...args)=>errors.push(args.map(String).join(' '));
  w.setInterval=(callback,delay)=>{intervals.set(++timer,{callback,delay});return timer;};
  w.clearInterval=id=>intervals.delete(id);
  w.pajangArt={};w.component=component;
  w.props={station:clone(station),active:true,...(component==='hero'?heroActions:{day:clone(day),...dayActions}),...props};
  w.OjjudaGetClient=async()=>({rpc:async(name,args)=>{calls.push({name,args:clone(args)});return rpc(name,args);}});
  w.eval(await bundle());
  t.after(()=>{w.unmount();w.close();});
  await wait(()=>w.document.querySelector('#root')?.children.length);
  return {w,calls,errors,
    update(patch){w.props={...w.props,...patch};w.paint();},
    poll(){for(const timer of intervals.values())if(timer.delay===60000)timer.callback();},
    async input(selector,value){const field=w.document.querySelector(selector);
      Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(field,value);
      field.dispatchEvent(new w.Event('input',{bubbles:true}));await turn();},
  };
}

test('a balance draft survives station refresh, polling and returning to the same window',async t=>{
  const f=await fixture(t,{component:'hero',rpc:()=>({data:clone(balance),error:null})});
  await wait(()=>f.w.document.querySelector('#balance-reason'));
  await f.input('#balance-reason','아직 저장하지 않은 속마음');
  f.update({station:clone(station)});await turn();
  assert.equal(f.calls.length,1,'a fresh station.me object is not a new question');
  f.poll();await wait(()=>f.calls.length===2);await turn();
  assert.equal(f.w.document.querySelector('#balance-reason').value,'아직 저장하지 않은 속마음');
  f.update({active:false});await turn();f.update({active:true});
  await wait(()=>f.calls.length===3);await turn();
  assert.equal(f.w.document.querySelector('#balance-reason').value,'아직 저장하지 않은 속마음');
});

test('a stale poll cannot overwrite a just-saved balance reason',async t=>{
  let reads=0,finishPoll;
  const f=await fixture(t,{component:'hero',rpc:(name,args)=>{
    if(name==='pajang_balance_vote')return {data:{...clone(balance),mine:{choice:0,reason:args.p_reason}},error:null};
    if(++reads===2)return new Promise(resolve=>{finishPoll=()=>resolve({data:clone(balance),error:null});});
    return {data:clone(balance),error:null};
  }});
  await wait(()=>f.w.document.querySelector('#balance-reason'));
  await f.input('#balance-reason','새로 저장한 속마음');f.poll();await wait(()=>finishPoll);
  const form=f.w.document.querySelector('.balance-reason');
  form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));
  form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));
  await wait(()=>f.calls.some(call=>call.name==='pajang_balance_vote'));
  await wait(()=>!f.w.document.querySelector('#balance-reason').disabled);
  finishPoll();await turn();await turn();
  assert.equal(f.w.document.querySelector('#balance-reason').value,'새로 저장한 속마음');
  assert.equal(f.calls.filter(call=>call.name==='pajang_balance_vote').length,1);
  assert.equal(f.w.document.querySelector('.balance-reason button').disabled,true,'the saved baseline is current');
});

test('open-question drafts survive same-question server changes and reset for a new question or member',async t=>{
  const first={...clone(station),slot:'pm',question:{id:25,kind:'question',q:['첫 질문'],answers:[]},
    me:{...station.me,body:'이전 저장 답변'}};
  const f=await fixture(t,{component:'hero',props:{station:first}});
  await wait(()=>f.w.document.querySelector('#today-answer-body'));
  await f.input('#today-answer-body','고치는 중인 초안');
  f.update({station:{...clone(first),me:{...first.me,body:'다른 기기에서 저장한 답변'}}});await turn();
  assert.equal(f.w.document.querySelector('#today-answer-body').value,'고치는 중인 초안');
  const changes=[
    {...clone(first),day:'2026-12-02',slot:'am',question:{...first.question,id:26,q:['다음날 새 질문']},me:{...first.me,body:null}},
    {...clone(first),question:{...first.question,id:27,q:['교체한 질문']},me:{...first.me,body:null}},
    {...clone(first),me:{...first.me,id:'another-member',body:null}},
  ];
  for(const next of changes){
    f.update({station:next});await wait(()=>f.w.document.querySelector('#today-answer-body')?.value==='');
    await f.input('#today-answer-body','이 질문의 새 초안');
  }
});

test('an open-question save failure keeps the draft and allows another attempt',async t=>{
  let saves=0;
  const current={...clone(station),question:{id:25,kind:'question',q:['일반 질문'],answers:[]}};
  const f=await fixture(t,{component:'hero',props:{station:current,onAnswer:async()=>{saves++;throw Error('offline');}}});
  await wait(()=>f.w.document.querySelector('#today-answer-body'));await f.input('#today-answer-body','다시 보낼 답변');
  f.w.document.querySelector('.balance-actions .primary').click();
  await wait(()=>f.w.document.querySelector('[role=alert]'));
  assert.equal(f.w.document.querySelector('#today-answer-body').value,'다시 보낼 답변');
  assert.equal(f.w.document.querySelector('.balance-actions .primary').disabled,false);
  f.w.document.querySelector('.balance-actions .primary').click();await wait(()=>saves===2);
});

test('a successful open-question save adopts the server text and releases the dirty draft',async t=>{
  const current={...clone(station),question:{id:25,kind:'question',q:['일반 질문'],answers:[]}};
  const f=await fixture(t,{component:'hero',props:{station:current,onAnswer:async()=>{
    f.update({station:{...clone(current),me:{...current.me,body:'서버에서 정리한 답변'}}});return true;
  }}});
  await wait(()=>f.w.document.querySelector('#today-answer-body'));await f.input('#today-answer-body','저장할 초안');
  f.w.document.querySelector('.balance-actions .primary').click();
  await wait(()=>f.w.document.querySelector('#today-answer-body').value==='서버에서 정리한 답변');
  f.update({station:{...clone(current),me:{...current.me,body:'다른 기기에서 다시 저장한 답변'}}});
  await wait(()=>f.w.document.querySelector('#today-answer-body').value==='다른 기기에서 다시 저장한 답변');
});

test('the past-day retry button actually reloads the failed request',async t=>{
  let attempts=0;
  const f=await fixture(t,{rpc:()=>++attempts===1?{data:null,error:{message:'잠깐 연결 오류'}}:
    {data:page([row('recovered')]),error:null}});
  await wait(()=>f.w.document.querySelector('[role=alert] button'));
  f.w.document.querySelector('[role=alert] button').click();
  await wait(()=>f.w.document.querySelector('.quote')?.textContent==='recovered');
  assert.equal(attempts,2);assert.equal(f.w.document.querySelector('[role=alert]'),null);
});

test('a successful background reload clears the error and refreshes the profile rows',async t=>{
  let failed=true;const people=[];
  const f=await fixture(t,{props:{onPeople:items=>people.push(clone(items))},rpc:()=>failed
    ?{data:null,error:{message:'잠깐 연결 오류'}}:{data:page([row('back-online')]),error:null}});
  await wait(()=>f.w.document.querySelector('[role=alert]'));failed=false;f.poll();
  await wait(()=>f.w.document.querySelector('.quote')?.textContent==='back-online');
  assert.equal(f.w.document.querySelector('[role=alert]'),null);
  assert.equal(people.at(-1)[0].id,'back-online');
});

test('mounting an inactive day does not clear the active page profile rows',async t=>{
  const people=[];
  const f=await fixture(t,{props:{active:false,onPeople:items=>people.push(clone(items))},
    rpc:()=>({data:page([row('active-page')]),error:null})});
  await turn();assert.equal(f.calls.length,0);assert.equal(people.length,0);
  f.update({active:true});await wait(()=>people.at(-1)?.[0]?.id==='active-page');
  assert.equal(f.calls.length,1);
});

test('mixed-day detail keeps counts, answered state and both kinds of one member in one slot',async t=>{
  let finish;
  const rows=[row('same-member',{kind:'balance',body:null,choice:1,reason:'선택의 속마음'}),
    row('same-member',{body:'오전 일반 답변'}),row('pm-member',{slot:'pm',body:'오후 일반 답변'})];
  const f=await fixture(t,{props:{onAnswerWindow:noop},rpc:()=>new Promise(resolve=>{
    finish=()=>resolve({data:page(rows),error:null});
  })});
  await wait(()=>finish&&f.w.document.querySelectorAll('.feed-question-meta').length===3);
  const before=[...f.w.document.querySelectorAll('.feed-question-meta')].map(node=>node.textContent);
  finish();await wait(()=>f.w.document.querySelectorAll('.answercard').length===3);
  assert.deepEqual([...f.w.document.querySelectorAll('.feed-question-meta')].map(node=>node.textContent),before);
  assert.equal(f.w.document.querySelector('.deck-answer-row'),null,'already-answered windows remain answered');
  assert.equal(f.errors.filter(line=>/same key|unique.*key/.test(line)).length,0);
  const same=f.w.document.querySelector('.balance-sides button:nth-child(2)');same.click();
  await wait(()=>f.calls.length===2);finish();await turn();
  assert.equal(f.w.document.querySelectorAll('.answercard').length,3,'filtering reconciles both kinds without losing cards');
});

test('an owned question row supplies answered state when the detail has no mine metadata',async t=>{
  const questionDay={...clone(day),kind:'question',questionIndex:null,windows:[],mine:{}};
  const f=await fixture(t,{props:{day:questionDay,onAnswerWindow:noop},rpc:()=>({data:page([
    row('member-me',{own:true,body:'내가 이미 남긴 답변'})],{kind:'question',questionIndex:null,
      windows:[{slot:'am',kind:'question',questionIndex:null,question:'오전 질문'}]}),error:null})});
  await wait(()=>f.w.document.querySelector('.answercard'));
  assert.equal(f.w.document.querySelector('.deck-answer-row'),null);
});

test('an old load-more response cannot replace a new filter and repeated clicks fetch once',async t=>{
  let finishMore;
  const f=await fixture(t,{rpc:(_name,args)=>{
    if(args.p_offset)return new Promise(resolve=>{finishMore=()=>resolve({data:page([row('late-old-row')]),error:null});});
    return {data:page([row(args.p_gender==='female'?'female-filter':'first-page')],{next:24,total:25}),error:null};
  }});
  await wait(()=>f.w.document.querySelector('.history-more')&&!f.w.document.querySelector('.history-more').disabled);
  f.w.document.querySelector('.history-more').click();f.w.document.querySelector('.history-more').click();
  await wait(()=>finishMore);
  const female=f.w.document.querySelector('.answer-genders input[value="female"]');
  assert.ok(female);female.click();await wait(()=>f.w.document.querySelector('.quote')?.textContent==='female-filter');
  finishMore();await turn();await turn();
  assert.equal(f.w.document.querySelectorAll('.answercard').length,1);
  assert.equal(f.w.document.querySelector('.quote').textContent,'female-filter');
  assert.equal(f.calls.filter(call=>call.args.p_offset===24).length,1);
});

test('a mixed-day ordinary question is not locked by missing balance participation',async t=>{
  const unanswered={...clone(day),mine:{},windows:windows.map(({mine,...item})=>item)};
  const f=await fixture(t,{props:{day:unanswered},rpc:()=>({data:page([
    row('balance-peer',{kind:'balance',body:null,choice:1,reason:'선택'}),row('question-peer')]),error:null})});
  await wait(()=>f.w.document.querySelectorAll('.sendlink').length===2);
  assert.equal(f.w.document.querySelector('.choicecard .sendlink').disabled,true);
  assert.equal(f.w.document.querySelector('.textcard .sendlink').disabled,false);
});
