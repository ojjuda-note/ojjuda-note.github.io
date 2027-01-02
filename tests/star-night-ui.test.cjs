const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

test('별보기 날씨는 지역만 조회하고 우주 소식이 끊겨도 이야기를 읽을 수 있다', async t => {
  const root = path.resolve(__dirname,'..','star');
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(10000);
  const issued = Date.parse('2026-12-16T10:00:00Z');
  await page.clock.setFixedTime(new Date(issued+1000));
  const hours = Array.from({length:28}, (_,i) => ({
    time:new Date(issued+i*3600000).toISOString(),temp:3,wind:2,humidity:42,cloud:i===3||i===16?4:i===15?45:85,
    rain:[1,2,4,5,6].includes(i)?0.8:0,
    symbol:({1:'lightrain',2:'snow',4:'sleet',5:'rainandthunder',7:'fog'})[i]
  }));
  const regions = [], requests = [], headers = {'Access-Control-Allow-Origin':'*'};
  let attempts = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname==='api.open-meteo.com') {
      regions.push([url.searchParams.get('latitude'),url.searchParams.get('longitude')]);
      return route.fulfill({headers,json:{current:{temperature_2m:3,weather_code:2,is_day:0}}});
    }
    if (url.pathname.endsWith('/star-weather')) {
      requests.push(url.search);
      return requests.length<=2 ? route.fulfill({status:503,headers}) : route.fulfill({headers,json:{issued,hours}});
    }
    if (url.hostname==='science.nasa.gov') {
      if (++attempts===1) return route.abort();
      const body = '<rss xmlns:apod="https://science.nasa.gov/apod/"xmlns:media="https://example.org/"><channel>'+
        ['https://evil.example/', 'https://science.nasa.gov/moon/test/'].map(link =>
          '<item><title>&lt;img src=x&gt;</title><link>'+link+'</link><pubDate>Tue, 15 Dec 2026 19:00:00 GMT</pubDate></item>'
        ).join('')+'</channel></rss>';
      return route.fulfill({headers,body,contentType:'application/xml'});
    }
    if(url.hostname==='fixture.test'&&url.pathname==='/shared/location/regional-weather.mjs')return route.fulfill({path:path.join(root,'..',url.pathname)});
    const file = path.resolve(root,url.pathname.slice('/star/'.length)||'index.html');
    if (url.hostname!=='fixture.test'||!file.startsWith(root+path.sep)||!fs.existsSync(file)) return route.abort();
    return route.fulfill({path:file});
  });
  let resume;
  const gate=new Promise(resolve=>{resume=resolve});
  let catalogAttempts=0;
  await page.route('**/star/assets/catalog.json',async route=>{await gate;if(++catalogAttempts===1)return route.fulfill({status:503});await route.fallback()});
  await page.goto('https://fixture.test/star/',{waitUntil:'commit'});
  const weather=page.locator('#weatherOpen');
  await weather.waitFor();
  await page.waitForFunction(()=>!document.getElementById('weatherOpen')?.disabled);
  resume();
  await page.locator('#skyLoad').waitFor({state:'hidden'});
  assert.equal(catalogAttempts,2);
  assert.equal(await weather.getAttribute('aria-busy'),null);
  // The compact weather card on the map asks first; its retry text stays on the map.
  await page.waitForFunction(()=>document.querySelector('#skyForecast')?.dataset.state==='error');
  assert.deepEqual(requests,['?city=daejeon']);
  const bounds = await page.locator('.explore-nav').boundingBox();
  assert.ok(bounds.x+bounds.width<=320);
  const original=await page.locator('#angle').textContent();
  await page.locator('#chart').press('ArrowRight');
  await page.waitForFunction(a=>document.querySelector('#angle').textContent!==a,original);
  const direction=await page.locator('#angle').textContent();
  await weather.click();
  await page.locator('#nightContent .night-retry').click();
  await page.locator('.night-hour').first().waitFor();
  const icons=await page.locator('.night-hour .weather-art[aria-hidden="true"]').evaluateAll(list=>list.map(i=>i.dataset.icon));
  assert.deepEqual(icons.slice(0,8),['cloud','rain','snow','clear','mixed','storm','mixed','fog']);
  assert.equal(icons[15],'partial');
  assert.equal(await page.locator('.night-overview .weather-art').count(),1);
  assert.ok(await page.locator('#nightWeather').evaluate(n=>n.scrollWidth<=n.clientWidth));
  assert.match(await page.locator('.night-hint').innerText(), /22:00/);
  // An already permitted fix replaces the default label, not the user's map position.
  // Chromium timestamps a mock fix in wall time, independent of page.clock.
  await page.evaluate(()=>{
    const request=navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
    navigator.geolocation.getCurrentPosition=(accept,fail,options)=>
      request(({coords})=>accept({coords,timestamp:Date.now()}),fail,options);
  });
  await page.context().setGeolocation({latitude:37.56,longitude:126.97});
  await page.context().grantPermissions(['geolocation'],{origin:'https://fixture.test'});
  await page.getByText('서울 · 현재 날씨').waitFor();
  const follow=page.locator('.night-follow');
  assert.equal(await follow.isVisible(),false);
  assert.match(await page.locator('#nightContent .night-note').first().innerText(),/GPS 사용/);
  const region=page.locator('#nightWeather select');
  await region.selectOption('busan');
  await page.getByText('부산 · 현재 날씨').waitFor();
  await page.keyboard.press('Escape');
  await weather.click();
  await page.getByText('부산 · 현재 날씨').waitFor();
  assert.deepEqual(requests,['?city=daejeon','?city=daejeon','?city=daejeon','?city=seoul','?city=busan']);
  assert.match(await follow.innerText(),/서울/);
  assert.ok((await follow.boundingBox()).height>=44);
  assert.ok(await page.locator('#nightWeather').evaluate(n=>n.scrollWidth<=n.clientWidth));
  await follow.click();
  await page.getByText('서울 · 현재 날씨').waitFor();
  assert.equal(await region.evaluate(n=>n===document.activeElement),true);
  assert.equal(await follow.isVisible(),false);
  await region.selectOption('busan');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#angle').textContent(),direction);
  await page.setViewportSize({width:390,height:820});
  await page.waitForFunction(()=>document.querySelector('#skyForecast strong')&&document.querySelector('#skyForecast').textContent.includes('서울 기준'));
  const brief=page.locator('#skyForecast');
  await brief.waitFor();
  assert.equal(await brief.locator('.weather-art').count(),1);
  assert.match(await brief.innerText(),/3°/);
  const links=await page.locator('#groundBanners').boundingBox(),strip=await brief.boundingBox();
  assert.ok(strip.y+strip.height<=links.y);
  await brief.click();
  await page.getByText('서울 · 현재 날씨').waitFor();
  assert.equal(requests.filter(q=>q==='?city=seoul').length,1);
  assert.ok(requests.every(q=>/^\?city=[a-z]+$/.test(q)));
  // The weather endpoint receives only the fixed public point, never the device fix.
  assert.ok(regions.some(([lat,lon])=>lat==='37.57'&&lon==='126.98'));
  assert.ok(regions.every(([lat,lon])=>lat!=='37.56'&&lon!=='126.97'));
  await page.context().clearPermissions();
  await page.locator('#nightWeather').waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('#skyForecast').textContent.includes('대전 기준'));
  await page.locator('.explore-nav a').click();
  await page.locator('[data-section=journal]').click();
  await page.locator('summary').filter({hasText:'UFO'}).click();
  await page.getByText(/외계에서 왔다는 증거/).waitFor();
  await page.locator('.journal-grid .night-retry').click();
  await page.locator('.journal-item').waitFor();
  assert.equal(await page.locator('.journal-item').count(),1);
  assert.equal(await page.locator('.journal-item img').count(),0);
  assert.match(await page.locator('.journal-item').textContent(), /2026\.12\.16/);
  await page.goBack();
  await page.locator('[data-section=stories][aria-current=page]').waitFor();
});

