const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const origin = 'https://pajang.test';
const output = path.join(__dirname, 'artifacts/pajang-entrance');
const generatedAssets = process.env.PAJANG_FILM_ASSETS;

// Use the actual document and stylesheet order. The member/auth application is
// held outside this fixture so gate transitions can be exercised independently.
async function documentFixture(name) {
  const html = await fs.readFile(path.join(root, 'features/pajang', name), 'utf8');
  return html.replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>[\s\S]*?<\/script>/g,
    (tag, src) => src.includes('/entrance-film.mjs') ? tag : '')
    .replace(/<link\b[^>]*\brel="(?:preconnect|modulepreload)"[^>]*>/g, '');
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
  const errors = [];
  await fs.mkdir(output, {recursive:true});
  try {
    async function open({name='station.html', width=390, height=844, motion='no-preference', reject=false, fresh=false, nativeMedia=false, codec='mp4'}={}) {
      const context = await browser.newContext({viewport:{width,height}, reducedMotion:motion, locale:'ko-KR', serviceWorkers:'block'});
      const requested = [];
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        requested.push(url.pathname);
        if (url.origin !== origin) return route.fulfill({contentType:'text/css',body:''});
        if (url.pathname === '/features/pajang/'+name) return route.fulfill({contentType:'text/html', body:await documentFixture(name)});
        const media = generatedAssets && /^\/features\/pajang\/assets\/entrance-ripple(?:-[a-z0-9]+)*\.(?:mp4|webm|webp)$/.test(url.pathname);
        const file = media ? path.resolve(generatedAssets,path.basename(url.pathname)) : path.resolve(root, '.'+url.pathname);
        if (!media && !file.startsWith(root+path.sep)) return route.abort();
        try {
          const types={'.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.mp4':'video/mp4','.webm':'video/webm'};
          return route.fulfill({contentType:types[path.extname(file)] || 'application/octet-stream', body:await fs.readFile(file)});
        } catch { return route.abort(); }
      });
      // Media progression is explicit: a missing video or blocked autoplay must
      // never delay authentication or the form the real application reveals.
      await context.addInitScript(({reject,fresh,nativeMedia,codec}) => {
        if (!fresh) localStorage.setItem('sb-fixture-auth-token','saved');
        if (nativeMedia) return;
        const proto=HTMLMediaElement.prototype;
        proto.canPlayType=function(type) { return type.startsWith('video/'+codec) ? 'probably' : ''; };
        proto.play=function() {
          this.dataset.playCalls=String(Number(this.dataset.playCalls||0)+1);
          if (reject) return Promise.reject(new DOMException('Autoplay blocked','NotAllowedError'));
          this.dataset.fakePaused='false';
          queueMicrotask(()=>this.dispatchEvent(new Event('playing')));
          return Promise.resolve();
        };
        proto.pause=function() { this.dataset.fakePaused='true'; };
        proto.load=function() { this.dataset.loadCalls=String(Number(this.dataset.loadCalls||0)+1); };
        HTMLVideoElement.prototype.requestVideoFrameCallback=function(callback) { return requestAnimationFrame(now=>callback(now,{mediaTime:this.currentTime})); };
        HTMLVideoElement.prototype.cancelVideoFrameCallback=function(id) { cancelAnimationFrame(id); };
        Object.defineProperty(proto,'paused',{get(){return this.dataset.fakePaused!=='false';}});
        Object.defineProperty(proto,'readyState',{get(){return 2;}});
        Object.defineProperty(proto,'currentTime',{get(){return Number(this.dataset.fakeTime||0);},set(value){this.dataset.fakeTime=String(value);}});
      }, {reject,fresh,nativeMedia,codec});
      const page = await context.newPage();
      page.on('pageerror', error=>errors.push(error.message));
      await page.goto(origin+'/features/pajang/'+name, {waitUntil:'load'});
      return {page,context,requested};
    }

    for (const viewport of [{width:320,height:740},{width:390,height:844},{width:1440,height:900}]) {
      const codec=viewport.width===390?'webm':'mp4';
      const {page,context}=await open({...viewport,codec});
      await page.waitForFunction(()=>document.querySelector('.flight-video')?.getAttribute('src'));
      assert.ok(new URL(await page.locator('video').getAttribute('src')).pathname.endsWith('.'+codec));
      const metrics=await page.locator('.flight-scene').evaluate(element=>{
        const rect=element.getBoundingClientRect();
        return {x:rect.x,y:rect.y,width:rect.width,height:rect.height,
          fit:getComputedStyle(element.querySelector('video')).objectFit,
          overflow:document.documentElement.scrollWidth>innerWidth,
          text:element.querySelector('.flight-wordmark').textContent.trim()};
      });
      assert.deepEqual(metrics,{x:0,y:0,width:viewport.width,height:viewport.height,fit:'cover',overflow:false,text:'오쭈다 소개팅'});
      const opacity=()=>page.locator('.flight-wordmark').evaluate(node=>Number(getComputedStyle(node).opacity));
      const before=await opacity();
      await page.locator('video').evaluate(video=>{video.currentTime=4;video.dispatchEvent(new Event('timeupdate'));});
      await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.flight-wordmark')).opacity)>.98);
      assert.ok((await opacity())>before, 'the title follows actual video progress');
      await page.screenshot({path:path.join(output, `entrance-${viewport.width}.png`)});
      await page.evaluate(()=>{window.savedVideo=document.querySelector('video');document.querySelector('#gate').hidden=true;document.querySelector('#station').hidden=false;document.querySelector('#station').innerHTML='<button id="ready-action">계속</button>';});
      await page.waitForFunction(()=>window.savedVideo.paused&&!window.savedVideo.hasAttribute('src'));
      await page.locator('#ready-action').click();
      assert.equal(await page.locator('.flight-scene').isVisible(),false);
      await context.close();
    }
    console.log('PASS 320/390/1440 full viewport, media-timed title, immediate handoff and source cleanup');

    {
      const {page,context,requested}=await open({motion:'reduce'});
      assert.equal(await page.locator('video').getAttribute('src'),null);
      assert.equal(await page.locator('video').evaluate(video=>Number(video.dataset.playCalls||0)),0);
      assert.equal(await page.locator('.flight-wordmark').evaluate(node=>Number(getComputedStyle(node).opacity)),1);
      assert.ok(!requested.some(url=>/\.(?:mp4|webm)$/.test(url)));
      await context.close();
    }
    console.log('PASS reduced motion shows the title without requesting or playing a video');

    for (const reject of [true,false]) {
      const {page,context}=await open({reject});
      if (!reject) await page.locator('video').evaluate(video=>video.dispatchEvent(new Event('error')));
      await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.flight-wordmark')).opacity)>.98);
      await page.evaluate(()=>{window.savedVideo=document.querySelector('video');document.querySelector('#gate').innerHTML='<p>다시 로그인해 주세요.</p><button id="login-action">로그인</button>';});
      await page.locator('#login-action').click();
      await page.waitForFunction(()=>window.savedVideo.paused&&!window.savedVideo.hasAttribute('src'));
      assert.equal(await page.locator('.flight-scene').count(),0);
      await context.close();
    }
    console.log('PASS autoplay refusal and media failure retain the fallback; login/error replacement stays usable');

    {
      const {page,context,requested}=await open({name:'index.html',fresh:true});
      assert.equal(await page.locator('#gate > .pajang-invitation').count(),1);
      assert.equal(await page.locator('#gate > .flight-scene').count(),0);
      assert.ok(!requested.some(url=>/\.(?:mp4|webm)$/.test(url)));
      await page.evaluate(()=>{
        const gate=document.querySelector('#gate');
        const loading=document.querySelector('#pajang-initial-loading');
        gate.replaceChildren(...loading.content.childNodes);
      });
      await page.waitForFunction(()=>document.querySelector('.flight-video')?.hasAttribute('src'));
      await page.evaluate(()=>{
        Object.defineProperty(document,'hidden',{configurable:true,value:true});
        document.dispatchEvent(new Event('visibilitychange'));
      });
      assert.equal(await page.locator('video').evaluate(video=>video.paused),true);
      await page.evaluate(()=>{
        Object.defineProperty(document,'hidden',{configurable:true,value:false});
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForFunction(()=>!document.querySelector('video').paused);
      await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
      await page.waitForFunction(()=>!document.querySelector('video').hasAttribute('src')&&document.querySelector('video').paused);
      await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
      await page.waitForFunction(()=>document.querySelector('video').hasAttribute('src'));
      await context.close();
    }
    console.log('PASS public template does not load the film; restoration, visibility and page history clean up correctly');
    if (generatedAssets) {
      for (const viewport of [{width:390,height:844},{width:1440,height:900}]) {
        const {page,context}=await open({...viewport,nativeMedia:true});
        await page.waitForFunction(()=>{
          const video=document.querySelector('video');
          return !video.paused&&video.currentTime>.2&&video.videoWidth>0;
        },{},{timeout:10000});
        assert.deepEqual(await page.locator('video').evaluate(video=>({width:video.videoWidth,height:video.videoHeight,muted:video.muted,inline:video.playsInline,loop:video.loop})),
          {width:1080,height:1080,muted:true,inline:true,loop:false});
        await page.waitForFunction(()=>document.querySelector('video').currentTime>=3.4);
        assert.equal(await page.locator('.flight-wordmark').evaluate(node=>getComputedStyle(node).opacity),'1');
        await page.screenshot({path:path.join(output,`entrance-video-${viewport.width}.png`)});
        await context.close();
      }
      console.log('PASS actual 1080p film plays natively on mobile and desktop with synchronized title');
    }
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
