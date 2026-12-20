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
  const requests = [], headers = {'Access-Control-Allow-Origin':'*'};
  let attempts = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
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
    const file = path.resolve(root,url.pathname.slice('/star/'.length)||'index.html');
    if (url.hostname!=='fixture.test'||!file.startsWith(root+path.sep)||!fs.existsSync(file)) return route.abort();
    return route.fulfill({path:file});
  });
  let resume;
  const gate=new Promise(resolve=>{resume=resolve});
  await page.route('**/star/assets/catalog.json',async route=>{await gate;await route.fallback()});
  await page.goto('https://fixture.test/star/',{waitUntil:'commit'});
  const weather=page.locator('#weatherOpen');
  await weather.waitFor();
  assert.equal(await weather.isDisabled(),true);
  resume();
  await page.waitForFunction(()=>!document.getElementById('weatherOpen')?.disabled);
  assert.equal(await weather.getAttribute('aria-busy'),null);
  // The compact weather card on the map asks first; its retry text stays on the map.
  await page.waitForFunction(()=>document.querySelector('#skyForecast')?.dataset.state==='error');
  assert.deepEqual(requests,['?city=seoul']);
  const bounds = await page.locator('.explore-nav').boundingBox();
  assert.ok(bounds.x+bounds.width<=320);
  const original=await page.locator('#angle').innerText();
  await page.locator('#chart').press('ArrowRight');
  await page.waitForFunction(a=>document.querySelector('#angle').innerText!==a,original);
  const direction=await page.locator('#angle').innerText();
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
  await page.context().setGeolocation({latitude:36.35,longitude:127.38});
  await page.context().grantPermissions(['geolocation'],{origin:'https://fixture.test'});
  await page.getByText('대전 · 19:00 예보').waitFor();
  const follow=page.locator('.night-follow');
  assert.equal(await follow.isVisible(),false);
  assert.match(await page.locator('#nightContent .night-note').first().innerText(),/내 위치/);
  const region=page.locator('#nightWeather select');
  await region.selectOption('busan');
  await page.getByText('부산 · 19:00 예보').waitFor();
  await page.keyboard.press('Escape');
  await weather.click();
  await page.getByText('부산 · 19:00 예보').waitFor();
  assert.deepEqual(requests,['?city=seoul','?city=seoul','?city=seoul','?city=daejeon','?city=busan']);
  assert.match(await follow.innerText(),/대전/);
  assert.ok((await follow.boundingBox()).height>=44);
  assert.ok(await page.locator('#nightWeather').evaluate(n=>n.scrollWidth<=n.clientWidth));
  await follow.click();
  await page.getByText('대전 · 19:00 예보').waitFor();
  assert.equal(await region.evaluate(n=>n===document.activeElement),true);
  assert.equal(await follow.isVisible(),false);
  await region.selectOption('busan');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#angle').innerText(),direction);
  await page.setViewportSize({width:390,height:820});
  await page.waitForFunction(()=>document.querySelector('#skyForecast strong')&&document.querySelector('#skyForecast').textContent.includes('대전 인근'));
  const brief=page.locator('#skyForecast');
  await brief.waitFor();
  assert.equal(await brief.locator('.weather-art').count(),1);
  assert.match(await brief.innerText(),/3°/);
  const links=await page.locator('#groundBanners').boundingBox(),strip=await brief.boundingBox();
  assert.ok(strip.y+strip.height<=links.y);
  await brief.click();
  await page.getByText('대전 · 19:00 예보').waitFor();
  assert.equal(requests.filter(q=>q==='?city=daejeon').length,1);
  assert.ok(requests.every(q=>/^\?city=[a-z]+$/.test(q)));
  await page.context().clearPermissions();
  await page.locator('#nightWeather').waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('#skyForecast').textContent.includes('서울 기준'));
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
