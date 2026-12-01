const assert=require('node:assert/strict');
const test=require('node:test');
const {wait,fixture}=require('./pajang-today-fixture.cjs');

async function openAnswerComparison(f){
  const button=[...f.w.document.querySelectorAll('.assessment-match-mode button')]
    .find(item=>item.textContent==='답변 비교');
  assert.ok(button,'the existing answer comparison has an explicit entry');
  button.click();
  await wait(()=>f.matchCalls().length>0&&f.cards()[0]?.querySelector('.match-activity')?.textContent.startsWith('속마음 · '));
  assert.equal(button.getAttribute('aria-pressed'),'true');
}

test('the today screen defaults to shared assessment comparisons without a relationship percentage',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  const [first,second]=f.cards();
  assert.match(first.textContent,/은하/);
  assert.match(first.querySelector('.assessment-match-shared').textContent,/함께 공개한 검사 1개/);
  assert.match(first.querySelector('.assessment-match-reasons').textContent,/사랑을 표현하고 받아들이기 · 나 27 \/ 상대 27점/);
  assert.match(second.querySelector('.assessment-match-reasons').textContent,/나 27 \/ 상대 33점/);
  assert.equal(first.querySelector('.match-badge'),null);
  assert.doesNotMatch(first.textContent,/\d+%/);
  assert.equal(first.querySelector('.match-activity').textContent,'공개한 성향검사 1개를 함께 비교했어요.');
  assert.equal(first.querySelector('.match-when').textContent,'오늘 활동');
  assert.ok(first.querySelector('.sendlink'));
  assert.match(f.w.document.querySelector('#matches .balance-foot').textContent,/연애 성공률을 예측하지 않아요/);
  assert.equal(f.w.document.querySelector('.assessment-match-mode button[aria-pressed="true"]').textContent,'성향 추천');
  assert.equal(f.w.document.querySelector('select[aria-label="활동 회원 정렬"]'),null);
  assert.deepEqual(f.assessmentMatchCalls()[0].args,{p_gender:'all',p_offset:0});
  assert.equal(f.matchCalls().length,0,'the default does not request the older answer-comparison endpoint');
  assert.equal(f.w.document.querySelector('.match-next').textContent.includes('오늘의 질문 보기'),true);
});

test('answer comparison retains recently active members and the exact value-compatibility badge',async t=>{
  const f=await fixture(t);
  await openAnswerComparison(f);
  const [first,second]=f.cards();
  assert.match(first.textContent,/은하/);
  const badge=first.querySelector('.match-badge');
  assert.match(badge.textContent,/가치관 80% 일치/);
  assert.match(badge.textContent,/5문항/);
  assert.equal(badge.title,'함께 답한 질문 5개 기준');
  assert.match(first.querySelector('.match-activity').textContent,/^속마음 · /);
  assert.ok(first.querySelector('.sendlink'));
  assert.equal(first.querySelector('.match-when').textContent,'오늘 활동');
  assert.match(second.querySelector('.match-badge').textContent,/아직 비교 전/);
  assert.match(second.querySelector('.match-activity').textContent,/^자기소개 · /);
  assert.equal(f.w.document.querySelector('.match-next').textContent.includes('오늘의 질문 보기'),true);
  assert.deepEqual(f.matchCalls()[0].args,{p_gender:'all',p_order:'match',p_offset:0});
});

test('a member without a common question says so instead of showing 0 percent',async t=>{
  const f=await fixture(t);
  await openAnswerComparison(f);
  const second=f.cards()[1];
  const quiet=second.querySelector('.match-badge.empty');
  assert.ok(quiet,'a pair with no shared question keeps the dashed pill');
  assert.equal(quiet.textContent,'아직 비교 전');
  assert.doesNotMatch(quiet.textContent,/0%/);
});

test('the board re-reads in activity order when the member picks 최근 활동순',async t=>{
  const f=await fixture(t);
  await openAnswerComparison(f);
  const select=f.w.document.querySelector('select[aria-label="활동 회원 정렬"]');
  assert.deepEqual([...select.options].map(option=>option.textContent),['궁합순','최근 활동순']);
  const setter=Object.getOwnPropertyDescriptor(f.w.HTMLSelectElement.prototype,'value').set;
  setter.call(select,'latest');
  select.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  await wait(()=>f.matchCalls().some(call=>call.args.p_order==='latest'));
});

