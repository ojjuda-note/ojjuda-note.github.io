const assert=require('node:assert/strict');
const test=require('node:test');
const {wait,fixture}=require('./pajang-today-fixture.cjs');

// 울림은 두 탭이다: 어울리는 사람, 질문 답변. 질문 답변은 한 번에 한 질문의
// 답변만 보여 주고, 지난 질문으로 가는 길은 질문 선택 단추 하나뿐이다.
const openAnswers=async f=>{
  f.tabs()[1].click();
  await wait(()=>f.tabs()[1].getAttribute('aria-selected')==='true');
};
const openPicker=async f=>{
  f.picker().click();
  await wait(()=>f.w.document.querySelector('.answer-picker'));
};
const closed=async f=>wait(()=>!f.w.document.querySelector('dialog[open]'),'the sheet closes');
const board=f=>f.w.document.querySelector('.answer-board');

test('울림 is two tabs and keeps one question board on screen',async t=>{
  const f=await fixture(t,{hash:'#harmony'});
  await wait(()=>f.cards().length===2);
  assert.deepEqual(f.tabs().map(tab=>tab.textContent),['어울리는 사람','질문 답변']);
  assert.equal(f.tabs()[0].getAttribute('aria-selected'),'true');

  const harmony=f.w.document.querySelector('.harmony-page');
  assert.equal(harmony.hidden,false);
  assert.equal(harmony.querySelector('.balance-hero'),null,'writing stays on today');
  assert.equal(f.w.document.querySelector('#harmony-panel-people').hidden,false);
  assert.equal(f.w.document.querySelector('#harmony-panel-answers').hidden,true);
  // The long strip of date chips, the calendar picker and the arrow bar are gone.
  assert.equal(f.w.document.querySelector('.today-pager, .pager-tabs, .pager-step, .pager-date-picker, .pager-more'),null);
  assert.equal(f.w.document.querySelector('.feed-tabs'),null);

  await openAnswers(f);
  assert.equal(new URL(f.w.location.href).hash,'#answers');
  assert.equal(f.w.document.querySelector('#harmony-panel-people').hidden,true);
  assert.equal(f.w.document.querySelectorAll('.answer-board > *').length,1,'one board at a time');
  await wait(()=>f.w.document.querySelector('.answer-board .cardgrid .choicecard'));
  assert.ok(f.w.document.querySelector('.answer-board .cardgrid .choicecard.mycard'),
    'my own choice leads the board');
  assert.match(f.picker().textContent,/오늘 오후/);
  assert.match(f.picker().textContent,/질문 고르기/);

  [...f.w.document.querySelectorAll('.station-nav a')].find(link=>link.textContent==='오늘').click();
  await wait(()=>f.w.document.querySelector('.today-page')?.hidden===false);
  assert.ok(f.w.document.querySelector('.today-page .balance-hero'));
  assert.equal(f.w.document.querySelector('.harmony-page').hidden,true);
  assert.equal(f.w.document.querySelector('.today-page .today-pager'),null);
});

test('the picker names each 오전·오후 question and turns the board',async t=>{
  const f=await fixture(t,{hash:'#answers'});
  await wait(()=>f.w.document.querySelector('.answer-board .choicecard'));
  await openPicker(f);
  const groups=[...f.w.document.querySelectorAll('.answer-picker-group')];
  assert.deepEqual(groups.map(group=>group.querySelector('.answer-picker-day').textContent),
    ['오늘','어제','11.28 (토)']);
  assert.match(groups[0].textContent,/오늘의 질문/,'today names the question it is showing');
  assert.match(groups[1].textContent,/오전/);
  assert.match(groups[2].textContent,/연인과 다툰 날/,'a past day names its question');
  const now=f.w.document.querySelector('.answer-option.now');
  assert.equal(now.dataset.day,'2026-11-30');
  assert.match(now.textContent,/보는 중/);

  f.w.document.querySelector('[data-day="2026-11-29"]').click();
  await closed(f);
  assert.match(f.picker().textContent,/어제 오전/);
  const past=board(f);
  assert.ok(past,'the day keeps one board');
  await wait(()=>past.querySelector('.answercard'));
  assert.match(past.querySelector('.feed-question b').textContent,/지난 밸런스/);
  assert.equal(f.w.document.querySelectorAll('.answer-board').length,1,'one page track is not kept behind the board');

  await openPicker(f);
  assert.equal(f.w.document.querySelector('.answer-option.now').dataset.day,'2026-11-29');
  // Back closes the sheet and leaves the given answer in place.
  f.w.history.back();
  await closed(f);
  assert.equal(new URL(f.w.location.href).hash,'#answers');
  assert.match(f.picker().textContent,/어제 오전/);
});

