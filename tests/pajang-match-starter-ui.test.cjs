const assert=require('node:assert/strict');
const test=require('node:test');
const path=require('node:path');
const {createRequire}=require('node:module');
const {JSDOM}=require('jsdom');
const catalog=require('../features/pajang/assessments/match-starter.json');
const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const clone=value=>JSON.parse(JSON.stringify(value));
const wait=async check=>{for(let i=0;i<250;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,10));}assert.ok(check(),'UI should reach the expected state');};
const bundles={};
function program(strict=false){
  bundles[strict]??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {StrictMode} from 'react';
    import {createRoot} from 'react-dom/client';
    import MatchStarter from './src/app/match-starter';
    const root=createRoot(document.getElementById('root'));
    window.renderStarter=(person,active=true)=>root.render(${strict?'<StrictMode>':''}<MatchStarter key={person} person={person} active={active} onChanged={()=>window.changed++}/>${strict?'</StrictMode>':''});
    window.unmountStarter=()=>root.unmount();
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':JSON.stringify(strict?'development':'production')}})
    .then(result=>result.outputFiles[0].text);
  return bundles[strict];
}
function empty(person){return {person,...clone(catalog),answers:{},revision:0,shared:false,sharedUntil:null};}
async function fixture(t,options={}){
  const w=new JSDOM('<div id="root"></div>',{url:'https://match.test/',runScripts:'outside-only',pretendToBeVisual:true}).window;
  const calls=[],states=new Map();let person='person-one';
  states.set(person,{...empty(person),...clone(options.initial??{})});
  w.changed=0;
  const state=()=>{if(!states.has(person))states.set(person,empty(person));return states.get(person);};
  w.OjjudaGetClient=async()=>({rpc:async(name,args={})=>{
    calls.push({name,args:clone(args)});
    const overridden=options.rpc?.(name,args,state());
    if(overridden!==undefined)return overridden;
    const current=state();
    if(name==='pajang_match_starter')return {data:clone(current),error:null};
    if(args.p_person!==person||args.p_revision!==current.revision)return {data:null,error:{code:'40001',message:'답변이 바뀌었어요. 다시 불러와 주세요.'}};
    if(name==='pajang_match_starter_save')Object.assign(current,{answers:clone(args.p_answers),revision:current.revision+1,shared:args.p_share,sharedUntil:args.p_share?new Date(Date.now()+365*86400000).toISOString():null});
    else if(name==='pajang_match_starter_delete'){const nextRevision=current.revision+1;Object.assign(current,empty(person),{revision:nextRevision});}
    else throw new Error('Unexpected RPC '+name);
    return {data:clone(current),error:null};
  }});
  w.eval(await program(options.strict));w.renderStarter(person,options.active!==false);
  t.after(()=>{w.unmountStarter();w.close();});
  await wait(()=>w.document.querySelector('.match-starter'));
  const root=()=>w.document.querySelector('.match-starter');
  const button=label=>[...root().querySelectorAll('button')].find(node=>node.textContent.trim()===label);
  const open=async()=>{await wait(()=>!root().querySelector('.match-starter-toggle').disabled);root().querySelector('.match-starter-toggle').click();await wait(()=>root().querySelector('.match-starter-options'));};
  const select=async(index=0)=>{const radios=root().querySelectorAll('.match-starter-options input');radios[index].click();await wait(()=>root().querySelectorAll('.match-starter-options input')[index].checked);};
  const save=()=>calls.filter(call=>call.name==='pajang_match_starter_save');
  return {w,calls,states,state,root,button,open,select,save,
    render(next,active=true){person=next;w.renderStarter(person,active);}};
}

test('starter questions load only when visible, require an explicit sharing choice and allow a private partial answer',async t=>{
  const f=await fixture(t,{active:false});
  assert.equal(f.calls.length,0);
  f.render('person-one');await f.open();
  assert.equal(f.calls.filter(call=>call.name==='pajang_match_starter').length,1);
  assert.equal(f.root().querySelector('.match-starter-consent input').checked,false);
  assert.ok(f.button('나만 보기로 저장').disabled);
  assert.match(f.root().textContent,/365일/);
  await f.select(1);f.button('나만 보기로 저장').click();
  await wait(()=>f.w.changed===1);
  assert.deepEqual(f.save()[0].args,{p_person:'person-one',p_revision:0,p_answers:{relationship_goal:'dating'},p_share:false});
  assert.equal(f.root().querySelector('.match-starter-editor'),null);
  assert.match(f.root().textContent,/나만 보기/);
  assert.equal(f.state().shared,false);
});

