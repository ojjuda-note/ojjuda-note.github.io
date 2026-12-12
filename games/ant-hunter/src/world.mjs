/*
 * 개미 사냥 — run simulation core (no DOM).
 * The browser renderer, the UI and the Node balance simulation all drive the
 * same functions, so tuning measured by sim/balance-sim.mjs is the real game.
 *
 * Seasons differ in three ways: their species and boss table (balance.mjs), the
 * props on the floor, and one hazard each — roaches fly up, centipedes dive
 * into floor cracks, rats shove crates and bolt into holes.
 */
import {
  SPECIES, QUEEN, OBSTACLES, STAGES, QUEEN_UNLOCK, SEASONS, HELPER, TRACKS, ATTACK,
  attackOf, stageIndexFor, concurrentTarget, pickSpecies, queenHp, runSeconds, clamp,
  combatStats, seasonById, obstacleById,
} from './balance.mjs';

export function rngFrom(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
const length = (x, y) => Math.hypot(x, y);

function normalize(x, y) {
  const d = Math.hypot(x, y);
  return d < 1e-4 ? { x: 0, y: -1 } : { x: x / d, y: y / d };
}

const lerp = (a, b, t) => a + (b - a) * t;

export function createWorld({ profile, arena = { width: 390, height: 780 }, seed = 1, mode = 'hunt' }) {
  const season = seasonById(profile?.season || 'ants');
  const boss = season.boss || QUEEN;
  const world = {
    mode, arena, rng: rngFrom(seed), seed, season, seasonIndex: season.index - 1,
    species: season.species?.length ? season.species : SPECIES,
    stages: season.stages?.length ? season.stages : STAGES,
    bossDef: boss,
    hazard: season.hazard || { kind: 'none' },
    profile,
    stats: combatStats(profile),
    time: 0, limit: mode === 'boss' ? (boss.ai?.timeLimit || 100) : runSeconds(profile?.huntLevel || 1),
    ants: [], obstacles: [], clouds: [], cracks: [], events: [], nextId: 1,
    spawnAcc: 0, swarmIn: 14 + Math.random() * 8, obstacleIn: 9, obstacleTelegraphs: [],
    killsRun: 0, goldRun: 0, pointsRun: 0, combo: 0, comboT: 0, comboBest: 0,
    boss: null, queenUnlocked: false, ended: false, outcome: null,
    stageIndex: stageIndexFor(profile?.killsSeason || 0, season.stages?.length ? season.stages : STAGES),
    damage: 0, helperDamage: 0,
    player: null, helpers: [], aim: null,
    swarmFlash: 0, warnings: [],
    crackIn: 3, flyCount: 0, diveCount: 0, escapeCount: 0,
  };
  const gear = {
    tier: profile?.weaponTier || 1,
    tracks: profile?.tracks || { power: 0, speed: 0, range: 0 },
    huntLevel: profile?.huntLevel || 1,
  };
  world.player = {
    kind: 'player',
    attack: attackOf(gear.tier, { powerLev: gear.tracks.power, speedLev: gear.tracks.speed, rangeLev: gear.tracks.range, huntLevel: gear.huntLevel }),
    next: 0.25,
  };
  world.helpers = (profile?.helpers || []).slice(0, 2).map((h, i) => createHelper(world, h, i));
  if (mode === 'boss') {
    const q = spawnQueen(world);
    world.boss = q;
  } else {
    world.queenUnlocked = (profile?.killsSeason || 0) >= season.queenUnlock;
  }
  return world;
}

/*
 * 조수는 바닥을 걸어 다니며 사냥감을 쫓는다. 제자리에 서서 화면 어디든
 * 때리던 예전 방식은 조수가 허공에 대고 휘두르는 것처럼 보였다.
 * 움직임은 여기(world)서 계산하므로 화면 없이 도는 시뮬레이션도 같게 움직이고,
 * art.mjs는 자세와 걸음만 그린다.
 *
 * 밸런스: 공격력·공격 간격·사거리는 그대로 쓰고, 사거리(공격 반경) 안에
 * 들어온 사냥감을 그 자리에서 친다. 이동 시간만큼 초당 피해가 조금 줄지만
 * (걸음이 사냥감보다 빨라 오래 걸리지 않는다) 도구·시즌 성장 곡선은 건드리지 않는다.
 */
const HELPER_AI = Object.freeze({
  speed: 168,            // px/s — most creatures walk at 36~72, so the helper catches up
  accel: 9,              // speed approach per second (smooth start and stop)
  retarget: 0.3,         // s between picking a new prey
  engage: 0.75,          // stop this far inside the attack radius, then swing
  reachPad: 12,
  reach: [26, 72],       // never swing from further than this (keeps the tool next to the helper)
  strike: 0.12,           // s of standing still while the tool comes down
  personal: 36,          // keep the two helpers from overlapping
  patrol: [0.35, 1.25],  // s to wait at a patrol spot
});

function createHelper(world, picked, index) {
  const arena = world.arena;
  return {
    kind: 'helper', index,
    x: arena.width * (index ? 0.86 : 0.14), y: arena.height * 0.94,
    vx: 0, vy: 0, dir: -Math.PI / 2, flip: 1, walk: 0, speedNow: 0,
    attack: helperAttack(picked, index, world.profile),
    next: 0.9 + index * 0.35, aim: null, retarget: 0,
    target: null, patrol: null, patrolWait: 0, strikeT: 0, swings: 0,
  };
}

function helperAttack(helper, index, profile) {
  const syn = 1 / (1 + (profile?.tracks?.synergy || 0) * TRACKS.synergy.step * 0.5);
  return attackOf(helper.tier || 1, {
    powerLev: (helper.power || 0) + (profile?.tracks?.synergy || 0) * 0.6,
    speedLev: (helper.speed || 0) + (profile?.tracks?.synergy || 0) * 0.5,
    rangeLev: helper.range || 0,
    huntLevel: profile?.huntLevel || 1,
    cdFactor: (HELPER.cdFactor[index] || 2) * syn,
  });
}

function pushEvent(world, event) {
  if (world.silent) return;
  if (world.events.length < 500) world.events.push(event);
}

const indexPoints = index => 1 + index * 4;

function spawnAnt(world, spIndex, at) {
  const list = world.species;
  const spec = list[clamp(spIndex, 0, list.length - 1)];
  const arena = world.arena;
  const edge = Math.floor(world.rng() * 4);
  let x = at?.x ?? 0;
  let y = at?.y ?? 0;
  if (!at) {
    if (edge === 0) { x = world.rng() * arena.width; y = -10; }
    else if (edge === 1) { x = arena.width + 10; y = world.rng() * arena.height; }
    else if (edge === 2) { x = world.rng() * arena.width; y = arena.height + 10; }
    else { x = -10; y = world.rng() * arena.height; }
  }
  const lucky = world.stats?.luckyMul || 1;
  const golden = world.rng() < (world.stageIndex >= 2 ? 0.016 : 0.006) * lucky;
  const hp = spec.hp * (golden ? 3 : 1) * (1 + 0.08 * Math.max(0, world.stageIndex - 1));
  const ant = {
    id: world.nextId++, kind: 'ant', sp: spIndex, speciesId: spec.id, rig: spec.rig,
    x, y, hp, maxHp: hp,
    r: spec.size * spec.radius, size: spec.size * (0.9 + world.rng() * 0.2),
    speed: spec.speed * (golden ? 1.3 : 0.85 + world.rng() * 0.3),
    dir: world.rng() * TAU, phase: world.rng() * TAU, gait: 0,
    tx: 20 + world.rng() * (arena.width - 40), ty: 20 + world.rng() * (arena.height - 40),
    pause: world.rng() * 0.5, state: 'walk', hidden: false, hiddenBy: null,
    hurt: 0, flee: 0, dash: 0, age: 0, golden,
    gold: Math.round(spec.gold * (golden ? 12 : 1)),
    points: spec.points || indexPoints(spIndex),
    flip: 0, dieT: 0, born: world.rng() * 0.4, burn: 0, burnT: 0,
    /* hazard state */
    air: false, flyT: 0, flyCd: 0.4 + world.rng() * 1.6,
    diveT: 0, diveCd: 0.5 + world.rng() * 1.5, diveFrom: null,
    escapeT: 0, escapeCd: 0.6 + world.rng() * 1.6, pushing: null, pushCd: 1 + world.rng() * 2.5,
    slowT: 0, slowFactor: 1, rootT: 0, stunT: 0, rushT: 0,
  };
  world.ants.push(ant);
  return ant;
}

function spawnQueen(world) {
  const arena = world.arena;
  const boss = world.bossDef;
  const hp = queenHp(world.profile?.huntLevel || 1, world.season);
  const queen = {
    id: world.nextId++, kind: 'ant', sp: 'queen', boss: true, speciesId: boss.id, rig: boss.rig,
    x: arena.width / 2, y: arena.height * 0.34, hp, maxHp: hp,
    r: boss.size * boss.radius, size: boss.size, speed: boss.speed,
    dir: Math.PI / 2, phase: 0, gait: 0, tx: arena.width / 2, ty: arena.height * 0.4,
    pause: 0, state: 'walk', hidden: false, hurt: 0, flee: 0, dash: 0, age: 0,
    golden: false, gold: boss.gold, points: boss.points || 300, flip: 0, dieT: 0, born: 0, burn: 0, burnT: 0,
    escortIn: 1.2, chargeIn: 5, air: false, flyT: 0, flyCd: 7, diveT: 0, diveCd: 8,
    escapeT: 0, escapeCd: 10, slowT: 0, slowFactor: 1, rootT: 0, stunT: 0, rushT: 0,
  };
  world.ants.push(queen);
  return queen;
}

/* ------------------------------------------------------------ geometry -- */

/* Hidden means "under a piece of furniture". The detect upgrade pulls them out. */
function antTargetable(world, ant) {
  if (ant.state === 'dying' || ant.state === 'dead') return false;
  if (ant.state === 'burrowed' || ant.state === 'diving') return false;
  if (ant.hidden && (world.stats?.detect || 0) < 0.2) return false;
  return true;
}

/* Ground tools cannot reach a creature in the air unless it is a spray, beam,
   or the anti-air upgrade has opened a partial hit. */
function antHittable(world, ant, atk) {
  if (!antTargetable(world, ant)) return false;
  if (!ant.air) return true;
  return !!(atk.antiAir || world.stats?.airClip || atk.mode === 'pulse');
}

function nearestAnts(world, x, y, count, radius, atk = {}) {
  const boss = world.ants.find(a => a.boss && antHittable(world, a, atk));
  const rest = nearestAntsRaw(world, x, y, count, radius, atk).filter(a => a !== boss);
  if (boss && Math.hypot(boss.x - x, boss.y - y) <= boss.r + radius * 0.5) return [boss, ...rest].slice(0, count);
  return rest;
}

function nearestAntsRaw(world, x, y, count, radius, atk = {}) {
  const out = [];
  for (const ant of world.ants) {
    if (!antHittable(world, ant, atk)) continue;
    const d = Math.hypot(ant.x - x, ant.y - y) - ant.r;
    if (d <= radius) out.push({ ant, d });
  }
  out.sort((a, b) => a.d - b.d);
  return out.slice(0, count).map(o => o.ant);
}

function antsInCircle(world, x, y, radius, atk = {}) {
  const out = [];
  for (const ant of world.ants) {
    if (!antHittable(world, ant, atk)) continue;
    if (Math.hypot(ant.x - x, ant.y - y) - ant.r * 0.5 <= radius) out.push(ant);
  }
  return out;
}

function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return Math.abs(d);
}

