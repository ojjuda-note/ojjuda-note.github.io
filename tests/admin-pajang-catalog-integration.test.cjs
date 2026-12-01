const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const source = fs.readFileSync(path.join(__dirname,'../admin/pajang-question-catalog.mjs'),'utf8');
const clone = value => JSON.parse(JSON.stringify(value));
const question = (overrides={}) => ({id:1,content_kind:'question',kind:'연애',prompt:'일반 질문',samples:['예시 하나','예시 둘','예시 셋'],
  day:null,slot:null,revision:0,editable:true,...overrides});
const balance = (overrides={}) => ({id:900010,content_kind:'balance',balanceIndex:10,kind:'가치관',prompt:'선택 질문',
  samples:['보기 하나','보기 둘','보기 셋','보기 넷'],day:null,slot:null,revision:0,editable:true,...overrides});
const deferred = () => {let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};

async function fixture({items=[question(),balance()],handler=null}={}) {
  const dom = new JSDOM('<!doctype html><div id="host"></div>',{url:'https://fixture.test/admin/?from=pajang',runScripts:'outside-only'});
  const w = dom.window, container=w.document.querySelector('#host'), calls=[], rows=clone(items);
  let current=true;
  w.confirm=()=>true;
  w.eval(source.replace('export function mountQuestionCatalog','function mountQuestionCatalog')+'\nwindow.mountQuestionCatalog=mountQuestionCatalog;');
  const reply = (rpc,args) => {
    if (rpc==='admin_pajang_question_list_filtered') {
      const date=args.p_date || '2026-12-01', balanceSlot=date==='2026-12-02'?'pm':'am';
      const filtered=rows.filter(row=>(args.p_kind==='all'||row.content_kind===args.p_kind)&&(!args.p_search||row.prompt.includes(args.p_search)));
      return {data:{date,total:filtered.length,items:clone(filtered.slice(args.p_offset,args.p_offset+30)),calendar:['am','pm'].map(slot=>{
        const kind=slot===balanceSlot?'balance':'question', item=rows.find(row=>row.content_kind===kind);
        return {slot,kind,prompt:item?.prompt||'',item:item?clone(item):null};
      })}};
    }
    if (rpc==='admin_pajang_balance_question_write') {
      const row=rows.find(item=>item.balanceIndex===args.p_index);
      assert.ok(row);assert.equal(row.revision,args.p_revision);
      Object.assign(row,{prompt:args.p_prompt,samples:clone(args.p_samples),revision:row.revision+1});
      return {data:row.id};
    }
    if (rpc==='admin_pajang_question_write') {
      if (args.p_action==='add') rows.push(question({id:100,kind:'직접 추가',prompt:args.p_prompt,samples:clone(args.p_samples),day:args.p_day,slot:args.p_slot,revision:1}));
      return {data:args.p_id||100};
    }
    throw Error('Unexpected RPC '+rpc);
  };
  const client={rpc(rpc,args){calls.push({rpc,args:clone(args)});return Promise.resolve().then(async()=>{
    const result=handler?await handler(rpc,args):undefined;return result===undefined?reply(rpc,args):result;
  });}};
  const api=w.mountQuestionCatalog({container,client,isCurrent:()=>current});
  const settle=async()=>{for(let n=0;n<4;n++)await new Promise(resolve=>setImmediate(resolve));};
  const select=selector=>container.querySelector(selector);
  const submit=form=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  const change=(field,value)=>{field.value=value;field.dispatchEvent(new w.Event('change',{bubbles:true}));};
  const fill=()=>{
    const fields=select('[data-editor]').elements;
    fields.prompt.value='예약할 일반 질문';
    for(let n=1;n<=3;n++)fields['choice'+n].value='서로 다른 예시 '+n;
    fields.prompt.dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  await settle();
  return {dom,w,container,calls,rows,api,select,submit,change,fill,settle,
    setCurrent:value=>{current=value;},setHandler:value=>{handler=value;},
    close(){api.destroy();dom.window.close();}};
}

test('catalog uses server type filtering, displays both window kinds and disables locked choice editing', async()=>{
  const f=await fixture({items:[question(),balance(),balance({id:900011,balanceIndex:11,editable:false,edit_block_reason:'이미 선택한 회원이 있어요.'})]});
  try {
    assert.deepEqual(f.calls[0],{rpc:'admin_pajang_question_list_filtered',args:{p_search:'',p_offset:0,p_date:null,p_kind:'all'}});
    assert.match(f.select('[data-calendar]').textContent,/오전 · 선택 질문/);
    assert.match(f.select('[data-calendar]').textContent,/오후 · 일반 질문/);
    const choices=f.container.querySelectorAll('[data-list] [data-content-kind="balance"]');
    assert.equal(choices.length,2);
    assert.equal(choices[0].querySelectorAll('button').length,1,'fixed choice questions cannot be deleted');
    assert.equal(choices[1].querySelector('button').disabled,true);
    assert.match(choices[1].textContent,/이미 선택한 회원/);
    const filter=f.select('[data-search]');filter.elements.kind.value='balance';f.submit(filter);await f.settle();
    assert.equal(f.calls.at(-1).args.p_kind,'balance');
    assert.equal(f.select('[data-status]').textContent,'총 2개');
    assert.equal(f.select('[data-list] [data-content-kind="question"]'),null);
  }finally{f.close();}
});

test('choice editing retains all four choices and calls only the dedicated revision checked RPC', async()=>{
  const f=await fixture();
  try {
    f.select('[data-list] [data-content-kind="balance"] button').click();
    const form=f.select('[data-editor]');
    assert.equal(f.select('[data-choice-title]').textContent,'선택지 4개');
    assert.equal(form.elements.choice4.value,'보기 넷');
    assert.equal(f.select('[data-schedule]').hidden,true);
    form.elements.prompt.value='수정한 선택 질문';form.elements.choice4.value='수정한 네 번째 보기';
    f.submit(form);await f.settle();
    const write=f.calls.find(call=>call.rpc==='admin_pajang_balance_question_write');
    assert.deepEqual(write.args,{p_index:10,p_revision:0,p_prompt:'수정한 선택 질문',p_samples:['보기 하나','보기 둘','보기 셋','수정한 네 번째 보기']});
    assert.equal(f.calls.some(call=>call.rpc==='admin_pajang_question_write'),false);
    assert.equal(form.hidden,true);
    assert.match(f.select('[data-status]').textContent,/저장했어요/);
    assert.match(f.select('[data-list]').textContent,/수정한 선택 질문/);
  }finally{f.close();}
});

test('general question reservations wait for the date schedule and reject choice windows before writing', async()=>{
  const pending=deferred();
  const f=await fixture({handler:(rpc,args)=>rpc==='admin_pajang_question_list_filtered'&&args.p_date==='2026-12-02'?pending.promise:undefined});
  try {
    f.select('[data-add]').click();f.fill();
    const form=f.select('[data-editor]'), save=form.querySelector('[type="submit"]');
    f.change(form.elements.slot,'pm');f.change(form.elements.day,'2026-12-02');
    assert.equal(save.disabled,true);f.submit(form);await f.settle();
    assert.equal(f.calls.some(call=>call.rpc==='admin_pajang_question_write'),false);
    pending.resolve({data:{date:'2026-12-02',calendar:[{slot:'am',kind:'question'},{slot:'pm',kind:'balance'}]}});await f.settle();
    assert.equal(form.elements.slot.querySelector('[value="pm"]').disabled,true);
    assert.equal(save.disabled,true);assert.match(f.select('[data-schedule-status]').textContent,/예약할 수 없어요/);
    f.submit(form);await f.settle();assert.equal(f.calls.some(call=>call.rpc==='admin_pajang_question_write'),false);
    f.change(form.elements.slot,'am');assert.equal(save.disabled,false);
    f.setHandler(null);f.submit(form);await f.settle();
    const write=f.calls.find(call=>call.rpc==='admin_pajang_question_write');
    assert.equal(write.args.p_day,'2026-12-02');assert.equal(write.args.p_slot,'am');
    assert.equal(write.args.p_samples.length,3);assert.equal(write.args.p_action,'add');
  }finally{f.close();}
});

test('schedule failures retry and late date results cannot overwrite the newer selection', async()=>{
  const late=deferred();
  let failed=true;
  const f=await fixture({handler:(rpc,args)=>{
    if(rpc!=='admin_pajang_question_list_filtered')return;
    if(args.p_date==='2026-12-02')return late.promise;
    if(args.p_date==='2026-12-03'&&failed)return {error:{code:'XX000'}};
  }});
  try {
    f.select('[data-add]').click();f.fill();
    const form=f.select('[data-editor]');
    f.change(form.elements.day,'2026-12-02');await f.settle();
    f.change(form.elements.day,'2026-12-03');await f.settle();
    assert.equal(f.select('[data-schedule-retry]').hidden,false);
    assert.equal(form.querySelector('[type="submit"]').disabled,true);
    failed=false;f.select('[data-schedule-retry]').click();await f.settle();
    f.change(form.elements.slot,'pm');
    assert.equal(form.querySelector('[type="submit"]').disabled,false);
    late.resolve({data:{date:'2026-12-02',calendar:[{slot:'am',kind:'question'},{slot:'pm',kind:'balance'}]}});await f.settle();
    assert.equal(form.elements.day.value,'2026-12-03');
    assert.equal(form.elements.slot.querySelector('[value="pm"]').disabled,false);
    assert.equal(form.querySelector('[type="submit"]').disabled,false);
  }finally{f.close();}
});

test('choice conflicts retain the draft and stale administrator writes cannot repaint after an account change', async()=>{
  const f=await fixture({handler:rpc=>rpc==='admin_pajang_balance_question_write'?{error:{code:'PT409',message:'이미 선택한 회원이 있어요.'}}:undefined});
  try {
    f.select('[data-list] [data-content-kind="balance"] button').click();
    const form=f.select('[data-editor]');form.elements.prompt.value='보존할 초안';
    form.elements.prompt.dispatchEvent(new f.w.Event('input',{bubbles:true}));
    f.submit(form);await f.settle();
    assert.equal(form.hidden,false);assert.equal(form.elements.prompt.value,'보존할 초안');
    assert.match(f.select('[data-error]').textContent,/이미 선택한 회원/);assert.equal(f.api.hasDraft(),true);
    const pending=deferred();f.setHandler(rpc=>rpc==='admin_pajang_balance_question_write'?pending.promise:undefined);
    f.submit(form);await f.settle();const before=f.calls.length;
    f.setCurrent(false);f.api.destroy();pending.resolve({data:900010});await f.settle();
    assert.equal(f.calls.length,before);assert.equal(f.container.childElementCount,0);
  }finally{f.close();}
});

test('question prompts and lock explanations remain text, and ordinary edits keep three samples', async()=>{
  const payload='<img src=x onerror="window.executed=true">';
  const f=await fixture({items:[question({prompt:payload}),balance({editable:false,edit_block_reason:payload})]});
  try {
    assert.ok(f.select('[data-list]').textContent.includes(payload));
    assert.equal(f.container.querySelector('img,script,iframe'),null);
    f.select('[data-list] [data-content-kind="question"] button').click();
    const form=f.select('[data-editor]');
    assert.equal(f.select('[data-choice-title]').textContent,'답변 예시 3개');
    assert.equal(form.elements.choice4.disabled,true);assert.equal(form.elements.choice4.required,false);
    assert.equal(f.select('[data-choice="4"]').hidden,true);
    f.submit(form);await f.settle();
    const write=f.calls.find(call=>call.rpc==='admin_pajang_question_write');
    assert.equal(write.args.p_action,'edit');assert.equal(write.args.p_samples.length,3);
    assert.equal(write.args.p_prompt,payload);assert.equal(write.args.p_day,null);
    assert.equal(f.w.executed,undefined);
  }finally{f.close();}
});
