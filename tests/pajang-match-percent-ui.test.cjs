const assert=require('node:assert/strict');
const test=require('node:test');
const {wait,fixture,clone,matchDisplaySamples}=require('./pajang-today-fixture.cjs');

const names=f=>f.cards().map(card=>card.querySelector('.person strong').textContent);
const cardFor=(f,name)=>f.cards().find(card=>card.querySelector('.person strong').textContent===name);
function expectScore(card,score){
  assert.equal(card.querySelector('.assessment-combined-score').textContent.replace(/\s+/g,'').replace('잠정',''),'인연점수'+score+'점');
}
function expectNoAnswerCounts(element){
  const countText=/\d+\s*개\s*일치|\d+\s*문항|(?:공통\s*(?:답변|질문)|함께\s*답한\s*질문|성향검사)\s*\d+\s*개/;
  assert.doesNotMatch(element.textContent,countText);
  for(const node of [element,...element.querySelectorAll('[title],[aria-label]')]){
    assert.doesNotMatch(node.getAttribute('title')??'',countText);
    assert.doesNotMatch(node.getAttribute('aria-label')??'',countText);
  }
}

test('one matching list renders the server scores and preserves the server order',async t=>{
  const f=await fixture(t,{hash:'#harmony'});
  await wait(()=>f.cards().length===2);
  assert.deepEqual(names(f),['은하','단비'],'the final server order is preserved rather than recomputed from individual fields');
  const [first,second]=f.cards();
  expectScore(first,matchDisplaySamples.first);
  expectScore(second,matchDisplaySamples.second);
  for(const card of [first,second]){
    assert.equal(card.querySelector('.assessment-combined-details'),null,'comparison counts stay hidden');
    expectNoAnswerCounts(card);
  }
  assert.equal(first.querySelector('.match-badge'),null);
  assert.equal(first.querySelector('.assessment-match-reasons'),null);
  assert.equal(first.querySelector('.match-activity'),null);
  assert.doesNotMatch(first.textContent,/\d+%|나\s+\d+|상대\s+\d+/);
  assert.equal(first.querySelector('.match-when').textContent,'오늘 활동');
  assert.ok(first.querySelector('.sendlink'));
  assert.equal(f.w.document.querySelector('.assessment-match-mode'),null);
  assert.equal(f.w.document.querySelector('#matches .balance-foot'),null);
  assert.equal(f.w.document.querySelector('select[aria-label="활동 회원 정렬"]'),null);
  assert.deepEqual(f.assessmentMatchCalls()[0].args,{p_gender:'all',p_offset:0});
  assert.equal(f.matchCalls().length,0,'one unified list never loads the removed comparison board');
  assert.match(f.w.document.querySelector('.match-next').textContent,/오늘의 질문 보기/);
  f.w.document.querySelector('.match-next').click();
  await wait(()=>f.tabs()[1]?.getAttribute('aria-selected')==='true');
});

test('provisional scores from incomplete evidence stay distinct without exposing comparison counts',async t=>{
  // Independent presentation samples; no scoring inputs or internal factors.
  const peers=[
    {id:'provisional-one',name:'첫 번째 친구',combinedScore:37,scoreStatus:'provisional'},
    {id:'provisional-two',name:'두 번째 친구',combinedScore:82,scoreStatus:'provisional'},
  ].map(person=>({...person,region:'서울특별시',interest:'book',gender:'female',avatarId:9,
    sent:false,received:false,match:null,matchCommon:0,reasons:[],
    activity:{kind:'assessment',text:'',at:new Date().toISOString()}}));
  const f=await fixture(t,{hash:'#harmony',rpc(name){
    if(name==='pajang_assessment_matches')return {data:clone({items:peers,total:2,next:null}),error:null};
  }});
  await wait(()=>f.cards().length===2);
  expectScore(f.cards()[0],37);
  expectScore(f.cards()[1],82);
  assert.ok(f.cards().every(card=>card.querySelector('.match-score-provisional')?.textContent==='잠정'));
  const answerDetails=f.cards()[0].querySelector('.assessment-combined-details');
  const testDetails=f.cards()[1].querySelector('.assessment-combined-details');
  assert.equal(answerDetails,null,'a provisional score does not leave an empty count container');
  assert.equal(testDetails,null,'a second provisional score does not expose comparison counts');
  f.cards().forEach(expectNoAnswerCounts);
  assert.equal(f.matchCalls().length,0);
});

test('unknown compatibility never displays a supplied number as an established score',async t=>{
  const peer={id:'new-person',name:'새 인연',region:'서울특별시',interest:'walk',gender:'female',avatarId:9,
    sent:false,received:false,match:null,matchCommon:0,combinedScore:39,scoreStatus:'unknown'};
  const f=await fixture(t,{hash:'#harmony',rpc(name){
    if(name==='pajang_assessment_matches')return {data:clone({items:[peer],total:1,next:null}),error:null};
  }});
  await wait(()=>f.cards().length===1);
  assert.equal(f.cards()[0].querySelector('.assessment-combined-score'),null);
  assert.equal(f.cards()[0].querySelector('.match-score-unknown').textContent,'알아가는 중');
  assert.doesNotMatch(f.cards()[0].textContent,/\d+\s*점/);expectNoAnswerCounts(f.cards()[0]);
});