function antsInWedge(world, x, y, dir, radius, arc, atk = {}) {
  const base = Math.atan2(dir.y, dir.x);
  return antsInCircle(world, x, y, radius, atk).filter(ant =>
    angleDelta(Math.atan2(ant.y - y, ant.x - x), base) <= arc / 2);
}

function antsInLine(world, x, y, dir, lengthPx, halfWidth, atk = {}) {
  const out = [];
  for (const ant of world.ants) {
    if (!antHittable(world, ant, atk)) continue;
    const dx = ant.x - x, dy = ant.y - y;
    const along = dx * dir.x + dy * dir.y;
    if (along < -ant.r || along > lengthPx) continue;
    const across = Math.abs(dx * dir.y - dy * dir.x);
    if (across - ant.r * 0.5 <= halfWidth) out.push(ant);
  }
  return out;
}

function directionToNearest(world, x, y, atk = {}, fallback = { x: 0, y: -1 }) {
  const list = nearestAnts(world, x, y, 1, 1e6, atk);
  if (!list.length) return fallback;
  return normalize(list[0].x - x, list[0].y - y);
}

function obstaclesInCircle(world, x, y, radius) {
  return world.obstacles.filter(o => !o.dead && Math.hypot(o.x - x, o.y - y) - o.def.size * 0.3 <= radius);
}

/* --------------------------------------------------------------- damage -- */

/* Damage a single tool hit does to one creature, after upgrades and hazard. */
function damageTo(world, ant, base, atk) {
  let damage = base;
  const stats = world.stats || {};
  if (ant.air && !atk.antiAir) damage *= stats.airClip ? 0.3 : 0;
  if (ant.air && atk.antiAir) damage *= stats.airMul || 1;
  if (ant.hidden) damage *= 0.35 + 0.65 * (stats.detect || 0);
  if (ant.state === 'diving') damage *= 0.5;
  if (atk.mode === 'mist' || atk.mode === 'trap') damage *= 0.35;
  return damage;
}

function rollCrit(world, damage) {
  const stats = world.stats || {};
  if ((stats.critChance || 0) > 0 && world.rng() < stats.critChance) return { damage: damage * stats.critMul, crit: true };
  return { damage, crit: false };
}

function hurtAnt(world, ant, base, attacker, atk = {}, fx = null) {
  if (ant.state === 'dying' || ant.state === 'dead') return;
  let damage = damageTo(world, ant, base, atk);
  if (damage <= 0) return;
  const hit = rollCrit(world, damage);
  damage = hit.damage;
  ant.hp -= damage;
  ant.hurt = 0.22;
  if (ant.boss) world.queenDamage = (world.queenDamage || 0) + Math.min(damage, ant.hp + damage);
  if (attacker === 'helper') world.helperDamage += Math.min(damage, Math.max(0, ant.hp + damage));
  else world.damage += Math.min(damage, Math.max(0, ant.hp + damage));
  if (fx) pushEvent(world, { t: 'hit', x: ant.x, y: ant.y, kind: ant.speciesId, huge: !!ant.boss, crit: hit.crit, ...fx });
  maybeDodge(world, ant, atk);
  reactToHit(world, ant);
  if (ant.hp <= 0) killAnt(world, ant, attacker);
}

