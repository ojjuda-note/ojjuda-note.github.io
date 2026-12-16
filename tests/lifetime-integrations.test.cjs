const { test } = require('node:test');
const assert = require('node:assert/strict');
const root = '../features/lifetime/health/';
const data = import(root + 'data.mjs?v=20261216-integrations1');
const activity = import(root + 'activity.mjs');
const journal = import(root + 'journal.mjs');
const today = '2026-12-16';
const points = (step, n = 11, spacing = 60) =>
  Array.from({ length: n }, (_, i) => ({
    lat: 0,
    lng: (((i * step) / 6371000) * 180) / Math.PI,
    t: Date.parse(today + 'T06:30:00+09:00') + i * spacing * 1000,
  }));

test('GPS walking, running, interruption, stopped and motorized travel', async () => {
  const { analyzeRoute } = await activity;
  const { summarize } = await import(root + 'route.mjs');
  const walk = points(96),
    run = points(180);
  const stats = analyzeRoute([walk]);
  assert.equal(stats.candidates[0].minutes, 10);
  assert.equal(stats.candidates[0].kind, '걷기');
  assert.equal(stats.pace, 625);
  assert.equal(analyzeRoute([run]).candidates[0].kind, '달리기');
  for (const list of [points(0), points(780), points(100, 5), points(200, 11, 150)]) {
    assert.deepEqual(analyzeRoute([list]).candidates, []);
  }
  walk[5].cut = true;
  walk[9].cut = true;
  assert.deepEqual(analyzeRoute(summarize(walk).sections).candidates, []);
});
test('pace boundaries interpolate between fixes without counting gaps', async () => {
  const { analyzeRoute } = await activity;
  const stats = analyzeRoute([points(120, 7), points(180, 5)]);
  assert.equal(stats.ms, 600000);
  assert.deepEqual(
    stats.splits.map((s) => s.distanceM),
    [1000, 440],
  );
  assert.equal(stats.splits[0].paceSecPerKm, 453);
  assert.equal(stats.splits[1].paceSecPerKm, 333);
  assert.ok(Math.abs(stats.splits.reduce((s, i) => s + i.seconds, 0) - 600) < 1e-5);
});
test('confirming a route is idempotent and stores only a summary with the workout', async () => {
  const { withRun, analyzeRoute } = await activity;
  const old = { v: 20, note: '기존 메모', sets: [{ name: '스쿼트', w: 10, r: 8 }] };
  const run = { ...analyzeRoute([points(100)]).candidates[0], lat: 37, lng: 127, points: points(100) };
  const result = withRun(old, run);
  assert.equal(result.v, 30);
  assert.equal(result.note, old.note);
  assert.deepEqual(result.sets, old.sets);
  assert.equal(old.v, 20);
  assert.equal(withRun(result, run), null);
  assert.equal(withRun(result, { ...run, end: run.end + 600000 }), null);
  assert.deepEqual(Object.keys(result.routes[0]).sort(), ['end', 'kind', 'meters', 'minutes', 'start']);
  assert.equal(withRun({ v: 1440 }, run), null);
});
test('sleep regularity uses bedtimes across midnight and ignores duration-only records', async () => {
  const { sleepLength, sleepPattern } = await journal;
  const { shift } = await data;
  assert.equal(sleepLength('23:40', '07:10'), 450);
  assert.equal(sleepLength('04:00', '04:00'), 0);
  const entries = ['23:30', '00:00', '00:25', '02:00', null].map((bed, n) => ({
    k: 'sleep',
    d: shift(today, -n),
    bed,
    wake: '08:00',
    v: 400,
  }));
  const s = sleepPattern({ entries }, today, 7);
  assert.equal(s.regularity, 50);
  assert.equal(s.nights.length, 4);
  assert.equal(s.typical, '00:12');
  assert.equal(sleepPattern({ entries }, today, 2).regularity, null);
});
test('period intervals use unique starts, preserve manual settings and ignore symptoms', async () => {
  const { cycleInfo, shift, initial } = await data;
  const x = initial();
  x.cycle = 31;
  x.entries = [-58, -28, -28, 0].map((n) => ({ k: 'cycle', d: shift(today, n), v: '시작' }));
  x.entries.push({ k: 'cycle', d: shift(today, -8), v: '기타', symptoms: ['피로'] });
  assert.equal(cycleInfo(x).days, 31);
  x.useCycles = true;
  assert.deepEqual(cycleInfo(x), { date: '2027-01-14', days: 29, count: 2, use: true });
  x.entries.shift();
  assert.equal(cycleInfo(x).days, 31);
});
test('strength history is per exercise and excludes later dates', async () => {
  const { validSet, previousWorkout, volume } = await journal;
  const sets = [
    { name: '스쿼트', r: 12, w: 20 },
    { name: '런지', r: 8, w: 0 },
  ];
  assert.ok(sets.every(validSet));
  assert.ok(!validSet({ ...sets[0], r: 0 }));
  assert.equal(volume(sets), 240);
  const x = {
    entries: ['2026-12-17', '2026-12-15', '2026-12-14'].map((d) => ({ k: 'workout', sets, d })),
  };
  assert.deepEqual(previousWorkout(x, today, '런지'), { d: '2026-12-15', sets: [sets[1]] });
});
test('USDA portions, manual calories, missing food data and assistant', async () => {
  const { portion, mealSummary, foods } = await journal;
  const { advice } = await import(root + 'assistant.mjs');
  const { initial } = await data;
  const x = initial(),
    meal = { k: 'meal', v: '점심', d: today };
  assert.equal(foods.length, 51);
  assert.equal(portion('흰쌀밥', 210).kcal, 273);
  assert.equal(portion('흰쌀밥', -20), null);
  assert.equal(portion('기타', 20), null);
  x.entries = [
    { ...meal, ...portion('흰쌀밥', 210) },
    { ...meal, kcal: 80 },
    { ...meal, v: '저녁', kcal: 0 },
    meal,
  ];
  assert.deepEqual(mealSummary(x, today), {
    count: 4,
    kcal: 353,
    missing: 1,
    byMeal: { 점심: 353, 저녁: 0 },
  });
  assert.match(advice(x, today, '13:00', '식사 열량').line, /353 kcal/);
});
test('medication checks keep a reversible timestamp and respect scheduled bounds', async () => {
  const { mark } = await data;
  const { medDays, medDue } = await journal;
  const m = { k: 'med', d: '2026-12-14', tm: '08:00', id: 'm', repeat: true, until: today, done: [] },
    x = { events: [m] };
  assert.equal(medDays(x, today).length, 3);
  assert.equal(medDue(x, today, '07:59').length, 0);
  assert.equal(medDue(x, today, '08:00').length, 1);
  assert.equal(mark(x, 'm', today, 1234), true);
  assert.equal(medDue(x, today, '08:00').length, 0);
  assert.equal(medDays(x, today)[0].time, 1234);
  assert.equal(mark(x, 'm', today), false);
  assert.deepEqual(m.doneAt, {});
  assert.equal(mark(x, 'm', '2026-12-17'), undefined);
});
test('calendar alert is private, uses KST, and repeats through the final day only', async () => {
  const { alarmCalendar } = await journal;
  const m = {
    k: 'med',
    id: 'test-2026',
    title: 'privateRX',
    stock: 999,
    tm: '00:10',
    d: today,
    repeat: true,
    until: '2026-12-18',
  };
  const ics = alarmCalendar(m, new Date('2026-12-16T00:00:00Z'));
  assert.match(ics, /DTSTART:20261215T151000Z\r\n/);
  assert.match(ics, /RRULE:FREQ=DAILY;UNTIL=20261217T151000Z/);
  assert.match(ics, /BEGIN:VALARM\r\nACTION:DISPLAY/);
  assert.doesNotMatch(ics, /privateRX|999/);
  assert.doesNotMatch(alarmCalendar({ ...m, repeat: false }), /RRULE/);
  assert.throws(() => alarmCalendar({ ...m, id: 'a\\n' }));
});
