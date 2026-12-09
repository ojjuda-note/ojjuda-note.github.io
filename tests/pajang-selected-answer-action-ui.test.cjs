const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');
const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
const current={id:40012,kind:'question',q:['새로 열린 오늘 질문'],answers:['현재 질문의 첫 답','현재 질문의 두 번째 답']};
const action=f=>f.w.document.querySelector('.answer-bar .question-answer-action');
const type=(f,field,value)=>{
  Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set.call(field,value);
  field.dispatchEvent(new f.w.Event('input',{bubbles:true}));
};
async function setup(t,questions=[],extra={}){
  const f=await fixture(t,{hash:'#answers',day:'2026-12-10',slot:'am',question:extra.current??current,
    pickDays:questions.map(item=>({day:item.day,kind:item.kind??'question',questionIndex:item.questionIndex??null,
      answers:1,choices:[],questions:[],mine:{answered:false},
      windows:[{slot:item.slot,kind:item.kind??'question',questionIndex:item.questionIndex??null,
        question:item.question,count:1,mine:{answered:false}}]})),
    rpc(name,args,state){
      const overridden=extra.rpc?.(name,args,state);if(overridden!==undefined)return overridden;
      if(name==='pajang_past_questions')return {data:{items:clone(questions),nextCursor:null},error:null};
      if(name==='pajang_my_answers')return {data:clone(extra.answers??[]),error:null};
      if(name==='pajang_pick_day'){
        const selected=questions.filter(item=>item.day===args.p_day&&item.slot===args.p_slot);
        return {data:{day:args.p_day,today:state.day,kind:'question',questionIndex:null,choices:[],questions:[],
          windows:selected.map(item=>({slot:item.slot,kind:item.kind??'question',questionIndex:item.questionIndex??null,
            question:item.question})),total:1,offset:0,next:null,
          items:[{id:'peer-only',name:'다른 회원',region:'서울',interest:'book',own:false,
            sent:false,received:false,at:0,kind:'question',slot:args.p_slot,
            question:selected[0]?.question??current.q[0],body:'다른 회원의 답변은 편집에 쓰이지 않아요.'}]},error:null};
      }
      if(name==='pajang_member'&&['answer','edit-answer'].includes(args.p_action)){
        state.me.body=args.p_data.body;return {data:clone(state),error:null};
      }
      if(name==='pajang_member'&&args.p_action==='edit-history-answer'){
        const row=questions.find(item=>item.day===args.p_data.day&&item.slot===args.p_data.slot
          &&item.question===args.p_data.expectedQuestion);
        if(row)row.body=args.p_data.body;
        return {data:clone(state),error:null};
      }
      if(name==='pajang_answer_past_question_with_location'){
        const row=questions.find(item=>item.day===args.p_day&&item.slot===args.p_slot&&item.question===args.p_question);
        if(row)Object.assign(row,{answered:true,canEdit:true,body:args.p_body});
        return {data:{saved:true,day:args.p_day,slot:args.p_slot},error:null};
      }
    }});
  const db=await f.w.OjjudaGetClient(),rpc=db.rpc.bind(db);
  db.rpc=(...args)=>{const call=rpc(...args);call.setHeader=()=>call;call.abortSignal=()=>call;return call;};
  return f;
}
async function choose(f,question){
  f.picker().click();await wait(()=>f.w.document.querySelector('.answer-picker'));
  const option=[...f.w.document.querySelectorAll('.answer-option')]
    .find(node=>node.dataset.day===question.day&&node.dataset.slot===question.slot
      &&node.querySelector('strong').textContent===question.question);
  assert.ok(option,'the selected question is present');option.click();
  await wait(()=>!f.w.document.querySelector('dialog[open]'));
}

