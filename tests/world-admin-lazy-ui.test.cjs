const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
let world = read('world.html').replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g,
  tag => /world-admin-loader\.js|world-deferred-features\.js|note\/operations\.js/.test(tag) ? tag : '');
const boot = world.indexOf('j1(()=>H());gm(');
assert.ok(boot > 0, 'replace the live service boot only');
function fixtureBoot() {
  const fixture = window.worldAdminFixture = {renders:0, mounts:[], destroys:[]};
  const render = H;
  H = () => { fixture.renders++; return render(); };
  fixture.open = tab => { D.isAdmin = true; g.tab = 'admin'; L.area = 'support'; L.tab = tab || 'reports'; H(); };
  fixture.gallery = () => {
    D.isAdmin = true; g.tab = 'admin'; worldAdminService = 'pajang';
    L.area = 'content'; L.tab = 'pajang-characters'; H();
  };
  fixture.assessments = () => {
    D.isAdmin=true; g.tab='admin'; worldAdminService='pajang';
    L.area='content'; L.tab='pajang-assessments'; H();
  };
  fixture.leave = () => { D.isAdmin = false; g.tab = 'my'; H(); };
  D.online = true; D.user = {id:'synthetic-member'}; D.isAdmin = false; g.tab = 'my'; H();
}
world = world.slice(0, boot) + `(${fixtureBoot.toString()})();\n` + world.slice(world.indexOf('</script>', boot));
const operations = `
  (() => {
    const mount = (name, options) => {
      worldAdminFixture.mounts.push(name);
      options.container.textContent = name + ' module ready';
      return {canLeave:()=>true, hasDraft:()=>false, destroy(){worldAdminFixture.destroys.push(name);}};
    };
    window.OjjudaOperations = {
      renderReports:options=>Promise.resolve(mount('reports', options)),
      renderSupport:options=>Promise.resolve(mount('support', options))
    };
  })();`;