function killAnt(world, ant, attacker) {
  if (ant.state === 'dying' || ant.state === 'dead') return;
  ant.hp = 0;
  ant.state = 'dying';
  ant.dieT = 0;
  ant.flip = world.rng() < 0.5 ? 1 : -1;
  ant.air = false;
  world.killsRun += 1;
  if (ant.boss) {
    world.pointsRun += ant.points || 300;
    world.boss = null;
    world.outcome = 'clear';
    world.ended = true;
    pushEvent(world, { t: 'boss-down', x: ant.x, y: ant.y, points: ant.points || 300 });
    return;
  }
  const stats = world.stats || {};
  world.combo += 1;
  world.comboT = 1.4;
  world.comboBest = Math.max(world.comboBest, world.combo);
  const comboCap = 0.6 * (stats.comboMul || 1);
  const comboBonus = 1 + Math.min(comboCap, world.combo * 0.01 * (stats.comboMul || 1));
  const gold = Math.round(ant.gold * comboBonus * (stats.goldMul || 1));
  const points = Math.round((ant.points || 1) * (ant.golden ? 3 : 1));
  world.goldRun += gold;
  world.pointsRun += points;
  pushEvent(world, { t: 'kill', x: ant.x, y: ant.y, sp: ant.sp, kind: ant.speciesId, golden: ant.golden, gold, points, combo: world.combo, air: ant.air });
}

/*
 * A hit can be the trigger for the season's hazard: a roach takes off, a
 * centipede drops into the nearest crack, a rat bolts for a hole. That makes the
 * hazard feel like a reaction to the player, not a random timer.
 */
function reactToHit(world, ant) {
  const hz = world.hazard;
  if (ant.boss || ant.state !== 'walk') return;
  if (hz.kind === 'fly') {
    if (ant.air || ant.speciesId === 'roach1') return;
    if (ant.flyCd > 0 || world.rng() > 0.22) return;
    ant.air = true;
    ant.flyT = lerp(hz.flyTime?.[0] ?? 0.9, hz.flyTime?.[1] ?? 1.7, world.rng());
    ant.flyCd = 4 + world.rng() * 6;
    world.flyCount += 1;
    pushEvent(world, { t: 'takeoff', x: ant.x, y: ant.y, kind: ant.speciesId });
    return;
  }
  if (hz.kind === 'crack') {
    if (ant.diveCd > 0 || world.rng() > 0.24) return;
    const crack = crackNear(world, ant, 70);
    if (!crack) return;
    ant.state = 'diving';
    ant.diveFrom = crack;
    ant.diveCd = 4 + world.rng() * 4;
    ant.diveT = lerp(hz.diveTime?.[0] ?? 1.1, hz.diveTime?.[1] ?? 1.9, world.rng()) / (world.stats?.crackMul || 1);
    ant.hidden = false;
    world.diveCount += 1;
    pushEvent(world, { t: 'dive', x: ant.x, y: ant.y, kind: ant.speciesId });
    return;
  }
  if (hz.kind === 'push') {
    if (ant.escapeCd > 0 || ant.hp / ant.maxHp > 0.9 || world.rng() > 0.2) return;
    const hole = nearestHole(world, ant.x, ant.y);
    if (!hole) return;
    ant.state = 'burrowed';
    ant.escapeT = lerp(hz.escapeTime?.[0] ?? 1.4, hz.escapeTime?.[1] ?? 2.4, world.rng()) * (world.stats?.pursuitMul || 1);
    ant.x = hole.x;
    ant.y = hole.y;
    ant.escapeCd = 4 + world.rng() * 4;
    world.escapeCount += 1;
    pushEvent(world, { t: 'burrow', x: hole.x, y: hole.y, kind: ant.speciesId, warn: true });
  }
}

/* Centipedes slip a heavy strike now and then and dart to the side. */
function maybeDodge(world, ant, atk) {
  const hz = world.hazard;
  if (hz.kind !== 'crack' || ant.boss || ant.state !== 'walk') return;
  if (atk.mode === 'pulse' || atk.antiAir) return;
  if (world.rng() > (hz.dashChance || 0)) return;
  const a = world.rng() * TAU;
  const d = 14 + world.rng() * 22;
  ant.x = clamp(ant.x + Math.cos(a) * d, 10, world.arena.width - 10);
  ant.y = clamp(ant.y + Math.sin(a) * d, 10, world.arena.height - 10);
  ant.rushT = 0.35;
  pushEvent(world, { t: 'dodge', x: ant.x, y: ant.y });
}

