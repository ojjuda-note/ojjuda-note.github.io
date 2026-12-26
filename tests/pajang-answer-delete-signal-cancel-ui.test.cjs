const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');
const button=(root,label)=>[...(root?.querySelectorAll('button')??[])].find(el=>el.textContent.trim()===label);
test('today answer delete confirms, scopes the write and clears the saved text',async t=>{
  const f=await fixture(t,{day:'2026-12-10',slot:'am',question:{id:40012,kind:'question',q:['현재 질문']},rpc(name,args,state){
    if(name==='pajang_answer_delete'){assert.deepEqual(clone(args),{p_person:'pajang-me',p_day:state.day,p_slot:'am',p_question:'현재 질문',p_body:'나의 저장된 답변',p_replacement:null});delete state.me.body;return {data:clone(state)};}
  }});
  const doc=f.w.document;
  f.state.me.body='나의 저장된 답변';doc.dispatchEvent(new f.w.Event('visibilitychange'));
  await wait(()=>doc.querySelector('#today-answer-body')?.value==='나의 저장된 답변');
  button(doc.querySelector('.balance-actions'),'답변 삭제').click();
  await wait(()=>button(doc.querySelector('dialog'),'답변 삭제하기'));
  assert.equal(f.calls.filter(c=>c.name==='pajang_answer_delete').length,0);
  button(doc.querySelector('dialog'),'답변 삭제하기').click();
  await wait(()=>f.calls.some(c=>c.name==='pajang_answer_delete'));
  await wait(()=>doc.querySelector('#today-answer-body')?.value==='');
  await wait(()=>!doc.querySelector('dialog'));
  assert.ok(!button(doc.querySelector('.balance-actions'),'답변 삭제'));
});
test('pending sent signal can be cancelled while matched conversations remain',async t=>{
  const f=await fixture(t,{url:'https://match.test/features/pajang/station.html?tab=inbox',rpc(name,args,state){
    if(name==='pajang_signal_cancel'){
      assert.deepEqual(clone(args),{p_person:'pajang-me',p_peer:'pending',p_at:111});
      state.signals=state.signals.filter(s=>s.dst!=='pending');return {data:clone(state)};
    }
  }});
  const doc=f.w.document;
  f.state.people.push({id:'pending',name:'보낸 회원',avatarId:9},{id:'matched',name:'연결 회원',avatarId:9});
  f.state.signals.push({src:'pajang-me',dst:'pending',day:f.state.day,at:111,note:''},{src:'pajang-me',dst:'matched',day:f.state.day,at:222,note:''},{src:'matched',dst:'pajang-me',day:f.state.day,at:333,note:''});
  doc.dispatchEvent(new f.w.Event('visibilitychange'));
  await wait(()=>doc.querySelector('[aria-label="연결 회원님과 대화 열기"]'));
  await wait(()=>[...doc.querySelectorAll('button')].some(el=>el.textContent.trim().startsWith('보낸 신호')));
  [...doc.querySelectorAll('button')].find(el=>el.textContent.trim().startsWith('보낸 신호')).click();
  await wait(()=>button(doc,'신호 취소'));
  assert.equal([...doc.querySelectorAll('button')].filter(el=>el.textContent.trim()==='신호 취소').length,1);
  button(doc,'신호 취소').click();
  await wait(()=>doc.querySelector('dialog')&&button(doc.querySelector('dialog'),'신호 취소하기'));
  assert.match(doc.querySelector('dialog').textContent,/반환되지 않아요/);
  button(doc.querySelector('dialog'),'신호 취소하기').click();
  await wait(()=>f.calls.some(c=>c.name==='pajang_signal_cancel'));
  await wait(()=>!button(doc,'신호 취소'));
  assert.ok(doc.querySelector('[aria-label="연결 회원님과 대화 열기"]'));
});