(async () => {
  const browser = await chromium.launch({headless:true,
    executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args:['--no-sandbox', '--disable-dev-shm-usage']});
  try {
    for (const failFirst of [false, true]) {
      const context = await browser.newContext({viewport:{width:390, height:844}});
      const requests = [], errors = [];
      let hold = null, release = null, failures = failFirst ? 1 : 0;
      let releaseGallery;
      const delayedGallery = new Promise(resolve => { releaseGallery = resolve; });
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname !== 'fixture.test') return route.abort();
        const pathname = url.pathname;
        requests.push(pathname);
        if (pathname === '/world.html') return route.fulfill({contentType:'text/html', body:world});
        if (pathname === '/admin/world-admin-loader.js') return route.fulfill({contentType:'text/javascript', body:read('admin/world-admin-loader.js')});
        if (pathname === '/app/world/world-deferred-features.js') return route.fulfill({contentType:'text/javascript', body:read('app/world/world-deferred-features.js')});
        if (pathname === '/note/support.js') return route.fulfill({contentType:'text/javascript',body:'window.OjjudaNoteSupport={install(){}};'});
        if (pathname === '/admin/pajang-assessments.mjs') return route.fulfill({contentType:'text/javascript',body:`
          export function mountAssessments({container}){
            container.textContent='assessment menu ready';
            return {destroy(){worldAdminFixture.destroys.push('assessments')}};
          }`});
        if (pathname === '/admin/pajang-characters.mjs') {
          await delayedGallery;
          return route.fulfill({contentType:'text/javascript', body:`
            worldAdminFixture.galleryLoaded=true;
            export function mountCharacterGallery(host){
              worldAdminFixture.mounts.push('characters'); host.textContent='character gallery ready';
              return () => worldAdminFixture.destroys.push('characters');
            }`});
        }
        if (pathname === '/note/operations.js') {
          if (failures) { failures--; return route.abort(); }
          if (hold) await hold;
          return route.fulfill({contentType:'text/javascript', body:operations});
        }
        if (pathname === '/shared/games/chacha-rush-portal.js') return route.fulfill({contentType:'text/javascript', body:'export const installChachaRushPortal = () => ({ open() {} });'});
        if (pathname === '/games/janggi/pro-ai.mjs') return route.fulfill({contentType:'text/javascript', body:'export const chooseJanggiProMove = () => null;'});
        if (pathname.endsWith('.css')) return route.fulfill({contentType:'text/css', body:''});
        if (/\.m?js$/.test(pathname)) return route.fulfill({contentType:'text/javascript', body:'/* synthetic administrator module */'});
        return route.abort();
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      const count = filename => requests.filter(value => value === '/note/' + filename).length;
      try {
        await page.goto('https://fixture.test/world.html', {waitUntil:'domcontentloaded'});
        await page.waitForFunction(() => window.worldAdminFixture?.renders > 0);
        assert.equal(count('operations.js'), 0, 'an ordinary member does not request the administrator module');
        assert.equal(count('support.js'),0,'an ordinary member does not request the support panel');
        assert.equal(count('operations.css'), 0, 'an ordinary member does not request administrator styles');
        assert.ok(!requests.includes('/admin/pajang-characters.mjs'));
        const firstRequest=page.waitForRequest('**/admin/pajang-characters.mjs?*');
        await page.evaluate(() => worldAdminFixture.gallery());
        await firstRequest;
        assert.equal(count('operations.js'),0,'opening the gallery does not load moderation');
        await page.evaluate(() => worldAdminFixture.leave());
        releaseGallery();
        await page.waitForFunction(() => worldAdminFixture.galleryLoaded);
        assert.deepEqual(await page.evaluate(() => worldAdminFixture.mounts),[],'a late import cannot mount after loss of access');
        await page.evaluate(() => worldAdminFixture.gallery());
        await page.locator('#world-admin-pajang-characters').getByText('character gallery ready').waitFor();
        await page.evaluate(() => worldAdminFixture.leave());
        assert.deepEqual(await page.evaluate(() => worldAdminFixture.destroys),['characters']);
        await page.evaluate(() => worldAdminFixture.assessments());
        await page.locator('#world-admin-pajang-assessments').getByText('assessment menu ready').waitFor();
        await page.evaluate(() => worldAdminFixture.leave());
        assert.deepEqual(await page.evaluate(() => worldAdminFixture.destroys), ['characters','assessments']);
        const before = await page.evaluate(() => worldAdminFixture.renders);
        hold = new Promise(resolve => { release = resolve; });
        await page.evaluate(() => worldAdminFixture.open());
        await page.locator('#world-operations').waitFor();
        if (failFirst) {
          const retry = page.locator('#world-operations').getByRole('button', {name:'다시 시도'});
          await retry.waitFor(); await retry.click();
        }
        assert.equal(await page.evaluate(() => window.OjjudaOperations), undefined, 'the first administrator screen waits for its delayed module');
        release(); hold = null;
        await page.locator('#world-operations').getByText('reports module ready', {exact:true}).waitFor();
        assert.ok(await page.evaluate(before => worldAdminFixture.renders > before + 1, before), 'successful loading rerenders the real World shell');
        assert.deepEqual(await page.evaluate(() => worldAdminFixture.mounts), ['characters','reports']);
        assert.equal(count('operations.js'), failFirst ? 2 : 1, 'retry requests only the failed script');
        for(const unrelated of ['accounts','groups','asset-library','visitors']) {
          assert.ok(!requests.includes('/admin/'+unrelated+'.js'),'report review never loads '+unrelated);
        }
        assert.equal(count('operations.css'), 1, 'styles load once with the administrator tools');
        await page.evaluate(() => worldAdminFixture.open('feedback'));
        await page.locator('#world-operations').getByText('support module ready', {exact:true}).waitFor();
        assert.equal(count('support.js'),1,'administrator inquiries load their shared support dependency on first entry');
        await page.evaluate(() => { worldAdminFixture.leave(); worldAdminFixture.open(); });
        await page.locator('#world-operations').getByText('reports module ready', {exact:true}).waitFor();
        assert.equal(count('operations.js'), failFirst ? 2 : 1, 'subsequent administrator screens reuse the loaded module');
        assert.equal(count('operations.css'), 1);
        assert.deepEqual(errors, []);
      } finally { releaseGallery(); release?.(); await context.close(); }
    }
    console.log('PASS: ordinary members skip operations assets; first administrator opening, delayed loading, shell rerender, failed-script retry and later screen reuse');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
