// Layout guard for the question/shortcut boxes in Today and answers in Harmony:
// their spacing at every supported width and their colour for every calendar
// theme and weather state the world engine can apply.
// Fixture-local only: no production account, RPC or asset is touched.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const fsSync=require('node:fs');

const root=path.resolve(__dirname,'..');
const feature=path.join(root,'features/pajang');
const origin='https://pajang-balance.test';
const address=origin+'/features/pajang/station.html';
const artifacts=path.join(root,'tests/artifacts/pajang-boxes');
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
        return Promise.resolve({data:payload(),error:null});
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


const THEMES=(()=>{
  const source=fsSync.readFileSync(path.join(root,'app/world/world-themes.js'),'utf8');
  const order=source.match(/const order=\[([^\]]+)\]/)[1];
  return order.split(',').map(value=>value.trim().replace(/^'|'$/g,'')).filter(Boolean);
})();

// Reads the painted colour of the three boxes and reports it in a comparable form.
const readBoxes = () => {
  const rgb=value=>{
    const numbers=value.match(/-?[\d.]+/g)?.map(Number)??[];
    if(numbers.length<3)return null;
    return /^color\(/.test(value)?numbers.slice(0,3):numbers.slice(0,3).map(number=>number/255);
  };
  const luminance=value=>{
    const channels=rgb(value);
    if(!channels)return null;
    const [r,g,b]=channels.map(channel=>channel<=0.03928?channel/12.92:Math.pow((channel+0.055)/1.055,2.4));
    return 0.2126*r+0.7152*g+0.0722*b;
  };
  const box=selector=>{
    const node=document.querySelector(selector);
    if(!node)return null;
    const style=getComputedStyle(node);
    const rect=node.getBoundingClientRect();
    return {background:style.backgroundColor,luminance:luminance(style.backgroundColor),
      border:style.borderTopColor,borderWidth:parseFloat(style.borderTopWidth),
      left:Math.round(rect.left),right:Math.round(rect.right),top:Math.round(rect.top),
      bottom:Math.round(rect.bottom),height:Math.round(rect.height)};
  };
  return {
    page:getComputedStyle(document.body).backgroundColor,
    question:box('.balance-hero .letter-copy'),
    menu:box('.balance-hero .today-actions'),
    assessments:box('.today-page .today-feed-col'),
    answers:box('.harmony-page .answer-board'),
    card:box('#answers .marginless, #answers .answercard'),
    client:document.documentElement.clientWidth,
    scroll:document.documentElement.scrollWidth,
  };
};

async function readPageBoxes(page){
  const menu=page.getByRole('navigation',{name:'오쭈다 소개팅 메뉴'});
  await menu.getByRole('link',{name:'오늘',exact:true}).click();
  await page.locator('.today-page:not([hidden]) .balance-hero h1').waitFor();
  const today=await page.evaluate(readBoxes);
  await menu.getByRole('link',{name:'사람',exact:true}).click();
  await page.locator('.harmony-page:not([hidden])').waitFor();
  const harmony=await page.evaluate(readBoxes);
  return {...harmony,question:today.question,menu:today.menu,assessments:today.assessments,
    scroll:Math.max(today.scroll,harmony.scroll)};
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

    // ----- Today keeps the question, shortcuts and assessments -----
    await page.locator('.balance-hero h1').waitFor();
    const structure=await page.evaluate(()=>{
      const hero=document.querySelector('.balance-hero');
      const copy=hero?.querySelector('.letter-copy');
      const menu=hero?.querySelector('.today-actions');
      const feedColumn=document.querySelector('.today-page .today-feed-col');
      const ids=[...hero.children].map(node=>node.className.split(' ')[0]);
      return {
        heroChildren:ids,
        menuIsSiblingOfCopy:Boolean(copy&&menu&&copy.parentElement===hero&&menu.parentElement===hero),
        menuAfterCopy:Boolean(copy&&menu&&copy.compareDocumentPosition(menu)&Node.DOCUMENT_POSITION_FOLLOWING),
        menuButtons:[...document.querySelectorAll('.today-actions > button')].map(button=>button.textContent.trim()),
        menuLabel:document.querySelector('.today-actions')?.getAttribute('aria-label'),
        menuRole:document.querySelector('.today-actions')?.tagName,
        assessmentsPresent:Boolean(feedColumn?.querySelector('#assessments')),
        oldTabsPresent:Boolean(document.querySelector('.feed-tabs')),
        todayHoldsDeck:Boolean(document.querySelector('.today-page #today-deck')),
      };
    });
    assert.deepEqual(structure.heroChildren,['today-actions','letter-copy'],'the shortcuts precede the full question and answer card');
    assert.equal(structure.menuIsSiblingOfCopy,true,'the menu leaves the question box');
    assert.equal(structure.menuAfterCopy,false,'the menu is accessible before the question');
    assert.deepEqual(structure.menuButtons,['지난 질문 답변','이 질문 어때요?','내 주변'],'the first shortcut makes answering past questions clear');
    assert.equal(structure.menuLabel,'바로가기 메뉴');
    assert.equal(structure.menuRole,'NAV');
    assert.equal(structure.assessmentsPresent,true,'Today contains the assessment hub');
    assert.equal(structure.oldTabsPresent,false,'the duplicate upper tab strip is removed');
    assert.equal(structure.todayHoldsDeck,false,'the answer deck belongs to Harmony');

    await page.locator('.balance-choice').first().click();
    await page.locator('.balance-results').waitFor();
    await page.getByRole('navigation',{name:'오쭈다 소개팅 메뉴'}).getByRole('link',{name:'사람',exact:true}).click();
    await page.getByRole('tab',{name:'질문 답변',exact:true}).click();
    await page.locator('.harmony-page #answers .cardgrid').waitFor();
    assert.equal(await page.locator('.harmony-page .answer-board').count(),1,'질문 답변 holds one board');
    assert.equal(await page.getByRole('heading',{name:'사람',exact:true}).count(),1);
    await page.waitForTimeout(500);

    // ----- one painted colour per width, no overflow, no overlap -----
    const viewports={320:800,360:800,390:844,430:844,750:800,1280:800};
    for(const width of [320,360,390,430,750,1280]){
      await page.setViewportSize({width,height:viewports[width]});
      await page.waitForTimeout(150);
      await page.evaluate(()=>window.scrollTo(0,0));
      const box=await readPageBoxes(page);
      assert.ok(box.scroll<=box.client+1,'the three boxes never overflow sideways at '+width+'px: '+JSON.stringify({scroll:box.scroll,client:box.client}));
      for(const name of ['question','menu','answers']){
        assert.ok(box[name],'the '+name+' box is on screen at '+width+'px');
        assert.ok(box[name].left>=-1&&box[name].right<=box.client+1,'the '+name+' box fits at '+width+'px');
      }
      assert.ok(box.menu.bottom<=box.question.top+1,'the shortcuts start before the question box at '+width+'px');
      assert.ok(box.menu.bottom<=box.assessments.top+1,'the assessment box starts under the menu at '+width+'px');
      assert.ok(box.menu.height>=48,'the menu keeps a full touch row at '+width+'px: '+box.menu.height);
      assert.ok(box.answers.height>=box.question.height/4,'the answers box holds its cards at '+width+'px');
      await page.screenshot({path:path.join(artifacts,'boxes-'+width+'.png'),animations:'disabled'});
    }

    // ----- every calendar theme repaints the three boxes, very lightly -----
    await page.setViewportSize({width:390,height:844});
    const seen=new Map();
    for(const theme of THEMES){
      await page.evaluate(key=>{const root=document.documentElement;root.dataset.worldTheme=key;delete root.dataset.worldWeather;},theme);
      await page.waitForTimeout(45);
      const box=await readPageBoxes(page);
      for(const name of ['question','menu','answers']){
        assert.notEqual(box[name].background,'rgba(0, 0, 0, 0)','the '+name+' box paints a tint under '+theme);
        assert.ok(box[name].luminance>0.84,'the '+name+' box stays a very light paper under '+theme+': '+box[name].background);
        assert.ok(box[name].borderWidth>=1,'the '+name+' box keeps its hairline under '+theme);
      }
      assert.notEqual(box.question.background,box.menu.background,'the question and the menu stay distinguishable under '+theme);
      assert.notEqual(box.question.background,box.answers.background,'the question and the answers stay distinguishable under '+theme);
      assert.ok(box.card&&box.card.luminance>box.answers.luminance,'a card stays brighter than its box under '+theme);
      seen.set(theme,box.question.background);
    }
    assert.equal(seen.size,THEMES.length,'every theme was sampled: '+THEMES.length);
    assert.ok(new Set(seen.values()).size>=15,'the question box changes with the season, not only once: '+new Set(seen.values()).size+' tints');
    for(const theme of ['classic','winter','christmas','spring','autumn','halloween','valentine','chuseok']){
      await page.evaluate(key=>{document.documentElement.dataset.worldTheme=key;},theme);
      await page.waitForTimeout(60);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:path.join(artifacts,'theme-'+theme+'-390.png'),animations:'disabled'});
    }

    // ----- rain and snow move the same tints -----
    for(const season of ['spring','summer','autumn','winter']){
      const plain=await page.evaluate(async name=>{
        const root=document.documentElement;root.dataset.worldTheme=name;delete root.dataset.worldWeather;
        await new Promise(done=>requestAnimationFrame(done));
        return getComputedStyle(document.querySelector('.harmony-page .answer-board')).backgroundColor;
      },season);
      for(const weather of ['rain','snow']){
        const wet=await page.evaluate(async ([name,kind])=>{
          const root=document.documentElement;root.dataset.worldTheme=name;root.dataset.worldWeather=kind;
          await new Promise(done=>requestAnimationFrame(done));
          return getComputedStyle(document.querySelector('.harmony-page .answer-board')).backgroundColor;
        },[season,weather]);
        assert.notEqual(wet,plain,weather+' repaints the answers box in '+season);
      }
    }
    await page.evaluate(()=>{const root=document.documentElement;root.dataset.worldTheme='winter';root.dataset.worldWeather='snow';});
    await page.waitForTimeout(60);
    await page.screenshot({path:path.join(artifacts,'theme-winter-snow-390.png'),animations:'disabled'});

    // ----- the box never ends in an empty page under a shorter board -----
    await page.evaluate(()=>{const root=document.documentElement;root.dataset.worldTheme='classic';delete root.dataset.worldWeather;});
    for(const tab of ['어울리는 사람','질문 답변']){
      await page.getByRole('tab',{name:tab,exact:true}).click();
      await page.waitForTimeout(650);
      const fit=await page.evaluate(label=>{
        const board=document.querySelector('.harmony-panel:not([hidden]) .answer-board, .harmony-panel:not([hidden]) #matches');
        const panel=document.querySelector('.harmony-panel:not([hidden])').getBoundingClientRect();
        return {label,boards:document.querySelectorAll('.harmony-panel:not([hidden]) .answer-board, .harmony-panel:not([hidden]) #matches').length,
          height:board?Math.round(board.getBoundingClientRect().height):0,panel:Math.round(panel.height)};
      },tab);
      assert.equal(fit.boards,1,'only the chosen board is on screen: '+JSON.stringify(fit));
      assert.ok(fit.height>0,'the '+tab+' board paints its content: '+JSON.stringify(fit));
    }

    // ----- 750px and 1280px keep the same three blocks -----
    await page.evaluate(()=>{const root=document.documentElement;root.dataset.worldTheme='winter';delete root.dataset.worldWeather;});
    for(const [width,height] of [[750,800],[1280,800]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(150);
      await page.evaluate(()=>window.scrollTo(0,0));
      const box=await readPageBoxes(page);
      assert.ok(box.question.right-box.question.left<=440,'the column keeps its reading measure at '+width+'px');
      assert.ok(box.menu.height>=48,'the menu still reads as a row at '+width+'px');
      await page.screenshot({path:path.join(artifacts,'boxes-'+width+'-winter.png'),animations:'disabled'});
    }

    assert.deepEqual(errors,[],'the page runs without script errors');
    console.log('PASS three today boxes: structure, 6 widths, '+THEMES.length+' themes, rain and snow');
  }finally{
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exit(1);});
