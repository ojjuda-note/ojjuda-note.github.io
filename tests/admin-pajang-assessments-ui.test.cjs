const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const source = fs.readFileSync(path.join(__dirname, '../admin/pajang-assessments.mjs'), 'utf8');
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return {promise, resolve}; };
const item = (overrides = {}) => ({
  id: 'phq9', version: 1, title: '마음 건강 확인', category: '마음 건강', enabled: true,
  clinical: true, sensitive: true, resultCount: 7, sharedCount: 0,
  description: '공식 문항으로 최근 상태를 살펴봐요.', instructions: '지난 2주 동안을 떠올려 주세요.', timeframe: '지난 2주',
  source: {name: '공식 검사 원문', url: 'https://source.test/form.pdf#page=50', license: 'Public domain',
    licenseUrl: 'https://source.test/permission', translationNote: '공식 한국어 번역'},
  scale: {min: 0, max: 3, labels: ['없음', '며칠', '절반 이상', '매일']},
  questions: [{id: 'q1', text: '첫 번째 문항', original: 'Original question'},
    {id: 'difficulty', text: '생활에 얼마나 어려움이 있었나요?', required: false,
      scale: {min: 0, max: 3, labels: ['없음', '조금', '많이', '매우 많이']}}],
  dimensions: [{id: 'depression', label: '우울 증상', method: 'sum', items: [{id: 'q1'}], lowLabel: '적음', highLabel: '많음'}],
  interpretation: {sourceUrl: 'https://source.test/scoring.pdf#page=7', note: '진단을 대신하지 않아요.',
    bands: [{min: 0, max: 4, label: '없음~최소', description: '공식 점수 범위', dimension: 'depression'}]},
  ...overrides
});

async function fixture({items = [item()], handler = null, owner = 'admin-a'} = {}) {
  const dom = new JSDOM('<!doctype html><div id="host"></div>', {url: 'https://fixture.test/admin/', runScripts: 'outside-only'});
  const w = dom.window, container = w.document.querySelector('#host'), rows = clone(items), calls = [];
  let current = true, account = owner, listener, unsubscribed = 0, changed = 0;
  w.eval(source.replace('export function mountAssessments', 'function mountAssessments') + '\nwindow.mountAssessments=mountAssessments;');
  const reply = (rpc, args) => {
    if (rpc === 'admin_pajang_assessments') return {data: {items: clone(rows)}};
    if (rpc === 'admin_pajang_assessment_set_enabled') {
      const target = rows.find(value => value.id === args.p_test && value.version === args.p_version);
      assert.ok(target);
      if (args.p_enabled) for (const row of rows) if (row.id === args.p_test) row.enabled = false;
      target.enabled = args.p_enabled;
      return {data: {testId: target.id, version: target.version, enabled: target.enabled}};
    }
    throw Error('Unexpected RPC ' + rpc);
  };
  const client = {
    auth: {onAuthStateChange(callback) { listener = callback; return {data: {subscription: {unsubscribe() { unsubscribed++; }}}}; }},
    rpc(rpc, args) {
      calls.push({rpc, args: clone(args)});
      return Promise.resolve().then(async () => {
        const response = handler ? await handler(rpc, args) : undefined;
        return response === undefined ? reply(rpc, args) : response;
      });
    }
  };
  const api = w.mountAssessments({container, client, getAdminId: () => account, isCurrent: () => current, onChanged: () => { changed++; }});
  const settle = async () => { for (let n = 0; n < 4; n++) await new Promise(resolve => setImmediate(resolve)); };
  await settle();
  return {w, container, rows, calls, api, settle,
    select: selector => container.querySelector(selector),
    setHandler: value => { handler = value; }, setCurrent: value => { current = value; },
    setOwner: (value, notify = true) => { account = value; if (notify) listener('SIGNED_IN', value ? {user: {id: value}} : null); },
    changed: () => changed, unsubscribed: () => unsubscribed,
    close() { api.destroy(); dom.window.close(); }
  };
}

