const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const origin = 'https://agit.test';
const group = { id:'10000000-0000-4000-8000-000000000001', name:'간편 요리 레시피', description:'오늘의 요리', member_count:2, is_member:true };

async function swipe(session, x, y, dx, dy = 0) {
  const send = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints:points });
  await send('touchStart', [{x, y}]);
  for (let i = 1; i <= 6; i++) {
    await send('touchMove', [{x:x + dx*i/6, y:y + dy*i/6}]);
  }
  await send('touchEnd', []);
}

for (const store of [false,true]) test('group switches in the same document by swipe, tap and history (Play Store: '+store+')', async () => {
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(12000);page.setDefaultNavigationTimeout(12000);
    const errors=[];
    page.on('pageerror', error => errors.push(error.message));
    const touch = await page.context().newCDPSession(page);
    await page.addInitScript(room => {
      const {is_member,...joined}=room;
      const user = {id:'10000000-0000-4000-8000-000000000002'};
      window.groupCalls = {users:0, homes:[]};
      window.sharedPages=[];
      Object.defineProperty(navigator,'share',{value:async({url})=>window.sharedPages.push(url)});
      window.OjjudaInvite={shareUrl:path=>new URL(path,location.href).href};
      window.groupSession = {user};
      window.supabase = {createClient:() => ({
        auth:{getUser:async()=>{window.groupCalls.users++;return {data:{user}};},getSession:async()=>({data:{session:window.groupSession}}),onAuthStateChange(){}},
        channel:()=>({on(){return this;},subscribe(){return this;},track:async()=>{},untrack:async()=>{},presenceState:()=>({})}),
        removeChannel:async()=>{},
        from:()=>({insert:async()=>({error:null}),select:()=>({eq:()=>({maybeSingle:async()=>({data:{value:'공지'}})})})}),
        schema:()=>({rpc:async()=>({data:[]})}),
        rpc:async(name,args) => {
          if(name==='group_home_sorted')window.groupCalls.homes.push(args.p_mine);
          return {data:name==='group_home_sorted' ? {rooms:[joined],directory:[room],invitations:[]} :
            args?.p_action==='rooms'?[room]:args?.p_action==='preview_link'?{group_name:room.name}:[]};
        }
      })};
      window.OjjudaGetClient=async()=>window.ojjudaSupabase ||= window.supabase.createClient();
    }, group);
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/world.html') {
        // Render the real screen and install the production gesture handlers without starting account bootstrap.
        let html = fs.readFileSync(path.join(root,'world.html'),'utf8')
          .replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/g,(tag,src) =>
            /app\/world\/world-(?:group-tab|together-tab|navigation|themes)\.js|shared\/viewport\/mobile-viewport\.js|shared\/pwa\/(?:app-identity|play-store-scope)\.js|features\/arcade\/library\.js|features\/home\/(?:agit-hub|agit-sky|party-rooms)\.js|shared\/share\/page-share\.js|features\/arcade\/arcade-rooms\.js/.test(src) ? tag : '')
          .replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";','const screwGame={};');
        const boot = html.indexOf('j1(()=>H());gm(');
        assert.ok(boot > 0);
        html = html.slice(0,boot) + '$.coins=127;D.online=true;D.user=window.groupSession.user;D.parkGuest=false;S=await window.OjjudaGetClient();window.revokeGroupAccount=()=>invalidateWorldAuth();gm();my();' + html.slice(html.indexOf('</script>',boot));
        return route.fulfill({contentType:'text/html', body:html});
      }
      const file = path.join(root,url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname);
      return fs.existsSync(file) && fs.statSync(file).isFile() ? route.fulfill({path:file}) : route.abort();
    });
    await page.goto(origin + '/world.html?tab=hub'+(store?'&play_store=1':''));
    await page.evaluate(()=>{window.testDocument=document;});
    const chrome=()=>page.evaluate(()=>['.topbar','.bottomnav'].map(sel=>{
      const el=document.querySelector(sel),r=el.getBoundingClientRect();
      return [r.x,r.y,r.width,r.height,getComputedStyle(el).backgroundColor];
    }));
    const hubChrome=await chrome();
    async function checkWallet(){
      const wallet=page.locator('.topbar .coinpill');
      assert.ok(await wallet.isVisible());
      assert.equal(await wallet.locator('.ojjuda-service-amount').textContent(),'127');
    }
    await checkWallet();
    await page.locator('.bottomnav [data-tab=group][aria-current]').waitFor();
    assert.equal(await page.locator('.bottomnav [data-tab=group]').count(),1);
    assert.equal(await page.locator('.bottomnav [data-tab]').count(),4);

    async function slideWorld(from, dx) {
      const box = await page.locator('.bottomnav [data-tab='+from+']').boundingBox();
      await swipe(touch, dx<0 ? 285 : 100,box.y+box.height/2,dx);
    }
    const groups=page.locator('#world-group-tab');
    async function slideGroups(dx) {
      const box = await groups.locator('.group-card').first().boundingBox();
      await swipe(touch, dx<0 ? 285 : 100, box.y+24, dx);
    }
    await groups.locator('.group-card').first().waitFor();
    const hero = await groups.locator('agit-sky[directory]').boundingBox();
    await swipe(touch,285,Math.max(80,hero.y+25),-155);
    await page.waitForURL(url=>url.pathname==='/world.html'&&url.searchParams.get('tab')==='arcade');
    await page.locator('.bottomnav [data-tab=group]').tap();
    await page.waitForURL(url=>url.pathname==='/world.html'&&url.searchParams.get('tab')==='group');
    const card = groups.locator('.group-card').first();
    await card.waitFor();
    assert.deepEqual(await chrome(),hubChrome);
    await checkWallet();
    assert.equal(await groups.locator('iframe,.group-main-nav,.top,#group-service-notice').count(),0);
    assert.equal(await groups.evaluate(el=>el.ownerDocument===window.testDocument),true);
    const groupRequests=()=>page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname.startsWith('/groups/')).length);
    const firstLoad=await groupRequests();
    assert.ok(await groups.locator('.directory-lobby').isVisible());
    assert.ok(await page.locator('.topbar [data-share-page=groups]').isVisible());
    await page.locator('.topbar [data-share-page=groups]').tap();
    await groups.getByRole('button',{name:'그룹 목록 공유'}).tap();
    assert.deepEqual(await page.evaluate(()=>window.sharedPages),[origin+'/groups/',origin+'/groups/']);
    for(const dark of [true,false]){
      await page.emulateMedia({colorScheme:dark?'dark':'light'});
      // Embedded groups use the party palette in both OS modes.
      await page.waitForFunction(isDark=>{
        const html=document.documentElement,host=document.querySelector('#world-group-tab'),main=host.shadowRoot.querySelector('main');
        const card=main.querySelector('.group-card'),token=(el,k)=>getComputedStyle(el).getPropertyValue(k).trim();
        const probe=document.createElement('span');probe.style.color='var(--accent)';card.append(probe);
        const roomAccent=getComputedStyle(probe).color;probe.remove();
        return getComputedStyle(card.querySelector('.group-card-footer .primary')).backgroundColor===roomAccent &&
          (html.dataset.theme==='dark')===isDark && token(main,'--accent')==='#d4b382' && token(main,'--paper')==='#fffaf2' &&
          getComputedStyle(host).backgroundColor==='rgb(243, 234, 220)';
      },dark);
    }
    await card.waitFor();
    for (const width of [320,390,750,1280]) {
      await page.setViewportSize({width,height:844});
      if(width<900)await page.waitForFunction(()=>Math.abs(document.querySelector('#world-group-tab').getBoundingClientRect().bottom-document.querySelector('.bottomnav').getBoundingClientRect().top)<2);
      const frameBox=await page.locator('#world-group-tab').boundingBox(),nav=await page.locator('.bottomnav').boundingBox();
      assert.ok(frameBox.height>400 && (width>=900 || frameBox.y+frameBox.height<=nav.y+3),JSON.stringify({frameBox,nav}));
      const size = await groups.evaluate(host => {
        const pos = s => host.shadowRoot.querySelector(s).getBoundingClientRect();
        return {controls:pos('.directory-toolbar').bottom-pos('.group-directory-hero').top,
          width:document.documentElement.scrollWidth, searchY:pos('#directory-query').y,sortY:pos('.directory-sort').y,
          cardTitle:parseFloat(getComputedStyle(host.shadowRoot.querySelector('.group-card h3')).fontSize)};
      });
      assert.ok(size.controls <= 122, width+'px directory controls occupy two rows');
      assert.ok(Math.abs(size.searchY-size.sortY)<6);
      assert.ok(size.cardTitle>=16 && size.cardTitle<=20);
      assert.ok(size.width<=width);
    }
    await page.setViewportSize({width:390,height:844});
    // The world keeps the same wide banner cards as the group screen on its own;
    // no Agit stylesheet may fold the picture back into a small side box.
    const banner=await groups.evaluate(host=>{
      const root=host.shadowRoot,card=root.querySelector('.group-card'),
        cover=card.querySelector('.group-card-cover'),art=card.querySelector('.group-artwork'),
        heading=card.querySelector('.group-card-heading');
      return {position:getComputedStyle(art).position,radius:getComputedStyle(card).borderRadius,
        cover:cover.getBoundingClientRect(),art:art.getBoundingClientRect(),heading:heading.getBoundingClientRect()};
    });
    assert.equal(banner.position,'absolute','the picture fills the card banner');
    assert.equal(banner.radius,'16px');
    assert.ok(banner.cover.height>=70&&Math.abs(banner.cover.height-banner.art.height)<1,'the picture fills the banner height');
    assert.ok(banner.art.width>=banner.cover.width*0.4,'the picture keeps the wide banner share');
    assert.ok(banner.heading.width>banner.cover.width*0.5,'the name keeps the wide banner row');
    await groups.locator('[data-sort=members]').click();
    assert.equal(await groups.locator('[data-sort=members]').getAttribute('aria-pressed'),'true');
    const search = await groups.locator('#directory-query').boundingBox();
    await swipe(touch,search.x+20,search.y+16,130);
    assert.equal(new URL(page.url()).searchParams.get('tab'),'group');
    const create = groups.locator('[data-action=create]');
    await create.click();
    await groups.locator('dialog[open]').waitFor();
    assert.equal(await groups.locator('dialog:modal').count(),1);
    await swipe(touch,275,390,-145);
    assert.equal(new URL(page.url()).searchParams.get('tab'),'group');
    await groups.locator('dialog[open] [data-close]').click();
    await page.waitForFunction(()=>!document.getElementById('world-group-tab').shadowRoot.querySelector('dialog[open]') && !history.state?.ojjudaGroupDialog);
    const nextTab='arcade';
    const adjacent=page.locator('.bottomnav [data-tab='+nextTab+']');
    const adjacentSelected=page.locator('.bottomnav [data-tab='+nextTab+'][aria-current]');
    await slideGroups(-155);
    await page.waitForURL(url=>url.searchParams.get('tab')==='arcade');
    await adjacentSelected.waitFor();
    assert.equal(await page.locator('.arcade-ranking-entry').isVisible(),true);
    assert.equal(await page.locator('[data-arcade-games=all]').count(),1);
    assert.equal(await page.locator("[data-arcade-games=all] .arcade-players").count(),await page.locator("[data-arcade-games=all] .gbtn").count());
    assert.equal(await page.locator("[data-basic-game=matgo]:visible,[data-basic-game=photo_ttang]:visible").count(),2);
    const party=page.locator("[data-basic-game=drinking]:visible");
    assert.equal(await party.count(),1);
    assert.equal(new URL(await party.getAttribute('href'),page.url()).pathname,'/features/arcade/party.html');
    await checkWallet();
    await page.locator('.as-actions button:last-child').tap();
    await page.getByRole('button',{name:'막고 즐겨찾기',exact:true}).tap();
    await page.locator('.arcade-organize footer button:last-child').tap();
    assert.equal(await page.locator('[data-arcade-games=all] > :first-child').getAttribute('data-basic-game'),'matgo');
    await page.goBack();
    await card.waitFor();
    assert.equal(await groups.locator('[data-sort=members]').getAttribute('aria-pressed'),'true');
    await adjacent.tap();
    await adjacentSelected.waitFor();
    await page.goBack();
    await card.waitFor();
    await page.goForward();
    await adjacentSelected.waitFor();
    {
      await page.locator('.bottomnav [data-tab=my]').tap();
      await page.locator('.bottomnav [data-tab=my][aria-current]').waitFor();
      await adjacent.tap();
      await adjacentSelected.waitFor();
    }
    await slideWorld(nextTab,155);
    await page.waitForURL(url=>url.searchParams.get('tab')==='group');
    await card.waitFor();
    await page.locator('.bottomnav [data-tab=group]').tap();
    await page.waitForURL(url=>url.searchParams.get('tab')==='group');
    assert.equal(await page.evaluate(()=>window.testDocument===document),true);
    assert.equal(await groupRequests(),firstLoad);
    await page.goto(origin + '/groups/');
    await page.waitForURL(url=>url.pathname==='/world.html'&&url.searchParams.get('tab')==='group');
    await card.waitFor();
    await adjacent.tap();
    await adjacentSelected.waitFor();
    await page.evaluate(()=>window.revokeGroupAccount());
    assert.equal(await groups.count(),0,'sign-out clears a hidden private group board');
    await page.goto(origin+'/groups/?ref='+group.id+'#room='+group.id);
    await groups.locator('.group-room-hero').waitFor();
    assert.equal(new URL(page.url()).pathname,'/world.html');
    assert.equal(new URL(page.url()).searchParams.get('ref'),group.id);
    assert.equal(new URL(page.url()).hash,'#room='+group.id);
    assert.equal(await page.locator('.topbar [data-share-page=groups]').isVisible(),false,'the room has a single invitation entry');
    await page.goBack();
    await groups.locator('.group-directory-hero').waitFor();
    assert.equal(new URL(page.url()).hash,'');
    await page.goForward();
    await groups.locator('.group-room-hero').waitFor();
    assert.equal(new URL(page.url()).hash,'#room='+group.id);
    // A visible shadow-root headline, back and more targets must fit the actual
    // viewport (a present but clipped node is not a usable control).
    for (const width of [320,360,390,674]) {
      await page.setViewportSize({width,height:844});
      const layout=await groups.locator('.group-room-hero').evaluate(hero=>{
        const r=hero.getBoundingClientRect();
        const nodes=[hero.querySelector('h1'),hero.querySelector('.room-back'),hero.querySelector('.room-more-toggle')];
        return {hero:r.toJSON(),fullWidth:hero.querySelector('.hero-top').getBoundingClientRect().width>=r.width-2,visible:nodes.map(n=>{
          const b=n.getBoundingClientRect(),hit=n.getRootNode().elementFromPoint(b.x+b.width/2,b.y+b.height/2);
          return b.height>=20&&b.width>0&&b.top>=r.top&&b.bottom<=r.bottom+1&&b.left>=r.left&&b.right<=r.right+1&&(hit===n||n.contains(hit));
        })};
      });
      assert.deepEqual(layout.visible,[true,true,true],JSON.stringify(layout));
      assert.ok(layout.fullWidth,'the header spans the group card even if its cover fails');
      const controls=await groups.locator('.room-toolbar .view button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
      assert.ok(controls.every((r,i)=>r.height>=44&&(!i||r.left>=controls[i-1].right+4)),'view controls have distinct touch targets');
    }
    await page.setViewportSize({width:390,height:844});
    // The room's secondary actions live behind one ··· menu.
    const roomMenu=groups.locator('[data-action=room-menu]');
    await roomMenu.tap();
    assert.equal(await roomMenu.getAttribute('aria-expanded'),'true');
    await groups.getByRole('menuitem',{name:'그룹원용 링크 공유'}).waitFor();
    await groups.getByRole('menuitem',{name:'가입 초대 링크',exact:true}).waitFor();
    await groups.getByRole('menuitem',{name:'새로고침'}).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await roomMenu.getAttribute('aria-expanded'),'false');
    assert.equal(await groups.locator('#room-more-menu').isVisible(),false);
    await roomMenu.tap();
    await groups.locator('.group-room-hero').tap({position:{x:120,y:40}});
    assert.equal(await groups.locator('#room-more-menu').isVisible(),false,'a tap on the banner closes the menu');
    for(const [width,height] of [[674,468],[390,844]]){
      await page.setViewportSize({width,height});
      const searchButton=groups.locator('[data-group-search="posts"] button[type=submit]');
      await searchButton.scrollIntoViewIfNeeded();
      await groups.locator('#search').fill('요리');
      await searchButton.tap();
      assert.equal(await groups.locator('dialog[open]').count(),0,'the center of the search button stays usable');
      await groups.getByText('검색한 글이나 일정이 없어요.').waitFor();
      await groups.locator('[data-action=compose]').tap();
      await groups.locator('dialog[open] #composer').waitFor();
      await groups.locator('dialog[open] [data-close]').tap();
      await page.waitForFunction(()=>!document.querySelector('#world-group-tab').shadowRoot.querySelector('dialog[open]'));
    }
    await adjacent.tap();
    assert.equal(new URL(page.url()).hash,'');
    await page.locator('.bottomnav [data-tab=group]').tap();
    await groups.locator('.group-directory-hero').waitFor();
    assert.equal(new URL(page.url()).hash,'');
    // A room opened from the list keeps its way back after another tab visit.
    await groups.locator('[data-room]').first().tap();
    await groups.locator('.group-room-hero').waitFor();
    assert.equal(new URL(page.url()).hash,'#room='+group.id);
    await page.locator('.bottomnav [data-tab=group]').tap();
    await groups.locator('.group-directory-hero').waitFor();
    await groups.locator('[data-room]').first().tap();
    await groups.locator('.group-room-hero').waitFor();
    assert.equal(new URL(page.url()).hash,'#room='+group.id);
    await groups.getByRole('button',{name:'그룹 목록으로'}).tap();
    await groups.locator('.group-directory-hero').waitFor();
    assert.equal(new URL(page.url()).hash,'','the list button never drops to the tab visited between');
    assert.equal(new URL(page.url()).searchParams.get('tab'),'group');
    await page.goto(origin+'/groups/#invite='+group.id);
    await groups.getByRole('dialog',{name:'그룹 초대'}).waitFor();
    assert.equal(new URL(page.url()).pathname,'/world.html');
    if(!store){
      const openColdDirectory=async(switchAccount)=>{
        let release;
        const assets=new Promise(resolve=>{release=resolve;});
        const waitForAssets=async route=>{await assets;await route.fallback();};
        await page.route('**/groups/app.js*',waitForAssets);
        try{
          await page.goto(origin+'/world.html?tab=hub',{waitUntil:'domcontentloaded'});
          await groups.locator('[data-group-loading]').waitFor();
          await page.waitForFunction(()=>window.groupCalls.users===1);
          assert.deepEqual(await page.evaluate(()=>window.groupCalls.homes),[],'no private read before the board checks the current session');
          if(switchAccount)await page.evaluate(()=>{window.groupSession=null;});
        }finally{release();}
        if(switchAccount){
          await groups.getByRole('link',{name:/로그인 · 가입/}).waitFor();
          assert.deepEqual(await page.evaluate(()=>window.groupCalls.homes),[],'no private content after the session is cleared during loading');
        }else{
          await groups.getByRole('heading',{name:group.name}).waitFor();
          await groups.locator('.mine-toggle').tap();
          await groups.locator('.mine-toggle[aria-pressed="true"]').waitFor();
          await groups.getByRole('heading',{name:group.name}).waitFor();
          assert.deepEqual(await page.evaluate(()=>window.groupCalls),{users:1,homes:[false,true]},'one member check, one directory read and one explicit filter');
        }
        await page.unroute('**/groups/app.js*',waitForAssets);
      };
      await openColdDirectory(false);
      await groups.getByRole('button',{name:'함께 게임하기'}).tap();
      await page.locator('#party-room-panel[open]').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('#party-room-panel').waitFor({state:'hidden'});
      await page.evaluate(()=>{window.testDocument=document;});
      for(const input of ['tap','keyboard']){
        const together=page.getByRole('link',{name:'오쭈다 나들이',exact:true});
        if(input==='tap')await together.tap();else await together.press('Enter');
        await page.locator('.bottomnav .agit-together-link[aria-current=page]').waitFor();
        const map=page.frameLocator('#world-together-tab');
        await map.locator('#kinds [data-kind=date]').click();
        await map.locator('#q').fill('서울');
        await map.locator('.space-map button').last().click();
        assert.equal(await map.locator('.canvas').isVisible(),false);
        await map.locator('.space-map button').first().click();
        assert.equal(await map.locator('.canvas').isVisible(),true);
        assert.equal(await map.locator('#q').inputValue(),'서울');
        assert.equal(await map.locator('#kinds [aria-pressed=true]').textContent(),'데이트');
        assert.equal(await map.locator('header').isVisible(),false);
        assert.deepEqual(await chrome(),hubChrome);
        await checkWallet();
        assert.equal(await page.locator('.topbar [data-notifications-open]').count(),1);
        assert.equal(await page.locator('.topbar .ojjuda-service-invite').count(),1);
        assert.equal(await page.locator('.bottomnav > *').count(),4);
        assert.ok(await page.evaluate(()=>window.testDocument===document));
        await map.locator('#outing-picks').click();
        const sheet=map.locator('dialog.op-sheet[open]');
        await sheet.waitFor();
        await page.waitForFunction(()=>history.state?.ojjudaWorldHistory?.overlay===true);
        if(input==='tap'){
          // A pending save or rejected discard must keep the sheet open.
          await sheet.evaluate(d=>d.addEventListener('cancel',e=>e.preventDefault(),{once:true}));
          await page.goBack();
          await page.waitForFunction(()=>history.state?.ojjudaWorldHistory?.overlay===true);
          assert.ok(await sheet.isVisible());
          await page.goBack();
        }else await sheet.locator('.op-header button').click();
        await sheet.waitFor({state:'detached'});
        await page.waitForFunction(()=>history.state?.ojjudaWorldHistory?.overlay===false);
        assert.equal(await map.locator('#q').inputValue(),'서울');
        assert.equal(await map.locator('#kinds [aria-pressed=true]').textContent(),'데이트');
        await page.goBack();await page.locator('.bottomnav [data-tab=group][aria-current]').waitFor();
        assert.equal(await page.locator('#world-together-tab').count(),0);
      }
      await openColdDirectory(true);
    }
    // Cross the map panel in both directions without changing the Agit document.
    await page.goto(origin + '/world.html?tab=arcade'+(store?'&play_store=1':''));
    await page.locator('.bottomnav [data-tab=arcade][aria-current]').waitFor();
    for (const [from, dx, to] of [['arcade',-155,'my'],['my',155,'arcade']]) {
      await slideWorld(from,dx);
      await page.frameLocator('#world-together-tab').locator('#kinds').waitFor();
      await swipe(touch,dx < 0 ? 285 : 100,100,dx);
      await page.locator('.bottomnav [data-tab='+to+'][aria-current]').waitFor();
    }
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
});
