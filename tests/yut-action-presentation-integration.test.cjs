const assert=require('node:assert/strict');
const {readFileSync,existsSync,mkdirSync}=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');

async function fixture(reduced,run){
  let browser,context;
  const errors=[];
  try{
    const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||(existsSync('/tmp/chromium')?'/tmp/chromium':null);
    browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(executablePath?{executablePath}:{})});
    context=await browser.newContext({viewport:{width:320,height:568},hasTouch:true,deviceScaleFactor:1,reducedMotion:reduced?'reduce':'no-preference'});
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    await context.addInitScript(()=>{
      window.finishedCalls=0;
      window.OjjudaGuestAccess={standalone:async()=>true,canPlay:()=>true,finished(){window.finishedCalls++;}};
      window.OjjudaAdminPreview={isEnabled:()=>true};
    });
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://fixture.test')return route.fulfill({status:200,body:''});
      const relative=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname,file=path.join(root,relative);
      if(!file.startsWith(root+path.sep)||!existsSync(file))return route.fulfill({status:404,body:''});
      if(relative==='/games/yut/index.html'){
        const html=readFileSync(file,'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,tag=>/play\.mjs|shared\/games\/game-results\.js/.test(tag)?tag:'');
        return route.fulfill({contentType:'text/html',body:html});
      }
      if(relative==='/games/yut/play.mjs'){
        const bridge=`
          window.presentationEvents=[];
          const originalShowPresentation=actionPresentation.show;
          actionPresentation.show=(kind,options)=>{const shown=originalShowPresentation(kind,options);if(shown)window.presentationEvents.push({kind,animal:options.animal,count:options.count});return shown;};
          window.__presentationIntegration={
            state:()=>structuredClone(game),
            async start(kind){
              const {roll}=await import('./rules.mjs');
              let initial=newGame(kind==='victory'?4:2,12,'easy',2,[],kind==='victory'?[12,3,21,7]:[12,21],kind==='victory'?{teamMode:'pairs',matchFormat:'best3'}:{});
              initial={...initial,eventTiles:{}};
              const nearFinish=Array.from({length:20},(_,i)=>(i+1)%20);
              if(kind==='capture')initial.pawns=[[[],[]],[[1,2],[]]];
              if(kind==='carry')initial.pawns=[[[],[1,2]],[[],[]]];
              if(kind==='carry-tile')initial.eventTiles={2:'carry'};
              if(kind==='finish')initial.pawns=[[nearFinish,[]],[[],[]]];
              if(kind==='victory')initial.pawns=[[nearFinish,[...nearFinish,FINISH]],[[],[]]];
              const steps=kind==='finish'||kind==='victory'?1:2;
              local=roll(initial,steps===1?[0,1,0,0]:[1,1,0,0]);
              showTable();await showState(local,false);window.presentationEvents=[];
              const before=structuredClone(local);
              const option=moves(local,steps).find(move=>move.index===0&&!move.shortcut);
              if(!option)throw Error('Expected a legal integration-fixture move');
              local=act(local,{type:'move',index:option.index,shortcut:option.shortcut,steps,roundId:local.roundId,revision:local.revision});
              await showState(local,true);return {before,after:structuredClone(local)};
            },
            async repeat(){await showState(local,true);},
            async revisionOnly(){local={...local,revision:local.revision+1};await showState(local,true);return structuredClone(local);},
            leave(){showEntry('together');}
          };
        `;
        return route.fulfill({contentType:'text/javascript',body:readFileSync(file,'utf8')+bridge});
      }
      return route.fulfill({path:file,contentType:/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':undefined});
    });
    await page.goto('https://fixture.test/games/yut/');await page.waitForFunction(()=>window.__presentationIntegration);
    await run(page);
    assert.deepEqual(errors,[]);
  }finally{try{await context?.close();}finally{await browser?.close();}}
}

