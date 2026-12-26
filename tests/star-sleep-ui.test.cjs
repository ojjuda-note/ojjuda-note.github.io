const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const origin = 'https://ojjuda.kr';
const root = path.resolve(__dirname,'..');

// Serve the actual catalogue, probes and recordings without contacting production.
async function serve(route) {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin !== origin) return route.fulfill({json:{},headers:{'Access-Control-Allow-Origin':'*'}});
  if (url.pathname.startsWith('/shared/app-icons/monthly/')) return route.fulfill({path:path.join(root,'star/icon-192.png')});
  const file = path.join(root,url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname);
  const range = request.headers().range?.match(/^bytes=(\d+)-(\d*)$/);
  if (range && url.pathname.startsWith('/sleep/media/')) {
    const size = fs.statSync(file).size;
    const start = Number(range[1]);
    const end = Math.min(size-1,Number(range[2] || start+1024*1024-1));
    const body = Buffer.alloc(end-start+1);
    const fd = fs.openSync(file,'r');
    try { fs.readSync(fd,body,0,body.length,start); } finally { fs.closeSync(fd); }
    return route.fulfill({status:206,body,contentType:file.endsWith('m4a')?'audio/mp4':'video/mp4',
      headers:{'Content-Range':`bytes ${start}-${end}/${size}`,'Accept-Ranges':'bytes'}});
  }
  // Leave the background cache fill pending until the session cancels it.
  if (url.pathname.startsWith('/sleep/media/')) return;
  return route.fulfill({path:file});
}

async function layout(page) {
  for (const [width,height] of [[320,568],[1440,900],[390,844]]) {
    await page.setViewportSize({width,height});
    const issues = await page.evaluate(()=>{
      const errors = [];
      for (const el of document.querySelectorAll('html,#sleep-screen,.sleep-ui main')) {
        if (el.scrollWidth > innerWidth) errors.push(el.tagName);
      }
      for (const link of document.querySelectorAll('.mode-switch a')) {
        if (!link.offsetWidth) continue;
        const r = link.getBoundingClientRect();
        if (r.width<40 || r.height<40 || r.left<0 || r.right>innerWidth ||
            document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==link) errors.push(link.textContent);
        for (const bar of document.querySelectorAll('.sky-head,.explore-nav,.mapbar')) {
          const b = bar.getBoundingClientRect();
          if (b.left<r.right && b.right>r.left && b.top<r.bottom && b.bottom>r.top) errors.push(bar.className);
        }
      }
      return errors;
    });
    assert.deepEqual(issues,[],String(width)+JSON.stringify(issues));
  }
}

async function checkSilence(page) {
  assert.equal(await page.evaluate(()=>{
    for (const type of ['click','pointerup','keydown']) document.body.dispatchEvent(new Event(type,{bubbles:true}));
    dispatchEvent(new StorageEvent('storage',{key:'ojjuda.star.guitar.enabled',newValue:'on'}));
    dispatchEvent(new Event('focus'));
    dispatchEvent(new Event('pageshow'));
    document.dispatchEvent(new Event('visibilitychange'));
    return document.querySelector('body > audio').paused && window.guitarStarts===0;
  }),true);
}

