const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');

const input=(w,value)=>{
  const field=w.document.querySelector('#today-answer-body');
  Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(field,value);
  field.dispatchEvent(new w.Event('input',{bubbles:true}));
  return field;
};
const button=f=>f.w.document.querySelector('.today-page .balance-actions .primary');
const writes=f=>f.calls.filter(row=>row.name==='pajang_member'&&['answer','edit-answer'].includes(row.args.p_action));
const saved=f=>f.w.document.querySelector('.today-page .balance-myreason')?.textContent??'';

async function setup(t,options={}){
  let mutations=0,loseEdit=Boolean(options.loseEdit);
  const f=await fixture(t,{question:{id:241,kind:'question',q:['오늘 무엇이 기억에 남았나요?'],answers:[]},
    rpc(name,args,state){
      if(name!=='pajang_member')return undefined;
      const data=args.p_data??{},body=(data.body??'').replaceAll('금칙','❤️❤️');
      // Production contract: creation is insert-on-conflict-do-nothing;
      // editing requires the old body and preserves identical retry safety.
      if(args.p_action==='answer'&&!state.me.body){state.me.body=body;mutations++;}
      if(args.p_action==='edit-answer'){
        if(!state.me.body||![data.previousBody,body].includes(state.me.body))
          return {data:null,error:{code:'PT412',message:'기존 답변이 달라졌어요.'}};
        if(state.me.body!==body){state.me.body=body;mutations++;}
        if(loseEdit){loseEdit=false;return {data:null,error:{message:'연결이 끊겼어요.'}};}
      }
      return {data:clone(state),error:null};
    }});
  await wait(()=>f.w.document.querySelector('#today-answer-body'));
  return {...f,mutations:()=>mutations};
}
async function create(f,body){
  input(f.w,body);await wait(()=>!button(f).disabled);button(f).click();
  await wait(()=>saved(f).includes(body)&&!button(f).disabled);
}

test('the inline today editor creates once, then really edits the stored answer using its original body',async t=>{
  const f=await setup(t);await create(f,'처음 남긴 답변');
  input(f.w,'고쳐 쓴 답변');button(f).click();
  await wait(()=>writes(f).length===2&&!button(f).disabled);
  const request=writes(f)[1].args;
  assert.equal(request.p_action,'edit-answer');
  assert.equal(request.p_data.previousBody,'처음 남긴 답변');
  assert.equal(request.p_data.questionId,241);assert.equal(request.p_data.day,f.state.day);assert.equal(request.p_data.slot,f.state.slot);
  assert.equal(f.state.me.body,'고쳐 쓴 답변');assert.match(saved(f),/고쳐 쓴 답변/);
});

test('a background refresh cannot silently rebase and overwrite a draft made against an older answer',async t=>{
  const f=await setup(t);await create(f,'수정 전 기준 답변');
  input(f.w,'이 화면에서 쓰는 수정 초안');
  f.state.me.body='다른 기기에서 먼저 수정';
  f.w.document.dispatchEvent(new f.w.Event('visibilitychange'));
  await wait(()=>saved(f).includes('다른 기기에서 먼저 수정'));
  assert.equal(f.w.document.querySelector('#today-answer-body').value,'이 화면에서 쓰는 수정 초안');
  button(f).click();await wait(()=>writes(f).length===2&&!button(f).disabled);
  assert.equal(writes(f)[1].args.p_data.previousBody,'수정 전 기준 답변');
  assert.equal(f.state.me.body,'다른 기기에서 먼저 수정');
  assert.equal(f.w.document.querySelector('#today-answer-body').value,'이 화면에서 쓰는 수정 초안');
  assert.ok(f.w.document.querySelector('.today-page [role="alert"]'));
});

test('a lost edit response retains its CAS baseline and retry adopts the server-masked body without a second write',async t=>{
  const f=await setup(t,{loseEdit:true});await create(f,'원래 답변');
  input(f.w,'금칙 대신 이 문장');button(f).click();
  await wait(()=>f.w.document.querySelector('.today-page [role="alert"]')&&!button(f).disabled);
  assert.equal(f.w.document.querySelector('#today-answer-body').value,'금칙 대신 이 문장');
  button(f).click();await wait(()=>writes(f).length===3&&!button(f).disabled);
  assert.deepEqual(writes(f).slice(1).map(row=>[row.args.p_action,row.args.p_data.previousBody]),
    [['edit-answer','원래 답변'],['edit-answer','원래 답변']]);
  assert.equal(f.mutations(),2,'one creation and one edit, despite the lost response');
  await wait(()=>f.w.document.querySelector('#today-answer-body').value==='❤️❤️ 대신 이 문장');
  assert.match(saved(f),/❤️❤️ 대신 이 문장/);
});

test('the inline editor accepts 220 Unicode characters and preserves an over-limit composition without truncation',async t=>{
  const f=await setup(t),value='🙂'.repeat(220);
  const field=input(f.w,value);await wait(()=>button(f).disabled===false);
  assert.equal(field.hasAttribute('maxlength'),false,'native UTF-16 maxlength must not halve the allowed emoji count');
  assert.equal(f.w.document.querySelector('.pajang-written .counter').textContent,'220 / 220');
  field.dispatchEvent(new f.w.CompositionEvent('compositionstart',{bubbles:true}));
  input(f.w,value+'가');await wait(()=>button(f).disabled);
  assert.equal(field.value,value+'가');assert.equal(writes(f).length,0);
  field.dispatchEvent(new f.w.CompositionEvent('compositionend',{bubbles:true,data:'가'}));
  input(f.w,value);await wait(()=>!button(f).disabled);button(f).click();
  await wait(()=>writes(f).length===1&&!button(f).disabled);
  assert.equal(f.state.me.body,value);
});