test('admin shows source-backed metadata, optional question scale and aggregate-only clinical counts', async () => {
  const f = await fixture({items: [item({answers: {q1: 3}, userName: 'PRIVATE_PERSON', resultBody: 'PRIVATE_RESULT'})]});
  try {
    assert.deepEqual(f.calls, [{rpc: 'admin_pajang_assessments', args: undefined}]);
    assert.match(f.container.textContent, /항상 비공개 · 추천에 사용하지 않음/);
    assert.match(f.container.textContent, /저장 결과 7건 · 공개 결과 0건/);
    assert.match(f.container.textContent, /선택 응답 · 점수에 포함하지 않음/);
    assert.match(f.container.textContent, /없음 \/ 조금 \/ 많이 \/ 매우 많이/);
    assert.match(f.container.textContent, /문항 1의 합계/);
    assert.match(f.container.textContent, /우울 증상 · 0–4: 없음~최소/);
    assert.doesNotMatch(f.container.textContent, /PRIVATE_PERSON|PRIVATE_RESULT/);
    for (const link of f.container.querySelectorAll('a')) {
      assert.equal(link.target, '_blank'); assert.equal(link.rel, 'noopener noreferrer');
    }
  } finally { f.close(); }
});

test('source and question text cannot inject HTML, and only absolute http(s) links render', async () => {
  const f = await fixture({items: [item({title: '<img src=x onerror=alert(1)>',
    source: {name: '<script>bad()</script>', url: 'javascript:alert(1)', licenseUrl: 'data:text/html,bad'},
    interpretation: {sourceUrl: '/relative', note: '<iframe src=x></iframe>'}})]});
  try {
    assert.equal(f.container.querySelectorAll('a,img,script,iframe').length, 0);
    assert.match(f.select('h4').textContent, /<img/);
    assert.match(f.container.textContent, /<script>bad\(\)<\/script>/);
  } finally { f.close(); }
});

test('pause uses exact RPC arguments, locks duplicate writes, preserves counts, then reloads all versions', async () => {
  const gate = deferred(), f = await fixture();
  try {
    f.setHandler((rpc) => rpc === 'admin_pajang_assessment_set_enabled' ? gate.promise : undefined);
    const toggle = f.select('[data-toggle]'); toggle.click(); toggle.click(); await f.settle();
    assert.equal(f.api.canLeave(), false);
    assert.equal(f.select('[data-refresh]').disabled, true);
    assert.equal(toggle.disabled, true);
    assert.deepEqual(f.calls.filter(call => call.rpc.includes('set_enabled')), [{rpc: 'admin_pajang_assessment_set_enabled',
      args: {p_test: 'phq9', p_version: 1, p_enabled: false}}]);
    f.rows[0].enabled = false;
    gate.resolve({data: {testId: 'phq9', version: 1, enabled: false}}); await f.settle();
    assert.equal(f.api.canLeave(), true); assert.equal(f.changed(), 1);
    assert.equal(f.calls.filter(call => call.rpc === 'admin_pajang_assessments').length, 2);
    assert.equal(f.select('[data-toggle]').textContent, '운영 시작');
    assert.match(f.select('[data-status]').textContent, /저장된 결과는 보존/);
    assert.match(f.container.textContent, /저장 결과 7건/);
  } finally { f.close(); }
});

test('enabling a new version reflects the server disabling the older version', async () => {
  const f = await fixture({items: [item(), item({version: 2, enabled: false})]});
  try {
    f.select('[data-version="2"] [data-toggle]').click(); await f.settle();
    assert.equal(f.select('[data-version="1"] [data-toggle]').textContent, '운영 시작');
    assert.equal(f.select('[data-version="2"] [data-toggle]').textContent, '운영 중지');
    assert.match(f.select('[data-status]').textContent, /운영 중 1개/);
  } finally { f.close(); }
});

