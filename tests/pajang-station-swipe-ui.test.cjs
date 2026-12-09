const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');

const tick=()=>new Promise(resolve=>setTimeout(resolve,15));
const current=f=>f.w.document.querySelector('.station-nav [aria-current="page"]')?.textContent;
const main=f=>f.w.document.querySelector('.station-content');
const layout=f=>f.w.document.querySelector('.station-layout');
const pageIndex=f=>f.w.history.state.pajangNavigation.index;
const button=(root,text)=>[...root.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
const settled=f=>wait(()=>!layout(f)?.hasAttribute('data-swipe-phase'),'main-menu motion should finish');
async function arrived(f,text){await wait(()=>current(f)===text);await settled(f);}
function cleanMotion(host,surface){
  for(const name of ['phase','target','label','direction'])assert.equal(host.getAttribute('data-swipe-'+name),null);
  assert.equal(surface.getAttribute('data-swipe-motion'),null);
  assert.equal(surface.style.transform,'');assert.equal(surface.style.transition,'');
}
async function go(f,text){
  [...f.w.document.querySelectorAll('.station-nav a')].find(node=>node.textContent===text).click();
  await arrived(f,text);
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
  const events=gesture(f,options);await tick();await settled(f);
  assert.equal(f.w.location.href,href);assert.equal(pageIndex(f),index);assert.equal(current(f),label);
  cleanMotion(layout(f),main(f));
  return events;
}

for(const mode of ['pointer','touch'])test(`${mode} drags visit all five destinations in both directions with one history entry and no wrapping`,async t=>{
  const f=await fixture(t,{pointerEvents:mode==='pointer'});
  await unchanged(f,{mode,dx:100});
  for(const label of ['사람','대화','검사','내 정보']){
    const before=pageIndex(f),previous=current(f);
    gesture(f,{mode,onMove:()=>assert.equal(current(f),previous,'movement alone does not navigate')});
    await arrived(f,label);
    assert.equal(pageIndex(f),before+1,'one completed gesture creates one page visit');
  }
  await unchanged(f,{mode,dx:-100});
  for(const label of ['검사','대화','사람','오늘']){
    const before=pageIndex(f);gesture(f,{mode,dx:100});await arrived(f,label);
    assert.equal(pageIndex(f),before+1);
  }
  f.w.history.back();await arrived(f,'사람');
  f.w.history.forward();await arrived(f,'오늘');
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
  gesture(f,{dx:-64});await arrived(f,'사람');
  const before=pageIndex(f);
  pointer(f,main(f),'pointerdown',200,100);
  pointer(f,main(f),'pointermove',100,100);
  f.w.dispatchEvent(new f.w.Event('blur'));
  pointer(f,main(f),'pointerup',100,100);
  await tick();assert.equal(current(f),'사람');assert.equal(pageIndex(f),before);
  cleanMotion(layout(f),main(f));
});

for(const mode of ['pointer','touch'])test(`${mode} movement follows the gesture and settles once without moving the footer`,async t=>{
  const f=await fixture(t,{pointerEvents:true}),host=layout(f),surface=main(f);
  const dispatch=mode==='touch'?touch:pointer,prefix=mode==='touch'?'touch':'pointer';
  const index=pageIndex(f),footer=f.w.document.querySelector('.station-nav');
  const translation=()=>Number(surface.style.transform.match(/\((-?[\d.]+)px/)?.[1]);
  dispatch(f,surface,prefix+(mode==='touch'?'start':'down'),200,100);
  dispatch(f,surface,prefix+'move',194,100);
  cleanMotion(host,surface);
  dispatch(f,surface,prefix+'move',155,100);
  assert.equal(host.dataset.swipePhase,'dragging');
  assert.equal(surface.dataset.swipeMotion,'dragging');
  const first=translation();assert.ok(first<0,'the content follows the leftward finger movement');
  dispatch(f,surface,prefix+'move',120,100);
  assert.ok(translation()<first,'a longer drag visibly moves farther in the same direction');
  assert.equal(current(f),'오늘');assert.equal(pageIndex(f),index);
  assert.equal(host.style.transform,'');assert.equal(footer.style.transform,'','the fixed footer is not translated with the page');
  dispatch(f,surface,prefix+(mode==='touch'?'end':'up'),120,100);
  assert.equal(host.dataset.swipePhase,'outgoing');
  assert.match(surface.style.transition,/transform/);
  assert.equal(current(f),'오늘','the outgoing page finishes its transition before navigation');
  await wait(()=>current(f)==='사람');
  await wait(()=>host.dataset.swipePhase==='incoming');
  assert.equal(surface.dataset.swipeMotion,'incoming');
  dispatch(f,surface,prefix+(mode==='touch'?'end':'up'),120,100);
  await settled(f);
  assert.equal(pageIndex(f),index+1,'a duplicate release cannot add another history entry');
  cleanMotion(host,surface);
});

test('external navigation and unmount cancel a pending transition without delayed navigation or leftover styles',async t=>{
  const f=await fixture(t,{pointerEvents:true});
  const index=pageIndex(f);
  gesture(f);assert.equal(layout(f).dataset.swipePhase,'outgoing');
  await go(f,'내 정보');
  await new Promise(resolve=>setTimeout(resolve,400));
  assert.equal(current(f),'내 정보');assert.equal(pageIndex(f),index+1,'only the explicit destination is added');
  cleanMotion(layout(f),main(f));
  await go(f,'오늘');
  const host=layout(f),surface=main(f),href=f.w.location.href,before=pageIndex(f);
  gesture(f);assert.equal(host.dataset.swipePhase,'outgoing');
  f.w.unmountStationApp();
  cleanMotion(host,surface);
  await new Promise(resolve=>setTimeout(resolve,220));
  assert.equal(f.w.location.href,href);assert.equal(pageIndex(f),before);
  assert.equal(f.w.document.querySelector('.station-layout'),null);
});

test('reduced motion is read for each gesture and keeps navigation usable without translated content',async t=>{
  const f=await fixture(t,{pointerEvents:true});let reduce=true;const queries=[];
  f.w.matchMedia=query=>{queries.push(query);return {matches:reduce};};
  const before=pageIndex(f);
  gesture(f,{mode:'touch',onMove:()=>assert.equal(main(f).style.transform,'')});
  await arrived(f,'사람');
  assert.equal(pageIndex(f),before+1);cleanMotion(layout(f),main(f));
  assert.ok(queries.includes('(prefers-reduced-motion: reduce)'));
  reduce=false;
  pointer(f,main(f),'pointerdown',200,100);pointer(f,main(f),'pointermove',100,100);
  assert.equal(layout(f).dataset.swipePhase,'dragging');assert.notEqual(main(f).style.transform,'');
  f.w.dispatchEvent(new f.w.Event('blur'));
  cleanMotion(layout(f),main(f));
  pointer(f,main(f),'pointerup',100,100);
  await tick();assert.equal(pageIndex(f),before+1);assert.equal(current(f),'사람');
});

test('editing and sliders stay protected while touch drags on choices and buttons preserve taps and suppress generated clicks',async t=>{
  const f=await fixture(t,{pointerEvents:true,question:{id:7,kind:'question',q:['입력 중인 질문'],answers:['먼저 이야기를 들어요.']}});
  const doc=f.w.document;
  doc.querySelector('.pj-answer-custom input').click();
  await wait(()=>doc.querySelector('#today-answer-body'));
  await go(f,'검사');
  await wait(()=>doc.querySelector('.assessments-page .assessment-card button'));
  await go(f,'오늘');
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
  await arrived(f,'사람');
  assert.equal(click.defaultPrevented,true,'the post-drag click must not jump back to the link below it');
  assert.equal(pageIndex(f),before+1);
  // A new intentional pointer press clears suppression and keeps links usable.
  pointer(f,nav,'pointerdown',100,100);pointer(f,nav,'pointerup',100,100);
  nav.dispatchEvent(new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));
  await arrived(f,'오늘');
  const action=doc.querySelector('.assessments-page .assessment-card button'),choice=doc.querySelector('.pajang-option');
  const genericButton=doc.createElement('button');genericButton.type='button';genericButton.textContent='일반 화면 버튼';main(f).append(genericButton);
  let buttonClicks=0;genericButton.addEventListener('click',()=>{buttonClicks++;});
  const link=doc.createElement('a');link.href='#harmony';link.textContent='링크';main(f).append(link);
  let linkClicks=0;link.addEventListener('click',event=>{event.preventDefault();linkClicks++;});
  for(const target of [genericButton,choice,link]){
    await unchanged(f,{target,mode:'pointer'}); // Mouse clicks retain their original interaction.
    const index=pageIndex(f);
    gesture(f,{target,mode:'touch',dx:-64});
    const generated=new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1});
    target.dispatchEvent(generated);
    await arrived(f,'사람');
    assert.equal(pageIndex(f),index+1);assert.equal(generated.defaultPrevented,true);
    assert.equal(buttonClicks,0,'dragging a generic button does not activate it');
    assert.equal(choice.querySelector('input').checked,false,'dragging a choice does not select it');
    assert.equal(linkClicks,0,'dragging a link does not activate it');
    await go(f,'오늘');
  }
  await go(f,'검사');
  for(const target of [choice,link,genericButton,action]){
    const index=pageIndex(f),tap=gesture(f,{target,mode:'touch',dx:3,dy:2});
    assert.equal(tap.move.defaultPrevented,false);assert.equal(tap.end.defaultPrevented,false);
    target.dispatchEvent(new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));
    await tick();assert.equal(pageIndex(f),index);assert.equal(current(f),'검사');
  }
  assert.equal(choice.querySelector('input').checked,true,'a normal choice tap still selects its answer');
  assert.equal(linkClicks,1,'a normal link tap still reaches its handler');
  assert.equal(buttonClicks,1,'a normal generic button tap still reaches its handler');
  assert.ok(doc.querySelector('.assessment-introduction'),'a normal button tap still starts the assessment');
});

