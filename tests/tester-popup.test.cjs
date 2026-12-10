const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const script = readFileSync(join(__dirname, '../features/home/tester-popup.js'), 'utf8');

async function popup(t) {
  const dom = new JSDOM('<body></body>', { url: 'https://ojjuda.kr/park/', runScripts: 'outside-only' });
  const { window } = dom;
  t.after(() => window.close());
  await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
  window.setTimeout = callback => callback();
  window.eval(script);
  const host = window.document.getElementById('ojjuda-tester-popup-host');
  return { window, host, get: id => host.shadowRoot.getElementById(id) };
}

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
  assert.deepEqual(calls, [['test@example.invalid', '/park/']]);
  assert.ok(host.isConnected);
  assert.ok(get('pop-done').classList.contains('show'));
});

test('checking the day option keeps the popup open until explicitly closed', async t => {
  const { window, host, get } = await popup(t);
  const before = Date.now();
  get('pop-hide-day').click();
  assert.ok(host.isConnected);
  assert.ok(get('pop-hide-day').checked);
  get('pop-close').click();
  assert.ok(!host.isConnected);
  const expiry = Number(window.localStorage.getItem('ojjuda:tester-popup:hide-until'));
  assert.ok(expiry >= before + 86400000 && expiry <= Date.now() + 86400000);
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
