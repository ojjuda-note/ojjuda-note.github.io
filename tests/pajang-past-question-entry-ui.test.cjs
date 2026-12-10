const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');

test('the first Today shortcut opens an unanswered past question and saves against its original prompt',async t=>{
  const past={day:'2026-12-08',slot:'am',kind:'question',question:'계획이 갑자기 달라지면 어떻게 하나요?',
    samples:['잠깐 생각하고 새 계획을 세워요.','바뀐 상황에 맞춰 움직여요.'],answered:false,canEdit:false};
  const f=await fixture(t,{day:'2026-12-10',slot:'am',question:{id:40012,kind:'question',
    q:['오늘의 긴 질문을 읽거나 답을 쓰기 전에도 지난 질문으로 바로 갈 수 있나요?'],answers:['첫 번째 답','두 번째 답','세 번째 답']},
    rpc(name,args){
      if(name==='pajang_past_questions')return {data:{items:[clone(past)],nextCursor:null},error:null};
      if(name==='pajang_answer_past_question_with_location')return {data:{saved:true,day:past.day,slot:past.slot},error:null};
    }});
  const db=await f.w.OjjudaGetClient(),rpc=db.rpc.bind(db);
  db.rpc=(...args)=>{const call=rpc(...args);call.setHeader=()=>call;call.abortSignal=()=>call;return call;};
  const hero=f.w.document.querySelector('.balance-hero'),menu=hero.querySelector('.today-actions');
  assert.equal(hero.firstElementChild,menu,'the shortcut is before the entire current question and answer form');
  assert.equal(menu.classList.contains('is-top'),true);
  const buttons=[...menu.querySelectorAll('button')];assert.equal(buttons.length,3,'reuse the existing three shortcuts');
  assert.equal(buttons[0].textContent,'지난 질문 답변');assert.equal(buttons[0].disabled,false);
  buttons[0].click();await wait(()=>f.w.document.querySelector('.past-question-list button'));
  f.w.document.querySelector('.past-question-list button').click();
  await wait(()=>f.w.document.querySelector('.past-answer-form textarea')?.disabled===false);
  const form=f.w.document.querySelector('.past-answer-form');
  assert.equal(form.querySelector('.questionbox').textContent,past.question);
  form.querySelector('input[type="radio"]').click();await wait(()=>!form.querySelector('[type="submit"]').disabled);
  form.requestSubmit();await wait(()=>f.calls.some(call=>call.name==='pajang_answer_past_question_with_location'));
  assert.deepEqual(f.calls.find(call=>call.name==='pajang_answer_past_question_with_location').args,{
    p_day:past.day,p_slot:past.slot,p_question:past.question,p_body:past.samples[0],p_expected_person:f.state.me.id,p_location:null
  });
  assert.equal(f.calls.some(call=>call.name==='pajang_member'&&call.args.p_action==='answer'),false);
  await wait(()=>!f.w.document.querySelector('.past-answer-form'));
  assert.equal(f.w.document.querySelector('.balance-hero').firstElementChild.classList.contains('today-actions'),true);
});
