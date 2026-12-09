const assert=require('node:assert/strict');
const test=require('node:test');
const {wait,fixture}=require('./pajang-today-fixture.cjs');

const dateRows=(days,omit=[])=>{
  const rows=[];
  for(let index=0;index<days;index++){
    const day=new Date(Date.parse('2026-11-30T00:00:00Z')-index*86400000).toISOString().slice(0,10);
    if(omit.includes(day))continue;
    rows.push({day,kind:'balance',questionIndex:1,answers:1,choices:[],questions:[],
      windows:[{slot:'pm',kind:'balance',questionIndex:1,question:'그날의 질문 '+day,count:1,mine:{choice:0}}],
      mine:{choice:0}});
  }
  return rows;
};
const pickDate=(f,day)=>{
  const input=f.w.document.querySelector('input[aria-label="질문 날짜 선택"]');
  Object.getOwnPropertyDescriptor(f.w.HTMLInputElement.prototype,'value').set.call(input,day);
  input.dispatchEvent(new f.w.Event('input',{bubbles:true}));
};
const chooseOption=async(f,selector)=>{
  await wait(()=>f.w.document.querySelector(selector));
  f.w.document.querySelector(selector).click();
  await wait(()=>!f.w.document.querySelector('dialog[open]'));
};

for(const slot of ['pm','am'])test(`the ${slot} open-question card sends a signal about that answer`,async t=>{
  const day='2026-12-02';
  const f=await fixture(t,{hash:'#answers',day,question:{id:7,kind:slot==='pm'?'question':'balance',q:['지금 열린 질문'],answers:[]},
    dayWindows:{[day]:{kind:'question',windows:[{slot,kind:'question',question:'답변을 남긴 질문',questionIndex:null}],
      items:[{id:'peer-question',name:'테스트 회원',region:'서울',interest:'book',own:false,kind:'question',
        sent:false,received:false,slot,body:'일반 질문에 쓴 답변',question:'답변을 남긴 질문',at:1}]}}});
  if(slot==='am'){
    // The morning window is read behind the afternoon one, through the picker.
    await wait(()=>f.picker());
    f.picker().click();
    await chooseOption(f,'[data-day="'+day+'"][data-slot="am"]');
  }
  const panel=f.w.document.querySelector('#harmony-panel-answers');
  await wait(()=>panel.querySelector('.sendlink'));
  panel.querySelector('.sendlink').click();
  await wait(()=>f.w.document.querySelector('dialog form'));
  f.w.document.querySelector('dialog form').dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));
  await wait(()=>f.calls.some(call=>call.name==='pajang_member'&&call.args.p_action==='signal'));
  const sent=f.calls.find(call=>call.name==='pajang_member'&&call.args.p_action==='signal');
  assert.equal(sent.args.p_data.peer,'peer-question');
  assert.equal(sent.args.p_data.answerDay,day);
  assert.equal(sent.args.p_data.answerSlot,slot);
  assert.equal(f.calls.some(call=>call.name==='pajang_balance_signal'),false,
    'open-question signals never require a balance vote');
});

