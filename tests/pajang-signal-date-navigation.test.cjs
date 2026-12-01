const assert=require('node:assert/strict');
const test=require('node:test');
const {wait,fixture}=require('./pajang-today-fixture.cjs');

for(const slot of ['pm','am'])test(`the ${slot} open-question card sends a signal about that answer`,async t=>{
  const day='2026-12-02';
  const f=await fixture(t,{day,question:{id:7,kind:slot==='pm'?'question':'balance',q:['지금 열린 질문'],answers:[]},
    dayWindows:{[day]:{kind:'question',windows:[{slot,kind:'question',question:'답변을 남긴 질문',questionIndex:null}],
      items:[{id:'peer-question',name:'테스트 회원',region:'서울',interest:'book',own:false,kind:'question',
        sent:false,received:false,slot,body:'일반 질문에 쓴 답변',question:'답변을 남긴 질문',at:1}]}}});
  const target=slot==='pm'?'today':'today-other';
  const tab=f.w.document.getElementById('today-slide-tab-'+target);
  assert.ok(tab);
  tab.click();
  const panel=f.w.document.getElementById(tab.getAttribute('aria-controls'));
  assert.ok(panel,'the tab controls its existing panel');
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

test('keyboard tabs select, focus and expose the corresponding feed and date panel',async t=>{
  const f=await fixture(t,{question:{id:7,kind:'question',q:['오늘 질문'],answers:[]}});
  await wait(()=>f.tabs().length===5);
  const press=(node,key)=>node.dispatchEvent(new f.w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  const all=f.w.document.getElementById('feed-tab-balance');
  const intro=f.w.document.getElementById('feed-tab-intro');
  all.focus();press(all,'ArrowRight');
  await wait(()=>intro.getAttribute('aria-selected')==='true');
  assert.equal(f.w.document.activeElement,intro);
  assert.equal(f.w.document.getElementById('feed-panel-intro').hidden,false);
  press(intro,'Home');
  await wait(()=>all.getAttribute('aria-selected')==='true');
  assert.equal(f.w.document.activeElement,all);
  const first=f.tabs()[0];first.focus();press(first,'End');
  await wait(()=>f.tabs().at(-1).getAttribute('aria-selected')==='true');
  assert.equal(f.w.document.activeElement,f.tabs().at(-1));
  for(const tab of f.tabs())assert.ok(f.w.document.getElementById(tab.getAttribute('aria-controls')));
});

test('choosing an older date loads the needed date list and only opens that day',async t=>{
  const rows=Array.from({length:14},(_,index)=>({
    day:new Date(Date.parse('2026-11-30T00:00:00Z')-index*86400000).toISOString().slice(0,10),
    kind:'balance',questionIndex:1,answers:1,choices:[],questions:[],mine:{choice:0}
  }));
  const f=await fixture(t,{pickDays:rows});
  await wait(()=>f.tabs().length===9);
  const input=f.w.document.querySelector('input[aria-label="질문 날짜 선택"]');
  assert.equal(input.min,'2026-11-17');
  assert.equal(input.max,'2026-11-30');
  Object.getOwnPropertyDescriptor(f.w.HTMLInputElement.prototype,'value').set.call(input,'2026-11-19');
  input.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  await wait(()=>f.w.document.getElementById('today-slide-tab-2026-11-19')?.getAttribute('aria-selected')==='true');
  await wait(()=>f.calls.some(call=>call.name==='pajang_pick_day'));
  const requests=f.calls.filter(call=>call.name==='pajang_pick_day');
  assert.equal(requests.length,1,'date list expansion does not fetch every past page');
  assert.equal(requests[0].args.p_day,'2026-11-19');
  assert.equal(input.value,'2026-11-19');
});

test('a failed date list can be retried without losing the currently loaded screen',async t=>{
  let fail=true;
  const f=await fixture(t,{rpc(name){
    if(name==='pajang_pick_days'&&fail)return {data:null,error:{message:'offline'}};
  }});
  await wait(()=>f.w.document.querySelector('#feed-panel-balance > .notice'));
  fail=false;
  f.w.document.querySelector('#feed-panel-balance > .notice button').click();
  await wait(()=>f.tabs().length===4);
  assert.equal(f.w.document.querySelector('#feed-panel-balance > .notice'),null);
  assert.equal(f.calls.filter(call=>call.name==='pajang_pick_days').length,2);
});

test('a missing chosen day clears the pending date even before the history ends',async t=>{
  const rows=Array.from({length:14},(_,index)=>({
    day:new Date(Date.parse('2026-11-30T00:00:00Z')-index*86400000).toISOString().slice(0,10),
    kind:'balance',questionIndex:1,answers:1,choices:[],questions:[],mine:{choice:0}
  })).filter(row=>row.day!=='2026-11-19');
  const f=await fixture(t,{pickDays:rows});
  await wait(()=>f.tabs().length===9);
  const input=f.w.document.querySelector('input[aria-label="질문 날짜 선택"]');
  Object.getOwnPropertyDescriptor(f.w.HTMLInputElement.prototype,'value').set.call(input,'2026-11-19');
  input.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  await wait(()=>f.w.document.body.textContent.includes('선택한 날짜의 질문을 찾지 못했어요.'));
  assert.equal(input.value,'','the input does not claim a different date from the visible page');
  assert.ok(f.w.document.querySelector('.pager-more'),'the history still has more dates');
});

test('a later manual tab choice wins over a slow date lookup',async t=>{
  const rows=Array.from({length:14},(_,index)=>({
    day:new Date(Date.parse('2026-11-30T00:00:00Z')-index*86400000).toISOString().slice(0,10),
    kind:'balance',questionIndex:1,answers:1,choices:[],questions:[],mine:{choice:0}
  }));
  let finish;
  const f=await fixture(t,{pickDays:rows,rpc(name,args){
    if(name==='pajang_pick_days'&&args.p_days===12)return new Promise(resolve=>{finish=resolve;});
  }});
  await wait(()=>f.tabs().length===9);
  const input=f.w.document.querySelector('input[aria-label="질문 날짜 선택"]');
  Object.getOwnPropertyDescriptor(f.w.HTMLInputElement.prototype,'value').set.call(input,'2026-11-19');
  input.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  await wait(()=>finish);
  const today=f.w.document.getElementById('today-slide-tab-today');
  today.click();
  await wait(()=>today.getAttribute('aria-selected')==='true');
  finish({data:{today:'2026-11-30',firstDay:'2026-11-17',items:rows.slice(0,12)},error:null});
  await wait(()=>f.tabs().length===13);
  assert.equal(today.getAttribute('aria-selected'),'true');
  assert.equal(input.value,'2026-11-30');
});
