const assert=require('node:assert/strict');
const {readFileSync,existsSync}=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');

test('storybook setup, fair jar opening and a complete best-of-three keep shared pawns and appearance',async()=>{
  const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
  const context=await browser.newContext({viewport:{width:390,height:820},reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await context.addInitScript(()=>{
    window.OjjudaGuestAccess={standalone:async()=>true,canPlay:()=>true,finished(){}};
    window.OjjudaAdminPreview={isEnabled:()=>true};
  });
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://fixture.test')return route.fulfill({status:200,body:''});
    const relative=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname,file=path.join(root,relative);
    if(!file.startsWith(root+path.sep)||!existsSync(file))return route.fulfill({status:404,body:''});
    if(relative==='/games/yut/index.html'){
      let html=readFileSync(file,'utf8');
      html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,tag=>/play\.mjs|shared\/games\/game-results\.js/.test(tag)?tag:'');
      return route.fulfill({contentType:'text/html',body:html});
    }
    if(relative==='/games/yut/play.mjs'){
      const bridge=`\nwindow.__yutTest={state:()=>structuredClone(game),async finish(){let next=local;for(let i=0;i<2500&&next.phase!=='won';i++){const action=computerAction(next);if(!action)throw Error('No legal action');next=act(next,action);}if(next.phase!=='won')throw Error('Round did not finish');local=next;await showState(local,false);showResult();return structuredClone(local);}};`;
      return route.fulfill({contentType:'text/javascript',body:readFileSync(file,'utf8')+bridge});
    }
    return route.fulfill({path:file,contentType:/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':undefined});
  });
  try{
    await page.goto('https://fixture.test/games/yut/');
    await page.locator('#entry-controls [data-kind=together]').click();
    await page.locator('#entry-controls .yut-appearance .character-picker summary').click();
    assert.equal(await page.locator('#entry-controls .yut-appearance [data-character-choice]').count(),24);
    assert.equal(await page.locator('#entry-controls .yut-appearance .character-portrait').first().evaluate(el=>getComputedStyle(el).visibility),'visible');
    await page.locator('#entry-controls .yut-appearance [data-character-choice="12"]').click();
    await page.locator('#entry-controls .theme-picker summary').click();
    assert.equal(await page.locator('#entry-controls [data-theme-choice]').count(),6);
    assert.equal(await page.locator('#entry-controls .theme-picker canvas').first().evaluate(el=>getComputedStyle(el).visibility),'visible');
    await page.locator('#entry-controls [data-theme-choice=forest]').click();
    await page.locator('#entry-controls [data-choice=pairs]').click();
    assert.equal(await page.locator('#team-count').inputValue(),'4');
    assert.equal(await page.locator('#team-count').isDisabled(),true);
    await page.locator('#entry-controls [data-choice=best3]').click();
    await page.locator('#entry-controls .ge-more>summary').click();
    await page.locator('#team-pieces-0').selectOption('2');
    await page.locator('#team-pieces-1').selectOption('2');
    assert.equal(await page.locator('#team-pieces-2').inputValue(),'2');
    assert.equal(await page.locator('#team-pieces-3').inputValue(),'2');
    await page.locator('#entry-controls .ge-more>summary').click();
    for(const width of [320,390,768]){
      await page.setViewportSize({width,height:820});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'entry fits '+width+'px');
    }
    await page.setViewportSize({width:390,height:820});
    if(process.env.YUT_SCREENSHOTS)await page.screenshot({path:path.join(process.env.YUT_SCREENSHOTS,'yut-storybook-entry.png'),fullPage:true});
    await page.getByRole('button',{name:'게임 시작하기',exact:true}).click();
    await page.locator('#first-seat:not([hidden])').waitFor();
    assert.equal(await page.locator('#first-seat [data-jar]').count(),2);
    assert.equal(await page.locator('#first-seat .is-first').count(),0,'no winning jar cue before drawing');
    assert.match(await page.locator('#first-seat').evaluate(el=>getComputedStyle(el).backgroundImage),/storybook-yard\.webp/);
    for(const [width,height] of [[320,568],[390,820],[768,820]]){
      await page.setViewportSize({width,height});
      const bounds=await page.locator('#first-seat').boundingBox();
      for(const jar of await page.locator('#first-seat [data-jar]').all()){
        const box=await jar.boundingBox();assert.ok(box.x>=bounds.x&&box.x+box.width<=bounds.x+bounds.width+1,'jar fits horizontally');
        assert.ok(box.y>=bounds.y&&box.y+box.height<=bounds.y+bounds.height+1,'jar fits vertically');
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await page.setViewportSize({width:390,height:820});
    if(process.env.YUT_SCREENSHOTS)await page.screenshot({path:path.join(process.env.YUT_SCREENSHOTS,'yut-storybook-jars.png')});
    await page.locator('#first-seat [data-jar="1"]').click();
    await page.getByRole('button',{name:'시작하기',exact:true}).waitFor();
    const opening=await page.evaluate(()=>__yutTest.state());
    assert.equal(opening.chosenJar,1);assert.equal(opening.teamMode,'pairs');
    assert.deepEqual(await page.locator('#first-seat .jar-flag text').allTextContents(),opening.firstSeatDraw.flags);
    assert.equal(await page.locator('#first-seat button:enabled').count(),0);
    if(process.env.YUT_SCREENSHOTS)await page.screenshot({path:path.join(process.env.YUT_SCREENSHOTS,'yut-storybook-flags.png')});
    await page.getByRole('button',{name:'시작하기',exact:true}).click();
    await page.locator('#first-seat').waitFor({state:'hidden'});
    assert.equal(await page.locator('#board').getAttribute('data-board-theme'),'forest');
    let state=await page.evaluate(()=>__yutTest.state());
    assert.deepEqual(state.seatSides,[0,1,0,1]);assert.equal(state.playerAnimals[0],12);assert.equal(state.pawns.length,2);
    assert.match(await page.locator('#series-score').textContent(),/1판.*0 : 0/);
    if(process.env.YUT_SCREENSHOTS)await page.screenshot({path:path.join(process.env.YUT_SCREENSHOTS,'yut-storybook-board.png')});
    const seriesId=state.series.id,finished=[];
    for(let round=1;round<=3;round++){
      const completed=await page.evaluate(()=>__yutTest.finish());finished.push(completed.roundId);
      await page.locator('.game-result-dialog[open]').waitFor();
      assert.equal(completed.series.round,round);assert.equal(completed.series.id,seriesId);
      assert.equal(completed.series.scores.reduce((a,b)=>a+b,0),round);
      assert.equal(await page.locator('.yut-highlight').count(),1);
      await page.locator('.highlight-play:enabled').waitFor();
      const before=await page.evaluate(()=>JSON.stringify(__yutTest.state()));
      await page.locator('.highlight-play').click();
      await page.locator('.highlight-play:enabled').waitFor();
      assert.equal(await page.evaluate(()=>JSON.stringify(__yutTest.state())),before,'replay never changes game or score');
      if(process.env.YUT_SCREENSHOTS&&round===1)await page.screenshot({path:path.join(process.env.YUT_SCREENSHOTS,'yut-storybook-highlight.png')});
      if(completed.series.winner!==null){
        assert.equal(completed.series.scores[completed.series.winner],2);
        assert.match(await page.locator('.game-result-title').textContent(),/최종 승리/);break;
      }
      await page.getByRole('button',{name:'다음 판 시작',exact:true}).click();
      await page.locator('#first-seat:not([hidden])').waitFor();
      state=await page.evaluate(()=>__yutTest.state());
      assert.ok(!finished.includes(state.roundId));assert.ok(state.revision>completed.revision);
      assert.deepEqual(state.playerAnimals,completed.playerAnimals);assert.equal(state.boardTheme,'forest');
      assert.equal(await page.locator('.game-result-dialog').count(),0);
      await page.locator('#first-seat [data-jar="0"]').click();
      await page.getByRole('button',{name:'시작하기',exact:true}).click();
    }
    assert.deepEqual(errors,[]);
  }finally{await context.close();await browser.close();}
});