test('the adjacent action writes the exact current replacement and then edits that same answer',async t=>{
  const f=await setup(t,[],{answers:[{day:'2026-12-10',slot:'am',question:'교체되기 전 질문',body:'보관된 답변',superseded:true}]});
  assert.equal(f.picker().nextElementSibling,action(f));
  assert.equal(action(f).textContent,'답변하기');assert.equal(action(f).disabled,false);
  action(f).click();await wait(()=>f.w.document.querySelector('dialog #editor'));
  assert.equal(f.w.document.querySelector('dialog .questionbox').textContent,current.q[0]);
  f.w.document.querySelector('dialog input[type="radio"]').click();
  await wait(()=>!f.w.document.querySelector('dialog form .primary').disabled);
  f.w.document.querySelector('dialog form').requestSubmit();
  await wait(()=>!f.w.document.querySelector('dialog[open]'));
  const posted=f.calls.find(call=>call.name==='pajang_member'&&call.args.p_action==='answer');
  assert.equal(posted.args.p_data.questionId,40012);assert.equal(posted.args.p_data.body,current.answers[0]);
  assert.equal(posted.args.p_data.archive,true);
  await wait(()=>action(f).textContent==='답변 수정하기');await tick();action(f).click();
  await wait(()=>f.w.document.querySelector('dialog #editor'));
  type(f,f.w.document.querySelector('dialog #editor'),'오늘 답변을 고쳐요.');await tick();
  f.w.document.querySelector('dialog form').requestSubmit();
  await wait(()=>f.calls.some(call=>call.name==='pajang_member'&&call.args.p_action==='edit-answer'));
  const edited=f.calls.find(call=>call.name==='pajang_member'&&call.args.p_action==='edit-answer');
  assert.equal(edited.args.p_data.questionId,40012);assert.equal(edited.args.p_data.previousBody,current.answers[0]);
  assert.equal(edited.args.p_data.body,'오늘 답변을 고쳐요.');
  assert.equal(f.calls.some(call=>call.name==='pajang_member'&&call.args.p_action==='edit-history-answer'),false);
});

test('an answered past question edits the owner response even when the feed shows only a peer',async t=>{
  const past={day:'2026-12-08',slot:'am',kind:'question',question:'지난 질문 원문',
    samples:['그날의 첫 답','그날의 두 번째 답'],answered:true,body:'내가 전에 남긴 답변',canEdit:true};
  const original=past.body,f=await setup(t,[past]);await choose(f,past);
  await wait(()=>action(f).textContent==='답변 수정하기'&&!action(f).disabled);
  assert.deepEqual(f.calls.find(call=>call.name==='pajang_past_questions').args.p_cursor,{day:past.day,slot:'pm'});
  action(f).click();await wait(()=>f.w.document.querySelector('.answer-edit-form textarea'));
  const form=f.w.document.querySelector('.answer-edit-form');
  assert.equal(form.querySelector('textarea').value,original);
  assert.equal(form.querySelector('.questionbox').textContent,past.question);
  form.querySelectorAll('[type="radio"]')[1].click();
  await wait(()=>!form.querySelector('[type="submit"]').disabled);form.requestSubmit();
  await wait(()=>f.calls.some(call=>call.name==='pajang_member'&&call.args.p_action==='edit-history-answer'));
  const saved=f.calls.find(call=>call.name==='pajang_member'&&call.args.p_action==='edit-history-answer');
  assert.deepEqual(saved.args.p_data,{day:past.day,slot:past.slot,body:past.samples[1],previousBody:original,
    expectedPerson:'pajang-me',expectedQuestion:past.question});
  await wait(()=>!f.w.document.querySelector('dialog[open]'));
  await wait(()=>action(f).textContent==='답변 수정하기'&&!action(f).disabled);
});

test('an unanswered past selection opens its original samples and becomes editable after saving',async t=>{
  const past={day:'2026-12-07',slot:'pm',kind:'question',question:'아직 답하지 않은 원문',
    samples:['그 질문에 맞는 첫 답','그 질문에 맞는 두 번째 답'],answered:false,body:null,canEdit:false};
  const f=await setup(t,[past]);await choose(f,past);
  await wait(()=>action(f).textContent==='답변하기'&&!action(f).disabled);action(f).click();
  await wait(()=>f.w.document.querySelector('.past-answer-form textarea')?.disabled===false);
  const form=f.w.document.querySelector('.past-answer-form');assert.equal(form.querySelector('.questionbox').textContent,past.question);
  form.querySelector('[type="radio"]').click();await wait(()=>!form.querySelector('[type="submit"]').disabled);
  form.requestSubmit();await wait(()=>f.calls.some(call=>call.name==='pajang_answer_past_question_with_location'));
  assert.deepEqual(f.calls.find(call=>call.name==='pajang_answer_past_question_with_location').args,{
    p_day:past.day,p_slot:past.slot,p_question:past.question,p_body:past.samples[0],p_expected_person:'pajang-me',p_location:null
  });
  await wait(()=>!f.w.document.querySelector('dialog[open]'));
  await wait(()=>action(f).textContent==='답변 수정하기'&&!action(f).disabled);
});

test('a hidden or expired answered item never becomes a new-answer action',async t=>{
  const past={day:'2026-12-06',slot:'am',kind:'question',question:'수정 권한이 없는 답변',
    answered:true,body:null,canEdit:false};
  const f=await setup(t,[past]);await choose(f,past);
  await wait(()=>action(f).textContent==='답변 수정하기');assert.equal(action(f).disabled,true);
  assert.match(action(f).title,/수정할 수 없는/);action(f).click();await tick();
  assert.equal(f.w.document.querySelector('dialog[open]'),null);
  assert.equal(f.calls.some(call=>call.name==='pajang_answer_past_question_with_location'),false);
});

