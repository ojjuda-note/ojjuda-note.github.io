const assert=require('node:assert/strict');
const test=require('node:test');
const {wait,fixture}=require('./pajang-today-fixture.cjs');

// Today owns the question and assessments. The separate harmony destination
// owns one deck of recommendations, current windows and past days.
test('harmony owns one deck and keeps today writing outside its pages',async t=>{
  const f=await fixture(t,{hash:'#harmony'});
  await wait(()=>f.cards().length===2);
  await wait(()=>f.tabs().length===4,'the deck adds one page per past day');
  assert.equal(f.slides().length,4);

  const [memberTab,todayTab,yesterdayTab,questionDayTab]=f.tabs();
  assert.equal(memberTab.textContent,'어울리는 사람');
  assert.equal(todayTab.textContent,'오늘 오후');
  assert.equal(yesterdayTab.textContent,'어제');
  assert.match(questionDayTab.textContent,/^11\.28 \(/);
  assert.equal(memberTab.getAttribute('aria-selected'),'true');

  const harmony=f.w.document.querySelector('.harmony-page');
  assert.equal(harmony.hidden,false);
  assert.equal(harmony.querySelector('.balance-hero'),null,'writing stays on today');
  assert.equal(f.w.document.querySelector('.feed-tabs'),null,'retired top-level tabs are removed');
  assert.equal(f.w.document.querySelectorAll('.today-pager').length,1,'one swipe track for the deck');
  assert.equal(f.w.document.querySelector('.pager-step[aria-label="이전 장"]').disabled,true);

  todayTab.click();
  await wait(()=>todayTab.getAttribute('aria-selected')==='true');
  assert.equal(f.w.document.querySelector('.pager-step[aria-label="이전 장"]').disabled,false);
  const answers=f.w.document.querySelector('#today-slide-today #answers');
  assert.ok(answers,'오늘 오후 is its own page under the tabs');
  await wait(()=>f.w.document.querySelectorAll('#today-slide-today .choicecard').length===3);
  assert.ok(f.w.document.querySelector('#today-slide-today .cardgrid .choicecard.mycard'),
    'my own choice leads the board on my page');

  f.w.document.querySelector('.pager-step[aria-label="이전 장"]').click();
  await wait(()=>memberTab.getAttribute('aria-selected')==='true');
  [...f.w.document.querySelectorAll('.station-nav a')].find(link=>link.textContent==='오늘').click();
  await wait(()=>f.w.document.querySelector('.today-page')?.hidden===false);
  assert.ok(f.w.document.querySelector('.today-page .balance-hero'));
  assert.equal(harmony.hidden,true);
  assert.equal(f.w.document.querySelector('.today-page .today-pager'),null);
});

// Midnight with today's question still unanswered must not lock a single page:
// every past day stays readable and the today question and assessment hub open.
test('a member who has not answered today keeps every page open',async t=>{
  const f=await fixture(t,{hash:'#harmony',quiet:true});
  await wait(()=>f.cards().length===2);
  await wait(()=>f.tabs().length===4);

  assert.equal(f.state.me.body,undefined,'the fixture member has not answered today');
  assert.equal(f.slides().length,4);

  f.tabs()[1].click();
  await wait(()=>f.tabs()[1].getAttribute('aria-selected')==='true');
  await wait(()=>f.w.document.querySelector('#today-slide-today .deck-empty'));
  const quiet=f.w.document.querySelector('#today-slide-today .deck-empty');
  assert.ok(quiet,'an empty today is explained instead of left blank');
  assert.doesNotMatch(quiet.textContent,/답해야|잠겼|볼 수 없/);
  assert.equal(quiet.querySelectorAll('button').length,2,'the empty day points to the question and the past days');

  quiet.querySelectorAll('button')[1].click();
  await wait(()=>f.tabs()[2].getAttribute('aria-selected')==='true','지난 질문 보기 turns to a past day');
  const day=f.w.document.querySelector('#today-slide-2026-11-29');
  await wait(()=>day.querySelectorAll('.answercard').length===1);

  [...f.w.document.querySelectorAll('.station-nav a')].find(link=>link.textContent==='오늘').click();
  await wait(()=>f.w.document.querySelector('.today-page')?.hidden===false);
  assert.ok(f.w.document.querySelector('.balance-hero .balance-choice'),'the choices are ready to answer');
  assert.equal(f.w.document.querySelector('.harmony-page').hidden,true);
  assert.equal(f.state.me.body,undefined);
  [...f.w.document.querySelectorAll('.station-nav a')].find(link=>link.textContent==='검사').click();
  await wait(()=>f.w.document.querySelectorAll('.assessments-page .assessment-card').length>0,
    'the assessment hub opens from its own tab');
  assert.equal(f.w.document.querySelector('.today-page').hidden,true);
});

test('a past day page shows its own question, tally and answers without a second swipe track',async t=>{
  const f=await fixture(t,{hash:'#harmony'});
  await wait(()=>f.cards().length===2);
  await wait(()=>f.tabs().length===4);
  f.tabs()[2].click();
  await wait(()=>f.tabs()[2].getAttribute('aria-selected')==='true');
  const day=f.w.document.querySelector('#today-slide-2026-11-29');
  assert.ok(day,'yesterday has its own page');
  await wait(()=>day.querySelectorAll('.answercard').length===1);
  // A past day is drawn with the same pieces as 오늘 오전·오후: the pastel question
  // card, its tag, and the choice rows with their percentages.
  assert.match(day.querySelector('.feed-question-meta').textContent,/2026\.11\.29/);
  assert.match(day.querySelector('.feed-question-tag').textContent,/오전 질문|오후 질문/);
  assert.match(day.querySelector('.feed-question b').textContent,/지난 밸런스/);
  assert.match(day.querySelector('.deck-results').textContent,/67%/,'the day keeps its own percentages');
  const card=day.querySelector('.answercard');
  assert.match(card.querySelector('.person strong').textContent,/은하/);
  assert.match(card.querySelector('.choice-badge').textContent,/^B/);
  assert.equal(day.querySelectorAll('.today-pager, .balance-deck-track').length,0,
    'a day page never nests another horizontal swipe track');
  assert.equal(f.w.document.querySelectorAll('.today-pager').length,1,'one page track for the whole deck');

  f.tabs()[3].click();
  await wait(()=>f.tabs()[3].getAttribute('aria-selected')==='true');
  const older=f.w.document.querySelector('#today-slide-2026-11-28');
  await wait(()=>older.querySelectorAll('.answercard').length===1);
  assert.match(older.querySelector('.feed-question b').textContent,/연인과 다툰 날/);
  assert.match(older.querySelector('.feed-question-tag').textContent,/오후 질문/,'the card names the window it reads');
  assert.match(older.querySelector('.answercard .quote').textContent,/혼자 시간을/);
  assert.ok(!older.querySelector('.sendlink'),'my own answer cannot signal myself');
  assert.match(older.querySelector('.own-mark').textContent,/내 답변/);
});

// The deck used to stop after a handful of days. Older days are a request, not
// a wall: the strip carries a quiet way back, and each day is read only when
// its page is opened.
test('the deck reaches older days on request without reading them in advance',async t=>{
  const back=(days)=>{
    const out=[];
    for(let index=0;index<days;index++){
      const day=new Date(Date.parse('2026-11-30T00:00:00Z')-index*86400000).toISOString().slice(0,10);
      out.push({day,kind:'balance',questionIndex:(index%4)+1,answers:1,
        choices:[{index:0,count:1},{index:1,count:0},{index:2,count:0},{index:3,count:0}],
        questions:[],mine:{choice:0}});
    }
    return out;
  };
  const f=await fixture(t,{hash:'#harmony',pickDays:back(30)});
  await wait(()=>f.tabs().length===9,'the first page carries a week of past days');
  const pickCalls=()=>f.calls.filter(call=>call.name==='pajang_pick_days');
  assert.equal(pickCalls().at(-1).args.p_days,8,'the deck starts with the newest few days');
  const more=f.w.document.querySelector('.pager-tabs .pager-more');
  assert.ok(more,'a quiet way back is offered');
  assert.equal(f.w.document.querySelectorAll('.pager-tabs [role="tab"]').length,f.tabs().length,
    'the way back is not a day tab');
  assert.equal(f.calls.filter(call=>call.name==='pajang_pick_day').length,0,
    'no past day is read before its page opens');
  more.click();
  await wait(()=>pickCalls().at(-1).args.p_days===28,'asking again reaches further back');
  await wait(()=>f.tabs().length===29);
  assert.equal(f.calls.filter(call=>call.name==='pajang_pick_day').length,0,
    'the new pages stay unread until opened');
  f.w.document.querySelector('.pager-tabs .pager-more').click();
  await wait(()=>pickCalls().at(-1).args.p_days===48);
  await wait(()=>f.tabs().length===31,'every day that still holds answers is reachable');
  await wait(()=>f.w.document.querySelector('.pager-tabs .pager-more')===null,'the end of the deck drops the link');
  f.tabs().at(-1).click();
  await wait(()=>f.calls.some(call=>call.name==='pajang_pick_day'),'opening a day reads just that day');
  assert.equal(f.calls.filter(call=>call.name==='pajang_pick_day').length,1);
});

// A list window's count excludes me (and blocked members), while the anonymous
// tally includes every vote. The participation label must use the denominator
// of the percentages being displayed, even when the detailed feed has one row.
for(const scenario of [
  {name:'my only vote',choice:1,counts:[0,1,0],participants:1,percentages:['0%','100%','0%']},
  {name:'my only vote at choice zero',choice:0,counts:[1,0,0],participants:1,percentages:['100%','0%','0%']},
  {name:'a newer tally including a blocked vote',choice:0,counts:[1,1,0],participants:2,percentages:['50%','50%','0%']},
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
  const f=await fixture(t,{hash:'#harmony',day:'2026-12-02',pickDays:[listed],
    rpc(name,args){
      if(name!=='pajang_pick_day')return;
      assert.equal(args.p_day,day);
      return {data:{day,today:'2026-12-02',kind:'mixed',questionIndex:335,
        choices:tally(scenario.counts),windows:[balance,morning,afternoon],questions:[],
        total:1,offset:0,next:null,items:[own]},error:null};
    }});
  await wait(()=>f.w.document.getElementById('today-slide-tab-'+day));
  f.w.document.getElementById('today-slide-tab-'+day).click();
  const slide=f.w.document.getElementById('today-slide-'+day);
  await wait(()=>slide.querySelector('.answercard.mycard'));
  const cards=[...slide.querySelectorAll('.pick-day-questions > .feed-question')];
  assert.equal(cards.length,3,'both historic morning question kinds and the afternoon remain');
  assert.equal(cards[0].querySelector('.feed-question-meta').textContent,
    '2026.12.01 · '+scenario.participants+'명 참여');
  assert.deepEqual([...cards[0].querySelectorAll('.balance-label > b')].map(node=>node.textContent),
    scenario.percentages,'the participant count and percentages describe the same tally');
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
  const f=await fixture(t,{hash:'#harmony',day:'2026-12-02',slot:'pm',
    question:{id:1,kind:'balance',q:['오늘 오후 선택 질문']},pickDays:scenario.today?[]:[listed],
    rpc(name,args){
      if(name!=='pajang_pick_day')return;
      assert.equal(args.p_day,day);assert.equal(args.p_slot,scenario.today?'am':null);
      return {data:{day,today:'2026-12-02',kind:'question',questionIndex:null,choices:[],
        windows:[{...window,...(scenario.detailCount==null?{}:{count:scenario.detailCount})}],questions:[],
        total:items.length,offset:0,next:null,items},error:null};
    }});
  const key=scenario.today?'today-other':day;
  await wait(()=>f.w.document.getElementById('today-slide-tab-'+key));
  f.w.document.getElementById('today-slide-tab-'+key).click();
  const slide=f.w.document.getElementById('today-slide-'+key);
  await wait(()=>slide.querySelectorAll('.answercard').length===items.length);
  assert.equal(slide.querySelectorAll('.answercard.mycard').length,1);
  assert.equal(slide.querySelector('.feed-question-meta').textContent,
    day.replaceAll('-','.')+' · '+items.length+'명 참여');
});
