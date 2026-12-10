/*
 * 개미 사냥 — balance simulation for every playable season.
 *
 *   node games/ant-hunter/sim/balance-sim.mjs --campaigns 100
 *   node games/ant-hunter/sim/balance-sim.mjs --campaigns 12 --season roaches --start-tier 12
 *
 * Each campaign plays the real engine (src/world.mjs) for a fixed amount of
 * "60 minutes a day" play, buying upgrades between runs with a greedy
 * value-per-gold policy, and attempts the season boss as soon as it opens.
 * The report measures gold income, upgrade costs, helper contribution, the
 * season hazard's effect and how hard the season clear actually is.
 */
import { createWorld, update, bestAim, finishRun } from '../src/world.mjs';
import {
  WEAPONS, TRACKS, HUNT, SEASONS, HELPER, queenHp, seasonById, PLAYABLE_SEASONS,
  attackOf, dpsOf, huntCost, trackCost, trackExpNeed, huntExpNeed, weaponCost, runSeconds, TRACK_ORDER,
} from '../src/balance.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) =>
  a.startsWith('--') ? [a.slice(2), all[i + 1]] : []).filter(e => e.length));
const CAMPAIGNS = Number(args.campaigns || 100);
const DAYS = Number(args.days || 7);
const DT = Number(args.dt || 0.05);
const SEED_BASE = Number(args['seed-base'] || 1700);
const HOURS = Number(args.hours || 1);
const PLAY_SECONDS = HOURS * 3600 * DAYS;
const SEASON = args.season || 'ants';
const START_TIER = Number(args['start-tier'] || 1);
const START_HUNT = Number(args['start-hunt'] || 1);
const START_KILLS = Number(args['start-kills'] || 0);
const START_GOLD = Number(args['start-gold'] || 0);
const START_TRACKS = args['start-tracks'] || '';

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
  if (attack.mode === 'chain') return 1 + (attack.chainCount || 0) * 0.6;
  if (attack.mode === 'drone') return attack.picks || 1;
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

/* 골드는 무기·조수에, 경험치는 능력 레벨에 씁니다. */
function bestExpPurchase(profile, rng, explore = false) {
  const options = [];
  const dps = estimatedDps(profile);
  const atk = attackOf(profile.weaponTier, {
    powerLev: profile.tracks.power, speedLev: profile.tracks.speed,
    rangeLev: profile.tracks.range, huntLevel: profile.huntLevel,
  });
  const aoe = ['wedge', 'circle', 'mist', 'beam', 'pulse', 'trap'].includes(atk.mode);
  const open = named => (TRACKS[named].unlockSeason || 1) <= (profile.seasonIndex || 1);
  const exp = profile.exp || 0;
  for (const key of ['power', 'speed', 'range']) {
    const t = TRACKS[key];
    if (profile.tracks[key] >= t.max) continue;
    const need = trackExpNeed(key, profile.tracks[key] + 1);
    if (exp < need) continue;
    const stepGain = key === 'power' ? 0.16 : key === 'speed' ? 0.09 : (aoe ? 0.12 : 0.04);
    options.push({ kind: key, currency: 'exp', cost: need, weight: stepGain * 2.2 });
  }
  const extra = [
    ['crit', 0.07], ['critDmg', 0.055], ['gold', 0.07], ['combo', 0.045], ['break', 0.05],
    ['lucky', 0.045], ['synergy', 0.055], ['air', 0.07], ['detect', 0.07], ['crack', 0.065],
    ['chain', 0.06], ['smash', 0.055], ['pursuit', 0.05],
  ];
  for (const [key, weight] of extra) {
    const t = TRACKS[key];
    if (!t || !open(key)) continue;
    if ((profile.tracks[key] || 0) >= t.max) continue;
    const need = trackExpNeed(key, (profile.tracks[key] || 0) + 1);
    if (exp < need) continue;
    options.push({ kind: key, currency: 'exp', cost: need, weight });
  }
  if (profile.huntLevel < HUNT.max) {
    const need = huntExpNeed(profile.huntLevel + 1);
    if (exp >= need) {
      const more = goldPerRun({ ...profile, huntLevel: profile.huntLevel + 1 }) / Math.max(1, goldPerRun(profile)) - 1;
      options.push({ kind: 'hunt', currency: 'exp', cost: need, weight: Math.max(0.06, more * 1.4) });
    }
  }
  if (!options.length) return null;
  const ranked = options
    .map(o => ({ ...o, score: (o.weight / o.cost) * (0.85 + rng() * 0.3) }))
    .sort((a, b) => b.score - a.score);
  if (explore) return ranked[Math.floor(rng() * Math.min(3, ranked.length))];
  return ranked[0];
}