test('the question sheet holds the screen, and the answer board keeps the destination swipe',async t=>{
  const f=await fixture(t,{pointerEvents:true,hash:'#answers'});
  await wait(()=>f.w.document.querySelector('.answer-board'));
  f.picker().click();
  await wait(()=>f.w.document.querySelector('.answer-option'));
  // While the sheet is open its rows read as taps, not as a destination swipe.
  await unchanged(f,{target:f.w.document.querySelector('.answer-option'),mode:'touch'});
  f.w.history.back();
  await wait(()=>!f.w.document.querySelector('dialog[open]'));
  assert.equal(current(f),'사람');
  // The board is a page, not an inner track: a horizontal gesture still turns
  // the destination instead of being swallowed by the cards.
  await wait(()=>f.w.document.querySelector('.answer-board .answercard'));
  gesture(f,{target:f.w.document.querySelector('.answer-board .answercard'),mode:'touch'});
  await arrived(f,'대화');
  assert.equal(pageIndex(f),1,'the board adds no page of its own');
});

for(const mode of ['touch','pointer'])test(`${mode} assessment list drags open chat or profile while category buttons retain their normal actions`,async t=>{
  const f=await fixture(t,{pointerEvents:true}),doc=f.w.document;
  await go(f,'검사');
  await wait(()=>doc.querySelector('.assessment-category-browser .assessment-card button'));
  const browser=doc.querySelector('.assessment-category-browser');
  const selected=()=>doc.querySelector('.assessment-categories [aria-pressed="true"]')?.textContent;
  assert.equal(selected(),'성격');
  for(const selector of ['.assessment-categories img','.assessment-card button','.assessment-category-panel']){
    for(const [dx,destination] of [[100,'대화'],[-100,'내 정보']]){
      const target=browser.querySelector(selector),before=pageIndex(f);
      gesture(f,{target,mode,dx,onMove:()=>{
        assert.equal(current(f),'검사');assert.equal(layout(f).dataset.swipeLabel,destination);
        assert.notEqual(main(f).style.transform,'');
        assert.equal(browser.querySelector('.assessment-category-panel').style.transform,'','only the station page moves');
      }});
      const generated=new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1});target.dispatchEvent(generated);
      assert.equal(generated.defaultPrevented,true,'a drag does not activate the image or assessment beneath it');
      await arrived(f,destination);assert.equal(pageIndex(f),before+1);
      assert.equal(selected(),'성격');assert.equal(doc.querySelector('.assessment-introduction'),null);
      await go(f,'검사');assert.equal(selected(),'성격');
    }
    const vertical=await unchanged(f,{target:browser.querySelector(selector),mode,dx:-15,dy:120});
    assert.equal(vertical.move.defaultPrevented,false,'vertical scrolling stays available throughout the list');
  }
  gesture(f,{target:doc.querySelector('.station-nav'),mode,dx:100});await arrived(f,'대화');
  gesture(f,{target:doc.querySelector('.station-nav'),mode});await arrived(f,'검사');
  const tap=target=>{
    gesture(f,{target,mode,dx:0});
    const click=new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1});target.dispatchEvent(click);
    assert.equal(click.defaultPrevented,false,'an ordinary tap remains available after dragging');
  };
  tap(doc.querySelectorAll('.assessment-categories img')[2]);await wait(()=>selected()==='감정');
  tap(doc.querySelector('.assessment-category-prev'));await wait(()=>selected()==='관계');
  tap(doc.querySelector('.assessment-categories img'));await wait(()=>selected()==='성격');
  const testCard=[...doc.querySelectorAll('.assessment-card')].find(card=>card.querySelector('h3').textContent==='빅파이브 성격');
  tap(testCard.querySelector('button'));await wait(()=>doc.querySelector('.assessment-introduction'));
  assert.equal(current(f),'검사');
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'),false);
});