test('the answer feed keeps its compatibility sort and the former intro tab opens the assessment hub',async t=>{
  const f=await fixture(t);
  await openAnswerComparison(f);
  const feedSort=f.w.document.querySelector('select[aria-label="선택 정렬"]');
  assert.deepEqual([...feedSort.options].map(option=>option.textContent),['최신순','궁합순','같은 지역순']);
  const setter=Object.getOwnPropertyDescriptor(f.w.HTMLSelectElement.prototype,'value').set;
  setter.call(feedSort,'match');
  feedSort.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  await wait(()=>f.calls.some(call=>call.name==='pajang_balance_feed'&&call.args.p_order==='match'));
  await wait(()=>f.w.document.querySelectorAll('#answers .choicecard:not(.mycard)').length===2);
  const card=f.w.document.querySelector('#answers .choicecard:not(.mycard)');
  assert.match(card.querySelector('.match-badge').textContent,/가치관 80% 일치/);
  assert.match(card.querySelector('.match-badge').textContent,/5문항/);
  const assessmentTab=f.w.document.querySelector('#feed-tab-intro');
  assert.equal(assessmentTab.textContent,'성향검사');
  assessmentTab.click();
  await wait(()=>f.w.document.querySelector('#feed-panel-intro').hidden===false
    &&f.w.document.querySelectorAll('#feed-panel-intro .assessment-card').length===6);
  assert.ok(f.calls.some(call=>call.name==='pajang_assessments'));
  assert.deepEqual([...f.w.document.querySelectorAll('#feed-panel-intro .assessment-card h3')].map(item=>item.textContent),
    ['빅파이브 성격','사랑 주고받기','용서와 화해','기쁨과 애정 표현','내 감정 알아차리기','감정과 논리의 선택']);
  assert.equal(f.w.document.querySelector('select[aria-label="자기소개 정렬"]'),null);
  assert.equal(f.calls.some(call=>call.name==='pajang_intros_list'),false,'the removed intro board is not loaded');
  f.w.document.querySelector('#feed-panel-intro .assessment-card button').click();
  await wait(()=>f.w.document.querySelector('.assessment-introduction'));
  assert.equal(f.w.document.querySelector('.assessment-introduction h3').textContent,'빅파이브 성격');
  assert.match(f.w.document.querySelector('.assessment-meta').textContent,/50문항/);
  assert.equal(f.w.document.querySelector('.assessment-introduction .assessment-source a').href,'https://ipip.ori.org/newBigFive5broadKey.htm');
});

test('a signal goes out from an activity card without today\'s answer and spends one free signal',async t=>{
  const f=await fixture(t);
  await openAnswerComparison(f);
  f.cards()[0].querySelector('.sendlink').click();
  await wait(()=>f.w.document.querySelector('dialog[open] #editor'));
  const dialog=f.w.document.querySelector('dialog[open]');
  assert.match(dialog.textContent,/최근 활동/);
  assert.match(dialog.textContent,/그쪽이 더 솔직해 보여서요/);
  const note=dialog.querySelector('#editor');
  const setNote=Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set;
  setNote.call(note,'같이 걷고 싶어요');
  note.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  await wait(()=>!dialog.querySelector('form button').disabled);
  dialog.querySelector('form').requestSubmit();
  await wait(()=>f.signalCalls().length===1);
  assert.deepEqual(f.signalCalls()[0].args,{p_peer:'pajang-a',p_note:'같이 걷고 싶어요'});
  await wait(()=>f.w.document.querySelector('.toast'));
  assert.match(f.w.document.querySelector('.toast').textContent,/남은 신호 1개/);
});

test('the profile keeps the answer badge and renders inline public assessment metadata',async t=>{
  const f=await fixture(t);
  await openAnswerComparison(f);
  f.cards()[0].querySelector('.person').click();
  await wait(()=>f.w.document.querySelector('dialog[open] .match-sheet'));
  const sheet=f.w.document.querySelector('dialog[open] .match-sheet');
  assert.match(sheet.textContent,/가치관 80% 일치/);
  assert.match(sheet.textContent,/5문항/);
  assert.ok(f.calls.some(call=>call.name==='pajang_match_of'&&call.args.p_peer==='pajang-a'));
  await wait(()=>f.w.document.querySelector('dialog[open] .assessment-peer-test'));
  assert.ok(f.calls.some(call=>call.name==='pajang_assessment_peer'&&call.args.p_peer==='pajang-a'));
  const publicResult=f.w.document.querySelector('dialog[open] .assessment-peer-test');
  assert.equal(publicResult.querySelector('summary').textContent,'사랑 주고받기');
  publicResult.querySelector('summary').click();
  await wait(()=>publicResult.open);
  assert.equal(publicResult.querySelector('h4').textContent,'사랑을 표현하고 받아들이기');
  const meter=publicResult.querySelector('meter');
  assert.equal(meter.value,27);
  assert.equal(meter.min,9);
  assert.equal(meter.max,45);
  assert.match(publicResult.querySelector('.assessment-score-ends').textContent,/표현·수용에 어려움 · 9점.*표현·수용이 편안함 · 45점/);
  assert.equal(publicResult.querySelector('.assessment-source a').href,'https://ipip.ori.org/newVIAKey.htm');
  assert.match(f.w.document.querySelector('dialog[open] .assessment-peer-comparison').textContent,/사랑 주고받기.*나 27 \/ 상대 27점/);
  assert.match(f.w.document.querySelector('dialog[open]').textContent,/신호 보내기|보낸 신호 확인/);
});