for (const entry of ['/star/','/star/sleep.html','/sleep/']) test('Sleep playback and navigation from '+entry,async t=>{
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  t.after(()=>browser.close());
  const page = await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
  await page.route('**/*',serve);
  await page.addInitScript(()=>{
    sessionStorage.setItem('ojjuda:tester-popup:session-closed','1');
    localStorage.setItem('ojjuda.sky.show-satellites','false');
    window.guitarStarts = 0;
    window.fullscreenTargets = [];
    const requestFullscreen = Element.prototype.requestFullscreen;
    Element.prototype.requestFullscreen = function() {
      window.fullscreenTargets.push(this.id || this.tagName);
      return requestFullscreen.apply(this,arguments);
    };
    const ramp = AudioParam.prototype.linearRampToValueAtTime;
    const set = AudioParam.prototype.setValueAtTime;
    AudioParam.prototype.setValueAtTime = function(value,time) {
      if (value===0) this.fadeStart = time;
      return set.call(this,value,time);
    };
    AudioParam.prototype.linearRampToValueAtTime = function(value,time) {
      window.fadeDuration = time-this.fadeStart;
      return ramp.call(this,value,time);
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function() {
      if (this.tagName==='AUDIO') {
        if (this.parentNode===document.body) window.guitarStarts++;
        else window.recording = this;
      }
      return play.call(this);
    };
  });
  await page.goto(origin+entry);
  const star = entry.startsWith('/star/');
  const guitar = page.locator('#guitarMusic');
  if (entry==='/star/') {
    await page.locator('#skyLoad').waitFor({state:'hidden'});
    await layout(page);
    await page.click('#expand');
    await page.locator('#map-screen .mode-switch').waitFor({state:'hidden'});
    await page.click('#expand');
    await page.locator('#map-screen .mode-switch').waitFor();
    // The expand clicks are first interactions, so the default-on BGM may already be starting.
    await page.waitForFunction(()=>!document.querySelector('body > audio').paused,null,{timeout:5000}).catch(()=>{});
    if (await page.evaluate(()=>document.querySelector('body > audio').paused)) await guitar.click();
    await page.waitForFunction(()=>!document.querySelector('body > audio').paused);
    await page.evaluate(()=>{ window.guitarStarts=0; window.sameDocument=true; });
    await page.click('#map-screen a[href="./sleep.html"]');
    assert.equal(await page.evaluate(()=>window.sameDocument),true);
  }
  await page.waitForFunction(()=>document.querySelectorAll('.sleep-ui button.card').length===15);
  if (star) {
    await checkSilence(page);
    assert.equal(await page.textContent('#sleep-screen [aria-current]'),'오쭈다 별밤');
  }
  await layout(page);
  const card = page.locator('.sleep-ui button.card').first();
  await card.click();
  await page.getByRole('button',{name:'오쭈다 별밤 재생 닫기'}).click();
  await card.waitFor();
  await card.click();
  await page.keyboard.press('Escape');
  await card.waitFor();
  await card.click();
  await page.waitForFunction(()=>window.recording && !recording.paused && Number(document.querySelector('#night video')?.style.opacity)>0);
  assert.equal(await page.locator('button:visible,.mode-switch:visible').count(),1);
  assert.equal(await page.getByRole('button',{name:'오쭈다 별밤 재생 닫기'}).isVisible(),true);
  if (star) await checkSilence(page);
  await page.waitForFunction(()=>Number(document.querySelector('#night video').style.opacity)===.95);
  assert.ok(Math.abs(await page.evaluate(()=>window.fadeDuration)-1.8)<.001);
  // Playback fills the screen with the fixed #night overlay and never asks for browser
  // fullscreen, which makes Android Chrome and the TWA show the system exit toast.
  assert.equal(await page.evaluate(()=>document.fullscreenElement),null);
  assert.equal(await page.evaluate(()=>window.fullscreenTargets.includes('night')),false);
  const stage = await page.evaluate(()=>{
    const night=document.querySelector('#night');
    const r=night.getBoundingClientRect();
    const v=night.querySelector('video').getBoundingClientRect();
    return {position:getComputedStyle(night).position,x:r.x,y:r.y,width:r.width,height:r.height,
      viewportWidth:innerWidth,viewportHeight:innerHeight,videoWidth:v.width,videoHeight:v.height};
  });
  assert.equal(stage.position,'fixed');
  assert.equal(stage.x,0);
  assert.equal(stage.y,0);
  assert.equal(stage.width,stage.viewportWidth);
  assert.equal(stage.height,stage.viewportHeight);
  assert.ok(stage.videoWidth>0 && stage.videoHeight>0);
  await page.mouse.move(100,200);
  const held = Date.now();
  await page.mouse.down();
  await page.getByText('한 번 더 누르면 종료').waitFor();
  assert.ok(Date.now()-held>=2650);
  await page.mouse.up();
  await page.mouse.click(100,200);
  await card.waitFor();
  assert.equal(await page.evaluate(()=>recording.paused && !recording.hasAttribute('src')),true);
  if (star) {
    await checkSilence(page);
    if (entry==='/star/') {
      await card.click();
      await page.waitForFunction(()=>!recording.paused);
      await page.goBack();
    } else await page.click('#sleep-screen a[href="./"]');
    await guitar.waitFor();
    await page.waitForFunction(()=>recording.paused && !recording.hasAttribute('src') &&
      !document.querySelector('#sleep-screen video[src]'));
    assert.equal(await page.evaluate(()=>recording.paused && !recording.hasAttribute('src') &&
      !document.querySelector('#sleep-screen video[src]') && !document.querySelector('#night video')),true);
    assert.equal(await page.evaluate(()=>window.fullscreenTargets.includes('night')),false);
    await guitar.click();
    await page.waitForFunction(()=>!document.querySelector('body > audio').paused);
    assert.equal(await page.evaluate(()=>document.querySelector('body > audio').muted),false);
    if (entry==='/star/') {
      await page.evaluate(()=>{ window.guitarStarts=0; });
      await page.goForward();
      await card.waitFor();
      await checkSilence(page);
      assert.equal(await page.locator('.sleep-ui nav button').count(),10);
    }
  }
  if (!star) {
    await card.click();
    await page.waitForFunction(()=>!recording.paused);
    await page.evaluate(()=>{
      const now = performance.now.bind(performance);
      performance.now = ()=>now()+5400001;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.getByText('화면을 꺼 주세요').waitFor();
    assert.equal(await page.evaluate(()=>recording.paused && !document.querySelector('#night video')),true);
  }
  assert.equal(await page.evaluate(()=>window.fullscreenTargets.includes('night')),false);
  assert.deepEqual(errors,[]);
});