test('all eight fixed questions remain editable and an explicit opt-in saves choices for recommendations',async t=>{
  const f=await fixture(t);await f.open();
  const expected={};
  for(let i=0;i<catalog.questions.length;i++){
    const q=catalog.questions[i];
    assert.equal(f.root().querySelector('h4').textContent,q.text);
    await f.select(i%3);expected[q.id]=q.options[i%3].id;
    if(i<7){f.button('다음').click();await wait(()=>f.root().querySelector('h4').textContent===catalog.questions[i+1].text);}
  }
  f.root().querySelector('.match-starter-consent input').click();
  await wait(()=>f.button('저장하고 추천 보기'));
  f.button('저장하고 추천 보기').click();await wait(()=>f.w.changed===1);
  assert.deepEqual(f.save()[0].args.p_answers,expected);
  assert.equal(f.save()[0].args.p_share,true);
  assert.equal(f.state().shared,true);
  await f.open();
  assert.equal(f.root().querySelector('.match-starter-options input[value="friendship"]').checked,true);
  assert.match(f.root().querySelector('.match-starter-until').textContent,/까지 사용 중/);
});

test('skipping removes an earlier choice instead of creating a comparable unknown answer',async t=>{
  const f=await fixture(t);await f.open();await f.select(0);
  f.button('다음').click();await wait(()=>f.root().querySelector('h4').textContent===catalog.questions[1].text);
  await f.select(2);f.button('이전').click();await wait(()=>f.root().querySelector('h4').textContent===catalog.questions[0].text);
  f.button('건너뛰기').click();await wait(()=>f.root().querySelector('h4').textContent===catalog.questions[1].text);
  f.button('나만 보기로 저장').click();await wait(()=>f.w.changed===1);
  assert.deepEqual(f.save()[0].args.p_answers,{contact_frequency:'relaxed'});
});

test('withdrawing consent preserves saved choices and later editing does not silently republish them',async t=>{
  const answers={relationship_goal:'dating',planning:'planned'};
  const f=await fixture(t,{initial:{answers,revision:3,shared:true,sharedUntil:'2027-12-02T00:00:00Z'}});
  await f.open();f.button('추천 사용 중지').click();await wait(()=>f.w.changed===1);
  assert.deepEqual(f.save()[0].args,{p_person:'person-one',p_revision:3,p_answers:answers,p_share:false});
  assert.deepEqual(f.state().answers,answers);
  await f.open();assert.equal(f.root().querySelector('.match-starter-consent input').checked,false);
  assert.equal(f.button('추천 사용 중지'),undefined);
});

test('deletion has an explicit confirmation and resets sharing with no follow-up save',async t=>{
  const f=await fixture(t,{initial:{answers:{relationship_goal:'dating'},revision:2,shared:false}});
  await f.open();f.button('답변 삭제').click();
  await wait(()=>f.root().querySelector('[aria-label="시작 질문 답변 삭제 확인"]'));
  assert.equal(f.calls.some(call=>call.name==='pajang_match_starter_delete'),false);
  f.button('취소').click();await wait(()=>!f.root().querySelector('.match-starter-delete'));
  f.button('답변 삭제').click();await wait(()=>f.button('삭제'));f.button('삭제').click();
  await wait(()=>f.w.changed===1);
  assert.deepEqual(f.calls.find(call=>call.name==='pajang_match_starter_delete').args,{p_person:'person-one',p_revision:2});
  assert.deepEqual(f.state().answers,{});assert.equal(f.state().shared,false);assert.equal(f.save().length,0);
  await f.open();assert.ok(f.button('나만 보기로 저장').disabled);
});

test('failed saves retain the draft, suppress success and can be retried without duplicate submissions',async t=>{
  let attempts=0,resolve;
  const f=await fixture(t,{rpc(name){if(name==='pajang_match_starter_save'&&++attempts===1)return new Promise(done=>{resolve=done;});}});
  await f.open();await f.select(1);
  const button=f.button('나만 보기로 저장');button.click();button.click();
  await wait(()=>resolve);assert.equal(f.save().length,1);
  assert.ok(f.root().querySelector('.match-starter-options').disabled);
  assert.ok(f.root().querySelector('.match-starter-consent input').disabled);
  resolve({data:null,error:{message:'잠시 연결이 끊겼어요.'}});
  await wait(()=>f.root().querySelector('[role="alert"]'));
  assert.equal(f.w.changed,0);assert.equal(f.root().querySelector('input[value="dating"]').checked,true);
  assert.doesNotMatch(f.root().textContent,/저장했어요|반영했어요/);
  f.button('나만 보기로 저장').click();await wait(()=>f.w.changed===1);assert.equal(f.save().length,2);
});

test('revision conflicts require reloading the current answer before a fresh save',async t=>{
  let conflict=true;
  const f=await fixture(t,{rpc(name,args,state){
    if(name==='pajang_match_starter_save'&&conflict){conflict=false;Object.assign(state,{revision:2,answers:{relationship_goal:'marriage'}});return {data:null,error:{code:'40001',message:'다른 화면에서 답변을 바꿨어요.'}};}
  }});
  await f.open();await f.select(0);f.button('나만 보기로 저장').click();
  await wait(()=>f.button('다시 불러오기'));assert.ok(f.button('나만 보기로 저장').disabled);assert.equal(f.w.changed,0);
  f.button('다시 불러오기').click();await wait(()=>f.root().querySelector('input[value="marriage"]').checked);
  await f.select(1);f.button('나만 보기로 저장').click();await wait(()=>f.w.changed===1);
  assert.equal(f.save().at(-1).args.p_revision,2);
});

