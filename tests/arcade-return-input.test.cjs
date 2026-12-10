const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const origin = 'https://arcade.test';
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

function arcadeDocument() {
  let html = read('world.html')
    .replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g, '')
    .replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";', 'const screwGame={};');
  const helpers = ['app/world/world-navigation.js', 'features/arcade/arcade-promotions.js'].map(read).join('\n');
  html = html.replace('<script type="module">', () => '<script>'+helpers+'</script><script type="module">');
  const start = html.indexOf('j1(()=>H());gm(');
  assert.ok(start > 0);
  // Open the normal arcade offline; deliver the real on-join panel update during input.
  const boot = `window.presenceArrived=()=>{g.place.ch=2;Bf()};
  gm();xf('arcade');`;
  return html.slice(0, start) + boot + html.slice(html.indexOf('</script>', start));
}

test('returning from One Card keeps Janggi under the pointer during presence updates', async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args:['--no-sandbox'] });
  try {
    const page = await browser.newPage({ hasTouch:true });
    await page.addInitScript(() => {
      window.OJJUDA_CONFIG = {supabaseUrl:location.origin,supabaseKey:'fixture'};
      window.supabase = {createClient:() => ({rpc:() => ({abortSignal:() => new Promise(resolve => {
        window.finishRankRead = () => resolve({data:{
          generated_at:'2026-12-04T00:00:00Z',games:[{game:'tank',plays:100}]
        }});
      })})})};
    });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/world.html') return route.fulfill({contentType:'text/html',body:arcadeDocument()});
      if (url.pathname === '/games/onecard/') return route.fulfill({contentType:'text/html',body:read('games/onecard/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'')});
      const file = path.join(root, url.pathname);
      if (fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
      return route.fulfill({status:404,body:''});
    });
    await page.goto(origin+'/world.html?tab=arcade');
    for (const width of [390,674]) {
      await page.setViewportSize({width,height:750});
      for (let attempt = 0; attempt < 10; attempt++) for (const input of ['mouse','tap','keyboard']) {
        await page.locator('[data-v=onecard]').click();
        await page.locator('#entry-arcade-back').click();
        const game = page.locator('[data-v=janggi]');
        await game.waitFor();
        await page.waitForFunction(() => typeof window.finishRankRead === "function");
        await page.evaluate(event => {
          const target = document.querySelector('[data-v=janggi]');
          target.addEventListener(event, () => {
            window.presenceArrived();
            window.finishRankRead();
          }, {once:true});
        }, input === 'keyboard' ? 'keydown' : 'pointerdown');
        if (input === 'mouse') await game.click();
        if (input === 'tap') await game.tap();
        if (input === 'keyboard') await game.press('Enter');
        await page.getByRole('dialog',{name:'장기',exact:true}).waitFor({timeout:2500});
        assert.equal(await page.locator('#pch').textContent(), '2호점');
        assert.equal(await page.locator('[data-v=tank] .arcade-badge').textContent(), '인기');
        await page.getByRole('dialog',{name:'장기',exact:true}).getByRole('button',{name:'닫기',exact:true}).first().click();
      }
    }
  } finally { await browser.close(); }
});

test('One Card explains the actual account’s computer mode before and after returning from online play', async () => {
  const browser = await chromium.launch({ executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args:['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/config.js') return route.fulfill({contentType:'text/javascript',body:`
        let session={user:{id:'member'},access_token:'fixture'};
        const listeners=new Set();
        window.signOut=()=>{session=null;for(const fn of listeners)fn('SIGNED_OUT',null)};
        window.OjjudaGetClient=async()=>({auth:{
          getSession:async()=>({data:{session}}),
          onAuthStateChange(fn){listeners.add(fn);return {data:{subscription:{unsubscribe(){listeners.delete(fn)}}}}}
        },functions:{invoke:async()=>({data:{ok:true,userId:'member',room:null,rooms:[]}})}});
      `});
      const file = url.pathname.endsWith('/') ? path.join(root,url.pathname,'index.html') : path.join(root,url.pathname);
      return fs.existsSync(file) ? route.fulfill({path:file}) : route.fulfill({status:404,body:''});
    });
    await page.goto(origin+'/games/onecard/');
    const note = page.locator('#solo-ranking-note');
    await page.waitForFunction(() => document.querySelector('#solo-ranking-note').textContent.includes('승리하면'));
    await page.locator('#online-open').click();
    await page.locator('#solo-mode').click();
    assert.match(await note.textContent(), /승리하면 연승을 기록/);
    await page.evaluate(() => window.signOut());
    assert.match(await note.textContent(), /비회원 경기는 순위에서 제외/);
  } finally { await browser.close(); }
});
