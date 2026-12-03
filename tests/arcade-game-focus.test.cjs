const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const origin = 'https://arcade.test';
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

function guestArcade() {
  const helpers = /app\/world\/world-navigation|shared\/games\/(world-game-(assets|focus)|game-entry|game-results|arcade-practice)/;
  let html = read('world.html')
    .replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/g, (tag,src) => helpers.test(src) ? tag : '')
    .replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";', 'const screwGame={};');
  const boot = html.indexOf('j1(()=>H());gm(');
  assert.ok(boot > 0);
  return html.slice(0,boot) + "D.online=false;D.user=null;D.parkGuest=true;gm();xf('arcade');" + html.slice(html.indexOf('</script>',boot));
}

test('canvas and billiards games own keyboard focus and return it to the game card', async t => {
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(3500);
  await page.addInitScript(() => {
    window.OJJUDA_CONFIG={supabaseUrl:location.origin,supabaseKey:'fixture'};
    window.supabase={createClient:() => ({})};
  });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
    if (url.pathname === '/world.html') return route.fulfill({contentType:'text/html',body:guestArcade()});
    const file = path.join(root,url.pathname);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
    return route.fulfill({status:404,body:''});
  });

  for (const game of ['mole','breakout','carom4']) await t.test(game,async () => {
    await page.goto(origin+'/world.html?tab=arcade');
    const card = page.locator('.gbtn[data-v="'+game+'"]');
    await card.press('Enter');
    const isBilliards = game === 'carom4';
    const overlay = page.locator('#gov');
    const start = isBilliards ? page.locator('[data-act="bl-start"][data-mode="ai"]') : overlay.locator('[data-g=start]');
    await start.first().press('Enter');
    await overlay.waitFor();
    const ownsFocus = () => page.evaluate(() => document.getElementById('gov').contains(document.activeElement));
    assert.equal(await ownsFocus(), true, 'focus belongs to the game as play begins');
    assert.equal(await page.locator('#app').evaluate(shell=>shell.inert),true);
    for (const direction of ['Tab','Shift+Tab']) for(let step=0;step<10;step++) {
      await page.keyboard.press(direction);
      assert.equal(await ownsFocus(),true,'focus stays inside during '+direction+' '+step);
    }
    await page.keyboard.press('Escape');
    const resume = page.getByRole('button',{name:'게임 계속하기',exact:true});
    console.log('esc',game,await page.evaluate(()=>[document.activeElement.outerHTML.slice(0,150),document.querySelector('#gov')?.id]));
    await resume.press('Enter');
    await page.waitForTimeout(40);console.log('resume',game,await page.evaluate(()=>[document.activeElement.outerHTML.slice(0,190),document.querySelector('#gov')?.id]));
    assert.equal(await ownsFocus(),true,'dismissing the exit dialog resumes game focus');
    await overlay.locator(isBilliards?'[data-bl=close]':'[data-g=close]').click();
    const exit = page.getByRole('button',{name:/^(오락실로 나가기|나가기|종료하기|게임 나가기)$/}).last();
    if (await exit.count() && await exit.isVisible()) await exit.click();
    await overlay.waitFor({state:'detached'});
    assert.equal(await page.locator('#app').evaluate(shell=>shell.inert),false);
    assert.equal(await card.evaluate(node=>node===document.activeElement),true);
  });

  await t.test('Mines exit and difficulty controls fit narrow touch screens',async () => {
    for(const width of [320,390]) {
      await page.setViewportSize({width,height:730});
      await page.goto(origin+'/world.html?tab=arcade');
      await page.locator('.gbtn[data-v=mines]').click();
      const game=page.frameLocator('iframe[title="지뢰찾기"]');
      await game.locator('#minesStart').click();
      const controls=await game.locator('#face2,#menu button').evaluateAll(nodes=>nodes.map(node=>{
        const box=node.getBoundingClientRect();
        return {width:box.width,height:box.height,left:box.left,right:box.right,viewport:innerWidth};
      }));
      assert.equal(controls.length,10);
      assert.ok(controls.every(box=>box.width>=44 && box.height>=44 && box.left>=0 && box.right<=box.viewport));
      assert.equal(await game.locator('#menu button').first().innerText(),'입문');
    }
  });
});
