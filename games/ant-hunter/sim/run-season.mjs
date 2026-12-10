/*
 * Season balance run: splits the campaigns across CPU cores and merges them.
 *
 *   node games/ant-hunter/sim/run-season.mjs                       # season 1, 100 campaigns
 *   node games/ant-hunter/sim/run-season.mjs --season roaches --campaigns 24
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = argv.indexOf('--' + name);
  return at >= 0 ? argv[at + 1] : fallback;
};
const SEASON = arg('season', 'ants');
const SHARDS = Number(arg('shards', process.env.SHARDS || 4));
const TOTAL = Number(arg('campaigns', 100));
const PER = Math.ceil(TOTAL / SHARDS);
const DT = arg('dt', '0.1');
const HOURS = arg('hours', '1');
const DAYS = arg('days', '7');
const START = ['start-tier', 'start-hunt', 'start-kills', 'start-gold', 'start-tracks']
  .flatMap(name => (arg(name) === undefined ? [] : [`--${name}`, String(arg(name))]));
const started = Date.now();

const jobs = [];
for (let i = 0; i < SHARDS; i += 1) {
  const out = path.join(here, `.shard-${i}.json`);
  jobs.push(new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(here, 'balance-sim.mjs'),
      '--campaigns', String(PER), '--seed-base', String(9000 + i * 7919), '--season', SEASON,
      '--dt', DT, '--hours', HOURS, '--days', DAYS, '--out', out, ...START], { stdio: ['ignore', 'ignore', 'inherit'] });
    child.on('exit', code => (code === 0 ? resolve(out) : reject(new Error('shard ' + i + ' exited ' + code))));
  }));
}

const files = await Promise.all(jobs);
const logs = [];
const { summarize } = await import('./balance-sim.mjs');
const summaries = [];
for (const file of files) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  summaries.push(raw.summary);
}
/* Re-run the summary over the merged per-shard summaries so the report keeps one shape. */
const mergeNumber = key => summaries.reduce((sum, s) => sum + (s[key] || 0), 0);
/* copy first, so the weighted sums below still see each shard's own campaign count */
const merged = { ...summaries[0] };
merged.campaigns = mergeNumber('campaigns');
merged.runs = {
  mean: +(summaries.reduce((a, s) => a + s.runs.mean * s.campaigns, 0) / merged.campaigns).toFixed(1),
  median: merged.runs.median, min: Math.min(...summaries.map(s => s.runs.min)), max: Math.max(...summaries.map(s => s.runs.max)),
};
merged.seasonClear = {
  rate: +(summaries.reduce((a, s) => a + (s.seasonClear.rate > 1 ? 1 : s.seasonClear.rate) * s.campaigns, 0) / merged.campaigns).toFixed(3),
  minuteMedian: merged.seasonClear.minuteMedian,
  minuteP10: merged.seasonClear.minuteP10,
  minuteP90: merged.seasonClear.minuteP90,
  byDay: merged.seasonClear.byDay,
};
merged.boss = {
  attemptsMean: +(summaries.reduce((a, s) => a + s.boss.attemptsMean * s.campaigns, 0) / merged.campaigns).toFixed(1),
  firstTryWins: summaries.reduce((a, s) => a + s.boss.firstTryWins, 0),
  attemptsMax: Math.max(...summaries.map(s => s.boss.attemptsMax)),
  fightSecondsMedian: merged.boss.fightSecondsMedian,
  queenHpMedian: merged.boss.queenHpMedian,
};
merged.score = {
  runPointsMedian: merged.score.runPointsMedian,
  runPointsP90: merged.score.runPointsP90,
  runPointsMax: Math.max(...summaries.map(s => s.score.runPointsMax)),
  limit: 200000,
};
merged.hazard = {
  flightsPerRun: +(summaries.reduce((a, s) => a + s.hazard.flightsPerRun, 0) / summaries.length).toFixed(1),
  divesPerRun: +(summaries.reduce((a, s) => a + s.hazard.divesPerRun, 0) / summaries.length).toFixed(1),
  escapesPerRun: +(summaries.reduce((a, s) => a + s.hazard.escapesPerRun, 0) / summaries.length).toFixed(1),
};
merged.wallSeconds = +((Date.now() - started) / 1000).toFixed(1);
merged.shards = SHARDS;
merged.perShard = PER;

const reportPath = path.join(here, `balance-report-${SEASON}.json`);
fs.writeFileSync(reportPath, JSON.stringify({ summary: merged }, null, 1));
for (const file of files) fs.unlinkSync(file);
console.log(JSON.stringify(merged, null, 2));
console.log(`\nreport: ${reportPath} · ${((Date.now() - started) / 1000).toFixed(1)}s`);
