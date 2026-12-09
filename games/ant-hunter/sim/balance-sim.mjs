/*
 * 개미 사냥 — season 1 balance simulation.
 *
 *   node games/ant-hunter/sim/balance-sim.mjs --campaigns 100
 *
 * Each campaign plays the real engine (src/world.mjs) for seven hours of
 * "60 minutes a day" play, buying upgrades between runs with a greedy
 * value-per-gold policy, and attempts the queen as soon as she is unlocked.
 * The report measures gold income, upgrade costs, helper contribution and how
 * hard the season 1 clear actually is.
 */
import { createWorld, update, bestAim, finishRun } from '../src/world.mjs';
import {
  WEAPONS, TRACKS, HUNT, QUEEN_UNLOCK, SPECIES, HELPER, queenHp,
  attackOf, dpsOf, huntCost, trackCost, weaponCost, runSeconds,
} from '../src/balance.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) =>
  a.startsWith('--') ? [a.slice(2), all[i + 1]] : []).filter(e => e.length));
const CAMPAIGNS = Number(args.campaigns || 100);
const DAYS = Number(args.days || 7);
const DT = Number(args.dt || 0.05);
const PLAY_SECONDS = Number(args.hours || 1) * 3600 * DAYS;
const SEED_BASE = Number(args['seed-base'] || 1700);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------- upgrade bot -- */

function attackTargets(attack) {
  if (attack.mode === 'single') return 1;
  if (attack.mode === 'multi') return attack.picks;
  if (attack.mode === 'beam') return attack.beam === 'suction' ? 6 : 3;
  return 3.4;
}

function helperDps(profile, helper, index) {
  const atk = attackOf(helper.tier, {
    powerLev: helper.power, speedLev: helper.speed, rangeLev: helper.range,
    huntLevel: profile.huntLevel, cdFactor: HELPER.cdFactor[index] || 2,
  });
  return dpsOf(atk, attackTargets(atk));
}

function estimatedDps(profile) {
  const atk = attackOf(profile.weaponTier, {
    powerLev: profile.tracks.power, speedLev: profile.tracks.speed,
    rangeLev: profile.tracks.range, huntLevel: profile.huntLevel,
  });
  let total = dpsOf(atk, attackTargets(atk));
  profile.helpers.forEach((helper, index) => { total += helperDps(profile, helper, index); });
  return total;
}

function goldPerRun(profile) {
  const seconds = runSeconds(profile.huntLevel);
  return estimatedDps(profile) * 0.55 * seconds;
}

