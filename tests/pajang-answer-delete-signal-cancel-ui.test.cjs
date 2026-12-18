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