async function openCancellation(t,cancel){
  const f=await fixture(t,{url:'https://match.test/features/pajang/station.html?tab=inbox',rpc(name,args,state){
    if(name==='pajang_signal_cancel')return cancel?.(state);
  }});
  const doc=f.w.document,refresh=()=>doc.dispatchEvent(new f.w.Event('visibilitychange'));
  const dialog=()=>doc.querySelector('dialog');
  const calls=()=>f.calls.filter(c=>c.name==='pajang_signal_cancel').length;
  f.state.people.push({id:'peer',name:'은하',avatarId:9});
  f.state.signals.push({src:'pajang-me',dst:'peer',day:f.state.day,at:111,note:''});
  refresh();
  const sent=()=>[...doc.querySelectorAll('button')].find(el=>el.textContent.trim().startsWith('보낸 신호 1'));
  await wait(sent);sent().click();
  await wait(()=>button(doc,'신호 취소'));
  button(doc,'신호 취소').click();
  await wait(()=>button(dialog(),'신호 취소하기'));
  assert.match(dialog().textContent,/은하님에게 보낸 신호/);
  return {f,doc,dialog,refresh,calls};
}
function connect(state){
  state.signals.push({src:'peer',dst:'pajang-me',day:state.day,at:222,note:''});
}
test('a reciprocal signal replaces cancellation with an explicit chat choice',async t=>{
  const {f,doc,dialog,refresh,calls}=await openCancellation(t);
  connect(f.state);refresh();
  await wait(()=>button(dialog(),'대화 시작하기'));
  assert.ok(!button(dialog(),'신호 취소하기'));
  assert.ok(!doc.querySelector('.chatbox'));
  button(dialog(),'대화 시작하기').click();
  await wait(()=>!dialog()&&doc.querySelector('.chatbox'));
  assert.equal(calls(),0);
});
test('a replaced signal never reuses the old confirmation',async t=>{
  const {f,dialog,refresh,calls}=await openCancellation(t);
  f.state.signals[0].at=333;refresh();
  await wait(()=>dialog()?.textContent.includes('더 이상 취소할 수 없어요'));
  assert.ok(!button(dialog(),'신호 취소하기'));
  assert.ok(!dialog().textContent.includes('은하'));
  button(dialog(),'돌아가기').click();
  await wait(()=>!dialog());
  assert.equal(calls(),0);
});
test('a conflict refreshes once without retrying cancellation or showing raw errors',async t=>{
  const {dialog,calls}=await openCancellation(t,state=>{
    connect(state);return {error:{code:'PT409',message:'internal_detail'}};
  });
  button(dialog(),'신호 취소하기').click();
  await wait(()=>button(dialog(),'대화 시작하기'));
  assert.doesNotMatch(dialog().textContent,/internal_detail|취소하기/);
  assert.equal(calls(),1);
});
test('delayed cancellation accepts one write and allows manual recovery',async t=>{
  let resolve;
  const {dialog,calls}=await openCancellation(t,state=>{
    if(!resolve)return new Promise(done=>{resolve=done;});
    state.signals=[];return {data:clone(state)};
  });
  const confirm=button(dialog(),'신호 취소하기');confirm.click();confirm.click();
  await wait(()=>resolve&&confirm.disabled);
  assert.equal(calls(),1);
  resolve({error:{code:'network',message:'internal_detail'}});
  await wait(()=>dialog()?.querySelector('[role=alert]'));
  assert.match(dialog().textContent,/다시 시도/);
  assert.doesNotMatch(dialog().textContent,/internal_detail/);
  button(dialog(),'신호 취소하기').click();
  await wait(()=>!dialog());
  assert.equal(calls(),2);
});
test('a withdrawn profile clears the name and actions, even after a mutual signal',async t=>{
  const {f,dialog,refresh,calls}=await openCancellation(t);
  connect(f.state);refresh();
  await wait(()=>button(dialog(),'대화 시작하기'));
  f.state.people=[];refresh();
  await wait(()=>dialog()?.textContent.includes('더 이상 취소할 수 없어요'));
  assert.doesNotMatch(dialog().textContent,/은하|신호 취소하기|대화 시작하기/);
  assert.equal(calls(),0);
});
test('a permission failure never leaves a stale retry or exposes the server message',async t=>{
  const {doc,dialog,calls}=await openCancellation(t,()=>({error:{code:'42501',message:'internal_detail'}}));
  button(dialog(),'신호 취소하기').click();
  await wait(()=>dialog()?.textContent.includes('더 이상 취소할 수 없어요'));
  assert.doesNotMatch(dialog().textContent,/은하|신호 취소하기|대화 시작하기/);
  button(dialog(),'돌아가기').click();
  await wait(()=>!dialog());
  assert.doesNotMatch(doc.body.textContent,/internal_detail/);
  assert.equal(calls(),1);
});