/* One purchase decision: the best value per gold that is currently affordable. */
function bestPurchase(profile, rng, explore = false) {
  const options = [];
  const dps = estimatedDps(profile);
  const atk = attackOf(profile.weaponTier, {
    powerLev: profile.tracks.power, speedLev: profile.tracks.speed,
    rangeLev: profile.tracks.range, huntLevel: profile.huntLevel,
  });
  const aoe = ['wedge', 'circle', 'mist', 'beam'].includes(atk.mode);

  if (profile.weaponTier < WEAPONS.length) {
    const next = WEAPONS[profile.weaponTier];
    const nextDps = dpsOf(attackOf(next.tier, {
      powerLev: profile.tracks.power, speedLev: profile.tracks.speed,
      rangeLev: profile.tracks.range, huntLevel: profile.huntLevel,
    }), attackTargets(next));
    const gain = Math.max(0, nextDps - dps);
    options.push({ kind: 'weapon', cost: next.cost, weight: (gain / Math.max(1, dps)) * 4.5 });
  }
  for (const key of ['power', 'speed', 'range']) {
    const t = TRACKS[key];
    if (profile.tracks[key] >= t.max) continue;
    const stepGain = key === 'power' ? 0.14 : key === 'speed' ? 0.078 : (aoe ? 0.11 : 0.035);
    options.push({ kind: key, cost: trackCost(key, profile.tracks[key] + 1), weight: stepGain });
  }
  if (profile.huntLevel < HUNT.max) {
    const more = goldPerRun({ ...profile, huntLevel: profile.huntLevel + 1 }) / Math.max(1, goldPerRun(profile)) - 1;
    options.push({ kind: 'hunt', cost: huntCost(profile.huntLevel + 1), weight: Math.max(0.05, more * 1.2) });
  }
  for (let i = profile.helpers.length; i < 2; i += 1) {
    const cost = HELPER.hireCost[i];
    options.push({ kind: 'helper', index: i, cost, weight: i ? 1.35 : 1.5 });
  }
  profile.helpers.forEach((helper, index) => {
    const base = helperDps(profile, helper, index);
    if (helper.tier < WEAPONS.length) {
      const nextDps = helperDps(profile, { ...helper, tier: helper.tier + 1 }, index);
      options.push({ kind: 'helperWeapon', index, cost: Math.round(weaponCost(helper.tier + 1) * HELPER.weaponFactor),
        weight: Math.max(0.05, (nextDps / Math.max(1, base) - 1)) * 1.1 });
    }
    for (const key of ['power', 'speed', 'range']) {
      if (helper[key] >= TRACKS[key].max) continue;
      const stepGain = key === 'power' ? 0.14 : key === 'speed' ? 0.078 : (aoe ? 0.11 : 0.035);
      options.push({ kind: 'helper' + key, index, cost: Math.round(trackCost(key, helper[key] + 1) * HELPER.costFactor),
        weight: Math.max(0.02, stepGain * (base / Math.max(1, dps))) });
    }
  });
  const affordable = options
    .filter(o => o.cost <= profile.gold)
    .map(o => ({ ...o, score: (o.weight / o.cost) * (0.85 + rng() * 0.3) }))
    .sort((a, b) => b.score - a.score);
  if (!affordable.length) return null;
  /* A casual player sometimes spends on whatever looks fun instead of the
     best value, which is what makes the season clear easier or harder. */
  if (explore) return affordable[Math.floor(rng() * Math.min(3, affordable.length))];
  return affordable[0];
}

function applyPurchase(profile, choice) {
  profile.gold -= choice.cost;
  if (choice.kind === 'weapon') profile.weaponTier += 1;
  else if (choice.kind === 'hunt') profile.huntLevel += 1;
  else if (choice.kind === 'helper') profile.helpers.push({ tier: 1, power: 0, speed: 0, range: 0 });
  else if (choice.kind === 'helperWeapon') profile.helpers[choice.index].tier += 1;
  else if (choice.kind.startsWith('helper')) profile.helpers[choice.index][choice.kind.slice(6)] += 1;
  else profile.tracks[choice.kind] += 1;
}

/* ---------------------------------------------------------------- campaign -- */

function playRun(profile, mode, seed, skill) {
  const world = createWorld({ profile, seed, mode });
  world.silent = true;
  world.aim = null;
  let aimTimer = 0, aim = null;
  const jitter = 4 + (1 - skill) * 26;
  while (!world.ended) {
    aimTimer -= DT;
    if (aimTimer <= 0) {
      aimTimer = 0.09 + (1 - skill) * 0.22;
      const queen = mode === 'boss' ? world.ants.find(a => a.boss && a.state !== 'dying' && !a.hidden) : null;
      const pick = queen ? { x: queen.x, y: queen.y } : bestAim(world, world.player.attack.radius);
      if (pick) aim = { x: pick.x + (Math.random() - 0.5) * jitter, y: pick.y + (Math.random() - 0.5) * jitter };
    }
    update(world, DT, { aim, active: !!aim });
  }
  return finishRun(world);
}