test('gender filtering re-reads the unified matching endpoint and preserves its ranking',async t=>{
  const f=await fixture(t,{hash:'#harmony'});
  await wait(()=>f.cards().length===2);
  f.w.document.querySelector('#matches input[value="female"]').click();
  await wait(()=>f.assessmentMatchCalls().some(call=>call.args.p_gender==='female')&&f.cards().length===1);
  assert.deepEqual(names(f),['은하']);
  expectScore(f.cards()[0],matchDisplaySamples.first);
  assert.deepEqual(f.assessmentMatchCalls().at(-1).args,{p_gender:'female',p_offset:0});
  f.w.document.querySelector('#matches input[value="all"]').click();
  await wait(()=>f.cards().length===2);
  assert.deepEqual(names(f),['은하','단비']);
  assert.equal(f.matchCalls().length,0);
});

test('the answer feed retains its percentage and compatibility sort without visible or tooltip answer counts',async t=>{
  const f=await fixture(t,{hash:'#harmony'});
  await wait(()=>f.tabs().length>1);f.tabs()[1].click();
  await wait(()=>f.tabs()[1].getAttribute('aria-selected')==='true');
  const feedSort=f.w.document.querySelector('select[aria-label="선택 정렬"]');
  assert.deepEqual([...feedSort.options].map(option=>option.textContent),['최신순','궁합순','같은 지역순']);
  const setter=Object.getOwnPropertyDescriptor(f.w.HTMLSelectElement.prototype,'value').set;
  setter.call(feedSort,'match');
  feedSort.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  await wait(()=>f.calls.some(call=>call.name==='pajang_balance_feed'&&call.args.p_order==='match'));
  await wait(()=>f.w.document.querySelectorAll('#answers .choicecard:not(.mycard)').length===2);
  const badge=f.w.document.querySelector('#answers .choicecard:not(.mycard) .match-badge');
  assert.match(badge.textContent,/가치관 80% 일치/);
  assert.equal(badge.textContent.replace(/\s+/g,''),'가치관80%일치');
  for(const item of f.w.document.querySelectorAll('#answers .match-badge')){
    assert.equal(item.querySelector('em'),null);
    expectNoAnswerCounts(item);
  }
});

test('the assessment entry exposes all ten source-backed tests in the appropriate categories',async t=>{
  const f=await fixture(t);
  [...f.w.document.querySelectorAll('.station-nav a')].find(link=>link.textContent==='검사').click();
  const panel=()=>f.w.document.querySelector('.assessments-page');
  const titles=()=>[...panel().querySelectorAll('.assessment-card h3')].map(item=>item.textContent);
  const category=label=>[...panel().querySelectorAll('.assessment-categories button')]
    .find(button=>button.textContent===label);
  await wait(()=>panel()?.hidden===false&&titles().length===2);
  assert.equal(f.w.document.querySelector('.today-page').hidden,true,'성향검사 has its own destination');
  assert.equal(f.w.document.querySelector('#feed-tab-intro'),null,'the 검사 page opens the assessment hub directly');
  assert.deepEqual([...panel().querySelectorAll('.assessment-categories button')].map(button=>button.textContent.replace(/ \d+$/,'')),
    ['성격','관계','감정','성인 취향','마음 건강','내 결과']);
  assert.deepEqual(titles(),['16유형 성격검사','빅파이브 성격']);
  const allTitles=[...titles()];
  const typeCard=[...panel().querySelectorAll('.assessment-card')].find(card=>card.querySelector('h3').textContent==='16유형 성격검사');
  assert.match(typeCard.querySelector('.assessment-card-meta').textContent,/40문항/);
  category('관계').click();
  await wait(()=>titles()[0]==='사랑 주고받기');
  assert.deepEqual(titles(),['사랑 주고받기','용서와 화해']);allTitles.push(...titles());
  category('감정').click();
  await wait(()=>titles()[0]==='기쁨과 애정 표현');
  assert.deepEqual(titles(),['기쁨과 애정 표현','내 감정 알아차리기','감정과 논리의 선택']);allTitles.push(...titles());
  category('성인 취향').click();
  await wait(()=>titles().length===1);
  assert.deepEqual(titles(),['SM 성향검사']);allTitles.push(...titles());
  assert.match(panel().querySelector('.assessment-card-meta').textContent,/48문항/);
  category('마음 건강').click();
  await wait(()=>titles().length===2);
  assert.deepEqual(titles(),['우울 증상 점검 · PHQ-9','불안 증상 점검 · GAD-7']);allTitles.push(...titles());
  assert.equal(allTitles.length,10,'all ten source-backed tests remain available across the five test categories');
  assert.equal(new Set(allTitles).size,10,'a test appears in exactly one category');
  assert.ok([...panel().querySelectorAll('.assessment-card-meta')].every(item=>item.textContent.includes('나만 보기')));
  assert.equal(f.w.document.querySelector('select[aria-label="자기소개 정렬"]'),null);
  assert.equal(f.calls.some(call=>call.name==='pajang_intros_list'),false);
  category('성격').click();
  await wait(()=>titles().length===2&&titles()[0]==='16유형 성격검사');
  [...panel().querySelectorAll('.assessment-card')]
    .find(card=>card.querySelector('h3').textContent==='빅파이브 성격').querySelector('button').click();
  await wait(()=>panel().querySelector('.assessment-introduction'));
  assert.equal(panel().querySelector('.assessment-introduction h3').textContent,'빅파이브 성격');
  assert.match(panel().querySelector('.assessment-meta').textContent,/50문항/);
  assert.equal(panel().querySelector('.assessment-introduction .assessment-source a').href,'https://ipip.ori.org/newBigFive5broadKey.htm');
});

