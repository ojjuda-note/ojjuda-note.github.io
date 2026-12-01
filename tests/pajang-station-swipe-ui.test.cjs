const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');

const tick=()=>new Promise(resolve=>setTimeout(resolve,15));
const current=f=>f.w.document.querySelector('.station-nav [aria-current="page"]')?.textContent;
const main=f=>f.w.document.querySelector('.station-content');
const pageIndex=f=>f.w.history.state.pajangNavigation.index;
const button=(root,text)=>[...root.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
async function go(f,text){
  [...f.w.document.querySelectorAll('.station-nav a')].find(node=>node.textContent===text).click();
  await wait(()=>current(f)===text);
}
function pointer(f,target,type,x,y,extra={}){
  const event=new f.w.PointerEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,
    pointerId:1,pointerType:'mouse',button:0,isPrimary:true,...extra});
  target.dispatchEvent(event);return event;
}
function touch(f,target,type,x,y,extra={}){
  const point={identifier:1,clientX:x,clientY:y,target};
  const event=new f.w.Event(type,{bubbles:true,cancelable:true});
  Object.defineProperties(event,{
    touches:{value:type==='touchend'||type==='touchcancel'?[]:[point]},
    changedTouches:{value:[point]},...extra
  });
  target.dispatchEvent(event);return event;
}
function gesture(f,{target=main(f),mode='pointer',dx=-100,dy=0,cancel=false,onMove,extra={}}={}){
  const dispatch=mode==='touch'?touch:pointer;
  const prefix=mode==='touch'?'touch':'pointer';
  const start=dispatch(f,target,prefix+(mode==='touch'?'start':'down'),200,100,extra);
  const move=dispatch(f,target,prefix+'move',200+dx,100+dy,extra);
  onMove?.();
  const end=dispatch(f,target,prefix+(cancel?'cancel':mode==='touch'?'end':'up'),200+dx,100+dy,extra);
  return {start,move,end};
}
async function unchanged(f,options){
  const href=f.w.location.href,index=pageIndex(f),label=current(f);
  const events=gesture(f,options);await tick();
  assert.equal(f.w.location.href,href);assert.equal(pageIndex(f),index);assert.equal(current(f),label);
  return events;
}

for(const mode of ['pointer','touch'])test(`${mode} drags visit all four destinations in both directions with one history entry and no wrapping`,async t=>{
  const f=await fixture(t,{pointerEvents:mode==='pointer'});
  await unchanged(f,{mode,dx:100});
  for(const label of ['울림','주파수','내파장']){
    const before=pageIndex(f),previous=current(f);
    gesture(f,{mode,onMove:()=>assert.equal(current(f),previous,'movement alone does not navigate')});
    await wait(()=>current(f)===label);
    assert.equal(pageIndex(f),before+1,'one completed gesture creates one page visit');
  }
  await unchanged(f,{mode,dx:-100});
  for(const label of ['주파수','울림','파동']){
    const before=pageIndex(f);gesture(f,{mode,dx:100});await wait(()=>current(f)===label);
    assert.equal(pageIndex(f),before+1);
  }
  f.w.history.back();await wait(()=>current(f)==='울림');
  f.w.history.forward();await wait(()=>current(f)==='파동');
});

test('short, vertical, cancelled and secondary gestures preserve the page and leave the next gesture usable',async t=>{
  const f=await fixture(t,{pointerEvents:true});
  for(const mode of ['pointer','touch']){
    await unchanged(f,{mode,dx:-63});
    const vertical=await unchanged(f,{mode,dx:-40,dy:120});
    assert.equal(vertical.move.defaultPrevented,false,'vertical scrolling is not consumed');
    await unchanged(f,{mode,dx:-100,cancel:true});
  }
  await unchanged(f,{extra:{button:2}});
  await unchanged(f,{extra:{isPrimary:false}});
  await unchanged(f,{extra:{ctrlKey:true}});
  await unchanged(f,{extra:{pointerType:'touch'}}); // Native touch is handled once by touch events.
  gesture(f,{dx:-64});await wait(()=>current(f)==='울림');
  const before=pageIndex(f);
  pointer(f,main(f),'pointerdown',200,100);
  pointer(f,main(f),'pointermove',100,100);
  f.w.dispatchEvent(new f.w.Event('blur'));
  pointer(f,main(f),'pointerup',100,100);
  await tick();assert.equal(current(f),'울림');assert.equal(pageIndex(f),before);
});

