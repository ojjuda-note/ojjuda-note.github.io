const assert=require('node:assert/strict');
const {readFileSync,existsSync}=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const SUSPENSE_MS=1500,OPENING_MS=2200;

function launchBrowser(){
  const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||(existsSync('/tmp/chromium')?'/tmp/chromium':null);
  return chromium.launch({headless:true,args:['--no-sandbox'],...(executablePath?{executablePath}:{})});
}
async function serveTestGame(context,{soundSpy=false}={}){
  await context.addInitScript(({soundSpy})=>{
    window.OjjudaGuestAccess={standalone:async()=>true,canPlay:()=>true,finished(){}};
    window.OjjudaAdminPreview={isEnabled:()=>true};
    if(soundSpy)window.__yutSoundEvents=[];
  },{soundSpy});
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
      const bridge=`\nwindow.__yutTest={state:()=>structuredClone(game),entry(kind='together'){showEntry(kind);},refreshOpening(){local=structuredClone(local);void showState(local,false);return structuredClone(local);},async finish(){let next=local;for(let i=0;i<2500&&next.phase!=='won';i++){const action=computerAction(next);if(!action)throw Error('No legal action');next=act(next,action);}if(next.phase!=='won')throw Error('Round did not finish');local=next;await showState(local,false);showResult();return structuredClone(local);}};`;
      return route.fulfill({contentType:'text/javascript',body:readFileSync(file,'utf8')+bridge});
    }
    if(relative==='/games/yut/sound.mjs'&&soundSpy){
      const source=readFileSync(file,'utf8');
      assert.match(source,/export function createTableSounds\(/);
      const spy=`\nexport function createTableSounds(...args){const sounds=createObservedTableSounds(...args);for(const name of ['stop','openingSuspense','openingReveal']){const original=sounds[name];if(typeof original!=='function')continue;sounds[name]=(...values)=>{window.__yutSoundEvents.push({name,at:Date.now(),...(name==='openingSuspense'?{elapsed:values[0]?.elapsed??0,revealMs:values[0]?.revealMs??1500}:{})});return original.apply(sounds,values);};}return sounds;}`;
      return route.fulfill({contentType:'text/javascript',body:source.replace('export function createTableSounds(','function createObservedTableSounds(')+spy});
    }
    return route.fulfill({path:file,contentType:/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':undefined});
  });
}

