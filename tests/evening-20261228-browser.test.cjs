const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
test('Star recovers a failed first catalogue request without reload and shows the full cloud warning above the toolbar',async t=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true});
 const root=path.resolve(__dirname,'..'),now=Date.parse('2026-12-28T11:00:00Z');
 await page.clock.setFixedTime(new Date(now+1000));
 const hours=Array.from({length:26},(_,i)=>({time:new Date(now+i*3600000).toISOString(),temp:3,wind:2,humidity:42,cloud:85,rain:0,symbol:'cloudy'}));
 let release,attempts=0;
 const gate=new Promise(resolve=>release=resolve);
 const headers={'Access-Control-Allow-Origin':'*'};
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='api.open-meteo.com')return route.fulfill({headers,json:{current:{temperature_2m:3,weather_code:2,is_day:0}}});
  if(url.pathname.endsWith('/star-weather'))return route.fulfill({headers,json:{issued:now,hours}});
  if(url.hostname!=='fixture.test')return route.abort();
  if(url.pathname==='/star/assets/catalog.json'){await gate;if(++attempts===1)return route.fulfill({status:503});}
  const file=path.join(root,url.pathname==='/star/'?'star/index.html':url.pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
  return route.fulfill({path:file});
 });
 await page.goto('https://fixture.test/star/',{waitUntil:'commit'});
 await page.waitForFunction(()=>!document.getElementById('weatherOpen')?.disabled);
 // The button is usable while the catalogue is still delayed.
 assert.ok(await page.locator('#skyLoad').isVisible());
 release();
 await page.locator('#skyLoad').waitFor({state:'hidden',timeout:20000});
 assert.equal(attempts,2);
 await page.locator('#cloudPreview').waitFor({state:'visible'});
 for(const viewport of [{width:320,height:568},{width:681,height:468},{width:390,height:844},{width:1024,height:768}]){
  await page.setViewportSize(viewport);
  await page.waitForFunction(()=>{const warning=document.querySelector('#cloudPreview').getBoundingClientRect(),view=document.querySelector('#view').getBoundingClientRect(),bar=document.querySelector('.mapbar').getBoundingClientRect();return view.bottom<=warning.top&&warning.bottom<bar.top;});
  const layout=await page.locator('#cloudPreview').evaluate(el=>{const r=el.getBoundingClientRect(),view=document.querySelector('#view').getBoundingClientRect(),bottom=document.querySelector('.mapbar').getBoundingClientRect(),mode=document.querySelector('#map-screen .mode-switch').getBoundingClientRect(),explore=document.querySelector('.explore-nav').getBoundingClientRect();return {text:el.textContent,within:r.left>=0&&r.right<=innerWidth&&r.top>=Math.max(mode.bottom,explore.bottom,view.bottom)&&r.bottom<bottom.top};});
  assert.match(layout.text,/구름 85%.*별지도는 미리보기/);
  assert.ok(layout.within,JSON.stringify({viewport,layout}));
 }

});