// Midnight with today's question still unanswered must not lock the page: the
// empty board explains itself and every past question stays one tap away.
test('a member who has not answered today keeps every question open',async t=>{
  const f=await fixture(t,{hash:'#answers',quiet:true});
  await wait(()=>f.w.document.querySelector('.answer-board .deck-empty'));
  assert.equal(f.state.me.body,undefined,'the fixture member has not answered today');
  const quiet=board(f).querySelector('.deck-empty');
  assert.doesNotMatch(quiet.textContent,/답해야|잠겼|볼 수 없/);
  assert.equal(quiet.querySelectorAll('button').length,2,'the empty day points to the question and the past days');

  quiet.querySelectorAll('button')[1].click();
  await wait(()=>f.w.document.querySelector('.answer-picker'));
  assert.ok(f.w.document.querySelector('[data-day="2026-11-29"]'),'past questions are listed');
  f.w.document.querySelector('[data-day="2026-11-29"]').click();
  await closed(f);
  const day=board(f);
  await wait(()=>day.querySelectorAll('.answercard').length===1);
  assert.match(day.querySelector('.feed-question b').textContent,/지난 밸런스/);

  [...f.w.document.querySelectorAll('.station-nav a')].find(link=>link.textContent==='오늘').click();
  await wait(()=>f.w.document.querySelector('.today-page')?.hidden===false);
  assert.ok(f.w.document.querySelector('.balance-hero .balance-choice'),'the choices are ready to answer');
  assert.equal(f.w.document.querySelector('.harmony-page').hidden,true);
  assert.equal(f.state.me.body,undefined);
});

test('a past question shows its own tally and answers without a second swipe track',async t=>{
  const f=await fixture(t,{hash:'#answers'});
  await wait(()=>f.w.document.querySelector('.answer-board .choicecard'));
  await openPicker(f);
  f.w.document.querySelector('[data-day="2026-11-29"]').click();
  await closed(f);
  const day=board(f);
  await wait(()=>day.querySelectorAll('.answercard').length===1);
  // A past question is drawn with the same pieces as today: the pastel question
  // card, its tag, and choice rows with their honest small-sample counts.
  assert.match(day.querySelector('.feed-question-meta').textContent,/2026\.11\.29/);
  assert.match(day.querySelector('.feed-question-tag').textContent,/오전 질문|오후 질문/);
  assert.match(day.querySelector('.deck-results').textContent,/B.*2명/,'the day keeps its own participant counts');
  assert.doesNotMatch(day.querySelector('.deck-results').textContent,/%/,'small samples do not show percentages');
  const card=day.querySelector('.answercard');
  assert.match(card.querySelector('.person strong').textContent,/은하/);
  assert.match(card.querySelector('.choice-badge').textContent,/^B/);
  assert.equal(f.w.document.querySelectorAll('.today-pager, .balance-deck-track').length,0);

  await openPicker(f);
  f.w.document.querySelector('[data-day="2026-11-28"]').click();
  await closed(f);
  const older=board(f);
  await wait(()=>older.querySelectorAll('.answercard').length===1);
  assert.match(older.querySelector('.feed-question b').textContent,/연인과 다툰 날/);
  assert.match(older.querySelector('.feed-question-tag').textContent,/오후 질문/,'the card names the window it reads');
  assert.match(older.querySelector('.answercard .quote').textContent,/혼자 시간을/);
  assert.ok(!older.querySelector('.sendlink'),'my own answer cannot signal myself');
  assert.match(older.querySelector('.own-mark').textContent,/내 답변/);
});

