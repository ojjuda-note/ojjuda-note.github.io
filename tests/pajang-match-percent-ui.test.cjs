const assert=require('node:assert/strict');
const test=require('node:test');
const {wait,fixture}=require('./pajang-today-fixture.cjs');

test('the today screen opens on recently active members ranked by value compatibility',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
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
  await wait(()=>f.cards().length===2);
  const second=f.cards()[1];
  second.querySelector('.match-badge');
  const quiet=second.querySelector('.match-badge.empty');
  assert.ok(quiet,'a pair with no shared question keeps the dashed pill');
  assert.equal(quiet.textContent,'아직 비교 전');
});

test('the board re-reads in activity order when the member picks 최근 활동순',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  const select=f.w.document.querySelector('select[aria-label="활동 회원 정렬"]');
  assert.deepEqual([...select.options].map(option=>option.textContent),['궁합순','최근 활동순']);
  const setter=Object.getOwnPropertyDescriptor(f.w.HTMLSelectElement.prototype,'value').set;
  setter.call(select,'latest');
  select.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  await wait(()=>f.matchCalls().some(call=>call.args.p_order==='latest'));
});

test('both boards offer 궁합순 and the feed cards carry the same badge',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  const feedSort=f.w.document.querySelector('select[aria-label="선택 정렬"]');
  assert.deepEqual([...feedSort.options].map(option=>option.textContent),['최신순','궁합순','같은 지역순']);
  const setter=Object.getOwnPropertyDescriptor(f.w.HTMLSelectElement.prototype,'value').set;
  setter.call(feedSort,'match');
  feedSort.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  await wait(()=>f.calls.some(call=>call.name==='pajang_balance_feed'&&call.args.p_order==='match'));
  await wait(()=>f.w.document.querySelectorAll('#answers .choicecard:not(.mycard)').length===2);
  const card=f.w.document.querySelector('#answers .choicecard:not(.mycard)');
  assert.match(card.querySelector('.match-badge').textContent,/가치관 80% 일치/);
  const introSort=f.w.document.querySelector('select[aria-label="자기소개 정렬"]');
  assert.deepEqual([...introSort.options].map(option=>option.textContent),['최신순','궁합순','같은 지역순']);
});

test('a signal goes out from an activity card without today\'s answer and spends one free signal',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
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

test('the profile sheet shows how the two of us line up',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  f.cards()[0].querySelector('.person').click();
  await wait(()=>f.w.document.querySelector('dialog[open] .match-sheet'));
  const sheet=f.w.document.querySelector('dialog[open] .match-sheet');
  assert.match(sheet.textContent,/가치관 80% 일치/);
  assert.ok(f.calls.some(call=>call.name==='pajang_match_of'&&call.args.p_peer==='pajang-a'));
  assert.match(f.w.document.querySelector('dialog[open]').textContent,/신호 보내기|보낸 신호 확인/);
});

