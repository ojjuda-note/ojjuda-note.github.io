const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {chromium}=require('playwright');const root=path.join(__dirname,'..');
const catalogContext=vm.createContext({window:{}});
for(const file of ['puzzles.js','photo-puzzles.js','masterpiece-puzzles.js','fairytale-pets-puzzles.js'])vm.runInContext(fs.readFileSync(path.join(root,'games/spot-difference',file),'utf8'),catalogContext);
const fixtureCatalog=JSON.parse(JSON.stringify(catalogContext.window.JJUDA_PUZZLES));
const fixtureOrder=require(path.join(root,'games/spot-difference/game-core.js')).difficultyOrder(fixtureCatalog);
const completedBefore=index=>fixtureOrder.slice(0,fixtureOrder.indexOf(index)).map(i=>fixtureCatalog[i].id);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']});
 try{
  const gameUrl='https://fixture.test/games/spot-difference/index.html';
  async function fixture(viewport={width:390,height:844},initialIndex=null,completed=initialIndex===null?[]:completedBefore(initialIndex)){
   const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[],imageGates=[];
   function holdImages(matches=()=>true){
    let release,seen;const waiting=new Promise(resolve=>release=resolve),started=new Promise(resolve=>seen=resolve);
    const gate={matches,active:true,waiting,requests:[],release:()=>{gate.active=false;release();},seen,waitForRequest:async()=>{
     let timeout;try{await Promise.race([started,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('chosen picture did not request its image')),10000);})]);}finally{clearTimeout(timeout);}
    }};
    imageGates.push(gate);return gate;
   }
   page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(({initialIndex,completed})=>{if(initialIndex!==null&&!localStorage.getItem('jjuda-spot-six-v1'))localStorage.setItem('jjuda-spot-six-v1',JSON.stringify({version:2,current:initialIndex,completed}));window.spotScores=[];window.JjudaWallet={getState:()=>({ready:true,userId:'member-a',coins:0}),subscribe:fn=>fn({ready:true,userId:'member-a',coins:0}),recordClear:async(owner,stage)=>{spotScores.push({owner,stage});return {ok:true}},refresh:async()=>{},buy:()=>{throw Error('unexpected payment')}};},{initialIndex,completed});
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    // This fixture exercises the game document directly, including its standalone wallet callbacks.
    if(url.pathname==='/shared/auth/guest-access.js')return route.fulfill({body:'',contentType:'text/javascript'});
    if(url.origin!=='https://fixture.test'||/\/(wallet|supabase)\.js$/.test(url.pathname))return route.fulfill({body:'',contentType:'text/javascript'});
    if(url.pathname==='/korean.ttf'&&fs.existsSync('/tmp/ojjuda-visitor-proof.ttf'))return route.fulfill({path:'/tmp/ojjuda-visitor-proof.ttf'});
    const file=path.join(root,decodeURIComponent(url.pathname));
    if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
    if(/\.(webp|jpg|png)$/.test(url.pathname)){
     const gates=imageGates.filter(gate=>gate.active&&gate.matches(url.pathname));
     for(const gate of gates){gate.requests.push(url.pathname);gate.seen();}
     await Promise.all(gates.map(gate=>gate.waiting));
    }
    return route.fulfill({path:file,contentType:/\.js$/.test(file)?'text/javascript':undefined});
   });
   await page.goto(gameUrl);
   if(fs.existsSync('/tmp/ojjuda-visitor-proof.ttf'))await page.addStyleTag({content:"@font-face{font-family:ProofKR;src:url('/korean.ttf')}body,button{font-family:ProofKR,sans-serif}"});
   await page.waitForFunction(()=>!document.querySelector('#start').disabled);
   return {page,context,errors,holdImages};
  }
  const current=page=>page.evaluate(()=>{const index=Number(document.querySelector('#stage-picker').value),p=JJUDA_PUZZLES[index];return {index,id:p.id,title:p.title,difficulty:p.difficulty||'normal',targets:p.spots.length};});
  const saved=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('jjuda-spot-six-v1')));
  async function freshMenu(page,id){
   await page.waitForFunction(()=>!document.querySelector('#start').disabled);
   assert.equal((await current(page)).id,id,'entry remembers the last actual picture');
   assert.equal(await page.locator('#start').isVisible(),true);
   assert.equal(await page.locator('#start').innerText(),'시작하기');
   assert.equal(await page.locator('#found-count').innerText(),'0');
   assert.equal(await page.locator('#hearts .empty').count(),0);
   assert.equal(await page.locator('#time-left').innerText(),'60');
   assert.equal(await page.locator('#celebration').evaluate(dialog=>dialog.open),false);
   assert.equal(await page.locator('#celebration-level,#retry-level').count(),0,'entry and results have no select-and-confirm controls');
   for(const prefix of ['celebration','retry'])for(const choice of ['previous','current','next'])assert.equal(await page.locator(`#${prefix}-${choice}`).isVisible(),false,'picture choices appear only after a round');
   const state=await saved(page),picture=await current(page);
   assert.equal(state.current,picture.index);assert.deepEqual(state.found[id],[]);
   assert.equal(state.rounds[id].status,'ready');assert.equal(state.rounds[id].remainingMs,60000);assert.equal(state.rounds[id].hearts,3);
  }
  async function started(page,id){
   await page.waitForFunction(id=>{
    const p=JJUDA_PUZZLES[Number(document.querySelector('#stage-picker').value)],state=JSON.parse(localStorage.getItem('jjuda-spot-six-v1'));
    return p.id===id&&document.querySelector('#board-curtain').hidden&&state.rounds[p.id]?.status==='playing';
   },id);
   assert.equal(await page.locator('#start').isVisible(),false,'one end-button click starts without a second confirmation');
   assert.equal(await page.locator('#found-count').innerText(),'0');
   assert.equal(await page.locator('#hearts .empty').count(),0);
   assert.ok(Number(await page.locator('#time-left').innerText())>=58,'a chosen picture starts with a full minute');
   assert.equal(await page.locator('#celebration').evaluate(dialog=>dialog.open),false);
   assert.equal((await saved(page)).current,(await current(page)).index,'the chosen picture is saved');
  }
  async function choose(page,prefix,choice,id){
   await page.locator(`#${prefix}-${choice}`).click();await started(page,id);
  }
  async function pointClicks(page,points,selector='#original'){
   // Use the same pointer/click coordinates as touch hit-testing, including
   // offscreen coordinates in the scrollable zoom view.
   await page.locator(selector).evaluate((image,points)=>{
    const surface=image.parentElement;
    for(const point of points){
     const rect=surface.getBoundingClientRect(),init={bubbles:true,clientX:rect.x+rect.width*point.x/100,clientY:rect.y+rect.height*point.y/100};
     surface.dispatchEvent(new PointerEvent('pointerdown',init));surface.dispatchEvent(new MouseEvent('click',init));
    }
   },points);
  }
  async function solve(page,zoom=false){
   if(await page.locator('#start').isVisible())await page.locator('#start').click();
   if(zoom)await page.locator('#zoom').click();
   const selector=zoom?'#zoom-original':'#original';
   const spots=await page.evaluate(()=>JJUDA_PUZZLES[Number(document.querySelector('#stage-picker').value)].spots);
   await pointClicks(page,spots,selector);
   await page.locator('#celebration[open]').waitFor();
  }
  async function wrongPoint(page){
   return page.evaluate(()=>{
    const p=JJUDA_PUZZLES[Number(document.querySelector('#stage-picker').value)];
    for(let y=2;y<100;y+=4)for(let x=2;x<100;x+=4)if(!JjudaGame.hitTest(p,x,y))return {x,y};
    throw Error('fixture has no empty picture location');
   });
  }
  async function lose(page){
   if(await page.locator('#start').isVisible())await page.locator('#start').click();
   const miss=await wrongPoint(page);await pointClicks(page,[miss,miss,miss]);
   await page.locator('#retry-current').waitFor();
   assert.equal(await page.locator('#hearts .empty').count(),3);
   assert.equal(await page.locator('#start').isVisible(),false,'failure offers direct picture buttons without Start');
  }
  async function choiceLayout(page,prefix,position,total=152){
   const nextCollection=prefix==='celebration'&&position===total;
   const viewport=page.viewportSize(),labels=['이전 그림','지금 그림',nextCollection?'움직이는 그림':'다음 그림'],choices=['previous','current','next'];
   const rects=[];
   for(let i=0;i<choices.length;i++){
    const button=page.locator(`#${prefix}-${choices[i]}`);await button.waitFor();
    assert.match(await button.innerText(),new RegExp(labels[i]));
    assert.equal(await button.getAttribute('aria-pressed'),null,'picture buttons are actions, not a pending selection');
    assert.equal(await button.isDisabled(),(i===0&&position===1)||(i===2&&prefix==='retry'));
    const rect=await button.boundingBox();rects.push(rect);
    assert.ok(rect.width>=44&&rect.height>=44,`${prefix}-${choices[i]} has a 44px touch target at ${viewport.width}x${viewport.height}`);
    assert.ok(rect.x>=-1&&rect.y>=-1&&rect.x+rect.width<=viewport.width+1&&rect.y+rect.height<=viewport.height+1,`${prefix}-${choices[i]} stays inside the viewport: ${JSON.stringify(rect)}`);
   }
   assert.ok(rects[0].x+rects[0].width<=rects[1].x+1&&rects[1].x+rects[1].width<=rects[2].x+1,'previous/current/next remain ordered side by side');
   const container=page.locator(prefix==='celebration'?'#celebration .end-picture-choices':'#retry-level-choice');
   assert.equal(await container.locator('button').count(),3,'a result contains exactly three immediate picture actions');
   const popup=page.locator(prefix==='celebration'?'#celebration':'#spot-failure');
   assert.equal(await popup.locator('.game-result-share').isVisible(),true,'sharing is on the same result page');
   if(prefix==='celebration')assert.equal(await container.locator('select').count(),0);
  }
  const zoomGeometry=page=>page.evaluate(()=>({level:document.querySelector('#zoom-level').value,
   panes:[...document.querySelectorAll('.zoom-scroll')].map(el=>[el.scrollLeft,el.scrollTop,el.clientWidth,el.clientHeight]),
   pictures:[...document.querySelectorAll('.zoom-picture')].map(el=>[el.getBoundingClientRect().width,el.getBoundingClientRect().height])}));
  async function noticeOutsidePictures(page,label){
   const layout=await page.evaluate(()=>{
    const rect=el=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
    const hint=document.querySelector('#zoom-hint'),text=document.createRange();text.selectNodeContents(hint);
    return {notice:rect(document.querySelector('#zoom-status')),panes:[...document.querySelectorAll('.zoom-scroll')].map(rect),
     toolbar:rect(document.querySelector('#zoom-dialog .zoom-toolbar')),width:innerWidth,height:innerHeight,
     compact:matchMedia('(max-width:900px),(max-width:1100px) and (max-height:600px)').matches,hint:rect(hint),hintLines:[...text.getClientRects()].map(r=>({x:r.x,y:r.y,width:r.width,height:r.height}))};
   });
   const n=layout.notice;
   assert.ok(n.height>=36&&n.x>=0&&n.y>=0&&n.x+n.width<=layout.width+1&&n.y+n.height<=layout.height+1,label+': two readable notice lines stay on screen');
   for(const pane of layout.panes){
    const overlapX=Math.min(n.x+n.width,pane.x+pane.width)-Math.max(n.x,pane.x),overlapY=Math.min(n.y+n.height,pane.y+pane.height)-Math.max(n.y,pane.y);
    assert.ok(overlapX<=0||overlapY<=0,label+': notice does not cover either visible picture '+JSON.stringify(layout));
   }
   assert.ok(n.y+n.height<=layout.toolbar.y+1,label+': notice remains above the separate controls');
   if(layout.compact)assert.equal(layout.hint.height,44,label+': purchase text does not enlarge the fixed touch target');
   for(const line of layout.hintLines)assert.ok(line.x>=layout.hint.x-1&&line.y>=layout.hint.y-1&&line.x+line.width<=layout.hint.x+layout.hint.width+1&&line.y+line.height<=layout.hint.y+layout.hint.height+1,label+': the entire purchase label stays inside its button');
  }
  // Observe a real partial result: solving everything at once used to miss the
  // temporary notice covering B. Compare the clipped panes, not oversized images.
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
   const notice=await fixture(viewport,82),page=notice.page,label=`zoom notice ${viewport.width}x${viewport.height}`;
   try{
    // System color emoji can be wider than a local missing-glyph fallback.
    // Keep that real font-width risk in the 320px payment/error regression.
    await page.addStyleTag({content:'#zoom-dialog #zoom-hint::before{width:24px;flex-basis:24px}'});
    await page.clock.install();page.on('dialog',dialog=>dialog.accept());
    assert.equal((await current(page)).id,83,'the notice check opens a real ten-answer picture');
    await page.locator('#start').click();await page.locator('#zoom').click();
    if(await page.locator('#zoom-more').isVisible())await page.locator('#zoom-more').click();
    await page.locator('#zoom-level').selectOption('2');await page.clock.runFor(100);
    await page.locator('#zoom-scroll-a').evaluate(el=>{el.scrollLeft=123;el.scrollTop=80;});await page.clock.runFor(100);
    await page.waitForFunction(()=>{const [a,b]=document.querySelectorAll('.zoom-scroll');return a.scrollLeft===b.scrollLeft&&a.scrollTop===b.scrollTop;});
    const geometry=await zoomGeometry(page);await noticeOutsidePictures(page,label+' before a message');
    const six=await page.evaluate(()=>JJUDA_PUZZLES[Number(document.querySelector('#stage-picker').value)].spots.slice(0,6));
    await pointClicks(page,six,'#zoom-original');
    assert.equal(await page.locator('#zoom-status').innerText(),'6 / 10 · 맞았어요!');
    await noticeOutsidePictures(page,label+' at 6/10');assert.deepEqual(await zoomGeometry(page),geometry,label+': answer feedback does not resize or pan either picture');
    await page.clock.runFor(7000);assert.equal(await page.locator('#zoom-status').innerText(),'6 / 10 · 맞았어요!');
    await noticeOutsidePictures(page,label+' after the former toast timeout');
    if(viewport.width===390)await page.screenshot({path:'/tmp/spot-zoom-status-mobile.png'});
    await page.evaluate(()=>{
     JjudaWallet.getState=()=>({ready:true,userId:'member-a',coins:100});window.noticePurchases=[];
     JjudaWallet.buy=(request,stage)=>new Promise((resolve,reject)=>{
      noticePurchases.push({...request,stage});
      window.failNoticePurchase=()=>reject(Error('연결이 끊겼어요. 구매 결과를 다시 확인해 주세요. 같은 구매는 한 번만 차감돼요. '.repeat(12)));
      window.finishNoticePurchase=()=>resolve({ok:true,kind:request.kind,stage,spot:request.spot,price:1,extend_ms:30000});
     });
    });
    await page.locator('#zoom-hint').click();
    assert.match(await page.locator('#zoom-status').innerText(),/ZU 사용을 확인/);await noticeOutsidePictures(page,label+' while payment waits');
    assert.deepEqual(await zoomGeometry(page),geometry,label+': waiting for payment keeps picture geometry');
    await page.evaluate(()=>failNoticePurchase());await page.waitForFunction(()=>document.querySelector('#zoom-status').textContent.includes('연결이 끊겼어요'));
    assert.equal(await page.locator('#zoom-hint').innerText(),'다시 확인');assert.equal(await page.locator('#zoom-hint').getAttribute('aria-label'),'구매 다시 확인');assert.equal(await page.locator('#hint').textContent(),'구매 다시 확인');
    await noticeOutsidePictures(page,label+' after payment error');assert.deepEqual(await zoomGeometry(page),geometry,label+': long error text keeps picture geometry');
    const scrolling=await page.locator('#zoom-status').evaluate(el=>({scrollHeight:el.scrollHeight,height:el.clientHeight}));
    assert.ok(scrolling.scrollHeight>scrolling.height,label+': the long error stays within its reserved notice area');
    await page.locator('#zoom-status').hover();await page.mouse.wheel(0,180);await page.clock.runFor(250);
    await page.waitForFunction(()=>document.querySelector('#zoom-status').scrollTop>0);
    assert.deepEqual(await zoomGeometry(page),geometry,label+': scrolling the error text does not move either picture');
    await page.locator('#zoom-hint').click();assert.equal(await page.locator('#zoom-status').evaluate(el=>el.scrollTop),0,'a new notice starts at its first line');
    assert.equal(await page.evaluate(()=>noticePurchases[0].requestId===noticePurchases[1].requestId),true,'retry retains the original purchase receipt');
    await page.evaluate(()=>finishNoticePurchase());await page.waitForFunction(()=>{const s=JSON.parse(localStorage.getItem('jjuda-spot-six-v1'));return s.rounds[83].assisted&&!s.rounds[83].pending;});
    assert.match(await page.locator('#zoom-status').innerText(),/1 ZU를 사용했어요\. 힌트:/);await noticeOutsidePictures(page,label+' after payment succeeds');
    assert.deepEqual(await zoomGeometry(page),geometry,label+': receipt recovery keeps scale, panes and pan');
    assert.deepEqual(notice.errors,[]);
   }finally{await notice.context.close();}
  }
  // Existing artwork assets and hit targets retain their original data IDs.
  const photos=await fixture(undefined,48,completedBefore(62)),totalStages=await photos.page.evaluate(()=>JJUDA_PUZZLES.filter(p=>!p.motionScene).length);
  assert.equal(totalStages,152);
  assert.deepEqual(await photos.page.evaluate(()=>JJUDA_PUZZLES.map(p=>p.id)),Array.from({length:182},(_,i)=>i+1));
  for(let id=49;id<=62;id++){
   // Enter the round before using the HUD behind the full-screen start menu.
   if(await photos.page.locator('#start').isVisible())await photos.page.locator('#start').click();
   await photos.page.locator('#wallet-menu > summary').click();
   const index=await photos.page.evaluate(id=>JJUDA_PUZZLES.findIndex(p=>p.id===id),id);
   await photos.page.locator('#stage-picker').selectOption(String(index));
   await photos.page.waitForFunction(()=>!document.querySelector('#start').disabled);
   assert.match(await photos.page.locator('#stage-label').innerText(),new RegExp(`${totalStages}.*어려움`));
   // Stage 53 also has a separate car-color layer in both normal and zoom views.
   const layers=id===53?2:1;
   assert.equal(await photos.page.locator('.picture:not(.zoom-picture) .contrast-overlay').count(),layers);
   assert.equal(await photos.page.locator('.zoom-picture .contrast-overlay').count(),layers);
   assert.deepEqual(await photos.page.locator('#original,#difference,.contrast-overlay').evaluateAll(images=>images.map(im=>[im.naturalWidth,im.naturalHeight])),Array.from({length:2+layers*2},()=>[1536,1024]));
  }
  assert.deepEqual(photos.errors,[]);await photos.context.close();
  const f=await fixture(),p=f.page;
  await freshMenu(p,1);
  const before=await p.locator('#stage-picker').inputValue();
  const first=await current(p),targetCount=first.targets;
  await solve(p,true);
  assert.equal(await p.locator('#celebration .game-result-title').innerText(),'성공');
  assert.equal(await p.locator('#celebration .game-result-confetti').count(),26);
  assert.equal(await p.locator('#zoom-dialog').evaluate(d=>d.open),false);
  assert.equal(await p.locator('#solved-total').innerText(),'1');
  assert.equal(await p.locator('#found-count').innerText(),String(targetCount));
  assert.equal(await p.locator('#celebration-count').innerText(),`${targetCount} / ${targetCount}`);
  assert.deepEqual(await p.evaluate(()=>spotScores),[{owner:'member-a',stage:first.id}],'completed puzzle saves its original data ID for the starting member');
  await p.waitForTimeout(350);
  const box=await p.locator('#celebration').boundingBox();assert.ok(box.height<500,'celebration stays compact on a phone');assert.ok(box.x>=0&&box.x+box.width<=390&&box.y>=0&&box.y+box.height<=844);
  await choiceLayout(p,'celebration',1);
  await p.screenshot({path:'/tmp/spot-celebration-mobile.png'});
  await p.waitForTimeout(2600);
  assert.equal(await p.locator('#stage-picker').inputValue(),before,'completed round waits for an explicit level choice');
  assert.equal((await saved(p)).current,first.index,'finishing alone does not advance saved progress');
  const loading=f.holdImages();
  await p.locator('#celebration-next').click();
  await loading.waitForRequest();
  await p.waitForFunction(before=>document.querySelector('#stage-picker').value!==before,before);
  assert.equal(await p.locator('#start').isDisabled(),true,'wait for the next picture to load');
  assert.equal(await p.locator('#time-left').innerText(),'60','loading does not consume the next round');
  loading.release();await started(p,2);
  // Dismissing the result never navigates to another level.
  await solve(p);const currentValue=await p.locator('#stage-picker').inputValue();
  await choiceLayout(p,'celebration',2);
  await p.keyboard.press('Escape');await p.waitForTimeout(2600);
  assert.equal(await p.locator('#stage-picker').inputValue(),currentValue);
  assert.equal((await saved(p)).current,Number(currentValue),'closing a result keeps that picture');
  await p.reload();await freshMenu(p,2);
  assert.equal(await p.locator('#solved-total').innerText(),'2','fresh reentry retains completed picture history');
  await p.locator('#start').click();
  await pointClicks(p,[await p.evaluate(()=>JJUDA_PUZZLES[Number(document.querySelector('#stage-picker').value)].spots[0])]);
  await pointClicks(p,[await wrongPoint(p)]);
  assert.equal(await p.locator('#found-count').innerText(),'1');assert.equal(await p.locator('#hearts .empty').count(),1);
  await p.goto('about:blank');await p.goto(gameUrl);await freshMenu(p,2);
  await solve(p);await choose(p,'celebration','current',2);
  await lose(p);await choiceLayout(p,'retry',2);await choose(p,'retry','previous',1);
  await lose(p);await choiceLayout(p,'retry',1);
  await p.locator('#retry-next').evaluate(button=>button.onclick());assert.equal((await current(p)).id,1,'a failed replay cannot advance using its old completion history');
  await choose(p,'retry','current',1);await solve(p);await choose(p,'celebration','next',2);
  await lose(p);await choose(p,'retry','current',2);
  await solve(p);await choose(p,'celebration','next',3);
  await solve(p);await choose(p,'celebration','previous',2);
  await p.reload();await freshMenu(p,2);
  assert.deepEqual(f.errors,[]);await f.context.close();

  // Loading callbacks from a replayed picture cannot enable or start a newer
  // picture. Stages 1 and 2 were cleared before entry; navigation does not alter
  // completion history or bypass the common selection guard.
  const stale=await fixture(undefined,0,[1,2]),sp=stale.page;
  await solve(sp);
  const assetPaths=async id=>sp.evaluate(id=>{
   const p=JJUDA_PUZZLES.find(p=>p.id===id),layers=p.layers||(p.contrast?[p.contrast]:[]);
   return [...new Set([p.original,p.difference,...layers.map(layer=>layer.image)].map(src=>new URL(src,location.href).pathname))];
  },id);
  const secondAssets=await assetPaths(2),thirdAssets=await assetPaths(3);
  const abandoned=stale.holdImages(url=>secondAssets.includes(url));
  await sp.locator('#celebration-next').click();await abandoned.waitForRequest();
  await sp.evaluate(()=>{window.abandonedImageEvents=[...document.querySelectorAll('#original,#difference,.picture:not(.zoom-picture) .contrast-overlay')].map(image=>({load:image.onload,error:image.onerror}));});
  const latest=stale.holdImages(url=>thirdAssets.includes(url));
  await sp.locator('#stage-picker').evaluate(select=>{select.value=String(JJUDA_PUZZLES.findIndex(p=>p.id===3));select.dispatchEvent(new Event('change',{bubbles:true}));});
  await latest.waitForRequest();
  await sp.evaluate(()=>abandonedImageEvents.forEach(events=>events.load?.(new Event('load'))));
  abandoned.release();
  assert.equal((await current(sp)).id,3);assert.equal(await sp.locator('#start').isDisabled(),true,'old onload cannot mark a new picture ready');
  assert.equal(await sp.locator('#time-left').innerText(),'60');assert.equal((await saved(sp)).rounds[3].status,'ready');
  latest.release();await sp.waitForFunction(()=>!document.querySelector('#start').disabled);
  await sp.evaluate(()=>abandonedImageEvents.forEach(events=>events.error?.(new Event('error'))));
  assert.equal(await sp.locator('#load-error').isVisible(),false,'old image errors cannot replace the latest image');
  assert.equal(await sp.locator('#start').isVisible(),true,'superseded auto-start is cancelled');
  await sp.locator('#start').click();await started(sp,3);
  assert.deepEqual(stale.errors,[]);await stale.context.close();

  // Clear every real picture and click Next, proving the complete difficulty/ID
  // sequence and the last boundary without rewriting storage or game helpers.
  const final=await fixture(),fp=final.page;await fp.emulateMedia({reducedMotion:'reduce'});
  const catalog=await fp.evaluate(()=>JJUDA_PUZZLES.map((p,index)=>({index,id:p.id,difficulty:p.difficulty||'normal',targets:p.spots.length,moving:!!p.motionScene})).filter(p=>!p.moving));
  assert.deepEqual(catalog.reduce((groups,p)=>(groups[p.difficulty]=(groups[p.difficulty]||0)+1,groups),{}),{normal:48,hard:14,'very-hard':20,'slightly-hard':70});
  const ranks={normal:0,'slightly-hard':1,hard:2,'very-hard':3},sequence=[...catalog].sort((a,b)=>ranks[a.difficulty]-ranks[b.difficulty]||a.id-b.id);
  const expectedOrder=sequence.map(p=>p.index);
  assert.deepEqual(await fp.locator('#stage-picker option').evaluateAll(options=>options.map(option=>Number(option.value))),expectedOrder,'menu order matches normal, slightly-hard, hard and very-hard, then ascending ID');
  assert.deepEqual((await saved(fp)).order,[...expectedOrder,...Array.from({length:30},(_,i)=>152+i)],'saved order appends the independent motion sequence');
  for(let position=0;position<sequence.length;position++){
   const expected=sequence[position],picture=await current(fp);
   assert.equal(picture.id,expected.id,`picture ${position+1} follows the specified sequence`);
   assert.match(await fp.locator('#stage-label').innerText(),new RegExp(`${String(position+1).padStart(2,'0')} / 152.*${{normal:'보통','slightly-hard':'조금 어려움',hard:'어려움','very-hard':'매우 어려움'}[expected.difficulty]}`));
   await solve(fp);
   assert.equal(await fp.locator('#found-count').innerText(),String(expected.targets));
   assert.equal(await fp.locator('#celebration-count').innerText(),`${expected.targets} / ${expected.targets}`);
   assert.equal(await fp.locator('.picture:not(.zoom-picture)[data-side=original] .mark').count(),expected.targets,'all original hit coordinates remain valid');
   assert.equal((await saved(fp)).current,expected.index);
   if(position<sequence.length-1)await choose(fp,'celebration','next',sequence[position+1].id);
  }
  assert.equal(await final.page.locator('#celebration .game-result-title').innerText(),'성공');
  assert.equal(await final.page.locator('#solved-total').innerText(),String(totalStages));
  assert.equal(await final.page.locator('#celebration .game-result-confetti').count(),0);
  const last=await final.page.locator('#stage-picker').inputValue();await final.page.waitForTimeout(2600);
  assert.equal(await final.page.locator('#stage-picker').inputValue(),last,'last stage has no invalid or repeated next stage');
  await choiceLayout(fp,'celebration',152);
  assert.deepEqual(await fp.evaluate(()=>spotScores),sequence.map(p=>({owner:'member-a',stage:p.id})),'every server clear keeps the original data ID');
  assert.deepEqual([...(await saved(fp)).completed].sort((a,b)=>a-b),catalog.map(p=>p.id),'completed history stores real IDs independently of the new display order');
  await choose(fp,'celebration','current',82);
  assert.equal(await fp.locator('#solved-total').innerText(),'152','replaying does not erase completed history');
  await fp.reload();await freshMenu(fp,82);
  await lose(fp);await choiceLayout(fp,'retry',152);await choose(fp,'retry','previous',81);
  assert.deepEqual(final.errors,[]);await final.context.close();

  // The phone layout is checked above; include small phones, landscape and desktop.
  for(const viewport of [{width:320,height:568},{width:844,height:390},{width:1280,height:900}]){
   const screen=await fixture(viewport),page=screen.page;await page.emulateMedia({reducedMotion:'reduce'});
   await freshMenu(page,1);await solve(page);await choiceLayout(page,'celebration',1);
   await choose(page,'celebration','next',2);await lose(page);await choiceLayout(page,'retry',2);
   await choose(page,'retry','previous',1);assert.deepEqual(screen.errors,[]);await screen.context.close();
  }
  // Purchased help must not disqualify the completed round from rankings.
  for(const kind of ['hint','time']){
   const paid=await fixture(),page=paid.page;
   await page.evaluate(()=>{
    JjudaWallet.getState=()=>({ready:true,userId:'member-a',coins:100});
    window.purchases=[];
    JjudaWallet.buy=async(request,stage)=>{purchases.push(request.kind);return {ok:true,kind:request.kind,stage,spot:request.spot,price:1,extend_ms:60000};};
   });
   page.on('dialog',dialog=>dialog.accept());
   if(kind==='time')await page.clock.install();
   await page.locator('#start').click();
   if(kind==='time')await page.clock.runFor(51000);
   await page.locator('#zoom').click();await page.locator('#zoom-more').click();await page.locator('#zoom-level').selectOption('2');
   // Let resize scroll events finish before panning, then observe both panes.
   if(kind==='time')await page.clock.runFor(100);else await page.waitForTimeout(100);
   const pan=await page.locator('#zoom-scroll-a').evaluate(el=>{const panes=[...document.querySelectorAll('.zoom-scroll')],x=Math.min(213,...panes.map(p=>p.scrollWidth-p.clientWidth)),y=Math.min(167,...panes.map(p=>p.scrollHeight-p.clientHeight));el.scrollLeft=x;el.scrollTop=y;return {x,y};});
   if(kind==='time')await page.clock.runFor(100);
   await page.waitForFunction(({x,y})=>[...document.querySelectorAll('.zoom-scroll')].every(el=>el.scrollLeft===x&&el.scrollTop===y),pan);
   const zoomState=()=>page.evaluate(()=>({level:document.querySelector('#zoom-level').value,panes:[...document.querySelectorAll('.zoom-scroll')].map(el=>[el.scrollLeft,el.scrollTop,el.clientWidth,el.clientHeight]),pictures:[...document.querySelectorAll('.zoom-picture')].map(el=>[el.getBoundingClientRect().width,el.getBoundingClientRect().height])}));
   const beforePayment=await zoomState();
   await page.locator(kind==='hint'?'#zoom-hint':'#zoom-extend').click();
   await page.waitForFunction(()=>{const saved=JSON.parse(localStorage.getItem('jjuda-spot-six-v1'));return Object.values(saved.rounds).some(r=>r.assisted&&!r.pending);});
   assert.deepEqual(await page.evaluate(()=>purchases),[kind]);
   assert.equal(await page.locator('#zoom-dialog').evaluate(d=>d.open),true,'paying keeps the enlarged view open');
   assert.deepEqual(await zoomState(),beforePayment,'payment preserves zoom scale, picture dimensions and pan');
   await noticeOutsidePictures(page,kind+' purchase confirmation');
   if(kind==='time')assert.match(await page.locator('#zoom-status').innerText(),/1 ZU를 사용하고 60초를 더 받았어요/,'successful time purchases retain their price and added duration');
   if(kind==='hint'){
    assert.equal(await page.locator('.hint-mark').count(),4,'paid hint automatically appears in both views');
    await page.waitForTimeout(3800);assert.equal(await page.locator('.hint-mark').count(),4,'hint ring persists beyond the old expiry');
    assert.equal(await page.locator('.hint-mark').first().evaluate(el=>getComputedStyle(el).borderStyle),'dashed');
    assert.equal(await page.locator('.hint-mark').first().evaluate(el=>{const r=el.getBoundingClientRect();return Math.abs(r.width-r.height)<1;}),true,'hint stays circular');
    await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.hint-mark').first().evaluate(el=>getComputedStyle(el).animationName),'none');
   }
   await page.locator('#close-zoom').click();
   const completedStage=(await current(page)).id;await solve(page);
   assert.equal(await page.locator('.hint-mark').count(),0,'found answers leave no hint effects');
   assert.deepEqual(await page.evaluate(()=>spotScores),[{owner:'member-a',stage:completedStage}],kind+' purchase still records the completed score');
   assert.doesNotMatch(await page.locator('#message').innerText(),/순위에 반영하지/);
   assert.deepEqual(paid.errors,[]);await paid.context.close();
  }
  const host=await browser.newPage();await host.route('**/*',route=>route.fulfill({body:'<!doctype html><body></body>',contentType:'text/html'}));await host.goto('https://fixture.test/');
  await host.addScriptTag({path:path.join(root,'shared/games/puzzle-record-queue.js')});
  await host.addScriptTag({path:path.join(root,'games/spot-difference/world-spot-game.js')});
  await host.evaluate(()=>{window.recorded=[];window.hostFail=false;OjjudaSpotGame.open({owner:'member-a',onClear:async(stage,owner,completedAt)=>{if(hostFail)throw Error('offline');recorded.push({stage,owner,completedAt});return {ok:true}}});window.scoreMessage=(stage,origin=location.origin,fromFrame=true)=>dispatchEvent(new MessageEvent('message',{origin,source:fromFrame?document.querySelector('iframe').contentWindow:window,data:{type:'ojjuda:spot-clear',stage,owner:'member-a'}}));for(const invalid of [0,183,152.5,'152'])scoreMessage(invalid);scoreMessage(6,'https://other.test');scoreMessage(6,location.origin,false);for(const stage of [62,63,82,83,152,153,182])scoreMessage(stage);});
  await host.waitForFunction(()=>recorded.length>=7);
  const receivedClears=await host.evaluate(()=>recorded);
  assert.ok(receivedClears.every(row=>Number.isFinite(Date.parse(row.completedAt))));
  assert.deepEqual(receivedClears.map(({stage,owner})=>({stage,owner})).sort((a,b)=>a.stage-b.stage),
    [62,63,82,83,152,153,182].map(stage=>({stage,owner:'member-a'})),'every valid stage from the same-origin game frame is saved exactly once');
  await host.evaluate(()=>{hostFail=true;scoreMessage(6)});await host.getByRole('button',{name:'완료 기록 다시 저장',exact:true}).waitFor();await host.evaluate(()=>hostFail=false);await host.getByRole('button',{name:'완료 기록 다시 저장',exact:true}).click();await host.waitForFunction(()=>recorded.length===8);assert.equal(await host.evaluate(()=>recorded[7].stage),6);
  await host.evaluate(()=>{window.rpcScores=[];window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'member-a'}}}}),onAuthStateChange(fn){window.walletAuth=fn}},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{coins:0}})})})}),rpc:(name,args)=>({abortSignal:async()=>{rpcScores.push({name,...args});return{data:{ok:true}}}})})};});
  await host.addScriptTag({path:path.join(root,'games/spot-difference/wallet.js')});await host.waitForFunction(()=>JjudaWallet.getState().coins===0);
  assert.equal(await host.evaluate(async()=>{try{await JjudaWallet.recordClear('other-member',6);return false}catch{return true}}),true,'standalone score rejects another account');
  for(const stage of [0,183,152.5,'152'])assert.equal(await host.evaluate(async stage=>{try{await JjudaWallet.recordClear('member-a',stage);return false}catch{return true}},stage),true,'standalone score rejects invalid stage bounds');
  await host.evaluate(async()=>{for(const stage of [62,63,82,83,152,153,182])await JjudaWallet.recordClear('member-a',stage,'2026-11-17T11:00:00.000Z');});assert.deepEqual(await host.evaluate(()=>rpcScores),[62,63,82,83,152,153,182].map(stage=>({name:'record_spot_clear_at',p_stage:stage,p_finished_at:'2026-11-17T11:00:00.000Z',p_expected_owner:'member-a'})));
  await host.close();
  console.log('PASS: fixed 152-picture difficulty/ID sequence, fresh last-picture reentry, direct result choices, four responsive layouts, image loading races, celebrations, zoom/payment safeguards and original server IDs');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
