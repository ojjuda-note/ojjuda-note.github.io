const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://photo-fixture.test';
const evidence = process.env.PHOTO_REPAIR_EVIDENCE_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'photo-repair-ui-'));
fs.mkdirSync(evidence, {recursive:true});
const source = file => fs.readFileSync(path.join(root, file), 'utf8');
const stock = JSON.parse(source('games/photo-ttang.html').match(/const PHOTOS=(\[[^\n]+\]);/)[1])[0];
function installMock() {
  const subscribers = new Set();
  window.fixtureReads = {auth:0,identity:0,photos:0,clients:0};
  window.fixtureAuthChange = (event,user,identity) => {
    fixtureState.user = user;
    if(identity !== undefined) fixtureState.identity = identity;
    for(const fn of subscribers) fn(event,user ? {user} : null);
  };
  const client = {
    auth:{
      async getUser(){
        fixtureReads.auth++;
        if(fixtureState.authDelay) await new Promise(resolve => setTimeout(resolve,fixtureState.authDelay));
        if(fixtureState.authFailures > 0){fixtureState.authFailures--;return {data:{user:null},error:{name:'AuthRetryableFetchError',status:0}};}
        return {data:{user:fixtureState.user},error:null};
      },
      async getSession(){return {data:{session:fixtureState.user ? {user:fixtureState.user} : null}};},
      onAuthStateChange(fn){subscribers.add(fn);return {data:{subscription:{unsubscribe(){subscribers.delete(fn);}}}};}
    },
    async rpc(name){
      if(name === 'get_my_member_identity'){fixtureReads.identity++;return {data:fixtureState.identity,error:null};}
      return {data:false,error:null};
    },
    from(table){
      const filters=[];
      const q={
        select(){return q;},eq(key,value){filters.push(row=>row[key]===value);return q;},
        neq(key,value){filters.push(row=>row[key]!==value);return q;},order(){return q;},limit(){return q;},
        async maybeSingle(){return {data:null,error:null};},
        then(resolve,reject){
          if(table === 'photo_stages') fixtureReads.photos++;
          const rows=table==='photo_stages' ? fixtureState.photos.filter(row=>filters.every(test=>test(row))) : [];
          return Promise.resolve({data:rows,error:null}).then(resolve,reject);
        }
      };
      return q;
    },
    storage:{from:()=>({createSignedUrl:async()=>({data:{signedUrl:'/fixture-photo.jpg'},error:null})})}
  };
  window.supabase = {createClient(){fixtureReads.clients++;return client;}};
  if(fixtureState.existing) window.ojjudaSupabase = client;
}
function worldFixture() {
  let html = source('world.html')
    .replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/g,(tag,src)=>
      /app\/world\/world-(?:navigation|themes)\.js|shared\/viewport\/mobile-viewport\.js|shared\/pwa\/(?:app-identity|play-store-scope)\.js|features\/arcade\/library\.js/.test(src) ? tag : '')
    .replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";','const screwGame={};');
  const boot=html.indexOf('j1(()=>H());gm(');
  assert.ok(boot>0,'World bootstrap marker exists');
  html=html.slice(0,boot)+'D.online=false;D.user=null;gm();sr.tab({tab:"arcade"});'+html.slice(html.indexOf('</script>',boot));
  return html;
}
const photos=Array.from({length:10},(_,i)=>({id:'approved-'+i,owner:'uploader',nick:'공개 사진 '+(i+1),image_path:'crop.jpg',full_path:'full.jpg',visibility:'public',status:'approved',mask_rle:'30000,60000,30000',level:1,plays:0,clears:0}));
photos.push({...photos[0],id:'friends-only',visibility:'friends'},{...photos[0],id:'pending',status:'pending'});
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']});
  const errors=[],checks=[],titleRects=[];
  const pass=name=>{checks.push(name);console.log('PASS: '+name);};
  try{
    async function fixture({user={id:'member-one',user_metadata:{nickname:'테스트'}},identity={age:19,adult_eligible:true,locked:true},authFailures=0,authDelay=0,existing=false,entry='/photo-ttang.html?play_store=1',width=390}={}){
      const context=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true});
      await context.addInitScript(state=>{window.fixtureState=state;}, {user,identity,authFailures,authDelay,existing,photos});
      await context.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.hostname==='cdn.jsdelivr.net') return route.fulfill({contentType:'application/javascript',body:'('+installMock.toString()+')();'});
        if(url.origin!==origin) return route.abort();
        if(url.pathname==='/config.js') return route.fulfill({contentType:'application/javascript',body:"window.OJJUDA_CONFIG={supabaseUrl:'https://unused.invalid',supabaseKey:'fixture'};"});
        if(url.pathname==='/world.html') return route.fulfill({contentType:'text/html',body:worldFixture()});
        if(url.pathname==='/photo-ttang.html') return route.fulfill({contentType:'text/html',body:source('photo-ttang.html').replace('<head>','<head><script src="/shared/pwa/play-store-scope.js"></script>')});
        if(url.pathname==='/fixture-photo.jpg') return route.fulfill({contentType:'image/jpeg',path:path.join(root,stock.img)});
        const file=path.join(root,url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname);
        if(!fs.existsSync(file)||!fs.statSync(file).isFile()) return route.fulfill({status:404,body:''});
        return route.fulfill({path:file});
      });
      context.on('page',page=>{page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));});
      const page=await context.newPage();
      await page.goto(origin+entry);
      return {context,page};
    }
    async function game(page){
      await page.locator('#game-shell iframe[data-demo="0"]').waitFor({state:'visible'});
      const frame=await (await page.locator('#game-shell iframe').elementHandle()).contentFrame();
      await frame.locator('#photoStart').waitFor({state:'visible'});
      return frame;
    }
    async function titleWithinFrame(frame,label){
      await frame.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const rect=await frame.locator('#menu h1').evaluate(el=>{
        const box=el.getBoundingClientRect();
        return {top:box.top,bottom:box.bottom,viewport:innerHeight};
      });
      assert.ok(rect.top>=0 && rect.bottom<=rect.viewport,label+' title stays inside the iframe: '+JSON.stringify(rect));
      titleRects.push({label,...rect});
    }
    // The production World card and navigation handlers must lead to the member-aware entry.
    for(const play of [false,true]){
      const f=await fixture({user:null,entry:'/world.html?tab=arcade'+(play?'&play_store=1':'')});
      const card=f.page.locator('[data-basic-game="photo_ttang"]');
      await card.waitFor({state:'visible'});
      await card.click();
      await f.page.waitForURL(url=>url.pathname==='/photo-ttang.html');
      await f.page.getByRole('button',{name:'한 판 체험하기',exact:true}).waitFor();
      assert.equal(await f.page.locator('iframe').count(),0,'entry checks identity before any demo runs');
      if(play) assert.equal(new URL(f.page.url()).searchParams.get('play_store'),'1');
      pass('real World guest card navigation, Play='+play);
      await f.context.close();
    }
    const full=await fixture({entry:'/features/arcade/basic.html?game=photo_ttang&play_store=1',existing:true});
    await full.page.waitForURL(url=>url.pathname==='/photo-ttang.html');
    assert.equal(new URL(full.page.url()).searchParams.get('play_store'),'1');
    const frame=await game(full.page);
    assert.equal(await full.page.evaluate(()=>fixtureReads.clients),0,'the page reuses its existing auth client');
    assert.equal(await frame.evaluate(()=>PUBLIC_DEMO),false);
    await frame.locator('#photoStart').click();
    await titleWithinFrame(frame,'stock');
    assert.equal(await frame.locator('#grid .cell').count(),40);
    for(const width of [320,390,750]){
      await full.page.setViewportSize({width,height:844});
      assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,width+'px has no horizontal overflow');
    }
    await full.page.setViewportSize({width:390,height:844});
    await full.page.screenshot({path:path.join(evidence,'member-stock-40-mobile.png'),fullPage:true});
    pass('legacy Play entry restores 40 stock photos with one shared auth client');
    // A failed first community auth read is retryable on the same screen.
    await full.page.evaluate(()=>fixtureState.authFailures=1);
    await frame.locator('#photoPublicStart').click();
    await frame.locator('#grid .msg').filter({hasText:'공개 사진을 불러오지 못했어요'}).waitFor();
    assert.equal(await frame.locator('#grid .cell').count(),0);
    await frame.locator('#photoPublicStart').click();
    await frame.locator('#grid .cell').first().waitFor();
    await titleWithinFrame(frame,'public');
    assert.equal(await frame.locator('#grid .cell').count(),10,'only approved public fixture photos appear');
    assert.equal(await frame.locator('#uploadBtn').isVisible(),true);
    await frame.waitForFunction(()=>document.querySelector('#grid img')?.naturalWidth>0);
    assert.match(await frame.locator('#grid img').first().evaluate(el=>getComputedStyle(el).filter),/blur/);
    await full.page.screenshot({path:path.join(evidence,'member-public-10-fixture-mobile.png'),fullPage:true});
    pass('public photo retry, 10 approved photos, private/pending exclusion and blurred previews');
    await frame.locator('#grid .cell').first().click();
    await frame.waitForFunction(()=>mode==='play'&&photoImg.complete&&photoImg.naturalWidth>0);
    await frame.evaluate(()=>{paused=true;sound=false;});
    await full.page.screenshot({path:path.join(evidence,'member-public-fixture-playing-mobile.png'),fullPage:true});
    await frame.evaluate(()=>{silTotal=1000;mySil=900;win();});
    await frame.getByRole('button',{name:'나가기',exact:true}).waitFor();
    await frame.getByRole('button',{name:'나가기',exact:true}).click();
    await frame.locator('#grid .cell.done').first().waitFor();
    assert.equal(await frame.evaluate(()=>photoDone(LIST[0])),true);
    await full.page.evaluate(()=>fixtureAuthChange('SIGNED_OUT',null));
    await full.page.getByRole('button',{name:'한 판 체험하기',exact:true}).waitFor();
    assert.equal(await full.page.locator('iframe').count(),0);
    pass('public photo play, clear persistence, return and sign-out close');
    await full.context.close();
    const failure=await fixture({authFailures:1});
    await failure.page.getByText('로그인 상태를 확인하지 못했어요. 다시 확인해 주세요.',{exact:true}).waitFor();
    assert.equal(await failure.page.locator('iframe').count(),0);
    assert.equal(await failure.page.locator('#header-login').isVisible(),false);
    assert.equal(await failure.page.locator('#continue-login').isVisible(),false);
    await failure.page.screenshot({path:path.join(evidence,'auth-retry-mobile.png'),fullPage:true});
    await failure.page.getByRole('button',{name:'다시 확인',exact:true}).click();
    await game(failure.page);
    assert.equal(await failure.page.evaluate(()=>localStorage.getItem('ojjuda-photo-ttang-demo-v1')),null);
    pass('temporary auth error stays in retry state and recovers full member play');
    await failure.context.close();
    const delayed=await fixture({authDelay:350});
    assert.equal(await delayed.page.locator('#entry-loading').isVisible(),true);
    assert.equal(await delayed.page.locator('#hero-wrap').isVisible(),false);
    await game(delayed.page);
    assert.equal(await delayed.page.evaluate(()=>localStorage.getItem('ojjuda-photo-ttang-demo-v1')),null);
    pass('delayed auth never consumes a guest trial');
    await delayed.context.close();
    assert.deepEqual(errors,[],'no uncaught browser exceptions');
    fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({checks,titleRects,browser:'Chrome headless',viewports:[320,390,750],fixtureOnly:true,productionSessionTested:false},null,2));
    console.log('EVIDENCE: '+evidence);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
