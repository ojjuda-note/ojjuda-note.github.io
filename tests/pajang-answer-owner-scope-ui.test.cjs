const assert=require('node:assert/strict'),test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');
const type=(f,field,text)=>{
  Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set.call(field,text);
  field.dispatchEvent(new f.w.Event('input',{bubbles:true}));
};
const isWrite=call=>call.name==='pajang_balance_vote_with_location'
  ||call.name==='pajang_answer_past_question_with_location'
  ||call.name==='pajang_member'&&['answer','edit-answer'].includes(call.args.p_action);

for(const mode of ['current answer','current edit','current balance','past answer','past balance'])
test('the visible owner remains required after auth switches before clicking: '+mode,async t=>{
  const balance=mode.includes('balance'),past=mode.startsWith('past');let mutations=0;
  const target={day:'2026-12-08',slot:'am',kind:balance?'balance':'question',question:'선택한 지난 질문',
    choices:['먼저 말해요','기다려요'],samples:['지난 질문에 남길 답'],answered:false,canEdit:false};
  const f=await fixture(t,{day:'2026-12-10',slot:'am',question:{id:40012,kind:balance&&!past?'balance':'question',
    q:['현재 질문'],answers:balance&&!past?['먼저 말해요','기다려요']:[]},rpc(name,args,state){
    if(isWrite({name,args})){
      const expected=name==='pajang_member'?args.p_data.expectedPerson:args.p_expected_person;
      if(expected!=='new-person')return {data:null,error:{code:'42501',message:'회원 정보가 바뀌었어요. 다시 열어 주세요.'}};
      mutations++;return {data:clone(state),error:null};
    }
    if(name==='pajang_past_questions')return {data:{items:[target],nextCursor:null},error:null};
    if(name==='pajang_balance_day')return {data:{day:args.p_day,slot:args.p_slot,today:state.day,questionIndex:2,
      question:{index:2,prompt:past?target.question:'현재 질문',choices:target.choices},mine:{},total:0,skipped:0,
      choices:[{index:0,count:0},{index:1,count:0}],same:{count:0,items:[]},other:{count:0,items:[]}},error:null};
  }});
  if(mode==='current edit'){
    f.state.me.body='원래 회원이 남긴 답변';f.w.document.dispatchEvent(new f.w.Event('visibilitychange'));
    await wait(()=>f.w.document.querySelector('#today-answer-body')?.value==='원래 회원이 남긴 답변');
  }
  const db=await f.w.OjjudaGetClient();
  db.auth.getSession=async()=>({data:{session:{access_token:'new-account-token',user:{id:'new-account',is_anonymous:false}}},error:null});
  if(past){
    f.w.document.querySelector('.past-questions-open').click();
    await wait(()=>f.w.document.querySelector('.past-question-list button'));
    f.w.document.querySelector('.past-question-list button').click();
    const selector=balance?'.past-balance-form':'.past-answer-form';
    await wait(()=>f.w.document.querySelector(selector+' textarea')?.disabled===false);
    const form=f.w.document.querySelector(selector);form.querySelector('input[type="radio"]').click();
    await wait(()=>!form.querySelector('[type="submit"]').disabled);form.requestSubmit();
  }else if(balance){
    await wait(()=>f.w.document.querySelector('.balance-choice'));f.w.document.querySelector('.balance-choice').click();
  }else{
    const field=f.w.document.querySelector('#today-answer-body');type(f,field,'전환 직전 화면에서 누른 답변');
    await wait(()=>!f.w.document.querySelector('.balance-actions .primary').disabled);
    f.w.document.querySelector('.balance-actions .primary').click();
  }
  await wait(()=>f.calls.some(isWrite));
  const writes=f.calls.filter(isWrite);assert.equal(writes.length,1);
  assert.equal(writes[0].name==='pajang_member'?writes[0].args.p_data.expectedPerson:writes[0].args.p_expected_person,'pajang-me');
  assert.equal(mutations,0,'the guarded server contract rejects the old visible owner before mutating the new account');
  assert.equal(f.state.me.id,'pajang-me');
});
