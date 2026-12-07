// Layout and screenshot guard for the two windows a Pajang day now has:
// an open question with its three samples and a value balance whose heart may
// run to 200 characters. Fixture-local only: no production account or asset is
// touched, and nothing is written to the server.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'..');
const feature=path.join(root,'features/pajang');
const origin='https://pajang-windows.test';
const address=origin+'/features/pajang/station.html';
const artifacts=path.join(root,'tests/artifacts/pajang-windows');
const downloads=path.resolve(process.env.PAJANG_SHOT_DIR||path.join(root,'../downloads'));

const openQuestion={
  id:5,kind:'question',q:['친구에게 서운한 일이 생기면 어떻게 표현하나요?'],
  answers:['그때 어떤 말이 서운했는지 바로 말해요.','마음이 정리된 뒤 따로 이야기해요.','가벼운 말로 먼저 반응을 살펴봐요.']
};
const balanceQuestion={
  id:900001,kind:'balance',balanceIndex:1,q:['마음에 드는 사람이 생겼어요. 먼저 움직이는 쪽은?'],
  answers:['내가 먼저 고백한다','상대가 올 때까지 기다린다','티만 내고 상대 반응을 본다','친구로 지내며 마음을 살핀다'],
  label:'가치관',category:'연애'
};
const longHeart='처음엔 티만 내고 있었어요.\n상대가 먼저 다가오는지 보고 싶었거든요.\n그런데 요즘은 하루가 너무 길어서, 다음에 만나면 나부터 말해 보려고요.';

