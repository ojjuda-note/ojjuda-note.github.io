const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..'),member='00000000-0000-4000-8000-000000000001';
(async()=>{
 const {verifyRound}=await import('../supabase/functions/matgo/verify.mjs');
 const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.MATGO_CHROMIUM?{executablePath:process.env.MATGO_CHROMIUM}:{})});
 async function fixture(options={}){
  const state={age:19,gold:5000,freeUsed:0,coins:20,user:member,requests:[],...options};
  const context=await browser.newContext({viewport:options.viewport||{width:390,height:820},hasTouch:!!options.mobile});const errors=[];
  if(options.native)await context.addInitScript(()=>{
    window.Capacitor={isNativePlatform:()=>true,Plugins:{App:{
      addListener:async(type,fn)=>{if(type==='backButton')window.nativeBack=fn;},
      exitApp:()=>{window.nativeExits=(window.nativeExits||0)+1;}
    }}};
  });
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await context.exposeBinding('matgoFixture',async(_,body)=>{
    state.requests.push(body);
    if(body.action==='auth')return{data:{user:state.user?{id:state.user}:null}};
    if(body.action==='session')return{data:{session:state.user?{user:{id:state.user},access_token:'fixture-token'}:null}};
    if(body.action==='identity')return{data:state.age===null?null:{age:state.age,adult_eligible:state.age>=19,locked:true}};
    const snapshot=()=>({ok:true,gold:state.gold,coins:state.coins,free_left:2-state.freeUsed,round:state.round||null,settlement:state.settlement||null});
    if(body.action==='status')return{data:snapshot()};
    if(body.action==='abandon'){
      const abandoned=!!state.round&&state.round.id===body.round_id;
      if(abandoned)state.round=null;
      return{data:{...snapshot(),abandoned}};
    }
    if(body.action==='tazza_start'){
      if(state.coins<5)return{data:{error:'insufficient_zzu'}};
      state.coins-=5;state.round={id:crypto.randomUUID(),rules_version:state.rulesVersion??14,seed:state.purchaseSeed??10,gold:state.gold,first:0,carry:1,tazza_mode:state.purchaseMode??'peek'};return{data:snapshot()};
    }
    if(body.action==='vent'){if(state.coins<1)return{data:{error:'insufficient_zzu'}};state.coins--;return{data:{...snapshot(),purchase:{effect:body.effect,price:1}}};}
    if(body.action==='start'){
      if(state.updateRequired)return{data:{error:'client_update_required'}};
      if(!state.gold)return{data:{error:'gold_empty'}};
      state.round ||= {id:crypto.randomUUID(),rules_version:state.rulesVersion??14,seed:state.seed??10,gold:state.gold,first:0,carry:1};return{data:snapshot()};
    }
    if(body.action==='refill'){
      if(state.round)return{data:{error:'round_in_progress'}};
      if(state.gold>=1000)return{data:{error:'gold_not_empty'}};
      if(state.freeUsed<2)state.freeUsed++;else{if(!body.paid)return{data:{error:'paid_confirmation_required'}};if(state.coins<5)return{data:{error:'insufficient_zzu'}};state.coins-=5;}
      state.gold+=5000;return{data:snapshot()};
    }
    if(body.action==='settle'){
      const round=state.round,result=await verifyRound(round,body.actions);
      state.settlement={round_id:round.id,before_gold:round.gold,after_gold:result.gold,net:result.gold-round.gold};
      state.outcome=result.outcome;state.gold=result.gold;state.round=null;state.settled=true;return{data:snapshot()};
    }
    throw Error('unexpected fixture call');
  });
  await context.addInitScript(()=>{
    try{localStorage.setItem('ojjuda-matgo-sound','off');}catch{}
    window.OJJUDA_CONFIG={supabaseUrl:'https://mock.invalid',supabaseKey:'test-public'};
    const authListeners=new Set();
    window.authCallback=(event,session)=>{for(const listener of authListeners)listener(event,session);};
    const client={auth:{getUser:()=>matgoFixture({action:'auth'}),getSession:()=>matgoFixture({action:'session'}),onAuthStateChange:cb=>{authListeners.add(cb);return{data:{subscription:{unsubscribe:()=>authListeners.delete(cb)}}};}},
      rpc:()=>matgoFixture({action:'identity'}),functions:{invoke:(_name,{body})=>matgoFixture(body)}};
    window.supabase={createClient:()=>client};
    const timeout=window.setTimeout.bind(window);window.setTimeout=(fn,delay,...args)=>timeout(fn,delay<5000?Math.min(delay,15):delay,...args);
    const animate=Element.prototype.animate;Element.prototype.animate=function(frames,options){return animate.call(this,frames,typeof options==='object'?{...options,duration:5,delay:0}:5);};
  });
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://fixture.test')return route.fulfill({status:200,contentType:'text/javascript',body:''});
    let file=path.join(root,decodeURIComponent(url.pathname));
    if(url.pathname==='/world.html'){
      let html=fs.readFileSync(file,'utf8').replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g,'').replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";','const screwGame={};');
      html=html.replace('<script type="module">',`<script>${['features/home/agit-hub.js','features/home/agit-sky.js','app/world/world-group-tab.js','games/matgo/matgo-access.js','games/matgo/matgo-bridge.js','shared/games/multiplayer-entry.js','shared/viewport/mobile-viewport.js','app/world/world-navigation.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n')}</script><script type="module">`);
      const boot=html.indexOf('j1(()=>H());gm(');assert.ok(boot>0);
      html=html.slice(0,boot)+`window.placeTest={enter:xf,render:H,auth:D,freeze(){clearInterval(g.placeT);g.placeT=null;}};g.tab='arcade';gm(()=>sr.tab({tab:'group'}));H();`+html.slice(html.indexOf('</script>',boot));
      return route.fulfill({contentType:'text/html',body:html});
    }
    if(url.pathname==='/games/matgo.html'){
      let html=fs.readFileSync(file,'utf8').replace('startRound();\n})();','window.matgoTest={game,ui,pick:onPick,render,CARDS,startRound};\nstartRound();\n})();');
      return route.fulfill({contentType:'text/html',body:html});
    }
    if(url.pathname==='/config.js')return route.fulfill({contentType:'text/javascript',body:''});
    if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
    return route.fulfill({path:file,contentType:/\.(mjs|js)$/.test(file)?'text/javascript':undefined});
  });
  return{context,state,errors,page:await context.newPage()};
 }
 async function assertSettledResult(f){
  const card=f.page.locator('.result-card [data-game-result-card]');await card.waitFor();
  assert.equal(await card.getAttribute('data-result-outcome'),{win:'success',loss:'failure',draw:'draw'}[f.state.outcome]);
  const net=f.state.settlement.net,prefix=net>0||(net===0&&f.state.outcome!=='draw')?'+':'';
  assert.equal(await card.locator('.game-result-metric').textContent(),prefix+net.toLocaleString()+' G','the UI displays the verified settlement receipt');
  assert.equal(await card.getByRole('button',{name:'공유하기',exact:true}).isVisible(),true);
 }
 try{
  for(const options of [{age:18},{age:null},{user:null}]){
    const f=await fixture(options);await f.page.goto('https://fixture.test/games/matgo.html?adult=true&age=30');
    await f.page.waitForSelector('#matgo-retry:not([hidden])');assert.equal(await f.page.locator('.hand.me').count(),0);
    assert.equal(f.state.requests.some(r=>r.action==='start'||r.action==='status'),false);assert.deepEqual(f.errors,[]);await f.context.close();
  }
  {
    const f=await fixture();await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
    await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    assert.equal(await f.page.locator('#tazza-benefit').isVisible(),false);
    await f.page.waitForFunction(()=>[...document.querySelectorAll('.cpu-portrait img')].every(i=>i.complete&&i.naturalWidth>1000));
    const before=await f.page.evaluate(()=>JSON.stringify(matgoTest.game.hand));
    await f.page.locator('#tazza-mode').click();assert.equal(f.state.coins,20,'reservation is not charged yet');
    assert.equal(await f.page.evaluate(()=>JSON.stringify(matgoTest.game.hand)),before);
    assert.equal(await f.page.locator('#tazza-mode small').textContent(),'다음 판 예약');
    assert.equal(await f.page.locator('#tazza-benefit').isVisible(),false);
    assert.equal(f.state.requests.some(r=>r.action==='tazza_start'),false,'clicking the reservation never buys or changes the current round');
    f.state.round=null;await f.page.evaluate(async()=>{matgoTest.game.over=true;await matgoTest.startRound();});
    assert.equal(await f.page.locator('#tazza-benefit').textContent(),'이번 판 · 상대 패 보기');
    assert.equal(await f.page.locator('#tazza-mode').getAttribute('aria-pressed'),'false','paid current round does not reserve another round');
    assert.equal(await f.page.locator('#tazza-mode small').textContent(),'다음 판 · 5 ZU');
    assert.equal(f.state.coins,15);assert.equal(await f.page.locator('#handOp.tazza-peek .c[data-id]').count(),10);
    for(const [width,height] of [[320,568],[390,560],[390,844],[768,720]]){
      await f.page.setViewportSize({width,height});await f.page.waitForTimeout(40);
      const top=await f.page.locator('#tazza-mode').boundingBox(),deck=await f.page.locator('.deck .back').boundingBox(),vent=await f.page.locator('#matgo-vent').boundingBox(),hand=await f.page.locator('#handMe').boundingBox();
      assert.ok(top.y+top.height+11<=deck.y&&deck.y+deck.height+11<=vent.y,JSON.stringify({top,deck,vent}));
      assert.ok(vent.x>=0&&vent.x+vent.width<=width&&hand.y+hand.height<=height,JSON.stringify({width,height,vent,hand}));
      assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.equal(await f.page.locator('#handOp').isVisible(),true,'peek remains visible on a short phone');
      assert.equal(await f.page.locator('#handOp .c').evaluateAll(cards=>cards.every((c,i)=>!i||cards[i-1].getBoundingClientRect().right<=c.getBoundingClientRect().left)),true,'revealed cards do not overlap');
      assert.equal(await f.page.locator('#matgo-vent>span').last().evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap');
      const gap=await f.page.evaluate(()=>{const left=document.querySelector('#matgo-vent').getBoundingClientRect().left;return Math.min(...[...document.querySelectorAll('.floor .fl .c')].map(c=>left-c.getBoundingClientRect().right));});
      assert.ok(gap>=12,`floor cards leave a clear control gutter at ${width}px: ${gap}`);
      const benefit=await f.page.locator('#tazza-benefit').boundingBox(),score=await f.page.locator('#mePts').boundingBox(),portrait=await f.page.locator('.cpu-portrait').boundingBox(),caps=await f.page.locator('#capsOp').boundingBox();
      assert.ok(benefit.x+benefit.width<=score.x&&Math.abs(benefit.y+benefit.height/2-score.y-score.height/2)<4,'active benefit appears beside my score');
      assert.ok(portrait.x>=0&&portrait.y+portrait.height<=caps.y,'CPU portrait stays above the cards');
      fs.mkdirSync('/tmp/matgo-vent-proof',{recursive:true});await f.page.screenshot({path:`/tmp/matgo-vent-proof/layout-${width}-${height}.png`});
    }
    await f.page.setViewportSize({width:390,height:640});
    assert.equal(await f.page.locator('#matgo-vent .vent-icon img').count(),1);assert.match(await f.page.locator('#matgo-vent').textContent(),/1 ZU/);
    await f.page.screenshot({path:'/tmp/matgo-tazza-controls.png'});
    await f.page.evaluate(()=>{window.ventEffects=[];new MutationObserver(rs=>{for(const r of rs)for(const n of r.addedNodes)if(n.nodeType===1&&n.classList.contains('vent-layer'))ventEffects.push(n.dataset.effect);}).observe(document.body,{childList:true});});
    await f.page.locator('#matgo-vent').click();await f.page.waitForFunction(()=>ventEffects.length===1);
    assert.equal(f.state.coins,14);assert.ok(['gun','hammer','glove','bomb','lightning','table','burst','slash','tomato','bat'].includes(await f.page.evaluate(()=>ventEffects[0])));
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  {
    const f=await fixture({gold:900001,purchaseMode:'tan',purchaseSeed:2});
    await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    await f.page.locator('#tazza-mode').click();f.state.round=null;
    await f.page.evaluate(async()=>{matgoTest.game.over=true;await matgoTest.startRound();});
    assert.equal(f.state.coins,15);assert.match(await f.page.locator('#tazza-benefit').textContent(),/탄쓰기.*승리 보장/);
    for(const width of [320,390,768]){
      await f.page.setViewportSize({width,height:820});await f.page.waitForTimeout(30);
      const benefit=await f.page.locator('#tazza-benefit').boundingBox(),score=await f.page.locator('#mePts').boundingBox();
      assert.ok(benefit.x+benefit.width<=score.x&&Math.abs(benefit.y+benefit.height/2-score.y-score.height/2)<4);
      assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await f.page.setViewportSize({width:390,height:820});
    for(let i=0;i<1500&&!f.state.settled;i++){
      await f.page.evaluate(()=>{
        const modal=document.querySelector('.modal');if(modal){(modal.querySelector('#chongtong-continue')||modal.querySelector('#go')||modal.querySelector('#n')||modal.querySelector('button'))?.click();return;}
        const t=matgoTest;if(t.ui.resolveChoose){document.querySelector('.stack.pick')?.click();return;}
        if(!t.ui.busy&&!t.game.over&&t.game.turn===0){if(t.game.hand[0][0])void t.pick(t.game.hand[0][0].id);else document.querySelector('#bombFlip')?.click();}
      });
      await f.page.waitForTimeout(20);
    }
    assert.equal(f.state.settled,true);assert.ok(f.state.gold>900001);
    await f.page.locator('.result-card #next').waitFor();
    await assertSettledResult(f);assert.equal(f.state.outcome,'win');
    assert.equal(await f.page.evaluate(()=>matgoTest.game.tazzaMode),'tan');
    assert.equal(f.state.requests.filter(r=>r.action==='settle').length,1);
    fs.mkdirSync('/tmp/matgo-vent-proof',{recursive:true});await f.page.screenshot({path:'/tmp/matgo-vent-proof/tan-guarantee.png'});
    await f.page.locator('#next').click();await f.page.waitForFunction(()=>!matgoTest.ui.busy&&!matgoTest.game.over);
    assert.equal(await f.page.evaluate(()=>matgoTest.game.tazzaMode),null);
    assert.equal(await f.page.locator('#tazza-benefit').isVisible(),false);assert.equal(f.state.coins,15);
    assert.equal(f.state.requests.filter(r=>r.action==='tazza_start').length,1);
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  const f=await fixture();await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
  await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
  assert.match(await f.page.locator('#money').textContent(),/5,000G/);
  await f.page.locator('#menu').click();await f.page.locator('#rules').click();assert.match(await f.page.locator('.modal').textContent(),/자뻑.*피 2장/);assert.match(await f.page.locator('.modal').textContent(),/5 ZU/);
  await f.page.locator('.modal button').last().click();
  for(const width of [320,390,768]){await f.page.setViewportSize({width,height:820});assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  await f.page.setViewportSize({width:390,height:820});
  await f.page.screenshot({path:'/tmp/matgo-gold-verified.png'});
  for(let i=0;i<800&&!f.state.settled;i++){
    await f.page.evaluate(()=>{
      const modal=document.querySelector('.modal');if(modal){(modal.querySelector('#stop')||modal.querySelector('#n')||modal.querySelector('button'))?.click();return;}
      const t=window.matgoTest;if(t.ui.resolveChoose){document.querySelector('.stack.pick')?.click();return;}
      if(!t.ui.busy&&!t.game.over&&t.game.turn===0){const card=t.game.hand[0][0];if(card)void t.pick(card.id);else document.querySelector('#bombFlip')?.click();}
    });
    await f.page.waitForTimeout(20);
  }
  assert.equal(f.state.settled,true,'a real UI round settles against the server replay engine');assert.ok(f.state.gold>=0);
  await f.page.locator('.result-card #result-exit').waitFor();
  await assertSettledResult(f);
  for(const [width,height] of [[320,568],[568,320]]){
    await f.page.setViewportSize({width,height});await f.page.evaluate(()=>document.documentElement.style.setProperty('--matgo-safe-bottom','34px'));await f.page.waitForTimeout(40);
    const buttons=f.page.locator('.result-card .game-result-actions button,.result-card .game-result-share');
    for(const button of await buttons.all()){
      const label=await button.textContent(),box=await button.boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height-34+1,label+' stays fully above phone navigation');
      assert.equal(await button.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true,label+' is immediately clickable without scrolling');
    }
    assert.equal(await f.page.locator('.card.result-card').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,'the concise result fits on one page');
  }
  await f.page.screenshot({path:'/tmp/matgo-result-exit-solo.png'});
  await f.page.route('**/world.html?tab=arcade',r=>r.fulfill({body:'<p>오락실</p>',contentType:'text/html'}));
  await f.page.locator('#result-exit').click();await f.page.waitForURL('**/world.html?tab=arcade');
  assert.equal(f.state.requests.filter(r=>r.action==='settle').length,1,'leaving a completed game does not settle twice');
  assert.deepEqual(f.errors,[]);await f.context.close();
  {
    const f=await fixture();await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    await f.page.evaluate(()=>{
      const {game:g,CARDS,render}=matgoTest,pool=new Map(CARDS.map(c=>[c.id,{...c}])),take=id=>{const c=pool.get(id);pool.delete(id);return c;};
      g.hand=[[0,1,16].map(take),[40,41].map(take)];g.floor=[2,3,8].map(id=>[take(id)]);g.caps=[[],[10,11].map(take)];
      g.deck=[take(4),take(20),...pool.values()];g.turn=0;g.endTurn=async()=>{};render();
    });
    await f.page.locator('#handMe .c.ok[data-id="0"]').click();await f.page.locator('.modal #y').waitFor();
    assert.match(await f.page.locator('.modal').textContent(),/두 장 폭탄.*뒤집기.*1회/);
    await f.page.locator('.modal #y').click();await f.page.waitForFunction(()=>!matgoTest.ui.busy);
    assert.equal(await f.page.evaluate(()=>matgoTest.game.bomb[0]),1);assert.match(await f.page.locator('#bombFlipCount').textContent(),/1회/);
    await f.page.locator('#bombFlip').click();await f.page.waitForFunction(()=>!matgoTest.ui.busy);
    assert.equal(await f.page.evaluate(()=>matgoTest.game.bomb[0]),0);assert.equal(await f.page.locator('#bombFlip').isVisible(),false);
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  for(const choice of ['yul','pi']){
    const f=await fixture();await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
    await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    await f.page.evaluate(()=>{
      const {game:g,CARDS,render}=matgoTest,pool=new Map(CARDS.map(c=>[c.id,{...c,asPi:false}]));
      const take=id=>{const c=pool.get(id);pool.delete(id);return c;};
      g.hand=[[32,20].map(take),[40,41].map(take)];g.floor=[33,24].map(id=>[take(id)]);
      g.caps=[[0,8,28,1,5,9,2,3,6,7,10,11,14,15].map(take),[]];g.deck=[take(4),...pool.values()];
      g.turn=0;g.endTurn=async()=>{};render();
    });
    await f.page.locator('#handMe .c.ok[data-id="32"]').click();await f.page.locator('#gukjin-'+choice).waitFor();
    assert.match(await f.page.locator('.modal').textContent(),/그림\(열끗\).*쌍피\(피 2장\)/);
    if(choice==='pi')await f.page.screenshot({path:'/tmp/matgo-gukjin-choice.png'});
    await f.page.locator('#gukjin-'+choice).click();await f.page.waitForFunction(()=>!matgoTest.ui.busy);
    assert.equal(await f.page.evaluate(()=>matgoTest.game.caps[0].find(c=>c.id===32).asPi),choice==='pi');
    const group=choice==='pi'?'피':'열끗';assert.equal(await f.page.locator('#capsMe [data-g="'+group+'"] .c[data-id="32"]').count(),1);
    assert.equal(await f.page.locator('#capsMe .lb').first().isVisible(),false);
    assert.equal(await f.page.locator('.zone.me .who').isVisible(),false);
    assert.equal(await f.page.locator('#log').isVisible(),false);
    for(const [width,height] of [[320,568],[360,640],[390,560],[390,844],[768,720]]){
      await f.page.setViewportSize({width,height});
      await f.page.evaluate(()=>document.documentElement.style.setProperty('--matgo-safe-bottom','34px'));
      await f.page.waitForTimeout(30);
      const box=await f.page.locator('#handMe').boundingBox();assert.ok(box.y+box.height<=height-33,JSON.stringify({width,height,box}));
      assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const cap=await f.page.locator('#capsMe .c').first().boundingBox();assert.ok(cap.width>=32&&cap.height>=48);
      assert.ok((await f.page.locator('.top').boundingBox()).height<=42);
    }
    await f.page.setViewportSize({width:390,height:640});await f.page.screenshot({path:'/tmp/matgo-captured-mobile.png'});
    await f.page.locator('#capsMe .cap').first().click();assert.equal(await f.page.locator('.captured-expanded svg').count(),3);
    await f.page.locator('#captured-close').click();
    await f.page.evaluate(()=>{const {game:g,CARDS,render}=matgoTest;g.hand[0]=[12,13].map(i=>({...CARDS[i]}));g.turn=0;render();});
    assert.equal(await f.page.locator('#handMe .pair-mark:not([hidden])').count(),2);
    await f.page.screenshot({path:'/tmp/matgo-held-pair.png'});
    await f.page.evaluate(()=>{matgoTest.game.hand[0].pop();matgoTest.render();});
    assert.equal(await f.page.locator('#handMe .pair-mark:not([hidden])').count(),0);
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  for(const decision of ['win','continue']){
    const f=await fixture({seed:9});await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
    await f.page.waitForSelector('#chongtong-win');assert.match(await f.page.locator('.modal').textContent(),/총통/);
    assert.equal(await f.page.locator('.chongtong-cards svg').count(),4);
    await f.page.setViewportSize({width:320,height:660});assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await f.page.locator('#chongtong-'+decision).click();
    if(decision==='win'){
      await assertSettledResult(f);assert.equal(f.state.gold,5700);assert.equal(f.state.outcome,'win');assert.match(await f.page.locator('.game-result-extra').textContent(),/7점/);
      assert.equal(f.state.requests.find(r=>r.action==='settle').rules_version,14);
    }else{
      await f.page.waitForFunction(()=>!matgoTest.ui.busy);assert.equal(f.state.settled,undefined);
      assert.equal(await f.page.evaluate(()=>matgoTest.game.over),false);assert.equal(await f.page.locator('.hand.me .c.ok').count(),10);
    }
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  {
    const f=await fixture({seed:77});await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
    await assertSettledResult(f);assert.equal(f.state.gold,4300);assert.equal(f.state.outcome,'loss');assert.match(await f.page.locator('.game-result-extra').textContent(),/7점/);assert.deepEqual(f.errors,[]);await f.context.close();
  }
  for(const [seed,card,delta] of [[11,40,300],[856,39,-300]]){
    const f=await fixture({seed,rulesVersion:12});await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    await f.page.evaluate(()=>{
      window.firstPpukEvents=[];
      new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1&&node.classList.contains('banner')&&node.textContent.includes('첫뻑'))firstPpukEvents.push(node.textContent);}).observe(document.body,{childList:true});
    });
    // Cards are visible while dealing, but onPick ignores them until .ok.
    await f.page.locator(`#handMe .c.ok[data-id="${card}"]`).click();
    for(let i=0;i<300;i++){
      const ready=await f.page.evaluate(()=>{
        const {ui,game:g}=matgoTest;
        if(ui.resolveChoose){const value=c=>c.k==='gwang'?6:c.k==='yul'?3:c.k==='tti'?3:c.k==='ssang'?3:1;const ids=g.floor.map((s,i)=>[s,i]).filter(([s])=>ui.chooseStacks.has(s)).map(([,i])=>i);ui.resolveChoose(ids.reduce((a,b)=>value(g.floor[a][0])>=value(g.floor[b][0])?a:b));}
        document.querySelector('.modal #y')?.click();
        return !ui.busy&&firstPpukEvents.length>0;
      });
      if(ready)break;await f.page.waitForTimeout(20);
    }
    assert.equal(await f.page.evaluate(()=>!matgoTest.ui.busy&&firstPpukEvents.length>0),true,`opening event completed for seed ${seed}`);
    assert.match(await f.page.locator('#goldPending').textContent(),delta>0?/첫뻑 \+300G.*판 종료/:/첫뻑 -300G.*판 종료/);
    assert.match((await f.page.evaluate(()=>firstPpukEvents)).join(' '),/첫뻑!.*300G.*판 종료 시 정산/);
    assert.match(await f.page.locator('#money').textContent(),/5,000G/);assert.equal(f.state.gold,5000);
    assert.equal(f.state.requests.some(r=>r.action==='settle'),false,'opening event never sends a payout');
    await f.page.reload();await f.page.locator('#matgo-start-play').click();await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    assert.equal(await f.page.locator('#goldPending').isHidden(),true);assert.equal(f.state.gold,5000);
    assert.equal(f.state.requests.some(r=>r.action==='settle'),false,'leaving an unfinished round does not pay');
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  {
    const f=await fixture({seed:11});await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();await f.page.waitForFunction(()=>window.matgoTest);
    for(let i=0;i<1200&&!f.state.settled;i++){
      await f.page.evaluate(()=>{
        const modal=document.querySelector('.modal');if(modal){(modal.querySelector('#stop')||modal.querySelector('#n')||modal.querySelector('button'))?.click();return;}
        const t=matgoTest;if(t.ui.resolveChoose){document.querySelector('.stack.pick')?.click();return;}
        if(!t.ui.busy&&!t.game.over&&t.game.turn===0){if(t.game.hand[0][0])void t.pick(t.game.hand[0][0].id);else document.querySelector('#bombFlip')?.click();}
      });
      await f.page.waitForTimeout(20);
    }
    assert.equal(f.state.settled,true);assert.equal(f.state.requests.filter(r=>r.action==='settle').length,1);
    await assertSettledResult(f);assert.equal(await f.page.evaluate(()=>matgoTest.game.firstPpukGold[0]),300);
    assert.equal(await f.page.locator('#goldPending').isHidden(),true);
    await f.page.screenshot({path:'/tmp/matgo-first-ppuk-settlement.png'});
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  {
    const f=await fixture({seed:856,rulesVersion:12});await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();await f.page.waitForFunction(()=>window.matgoTest);
    for(let i=0;i<1500&&!f.state.settled;i++){
      await f.page.evaluate(()=>{
        const modal=document.querySelector('.modal');if(modal){(modal.textContent.includes('두 장 폭탄')?modal.querySelector('#n'):(modal.querySelector('#chongtong-continue')||modal.querySelector('#go')||modal.querySelector('#y')||modal.querySelector('button')))?.click();return;}
        const {game:g,ui,pick}=matgoTest;
        if(ui.resolveChoose){const value=c=>c.k==='gwang'?6:c.k==='yul'?3:c.k==='tti'?3:c.k==='ssang'?3:1;const ids=g.floor.map((s,i)=>[s,i]).filter(([s])=>ui.chooseStacks.has(s)).map(([,i])=>i);ui.resolveChoose(ids.reduce((a,b)=>value(g.floor[a][0])>=value(g.floor[b][0])?a:b));return;}
        if(!ui.busy&&!g.over&&g.turn===0){if(g.hand[0][0])void pick(g.hand[0][0].id);else document.querySelector('#bombFlip')?.click();}
      });
      await f.page.waitForTimeout(20);
    }
    assert.equal(f.state.settled,true,'triple ppuk with gobak settles after a complete legal game');
    assert.equal(f.state.gold,3300,'5000 - 1400 triple ppuk gobak - 300 opening ppuk');await assertSettledResult(f);assert.equal(f.state.outcome,'loss');assert.match(await f.page.locator('.game-result-extra').textContent(),/14점/);
    assert.equal(await f.page.evaluate(()=>matgoTest.game.firstPpukGold[0]),-300);
    await f.page.screenshot({path:'/tmp/matgo-triple-ppuk-gobak.png'});
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  {
    const f=await fixture();await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    await f.page.evaluate(()=>{
      const {game:g,CARDS,render}=matgoTest,pool=new Map(CARDS.map(c=>[c.id,{...c}]));
      const take=id=>{const c=pool.get(id);pool.delete(id);return c;};
      g.hand=[[1,3,16].map(take),[44].map(take)];g.floor=[0,4].map(id=>[take(id)]);g.caps=[[],[49,41,6,7].map(take)];
      g.deck=[48,2,20].map(take).concat([...pool.values()]);g.ppukCount=[0,0];g.turn=0;g.endTurn=async()=>{};render();
    });
    await f.page.locator('#handMe .c[data-id="1"]').click();await f.page.waitForFunction(()=>!matgoTest.ui.busy);
    assert.equal(await f.page.locator('.stack.ppuk .c[data-id="48"]').count(),1);assert.equal(await f.page.locator('#capsMe .c[data-id="48"]').count(),0);
    assert.match(await f.page.locator('.stack.ppuk').getAttribute('data-ppuk-label'),/보너스 1/);assert.equal(await f.page.locator('#mePpuk').textContent(),'뻑 1/3');
    await f.page.locator('#handMe .c[data-id="3"]').click();await f.page.waitForFunction(()=>!matgoTest.ui.busy);
    assert.equal(await f.page.locator('#capsMe .c[data-id="48"]').count(),1);
    assert.equal(await f.page.locator('#capsMe .c[data-id="41"]').count(),1,'self ppuk takes one double-pi card');
    assert.equal(await f.page.locator('#capsOp .c[data-id="49"]').count(),1,'triple bonus stays while other pi remain');
    assert.equal(await f.page.locator('#capsOp .c').count(),3,'two pi are paid with one double; tied bonus adds no steal');
    assert.equal(await f.page.locator('.fly.tmp').count(),0);assert.deepEqual(f.errors,[]);await f.context.close();
  }
  // A new visit retires an old unfinished round without gold or rank settlement.
  {
    const old={id:crypto.randomUUID(),rules_version:11,seed:5,gold:5000,first:0,carry:1,cpu_level:1};
    const f=await fixture({round:old,seed:5});await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
    await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    assert.notEqual(f.state.round.id,old.id);assert.equal(f.state.round.rules_version,14);
    assert.equal(await f.page.evaluate(()=>matgoTest.game.openingPpuk),true);
    assert.equal(await f.page.locator('#round-rules-note').isHidden(),true);
    assert.equal(f.state.gold,5000);assert.equal(f.state.requests.some(r=>r.action==='settle'),false);
    assert.deepEqual(f.state.requests.filter(r=>r.action==='abandon').map(r=>r.round_id),[old.id]);
    for(const [width,height] of [[320,568],[390,820]]){
      await f.page.setViewportSize({width,height});
      await f.page.waitForFunction(height=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--matgo-viewport-height'))===height,height);
      assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const hand=await f.page.locator('#handMe').boundingBox();assert.ok(hand.y+hand.height<=height,JSON.stringify({width,height,hand}));
    }
    const firstRound=f.state.round.id;
    await f.page.reload();await f.page.locator('#matgo-start-play').click();await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    assert.notEqual(f.state.round.id,firstRound);assert.equal(f.state.gold,5000);
    assert.equal(f.state.requests.some(r=>r.action==='settle'),false);
    assert.deepEqual(f.state.requests.filter(r=>r.action==='abandon').map(r=>r.round_id),[old.id,firstRound]);
    assert.equal(await f.page.locator('#round-rules-note').isHidden(),true);
    assert.equal(await f.page.locator('#cpuLevel').textContent(),'아주 쉬움');
    assert.equal(await f.page.locator('.stack.ppuk').getAttribute('data-ppuk-label'),'바닥뻑');
    fs.mkdirSync('/tmp/matgo-round-refresh-proof',{recursive:true});await f.page.screenshot({path:'/tmp/matgo-round-refresh-proof/current.png'});
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  // An update response has a real refresh action, not an endless start retry.
  {
    const f=await fixture({updateRequired:true});await f.page.goto('https://fixture.test/games/matgo.html?entry=kept');await f.page.locator('#matgo-start-play').click();
    await f.page.locator('#refresh-start').waitFor();assert.equal(f.state.round,undefined);
    f.state.updateRequired=false;await f.page.locator('#refresh-start').click();
    await f.page.waitForURL(url=>url.searchParams.has('update'));await f.page.locator('#matgo-start-play').click();
    assert.equal(new URL(f.page.url()).searchParams.get('entry'),'kept');
    await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    assert.equal(f.state.round.rules_version,14);assert.deepEqual(f.errors,[]);await f.context.close();
  }
  // Opening triples come from a real deal and pay one pi, including a whole bonus.
  for(const p of [0,1])for(const route of ['hand','flip']){
    const f=await fixture();await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
    await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    await f.page.evaluate(async({p,route})=>{
      const E=await import('/games/matgo/matgo-engine.mjs');const {setupOpening}=await import('/tests/matgo-opening-fixture.mjs');
      const {game:g,render}=matgoTest;setupOpening(g,E,{p,route,opponent:[49]});window.openingNotices=[];
      const original=g.ui.event.bind(g.ui);g.ui.event=async(type,data)=>{if(type==='ppukget')openingNotices.push(data);return original(type,data);};render();
    },{p,route});
    assert.equal(await f.page.locator('.stack.ppuk').getAttribute('data-ppuk-label'),'바닥뻑');
    if(p===0&&route==='hand'){fs.mkdirSync('/tmp/matgo-opening-proof',{recursive:true});await f.page.screenshot({path:'/tmp/matgo-opening-proof/before.png'});}
    await f.page.evaluate(async p=>{const g=matgoTest.game;await g.play(p,g.hand[p][0]);},p);
    assert.equal(await f.page.locator((p===0?'#capsMe':'#capsOp')+' .c[data-id="49"]').count(),1);
    assert.equal(await f.page.locator((p===0?'#capsOp':'#capsMe')+' .c[data-id="49"]').count(),0);
    assert.deepEqual(await f.page.evaluate(()=>openingNotices.map(e=>({count:e.count,opening:e.opening,self:e.self}))),[{count:1,opening:true,self:false}]);
    assert.deepEqual(await f.page.evaluate(()=>matgoTest.game.firstPpukGold),[0,0]);assert.deepEqual(await f.page.evaluate(()=>matgoTest.game.ppukCount),[0,0]);
    if(p===0&&route==='hand')await f.page.screenshot({path:'/tmp/matgo-opening-proof/after.png'});
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  // A genuine ppuk capture distinguishes an empty pile from a one-pi shortfall.
  for(const p of [0,1])for(const available of [0,1]){
    const f=await fixture();await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
    await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    const notices=await f.page.evaluate(async({p,available})=>{
      const {setupTripleScenario,tripleScenarios}=await import('/tests/matgo-triple-fixtures.mjs');
      const {game:g,CARDS,render}=matgoTest;setupTripleScenario(g,CARDS,tripleScenarios[0],p);
      g.deck.push(g.caps[1-p].shift());
      if(available)g.caps[1-p].push(g.deck.splice(g.deck.findIndex(c=>c.id===6),1)[0]);
      const labels=[];const observer=new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.classList?.contains('banner')||n.classList?.contains('stealtag'))labels.push(n.textContent);});
      observer.observe(document.body,{childList:true});render();await g.play(p,g.hand[p][0]);observer.disconnect();
      return {labels,remaining:g.caps[1-p].filter(c=>c.k==='pi').length,transferred:g.caps[p].some(c=>c.id===6)};
    },{p,available});
    assert.match(notices.labels.join(' '),available?/피가 부족해 남은 1피만/:/가져올 피가 없어요/);
    assert.equal(notices.transferred,!!available);assert.equal(notices.remaining,0);
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  // The reported case: the opponent has no ordinary/double pi, only one 3-pi bonus.
  for(const scenario of (await import('./matgo-triple-fixtures.mjs')).tripleScenarios){
    const f=await fixture();await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
    await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    await f.page.evaluate(async scenario=>{
      const {setupTripleScenario}=await import('/tests/matgo-triple-fixtures.mjs');
      const {game:g,CARDS,render}=matgoTest;setupTripleScenario(g,CARDS,scenario);
      window.piEvents=[];window.piLabels=[];const original=g.ui.event.bind(g.ui);
      g.ui.event=async(type,data)=>{piEvents.push({type,id:data?.card?.id});return original(type,data);};
      new MutationObserver(records=>{for(const record of records)for(const el of record.addedNodes)if(el.classList?.contains('stealtag'))piLabels.push(el.textContent);}).observe(document.body,{childList:true});
      render();
    },scenario);
    assert.equal(await f.page.locator('#capsOp .cap[data-g="피"] .lb').textContent(),'피 3');
    await f.page.locator('#handMe .c[data-id="'+scenario.hand[0]+'"]').click();
    if(scenario.bomb)await f.page.locator('.modal #y').click();
    if(scenario.choose){await f.page.waitForFunction(()=>matgoTest.ui.resolveChoose);await f.page.evaluate(()=>{const {game:g,ui}=matgoTest;ui.resolveChoose(g.floor.findIndex(s=>ui.chooseStacks.has(s)));});}
    await f.page.waitForFunction(()=>!matgoTest.ui.busy);
    assert.equal(await f.page.locator('#capsOp .c[data-id="49"]').count(),0,scenario.id);
    assert.equal(await f.page.locator('#capsMe .c[data-id="49"]').isVisible(),true,scenario.id);
    assert.equal(await f.page.locator('#capsOp .cap[data-g="피"] .lb').textContent(),'피 0');
    assert.deepEqual(await f.page.evaluate(()=>piEvents.filter(e=>e.type==='steal').map(e=>e.id)),[49],scenario.id);
    assert.deepEqual(await f.page.evaluate(()=>piLabels),['3피 보너스 가져오기!']);
    const proof='/tmp/matgo-bonus-proof';fs.mkdirSync(proof,{recursive:true});await f.page.screenshot({path:path.join(proof,scenario.id+'.png')});
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  for(const options of [{gold:0,freeUsed:0},{gold:0,freeUsed:2},{gold:0,freeUsed:2,coins:4}]){
    const f=await fixture(options);await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();await f.page.waitForSelector('#refill-gold');
    assert.match(await f.page.locator('#refill-gold').textContent(),options.freeUsed<2?/무료/:/5 ZU/);await f.page.locator('#refill-gold').click();
    if(options.coins===4){await f.page.waitForSelector('#gold-error');assert.match(await f.page.locator('#gold-error').textContent(),/부족/);assert.equal(f.state.gold,0);}
    else{await f.page.waitForFunction(()=>document.querySelector('#money')?.textContent.includes('5,000'));assert.equal(f.state.gold,5000);assert.equal(f.state.coins,options.freeUsed<2?20:15);}
    assert.equal(f.state.requests.filter(r=>r.action==='refill').length,1);assert.deepEqual(f.errors,[]);await f.context.close();
  }
  for(const [gold,freeUsed] of [[500,0],[999,2],[1000,0]]){
    const f=await fixture({gold,freeUsed});await f.page.goto('https://fixture.test/games/matgo.html');await f.page.locator('#matgo-start-play').click();
    await f.page.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.game.over);
    // Finish the fixture's server round before invoking the real recharge control.
    f.state.round=null;await f.page.evaluate(()=>{matgoTest.game.over=true});await f.page.locator('#money').click();
    if(gold<1000){
      await f.page.locator('#refill-gold').click();
      await f.page.waitForFunction(expected=>document.querySelector('#money')?.textContent.includes(expected),(gold+5000).toLocaleString('en-US'));
      assert.equal(f.state.gold,gold+5000);assert.equal(f.state.coins,freeUsed<2?20:15);
    }else{assert.equal(await f.page.locator('#refill-gold').count(),0);assert.match(await f.page.locator('.modal').textContent(),/1,000G 미만/);}
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  // Keep the real parent entrance/viewport/navigation scripts: omitting them
  // leaves the host stuck in entrance mode and misses its actual transitions.
  for(const options of [{age:18},...[false,true].flatMap(native=>[
    {age:19,mobile:true,native,viewport:{width:320,height:568}},
    {age:19,mobile:true,native,viewport:{width:390,height:820}}
  ])]){
    const {age,native,viewport}=options;
    const f=await fixture(options);await f.page.goto('https://fixture.test/world.html');await f.page.waitForFunction(()=>window.placeTest);
    await f.page.evaluate(async()=>{
      try{await OjjudaMatgoAccess.check();}catch{}
      placeTest.enter('arcade',1);placeTest.freeze();
      // The fixture skips the real auth boot; mirror its signed-in member before rendering adult entries.
      const {data}=await OjjudaMatgoAccess.getClient().auth.getUser();
      Object.assign(placeTest.auth,{online:!!data?.user,user:data?.user||null});placeTest.render();
    });
    assert.equal(await f.page.locator('[data-act="matgo-open"]').count(),age>=19?1:0);
    if(age<19){await f.page.evaluate(()=>openMatgo());assert.equal(await f.page.locator('#matgo-overlay').count(),0);}
    else{
      const {width,height}=viewport;
      await f.page.addStyleTag({content:':root{--app-safe-bottom:48px;--app-safe-top:24px}'});
      const child=f.page.frameLocator('#matgo-overlay iframe');
      async function inside(locator,label,top=24,bottom=height-48){
        const box=await locator.boundingBox();
        assert.ok(box&&box.x>=-1&&box.x+box.width<=width+1&&box.y>=top-1&&box.y+box.height<=bottom+1,`${width}px ${label}: ${JSON.stringify(box)} inside ${top}..${bottom}`);
      }
      async function open(){
        if(await f.page.locator('#world-group-tab').isVisible())await f.page.locator('.bottomnav [data-tab=arcade]').tap();
        await f.page.locator('[data-act="matgo-open"]').tap();
        await child.locator('#content:not([inert]) #solo').waitFor();
        await f.page.waitForFunction(()=>document.querySelector('#matgo-overlay')?.dataset.mpActive==='true'&&history.state?.ojjudaWorld==='menu');
        await inside(f.page.locator('#matgo-overlay iframe'),'entrance frame');
        await inside(f.page.locator('#matgo-overlay .mp-entry-back'),'entrance back');
        await inside(child.locator('#solo'),'start button');
      }
      async function closed(confirmExit=false){
        if(confirmExit){
          const prompt=f.page.getByRole('dialog',{name:'오락실로 갈까요?',exact:true});
          await prompt.waitFor();
          assert.equal(await prompt.getByRole('button',{name:'게임 계속하기',exact:true}).isVisible(),true);
          assert.equal(await f.page.locator('#matgo-overlay').count(),1,'the round stays mounted until exit is confirmed');
          await prompt.getByRole('button',{name:'오락실로 나가기',exact:true}).tap();
        }
        await f.page.waitForFunction(()=>!document.querySelector('#matgo-overlay')&&history.state?.ojjudaWorld==='menu');
        assert.equal(await f.page.locator('.arcade-home').isVisible(),true,'game exit and entrance dismissal both return to Arcade');
        assert.equal(await f.page.evaluate(()=>window.nativeExits||0),0,'game exit stays in the app');
      }
      async function back(confirmExit=false){
        if(native)await f.page.evaluate(()=>nativeBack({canGoBack:false}));else await f.page.goBack();
        await closed(confirmExit);
      }
      await open();
      fs.mkdirSync('/tmp/matgo-safe-area-proof',{recursive:true});
      await f.page.screenshot({path:`/tmp/matgo-safe-area-proof/entrance-${width}-${native?'native':'browser'}.png`});
      const starts=f.state.requests.filter(r=>r.action==='start').length;
      await child.locator('[data-entry-mode="opponent"]').tap();
      await child.locator('details:has(#join-form)>summary').tap();
      await child.locator('#join').scrollIntoViewIfNeeded();
      await inside(child.locator('#join'),'scrolled online join button');
      // Browser controls/keyboard can shrink and offset the visible viewport.
      await f.page.evaluate(()=>{
        const vv=window.visualViewport;
        Object.defineProperties(vv,{height:{configurable:true,value:420},offsetTop:{configurable:true,value:12}});
        vv.dispatchEvent(new Event('resize'));vv.dispatchEvent(new Event('scroll'));
      });
      await f.page.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue('--app-viewport-height')==='420px');
      await inside(f.page.locator('#matgo-overlay iframe'),'resized entrance frame',36,384);
      await inside(f.page.locator('#matgo-overlay .mp-entry-back'),'resized back',36,384);
      await child.locator('#join').scrollIntoViewIfNeeded();await inside(child.locator('#join'),'resized join',36,384);
      await f.page.evaluate(()=>{const vv=window.visualViewport;delete vv.height;delete vv.offsetTop;vv.dispatchEvent(new Event('resize'));vv.dispatchEvent(new Event('scroll'));});
      await child.locator('[data-entry-mode="computer"]').tap();
      assert.equal(f.state.requests.filter(r=>r.action==='start').length,starts,'mode changes never start or charge a round');
      await f.page.locator('#matgo-overlay .mp-entry-back').tap();await closed();
      await open();await back();
      await open();await child.locator('#solo').tap();
      await child.locator('#handMe').waitFor();
      await f.page.waitForFunction(()=>document.querySelector('#matgo-overlay')?.dataset.mpActive==='false');
      const solo=f.page.frames().find(frame=>frame.url().includes('/games/matgo.html'));
      await solo.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.ui.dealing);
      assert.equal(await child.locator('#matgo-start').count(),0,'one entrance click starts the game');
      assert.equal(f.state.requests.filter(r=>r.action==='start').length,starts+1);
      await inside(f.page.locator('#matgo-overlay iframe'),'playing frame');
      for(const selector of ['#exit','#menu','#handMe'])await inside(child.locator(selector),selector);
      await child.locator('#menu').tap();await child.locator('#rules').tap();
      await child.locator('.modal .card .btn').last().scrollIntoViewIfNeeded();
      await inside(child.locator('.modal .card .btn').last(),'rules close');
      await child.locator('.modal .card .btn').last().tap();
      await f.page.screenshot({path:`/tmp/matgo-safe-area-proof/${width}-${native?'native':'browser'}.png`});
      const savedRound=f.state.round.id,savedGold=f.state.gold,savedCoins=f.state.coins;
      await child.locator('#exit').tap();await closed(true);
      // Re-entry waits for old-round cleanup, then starts a new hand only on tap.
      await open();assert.equal(f.state.round,null);
      assert.equal(f.state.requests.filter(r=>r.action==='abandon'&&r.round_id===savedRound).length,1);
      assert.equal(f.state.requests.filter(r=>r.action==='start').length,starts+1,'opening the entrance does not start another hand');
      await child.locator('#solo').tap();await child.locator('#handMe').waitFor();
      await f.page.waitForFunction(()=>document.querySelector('#matgo-overlay')?.dataset.mpActive==='false');
      const reopened=f.page.frames().find(frame=>frame.url().includes('/games/matgo.html'));
      await reopened.waitForFunction(()=>window.matgoTest&&!matgoTest.ui.busy&&!matgoTest.ui.dealing&&!matgoTest.game.over);
      const nextRound=f.state.round.id;assert.notEqual(nextRound,savedRound,'the previous solo hand cannot resume');
      assert.equal(f.state.requests.filter(r=>r.action==='start').length,starts+2);
      await inside(child.locator('#exit'),'reopened exit');await back(true);
      await open();assert.equal(f.state.round,null);
      assert.equal(f.state.requests.filter(r=>r.action==='abandon'&&r.round_id===nextRound).length,1,'browser/native Back also retires its hand');
      assert.equal(f.state.gold,savedGold);assert.equal(f.state.coins,savedCoins);
      assert.equal(f.state.requests.some(r=>['settle','refill','tazza_start','vent'].includes(r.action)),false,'navigation never settles, refills or purchases');
      assert.equal(await f.page.locator('#matgo-loading-bar').count(),0,'no duplicate game header after loading');
      f.state.user=null;
      await f.page.evaluate(()=>authCallback('SIGNED_OUT',null));assert.equal(await f.page.locator('#matgo-overlay').count(),0);assert.equal(await f.page.locator('[data-act="matgo-open"]').count(),0);
    }
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  console.log('PASS: opening-ppuk event, pending-only gold, exit without payment, one final settlement, existing special rules, age gate, refills and logout; 320/390px safe entrances, gameplay, resized viewports, browser/native Back and exit without wallet changes');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
