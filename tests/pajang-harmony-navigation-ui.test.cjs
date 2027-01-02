const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait}=require('./pajang-today-fixture.cjs');

const menu=f=>[...f.w.document.querySelectorAll('.station-nav a')];
const current=f=>f.w.document.querySelector('.station-nav [aria-current="page"]')?.textContent;
const go=async(f,label)=>{
  const link=menu(f).find(node=>node.textContent===label);assert.ok(link,label+' menu');
  link.click();await wait(()=>current(f)===label);
};
const button=(root,label)=>[...root.querySelectorAll('button')].find(node=>node.textContent.trim()===label);
const input=(w,node,value)=>{
  Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(node,value);
  node.dispatchEvent(new w.Event('input',{bubbles:true}));
};

test('the five bottom destinations have SVG icons and today owns only the question',async t=>{
  const f=await fixture(t);
  assert.deepEqual(menu(f).map(link=>link.textContent),['오늘','사람','대화','검사','내 정보']);
  assert.deepEqual(menu(f).map(link=>{const url=new URL(link.href);return url.search+url.hash;}),
    ['','#harmony','?tab=inbox','#assessments','?tab=profile']);
  for(const link of menu(f))assert.ok(link.querySelector('.station-nav-icon svg'),'each destination has an SVG icon');
  assert.equal(current(f),'오늘');
  const today=f.w.document.querySelector('.today-page');
  assert.equal(today.hidden,false);assert.ok(today.querySelector('.balance-hero'));
  assert.equal(today.querySelector('.today-pager'),null);
  assert.equal(today.querySelector('.assessment-hub'),null,'성향검사 lives on its own tab');
  assert.equal(today.querySelector('.today-columns, .today-rail'),null);
  assert.equal(f.w.document.querySelector('.feed-tabs, #feed-tab-intro, #feed-tab-balance'),null);
  assert.equal(f.assessmentMatchCalls().length,0,'today does not fetch the inactive recommendation feed');
  assert.equal(f.calls.filter(call=>call.name==='pajang_pick_days').length,0,'past days wait for harmony');
  assert.equal(f.calls.filter(call=>call.name==='pajang_assessments').length,0,'assessments wait for their own tab');
});

test('검사 opens one page that holds only the assessment hub',async t=>{
  const f=await fixture(t);
  await go(f,'검사');
  assert.equal(new URL(f.w.location.href).hash,'#assessments');
  const page=f.w.document.querySelector('.assessments-page');
  assert.equal(page.hidden,false);
  await wait(()=>page.querySelector('.assessment-card'));
  assert.ok(page.querySelector('.assessment-hub-heading'));
  assert.equal(page.querySelector('.balance-hero'),null);
  assert.equal(f.w.document.querySelector('.today-page').hidden,true);
  assert.equal(f.w.document.querySelector('.harmony-page'),null,'untouched destinations stay unmounted');
});

for(const [hash,view] of [['#harmony','people'],['#answers','answers']]){
  test(`${hash} opens its harmony tab directly and survives a fresh app mount`,async t=>{
    const f=await fixture(t,{hash});
    await wait(()=>f.w.document.getElementById('harmony-tab-'+view)?.getAttribute('aria-selected')==='true');
    assert.equal(current(f),'사람');
    assert.equal(f.w.document.querySelector('.harmony-page').hidden,false);
    assert.equal(f.w.document.querySelector('#harmony-panel-'+view).hidden,false);
    assert.equal(f.w.document.querySelector('.harmony-page .balance-hero'),null);
    const href=f.w.location.href,length=f.w.history.length;
    f.w.unmountStationApp();f.w.mountStationApp();
    await wait(()=>current(f)==='사람'&&f.w.document.getElementById('harmony-tab-'+view)?.getAttribute('aria-selected')==='true');
    assert.equal(f.w.location.href,href);assert.equal(f.w.history.length,length,'reloading does not add a phantom page');
  });
}

test('a direct #assessments link opens the 검사 tab',async t=>{
  const f=await fixture(t,{hash:'#assessments'});
  assert.equal(current(f),'검사');
  assert.equal(f.w.document.querySelector('.assessments-page').hidden,false);
  assert.equal(f.w.history.length,1,'a direct entry creates no synthetic page visit');
});

test('bottom menus and profile overlays keep real Back and Forward order',async t=>{
  const f=await fixture(t);
  await go(f,'사람');await wait(()=>f.cards().length===2);
  assert.equal(f.w.location.hash,'#harmony');
  f.cards()[0].querySelector('.person').click();
  await wait(()=>f.w.document.querySelector('dialog[open]'));
  f.w.history.back();await wait(()=>!f.w.document.querySelector('dialog[open]'));
  assert.equal(current(f),'사람');
  f.w.history.back();await wait(()=>current(f)==='오늘');
  f.w.history.forward();await wait(()=>current(f)==='사람');
  await go(f,'검사');assert.equal(new URL(f.w.location.href).hash,'#assessments');
  await go(f,'대화');assert.equal(new URL(f.w.location.href).searchParams.get('tab'),'inbox');
  await go(f,'내 정보');assert.equal(new URL(f.w.location.href).searchParams.get('tab'),'profile');
  f.w.history.back();await wait(()=>current(f)==='대화');
  f.w.history.back();await wait(()=>current(f)==='검사');
  f.w.history.back();await wait(()=>current(f)==='사람');
  f.w.history.forward();await wait(()=>current(f)==='검사');
  assert.equal(f.w.document.querySelector('dialog[open]'),null,'an obsolete profile is not reopened by a menu visit');
});

