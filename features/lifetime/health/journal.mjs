import { pad, shift, rows, items } from './data.mjs?v=20261216-integrations1';
import { minutesSinceDayBoundary, median, regularityScore } from './vendor/trends.mjs?v=1';
import { scale, sum } from './vendor/nutrition.mjs?v=1';
import { foods } from './vendor/food-list.mjs?v=1';
import { setVolume, setIsValid } from './vendor/setlog.mjs?v=1';
import { buildIcsCalendar } from './vendor/tiny-ics.mjs?v=1';
export { foods };

const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const hhmm = (v) => pad(Math.floor(v / 60) % 24) + ':' + pad(v % 60);
export const sleepLength = (bed, wake) => (minutes(wake) - minutes(bed) + 1440) % 1440;
export function sleepPattern(x, day, len) {
  const from = shift(day, 1 - len);
  const nights = x.entries
    .filter((i) => i.k === 'sleep' && i.bed && i.wake && i.d >= from && i.d <= day)
    .sort((a, b) => b.d.localeCompare(a.d));
  const times = nights.map((i) => minutesSinceDayBoundary(minutes(i.bed)));
  const center = median(times);
  return {
    nights,
    typical: times.length ? hhmm(Math.floor(center) + 1080) : '',
    regularity: times.length < 3 ? null : Math.round(100 * regularityScore(times)),
  };
}
export function portion(food, grams) {
  const item = foods.find((f) => f.name === food);
  if (!item || !Number.isFinite(grams) || grams <= 0 || grams > 10000) return null;
  const nutrients = scale(item.per100, grams);
  return { food: item.name, grams, fdc: item.id, kcal: Math.round(nutrients[1008]), nutrients };
}
export function mealSummary(x, day) {
  const meals = rows(x, 'meal', day),
    logged = meals.filter((i) => Number.isFinite(i.kcal));
  const totals = sum(logged.map((i) => ({ 1008: i.kcal })));
  const byMeal = {};
  for (const i of logged) byMeal[i.v] = (byMeal[i.v] || 0) + i.kcal;
  return {
    count: meals.length,
    missing: meals.length - logged.length,
    kcal: totals[1008] ?? null,
    byMeal,
  };
}
export function previousWorkout(x, day, name = '') {
  const earlier = x.entries
    .filter((i) => i.k === 'workout' && i.d < day && i.sets?.length)
    .sort((a, b) => b.d.localeCompare(a.d));
  for (const e of earlier) {
    const sets = e.sets.filter((s) => !name || s.name === name);
    if (sets.length) return { d: e.d, sets };
  }
  return null;
}
export const validSet = (s) =>
  !!s.name.trim() &&
  s.name.length <= 36 &&
  Number.isFinite(s.w) &&
  s.w <= 2000 &&
  Number.isInteger(s.r) &&
  s.r <= 9999 &&
  setIsValid(s, 'barbell');
export const volume = (sets) =>
  Math.round(sets.reduce((v, s) => v + setVolume(s, 'barbell'), 0) * 100) / 100;
export const medDays = (x, d, days = 7) =>
  Array.from({ length: days }, (_, n) => shift(d, -n)).flatMap((date) =>
    items(x, date)
      .filter((e) => e.k === 'med')
      .map((event) => ({ date, event, checked: event.done.includes(date), time: event.doneAt?.[date] })),
  );
export const medDue = (x, date, tm) =>
  items(x, date).filter((e) => e.k === 'med' && !e.done.includes(date) && e.tm <= tm);
export function alarmCalendar(event, now = new Date()) {
  if (event.k !== 'med' || !/^[-a-z0-9]+$/i.test(event.id)) throw Error('Invalid medication event');
  const startDate = new Date(event.d + 'T' + event.tm + ':00+09:00');
  const until = event.until ? new Date(event.until + 'T' + event.tm + ':00+09:00') : undefined;
  return buildIcsCalendar(
    {
      calendarName: '수명시계',
      prodId: '-//Ojjuda//Lifetime//KO',
      events: [
        {
          uid: event.id + '@lifetime.ojjuda.kr',
          startDate,
          endDate: new Date(+startDate + 300000),
          allDay: false,
          alarm: true,
          title: '복약 시간',
          repeat: event.repeat,
          until,
        },
      ],
    },
    now,
  );
}