function fireAttack(world, attacker, aim) {
  const atk = attacker.attack;
  const dir = directionToNearest(world, aim.x, aim.y, atk);
  const events = { attacker: attacker.kind, tier: atk.tier, x: aim.x, y: aim.y, dir };
  let hits = [];
  if (atk.mode === 'single') hits = nearestAnts(world, aim.x, aim.y, 1, atk.radius, atk);
  else if (atk.mode === 'multi') hits = nearestAnts(world, aim.x, aim.y, atk.picks, atk.radius, atk);
  else if (atk.mode === 'wedge') hits = antsInWedge(world, aim.x, aim.y, dir, atk.radius, atk.arc, atk);
  else if (atk.mode === 'circle') hits = antsInCircle(world, aim.x, aim.y, atk.radius, atk);
  else if (atk.mode === 'pulse') {
    hits = antsInCircle(world, aim.x, aim.y, atk.radius, atk);
    for (const ant of hits) revealAnt(world, ant, atk.reveal || 2);
    pushEvent(world, { t: 'attack', mode: 'pulse', radius: atk.radius, ...events });
  } else if (atk.mode === 'chain') {
    const first = nearestAnts(world, aim.x, aim.y, 1, atk.radius, atk);
    hits = [...first];
    let from = first[0];
    for (let i = 0; i < (atk.chainCount || 2) && from; i += 1) {
      const next = nearestAnts(world, from.x, from.y, 1, atk.chainRange, atk).find(a => !hits.includes(a));
      if (!next) break;
      hits.push(next);
      from = next;
    }
    pushEvent(world, { t: 'chain', points: hits.map(a => ({ x: a.x, y: a.y })), x: aim.x, y: aim.y, ...events });
  } else if (atk.mode === 'drone') {
    hits = nearestAnts(world, aim.x, aim.y, atk.picks || 1, atk.radius, atk);
    pushEvent(world, { t: 'drone', points: hits.map(a => ({ x: a.x, y: a.y })), x: aim.x, y: aim.y, ...events });
  } else if (atk.mode === 'hook') {
    hits = nearestAnts(world, aim.x, aim.y, 1, atk.radius, atk);
    for (const ant of hits) {
      const d = normalize(aim.x - ant.x, aim.y - ant.y);
      ant.x = clamp(ant.x + d.x * (atk.pullBack || 60), 12, world.arena.width - 12);
      ant.y = clamp(ant.y + d.y * (atk.pullBack || 60), 12, world.arena.height - 12);
      if (ant.state === 'burrowed' || ant.state === 'diving' || ant.air) {
        ant.state = 'walk';
        ant.air = false;
        ant.escapeT = 0;
        ant.diveT = 0;
      }
      ant.tx = ant.x; ant.ty = ant.y;
      pushEvent(world, { t: 'hook', x: ant.x, y: ant.y, ...events });
    }
  } else if (atk.mode === 'mist' || atk.mode === 'trap') {
    world.clouds.push({
      x: aim.x, y: aim.y, r: atk.radius, life: atk.cloudLife, max: atk.cloudLife,
      dps: atk.damage, tick: 0, tier: atk.tier, kind: atk.mode === 'trap' ? 'trap' : 'mist',
      slow: atk.slow || 1, rootT: atk.rootT || 0,
    });
    if (world.clouds.length > 8) world.clouds.shift();
    pushEvent(world, { t: 'attack', mode: atk.mode, ...events });
    return;
  } else if (atk.mode === 'beam') {
    if (atk.beam === 'cone') hits = antsInWedge(world, aim.x, aim.y, dir, atk.radius, atk.arc, atk);
    else if (atk.beam === 'line') hits = antsInLine(world, aim.x, aim.y, dir, atk.radius, atk.halfWidth, atk);
    else if (atk.beam === 'suction') {
      hits = antsInCircle(world, aim.x, aim.y, atk.radius, atk);
      for (const ant of hits) {
        const pull = atk.pull * (1 - Math.hypot(ant.x - aim.x, ant.y - aim.y) / (atk.radius * 1.6));
        const d = normalize(aim.x - ant.x, aim.y - ant.y);
        ant.x += d.x * pull * 0.06;
        ant.y += d.y * pull * 0.06;
      }
    }
  }
  for (const ant of hits) {
    let damage = atk.damage;
    if (atk.execute && ant.hp / ant.maxHp <= atk.execute) damage = ant.hp + 1;
    hurtAnt(world, ant, damage, attacker.kind, atk, { tier: atk.tier, mode: atk.mode });
    if (atk.burn) { ant.burn = Math.max(ant.burn, atk.burn); ant.burnT = Math.max(ant.burnT, 2); }
    if (atk.freeze) { ant.slowT = Math.max(ant.slowT, atk.freeze); ant.slowFactor = Math.min(ant.slowFactor, 0.35); if (ant.air) landAnt(world, ant, true); }
    if (atk.slow && atk.mode !== 'mist' && atk.mode !== 'trap') { ant.slowT = Math.max(ant.slowT, 1.6); ant.slowFactor = Math.min(ant.slowFactor, atk.slow); }
    if (atk.stun) ant.stunT = Math.max(ant.stunT, atk.stun);
    if (atk.knock) {
      const d = normalize(ant.x - aim.x, ant.y - aim.y);
      ant.x += d.x * atk.knock * 0.35;
      ant.y += d.y * atk.knock * 0.35;
      ant.tx = clamp(ant.x + d.x * 60, 12, world.arena.width - 12);
      ant.ty = clamp(ant.y + d.y * 60, 12, world.arena.height - 12);
    }
  }
  /* 연쇄 타격: a share of hits jumps once more to a neighbour. */
  const stats = world.stats || {};
  if ((stats.chainChance || 0) > 0 && hits.length && atk.mode !== 'beam') {
    for (const ant of [...hits].slice(0, 3)) {
      if (world.rng() > stats.chainChance) continue;
      const extra = nearestAnts(world, ant.x, ant.y, 1, 70, atk).find(a => !hits.includes(a));
      if (!extra) continue;
      hurtAnt(world, extra, atk.damage * 0.45, attacker.kind, atk, { tier: atk.tier, mode: 'chain' });
      pushEvent(world, { t: 'spark', x: extra.x, y: extra.y, tx: ant.x, ty: ant.y });
    }
  }
  // Tools also break the props that sit under the aim.
  const obstaclePower = (atk.obstaclePower || 1) * (stats.breakMul || 1) * (stats.smashMul || 1);
  const broken = [];
  for (const ob of obstaclesInCircle(world, aim.x, aim.y, atk.radius * 0.85)) {
    if (!ob.def.hp) continue;
    ob.hp -= atk.damage * 0.8 * obstaclePower;
    ob.hurt = 0.2;
    if (ob.hp <= 0) { ob.dead = true; broken.push(ob); }
  }
  for (const ob of broken) pushEvent(world, { t: 'obstacle-break', x: ob.x, y: ob.y, id: ob.def.id, pushable: !!ob.pushable });
  pushEvent(world, { t: 'attack', mode: atk.mode, beat: atk.mode === 'beam', hits: hits.length, ...events });
}

function revealAnt(world, ant, seconds) {
  ant.hidden = false;
  ant.hiddenBy = null;
  ant.revealedT = Math.max(ant.revealedT || 0, seconds);
  if (ant.state === 'diving') {
    ant.state = 'walk';
    ant.diveT = 0;
    ant.diveCd = 3 + world.rng() * 4;
  }
}

/* ------------------------------------------------------------ hazards -- */

function landAnt(world, ant, forced) {
  if (!ant.air) return;
  ant.air = false;
  ant.flyT = 0;
  ant.flyCd = 5 + world.rng() * 9;
  ant.stunT = Math.max(ant.stunT, forced ? 0.5 : 0.12);
  pushEvent(world, { t: 'land', x: ant.x, y: ant.y, kind: ant.speciesId, forced: !!forced });
}

function spawnCrack(world) {
  const arena = world.arena;
  const cx = 40 + world.rng() * (arena.width - 80);
  const cy = 60 + world.rng() * (arena.height - 140);
  const angle = world.rng() * Math.PI;
  const len = 90 + world.rng() * 120;
  world.cracks.push({
    id: world.nextId++, x: cx, y: cy, angle, len, warn: 1.4, born: 0,
    life: (world.hazard.crackLife || 13), dead: false,
    points: crackPoints(cx, cy, angle, len, world.rng),
  });
  pushEvent(world, { t: 'crack-open', x: cx, y: cy });
}

function crackPoints(x, y, angle, len, rng) {
  const points = [];
  const steps = 7;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps - 0.5;
    const wobble = (rng() - 0.5) * 16;
    points.push({
      x: x + Math.cos(angle) * len * t + Math.cos(angle + Math.PI / 2) * wobble,
      y: y + Math.sin(angle) * len * t + Math.sin(angle + Math.PI / 2) * wobble,
    });
  }
  return points;
}

function crackNear(world, ant, maxDist = 42) {
  for (const crack of world.cracks) {
    if (crack.dead || crack.born < crack.warn) continue;
    for (const p of crack.points) if (Math.hypot(p.x - ant.x, p.y - ant.y) < maxDist) return crack;
  }
  return null;
}

function nearestHole(world, x, y) {
  let best = null, bestD = 1e9;
  for (const ob of world.obstacles) {
    if (ob.dead || ob.def.id !== 'hole') continue;
    const d = Math.hypot(ob.x - x, ob.y - y);
    if (d < bestD) { bestD = d; best = ob; }
  }
  return best;
}

function nearestCrate(world, x, y, maxDist = 150) {
  let best = null, bestD = maxDist;
  for (const ob of world.obstacles) {
    if (ob.dead || !ob.pushable) continue;
    const d = Math.hypot(ob.x - x, ob.y - y);
    if (d < bestD) { bestD = d; best = ob; }
  }
  return best;
}

/* Season 2 — roaches suddenly take off and skim over the floor. */
function updateFlight(world, ant, dt) {
  if (ant.boss) return;
  const hz = world.hazard;
  if (hz.kind !== 'fly' || ant.speciesId === 'roach1') return;
  if (ant.air) {
    ant.flyT -= dt;
    if (ant.flyT <= 0) landAnt(world, ant, false);
    return;
  }
  ant.flyCd -= dt;
  if (ant.flyCd <= 0) {
    ant.flyCd = 5 + world.rng() * 10;
    if (ant.state === 'walk' && world.rng() < (hz.flyChance || 0.5)) {
      ant.air = true;
      ant.flyT = lerp(hz.flyTime?.[0] ?? 0.9, hz.flyTime?.[1] ?? 1.7, world.rng());
      world.flyCount += 1;
      pushEvent(world, { t: 'takeoff', x: ant.x, y: ant.y, kind: ant.speciesId });
    }
  }
}

