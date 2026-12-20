const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');
const socialQuestions=require('../features/pajang/content/personality-social.json');
const lateCall=socialQuestions.find(question=>question.id===20184);
const lateCallQuestion={id:lateCall.id,kind:'question',q:[lateCall.prompt],answers:lateCall.samples};

const input=(w,value)=>{
  const field=w.document.querySelector('#today-answer-body');
  Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(field,value);
  field.dispatchEvent(new w.Event('input',{bubbles:true}));
  return field;
};
const button=f=>f.w.document.querySelector('.today-page .balance-actions .primary');
const writes=f=>f.calls.filter(row=>row.name==='pajang_member'&&['answer','edit-answer'].includes(row.args.p_action));
const field=f=>f.w.document.querySelector('#today-answer-body');
const sampleInputs=f=>[...f.w.document.querySelectorAll('input[name="today-sample"]')].filter(node=>node.value!=='custom');
const selectedValue=f=>field(f)?.value??f.w.document.querySelector('input[name="today-sample"]:checked')?.value;
const acknowledged=(f,body)=>f.state.me.body===body&&selectedValue(f)===body&&!button(f)&&
  f.w.document.querySelector('.pj-answer-status')?.textContent.includes('저장됨');
async function submit(f){await wait(()=>button(f)&&!button(f).disabled);button(f).click();}
async function chooseSample(f,index){
  const sample=sampleInputs(f)[index];assert.ok(sample,'sample '+index+' is available');sample.click();
  await wait(()=>sample.checked&&!field(f));return sample;
}
async function writeOwn(f){
  const custom=f.w.document.querySelector('input[name="today-sample"][value="custom"]');
  assert.ok(custom,'a direct-write alternative is available');custom.click();
  await wait(()=>custom.checked&&field(f));return field(f);
}
async function refresh(f){
  const reads=()=>f.calls.filter(row=>row.name==='pajang_member'&&row.args.p_action==='state').length;
  const before=reads();f.w.document.dispatchEvent(new f.w.Event('visibilitychange'));
  await wait(()=>reads()>before);
  await new Promise(resolve=>f.w.requestAnimationFrame(()=>f.w.requestAnimationFrame(resolve)));
}

async function setup(t,options={}){
  let mutations=0,loseEdit=Boolean(options.loseEdit),failCreate=Boolean(options.failCreate);
  const f=await fixture(t,{question:options.question??{id:241,kind:'question',q:['오늘 무엇이 기억에 남았나요?'],answers:[]},
    rpc(name,args,state){
      if(name!=='pajang_member')return undefined;
      const data=args.p_data??{},body=(data.body??'').replaceAll('금칙','❤️❤️');
      // Production contract: creation is insert-on-conflict-do-nothing;
      // editing requires the old body and preserves identical retry safety.
      if(args.p_action==='answer'&&failCreate){
        failCreate=false;
        return {data:null,error:{message:'internal_failure_marker'}};
      }
      if(args.p_action==='answer'&&!state.me.body){state.me.body=body;mutations++;}
      if(args.p_action==='edit-answer'){
        if(!state.me.body||![data.previousBody,body].includes(state.me.body))
          return {data:null,error:{code:'PT412',message:'기존 답변이 달라졌어요.'}};
        if(state.me.body!==body){state.me.body=body;mutations++;}
        if(loseEdit){loseEdit=false;return {data:null,error:{message:'연결이 끊겼어요.'}};}
      }
      return {data:clone(state),error:null};
    }});
  await wait(()=>button(f));
  if(options.saved!==undefined){f.state.me.body=options.saved;await refresh(f);}
  return {...f,mutations:()=>mutations};
}
async function create(f,body){
  input(f.w,body);await submit(f);
  await wait(()=>acknowledged(f,body));
}

