const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '../admin/agit-guardian', file), 'utf8');

async function panel(t, {admin = true, open = true} = {}) {
  const dom = new JSDOM(read('index.html'), {url:'https://fixture.invalid/admin/agit-guardian/', runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const calls = [];
  const results = {is_admin:admin, agit_guardian_signup_open:open, agit_guardian_record_reply:'one-use-fixture'};
  dom.window.OjjudaGetClient = async () => ({rpc:async (name, args) => {
    calls.push({name, args});
    return {data:results[name], error:null};
  }});
  dom.window.eval(read('review.js'));
  await new Promise(setImmediate);
  const el = id => dom.window.document.getElementById(id);
  return {el, calls};
}

test('enrollment and personal data forms stay closed before the effective date and for other accounts', async t => {
  for (const conditions of [{open:false}, {admin:false}]) {
    const {el,calls} = await panel(t, conditions);
    assert.equal(el('panel').hidden, true);
    assert.equal(el('decision').onsubmit, null);
    assert.equal(calls.some(x => x.name === 'agit_guardian_record_reply'), false);
  }
});

test('a verified reply can issue an Agit code, which is cleared before an independent withdrawal', async t => {
  const {el,calls} = await panel(t);
  assert.equal(el('panel').hidden, false);
  const fill = () => {
    el('guardian').value = 'guardian@example.org'; el('child').value = 'child@example.org';
    el('evidence').value = 'example-message-id'; el('verified').checked = true;
  };
  fill(); el('birth').value = '2014-01-05';
  await el('decision').onsubmit({preventDefault(){}});
  assert.equal(calls.at(-1).name,'agit_guardian_record_reply');
  assert.equal(calls.at(-1).args.p_birth, '2014-01-05');
  assert.equal(el('code').textContent, 'one-use-fixture');
  el('action').value = 'withdraw'; el('action').onchange();
  assert.equal(el('verified').checked, false);
  assert.equal(el('birth').disabled, true);
  fill(); await el('decision').onsubmit({preventDefault(){}});
  assert.equal(calls.at(-1).name,'agit_guardian_withdraw');
  assert.equal('p_birth' in calls.at(-1).args, false);
  assert.equal(el('code').textContent, '');
});
