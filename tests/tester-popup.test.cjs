const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const script = readFileSync(join(__dirname, '../features/home/tester-popup.js'), 'utf8');

async function popup(t) {
  const dom = new JSDOM('<body></body>', { url: 'https://ojjuda.kr/star/', runScripts: 'outside-only' });
  const { window } = dom;
  t.after(() => {
    window.document.getElementById('ojjuda-tester-popup-host')?.shadowRoot.getElementById('pop-close').click();
    window.close();
  });
  await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
  window.setTimeout = callback => callback();
  window.eval(script);
  const host = window.document.getElementById('ojjuda-tester-popup-host');
  return { window, host, get: id => host.shadowRoot.getElementById(id) };
}

test('the tester popup yields to app dialogs, including dialogs opened after it mounts', async t => {
  const dom = new JSDOM('<body><dialog open></dialog></body>', { url: 'https://ojjuda.kr/world.html', runScripts: 'outside-only' });
  const { window } = dom;
  const { document } = window;
  const dialog = document.querySelector('dialog');
  const getHost = () => document.getElementById('ojjuda-tester-popup-host');
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
  dialog.getClientRects = () => [{}];
  const timers = new Map();
  let timerId = 0, time = 0;
  window.setTimeout = (fn, delay) => {
    timers.set(++timerId, { fn, at: time + delay });
    return timerId;
  };
  window.clearTimeout = id => timers.delete(id);
  window.performance.now = () => time;
  const advance = milliseconds => {
    const end = time + milliseconds;
    for (const [id, timer] of timers) {
      if (timer.at > end) break;
      timers.delete(id);
      time = timer.at;
      timer.fn();
    }
    time = end;
  };
  t.after(() => {
    getHost()?.shadowRoot.getElementById('pop-close').click();
    window.close();
  });

  window.eval(script);
  advance(600);
  assert.equal(getHost(), null);
  dialog.removeAttribute('open');
  await settle();
  const host = getHost();
  assert.ok(host);

  host.shadowRoot.getElementById('pop-email').value = 'draft@example.invalid';
  dialog.setAttribute('open', '');
  await settle();
  assert.equal(host.style.display, 'none');
  advance(9999);
  dialog.removeAttribute('open');
  await settle();
  assert.equal(host.style.display, 'flex');
  assert.equal(host.shadowRoot.getElementById('pop-email').value, 'draft@example.invalid');

  dialog.setAttribute('open', '');
  await settle();
  advance(10000);
  assert.equal(getHost(), null);
  assert.equal(window.sessionStorage.getItem('ojjuda:tester-popup:session-closed'), '1');
  dialog.removeAttribute('open');
  window.eval(script);
  advance(600);
  assert.equal(getHost(), null);
});

test('clicking inside the tester form keeps it open through validation and submission', async t => {
  const { window, host, get } = await popup(t);
  const calls = [];
  window.fetch = async (_, { body }) => { calls.push([...body.values()]); return {}; };
  get('pop-email').click();
  assert.ok(host.isConnected);
  get('pop-submit').click();
  assert.ok(get('pop-error').textContent);
  assert.equal(calls.length, 0);
  assert.ok(host.isConnected);
  get('pop-email').value = 'test@example.invalid';
  get('pop-submit').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [['test@example.invalid', '/star/']]);
  assert.ok(host.isConnected);
  assert.ok(get('pop-done').classList.contains('show'));
});

test('opt-out is saved immediately and survives a new session and a later year', async t => {
  const { window, host, get } = await popup(t);
  assert.equal(get('pop-hide-day').labels[0].textContent.trim(), '다시 보지 않기');
  get('pop-hide-day').click();
  assert.ok(host.isConnected);
  assert.ok(get('pop-hide-day').checked);
  const saved = window.localStorage.getItem('ojjuda:tester-popup:hide-until');
  window.Date.now = () => Date.UTC(2040, 0, 1);
  assert.ok(Number(saved) > window.Date.now(), 'cached clients should also skip the popup');
  get('pop-close').click();
  window.sessionStorage.clear();
  window.eval(script);
  assert.equal(window.document.getElementById(host.id), null);
});

test('old day-only choices are honoured after expiry, even when made during the popup delay', async t => {
  const { window, host, get } = await popup(t);
  get('pop-close').click();
  window.sessionStorage.clear();
  window.localStorage.removeItem('ojjuda:tester-popup:last-shown-day'); // emulate next calendar day
  let start;
  window.setTimeout = callback => { start = callback; };
  window.eval(script);
  window.localStorage.setItem('ojjuda:tester-popup:hide-until', String(Date.now() - 86400000));
  start();
  assert.equal(window.document.getElementById(host.id), null);
});

test('unchecking before close restores the next-day prompt, not a second prompt today', async t => {
  const { window, host, get } = await popup(t);
  get('pop-hide-day').click();
  get('pop-hide-day').click();
  get('pop-x').click();
  window.eval(script);
  assert.equal(window.document.getElementById(host.id), null);
  window.sessionStorage.clear();
  window.eval(script);
  assert.equal(window.document.getElementById(host.id),null);
  window.localStorage.removeItem('ojjuda:tester-popup:last-shown-day');
  window.eval(script);
  assert.ok(window.document.getElementById(host.id));
});