/* One purchase decision: the best value per gold that is currently affordable. */
function bestPurchase(profile, rng, explore = false) {
  const options = [];
  const dps = estimatedDps(profile);
  const atk = attackOf(profile.weaponTier, {
    powerLev: profile.tracks.power, speedLev: profile.tracks.speed,
    rangeLev: profile.tracks.range, huntLevel: profile.huntLevel,
  });
  const aoe = ['wedge', 'circle', 'mist', 'beam', 'pulse', 'trap'].includes(atk.mode);
  const open = named => {
    const need = TRACKS[named].unlockSeason || 1;
    return need <= (profile.seasonIndex || 1);
  };

  if (profile.weaponTier < WEAPONS.length) {
    const next = WEAPONS[profile.weaponTier];
    const nextOpen = (next.unlockSeason || 1) <= (profile.seasonIndex || 1);
    if (nextOpen) {
      const nextDps = dpsOf(attackOf(next.tier, {
        powerLev: profile.tracks.power, speedLev: profile.tracks.speed,
        rangeLev: profile.tracks.range, huntLevel: profile.huntLevel,
      }), attackTargets(next));
      const gain = Math.max(0, nextDps - dps);
      options.push({ kind: 'weapon', cost: next.cost, weight: (gain / Math.max(1, dps)) * 5.5 });
    }
  }
  for (let i = profile.helpers.length; i < 2; i += 1) {
    const cost = HELPER.hireCost[i];
    options.push({ kind: 'helper', index: i, cost, weight: i ? 1.35 : 1.5 });
  }
  profile.helpers.forEach((helper, index) => {
    const base = helperDps(profile, helper, index);
    const nextTier = helper.tier + 1;
    if (helper.tier < WEAPONS.length && (WEAPONS[helper.tier].unlockSeason || 1) <= (profile.seasonIndex || 1)) {
      const nextDps = helperDps(profile, { ...helper, tier: nextTier }, index);
      options.push({ kind: 'helperWeapon', index, cost: Math.round(weaponCost(nextTier) * HELPER.weaponFactor),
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
  if (choice.currency === 'exp') profile.exp = 0;
  else profile.gold -= choice.cost;
  if (choice.kind === 'weapon') profile.weaponTier += 1;
  else if (choice.kind === 'hunt') profile.huntLevel += 1;
  else if (choice.kind === 'helper') profile.helpers.push({ tier: 1, power: 0, speed: 0, range: 0 });
  else if (choice.kind === 'helperWeapon') profile.helpers[choice.index].tier += 1;
  else if (choice.kind.startsWith('helper')) profile.helpers[choice.index][choice.kind.slice(6)] += 1;
  else profile.tracks[choice.kind] += 1;
}

/* ---------------------------------------------------------------- profile -- */

export function emptyProfile(seasonId = 'ants') {
  const tracks = {};
  for (const key of TRACK_ORDER) tracks[key] = 0;
  const season = seasonById(seasonId);
  return {
    gold: 0, exp: 0, huntLevel: 1, weaponTier: 1, tracks, helpers: [],
    kills: 0, killsSeason: 0, season: season.id, seasonIndex: season.index, seasons: {},
  };
}

function parseTracks(text) {
  const out = {};
  for (const part of String(text || '').split(',')) {
    const [k, v] = part.split('=');
    if (k && Number.isFinite(Number(v))) out[k.trim()] = Number(v);
  }
  return out;
}

function startProfile(seasonId) {
  const profile = emptyProfile(seasonId);
  profile.weaponTier = START_TIER;
  profile.huntLevel = START_HUNT;
  profile.killsSeason = START_KILLS;
  profile.gold = START_GOLD;
  Object.assign(profile.tracks, parseTracks(START_TRACKS));
  return profile;
}

/* ---------------------------------------------------------------- campaign -- */

export function playRun(profile, mode, seed, skill) {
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

export function campaign(seed, options = {}) {
  const rng = mulberry(seed);
  const season = seasonById(options.season || SEASON);
  const budget = options.budget ?? PLAY_SECONDS;
  const skill = options.skill ?? 0.42 + rng() * 0.58;
  const casual = rng() < 0.34;
  const profile = options.profile || startProfile(season.id);
  profile.season = season.id;
  profile.seasonIndex = season.index;
  /* Every season keeps its own record, exactly like the save file: a carried
     profile starts the new season at its own kill count (usually zero). */
  profile.seasons = profile.seasons || {};
  profile.seasons[season.id] = profile.seasons[season.id] || { kills: 0, cleared: false, bestBoss: null, bossWins: 0 };
  profile.killsSeason = options.startKills ?? profile.seasons[season.id].kills;
  const log = {
    seed, skill, casual, season: season.id, played: 0, runs: 0, bossAttempts: 0, bossCleared: null,
    milestones: [], purchases: {}, bossLog: [], goldEarned: 0, damage: 0, helperDamage: 0,
    dayStats: [], lastBoss: undefined, points: [], flights: 0, dives: 0, escapes: 0,
    bestPoints: 0, bestKills: 0, maxRunPoints: 0,
  };
  const buyAll = () => {
    for (let guard = 0; guard < 400; guard += 1) {
      const choice = bestPurchase(profile, rng, casual && rng() < 0.45);
      if (!choice) break;
      applyPurchase(profile, choice);
      log.purchases[choice.kind] = (log.purchases[choice.kind] || 0) + 1;
    }
    for (let guard = 0; guard < 400; guard += 1) {
      const choice = bestExpPurchase(profile, rng, casual && rng() < 0.3);
      if (!choice || (profile.exp || 0) < choice.cost) break;
      applyPurchase(profile, choice);
      log.purchases[choice.kind] = (log.purchases[choice.kind] || 0) + 1;
      log.levels = (log.levels || 0) + 1;
    }
  };
  const markStage = (label, value) => {
    if (log.milestones.some(m => m.label === label)) return;
    log.milestones.push({ label, minutes: Math.round(log.played / 60), value });
  };
  let lastStage = -1;
  let nextStamp = 3600;
  const dayStamp = () => {
    while (log.played >= nextStamp && log.dayStats.length < 16) {
      log.dayStats.push({ day: Math.round(nextStamp / 3600), killsSeason: profile.killsSeason,
        gold: Math.round(profile.gold), goldEarned: Math.round(log.goldEarned), huntLevel: profile.huntLevel,
        weapon: profile.weaponTier, power: profile.tracks.power, speed: profile.tracks.speed,
        range: profile.tracks.range, helpers: profile.helpers.length, dps: Math.round(estimatedDps(profile)) });
      nextStamp += 3600;
    }
  };
  while (log.played < budget && log.bossCleared === null) {
    let mode = 'hunt';
    if (profile.killsSeason >= season.queenUnlock && log.bossCleared === null &&
        (log.lastBoss === undefined || log.played - log.lastBoss > 150)) {
      mode = 'boss';
      log.lastBoss = log.played;
    }
    const result = playRun(profile, mode, seed * 31 + log.runs, skill);
    log.runs += 1;
    log.played += result.time + 2.2;         /* two seconds of upgrade time between runs */
    log.flights += result.flights || 0;
    log.dives += result.dives || 0;
    log.escapes += result.escapes || 0;
    if (mode === 'hunt') {
      profile.gold += result.gold;
      profile.exp = (profile.exp || 0) + result.points;
      log.goldEarned += result.gold;
      profile.kills += result.kills;
      profile.killsSeason += result.kills;
      profile.seasons[season.id].kills += result.kills;
      log.damage += result.damage;
      log.helperDamage += result.helperDamage;
      log.maxRunPoints = Math.max(log.maxRunPoints, result.points);
      log.points.push(result.points);
      let idx = -1;
      season.stages.forEach((s, i) => { if (profile.killsSeason >= s.at) idx = i; });
      if (idx > lastStage) {
        lastStage = idx;
        markStage(idx === season.stages.length - 1 ? '군집(전 종 등장)' : '종 ' + (idx + 2) + ' 등장', profile.killsSeason);
      }
      dayStamp();
      if (profile.killsSeason >= season.queenUnlock) markStage('보스 해금', profile.killsSeason);
      if (profile.helpers.length >= 2) markStage('조수 2명', profile.killsSeason);
      season.species.forEach((spec) => {});
      const weapon = WEAPONS[profile.weaponTier - 1];
      if (weapon) markStage(`${weapon.tier}단계 ${weapon.name}`, profile.killsSeason);
    } else {
      log.bossAttempts += 1;
      log.bossLog.push({ minutes: Math.round(log.played / 60), outcome: result.outcome,
        queenHp: queenHp(profile.huntLevel, season), queenDamage: result.queenDamage,
        queenLeft: result.queenLeft, tier: profile.weaponTier,
        seconds: Math.round(result.time) });
      if (result.outcome === 'clear') {
        profile.gold += result.gold;
        profile.exp = (profile.exp || 0) + result.points;
        log.goldEarned += result.gold;
        profile.kills += result.kills;
        profile.seasons[season.id].cleared = true;
        profile.seasons[season.id].bossWins += 1;
        log.maxRunPoints = Math.max(log.maxRunPoints, result.points);
        if (log.bossCleared === null) {
          log.bossCleared = Math.round(log.played / 60);
          markStage('보스 퇴치', profile.killsSeason);
        }
      }
    }
    buyAll();
  }
  dayStamp();
  log.final = {
    kills: profile.kills, killsSeason: profile.killsSeason, gold: profile.gold,
    goldEarned: log.goldEarned, huntLevel: profile.huntLevel, weaponTier: profile.weaponTier,
    tracks: { ...profile.tracks }, helpers: profile.helpers.length,
    dps: Math.round(estimatedDps(profile)),
    helperShare: log.damage + log.helperDamage ? +(log.helperDamage / (log.damage + log.helperDamage)).toFixed(3) : 0,
    reachedBoss: profile.killsSeason >= season.queenUnlock,
  };
  log.profile = profile;
  return log;
}

/* ------------------------------------------------------------------ probe -- */
if (args.probe) {
  const [tier, huntLevel, power, speed, range] = String(args.probe).split(',').map(Number);
  const season = seasonById(args.season || 'ants');
  const tracks = {};
  for (const key of TRACK_ORDER) tracks[key] = 0;
  Object.assign(tracks, parseTracks(args.tracks || `power=${power},speed=${speed},range=${range}`));
  const profile = { ...emptyProfile(season.id), huntLevel, weaponTier: tier, tracks,
    helpers: [{ tier: Math.max(1, tier - 3), power: Math.max(0, power - 4), speed: Math.max(0, speed - 4), range: Math.max(0, range - 4) },
      { tier: Math.max(1, tier - 4), power: Math.max(0, power - 6), speed: Math.max(0, speed - 6), range: Math.max(0, range - 6) }],
    killsSeason: season.queenUnlock };
  const rows = [];
  for (let i = 0; i < Number(args.runs || 6); i += 1) {
    const result = playRun(profile, 'boss', 700 + i * 13, 0.88);
    rows.push({ outcome: result.outcome, seconds: Math.round(result.time), queenDamage: result.queenDamage,
      queenLeft: result.queenLeft, kills: result.kills, points: result.points });
  }
  console.log(JSON.stringify({ season: season.id, gear: profile, queenHp: queenHp(huntLevel, season), rows }, null, 2));
  process.exit(0);
}

/* ------------------------------------------------------------------ report -- */

const median = list => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const quant = (list, q) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))] : 0;
};
const mean = list => list.reduce((a, b) => a + b, 0) / (list.length || 1);

export function summarize(logs, options = {}) {
  const days = options.days || DAYS;
  const dt = options.dt || DT;
  const elapsed = options.elapsed || 0;
  const cleared = logs.filter(l => l.bossCleared !== null);
  const allPoints = logs.flatMap(l => l.points);
  return {
    season: logs[0]?.season || SEASON,
    campaigns: logs.length, days, playMinutes: Math.round((options.hours || HOURS) * 60 * days), dt,
    wallSeconds: +elapsed.toFixed(1),
    runs: { mean: +mean(logs.map(l => l.runs)).toFixed(1), median: median(logs.map(l => l.runs)),
      min: Math.min(...logs.map(l => l.runs)), max: Math.max(...logs.map(l => l.runs)) },
    seasonClear: {
      rate: +(cleared.length / (logs.length || 1)).toFixed(3),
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
      queenHpMedian: median(logs.flatMap(l => l.bossLog).map(b => b.queenHp)),
    },
    hazard: {
      flightsPerRun: +(mean(logs.map(l => l.flights / Math.max(1, l.runs)))).toFixed(1),
      divesPerRun: +(mean(logs.map(l => l.dives / Math.max(1, l.runs)))).toFixed(1),
      escapesPerRun: +(mean(logs.map(l => l.escapes / Math.max(1, l.runs)))).toFixed(1),
    },
    score: {
      runPointsMedian: median(allPoints),
      runPointsP90: quant(allPoints, 0.9),
      runPointsMax: Math.max(0, ...logs.map(l => l.maxRunPoints)),
      limit: 200000,
    },
    final: {
      killsMedian: median(logs.map(l => l.final.kills)),
      goldEarnedMedian: median(logs.map(l => l.final.goldEarned)),
      goldLeftMedian: median(logs.map(l => l.final.gold)),
      huntLevelMedian: median(logs.map(l => l.final.huntLevel)),
      weaponTierMedian: median(logs.map(l => l.final.weaponTier)),
      weaponTierMean: +mean(logs.map(l => l.final.weaponTier)).toFixed(1),
      powerMedian: median(logs.map(l => l.final.tracks.power)),
      levelsMedian: median(logs.map(l => l.levels || 0)),
      expLeftMedian: median(logs.map(l => l.profile?.exp || 0)),
      critMedian: median(logs.map(l => l.final.tracks.crit)),
      helperShareMean: +mean(logs.map(l => l.final.helperShare)).toFixed(3),
      reachedBoss: logs.filter(l => l.final.reachedBoss).length,
      dpsMedian: median(logs.map(l => l.final.dps)),
    },
    milestones: Object.fromEntries([...new Set(logs.flatMap(l => l.milestones.map(m => m.label)))].map(label => {
      const mins = logs.map(l => l.milestones.find(m => m.label === label)?.minutes).filter(v => v !== undefined);
      return [label, { reached: mins.length, rate: +(mins.length / (logs.length || 1)).toFixed(2), medianMinute: median(mins) }];
    })),
    purchasesPerCampaign: Object.fromEntries(TRACK_ORDER.concat(['hunt', 'weapon', 'helper'])
      .map(k => [k, +mean(logs.map(l => l.purchases[k] || 0)).toFixed(1)])),
    opening: options.opening || openingRuns(),
  };
}

/* Early-game sanity: the opening ten runs for a fresh profile. */
export function openingRuns() {
  const out = [];
  const profile = startProfile('ants');
  const rng = mulberry(424242);
  for (let i = 0; i < 10; i += 1) {
    const result = playRun(profile, 'hunt', 900 + i, 0.9);
    profile.gold += result.gold;
    profile.killsSeason += result.kills;
    out.push({ run: i + 1, seconds: result.limit, kills: result.kills, gold: result.gold, points: result.points,
      goldAfter: profile.gold, weaponTier: profile.weaponTier, huntLevel: profile.huntLevel });
    for (let g = 0; g < 4; g += 1) {
      const choice = bestPurchase(profile, rng);
      if (!choice) break;
      applyPurchase(profile, choice);
    }
  }
  return out;
}

export { estimatedDps, bestPurchase, applyPurchase, startProfile };

/* --------------------------------------------------------------------- cli -- */

const isCli = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isCli && !args.probe) {
  const started = Date.now();
  const logs = [];
  for (let i = 0; i < CAMPAIGNS; i += 1) {
    logs.push(campaign(SEED_BASE + i * 97, { season: SEASON }));
    if ((i + 1) % 10 === 0) {
      process.stderr.write(`  ${i + 1}/${CAMPAIGNS} campaigns · ${((Date.now() - started) / 1000).toFixed(1)}s\n`);
    }
  }
  const summary = summarize(logs, { days: DAYS, dt: DT, hours: HOURS, elapsed: (Date.now() - started) / 1000 });
  const target = args.out || new URL(`./balance-${SEASON}.json`, import.meta.url).pathname;
  const fs = await import('node:fs');
  fs.writeFileSync(target, JSON.stringify({ summary }, null, 1));
  console.log(JSON.stringify(summary, null, 2));
}