// The list used to stop after a handful of days. Older questions are a request,
// not a wall: the sheet carries a quiet way back, and a day is read only when
// its answer is actually chosen.
test('the picker reaches older days on request without reading them in advance',async t=>{
  const back=(days)=>{
    const out=[];
    for(let index=0;index<days;index++){
      const day=new Date(Date.parse('2026-11-30T00:00:00Z')-index*86400000).toISOString().slice(0,10);
      out.push({day,kind:'balance',questionIndex:(index%4)+1,answers:1,
        choices:[{index:0,count:1},{index:1,count:0},{index:2,count:0},{index:3,count:0}],
        questions:[],windows:[{slot:'pm',kind:'balance',questionIndex:(index%4)+1,
          question:'질문 '+day,count:1,mine:{choice:0}}],mine:{choice:0}});
    }
    return out;
  };
  const f=await fixture(t,{hash:'#answers',pickDays:back(30)});
  await wait(()=>f.w.document.querySelector('.answer-board'),'the answers board opens');
  await openPicker(f);
  const groups=()=>[...f.w.document.querySelectorAll('.answer-picker-group')];
  await wait(()=>groups().length===8,'the sheet starts with the newest few days');
  const pickCalls=()=>f.calls.filter(call=>call.name==='pajang_pick_days');
  assert.equal(pickCalls().at(-1).args.p_days,8);
  const more=f.w.document.querySelector('.answer-more');
  assert.ok(more,'a quiet way back is offered');
  more.click();
  await wait(()=>pickCalls().at(-1).args.p_days===28,'asking again reaches further back');
  await wait(()=>groups().length===28);
  assert.equal(f.calls.filter(call=>call.name==='pajang_pick_day').length,0,
    'no past question is read before it is chosen');
  f.w.document.querySelectorAll('.answer-more').length&&f.w.document.querySelector('.answer-more').click();
  await wait(()=>pickCalls().at(-1).args.p_days===48);
  await wait(()=>f.w.document.querySelector('.answer-more')===null,'the end of the list drops the link');
  const options=[...f.w.document.querySelectorAll('.answer-option')];
  options.at(-1).click();
  await closed(f);
  await wait(()=>f.calls.some(call=>call.name==='pajang_pick_day'),'choosing a day reads just that day');
  assert.equal(f.calls.filter(call=>call.name==='pajang_pick_day').length,1);
});

// A list window's count excludes me (and blocked members), while the anonymous
// tally includes every vote. The participation label must use the denominator
// of the results being displayed, even when the detailed feed has one row.
for(const scenario of [
  {name:'my only vote',choice:1,counts:[0,1,0],participants:1,display:['0명','1명','0명']},
  {name:'my only vote at choice zero',choice:0,counts:[1,0,0],participants:1,display:['1명','0명','0명']},
  {name:'a newer tally including a blocked vote',choice:0,counts:[1,1,0],participants:2,display:['1명','1명','0명']},
  {name:'five votes keep percentages',choice:0,counts:[3,2,0],participants:5,display:['60%','40%','0%']},
])test('past balance participation matches its displayed tally: '+scenario.name,async t=>{
  const day='2026-12-01';
  const tally=counts=>counts.map((count,index)=>({index,count}));
  const mine={choice:scenario.choice,skipped:false};
  const balance={slot:'am',kind:'balance',questionIndex:335,
    question:'나이가 들면 더 중요한 것은?',choiceLabels:['건강','함께할 사람','경제적인 여유']};
  const morning={slot:'am',kind:'question',questionIndex:null,question:'예전에 남긴 오전 질문'};
  const afternoon={slot:'pm',kind:'question',questionIndex:null,question:'예전에 남긴 오후 질문'};
  const listedWindows=[{...balance,count:0,mine},
    {...morning,count:0,mine:{answered:true}},{...afternoon,count:4,mine:{answered:false}}];
  const listed={day,kind:'mixed',questionIndex:335,answers:4,questions:[],mine,
    choices:tally([0,0,0].map((_,index)=>index===scenario.choice?1:0)),windows:listedWindows};
  const own={id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,
    sent:false,received:false,at:Date.parse(day+'T01:00:00Z'),own:true,
    kind:'balance',slot:'am',choice:scenario.choice,reason:'그날의 선택'};
  const f=await fixture(t,{hash:'#answers',day:'2026-12-02',pickDays:[listed],
    rpc(name,args){
      if(name!=='pajang_pick_day')return;
      assert.equal(args.p_day,day);
      return {data:{day,today:'2026-12-02',kind:'mixed',questionIndex:335,
        choices:tally(scenario.counts),windows:[balance,morning,afternoon],questions:[],
        total:1,offset:0,next:null,items:[own]},error:null};
    }});
  await openPicker(f);
  await wait(()=>f.w.document.querySelector('[data-day="'+day+'"]'));
  [...f.w.document.querySelectorAll('[data-day="'+day+'"]')]
    .find(option=>option.textContent.includes('나이가 들면')).click();
  await closed(f);
  const slide=board(f);
  await wait(()=>slide.querySelector('.answercard.mycard'));
  const cards=[...slide.querySelectorAll('.pick-day-questions > .feed-question')];
  assert.equal(cards.length,3,'both historic morning question kinds and the afternoon remain');
  assert.equal(cards[0].querySelector('.feed-question-meta').textContent,
    '2026.12.01 · '+scenario.participants+'명 참여');
  assert.deepEqual([...cards[0].querySelectorAll('.balance-label > b')].map(node=>node.textContent),
    scenario.display,'the participant count and displayed values describe the same tally');
  const rows=[...cards[0].querySelectorAll('.balance-row')];
  assert.ok(rows[scenario.choice].classList.contains('mine'),'choice zero is still a real selected answer');
  assert.equal(cards[0].querySelectorAll('.balance-mine').length,1);
  assert.equal(slide.querySelectorAll('.answercard').length,1,'a hidden peer is not restored to the feed');
  assert.equal(cards[1].querySelector('.feed-question-meta').textContent,'2026.12.01 · 1명 참여',
    'the historic open-question count includes its own answer once');
  assert.equal(cards[2].querySelector('.feed-question-meta').textContent,'2026.12.01 · 4명 참여');
});

