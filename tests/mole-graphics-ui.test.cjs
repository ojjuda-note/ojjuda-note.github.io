const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..');
let world=fs.readFileSync(path.join(root,'world.html'),'utf8')
 .replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g,s=>s.includes('/games/mole/ranking.js')||s.includes('/shared/games/world-game-assets.js')||s.includes('/shared/games/game-entry.js')?s:'')
 .replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";','const screwGame={};');
world=world.replace('</head>','<style>@font-face{font-family:"Gowun Dodum";src:url("/qa-font.ttf")}</style></head>');
const boot=world.indexOf('j1(()=>H());gm(');assert.ok(boot>0);
world=world.slice(0,boot)+`
window.moleTest={
 open:Al, close:El,
 get current(){return R},
 freeze(){cancelAnimationFrame(R.raf)},
 seed(kind,dt=5.01){const random=Math.random;let n=0;Math.random=()=>[0,kind,0,.04,0][n++%5];try{R.game.update(dt);R.game.update(.17)}finally{Math.random=random}R.game.draw(R.ctx)},
 draw(dt=0){if(dt)R.game.update(dt);R.game.draw(R.ctx)},
 audio:[]
};
gt.arcadeHit=()=>moleTest.audio.push('hit');gt.arcadeBonus=()=>moleTest.audio.push('bonus');gt.arcadeBad=()=>moleTest.audio.push('bad');gt.arcadeBlast=()=>moleTest.audio.push('blast');
g.tab='friends';H();
`+world.slice(world.indexOf('</script>',boot));

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,deviceScaleFactor:2});
  await context.addInitScript(()=>{window.pulses=[];Object.defineProperty(navigator,'vibrate',{value:pattern=>{pulses.push(pattern);return true;}});});
  const errors=[];
  await context.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.hostname!=='fixture.test')return r.abort();
   if(u.pathname==='/world.html')return r.fulfill({contentType:'text/html',body:world});
   if(u.pathname==='/qa-font.ttf'){const font='/root/.local/share/fonts/qa-gowun-dodum.ttf';return fs.existsSync(font)?r.fulfill({path:font}):r.abort();}
   const file=path.join(root,u.pathname);if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return r.fulfill({path:file});return r.abort();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto('https://fixture.test/world.html');await page.waitForFunction(()=>window.moleTest);
  async function open(start=false){await page.evaluate(()=>moleTest.open('mole'));await page.locator('#gov').waitFor();if(start){await page.locator('#gov [data-g="start"]').click();await page.evaluate(()=>moleTest.freeze());}}
  async function tap(x,y){const b=await page.locator('#gcv').boundingBox();await page.touchscreen.tap(b.x+x/360*b.width,b.y+y/540*b.height);await page.evaluate(()=>moleTest.draw());}
  for(const [width,height] of [[320,568],[390,844],[844,390],[1280,900]]){
   await page.setViewportSize({width,height});await open();
   assert.equal(await page.locator('#gov').getAttribute('data-game'),'mole');assert.equal(await page.locator('.mole-card').count(),1);
   if(width===390){const sound=page.locator('#gov [data-g="sound"]'),before=await sound.innerHTML();await sound.click();assert.notEqual(await sound.innerHTML(),before,'mute changes the native speaker icon');await sound.click();assert.equal(await sound.innerHTML(),before,'unmute restores the speaker icon');}
   assert.ok(await page.locator('#gov [data-g="start"]').isVisible());
   await page.locator('#gov [data-g="start"]').click();await page.evaluate(()=>moleTest.freeze());
   const box=await page.locator('#gov .gbox').boundingBox(),canvas=await page.locator('#gcv').boundingBox();
   assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width+.5&&box.y+box.height<=height+.5,'garden and controls fit the viewport');
   assert.ok(Math.abs(canvas.width/canvas.height-2/3)<.002,'the targets keep their original proportions');
   await page.evaluate(()=>{moleTest.freeze();moleTest.seed(.05)});
   await tap(60,180);assert.equal(await page.locator('#gsc').textContent(),'1점','a touch hits the visible mole at every size');
   await tap(60,180);assert.equal(await page.locator('#gsc').textContent(),'1점','the hit animation cannot award another point');
   await page.evaluate(()=>moleTest.close());
  }
  await page.setViewportSize({width:390,height:844});
  // Four selectable boards keep the correct count, scale and touch targets.
  assert.deepEqual(await page.evaluate(()=>Array.from(OjjudaMoleGame.kinds)),['m','mint','pink','blue','ranger','miner','pilot','purple','crystal','gold','bomb','skull','snake','cactus','mimic','storm'],'each mole and trap has a distinct sprite');
  const positions={3:[60,190],4:[51,184],5:[42,183],6:[40,182]};
  for(const size of [3,4,5,6]){
   await open();
   const choices=page.locator('#gov [data-g="mole-grid"]');
   assert.equal(await choices.count(),4,'all board sizes are offered');
   await page.locator(`#gov [data-g="mole-grid"][data-size="${size}"]`).click();
   assert.equal(await page.locator(`#gov [data-g="mole-grid"][data-size="${size}"]`).getAttribute('aria-pressed'),'true');
   assert.equal(await page.evaluate(()=>moleTest.current.moleGrid),size,'board choice is retained');
   await page.locator('#gov [data-g="start"]').click();await page.evaluate(()=>moleTest.freeze());
   assert.deepEqual(await page.evaluate(()=>[moleTest.current.game.gridSize,moleTest.current.game.holeCount]),[size,size*size]);
   await page.evaluate(()=>moleTest.seed(.05,.27));
   assert.equal(await page.evaluate(()=>moleTest.current.game.activeCount),1,
    `${size}×${size} opens with a single mole`);
   await tap(positions[size][0],positions[size][1]-10);
   assert.equal(await page.locator('#gsc').textContent(),'1점',`${size}×${size} first hole accepts touches`);
   await page.evaluate(()=>moleTest.close());
  }
  const ranked=await page.evaluate(()=>{
   const {rankingScore,rankingRecord}=OjjudaMoleGame;
   return [rankingScore(3,500),rankingScore(4,1),rankingScore(4,70),rankingScore(5,1),rankingScore(6,1),rankingRecord(3042)];
  });
  assert.deepEqual(ranked,[4500,500004001,500004070,1000004001,1500004001,{grid:6,points:42}],
   'larger boards outrank high scores on smaller boards and display actual points');
  // Exercise every target through the real touch handler.
  for(const [i,roll] of [.05,.20,.31,.42,.51,.6,.68,.73,.78,.81,.85,.87,.90,.94,.96,.99].entries()){
   await open(true);await page.evaluate(k=>moleTest.seed(k),roll);await tap(60,180);
   assert.equal(await page.locator('#gsc').textContent(),(i<10?i+1:0)+'점');
   assert.equal(await page.evaluate(()=>moleTest.audio.at(-1)),i<6?'hit':i<10?'bonus':i===10?'blast':'bad');
   await page.evaluate(()=>moleTest.close());
  }
  const timing=await page.evaluate(()=>{
   let ended=[],scores=[];const game=OjjudaMoleGame.create({setScore:v=>scores.push(v),end:v=>ended.push(v)});
   game.update(29.99);const before=ended.length;game.update(.02);game.update(1);game.onDown(60,180);return{before,ended,scores};
  });
  assert.deepEqual(timing,{before:0,ended:[0],scores:[]},'the round lasts 30 seconds and finishes once');
  await open();await page.locator('#gov [data-g="mole-grid"][data-size="3"]').click();
  await page.locator('#gov [data-g="start"]').click();await page.evaluate(()=>moleTest.freeze());
  await page.evaluate(()=>moleTest.seed(.9));await tap(60,180);
  assert.equal(await page.evaluate(()=>moleTest.current.running),true);
  await page.evaluate(()=>moleTest.seed(.85,.68));await tap(60,180);
  assert.equal(await page.evaluate(()=>moleTest.current.running),false);
  assert.match(await page.locator('#gscreen').innerText(),/함정 두 번! 게임오버/);
  assert.deepEqual(await page.evaluate(()=>pulses.at(-1)),[65,38,100]);
  assert.equal(await page.locator('.mole-burst').count(),1,'terminal bomb still animates over its hole');
  assert.equal(await page.locator('.mole-burst').evaluate(e=>getComputedStyle(e).pointerEvents),'none');
  await page.locator('.mole-burst').waitFor({state:'detached'});
  await page.evaluate(()=>moleTest.close());
  // Two fully emerged poses at the same hole must differ only if motion is enabled.
  for(const motion of ['no-preference','reduce']){
   await page.emulateMedia({reducedMotion:motion});
   await open(true);
   const differs=await page.evaluate(async()=>{
    const img=new Image();img.src='/games/mole/garden-lookaround.webp?v=20261129-mole-motion1';await img.decode();
    moleTest.seed(.04,.27);const c=moleTest.current.ctx;
    const scale=c.canvas.width/360;
    const head=()=>c.getImageData(35*scale,145*scale,50*scale,40*scale).data;
    moleTest.draw(.37);const left=head();moleTest.draw(.45);const right=head();
    return left.some((v,i)=>Math.abs(v-right[i])>15);
   });
   assert.equal(differs,motion==='no-preference','look direction while fully above ground');
   await page.evaluate(()=>moleTest.close());
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  if(process.env.MOLE_PROOF){
   await open(true);
   await page.evaluate(()=>{
    const random=Math.random, rolls=[0,.04,.24,.84,.55,.2,0]; let n=0;
    Math.random=()=>rolls[n++%rolls.length];
    try{for(const dt of [10.01,.49])moleTest.current.game.update(dt);}
    finally{Math.random=random;}moleTest.draw();
   });
   await page.locator('#gcv').screenshot({path:process.env.MOLE_PROOF});
   await page.evaluate(()=>moleTest.close());
  }
  await context.close();
  // A failed art request still leaves the established game playable.
  const fallback=await browser.newContext({viewport:{width:390,height:844}});
  await fallback.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname==='/world.html')return r.fulfill({contentType:'text/html',body:world});return r.abort();});
  const f=await fallback.newPage();f.on('pageerror',e=>errors.push(e.message));await f.goto('https://fixture.test/world.html');await f.waitForFunction(()=>window.moleTest);await f.evaluate(()=>moleTest.open('mole'));
  await f.locator('#gov [data-g="start"]').click();assert.equal(await f.evaluate(()=>moleTest.current.running),true);await fallback.close();
  assert.deepEqual(errors,[]);
  console.log('PASS: ten scoring moles and six traps, progressive waves on all 3–6 grids, grid-first scores, responsive touches, sound, 30-second finish and offline fallback');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
