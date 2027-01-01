const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {chromium} = require('playwright');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const output = path.join(root, 'assets/guide/park-cards-current.jpg');
const origin = 'https://park-guide.test';
const play = 'https://play.google.com/store/apps/details?id=kr.framenote.camera.studio&hl=ko';
const legacy = fs.readFileSync(path.join(root,'download.html'),'utf8');
const script = legacy.match(/<script>([\s\S]*?)<\/script>/)[1];
for(const query of ['?app=focus&from=world','?app=focus&from=https://example.invalid','?app=park','']){
 let redirect;
 vm.runInNewContext(script,{URLSearchParams,location:{search:query,replace:url=>redirect=url}});
 assert.equal(redirect,query.startsWith('?app=focus')?play:undefined);
}
assert.ok(legacy.includes(play.replace('&','&amp;')),'visible no-script installation link');
const guide = fs.readFileSync(path.join(root,'guide.html'),'utf8');
assert.doesNotMatch(guide,/10 · PAJANG|14 · FOCUS|수명시계 카드|park-cards-20261118\.jpg/);
assert.doesNotMatch(guide,/오쭈다포커스|arcade-together-20261118|href="\/agit2\//);
assert.match(guide,/lounge-together-current\.png/);
assert.match(guide,/새로 찍은 사진은 ‘오쭈다 카메라’ 앨범/);
assert.match(guide,/오쭈다 건강노트의 ‘남은 추정 수명’은 통계에 따른 참고값/);
assert.match(guide,/‘현재 시각’ 카드/);
assert.match(guide,/park-cards-current\.jpg/);
const cards = [
 {id:'12345678-1234-4123-8123-000000000001',kind:'memo',body:'오늘은 잠깐 걸으면서 마음을 쉬어 갔어요.',background_key:'10',tags:['일상','산책'],created_at:'2026-12-26T08:00:00Z',nickname:'다정한 고래',heart_count:3,reply_count:1},
 {id:'12345678-1234-4123-8123-000000000002',kind:'memo',body:'서로에게 따뜻한 하루가 되기를.',background_key:'plain',tags:['응원'],created_at:'2026-12-26T07:00:00Z',nickname:'상냥한 토끼'}
];
const sdk = `window.supabase={createClient:()=>{
 const session={user:{id:'guide-example'}};const result=value=>{const p=Promise.resolve(value);p.abortSignal=()=>p;return p;};
 const db={auth:{getSession:async()=>({data:{session}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 rpc:()=>result({data:{}}),from:table=>{const q={select:()=>q,eq:()=>q,or:()=>q,maybeSingle:async()=>({data:table==='profiles'?{nickname:'예시 회원',bio:''}:null}),then:(resolve,reject)=>result({data:[]}).then(resolve,reject)};return q;},
 schema:()=>({rpc(name){return result({data:['list_cards','list_cards_page','guest_card_feed','guest_card_feed_page'].includes(name)?${JSON.stringify(cards)}:name==='get_note_state'?{}:[]});}})};return db;
}};`;

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
   const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,locale:'ko-KR',serviceWorkers:'block',timezoneId:'Asia/Seoul'});
   await context.route('**/*',route=>{
     const url=new URL(route.request().url());
     // All member information and all API responses are synthetic; no real account or network data.
     if(url.pathname==='/shared/vendor/supabase-js/2.117.2/supabase.js'||url.hostname==='cdn.jsdelivr.net'&&url.pathname.includes('supabase-js'))return route.fulfill({contentType:'text/javascript',body:sdk});
     if(url.origin!==origin)return route.abort();
     if(url.pathname==='/config.js')return route.fulfill({contentType:'text/javascript',body:`window.OJJUDA_CONFIG={supabaseUrl:'${origin}',supabaseKey:'fixture'};`});
     if(['/features/home/tester-popup.js','/shared/pwa/push-notifications.js'].includes(url.pathname))return route.fulfill({contentType:'text/javascript',body:''});
     const file=path.resolve(root,'.'+(url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname));
     if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
     return route.fulfill({path:file,contentType:/\.m?js$/.test(file)?'text/javascript':undefined});
   });
   const page=await context.newPage();await page.goto(origin+'/park/');
   const card=page.locator('#feed-list article.photo-card').first();
   await card.waitFor({state:'visible',timeout:15000});
   assert.equal(await page.locator('iframe').count(),0);
   const font=await card.locator('.card-quote').evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
   assert.ok(font>=20&&font<=22, 'readable feed font: '+font);
   assert.match(await page.title(),/오쭈다 마음/);
   assert.match(await card.innerText(),/오늘은 잠깐 걸으면서/);
   await page.evaluate(()=>document.fonts.ready);
   // A fit-content quote must be centered as a box, not merely center its text.
   for (const width of [320,390,681,1024]) {
     await page.setViewportSize({width,height:844});
     const boxes=await page.locator('#feed-list .photo-card .card-quote').evaluateAll(quotes=>quotes.map(q=>{
       const a=q.closest('.photo').getBoundingClientRect(),b=q.getBoundingClientRect();
       return {offset:Math.abs((a.left+a.right-b.left-b.right)/2),overflow:q.scrollWidth>q.clientWidth+1};
     }));
     assert.ok(boxes.length>=2&&boxes.every(b=>b.offset<=1&&!b.overflow),JSON.stringify({width,boxes}));
   }
   await page.setViewportSize({width:390,height:844});
   const header=page.getByRole('link',{name:'오쭈다 마음 홈'});
   assert.equal(await header.isVisible(),true,'new logo is visible');
   await page.evaluate(()=>window.scrollTo(0,0));
   // Keep the top header and the card actions in the same screenshot.
   await page.evaluate(()=>{const card=document.querySelector('#feed-list article.photo-card');const actions=card?.querySelector('.card-actions');const r=actions?.getBoundingClientRect();if(r&&r.bottom>innerHeight-70)window.scrollBy(0,r.bottom-innerHeight+80);});
   assert.equal(await header.isVisible(),true);
   const reactions=await card.locator('.card-actions').boundingBox();
   assert.ok(reactions&&reactions.y>=0&&reactions.y+reactions.height<844,'reaction row stays visible');
   await page.screenshot({path:output,type:'jpeg',quality:88,animations:'disabled'});
   assert.ok(fs.statSync(output).size>10000);
   console.log('Generated current Park guide screenshot (1170x2532, synthetic card data):',path.basename(output),fs.statSync(output).size,'bytes');
   // The same guide layout serves six apps. Names must stay on a single line at narrow and wide widths.
   await page.goto(origin+'/guide.html');
   for(const width of [320,344,390,673,768,1024]){
     await page.setViewportSize({width,height:844});
     const sizes=await page.locator('.feature-list[aria-label="오쭈다 6개 앱"] dt a').evaluateAll(links=>links.map(link=>({name:link.textContent,rects:link.getClientRects().length,wrap:getComputedStyle(link).whiteSpace,right:link.getBoundingClientRect().right})));
     assert.equal(sizes.length,6);
     assert.ok(sizes.every(s=>s.rects===1&&s.wrap==='nowrap'&&s.right<=width+1),JSON.stringify(sizes));
   }
   await page.locator('[data-zoom][href*="park-cards-current.jpg"]').click();
   await page.waitForFunction(()=>document.getElementById('viewer-image').naturalWidth>0);
   const dimensions=await page.locator('#viewer-image').evaluate(img=>({ratio:img.naturalWidth/img.naturalHeight,display:img.getBoundingClientRect().width/img.getBoundingClientRect().height,width:img.getBoundingClientRect().width}));
   assert.ok(Math.abs(dimensions.ratio-dimensions.display)<.01&&dimensions.width<=560,JSON.stringify(dimensions));
   assert.match(await page.locator('#viewer-original').getAttribute('href'),/park-cards-current.jpg/);
   await page.getByRole('button',{name:'확대 사진 닫기'}).click();
   // Check the real legacy navigation while blocking any external request.
   await context.route(play,route=>route.fulfill({contentType:'text/html',body:'<title>Play destination fixture</title>'}));
   // location.replace() can abort the intermediate document before its load event.
   // The final Play URL, not the transient page, is the required navigation result.
   // The guide image viewer closes via history.back(); its pending popstate
   // must not race the independent installation-page check.
   const installPage=await context.newPage();
   await Promise.all([
     installPage.waitForURL(play,{waitUntil:'commit'}),
     installPage.goto(origin+'/download.html?app=focus&from=world',{waitUntil:'commit'}).catch(error=>{if(!String(error).includes('net::ERR_ABORTED'))throw error;})
   ]);
   await installPage.waitForFunction(()=>document.title==='Play destination fixture');
   assert.equal(installPage.url(),play);
   console.log('Guide names and legacy camera installation route verified.');

 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
