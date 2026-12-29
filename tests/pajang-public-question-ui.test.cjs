const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');

const feature=path.join(__dirname,'../features/pajang');
const html=fs.readFileSync(path.join(feature,'index.html'),'utf8');
const source=fs.readFileSync(path.join(feature,'public-landing.mjs'),'utf8')
  .replace('export async function startPublicLanding','async function startPublicLanding')
  +'\nwindow.startPublicLanding=startPublicLanding;';
const settle=async()=>{for(let index=0;index<15;index++)await Promise.resolve();};
const question=prompt=>({q:[prompt],answers:['내가 고른 답변','다른 생각']});
const published=(day,slot,prompt)=>({day,slot,[slot]:question(prompt)});
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};

function fixture(t,{at='2026-12-10T10:00:00+09:00',rpc,client}={}){
  const dom=new JSDOM(html,{url:'https://ojjuda.kr/features/pajang/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,doc=w.document,calls=[],signals=[],timers=new Map();
  const gate=doc.getElementById('gate');gate.hidden=false;
  const install=()=>gate.replaceChildren(doc.getElementById('pajang-public-invitation').content.cloneNode(true));
  install();
  let now=Date.parse(at),timerId=0,hidden=false;
  const RealDate=w.Date;
  w.Date=class extends RealDate {
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  };
  Object.defineProperty(doc,'hidden',{get:()=>hidden,configurable:true});
  w.setTimeout=(callback,delay=0)=>{timers.set(++timerId,{callback,at:now+Number(delay)});return timerId;};
  w.clearTimeout=id=>timers.delete(id);
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.matchMedia=()=>({matches:true});
  const db={rpc(name,args){
    calls.push({name,args});
    const result=Promise.resolve(rpc?.(calls.length)??{data:published('2026-12-10','am','실제 오전 질문')});
    result.abortSignal=signal=>{signals.push(signal);return result;};
    return result;
  }};
  w.OjjudaGetClient=client??(async()=>db);
  w.eval(source);
  t.after(()=>w.close());
  const pageEvent=(type,persisted=true)=>{
    const event=new w.Event(type);Object.defineProperty(event,'persisted',{value:persisted});w.dispatchEvent(event);
  };
  return {w,doc,calls,signals,timers,install,
    start:()=>w.startPublicLanding(),
    button:()=>doc.querySelector('[data-pajang-taste="now"]'),
    prompts:()=>[...doc.querySelectorAll('[data-pajang-question-list] b')].map(node=>node.textContent),
    note:()=>doc.querySelector('[data-pajang-questions-note]').textContent,
    async advance(to){
      const target=typeof to==='number'?now+to:Date.parse(to);let turns=0;
      while(true){
        const next=[...timers.entries()].filter(([,timer])=>timer.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];
        if(!next)break;
        assert.ok(++turns<100,'timers must not spin');
        now=next[1].at;timers.delete(next[0]);next[1].callback();await settle();
      }
      now=target;await settle();
    },
    setTime(value){now=Date.parse(value);},
    visible(value){hidden=!value;doc.dispatchEvent(new w.Event('visibilitychange'));},
    pageEvent,
  };
}

test('the public taste uses only the published window and preserves the account links',async t=>{
  const f=fixture(t,{rpc:()=>({data:{...published('2026-12-10','am','서버의 오전 질문'),pm:question('아직 열리지 않은 오후 질문')}})});
  const accountLinks=[...f.doc.querySelectorAll('.pajang-invitation-footer a')].map(link=>link.href);
  await f.start();
  assert.deepEqual(f.prompts(),['서버의 오전 질문']);
  f.button().click();
  f.doc.querySelector('[data-pajang-answer]').click();
  assert.equal(f.doc.querySelector('[data-pajang-preview]').hidden,false);
  assert.equal(f.doc.querySelector('[data-pajang-preview-question]').textContent,'Q. 서버의 오전 질문');
  assert.equal(f.doc.querySelector('[data-pajang-preview-quote]').textContent,'“내가 고른 답변”');
  assert.deepEqual([...f.doc.querySelectorAll('.pajang-invitation-footer a')].map(link=>link.href),accountLinks);
  let signup=0;
  f.doc.querySelector('.pajang-invitation-footer .ojjuda-guest-account-signup').addEventListener('click',event=>{event.preventDefault();signup++;});
  f.doc.querySelector('[data-pajang-signup]').click();
  assert.equal(signup,1);
  assert.deepEqual(f.calls.map(call=>call.name),['pajang_public_question']);
  assert.equal(f.doc.querySelector('[data-pajang-questions]').getAttribute('aria-busy'),'false');
});

test('offline responses show a retry instead of a repeated sample and recover in place',async t=>{
  const f=fixture(t,{rpc:count=>count===1?{error:{message:'offline'}}:{data:published('2026-12-10','am','다시 받은 실제 질문')}});
  await f.start();
  assert.deepEqual(f.prompts(),[]);
  assert.match(f.note(),/불러오지 못했어요/);
  assert.equal(f.button().textContent.trim(),'다시 불러오기→');
  assert.equal(f.button().disabled,false);
  assert.equal(f.doc.querySelector('[data-pajang-taste-panel]').hidden,true);
  f.button().click();await settle();
  assert.deepEqual(f.prompts(),['다시 받은 실제 질문']);
  assert.equal(f.calls.length,2);
});

test('missing, null and empty publications stay in the preparation state',async t=>{
  let data={day:'2026-12-10',slot:'am'};
  const f=fixture(t,{rpc:()=>({data})});
  await f.start();
  for(const empty of [undefined,null,{q:null,answers:['과거 답변']},{q:[],answers:[]},{q:['   '],answers:[]},{q:[null,17],answers:[]}]){
    data={day:'2026-12-10',slot:'am',am:empty};
    f.button().click();await settle();
    assert.deepEqual(f.prompts(),[]);
    assert.match(f.note(),/새 질문을 준비하고 있어요/);
    assert.equal(f.doc.querySelector('[data-pajang-answer]'),null);
    assert.equal(f.doc.querySelector('[data-pajang-taste-panel]').hidden,true);
    assert.equal(f.doc.querySelector('.ojjuda-guest-account-login').hidden,false);
  }
  data=published('2026-12-10','am','새로 준비된 질문');
  f.button().click();await settle();
  assert.deepEqual(f.prompts(),['새로 준비된 질문']);
});

test('a missing afternoon question may show the real morning question with its own label',async t=>{
  const f=fixture(t,{at:'2026-12-10T13:00:00+09:00',rpc:()=>({data:{day:'2026-12-10',slot:'pm',am:question('오늘 오전에 나온 질문'),pm:null}})});
  await f.start();
  assert.deepEqual(f.prompts(),['오늘 오전에 나온 질문']);
  assert.equal(f.doc.querySelector('.pajang-entry-question-label').textContent,'오늘 오전 질문');
  assert.match(f.button().textContent,/오늘 오전 질문 보기/);
  assert.match(f.note(),/지금 질문을 준비/);
});

test('a slow client or question request times out, and a late answer cannot undo a retry',async t=>{
  const late=deferred();
  const f=fixture(t,{rpc:count=>count===1?late.promise:{data:published('2026-12-10','am','재시도로 받은 질문')}});
  const initial=f.start();await settle();
  await f.advance(4000);await initial;
  assert.deepEqual(f.prompts(),[]);assert.match(f.note(),/불러오지 못했어요/);
  assert.equal(f.signals[0].aborted,true);
  f.button().click();await settle();
  late.resolve({data:published('2026-12-10','am','늦게 도착한 이전 질문')});await settle();
  assert.deepEqual(f.prompts(),['재시도로 받은 질문']);
  const client=deferred();
  const blocked=fixture(t,{client:()=>client.promise});
  const starting=blocked.start();await settle();
  await blocked.advance(4000);await starting;
  assert.match(blocked.note(),/불러오지 못했어요/);
  let calls=0;client.resolve({rpc:()=>{calls++;return Promise.resolve({data:{}});}});await settle();
  assert.equal(calls,0,'timed-out client setup must not start an obsolete request');
});

test('the noon timer supersedes an unfinished morning request and ignores its late response',async t=>{
  const morning=deferred(),afternoon=deferred();
  const f=fixture(t,{at:'2026-12-10T11:59:59+09:00',rpc:count=>count===1?morning.promise:afternoon.promise});
  const starting=f.start();await settle();
  assert.equal(f.calls.length,1);
  await f.advance('2026-12-10T12:00:00.050+09:00');
  assert.equal(f.calls.length,2);assert.equal(f.signals[0].aborted,true);
  assert.deepEqual(f.prompts(),[]);
  afternoon.resolve({data:{...published('2026-12-10','pm','새 오후 질문'),am:question('실제 오전 질문')}});await settle();
  morning.resolve({data:published('2026-12-10','am','늦은 오전 응답')});await starting;await settle();
  assert.deepEqual(f.prompts(),['새 오후 질문','실제 오전 질문']);
  assert.equal(f.doc.querySelector('.pajang-entry-question-label').textContent,'지금 질문');
});

test('midnight clears the old taste before loading and rejects an old-day response',async t=>{
  const next=deferred();
  const f=fixture(t,{at:'2026-12-10T23:59:59+09:00',rpc:count=>count===1
    ?{data:{...published('2026-12-10','pm','전날 오후 질문'),am:question('전날 오전 질문')}}
    :count===2?next.promise:{data:published('2026-12-11','am','다음날 첫 질문')}});
  await f.start();f.button().click();f.doc.querySelector('[data-pajang-answer]').click();
  await f.advance('2026-12-11T00:00:00.050+09:00');
  assert.deepEqual(f.prompts(),[]);
  assert.equal(f.doc.querySelector('[data-pajang-taste-panel]').hidden,true);
  assert.equal(f.doc.querySelector('[data-pajang-preview-question]').textContent,'');
  next.resolve({data:published('2026-12-10','pm','전날의 지연된 질문')});await settle();
  assert.deepEqual(f.prompts(),[]);assert.match(f.note(),/불러오지 못했어요/);
  f.button().click();await settle();
  assert.deepEqual(f.prompts(),['다음날 첫 질문']);
});

test('a clock jump across noon before a reply re-reads the window without displaying the old reply',async t=>{
  const late=deferred();
  const f=fixture(t,{at:'2026-12-10T11:59:59+09:00',rpc:count=>count===1?late.promise:{data:published('2026-12-10','pm','현재 오후 질문')}});
  const starting=f.start();await settle();
  f.setTime('2026-12-10T12:00:01+09:00');
  late.resolve({data:published('2026-12-10','am','기한이 지난 오전 질문')});await starting;await settle();
  assert.equal(f.calls.length,2);
  assert.deepEqual(f.prompts(),['현재 오후 질문']);
});

test('same-window polling preserves a taste; returning from a hidden or cached page refreshes once',async t=>{
  const resumed=deferred();
  const f=fixture(t,{rpc:count=>count<=2?{data:published('2026-12-10','am','오전 질문')}:resumed.promise});
  await f.start();f.button().click();f.doc.querySelector('[data-pajang-answer]').click();
  const answer=f.doc.querySelector('[data-pajang-answer]');
  await f.advance(60000);
  assert.equal(f.calls.length,2);
  assert.equal(f.doc.querySelector('[data-pajang-answer]'),answer);
  assert.equal(answer.getAttribute('aria-pressed'),'true');
  assert.equal(await f.start(),false);
  f.visible(false);f.pageEvent('pagehide');
  assert.deepEqual(f.prompts(),[]);assert.equal(f.timers.size,0);
  f.setTime('2026-12-10T13:00:00+09:00');
  f.visible(true);f.pageEvent('pageshow');f.doc.dispatchEvent(new f.w.Event('visibilitychange'));
  await settle();assert.equal(f.calls.length,3);
  resumed.resolve({data:published('2026-12-10','pm','복귀한 오후 질문')});await settle();
  assert.deepEqual(f.prompts(),['복귀한 오후 질문']);
});

test('returning from signup restores the taste and selected sample after revalidating the current question',async t=>{
  const resumed=deferred();
  const f=fixture(t,{rpc:count=>count===1?{data:published('2026-12-10','am','돌아올 질문')}:resumed.promise});
  f.w.history.replaceState({sharedNavigation:'keep'},'');
  await f.start();f.button().click();
  f.doc.querySelectorAll('[data-pajang-answer]')[1].click();
  f.visible(false);f.pageEvent('pagehide');
  assert.equal(f.doc.querySelector('[data-pajang-taste-panel]').hidden,true,'the old page stays hidden until its publication is checked');
  f.visible(true);f.pageEvent('pageshow');await settle();
  assert.equal(f.doc.querySelector('[data-pajang-preview]').hidden,true);
  resumed.resolve({data:published('2026-12-10','am','돌아올 질문')});await settle();
  assert.equal(f.doc.querySelector('[data-pajang-taste-panel]').hidden,false);
  assert.equal(f.doc.querySelector('[data-pajang-preview]').hidden,false);
  assert.equal(f.doc.querySelector('[data-pajang-preview-quote]').textContent,'“다른 생각”');
  assert.equal(f.doc.querySelectorAll('[data-pajang-answer]')[1].getAttribute('aria-pressed'),'true');
  assert.equal(f.w.history.state.sharedNavigation,'keep','unrelated navigation state survives');
  assert.deepEqual(f.calls.map(call=>call.name),['pajang_public_question','pajang_public_question']);
});

test('history restoration also survives a rebuilt public entry and clears when the taste is closed',async t=>{
  const f=fixture(t);
  await f.start();f.button().click();f.doc.querySelector('[data-pajang-answer]').click();
  f.pageEvent('pagehide',false);f.install();await settle();
  await f.start();
  assert.equal(f.doc.querySelector('[data-pajang-taste-panel]').hidden,false);
  assert.equal(f.doc.querySelector('[data-pajang-preview-quote]').textContent,'“내가 고른 답변”');
  f.doc.querySelector('[data-pajang-taste-close]').click();
  assert.equal(f.w.history.state.pajangPublicTaste,undefined);
  f.pageEvent('pagehide',false);f.install();await settle();await f.start();
  assert.equal(f.doc.querySelector('[data-pajang-taste-panel]').hidden,true);
});

test('a replaced question or expired window never restores an old preview from history',async t=>{
  const f=fixture(t);
  await f.start();
  for(const saved of [
    {window:'2026-12-10/am',question:'이미 바뀐 질문',answer:'내가 고른 답변'},
    {window:'2026-12-09/pm',question:'실제 오전 질문',answer:'내가 고른 답변'}
  ]){
    f.w.history.replaceState({pajangPublicTaste:saved},'');
    f.pageEvent('pagehide',false);f.install();await settle();await f.start();
    assert.equal(f.doc.querySelector('[data-pajang-taste-panel]').hidden,true);
    assert.equal(f.doc.querySelector('[data-pajang-preview]').hidden,true);
    assert.equal(f.w.history.state.pajangPublicTaste,undefined);
  }
});

test('removed invitations cancel pending work and a replacement installs only one set of listeners',async t=>{
  const late=deferred();
  const f=fixture(t,{rpc:count=>count===1?late.promise:{data:published('2026-12-10','am','새 입구의 질문')}});
  const starting=f.start();await settle();
  const old=f.doc.querySelector('.pajang-invitation');
  f.install();await settle();await starting;
  assert.equal(f.signals[0].aborted,true);
  assert.equal(f.timers.size,0);
  await f.start();assert.equal(await f.start(),false);
  late.resolve({data:published('2026-12-10','am','제거된 입구의 늦은 질문')});await settle();
  assert.deepEqual(f.prompts(),['새 입구의 질문']);
  assert.equal(old.querySelector('[data-pajang-question-list]').children.length,0);
  const before=f.calls.length;
  f.doc.dispatchEvent(new f.w.Event('visibilitychange'));await settle();
  assert.equal(f.calls.length,before+1);
  f.pageEvent('pagehide',false);await settle();
  const stopped=f.calls.length;
  f.w.dispatchEvent(new f.w.Event('online'));f.pageEvent('pageshow');await f.advance(60000);
  assert.equal(f.calls.length,stopped);assert.equal(f.timers.size,0);
});

test('an access notice never starts or restores a public question preview',async t=>{
  const f=fixture(t);
  f.doc.querySelector('.pajang-invitation').dataset.pajangNotice='on';
  assert.equal(await f.start(),false);
  assert.equal(f.calls.length,0);
});

test('evening preview links to the remaining morning question only once',async t=>{
  const f=fixture(t,{at:'2026-12-10T17:00:00+09:00',rpc:()=>({data:{...published('2026-12-10','pm','오후에 올라온 질문'),am:question('오전에 올라온 질문')}})});
  await f.start();f.button().click();
  const next=[...f.doc.querySelectorAll('button')].find(b=>b.textContent.includes('안 본 질문 보기'));
  assert.equal(next.hidden,false);next.click();
  assert.equal(f.doc.querySelector('[data-pajang-taste-question]').textContent,'오전에 올라온 질문');
  assert.equal(next.hidden,true);
});

test('returning from signup remembers seen questions for the current release only',async t=>{
  const settings={at:'2026-12-10T17:00:00+09:00',rpc:()=>({data:{...published('2026-12-10','pm','저녁 질문'),am:question('아침 질문')}})};
  const first=fixture(t,settings);
  await first.start();first.button().click();
  const next=f=>[...f.doc.querySelectorAll('button')].find(b=>b.textContent.includes('안 본 질문 보기'));
  next(first).click();
  const second=fixture(t,settings);
  second.w.history.replaceState(first.w.history.state,'');
  await second.start();
  assert.equal(next(second).hidden,true);
  assert.equal(second.doc.querySelector('[data-pajang-taste-question]').textContent,'아침 질문');
});

test('reopening the same public taste keeps the selected answer until explicit close',async t=>{
  const f=fixture(t);
  await f.start();
  const panel=f.doc.querySelector('[data-pajang-taste-panel]');
  const preview=f.doc.querySelector('[data-pajang-preview]');
  const scrolled=[];
  panel.getBoundingClientRect=()=>({top:500,bottom:900,height:400});
  panel.scrollIntoView=()=>scrolled.push('panel');
  preview.scrollIntoView=()=>scrolled.push('preview');
  f.button().click();
  const answer=panel.querySelectorAll('[data-pajang-answer]')[1];
  answer.click();
  assert.deepEqual(scrolled,['panel','preview']);
  f.button().click();
  assert.equal(f.doc.activeElement,answer);
  assert.equal(answer.getAttribute('aria-pressed'),'true');
  assert.equal(preview.hidden,false);
  assert.equal(f.w.history.state.pajangPublicTaste.answer,'다른 생각');
  assert.equal(f.calls.length,1);
  panel.querySelector('[data-pajang-taste-close]').click();
  assert.equal(f.w.history.state.pajangPublicTaste,undefined);
  f.button().click();
  assert.equal(preview.hidden,true);
  assert.equal(panel.querySelector('[aria-pressed="true"]'),null);
});