test('the inline today editor creates once, then really edits the stored answer using its original body',async t=>{
  const f=await setup(t);await create(f,'처음 남긴 답변');
  input(f.w,'고쳐 쓴 답변');await submit(f);
  await wait(()=>writes(f).length===2&&acknowledged(f,'고쳐 쓴 답변')).catch(error=>{
    throw new Error('edited answer state: '+JSON.stringify({stored:f.state.me.body,displayed:selectedValue(f),
      disabled:button(f)?.disabled,status:f.w.document.querySelector('.pj-answer-status')?.textContent,
      writes:writes(f).map(row=>row.args)}),{cause:error});
  });
  const request=writes(f)[1].args;
  assert.equal(request.p_action,'edit-answer');
  assert.equal(request.p_data.previousBody,'처음 남긴 답변');
  assert.equal(request.p_data.questionId,241);assert.equal(request.p_data.day,f.state.day);assert.equal(request.p_data.slot,f.state.slot);
  assert.equal(f.state.me.body,'고쳐 쓴 답변');assert.equal(selectedValue(f),'고쳐 쓴 답변');
});

test('failed first save keeps the sample and policy, and rapid retry creates just one answer',async t=>{
  const f=await setup(t,{question:lateCallQuestion,failCreate:true}),sample=await chooseSample(f,1);
  await submit(f);
  await wait(()=>button(f)?.textContent.includes('다시 시도'));
  const notice=f.w.document.getElementById(button(f).getAttribute('aria-describedby'));
  assert.equal(notice.getAttribute('role'),'alert');
  assert.match(notice.textContent,/저장 여부/);
  assert.doesNotMatch(f.w.document.body.textContent,/internal_failure_marker/);
  assert.equal(selectedValue(f),sample.value);
  assert.equal(writes(f).length,1);
  const retry=button(f);retry.click();retry.click();
  await wait(()=>acknowledged(f,sample.value));
  assert.equal(f.mutations(),1);assert.equal(writes(f).length,2);
  for(const {args:{p_data:data}} of writes(f)){
    assert.equal(data.body,sample.value);assert.equal(data.archive,true);
    assert.equal(data.publicationPolicy,'year-v1');assert.equal(data.answerLocation,null);
  }
  assert.equal(f.w.document.getElementById('today-answer-error'),null);
});

test('changing a failed draft clears retry feedback without sending or deleting the new text',async t=>{
  const f=await setup(t,{failCreate:true});input(f.w,'처음 작성한 답변');await submit(f);
  await wait(()=>button(f)?.textContent.includes('다시 시도'));
  input(f.w,'다시 작성한 답변');
  await wait(()=>button(f)?.textContent.includes('답변 저장'));
  assert.equal(f.w.document.getElementById('today-answer-error'),null);
  assert.equal(field(f).value,'다시 작성한 답변');assert.equal(writes(f).length,1);
});

test('a background refresh cannot silently rebase and overwrite a draft made against an older answer',async t=>{
  const f=await setup(t);await create(f,'수정 전 기준 답변');
  input(f.w,'이 화면에서 쓰는 수정 초안');
  f.state.me.body='다른 기기에서 먼저 수정';
  await refresh(f);
  assert.equal(f.w.document.querySelector('#today-answer-body').value,'이 화면에서 쓰는 수정 초안');
  await submit(f);await wait(()=>writes(f).length===2&&!button(f).disabled);
  assert.equal(writes(f)[1].args.p_data.previousBody,'수정 전 기준 답변');
  assert.equal(f.state.me.body,'다른 기기에서 먼저 수정');
  assert.equal(f.w.document.querySelector('#today-answer-body').value,'이 화면에서 쓰는 수정 초안');
  assert.match(f.w.document.querySelector('.today-page [role="alert"]').textContent,/저장된 답변이 바뀌었어요/);
  assert.doesNotMatch(button(f).textContent,/다시 시도/);
});

