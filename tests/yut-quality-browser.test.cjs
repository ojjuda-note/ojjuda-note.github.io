const assert=require('node:assert/strict');
const {readFileSync,existsSync,mkdirSync,writeFileSync,renameSync}=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const root=path.resolve(process.env.YUT_FIXTURE_ROOT||path.join(__dirname,'..'));
const baseline=process.env.YUT_VARIANT==='baseline';
const proof=process.env.YUT_PROOF_DIR||process.env.YUT_SCREENSHOTS;
if(proof)mkdirSync(proof,{recursive:true});
const sizes=[[320,568],[390,820],[768,820]];
const capture=async(page,name,fullPage=false)=>{if(proof)await page.screenshot({path:path.join(proof,name+'.png'),fullPage});};

async function verifyPreferences(page){
  await page.locator('#settings').click();
  await page.getByRole('button',{name:'동작 줄이기 꺼짐',exact:true}).click();
  assert.equal(await page.locator('html').getAttribute('data-yut-motion'),'reduced');
  await page.getByRole('button',{name:'진동 꺼짐',exact:true}).click();
  assert.ok(await page.evaluate(()=>window.__vibrationCalls.some(value=>value===12)),'supported vibration can be enabled');
  await page.reload();
  await page.locator('#entry-controls .ge-primary').waitFor();
  assert.equal(await page.locator('html').getAttribute('data-yut-motion'),'reduced','motion preference survives reload');
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('ojjuda.yut.feedback.v1'))),{reduceMotion:true,haptics:true});
  await page.locator('#entry-controls [data-kind=together]').click();
  await page.getByRole('button',{name:'게임 시작하기',exact:true}).click();
  await page.locator('#settings').click();
  await page.getByRole('button',{name:'동작 줄이기 켜짐',exact:true}).click();
  assert.equal(await page.locator('html').getAttribute('data-yut-motion'),'full');
  await page.getByRole('button',{name:'진동 켜짐',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.__vibrationCalls.at(-1)),0,'disabling vibration cancels the pending pattern');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#close').click();await page.locator('#settings').click();
  const system=page.getByRole('button',{name:'동작 줄이기 · 기기 설정',exact:true});
  assert.equal(await system.isDisabled(),true);assert.equal(await system.getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('html').getAttribute('data-yut-motion'),'reduced','the OS setting overrides saved full motion');
  await page.locator('#close').click();
  await page.locator('#first-seat [data-jar="0"]').click();
  assert.equal(await page.locator('#first-seat .jar-flag').first().evaluate(el=>getComputedStyle(el).animationName),'none');
  await page.getByRole('button',{name:'시작하기',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__vibrationCalls.filter(value=>value!==0).length),0,'vibration stays off during another draw');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.getByRole('button',{name:'시작하기',exact:true}).click();
  assert.equal(await page.evaluate(()=>__yutTest.revisionOnly()),0,'a reconnect revision does not replay the previous throw');
  assert.deepEqual(await page.evaluate(()=>__yutTest.revisionMoveOnly()),{movingFrames:0,landSounds:0,pulses:0},'a reconnect revision does not replay an already completed move, its sound or vibration');
  await page.goto('https://fixture.test/games/yut/?test-haptics=unsupported');
  await page.locator('#entry-controls [data-kind=together]').click();
  await page.getByRole('button',{name:'게임 시작하기',exact:true}).click();
  await page.locator('#settings').click();
  assert.equal(await page.getByRole('button',{name:/^진동 /}).count(),0,'unsupported vibration is not offered');
}