test('harmony sub-tabs move by keyboard and each controls a panel',async t=>{
  const f=await fixture(t,{hash:'#harmony'});
  await wait(()=>f.tabs().length===2);
  const press=(node,key)=>node.dispatchEvent(new f.w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  const first=f.tabs()[0];first.focus();
  press(first,'End');
  await wait(()=>f.tabs()[1].getAttribute('aria-selected')==='true');
  assert.equal(f.w.document.activeElement,f.tabs()[1]);
  for(const tab of f.tabs())assert.ok(f.w.document.getElementById(tab.getAttribute('aria-controls')));
  press(f.tabs()[1],'ArrowRight');
  await wait(()=>first.getAttribute('aria-selected')==='true','the two tabs wrap around');
  assert.equal(f.w.document.activeElement,first);
  press(first,'Home');
  await wait(()=>first.getAttribute('aria-selected')==='true');
});

test('choosing an older date loads the needed date list and only opens that day',async t=>{
  const f=await fixture(t,{hash:'#answers',pickDays:dateRows(14)});
  await wait(()=>f.w.document.querySelector('.answer-board'));
  f.picker().click();
  await wait(()=>f.w.document.querySelector('.answer-date'));
  const input=f.w.document.querySelector('input[aria-label="질문 날짜 선택"]');
  assert.equal(input.min,'2026-11-17');
  assert.equal(input.max,'2026-11-30');
  pickDate(f,'2026-11-19');
  await wait(()=>!f.w.document.querySelector('dialog[open]'),'the chosen day closes the sheet');
  await wait(()=>f.calls.some(call=>call.name==='pajang_pick_day'));
  const requests=f.calls.filter(call=>call.name==='pajang_pick_day');
  assert.equal(requests.length,1,'date list expansion does not fetch every past page');
  assert.equal(requests[0].args.p_day,'2026-11-19');
  await wait(()=>/2026\.11\.19/.test(f.w.document.querySelector('.answer-board .feed-question-meta').textContent));
  assert.match(f.picker().textContent,/11\.19/);
});

test('a failed date list can be retried without losing the currently loaded screen',async t=>{
  let fail=true;
  const f=await fixture(t,{hash:'#answers',rpc(name){
    if(name==='pajang_pick_days'&&fail)return {data:null,error:{message:'offline'}};
  }});
  await wait(()=>f.w.document.querySelector('.harmony-page .notice'));
  assert.ok(f.w.document.querySelector('.answer-board'),'the board stays readable');
  fail=false;
  f.w.document.querySelector('.harmony-page .notice button').click();
  await wait(()=>f.w.document.querySelector('.harmony-page .notice')===null);
  assert.equal(f.calls.filter(call=>call.name==='pajang_pick_days').length,2);
  f.picker().click();
  await wait(()=>f.w.document.querySelector('[data-day="2026-11-29"]'),'the list arrives after the retry');
});

test('a missing chosen day closes the sheet with a note instead of a blank page',async t=>{
  const f=await fixture(t,{hash:'#answers',pickDays:dateRows(14,['2026-11-19'])});
  await wait(()=>f.w.document.querySelector('.answer-board'));
  f.picker().click();
  await wait(()=>f.w.document.querySelector('.answer-date'));
  pickDate(f,'2026-11-19');
  await wait(()=>f.w.document.body.textContent.includes('선택한 날짜의 질문을 찾지 못했어요.'));
  await wait(()=>!f.w.document.querySelector('dialog[open]'));
  assert.ok(f.w.document.querySelector('.answer-board'),'the given answer is still on screen');
});

test('a later manual choice wins over a slow date lookup',async t=>{
  let finish;
  const f=await fixture(t,{hash:'#answers',pickDays:dateRows(14),rpc(name,args){
    if(name==='pajang_pick_days'&&args.p_days===12)return new Promise(resolve=>{finish=resolve;});
  }});
  await wait(()=>f.w.document.querySelector('.answer-board'));
  f.picker().click();
  await wait(()=>f.w.document.querySelector('.answer-date'));
  pickDate(f,'2026-11-19');
  await wait(()=>finish);
  await chooseOption(f,'[data-day="2026-11-29"]');
  await wait(()=>/지난 밸런스/.test(f.w.document.querySelector('.answer-board').textContent));
  finish({data:{today:'2026-11-30',firstDay:'2026-11-17',items:dateRows(12)},error:null});
  await wait(()=>f.calls.filter(call=>call.name==='pajang_pick_days').at(-1).args.p_days===12);
  assert.match(f.picker().textContent,/어제 오후/,'the slow list does not reopen or replace the chosen day');
  assert.equal(new URL(f.w.location.href).hash,'#answers');
});
