const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..');
let world=fs.readFileSync(path.join(root,'world.html'),'utf8')
 .replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g,'')
 .replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";','const screwGame={};');
world=world.replace('<script type="module">',()=>'<script>'+fs.readFileSync(path.join(root,'app/world/world-navigation.js'),'utf8')+'</script><script type="module">');
const boot=world.indexOf('j1(()=>H());gm(');assert.ok(boot>0);
world=world.slice(0,boot)+`window.billiardTest={picker:kind=>{D.online=false;g.blKind=kind;ct('<div id="bd-menu"></div>','당구');return fn()},open:(kind,mode='local',options={})=>ep(kind,mode,options),render:bo,close:mn,state:()=>k,angle:()=>Math.atan2(k.aim.dy,k.aim.dx)*180/Math.PI};D.isAdmin=false;g.tab='arcade';gm(()=>sr.tab({tab:'hub'}));H();`+world.slice(world.indexOf('</script>',boot));
const distance=(a,b)=>((b-a+540)%360)-180;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const fixtureRoute=route=>{const u=new URL(route.request().url());if(u.hostname!=='fixture.test')return route.abort();if(u.pathname==='/world.html')return route.fulfill({contentType:'text/html',body:world});const f=path.join(root,u.pathname);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.abort();return route.fulfill({path:f,...(f.endsWith('.mjs')?{contentType:'application/javascript'}:{})});};
  await context.route('**/*',fixtureRoute);
  await require('./billiards-lobby-ui.cjs')(context);
  await require('./billiards-online-ui.cjs')(browser,world,fixtureRoute);
  const page=await context.newPage(),errors=[];page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::ERR_FAILED'))errors.push(m.text().slice(0,260))});page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   if(window===window.top)return;
   window.contactPans=[];
   window.synthCount=0;window.tableSounds=[];
   const oscillator=AudioContext.prototype.createOscillator,source=AudioContext.prototype.createBufferSource;
   AudioContext.prototype.createOscillator=function(){window.synthCount++;return oscillator.call(this)};
   AudioContext.prototype.createBufferSource=function(){
    const src=source.call(this),start=src.start;
    src.start=function(...args){window.tableSounds.push([src.buffer.duration,src.loop]);return start.apply(this,args)};
    return src
   };
   const create=AudioContext.prototype.createStereoPanner;
   AudioContext.prototype.createStereoPanner=function(){
    const p=create.call(this),set=p.pan.setValueAtTime.bind(p.pan);
    p.pan.setValueAtTime=(v,t)=>{window.contactPans.push(v);return set(v,t)};
    return p
   }
  });
  await page.goto('https://fixture.test/world.html');await page.waitForFunction(()=>window.billiardTest);

  for(const reduced of [true,false]){
   if(!reduced){
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.reload();await page.waitForFunction(()=>window.billiardTest)
   }
   for(const kind of ['pool8','carom4','carom3']){
   await page.evaluate(k=>window.billiardTest.open(k),kind);
   const f=page.frameLocator('#gov iframe'),btn=f.locator('#power');
   await btn.waitFor({timeout:27000});await f.locator('#power:enabled').waitFor({timeout:27000});
   if(process.env.CLUB_SCREEN)await page.screenshot({path:kind+'.jpg'});
   const layout=await f.locator('body').evaluate(el=>{
    const d=el.ownerDocument,canvas=d.querySelector('canvas');
    return [!!(canvas.getContext('webgl2')||canvas.getContext('webgl')),d.querySelector('footer').getBoundingClientRect().top>d.querySelector('header').getBoundingClientRect().bottom];
   });assert.deepEqual(layout,[true,true]);
   await f.locator('#leave').click();
   await page.locator('[data-exit-stay]').click({timeout:3500});
   await f.locator('#power:enabled').waitFor({timeout:3000});
   await f.locator('#spin').click();await f.locator('#ok').click();
   await f.locator('#plus').click();
   const r=await btn.boundingBox();assert.ok(r.width>40);
   await page.mouse.move(r.x+20,r.y+20);await page.mouse.down();await page.mouse.move(r.x+20,r.y-90,{steps:3});await page.mouse.up();
   await page.waitForFunction(()=>window.billiardTest.state().st.shots>0,null,{timeout:12000});
   const values=await f.locator('body').evaluate(el=>el.ownerDocument.defaultView.contactPans);
   const [tones,clips]=await f.locator("body").evaluate(el=>{const w=el.ownerDocument.defaultView;return [w.synthCount,w.tableSounds]});
   assert.equal(tones,0);assert(clips.some(([d,loop])=>!loop&&d>.15&&d<.17));
   if(!reduced)assert(clips.some(([d,loop])=>loop&&d>1));
   assert(values.length>0&&values.every(x=>Number.isFinite(x)&&Math.abs(x)<=.9),kind+' impact pans '+JSON.stringify(values));
   if(reduced)assert.equal(values.length,1);
   else assert(values.length>=2,kind+' should render both strike and contact');
   console.log(kind,reduced?'reduced':'full','spatial sounds',values.length);
   if(reduced){
    const state=()=>page.evaluate(()=>JSON.stringify(window.billiardTest.state().st));
    const before=await state();
    await f.locator('#menu').click();
    await f.locator('#replay:enabled').click({timeout:3500});
    await f.locator('#stopReplay').click({timeout:3500});
    assert.equal(await state(),before,kind+' manual replay changed the completed shot');
    await f.locator('#menu').click();
    const checkMenu=()=>f.locator('#panel').evaluate(el=>{
     const parent=el.getBoundingClientRect();
     return ['#new','#resume','#menuClose'].every(k=>{
      const r=el.querySelector(k).getBoundingClientRect();
      return r.top>=parent.top&&r.bottom<=parent.bottom&&r.left>=parent.left&&r.right<=parent.right&&r.height>=44
     })&&el.scrollWidth<=el.clientWidth+1
    });
    assert(await checkMenu(),'match controls on the first menu screen');
    await f.locator('#menuClose').click();
    assert.equal(await state(),before);
    await f.locator('#menu').click();assert(await checkMenu());
    await f.locator('#shotShelf summary').click({timeout:3500});
    const row=f.locator('#savedShots li').first();
    await row.locator('button').first().click({timeout:3000});
    await f.locator('#savedGroup').selectOption('pinned');
    await row.locator('figcaption').filter({hasText:'수구 쿠션'}).waitFor({timeout:6000});
    assert.equal(await row.locator('canvas').evaluate(c=>c.width===540&&c.height===290),true);
    assert.equal(await state(),before);
    await row.getByText('재생',{exact:true}).click({timeout:3000});
    await f.locator('#stopReplay').click({timeout:3500});
    await row.getByText('다시 치기',{exact:true}).click({timeout:3000});
    await btn.evaluate(el=>el.click());
    await f.locator('#strength').fill('5');
    await f.locator('#precisionShoot').click();
    await f.locator('#backToMatch:enabled').click({timeout:6500});
    assert.equal(await state(),before);
    await f.locator('#savedGroup').selectOption('recent');
    assert.equal(await f.locator('#savedShots li').count(),1);
    await f.locator('#resume').click();
    console.log(kind,'pinned replay and review preserve the entire match')
   }
   await f.locator('#leave').click();await page.locator('[data-exit-leave]').click({timeout:3000});
   await page.locator('#gov').waitFor({state:'detached',timeout:3000});console.log(kind,'OK');
   }
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('https://fixture.test/games/billiards/club.html?rule=9');
  await page.locator('#power:enabled').waitFor({timeout:27000});
  assert.equal(await page.locator('#rule').textContent(),'9볼');
  // Spin adjustment must work with keyboard and touch at narrow sizes.
  for(const v of [{width:320,height:568},{width:568,height:320},{width:390,height:844}]){
   await page.setViewportSize(v);await page.locator('#spin').click();
   await page.locator('#spinLeft').focus();await page.keyboard.press('Enter');
   await page.locator('#spinUp').tap();
   assert.equal(await page.locator('#spinValue').textContent(),'왼쪽 10% · 위 10%');
   for(const id of ['spinLeft','spinUp','spinDown','spinRight','reset','ok']){
    const b=await page.locator('#'+id).boundingBox();assert(b.width>=44&&b.height>=44&&b.x>=0&&b.y>=0&&b.x+b.width<=v.width&&b.y+b.height<=v.height,JSON.stringify({v,id,b}));
   }
   await page.locator('#reset').click();assert.equal(await page.locator('#spinValue').textContent(),'좌우 중앙 · 상하 중앙');
   await page.locator('#ok').click();assert(await page.locator('#power').isEnabled());
  }
  console.log('spin keyboard/touch and compact dialog OK');
  // Both sides of the default landscape view reserve 104 CSS pixels.
  for(const v of [{width:568,height:320},{width:844,height:390},{width:1024,height:540}]){
   await page.setViewportSize(v);
   await page.locator('#power').click();
   await page.locator('#strength').fill('100');
   const r=await page.locator('#precision').evaluate(d=>{
    const b=d.getBoundingClientRect();
    return {edge:Math.min(b.right,innerWidth-b.left),dx:d.scrollWidth-d.clientWidth,dy:d.scrollHeight-d.clientHeight}
   });
   assert(r.edge<=104&&r.dx===0&&r.dy===0,JSON.stringify({v,r}));
   await page.locator('#strength').fill('30');
   await page.locator('#precisionCancel').click()
  }
  await page.setViewportSize({width:390,height:844});
  console.log('landscape MAX stays inside the control margin OK');
  // Tap opens an explicit accessible power selector, cancel never shoots,
  // while the original pull-and-release controls are exercised below.
  // A secondary mouse button must never charge or open a shot.
  const powerButton=page.locator('#power');
  await powerButton.click({button:'right'});
  assert.equal(await page.locator('#precision').evaluate(e=>e.open),false);
  const powerRect=await powerButton.boundingBox(),initialCharge=await powerButton.locator('i').evaluate(e=>e.style.transform);
  await page.mouse.move(powerRect.x+20,powerRect.y+20);await page.mouse.down({button:'right'});
  await page.mouse.move(powerRect.x+20,powerRect.y-85,{steps:3});
  assert.equal(await powerButton.locator('i').evaluate(e=>e.style.transform),initialCharge);
  await page.mouse.up({button:'right'});
  assert.equal(await page.locator('#precision').evaluate(e=>e.open),false);
  assert(await powerButton.isEnabled());
  console.log('secondary pointer does not charge or shoot OK');
  await page.locator('#power').click();
  await page.locator('#precision[open]').waitFor();
  await page.locator('#strength').fill('17');
  assert.equal(await page.locator('#strengthValue').textContent(),'17%');
  await page.locator('#precisionCancel').click();
  await page.locator('#precision').waitFor({state:'hidden'});
  assert(await page.locator('#power').isEnabled());
  await page.locator('#power').focus();
  await page.keyboard.press('Enter');
  await page.locator('#precision[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#precision').waitFor({state:'hidden'});
  assert(await page.locator('#power').isEnabled());

  await page.locator('#menu').click();await page.selectOption('#level','-1');await page.locator('#new').click();
  await page.setViewportSize({width:360,height:636});
  await page.waitForTimeout(360);
  if(process.env.CLUB_SCREEN)await page.screenshot({path:'short.jpg'});
  const cdp=await context.newCDPSession(page);
  const original=await page.locator('canvas').evaluate(c=>({width:c.width,height:c.height}));
  for(const factor of [2,4,6]){
   await page.locator('#zoom').click();
   await page.waitForFunction(f=>document.querySelector('#zoom').textContent==='확대 '+f+'×',factor);
   const closeup=await page.locator('canvas').evaluate(c=>({width:c.width,height:c.height}));
   assert(closeup.width===1080&&closeup.height===1908,JSON.stringify(closeup));assert(closeup.width>original.width&&closeup.height>original.height);
   assert(closeup.width*closeup.height<=3500000);
   if(process.env.CLUB_SCREEN)await page.screenshot({path:'zoom24-after-'+factor+'.png'});
  }
  async function checkAimedBall(){
   const r=await page.evaluate(()=>{
    const side=innerWidth>innerHeight&&innerHeight<=540;
    const y=side?innerHeight/2:(document.querySelector('header').getBoundingClientRect().bottom+document.querySelector('footer').getBoundingClientRect().top)/2;
    return {x:innerWidth/2-24,y:y-24,width:48,height:48}
   });
   const shot=await page.screenshot({clip:r});
   const yellow=await page.evaluate(async encoded=>{
    const img=new Image();img.src='data:image/png;base64,'+encoded;await img.decode();
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const g=c.getContext('2d');g.drawImage(img,0,0);
    const a=g.getImageData(0,0,c.width,c.height).data;let hits=0;
    for(let i=0;i<a.length;i+=4)if(a[i]>140&&a[i+1]>65&&a[i+2]<105&&a[i]>a[i+1]*1.1)hits++;
    return hits/(a.length/4)
   },shot.toString('base64'));
   assert(yellow>.045,'zoomed aim ball lost on rotation: '+yellow);
  }
  await checkAimedBall();
  await page.setViewportSize({width:636,height:360});await page.waitForTimeout(180);
  await checkAimedBall();
  if(process.env.CLUB_SCREEN)await page.screenshot({path:'zoom24-rotated-fixed.png'});
  await page.setViewportSize({width:360,height:636});await page.waitForTimeout(180);
  await checkAimedBall();
  await page.locator('#cam').click();
  assert.equal(await page.locator('#viewMode').isVisible(),true);
  assert.equal(await page.locator('#viewMode').textContent(),'이동');
  await page.mouse.move(180,290);await page.mouse.down();await page.mouse.move(220,330,{steps:3});await page.mouse.up();
  await page.locator('#viewMode').click();assert.equal(await page.locator('#viewMode').textContent(),'회전');
  await page.locator('#homeView').click();await page.locator('#doneView').click();
  await page.waitForFunction(()=>document.querySelector('#zoom').textContent==='확대 1×');
  // Reset with the same button and check resize, then continue to shot replay.
  for(let i=0;i<4;i++){await page.locator('#zoom').click();await page.waitForTimeout(50)}
  await page.waitForFunction(()=>document.querySelector('#zoom').textContent==='확대 1×');
  console.log('zoom 2/4/6× and higher DPI, pan, rotate and reset OK');
  for(const v of [{width:320,height:568},{width:568,height:320},{width:768,height:1024},{width:360,height:636}]){
   await page.setViewportSize(v);await page.locator('#cam').click();
   for(const name of ['homeView','cueView','doneView','zoom']){
    const button=await page.locator('#'+name).boundingBox();
    assert(button.width>=40&&button.height>=40&&button.x>=0&&button.x+button.width<=v.width&&button.y>=0&&button.y+button.height<=v.height,JSON.stringify({v,button}));
   }
   await page.locator('#doneView').click()
  }
  const pinch=touchPoints=>cdp.send('Input.dispatchTouchEvent',{type:touchPoints.length===0?'touchEnd':touchPoints.length===1?'touchStart':'touchMove',touchPoints});
  await pinch([{x:124,y:280,id:1}]);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:124,y:280,id:1},{x:220,y:280,id:2}]});
  await pinch([{x:80,y:250,id:1},{x:280,y:250,id:2}]);
  await pinch([]);
  await page.waitForFunction(()=>document.querySelector('#zoom').textContent==='확대 2.1×');
  // Keep the touch interval independent of software GPU rendering time on CI.
  const tapTime=Date.now()/1000;
  for(const offset of [0,.14]){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',timestamp:tapTime+offset,touchPoints:[{x:180,y:240,id:1}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',timestamp:tapTime+offset+.04,touchPoints:[]});
  }
  await page.waitForFunction(()=>document.querySelector('#zoom').textContent==='확대 1×');
  // Only completed taps count. Dragging back to the start or cancelling
  // must not turn a quick follow-up aim into a zoom.
  const touchStep=(type,timestamp,x=170)=>cdp.send('Input.dispatchTouchEvent',{
   type,timestamp,touchPoints:type==='touchCancel'||type==='touchEnd'?[]:[{x,y:265,id:1}]
  });
  for(const gesture of ['drag','return','cancel']){
   const start=Date.now()/1000;
   await touchStep('touchStart',start);
   if(gesture!=='cancel')await touchStep('touchMove',start+.04,112);
   if(gesture==='return')await touchStep('touchMove',start+.08);
   await touchStep(gesture==='cancel'?'touchCancel':'touchEnd',start+.10);
   await touchStep('touchStart',start+.16,173);
   await touchStep('touchEnd',start+.19);
   await page.waitForTimeout(360);
   assert.equal(await page.locator('#zoom').textContent(),'확대 1×',gesture+' must not trigger double tap')
  }
  console.log('quick re-aim after drag, return and cancel stays at 1x');
  await page.locator('#cam').click();
  await pinch([{x:120,y:245,id:1}]);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:205,y:170,id:1}]});
  await pinch([]);await page.waitForTimeout(220);
  assert.match(await page.locator('#msg').textContent(),/높이 33°/);
  await page.locator('#homeView').click();await page.locator('#doneView').click();
  await page.setViewportSize({width:844,height:390});
  await page.locator('#cam').click();
  await page.locator('#cueView').click();
  await page.waitForTimeout(580);
  assert.equal(await page.locator('#msg').textContent(),'샷 시점');
  if(process.env.CLUB_SCREEN)await page.screenshot({path:'cue26.jpg'});
  await page.mouse.move(320,220);await page.mouse.down();await page.mouse.move(458,294,{steps:7});await page.mouse.up();
  await page.waitForTimeout(350);
  assert.match(await page.locator('#msg').textContent(),/높이 74°/);
  const size=await page.locator('#doneView').boundingBox();assert(size.height>=40);
  if(process.env.CLUB_SCREEN)await page.screenshot({path:'orbit22.jpg'});
  await page.locator('#overView').click();await page.locator('#msg').filter({hasText:'높이 90°'}).waitFor({timeout:2500});
  assert.match(await page.locator('#msg').textContent(),/높이 90°/);
  await page.locator('#homeView').click();await page.locator('#doneView').click();await page.waitForTimeout(340);
  assert.equal(await page.locator('#power').isVisible(),true);
  if(process.env.CLUB_SCREEN)await page.screenshot({path:'nine.jpg'});
  await page.locator('#cam').click();await page.locator('#cueView').click();await page.locator('#doneView').click();
  await page.getByText('좌우로 끌어 조준',{exact:true}).waitFor({timeout:2000});
  await page.waitForFunction(()=>document.querySelector('#view').getAttribute('aria-label')==='큐 뒤 샷 시점');
  await page.setViewportSize({width:360,height:636});await page.waitForTimeout(220);
  if(process.env.CLUB_SCREEN)await page.screenshot({path:'eye26portrait.jpg'});
  // Aim by dragging; no unintended charge or shot.
  for(const dx of [30,-30]){await page.mouse.move(180,300);await page.mouse.down();await page.mouse.move(180+dx,300,{steps:5});await page.mouse.up()}
  assert(await page.locator('#power').isEnabled());
  await page.setViewportSize({width:844,height:390});await page.waitForTimeout(200);
  const r=await page.locator('#power').boundingBox();
  await page.mouse.move(r.x+20,r.y+20);await page.mouse.down();await page.mouse.move(r.x+20,r.y-95,{steps:4});await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('#view').getAttribute('aria-label')==='3D 당구대');
  console.log(await page.locator('#msg').textContent(),errors);await page.waitForFunction(()=>!document.querySelector('#replay').disabled,null,{timeout:18000});
  await page.locator('#menu').click();
  const currentLevel=await page.locator('#level').inputValue();
  for(const level of ['adaptive',currentLevel]){
   await page.locator('#level').selectOption(level);
   if(level==='adaptive')assert(await page.locator('#matchup').isVisible());
   for(const [width,height] of [[520,300],[568,320],[640,360],[667,375],[390,844],[844,390]]){
    await page.setViewportSize({width,height});
    const menu=await page.locator('#panel').evaluate(panel=>{
     const r=panel.getBoundingClientRect();
     const clipped=['menuClose','resume','new','replay'].filter(id=>{
      const el=document.getElementById(id),b=el.getBoundingClientRect();
      return b.height<44||b.left<r.left||b.top<r.top||b.right>r.right||b.bottom>r.bottom||
       !el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
     });
     return {clipped,overflow:panel.scrollWidth-panel.clientWidth,top:panel.scrollTop}
    });
    assert.deepEqual(menu,{clipped:[],overflow:0,top:0},JSON.stringify({width,height,level,menu}))
   }
  }
  await page.locator('#replay').click();
  await page.getByText('슬로 모션').waitFor({timeout:3000});await page.locator('#cam').click();
  await page.locator('#cueView').click();await page.waitForTimeout(420);
  await page.locator('#doneView').click();await page.getByText('슬로 모션').waitFor({timeout:2000});
  await page.locator('#menu').click();await page.locator('#replay').click();
  await page.locator('#power:enabled').waitFor({timeout:2000});
  assert.deepEqual(errors,[]);console.log('9-ball shot eye and replay OK');
  // Measure actual Web Audio panner values on standalone mission impacts.
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.addInitScript(()=>{
   window.panValues=[];
   const original=AudioContext.prototype.createStereoPanner;
   AudioContext.prototype.createStereoPanner=function(){
    const node=original.call(this),set=node.pan.setValueAtTime.bind(node.pan);
    node.pan.setValueAtTime=(v,t)=>{window.panValues.push(v);return set(v,t)};
    return node
   }
  });
  await page.goto('https://fixture.test/games/billiards/club.html?mission=1');
  await page.setViewportSize({width:390,height:844});await page.locator('#power:enabled').waitFor({timeout:27000});
  await page.getByRole('button',{name:'연출 건너뛰기'}).waitFor({state:'hidden',timeout:5000});
  assert(await page.locator('#visitorArt').evaluate(img=>img.naturalWidth>0));
  assert.equal(await page.locator('#rule').textContent(),'샷 미션');
  assert.match(await page.locator('#left').textContent(),/1\/10/);
  const m=await page.locator('#power').boundingBox();
  await page.mouse.move(m.x+20,m.y+20);await page.mouse.down();await page.mouse.move(m.x+20,m.y+20-39,{steps:5});
  const fill=await page.locator('#power i').evaluate(bar=>{
   const style=getComputedStyle(bar);
   return {opacity:style.opacity,paint:style.backgroundImage,width:bar.getBoundingClientRect().width/bar.offsetWidth}
  });
  assert.equal(fill.opacity,'1');
  assert.match(fill.paint,/linear-gradient/);
  assert(Math.abs(fill.width-.25)<.01);
  await page.mouse.up();
  await page.getByRole('heading',{name:'미션 성공!'}).waitFor({timeout:7500});
  await page.waitForFunction(()=>document.querySelector('#right').textContent.includes('성공 1'));
  const stats=await page.locator('#perfText').textContent();
  assert.match(stats,/입력 처리 시작/);console.log('Emulated Chromium only',stats);
  const pans=await page.evaluate(()=>window.panValues);
  assert(pans.length>=3,JSON.stringify(pans));
  assert(pans.every(p=>Number.isFinite(p)&&Math.abs(p)<=.9));
  assert(pans.some(p=>p>.2),JSON.stringify(pans));
  console.log('standalone positional impact audio OK',pans);
  await page.locator('#flair').click();assert.equal(await page.locator('#flair').getAttribute('aria-pressed'),'false');
  await page.locator('#flair').click();await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#flair:disabled').waitFor({timeout:3000});
  if(process.env.CLUB_SCREEN)await page.screenshot({path:'mission26.jpg'});
  const moments=await page.locator('#moment option').allTextContents();
  assert.match(moments[1],/흰 공 → 1번 공/);
  assert.match(moments[2],/포켓/);
  await page.selectOption('#moment',{index:1});
  await page.locator('#pauseReplay').filter({hasText:'재생'}).waitFor({timeout:3000});
  await page.waitForFunction(()=>Number(document.querySelector('#seek').value)>0);
  assert.match(await page.locator('#msg').textContent(),/흰 공 → 1번 공/);
  const stopped=await page.locator('#seek').inputValue();
  await page.waitForTimeout(350);
  assert.equal(await page.locator('#seek').inputValue(),stopped);
  await page.locator('#stopReplay').click();
  await page.locator('#menu').click();
  assert.match(await page.locator('#right').textContent(),/성공 1/);
  console.log('Replay jump to impact stays paused without rescoring');
  assert(await page.locator('#new').evaluate(b=>b.classList.contains('gold')));
  await page.locator('#replay').click();await page.getByText('슬로 모션',{exact:true}).waitFor({timeout:2000});await page.locator('#menu').click();await page.locator('#replay').click();await page.locator('#menu').click();
  await page.locator('#new').click();await page.waitForFunction(()=>document.querySelector('#left').textContent.includes('2/10'));
  assert.deepEqual(errors,[]);console.log('one-shot mission success and next challenge OK');
  await page.locator('#menu').click();await page.locator('#sound').click();await page.locator('#resume').click();
  const audioCount=await page.evaluate(()=>window.panValues.length);
  const muted=await page.locator('#power').boundingBox();
  await page.mouse.move(muted.x+20,muted.y+20);await page.mouse.down();await page.mouse.move(muted.x+20,muted.y-30,{steps:5});await page.mouse.up();
  await page.getByRole('heading',{name:'미션 성공!'}).waitFor({timeout:12000});
  assert.equal(await page.evaluate(()=>window.panValues.length),audioCount);
  assert.equal(await page.locator('#practice option:enabled').count(),3);
  assert.match(await page.locator('#badgeSummary').textContent(),/한 번에 성공 2\/10/);
  await page.locator('#badgeSummary').click();
  assert.equal(await page.locator('#badges span').count(),4);
  assert.match(await page.locator('#badges span').first().textContent(),/기본기 2\/4/);
  await page.locator('#badgeSummary').click();
  console.log('Personal mission achievements OK');
  assert.match(await page.locator('#practice option').first().textContent(),/최고 1회/);
  console.log('standalone mute and unlocked stages OK');
  // Deliberately under-hit the next stage so retry coverage never depends on a missed pot.
  await page.locator('#new').click();
  await page.locator('#power:enabled').click();
  await page.locator('#strength').fill('5');
  await page.locator('#precisionShoot').click();
  await page.locator('#trail:visible').waitFor({timeout:12000});
  const record=await page.evaluate(()=>localStorage.getItem('ojjuda.billiards.mission.v1.best'));
  await page.locator('#demo').click();
  await page.locator('#msg').filter({hasText:'시범'}).waitFor({timeout:4000});
  await page.locator('#pauseReplay').click();
  await page.locator('#stopReplay').click();
  await page.locator('#demo:visible').waitFor({timeout:3500});
  assert.equal(await page.evaluate(()=>localStorage.getItem('ojjuda.billiards.mission.v1.best')),record);
  console.log('practice demo pause and exit leave records unchanged');
  await page.locator('#new').click();
  await page.locator('#power:enabled').waitFor();
  await page.locator('#menu').click();
  assert.equal(await page.locator('#trail').getAttribute('aria-pressed'),'true');
  await page.selectOption('#venue','lake');
  await page.locator('#lightView').click();
  assert.equal(await page.locator('#view').getAttribute('aria-label'),'2D 당구대');
  await page.locator('#resume').click();
  await page.locator('#power:enabled').waitFor();
  // Test re-entry independently. The in-progress retry path belongs to the original tab.
  const fresh=await context.newPage();
  fresh.on('pageerror',e=>errors.push(e.message));
  await fresh.addInitScript(()=>{
   window.webglRequests=0;
   const get=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(type,...args){
    if(type.startsWith('webgl'))window.webglRequests++;
    return get.call(this,type,...args)
   }
  });
  await fresh.goto(page.url());
  await fresh.locator('#power:enabled').waitFor();
  assert.equal(await fresh.locator('#view').getAttribute('aria-label'),'2D 당구대');
  assert.equal(await fresh.evaluate(()=>window.webglRequests),0);
  assert.equal(await fresh.evaluate(()=>localStorage.getItem('ojjuda.billiards.mission.v1.best')),record);
  await fresh.locator('#menu').click();
  const tour=fresh.locator('#hallTour');
  await fresh.locator('#browseHalls').click();
  await tour.locator('[data-apply]:enabled').waitFor();
  await fresh.keyboard.press('End');
  await tour.locator('[data-apply]:enabled').waitFor();
  assert.equal(await tour.locator('[data-place]').textContent(),'전통 한옥');
  assert.equal(await fresh.evaluate(()=>localStorage.getItem('ojjuda.billiards.venue')),'lake');
  await fresh.keyboard.press('Escape');
  await tour.locator('canvas').waitFor({state:'detached'});
  assert.equal(await fresh.locator('#venue').inputValue(),'lake');
  await fresh.locator('#browseHalls').click();
  await tour.locator('[data-next]').click();
  await tour.locator('[data-apply]').click();
  await tour.locator('canvas').waitFor({state:'detached'});
  assert.equal(await fresh.locator('#venue').inputValue(),'grand');
  assert.equal(await fresh.evaluate(()=>localStorage.getItem('ojjuda.billiards.venue')),'grand');
  assert.equal(await fresh.evaluate(()=>window.webglRequests),0);
  assert.equal(await fresh.evaluate(()=>localStorage.getItem('ojjuda.billiards.mission.v1.best')),record);
  await fresh.selectOption('#venue','lake');
  console.log('preview is isolated until Apply and stays on the low-power path');
  await fresh.locator('#lightView').click();
  assert.match(await fresh.locator('#view').getAttribute('aria-label'),/3D 당구대|큐 뒤 샷 시점/);
  assert.equal(await fresh.locator('#venue').inputValue(),'lake');
  assert.ok(await fresh.evaluate(()=>window.webglRequests)>0);
  assert.equal(await fresh.evaluate(()=>localStorage.getItem('ojjuda.billiards.light')),'0');
  console.log('light view skips WebGL on re-entry, restores 3D, venue and mission');
  await fresh.close();
  await page.bringToFront();
  await page.locator('#menu').click();
  await page.locator('#lightView').click();
  assert.match(await page.locator('#view').getAttribute('aria-label'),/3D 당구대|큐 뒤 샷 시점/);
  assert.equal(await page.locator('#venue').inputValue(),'lake');
  console.log('live graphics switch preserves venue and mission');
  await page.locator('#resume').click();
  await page.locator('#power:enabled').waitFor();
  assert.match(await page.title(),/호숫가/);
  await page.locator('#menu').click();
  assert.equal(await page.locator('#trail').getAttribute('aria-pressed'),'true');
  await page.locator('#trail').click();
  assert.equal(await page.locator('#trail').getAttribute('aria-pressed'),'false');
  await page.locator('#resume').click();
  assert.deepEqual(errors,[]);console.log('mission retry and trajectory toggle OK');
  await page.goto('https://fixture.test/games/billiards/club.html?rule=9');
  await page.locator('#power:enabled').waitFor({timeout:27000});
  await page.locator('#power').click();
  assert.equal(await page.locator('#venue').inputValue(),'lake');
  await page.locator('#strength').fill('5');
  assert.match(await page.locator('#strengthHint').textContent(),/닿기 어려워요/);
  assert.equal(await page.locator('#strength').getAttribute('aria-valuetext'),'5%');
  await page.locator('#strength').fill('95');
  assert.doesNotMatch(await page.locator('#strengthHint').textContent(),/닿기 어려워요/);
  await page.locator('#strength').fill('5');
  await page.locator('#precisionShoot').click();
  await page.locator('#precision').waitFor({state:'hidden'});
  await page.locator('#power:disabled').waitFor({timeout:2000});
  assert.deepEqual(errors,[]);console.log('precision shot confirmed OK');

  // A separate page intentionally lacks WebGL. Keep the earlier WebGL assertions intact.
  const flat=await context.newPage();
  flat.on('pageerror',e=>errors.push(e.message));
  await flat.addInitScript(()=>{
   const original=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(type,...args){
    if(this.id==='view'&&type.includes('webgl')&&!window.restoreWebGL){
     if(window.failure==='throw')throw new DOMException('driver unavailable','InvalidStateError');
     if(window.failure==='lost')return {isContextLost:()=>true};
     this.dispatchEvent(new WebGLContextEvent('webglcontextcreationerror',{statusMessage:'Web page caused context loss and was blocked'}));
     return null
    }
    return original.call(this,type,...args)
   }
  });
  await flat.goto('https://fixture.test/games/billiards/club.html?rule=9');
  await flat.locator('#power:enabled').waitFor({timeout:27000});
  assert.equal(await flat.locator('#view').getAttribute('aria-label'),'2D 당구대');
  await flat.locator('#menu').click();
  const retry3D=flat.locator('#lightView');
  assert.match(await retry3D.textContent(),/3D 다시 시도/);
  const notice=flat.locator('#viewNote');
  assert.match(await notice.textContent(),/브라우저가 3D 실행을 제한/);
  for(const failure of ['throw','lost']){
   await flat.evaluate(v=>window.failure=v,failure);
   await retry3D.click();
   assert.match(await notice.textContent(),/2D로 계속/);
   assert.doesNotMatch(await notice.textContent(),/브라우저가/);
   assert.equal(await flat.locator('#view').getAttribute('aria-label'),'2D 당구대')
  }
  await retry3D.click();
  assert.match(await retry3D.textContent(),/사용 불가/);
  assert.equal(await flat.locator('#view').getAttribute('aria-label'),'2D 당구대');
  assert.equal(await flat.locator('#sound').textContent(),'소리 꺼짐');
  await flat.selectOption('#level','-1');
  await flat.locator('#new').click();
  for(const v of [{width:320,height:568},{width:568,height:320}]){
   await flat.setViewportSize(v);
   await flat.waitForFunction(()=>document.querySelector('#zoom').textContent.includes('1×'));
   await flat.locator('#zoom').click();
   await flat.waitForFunction(()=>document.querySelector('#zoom').textContent.includes('2×'));
   await flat.locator('#view').click({position:{x:v.width/2,y:v.height/2-50}});
  }
  await flat.locator('#power').click();
  await flat.locator('#strength').fill('5');
  await flat.locator('#precisionShoot').click();
  await flat.locator('#power:disabled').waitFor({timeout:2000});
  await flat.waitForFunction(()=>!document.querySelector('#replay').disabled,null,{timeout:15000});
  assert.deepEqual(errors,[]);console.log('WebGL-disabled fallback aim, zoom and shot OK');
  // Try an earlier local miss against the adaptive opponent without changing their record.
  await flat.setViewportSize({width:320,height:568});
  await flat.locator('#menu').click();
  await flat.selectOption('#level','adaptive');
  await flat.locator('#new').click();
  await flat.locator('#power:enabled').waitFor();
  await flat.locator('#menu').click();
  const rival=()=>flat.locator('#new').textContent();
  const rivalRecord=()=>flat.evaluate(()=>localStorage.getItem('ojjuda.billiards.matchup.v1.9'));
  const opponent=await rival(),priorRecord=await rivalRecord();
  assert.match(opponent,/대결/);
  await flat.locator('#shotShelf summary').click();
  await flat.selectOption('#savedGroup','recent');
  await flat.locator('#savedShots li').first().getByText('다시 치기',{exact:true}).click({timeout:3500});
  await flat.locator('#power').click();
  await flat.locator('#strength').fill('5');
  await flat.locator('#precisionShoot').click();
  await flat.locator('#backToMatch:enabled').waitFor({timeout:6500});
  assert.equal(await flat.locator('#matchup').isVisible(),false);
  await flat.locator('#backToMatch').click();
  assert.equal(await rival(),opponent);
  assert.equal(await rivalRecord(),priorRecord);
  assert.equal(await flat.locator('#matchup').isVisible(),true);
  console.log('saved shot retry preserves adaptive opponent and record');
  // Compare the rolling bed with a fresh draw, without changing the live match.
  await flat.evaluate(async()=>{
   const {overhead}=await import('/games/billiards/scene.mjs');
   const canvas=document.createElement('canvas');
   // Set the readback mode before the first draw. Switching raster paths
   // during repeated getImageData calls can change antialiasing mid-pair.
   canvas.getContext('2d',{willReadFrequently:true});
   const table=overhead(canvas,false);
   const state={balls:[{n:3,x:0,z:7}],missionPocket:[-25,-50]};
   const ctx=canvas.getContext('2d'),rect=ctx.roundRect.bind(ctx);
   let beds=0;
   ctx.roundRect=(...args)=>{beds++;return rect(...args)};
   // Compare the bare table as well as the final composite. Read both
   // paths at the same boundary before the first ball shadow is drawn.
   const gradient=ctx.createRadialGradient.bind(ctx);
   const pixels=()=>ctx.getImageData(0,0,canvas.width,canvas.height).data;
   let surface;
   ctx.createRadialGradient=(...args)=>{
    if(args[5]===2.2&&!surface)surface=pixels();
    return gradient(...args)
   };
   function frame(rolling){
    surface=null;
    table.draw({...state,rollFrames:rolling?[]:null},0,0,false,true,null);
    if(!surface)throw Error('missing 2D table before shadow');
    return [surface,pixels()]
   }
   function compare(label){
    const plain=frame(false),first=frame(true),count=beds;
    // A canvas copy may round a blended 8-bit channel by one step.
    for(const pair of [first,frame(true)]){
     for(const [layer,actual] of pair.entries()){
      const expected=plain[layer];
      for(let i=0;i<expected.length;i++){
       if(Math.abs(expected[i]-actual[i])>1)throw Error('2D bed mismatch '+label+' layer '+layer+' byte '+i+' '+expected[i]+' vs '+actual[i])
      }
     }
    }
    if(count!==beds)throw Error('2D bed redrawn '+label)
   }
   compare('pocket');
   state.balls[0].x=6;compare('moving ball');
   state.missionPocket=[25,50];compare('new target');
   state.missionZone=[0,0,5];compare('zone');
   table.venue('grand');compare('venue');
   table.zoom(1.5,160,284,0,0);compare('zoom');
   table.orbit(32);compare('rotation');
   state.arrivalProgress=.65;
   const count=beds;
   frame(true);frame(true);
   if(beds!==count+2)throw Error('moving camera reused a fixed bed')
  });
  console.log('2D rolling bed matches direct pixels and follows camera and targets');
  const savedView=await flat.locator('#venue').inputValue();
  const priorState=await flat.evaluate(()=>JSON.stringify(localStorage));
  await flat.evaluate(()=>window.restoreWebGL=true);
  await retry3D.click();
  assert.match(await flat.locator('#view').getAttribute('aria-label'),/3D 당구대|큐 뒤 샷 시점/);
  assert.equal(await notice.isVisible(),false);
  assert.equal(await notice.textContent(),'');
  assert.equal(await flat.locator('#venue').inputValue(),savedView);
  assert.equal(await flat.evaluate(()=>JSON.stringify(localStorage)),priorState);
  await flat.locator('#resume').click();
  await flat.locator('#power:enabled').waitFor({timeout:7000});
  await flat.locator('#view').click({position:{x:142,y:201}});
  assert.deepEqual(errors,[]);
  console.log('transient WebGL failure recovers in place with venue, records and aiming intact');
  // Lose only the fixture canvas. A user must still be able to play
  // while the renderer is offline and choose when to resume 3D.
  const viewLabel=()=>flat.locator('#view').getAttribute('aria-label');
  await flat.evaluate(()=>{
   const canvas=document.getElementById('view');
   window.loss=(canvas.getContext('webgl2')||canvas.getContext('webgl')).getExtension('WEBGL_lose_context');
   window.loss.loseContext()
  });
  await flat.waitForFunction(()=>document.getElementById('lightView').disabled,null,{timeout:5000});
  assert.equal(await viewLabel(),'2D 당구대');
  assert.match(await notice.textContent(),/경기는 계속/);
  await flat.setViewportSize({width:568,height:320});
  await flat.locator('#zoom').click();
  await flat.waitForFunction(()=>document.getElementById('zoom').textContent.includes('2×'));
  await flat.evaluate(()=>window.loss.restoreContext());
  await flat.waitForFunction(()=>!document.getElementById('lightView').disabled,null,{timeout:6000});
  assert.equal(await viewLabel(),'2D 당구대');
  assert.match(await notice.textContent(),/복구됐어요/);
  assert.equal(await flat.evaluate(()=>JSON.stringify(localStorage)),priorState);
  await flat.locator('#menu').click();
  await retry3D.click();
  assert.match(await viewLabel(),/3D 당구대|큐 뒤 샷 시점/);
  assert.equal(await notice.isVisible(),false);
  assert.equal(await notice.textContent(),'');
  assert.equal(await flat.locator('#venue').inputValue(),savedView);
  await flat.locator('#resume').click();
  await flat.locator('#power:enabled').waitFor({timeout:7000});
  assert.deepEqual(errors,[]);
  console.log('lost WebGL switches to 2D, keeps zoom, and restores 3D on request');
  // Test the film preference in a separate tab, including keyboard skip,
  // a repeated visit without a movie request and the existing explicit on/off values.
  const entry=await context.newPage();
  entry.on('pageerror',e=>errors.push(e.message));
  await entry.emulateMedia({reducedMotion:'no-preference'});
  const entryURL='https://fixture.test/games/billiards/club.html?rule=9&level=-1';
  const film=entry.getByRole('button',{name:'연출 건너뛰기'});
  let downloads=0;
  entry.on('request',req=>{if(req.url().includes('/entrance.mp4'))downloads++});
  await entry.goto('https://fixture.test/world.html');
  await entry.evaluate(()=>{
   localStorage.removeItem('ojjuda.billiards.opening');
   localStorage.setItem('ojjuda.billiards.light','1');
   localStorage.setItem('ojjuda.billiards.arcade','1')
  });
  if(await entry.evaluate(()=>!!document.createElement('video').canPlayType('video/mp4'))){
   await entry.goto(entryURL,{waitUntil:'domcontentloaded'});
   await film.waitFor({timeout:8000});await entry.keyboard.press('Enter');
   await entry.locator('#power:enabled').waitFor();
   assert.equal(await entry.evaluate(()=>sessionStorage.getItem('ojjuda.billiards.introSeen')),'1');
   const before=downloads;
   await entry.reload();await entry.locator('#power:enabled').waitFor();
   assert.equal(await film.count(),0);assert.equal(downloads,before);
   await entry.evaluate(()=>localStorage.setItem('ojjuda.billiards.opening','1'));
   await entry.reload({waitUntil:'domcontentloaded'});await film.click({timeout:8000});
   await entry.locator('#power:enabled').waitFor();
   await entry.evaluate(()=>localStorage.setItem('ojjuda.billiards.opening','0'));
   await entry.reload();await entry.locator('#power:enabled').waitFor();
   assert.equal(await film.count(),0);
   console.log('opening once, keyboard skip, repeat, manual skip and opt-out OK')
  }
  await entry.close();assert.deepEqual(errors,[]);
  // Exercise the subpixel guide on the opening layout of the jump lesson.
  const guide=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,reducedMotion:'reduce'});
  await guide.route('**/*',route=>{
   if(new URL(route.request().url()).pathname==='/games/billiards/render-budget.mjs'){
    const source=fs.readFileSync(path.join(root,'games/billiards/render-budget.mjs'),'utf8');
    return route.fulfill({contentType:'application/javascript',body:source+'\nsoftwareRasterizer=()=>true;'})
   }
   return fixtureRoute(route)
  });
  guide.on('pageerror',e=>errors.push(e.message));
  await guide.addInitScript(()=>{localStorage.setItem('ojjuda.billiards.opening','0');localStorage.setItem('ojjuda.billiards.muted','1')});
  await guide.goto('https://fixture.test/games/billiards/club.html?mission=1&course=air');
  await guide.locator('#power:enabled').waitFor();
  for(const turns of [0,3,11,22,66]){
   await guide.evaluate(async n=>{
    for(let i=0;i<n;i++)window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
   },turns);
   const pixels=await guide.screenshot({clip:{x:109,y:341,width:36,height:40}});
   const columns=await guide.evaluate(async data=>{
    const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
    const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
    const g=c.getContext('2d');g.drawImage(image,0,0);
    const a=g.getImageData(0,0,c.width,c.height).data;
    let visible=0;
    for(let x=0;x<c.width;x++)for(let y=0;y<c.height;y++){
     const i=4*(x+y*c.width);
     if(a[i]>88&&a[i+2]>120){visible++;break}
    }
    return visible
   },pixels.toString('base64'));
   assert(columns>=35,'aim guide discontinuity: '+columns+'/36 columns after '+turns+' steps')
  }
  await guide.close();assert.deepEqual(errors,[]);
  console.log('low-density jump lesson aim line stays continuous at five angles');
  const friendPage=await context.newPage();
  friendPage.on('pageerror',e=>errors.push(e.message));
  await friendPage.setViewportSize({width:320,height:568});
  await friendPage.addInitScript(()=>{
   window.links=[];window.copies=[];
   Object.defineProperty(navigator,'share',{value:async data=>{
    if(window.cancelShare)throw new DOMException('cancel','AbortError');
    window.links.push(data.url)
   }});
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copies.push(text)}});
   localStorage.setItem('ojjuda.billiards.light','1')
  });
  const baseURL='https://fixture.test/games/billiards/club.html?mission=1';
  await friendPage.goto(baseURL);
  const ctl=id=>friendPage.locator('#'+id);
  const results=()=>friendPage.evaluate(()=>Object.entries(localStorage).filter(([k])=>/mission|daily|tricks|precision|strokes/.test(k)).sort());
  const earlier=await results();
  await ctl('power:enabled').waitFor();

  const studio=id=>friendPage.locator('#studio [data-'+id+']');
  const more=()=>friendPage.locator('#studio summary').click();
  await ctl('menu').click();await ctl('makeBoard').click();
  assert(await ctl('studio').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await studio('board').press('ArrowLeft');
  assert.match(await studio('coord').textContent(),/-5.0/);
  const challengeURL=baseURL+'&course=layout#OJ1.5.0.-50.0.140.0.50.-50.50.50';
  await more();assert.equal(await studio('tested').getAttribute('data-done'),null);
  await studio('input').fill('bad');await studio('load').click();
  assert.match(await studio('coord').textContent(),/-5.0/);
  await studio('run').click();await friendPage.waitForURL(challengeURL);
  await ctl('power:enabled').waitFor();
  for(const power of [5,25]){
   await ctl('power').click();await ctl('strength').fill(String(power));await ctl('precisionShoot').click();
   await ctl('panel').waitFor({timeout:10000});
   assert.equal(await ctl('demo').isVisible(),false);
   assert.deepEqual(await friendPage.evaluate(()=>[window.links,window.copies]),[[],[]]);
   await ctl('makeBoard').click();await more();
   assert.equal(await studio('tested').evaluate(el=>el.hasAttribute('data-done')),power===25);
   if(power===5){await studio('back').click();await ctl('new').click()}
  }
  await friendPage.evaluate(()=>window.cancelShare=true);
  await studio('send').click();
  assert.deepEqual(await friendPage.evaluate(()=>[window.links,window.copies]),[[],[]]);
  await friendPage.evaluate(()=>window.cancelShare=false);
  await studio('send').click();await studio('copy').click();
  assert.deepEqual(await friendPage.evaluate(()=>[window.links,window.copies]),[[challengeURL],[challengeURL]]);
  assert.deepEqual(await results(),earlier);
  await studio('target').selectOption('4');
  assert.equal(await studio('tested').getAttribute('data-done'),null);
  assert.equal(await studio('code').inputValue(),'');
  await studio('run').click();
  await friendPage.waitForFunction(()=>document.getElementById('msg')?.textContent.includes('왼쪽 가운데'),null,{timeout:9000});
  await friendPage.goto(challengeURL);
  await friendPage.waitForFunction(()=>document.getElementById('msg')?.textContent.includes('오른쪽 가운데'),null,{timeout:9000});
  await ctl('menu').click();await ctl('courseSwitch').click();await friendPage.waitForURL(baseURL);
  await ctl('power:enabled').waitFor();assert.deepEqual(await results(),earlier);
  await friendPage.close();assert.deepEqual(errors,[]);
  console.log('friend layout changes, retries and sharing preserve progress');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
