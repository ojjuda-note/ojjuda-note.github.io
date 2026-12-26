const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const destinations={agit:'/world.html?tab=hub',park:'/park/',pajang:'/pajang/',focus:'https://play.google.com/store/apps/details?id=kr.framenote.camera.studio&hl=ko',star:'/star/',lifetime:'/lifetime/'};

async function newPage(t){
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:740}});
  page.setDefaultTimeout(8000);
  return page;
}

test('Every service settings page shows the single tester recruitment banner',async t=>{
  const page=await newPage(t);
  await page.setContent('<ojjuda-service-banners current="park"></ojjuda-service-banners>');
  await page.addScriptTag({content:read('shared/brand/service-banners.js')});
  for(const current of ['agit','park','pajang','doori','star','lifetime','focus']){
    const links=await page.evaluate(current=>{
      const element=document.querySelector('ojjuda-service-banners');element.setAttribute('current',current);
      return [...element.querySelectorAll('a')].map(a=>[a.dataset.service,a.getAttribute('href'),a.innerText,a.target]);
    },current);
    assert.equal(links.length,1,'a single tester banner at '+current);
    const [id,href,label,target]=links[0];
    assert.equal(id,'tester');assert.equal(href,'/tester/?from='+current);assert.equal(target,'_top');
    assert.match(label,/14일 테스터 참여/);
    assert.doesNotMatch(label,/아메리카노|스타벅스|커피|기프티콘|경품/);
  }
  for(const [file,selector,from] of [['star/index.html','#groundBanners','star'],['lifetime/index.html','.service-banners','lifetime'],['lifetime-journal/index.html','.service-banners','lifetime']]){
    const links=await page.evaluate(({html,selector})=>[...new DOMParser().parseFromString(html,'text/html').querySelectorAll(selector+' a')].map(a=>({href:a.getAttribute('href'),text:a.textContent,aria:a.getAttribute('aria-label')})),{html:read(file),selector});
    assert.equal(links.length,1,file+' shows one tester banner');
    assert.equal(links[0].href,'/tester/?from='+from);
    assert.match(links[0].text+' '+links[0].aria,/테스터 참여/);
  }
});

test('Star displays first-load progress, then a persistent retry after a failed module load',async t=>{
  const page=await newPage(t);
  let fail=false,release;
  let wait=new Promise(r=>{release=r;});
  await page.route('https://fixture.test/**',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/star/')return route.fulfill({contentType:'text/html',body:read('star/index.html')});
    if(url.pathname==='/star/navigation.js')return route.fulfill({contentType:'text/javascript',body:read('star/navigation.js')});
    if(url.pathname==='/star/orbit.css')return route.fulfill({contentType:'text/css',body:read('star/orbit.css')});
    if(url.pathname==='/star/guitar-music.js')return route.fulfill({contentType:'text/javascript',body:'export function setSleepMode(){};export function leaveFilm(){};export function updateMusicButtons(){}'});
    if(url.pathname==='/star/share.js')return route.fulfill({contentType:'text/javascript',body:''});
    if(url.pathname==='/star/app.js'){
      await wait;
      return fail?route.fulfill({status:503,contentType:'text/javascript',body:''}):route.fulfill({contentType:'text/javascript',body:'export async function showMap(){}'});
    }
    return route.abort();
  });
  await page.goto('https://fixture.test/star/',{waitUntil:'commit'});
  await page.locator('#skyLoadMessage').waitFor({state:'visible'});
  assert.match(await page.locator('#skyLoadMessage').innerText(),/불러오는 중/);
  assert.ok(await page.locator('#skyLoadRetry').isHidden());
  release();
  await page.locator('#skyLoad').waitFor({state:'hidden'});
  fail=true;wait=Promise.resolve();
  await page.reload({waitUntil:'commit'});
  await page.locator('#skyLoadRetry').waitFor({state:'visible'});
  assert.match(await page.locator('#skyLoadMessage').innerText(),/불러오지 못했어요/);
  assert.equal(await page.locator('#skyLoadRetry').innerText(),'다시 불러오기');
  fail=false;
  await page.locator('#skyLoadRetry').click();
  await page.locator('#skyLoad').waitFor({state:'hidden'});

});

test('Star More, Lifetime and the guide expose direct navigation in the real browser',async t=>{
  const page=await newPage(t);
  const documents={'/star/':'star/index.html','/lifetime/':'lifetime/index.html','/guide.html':'guide.html'};
  await page.route('https://fixture.test/**',route=>{
    const url=new URL(route.request().url());
    if(documents[url.pathname])return route.fulfill({contentType:'text/html',body:read(documents[url.pathname])});
    if(url.pathname==='/star/orbit.css')return route.fulfill({contentType:'text/css',body:read('star/orbit.css')});
    if(url.pathname==='/star/style.css')return route.fulfill({contentType:'text/css',body:read('star/style.css')});
    // Lifetime moves the original cards out of the inert legacy screen once
    // the real health dashboard is mounted. Serve its actual local modules.
    if(url.pathname.startsWith('/features/lifetime/') || url.pathname==='/shared/location/regional-weather.mjs'){
      const file=path.join(__dirname,'..',url.pathname);
      const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.ttf':'font/ttf','.webp':'image/webp'}[path.extname(file)];
      if(mime&&fs.existsSync(file))return route.fulfill({contentType:mime,path:file});
    }
    if(url.pathname==='/world.html'||url.pathname==='/park/'||url.pathname==='/pajang/'||url.pathname==='/tester/')return route.fulfill({contentType:'text/html',body:'destination'});
    return route.abort();
  });
  await page.goto('https://fixture.test/star/');
  // Open the actual native dialog; the full map engine is not needed for link routing.
  await page.locator('#mapTools').evaluate(dialog=>dialog.showModal());
  const more=page.locator('#mapTools .map-service-links');
  await more.waitFor({state:'visible'});
  assert.deepEqual(await more.locator('a').evaluateAll(links=>links.map(a=>a.getAttribute('href'))),
    [destinations.agit,destinations.park,destinations.pajang,destinations.lifetime,destinations.focus]);
  await more.getByRole('link',{name:'오쭈다 마음',exact:true}).click();
  assert.equal(new URL(page.url()).pathname,'/park/');
  await page.goto('https://fixture.test/lifetime/');
  await page.locator('#healthDashboard').waitFor({state:'visible'});
  await page.getByRole('button',{name:'건강정보',exact:true}).click();
  const cards=page.locator('#serviceBanners .service-banners');
  await cards.waitFor({state:'visible'});
  assert.equal(await cards.locator('a').count(),1);
  const testerBanner=cards.locator('a').first();
  assert.equal(await testerBanner.getAttribute('href'),'/tester/?from=lifetime');
  await testerBanner.click();
  assert.equal(new URL(page.url()).pathname,'/tester/');
  assert.equal(new URL(page.url()).searchParams.get('from'),'lifetime');
  await page.goto('https://fixture.test/guide.html');
  await page.getByRole('link',{name:'오쭈다 별밤 열기 →',exact:true}).click();
  assert.equal(new URL(page.url()).pathname,'/star/');
  await page.goto('https://fixture.test/guide.html');
  await page.getByRole('link',{name:'오쭈다 건강노트 열기 →',exact:true}).click();
  assert.equal(new URL(page.url()).pathname,'/lifetime/');
});
