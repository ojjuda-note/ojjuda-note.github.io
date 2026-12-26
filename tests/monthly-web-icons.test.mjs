import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {THEME_IDS} from '../shared/app-icons/selector.mjs';
import {selectMonthlyTheme, monthlyIconURL, updateMonthlyIcons, mountMonthlyIcons} from '../shared/app-icons/monthly.mjs';

const calendar = JSON.parse(readFileSync(new URL('../shared/app-icons/calendar.json', import.meta.url), 'utf8'));
const addDays = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
const apps = ['agit', 'pajang', 'park', 'focus', 'star', 'lifetime', 'admin'];

test('all twelve monthly designs and the new-year interval follow the native launcher dates', () => {
  for (let month = 1; month <= 12; month++) {
    const mm = String(month).padStart(2, '0');
    const date = `2036-${mm}-17`;
    assert.equal(selectMonthlyTheme(date, calendar), 'm' + mm, date);
  }
  for (const date of ['2026-12-18', '2026-12-25']) {
    assert.equal(selectMonthlyTheme(date, calendar), 'christmas');
  }
  for (const date of ['2026-12-26', '2026-12-31', '2027-01-01']) {
    assert.equal(selectMonthlyTheme(date, calendar), 'newyear');
  }
  assert.equal(selectMonthlyTheme('2026-11-30T14:59:59Z', calendar), 'm11');
  assert.equal(selectMonthlyTheme('2026-11-30T15:00:00Z', calendar), 'm12');
  assert.equal(selectMonthlyTheme('2026-12-25T15:00:00Z', calendar), 'newyear');
  assert.equal(selectMonthlyTheme('2027-01-01T15:00:00Z', calendar), 'm01');
});

test('each shared dated interval includes both ends, then restores that month', () => {
  for (const event of calendar.datedEvents) {
    const isolated = {...calendar, datedEvents: [event], annualEvents: []};
    for (const date of [event.start, event.eventDate, event.end]) {
      assert.equal(selectMonthlyTheme(date, isolated), event.theme, date);
    }
    for (const date of [addDays(event.start, -1), addDays(event.end, 1)]) {
      assert.equal(selectMonthlyTheme(date, isolated), 'm' + date.slice(5, 7), date);
    }
  }
  assert.equal(selectMonthlyTheme('2030-05-02', calendar), 'children');
  assert.equal(selectMonthlyTheme('2030-05-06', calendar), 'buddha');
  assert.equal(selectMonthlyTheme('2040-02-15', calendar), 'm02');
  assert.equal(selectMonthlyTheme('2026-02-17', null), 'm02');
  assert.equal(selectMonthlyTheme('2026-12-25', {}), 'm12');
  assert.throws(() => monthlyIconURL('../unexpected', '2026-12-18', calendar), TypeError);
});

function images() {
  return apps.map(app => ({
    dataset: {monthlyAppIcon: app},
    attrs: {src: '/old.png'},
    getAttribute(name) { return this.attrs[name]; },
    setAttribute(name, value) { this.attrs[name] = value; }
  }));
}

test('all seven image targets update together without replacing their surrounding cards', () => {
  assert.match(monthlyIconURL('sleep', '2028-02-23', calendar), /sleep\/samil\.svg/);
  assert.match(monthlyIconURL('focus', '2026-12-22', calendar), /focus\/dongji\.svg/);
  const targets = images();
  const root = {querySelectorAll: () => targets};
  updateMonthlyIcons(root, '2026-12-18', calendar);
  assert.deepEqual(targets.map(img => img.dataset.iconTheme), apps.map(() => 'christmas'));
  for (const img of targets) {
    assert.match(img.attrs.src, new RegExp('/monthly/' + img.dataset.monthlyAppIcon + '/christmas\\.svg\\?v='));
  }
  assert.equal(monthlyIconURL('admin', '2026-12-18', calendar), '/shared/app-icons/monthly/admin/christmas.svg?v=20261211-admin-icons1');
  assert.equal(monthlyIconURL('agit', '2026-12-18', calendar), '/shared/app-icons/monthly/agit/christmas.svg?v=20261226-monthly2');
  updateMonthlyIcons(root, '2027-01-01', calendar);
  assert.deepEqual(targets.map(img => img.dataset.iconTheme), apps.map(() => 'newyear'));
});

test('an open page refreshes at Korean midnight and on return; cleanup stops the clock', async t => {
  let now = Date.parse('2026-12-25T14:59:59Z');
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async () => ({ok: true, json: async () => calendar}));
  const targets = images();
  const windowEvents = new Map(), documentEvents = new Map();
  let next, delay;
  const win = {
    setTimeout(callback, ms) { next = callback; delay = ms; return 1; },
    clearTimeout() { next = undefined; },
    addEventListener(name, callback) { windowEvents.set(name, callback); },
    removeEventListener(name) { windowEvents.delete(name); }
  };
  const doc = {
    isConnected: true, defaultView: win, visibilityState: 'visible',
    querySelectorAll: () => targets,
    addEventListener(name, callback) { documentEvents.set(name, callback); },
    removeEventListener(name) { documentEvents.delete(name); }
  };
  const stop = mountMonthlyIcons(doc);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(targets[0].dataset.iconTheme, 'christmas');
  assert.equal(delay, 1100);
  now += 1100;
  next();
  assert.equal(targets[0].dataset.iconTheme, 'newyear');
  now = Date.parse('2027-01-01T15:00:00Z');
  documentEvents.get('visibilitychange')();
  assert.equal(targets[0].dataset.iconTheme, 'm01');
  now = Date.parse('2027-02-06T15:00:00Z');
  windowEvents.get('pageshow')();
  assert.equal(targets[0].dataset.iconTheme, 'seollal');
  stop();
  assert.equal(next, undefined);
  assert.equal(windowEvents.size, 0);
  assert.equal(documentEvents.size, 0);
});


test('web, Android, and Focus ship the calendar IDs together', () => {
  const root = new URL('../', import.meta.url);
  assert.deepEqual(calendar.themes, THEME_IDS);
  const native = JSON.parse(execFileSync('python3', ['-B', '-c', [
    'import json,sys',
    "sys.path.insert(0, 'ops/android-apps/scripts')",
    'from prepare_resources import LAUNCHER_ART',
    'from monthly_art import THEMES, HIGHLIGHTS, ACCENTS',
    'assert set(THEMES) == set(HIGHLIGHTS) == set(ACCENTS)',
    'print(json.dumps([THEMES, list(LAUNCHER_ART)]))'
  ].join('\n')], {cwd: root, encoding: 'utf8'}));
  assert.deepEqual(native[0], THEME_IDS);
  const manifest = readFileSync(new URL('features/focus/app/src/main/AndroidManifest.xml', root), 'utf8');
  const aliases = Array.from(manifest.matchAll(/android:name="\$\{applicationId\}\.icon\.(\w+)"/g), m => m[1]);
  assert.deepEqual(aliases.sort(), [...native[1]].sort());
  const java = readFileSync(new URL('ops/android-apps/core/src/main/java/kr/ojjuda/icons/Theme.java', root), 'utf8');
  const all = java.split('String[] ALL = {')[1].split('};')[0];
  assert.deepEqual(Array.from(all.matchAll(/"(\w+)"/g), m => m[1]), native[1]);
});