test('the verdict and daytime explanation reserve space before the map menus at every width',async t=>{
  const root=path.resolve(__dirname,'..','star');
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  await page.route('**/*',r=>r.abort());
  await page.setContent(html.replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,''));
  for(const file of ['style.css','orbit.css','location-access.css','night.css','modes.css'])await page.addStyleTag({path:path.join(root,file)});
  for(const [width,height] of [[320,568],[390,844],[681,468],[1024,768]]) {
    await page.setViewportSize({width,height});
    for(const daytime of [false,true]){
      const result=await page.evaluate(daytime=>{
        document.querySelector('#nightVerdict').textContent='오늘 밤 관측하기 어려워요 · 구름이 많은 하늘이에요';
        document.querySelector('#dayPreview').hidden=!daytime;
        const box=s=>document.querySelector(s).getBoundingClientRect();
        return {verdict:box(daytime?'#dayPreview':'#nightVerdict').bottom,menu:box('.explore-nav').top,menuBottom:box('.explore-nav').bottom,mode:box('.map-mode-stack').top,right:box('.explore-nav').right};
      },daytime);
      assert.ok(result.verdict<=result.menu&&result.menuBottom<=result.mode&&result.right<=width,JSON.stringify({width,height,daytime,result}));
    }
  }
});