test('a failed save keeps the option retryable and plain close still works', async t => {
  const { window, host, get } = await popup(t);
  const save = window.Storage.prototype.setItem;
  window.Storage.prototype.setItem = () => { throw new Error('storage full'); };
  get('pop-hide-day').click();
  assert.equal(get('pop-hide-day').checked, false);
  assert.match(get('pop-error').textContent, /저장/);
  window.Storage.prototype.setItem = save;
  get('pop-hide-day').click();
  assert.equal(get('pop-error').textContent, '');
  get('pop-close').click();
  assert.ok(!host.isConnected);
});

for (const target of ['backdrop', 'pop-x']) {
  test(target + ' dismisses the popup for this session', async t => {
    const { window, host, get } = await popup(t);
    (target === 'backdrop' ? host : get(target)).click();
    assert.ok(!host.isConnected);
    window.eval(script);
    assert.equal(window.document.getElementById(host.id), null);
  });
}

test('Agit admits only one automatic acquisition prompt per tab, independent of order', async t => {
  const welcome = readFileSync(join(__dirname, '../features/home/agit-welcome.js'), 'utf8');
  const markup = '<body><div id="app"><div class="shell"><header class="agit-guest-hero"></header></div></div></body>';
  for (const pathname of ['/world.html', '/agit/app.html']) {
    for (const testerFirst of [false, true]) {
      const dom = new JSDOM(markup, {url:'https://ojjuda.kr'+pathname, pretendToBeVisual:true, runScripts:'outside-only'});
      const w=dom.window, d=w.document;
      t.after(()=>{d.getElementById('ojjuda-tester-popup-host')?.shadowRoot.getElementById('pop-close').click();w.close();});
      await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
      w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open',''); };
      w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
      w.setTimeout = callback => callback();
      const tester=()=>w.eval(script);
      const signup=()=>{w.eval(welcome); w.OjjudaAgitWelcome.enter({member:false});};
      if (testerFirst) { tester(); signup(); } else { signup(); tester(); }
      assert.equal(Boolean(d.querySelector('.agit-join-dialog[open]')), !testerFirst);
      assert.equal(Boolean(d.getElementById('ojjuda-tester-popup-host')), testerFirst);
      // Reload uses the same tab's copied storage but fresh script and DOM state.
      const reopened = new JSDOM(markup,{url:w.location.href,pretendToBeVisual:true,runScripts:'outside-only'});
      t.after(()=>reopened.window.close());
      const next = reopened.window;
      await new Promise(resolve=>next.addEventListener('load',resolve,{once:true}));
      next.HTMLDialogElement.prototype.showModal = w.HTMLDialogElement.prototype.showModal;
      next.setTimeout = callback=>callback();
      next.sessionStorage.setItem('ojjuda:agit:entry-prompt-shown',w.sessionStorage.getItem('ojjuda:agit:entry-prompt-shown'));
      next.eval(welcome);
      next.OjjudaAgitWelcome.enter({member:false});
      next.eval(script);
      assert.equal(next.document.querySelector('.agit-join-dialog,[id="ojjuda-tester-popup-host"]'),null);
    }
  }
});

test('Agit source and generated Android entry keep tester registration in Settings, off the party screen',()=>{
  const world=readFileSync(join(__dirname,'../world.html'),'utf8');
  const build=readFileSync(join(__dirname,'../scripts/build-short-links.mjs'),'utf8');
  const welcome=world.match(/\/features\/home\/agit-welcome\.js\?v=([^"']+)/)?.[1];
  const tester=world.match(/\/features\/home\/tester-popup\.js\?v=([^"']+)/)?.[1];
  assert.ok(welcome, 'welcome has a cache revision');
  assert.equal(tester,undefined,'do not load the automatic tester modal on Agit');
  assert.match(world,/<ojjuda-service-banners current="agit">/);
  assert.match(world,/\/features\/home\/party-home\.js\?v=[\w-]+/);
  assert.match(build,/const world = path\.join\(directory, 'world\.html'\)/);
  assert.match(build,/const entry = path\.join\(directory, 'agit', 'app\.html'\)/);
  assert.match(build,/writeFileSync\(entry, html\.replace\('<head>'/);
});

test('Park guests can read without an automatic tester modal', async t => {
  const dom = new JSDOM('<body></body>', {url:'https://ojjuda.kr/park/',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  await new Promise(resolve=>dom.window.addEventListener('load',resolve,{once:true}));
  dom.window.setTimeout = callback => callback();
  dom.window.eval(script);
  assert.equal(dom.window.document.getElementById('ojjuda-tester-popup-host'),null);
});

test('the popup is limited to one appearance per Korean calendar day across visits', async t => {
  const {window,host,get}=await popup(t);
  assert.ok(host);
  const day=window.localStorage.getItem('ojjuda:tester-popup:last-shown-day');
  assert.match(day,/^\d{4}-\d{2}-\d{2}$/);
  get('pop-close').click();
  window.sessionStorage.clear();
  window.eval(script);
  assert.equal(window.document.getElementById('ojjuda-tester-popup-host'),null);
});
test('a tap before the delayed prompt prevents an interruption',async t=>{
  const {window:w}=new JSDOM('<body><button>Record</button></body>',{url:'https://ojjuda.kr/lifetime/',runScripts:'outside-only'});
  t.after(()=>w.close());
  await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
  let launch;
  w.setTimeout=fn=>{launch=fn;return 1;};
  w.eval(script);
  w.document.querySelector('button').dispatchEvent(new w.Event('pointerdown',{bubbles:true}));
  launch();
  assert.equal(w.document.getElementById('ojjuda-tester-popup-host'),null);
});
