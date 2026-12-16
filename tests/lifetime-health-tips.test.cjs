const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('lifetime/index.html');
const daily = read('features/lifetime/daily.js');
const lastMinute = Date.parse('2026-12-16T23:59:00+09:00');

function page(t) {
  const { window } = new JSDOM(html, { url: 'https://ojjuda.kr/lifetime/', runScripts: 'outside-only' });
  t.after(() => window.close());
  window.Date.now = () => lastMinute;
  return window;
}

test('health library can open without a script or network request and cites each topic', t => {
  const w = page(t);
  const card = w.document.querySelector('details#health-tips');
  assert.equal(card.open, false);
  card.querySelector('summary').click();
  assert.equal(card.open, true);
  const sections = [...card.querySelectorAll('section')];
  assert.deepEqual(sections.map(s => s.querySelector('h3').textContent), ['수면', '식사', '신체 활동', '손 씻기']);
  for (const section of sections) {
    const link = section.querySelector('a');
    assert.ok(['https://www.who.int', 'https://www.cdc.gov'].includes(new URL(link.href).origin));
    assert.ok(link.relList.contains('noopener') && link.relList.contains('noreferrer'));
    assert.equal(section.querySelectorAll('li').length, 4);
  }
  assert.equal(card.querySelectorAll('[src], form, input').length, 0);
});

test('Korean midnight, page restore and tab return rotate all 16 tips, with no new storage', t => {
  const w = page(t);
  let timer;
  w.setTimeout = (fn, delay) => { timer = { fn, delay }; };
  w.eval(daily);
  const get = id => w.document.getElementById(id).textContent;
  const first = get('tip-text');
  const unique = new Set([first]);
  assert.ok(timer.delay >= 60000 && timer.delay < 61000);
  for (let i = 1; i <= 16; i++) {
    const previous = get('tip-topic');
    w.Date.now = () => lastMinute + 61000 + (i - 1) * 86400000;
    if (i === 1) timer.fn();
    else if (i % 2) w.dispatchEvent(new w.Event('pageshow'));
    else w.document.dispatchEvent(new w.Event('visibilitychange'));
    assert.notEqual(get('tip-topic'), previous);
    const tip = get('tip-text');
    assert.ok([...w.document.querySelectorAll('.tip-library li')].some(li => li.textContent === tip));
    unique.add(tip);
  }
  assert.equal(unique.size, 16);
  assert.equal(get('tip-text'), first);
  assert.equal(w.localStorage.length, 0);
});

test('today’s tip remains available when storage is denied and changing the goal does not personalize it', t => {
  const w = page(t);
  Object.defineProperty(w, 'localStorage', { get() { throw new Error('blocked'); } });
  w.eval(daily);
  const tip = w.document.getElementById('tip-text');
  assert.ok([...w.document.querySelectorAll('.tip-library li')].some(li => li.textContent === tip.textContent));
  const first = tip.textContent;
  w.document.querySelector('#daily-goal button').click();
  assert.match(w.document.querySelector('#daily-goal output').textContent, /저장되지 않았어요/);
  assert.equal(tip.textContent, first);
});
