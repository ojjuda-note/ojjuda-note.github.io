/*
 * Season 1 balance run: splits the campaigns across CPU cores and merges them.
 *
 *   node games/ant-hunter/sim/run-season.mjs            # 100 campaigns
 *   SHARDS=2 PER=10 node games/ant-hunter/sim/run-season.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SHARDS = Number(process.env.SHARDS || 4);
const PER = Number(process.env.PER || 25);
const DT = process.env.DT || '0.1';
const started = Date.now();

const jobs = [];
for (let i = 0; i < SHARDS; i += 1) {
  const out = path.join(here, `.shard-${i}.json`);
  jobs.push(new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(here, 'balance-sim.mjs'),
      '--campaigns', String(PER), '--seed-base', String(9000 + i * 7919),
      '--dt', DT, '--out', out], { stdio: ['ignore', 'ignore', 'inherit'] });
    child.on('exit', code => (code === 0 ? resolve(out) : reject(new Error('shard ' + i + ' exited ' + code))));
  }));
}

const files = await Promise.all(jobs);
const logs = files.flatMap(file => JSON.parse(fs.readFileSync(file, 'utf8')).logs);
const { summarize } = await import('./balance-sim.mjs');
const summary = summarize(logs, { hours: 1, days: 7, dt: Number(DT), elapsed: (Date.now() - started) / 1000 });
summary.shards = SHARDS;
summary.perShard = PER;

const reportPath = path.join(here, 'balance-report.json');
fs.writeFileSync(reportPath, JSON.stringify({ summary, logs }, null, 1));
for (const file of files) fs.unlinkSync(file);
console.log(JSON.stringify(summary, null, 2));
console.log(`\nreport: ${reportPath} · ${((Date.now() - started) / 1000).toFixed(1)}s`);