function fixture(data){
  const {openQuestion,balanceQuestion}=data;
  const balance=new URLSearchParams(location.search).get('window')==='balance';
  const day='2026-12-01';
  const slot=balance?'am':'pm';
  const state={day,slot,nextAt:new Date(Date.now()+3600000).toISOString(),
    question:balance?balanceQuestion:openQuestion,
    me:{id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,gender:'male'},
    people:[],signals:[],messages:[],authenticated:true,remaining:3,freeRemaining:3,paidRemaining:0,
    purchasingEnabled:true,locationEnabled:false,locationVersion:0,radarOn:false};
  const peers=[
    {id:'pajang-a',name:'은하',region:'서울특별시',interest:'book',gender:'female',avatarId:9,choice:0,
      reason:'마지막까지 서로의 사정을 듣고 싶어서요.\n그게 오래 가는 방법 같아요.',sent:false,received:false,at:'2026-12-01T00:10:00.000+00:00'},
    {id:'pajang-b',name:'단비',region:'부산광역시',interest:'walk',gender:'male',avatarId:12,choice:1,
      reason:'',sent:false,received:false,at:'2026-12-01T00:09:00.000+00:00'}
  ];
  const tally={choice:null,skipped:false,reason:''};
  window.windowsFixture={calls:[],state,peers,tally};
  window.pajangState=state;
  const choices=balance?balanceQuestion.answers:openQuestion.answers;
  function payload(){
    return {day,slot,kind:balance?'balance':'question',questionIndex:balance?1:null,
      question:balance?{index:1,kind:'가치관',category:'연애',prompt:balanceQuestion.q[0],choices}
        :{index:0,kind:'질문',category:'',prompt:openQuestion.q[0],choices:[]},
      mine:tally.choice===null&&!tally.skipped?{}:{choice:tally.choice,skipped:tally.skipped,reason:tally.reason},
      today:day,total:2,skipped:0,choices:choices.map((_,index)=>({index,count:index===0?1:index===1?1:0})),
      same:{count:tally.choice===0?1:0,items:[]},other:{count:0,items:[]},remaining:state.remaining};
  }
  window.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
  window.pajangArt={};
  window.OjjudaGetClient=async()=>({
    auth:{getSession:async()=>({data:{session:{access_token:'member-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc(name,args){
      window.windowsFixture.calls.push({name,args:JSON.parse(JSON.stringify(args??{}))});
      if(name==='pajang_member')return Promise.resolve({data:state,error:null});
      if(name==='pajang_balance_day')return Promise.resolve({data:payload(),error:null});
      if(name==='pajang_balance_vote'){
        tally.choice=args.p_skip?null:args.p_choice;tally.skipped=Boolean(args.p_skip);tally.reason=args.p_reason??'';
        return Promise.resolve({data:payload(),error:null});
      }
      if(name==='pajang_balance_feed')return Promise.resolve({data:{...payload(),items:peers,total:peers.length,next:null,mine:{choice:tally.choice}},error:null});
      if(name==='pajang_pick_days')return Promise.resolve({data:{today:day,firstDay:day,items:[
        {day:'2026-11-30',kind:'balance',questionIndex:334,answers:2,older:0,
          choices:[{index:0,count:2},{index:1,count:0},{index:2,count:0},{index:3,count:0}],
          questions:[],windows:[{slot:'am',kind:'balance',questionIndex:334,question:'이별 후 가장 듣기 싫은 말은?',count:2,mine:{choice:0}}],
          mine:{choice:0}}]},error:null});
      if(name==='pajang_pick_day')return Promise.resolve({data:{day:args.p_day,today:day,kind:'balance',questionIndex:334,
        choices:[{index:0,count:2},{index:1,count:0},{index:2,count:0},{index:3,count:0}],
        questions:[],windows:[{slot:'am',kind:'balance',questionIndex:334,question:'이별 후 가장 듣기 싫은 말은?',count:2,mine:{choice:0}}],
        total:2,offset:0,next:null,items:peers.map((peer,index)=>({...peer,own:index===0,reason:peer.reason||'',kind:'balance',slot:'am',at:Date.parse(peer.at),
          name:index===0?'보리':peer.name}))},error:null});
      if(name==='pajang_match_people')return Promise.resolve({data:{day,windowDays:30,items:[],total:0,next:null},error:null});
      if(name==='is_admin')return Promise.resolve({data:false,error:null});
      return Promise.resolve({data:null,error:null});
    }
  });
}

async function noOverflow(page,label){
  const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  assert.ok(size.scroll<=size.client+1,`${label} has no horizontal overflow: ${JSON.stringify(size)}`);
}

async function run(){
  const bundle=await fs.readFile(process.env.PAJANG_TEST_BUNDLE||path.join(feature,'assets/station.js'));
  const template=(await fs.readFile(path.join(feature,'station.html'),'utf8'))
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
    .replace('<main id="gate"','<main hidden id="gate"')
    .replace('id="station" hidden','id="station"')
    .replace('</body>','<script src="/fixture.js"></script><script src="/program.js"></script></body>');
  const browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{});
  const errors=[];
  try{
    await fs.mkdir(artifacts,{recursive:true});
    await fs.mkdir(downloads,{recursive:true});
    const context=await browser.newContext({viewport:{width:390,height:900},locale:'ko-KR'});
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/features/pajang/station.html')return route.fulfill({contentType:'text/html',body:template});
      if(url.pathname==='/fixture.js'){
        return route.fulfill({contentType:'text/javascript',body:`(${fixture.toString()})(${JSON.stringify({openQuestion,balanceQuestion})});`});
      }
      if(url.pathname==='/program.js')return route.fulfill({contentType:'text/javascript',body:bundle});
      if(!/\.(?:css|svg|woff2?|webp|png)$/.test(url.pathname))return route.abort();
      const file=path.resolve(root,'.'+url.pathname);
      if(!file.startsWith(root+path.sep))return route.abort();
      try{return await route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
    });
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>{errors.push(error.message);console.error('PAGEERROR',error.message);});

    // 1. The open question window: three samples and my own words.
    for(const width of [390,750]){
      await page.setViewportSize({width,height:900});
      await page.goto(address+'?window=question');
      await page.locator('.balance-hero .pajang-option').first().waitFor();
      assert.equal(await page.locator('.balance-hero .pajang-option').count(),3);
      assert.match(await page.locator('.letter-date-name').textContent(),/오늘의 질문/);
      assert.match(await page.locator('.letter-date time').textContent(),/2026\.12\.01 · 오후/);
      assert.equal(await page.locator('.balance-hero .pajang-written textarea').count(),1);
      await noOverflow(page,`open question at ${width}px`);
      await page.screenshot({path:path.join(downloads,`pajang-ampm-question-${width}.png`),animations:'disabled'});
      await page.screenshot({path:path.join(artifacts,`question-${width}.png`),animations:'disabled'});
    }

    // 2. The balance window with a 200 character heart that keeps its breaks.
    for(const width of [390,750]){
      await page.setViewportSize({width,height:900});
      await page.goto(address+'?window=balance');
      try{await page.locator('.balance-hero .balance-choice').first().waitFor();}
      catch(error){console.error('BALANCE DOM',(await page.locator('.balance-hero').innerHTML()).slice(0,700));throw error;}
      assert.match(await page.locator('.letter-date-name').textContent(),/오늘의 가치관/);
      assert.match(await page.locator('.letter-date time').textContent(),/2026\.12\.01 · 오전 · 연애/);
      await page.locator('.balance-choice').first().click();
      const heart=page.locator('.balance-reason textarea');
      await heart.waitFor();
      assert.equal(await heart.getAttribute('maxlength'),'200');
      await heart.fill(longHeart);
      await page.locator('.balance-reason button').click();
      await page.waitForFunction(text=>window.windowsFixture.tally.reason===text,longHeart);
      await page.waitForFunction(()=>document.querySelector('.balance-reason textarea').value.startsWith('처음엔 티만 내고 있었어요.'));
      assert.equal(await heart.inputValue(),longHeart,'the saved heart comes back whole');
      await noOverflow(page,`balance heart at ${width}px`);
      await page.screenshot({path:path.join(downloads,`pajang-ampm-heart-200-${width}.png`),animations:'disabled'});
      await page.screenshot({path:path.join(artifacts,`heart-${width}.png`),animations:'disabled'});
    }

    // 3. The feed card keeps the same line breaks.
    await page.setViewportSize({width:390,height:900});
    await page.goto(address+'?window=balance');
    await page.locator('.balance-choice').first().click();
    await page.waitForFunction(()=>window.windowsFixture.tally.choice===0);
    const quotes=page.locator('#answers .choicecard .quote');
    await quotes.first().waitFor();
    assert.equal(await quotes.first().evaluate(node=>getComputedStyle(node).whiteSpace),'pre-wrap');
    await page.locator('#answers').scrollIntoViewIfNeeded();
    await page.waitForTimeout(80);
    await page.screenshot({path:path.join(downloads,'pajang-ampm-feed-390.png'),animations:'disabled'});

    // 4. The deck lists today's two windows.
    await page.goto(address+'?window=question#answers');
    await page.locator('.harmony-seg [role="tab"]').first().waitFor();
    const tabs=await page.locator('.harmony-seg [role="tab"]').allTextContents();
    assert.deepEqual(tabs,['어울리는 사람','질문 답변'],'울림 is two pages: '+tabs.join(','));
    // Both of today’s windows are one tap away in the question picker.
    await page.locator('.question-picker').click();
    await page.locator('.answer-picker').waitFor();
    const windows=await page.locator('.answer-picker-group').first().locator('.answer-option-slot').allTextContents();
    assert.deepEqual(windows,['오후','오전'],'both of today’s windows are listed: '+windows.join(','));
    await page.locator('.answer-picker [data-slot="am"]').click();
    await page.waitForTimeout(120);
    await page.screenshot({path:path.join(downloads,'pajang-ampm-deck-390.png'),animations:'disabled'});
    await noOverflow(page,'deck at 390px');

    assert.deepEqual(errors,[],'no page error while drawing the two windows');
    console.log('PASS two windows: open question, 200 character heart with breaks, both today pages, 390/750px');
  } finally {
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exit(1);});
