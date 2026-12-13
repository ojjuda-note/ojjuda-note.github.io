const assert = require('node:assert/strict');
const {test, before, after} = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {pathToFileURL} = require('node:url');
const {JSDOM} = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const key = 'ojjuda:play-store:agit:v1';
const catalog = JSON.parse(read('shared/navigation/short-links.json'));
const home = 'https://ojjuda.kr/world.html?tab=hub&play_store=1';
let site, source, stage;
const tick = () => new Promise(resolve => setImmediate(resolve));
function write(name, text) {
  const file = path.join(site, name);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, text);
}

before(async () => {
  site = fs.mkdtempSync(path.join(os.tmpdir(), 'ojjuda-play-scope-'));
  for (const name of ['shared/pwa/play-store-scope.js', 'shared/pwa/app-identity.js', 'shared/navigation/section-back.js', 'shared/navigation/short-links.json']) write(name, read(name));
  for (const route of catalog.routes) {
    const url = new URL(route.target, home);
    write(url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''), '<!doctype html><html><head><script>window.gameBooted=true</script></head><body></body></html>');
    for (const file of route.redirectFiles || []) write(url.pathname + file,
      '<!doctype html><html><head><script>window.gameBooted=true</script></head><body></body></html>');
  }
  for (const name of ['terms.html', 'privacy.html', 'guide.html', 'features/guide/agit-play.html', 'photo-ttang.html']) write(name, '<!doctype html><html><head><script>window.gameBooted=true</script></head><body></body></html>');
  for (const name of ['world.html', 'park/index.html', 'park/glasses.html']) write(name, read(name));
  const {buildShortLinks} = await import(pathToFileURL(path.join(root, 'scripts/build-short-links.mjs')));
  buildShortLinks(site, catalog);
  ({stagePlayStoreScope: stage} = await import(pathToFileURL(path.join(root, 'scripts/stage-play-store-scope.mjs'))));
  stage(site);
  source = fs.readFileSync(path.join(site, 'shared/pwa/play-store-scope.js'), 'utf8');
});
after(() => fs.rmSync(site, {recursive: true, force: true}));

function fixture({url = home, html = '<!doctype html><html><head></head><body></body></html>', stored = false, referrer} = {}) {
  const dom = new JSDOM(html, {url, ...(referrer ? {referrer} : {})});
  const {window} = dom;
  const navigations = [], opens = [];
  if (stored) window.sessionStorage.setItem(key, '1');
  window.open = (...args) => { opens.push(args); return null; };
  let stopped = 0;
  window.stop = () => { stopped++; };
  const location = Object.fromEntries(['href', 'origin', 'pathname'].map(name => [name, '']));
  for (const name of ['href', 'origin', 'pathname']) Object.defineProperty(location, name, {get: () => window.location[name]});
  location.replace = value => navigations.push(value);
  const context = {window, location, document: window.document, history: window.history,
    sessionStorage: window.sessionStorage, MutationObserver: window.MutationObserver, URL};
  const originals = {open: window.open, push: window.history.pushState, replace: window.history.replaceState};
  vm.runInNewContext(source, context);
  return {dom, window, document: window.document, context, originals, navigations, opens, get stopped() {return stopped;},
    get scope() {return window.OjjudaPlayScope;}, close() {dom.window.close();}};
}

test('ordinary web keeps links, controls and browser methods unchanged', async () => {
  const f = fixture({url: 'https://ojjuda.kr/world.html?tab=arcade', html: '<html><head></head><body><a href="/matgo/">막고</a><button data-act="game-open" data-v="matgo">시작</button></body></html>'});
  await tick();
  assert.equal(f.scope, undefined);
  assert.equal(f.document.querySelector('a').getAttribute('href'), '/matgo/');
  assert.equal(f.document.querySelector('button').hidden, false);
  assert.equal(f.document.documentElement.dataset.playStoreAgit, undefined);
  assert.equal(f.window.open, f.originals.open);
  assert.equal(f.window.history.pushState, f.originals.push);
  assert.equal(f.window.history.replaceState, f.originals.replace);
  f.close();
});

