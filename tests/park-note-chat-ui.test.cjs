const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const copy='오늘 하루 어땠나요? 괜찮았나요';
const checkComposerTools=async(frame,label)=>{
 await frame.page().waitForFunction(()=>document.documentElement.classList.contains('world-park-composing'));
 assert.equal(await frame.page().locator('.bottomnav:visible,.sidenav:visible,.side:visible,.topbar:visible,.notice-bar:visible').count(),0,
  label+': page navigation and notices stay hidden while writing');
 // The host first resizes its frame, then the embedded viewport updates on rAF.
 // Measure after both CSS viewport values match their actual visible heights.
 const viewportReady=()=>Math.abs(parseFloat(document.documentElement.style.getPropertyValue('--app-viewport-height'))-(visualViewport?.height||innerHeight))<1;
 await frame.page().waitForFunction(viewportReady);
 await frame.waitForFunction(viewportReady);
 const layout=await frame.evaluate(()=>{
  const buttons=[...document.querySelectorAll('[data-compose-tool]')].filter(button=>button.getClientRects().length);
  const rect=button=>button.getBoundingClientRect();
  const first=buttons[0]&&rect(buttons[0]);
  const dock=rect(document.querySelector('.compose-tools-dock')),composer=rect(document.querySelector('.composer'));
  return {
   outsideScroll:!document.querySelector('.composer-body').contains(document.querySelector('.compose-tools-dock')),
   dockAtBottom:Math.abs(dock.bottom-composer.bottom)<=2&&innerHeight-dock.bottom<=18,
   tools:buttons.map(button=>{
    const box=rect(button),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
    return {name:button.dataset.composeTool,box:{x:box.x,y:box.y,width:box.width,height:box.height,viewportWidth:innerWidth,viewportHeight:innerHeight},large:box.width>=44&&box.height>=44,
     inside:box.left>=0&&box.right<=innerWidth+1&&box.top>=0&&box.bottom<=innerHeight+1,
     singleRow:Math.abs(box.top-first.top)<=1,reachable:button===hit||button.contains(hit)};
   })
  };
 });
 assert.equal(layout.outsideScroll,true,label+': tools stay outside the scrolling editor');
 assert.equal(layout.dockAtBottom,true,label+': the writing toolbar occupies the bottom of the full-height writing screen');
 assert.equal(layout.tools.length,7,label+': all seven writing tools remain available');
 for(const tool of layout.tools)for(const rule of ['large','inside','singleRow','reachable'])
  assert.equal(tool[rule],true,label+': '+tool.name+' '+rule+' '+JSON.stringify(tool.box));
};
const checkPageNavigationRestored=async(page,label)=>{
 await page.waitForFunction(()=>!document.documentElement.classList.contains('world-park-composing'));
 assert.equal(await page.locator('.bottomnav:visible,.sidenav:visible').count(),1,label+': page navigation returns after writing closes');
};
const returnToAgit=async(page,frame)=>{
 await page.locator('.bottomnav:visible [data-park-action="settings"],.sidenav:visible [data-park-action="settings"]').click();
 await frame.locator('[data-park-settings-root]').waitFor();
 // The single service banner leads to tester signup. Use the embedded host's navigation action.
 assert.equal(await frame.locator('.ojjuda-service-banner[data-service="tester"]').getAttribute('href'),'/tester/?from=park');
 await frame.evaluate(()=>window.OjjudaParkFull.navigate('world'));
 await page.locator('#world-group-tab').waitFor();
 await page.locator('[data-park-app] iframe').waitFor({state:'hidden'});
};
const enterParkFromAgit=async page=>{
 // Exercise the retained iframe explicitly. The group directory has no Park shortcut.
 await page.evaluate(()=>parkFixture.enter('park'));
 const iframe=page.locator('[data-park-app] iframe');await iframe.waitFor();
 const frame=await (await iframe.elementHandle()).contentFrame();
 await frame.waitForFunction(()=>window.OjjudaParkFull?.navigate);
 return frame;
};
const checkWritingCopy=async frame=>{
 const input=frame.locator('#compose-text');
 assert.equal(await input.getAttribute('placeholder'),copy.replace('? ','?\n'));assert.equal(await input.isVisible(),true);
 assert.equal(await frame.locator('#compose-brand-copy').count(),0,'no duplicate greeting above the card');
 assert.equal(await input.inputValue(),'','the greeting is a placeholder, never card content');
 assert.equal(await input.evaluate(el=>el.matches(':placeholder-shown')&&el.scrollHeight<=el.clientHeight+1),true,'the complete greeting fits the empty input');
 assert.equal(await input.evaluate(el=>{const p=el.getBoundingClientRect(),photo=el.closest('.compose-photo').getBoundingClientRect(),body=el.closest('.composer-body').getBoundingClientRect();return p.top>=photo.top&&p.bottom<=photo.bottom&&p.left>=photo.left&&p.right<=photo.right&&p.top>=body.top&&p.bottom<=body.bottom; }),true,'the greeting appears inside the visible photo card before writing');
};
// Legacy Note bookmarks now enter Park directly, without the 590 KB World document.
for(const [from,to] of [
 ['/note/?card=abc&keep=memo','/park/?card=abc&keep=memo'],
 ['/note/glasses.html','/park/glasses.html']]){
 let result;const url=new URL(from,'https://fixture.test');const scope={URL,location:{href:url.href,origin:url.origin,replace:href=>result=href}};scope.window=scope;scope.parent=scope;
 vm.runInNewContext(read('park/route.js'),scope);assert.equal(result,'https://fixture.test'+to);
}
{
 let result;const url=new URL('/park/?compose=memo','https://fixture.test');const scope={URL,location:{href:url.href,origin:url.origin,replace:href=>result=href}};scope.window=scope;scope.parent=scope;
 vm.runInNewContext(read('park/route.js'),scope);assert.equal(result,undefined,'Park renders itself without reloading World');
}
let world=read('world.html').replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g,'').replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";','const screwGame={};');
 // Keep this fixture on the legacy iframe path to test compatibility separately.
 world=world.replace(/<script>\s*\/\/ Old Park URLs[\s\S]*?<\/script>/,'');
