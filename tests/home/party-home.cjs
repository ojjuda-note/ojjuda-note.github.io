const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
// Pages may extract inline runtime scripts from world.html; use the source for the browser fixture.
const root = path.resolve(__dirname,'../..');
const read = file=>fs.readFileSync(path.join(root,file),'utf8');
const screen = async (browser,guest=false,params='')=>{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:params?.includes('guideCapture')?3:1});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message,e.stack?.split('\n')[1])});
  page.setDefaultTimeout(5000);
  await page.route('**/*',route=>{
    const url = new URL(route.request().url());
    if(params?.includes('guideCapture')&&url.hostname==='api.open-meteo.com') return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{current:{temperature_2m:3,weather_code:2}}});
    if(url.origin!=='https://agit.test') return route.abort();
    if(url.pathname==='/world.html') {
      let html=read('world.html').replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/g,(tag,src)=>
        /app\/world\/world-(?:navigation|themes|group-tab|together-tab)\.js|shared\/art\/cozy-scenes\.js|shared\/viewport\/mobile-viewport\.js|shared\/pwa\/(?:app-identity|play-store-scope)\.js|features\/arcade\/(?:arcade-rooms|library)\.js|features\/home\/(?:agit-hub|party-rooms|party-home|party-spaces|stack-week)\.js/.test(src)?tag:'');
      const boot=html.indexOf('j1(()=>H());gm(');
      assert.ok(boot>0);
      html=html.slice(0,boot)+`
        window.calls=[];window.saves=0;window.matchRooms=[{kind:'yut',title:'같이 한 판',host_name:'테스트',room_no:3210,players:1,capacity:4,native:true,status:'waiting'}];
        S={rpc:async(name,args)=>{
          calls.push([name,args?.p_action]);
          if(name==='group_home_sorted'&&new URL(location.href).searchParams.has('guideCapture')){const room={id:'10000000-0000-4000-8000-000000000001',name:'우리 그룹',member_count:5};return {data:{rooms:[room],directory:[{...room,is_member:true}]}};}
          if(name==='group_home_sorted')return {data:{rooms:[
            {id:'10000000-0000-4000-8000-000000000001',name:'우리 그룹',member_count:5},
            {id:'10000000-0000-4000-8000-000000000002',name:'산책 모임'},
            {id:'10000000-0000-4000-8000-000000000003',name:'비공개 그룹',age_eligible:false}],
            directory:[
            {id:'10000000-0000-4000-8000-000000000001',name:'우리 그룹',is_member:true},
            {id:'10000000-0000-4000-8000-000000000004',name:'공개 모임',description:'함께 산책하고 이야기하는 모임',is_member:false,member_count:8},
            {id:'10000000-0000-4000-8000-000000000005',name:'연령 제한',is_member:false,age_eligible:false},
            {id:'10000000-0000-4000-8000-000000000006',name:'삭제 중',is_member:false,deleting:true},
            {id:'10000000-0000-4000-8000-000000000007',name:'긴 모임 이름도 화면을 벗어나지 않아요',is_member:false,password_required:true}]}};
          if(name==='agit_stack_week')return {data:{week:'2026-12-14',players:2,best:4,top:9,place:2}};
          return {data:{ok:true,rooms:name==='arcade_room_service'?matchRooms:[]}};
        },from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null})})}),update:()=>({eq:async()=>{saves++;return {error:null}}}),insert:async()=>({error:null})})};
        $.coins=127;
        D.parkGuest=${guest};D.online=!D.parkGuest; D.user=D.online?{id:'party-test'}:null;
        if(D.user)X1(D.user.id,$);
        window.inspectParty={draw:H,hub:refreshAgitHub,today:()=>$.settings.agitHub?.stamps,tab:tab=>sr.tab({tab,party:true})};
        gm();bm=true;my();
      `+html.slice(html.indexOf('</script>',boot));
      return route.fulfill({contentType:'text/html',body:html});
    }
    const file=path.join(root,url.pathname==='/agit2/'?'/agit2/index.html':url.pathname);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
    return route.fulfill({path:file});
  });
  await page.goto('https://agit.test/world.html'+(params===null?'':'?tab=hub'+params));
  if(params===null)return {page,errors};
  await page.locator('[data-party-home]').waitFor();
  await page.locator('.party-scene').evaluate(img=>img.decode());
  return {page,errors};
};
  const {test,before,after}=require('node:test');
  let browser;
  before(async()=>{browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});});
  after(async()=>{await browser?.close()});
  async function open(t,...args) {
    const {page,errors}=await screen(browser,...args);
    t.after(async()=>{await page.close();assert.deepEqual(errors,[])});
    return page;
  }
  test('Member entry without a tab opens the group directory',async t=>{
    const page=await open(t,false,null);
    await page.locator('#world-group-tab agit-sky[directory] time').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('tab'),'group');
    assert.ok(await page.getByRole('button',{name:'미션·도장'}).isVisible());
    await page.getByRole('button',{name:'함께 게임하기'}).click();
    await page.locator('[data-party-home]').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('tab'),'hub');
  });
  test('Main actions fit above navigation and retain 4 destinations',async t=>{
    const page=await open(t);
    for(const [width,height] of [[320,568],[360,740],[375,700],[390,844],[412,815],[430,932],[520,740],[768,1024],[900,740],[1280,720],[1280,800],[1440,900]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      const layout=await page.evaluate(()=>{
        const nav=document.querySelector(innerWidth<900?'.bottomnav':'.sidenav');
        const rect=el=>el.getBoundingClientRect();
        return {
          scroll:document.documentElement.scrollWidth, height:document.documentElement.scrollHeight,
          bottom:rect(document.querySelector('.party-meeting')).bottom,
          limit:innerWidth<900?rect(nav).top:innerHeight, count:nav.querySelectorAll('[data-tab]').length,
          controls:[...document.querySelectorAll('.party-start button,.party-meeting,.party-tools>*')].every(el=>rect(el).height>=44&&el.scrollWidth<=el.clientWidth+1)
        };
      });
      assert.ok(layout.controls && layout.count===4 && layout.scroll===width && layout.bottom<=layout.limit,`${width} x ${height} ${JSON.stringify(layout)}`);
    }
  });
  test('Merged home shows only a verified joined group and the shortcut opens that group',async t=>{
    const page=await open(t);
    const meetings=page.locator('.party-meeting');
    await meetings.first().waitFor();
    assert.equal(await meetings.count(),4);
    assert.deepEqual(await meetings.locator('strong').allTextContents(),['우리 그룹','산책 모임','공개 모임','긴 모임 이름도 화면을 벗어나지 않아요']);
    assert.equal(await page.locator('.party-games,.party-game').count(),0);
    assert.match(await meetings.nth(2).innerText(),/가입 가능 · 8명/);
    assert.equal(await page.getByText('비공개 그룹').count(),0);
    assert.equal(await page.getByText('연령 제한').count(),0);
    assert.equal(await meetings.first().getAttribute('data-v'),'10000000-0000-4000-8000-000000000001');
    assert.match(await meetings.nth(2).innerText(),/함께 산책하고 이야기하는 모임/);
    assert.equal(await page.locator('.party-meeting-art img').count(),4);
    await page.evaluate(()=>{inspectParty.draw();inspectParty.hub();});
    assert.equal(await meetings.first().getAttribute('data-v'),'10000000-0000-4000-8000-000000000001');
    assert.equal(await page.evaluate(()=>calls.filter(([name])=>name==='group_home_sorted').length),1);
    await page.evaluate(()=>{window.OjjudaGroupTab={sync(){},roomHash(){return '';},openRoom(id){window.openedGroup=id;},openDirectory(query){window.openedDirectory=query;},openCreate(){window.openedCreate=true;}};});
    await meetings.first().click();
    assert.equal(await page.evaluate(()=>window.openedGroup),'10000000-0000-4000-8000-000000000001');
    assert.equal(await page.locator('.bottomnav [data-tab=hub][aria-current]').count(),1);
    await page.evaluate(()=>inspectParty.tab('hub'));
    await page.locator('.party-meeting').first().waitFor();
    await meetings.nth(1).click();
    assert.equal(await page.evaluate(()=>window.openedGroup),'10000000-0000-4000-8000-000000000002');
    await page.evaluate(()=>inspectParty.tab('hub'));
    await meetings.nth(2).click();
    assert.equal(await page.evaluate(()=>window.openedDirectory),'공개 모임');
    await page.evaluate(()=>inspectParty.tab('hub'));
    await page.locator('[data-act=party-group-create]').click();
    assert.equal(await page.evaluate(()=>window.openedCreate),true);
  });
  test('Pending group skeleton is removed on empty and on error; next action remains accessible',async t=>{
    const page=await open(t);
    await page.locator('.party-meeting').first().waitFor();
    await page.evaluate(()=>{OjjudaPartyHome.sync('loading-fixture',()=>new Promise(resolve=>{window.finishGroupLoad=resolve;}));});
    await page.locator('.party-meetings .oj-skeleton').waitFor();
    assert.equal(await page.locator('.party-meetings').getAttribute('aria-busy'),'true');
    await page.evaluate(()=>finishGroupLoad({data:{rooms:[],directory:[]}}));
    await page.locator('.party-meetings').getByRole('button',{name:'모임 만들기'}).waitFor();
    assert.equal(await page.locator('.party-meetings .oj-skeleton').count(),0);
    assert.equal(await page.locator('.party-meetings').getAttribute('aria-busy'),null);
    await page.evaluate(()=>OjjudaPartyHome.sync('error-fixture',()=>Promise.reject(new Error('offline'))));
    await page.locator('.party-meetings').getByRole('button',{name:'모임 다시 확인'}).waitFor();
    assert.equal(await page.locator('.party-meetings .oj-skeleton').count(),0);
    assert.equal(await page.locator('ojjuda-app-switcher').count(),0);
  });
  test('Four joined rooms without membership flags take priority over the directory',async t=>{
    const page=await open(t);
    await page.evaluate(()=>{
      const rooms=[1,2,3,4].map(n=>({id:'10000000-0000-4000-8000-00000000000'+n,name:'그룹 '+n}));
      localStorage.setItem('ojjuda:agit:last-group:four',rooms[2].id);
      OjjudaPartyHome.sync('four',async()=>({data:{rooms,directory:[
        {...rooms[0],is_member:false},{id:'10000000-0000-4000-8000-000000000005',name:'공개 모임',is_member:false}
      ]}}));
    });
    const cards=page.locator('.party-meeting');
    await cards.first().getByText('그룹 3',{exact:true}).waitFor();
    assert.equal(await cards.count(),4);
    assert.deepEqual(await cards.locator('strong').allTextContents(),['그룹 3','그룹 1','그룹 2','그룹 4']);
    assert.equal(await cards.filter({hasText:'내 그룹'}).count(),4);
  });
  test('Account changes discard old meeting names and ignore delayed responses',async t=>{
    const page=await open(t);
    await page.locator('.party-meeting').first().waitFor();
    await page.evaluate(()=>{
      OjjudaPartyHome.sync('another-account',()=>new Promise(resolve=>{window.releaseGroups=resolve;}));
    });
    assert.equal(await page.locator('.party-meeting').count(),0);
    assert.equal(await page.locator('[data-party-group-preview]').count(),0);
    await page.evaluate(()=>{
      OjjudaPartyHome.sync(null);
      releaseGroups({data:{rooms:[{id:'10000000-0000-4000-8000-000000000009',name:' 늦은 결과'}],directory:[]}});
    });
    assert.equal(await page.locator('.party-meeting').count(),0);
    assert.match(await page.locator('[data-party-meetings]').innerText(),/로그인하면 모임/);
  });
  test('One discoverable meeting fills the available width and the party room is secondary',async t=>{
    const page=await open(t);
    await page.evaluate(()=>OjjudaPartyHome.sync('single-fixture',()=>Promise.resolve({data:{rooms:[],directory:[{id:'10000000-0000-4000-8000-000000000007',name:'주말 모임',description:'함께 시간을 보내요',is_member:false,member_count:1}]}})));
    await page.locator('.party-meeting').getByText('주말 모임').waitFor();
    const layout=await page.evaluate(()=>{const rect=s=>document.querySelector(s).getBoundingClientRect();
      return {width:rect('.party-meeting').width,container:rect('.party-meetings').width,top:rect('.party-meetings').top,party:rect('.party-hero').top};
    });
    assert.equal(layout.width,layout.container);
    assert.ok(layout.top<layout.party);
    if(process.env.AGIT_PREVIEW_SCREENSHOT)await page.screenshot({path:process.env.AGIT_PREVIEW_SCREENSHOT,fullPage:true});
  });
  test('Member is stamped once, recent selections prefill the game and never auto-submit',async t=>{
    const page=await open(t);
    await page.evaluate(()=>{
      inspectParty.draw();inspectParty.hub();
      window.OjjudaTankGame={open:()=>window.openedTank=true};
      inspectParty.tab('arcade');
      document.querySelector('.space-arcade [data-v=tank]').click();
      if(!window.openedTank) throw Error('Tank did not start');
      inspectParty.tab('hub');inspectParty.hub();
    });
    assert.deepEqual(await page.evaluate(()=>[inspectParty.today().length,saves]),[1,1]);
    assert.equal(await page.locator('.party-game').count(),0);
    await page.locator('.party-primary').click();
    assert.equal(await page.locator('#arcade-room-form select[name=kind]').inputValue(),'tank');
    assert.equal(await page.locator('#arcade-room-form select[name=kind]').evaluate(el=>el===document.activeElement),true);
    assert.equal(await page.locator('#arcade-room-form [name=title]').inputValue(),'탱크게임 같이 한 판 해요');
    assert.equal(await page.evaluate(()=>calls.some(([,action])=>action==='create')),false);
  });
  test('Opening and closing auxiliary panels returns to the lobby, including browser Back',async t=>{
    const page=await open(t);
    await page.locator('[data-party-panel=party-more]').click();
    await page.locator('#party-more [data-party-panel=party-today]').click();
    await page.locator('#agit-missions[open]').waitFor();
    assert.equal(await page.locator('#agit-missions .agit-quest-card').count(),4);
    assert.equal(await page.locator('#agit-missions a[href^="/park/"]').count(),0);
    await page.keyboard.press('Escape');
    await page.locator('[data-party-panel=party-more]').click();
    await page.locator('[data-party-week]').click();
    await page.locator('#agit-competition[open]').waitFor();
    await page.locator('#party-today [data-party-close]').click();
    await page.locator('[data-party-browse]').click();
    await page.locator('#party-room-panel[open] [data-room="3210"]').first().waitFor();
    await page.waitForFunction(()=>history.state?.ojjudaWorldHistory?.overlay===true);
    await page.goBack();
    await page.locator('#party-room-panel').waitFor({state:'hidden'});
    await page.locator('.party-primary').waitFor();
  });
  test('An explicit invitation takes priority over other login prompts and never joins by itself',async t=>{
    const page=await open(t,false,'&partyRoom=3210');
    await page.locator('#party-room-panel[open] [data-room="3210"]').first().waitFor();
    assert.equal(await page.locator('[data-room-search]').inputValue(),'#3210');
    assert.equal(await page.evaluate(()=>calls.some(([,a])=>a==='join')),false);
    assert.equal(new URL(page.url()).searchParams.has('partyRoom'),false);
  });
  test('Guest quick play, no visit write, no stale private actions, membership only on demand',async t=>{
    const page=await open(t,true,'&play_store=1');
    await page.evaluate(()=>{window.__agitMobile19=true;});
    assert.equal(await page.locator('[data-party-roof],a[href*="/agit2/"],a[href^="ojjuda://agit-roof"]').count(),0);
    assert.match(await page.locator('.party-activity').innerText(),/미션·도장/);
    assert.equal(await page.locator('.party-game,.party-meeting').count(),0);
    assert.match(await page.locator('[data-party-meetings]').innerText(),/로그인하면 모임/);
    assert.equal(await page.locator('[data-act=party-group],.party-sheet[open],#arcade-room-form').count(),0);
    assert.equal(await page.locator('.party-group-actions .party-find[data-act=party-group-find]').count(),1);
    assert.equal(await page.evaluate(()=>calls.some(([name])=>name==='group_home_sorted')),false);
    assert.match(await page.locator('.party-primary').getAttribute('href'),/auth=login/);
    await page.locator('[data-party-browse]').click();
    await page.locator('.party-room-login').waitFor();
    assert.equal(await page.evaluate(()=>saves),0);
    assert.equal(await page.locator('[data-v=drinking],[data-v=matgo]').count(),0);
  });

  test('Arcade distinguishes full waiting rooms from open seats and filtered results',async t=>{
    const page=await open(t);
    await page.setViewportSize({width:320,height:640});
    await page.evaluate(()=>{
      matchRooms.push({...matchRooms[0],room_no:3211,players:4,title:'정원이 찬 방'});
      inspectParty.tab('arcade');
    });
    await page.locator('.space-nav button').nth(1).tap();
    const lobby=page.locator('.space-arcade');
    await page.evaluate(()=>dispatchEvent(new Event('ojjuda:arcade-rooms-changed')));
    const full=lobby.locator('[data-room="3211"]');
    await full.waitFor();
    assert.equal(await full.isDisabled(),true);
    assert.equal(await full.innerText(),'만석');
    assert.equal(await lobby.locator('[data-room="3210"]').isEnabled(),true);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await lobby.locator('[data-arcade-action="toggle-available"]').tap();
    assert.equal(await full.count(),0);
    const search=lobby.locator('[data-room-search]');
    await search.fill('3211');
    assert.equal(await lobby.locator('.arcade-room-empty').innerText(),'조건에 맞는 방이 없어요.');
    await search.fill('');
    await lobby.locator('[data-room="3210"]').waitFor();
  });
  test('Arcade search and room switching keep the original game and room actions',async t=>{
    const page=await open(t);
    await page.evaluate(()=>inspectParty.tab('arcade'));
    const input=page.locator('.space-tools input');
    await input.fill('ㅌ ㅆㄱ');
    assert.equal(await page.locator('.space-arcade .gbtn:visible').count(),1);
    assert.match(await page.locator('.space-arcade .gbtn:visible').innerText(),/탑 쌓기/);
    assert.equal(await page.locator('.as-recent:visible,.game-section-heading:visible').count(),0);
    await input.fill('1명');
    assert.equal(await page.locator('.space-arcade .gbtn:visible').count(),0);
    await input.press('Escape');
    assert.equal(await input.inputValue(),'');
    await input.fill('탑쌓기');
    const games=page.locator('.space-arcade .gbtn:visible');
    assert.equal(await games.count(),1);
    assert.match(await games.innerText(),/탑 쌓기/);
    await page.locator('.space-nav button').nth(1).click();
    await page.locator('.space-arcade [data-room="3210"]').first().waitFor();
    assert.equal(await games.count(),0);
    await page.locator('.space-nav button').first().click();
    assert.equal(await games.count(),1);
    await input.fill('');
    assert.ok(await games.count()>10);
    await page.locator('.space-tools button').click();
    await page.locator('.space-arcade .space-empty').waitFor();
    await page.locator('.space-tools button').click();
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:720});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
  });
  test('Settings search filters Agit app shortcuts and guide links for members and guests',async t=>{
    for(const guest of [false,true]){
      const page=await open(t,guest);
      await page.addScriptTag({url:'/shared/brand/app-directory.js'});
      await page.setViewportSize({width:320,height:568});
      await page.evaluate(()=>inspectParty.tab('my'));
      const root=page.locator('.space-account');
      const field=root.locator('.space-search');
      const directory=root.locator('ojjuda-directory');
      const items=directory.locator('.od-grid > :visible');
      for(const query of ['마음','ㅁㅇ']){
        await field.fill(query);
        assert.equal(await root.locator('.space-empty').isVisible(),false,query);
        assert.equal(await items.count(),1);
        assert.equal(await items.first().getAttribute('href'),'/park/');
        assert.equal(await directory.locator('.od-info').isVisible(),false);
      }
      await field.fill('앱별 사용법');
      assert.equal(await directory.locator('.od-info a:visible').count(),1);
      assert.equal(await directory.locator('.od-grid').isVisible(),false);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await field.fill('없는검색어');
      assert.equal(await directory.isVisible(),false);
      assert.equal(await root.locator('.space-empty').isVisible(),true);
      await field.press('Escape');
      assert.equal(await items.count(),6);
      assert.equal(await directory.locator('.od-info a:visible').count(),3);
    }
  });
  test('Settings search finds control labels without searching private content or opening panels',async t=>{
    for(const guest of [false,true]){
      const page=await open(t,guest);
      await page.setViewportSize({width:320,height:640});
      await page.evaluate(()=>inspectParty.tab('my'));
      const settings=page.locator('.space-account');
      const field=settings.locator('.space-search');
      const opened=()=>settings.locator('details[open]').count();
      const initial=await opened();
      const cases=[['사용법','help'],['친구 신청','notifications']];
      if(!guest)cases.push(['사진 변경','profile'],['ㅎㅈㅅㄱ','profile']);
      for(const [query,key] of cases){
        await field.fill(query);
        assert.equal(await settings.locator('[data-my-group="'+key+'"] summary').isVisible(),true,query);
        assert.equal(await opened(),initial);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      if(!guest){
        await settings.locator('#p-bio').evaluate(el=>el.value='개인내용');
        await field.fill('개인내용');
        assert.equal(await settings.locator('.space-empty').isVisible(),true);
      }
      await field.press('Escape');
      assert.equal(await field.inputValue(),'');
      assert.equal(await opened(),initial);
    }
  });
  test('Settings search reveals nested items without changing preferences',async t=>{
    const page=await open(t);
    await page.evaluate(()=>inspectParty.tab('my'));
    const field=page.locator('.space-account .space-search');
    const profile=page.locator('.my-profile-account');
    assert.equal(await profile.isVisible(),false);
    const account=page.locator('.ojjuda-settings-heading button').filter({hasText:'내 계정'});
    await field.fill('ㄴㄴㅇ');
    assert.equal(await profile.isVisible(),true);
    assert.equal(await account.getAttribute('aria-expanded'),'true');
    await field.press('Escape');
    assert.equal(await account.getAttribute('aria-expanded'),'false');
    await field.fill('닉네임');
    assert.equal(await profile.isVisible(),true);
    await field.fill('해당없음');
    await page.locator('.space-account .space-empty').waitFor();
    await field.fill('');
    assert.equal(await profile.isVisible(),false);
    await page.locator('.ojjuda-settings-heading button').filter({hasText:'내 계정'}).click();
    assert.equal(await profile.isVisible(),true);
  });

async function openDirectory(t,city=false,withGroup=false){
 const page=await open(t);
 if(city) await page.route('https://api.open-meteo.com/**',route=>route.fulfill({json:{current:{temperature_2m:3.4,weather_code:2}}}));
 await page.evaluate(withGroup=>{
   const group={id:'10000000-0000-4000-8000-000000000001',name:'우리 모임',member_count:2};
   window.OjjudaWeather={getState:()=>({kind:'snow',expiresAt:Date.now()+60000})};
   window.OjjudaGetClient=async()=>({auth:{getUser:async()=>({data:{user:{id:'party-test'}}}),getSession:async()=>({data:{session:{user:{id:'party-test'}}}}),onAuthStateChange(){}},
    rpc:async (name,args)=>({data:name==='group_home_sorted'?{rooms:withGroup?[group]:[],directory:withGroup&&!args.p_query?[{...group,is_member:true}]:[],invitations:[]}:[]})});
 },withGroup);
 await page.locator('.bottomnav [data-tab=hub]').click();
 const sky=page.locator('#world-group-tab agit-sky');
 await sky.locator('time').waitFor();
 await page.locator('#world-group-tab #directory-query').waitFor();
 return {page,sky};
}

test('An empty group search can be cleared in one tap without losing the scope or sort',async t=>{
 const {page}=await openDirectory(t,false,true);
 await page.setViewportSize({width:320,height:640});
 const groups=page.locator('#world-group-tab');
 const input=groups.locator('#directory-query');
 const clear=groups.getByRole('button',{name:'검색 지우기',exact:true});
 await groups.locator('[data-sort=members]').tap();
 for(const mine of [false,true]){
   if(mine)await groups.locator('.mine-toggle').tap();
   await input.fill('없는 모임');
   await input.press('Enter');
   await groups.locator('#directory .empty').filter({hasText:/검색.*없어요/}).waitFor();
   assert.equal(await clear.isVisible(),true);
   assert.ok((await clear.boundingBox()).height>=44);
   assert.ok(await groups.evaluate(el=>el.scrollWidth<=el.clientWidth));
   await clear.tap();
   assert.equal(await input.inputValue(),'');
   await groups.locator('#directory .group-card').filter({hasText:'우리 모임'}).waitFor();
   assert.equal(await clear.count(),0);
   assert.equal(await groups.locator('.mine-toggle').getAttribute('aria-pressed'),String(mine));
   assert.equal(await groups.locator('[data-sort=members]').getAttribute('aria-pressed'),'true');
 }
});

test('Directory weather hides permission prompts and keeps manual weather retry functional',async t=>{
 const {page,sky}=await openDirectory(t);
 const button=sky.locator('button'),link=sky.locator('a');
 await page.evaluate(()=>{
   window.retryCount=0;
   window.OjjudaWeather={
     getState:()=>({expiresAt:0}),getStatus:()=>window.weatherStatus,
     retry:()=>new Promise(resolve=>{window.retryCount++;window.finishRetry=resolve;})
   };
 });
 const show=async(action,reason)=>{
   await page.evaluate(status=>{
     window.weatherStatus=status;dispatchEvent(new Event('ojjuda:weatherchange'));
   },{action,reason});
   assert.equal(await sky.locator('small').innerText(),reason);
 };
 await show('settings','오쭈다 라운지 위치 사용이 꺼져 있어요. 위치 설정에서 켜 주세요.');
 assert.equal(await link.innerText(),'위치 설정');assert.ok(await link.isVisible());
 assert.equal(await link.getAttribute('href'),'/world.html?tab=my');assert.ok(await button.isHidden());
 await show('prompt','날씨를 보려면 기기 위치 권한을 허용해 주세요.');
 assert.ok(await link.isHidden());assert.ok(await button.isHidden());
 assert.equal(await page.evaluate(()=>window.retryCount),0);
 await show('retry','날씨를 확인하지 못했어요. 다시 시도해 주세요.');
 assert.equal(await button.innerText(),'날씨 다시 확인');
 await button.click();
 assert.equal(await page.evaluate(()=>window.retryCount),1);
 await show(null,'날씨 확인 중…');
 assert.ok(await button.isDisabled());assert.ok(await button.isVisible());assert.equal(await button.innerText(),'확인 중…');
 await page.evaluate(()=>{
   window.weatherStatus={action:'retry',reason:'날씨를 확인하지 못했어요. 다시 시도해 주세요.'};
   window.finishRetry();
 });
 assert.equal(await sky.locator('small').innerText(),'날씨를 확인하지 못했어요. 다시 시도해 주세요.');
 assert.ok(await button.isEnabled());assert.ok(await button.isVisible());
 assert.equal(await button.innerText(),'날씨 다시 확인');assert.ok(await link.isHidden());
 await show(null,'기기·브라우저 위치 권한이 차단돼 있어요. 휴대폰 설정에서 오쭈다 위치 권한을 허용해 주세요.');
 assert.ok(await button.isHidden());assert.ok(await link.isHidden());
});

test('Member home opens the directory with a live weather clock and keeps retired rooftop hidden and supports activities and swipes',async t=>{
 const {page,sky}=await openDirectory(t);
 assert.match(await sky.locator('time').innerText(),/^\d\d:\d\d$/);
 assert.ok(await page.locator('#world-group-tab .directory-swipe-tip').isVisible());
 assert.equal(await sky.locator('small').innerText(),'내 위치 · 눈');
 await page.evaluate(()=>{window.OjjudaWeather.getState=()=>({kind:'rain',expiresAt:Date.now()+60000});dispatchEvent(new Event('ojjuda:weatherchange'));});
 assert.equal(await sky.locator('small').innerText(),'내 위치 · 비');
 for(const width of [320,390,750]){
   await page.setViewportSize({width,height:800});
   assert.ok(await sky.evaluate(s=>s.shadowRoot.querySelector('time').getBoundingClientRect().right<=s.getBoundingClientRect().right));
 }
 await page.locator('.bottomnav [data-tab=arcade]').tap();
 await sky.waitFor({state:'hidden'});
 await sky.evaluate(s=>{
   window.OjjudaWeather.getState=()=>({kind:'snow',expiresAt:Date.now()+60000});
   dispatchEvent(new Event('ojjuda:weatherchange'));
 });
 assert.equal(await sky.locator('small').textContent(),'내 위치 · 비');
 await page.locator('.bottomnav [data-tab=hub]').tap();
 await sky.getByText('내 위치 · 눈',{exact:true}).waitFor();
 await page.evaluate(()=>{window.__agitMobile19=true;});
 assert.equal(await sky.locator('a[href*="/agit2/"],a[href^="ojjuda://agit-roof"]').count(),0);
 await page.locator('#world-group-tab .directory-activities').click();
 await page.locator('#agit-directory-activities #agit-calendar[open]').waitFor();
 await page.locator('#agit-directory-activities #agit-missions[open]').waitFor();
 await page.getByRole('dialog',{name:'미션·도장'}).getByRole('button',{name:'닫기'}).click();
 await sky.waitFor();
 await sky.locator('time').evaluate(el=>{
   const r=el.getBoundingClientRect(),x=r.left+160,y=r.top+15;
   for(const [type,dx] of [['pointerdown',0],['pointermove',-90],['pointerup',-100]])el.dispatchEvent(new PointerEvent(type,{bubbles:true,composed:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:0,clientX:x+dx,clientY:y}));
 });
 await page.locator('.space-arcade').waitFor();
});

test('Guest can swipe from the decorative weather card without triggering a login',async t=>{
 const page=await open(t,true);
 const clock=page.locator('agit-sky time');
 await clock.waitFor();
 await clock.evaluate(el=>{
   const r=el.getBoundingClientRect(),x=r.left+100,y=r.top+15;
   for(const [type,dx] of [['pointerdown',0],['pointermove',-90],['pointerup',-100]])el.dispatchEvent(new PointerEvent(type,{bubbles:true,composed:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:0,clientX:x+dx,clientY:y}));
 });
 await page.locator('.space-arcade').waitFor();
 assert.equal(new URL(page.url()).searchParams.get('tab'),'arcade');
});

test('Guest and member shells including the group shadow root use warm paper',async t=>{
 const warm='rgb(243, 234, 220)';
 const guest=await open(t,true);
 assert.equal(await guest.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),warm);
 const {page}=await openDirectory(t);
 const host=page.locator('#world-group-tab');
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#world-group-tab')).backgroundColor==='rgb(243, 234, 220)');
 assert.equal(await host.evaluate(e=>getComputedStyle(e).color),'rgb(53, 42, 34)');
 await page.locator('.bottomnav [data-tab=arcade]').tap();
 await page.locator('.space-arcade').waitFor();
 assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),warm);
});

