// Layout guard for the daily 밸런스·심리 hero and the 모두의 선택 feed.
// Fixture-local only: no production account, RPC or asset is touched.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'..');
const feature=path.join(root,'features/pajang');
const origin='https://pajang-balance.test';
const address=origin+'/features/pajang/station.html';
const artifacts=path.join(root,'tests/artifacts/pajang-balance');
const catalogue=require(path.join(feature,'content/balance-365.json'));
const indexFor=day=>((Date.parse(day+'T00:00:00Z')-Date.parse('2026-01-01T00:00:00Z'))/86400000%365+365)%365+1;
const day='2026-11-30';
const question=catalogue.find(row=>row.index===indexFor(day));

function fixture(day,question,questionIndex){
  const state={
    day,slot:'pm',nextAt:new Date(Date.now()+3600000).toISOString(),
    question:{id:1,q:['오늘의 질문']},
    me:{id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,gender:'male'},
    people:[],signals:[],messages:[],authenticated:true,remaining:3,freeRemaining:3,paidRemaining:0,
    purchasingEnabled:true,locationEnabled:false,locationVersion:0,radarOn:false
  };
  const peers=[
    {id:'pajang-a',name:'은하',region:'서울특별시',interest:'book',gender:'female',avatarId:9,choice:0,
      reason:'마지막까지 서로의 사정을 듣고 싶어서요.',sent:false,received:false,at:'2026-11-30T10:00:00.000+00:00'},
    {id:'pajang-b',name:'단비',region:'부산광역시',interest:'walk',gender:'male',avatarId:12,choice:1,
      reason:'',sent:false,received:false,at:'2026-11-30T09:00:00.000+00:00'},
    {id:'pajang-c',name:'하람',region:'서울특별시',interest:'coffee',gender:'male',avatarId:31,choice:0,
      reason:'설명 없이 사라지는 쪽이 더 아팠어요.',sent:true,received:false,at:'2026-11-30T08:00:00.000+00:00'}
  ];
  const tally={choice:null,skipped:false,reason:''};
  window.balanceFixture={calls:[],state,peers,tally,questionIndex};
  function payload(){
    const counts=question.choices.map((_,index)=>({index,count:index===0?2:index===1?1:0}));
    return {day,questionIndex,today:day,
      mine:tally.choice===null&&!tally.skipped?{}:{choice:tally.choice,skipped:tally.skipped,reason:tally.reason},
      total:3,skipped:0,choices:counts,
      same:{count:tally.choice===0?2:0,items:tally.choice===0?peers.filter(peer=>peer.choice===0):[]},
      other:{count:tally.choice===1?1:0,items:tally.choice===1?peers.filter(peer=>peer.choice===1):[]},
      remaining:state.remaining};
  }
  window.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
  window.pajangArt={};
  window.OjjudaGetClient=async()=>({
    auth:{getSession:async()=>({data:{session:{access_token:'member-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc(name,args){
      window.balanceFixture.calls.push({name,args:JSON.parse(JSON.stringify(args??{}))});
      if(name==='pajang_member')return Promise.resolve({data:state,error:null});
      if(name==='pajang_balance_day')return Promise.resolve({data:payload(),error:null});
      if(name==='pajang_balance_vote_with_location'){
        tally.choice=args.p_skip?null:args.p_choice;tally.skipped=Boolean(args.p_skip);tally.reason=args.p_reason??'';
        return {setHeader(){return this;},abortSignal(){return Promise.resolve({data:payload(),error:null});}};
      }
      if(name==='pajang_balance_feed'){
        const side=args.p_side??'all';
        const rows=peers.filter(peer=>side==='all'||(side==='same'?peer.choice===tally.choice:peer.choice!==tally.choice));
        return Promise.resolve({data:{...payload(),items:rows,total:rows.length,next:null,mine:{choice:tally.choice}},error:null});
      }
      if(name==='pajang_balance_signal'){
        state.remaining-=1;
        return Promise.resolve({data:{sent:true,match:false,remaining:state.remaining},error:null});
      }
      if(name==='is_admin')return Promise.resolve({data:false,error:null});
      return Promise.resolve({data:null,error:null});
    }
  });
  window.pajangState=state;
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
    .replace('<ojjuda-app-switcher current="pajang"></ojjuda-app-switcher>','<ojjuda-app-switcher current="pajang"><button class="od-launch-button">다른 앱</button></ojjuda-app-switcher>')
    .replace('</body>','<script src="/fixture.js"></script><script src="/program.js"></script></body>');
  const browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{});
  const errors=[];
  try{
    await fs.mkdir(artifacts,{recursive:true});
    const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,locale:'ko-KR',hasTouch:true,reducedMotion:'reduce'});
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/features/pajang/station.html')return route.fulfill({contentType:'text/html',body:template});
      if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:`(${fixture})(${JSON.stringify(day)},${JSON.stringify(question)},${indexFor(day)});`});
      if(url.pathname==='/program.js')return route.fulfill({contentType:'text/javascript',body:bundle});
      if(!/\.(?:css|svg|woff2?|webp)$/.test(url.pathname))return route.abort();
      const file=path.resolve(root,'.'+url.pathname);
      if(!file.startsWith(root+path.sep))return route.abort();
      try{
        return route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.svg')?'image/svg+xml':url.pathname.endsWith('.webp')?'image/webp':'font/woff2',
          body:await fs.readFile(file)});
      }catch{return route.fulfill({status:404,body:''});}
    });
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(address);
    const hero=page.locator('.balance-hero');
    const menu=page.getByRole('navigation',{name:'오쭈다 소개팅 메뉴'});
    const showToday=async()=>{
      await menu.getByRole('link',{name:'오늘',exact:true}).click();
      await hero.waitFor({state:'visible'});
    };
    const showAnswers=async()=>{
      await menu.getByRole('link',{name:'사람',exact:true}).click();
      await page.getByRole('tab',{name:'질문 답변',exact:true}).click();
      await page.locator('#answers').waitFor({state:'visible'});
    };
    await hero.locator('h1').waitFor();
    assert.equal(await hero.locator('.letter-date-name').textContent(),'오늘의 심리');
    assert.equal(await hero.locator('.balance-choice img').count(),0,'abstract answer choices stay textual');
    assert.equal(await hero.locator('img').count(),0,'an unreviewed question has no random fallback scene');
    await showAnswers();
    assert.equal(await page.locator('#answers .history-heading h2').textContent(),'모두의 선택');
    await page.locator('#answers .choicecard').first().waitFor();

    for(const width of [320,360,390,430,750]){
      await page.setViewportSize({width,height:844});
      await showToday();
      await page.waitForTimeout(120);
      await noOverflow(page,'hero at '+width+'px');
      const box=await page.evaluate(()=>{
        const rect=selector=>{const node=document.querySelector(selector);if(!node)return null;const r=node.getBoundingClientRect();
          return {left:Math.round(r.left),right:Math.round(r.right),top:Math.round(r.top),bottom:Math.round(r.bottom),width:Math.round(r.width),height:Math.round(r.height)};};
        const buttons=[...document.querySelectorAll('.balance-hero .today-actions button')].map(node=>{const r=node.getBoundingClientRect();
          return {left:Math.round(r.left),right:Math.round(r.right),top:Math.round(r.top),height:Math.round(r.height)};});
        return {date:rect('.letter-date'),dateName:rect('.letter-date-name'),time:rect('.letter-date time'),budget:rect('.letter-date .signal-budget'),
          question:rect('.balance-hero h1'),choice:rect('.balance-choice'),sides:rect('.balance-hero .balance-sides'),actions:buttons,
          client:document.documentElement.clientWidth};
      });
      assert.ok(box.choice.height>=52,'the choice area keeps a full touch row at '+width+'px');
      assert.ok(box.actions.every(item=>item.height>=40&&item.right<=box.client+1&&item.left>=-1),'the quiet links fit at '+width+'px: '+JSON.stringify(box.actions));
      assert.equal(box.actions.length,3,'지난 질문 · 이 질문 어때요? · 내 주변 stay on one slim row');
      assert.ok(box.sides===null||box.sides.height>=40);
      assert.ok(box.budget.left>=0&&box.budget.right<=box.client+1,'the budget stays on screen at '+width+'px: '+JSON.stringify(box.budget));
      if(width>=360)assert.equal(box.budget.top>=box.date.top&&box.budget.top<box.question.top,true,
        'the budget rides the date line above the question at '+width+'px');
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.waitForTimeout(60);
      if(width<=430){
        const lastChoice=await page.locator('.balance-choice').last().boundingBox(), nav=await menu.boundingBox();
        assert.ok(lastChoice.y+lastChoice.height<=nav.y+1,'last choice is above bottom menu at '+width+'px: '+JSON.stringify({lastChoice,nav}));
      }
      await page.screenshot({path:path.join(artifacts,'hero-'+width+'.png'),animations:'disabled',fullPage:false});
      await showAnswers();
      await noOverflow(page,'feed at '+width+'px');
      const card=page.locator('#answers .choicecard').first();
      for(const part of [card,card.locator('.choice-badge'),card.locator('.sendlink')]){
        const rect=await part.boundingBox();
        assert.ok(rect&&rect.width>0&&rect.height>0&&rect.x>=-1&&rect.x+rect.width<=width+1,
          'the visible feed keeps its card parts on screen at '+width+'px');
      }
      await page.locator('#answers').scrollIntoViewIfNeeded();
      await page.waitForTimeout(80);
      await page.screenshot({path:path.join(artifacts,'feed-'+width+'.png'),animations:'disabled'});
    }

    // On a short landscape or desktop window the masthead switcher and
    // all three choices must fit without the dock masking a touch target.
    await page.setViewportSize({width:681,height:468});
    await showToday();
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.waitForTimeout(120);
    const shortNav=await menu.boundingBox();
    for(const choice of await page.locator('.balance-choice').all()){
      const rect=await choice.boundingBox();
      assert.ok(rect.height>=52&&rect.y+rect.height<=shortNav.y+1,'short viewport choice remains above dock: '+JSON.stringify({rect,shortNav}));
    }
    await noOverflow(page,'short viewport');
    await page.screenshot({path:path.join(artifacts,'hero-681x468.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    await showToday();
    await page.locator('.balance-choice').first().click();
    await page.locator('.balance-results').waitFor();
    assert.equal(await page.locator('.balance-read').count(),1,'a psychological game explains the chosen side');
    assert.ok((await page.locator('.balance-read').textContent()).includes(question.notes[0]));
    const reason=page.locator('.balance-reason textarea');
    await reason.evaluate(el=>el.scrollIntoView({block:'end',behavior:'instant'}));
    const reasonRect=await reason.boundingBox(),navRect=await menu.boundingBox();
    assert.ok(reasonRect.y+reasonRect.height<=navRect.y+1,'heart input not covered by navigation');
    await reason.fill('이쪽이 더 솔직해서');
    await page.locator('.balance-reason button').click();
    await page.waitForFunction(()=>window.balanceFixture.tally.reason==='이쪽이 더 솔직해서');
    assert.match(await page.locator('.balance-reason textarea').inputValue(),/이쪽이 더 솔직해서/,'the saved heart stays in the box');
    await noOverflow(page,'answered hero at 390px');
    await showAnswers();
    const mine=page.locator('#answers .mycard');
    await mine.waitFor();
    assert.match(await mine.locator('.mine-tag').textContent(),/내 선택/);
    assert.match(await mine.locator('.choice-badge').textContent(),new RegExp(question.choices[0]));
    assert.match(await mine.locator('.quote').textContent(),/이쪽이 더 솔직해서/,'my one-line heart stays on my card');
    assert.equal(await mine.locator('.sendlink').count(),0,'my own card offers no signal');
    assert.equal((await page.locator('#answers .cardgrid .choicecard').first().getAttribute('class')),
      'answercard choicecard mycard','my card leads the board');
    await page.locator('#answers').scrollIntoViewIfNeeded();
    await page.waitForTimeout(80);
    await noOverflow(page,'my own card at 390px');
    await page.screenshot({path:path.join(artifacts,'feed-mine-390.png'),animations:'disabled'});
    await showToday();
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.waitForTimeout(80);
    await page.screenshot({path:path.join(artifacts,'hero-answered-390.png'),animations:'disabled'});
    await page.locator('.balance-sides button').first().click();
    await page.waitForFunction(()=>window.balanceFixture.calls.some(call=>call.name==='pajang_balance_feed'&&call.args.p_side==='same'));
    assert.match(await page.locator('.choice-badge.same').first().textContent(),new RegExp(question.choices[0]),
      'the same side keeps its choice label');
    await page.locator('#answers').scrollIntoViewIfNeeded();
    await page.waitForTimeout(80);
    await page.screenshot({path:path.join(artifacts,'feed-same-390.png'),animations:'disabled'});
    assert.deepEqual(errors,[],'the page runs without script errors');
    console.log('PASS balance hero and feed layout at 320/360/390/430/750px');
  }finally{
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exit(1);});
