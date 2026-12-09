const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');
const turn=()=>new Promise(resolve=>setTimeout(resolve,20));
const type=(w,field,text)=>{
  Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(field,text);
  field.dispatchEvent(new w.Event('input',{bubbles:true}));
};
async function setup(t,{answered=false,save}={}){
  const past={day:'2026-11-29',slot:'am',kind:'balance',question:'지난 선택 질문',choices:['먼저 말해요','기다려요'],
    answered,canEdit:false,myChoice:answered?1:null};
  const reason='전에 남긴 속마음 ❤️❤️';
  const f=await fixture(t,{rpc(name,args,state){
    if(name==='pajang_past_questions')return {data:{items:[clone(past)],nextCursor:null},error:null};
    if(name==='pajang_balance_day')return {data:{day:args.p_day,slot:args.p_slot,today:state.day,questionIndex:2,
      mine:args.p_day===past.day?(past.answered?{choice:past.myChoice,reason}:{}):{choice:0,reason},
      total:1,skipped:0,choices:[{index:0,count:1},{index:1,count:0}],same:{count:0,items:[]},other:{count:0,items:[]},remaining:2},error:null};
    if(name==='pajang_balance_vote_with_location'){
      if(save)return save(args,state);
      past.answered=true;past.myChoice=args.p_choice;
      return {data:{day:args.p_day,slot:args.p_slot,mine:{choice:args.p_choice,reason:args.p_reason}},error:null};
    }
  }});
  const db=await f.w.OjjudaGetClient(),rpc=db.rpc.bind(db);
  db.rpc=(...args)=>{const call=rpc(...args);call.setHeader=()=>call;call.abortSignal=()=>call;return call;};
  return {...f,past,reason,
    votes:()=>f.calls.filter(row=>row.name==='pajang_balance_vote_with_location'),
    async openPast(){
      [...f.w.document.querySelectorAll('.today-actions button')].find(node=>node.textContent.includes('지난 질문')).click();
      await wait(()=>f.w.document.querySelector('.past-question-list button'));
      f.w.document.querySelector('.past-question-list button').click();
      await wait(()=>f.w.document.querySelector('.past-balance-form'));
      await wait(()=>!f.w.document.querySelector('.past-balance-form').textContent.includes('계정을 확인하고 있어요'));
      return f.w.document.querySelector('.past-balance-form');
    }};
}

test('an answered past choice reopens with its existing choice and note and returns to the list after saving',async t=>{
  const f=await setup(t,{answered:true}),form=await f.openPast();
  assert.equal(form.querySelectorAll('[type="radio"]')[1].checked,true);
  assert.equal(form.querySelector('textarea').value,f.reason,'changing a choice must not erase its existing note');
  form.querySelectorAll('[type="radio"]')[0].click();
  await wait(()=>!form.querySelector('[type="submit"]').disabled);
  form.requestSubmit();await wait(()=>f.votes().length===1);
  assert.equal(f.votes()[0].args.p_reason,f.reason);assert.equal(f.votes()[0].args.p_choice,0);
  await wait(()=>!f.w.document.querySelector('.past-balance-form')&&f.w.document.querySelector('.past-questions'),
    'the real parent history must close the edit after the busy lock is released');
});

test('a new past choice releases the parent lock before its saved callback closes the edit',async t=>{
  const f=await setup(t),form=await f.openPast();
  form.querySelector('[type="radio"]').click();
  await wait(()=>!form.querySelector('[type="submit"]').disabled);
  form.requestSubmit();await wait(()=>f.votes().length===1);
  await wait(()=>!f.w.document.querySelector('.past-balance-form')&&f.w.document.querySelector('.past-questions'));
});

test('current and past choice notes preserve Unicode and masks up to 200 logical characters',async t=>{
  const f=await setup(t);await wait(()=>f.w.document.querySelector('#balance-reason'));
  const current=f.w.document.querySelector('#balance-reason'),text='🙂'.repeat(199)+'❤️❤️';
  assert.equal(current.hasAttribute('maxlength'),false);
  type(f.w,current,text+'가');await wait(()=>current.form.querySelector('button[type="submit"]').disabled);
  current.form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));await turn();assert.equal(f.votes().length,0);
  type(f.w,current,text);await wait(()=>!current.form.querySelector('button[type="submit"]').disabled);
  current.form.requestSubmit();await wait(()=>f.votes().length===1);
  assert.equal(f.votes()[0].args.p_reason,text);
  const form=await f.openPast(),field=form.querySelector('textarea');
  assert.equal(field.hasAttribute('maxlength'),false);
  form.querySelector('[type="radio"]').click();type(f.w,field,text+'가');
  await wait(()=>form.querySelector('[type="submit"]').disabled);
  form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));await turn();assert.equal(f.votes().length,1);
  assert.equal(field.value,text+'가');
  type(f.w,field,text);await wait(()=>!form.querySelector('[type="submit"]').disabled);form.requestSubmit();
  await wait(()=>f.votes().length===2);assert.equal(f.votes()[1].args.p_reason,text);
});

test('a failed past-choice save keeps the draft and a retry cannot send duplicate pending requests',async t=>{
  let resolve,attempt=0;
  const f=await setup(t,{save:args=>++attempt===1?new Promise(done=>{resolve=done;}):
    {data:{day:args.p_day,slot:args.p_slot,mine:{choice:args.p_choice,reason:args.p_reason}},error:null}});
  const form=await f.openPast();form.querySelector('[type="radio"]').click();type(f.w,form.querySelector('textarea'),'실패해도 남길 초안');
  await wait(()=>!form.querySelector('[type="submit"]').disabled);
  form.requestSubmit();form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));
  await wait(()=>f.votes().length===1);assert.equal(form.querySelector('textarea').disabled,true);
  resolve({data:null,error:{message:'연결 실패'}});await wait(()=>form.querySelector('[role="alert"]'));
  assert.equal(form.querySelector('textarea').value,'실패해도 남길 초안');assert.equal(f.votes().length,1);
  form.requestSubmit();await wait(()=>f.votes().length===2);
  await wait(()=>!f.w.document.querySelector('.past-balance-form'));
});

test('an unmounted past-choice request cannot invoke the former parent saved callback or trigger a refresh',async t=>{
  let resolve;
  const f=await setup(t,{save:()=>new Promise(done=>{resolve=done;})}),form=await f.openPast();
  form.querySelector('[type="radio"]').click();await wait(()=>!form.querySelector('[type="submit"]').disabled);
  form.requestSubmit();await wait(()=>f.votes().length===1);
  f.w.unmountStationApp();const before=f.calls.length;
  resolve({data:{mine:{choice:0}},error:null});await turn();await turn();
  assert.equal(f.calls.length,before,'late success must not refresh a closed station');
});
