/*
 * 네 시즌 연결 검증: 한 플레이어가 시즌 1을 정리하고, 키운 장비를 그대로 들고
 * 시즌 2 → 3 → 4로 넘어갈 때 각 시즌을 시간 안에 깰 수 있는지 확인한다.
 *
 *   node games/ant-hunter/sim/run-seasons.mjs                      # 8 campaigns, 6h per season
 *   node games/ant-hunter/sim/run-seasons.mjs --campaigns 4 --hours 5 --dt 0.1
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { campaign, startProfile } from './balance-sim.mjs';
import { PLAYABLE_SEASONS, queenHp } from '../src/balance.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = argv.indexOf('--' + name);
  return at >= 0 ? argv[at + 1] : fallback;
};
const CAMPAIGNS = Number(arg('campaigns', 8));
const HOURS = Number(arg('hours', 6));
const DT = Number(arg('dt', '0.1'));
const started = Date.now();

const rows = [];
for (let i = 0; i < CAMPAIGNS; i += 1) {
  const seed = 51000 + i * 613;
  const chain = [];
  let profile = startProfile('ants');
  for (const season of PLAYABLE_SEASONS) {
    const log = campaign(seed + season.index * 37, { season: season.id, profile, budget: HOURS * 3600 });
    profile = log.profile;
    chain.push({
      season: season.id,
      cleared: log.bossCleared !== null,
      clearMinute: log.bossCleared,
      bossAttempts: log.bossAttempts,
      weapon: log.final.weaponTier,
      huntLevel: log.final.huntLevel,
      dps: log.final.dps,
      goldEarned: log.final.goldEarned,
      maxRunPoints: log.maxRunPoints,
      bossHp: queenHp(log.final.huntLevel, season),
      hazard: { flights: log.flights, dives: log.dives, escapes: log.escapes },
    });
    if (log.bossCleared === null) break;
  }
  rows.push({ seed, chain });
  process.stderr.write(`  campaign ${i + 1}/${CAMPAIGNS} · ${((Date.now() - started) / 1000).toFixed(1)}s\n`);
}

const bySeason = {};
for (const season of PLAYABLE_SEASONS) {
  const entries = rows.map(r => r.chain.find(c => c.season === season.id)).filter(Boolean);
  const cleared = entries.filter(e => e.cleared);
  bySeason[season.id] = {
    reached: entries.length,
    cleared: cleared.length,
    clearMinuteMedian: cleared.length ? [...cleared.map(e => e.clearMinute)].sort((a, b) => a - b)[Math.floor(cleared.length / 2)] : null,
    bossAttemptsMedian: entries.length ? [...entries.map(e => e.bossAttempts)].sort((a, b) => a - b)[Math.floor(entries.length / 2)] : null,
    weaponMedian: entries.length ? [...entries.map(e => e.weapon)].sort((a, b) => a - b)[Math.floor(entries.length / 2)] : null,
    dpsMedian: entries.length ? [...entries.map(e => e.dps)].sort((a, b) => a - b)[Math.floor(entries.length / 2)] : null,
    maxRunPoints: Math.max(0, ...entries.map(e => e.maxRunPoints)),
  };
}

const report = {
  campaigns: CAMPAIGNS,
  hoursPerSeason: HOURS,
  dt: DT,
  wallSeconds: +((Date.now() - started) / 1000).toFixed(1),
  bySeason, rows,
};
const out = path.join(here, 'balance-chain-report.json');
fs.writeFileSync(out, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ bySeason, wallSeconds: report.wallSeconds }, null, 2));
console.log(`\nreport: ${out}`);
