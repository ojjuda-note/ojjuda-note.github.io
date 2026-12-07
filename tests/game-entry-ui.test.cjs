const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const {label,checkCorner,checkSpot,checkSolitaire}=require('./arcade-return-checks.cjs');
const root=path.resolve(__dirname,'..');let html=fs.readFileSync(path.join(root,'world.html'),'utf8');
const boot=html.indexOf('j1(()=>H());gm(');assert(boot>0);
html=html.slice(0,boot)+`window.entryTest={open:Al,link:openWorldGameLink,rank:openWorldBoardGame,arcade:()=>xf("arcade"),close:El,board:vn,billiards:xn,closeBoard:dt,current:()=>R,boardMe:()=>E.me,
 friends(){D.online=true;D.user={id:'me'};D.boardReady=true;P.loaded=true;P.at=Date.now();P.friends=[{id:'offline',nickname:'가람'},{id:'online',nickname:'초록친구'},{id:'unsafe',nickname:'<img src=x onerror=alert(1)>'}];Ze={state:'joined',presenceState:()=>({online:[{}]})};Xs=async()=>true;xh=async()=>true;jgOnlineReady=async()=>true;$h=async()=>[];window.OjjudaArcadeRooms=null;S={rpc:async(name,args)=>{window.invited={name,args};return {data:'invite-id',error:null}}};},
 presence(state){Ze.presenceState=()=>state;window.dispatchEvent(new Event('ojjuda:friends-presence'));}
};g.tab='friends';H();`+html.slice(html.indexOf('</script>',boot));
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']});
try{fs.mkdirSync('/tmp/game-entry-proof',{recursive:true});
 for(const viewport of [{width:390,height:844},{width:320,height:568},{width:1280,height:900}]){
 const page=await browser.newPage({viewport,reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 // The tester-recruitment modal covers every page for 24 hours by design; the fixture opts out of it.
 await page.addInitScript(()=>{try{sessionStorage.setItem('ojjuda:tester-popup:session-closed','1');}catch{}});
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.hostname!=='fixture.test')return route.abort();if(u.pathname==='/world.html')return route.fulfill({body:html,contentType:'text/html'});if(u.pathname==='/config.js')return route.fulfill({body:'window.OJJUDA_CONFIG={};',contentType:'text/javascript'});const file=path.resolve(root,'.'+u.pathname);if(!(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()))return route.abort();
 // A direct link to an embedded game is forwarded to /world.html?game=… on purpose; the return-link checks need the embedded page itself.
 if(u.pathname.endsWith('/index.html')){let body=fs.readFileSync(file,'utf8');if(body.includes('data-arcade-embed='))return route.fulfill({body:body.replace(/\sdata-arcade-embed="[^"]*"/g,''),contentType:'text/html'});}
 return route.fulfill({path:file});});
 await page.goto('https://fixture.test/world.html');await page.waitForFunction(()=>window.entryTest);
 await page.evaluate(()=>entryTest.arcade());
 const screwCard=page.locator('[data-act="game-open"][data-v="screw"]');
 assert.ok(await screwCard.isVisible()&&await screwCard.isEnabled(),'the screw chooser is available in the arcade');
 await page.evaluate(()=>entryTest.link('screw'));
 const menu=page.locator('[data-entry-key="screw"]');await menu.waitFor();
 await checkCorner(page.getByRole('button',{name:label,exact:true}));
 await menu.locator('.ge-icon svg').waitFor({state:'visible'});
 assert.equal(await menu.locator('.ge-title').innerText(),'나사 풀기');
 assert.deepEqual(await menu.locator('strong').allTextContents(),['박스형 시작','평면형 시작']);
 assert.deepEqual(await menu.locator('small').allTextContents(),['모형을 360° 돌려 나사를 분리해요','나사를 옮겨 철판을 모두 떨어뜨려요']);
 assert.ok(await menu.locator('[data-mode="box"]').isEnabled());
 assert.ok(await menu.locator('[data-mode="flat"]').isEnabled());
 assert.equal(await page.locator('.screw-zoom-nav').isVisible(),false);
 await page.getByRole('button',{name:label,exact:true}).click();
 assert.equal(await page.locator('#gov').count(),0);
 assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>/screw3d\.js|screw-flat\.js/.test(r.name))),false,'opening the version chooser does not load an engine');
 let expected;
 for(const id of ['mole','runner','stacker','breakout']){
 await page.evaluate(id=>entryTest.open(id),id);await page.locator('#gov .game-entry').waitFor();
 await checkCorner(page.getByRole('button',{name:label,exact:true}));
 const metrics=await page.locator('#gov .game-entry').evaluate(el=>({bg:getComputedStyle(el).backgroundColor,radius:getComputedStyle(el).borderRadius,title:getComputedStyle(el.querySelector('.ge-title')).fontSize,width:Math.round(el.getBoundingClientRect().width)}));
 if(id==='runner'){
  assert.equal(metrics.bg,'rgba(239, 255, 243, 0.93)','runner retains its ocean-themed entry');
  assert.equal(metrics.radius,'20px');assert.equal(metrics.title,'24px');
  assert.ok(metrics.width>0&&metrics.width<=335,'runner entry remains within its dedicated stage');
 }else{expected??=metrics;assert.deepEqual(metrics,expected,id+': same shared entry design');}
 const card=page.locator('#gov .game-entry');assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 if(viewport.width===390)await page.screenshot({path:'/tmp/game-entry-proof/'+id+'.png'});
 await page.locator('[data-g=start]').click();await page.waitForFunction(()=>entryTest.current()?.running);assert.equal(await page.locator('#gov .game-entry').count(),0);
 await page.evaluate(()=>entryTest.close());
 }
 await page.evaluate(()=>entryTest.friends());
 const openOpponent=async id=>{
  await page.evaluate(id=>id==='chess'||id==='janggi'?entryTest.board(id):entryTest.billiards(id),id);
  await page.locator('.ge-board-entry[data-entry-ready]').waitFor();
  await checkCorner(page.getByRole('button',{name:label,exact:true}));
  await page.locator('[data-entry-mode=opponent]').click();
  await page.locator('[data-friend-id=online]').waitFor();
 };
 for(const id of ['chess','janggi','carom4','carom3','pool8']){
 await openOpponent(id);
 assert.equal(await page.locator('[data-friend-id]').first().getAttribute('data-friend-id'),'online');
 assert.equal(await page.locator('[data-friend-id=online] .ge-presence').textContent(),'접속 중');
 assert.equal(await page.locator('[data-friend-id=unsafe] img').count(),0);
 try { await page.locator('[data-friend-search]').fill('초록',{timeout:3000}); }
 catch { await openOpponent(id); await page.locator('[data-friend-search]').fill('초록',{timeout:8000}); }
 assert.deepEqual(await page.locator('[data-friend-id]:not([hidden])').evaluateAll(rows=>rows.map(row=>row.dataset.friendId)),['online'],'friend search matches only the chosen nickname');
 await page.locator('[data-friend-search]').fill('');
 // Presence-change redraws are covered by the dedicated invitation test.
 // Keep mode switching independent of those async refreshes.
 if(viewport.width===390&&id==='chess')await page.screenshot({path:'/tmp/game-entry-proof/friend-invite.png'});
 await page.locator('[data-entry-mode=computer]').evaluate(button=>button.click());
 await page.waitForFunction(()=>document.querySelector('[data-entry-mode=computer]')?.getAttribute('aria-pressed')==='true');
 assert.equal(await page.locator('[data-entry-panel=opponent]').isVisible(),false);
 if(id==='janggi'){
  const colors=page.locator('[data-entry-panel=computer] [data-act=bd-side]');
  assert.deepEqual(await colors.allTextContents(),['파랑 · 초','빨강 · 한']);
  assert.equal(await colors.first().getAttribute('aria-pressed'),'true');
  await colors.nth(1).click();
  assert.equal(await colors.nth(1).getAttribute('aria-pressed'),'true');
  assert.equal(await colors.first().getAttribute('aria-pressed'),'false');
 }
 if(viewport.width===390)await page.screenshot({path:'/tmp/game-entry-proof/'+id+'.png'});
 console.log('Starting computer game:',viewport.width,id);
 await page.locator('[data-entry-panel=computer] [data-act='+(/^(chess|janggi)$/.test(id)?'bd-start':'bl-start')+']:not([data-hints])').click();
 await page.locator(/^(chess|janggi)$/.test(id)?'#bd-root':'#bl-cv').waitFor();
 if(id==='janggi')assert.equal(await page.evaluate(()=>entryTest.boardMe()),'h','red Han choice controls the player side');
 assert.equal(await page.locator('.ge-board-entry').count(),0,id+': starts directly from the entry');
 if(await page.locator('#gov [data-bl=close]').count())await page.locator('#gov [data-bl=close]').click();
 await page.evaluate(()=>entryTest.close());
 }
 // A successful invite refreshes the menu asynchronously. Keep this separate
 // from the computer-start checks to avoid racing that intentional redraw.
 await openOpponent('chess');
 await page.locator('[data-friend-id=online] button').click();
 await page.waitForFunction(()=>window.invited);
 assert.deepEqual(await page.evaluate(()=>window.invited),{name:'game_invite',args:{p_kind:'chess',p_to:'online'}});
 await page.evaluate(()=>entryTest.closeBoard());
 assert.deepEqual(errors,[]);await checkSpot(page);await checkSolitaire(page);await page.close();
 }
 console.log('PASS: consistent entry cards at 320/390/1280px, public box and flat screw chooser, five direct board starts and opponent menus, live friend sorting, search, safe names and exact invite recipient');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