/* Season 3 — a centipede slips into a floor crack and comes up somewhere else. */
function updateCrackHazard(world, ant, dt) {
  const hz = world.hazard;
  if (hz.kind !== 'crack') return;
  if (ant.state === 'diving') {
    ant.diveT -= dt;
    if (ant.diveT <= 0) {
      const crack = ant.diveFrom;
      ant.state = 'walk';
      if (crack && !crack.dead) {
        const p = crack.points[Math.floor(world.rng() * crack.points.length)];
        ant.x = clamp(p.x + (world.rng() - 0.5) * 20, 10, world.arena.width - 10);
        ant.y = clamp(p.y + (world.rng() - 0.5) * 20, 10, world.arena.height - 10);
      }
      ant.diveCd = 3 + world.rng() * 5;
      pushEvent(world, { t: 'surface', x: ant.x, y: ant.y, kind: ant.speciesId });
    }
    return;
  }
  if (ant.boss) return;
  ant.diveCd -= dt;
  if (ant.diveCd > 0) return;
  ant.diveCd = 2.5 + world.rng() * 5;
  const crack = crackNear(world, ant, 46);
  if (!crack) return;
  if (world.rng() > (hz.diveChance || 0.45)) return;
  ant.state = 'diving';
  ant.diveFrom = crack;
  ant.diveT = lerp(hz.diveTime?.[0] ?? 1.1, hz.diveTime?.[1] ?? 1.9, world.rng()) / (world.stats?.crackMul || 1);
  ant.hidden = false;
  world.diveCount += 1;
  pushEvent(world, { t: 'dive', x: ant.x, y: ant.y, kind: ant.speciesId });
}

/* Season 4 — rats shove crates around as cover, then bolt into a hole. */
function updatePushHazard(world, ant, dt) {
  const hz = world.hazard;
  if (hz.kind !== 'push' || ant.boss) return;
  if (ant.state === 'burrowed') {
    ant.escapeT -= dt;
    if (ant.escapeT <= 0) {
      ant.state = 'walk';
      ant.escapeCd = 5 + world.rng() * 6;
      ant.hurt = 0.2;
      pushEvent(world, { t: 'surface', x: ant.x, y: ant.y, kind: ant.speciesId });
    }
    return;
  }
  ant.escapeCd -= dt;
  ant.pushCd -= dt;
  if (ant.pushCd <= 0) {
    ant.pushCd = lerp(hz.pushEvery?.[0] ?? 3.5, hz.pushEvery?.[1] ?? 6.5, world.rng());
    const crate = nearestCrate(world, ant.x, ant.y, 140);
    if (crate && world.rng() < 0.7) {
      const away = normalize(crate.x - ant.x, crate.y - ant.y);
      crate.pushVx = away.x * (hz.pushSpeed || 46);
      crate.pushVy = away.y * (hz.pushSpeed || 46) / (world.stats?.smashMul || 1);
      crate.pushed = 0.6;
      ant.pushing = crate.id;
      pushEvent(world, { t: 'crate-push', x: crate.x, y: crate.y, ax: ant.x, ay: ant.y });
    }
  }
  if (ant.escapeCd <= 0 && ant.hp / ant.maxHp < 0.5 && world.rng() < (hz.escapeChance || 0.4)) {
    const hole = nearestHole(world, ant.x, ant.y);
    if (hole) {
      ant.state = 'burrowed';
      ant.escapeT = lerp(hz.escapeTime?.[0] ?? 1.4, hz.escapeTime?.[1] ?? 2.4, world.rng()) * (world.stats?.pursuitMul || 1);
      ant.x = hole.x;
      ant.y = hole.y;
      ant.air = false;
      world.escapeCount += 1;
      ant.escapeCd = 6;
      pushEvent(world, { t: 'burrow', x: hole.x, y: hole.y, kind: ant.speciesId, warn: true });
    }
  }
}

/* -------------------------------------------------------------- ants AI -- */

function pickWander(world, ant) {
  const arena = world.arena;
  const lures = world.obstacles.filter(o => !o.dead && o.def.lure);
  if (lures.length && world.rng() < 0.35) {
    const lure = lures[Math.floor(world.rng() * lures.length)];
    const a = world.rng() * TAU, d = world.rng() * lure.def.lure * 0.5;
    ant.tx = clamp(lure.x + Math.cos(a) * d, 12, arena.width - 12);
    ant.ty = clamp(lure.y + Math.sin(a) * d, 12, arena.height - 12);
    return;
  }
  ant.tx = 14 + world.rng() * (arena.width - 28);
  ant.ty = 14 + world.rng() * (arena.height - 28);
}

function stepAnt(world, ant, dt) {
  ant.age += dt;
  ant.hurt = Math.max(0, ant.hurt - dt);
  ant.revealedT = Math.max(0, (ant.revealedT || 0) - dt);
  ant.slowT = Math.max(0, ant.slowT - dt);
  if (ant.slowT <= 0) ant.slowFactor = 1;
  ant.stunT = Math.max(0, ant.stunT - dt);
  ant.rushT = Math.max(0, ant.rushT - dt);

  if (ant.state === 'dying') {
    ant.dieT += dt;
    if (ant.dieT > 0.85) ant.state = 'dead';
    return;
  }
  if (ant.state === 'dead' || ant.state === 'gone') return;
  if (ant.state === 'burrowed' || ant.state === 'diving') {
    updatePushHazard(world, ant, dt);
    updateCrackHazard(world, ant, dt);
    return;
  }
  if (ant.burnT > 0) {
    ant.burnT -= dt;
    ant.hp -= ant.burn * dt * 3;
    if (ant.hp <= 0) { killAnt(world, ant, 'player'); return; }
  }
  if (ant.hidden && (world.stats?.detect || 0) >= 0.2 && world.rng() < dt * (world.stats.detect || 0)) {
    // 은신 탐지: a seasoned hunter keeps the outline of a hidden creature in view.
    ant.revealedT = Math.max(ant.revealedT, 0.3);
  }
  if (ant.hp > 0 && ant.hp / ant.maxHp < 0.45 && ant.flee <= 0 && world.rng() < dt * 1.6) {
    const homes = world.obstacles.filter(o => !o.dead && o.def.hide);
    if (homes.length) {
      const home = homes[Math.floor(world.rng() * homes.length)];
      ant.tx = home.x; ant.ty = home.y; ant.flee = 2.2;
    }
  }
  ant.flee = Math.max(0, ant.flee - dt);
  updateFlight(world, ant, dt);
  updateCrackHazard(world, ant, dt);
  updatePushHazard(world, ant, dt);
  if (ant.state === 'burrowed' || ant.state === 'diving') return;
  if (ant.boss) stepQueen(world, ant, dt);

  ant.pause = Math.max(0, ant.pause - dt);
  ant.rootT = Math.max(0, ant.rootT - dt);
  const dx = ant.tx - ant.x, dy = ant.ty - ant.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 6 || ant.pause > 0 || ant.stunT > 0 || ant.rootT > 0) {
    if (ant.pause <= 0 && ant.stunT <= 0 && ant.rootT <= 0) {
      pickWander(world, ant);
      ant.pause = ant.boss ? 0.2 : 0.15 + world.rng() * 0.8;
    }
  } else {
    const dir = normalize(dx, dy);
    let speed = ant.speed * (ant.hidden ? 0.55 : 1) * (ant.flee > 0 ? 1.25 : 1) * ant.slowFactor;
    if (ant.air) speed *= world.hazard.flySpeed || 1.8;
    if (ant.dash > 0) { speed *= 1.9; ant.dash -= dt; }
    if (ant.rushT > 0) speed *= 1.6;
    ant.x += dir.x * speed * dt;
    ant.y += dir.y * speed * dt;
    ant.dir = Math.atan2(dir.y, dir.x);
    ant.gait += dt * (6 + speed * 0.11);
    if (!ant.boss && !ant.air && world.rng() < dt * 0.35) ant.dash = 0.45;
  }
  if (!ant.air) {
    for (const ob of world.obstacles) {
      if (ob.dead) continue;
      const ddx = ant.x - ob.x, ddy = ant.y - ob.y;
      const d = Math.hypot(ddx, ddy);
      const min = ob.def.size * 0.34 + ant.r;
      if (d < min && d > 0.01) {
        const push = (min - d) / d;
        ant.x += ddx * push * 0.6;
        ant.y += ddy * push * 0.6;
      }
    }
  }
  const r = ant.r * 0.5;
  ant.x = clamp(ant.x, r, world.arena.width - r);
  ant.y = clamp(ant.y, r, world.arena.height - r);
  // Long-staying creatures give up and walk off the board instead of clogging it.
  if (!ant.boss && ant.age > 30) ant.state = 'leave';
  if (ant.state === 'leave') {
    const target = normalize(world.arena.width / 2 - ant.x, world.arena.height / 2 - ant.y);
    ant.x -= target.x * ant.speed * dt * 1.4;
    ant.y -= target.y * ant.speed * dt * 1.4;
    if (ant.x < -30 || ant.y < -30 || ant.x > world.arena.width + 30 || ant.y > world.arena.height + 30) ant.state = 'dead';
  }
  ant.hidden = false;
  ant.hiddenBy = null;
  for (const ob of world.obstacles) {
    if (ob.dead || !ob.def.hide) continue;
    if (Math.hypot(ant.x - ob.x, ant.y - ob.y) < ob.def.hideRadius) { ant.hidden = true; ant.hiddenBy = ob.id; break; }
  }
}