test('a lost edit response retains its CAS baseline and retry adopts the server-masked body without a second write',async t=>{
  const f=await setup(t,{loseEdit:true});await create(f,'원래 답변');
  input(f.w,'금칙 대신 이 문장');await submit(f);
  await wait(()=>f.w.document.querySelector('.today-page [role="alert"]')&&!button(f).disabled);
  assert.match(button(f).textContent,/다시 시도/);
  assert.equal(f.w.document.querySelector('#today-answer-body').value,'금칙 대신 이 문장');
  await submit(f);await wait(()=>writes(f).length===3&&acknowledged(f,'❤️❤️ 대신 이 문장'));
  assert.deepEqual(writes(f).slice(1).map(row=>[row.args.p_action,row.args.p_data.previousBody]),
    [['edit-answer','원래 답변'],['edit-answer','원래 답변']]);
  assert.equal(f.mutations(),2,'one creation and one edit, despite the lost response');
  await wait(()=>f.w.document.querySelector('#today-answer-body').value==='❤️❤️ 대신 이 문장');
  assert.equal(selectedValue(f),'❤️❤️ 대신 이 문장');
});

test('the inline editor accepts 220 Unicode characters and preserves an over-limit composition without truncation',async t=>{
  const f=await setup(t),value='🙂'.repeat(220);
  const field=input(f.w,value);await wait(()=>button(f).disabled===false);
  assert.equal(field.hasAttribute('maxlength'),false,'native UTF-16 maxlength must not halve the allowed emoji count');
  assert.equal(f.w.document.querySelector('.pajang-written .counter').textContent,'220 / 220');
  field.dispatchEvent(new f.w.CompositionEvent('compositionstart',{bubbles:true}));
  input(f.w,value+'가');await wait(()=>button(f).disabled);
  assert.equal(field.value,value+'가');assert.equal(writes(f).length,0);
  assert.match(f.w.document.getElementById(field.getAttribute('aria-describedby')).textContent,/1자 줄여 주세요/);
  field.dispatchEvent(new f.w.CompositionEvent('compositionend',{bubbles:true,data:'가'}));
  input(f.w,value);await submit(f);
  await wait(()=>writes(f).length===1&&acknowledged(f,value));
  assert.equal(f.state.me.body,value);
});

test('the reported late-night-call question shows one relevant scene and saves an exact sample without a duplicate textarea',async t=>{
  const f=await setup(t,{question:lateCallQuestion});
  const hero=f.w.document.querySelector('.balance-hero');
  assert.equal(hero.querySelector('h1').textContent,'급한 일이 아닌데 늦은 밤 전화가 오면 어떻게 하나요?');
  assert.equal(hero.querySelectorAll('.pajang-option img').length,0,'answer rows never infer unrelated pictures from individual words');
  assert.deepEqual([...hero.querySelectorAll('img')].map(image=>new URL(image.src).pathname),
    ['/features/pajang/assets/visuals/night-call.webp'],'the whole question has one reviewed scene');
  assert.deepEqual(sampleInputs(f).map(sample=>sample.value),lateCall.samples,'all published sample wording remains intact');
  assert.equal(field(f),null);
  await chooseSample(f,1);
  assert.equal(field(f),null,'selecting a sample does not copy it into another input');
  await submit(f);await wait(()=>acknowledged(f,lateCall.samples[1]));
  assert.equal(writes(f).length,1);
  assert.equal(writes(f)[0].args.p_action,'answer');
  assert.equal(writes(f)[0].args.p_data.body,lateCall.samples[1]);
  assert.equal(f.w.document.querySelector('.balance-myreason'),null,'saved sample text is not repeated below the choices');
});

test('an unreviewed question stays textual instead of receiving an unrelated fallback image',async t=>{
  const f=await setup(t,{question:{id:99001,kind:'question',q:['답을 정하기 전에 어떤 기준을 생각하나요?'],
    answers:['상황을 살펴보고 결정해요.','제 기준을 먼저 생각해요.']}});
  assert.equal(f.w.document.querySelectorAll('.balance-hero img').length,0);
  assert.equal(sampleInputs(f).length,2);
  assert.equal(field(f),null);
});

test('a clean saved sample follows a newer server answer without creating a custom draft',async t=>{
  const f=await setup(t,{question:lateCallQuestion});
  await chooseSample(f,0);await submit(f);await wait(()=>acknowledged(f,lateCall.samples[0]));
  f.state.me.body=lateCall.samples[2];await refresh(f);
  await wait(()=>acknowledged(f,lateCall.samples[2]));
  assert.equal(field(f),null);assert.equal(writes(f).length,1,'a refresh does not create another save');
});