test('quality evidence compares the complete series and verifies saved feedback and reconnect rendering',async()=>{
  let browser,context,page,video;const errors=[];
  const report={variant:baseline?'baseline':'current',fixtureRoot:root,sourceRevision:process.env.YUT_SOURCE_REVISION||'local-uncommitted',environment:(process.env.CI?'CI':'Local')+' Chromium emulated mobile; not an Android device or a real-device 60fps result',browser:null,node:process.version,viewport:{width:390,height:820},deviceScaleFactor:1,network:'local routed repository fixture; external requests stubbed; no network or CPU throttling',recording:proof?'Playwright video is enabled during measurement; audio is not captured':'disabled',haptics:'API support and requests are simulated; no hardware vibration is measured',newFeatureChecks:baseline?'skipped in this comparison run; saved feedback and reconnect regressions are exercised on the active revision':'pending',passed:false};
  try{
    browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
    report.browser=browser.version();
    context=await browser.newContext({viewport:{width:390,height:820},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'no-preference',...(proof?{recordVideo:{dir:path.join(proof,'video'),size:{width:390,height:820}}}:{})});
    page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));video=page.video();
    await context.addInitScript(()=>{
      window.OjjudaGuestAccess={standalone:async()=>true,canPlay:()=>true,finished(){}};
      window.OjjudaAdminPreview={isEnabled:()=>true};
      window.__vibrationCalls=[];
      Object.defineProperty(navigator,'vibrate',{configurable:true,value:new URL(location.href).searchParams.get('test-haptics')==='unsupported'?undefined:pattern=>{window.__vibrationCalls.push(pattern);return true;}});
      window.__yutPerf={frameIntervals:[],inputToFeedback:[],started:false};
      document.addEventListener('pointerdown',event=>{
        if(!event.target.closest?.('#first-seat [data-jar]')||window.__yutPerf.started)return;
        const data=window.__yutPerf;data.started=true;data.pointerType=event.pointerType;data.startedAt=performance.now();
        let previous=null;
        function sample(now){if(previous!==null)data.frameIntervals.push(now-previous);previous=now;if(data.frameIntervals.length<120)requestAnimationFrame(sample);}
        requestAnimationFrame(sample);
        const observer=new MutationObserver(()=>{if(!document.querySelector('#first-seat .is-chosen'))return;observer.disconnect();requestAnimationFrame(()=>data.inputToFeedback.push(performance.now()-data.startedAt));});
        observer.observe(document.getElementById('first-seat'),{attributes:true,subtree:true});
      },true);
      document.addEventListener('click',event=>{
        if(!event.target.closest?.('#first-seat [data-jar]')||window.__yutPerf.afterPick)return;
        const layer=document.getElementById('first-seat');
        window.__yutPerf.afterPick={busy:layer.getAttribute('aria-busy'),flags:[...layer.querySelectorAll('.jar-flag text')].map(node=>node.textContent),firstCues:layer.querySelectorAll('.is-first').length,labels:[...layer.querySelectorAll('[data-jar]')].map(node=>node.getAttribute('aria-label'))};
      });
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
        const bridge=`\nwindow.__yutTest={
          state:()=>structuredClone(game),
          async finish(){let next=local;for(let i=0;i<2500&&next.phase!=='won';i++){const action=computerAction(next);if(!action)throw Error('No legal action');next=act(next,action);}if(next.phase!=='won')throw Error('Round did not finish');local=next;await showState(local,false);showResult();return structuredClone(local);},
          async revisionOnly(){const original=local;local={...local,phase:'roll',sticks:[1,1,1,1],steps:4,pendingRolls:[4],throwSeed:314159,lastMove:null,revision:local.revision+1};await showState(local,false);const play=toss.play;let calls=0;toss.play=(...args)=>{calls++;return play(...args);};try{local={...local,revision:local.revision+1};await showState(local,true);return calls;}finally{toss.play=play;local=original;await showState(local,false);}},
          async revisionMoveOnly(){
            const original=local,{roll}=await import('./rules.mjs');
            let next=roll(roll(newGame(2,0,'easy',2,[]),[1,1,1,1]),[1,1,0,0]);
            next=act(next,{type:'move',index:0,shortcut:false,steps:4});
            if(next.phase!=='move'||JSON.stringify(pendingRolls(next))!=='[2]'||JSON.stringify(next.lastMove?.frames)!=='[1,2,3,4]')throw Error('The legal queued-roll movement fixture changed');
            local=next;await showState(local,false);
            const originalDraw=draw,land=sounds.land,pulse=feedback.pulse,calls={movingFrames:0,landSounds:0,pulses:0};
            draw=(...args)=>{if(args[1])calls.movingFrames++;return originalDraw(...args);};
            sounds.land=(...args)=>{calls.landSounds++;return land(...args);};
            feedback.pulse=(...args)=>{calls.pulses++;return pulse(...args);};
            try{local={...local,revision:local.revision+1};await showState(local,true);return calls;}
            finally{draw=originalDraw;sounds.land=land;feedback.pulse=pulse;local=original;await showState(local,false);}
          }
        };`;
        return route.fulfill({contentType:'text/javascript',body:readFileSync(file,'utf8')+bridge});
      }
      return route.fulfill({path:file,contentType:/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':undefined});
    });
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
      await capture(page,'entry-'+width,true);
    }
    await page.setViewportSize({width:390,height:820});
    await page.getByRole('button',{name:'게임 시작하기',exact:true}).click();
    await page.locator('#first-seat:not([hidden])').waitFor();
    assert.equal(await page.locator('#first-seat [data-jar]').count(),2);
    assert.equal(await page.locator('#first-seat .is-first').count(),0,'no winning jar cue before drawing');
    assert.match(await page.locator('#first-seat').evaluate(el=>getComputedStyle(el).backgroundImage),baseline?/storybook-yard\.webp/:/minhwa-yard-v1\.webp/);
    for(const [width,height] of [[320,568],[390,820],[768,820]]){
      await page.setViewportSize({width,height});
      const bounds=await page.locator('#first-seat').boundingBox();
      for(const jar of await page.locator('#first-seat [data-jar]').all()){
        const box=await jar.boundingBox();assert.ok(box.x>=bounds.x&&box.x+box.width<=bounds.x+bounds.width+1,'jar fits horizontally');
        assert.ok(box.y>=bounds.y&&box.y+box.height<=bounds.y+bounds.height+1,'jar fits vertically');
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await capture(page,'jars-'+width);
    }
    await page.setViewportSize({width:390,height:820});
    await page.locator('#first-seat [data-jar="1"]').tap();
    if(!baseline){
      const pending=await page.evaluate(()=>window.__yutPerf.afterPick);
      assert.equal(pending.busy,'true');assert.deepEqual(pending.flags,['','']);assert.equal(pending.firstCues,0);
      for(const label of pending.labels)assert.doesNotMatch(label,/선공|후공/);
    }
    await page.getByRole('button',{name:'시작하기',exact:true}).waitFor();
    await page.waitForFunction(()=>window.__yutPerf.frameIntervals.length===120);
    const measured=await page.evaluate(()=>window.__yutPerf);
    const distribution=values=>{const sorted=[...values].sort((a,b)=>a-b);return {samples:sorted.length,p95Ms:sorted.length?sorted[Math.ceil(sorted.length*.95)-1]:null,maxMs:sorted.length?sorted.at(-1):null};};
    report.performance={phase:'first jar opening at 390x820, no-preference motion, no viewport changes during 120 rAF intervals',pointerType:measured.pointerType,inputToFeedback:{...distribution(measured.inputToFeedback),definition:'pointerdown to the first animation frame after the chosen-jar DOM update; not hardware display latency'},rafInterval:distribution(measured.frameIntervals)};
    const opening=await page.evaluate(()=>__yutTest.state());
    assert.equal(opening.chosenJar,1);assert.equal(opening.teamMode,'pairs');
    assert.deepEqual(await page.locator('#first-seat .jar-flag text').allTextContents(),opening.firstSeatDraw.flags);
    assert.equal(await page.locator('#first-seat button:enabled').count(),0);
    for(const [width,height] of sizes){await page.setViewportSize({width,height});await capture(page,'flags-'+width);}
    await page.setViewportSize({width:390,height:820});
    await page.getByRole('button',{name:'시작하기',exact:true}).click();
    await page.locator('#first-seat').waitFor({state:'hidden'});
    assert.equal(await page.locator('#board').getAttribute('data-board-theme'),'forest');
    let state=await page.evaluate(()=>__yutTest.state());
    assert.deepEqual(state.seatSides,[0,1,0,1]);assert.equal(state.playerAnimals[0],12);assert.equal(state.pawns.length,2);
    assert.match(await page.locator('#series-score').textContent(),/1판.*0 : 0/);
    report.layout={mode:baseline?'diagnostic: baseline control positions are recorded without new layout assertions':'enforced: every game action remains inside the viewport',viewports:[]};
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const controls=await page.locator('#actions button:visible').evaluateAll(buttons=>buttons.map(button=>{const box=button.getBoundingClientRect();return {label:button.textContent,x:box.x,y:box.y,width:box.width,height:box.height,right:box.right,bottom:box.bottom};}));
      const board=await page.locator('#board').boundingBox();
      const fits=controls.length>0&&controls.every(box=>box.x>=0&&box.y>=0&&box.right<=width+1&&box.bottom<=height+1);
      report.layout.viewports.push({width,height,board,controls,allActionsFit:fits});
      if(!baseline){
        assert.ok(fits,'all game action buttons fit '+width+'×'+height+' without scrolling');
        assert.ok(controls.every(box=>box.height>=44),'game actions keep a 44px touch target');
        assert.ok(board.width>=280&&board.height>=280,'the board stays readable at '+width+'×'+height);
      }
      await capture(page,'board-'+width);
    }
    if(!baseline){
      await page.setViewportSize({width:320,height:568});
      const beforeTap=await page.evaluate(()=>__yutTest.state());
      await page.locator('#actions .cast-btn').tap();
      await page.waitForFunction(before=>{const state=__yutTest.state();return state.roundId===before.roundId&&state.revision>before.revision;},beforeTap);
      await page.locator('#toss-layer').waitFor({state:'hidden'});
      const afterTap=await page.evaluate(()=>__yutTest.state());
      assert.equal(afterTap.sticks.length,4);assert.ok(['roll','move'].includes(afterTap.phase));
      report.layout.touchRoll={viewport:{width:320,height:568},roundId:afterTap.roundId,revisionBefore:beforeTap.revision,revisionAfter:afterTap.revision,passed:true};
      await capture(page,'touch-roll-320');
    }
    await page.setViewportSize({width:390,height:820});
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
      if(round===1)for(const [width,height] of sizes){await page.setViewportSize({width,height});await capture(page,'result-'+width);}
      await page.setViewportSize({width:390,height:820});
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
    if(!baseline){
      await page.getByRole('button',{name:'다시 한 판',exact:true}).click();
      await page.locator('#first-seat:not([hidden])').waitFor();
      await verifyPreferences(page);report.newFeatureChecks='passed';
      await capture(page,'settings-verified');
    }
    assert.deepEqual(errors,[]);
    report.passed=true;
  }catch(error){report.failure=error.message;if(page)await capture(page,'failure',true).catch(()=>{});throw error;
  }finally{
    report.pageErrors=errors;
    const cleanupErrors=[];
    try{await context?.close();}catch(error){cleanupErrors.push(error);}
    try{if(video&&proof)renameSync(await video.path(),path.join(proof,'storybook-journey.webm'));}catch(error){cleanupErrors.push(error);}
    try{await browser?.close();}catch(error){cleanupErrors.push(error);}
    if(cleanupErrors.length){report.passed=false;report.cleanupErrors=cleanupErrors.map(error=>error.message);}
    if(proof)writeFileSync(path.join(proof,'measurements.json'),JSON.stringify(report,null,2)+'\n');
    if(cleanupErrors.length&&!report.failure)throw cleanupErrors[0];
  }
});