test('a late previous-window lookup cannot change the selected button or open its answer',async t=>{
  const earlier={day:'2026-12-05',slot:'am',kind:'question',question:'늦게 도착하는 질문',answered:false,canEdit:false};
  const selected={day:'2026-12-04',slot:'pm',kind:'question',question:'지금 고른 질문',answered:true,canEdit:true,body:'지금 고른 내 답변'};
  let finish;
  const f=await setup(t,[earlier,selected],{rpc(name,args){
    if(name==='pajang_past_questions'&&args.p_cursor?.day===earlier.day&&args.p_cursor.slot==='pm')
      return new Promise(resolve=>{finish=()=>resolve({data:{items:[clone(earlier)],nextCursor:null},error:null});});
  }});
  await choose(f,earlier);await wait(()=>finish);assert.equal(action(f).disabled,true);
  await choose(f,selected);await wait(()=>action(f).textContent==='답변 수정하기'&&!action(f).disabled);
  finish();await tick();assert.equal(action(f).textContent,'답변 수정하기');
  action(f).click();await wait(()=>f.w.document.querySelector('.answer-edit-form textarea'));
  assert.equal(f.w.document.querySelector('.answer-edit-form textarea').value,selected.body);
  assert.equal(f.w.document.querySelector('.answer-edit-form .questionbox').textContent,selected.question);
});

test('an older mixed window uses only the exact active own answer, excluding its superseded copy',async t=>{
  const past={day:'2026-11-30',slot:'am',kind:'question',question:'같은 회차에 남은 일반 질문'};
  const own={...past,body:'편집 가능한 내 답변',samples:['보기 하나','보기 둘']};
  const f=await setup(t,[past],{answers:[{...own,superseded:true,body:'교체된 보관 답변'},
    {...own,question:'다른 질문',body:'다른 원문의 답변'},own],rpc(name){
    if(name==='pajang_past_questions')return {data:{items:[{...past,kind:'balance',question:'같은 회차 선택 질문',answered:false}],nextCursor:null},error:null};
  }});
  await choose(f,past);await wait(()=>action(f).textContent==='답변 수정하기'&&!action(f).disabled);
  action(f).click();await wait(()=>f.w.document.querySelector('.answer-edit-form textarea'));
  assert.equal(f.w.document.querySelector('.answer-edit-form textarea').value,own.body);
  assert.equal(f.w.document.querySelector('.answer-edit-form .questionbox').textContent,past.question);
});

test('a current choice opens the existing choice editor with the private note intact',async t=>{
  const question={id:900002,kind:'balance',balanceIndex:2,q:['현재 선택 질문'],answers:['먼저 말해요','기다려요']};
  const mine={choice:0,reason:'이전에 적은 속마음'};
  const f=await setup(t,[],{current:question,rpc(name,args,state){
    if(name==='pajang_balance_day'){
      const response=Promise.resolve({data:{day:state.day,slot:state.slot,today:state.day,questionIndex:2,
        question:{index:2,prompt:question.q[0],choices:question.answers},mine:clone(mine),
        total:1,skipped:0,choices:[{index:0,count:1},{index:1,count:0}],same:{count:0,items:[]},other:{count:0,items:[]}},error:null});
      response.setHeader=()=>response;response.abortSignal=()=>response;return response;
    }
    if(name==='pajang_balance_vote_with_location'){
      Object.assign(mine,{choice:args.p_choice,reason:args.p_reason});
      return {data:{day:state.day,slot:state.slot,mine:clone(mine)},error:null};
    }
  }});
  await wait(()=>action(f).textContent==='답변 수정하기'&&!action(f).disabled);action(f).click();
  await wait(()=>f.w.document.querySelector('.past-balance-form textarea')?.disabled===false);
  const form=f.w.document.querySelector('.past-balance-form');
  assert.equal(form.querySelector('textarea').value,mine.reason);
  assert.equal(form.querySelector('.questionbox').textContent,question.q[0]);
  assert.equal(form.querySelectorAll('[type="radio"]')[0].checked,true);
  form.querySelectorAll('[type="radio"]')[1].click();await tick();form.requestSubmit();
  await wait(()=>f.calls.some(call=>call.name==='pajang_balance_vote_with_location'));
  assert.deepEqual(f.calls.find(call=>call.name==='pajang_balance_vote_with_location').args,{
    p_day:'2026-12-10',p_slot:'am',p_choice:1,p_skip:false,p_reason:'이전에 적은 속마음',p_location:null,p_expected_person:'pajang-me'
  });
});
