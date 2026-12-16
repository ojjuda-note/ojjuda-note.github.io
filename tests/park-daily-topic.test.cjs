const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('park/index.html');
const script = read('park/daily-topic.js');
const article = {
  date: '2026-12-16', source: '연합뉴스', topic: '부산 김장 나눔',
  url: 'https://www.yna.co.kr/view/AKR20261216078700051', question: '김장김치에 뭘 곁들여 드세요?'
};
const tick = () => new Promise(resolve => setImmediate(resolve));

async function setup(t, record = article) {
  const dom = new JSDOM(html, { url: 'https://park.test/park/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  t.after(() => w.close());
  const get = id => w.document.getElementById(id);
  w.Date.now = () => Date.parse('2026-12-16T00:00:00+09:00');
  w.composerRun = 0;
  w.resizeComposerText = () => {};
  w.openComposer = async mode => {
    w.lastMode = mode;
    w.composerRun++;
    get('composer-backdrop').hidden = false;
  };
  const requests = [];
  w.fetch = async (url, options) => {
    requests.push({ url, options });
    if (!record) throw Error('offline');
    return { ok: true, json: async () => record };
  };
  w.eval(script);
  await tick();
  return { w, requests, get, source: get('park-topic-source'), question: get('park-topic-question') };
}

test('same-day news includes source and opens a blank card without filling its published text', async t => {
  const { w, requests, get, source, question } = await setup(t);
  assert.equal(question.textContent, article.question);
  assert.equal(source.href, article.url);
  assert.equal(source.textContent, '부산 김장 나눔 · 연합뉴스 ↗');
  assert.match(source.getAttribute('aria-label'), /부산 김장 나눔 · 연합뉴스 12월 16일/);
  assert.equal(source.rel, 'noopener noreferrer');
  w.dispatchEvent(new w.Event('pageshow'));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/park/daily-topic.json');
  assert.equal(requests[0].options.credentials, 'omit');
  const input = get('compose-text'), original = input.placeholder;
  get('park-topic-write').click();
  await tick();
  assert.equal(w.lastMode, 'new');
  assert.equal(input.value, '');
  assert.equal(get('park-topic-prompt').textContent, article.question);
  assert.notEqual(input.placeholder, original);
  get('composer-backdrop').hidden = true;
  await tick();
  assert.equal(input.placeholder, original);
  assert.equal(get('park-topic-prompt').hidden, true);
});

test('composer gates and restored drafts remain untouched', async t => {
  const { w, get } = await setup(t);
  const compose = w.openComposer;
  w.openComposer = async () => {};
  get('park-topic-write').click();
  await tick();
  assert.equal(get('composer-backdrop').hidden, true);
  w.openComposer = async mode => { await compose(mode); get('compose-text').value = '이어서 쓸 글'; };
  get('park-topic-write').click();
  await tick();
  assert.equal(get('park-topic-prompt').hidden, true);
  assert.equal(get('compose-text').value, '이어서 쓸 글');
});

test('Korean midnight clears old links and rotates questions on subsequent visits', async t => {
  const { w, source, question, requests } = await setup(t);
  const day = n => {
    w.Date.now = () => Date.parse('2026-12-' + n + 'T15:00:00Z');
    w.dispatchEvent(new w.Event('pageshow'));
    return tick();
  };
  await day(16);
  assert.equal(source.hidden, true);
  assert.equal(source.hasAttribute('href'), false);
  assert.notEqual(question.textContent, article.question);
  const fallback = question.textContent;
  await day(17);
  assert.notEqual(question.textContent, fallback);
  assert.equal(requests.length, 3);
});

test('offline, untrusted, stale or malformed records use the local question', async t => {
  for (const override of [null, { date: '2026-12-15' }, { url: 'javascript:alert(1)' },
    { url: 'https://www.yna.co.kr.attacker.test/news' }, { url: 'https://www.yna.co.kr/view/AKR20261215078700051' },
    { source: '<img onerror>' }, { question: '제목만 있는 기사' }]) {
    const { source, question } = await setup(t, override && { ...article, ...override });
    assert.equal(source.hidden, true);
    assert.notEqual(question.textContent, article.question);
    assert.match(question.textContent, /\?$/);
  }
});

test('an inactive embedded Park tab waits until it becomes visible to request news', async t => {
  const { w, requests, source } = await setup(t);
  w.Date.now = () => Date.parse('2026-12-17T00:00:01+09:00');
  w.parkViewVisible = () => false;
  w.document.dispatchEvent(new w.Event('ojjuda:park-view'));
  await tick();
  assert.equal(requests.length, 1);
  w.parkViewVisible = () => true;
  w.document.dispatchEvent(new w.Event('ojjuda:park-view'));
  await tick();
  assert.equal(requests.length, 2);
  assert.equal(source.hidden, true);
});