test('a custom draft and its original overwrite token survive sample switches and a background refresh',async t=>{
  const f=await setup(t,{question:lateCallQuestion,saved:'저장해 둔 내 방식'});
  await wait(()=>acknowledged(f,'저장해 둔 내 방식'));
  input(f.w,'직접 쓰던 문장을 끝까지 이어 가요.');
  await wait(()=>!button(f).disabled);
  await chooseSample(f,0);
  assert.equal(writes(f).length,0,'switching modes is not a save');
  f.state.me.body='다른 기기에서 먼저 바꾼 답변';
  await refresh(f);
  assert.equal(sampleInputs(f)[0].checked,true,'a refresh leaves the selected sample intact');
  await writeOwn(f);
  assert.equal(field(f).value,'직접 쓰던 문장을 끝까지 이어 가요.');
  await chooseSample(f,2);await writeOwn(f);
  assert.equal(field(f).value,'직접 쓰던 문장을 끝까지 이어 가요.','repeated toggles retain the independent custom draft');
  await submit(f);await wait(()=>f.w.document.querySelector('.today-page [role="alert"]')&&!button(f).disabled);
  assert.equal(writes(f)[0].args.p_action,'edit-answer');
  assert.equal(writes(f)[0].args.p_data.previousBody,'저장해 둔 내 방식');
  assert.equal(f.state.me.body,'다른 기기에서 먼저 바꾼 답변');
  assert.equal(field(f).value,'직접 쓰던 문장을 끝까지 이어 가요.');
});

test('a saved sample can be changed to another full sample and then to an independent custom answer',async t=>{
  const f=await setup(t,{question:lateCallQuestion,saved:lateCall.samples[0]});
  await wait(()=>acknowledged(f,lateCall.samples[0]));
  assert.equal(field(f),null);
  await chooseSample(f,2);await submit(f);
  await wait(()=>acknowledged(f,lateCall.samples[2]));
  assert.equal(writes(f)[0].args.p_data.previousBody,lateCall.samples[0]);
  assert.equal(writes(f)[0].args.p_data.body,lateCall.samples[2]);
  const custom=await writeOwn(f);
  assert.equal(field(f).value,'','a sample is not automatically copied into the custom input');
  assert.ok(f.w.document.querySelector('.pj-answer-flow').firstElementChild.matches('fieldset'),'a new custom draft keeps the samples first');
  input(f.w,'급한 연락인지 먼저 문자로 확인해요.');await submit(f);
  await wait(()=>acknowledged(f,'급한 연락인지 먼저 문자로 확인해요.'));
  assert.equal(field(f),custom,'saving and moving the editor keeps the same textarea node');
  assert.ok(f.w.document.querySelector('.pj-has-written-answer').lastElementChild.contains(custom),'the saved written answer stays below the choices and its heading');
  assert.equal(f.w.document.querySelector('.pj-answer-alternatives').textContent,'다른 답 고르기');
  assert.equal(writes(f)[1].args.p_action,'edit-answer');
  assert.equal(writes(f)[1].args.p_data.previousBody,lateCall.samples[2]);
  assert.equal(writes(f)[1].args.p_data.body,'급한 연락인지 먼저 문자로 확인해요.');
});

test('a selected sample cannot overwrite a newer remote answer after a background refresh',async t=>{
  const f=await setup(t,{question:lateCallQuestion,saved:lateCall.samples[0]});
  await wait(()=>acknowledged(f,lateCall.samples[0]));
  await chooseSample(f,1);
  f.state.me.body='먼저 저장된 다른 답변';await refresh(f);
  assert.equal(sampleInputs(f)[1].checked,true);assert.equal(field(f),null);
  await submit(f);await wait(()=>f.w.document.querySelector('.today-page [role="alert"]')&&!button(f).disabled);
  assert.equal(writes(f)[0].args.p_data.previousBody,lateCall.samples[0]);
  assert.equal(writes(f)[0].args.p_data.body,lateCall.samples[1]);
  assert.equal(f.state.me.body,'먼저 저장된 다른 답변');
  assert.equal(sampleInputs(f)[1].checked,true);
});