function campaign(seed, index) {
  const rng = mulberry(seed);
  const skill = 0.42 + rng() * 0.58;           /* a spread of player ability */
  const casual = rng() < 0.34;                  /* a third of runs spend loosely */
  const profile = {
    gold: 0, huntLevel: 1, weaponTier: 1, tracks: { power: 0, speed: 0, range: 0 }, helpers: [],
    kills: 0, killsSeason: 0,
  };
  const log = { seed, skill, casual, played: 0, runs: 0, bossAttempts: 0, bossCleared: null,
    milestones: [], purchases: {}, purchasesAt: {}, bossLog: [], goldEarned: 0, damage: 0, helperDamage: 0,
    dayStats: [], lastBoss: undefined };
  const buyAll = () => {
    for (let guard = 0; guard < 400; guard += 1) {
      const choice = bestPurchase(profile, rng, casual && rng() < 0.45);
      if (!choice) break;
      applyPurchase(profile, choice);
      log.purchases[choice.kind] = (log.purchases[choice.kind] || 0) + 1;
      const stamp = { weapon: 'w' + profile.weaponTier, hunt: 'h' + profile.huntLevel, helper: 'helper' + profile.helpers.length };
      const key = stamp[choice.kind];
      if (key && !log.purchasesAt[key]) log.purchasesAt[key] = Math.round(log.played / 60);
    }
  };
  const markStage = (label, value) => {
    if (log.milestones.some(m => m.label === label)) return;
    log.milestones.push({ label, minutes: Math.round(log.played / 60), value });
  };

  let lastStage = -1;
  let nextStamp = 3600;
  const dayStamp = (profile, log) => {
    while (log.played >= nextStamp && log.dayStats.length < 14) {
      log.dayStats.push({ day: Math.round(nextStamp / 3600), killsSeason: profile.killsSeason,
        gold: Math.round(profile.gold), goldEarned: Math.round(log.goldEarned), huntLevel: profile.huntLevel,
        weapon: profile.weaponTier, power: profile.tracks.power, speed: profile.tracks.speed,
        range: profile.tracks.range, helpers: profile.helpers.length, dps: Math.round(estimatedDps(profile)) });
      nextStamp += 3600;
    }
  };
  while (log.played < PLAY_SECONDS) {
    let mode = 'hunt';
    if (profile.killsSeason >= QUEEN_UNLOCK && log.bossCleared === null &&
        (log.lastBoss === undefined || log.played - log.lastBoss > 150)) {
      mode = 'boss';
      log.lastBoss = log.played;
    }
    const result = playRun(profile, mode, seed * 31 + log.runs, skill);
    log.runs += 1;
    log.played += result.time + 2.2;         /* two seconds of upgrade time between runs */
    if (mode === 'hunt') {
      profile.gold += result.gold;
      log.goldEarned += result.gold;
      profile.kills += result.kills;
      profile.killsSeason += result.kills;
      log.damage += result.damage;
      log.helperDamage += result.helperDamage;
      let idx = -1;
      [150, 1500, 9000, 32000, 80000].forEach((t, i) => { if (profile.killsSeason >= t) idx = i; });
      if (idx > lastStage) {
        lastStage = idx;
        markStage(idx === 4 ? '군집(역순 등장)' : '종 ' + (idx + 2) + ' 등장', profile.killsSeason);
      }
      dayStamp(profile, log);
      if (profile.killsSeason >= QUEEN_UNLOCK) markStage('여왕 해금', profile.killsSeason);
      if (profile.helpers.length >= 2) markStage('조수 2명', profile.killsSeason);
      if (profile.weaponTier >= 6) markStage('주걱(6단계)', profile.killsSeason);
      if (profile.weaponTier >= 9) markStage('스프레이(9단계)', profile.killsSeason);
      if (profile.weaponTier >= 12) markStage('청소기(12단계)', profile.killsSeason);
    } else {
      log.bossAttempts += 1;
      log.bossLog.push({ minutes: Math.round(log.played / 60), outcome: result.outcome,
        queenHp: queenHp(profile.huntLevel), queenDamage: result.queenDamage,
        queenLeft: result.queenLeft, tier: profile.weaponTier,
        seconds: Math.round(result.time) });
      if (result.outcome === 'clear') {
        profile.gold += result.gold;
        log.goldEarned += result.gold;
        if (log.bossCleared === null) {
          log.bossCleared = Math.round(log.played / 60);
          markStage('여왕 퇴치', profile.killsSeason);
        }
      }
    }
    buyAll();
  }
  dayStamp(profile, log);
  log.final = {
    kills: profile.kills, killsSeason: profile.killsSeason, gold: profile.gold,
    goldEarned: log.goldEarned, huntLevel: profile.huntLevel, weaponTier: profile.weaponTier,
    tracks: { ...profile.tracks }, helpers: profile.helpers.length,
    dps: Math.round(estimatedDps(profile)),
    helperShare: log.damage + log.helperDamage ? +(log.helperDamage / (log.damage + log.helperDamage)).toFixed(3) : 0,
    reachedQueen: profile.killsSeason >= QUEEN_UNLOCK,
  };
  return log;
}

