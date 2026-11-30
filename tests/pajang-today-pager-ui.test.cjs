const assert=require('node:assert/strict');
const test=require('node:test');
const {wait,fixture}=require('./pajang-today-fixture.cjs');

test('the page bar moves between the member board, today\'s question and past days',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  await wait(()=>f.tabs().length===4,'the deck adds one page per past day');
  assert.equal(f.slides().length,4);
  const [memberTab,questionTab,yesterdayTab,questionDayTab]=f.tabs();
  assert.equal(memberTab.textContent,'활동 회원(궁합순)');
  assert.equal(questionTab.textContent,'오늘 질문');
  assert.equal(yesterdayTab.textContent,'어제');
  assert.match(questionDayTab.textContent,/^11\.28 \(/);
  assert.equal(memberTab.getAttribute('aria-selected'),'true');
  assert.equal(f.w.document.querySelector('.pager-step[aria-label="이전 장"]').disabled,true);
  questionTab.click();
  await wait(()=>questionTab.getAttribute('aria-selected')==='true');
  assert.equal(memberTab.getAttribute('aria-selected'),'false');
  assert.equal(f.w.document.querySelector('.pager-step[aria-label="이전 장"]').disabled,false);
  assert.ok(f.w.document.querySelector('#today-slide-question .balance-hero'),
    'the question slide keeps the hero in place');
  f.w.document.querySelector('.pager-step[aria-label="이전 장"]').click();
  await wait(()=>memberTab.getAttribute('aria-selected')==='true');
});

test('a past day page shows its own question, tally and answers without a second swipe track',async t=>{
  const f=await fixture(t);
  await wait(()=>f.cards().length===2);
  await wait(()=>f.tabs().length===4);
  f.tabs()[2].click();
  await wait(()=>f.tabs()[2].getAttribute('aria-selected')==='true');
  const day=f.w.document.querySelector('#today-slide-2026-11-29');
  assert.ok(day,'yesterday has its own page');
  await wait(()=>day.querySelectorAll('.answercard').length===1);
  assert.match(day.querySelector('.deck-headrow time').textContent,/2026\.11\.29/);
  assert.match(day.querySelector('.deck-tally-legend').textContent,/67%/,'the day keeps its own percentages');
  const card=day.querySelector('.answercard');
  assert.match(card.querySelector('.person strong').textContent,/은하/);
  assert.match(card.querySelector('.choice-badge').textContent,/^B/);
  assert.equal(day.querySelectorAll('.today-pager, .balance-deck-track').length,0,
    'a day page never nests another horizontal swipe track');
  assert.equal(f.w.document.querySelectorAll('.today-pager').length,1,'one page track for the whole today screen');

  f.tabs()[3].click();
  await wait(()=>f.tabs()[3].getAttribute('aria-selected')==='true');
  const older=f.w.document.querySelector('#today-slide-2026-11-28');
  await wait(()=>older.querySelectorAll('.answercard').length===1);
  assert.match(older.querySelector('.deck-question').textContent,/연인과 다툰 날/);
  assert.match(older.querySelector('.answercard .quote').textContent,/혼자 시간을/);
  assert.ok(!older.querySelector('.sendlink'),'my own answer cannot signal myself');
  assert.match(older.querySelector('.own-mark').textContent,/내 답변/);
});