function stepQueen(world, queen, dt) {
  const ai = world.bossDef?.ai || { escortEvery: 2.3, escortCap: 14, chargeEvery: 6 };
  queen.escortIn -= dt;
  if (queen.escortIn <= 0) {
    const escorts = world.ants.filter(a => !a.boss && a.state !== 'dying' && a.state !== 'dead').length;
    if (escorts < ai.escortCap) {
      const sp = Math.min(world.species.length - 1, 1 + world.stageIndex);
      for (let i = 0; i < 2; i += 1) spawnAnt(world, Math.min(world.species.length - 1, sp), { x: queen.x + (world.rng() - 0.5) * 120, y: queen.y + 60 });
      pushEvent(world, { t: 'escort', x: queen.x, y: queen.y });
    }
    queen.escortIn = ai.escortEvery;
  }
  queen.chargeIn -= dt;
  if (queen.chargeIn <= 0) {
    queen.chargeIn = (ai.chargeEvery || 6) + world.rng() * 3;
    pushEvent(world, { t: 'queen-charge', x: queen.x, y: queen.y });
  }
  /* The boss uses its season hazard too, at a slower rhythm. */
  if (world.hazard.kind === 'fly' && !queen.air) {
    queen.flyCd -= dt;
    if (queen.flyCd <= 0) {
      queen.flyCd = 8 + world.rng() * 5;
      queen.air = true;
      queen.flyT = 1.6 + world.rng();
      pushEvent(world, { t: 'takeoff', x: queen.x, y: queen.y, kind: queen.speciesId, boss: true });
    }
  } else if (queen.air) {
    queen.flyT -= dt;
    if (queen.flyT <= 0) landAnt(world, queen, false);
  }
  if (world.hazard.kind === 'crack') {
    queen.diveCd -= dt;
    if (queen.diveCd <= 0) {
      const crack = crackNear(world, queen, 120);
      if (crack) {
        queen.diveCd = 9 + world.rng() * 5;
        queen.state = 'diving';
        queen.diveFrom = crack;
        queen.diveT = 1.4;
        pushEvent(world, { t: 'dive', x: queen.x, y: queen.y, kind: queen.speciesId, boss: true });
      } else queen.diveCd = 2;
    }
  }
  if (world.hazard.kind === 'push') {
    queen.pushCd -= dt;
    if (queen.pushCd <= 0) {
      queen.pushCd = 5 + world.rng() * 4;
      const crate = nearestCrate(world, queen.x, queen.y, 200);
      if (crate) {
        const away = normalize(crate.x - queen.x, crate.y - queen.y);
        crate.pushVx = away.x * 60;
        crate.pushVy = away.y * 60 / (world.stats?.smashMul || 1);
        crate.pushed = 0.7;
        pushEvent(world, { t: 'crate-push', x: crate.x, y: crate.y, ax: queen.x, ay: queen.y });
      }
    }
  }
}

/* ------------------------------------------------------------ obstacles -- */

function seasonObstaclePool(world) {
  const entries = world.season.obstacles || [];
  if (!entries.length) return OBSTACLES;
  const pool = [];
  for (const entry of entries) {
    const def = obstacleById(entry.id);
    if (!def) continue;
    const hid = world.stats?.detect || 0;
    const weightScale = entry.id === 'counter' || entry.id === 'crate' ? Math.max(0.25, 1 - hid * 0.5) : 1;
    pool.push({ def, weight: (entry.weight ?? def.weight) * weightScale });
  }
  return pool;
}

function spawnObstacle(world) {
  const arena = world.arena;
  const pool = seasonObstaclePool(world).filter(o => o.def.id !== 'hole' || world.time > 12);
  if (!pool.length) return;
  let total = 0;
  for (const o of pool) total += o.weight;
  let roll = world.rng() * total;
  let entry = pool[0];
  for (const o of pool) { roll -= o.weight; if (roll <= 0) { entry = o; break; } }
  const def = entry.def;
  const margin = def.size * 0.7;
  let x = 0, y = 0, ok = false;
  for (let i = 0; i < 12 && !ok; i += 1) {
    x = margin + world.rng() * (arena.width - margin * 2);
    y = margin + world.rng() * (arena.height * 0.8 - margin);
    ok = world.obstacles.every(o => Math.hypot(o.x - x, o.y - y) > def.size * 0.9);
  }
  if (!ok) return;
  world.obstacles.push({
    id: world.nextId++, def, x, y, hp: def.hp, maxHp: def.hp, hurt: 0, born: 0, warn: 1.15,
    spawnAcc: 0, dead: false,
    pushVx: 0, pushVy: 0, pushed: 0,
    pushable: world.hazard.kind === 'push' && def.id === 'crate',
  });
  pushEvent(world, { t: 'obstacle-warn', x, y, id: def.id });
}

