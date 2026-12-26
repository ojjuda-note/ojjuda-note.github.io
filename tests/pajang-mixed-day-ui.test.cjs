const assert=require('node:assert/strict');
const test=require('node:test');
const {wait,fixture}=require('./pajang-today-fixture.cjs');

// 2026-11-30 은 두 창 일정(오전 성향 질문 · 오후 연애 질문)과 새 선택 질문이
// 겹친 날이다. 한 창(slot)이 두 번 나오므로 화면은 슬롯만이 아니라 종류로도
// 구분해 그려야 한다(오전 선택 · 오전 질문). 질문은 하나씩만 펼쳐 보므로
// 오전을 고르면 오전의 두 종류가, 오후를 고르면 오후 질문만 보인다.
const balancePrompt='마음에 드는 사람이 생겼어요. 먼저 움직이는 쪽은?';
const amQuestion='중요한 발표를 앞두고 긴장될 때 무엇을 하면 도움이 되나요?';
const pmQuestion='썸 타는 사람에게 다른 사람이 “번호 좀 알려 주실래요?” 하고 물어요. 둘만 남으면 뭐라고 할 것 같아요?';
const windows=[
  {slot:'am',kind:'balance',questionIndex:334,question:balancePrompt,count:0,mine:{choice:1}},
  {slot:'am',kind:'question',questionIndex:null,question:amQuestion,count:1,mine:{answered:false}},
  {slot:'pm',kind:'question',questionIndex:null,question:pmQuestion,count:3,mine:{answered:true}}];
const rows=[
  {id:'pajang-a',name:'보리',region:'서울특별시',interest:'book',gender:'male',avatarId:9,
   sent:false,received:false,at:Date.parse('2026-11-30T00:35:45Z'),own:false,slot:'am',kind:'balance',
   choice:1,reason:'그날의 선택'},
  {id:'pajang-b',name:'누리',region:'서울특별시',interest:'walk',gender:'female',avatarId:12,
   sent:false,received:false,at:Date.parse('2026-11-30T02:05:27Z'),own:false,slot:'am',kind:'question',
   question:amQuestion,body:'속으로 내용을 읽어봐요.'},
  {id:'pajang-c',name:'하람',region:'서울특별시',interest:'book',gender:'male',avatarId:15,
   sent:false,received:false,at:Date.parse('2026-11-30T03:34:16Z'),own:false,slot:'pm',kind:'question',
   question:pmQuestion,body:'아직 사귀는 사이도 아니라서 그날은 웃어넘겼어요.'}];
const day='2026-11-30';

function dayPayload(slot){
  const inSlot=item=>!slot||item.slot===slot;
  return {day,today:'2026-12-01',kind:'mixed',questionIndex:334,
    choices:[{index:0,count:0},{index:1,count:1},{index:2,count:0},{index:3,count:0}],
    questions:[],windows:windows.filter(inSlot),total:rows.filter(inSlot).length,
    offset:0,next:null,items:rows.filter(inSlot)};
}

test('a day whose balance and open questions share a window keeps both kinds',async t=>{
  const errors=[];
  const original=console.error;
  console.error=(...args)=>{errors.push(args.map(String).join(' '));original(...args);};
  t.after(()=>{console.error=original;});
  const f=await fixture(t,{hash:'#answers',day:'2026-12-01',pickDays:[
    {day,kind:'mixed',questionIndex:334,answers:4,
     choices:[{index:0,count:0},{index:1,count:1},{index:2,count:0},{index:3,count:0}],
     windows,mine:{choice:1,skipped:false,reason:'그날의 선택',answered:true,body:'아직 사귀는 사이도 아니라서 그날은 웃어넘겼어요.'}}],
    rpc(name,args){
      if(name==='pajang_pick_day')return {data:dayPayload(args.p_slot),error:null};
    }});
  await wait(()=>f.picker());
  f.picker().click();
  await wait(()=>f.w.document.querySelector('[data-day="'+day+'"]'));
  // The sheet offers one row per window kind, so the two kinds of 오전 are named apart.
  const options=[...f.w.document.querySelectorAll('[data-day="'+day+'"]')];
  assert.equal(options.length,3);
  assert.deepEqual(options.map(option=>option.textContent.includes('마음에 드는 사람')),
    [true,false,false],'the choice question is its own row');
  [...options].find(option=>option.textContent.includes('마음에 드는 사람')).click();
  await wait(()=>!f.w.document.querySelector('dialog[open]'));

  const slide=f.w.document.querySelector('.answer-board');
  await wait(()=>slide.querySelectorAll('.answercard').length===2);
  const questions=[...slide.querySelectorAll('.feed-question')];
  assert.equal(questions.length,2,'the morning window keeps both kinds');
  assert.deepEqual(questions.map(item=>item.querySelector('.feed-question-tag').textContent),
    ['오전 선택 질문','오전 질문'],'the same window is told apart by its kind');
  assert.match(questions[0].querySelector('.deck-question').textContent,/마음에 드는 사람/);
  assert.match(questions[1].querySelector('.deck-question').textContent,/중요한 발표를 앞두고/);
  assert.match(slide.querySelector('.deck-results').textContent,/B.*1명/,'the choice tally stays on the day');
  assert.doesNotMatch(slide.querySelector('.deck-results').textContent,/%/,'one vote does not display a percentage');

  const cards=[...slide.querySelectorAll('.answercard')];
  assert.equal(cards.filter(card=>card.classList.contains('textcard')).length,1);
  assert.equal(cards.filter(card=>card.classList.contains('choicecard')).length,1);
  assert.match(cards.find(card=>card.classList.contains('choicecard')).querySelector('.choice-badge').textContent,/^B/);
  assert.match(cards.find(card=>card.classList.contains('textcard')).querySelector('.quote').textContent,
    /속으로 내용을 읽어봐요/);
  assert.equal(errors.filter(line=>/same key|unique "key"/.test(line)).length,0,
    'the two windows of one slot never share a React key');
});

test('the afternoon of the same day is its own question and answer list',async t=>{
  const f=await fixture(t,{hash:'#answers',day:'2026-12-01',pickDays:[
    {day,kind:'mixed',questionIndex:334,answers:4,choices:[],windows,
     mine:{choice:1,answered:true,body:'아직 사귀는 사이도 아니라서 그날은 웃어넘겼어요.'}}],
    rpc(name,args){
      if(name==='pajang_pick_day')return {data:dayPayload(args.p_slot),error:null};
    }});
  await wait(()=>f.picker());
  f.picker().click();
  await wait(()=>f.w.document.querySelector('[data-day="'+day+'"][data-slot="pm"]'));
  f.w.document.querySelector('[data-day="'+day+'"][data-slot="pm"]').click();
  await wait(()=>!f.w.document.querySelector('dialog[open]'));
  const slide=f.w.document.querySelector('.answer-board');
  await wait(()=>slide.querySelectorAll('.answercard').length===1);
  const questions=[...slide.querySelectorAll('.feed-question')];
  assert.equal(questions.length,1);
  assert.equal(questions[0].querySelector('.feed-question-tag').textContent,'오후 질문');
  assert.match(questions[0].querySelector('.deck-question').textContent,/썸 타는 사람/);
  assert.match(slide.querySelector('.answercard .quote').textContent,/아직 사귀는 사이도 아니라서/);
});