test('storybook setup, fair jar opening and a complete best-of-three keep shared pawns and appearance',async()=>{
  const browser=await launchBrowser();
  const context=await browser.newContext({viewport:{width:390,height:820},reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await serveTestGame(context);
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
    assert.match(await page.locator('#first-seat').evaluate(el=>getComputedStyle(el).backgroundImage),/minhwa-yard-v1\.webp/);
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

async function beginTimedLocalDraw(page){
  await page.clock.install({time:new Date('2026-12-15T12:00:00Z')});
  await page.goto('https://fixture.test/games/yut/');
  await page.locator('#entry-controls [data-kind=together]').click();
  await page.getByRole('button',{name:'게임 시작하기',exact:true}).click();
  await page.locator('#first-seat:not([hidden])').waitFor();
  await page.clock.pauseAt(new Date('2026-12-15T12:01:00Z'));
  await page.evaluate(()=>{Math.random=()=>.9;window.__yutSoundEvents.length=0;});
  await page.locator('#first-seat [data-jar="1"]').dispatchEvent('click');
  return page.evaluate(()=>__yutTest.state());
}

test('jar lifecycle cancels pending reveal and sound after leaving for the online entry',async()=>{
  const browser=await launchBrowser(),context=await browser.newContext({viewport:{width:390,height:820},reducedMotion:'no-preference'});
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await serveTestGame(context,{soundSpy:true});
  try{
    const drawn=await beginTimedLocalDraw(page);
    await page.clock.runFor(900);assertSuspense(await openingView(page),1,false);
    await page.evaluate(()=>__yutTest.entry('online'));
    assert.equal(await page.locator('#setup').isVisible(),true);
    assert.equal(await page.locator('#tabletop').isHidden(),true);
    assert.equal(await page.locator('#first-seat').isHidden(),true);
    await page.clock.runFor(1800);
    assert.equal(await page.locator('#first-seat').isHidden(),true,'the old reveal cannot reopen the jars after leaving');
    assert.equal(await page.locator('#first-seat.resolved').count(),0);
    assert.deepEqual(await page.locator('#first-seat .jar-flag text').allTextContents(),['','']);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    await page.clock.runFor(1000);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await page.clock.runFor(OPENING_MS);
    assert.equal(await page.locator('#setup').isVisible(),true);
    assert.equal(await page.locator('#entry-controls [data-kind=online]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#first-seat').isHidden(),true,'returning to the public entry cannot revive an abandoned opening');
    const events=await page.evaluate(()=>structuredClone(window.__yutSoundEvents));
    assert.equal(events.filter(event=>event.name==='openingSuspense').length,1);
    assert.deepEqual(events.filter(event=>event.name==='openingReveal'),[],'no reveal sound may play after navigation');
    assert.ok(events.some(event=>event.name==='stop'&&event.at===drawn.firstSeatAt+900),'leaving stops the active sound immediately');
    assert.equal((await page.evaluate(()=>__yutTest.state())).roundId,drawn.roundId);
    assert.deepEqual(errors,[]);
  }finally{await context.close();await browser.close();}
});

test('jar lifecycle resumes a local BFCache opening at 1000ms without resetting the 2200ms deadline',async()=>{
  const browser=await launchBrowser(),context=await browser.newContext({viewport:{width:390,height:820},reducedMotion:'no-preference'});
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await serveTestGame(context,{soundSpy:true});
  try{
    const drawn=await beginTimedLocalDraw(page);
    await page.clock.runFor(400);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    assert.equal(await page.locator('#first-seat').isHidden(),true);
    let events=await page.evaluate(()=>structuredClone(window.__yutSoundEvents));
    assert.ok(events.some(event=>event.name==='stop'&&event.at===drawn.firstSeatAt+400));
    await page.clock.runFor(600);
    await page.evaluate(()=>{Math.random=()=>.1;window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));});
    let resumed=await page.evaluate(()=>__yutTest.state());
    assert.equal(resumed.roundId,drawn.roundId);assert.equal(resumed.firstSeatAt,drawn.firstSeatAt);
    assert.equal(resumed.chosenJar,drawn.chosenJar);assert.deepEqual(resumed.firstSeatDraw,drawn.firstSeatDraw);
    assert.equal(await page.locator('#first-seat').isVisible(),true);
    assertSuspense(await openingView(page),1,false);
    assert.equal(await page.locator('#first-seat .is-chosen svg').evaluate(svg=>getComputedStyle(svg).animationDelay),'-1s','the visual shake resumes at the elapsed position');
    events=await page.evaluate(()=>structuredClone(window.__yutSoundEvents));
    assert.deepEqual(events.filter(event=>event.name==='openingSuspense').map(event=>event.elapsed),[0,1000]);
    assert.deepEqual(events.filter(event=>event.name==='openingReveal'),[]);
    if(process.env.YUT_SCREENSHOTS)await page.screenshot({path:path.join(process.env.YUT_SCREENSHOTS,'yut-jar-resumed-suspense.png')});
    await page.clock.runFor(499);assertSuspense(await openingView(page),1,false);
    await page.clock.runFor(1);
    assert.deepEqual((await openingView(page)).jars.map(jar=>jar.text),drawn.firstSeatDraw.flags);
    events=await page.evaluate(()=>structuredClone(window.__yutSoundEvents));
    assert.deepEqual(events.filter(event=>event.name==='openingReveal').map(event=>event.at),[drawn.firstSeatAt+SUSPENSE_MS],'the interrupted timer cannot play a second reveal');
    await page.clock.runFor(699);assert.equal((await openingView(page)).canStart,false);
    await page.clock.runFor(1);assert.equal((await openingView(page)).canStart,true);
    resumed=await page.evaluate(()=>__yutTest.state());
    assert.equal(resumed.firstSeatAt,drawn.firstSeatAt);assert.equal(resumed.phase,'opening');
    await page.getByRole('button',{name:'시작하기',exact:true}).dispatchEvent('click');
    assert.equal((await page.evaluate(()=>__yutTest.state())).phase,'roll');
    assert.deepEqual(errors,[]);
  }finally{await context.close();await browser.close();}
});

async function openingView(page){
  return page.locator('#first-seat').evaluate(container=>{
    const jars=[...container.querySelectorAll('button[data-jar]')];
    const accessibility=[container,...container.querySelectorAll('*')].flatMap(node=>
      ['aria-label','aria-description','title'].map(name=>node.getAttribute(name)||''));
    const animated=[];
    for(const jar of jars)for(const node of [jar,...jar.querySelectorAll('*')]){
      const style=getComputedStyle(node),names=style.animationName.split(',').map(value=>value.trim()),durations=style.animationDuration.split(',').map(parseFloat);
      if(names.some(name=>name!=='none')&&durations.some(ms=>ms>0))animated.push({jar:Number(jar.dataset.jar),target:node.getAttribute('class')||node.tagName,names,durations});
    }
    return {classes:[...container.classList],text:container.textContent,accessibility,animated,
      jars:jars.map(jar=>{const flag=jar.querySelector('.jar-flag'),style=getComputedStyle(flag);return {
        index:Number(jar.dataset.jar),chosen:jar.classList.contains('is-chosen'),first:jar.classList.contains('is-first'),disabled:jar.disabled,
        label:jar.getAttribute('aria-label'),text:flag.querySelector('text').textContent,opacity:Number(style.opacity),
        color:getComputedStyle(jar).color,transform:style.transform,transition:style.transitionDuration.split(',').map(parseFloat),
        animation:style.animationDuration.split(',').map(parseFloat),delay:style.animationDelay.split(',').map(parseFloat)
      };}),
      canStart:[...document.querySelectorAll('#actions button')].some(button=>button.textContent==='시작하기'&&!button.disabled),
      boardLabel:document.getElementById('board').getAttribute('aria-label')};
  });
}
function assertSuspense(view,selected,reduced){
  assert.ok(view.classes.includes('jar-suspense'));
  for(const name of ['jar-drawn','jar-unveiling','resolved'])assert.equal(view.classes.includes(name),false,name+' cannot reveal the result early');
  assert.equal(view.canStart,false);
  assert.doesNotMatch([view.text,...view.accessibility].join(' '),/선공|후공/);
  assert.ok(view.jars.every(jar=>jar.text===''&&!jar.first&&jar.opacity===0&&jar.disabled));
  assert.deepEqual(view.jars.filter(jar=>jar.chosen).map(jar=>jar.index),[selected]);
  assert.ok(view.animated.every(animation=>animation.jar===selected),'only the selected jar may shake');
  if(reduced)assert.deepEqual(view.animated,[],'reduced motion removes all suspense shaking');
  else{
    assert.ok(view.animated.some(animation=>animation.target.includes('jar-lid')),'the selected lid bobs');
    assert.ok(view.animated.some(animation=>!animation.target.includes('jar-lid')),'the selected jar shakes');
  }
}

for(const reduced of [false,true])test(`jar suspense conceals every result until 1500ms and locks start until 2200ms, reduced motion ${reduced}`,async()=>{
  const browser=await launchBrowser();
  const context=await browser.newContext({viewport:reduced?{width:390,height:820}:{width:1280,height:900},reducedMotion:reduced?'reduce':'no-preference'});
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await serveTestGame(context);
  try{
    await page.clock.install({time:new Date('2026-12-15T12:00:00Z')});
    await page.goto('https://fixture.test/games/yut/');
    await page.locator('#entry-controls [data-kind=together]').click();
    await page.getByRole('button',{name:'게임 시작하기',exact:true}).click();
    await page.locator('#first-seat:not([hidden])').waitFor();
    await page.clock.pauseAt(new Date('2026-12-15T12:01:00Z'));
    const before=await openingView(page);
    // Choose the second side so a stale side-zero board label would be visible.
    await page.evaluate(()=>{Math.random=()=>.9;});
    await page.locator('#first-seat [data-jar="1"]').dispatchEvent('click');
    const drawn=await page.evaluate(()=>__yutTest.state());
    assert.equal(drawn.firstSide,1);assert.equal(drawn.firstSeatSpinMs,OPENING_MS);
    let view=await openingView(page);assertSuspense(view,1,reduced);
    assert.equal(view.boardLabel,before.boardLabel,'the board accessibility label cannot disclose the selected first side');
    await page.clock.runFor(1000);
    await page.evaluate(()=>__yutTest.refreshOpening());
    view=await openingView(page);assertSuspense(view,1,reduced);
    await page.clock.runFor(SUSPENSE_MS-1001);
    view=await openingView(page);assertSuspense(view,1,reduced);
    assert.equal((await page.evaluate(()=>__yutTest.state())).firstSeatAt,drawn.firstSeatAt,'refreshing cannot restart the draw deadline');
    if(process.env.YUT_SCREENSHOTS)await page.screenshot({path:path.join(process.env.YUT_SCREENSHOTS,'yut-jar-suspense-'+(reduced?'reduced':'normal')+'.png')});
    await page.clock.runFor(1);
    view=await openingView(page);
    assert.equal(view.classes.includes('jar-suspense'),false);
    assert.equal(view.classes.includes('jar-drawn'),true);assert.equal(view.classes.includes('jar-unveiling'),true);
    assert.equal(view.classes.includes('resolved'),false);assert.equal(view.canStart,false);
    assert.deepEqual(view.jars.map(jar=>jar.text),drawn.firstSeatDraw.flags);
    assert.ok(view.jars.every(jar=>jar.disabled));
    if(reduced)assert.ok(view.jars.every(jar=>jar.opacity===1&&jar.transition.every(ms=>ms===0)&&jar.animation.every(ms=>ms===0)));
    else view.jars.forEach(jar=>{
      const duration=jar.chosen?.7:.6,delay=jar.chosen?0:.1;
      assert.ok(jar.animation.some(ms=>Math.abs(ms-duration)<.001),'the selected flag rises for 700ms and the other for 600ms');
      assert.ok(jar.delay.some(ms=>Math.abs(ms-delay)<.001),'the other flag follows after 100ms so both finish together');
    });
    await page.clock.runFor(OPENING_MS-SUSPENSE_MS-1);
    view=await openingView(page);assert.equal(view.canStart,false);assert.equal(view.classes.includes('resolved'),false);
    assert.equal((await page.evaluate(()=>__yutTest.state())).phase,'opening');
    await page.clock.runFor(1);
    view=await openingView(page);assert.equal(view.canStart,true);assert.equal(view.classes.includes('resolved'),true);
    assert.deepEqual(view.jars.map(jar=>jar.text),drawn.firstSeatDraw.flags);
    assert.ok(view.jars.every(jar=>jar.opacity===1&&jar.transform==='none'),'both flags finish rising before start becomes available');
    view.jars.forEach((jar,index)=>assert.ok(jar.label.includes(drawn.firstSeatDraw.flags[index])));
    if(process.env.YUT_SCREENSHOTS)await page.screenshot({path:path.join(process.env.YUT_SCREENSHOTS,'yut-jar-revealed-'+(reduced?'reduced':'normal')+'.png')});
    await page.getByRole('button',{name:'시작하기',exact:true}).dispatchEvent('click');
    assert.equal(await page.locator('#first-seat').isHidden(),true);
    assert.equal((await page.evaluate(()=>__yutTest.state())).phase,'roll');
    assert.deepEqual(errors,[]);
  }finally{await context.close();await browser.close();}
});
