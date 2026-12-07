const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');

const feature = path.join(__dirname, '../features/pajang');
const read = name => fs.readFileSync(path.join(feature, name), 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 5));
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
};
async function wait(check) {
  for (let i = 0; i < 80; i++) { if (check()) return; await tick(); }
  assert.ok(check(), 'member loading should reach the expected stage');
}

async function fixture(t, mode, holdProgram = false) {
  const dom = new JSDOM(read(mode === 'direct' ? 'station.html' : 'index.html'), {
    url: 'https://styles.test/features/pajang/' + (mode === 'direct' ? 'station.html' : ''),
    runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window, doc = w.document, context = dom.getInternalVMContext();
  t.after(() => { w.dispatchEvent(new w.Event('pagehide')); w.close(); });
  const styleDeadlines = [], schedule = w.setTimeout.bind(w);
  w.setTimeout = (callback, delay, ...args) => {
    const timer = schedule(callback, delay, ...args);
    if (delay === 20000) styleDeadlines.push(() => { w.clearTimeout(timer); callback(...args); });
    return timer;
  };
  w.scrollTo = () => {};
  w.requestAnimationFrame = callback => w.setTimeout(() => callback(0), 0);
  w.URL.createObjectURL = () => 'blob:isolated-member-program';
  w.URL.revokeObjectURL = () => {};
  const program = deferred();
  let imported = false;
  w.loadMemberProgram = async () => { imported = true; if (holdProgram) await program.promise; };
  w.memberFixture = {
    client: async () => ({}), sameMember: async () => true,
    call: () => { throw Error('unexpected RPC'); },
    showGate(message) {
      doc.getElementById('station').hidden = true;
      const welcome = doc.getElementById('welcome');
      if (welcome) welcome.hidden = true;
      doc.getElementById('gate').hidden = false;
      doc.getElementById('gate').textContent = message;
    },
  };
  // Replace only the remote module boundary; run the real mounting, style
  // readiness, failure gate and same-document handoff code against real HTML.
  const loader = read('load-station.mjs')
    .replace(/^import .*;\n/m, 'const {call,client,sameMember,showGate}=window.memberFixture;\n')
    .replace(/^export /gm, '')
    .replace('await import(script);', 'await window.loadMemberProgram();');
  const mount = vm.runInContext('(function(){' + loader + ';return mountStation;})()', context);
  const release = {bytes: new Uint8Array(), files: {}, bucket: {}};
  const saved = {authenticated: true, me: {id: 'synthetic-member'}};
  w.memberLoader = {mountStation: (before, state) => mount(before, state, release)};
  for (const link of doc.querySelectorAll('link[data-pajang-station-style]')) {
    if (!link.href.includes('member-v3.css')) Object.defineProperty(link, 'sheet', {value: {}});
  }
  let running;
  if (mode === 'direct') running = mount(undefined, saved, release);
  else {
    const entry = read('entry.mjs').split('function setupProfile(')[0]
      .replace(/^import .*;\n/gm, '')
      .replace(/import\('\.\/load-station\.mjs\?[^']+'\)/, 'Promise.resolve(window.memberLoader)');
    const enter = vm.runInContext('(function(){' + entry + ';return enterMain;})()', context);
    running = enter(undefined, saved);
    await wait(() => doc.querySelector('link[href*="member-v3.css"]'));
    const main = doc.querySelector('link[data-pajang-station-style="main"]');
    Object.defineProperty(main, 'sheet', {value: {}});
    main.dispatchEvent(new w.Event('load'));
  }
  const memberStyle = doc.querySelector('link[href*="member-v3.css"]');
  // outside-only JSDOM does not compile HTML event attributes itself.
  if (memberStyle.getAttribute('onerror')) memberStyle.onerror = new w.Function(memberStyle.getAttribute('onerror'));
  await wait(() => imported);
  return {
    w, doc, running, program,
    visible: () => !doc.getElementById('station').hidden,
    load() {
      Object.defineProperty(memberStyle, 'sheet', {value: {}});
      memberStyle.dispatchEvent(new w.Event('load'));
    },
    fail() { memberStyle.dispatchEvent(new w.Event('error')); },
    stall() {
      assert.equal(styleDeadlines.length, 1, 'the unresolved stylesheet has a recovery deadline');
      styleDeadlines[0]();
    },
  };
}

for (const mode of ['direct', 'handoff']) {
  test(`${mode}: the four-column member layout is ready before content becomes visible`, async t => {
    const f = await fixture(t, mode);
    await tick(); await tick();
    assert.equal(f.visible(), false, 'a late member sheet must not expose the old layout');
    f.load();
    await f.running;
    assert.equal(f.visible(), true);
  });

  test(`${mode}: an early member stylesheet failure offers recovery without exposing content`, async t => {
    const f = await fixture(t, mode, true);
    f.fail(); f.program.resolve();
    await f.running;
    assert.equal(f.visible(), false);
    assert.equal(f.doc.querySelector('#gate button')?.textContent, '다시 열기');
  });

  test(`${mode}: a member stylesheet failure while waiting offers recovery`, async t => {
    const f = await fixture(t, mode);
    await tick();
    f.fail();
    await f.running;
    assert.equal(f.visible(), false);
    assert.equal(f.doc.querySelector('#gate button')?.textContent, '다시 열기');
  });

  test(`${mode}: a stalled stylesheet offers recovery and cannot reveal a late broken mount`, async t => {
    const f = await fixture(t, mode);
    await tick();
    f.stall();
    await f.running;
    assert.equal(f.visible(), false);
    assert.equal(f.doc.querySelector('#gate button')?.textContent, '다시 열기');
    f.load();
    await tick();
    assert.equal(f.visible(), false, 'late stylesheet completion cannot undo the failure gate');
  });
}