test('editing and sliders stay protected while touch drags on choices and buttons preserve taps and suppress generated clicks',async t=>{
  const f=await fixture(t,{pointerEvents:true,question:{id:7,kind:'question',q:['입력 중인 질문'],answers:['먼저 이야기를 들어요.']}});
  const doc=f.w.document;
  await wait(()=>doc.querySelector('#today-answer-body')&&doc.querySelector('.assessment-card button'));
  const slider=doc.createElement('input');slider.type='range';main(f).append(slider);
  const customSlider=doc.createElement('div');customSlider.setAttribute('role','slider');main(f).append(customSlider);
  for(const target of [doc.querySelector('#today-answer-body'),doc.querySelector('.pajang-option input'),slider,customSlider]){
    for(const mode of ['pointer','touch']){
      const events=await unchanged(f,{target,mode});assert.equal(events.move.defaultPrevented,false);
    }
  }
  const text=doc.querySelector('.balance-hero h1,.balance-hero h2,.balance-hero p');
  assert.ok(text);const range=doc.createRange();range.selectNodeContents(text);
  f.w.getSelection().addRange(range);
  await unchanged(f);f.w.getSelection().removeAllRanges();
  const nav=doc.querySelector('.station-nav a'),before=pageIndex(f);
  gesture(f,{target:nav});
  const click=new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1});
  nav.dispatchEvent(click);
  await wait(()=>current(f)==='울림');
  assert.equal(click.defaultPrevented,true,'the post-drag click must not jump back to the link below it');
  assert.equal(pageIndex(f),before+1);
  // A new intentional pointer press clears suppression and keeps links usable.
  pointer(f,nav,'pointerdown',100,100);pointer(f,nav,'pointerup',100,100);
  nav.dispatchEvent(new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));
  await wait(()=>current(f)==='파동');
  const action=doc.querySelector('.assessment-card button'),choice=doc.querySelector('.pajang-option');
  const link=doc.createElement('a');link.href='#harmony';link.textContent='링크';main(f).append(link);
  let linkClicks=0;link.addEventListener('click',event=>{event.preventDefault();linkClicks++;});
  for(const target of [action,choice,link]){
    await unchanged(f,{target,mode:'pointer'}); // Mouse clicks retain their original interaction.
    const index=pageIndex(f);
    gesture(f,{target,mode:'touch',dx:-64});
    const generated=new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1});
    target.dispatchEvent(generated);
    await wait(()=>current(f)==='울림');
    assert.equal(pageIndex(f),index+1);assert.equal(generated.defaultPrevented,true);
    assert.equal(doc.querySelector('.assessment-introduction'),null,'dragging an assessment button does not open it');
    assert.equal(choice.querySelector('input').checked,false,'dragging a choice does not select it');
    assert.equal(linkClicks,0,'dragging a link does not activate it');
    await go(f,'파동');
  }
  for(const target of [choice,link,action]){
    const index=pageIndex(f),tap=gesture(f,{target,mode:'touch',dx:3,dy:2});
    assert.equal(tap.move.defaultPrevented,false);assert.equal(tap.end.defaultPrevented,false);
    target.dispatchEvent(new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));
    await tick();assert.equal(pageIndex(f),index);assert.equal(current(f),'파동');
  }
  assert.equal(choice.querySelector('input').checked,true,'a normal choice tap still selects its answer');
  assert.equal(linkClicks,1,'a normal link tap still reaches its handler');
  assert.ok(doc.querySelector('.assessment-introduction'),'a normal button tap still starts the assessment');
});

test('the harmony deck and date strip consume their own horizontal gestures without moving the main destination',async t=>{
  const f=await fixture(t,{pointerEvents:true,hash:'#harmony'});
  await wait(()=>f.cards().length===2&&f.tabs().length===4);
  const deck=f.w.document.querySelector('.today-pager'),strip=f.w.document.querySelector('.pager-tabs');
  for(const target of [deck,deck.querySelector('.matchcard'),strip,strip.querySelector('button')]){
    for(const mode of ['pointer','touch']){
      const events=await unchanged(f,{target,mode});
      assert.equal(events.move.defaultPrevented,false,'native inner-track panning is not stopped');
    }
  }
  Object.defineProperty(deck,'clientWidth',{value:320,configurable:true});
  deck.scrollLeft=320;deck.dispatchEvent(new f.w.Event('scroll'));
  await wait(()=>f.tabs()[1].getAttribute('aria-selected')==='true');
  assert.equal(current(f),'울림');
  assert.equal(pageIndex(f),0,'an inner page is not another main-menu visit');
});