test('Agit displays a clearly labelled reference-city forecast without location permission',async t=>{
 const {page,sky}=await openDirectory(t,true);
 await page.evaluate(()=>{window.OjjudaWeather={getState:()=>null,getStatus:()=>({reason:'위치 권한 미허용',action:'prompt'})};dispatchEvent(new Event('ojjuda:weatherchange'));});
 await sky.getByText('대전 기준 3°C · 흐림',{exact:true}).waitFor();
 assert.ok(await sky.locator('.weather-actions').isHidden());
 assert.ok(await sky.locator('time').isVisible());
});

test('Render current Lounge guide screenshot',async t=>{
 const page=await open(t,false,'&guideCapture=1');
 await page.locator('[data-party-meetings] .party-meeting').first().waitFor();
 assert.ok(await page.locator('[data-party-home] .party-swipe-tip').isVisible());
 assert.ok(await page.getByRole('button',{name:'오쭈다 라운지로 가기'}).isVisible());
 assert.ok(await page.getByText('함께 게임하기',{exact:true}).isVisible());
 await page.locator('[data-party-home] agit-sky').getByText(/대전 기준 3°C/).waitFor();
 await page.evaluate(()=>document.fonts.ready);
 await page.evaluate(()=>window.scrollTo(0,0));
 if(process.env.GUIDE_RENDER_ROOT) {
   const output=path.join(process.env.GUIDE_RENDER_ROOT,'assets/guide/lounge-together-current.png');
   fs.mkdirSync(path.dirname(output),{recursive:true});
   await page.screenshot({path:output,type:'png',animations:'disabled'});
   const png=fs.readFileSync(output);
   assert.ok(png.length>10000);
   assert.equal(png.readUInt32BE(16),1170);
   assert.equal(png.readUInt32BE(20),2532);
 }
 // The logo always opens the actual hub. The separately named member tab opens the directory.
 await page.locator('.bottomnav [data-tab=arcade]').click();
 await page.locator('.topbar .brand-home').click();
 await page.locator('[data-party-home]').waitFor();
 assert.equal(new URL(page.url()).searchParams.get('tab'),'hub');
 await page.locator('.bottomnav [data-tab=hub]').click();
 const groups=page.locator('#world-group-tab');
 await groups.locator('agit-sky[directory]').waitFor();
 assert.equal(new URL(page.url()).searchParams.get('tab'),'group');
 await groups.getByRole('button',{name:'함께 게임하기'}).click();
 await page.locator('[data-party-home]').waitFor();
 assert.equal(new URL(page.url()).searchParams.get('tab'),'hub');
 assert.ok(await page.getByRole('button',{name:'방 만들기'}).isVisible());
 assert.ok(await page.getByRole('button',{name:'방 찾기'}).isVisible());
});