test('hash aliases keep direct links to each destination usable',async t=>{
  for(const [hash,label] of [['#today','오늘'],['#inbox','대화'],['#account','내 정보'],['#profile','내 정보']]){
    const f=await fixture(t,{hash});
    assert.equal(current(f),label,hash+' destination');
    assert.equal(f.w.history.length,1,'a direct entry creates no synthetic page visit');
  }
});

test('question draft, unfinished assessment and selected past question survive menu and history navigation',async t=>{
  const f=await fixture(t,{question:{id:7,kind:'question',q:['오늘의 질문'],answers:[]}});
  const w=f.w,doc=w.document;
  await wait(()=>doc.querySelector('#today-answer-body'));
  const draft=doc.querySelector('#today-answer-body');
  input(w,draft,'아직 보내지 않은 오늘의 초안');
  await go(f,'검사');
  await wait(()=>doc.querySelector('.assessments-page .assessment-card'));
  const card=[...doc.querySelectorAll('.assessment-card')].find(node=>node.querySelector('h3').textContent==='빅파이브 성격');
  card.querySelector('button').click();await wait(()=>doc.querySelector('.assessment-introduction'));
  button(doc.querySelector('.assessment-introduction'),'검사 시작').click();
  await wait(()=>doc.querySelector('.assessment-options input[value="4"]'));
  const firstQuestion=doc.querySelector('#assessment-question-title').textContent;
  doc.querySelector('.assessment-options input[value="4"]').click();
  await wait(()=>!button(doc.querySelector('.assessment-questionnaire'),'다음').disabled);
  button(doc.querySelector('.assessment-questionnaire'),'다음').click();
  await wait(()=>doc.querySelector('.assessment-progress span').textContent.startsWith('2 /'));
  const secondQuestion=doc.querySelector('#assessment-question-title').textContent;
  await go(f,'사람');
  await wait(()=>f.picker());
  f.tabs()[1].click();
  await wait(()=>f.tabs()[1].getAttribute('aria-selected')==='true');
  f.picker().click();
  await wait(()=>doc.querySelector('.answer-picker'));
  await wait(()=>doc.querySelector('[data-day="2026-11-29"]'));
  doc.querySelector('[data-day="2026-11-29"]').click();
  await wait(()=>doc.querySelector('.answer-board .answercard'));
  await wait(()=>!doc.querySelector('dialog[open]'));
  await go(f,'오늘');
  assert.equal(doc.querySelector('#today-answer-body'),draft,'the editor is kept mounted');
  assert.equal(draft.value,'아직 보내지 않은 오늘의 초안');
  assert.equal(doc.querySelector('#assessment-question-title').textContent,secondQuestion);
  assert.equal(doc.querySelector('.assessments-page').hidden,true);
  assert.equal(doc.querySelector('.harmony-page').hidden,true);
  w.history.back();await wait(()=>current(f)==='사람');
  assert.equal(f.tabs()[1].getAttribute('aria-selected'),'true');
  assert.match(doc.querySelector('.answer-board .feed-question b').textContent,/지난 밸런스/);
  w.history.forward();await wait(()=>current(f)==='오늘');
  await go(f,'검사');
  button(doc.querySelector('.assessment-questionnaire'),'이전').click();
  await wait(()=>doc.querySelector('#assessment-question-title').textContent===firstQuestion);
  assert.equal(doc.querySelector('.assessment-options input[value="4"]').checked,true);
  await go(f,'오늘');
  assert.equal(draft.value,'아직 보내지 않은 오늘의 초안');
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'||call.name==='pajang_member'&&call.args.p_action==='answer'),false);
  assert.doesNotMatch(JSON.stringify(w.history.state),/아직 보내지 않은|오늘의 초안/,'history contains navigation metadata, not draft text');
});

test('assessment and empty recommendation links cross between their destinations',async t=>{
  const f=await fixture(t,{rpc(name){
    if(name==='pajang_assessment_matches')return {data:{items:[],total:0,next:null},error:null};
  }});
  await go(f,'검사');
  await wait(()=>f.w.document.querySelector('.assessment-find'));
  f.w.document.querySelector('.assessment-find').click();
  await wait(()=>current(f)==='사람'&&f.w.document.querySelector('.assessment-empty-start'));
  assert.equal(f.tabs()[0].getAttribute('aria-selected'),'true');
  assert.ok(f.w.document.querySelector('.today-empty-start'));
  f.w.document.querySelector('.assessment-empty-start').click();
  await wait(()=>current(f)==='검사'&&f.w.document.querySelector('.assessments-page')?.hidden===false);
  assert.ok(f.w.document.querySelector('.assessments-page .assessment-hub'));
});