test('open dialogs, radar and chat prevent main-menu swipes',async t=>{
  const f=await fixture(t,{pointerEvents:true,hash:'#harmony'});
  await wait(()=>f.cards().length===2);
  f.cards()[0].querySelector('.person').click();await wait(()=>f.w.document.querySelector('dialog[open]'));
  await unchanged(f);await unchanged(f,{mode:'touch'});
  f.w.history.back();await wait(()=>!f.w.document.querySelector('dialog[open]'));
  const retained=f.w.document.createElement('dialog');retained.setAttribute('aria-modal','true');
  f.w.document.body.append(retained);
  gesture(f);await arrived(f,'대화');
  retained.showModal();await unchanged(f);await unchanged(f,{mode:'touch'});
  retained.close();assert.equal(retained.getAttribute('aria-modal'),'true');
  gesture(f,{mode:'touch',dx:100});await arrived(f,'사람');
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

test('an open questionnaire keeps its answers while swipes visit chat, profile and other tabs without saving',async t=>{
  const f=await fixture(t,{pointerEvents:true,question:{id:7,kind:'question',q:['작성 중 질문'],answers:[]}});
  const w=f.w,doc=w.document;
  await wait(()=>doc.querySelector('#today-answer-body'));
  const draft=doc.querySelector('#today-answer-body');
  Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(draft,'저장 전 초안');
  draft.dispatchEvent(new w.Event('input',{bubbles:true}));
  await go(f,'검사');
  await wait(()=>doc.querySelector('.assessments-page .assessment-card'));
  [...doc.querySelectorAll('.assessment-card')].find(card=>card.querySelector('h3').textContent==='빅파이브 성격').querySelector('button').click();
  await wait(()=>doc.querySelector('.assessment-introduction'));
  button(doc.querySelector('.assessment-introduction'),'검사 시작').click();
  await wait(()=>doc.querySelector('.assessment-options input[value="4"]'));
  doc.querySelector('.assessment-options input[value="4"]').click();
  await wait(()=>!button(doc.querySelector('.assessment-questionnaire'),'다음').disabled);
  button(doc.querySelector('.assessment-questionnaire'),'다음').click();
  await wait(()=>doc.querySelector('.assessment-progress span').textContent.startsWith('2 /'));
  const questionnaire=doc.querySelector('.assessment-questionnaire');
  const question=doc.querySelector('#assessment-question-title').textContent;
  const answer=doc.querySelector('.assessment-options input[value="2"]');answer.click();
  await wait(()=>answer.checked);
  for(const mode of ['pointer','touch']){
    const fieldGesture=await unchanged(f,{mode,target:answer});
    assert.equal(fieldGesture.move.defaultPrevented,false,'the radio input remains an input target');
    for(const [dx,destination] of [[100,'대화'],[-100,'내 정보']]){
      const before=pageIndex(f);
      gesture(f,{mode,target:questionnaire,dx});await arrived(f,destination);
      assert.equal(pageIndex(f),before+1);assert.equal(doc.querySelector('.assessments-page').hidden,true);
      assert.equal(doc.querySelector('.assessment-questionnaire'),questionnaire);
      assert.equal(doc.querySelector('#assessment-question-title').textContent,question);assert.equal(answer.checked,true);
      gesture(f,{mode,dx:-dx});await arrived(f,'검사');
      assert.equal(doc.querySelector('.assessments-page').hidden,false);
      assert.equal(doc.querySelector('#assessment-question-title').textContent,question);assert.equal(answer.checked,true);
    }
  }
  await go(f,'대화');
  gesture(f,{mode:'touch',dx:100});await arrived(f,'사람');
  gesture(f,{mode:'pointer',dx:100});await arrived(f,'오늘');
  assert.equal(doc.querySelector('.assessment-questionnaire'),questionnaire,'a hidden questionnaire does not block other tabs');
  assert.equal(doc.querySelector('#today-answer-body'),draft);assert.equal(draft.value,'저장 전 초안');
  await go(f,'검사');
  assert.equal(doc.querySelector('#assessment-question-title').textContent,question);
  button(doc.querySelector('.assessment-questionnaire'),'이전').click();
  await wait(()=>doc.querySelector('.assessment-progress span').textContent.startsWith('1 /'));
  assert.equal(doc.querySelector('.assessment-options input[value="4"]').checked,true);
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'||call.name==='pajang_member'&&call.args.p_action==='answer'),false);
});
