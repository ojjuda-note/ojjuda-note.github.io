import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getThemeSelection, selectTheme, toKstDate } from '../shared/app-icons/selector.mjs';

const calendar = JSON.parse(readFileSync(new URL('../shared/app-icons/calendar.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(calendar);
const dayAfter = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

// KASI normal-month 01-01 / 08-15 responses, independently cross-checked with
// korean-lunar-calendar 0.4.0. These are actual days, not substitute holidays.
const lunarDays = [
  [2026, '2026-02-17', '2026-09-25'],
  [2027, '2027-02-07', '2027-09-15'],
  [2028, '2028-01-27', '2028-10-03'],
  [2029, '2029-02-13', '2029-09-22'],
  [2030, '2030-02-03', '2030-09-12'],
  [2031, '2031-01-23', '2031-10-01'],
  [2032, '2032-02-11', '2032-09-19'],
  [2033, '2033-01-31', '2033-09-08'],
  [2034, '2034-02-19', '2034-09-27'],
  [2035, '2035-02-08', '2035-09-16'],
];

test('each calendar month supplies its own fallback, including leap day', () => {
  const bare = {...calendar, datedEvents: [], annualEvents: []};
  for (let i = 1; i <= 12; ++i) {
    const mm = String(i).padStart(2, '0');
    assert.equal(selectTheme(`2028-${mm}-01`, bare), 'm' + mm);
    assert.equal(selectTheme(`2028-${mm}-01`, null), 'm' + mm);
  }
  assert.equal(selectTheme('2028-02-29', bare), 'm02');
});

test('every event has its own D-8, D-7, main day and closing boundary', () => {
  // Isolate intervals here. Priority during overlap is tested separately.
  for (const event of [...calendar.annualEvents, ...calendar.datedEvents]) {
    const annual = event.eventDate.length === 5;
    const alone = {...calendar, annualEvents: annual ? [event] : [], datedEvents: annual ? [] : [event]};
    for (const year of annual ? [2026, 2028] : [null]) {
      const date = annual ? year + '-' + event.eventDate : event.eventDate;
      const last = ['seollal', 'chuseok'].includes(event.theme) ? 1 : 0;
      for (let i = -8; i <= last + 1; ++i) {
        const day = dayAfter(date, i);
        assert.equal(selectTheme(day, alone), i < -7 || i > last ? 'm' + day.slice(5,7) : event.theme, day);
      }
    }
  }
});

test('KASI lunar 04-08, KST winter solstice and competing observances', () => {
  const buddha = [24,13,2,20,9,28,16,6,25,15];
  const solstice = [22,22,21,21,22,22,21,21,22,22];
  for (const [i, day] of buddha.entries()) {
    const year = 2026 + i;
    assert.equal(selectTheme(year + '-05-' + String(day).padStart(2,'0'), calendar), 'buddha');
    assert.equal(selectTheme(year + '-12-' + solstice[i], calendar), 'dongji');
    assert.equal(selectTheme(year + '-12-18', calendar), 'christmas');
  }
  for (const [date, theme] of Object.entries({
    '2026-02-21':'m02', '2026-02-22':'samil', '2028-02-22':'m02', '2028-02-23':'samil',
    '2026-04-28':'children', '2026-05-17':'buddha', '2026-05-30':'memorial',
    '2026-08-08':'liberation', '2026-09-26':'chuseok', '2026-09-27':'foundation',
    '2026-10-02':'foundation', '2026-10-03':'foundation', '2026-10-04':'hangeul',
    '2028-10-03':'chuseok', '2026-12-14':'m12', '2026-12-15':'dongji', '2026-12-23':'christmas',
  })) assert.equal(selectTheme(date, calendar), theme, date);
});

test('verified lunar events start at D-7, keep D+1, and then release the override', () => {
  assert.deepEqual(calendar.lunarCoverage, { startYear: 2026, endYear: 2035 });
  assert.equal(calendar.datedEvents.length, 40);
  for (const [year, seollal, chuseok] of lunarDays) {
    for (const [theme, date] of [['seollal', seollal], ['chuseok', chuseok]]) {
      const id = `${theme}-${year}`;
      const event = calendar.datedEvents.find(item => item.id === id);
      assert.equal(event.eventDate, date, id);
      assert.equal(event.start, dayAfter(date, -7), id);
      assert.equal(event.end, dayAfter(date, 1), id);
      for (const offset of [-8, -7, 0, 1, 2]) {
        const day = dayAfter(date, offset);
        assert.equal(selectTheme(day, calendar) === theme, offset >= -7 && offset <= 1, day);
      }
    }
  }
});

test('Christmas wins on December 25; New Year follows until January 1 inclusive', () => {
  for (const [date, theme] of [
    ['2026-12-17', 'dongji'], ['2026-12-18', 'christmas'],
    ['2026-12-24', 'christmas'], ['2026-12-25', 'christmas'],
    ['2026-12-26', 'newyear'], ['2026-12-31', 'newyear'],
    ['2027-01-01', 'newyear'], ['2027-01-02', 'm01'],
  ]) assert.equal(selectTheme(date, calendar), theme, date);
  const onlyNewYear = clone();
  onlyNewYear.annualEvents = onlyNewYear.annualEvents.filter(event => event.id === 'newyear');
  assert.equal(selectTheme('2026-12-24', onlyNewYear), 'm12');
  assert.equal(selectTheme('2026-12-25', onlyNewYear), 'newyear');
});

test('instants use Korean midnight regardless of the device timezone', () => {
  assert.equal(toKstDate('2026-12-17T14:59:59.999Z'), '2026-12-17');
  assert.equal(toKstDate('2026-12-17T15:00:00Z'), '2026-12-18');
  assert.equal(selectTheme('2026-12-17T14:59:59.999Z', calendar), 'dongji');
  assert.equal(selectTheme('2026-12-17T15:00:00Z', calendar), 'christmas');
  assert.equal(selectTheme('2026-12-25T14:59:59.999Z', calendar), 'christmas');
  assert.equal(selectTheme('2026-12-25T15:00:00Z', calendar), 'newyear');
  assert.equal(selectTheme('2027-01-01T15:00:00Z', calendar), 'm01');
  assert.equal(toKstDate('2026-12-17T07:00:00-08:00'), '2026-12-18');
  assert.equal(toKstDate(new Date('2026-12-17T15:00:00Z')), '2026-12-18');
  assert.equal(toKstDate(Date.parse('2026-12-17T15:00:00Z')), '2026-12-18');
  assert.equal(toKstDate('2026-12-17'), '2026-12-17');
});

test('an event occurring today outranks a future higher-priority event', () => {
  const config = clone();
  config.annualEvents.find(event => event.id === 'newyear').priority = 1000;
  assert.equal(selectTheme('2026-12-25', config), 'christmas');
  config.datedEvents.push({
    id: 'anniversary', theme: 'm03', start: '2026-12-19', end: '2026-12-26',
    eventDate: '2026-12-26', priority: 0,
  });
  assert.equal(selectTheme('2026-12-26', config), 'm03');
});

test('priority, proximity, then ASCII id decide overlapping events deterministically', () => {
  const config = clone();
  config.datedEvents = [
    { id: 'z-near', theme: 'm06', start: '2026-07-09', end: '2026-07-16', eventDate: '2026-07-16', priority: 300 },
    { id: 'a-far', theme: 'm09', start: '2026-07-10', end: '2026-07-17', eventDate: '2026-07-17', priority: 300 },
  ];
  assert.equal(selectTheme('2026-07-10', config), 'm06');
  config.datedEvents[1].priority = 301;
  assert.equal(selectTheme('2026-07-10', config), 'm09');
  config.datedEvents[1].priority = 300;
  config.datedEvents[1].eventDate = '2026-07-16';
  assert.equal(selectTheme('2026-07-10', config), 'm09');
  config.datedEvents.reverse();
  assert.equal(selectTheme('2026-07-10', config), 'm09');
});

test('malformed calendars safely fall back to the date’s normal month', () => {
  const duplicatedMonth = clone();
  duplicatedMonth.seasons[0].months.push(12);
  const wrongTheme = clone();
  wrongTheme.themes[0] = 'remote-code';
  const tooManyEvents = clone();
  tooManyEvents.datedEvents = Array(513).fill(null);
  for (const invalid of [null, {}, { ...calendar, schemaVersion: 2 }, { ...calendar, timezone: 'UTC' },
    duplicatedMonth, wrongTheme, tooManyEvents, { ...calendar, datedEvents: {} }]) {
    assert.deepEqual(getThemeSelection('2026-12-25', invalid), {
      theme: 'm12', date: '2026-12-25', reason: 'fallback', eventId: null,
    });
  }
});

test('a malformed event cannot suppress valid events or load an unknown theme', () => {
  const config = clone();
  const base = { id: 'custom', theme: 'm06', start: '2026-12-18', end: '2026-12-25', eventDate: '2026-12-25', priority: 1000 };
  config.datedEvents.push(
    null, { ...base, id: '../bad' }, { ...base, theme: 'downloaded' },
    { ...base, start: '2026-02-30' }, { ...base, end: '2026-12-17' },
    { ...base, eventDate: '2026-12-26' }, { ...base, priority: 1001 },
    { ...base, priority: 1.5 }, { ...base, eventDate: undefined },
  );
  assert.equal(selectTheme('2026-12-25', config), 'christmas');
});

test('unsupported or ambiguous date inputs fail without inventing a date', () => {
  for (const invalid of [undefined, null, true, NaN, Infinity, new Date(NaN), 'not-a-date',
    '2026-02-30', '2026-12-18T00:00:00', '2026-12-18T24:00:00Z', '2026-02-30T00:00:00Z',
    '2026-12-18T00:00:00+24:00', '0000-01-01']) {
    assert.throws(() => toKstDate(invalid), RangeError, String(invalid));
  }
});

test('selection is pure and never guesses future lunar dates beyond the verified range', () => {
  const before = JSON.stringify(calendar);
  assert.deepEqual(getThemeSelection('2026-02-17', calendar), {
    theme: 'seollal', date: '2026-02-17', reason: 'event', eventId: 'seollal-2026',
  });
  assert.equal(selectTheme('2036-02-17', calendar), 'm02');
  assert.equal(selectTheme('2036-09-15', calendar), 'm09');
  assert.equal(selectTheme('2036-12-25', calendar), 'christmas');
  assert.equal(JSON.stringify(calendar), before);
});