test('new legal-document tabs return to Play settings without opener or copied storage', async () => {
  const f = fixture({html: '<html><head></head><body><a id="terms" href="/terms.html" target="_blank" rel="noopener">약관</a><a id="help" href="/guide.html">사용법</a></body></html>'});
  const terms = f.document.querySelector('#terms').href;
  assert.equal(terms, 'https://ojjuda.kr/terms.html?play_store=1');
  assert.equal(f.document.querySelector('#help').href, 'https://ojjuda.kr/features/guide/agit-play.html?play_store=1');
  const child = fixture({url: terms, html: '<html><head></head><body><a data-section-return href="/world.html?tab=my">설정으로 돌아가기</a><script data-return-to="my"></script></body></html>'});
  Object.defineProperty(child.document, 'currentScript', {value: child.document.querySelector('script')});
  vm.runInNewContext(read('shared/navigation/section-back.js'), {...child.context, URLSearchParams});
  await tick();
  const back = child.document.querySelector('[data-section-return]').href;
  assert.equal(back, 'https://ojjuda.kr/world.html?tab=my&play_store=1');
  const returned = fixture({url: back});
  assert.equal(returned.scope.active, true);
  assert.equal(returned.scope.isBlockedUrl('/world.html?tab=arcade'), false);
  returned.close(); child.close(); f.close();
});

test('all published aliases resolve to the same Play boundary as their destinations', () => {
  const f = fixture();
  for (const route of catalog.routes) {
    const target = new URL(route.target, home);
    const pathName = target.pathname.replace(/index\.html$/, '');
    const expected = ['matgo','photo_ttang'].includes(target.searchParams.get('game')) || pathName.startsWith('/games/drinking/');
    for (const suffix of ['', '/', '/index.html']) assert.equal(f.scope.isBlockedUrl('/' + route.slug + suffix), expected, route.slug + suffix);
  }
  for (const url of ['/matgo', '/photo-territory/index.html', '/photo-ttang.html', '/games/drinking/index.html', '/world.html?game=yut&game=photo_ttang', '/games/liar/', '/agit/?game=matgo']) {
    assert.equal(f.scope.isBlockedUrl(url), true, url);
    assert.equal(f.scope.urlFor(url), home, url);
  }
  for (const url of ['/ranking/', '/world.html?place=arcade', '/world.html?game=tank', '/games/yut/index.html', '/groups/?standalone=1', '/park/', '/pajang/', '/games/certified-restaurants/index.html']) assert.equal(f.scope.isBlockedUrl(url), false, url);
  f.close();
});

test('direct blocked entries install an early script/frame policy and leave for the hub', () => {
  for (const entry of ['/photo-ttang.html', '/world.html?game=matgo']) {
    const url = new URL(entry, home); url.searchParams.set('play_store', '1');
    const f = fixture({url: url.href});
    assert.deepEqual(f.navigations, [home]);
    assert.equal(f.stopped, 1);
    assert.equal(f.document.documentElement.style.visibility, 'hidden');
    assert.match(f.document.querySelector('meta[http-equiv="Content-Security-Policy"]').content, /script-src 'none'/);
    f.close();
  }
});

test('published HTML receives one synchronous guard before game boot, including aliases', () => {
  let count = 0;
  function walk(dir) {
    for (const item of fs.readdirSync(dir, {withFileTypes: true})) {
      const file = path.join(dir, item.name);
      if (item.isDirectory()) walk(file);
      else if (item.name.endsWith('.html')) {
        const doc = new JSDOM(fs.readFileSync(file, 'utf8')).window.document;
        const scripts = [...doc.scripts], guard = scripts[0];
        assert.match(guard.src, /^\/shared\/pwa\/play-store-scope\.js\?v=[a-f0-9]{16}$/);
        assert.equal(guard.hasAttribute('defer'), false);
        assert.equal(guard.hasAttribute('async'), false);
        assert.equal(scripts.filter(script => script.src.includes('play-store-scope.js')).length, 1);
        count++;
      }
    }
  }
  walk(site);
  assert.ok(count > catalog.routes.length);
  const before = fs.readFileSync(path.join(site, 'world.html'), 'utf8');
  const second = stage(site);
  assert.equal(second.htmlDocuments, count);
  assert.equal(fs.readFileSync(path.join(site, 'world.html'), 'utf8'), before);
});