test('late reads cannot overwrite a newer refresh, and failed reads can retry', async () => {
  const gate = deferred(), f = await fixture();
  try {
    let next = 0;
    f.setHandler(rpc => rpc === 'admin_pajang_assessments' && next++ === 0 ? gate.promise : undefined);
    const stale = f.api.refresh(); await f.settle();
    f.rows[0].title = '최신 검사'; await f.api.refresh();
    gate.resolve({data: {items: [item({title: '지난 검사'})]}}); await stale;
    assert.equal(f.select('h4').textContent, '최신 검사');
    f.setHandler(() => ({error: {code: 'network', message: 'PRIVATE SQL ERROR'}}));
    await f.api.refresh();
    assert.match(f.select('[data-error]').textContent, /연결을 확인/);
    assert.doesNotMatch(f.container.textContent, /PRIVATE SQL/);
    assert.equal(f.select('[data-refresh]').disabled, false);
    f.setHandler(null); f.select('[data-refresh]').click(); await f.settle();
    assert.equal(f.select('h4').textContent, '최신 검사');
  } finally { f.close(); }
});

test('account switch clears the list and discards an in-flight successful mutation', async () => {
  const gate = deferred(), f = await fixture();
  try {
    f.setHandler(rpc => rpc === 'admin_pajang_assessment_set_enabled' ? gate.promise : undefined);
    f.select('[data-toggle]').click(); await f.settle();
    f.setOwner('admin-b');
    assert.equal(f.container.querySelectorAll('article').length, 0);
    assert.match(f.container.textContent, /관리자 계정으로 다시 열어/);
    gate.resolve({data: {testId: 'phq9', version: 1, enabled: false}}); await f.settle();
    assert.equal(f.changed(), 0);
    assert.equal(f.calls.filter(call => call.rpc === 'admin_pajang_assessments').length, 1);
    assert.equal(f.container.querySelectorAll('article').length, 0);
    await f.api.refresh(); assert.equal(f.calls.length, 2, 'mount never adopts the new account');
  } finally { f.close(); }
});

test('a changed current account blocks writes even before the auth callback arrives', async () => {
  const f = await fixture();
  try {
    f.setOwner('admin-b', false); f.select('[data-toggle]').click(); await f.settle();
    assert.equal(f.calls.length, 1);
    assert.equal(f.container.querySelectorAll('article').length, 0);
  } finally { f.close(); }
});

test('destroy and inactive navigation invalidate pending responses and unsubscribe auth', async () => {
  const gate = deferred(), f = await fixture();
  try {
    f.setHandler(() => gate.promise);
    const pending = f.api.refresh(); await f.settle();
    f.setCurrent(false); gate.resolve({data: {items: [item({title: '늦게 온 검사'})]}}); await pending;
    assert.equal(f.select('h4').textContent, '마음 건강 확인');
    f.api.destroy(); f.api.destroy(); await f.api.refresh();
    assert.equal(f.container.children.length, 0); assert.equal(f.unsubscribed(), 1);
    assert.equal(f.calls.length, 2);
  } finally { f.close(); }
});

test('an uncertain mutation result requires a reload and does not falsely claim a save', async () => {
  const f = await fixture();
  try {
    f.setHandler(rpc => rpc === 'admin_pajang_assessment_set_enabled' ? {data: {testId: 'other', version: 1, enabled: false}} : undefined);
    f.select('[data-toggle]').click(); await f.settle();
    assert.equal(f.changed(), 0); assert.equal(f.api.canLeave(), true);
    assert.equal(f.container.querySelectorAll('[data-toggle]').length, 0);
    assert.match(f.select('[data-error]').textContent, /새로고침으로 현재 상태/);
    f.select('[data-refresh]').click(); await f.settle();
    assert.equal(f.select('[data-toggle]').textContent, '운영 중지');
  } finally { f.close(); }
});
