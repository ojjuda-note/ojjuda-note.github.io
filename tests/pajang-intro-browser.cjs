const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'..');
const feature=path.join(root,'features/pajang');
const origin='https://pajang-intro.test';
const address=origin+'/features/pajang/station.html';
const artifacts=path.join(root,'tests/artifacts/pajang-intro');

function fixture(){
  const state={
    day:'2026-11-30',slot:'pm',nextAt:new Date(Date.now()+3600000).toISOString(),
    authenticated:true,remaining:2,freeRemaining:2,paidRemaining:0,purchasingEnabled:true,
    signals:[],messages:[],people:[],
    question:{id:1,q:['둘이서 보내는 느긋한 오후,','무엇을 하고 싶나요?'],answers:[]},
    me:{id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,gender:'male'},
    locationEnabled:false,locationVersion:0,radarOn:false
  };
  return `
    const state=${JSON.stringify(state)};
    const control=window.introFixture={calls:[],unexpected:[]};
    let mine=null;
    const peers=[
      {id:'pajang-a',name:'은하',region:'서울특별시',interest:'book',gender:'female',avatarId:9,
       body:'주말엔 동네 서점을 돌아다녀요. 조용한 산책 친구를 찾고 있어요.\\n책에서 밑줄 친 문장을 나누는 것도 좋아해요.',
       at:'2026-11-30T10:00:00.123456+00:00',sent:false,received:false},
      {id:'pajang-b',name:'단비',region:'부산광역시',interest:'walk',gender:'male',avatarId:12,
       body:'바다와 산책, 그리고 필름 카메라를 좋아해요. 같이 걸으면 제일 먼저 웃는 사람이 되고 싶어요.',
       at:'2026-11-29T09:00:00.123456+00:00',sent:true,received:true}
    ];
    const board=()=>({mine:mine?JSON.parse(JSON.stringify(mine)):null,
      items:JSON.parse(JSON.stringify(peers)),total:peers.length,next:null});
    const db={
      auth:{getSession:async()=>({data:{session:{user:{id:'auth-member',is_anonymous:false},access_token:'mock'}},error:null}),
        getUser:async()=>({data:{user:{id:'auth-member',is_anonymous:false}},error:null}),
        onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
      rpc:(name,args)=>{
        control.calls.push({name,args:JSON.parse(JSON.stringify(args??{}))});
        if(name==='pajang_member')return Promise.resolve({data:JSON.parse(JSON.stringify(state)),error:null});
        if(name==='pajang_balance_day')return Promise.resolve({data:{day:state.day,questionIndex:1,today:state.day,
          mine:{choice:1,skipped:false,reason:'창가 자리가 있는 카페에 가고 싶어요.'},total:12,skipped:0,
          choices:[{index:0,count:4},{index:1,count:5},{index:2,count:2},{index:3,count:1}],
          same:{count:5,items:[]},other:{count:7,items:[]},remaining:state.remaining},error:null});
        if(name==='pajang_balance_feed')return Promise.resolve({data:{day:state.day,questionIndex:1,
          mine:{choice:1},items:[],total:0,next:null,remaining:state.remaining},error:null});
        if(name==='pajang_intros_list')return Promise.resolve({data:board(),error:null});
        if(name==='pajang_intro_upsert'){
          mine={body:args.p_body,createdAt:'2026-11-30T00:00:00+00:00',updatedAt:new Date().toISOString()};
          return Promise.resolve({data:JSON.parse(JSON.stringify(mine)),error:null});
        }
        if(name==='pajang_intro_delete'){mine=null;return Promise.resolve({data:{deleted:true},error:null});}
        if(name==='pajang_intro_signal'){state.remaining=Math.max(0,state.remaining-1);
          return Promise.resolve({data:{sent:true,match:false,remaining:state.remaining},error:null});}
        if(name==='is_admin')return Promise.resolve({data:false,error:null});
        control.unexpected.push(name);return Promise.resolve({data:null,error:null});
      }
    };
    window.OjjudaGetClient=async()=>db;
    window.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
    window.pajangArt={};window.pajangLoadArt=async()=>undefined;
    window.pajangState=state;
  `;
}

async function assertNoOverflow(page,label){
  const result=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));
  assert.ok(result.width<=result.viewport+1,label+': '+JSON.stringify(result));
}

