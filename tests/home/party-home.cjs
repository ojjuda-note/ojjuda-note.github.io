const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
// Pages may extract inline runtime scripts from world.html; use the source for the browser fixture.
const root = path.resolve(__dirname,'../..');
const read = file=>fs.readFileSync(path.join(root,file),'utf8');
const screen = async (browser,guest=false,params='',options={})=>{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:params?.includes('guideCapture')?3:1});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message,e.stack?.split('\n')[1])});
  page.setDefaultTimeout(7000);
  await page.addInitScript(options=>{
    if(options.login)sessionStorage.setItem('ojjuda:party:after-login',JSON.stringify({action:options.login,until:Date.now()+60000}));
    window.unexpectedHomes=[];
    new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes){
        if(node.matches?.('[data-party-home]')||node.querySelector?.('[data-party-home]'))unexpectedHomes.push('launcher');
      }
    }).observe(document,{subtree:true,childList:true});
  },options);
  await page.route('**/*',route=>{
    const url = new URL(route.request().url());
    if((options.city||params?.includes('guideCapture'))&&url.hostname==='api.open-meteo.com') return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{current:{temperature_2m:3,weather_code:2}}});
    if(url.origin!=='https://agit.test') return route.abort();
    if(url.pathname==='/world.html') {
      let html=read('world.html').replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/g,(tag,src)=>
        /app\/world\/world-(?:navigation|themes|group-tab|together-tab)\.js|shared\/art\/cozy-scenes\.js|shared\/viewport\/mobile-viewport\.js|shared\/pwa\/(?:app-identity|play-store-scope)\.js|features\/arcade\/(?:arcade-rooms|library)\.js|features\/home\/(?:agit-hub|party-rooms|agit-sky|party-spaces|stack-week)\.js/.test(src)?tag:'');
      const boot=html.indexOf('j1(()=>H());gm(');
      assert.ok(boot>0);
      html=html.slice(0,boot)+`
        window.calls=[];window.saves=0;window.matchRooms=[{kind:'yut',title:'같이 한 판',host_name:'테스트',room_no:3210,players:1,capacity:4,native:true,status:'waiting'}];
        S={rpc:async(name,args)=>{
          calls.push([name,args?.p_action]);
          if(name==='group_home_sorted'){
            if(${!!options.hold}&&!window.directoryReleased)await new Promise(resolve=>window.reply=value=>{window.directoryReleased=true;resolve(value);});
            if(window.directoryError)return {error:{code:'42501',message:'연결 오류'}};
            const room={id:'10000000-0000-4000-8000-000000000001',name:'우리 모임',member_count:5};
            return {data:{rooms:[room],directory:args.p_query||window.directoryEmpty?[]:[{...room,is_member:true}],invitations:[]}};
          }
          if(name==='group_covers')return {data:{}};
          if(name==='agit_stack_week'){
            const day=new Date(Date.now()+9*3600000);
            day.setUTCDate(day.getUTCDate()-(day.getUTCDay()+6)%7);
            return {data:{week:day.toISOString().slice(0,10),players:2,best:4,top:9,place:2}};
          }
          return {data:{ok:true,rooms:name==='arcade_room_service'?matchRooms:[]}};
        },from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null})})}),update:()=>({eq:async()=>{saves++;return {error:null}}}),insert:async()=>({error:null})})};
        $.coins=127;
        D.parkGuest=${guest};D.online=!D.parkGuest; D.user=D.online?{id:'party-test'}:null;
        if(D.user)X1(D.user.id,$);
        window.OjjudaGetClient=async()=>({auth:{getUser:async()=>({data:{user:D.user}}),getSession:async()=>({data:{session:{user:D.user}}}),onAuthStateChange(){}},rpc:S.rpc});
        if(!${!!options.city||!!params?.includes('guideCapture')})window.OjjudaWeather={getState:()=>({kind:'snow',expiresAt:Date.now()+60000})};
        window.inspectParty={draw:H,today:()=>$.settings.agitHub?.stamps,tab:tab=>sr.tab({tab,party:true}),
          signIn(){D.parkGuest=false;D.online=true;D.user={id:'party-test'};X1(D.user.id,$);H();},
          signOut(){D.parkGuest=true;D.online=false;D.user=null;H();}};
        gm();bm=true;my();
      `+html.slice(html.indexOf('</script>',boot));
      return route.fulfill({contentType:'text/html',body:html});
    }
    const file=path.join(root,url.pathname);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
    return route.fulfill({path:file});
  });
  await page.goto('https://agit.test/world.html'+params);
  return {page,errors};
};
  const {test,before,after}=require('node:test');
  let browser;
  before(async()=>{browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});});
  after(async()=>{await browser?.close()});
  async function open(t,...args) {
    const {page,errors}=await screen(browser,...args);
    t.after(async()=>{
      const unexpected=await page.evaluate(()=>window.unexpectedHomes);
      await page.close();
      assert.deepEqual(errors,[]);
      assert.deepEqual(unexpected,[]);
    });
    return page;
  }
  async function directory(page,guest=false){
    const group=page.locator('#world-group-tab');
    await group.locator('agit-sky[directory] time').waitFor();
    if(guest)await group.getByRole('link',{name:/로그인 · 가입/}).waitFor();
    else await group.locator('.group-directory-hero').waitFor();
    assert.equal(await page.locator('#world-group-tab').count(),1);
    assert.equal(await page.locator('[data-party-home],ojjuda-app-switcher').count(),0);
    assert.equal(await page.getByRole('heading',{name:'모임',exact:true}).count(),0);
    assert.equal(await page.locator('.bottomnav [data-tab=group][aria-current]').count(),1);
    assert.equal(new URL(page.url()).searchParams.get('tab'),'group');
    return group;
  }
  for(const guest of [false,true]){
    test((guest?'Guest':'Member')+' opens one directory from all main URLs, legacy navigation and browser history',async t=>{
      for(const params of ['','?tab=hub','?tab=group','?play_store=1','?tab=arcade']){
        const page=await open(t,guest,params);
        if(params==='?tab=arcade')await page.locator('.bottomnav [data-tab=group]').tap();
        await directory(page,guest);
        await page.locator('.bottomnav [data-tab=arcade]').tap();
        await page.locator('.space-arcade').waitFor();
        await page.goBack();
        await directory(page,guest);
        await page.evaluate(()=>inspectParty.tab('hub'));
        await directory(page,guest);
      }
    });
  }
  test('Main directory fits the viewport and keeps all four tabs',async t=>{
    const page=await open(t);
    const group=await directory(page);
    await group.locator('.group-card').first().waitFor();
    for(const [width,height] of [[320,568],[360,740],[375,700],[390,844],[412,815],[430,932],[520,740],[768,1024],[900,740],[1280,720],[1280,800],[1440,900]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      const layout=await group.evaluate(host=>{
        const nav=document.querySelector(innerWidth<900?'.bottomnav':'.sidenav');
        return {
          scroll:document.documentElement.scrollWidth,
          overflow:host.scrollWidth-host.clientWidth,
          tabs:[...nav.querySelectorAll('[data-tab]')].map(el=>el.dataset.tab),
          controls:[...host.shadowRoot.querySelectorAll('.directory-actions button')].every(el=>el.getBoundingClientRect().height>=44&&el.scrollWidth<=el.clientWidth+1)
        };
      });
      assert.deepEqual(layout.tabs,['group','arcade','together','my']);
      assert.ok(layout.controls && layout.scroll===width && layout.overflow===0, width+' x '+height+' '+JSON.stringify(layout));
    }
  });
  test('Directory skeleton gives way to an empty result or a working retry action',async t=>{
    for(const error of [false,true]){
      const page=await open(t,false,'',{hold:true});
      const group=await directory(page);
      const list=group.locator('#directory');
      await list.locator('.oj-skeleton').waitFor();
      assert.equal(await list.getAttribute('aria-busy'),'true');
      await page.evaluate(error=>{window.directoryEmpty=true;window.directoryError=error;reply();},error);
      if(error){
        await list.getByRole('alert').waitFor();
        await page.evaluate(()=>window.directoryError=false);
        await list.getByRole('button',{name:'다시 불러오기'}).click();
      }
      await list.getByText('첫 그룹을 만들어 보세요.').waitFor();
      assert.ok(await group.locator('[data-action=create]').isVisible());
      assert.equal(await list.locator('.oj-skeleton').count(),0);
      assert.equal(await list.getAttribute('aria-busy'),null);
    }
  });
  test('Login remounts the directory and sign-out ignores delayed private data',async t=>{
    const page=await open(t,true,'?tab=hub',{hold:true});
    await directory(page,true);
    assert.equal(await page.evaluate(()=>calls.some(([key])=>key==='group_home_sorted')),false);
    await page.evaluate(()=>inspectParty.signIn());
    const group=await directory(page);
    await group.locator('#directory .oj-skeleton').waitFor();
    await page.evaluate(()=>{inspectParty.signOut();reply();});
    await directory(page,true);
    assert.equal(await group.locator('.group-card').count(),0);
    assert.equal(await page.getByText('우리 모임').count(),0);
  });
  test('Members receive one visit stamp and can prepare a game without automatic submission',async t=>{
    const page=await open(t);
    await directory(page);
    await page.evaluate(()=>{inspectParty.draw();inspectParty.tab('arcade');inspectParty.tab('hub');});
    const group=await directory(page);
    await page.waitForFunction(()=>saves===1);
    assert.deepEqual(await page.evaluate(()=>[inspectParty.today().length,saves]),[1,1]);
    await group.locator('.directory-lobby').click();
    await page.locator('#party-room-panel[open] [data-arcade-action=create]').click();
    await page.locator('#arcade-room-form select[name=kind]').selectOption('tank');
    assert.equal(await page.locator('#arcade-room-form [name=title]').inputValue(),'탱크게임 같이 한 판 해요');
    assert.equal(await page.evaluate(()=>calls.some(([,action])=>action==='create')),false);
    assert.equal(await page.locator('#party-room-panel[open]').count(),0);
  });
  test('Activities, stack week and the room directory open over the group screen',async t=>{
    for(const params of ['?activities=1','?tab=hub&stackWeek=2026-12-14&floors=2']){
      const page=await open(t,false,params);
      const group=await directory(page);
      if(params.includes('stackWeek')){
        await page.locator('#agit-competition[open]').waitFor();
        await page.locator('[data-week-best]').getByText('4층 · 2위').waitFor();
      }else{
        await page.locator('#agit-missions[open]').waitFor();
        assert.equal(await page.locator('#agit-missions .agit-quest-card').count(),4);
        assert.equal(await page.locator('#agit-missions a[href^="/park/"]').count(),0);
      }
      assert.ok(await page.locator('#agit-directory-activities [data-act=feedback-open]').isVisible());
      await page.getByRole('dialog',{name:'미션·도장'}).getByRole('button',{name:'닫기'}).click();
      await group.locator('.directory-lobby').click();
      await page.locator('#party-room-panel[open] [data-room="3210"]').first().waitFor();
      await page.waitForFunction(()=>history.state?.ojjudaWorldHistory?.overlay===true);
      await page.goBack();
      await page.locator('#party-room-panel').waitFor({state:'hidden'});
      await directory(page);
    }
  });
  test('A pending login restores only the requested form on the directory',async t=>{
    for(const login of ['create','browse']){
      const page=await open(t,false,'?tab=hub',{login});
      await directory(page);
      await page.locator(login==='create'?'#arcade-room-form':'#party-room-panel[open]').waitFor();
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('ojjuda:party:after-login')),null);
      assert.equal(await page.evaluate(()=>calls.some(([,action])=>action==='join'||action==='create')),false);
    }
  });
  test('An explicit invitation takes priority over other login prompts and never joins by itself',async t=>{
    const page=await open(t,false,'?tab=hub&partyRoom=3210',{login:'create'});
    await directory(page);
    await page.locator('#party-room-panel[open] [data-room="3210"]').first().waitFor();
    assert.equal(await page.locator('[data-room-search]').inputValue(),'#3210');
    assert.equal(await page.evaluate(()=>calls.some(([,a])=>a==='join'||a==='create')),false);
    assert.equal(new URL(page.url()).searchParams.has('partyRoom'),false);
  });
  test('A guest invitation asks for login, without private actions or visit writes',async t=>{
    const page=await open(t,true,'?partyRoom=3210&play_store=1');
    await directory(page,true);
    await page.locator('.party-room-login').waitFor();
    assert.match(await page.locator('.party-room-login').getAttribute('href'),/auth=login/);
    assert.equal(await page.locator('a[href*="/agit2/"],a[href^="ojjuda://agit-roof"],#arcade-room-form').count(),0);
    assert.equal(await page.evaluate(()=>calls.some(([name])=>name==='group_home_sorted')),false);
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

async function openDirectory(t,city=false){
 const page=await open(t,false,'',{city});
 const group=await directory(page);
 await group.locator('#directory-query').waitFor();
 return {page,sky:group.locator('agit-sky')};
}

test('An empty group search can be cleared in one tap without losing the scope or sort',async t=>{
 const {page}=await openDirectory(t);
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
 await page.locator('.bottomnav [data-tab=group]').tap();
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
 const page=await open(t,false,'?guideCapture=1');
 const groups=await directory(page);
 await groups.locator('#directory .group-card').first().waitFor();
 assert.ok(await groups.locator('.directory-swipe-tip').isVisible());
 assert.ok(await page.getByRole('button',{name:'오쭈다 라운지로 가기'}).isVisible());
 assert.ok(await groups.getByText('함께 게임하기',{exact:true}).isVisible());
 await groups.locator('agit-sky').getByText(/대전 기준 3°C/).waitFor();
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
 await page.locator('.bottomnav [data-tab=arcade]').click();
 await page.locator('.topbar .brand-home').click();
 await directory(page);
 await groups.getByRole('button',{name:'함께 게임하기'}).click();
 const lobby=page.locator('#party-room-panel[open]');
 await lobby.getByRole('button',{name:/방 만들기/}).waitFor();
 assert.ok(await lobby.locator('[data-room-search]').isVisible());
 assert.ok(await groups.isVisible());
 assert.equal(new URL(page.url()).searchParams.get('tab'),'group');
});
