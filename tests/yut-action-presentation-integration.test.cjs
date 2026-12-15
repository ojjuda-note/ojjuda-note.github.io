const assert=require('node:assert/strict');
const {readFileSync,existsSync,mkdirSync,writeFileSync}=require('node:fs');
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
      // Observe real Canvas text while forwarding every drawing operation.
      const fillText=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function(...args){
        if(this.canvas.id==='board'&&window.__boardPaintProbe)window.__boardPaintProbe.labels.push(String(args[0]));
        return fillText.apply(this,args);
      };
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
      if(relative==='/games/yut/board.mjs'){
        const source=readFileSync(file,'utf8'),marker='function paint(time) {';
        assert.ok(source.includes(marker),'the board paint observer must attach to the real renderer');
        return route.fulfill({contentType:'text/javascript',body:source.replace(marker,marker+'\n    window.__boardPaintProbe={animals:[],labels:[],time};')});
      }
      if(relative==='/games/yut/zodiac.mjs'){
        const source=readFileSync(file,'utf8'),marker='export function drawZodiac(ctx,project,x,y,z,size,animal,teamColor,index,pose={}){';
        assert.ok(source.includes(marker),'the character observer must attach to the real drawing function');
        return route.fulfill({contentType:'text/javascript',body:source.replace(marker,marker+"\n  if(ctx.canvas?.id==='board'&&window.__boardPaintProbe)window.__boardPaintProbe.animals.push({animal,x,y,z,size,action:pose.action});")});
      }
      if(relative==='/games/yut/play.mjs'){
        const bridge=`
          window.presentationEvents=[];
          const originalShowPresentation=actionPresentation.show;
          actionPresentation.show=(kind,options)=>{const shown=originalShowPresentation(kind,options);if(shown)window.presentationEvents.push({kind,animal:options.animal,count:options.count});return shown;};
          window.__presentationIntegration={
            state:()=>structuredClone(game),
            idle:()=>!busy&&!casting,
            async start(kind){
              const {roll}=await import('./rules.mjs');
              const stackSize=kind.startsWith('carry-stack-')?Number(kind.slice('carry-stack-'.length)):0;
              let initial=newGame(kind==='victory'?4:2,12,'easy',stackSize?4:2,[],kind==='victory'?[12,3,21,7]:[12,21],kind==='victory'?{teamMode:'pairs',matchFormat:'best3'}:{});
              initial={...initial,eventTiles:{}};
              const nearFinish=Array.from({length:20},(_,i)=>(i+1)%20);
              if(kind==='capture')initial.pawns=[[[],[]],[[1,2],[]]];
              if(kind==='carry')initial.pawns=[[[],[1,2]],[[],[]]];
              if(kind==='carry-tile')initial.eventTiles={2:'carry'};
              if(stackSize){
                initial.eventTiles={4:'carry'};
                initial.pawns[0]=Array.from({length:4},(_,index)=>index<stackSize?[1,2]:[]);
              }
              if(kind==='finish')initial.pawns=[[nearFinish,[]],[[],[]]];
              if(kind==='victory')initial.pawns=[[nearFinish,[...nearFinish,FINISH]],[[],[]]];
              const steps=kind==='finish'||kind==='victory'?1:2;
              // Bank a legal extra throw so the enlarged group can move again
              // through the normal controls without changing turns by hand.
              local=stackSize?roll(roll(initial,[1,1,1,1]),[1,1,0,0]):roll(initial,steps===1?[0,1,0,0]:[1,1,0,0]);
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

async function paintedStack(page,count){
  await page.waitForFunction(count=>{
    const frame=window.__boardPaintProbe;
    return frame?.animals.length===count&&frame.labels.some(label=>label.endsWith(' 1–'+count));
  },count);
  const frame=await page.evaluate(()=>structuredClone(window.__boardPaintProbe));
  assert.equal(frame.animals.length,count,'the real board draws each carried character once');
  assert.deepEqual(frame.animals.map(actor=>actor.animal),Array(count).fill(12),'the chosen animal survives pickup');
  assert.ok(frame.animals.every(actor=>actor.size>0));
  assert.equal(frame.labels.filter(label=>/^(?:대한|●) 1–[34]$/.test(label)).length,1,'one group label contains every carried pawn number');
  assert.ok(frame.labels.some(label=>label.endsWith(' 1–'+count)));
  return frame;
}

for(const reduced of [false,true])test('carry squares grow existing stacks and keep every character together through the next UI move (reduced='+reduced+')',async()=>{
  await fixture(reduced,async page=>{
    for(const stackSize of [2,3]){
      const scenario='carry-stack-'+stackSize,count=stackSize+1;
      const {before,after}=await page.evaluate(scenario=>__presentationIntegration.start(scenario),scenario);
      const indices=Array.from({length:count},(_,index)=>index),route=[1,2,3,4];
      assert.deepEqual(before.pendingRolls,[4,2]);
      assert.equal(after.revision,before.revision+1);
      assert.equal(after.phase,'move');assert.equal(after.team,0);
      assert.deepEqual(after.pendingRolls,[4]);
      assert.equal(after.lastMove.pickedUp,stackSize,'one waiting pawn joins an already carried group');
      assert.deepEqual(after.lastMove.indices,indices.slice(0,-1),'the arriving group keeps its original members');
      assert.deepEqual(after.pawns[0],Array.from({length:4},(_,index)=>index<count?route:[]));
      assert.deepEqual(after.pawns[1],[[],[],[],[]]);
      assert.match(after.note,new RegExp('대기 중인 '+count+'번 말을 업었어요'));
      assert.deepEqual(await page.evaluate(()=>presentationEvents),[{kind:'carry',animal:12,count}]);
      assert.equal(await page.locator('.yut-action-title').textContent(),'업었다!');
      assert.equal(await page.locator('.yut-action-count').textContent(),count+'말');
      const group=page.locator('#pawn-picker [data-pawn="0"]');
      assert.match(await group.getAttribute('aria-label'),new RegExp('4번 칸 · 업은 말 '+count+'개$'));
      const boardLabel=await page.locator('#board').getAttribute('aria-label');
      assert.equal((boardLabel.match(/· 4번 칸/g)||[]).length,count,'the accessible board includes every newly carried pawn');
      const carriedFrame=await paintedStack(page,count);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'the 320px viewport does not overflow');
      if(process.env.YUT_PRESENTATION_PROOF_DIR){
        await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.yut-action-card')).opacity)>=.98);
        mkdirSync(process.env.YUT_PRESENTATION_PROOF_DIR,{recursive:true});
        await page.screenshot({path:path.join(process.env.YUT_PRESENTATION_PROOF_DIR,scenario+'-'+(reduced?'reduced':'full')+'-320.png')});
      }
      // Use the live controls for the next move, including normal selection and
      // act/showState handling; no fixture mutation supplies its result.
      await group.click();
      await page.getByRole('button',{name:'4칸 이동 · 8번 칸',exact:true}).click();
      await page.waitForFunction(revision=>__presentationIntegration.state().revision===revision&&__presentationIntegration.idle(),after.revision+1);
      const next=await page.evaluate(()=>__presentationIntegration.state());
      const nextRoute=[1,2,3,4,5,6,7,8];
      assert.deepEqual(next.lastMove.indices,indices,'the picked-up pawn moves with every original group member');
      assert.deepEqual(next.lastMove.frames,[5,6,7,8]);
      assert.equal(next.lastMove.pickedUp,null);
      assert.deepEqual(next.pawns[0],Array.from({length:4},(_,index)=>index<count?nextRoute:[]));
      assert.deepEqual(next.pawns[1],[[],[],[],[]]);
      assert.deepEqual(await page.evaluate(()=>presentationEvents),[{kind:'carry',animal:12,count}],'moving the enlarged group does not announce another pickup');
      assert.equal(await page.locator('.yut-action-presentation').isHidden(),true);
      // Let the last board.setState paint before checking its actual draw calls.
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const movedFrame=await paintedStack(page,count);
      assert.notDeepEqual(movedFrame.animals.map(({x,z})=>[x,z]),carriedFrame.animals.map(({x,z})=>[x,z]),'the visible characters change board position together');
      if(process.env.YUT_PRESENTATION_PROOF_DIR){
        const name=scenario+'-'+(reduced?'reduced':'full');
        await page.screenshot({path:path.join(process.env.YUT_PRESENTATION_PROOF_DIR,name+'-next-move-320.png')});
        writeFileSync(path.join(process.env.YUT_PRESENTATION_PROOF_DIR,name+'.json'),JSON.stringify({
          environment:'Local Chromium 320x568, real Canvas renderer with observational probes; no authenticated service or Android device',
          reducedMotion:reduced,expectedStack:count,before,after,next,boardLabel,carriedFrame,movedFrame,passed:true
        },null,2)+'\n');
      }
    }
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
