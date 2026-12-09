/*
 * 개미 사냥 — run simulation core (no DOM).
 * The browser renderer, the UI and the Node balance simulation all drive the
 * same functions, so tuning measured by sim/balance-sim.mjs is the real game.
 */
import {
  SPECIES, QUEEN, BOSS, OBSTACLES, STAGES, QUEEN_UNLOCK, SEASONS, HELPER,
  attackOf, stageIndexFor, concurrentTarget, pickSpecies, queenHp, runSeconds, clamp,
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

export function createWorld({ profile, arena = { width: 390, height: 780 }, seed = 1, mode = 'hunt' }) {
  const world = {
    mode, arena, rng: rngFrom(seed), seed,
    seasonIndex: Math.max(0, SEASONS.findIndex(s => s.id === (profile?.season || 'ants'))),
    profile,
    time: 0, limit: mode === 'boss' ? BOSS.timeLimit : runSeconds(profile?.huntLevel || 1),
    ants: [], obstacles: [], clouds: [], events: [], nextId: 1,
    spawnAcc: 0, swarmIn: 14 + Math.random() * 8, obstacleIn: 9, obstacleTelegraphs: [],
    killsRun: 0, goldRun: 0, combo: 0, comboT: 0, comboBest: 0,
    boss: null, queenUnlocked: false, ended: false, outcome: null,
    stageIndex: stageIndexFor(profile?.killsSeason || 0),
    damage: 0, helperDamage: 0,
    player: null, helpers: [], aim: null,
    swarmFlash: 0, warnings: [],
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
  world.helpers = (profile?.helpers || []).slice(0, 2).map((h, i) => ({
    kind: 'helper', index: i, x: arena.width * (i ? 0.86 : 0.14), y: arena.height * 0.94,
    attack: attackOf(h.tier || 1, {
      powerLev: h.power || 0, speedLev: h.speed || 0, rangeLev: h.range || 0,
      huntLevel: gear.huntLevel, cdFactor: HELPER.cdFactor[i] || 2,
    }),
    next: 0.9 + i * 0.35, aim: null, retarget: 0,
  }));
  if (mode === 'boss') {
    const q = spawnQueen(world);
    world.boss = q;
  } else {
    world.queenUnlocked = (profile?.killsSeason || 0) >= QUEEN_UNLOCK;
  }
  return world;
}

function pushEvent(world, event) {
  if (world.silent) return;
  if (world.events.length < 400) world.events.push(event);
}

function spawnAnt(world, spIndex, at) {
  const spec = SPECIES[clamp(spIndex, 0, SPECIES.length - 1)];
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
  const golden = world.rng() < (world.stageIndex >= 2 ? 0.016 : 0.006);
  const hp = spec.hp * (golden ? 3 : 1) * (1 + 0.08 * Math.max(0, world.stageIndex - 1));
  const ant = {
    id: world.nextId++, kind: 'ant', sp: spIndex, x, y, hp, maxHp: hp,
    r: spec.size * spec.radius, size: spec.size * (0.9 + world.rng() * 0.2),
    speed: spec.speed * (golden ? 1.3 : 0.85 + world.rng() * 0.3),
    dir: world.rng() * TAU, phase: world.rng() * TAU, gait: 0,
    tx: 20 + world.rng() * (arena.width - 40), ty: 20 + world.rng() * (arena.height - 40),
    pause: world.rng() * 0.5, state: 'walk', hidden: false, hiddenBy: null,
    hurt: 0, flee: 0, dash: 0, age: 0, golden,
    gold: Math.round(spec.gold * (golden ? 12 : 1)),
    flip: 0, dieT: 0, born: world.rng() * 0.4, burn: 0, burnT: 0,
  };
  world.ants.push(ant);
  return ant;
}

function spawnQueen(world) {
  const arena = world.arena;
  const hp = queenHp(world.profile?.huntLevel || 1);
  const queen = {
    id: world.nextId++, kind: 'ant', sp: 'queen', boss: true,
    x: arena.width / 2, y: arena.height * 0.34, hp, maxHp: hp,
    r: QUEEN.size * QUEEN.radius, size: QUEEN.size, speed: QUEEN.speed,
    dir: Math.PI / 2, phase: 0, gait: 0, tx: arena.width / 2, ty: arena.height * 0.4,
    pause: 0, state: 'walk', hidden: false, hurt: 0, flee: 0, dash: 0, age: 0,
    golden: false, gold: QUEEN.gold, flip: 0, dieT: 0, born: 0, burn: 0, burnT: 0,
    escortIn: 1.2, chargeIn: 5,
  };
  world.ants.push(queen);
  return queen;
}

/* ------------------------------------------------------------ geometry -- */

function antTargetable(ant) {
  return ant.state !== 'dying' && ant.state !== 'dead' && !ant.hidden;
}

function nearestAnts(world, x, y, count, radius) {
  const out = [];
  const boss = world.ants.find(a => a.boss && antTargetable(a));
  if (boss && Math.hypot(boss.x - x, boss.y - y) <= boss.r + radius * 0.5) {
    const rest = nearestAntsRaw(world, x, y, count, radius).filter(a => a !== boss);
    return [boss, ...rest].slice(0, count);
  }
  return nearestAntsRaw(world, x, y, count, radius);
}

function nearestAntsRaw(world, x, y, count, radius) {
  const out = [];
  for (const ant of world.ants) {
    if (!antTargetable(ant)) continue;
    const d = Math.hypot(ant.x - x, ant.y - y) - ant.r;
    if (d <= radius) out.push({ ant, d });
  }
  out.sort((a, b) => a.d - b.d);
  return out.slice(0, count).map(o => o.ant);
}

function antsInCircle(world, x, y, radius) {
  const out = [];
  for (const ant of world.ants) {
    if (!antTargetable(ant)) continue;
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

function antsInWedge(world, x, y, dir, radius, arc) {
  const base = Math.atan2(dir.y, dir.x);
  return antsInCircle(world, x, y, radius).filter(ant =>
    angleDelta(Math.atan2(ant.y - y, ant.x - x), base) <= arc / 2);
}

function antsInLine(world, x, y, dir, lengthPx, halfWidth) {
  const out = [];
  for (const ant of world.ants) {
    if (!antTargetable(ant)) continue;
    const dx = ant.x - x, dy = ant.y - y;
    const along = dx * dir.x + dy * dir.y;
    if (along < -ant.r || along > lengthPx) continue;
    const across = Math.abs(dx * dir.y - dy * dir.x);
    if (across - ant.r * 0.5 <= halfWidth) out.push(ant);
  }
  return out;
}

function directionToNearest(world, x, y, fallback = { x: 0, y: -1 }) {
  const list = nearestAnts(world, x, y, 1, 1e6);
  if (!list.length) return fallback;
  return normalize(list[0].x - x, list[0].y - y);
}

function obstaclesInCircle(world, x, y, radius) {
  return world.obstacles.filter(o => !o.dead && Math.hypot(o.x - x, o.y - y) - o.def.size * 0.3 <= radius);
}

/* --------------------------------------------------------------- damage -- */

function hurtAnt(world, ant, damage, attacker, fx = null) {
  if (ant.state === 'dying' || ant.state === 'dead') return;
  ant.hp -= damage;
  ant.hurt = 0.22;
  if (ant.boss) world.queenDamage = (world.queenDamage || 0) + Math.min(damage, ant.hp + damage);
  if (attacker === 'helper') world.helperDamage += Math.min(damage, Math.max(0, ant.hp + damage));
  else world.damage += Math.min(damage, Math.max(0, ant.hp + damage));
  if (fx) pushEvent(world, { t: 'hit', x: ant.x, y: ant.y, kind: ant.sp, huge: !!ant.boss, ...fx });
  if (ant.hp <= 0) {
    ant.hp = 0;
    ant.state = 'dying';
    ant.dieT = 0;
    ant.flip = world.rng() < 0.5 ? 1 : -1;
    world.killsRun += 1;
    if (!ant.boss) {
      world.combo += 1;
      world.comboT = 1.4;
      world.comboBest = Math.max(world.comboBest, world.combo);
      const bonus = 1 + Math.min(0.6, world.combo * 0.01);
      const gold = Math.round(ant.gold * bonus);
      world.goldRun += gold;
      pushEvent(world, { t: 'kill', x: ant.x, y: ant.y, sp: ant.sp, golden: ant.golden, gold, combo: world.combo });
    } else {
      world.boss = null;
      world.outcome = 'clear';
      world.ended = true;
      pushEvent(world, { t: 'boss-down', x: ant.x, y: ant.y });
    }
  }
}

function fireAttack(world, attacker, aim) {
  const atk = attacker.attack;
  const dir = directionToNearest(world, aim.x, aim.y);
  const events = { attacker: attacker.kind, tier: atk.tier, x: aim.x, y: aim.y, dir };
  let hits = [];
  if (atk.mode === 'single') hits = nearestAnts(world, aim.x, aim.y, 1, atk.radius);
  else if (atk.mode === 'multi') hits = nearestAnts(world, aim.x, aim.y, atk.picks, atk.radius);
  else if (atk.mode === 'wedge') hits = antsInWedge(world, aim.x, aim.y, dir, atk.radius, atk.arc);
  else if (atk.mode === 'circle') hits = antsInCircle(world, aim.x, aim.y, atk.radius);
  else if (atk.mode === 'mist') {
    world.clouds.push({ x: aim.x, y: aim.y, r: atk.radius, life: atk.cloudLife, max: atk.cloudLife, dps: atk.damage, tick: 0, tier: atk.tier });
    if (world.clouds.length > 8) world.clouds.shift();
    pushEvent(world, { t: 'attack', mode: 'mist', ...events });
    return;
  } else if (atk.mode === 'beam') {
    if (atk.beam === 'cone') hits = antsInWedge(world, aim.x, aim.y, dir, atk.radius, atk.arc);
    else if (atk.beam === 'line') hits = antsInLine(world, aim.x, aim.y, dir, atk.radius, atk.halfWidth);
    else if (atk.beam === 'suction') {
      hits = antsInCircle(world, aim.x, aim.y, atk.radius);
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
    if (atk.mode === 'mist') damage *= 0.35;
    if (atk.execute && ant.hp / ant.maxHp <= atk.execute) damage = ant.hp + 1;
    hurtAnt(world, ant, damage, attacker.kind, atk.mode === 'mist' ? null : { tier: atk.tier, mode: atk.mode });
    if (atk.burn) { ant.burn = Math.max(ant.burn, atk.burn); ant.burnT = Math.max(ant.burnT, 2); }
    if (atk.knock) {
      const d = normalize(ant.x - aim.x, ant.y - aim.y);
      ant.x += d.x * atk.knock * 0.35;
      ant.y += d.y * atk.knock * 0.35;
      ant.tx = clamp(ant.x + d.x * 60, 12, world.arena.width - 12);
      ant.ty = clamp(ant.y + d.y * 60, 12, world.arena.height - 12);
    }
  }
  // Tools also break the leaf, crate, crumb and burrow that sit under the aim.
  const broken = [];
  for (const ob of obstaclesInCircle(world, aim.x, aim.y, atk.radius * 0.85)) {
    if (!ob.def.hp) continue;
    ob.hp -= atk.damage * 0.8;
    ob.hurt = 0.2;
    if (ob.hp <= 0) { ob.dead = true; broken.push(ob); }
  }
  for (const ob of broken) {
    pushEvent(world, { t: 'obstacle-break', x: ob.x, y: ob.y, id: ob.def.id });
  }
  pushEvent(world, { t: 'attack', mode: atk.mode, beat: atk.mode === 'beam', hits: hits.length, ...events });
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
  if (ant.state === 'dying') {
    ant.dieT += dt;
    if (ant.dieT > 0.85) ant.state = 'dead';
    return;
  }
  if (ant.burnT > 0) {
    ant.burnT -= dt;
    ant.hp -= ant.burn * dt * 3;
    if (ant.hp <= 0) { hurtAnt(world, ant, 0.1, 'player'); return; }
  }
  if (ant.hp > 0 && ant.hp / ant.maxHp < 0.45 && ant.flee <= 0 && world.rng() < dt * 1.6) {
    const homes = world.obstacles.filter(o => !o.dead && o.def.hide);
    if (homes.length) {
      const home = homes[Math.floor(world.rng() * homes.length)];
      ant.tx = home.x; ant.ty = home.y; ant.flee = 2.2;
    }
  }
  ant.flee = Math.max(0, ant.flee - dt);
  if (ant.boss) stepQueen(world, ant, dt);
  ant.pause = Math.max(0, ant.pause - dt);
  const dx = ant.tx - ant.x, dy = ant.ty - ant.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 6 || ant.pause > 0) {
    if (ant.pause <= 0) {
      pickWander(world, ant);
      ant.pause = ant.boss ? 0.2 : 0.15 + world.rng() * 0.8;
    }
  } else {
    const dir = normalize(dx, dy);
    let speed = ant.speed * (ant.hidden ? 0.55 : 1) * (ant.flee > 0 ? 1.25 : 1);
    if (ant.dash > 0) { speed *= 1.9; ant.dash -= dt; }
    ant.x += dir.x * speed * dt;
    ant.y += dir.y * speed * dt;
    ant.dir = Math.atan2(dir.y, dir.x);
    ant.gait += dt * (6 + speed * 0.11);
    if (!ant.boss && world.rng() < dt * 0.35) ant.dash = 0.45;
  }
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
  const r = ant.r * 0.5;
  ant.x = clamp(ant.x, r, world.arena.width - r);
  ant.y = clamp(ant.y, r, world.arena.height - r);
  // Long-staying ants give up and walk off the board instead of clogging it.
  if (!ant.boss && ant.age > 26) ant.state = 'leave';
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
  queen.escortIn -= dt;
  if (queen.escortIn <= 0) {
    const escorts = world.ants.filter(a => !a.boss && a.state !== 'dying' && a.state !== 'dead').length;
    if (escorts < BOSS.escortCap) {
      const sp = Math.min(SPECIES.length - 1, 1 + world.stageIndex);
      for (let i = 0; i < 2; i += 1) spawnAnt(world, Math.min(4, sp), { x: queen.x + (world.rng() - 0.5) * 120, y: queen.y + 60 });
      pushEvent(world, { t: 'escort', x: queen.x, y: queen.y });
    }
    queen.escortIn = BOSS.escortEvery;
  }
  queen.chargeIn -= dt;
  if (queen.chargeIn <= 0) {
    queen.chargeIn = 6 + world.rng() * 3;
    pushEvent(world, { t: 'queen-charge', x: queen.x, y: queen.y });
  }
}

/* ------------------------------------------------------------ obstacles -- */

function spawnObstacle(world) {
  const arena = world.arena;
  const pool = OBSTACLES.filter(o => o.id !== 'hole' || world.time > 12);
  let total = 0;
  for (const o of pool) total += o.weight;
  let roll = world.rng() * total;
  let def = pool[0];
  for (const o of pool) { roll -= o.weight; if (roll <= 0) { def = o; break; } }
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
    if (ob.def.spawner && ob.born > ob.warn && ob.born - ob.warn > 2.4 && !ob.dead) {
      ob.spawnAcc += dt;
      if (ob.spawnAcc > 1.05) {
        ob.spawnAcc = 0;
        const count = world.ants.filter(a => a.state !== 'dead' && a.state !== 'dying').length;
        if (count < concurrentTarget(world.profile?.huntLevel || 1, world.stageIndex)) {
          spawnAnt(world, pickSpecies(STAGES[world.stageIndex].weights, world.rng()), { x: ob.x, y: ob.y });
          pushEvent(world, { t: 'hole-spawn', x: ob.x, y: ob.y });
        }
      }
    }
  }
  if (world.obstacles.length > 12) world.obstacles = world.obstacles.filter(o => !o.dead).slice(-10);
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
      world.player.next = Math.max(0.06, world.player.attack.cd);
      fireAttack(world, world.player, world.aim);
    }
  }
  stepObstacles(world, dt);

  if (world.mode === 'hunt') {
    const stage = world.stageIndex;
    const target = concurrentTarget(world.profile?.huntLevel || 1, stage);
    const live = world.ants.filter(a => a.state !== 'dead' && a.state !== 'dying').length;
    const rate = (1.15 + 0.22 * ((world.profile?.huntLevel || 1) - 1)) * STAGES[stage].rate;
    world.spawnAcc += dt * rate;
    while (world.spawnAcc >= 1) {
      world.spawnAcc -= 1;
      if (live + world.spawnAcc < target) spawnAnt(world, pickSpecies(STAGES[stage].weights, world.rng()));
    }
    world.swarmIn -= dt;
    if (world.swarmIn <= 0) {
      world.swarmIn = 26 + world.rng() * 16;
      if (stage >= 2) {
        const burst = Math.min(60, 18 + stage * 7);
        for (let i = 0; i < burst; i += 1) {
          if (world.ants.length > 400) break;
          spawnAnt(world, pickSpecies(STAGES[stage].weights, world.rng()));
        }
        world.swarmFlash = 1.6;
        pushEvent(world, { t: 'swarm' });
      }
    }
  }

  // helpers choose fresh, non-overlapping clusters and strike on their own cadence
  for (const helper of world.helpers) {
    helper.retarget -= dt;
    helper.next -= dt;
    if (helper.retarget <= 0) {
      helper.retarget = 0.28;
      const avoid = [];
      if (world.aim && input.active !== false) avoid.push(world.aim);
      for (const other of world.helpers) if (other !== helper && other.aim) avoid.push(other.aim);
      helper.aim = bestAim(world, helper.attack.radius, avoid);
    }
    if (helper.aim && helper.next <= 0) {
      helper.next = Math.max(0.1, helper.attack.cd);
      fireAttack(world, helper, helper.aim);
    }
  }

  for (const cloud of world.clouds) {
    cloud.life -= dt;
    cloud.tick -= dt;
    if (cloud.tick <= 0) {
      cloud.tick = 0.25;
      for (const ant of antsInCircle(world, cloud.x, cloud.y, cloud.r)) {
        hurtAnt(world, ant, cloud.dps * 0.25, 'player');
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

/* Pick the aim point that covers the most ants without overlapping other attackers. */
export function bestAim(world, radius, avoid = []) {
  const candidates = [];
  for (const ant of world.ants) {
    if (!antTargetable(ant)) continue;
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
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best ? { x: best.x, y: best.y } : null;
}

export function finishRun(world) {
  if (world.outcome === null) world.outcome = 'time';
  const queen = world.ants.find(a => a.boss);
  return {
    mode: world.mode, outcome: world.outcome, kills: world.killsRun, gold: world.goldRun,
    combo: world.comboBest, time: Math.min(world.time, world.limit), limit: world.limit,
    damage: Math.round(world.damage), helperDamage: Math.round(world.helperDamage),
    queenDamage: Math.round(world.queenDamage || 0),
    queenLeft: queen ? Math.max(0, Math.round(queen.hp)) : 0,
  };
}

export { spawnAnt, SPECIES as ANT_SPECIES };