world=world.replace('<script type="module">',`<script>${['app/world/world-themes.js','app/world/world-navigation.js','app/world/world-pull-refresh.js','shared/viewport/mobile-viewport.js','features/home/agit-hub.js','features/home/agit-sky.js','app/world/world-group-tab.js','shared/brand/service-banners.js','park/world-park-notes.js'].map(read).join('\n')}</script><script type="module">`);
const boot=world.indexOf('j1(()=>H());gm(');assert.ok(boot>0);
world=world.slice(0,boot)+`
 window.parkFixture={state:g,enter(id){xf(id,1);clearInterval(g.placeT);g.placeT=null;},
 user(id){D.user=id?{id}:null;worldParkNotes.sync();},render:H,repaint:Bf,actions:Ln,open:action=>worldParkNotes.open(action),close:()=>worldParkNotes.close()};
 D.isAdmin=false;gm(()=>{g.tab='friends';g.visiting=null;g.visitData=null;H();window.scrollTo(0,0)});g.tab='friends';H();worldParkNotes.route();
 `+world.slice(world.indexOf('</script>',boot));
// Run the real editor and navigation, replacing only remote account/feed data.
// Seeding before integration.js also exercises queued World-menu actions on first load.
const identity=`authKnown=ready=true;session={user:{id:'fixture-member'}};myIdentity={gender:'male'};myIdentityReady=true;myGender='male';updateAuth();consumeInitialCard();
OjjudaDecorations.install({getUserId:()=>session?.user?.id,client:{auth:{onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}}}},rpc:()=>({abortSignal:async()=>({data:{ok:true,coins:40,products:[],selected:{},owned:[{key:'card_fonts',expires_at:new Date(Date.now()+86400000).toISOString()}]}})})}});
window.populateParkFixture=()=>{feed.hidden=false;detail.hidden=true;document.getElementById('connection-status').hidden=true;
 document.getElementById('feed-list').replaceChildren(...Array.from({length:9},(_,i)=>cardElement({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),kind:'memo',body:'공원에서 나누는 오늘의 이야기 '+(i+1),tags:['일상'],background_key:'plain',created_at:new Date().toISOString()})));
};`;
// This fixture preloads the optional composer controller, so preload its matching stylesheet too.
const park=read('park/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace('<head>','<head><script>document.documentElement.dataset.parkEmbedded="true"</script>').replace('</head>','<link rel="stylesheet" href="/note/composer-tools.css"></head>').replace('</body>',()=>'<script>'+['app/world/world-themes.js','park/route.js','shared/viewport/mobile-viewport.js','shared/brand/service-banners.js','features/wallet/ju-decorations.js','note/feed-swipe.js','note/composer-tools.js','note/preview.js','note/navigation.js'].map(read).join('\n')+'\n'+identity+'\n'+read('park/integration.js')+'</script></body>');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const context=await browser.newContext({viewport:{width:390,height:850},hasTouch:true});
 await context.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.hostname!=='fixture.test')return route.abort();
   if(url.pathname==='/world.html')return route.fulfill({contentType:'text/html',body:world});
   if(url.pathname==='/park/')return route.fulfill({contentType:'text/html',body:park});
   const file=path.join(root,url.pathname);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();return route.fulfill({path:file});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('https://fixture.test/world.html?place=park&compose=memo');
 const iframe=page.locator('[data-park-app] iframe');await iframe.waitFor();
 const source=new URL(await iframe.getAttribute('src'),'https://fixture.test');assert.equal(source.pathname,'/park/');assert.equal(source.searchParams.get('embedded'),'1');assert.equal(source.searchParams.get('compose'),'memo');assert.ok(source.searchParams.get('v'),'the embedded Park has a cache version');
 let frame=await (await iframe.elementHandle()).contentFrame();await frame.waitForFunction(()=>window.OjjudaParkFull?.navigate);
 await frame.locator('#composer-backdrop').waitFor({state:'visible'});
 await checkComposerTools(frame,'390 initial');
 if(process.env.OJJUDA_COPY_PROOF_DIR){fs.mkdirSync(process.env.OJJUDA_COPY_PROOF_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.OJJUDA_COPY_PROOF_DIR,'composer-initial-390.png')});}
 await checkWritingCopy(frame);
 assert.equal(await frame.locator('#compose-text').evaluate(node=>document.activeElement===node),true,'opening the writer focuses its native writing input');
 assert.equal(await frame.locator('[data-compose-panel]:visible').count(),0,'options start collapsed');
 await frame.evaluate(()=>window.fixtureToken='kept');
 await frame.locator('#compose-text').fill('아직 작성 중인 공원의 이야기');
 await frame.locator('[data-compose-tool="font"]').click();
 await frame.locator('#compose-font').selectOption('serif');
 await frame.locator('[data-compose-tool="box"]').click();
 assert.equal(await frame.locator('[data-compose-panel]:visible').count(),1,'switching tools shows one panel');
 assert.equal(await frame.locator('#compose-font').isVisible(),false,'the previous panel closes');
 await frame.locator('#compose-box-transparency-value').fill('37');
 await checkComposerTools(frame,'390 open box panel');
 await page.keyboard.press('Escape');
 assert.equal(await frame.locator('[data-compose-panel]:visible').count(),0,'Escape collapses options first');
 assert.equal(await frame.locator('#composer-backdrop').isVisible(),true,'Escape keeps the writing screen open');
 assert.equal(await frame.locator('#compose-font').inputValue(),'serif');
 assert.equal(await frame.locator('#compose-box-transparency-value').inputValue(),'37');
 assert.equal(await frame.locator('#card-photo-file,#event-photo-file,#compose-effect,#compose-box-transparency').count(),4,'all photo and styling controls migrated');
 assert.equal(await frame.locator('[data-sort]').count()>2,true,'latest, popular and nearby sorting migrated');
 assert.equal(await frame.locator('#note-account-menu #event-start').count(),0,'retired event shortcut is absent from the Park menu');
 assert.equal(await frame.locator('#note-change-nickname,#note-change-password,#note-logout').count(),0,'retired account shortcuts no longer duplicate Park settings');
 assert.equal(await frame.locator('#note-delete-account').count(),0,'withdrawal is available through support, not the legacy account menu');
 assert.equal(await frame.locator('[data-collection]').count()>=2,true,'saved and owned cards migrated');
 await page.evaluate(()=>{parkFixture.repaint();parkFixture.render();});
 assert.equal(await frame.evaluate(()=>fixtureToken),'kept','world/presence rendering retains browsing context');
 assert.equal(await frame.locator('#compose-text').inputValue(),'아직 작성 중인 공원의 이야기');
 assert.equal(await frame.locator('#compose-font').inputValue(),'serif');
 await frame.evaluate(()=>window.confirm=()=>false);
 await frame.locator('#close-composer').click();
 assert.equal(await frame.locator('#composer-backdrop').isVisible(),true,'canceling direct composer close preserves the draft');
 assert.equal(await frame.locator('#compose-text').inputValue(),'아직 작성 중인 공원의 이야기');
 await frame.evaluate(()=>backdrop.dispatchEvent(new MouseEvent('click',{bubbles:true})));
 assert.equal(await frame.locator('#composer-backdrop').isVisible(),true,'canceling backdrop close preserves the draft');
 await page.locator('.bottomnav [data-park-action="settings"]').evaluate(button=>button.click());
 assert.equal(await iframe.count(),1,'unsaved content blocks changing the Park menu');
 assert.equal(await frame.locator('[data-park-settings-root]').count(),0,'settings cannot replace an unfinished card after discard is cancelled');
 assert.equal(await frame.locator('#compose-text').inputValue(),'아직 작성 중인 공원의 이야기','a programmatic page-navigation event keeps the unsaved writing');
 await page.evaluate(()=>parkFixture.close());
 assert.equal(await frame.locator('#composer-backdrop').isVisible(),true,'Back protects unsaved text too');
 await frame.evaluate(()=>window.confirm=()=>true);
 await page.evaluate(()=>parkFixture.close());
 await frame.locator('#composer-backdrop').waitFor({state:'hidden'});
 assert.equal(await frame.locator('#composer-backdrop').isVisible(),false);
 await checkPageNavigationRestored(page,'390 initial close');
 await page.locator('.park-compose-fab').tap();
 await frame.locator('#composer-backdrop').waitFor({state:'visible'});
 assert.equal(await frame.locator('#compose-text').evaluate(node=>document.activeElement===node),true,'tapping the writing button focuses the input directly');
 await page.keyboard.insertText('직접 닫기를 확인한 글');
 assert.equal(await frame.locator('#compose-text').inputValue(),'직접 닫기를 확인한 글','Korean typing works without another tap on the writing area');
 await frame.evaluate(()=>{window.discardConfirmCount=0;window.confirm=()=>{window.discardConfirmCount++;return true;};});
 await frame.locator('#close-composer').click();
 assert.equal(await frame.locator('#composer-backdrop').isVisible(),false,'accepting direct close discards the draft');
 assert.equal(await frame.evaluate(()=>discardConfirmCount),1,'direct close asks once');
 await page.evaluate(()=>parkFixture.open('compose'));
 await frame.locator('#composer-backdrop').waitFor({state:'visible'});
 assert.equal(await frame.locator('#compose-text').inputValue(),'','discarded content is not restored');
 await frame.locator('#close-composer').click();
 assert.equal(await frame.locator('#composer-backdrop').isVisible(),false);
 assert.equal(await frame.evaluate(()=>discardConfirmCount),1,'empty composer closes without another question');
 await page.evaluate(()=>parkFixture.open('compose'));
 await frame.locator('#composer-backdrop').waitFor({state:'visible'});
 await frame.locator('#compose-text').fill('다른 목록으로 이동하기 전의 작성 중인 글');
 await frame.evaluate(()=>{window.discardConfirmCount=0;window.confirm=()=>{window.discardConfirmCount++;return true;};});
 await page.evaluate(()=>parkFixture.open('saved'));
 assert.equal(await frame.evaluate(()=>discardConfirmCount),1,'changing collections asks to discard a draft exactly once');
 assert.equal(await frame.locator('#composer-backdrop').isVisible(),false);
 assert.equal(await frame.evaluate(()=>feedMode),'saved');
 await page.evaluate(()=>parkFixture.open('feed'));
 assert.equal(await page.locator('#pstage,.place-art-hint,[data-park-entry],[data-park-expand],.park-app-tools').count(),0,'park has no scene, expansion toolbar or surrounding park box');
 assert.equal(await page.locator('#plog,#pmsg,[data-act="pl-send"],[data-act="pl-react"],.park-live-chat,#ppanel').count(),0,'park chat is absent');
 assert.equal(await page.locator('main.main > [data-park-app]').count(),1,'cards form the direct World page content');
 const before=await page.evaluate(()=>parkFixture.state.place.log.length);
 await page.evaluate(()=>{parkFixture.actions['pl-send']();parkFixture.actions['pl-react']({v:'👋'});parkFixture.render()});
 assert.equal(await page.evaluate(()=>parkFixture.state.place.log.length),before,'park chat actions remain disabled');
 assert.equal(await frame.evaluate(()=>fixtureToken),'kept');
 // Detail pages keep only the reply composer; the host's general composer returns on the list.
 await frame.evaluate(()=>{feed.hidden=true;detail.hidden=false;document.querySelector('[data-compose="reply"]').hidden=false;});
 await page.locator('.park-compose-fab').waitFor({state:'hidden'});
 assert.equal(await frame.locator('[data-compose="reply"]').isVisible(),true);
 await returnToAgit(page,frame);
 frame=await enterParkFromAgit(page);
 await frame.locator('#feed').waitFor({state:'visible'});
 assert.equal(await frame.locator('#detail').isVisible(),false,'leaving a card and returning opens the Park main feed');
 assert.equal(await frame.locator('[data-sort="latest"]').getAttribute('aria-pressed'),'true');
 await page.locator('.park-compose-fab').waitFor({state:'visible'});
 // The World header/navigation remain fixed while the Park feed is the only page scroller.
 for(const width of [320,360,390,750,832,1280]){
  await page.setViewportSize({width,height:850});
  await frame.evaluate(()=>showFeedLoading());
  assert.equal(await frame.locator('.park-skeleton-card').count(),3,width+': three preview cards remain lightweight');
  assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,width+': loading cards fit the viewport');
 }
 await frame.evaluate(()=>populateParkFixture());
 assert.equal(await frame.locator('.park-skeleton-card').count(),0,'real cards replace loading previews immediately');
 for(const width of [320,360,390,750,832,1280]){
  await page.setViewportSize({width,height:850});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+': World fits');
  assert.ok(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+': Park fits');
  const card=frame.locator('#feed-list .photo-card').first();
  await card.scrollIntoViewIfNeeded();
  const layout=await card.evaluate(element=>{
   const box=node=>node.getBoundingClientRect();
   const photo=box(element.querySelector('.photo')),quote=box(element.querySelector('.card-quote'));
   const author=box(element.querySelector('.card-meta')),tags=box(element.querySelector('.card-tags'));
   const controls=[...element.querySelectorAll('.card-actions button')];
   return {
    edgeToEdge:Math.abs(box(element).height-photo.height)<1,
    contentClear:author.bottom<=quote.top&&quote.bottom<=tags.top&&tags.bottom<=photo.bottom-37,
    buttons:controls.map(button=>{
     const b=box(button);
     return b.width>=44&&b.height>=44&&b.left>=photo.left&&b.right<=photo.right+1&&
      (b.bottom<=quote.top||b.top>=tags.bottom-6);
    })
   };
  });
  assert.equal(layout.edgeToEdge,true,width+': feed photo has no footer or outer border');
  assert.equal(layout.contentClear,true,width+': author, quote and tags have their own space');
  assert.deepEqual(layout.buttons,[true,true,true,true,true],width+': all five 44px controls fit alongside the lowered tags');
  // A 750px square can exceed the embedded viewport. Check the hit target
  // after scrolling each control into view, as a member would on a tablet.
  for (const control of await card.locator('.card-actions button').all()) {
   await control.evaluate(button=>button.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
   const target=await control.evaluate(button=>{
    const box=button.getBoundingClientRect();
    return {name:button.getAttribute('aria-label'), reachable:button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))};
   });
   assert.ok(target.reachable,width+': '+target.name+' is reachable after scrolling');
  }
  assert.equal(await frame.locator('#note-announcement').count(),0,width+': Park uses the single World notice');
  assert.equal(await frame.locator('.mobile-top:visible,.side:visible,.bottomnav:visible,.write-fab:visible').count(),0,width+': no duplicate app chrome');
  assert.equal(await page.locator('.topbar .brand:visible,.side > .brand:visible').count(),1,width+': one World brand');
  assert.equal(await page.locator('.topbar .ojjuda-copy--world,.side > .ojjuda-copy--world').count(),0,width+': World header has no extra greeting row');
  assert.equal(await frame.locator('.park-heading,.ojjuda-copy--feed').count(),0,'Park opens directly on its sorting controls and cards');
  assert.equal(await page.locator('.bottomnav:visible,.sidenav:visible').count(),1,width+': one World navigation');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1),width+': parent has no second vertical scrollbar');
  await frame.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  const rect=await iframe.boundingBox();
  await page.mouse.move(rect.x+rect.width/2,rect.y+Math.min(180,rect.height/2));
  await page.mouse.wheel(0,520);
  await frame.waitForFunction(()=>scrollY>100);
  assert.equal(await page.evaluate(()=>scrollY),0,width+': scrolling the cards does not scroll World');
  const scroll=await frame.evaluate(()=>scrollY);
  await page.evaluate(()=>{parkFixture.repaint();parkFixture.render();});
  assert.equal(await frame.evaluate(()=>scrollY),scroll,width+': World updates preserve card scroll position');
  await page.locator('[data-park-action="compose"]').click();
  await frame.locator('#composer-backdrop').waitFor({state:'visible'});
  await checkComposerTools(frame,width+' responsive');
  await checkWritingCopy(frame);
  await frame.locator('[data-compose-tool="font"]').click();
  assert.equal(await frame.locator('#compose-font').isVisible(),true,width+': font options are reachable');
  await checkComposerTools(frame,width+' panel open');
  if(process.env.OJJUDA_COPY_PROOF_DIR){fs.mkdirSync(process.env.OJJUDA_COPY_PROOF_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.OJJUDA_COPY_PROOF_DIR,`composer-font-${width}.png`)});}
  await frame.locator('[data-compose-tool="font"]').click();
  await page.locator('.park-compose-fab').waitFor({state:'hidden'});
  const composer=await frame.locator('.composer').boundingBox();
  const frameRect=await iframe.boundingBox();
  assert.ok(composer.y>=frameRect.y-1&&composer.y+composer.height<=frameRect.y+frameRect.height+1,width+': composer fits above World navigation');
  if(process.env.OJJUDA_COPY_PROOF_DIR){fs.mkdirSync(process.env.OJJUDA_COPY_PROOF_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.OJJUDA_COPY_PROOF_DIR,`composer-${width}.png`)});}
  await page.evaluate(()=>parkFixture.close());
  await checkPageNavigationRestored(page,width+' responsive close');
 }
 for(const width of [360,390,750]){
  await page.setViewportSize({width,height:500});
  await page.evaluate(()=>parkFixture.open('compose'));
  await frame.locator('#composer-backdrop').waitFor({state:'visible'});
  await checkComposerTools(frame,width+' shortened viewport');
  await frame.locator('[data-compose-tool="settings"]').click();
  await checkComposerTools(frame,width+' shortened viewport with settings');
  const publish=frame.locator('#publish-card');
  assert.equal(await publish.evaluate(button=>{
   const box=button.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
   return box.top>=0&&box.bottom<=innerHeight+1&&(button===hit||button.contains(hit));
  }),true,width+': publish stays reachable above a keyboard-sized viewport');
  if(process.env.OJJUDA_COPY_PROOF_DIR)await page.screenshot({path:path.join(process.env.OJJUDA_COPY_PROOF_DIR,`composer-short-${width}.png`)});
  await page.evaluate(()=>parkFixture.close());
  assert.equal(await frame.locator('[data-compose-panel]:visible').count(),0,width+': Back closes the option panel first');
  assert.equal(await frame.locator('#composer-backdrop').isVisible(),true,width+': the first Back preserves the writing screen');
  await page.evaluate(()=>parkFixture.close());
  await frame.locator('#composer-backdrop').waitFor({state:'hidden'});
  await checkPageNavigationRestored(page,width+' shortened viewport close');
 }
 await page.setViewportSize({width:390,height:850});
 await frame.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
 await page.screenshot({path:'/tmp/ojjuda-world-park-single-ui.png',fullPage:true});
 if(process.env.OJJUDA_COPY_PROOF_DIR)await page.screenshot({path:path.join(process.env.OJJUDA_COPY_PROOF_DIR,'park-mobile.png'),fullPage:true});
 // Short menu visits keep the embedded app connected without showing its UI.
 await page.evaluate(()=>{window.parkInitialFrame=document.querySelector('[data-park-app] iframe');});
 // The Park settings return and Agit banner keep the cached document connected.
 for(const action of ['saved','mine','events']){
  await returnToAgit(page,frame);
  assert.equal(await iframe.count(),1,'returning to Agit keeps the cached Park frame');
  assert.equal(await iframe.isVisible(),false,'the cached Park is hidden outside its menu');
  assert.equal(await page.locator('[data-my-group=park],[data-park-action]:visible').count(),0);
  frame=await enterParkFromAgit(page);
  assert.equal(await page.evaluate(()=>document.querySelector('[data-park-app] iframe')===window.parkInitialFrame),true,'returning to Park reuses the loaded iframe');
  if(action==='events')await page.evaluate(()=>parkFixture.open('events'));
  else await page.locator(`.bottomnav [data-park-action="${action}"]`).click();
  await frame.waitForFunction(mode=>typeof feedMode!=='undefined'&&feedMode===mode,action);
  assert.equal(await frame.locator('#feed').isVisible(),true,action+': Park action opens its real collection');
  assert.equal(await frame.locator('#note-my-screen').count(),0,action+': collection has no obsolete second app menu');
 }
 await frame.evaluate(()=>OjjudaParkFull.navigate('menu'));
 await frame.locator('[data-park-settings-root]').waitFor();
 assert.equal(await frame.locator('[data-park-settings="nickname"],[data-park-settings="password"],[data-park-settings="logout"]').count(),3,'account tools remain available in the one Park settings screen');
 assert.equal(await iframe.isVisible(),true,'the legacy child menu action now opens Park settings in place');
 await page.locator('.bottomnav [data-park-action="settings"][aria-current="page"]').waitFor();
 await page.evaluate(()=>parkFixture.close());
 await page.evaluate(()=>parkFixture.open('event-new'));await iframe.waitFor();frame=await (await iframe.elementHandle()).contentFrame();
 await frame.locator('#composer-backdrop').waitFor({state:'visible'});
 assert.equal(await frame.evaluate(()=>kind),'event','Park action opens the complete event composer');
 await page.evaluate(()=>parkFixture.close());
 await frame.evaluate(()=>shareCard('00000000-0000-4000-8000-000000000001'));
 assert.match(await frame.locator('#note-share-url').inputValue(),/\/park\/\?card=/,'shared cards open directly in Park');
 await frame.evaluate(()=>{closeManagement();window.fixtureToken='old-account';});
 // A slow inquiry submission must retain its iframe when World navigation is used.
 await frame.addScriptTag({content:read('note/support.js')});
 await frame.evaluate(()=>{
   OjjudaNoteSupport.install({app:'park',getUserId:()=>session.user.id,client:{
     auth:{onAuthStateChange(){}},schema:()=>({rpc:async name=>{
       if(name==='submit_inquiry')return new Promise(resolve=>window.finishInquiry=()=>resolve({error:{message:'offline'}}));
       return {data:name==='get_note_state'?{}:[]};
     }})
   }});
   OjjudaNoteSupport.open();
 });
 await frame.locator('#note-inquiry-body').fill('저장 중 화면을 이동해도 사라지면 안 되는 문의');
 await frame.getByRole('button',{name:'문의 보내기',exact:true}).click();
 await frame.waitForFunction(()=>typeof finishInquiry==='function');
 await page.locator('.bottomnav [data-park-action="settings"]').click();
 assert.equal(await iframe.count(),1,'Park navigation cannot destroy a submitting inquiry');
 assert.equal(await frame.locator('#note-inquiry-body').inputValue(),'저장 중 화면을 이동해도 사라지면 안 되는 문의');
 await frame.evaluate(()=>finishInquiry());
 await frame.getByText('보내지 못했어요. 작성한 내용은 유지됩니다. 다시 시도해 주세요.').waitFor();
 await frame.evaluate(()=>OjjudaNoteSupport.close());
 await frame.waitForFunction(()=>!OjjudaNoteSupport.isOpen()&&history.state?.ojjudaParkRoute?.view!=='support');
 // Closing a charge dialog does not cancel its server request. Keep the host
 // alive until the response has updated the shared balance.
 await frame.addScriptTag({content:read('features/wallet/ju-charge.js')});
 await frame.evaluate(()=>{
   window.chargeCalls=0;window.chargeBalance=null;
   OjjudaCharge.install({getUserId:()=>session.user.id,source:'note',onBalance:coins=>window.chargeBalance=coins,client:{
     rpc:async name=>{
       if(name==='beta_charge'){window.chargeCalls++;return new Promise(resolve=>window.finishCharge=()=>resolve({data:{ok:true,coins:110,added:10}}));}
       return {data:{ok:true,enabled:true,coins:chargeCalls?110:100,left:chargeCalls?4:5,limit:5}};
     }
   }});
   OjjudaCharge.open();
 });
 await frame.waitForFunction(()=>history.state?.ojjudaParkRoute?.view==='charge');
 const chargeIndex=await frame.evaluate(()=>history.state.ojjudaParkRoute.index);
 await frame.getByRole('button',{name:'10 ZU 무료 충전',exact:true}).click();
 await frame.waitForFunction(()=>typeof finishCharge==='function');
 await frame.getByRole('button',{name:'충전창 닫기',exact:true}).click();
 await frame.waitForFunction(index=>!OjjudaCharge.isOpen()&&history.state?.ojjudaParkRoute?.index===index-1&&history.state.ojjudaParkRoute.view!=='charge',chargeIndex);
 await page.locator('.bottomnav [data-park-action="settings"]').click();
 assert.equal(await iframe.count(),1,'Park navigation cannot interrupt a pending charge after its dialog closes');
 await frame.evaluate(()=>finishCharge());
 await frame.waitForFunction(()=>chargeBalance===110);
 assert.equal(await frame.evaluate(()=>chargeCalls),1,'one click sends one charge');
 assert.equal(await frame.evaluate(()=>canCloseParkNote()),true,'navigation resumes after the charge finishes');
 await page.evaluate(()=>parkFixture.user('another-user'));
 await page.waitForFunction(()=>document.querySelector('[data-park-app] iframe').contentWindow.fixtureToken===undefined);
 frame=await (await iframe.elementHandle()).contentFrame();await frame.waitForFunction(()=>window.OjjudaParkFull?.navigate);
 await returnToAgit(page,frame);
 await page.locator('.bottomnav [data-tab="arcade"]').click();
 assert.equal(await page.locator('[data-park-app]:visible').count(),0,'leaving hides the old account app');
 assert.equal(await page.locator('#plog,#pmsg,[data-act="pl-send"],[data-act="pl-react"]').count(),0,'returning to Arcade does not restore public chat');
 assert.equal(await page.locator('.arcade-social').count(),1,'the room section remains available');
 // Exercise the real child -> postMessage -> parent navigation path.
 await page.locator('.bottomnav [data-tab="group"]').click();
 frame=await enterParkFromAgit(page);
 assert.equal(await frame.evaluate(()=>OjjudaParkFull.embedded),true);
 await frame.evaluate(()=>OjjudaParkFull.navigate('library'));
 await page.waitForFunction(()=>parkFixture.state.tab==='place'&&parkFixture.state.place?.id==='arcade');
 assert.equal(await iframe.isVisible(),false,'a retired Park library message returns to the arcade');
 // Park gestures stay inside the Park section, independent of the main menu.
 await page.locator('.bottomnav [data-tab="group"]').click();
 frame=await enterParkFromAgit(page);
 await frame.evaluate(()=>{populateParkFixture();window.scrollTo({top:0,behavior:'instant'});});
 const activeSort=await frame.locator('.feed-sort-tabs .selected').getAttribute('data-sort');
 assert.equal(activeSort,'latest','banner reentry opens the main feed');
 const dragPark=async dx=>{
  // Start on the card, away from the bookmark control which intentionally blocks swipes.
  const box=await frame.locator('#feed-list .photo-open').first().boundingBox(),x=box.x+box.width*(dx<0?.75:.25),y=box.y+box.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y,{steps:8});await page.mouse.up();
  await frame.waitForFunction(()=>!document.getElementById('feed').matches('.note-feed-dragging,.note-feed-settling'));
 };
 await dragPark(-150);
 assert.equal(await frame.locator('.feed-sort-tabs .selected').getAttribute('data-sort'),'popular','a left swipe opens the next Park filter');
 assert.equal(await iframe.isVisible(),true,'filter swipes retain the visible Park frame');
 await dragPark(150);
 assert.equal(await frame.locator('.feed-sort-tabs .selected').getAttribute('data-sort'),'latest');
 await dragPark(150);
 assert.equal(await frame.locator('.feed-sort-tabs .selected').getAttribute('data-sort'),'latest','the first Park filter stops at its boundary');
 await frame.locator('[data-sort="tag"]').click();
 await frame.waitForFunction(()=>!document.getElementById('feed').matches('.note-feed-dragging,.note-feed-settling'));
 await dragPark(-150);
 assert.equal(await frame.locator('.feed-sort-tabs .selected').getAttribute('data-sort'),'tag','the last Park filter stops at its boundary');
 assert.equal(await page.evaluate(()=>parkFixture.state.tab==='place'&&parkFixture.state.place?.id==='park'),true,'neither edge leaves Park');
 assert.equal(await page.locator('.bottomnav [aria-current="page"]').getAttribute('data-park-action'),'feed');
 assert.equal(await page.locator('.bottomnav [data-tab]').count(),0,'Park keeps its dedicated menus through every swipe');
 assert.deepEqual(errors,[]);
 console.log('PASS: real Park feed swipes and postMessage library navigation, single World chrome/scroller, cached Park frame on menu reentry, account reset, sharing, responsive composer, room-only Arcade, pending inquiry/charge navigation guards, and preserved drafts/scroll across render/back/leave');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