for(const reduced of [false,true])test('real committed actions show once and reconnect revisions stay quiet (reduced='+reduced+')',async()=>{
  await fixture(reduced,async page=>{
    for(const [scenario,kind,count] of [['capture','capture',1],['carry','carry',2],['carry-tile','carry',2],['finish','finish',1]]){
      const {before,after}=await page.evaluate(scenario=>__presentationIntegration.start(scenario),scenario);
      assert.equal(after.revision,before.revision+1);
      assert.deepEqual(await page.evaluate(()=>presentationEvents),[{kind,animal:12,count}]);
      const host=page.locator('.yut-action-presentation');
      assert.equal(await host.isVisible(),true);assert.equal(await host.getAttribute('data-kind'),kind);
      if(reduced)assert.equal(await page.locator('.yut-action-card').evaluate(node=>getComputedStyle(node).animationName),'none');
      if(!reduced&&process.env.YUT_PRESENTATION_PROOF_DIR){
        await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.yut-action-card')).opacity)>=.98);
        mkdirSync(process.env.YUT_PRESENTATION_PROOF_DIR,{recursive:true});
        await page.screenshot({path:path.join(process.env.YUT_PRESENTATION_PROOF_DIR,'integrated-'+scenario+'-320.png')});
      }
      await page.evaluate(()=>__presentationIntegration.repeat());
      assert.equal(await page.evaluate(()=>presentationEvents.length),1,'rendering the same state cannot repeat the event');
      const resumed=await page.evaluate(()=>__presentationIntegration.revisionOnly());
      assert.deepEqual(resumed,{...after,revision:after.revision+1});
      assert.equal(await page.evaluate(()=>presentationEvents.length),1,'a reconnect revision cannot repeat the event');
      assert.equal(await host.isHidden(),true,'new authoritative state clears an older visual cue');
    }
    await page.evaluate(()=>__presentationIntegration.start('capture'));
    await page.evaluate(()=>__presentationIntegration.leave());
    assert.equal(await page.locator('#setup').isVisible(),true);
    assert.equal(await page.locator('.yut-action-presentation').isHidden(),true);
  });
});

test('the winner strip keeps both partner selections and does not settle a series twice',async()=>{
  await fixture(true,async page=>{
    const {after}=await page.evaluate(()=>__presentationIntegration.start('victory'));
    assert.equal(after.phase,'won');assert.equal(after.winner,0);assert.deepEqual(after.series.scores,[1,0]);
    await page.locator('.game-result-dialog[open]').waitFor();
    assert.deepEqual(await page.locator('.game-result-dialog .yut-victory-animal').evaluateAll(nodes=>nodes.map(node=>Number(node.dataset.animal))),[12,21]);
    assert.equal(await page.locator('.game-result-dialog .game-result-extra>div>:first-child').getAttribute('class'),'yut-victory-portrait');
    assert.equal(await page.locator('.yut-action-presentation').isHidden(),true,'the event panel is removed before the result dialog');
    if(process.env.YUT_PRESENTATION_PROOF_DIR){
      mkdirSync(process.env.YUT_PRESENTATION_PROOF_DIR,{recursive:true});
      await page.screenshot({path:path.join(process.env.YUT_PRESENTATION_PROOF_DIR,'integrated-victory-320.png')});
    }
    await page.evaluate(()=>__presentationIntegration.revisionOnly());
    assert.equal(await page.locator('.yut-victory-portrait').count(),1);
    assert.deepEqual((await page.evaluate(()=>__presentationIntegration.state())).series.scores,[1,0]);
    assert.equal(await page.evaluate(()=>finishedCalls),0,'the continuing series does not finish the guest session');
    await page.getByRole('button',{name:'다음 판 시작',exact:true}).click();
    const next=await page.evaluate(()=>__presentationIntegration.state());
    assert.equal(next.series.round,2);assert.deepEqual(next.series.scores,[1,0]);assert.equal(next.series.id,after.series.id);
    assert.equal(await page.locator('.yut-victory-portrait').count(),0);
  });
});