/* ------------------------------------------------------------------ probe -- */
if (args.probe) {
  const [tier, huntLevel, power, speed, range] = String(args.probe).split(',').map(Number);
  const profile = { gold: 0, huntLevel, weaponTier: tier, tracks: { power, speed, range },
    helpers: [{ tier: Math.max(1, tier - 3), power: Math.max(0, power - 4), speed: Math.max(0, speed - 4), range: Math.max(0, range - 4) },
      { tier: Math.max(1, tier - 4), power: Math.max(0, power - 6), speed: Math.max(0, speed - 6), range: Math.max(0, range - 6) }],
    killsSeason: QUEEN_UNLOCK };
  const rows = [];
  for (let i = 0; i < Number(args.runs || 6); i += 1) {
    const result = playRun(profile, 'boss', 700 + i * 13, 0.88);
    rows.push({ outcome: result.outcome, seconds: Math.round(result.time), queenDamage: result.queenDamage,
      queenLeft: result.queenLeft, kills: result.kills });
  }
  console.log(JSON.stringify({ gear: profile, queenHp: queenHp(huntLevel), rows }, null, 2));
  process.exit(0);
}

/* ------------------------------------------------------------------ report -- */

export function summarize(logs, options = {}) {
  const days = options.days || DAYS;
  const dt = options.dt || DT;
  const elapsed = options.elapsed || 0;
  const mean = list => list.reduce((a, b) => a + b, 0) / (list.length || 1);
  const median = list => {
    const s = [...list].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  };
  const quant = (list, q) => {
    const s = [...list].sort((a, b) => a - b);
    return s.length ? s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))] : 0;
  };
  const cleared = logs.filter(l => l.bossCleared !== null);
  const labels = ['종 2 등장', '종 3 등장', '종 4 등장', '종 5 등장', '군집(역순 등장)', '여왕 해금', '조수 2명',
    '주걱(6단계)', '스프레이(9단계)', '청소기(12단계)', '여왕 퇴치'];
  return {
    campaigns: logs.length, days, playMinutes: Math.round((options.hours || 1) * 60 * days), dt,
    wallSeconds: +elapsed.toFixed(1),
    runs: { mean: +mean(logs.map(l => l.runs)).toFixed(1), median: median(logs.map(l => l.runs)),
      min: Math.min(...logs.map(l => l.runs)), max: Math.max(...logs.map(l => l.runs)) },
    seasonClear: {
      rate: +(cleared.length / logs.length).toFixed(3),
      minuteMedian: median(cleared.map(l => l.bossCleared)),
      minuteP10: quant(cleared.map(l => l.bossCleared), 0.1),
      minuteP90: quant(cleared.map(l => l.bossCleared), 0.9),
      byDay: [1, 2, 3, 4, 5, 6, 7].map(d => cleared.filter(l => l.bossCleared <= d * 60).length),
    },
    boss: {
      attemptsMean: +mean(logs.map(l => l.bossAttempts)).toFixed(1),
      attemptsMedian: median(logs.map(l => l.bossAttempts)),
      attemptsMax: Math.max(0, ...logs.map(l => l.bossAttempts)),
      firstTryWins: logs.filter(l => l.bossLog[0]?.outcome === 'clear').length,
      fightSecondsMedian: median(logs.flatMap(l => l.bossLog).filter(b => b.outcome === 'clear').map(b => b.seconds)),
    },
    final: {
      killsMedian: median(logs.map(l => l.final.kills)),
      goldEarnedMedian: median(logs.map(l => l.final.goldEarned)),
      goldLeftMedian: median(logs.map(l => l.final.gold)),
      huntLevelMedian: median(logs.map(l => l.final.huntLevel)),
      weaponTierMedian: median(logs.map(l => l.final.weaponTier)),
      weaponTierMean: +mean(logs.map(l => l.final.weaponTier)).toFixed(1),
      powerMedian: median(logs.map(l => l.final.tracks.power)),
      speedMedian: median(logs.map(l => l.final.tracks.speed)),
      rangeMedian: median(logs.map(l => l.final.tracks.range)),
      helperShareMean: +mean(logs.map(l => l.final.helperShare)).toFixed(3),
      reachedQueen: logs.filter(l => l.final.reachedQueen).length,
      dpsMedian: median(logs.map(l => l.final.dps)),
    },
    milestones: Object.fromEntries(labels.map(label => {
      const mins = logs.map(l => l.milestones.find(m => m.label === label)?.minutes).filter(v => v !== undefined);
      return [label, { reached: mins.length, rate: +(mins.length / logs.length).toFixed(2), medianMinute: median(mins) }];
    })),
    purchasesPerCampaign: Object.fromEntries(['power', 'speed', 'range', 'hunt', 'weapon', 'helper']
      .map(k => [k, +mean(logs.map(l => l.purchases[k] || 0)).toFixed(1)])),
    dayCurve: [0, 1, 2, 3, 4, 5, 6].map(day => {
      const rows = logs.map(l => l.dayStats[day]).filter(Boolean);
      if (!rows.length) return null;
      return { day: day + 1,
        killsSeason: median(rows.map(r => r.killsSeason)),
        goldEarned: median(rows.map(r => r.goldEarned)),
        weapon: +mean(rows.map(r => r.weapon)).toFixed(1),
        huntLevel: +mean(rows.map(r => r.huntLevel)).toFixed(1),
        power: +mean(rows.map(r => r.power)).toFixed(1),
        helpers: +mean(rows.map(r => r.helpers)).toFixed(2),
        dps: median(rows.map(r => r.dps)) };
    }).filter(Boolean),
    opening: options.opening || openingRuns(),
  };
}