test('open dialogs, radar and chat prevent main-menu swipes',async t=>{
  const f=await fixture(t,{pointerEvents:true,hash:'#harmony'});
  await wait(()=>f.cards().length===2);
  f.cards()[0].querySelector('.person').click();await wait(()=>f.w.document.querySelector('dialog[open]'));
  await unchanged(f);await unchanged(f,{mode:'touch'});
  f.w.history.back();await wait(()=>!f.w.document.querySelector('dialog[open]'));
  const retained=f.w.document.createElement('dialog');retained.setAttribute('aria-modal','true');
  f.w.document.body.append(retained);
  gesture(f);await wait(()=>current(f)==='주파수');
  retained.showModal();await unchanged(f);await unchanged(f,{mode:'touch'});
  retained.close();assert.equal(retained.getAttribute('aria-modal'),'true');
  gesture(f,{mode:'touch',dx:100});await wait(()=>current(f)==='울림');
  retained.remove();

  const radar=await fixture(t,{pointerEvents:true,url:'https://match.test/features/pajang/station.html?tab=radar'});
  await wait(()=>radar.w.document.querySelector('.return-today'));
  await unchanged(radar);await unchanged(radar,{mode:'touch'});

  let seeded=false;
  const peer={id:'pajang-a',name:'대화 친구',region:'서울특별시',interest:'book',gender:'female',avatarId:9,
    sent:true,received:true,combinedScore:80,answerPercent:100,answerCommon:1,answerSame:1,
    assessmentSimilarity:null,commonTests:0,reasons:[],activity:{kind:'assessment',text:'',at:new Date().toISOString()}};
  const chat=await fixture(t,{pointerEvents:true,hash:'#harmony',rpc(name,args,state){
    if(!seeded){seeded=true;state.people=[clone(peer)];
      state.signals.push({src:state.me.id,dst:peer.id,day:state.day,note:'',at:1},
        {src:peer.id,dst:state.me.id,day:state.day,note:'',at:2});}
    if(name==='pajang_assessment_matches')return {data:{items:[peer],total:1,next:null},error:null};
    if(name==='pajang_member')return {data:clone(args.p_action==='thread'?[]:state),error:null};
  }});
  await wait(()=>chat.cards().length===1);
  chat.cards()[0].querySelector('.sendlink').click();await wait(()=>chat.w.document.querySelector('.composer'));
  await unchanged(chat);await unchanged(chat,{mode:'touch'});
  assert.equal(new URL(chat.w.location.href).searchParams.get('chat'),peer.id);
});

test('swiping away and back retains the unsent question and the unfinished assessment',async t=>{
  const f=await fixture(t,{pointerEvents:true,question:{id:7,kind:'question',q:['작성 중 질문'],answers:[]}});
  const w=f.w,doc=w.document;
  await wait(()=>doc.querySelector('#today-answer-body')&&doc.querySelector('.assessment-card'));
  const draft=doc.querySelector('#today-answer-body');
  Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(draft,'저장 전 초안');
  draft.dispatchEvent(new w.Event('input',{bubbles:true}));
  [...doc.querySelectorAll('.assessment-card')].find(card=>card.querySelector('h3').textContent==='빅파이브 성격').querySelector('button').click();
  await wait(()=>doc.querySelector('.assessment-introduction'));
  button(doc.querySelector('.assessment-introduction'),'검사 시작').click();
  await wait(()=>doc.querySelector('.assessment-options input[value="4"]'));
  doc.querySelector('.assessment-options input[value="4"]').click();
  await wait(()=>!button(doc.querySelector('.assessment-questionnaire'),'다음').disabled);
  button(doc.querySelector('.assessment-questionnaire'),'다음').click();
  await wait(()=>doc.querySelector('.assessment-progress span').textContent.startsWith('2 /'));
  const question=doc.querySelector('#assessment-question-title').textContent;
  gesture(f);await wait(()=>current(f)==='울림');
  gesture(f,{mode:'touch',dx:100});await wait(()=>current(f)==='파동');
  assert.equal(doc.querySelector('#today-answer-body'),draft);assert.equal(draft.value,'저장 전 초안');
  assert.equal(doc.querySelector('#assessment-question-title').textContent,question);
  button(doc.querySelector('.assessment-questionnaire'),'이전').click();
  await wait(()=>doc.querySelector('.assessment-progress span').textContent.startsWith('1 /'));
  assert.equal(doc.querySelector('.assessment-options input[value="4"]').checked,true);
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'||call.name==='pajang_member'&&call.args.p_action==='answer'),false);
});