for(const scenario of [
  {name:'past question with only my answer',today:false,others:0},
  {name:'past question with my answer and a peer',today:false,others:1},
  {name:'today morning total already includes my answer',today:true,others:1},
  {name:'an explicit detail count already includes my answer',today:true,others:1,detailCount:2},
])test('open-question participation counts me once: '+scenario.name,async t=>{
  const day=scenario.today?'2026-12-02':'2026-12-01';
  const window={slot:'am',kind:'question',questionIndex:null,question:'하루 종일 일이 꼬인 날, 나는?'};
  const own={id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,
    sent:false,received:false,at:Date.parse(day+'T01:00:00Z'),own:true,
    kind:'question',slot:'am',question:window.question,body:'잠깐 쉬면서 마음을 정리해요.'};
  const items=[own,...(scenario.others?[{...own,id:'pajang-peer',name:'단비',own:false,
    body:'산책하고 돌아와서 다시 해봐요.'}]:[])]; 
  const listed={day,kind:'question',questionIndex:null,answers:scenario.others,questions:[],choices:[],
    windows:[{...window,count:scenario.others,mine:{answered:true}}],mine:{answered:true}};
  const f=await fixture(t,{hash:'#answers',day:'2026-12-02',slot:'pm',
    question:{id:1,kind:'balance',q:['오늘 오후 선택 질문']},pickDays:scenario.today?[]:[listed],
    rpc(name,args){
      if(name!=='pajang_pick_day')return;
      assert.equal(args.p_day,day);assert.equal(args.p_slot,'am');
      return {data:{day,today:'2026-12-02',kind:'question',questionIndex:null,choices:[],
        windows:[{...window,...(scenario.detailCount==null?{}:{count:scenario.detailCount})}],questions:[],
        total:items.length,offset:0,next:null,items},error:null};
    }});
  await openPicker(f);
  // 오늘 오전 is the earlier window of the day the state already stands on.
  const selector='[data-day="'+day+'"][data-slot="am"]';
  await wait(()=>f.w.document.querySelector(selector));
  f.w.document.querySelector(selector).click();
  await closed(f);
  const slide=board(f);
  await wait(()=>slide.querySelectorAll('.answercard').length===items.length);
  assert.equal(slide.querySelectorAll('.answercard.mycard').length,1);
  assert.equal(slide.querySelector('.feed-question-meta').textContent,
    day.replaceAll('-','.')+' · '+items.length+'명 참여');
});