function stepObstacles(world, dt) {
  world.obstacleIn -= dt;
  if (world.obstacleIn <= 0) {
    const live = world.obstacles.filter(o => !o.dead).length;
    if (live < 4) spawnObstacle(world);
    world.obstacleIn = 7 + world.rng() * 7;
  }
  for (const ob of world.obstacles) {
    ob.born += dt;
    ob.hurt = Math.max(0, ob.hurt - dt);
    ob.pushed = Math.max(0, (ob.pushed || 0) - dt);
    if (ob.pushVx || ob.pushVy) {
      ob.x = clamp(ob.x + ob.pushVx * dt, ob.def.size * 0.4, world.arena.width - ob.def.size * 0.4);
      ob.y = clamp(ob.y + ob.pushVy * dt, ob.def.size * 0.4, world.arena.height - ob.def.size * 0.4);
      const drag = 1 - Math.min(1, dt * 5);
      ob.pushVx *= drag;
      ob.pushVy *= drag;
      if (Math.abs(ob.pushVx) < 1) ob.pushVx = 0;
      if (Math.abs(ob.pushVy) < 1) ob.pushVy = 0;
      if (world.stats?.smashMul > 1.4 && ob.maxHp) {
        ob.hp -= dt * 3 * (world.stats.smashMul - 1);
        if (ob.hp <= 0) {
          ob.dead = true;
          pushEvent(world, { t: 'obstacle-break', x: ob.x, y: ob.y, id: ob.def.id, pushable: true });
        }
      }
    }
    if (ob.def.spawner && ob.born > ob.warn && ob.born - ob.warn > 2.4 && !ob.dead) {
      ob.spawnAcc += dt;
      if (ob.spawnAcc > 1.05) {
        ob.spawnAcc = 0;
        const count = world.ants.filter(a => a.state !== 'dead' && a.state !== 'dying').length;
        if (count < concurrentTarget(world.profile?.huntLevel || 1, world.stageIndex, world.season)) {
          spawnAnt(world, pickSpecies(world.stages[world.stageIndex].weights, world.rng()), { x: ob.x, y: ob.y });
          pushEvent(world, { t: 'hole-spawn', x: ob.x, y: ob.y });
        }
      }
    }
  }
  if (world.obstacles.length > 12) world.obstacles = world.obstacles.filter(o => !o.dead).slice(-10);
}

function stepCracks(world, dt) {
  if (world.hazard.kind !== 'crack') return;
  world.crackIn -= dt;
  if (world.crackIn <= 0) {
    const range = world.hazard.crackEvery || [5, 9];
    world.crackIn = lerp(range[0], range[1], world.rng()) * (world.stats?.crackMul || 1);
    const open = world.cracks.filter(c => !c.dead).length;
    if (open < 3) {
      spawnCrack(world);
      if (open === 0) spawnCrack(world);
    }
  }
  for (const crack of world.cracks) {
    crack.born += dt;
    crack.life -= dt;
    if (crack.life <= 0) crack.dead = true;
  }
  if (world.cracks.length > 8) world.cracks = world.cracks.filter(c => !c.dead);
}

/* --------------------------------------------------------------- helpers -- */

/*
 * Which creature a helper goes after: the one whose neighbours fill its tool's
 * reach most, with distance and the boss weighing in. It leans away from the
 * player's aim point and the other helper's prey, but only a little — a helper
 * that refuses to join the fight looks broken. The prey it is already walking
 * to stays chosen unless something clearly better appears, so it does not
 * zigzag between two crowds every half second.
 */
function helperTargetScore(world, helper, ant, dist, reach, avoid) {
  let crowd = 0;
  for (const other of world.ants) {
    if (other === ant || !antTargetable(world, other)) continue;
    if (Math.hypot(other.x - ant.x, other.y - ant.y) <= reach) crowd += 1;
  }
  let score = crowd * 16 - dist * 0.1 + (ant.boss ? 40 : 0);
  if (avoid.some(p => Math.hypot(p.x - ant.x, p.y - ant.y) < reach * 0.8)) score -= 20;
  return score;
}

function chooseHelperTarget(world, helper, input = {}) {
  const reach = helper.attack.radius * 0.9;
  const near = [];
  for (const ant of world.ants) {
    if (!antTargetable(world, ant)) continue;
    near.push({ ant, d: Math.hypot(ant.x - helper.x, ant.y - helper.y) });
  }
  if (!near.length) return null;
  near.sort((a, b) => a.d - b.d);
  const avoid = [];
  if (world.aim && input.active !== false) avoid.push(world.aim);
  for (const other of world.helpers) if (other !== helper && other.target) avoid.push(other.target);
  let best = near[0].ant, bestScore = -Infinity;
  for (const { ant, d } of near.slice(0, 40)) {
    const score = helperTargetScore(world, helper, ant, d, reach, avoid);
    if (score > bestScore) { bestScore = score; best = ant; }
  }
  const kept = helper.target;
  if (kept && kept !== best && antTargetable(world, kept)) {
    const dist = Math.hypot(kept.x - helper.x, kept.y - helper.y);
    if (helperTargetScore(world, helper, kept, dist, reach, avoid) >= bestScore - 22) return kept;
  }
  return best;
}

/* No prey left: stroll to a spot in the yard, look around, then pick another. */
function helperPatrolPoint(world) {
  const arena = world.arena;
  const top = arena.height * 0.22;
  const bottom = arena.height - 34;
  return {
    x: 26 + world.rng() * Math.max(1, arena.width - 52),
    y: top + world.rng() * Math.max(1, bottom - top),
  };
}

/* A helper handed in by an older build (or hired mid-run) may miss the newer
   motion fields; fill them in instead of moving to NaN. */
function ensureHelperState(helper) {
  if (helper.vx === undefined) helper.vx = 0;
  if (helper.vy === undefined) helper.vy = 0;
  if (helper.walk === undefined) helper.walk = 0;
  if (helper.swings === undefined) helper.swings = 0;
  if (helper.flip === undefined) helper.flip = 1;
  if (helper.strikeT === undefined) helper.strikeT = 0;
  if (helper.dir === undefined) helper.dir = -Math.PI / 2;
  if (helper.speedNow === undefined) helper.speedNow = 0;
}

function stepHelper(world, helper, dt, input = {}) {
  ensureHelperState(helper);
  helper.retarget -= dt;
  helper.next -= dt;
  helper.strikeT = Math.max(0, helper.strikeT - dt);

  if (helper.target && !antTargetable(world, helper.target)) helper.target = null;
  if (helper.retarget <= 0 || !helper.target) {
    helper.retarget = HELPER_AI.retarget;
    helper.target = chooseHelperTarget(world, helper, input);
  }

  const reach = clamp(helper.attack.radius * HELPER_AI.engage + HELPER_AI.reachPad, HELPER_AI.reach[0], HELPER_AI.reach[1]);
  const target = helper.target;
  let goalX = helper.x, goalY = helper.y, dist = 0, walking = true;
  if (target) {
    goalX = target.x;
    goalY = target.y;
    dist = Math.hypot(goalX - helper.x, goalY - helper.y);
    if (dist <= reach) walking = false;
    helper.patrol = null;
    helper.patrolWait = 0;
  } else {
    if (!helper.patrol) helper.patrol = helperPatrolPoint(world);
    goalX = helper.patrol.x;
    goalY = helper.patrol.y;
    dist = Math.hypot(goalX - helper.x, goalY - helper.y);
    if (helper.patrolWait > 0) {
      helper.patrolWait -= dt;
      walking = false;
      if (helper.patrolWait <= 0) helper.patrol = helperPatrolPoint(world);
    } else if (dist <= 14) {
      helper.patrolWait = lerp(HELPER_AI.patrol[0], HELPER_AI.patrol[1], world.rng());
      walking = false;
    }
  }
  if (helper.strikeT > 0) walking = false;

  /* Steer toward the goal with a little inertia, so it never snaps or teleports. */
  let wishX = 0, wishY = 0;
  if (walking) {
    const nx = (goalX - helper.x) / (dist || 1);
    const ny = (goalY - helper.y) / (dist || 1);
    const ease = Math.min(1, Math.max(0.35, dist / 30));
    wishX = nx * HELPER_AI.speed * ease;
    wishY = ny * HELPER_AI.speed * ease;
  }
  for (const other of world.helpers) {
    if (other === helper) continue;
    const dx = helper.x - other.x, dy = helper.y - other.y;
    const d = Math.hypot(dx, dy);
    if (d < HELPER_AI.personal && d > 0.01) {
      const push = (HELPER_AI.personal - d) * 6;
      wishX += (dx / d) * push;
      wishY += (dy / d) * push;
    }
  }
  const blend = Math.min(1, dt * HELPER_AI.accel);
  helper.vx += (wishX - helper.vx) * blend;
  helper.vy += (wishY - helper.vy) * blend;
  helper.x += helper.vx * dt;
  helper.y += helper.vy * dt;

  /* Do not stand inside a crate or the cupboard. */
  for (const ob of world.obstacles) {
    if (ob.dead) continue;
    const dx = helper.x - ob.x, dy = helper.y - ob.y;
    const d = Math.hypot(dx, dy);
    const min = ob.def.size * 0.34 + 12;
    if (d < min && d > 0.01) {
      helper.x += (dx / d) * (min - d) * 0.35;
      helper.y += (dy / d) * (min - d) * 0.35;
    }
  }
  const pad = 16;
  helper.x = clamp(helper.x, pad, world.arena.width - pad);
  helper.y = clamp(helper.y, 30, world.arena.height - pad);

  const speed = Math.hypot(helper.vx, helper.vy);
  helper.speedNow = speed;
  helper.walk += speed * dt;
  if (speed > 10) {
    helper.dir = Math.atan2(helper.vy, helper.vx);
    if (helper.vx > 20) helper.flip = 1;
    else if (helper.vx < -20) helper.flip = -1;
  }

  /* Hit the prey it reached; the tool lands where the creature is. */
  if (target && dist <= reach && helper.next <= 0) {
    helper.next = Math.max(0.1 * ATTACK.intervalScale, helper.attack.cd);
    helper.aim = { x: target.x, y: target.y };
    helper.strikeT = HELPER_AI.strike;
    helper.dir = Math.atan2(target.y - helper.y, target.x - helper.x);
    if (target.x > helper.x + 4) helper.flip = 1;
    else if (target.x < helper.x - 4) helper.flip = -1;
    helper.swings += 1;
    fireAttack(world, helper, helper.aim);
  }
}