(async()=>{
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
    const context=await browser.newContext({viewport:{width:390,height:844},locale:'ko-KR',deviceScaleFactor:2});
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/features/pajang/station.html')return route.fulfill({contentType:'text/html',body:template});
      if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:fixture()});
      if(url.pathname==='/program.js')return route.fulfill({contentType:'text/javascript',body:bundle});
      if(!/\.(?:css|svg|woff2?)$/.test(url.pathname))return route.abort();
      const file=path.resolve(root,'.'+url.pathname);
      if(!file.startsWith(root+path.sep))return route.abort();
      try{
        return route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.svg')?'image/svg+xml':'font/woff2',body:await fs.readFile(file)});
      }catch{return route.fulfill({status:404,body:''});}
    });
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>errors.push(error.message));

    for(const width of [320,390,750]){
      await page.setViewportSize({width,height:844});
      await page.goto(address);
      await page.getByRole('tab',{name:'자기소개',exact:true}).waitFor();
      assert.deepEqual(await page.getByRole('tab').allTextContents(),['모두의 선택','자기소개']);
      assert.equal(await page.getByRole('tab',{name:'모두의 선택'}).getAttribute('aria-selected'),'true');
      assert.equal(await page.getByRole('button',{name:'내 자기소개 쓰기'}).count(),0,
        'the writer button belongs to the intro tab');
      await assertNoOverflow(page,'모두의 선택 '+width);
      await page.screenshot({path:path.join(artifacts,`balance-${width}.png`),fullPage:false});

      await page.getByRole('tab',{name:'자기소개',exact:true}).click();
      await page.getByRole('button',{name:'내 자기소개 쓰기'}).waitFor();
      await page.locator('#intros .introcard').first().waitFor();
      assert.equal(await page.getByRole('tab',{name:'자기소개'}).getAttribute('aria-selected'),'true');
      assert.equal(await page.locator('#feed-panel-balance').isHidden(),true);
      assert.equal(await page.locator('#feed-panel-intro').isVisible(),true);
      await assertNoOverflow(page,'자기소개 '+width);

      const write=page.getByRole('button',{name:'내 자기소개 쓰기'});
      const box=await write.boundingBox();
      assert.ok(box&&box.height>=44,`the writer button keeps a 44px touch target at ${width}`);
      const cards=page.locator('#intros .introcard');
      assert.equal(await cards.count(),2);
      assert.equal(await cards.first().locator('.person strong').textContent(),'은하');
      assert.equal(await cards.first().locator('.person small').textContent(),'서울특별시 · 독서');
      assert.equal(await cards.first().locator('.intro-date').textContent(),'2026.11.30');
      assert.match(await cards.first().locator('.intro-body').textContent(),/동네 서점을 돌아다녀요/);
      const signal=cards.first().locator('.sendlink');
      assert.match(await signal.textContent(),/신호 보내기/);
      const sendbox=await signal.boundingBox();
      assert.ok(sendbox&&sendbox.height>=44,`the signal button keeps a 44px touch target at ${width}`);
      assert.ok(sendbox.x+sendbox.width<=width,`the signal button stays inside ${width}`);
      await page.screenshot({path:path.join(artifacts,`intro-${width}.png`),fullPage:false});
    }

    await page.setViewportSize({width:390,height:844});
    await page.goto(address);
    await page.getByRole('tab',{name:'자기소개',exact:true}).click();
    await page.getByRole('button',{name:'내 자기소개 쓰기'}).click();
    const field=page.locator('#intro-body');
    await field.waitFor();
    assert.equal(await field.getAttribute('maxlength'),'300');
    await field.fill('주말엔 동네 서점을 돌아다녀요. 같이 걷고 책 이야기를 나눌 사람을 찾고 있어요.');
    const typed='주말엔 동네 서점을 돌아다녀요. 같이 걷고 책 이야기를 나눌 사람을 찾고 있어요.';
    assert.equal(await page.locator('#intro-counter').textContent(),`${[...typed].length} / 300`);
    await page.screenshot({path:path.join(artifacts,'intro-writer-390.png'),fullPage:false});
    await page.getByRole('button',{name:'저장하기',exact:true}).click();
    await page.getByRole('button',{name:'내 자기소개 수정'}).waitFor();
    assert.match(await page.locator('.intro-own-copy p').textContent(),/동네 서점/);
    await assertNoOverflow(page,'내 자기소개 390');
    await page.screenshot({path:path.join(artifacts,'intro-mine-390.png'),fullPage:false});

    await page.locator('#intros .introcard .sendlink').first().click();
    const dialog=page.getByRole('dialog',{name:'신호 보내기',exact:true});
    await dialog.waitFor();
    assert.match(await dialog.textContent(),/자기소개/);
    assert.match(await dialog.textContent(),/동네 서점을 돌아다녀요/);
    await dialog.locator('#editor').fill('산책 같이 하고 싶어요');
    await page.screenshot({path:path.join(artifacts,'intro-signal-390.png'),fullPage:false});
    await dialog.getByRole('button',{name:/신호 보내기 · 남은/}).click();
    await page.waitForFunction(()=>window.introFixture.calls.some(call=>call.name==='pajang_intro_signal'));
    const sent=await page.evaluate(()=>window.introFixture.calls.filter(call=>call.name==='pajang_intro_signal').pop());
    assert.equal(sent.args.p_peer,'pajang-a');
    assert.equal(sent.args.p_note,'산책 같이 하고 싶어요');

    const layoutKey=await page.evaluate(()=>window.introFixture.unexpected);
    assert.deepEqual(layoutKey,[],'no unexpected RPC was requested');
    assert.deepEqual(errors,[],'no browser exceptions');
    console.log('Pajang intro tab: 320/390/750 layout, writer, card and signal dialog passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
