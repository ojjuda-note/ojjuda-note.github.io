const assert=require('node:assert/strict');
const {readFileSync,existsSync,mkdirSync,writeFileSync,statSync}=require('node:fs');
const {createHash}=require('node:crypto');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const proof=process.env.YUT_TAEGEUK_PROOF_DIR;
const flagPath='/games/yut/assets/taegeuk-board-v1.webp';
const flagFile=path.join(root,flagPath);
const expectedThemes=['storybook','forest','moonlight','winter','seaside','wood','taegeuk'];
const pausePaint=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const capture=async(page,name)=>{if(proof)await page.screenshot({path:path.join(proof,name+'.png'),fullPage:true});};
const captureBoard=async(page,name)=>{if(proof)await page.locator('#board').screenshot({path:path.join(proof,name+'.png')});};

function moduleDependency(source,name){
  const expression=new RegExp("from\\s+['\"](\\./"+name+"\\.mjs(?:\\?[^'\"]*)?)['\"]");
  const match=source.match(expression);
  assert.ok(match,'the fixture must use the actual '+name+' dependency, including its cache revision');
  return match[1];
}

function componentHtml(){
  const themeUrl='/games/yut/'+moduleDependency(readFileSync(path.join(root,'games/yut/board.mjs'),'utf8'),'themes').slice(2);
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body{margin:0;background:#f7f5ef;font-family:system-ui}#board{display:block;width:100vw;height:440px}#picker{max-width:100vw}canvas{max-width:100%}.retired{position:absolute;left:-4000px;width:320px}#retired-board{width:320px;height:440px}</style>
    <canvas id="board"></canvas><section id="picker"></section>
    <section class="retired"><canvas id="retired-board"></canvas><div id="retired-picker"></div></section>
    <script type="module">
      import {createBoard} from '/games/yut/board.mjs';
      import {themePicker} from '/games/yut/customize.mjs';
      import {THEME_IDS,loadThemeArt} from '${themeUrl}';
      const canvas=document.getElementById('board');let hit=null;
      const board=createBoard(canvas,node=>{hit=node;});
      const picker=themePicker(document,{value:'taegeuk'});document.getElementById('picker').append(picker.element);
      picker.element.querySelector('summary').click();
      const retiredBoard=createBoard(document.getElementById('retired-board'));
      retiredBoard.setTheme('taegeuk');
      const retiredPicker=themePicker(document,{value:'taegeuk'});document.getElementById('retired-picker').append(retiredPicker.element);
      board.setTargets([0,1,5,10,15,20,22,24,28]);
      window.taegeukHarness={
        ids:THEME_IDS,theme:id=>board.setTheme(id),load:()=>loadThemeArt('taegeuk'),hit:()=>hit,resetHit:()=>{hit=null;},
        map(){
          const rect=canvas.getBoundingClientRect(),hits=[],samples={};
          for(let y=5;y<rect.height;y+=10)for(let x=5;x<rect.width;x+=10){
            hit=null;canvas.dispatchEvent(new MouseEvent('click',{clientX:rect.left+x,clientY:rect.top+y}));hits.push(hit);
            if(hit!==null&&!samples[hit])samples[hit]={node:hit,x:rect.left+x,y:rect.top+y};
          }
          return {hits,samples:Object.values(samples),width:rect.width,height:rect.height};
        },
        retire(){retiredBoard.destroy();retiredPicker.destroy();},
        anotherPicker(){const next=themePicker(document,{value:'taegeuk'});document.getElementById('picker').append(next.element);next.destroy();},
        selection(){
          board.setTheme('taegeuk');board.setTargets([]);
          board.setState({boardTheme:'taegeuk',activeTeam:0,pieces:[{team:0,index:0,node:21,animal:12},{team:1,index:0,node:10,animal:21}],snap:true});
          board.setMoves([{team:0,index:0,from:21,to:22,label:'도착'}],0);
        },
        finish(){board.destroy();picker.destroy();retiredBoard.destroy();retiredPicker.destroy();}
      };window.ready=true;
    </script>`;
}

async function fixture({kind='component',image='ready',video=false,name},run){
  let browser,context,page,recording,release,closing=false;
  let requests=0;const errors=[];
  const gate=new Promise(resolve=>{release=resolve;});
  if(image==='ready')release();
  if(proof)mkdirSync(proof,{recursive:true});
  const report={name,release:JSON.parse(readFileSync(path.join(root,'game-release.json'),'utf8')),environment:'Local Chromium with real Canvas and local routed files; not an Android device or an authenticated service session',imageMode:image,video:video?'silent Playwright recording; audio is not captured':'disabled',passed:false};
  try{
    assert.equal(existsSync(flagFile),true,'the final shipped flag asset is required');
    report.asset={path:flagPath,bytes:statSync(flagFile).size,sha256:createHash('sha256').update(readFileSync(flagFile)).digest('hex')};
    const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||(existsSync('/tmp/chromium')?'/tmp/chromium':null);
    browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(executablePath?{executablePath}:{})});
    report.browser=browser.version();
    context=await browser.newContext({viewport:{width:390,height:820},hasTouch:true,deviceScaleFactor:1,reducedMotion:kind==='component'?'reduce':'no-preference',...(video&&proof?{recordVideo:{dir:path.join(proof,'video'),size:{width:390,height:820}}}:{})});
    await context.addInitScript(()=>{
      window.__flagPaints=[];window.__flagDecodes=0;
      const drawImage=CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
        const result=drawImage.call(this,source,...args);
        if(source instanceof HTMLImageElement&&source.src.includes('/taegeuk-board-v1.webp'))window.__flagPaints.push({canvas:this.canvas,src:source.src,crop:args.slice(0,4),width:source.naturalWidth,height:source.naturalHeight});
        return result;
      };
      const decode=HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode=function(...args){
        if(this.src.includes('/taegeuk-board-v1.webp'))window.__flagDecodes++;
        return decode.apply(this,args);
      };
      window.flagObservation=()=>({decodes:window.__flagDecodes,paints:window.__flagPaints.map(({canvas,...paint})=>({...paint,owner:canvas.id||canvas.closest('[data-theme-choice]')?.dataset.themeChoice||canvas.closest('[id]')?.id||(canvas.closest('.theme-picker')?'theme-picker':'detached')}))});
      // Only this local fixture supplies guest access. No live service is requested.
      window.OjjudaGuestAccess={standalone:async()=>true,canPlay:()=>true,finished(){}};
      window.OjjudaAdminPreview={isEnabled:()=>true};
    });
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://fixture.test')return route.fulfill({status:200,body:''});
      if(url.pathname===flagPath){
        requests++;await gate;
        if(closing)return;
        return image==='fail'?route.abort('failed'):route.fulfill({path:flagFile,contentType:'image/webp'});
      }
      if(url.pathname==='/taegeuk-component.html')return route.fulfill({contentType:'text/html',body:componentHtml()});
      const relative=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname,file=path.join(root,relative);
      if(!file.startsWith(root+path.sep)||!existsSync(file))return route.fulfill({status:404,body:''});
      if(relative==='/games/yut/index.html'){
        const html=readFileSync(file,'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,tag=>/play\.mjs|shared\/games\/game-results\.js/.test(tag)?tag:'');
        return route.fulfill({contentType:'text/html',body:html});
      }
      if(relative==='/games/yut/play.mjs'){
        const source=readFileSync(file,'utf8'),rules=moduleDependency(source,'rules');
        const bridge=`
          window.__taegeukPlay={state:()=>structuredClone(game),idle:()=>!busy&&!casting,
            async prepareMove(){
              const {roll}=await import('${rules}');
              let state=newGame(2,12,'easy',2,[],[12,21],{boardTheme:game.boardTheme});
              state={...state,eventTiles:{},pawns:[[[1,2],[]],[[],[]]]};
              local=roll(state,[1,1,0,0]);showTable();await showState(local,false);return structuredClone(local);
            }
          };`;
        return route.fulfill({contentType:'text/javascript',body:source+bridge});
      }
      return route.fulfill({path:file,contentType:/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':undefined});
    });
    page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));recording=page.video();
    await page.goto(kind==='app'?'https://fixture.test/games/yut/':'https://fixture.test/taegeuk-component.html',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(kind==='app'?()=>window.__taegeukPlay:()=>window.ready);
    await pausePaint(page);
    report.details=await run({page,release,requests:()=>requests});
    assert.deepEqual(errors,[]);report.passed=true;
  }catch(error){
    report.failure=error.stack||String(error);
    if(proof&&page)await page.screenshot({path:path.join(proof,name+'-failed.png'),fullPage:true}).catch(()=>{});
    throw error;
  }finally{
    report.pageErrors=errors;report.assetRequests=requests;
    closing=true;release();
    try{await context?.close();if(recording&&proof)await recording.saveAs(path.join(proof,'taegeuk-selection-and-move.webm'));}finally{await browser?.close();}
    if(proof)writeFileSync(path.join(proof,name+'.json'),JSON.stringify(report,null,2)+'\n');
  }
}

async function touchSamples(page,map){
  for(const point of map.samples){
    await page.evaluate(()=>taegeukHarness.resetHit());
    await page.touchscreen.tap(point.x,point.y);
    assert.equal(await page.evaluate(()=>taegeukHarness.hit()),point.node,'the same actual touch reaches node '+point.node);
  }
}

test('the seventh board saves its choice and paints the same flag in previews and the playable board',async()=>{
  await fixture({kind:'app',image:'ready',video:true,name:'taegeuk-entry-and-play-1.25.0'},async({page,requests})=>{
    await page.locator('#entry-controls [data-kind=together]').click();
    assert.equal(requests(),0,'the separate flag is not requested before its first preview');
    await page.locator('#entry-controls .theme-picker summary').click();
    assert.deepEqual(await page.locator('#entry-controls [data-theme-choice]').evaluateAll(nodes=>nodes.map(node=>node.dataset.themeChoice)),expectedThemes);
    await page.locator('#entry-controls [data-theme-choice=taegeuk]').click();
    await page.waitForFunction(()=>flagObservation().paints.some(paint=>paint.owner==='taegeuk'));
    assert.equal(await page.locator('#entry-controls .theme-picker summary strong').textContent(),'태극기');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('ojjuda.yut.storybook.v1')).boardTheme),'taegeuk');
    await capture(page,'taegeuk-selected-entry-390');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('#entry-controls [data-kind=together]').click();
    assert.equal(await page.locator('#entry-controls .theme-picker summary strong').textContent(),'태극기','a new entry restores the selected theme');
    await page.locator('#entry-controls .theme-picker summary').click();
    assert.equal(await page.locator('#entry-controls [data-theme-choice=taegeuk]').getAttribute('aria-pressed'),'true');
    await capture(page,'taegeuk-seven-choices-390');
    await page.locator('#entry-controls [data-theme-choice=taegeuk]').click();
    await page.getByRole('button',{name:'게임 시작하기',exact:true}).click();
    await page.locator('#first-seat [data-jar="0"]').click();
    await page.getByRole('button',{name:'시작하기',exact:true}).click();
    await page.waitForFunction(()=>__taegeukPlay.state().phase==='roll'&&__taegeukPlay.idle());
    assert.equal(await page.locator('#board').getAttribute('data-board-theme'),'taegeuk');
    const before=await page.evaluate(()=>__taegeukPlay.prepareMove());
    await page.locator('#pawn-picker [data-pawn="0"]').click();
    await pausePaint(page);
    for(const [width,height] of [[320,568],[390,820],[768,820]]){
      await page.setViewportSize({width,height});await pausePaint(page);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no horizontal overflow at '+width+'px');
      const control=page.getByRole('button',{name:'2칸 이동 · 4번 칸',exact:true});
      await control.scrollIntoViewIfNeeded();
      const button=await control.boundingBox();
      assert.ok(button&&button.x>=0&&button.x+button.width<=width+1&&button.y>=0&&button.y+button.height<=height+1,'the move control fits '+width+'px');
      await capture(page,'taegeuk-board-selected-'+width);
    }
    await page.setViewportSize({width:390,height:820});await pausePaint(page);
    const observation=await page.evaluate(()=>flagObservation());
    assert.equal(observation.decodes,1,'previews and board share one explicit image.decode call per document');
    const boardPaints=observation.paints.filter(paint=>paint.owner==='board'),previewPaints=observation.paints.filter(paint=>paint.owner==='taegeuk');
    assert.ok(boardPaints.length>0&&previewPaints.length>0,'both the live preview and the board draw the real flag asset');
    assert.equal(new Set([...boardPaints,...previewPaints].map(paint=>paint.src)).size,1);
    for(const paint of [...boardPaints,...previewPaints])assert.deepEqual(paint.crop,[0,0,paint.width,paint.height],'both consumers use the same complete flag image');
    await page.getByRole('button',{name:'2칸 이동 · 4번 칸',exact:true}).click();
    await page.waitForFunction(revision=>__taegeukPlay.state().revision===revision&&__taegeukPlay.idle(),before.revision+1);
    const after=await page.evaluate(()=>__taegeukPlay.state());
    assert.deepEqual(after.pawns[0][0],[1,2,3,4]);assert.equal(after.boardTheme,'taegeuk');
    await pausePaint(page);await capture(page,'taegeuk-board-after-move-390');
    return {themeIds:expectedThemes,savedTheme:'taegeuk',viewports:[320,390,768],before,after,observation,decodeScope:'explicit Image.decode calls in the final document; reload is a new document',imageRequestsAcrossReload:requests(),network:'local files; no network speed claim',frameRate:'not measured'};
  });
});

test('delayed flag art keeps all touch maps identical and refreshes live canvases only once',async()=>{
  await fixture({image:'delay',name:'taegeuk-delayed-input-maps-1.25.0'},async({page,release,requests})=>{
    assert.deepEqual(await page.evaluate(()=>taegeukHarness.ids),expectedThemes);
    const records=[];
    for(const width of [320,390,768]){
      await page.setViewportSize({width,height:820});
      await page.evaluate(()=>taegeukHarness.theme('storybook'));await pausePaint(page);
      const baseline=await page.evaluate(()=>taegeukHarness.map());
      assert.equal(baseline.samples.length,9);await touchSamples(page,baseline);
      await page.evaluate(()=>taegeukHarness.theme('taegeuk'));await pausePaint(page);
      const pending=await page.evaluate(()=>taegeukHarness.map());
      assert.deepEqual(pending.hits,baseline.hits,'pending flag cannot change hit coordinates at '+width+'px');await touchSamples(page,pending);
      records.push({width,baseline,pending,baselineSha256:hash(baseline.hits)});
    }
    assert.equal(await page.evaluate(()=>flagObservation().paints.length),0);
    await page.evaluate(()=>taegeukHarness.retire());
    release();assert.equal(await page.evaluate(()=>taegeukHarness.load()),true);
    await page.waitForFunction(()=>flagObservation().paints.some(p=>p.owner==='board')&&flagObservation().paints.some(p=>p.owner==='taegeuk'));
    for(const record of records){
      await page.setViewportSize({width:record.width,height:820});await pausePaint(page);
      const loaded=await page.evaluate(()=>taegeukHarness.map());
      assert.deepEqual(loaded.hits,record.baseline.hits,'decoded flag cannot move targets at '+record.width+'px');await touchSamples(page,loaded);
      record.loaded=loaded;record.loadedSha256=hash(loaded.hits);record.identical=true;
    }
    const observation=await page.evaluate(()=>flagObservation());
    assert.equal(requests(),1);assert.equal(observation.decodes,1);
    assert.equal(observation.paints.some(paint=>paint.owner==='retired-board'||paint.owner==='retired-picker'),false,'retired canvases must not repaint after the late image');
    await page.setViewportSize({width:390,height:820});
    await page.evaluate(()=>taegeukHarness.selection());await pausePaint(page);
    await captureBoard(page,'taegeuk-legal-target-and-characters-390');
    await page.evaluate(()=>taegeukHarness.finish());
    return {records,observation,realTouchChecks:81,decodeCalls:1,requests:requests()};
  });
});

test('a failed flag image preserves a usable board and does not repeatedly request the missing file',async()=>{
  await fixture({image:'fail',name:'taegeuk-failed-image-1.25.0'},async({page,release,requests})=>{
    await page.setViewportSize({width:320,height:820});
    await page.evaluate(()=>taegeukHarness.theme('storybook'));await pausePaint(page);
    const baseline=await page.evaluate(()=>taegeukHarness.map());
    assert.equal(baseline.samples.length,9);
    await page.evaluate(()=>taegeukHarness.theme('taegeuk'));await pausePaint(page);
    const pending=await page.evaluate(()=>taegeukHarness.map());
    assert.deepEqual(pending.hits,baseline.hits);await touchSamples(page,pending);
    await page.evaluate(()=>taegeukHarness.retire());release();
    assert.equal(await page.evaluate(()=>taegeukHarness.load()),false);
    await page.evaluate(()=>taegeukHarness.anotherPicker());await pausePaint(page);
    const failed=await page.evaluate(()=>taegeukHarness.map());
    assert.deepEqual(failed.hits,baseline.hits);await touchSamples(page,failed);
    assert.equal(requests(),1);assert.equal(await page.evaluate(()=>flagObservation().paints.length),0);
    await page.evaluate(()=>taegeukHarness.selection());await pausePaint(page);
    await captureBoard(page,'taegeuk-image-failed-usable-board-320');
    const observation=await page.evaluate(()=>flagObservation());
    await page.evaluate(()=>taegeukHarness.finish());
    return {baseline,pending,failed,identical:true,baselineSha256:hash(baseline.hits),failedSha256:hash(failed.hits),realTouchChecks:18,requests:requests(),observation};
  });
});