/* Early-game sanity: the opening ten runs for a fresh profile. */
export function openingRuns() {
  const out = [];
  const profile = { gold: 0, huntLevel: 1, weaponTier: 1, tracks: { power: 0, speed: 0, range: 0 }, helpers: [], killsSeason: 0 };
  const rng = mulberry(424242);
  for (let i = 0; i < 10; i += 1) {
    const result = playRun(profile, 'hunt', 900 + i, 0.9);
    profile.gold += result.gold;
    profile.killsSeason += result.kills;
    out.push({ run: i + 1, seconds: result.limit, kills: result.kills, gold: result.gold, goldAfter: profile.gold,
      weaponTier: profile.weaponTier, huntLevel: profile.huntLevel });
    for (let g = 0; g < 4; g += 1) {
      const choice = bestPurchase(profile, rng);
      if (!choice) break;
      applyPurchase(profile, choice);
    }
  }
  return out;
}

export { campaign, playRun };

/* --------------------------------------------------------------------- cli -- */

const isCli = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isCli && !args.probe) {
  const started = Date.now();
  const logs = [];
  for (let i = 0; i < CAMPAIGNS; i += 1) {
    logs.push(campaign(SEED_BASE + i * 97, i));
    if ((i + 1) % 10 === 0) {
      process.stderr.write(`  ${i + 1}/${CAMPAIGNS} campaigns · ${((Date.now() - started) / 1000).toFixed(1)}s\n`);
    }
  }
  const summary = summarize(logs, { days: DAYS, dt: DT, hours: Number(args.hours || 1),
    elapsed: (Date.now() - started) / 1000 });
  const target = args.out || new URL('./balance-report.json', import.meta.url).pathname;
  const fs = await import('node:fs');
  fs.writeFileSync(target, JSON.stringify({ summary, logs }, null, 1));
  console.log(JSON.stringify(summary, null, 2));
}