test('a previous account save cannot replace another account state or announce its success',async t=>{
  let resolve;
  const f=await fixture(t,{rpc(name,args,state){if(name==='pajang_match_starter_save')return new Promise(done=>{resolve=()=>done({data:{...clone(state),answers:clone(args.p_answers),revision:1,shared:false},error:null});});}});
  await f.open();await f.select(1);f.button('나만 보기로 저장').click();await wait(()=>resolve);
  f.render('person-two');await wait(()=>f.calls.filter(call=>call.name==='pajang_match_starter').length===2);
  resolve();await f.open();
  assert.equal(f.w.changed,0);
  assert.ok([...f.root().querySelectorAll('.match-starter-options input')].every(input=>!input.checked));
  assert.ok(f.button('나만 보기로 저장').disabled);
});

test('a failed initial read is recoverable and does not write an answer',async t=>{
  let reads=0;
  const f=await fixture(t,{rpc(name){if(name==='pajang_match_starter'&&++reads===1)return {data:null,error:{message:'질문을 불러오지 못했어요.'}};}});
  await wait(()=>f.button('다시 불러오기'));assert.ok(f.root().querySelector('.match-starter-toggle').disabled);
  f.button('다시 불러오기').click();await f.open();assert.equal(reads,2);assert.equal(f.save().length,0);
});

test('StrictMode effect replays still accept a successful save exactly once',async t=>{
  const f=await fixture(t,{strict:true});await f.open();await f.select(1);
  f.button('나만 보기로 저장').click();await wait(()=>f.w.changed===1);
  assert.equal(f.save().length,1);assert.match(f.root().textContent,/나만 보기로 저장했어요/);
});

test('a stale delete acknowledgement does not clear the current draft or claim success',async t=>{
  const f=await fixture(t,{initial:{answers:{relationship_goal:'dating'},revision:4},rpc(name,args,state){
    if(name==='pajang_match_starter_delete')return {data:{...clone(state),answers:{},shared:false},error:null};
  }});
  await f.open();f.button('답변 삭제').click();await wait(()=>f.button('삭제'));f.button('삭제').click();
  await wait(()=>f.root().querySelector('[role="alert"]'));assert.equal(f.w.changed,0);
  assert.equal(f.root().querySelector('input[value="dating"]').checked,true);assert.ok(f.button('나만 보기로 저장').disabled);
  assert.doesNotMatch(f.root().textContent,/삭제했어요/);assert.ok(f.button('다시 불러오기'));
});

test('saving shared starters refreshes the real matching feed without leaving harmony',async t=>{
  const {fixture:stationFixture,wait:stationWait}=require('./pajang-today-fixture.cjs');
  const f=await stationFixture(t,{hash:'#harmony'}),root=()=>f.w.document.querySelector('.match-starter');
  await stationWait(()=>f.cards().length===2&&!root().querySelector('.match-starter-toggle').disabled);
  const initialCalls=f.assessmentMatchCalls().length;
  root().querySelector('.match-starter-toggle').click();await stationWait(()=>root().querySelector('.match-starter-options'));
  root().querySelector('input[value="dating"]').click();root().querySelector('.match-starter-consent input').click();
  await stationWait(()=>!root().querySelector('.match-starter-save').disabled);
  root().querySelector('.match-starter-save').click();
  await stationWait(()=>f.assessmentMatchCalls().length>initialCalls);
  assert.equal(f.w.document.querySelector('.station-nav [aria-current="page"]').textContent,'울림');
  assert.equal(f.starter.shared,true);assert.deepEqual(f.starter.answers,{relationship_goal:'dating'});
  assert.equal(root().querySelector('.match-starter-editor'),null);
});

test('dragging the starter form preserves the active screen and selected response',async t=>{
  const {fixture:stationFixture,wait:stationWait}=require('./pajang-today-fixture.cjs');
  const f=await stationFixture(t,{hash:'#harmony',pointerEvents:true}),root=()=>f.w.document.querySelector('.match-starter');
  await stationWait(()=>!root().querySelector('.match-starter-toggle').disabled);
  root().querySelector('.match-starter-toggle').click();await stationWait(()=>root().querySelector('h4'));
  root().querySelector('input[value="dating"]').click();await stationWait(()=>root().querySelector('input[value="dating"]').checked);
  const href=f.w.location.href,index=f.w.history.state.pajangNavigation.index,target=root().querySelector('h4');
  for(const [type,x] of [['pointerdown',220],['pointermove',90],['pointerup',90]])target.dispatchEvent(new f.w.PointerEvent(type,{bubbles:true,cancelable:true,pointerId:3,pointerType:'mouse',isPrimary:true,button:0,clientX:x,clientY:100}));
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(f.w.location.href,href);assert.equal(f.w.history.state.pajangNavigation.index,index);
  assert.equal(f.w.document.querySelector('.station-layout').getAttribute('data-swipe-phase'),null);
  assert.equal(root().querySelector('input[value="dating"]').checked,true);
});
