import { meters, timeInKorea } from './route.mjs';
import { buildSplits, formatPace } from './vendor/stride.mjs?v=1';
import { speed, toKMH, toPace, updateMoving } from './vendor/trends.mjs?v=1';
export { formatPace };

// Use only points which already passed the route recorder's quality checks.
// Break suggestions on an explicit pause, an unlikely speed or a sparse gap.
export function analyzeRoute(sections) {
  const moving = { distance: 0, ms: 0, maxSpeed: 0 },
    dist = [0],
    seconds = [0],
    candidates = [];
  let run;
  function finish() {
    if (run?.ms >= 300000 && run.distance >= 200 && run.count >= 4) {
      const mps = speed(run.distance, run.ms);
      candidates.push({
        start: run.start,
        end: run.end,
        kind: mps < 2.25 ? '걷기' : '달리기',
        minutes: Math.round(run.ms / 60000),
        meters: Math.round(run.distance),
      });
    }
    run = null;
  }
  for (const part of sections) {
    finish();
    for (let j = 1; j < part.length; j++) {
      const a = part[j - 1],
        b = part[j],
        ms = b.t - a.t,
        m = meters(a, b),
        mps = speed(m, ms);
      if (ms > 120000 || mps < 0.5 || mps > 60) {
        finish();
        continue;
      }
      updateMoving(moving, m, ms);
      dist.push(moving.distance);
      seconds.push(moving.ms / 1000);
      if (mps < 0.72 || mps > 5.6) {
        finish();
        continue;
      }
      run ??= { start: a.t, distance: 0, ms: 0, count: 0 };
      run.ms += ms;
      run.end = b.t;
      run.distance += m;
      run.count++;
    }
  }
  finish();
  const mean = speed(moving.distance, moving.ms);
  return {
    ms: moving.ms,
    distance: moving.distance,
    kmh: toKMH(mean),
    peak: toKMH(moving.maxSpeed),
    pace: toPace(mean),
    splits: buildSplits(dist, seconds),
    candidates,
  };
}

export function overlaps(entry, run) {
  return entry?.routes?.some((r) => r.start < run.end && run.start < r.end) ?? false;
}
export function withRun(entry, run) {
  if (!run || overlaps(entry, run)) return null;
  const v = (entry.v || 0) + run.minutes;
  if (v > 1440) return null;
  // Never copy a GPS path or the native snapshot into the journal.
  const { start, end, kind, minutes, meters } = run;
  return {
    ...entry,
    tm: entry.tm || timeInKorea(end),
    v,
    routes: [...(entry.routes || []), { start, end, kind, minutes, meters }],
  };
}