test('a unified match signal needs no today answer and spends exactly one free signal for its owner',async t=>{
  const f=await fixture(t,{hash:'#harmony',quiet:true});
  await wait(()=>f.cards().length===2);
  assert.equal(f.state.me.body,undefined);
  assert.equal(f.state.remaining,2);
  cardFor(f,'은하').querySelector('.sendlink').click();
  await wait(()=>f.assessmentSignalCalls().length===1);
  assert.equal(f.w.document.querySelector('dialog[open] #editor'),null,'the card sends in one action');
  assert.deepEqual(f.assessmentSignalCalls()[0].args,{p_peer:'pajang-a',p_note:'',p_person:'pajang-me'});
  assert.equal(f.signalCalls().length,0,'unified matches keep the ownership-checked signal endpoint');
  await wait(()=>f.w.document.querySelector('.toast'));
  assert.match(f.w.document.querySelector('.toast').textContent,/남은 신호 1개/);
  assert.equal(f.state.remaining,1);
  assert.equal(f.state.freeRemaining,1);
  assert.equal(f.state.paidRemaining,0);
  assert.deepEqual(f.state.signals.map(signal=>({src:signal.src,dst:signal.dst,note:signal.note})),
    [{src:'pajang-me',dst:'pajang-a',note:''}]);
  await wait(()=>cardFor(f,'은하')?.querySelector('.sendlink').textContent.includes('보낸 신호 취소'));
  const cancel=cardFor(f,'은하').querySelector('.sendlink');
  assert.equal(cancel.disabled,false);
  cancel.click();
  await wait(()=>f.w.document.querySelector('dialog[open]')?.textContent.includes('보낸 신호를 취소할까요?'));
  assert.match(f.w.document.querySelector('dialog[open]').textContent,/반환되지 않아요/);
  assert.equal(f.state.remaining,1,'opening the cancellation dialog does not spend or refund a signal');
  assert.equal(f.calls.some(call=>call.name==='pajang_balance_vote'),false);
});

test('the peer profile repeats the combined score and renders source metadata without an owner catalog',async t=>{
  const f=await fixture(t,{hash:'#harmony'});
  await wait(()=>f.cards().length===2);
  cardFor(f,'은하').querySelector('.person').click();
  await wait(()=>f.w.document.querySelector('dialog[open] .assessment-peer-test'));
  const dialog=f.w.document.querySelector('dialog[open]');
  expectScore(dialog,matchDisplaySamples.first);
  assert.equal(dialog.querySelector('.assessment-combined-score').textContent,
    cardFor(f,'은하').querySelector('.assessment-combined-score').textContent);
  assert.equal(dialog.querySelector('.assessment-combined-details'),null);
  expectNoAnswerCounts(dialog);
  assert.equal(dialog.querySelector('.match-sheet'),null);
  assert.equal(f.calls.some(call=>call.name==='pajang_match_of'),false,'the removed profile comparison does not fetch another score');
  assert.ok(f.calls.some(call=>call.name==='pajang_assessment_peer'&&call.args.p_peer==='pajang-a'));
  const publicResult=dialog.querySelector('.assessment-peer-test');
  assert.equal(publicResult.querySelector('summary').textContent,'사랑 주고받기');
  publicResult.querySelector('summary').click();
  await wait(()=>publicResult.open);
  assert.equal(publicResult.querySelector('h4').textContent,'사랑을 표현하고 받아들이기');
  const meter=publicResult.querySelector('meter');
  assert.equal(meter.value,21);
  assert.equal(meter.min,9);
  assert.equal(meter.max,45);
  assert.match(publicResult.querySelector('.assessment-score-ends').textContent,/표현·수용에 어려움 · 9점.*표현·수용이 편안함 · 45점/);
  assert.equal(publicResult.querySelector('.assessment-source a').href,'https://ipip.ori.org/newVIAKey.htm');
  const directions=dialog.querySelector('.assessment-peer-comparison');
  assert.equal(directions.getAttribute('aria-label'),'양쪽 입장의 궁합');
  assert.equal(directions.querySelector('p').textContent,
    `내 입장 ${matchDisplaySamples.mine}점 · 상대 입장 ${matchDisplaySamples.peer}점`);
  assert.equal(dialog.querySelectorAll('.assessment-peer-comparison').length,1,
    'only the two public directional totals are compared, without calculation detail');
  assert.match(dialog.textContent,/신호 보내기|보낸 신호 확인/);
});