test('published World and Park apply browser protection before the Play scope script', () => {
  for (const name of ['world.html', 'park/index.html', 'park/glasses.html']) {
    const dom = new JSDOM(fs.readFileSync(path.join(site, name), 'utf8'));
    try {
      const {document, Node} = dom.window;
      const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
      assert.ok(policy, name + ' retains its browser policy');
      assert.ok(policy.compareDocumentPosition(document.scripts[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
        name + ' applies its policy before the first script executes');
    } finally { dom.window.close(); }
  }
});

test('Pajang base paths, forms, iframes and unrelated external links retain their meaning', async () => {
  const f = fixture({url: 'https://ojjuda.kr/pajang/?play_store=1', html: '<html><head><base href="/features/pajang/"></head><body><a id="chat" href="./station.html?chat=example#messages">대화</a><form action="./station.html" method="get"><input name="tab" value="feed"></form><iframe src="/groups/?standalone=1"></iframe><a id="legacy" href="https://ojjuda.com/terms.html">약관</a><a id="external" href="https://example.org/help?x=1">외부</a></body></html>'});
  await tick();
  assert.equal(f.document.querySelector('#chat').href, 'https://ojjuda.kr/features/pajang/station.html?chat=example&play_store=1#messages');
  assert.equal(f.document.querySelector('form').action, 'https://ojjuda.kr/features/pajang/station.html?play_store=1');
  assert.equal(f.document.querySelector('input[name="play_store"]').value, '1');
  assert.equal(f.document.querySelector('iframe').src, 'https://ojjuda.kr/groups/?standalone=1&play_store=1');
  assert.equal(f.document.querySelector('#legacy').href, 'https://ojjuda.kr/terms.html?play_store=1');
  assert.equal(f.document.querySelector('#external').href, 'https://example.org/help?x=1');
  f.close();
});

test('group shadow roots decorate actual new-tab hrefs and block arcade actions', async () => {
  const f = fixture();
  const host = f.document.createElement('section');
  const shadow = host.attachShadow({mode: 'open'});
  shadow.innerHTML = '<a id="help" href="/privacy.html" target="_blank">방침</a><a id="game" href="/matgo/" target="_blank">막고</a><button id="quiz" data-act="agit-task" data-v="quiz">퀴즈</button><button id="baseball" data-act="agit-task" data-v="baseball">숫자야구</button>';
  f.document.body.appendChild(host);
  await tick();
  assert.equal(shadow.querySelector('#help').href, 'https://ojjuda.kr/privacy.html?play_store=1');
  assert.equal(shadow.querySelector('#game').hidden, true);
  const blocked = new f.window.MouseEvent('click', {bubbles: true, composed: true, cancelable: true});
  shadow.querySelector('#game').dispatchEvent(blocked);
  assert.equal(blocked.defaultPrevented, true);
  for (const id of ['quiz', 'baseball']) {
    assert.equal(shadow.querySelector('#' + id).hidden, false);
    const allowed = new f.window.MouseEvent('click', {bubbles: true, composed: true, cancelable: true});
    shadow.querySelector('#' + id).dispatchEvent(allowed);
    assert.equal(allowed.defaultPrevented, false);
  }
  f.close();
});

test('window.open and history preserve scope, URL state and direct-game restrictions', () => {
  const f = fixture();
  f.window.open('/terms.html?from=my#terms', '_blank', 'noopener');
  f.window.open('/games/matgo/index.html', '_blank');
  assert.equal(f.opens[0][0], 'https://ojjuda.kr/terms.html?from=my&play_store=1#terms');
  assert.equal(f.opens[1][0], home);
  f.window.history.pushState({section: 'my'}, '', '/world.html?tab=my#settings');
  assert.equal(f.window.location.href, 'https://ojjuda.kr/world.html?tab=my&play_store=1#settings');
  f.window.history.pushState(null, '', '/world.html?tab=arcade');
  assert.equal(f.window.location.search, '?tab=arcade&play_store=1');
  f.window.history.replaceState(null, '', '/world.html?tab=hub&code=example#return');
  assert.equal(f.window.location.href, 'https://ojjuda.kr/world.html?tab=hub&code=example&play_store=1#return');
  f.close();
});

test('BFCache restoration rechecks the tab scope even when the page originally opened as ordinary web', () => {
  const f = fixture({url: 'https://ojjuda.kr/games/drinking/index.html'});
  assert.equal(f.scope, undefined);
  f.window.sessionStorage.setItem(key, '1');
  f.window.dispatchEvent(new f.window.Event('pageshow'));
  assert.deepEqual(f.navigations, [home]);
  f.close();
  const legal = fixture({url: 'https://ojjuda.kr/terms.html'});
  legal.window.sessionStorage.setItem(key, '1');
  legal.window.dispatchEvent(new legal.window.Event('pageshow'));
  assert.equal(legal.window.location.search, '?play_store=1');
  legal.close();
});

test('Play mission display keeps trivia/baseball and saved completion from ordinary web', () => {
  const hub = require(path.join(root, 'features/home/agit-hub.js'));
  const settings = {};
  const day = '2026-12-01';
  hub.complete(settings, 'recommend', day);
  const before = JSON.stringify(settings);
  const play = new JSDOM(hub.markup(settings, [], day, {communityOnly: true})).window.document;
  assert.equal(play.querySelector('[data-act="agit-task"][data-v="recommend"]'), null);
  assert.ok(play.querySelector('[data-act="agit-task"][data-v="baseball"]'));
  assert.ok(play.querySelector('[data-act="agit-task"][data-v="quiz"]'));
  assert.equal(play.querySelector('[role="progressbar"]').getAttribute('aria-valuemax'), '4');
  assert.equal(JSON.stringify(settings), before);
  const ordinary = new JSDOM(hub.markup(settings, [], day)).window.document;
  assert.ok(ordinary.querySelector('[data-act="agit-task"][data-v="recommend"]'));
  assert.equal(ordinary.querySelector('[role="progressbar"]').getAttribute('aria-valuemax'), '5');
});

test('Play permits practice, party missions and stock photos, with no duplicate-mode escape',()=>{
  const f=fixture();
  for(const path of ['/features/arcade/basic.html?game=party','/features/arcade/basic.html?game=matgo','/features/arcade/basic.html?game=photo_ttang','/games/photo-ttang.html?demo=1']){
    assert.equal(f.scope.isBlockedUrl(path),false);
    assert.equal(new URL(f.scope.urlFor(path)).searchParams.get('play_store'),'1');
  }
  for(const path of ['/features/arcade/basic.html?game=drinking','/features/arcade/basic.html?game=matgo&game=drinking','/games/photo-ttang.html?demo=0&demo=1','/games/photo-ttang.html','/games/matgo.html','/world.html?game=matgo']){
    assert.equal(f.scope.isBlockedUrl(path),true,path);
  }
  f.close();
});

test('Play shows a usable local party card while the full room stays blocked',async t=>{
  const f=fixture();
  t.after(()=>f.close());
  const html=read('world.html');
  const source=html.slice(html.indexOf('function worldArcadeAdultAllowed()'),html.indexOf('function syncWorldArcadeAdultGames()'));
  f.document.body.innerHTML=vm.runInNewContext(source+';worldArcadeAdultMarkup()',f.context);
  await tick();
  const party=f.document.querySelector('[data-basic-game="drinking"]');
  assert.ok(party && !party.hidden && !party.hasAttribute('data-play-scope-blocked'));
  assert.equal(new URL(party.href).pathname,'/features/arcade/party.html');
  assert.equal(f.scope.isBlockedUrl(party.href),false);
  assert.equal(f.scope.isBlockedUrl('/games/drinking/'),true);
});