/* ---------------------------------------------------------------- update -- */

export function update(world, dt, input = {}) {
  if (world.ended) return;
  world.time += dt;
  const arena = world.arena;
  if (input.aim) world.aim = { x: clamp(input.aim.x, 0, arena.width), y: clamp(input.aim.y, 0, arena.height) };
  if (world.aim && input.active !== false) {
    world.player.next -= dt;
    if (world.player.next <= 0) {
      world.player.next = Math.max(0.06 * ATTACK.intervalScale, world.player.attack.cd);
      fireAttack(world, world.player, world.aim);
    }
  }
  stepObstacles(world, dt);
  stepCracks(world, dt);

  if (world.mode === 'hunt') {
    const stage = world.stageIndex;
    const target = concurrentTarget(world.profile?.huntLevel || 1, stage, world.season);
    const live = world.ants.filter(a => a.state !== 'dead' && a.state !== 'dying').length;
    const rate = (1.15 + 0.22 * ((world.profile?.huntLevel || 1) - 1)) * world.stages[stage].rate;
    world.spawnAcc += dt * rate;
    while (world.spawnAcc >= 1) {
      world.spawnAcc -= 1;
      if (live + world.spawnAcc < target) spawnAnt(world, pickSpecies(world.stages[stage].weights, world.rng()));
    }
    world.swarmIn -= dt;
    if (world.swarmIn <= 0) {
      world.swarmIn = 26 + world.rng() * 16;
      if (stage >= 2) {
        const burst = Math.min(60, 18 + stage * 7);
        for (let i = 0; i < burst; i += 1) {
          if (world.ants.length > 400) break;
          spawnAnt(world, pickSpecies(world.stages[stage].weights, world.rng()));
        }
        world.swarmFlash = 1.6;
        pushEvent(world, { t: 'swarm' });
      }
    }
  }

  for (const helper of world.helpers) stepHelper(world, helper, dt, input);

  for (const cloud of world.clouds) {
    cloud.life -= dt;
    cloud.tick -= dt;
    if (cloud.tick <= 0) {
      cloud.tick = 0.25;
      const cloudAtk = { mode: 'cloud', antiAir: cloud.kind !== 'trap', tier: cloud.tier };
      for (const ant of antsInCircle(world, cloud.x, cloud.y, cloud.r, cloudAtk)) {
        hurtAnt(world, ant, cloud.dps * 0.25, 'player', cloudAtk);
        if (cloud.kind === 'trap') {
          ant.slowT = Math.max(ant.slowT, 0.9);
          ant.slowFactor = Math.min(ant.slowFactor, cloud.slow || 0.5);
          if (cloud.rootT && world.rng() < 0.35) ant.rootT = Math.max(ant.rootT, cloud.rootT);
        } else if (cloud.slow) {
          ant.slowT = Math.max(ant.slowT, 0.6);
          ant.slowFactor = Math.min(ant.slowFactor, cloud.slow);
        }
      }
    }
  }
  world.clouds = world.clouds.filter(c => c.life > 0);

  for (const ant of world.ants) stepAnt(world, ant, dt);
  world.sweep = (world.sweep || 0) + dt;
  if (world.sweep > 0.4) {
    world.sweep = 0;
    world.ants = world.ants.filter(a => a.state !== 'dead');
  }

  world.comboT -= dt;
  if (world.comboT <= 0) world.combo = 0;
  world.swarmFlash = Math.max(0, world.swarmFlash - dt);

  if (world.time >= world.limit && !world.ended) {
    if (world.mode === 'boss') { world.outcome = 'fail'; world.ended = true; }
    else { world.outcome = 'time'; world.ended = true; }
  }
}

/* Pick the aim point that covers the most creatures without overlapping other attackers. */
export function bestAim(world, radius, avoid = []) {
  const candidates = [];
  for (const ant of world.ants) {
    if (!antTargetable(world, ant)) continue;
    if (avoid.some(p => Math.hypot(p.x - ant.x, p.y - ant.y) < radius * 0.7)) continue;
    candidates.push(ant);
  }
  if (!candidates.length) return world.aim ? { ...world.aim } : null;
  let best = null, bestScore = -1;
  const step = Math.max(1, Math.floor(candidates.length / 26));
  for (let i = 0; i < candidates.length; i += step) {
    const c = candidates[i];
    let score = 0;
    for (const ant of candidates) {
      const d = Math.hypot(ant.x - c.x, ant.y - c.y);
      if (d < radius) score += 1 - d / radius * 0.5;
    }
    if (antTargetable(world, c)) score += c.boss ? 6 : 0;
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best ? { x: best.x, y: best.y } : null;
}

export function finishRun(world) {
  if (world.outcome === null) world.outcome = 'time';
  const queen = world.ants.find(a => a.boss);
  return {
    mode: world.mode, outcome: world.outcome, season: world.season.id,
    kills: world.killsRun, gold: world.goldRun, points: Math.round(world.pointsRun),
    combo: world.comboBest, time: Math.min(world.time, world.limit), limit: world.limit,
    damage: Math.round(world.damage), helperDamage: Math.round(world.helperDamage),
    queenDamage: Math.round(world.queenDamage || 0),
    queenLeft: queen ? Math.max(0, Math.round(queen.hp)) : 0,
    flights: world.flyCount, dives: world.diveCount, escapes: world.escapeCount,
  };
}

export { spawnAnt, spawnQueen, SPECIES as ANT_SPECIES };
