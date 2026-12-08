/*
 * 개미 사냥 — balance data and pure progression math.
 * Shared by the browser game (src/world.mjs) and the Node balance simulation
 * (sim/balance-sim.mjs) so the 100-run result describes the shipped rules.
 */

export const ARENA = Object.freeze({ width: 390, height: 780 });

/* Species of season 1. `size` is the drawn body length in arena pixels. */
export const SPECIES = Object.freeze([
  { id: 'ant1', name: '꼬마개미', size: 26, hp: 3, speed: 54, gold: 2, radius: 0.4,
    note: '돌 틈에서 가장 먼저 나오는 작은 일개미. 바늘 두세 번이면 쓰러져요.' },
  { id: 'ant2', name: '붉은개미', size: 35, hp: 9, speed: 58, gold: 5, radius: 0.4,
    note: '붉은 갑각이 빠른 일개미. 초소형보다 두 배 넘게 단단해요.' },
  { id: 'ant3', name: '검은개미', size: 46, hp: 22, speed: 47, gold: 12, radius: 0.4,
    note: '큰 턱을 앞세운 검은 일개미. 물리기 전에 먼저 치세요.' },
  { id: 'ant4', name: '털보개미', size: 59, hp: 48, speed: 42, gold: 24, radius: 0.4,
    note: '온몸에 뻣뻣한 털이 난 큰 개미. 잘 죽지 않아요.' },
  { id: 'ant5', name: '장수개미', size: 74, hp: 96, speed: 36, gold: 44, radius: 0.4,
    note: '갑옷 같은 껍질을 두른 거대 일개미. 탄탄한 무기가 필요해요.' },
]);

export const QUEEN = Object.freeze({
  id: 'queen', name: '여왕개미', size: 103, speed: 26, gold: 900, radius: 0.36,
  note: '굵은 배에 알을 품은 여왕. 일개미 떼를 데리고 나옵니다.',
});

export const BOSS = Object.freeze({ timeLimit: 100, escortEvery: 2.3, escortCap: 14 });

/* Twelve weapon tiers. `mode` decides which hit test resolves the strike. */
export const WEAPONS = Object.freeze([
  { tier: 1, id: 'needle', name: '바늘', mode: 'single', damage: 1, cd: 0.3, radius: 26,
    cost: 0, tip: '가장 가까운 개미 한 마리를 계속 찌릅니다.' },
  { tier: 2, id: 'fork2', name: '두 갈래 포크', mode: 'multi', picks: 2, damage: 1, cd: 0.4, radius: 34,
    cost: 150, tip: '끝 두 개로 가까운 개미 두 마리를 동시에 찌릅니다.' },
  { tier: 3, id: 'fork3', name: '세 갈래 포크', mode: 'multi', picks: 3, damage: 1.2, cd: 0.5, radius: 40,
    cost: 480, tip: '세 갈래 끝이 세 마리를 함께 찌릅니다.' },
  { tier: 4, id: 'fork4', name: '네 갈래 포크', mode: 'multi', picks: 4, damage: 1.4, cd: 0.58, radius: 46,
    cost: 1200, tip: '네 갈래 끝으로 네 마리를 한 번에 찌릅니다.' },
  { tier: 5, id: 'spoon', name: '수저', mode: 'wedge', damage: 2.6, cd: 0.68, radius: 58, arc: 1.5,
    cost: 2600, tip: '수저로 크게 훑어 부채꼴 안의 개미를 모두 칩니다.' },
  { tier: 6, id: 'spatula', name: '주걱', mode: 'circle', damage: 3.4, cd: 0.8, radius: 76, knock: 90,
    cost: 5400, tip: '주걱으로 내리쳐 넓은 원 안을 날려 버립니다.' },
  { tier: 7, id: 'swatter', name: '파리채', mode: 'circle', damage: 4.6, cd: 0.95, radius: 92,
    cost: 11000, tip: '파리채 머리로 탁! 넓게 내리칩니다.' },
  { tier: 8, id: 'sneaker', name: '운동화', mode: 'circle', damage: 7, cd: 1.15, radius: 110, shake: 9,
    cost: 21000, tip: '운동화로 쿵! 화면이 흔들릴 만큼 큰 충격을 줍니다.' },
  { tier: 9, id: 'spray', name: '스프레이', mode: 'mist', damage: 2.6, cd: 1.05, radius: 78, cloudLife: 3.2,
    cost: 39000, tip: '뿌려 둔 안개가 남아 개미를 계속 약하게 만듭니다.' },
  { tier: 10, id: 'flame', name: '화염방사기', mode: 'beam', beam: 'cone', damage: 4.2, cd: 0.16,
    radius: 130, arc: 1.05, burn: 1.1, cost: 68000, tip: '부채꼴 불꽃을 계속 뿜어 태웁니다.' },
  { tier: 11, id: 'laser', name: '레이저', mode: 'beam', beam: 'line', damage: 3.2, cd: 0.1,
    radius: 185, halfWidth: 13, cost: 116000, tip: '직선 광선이 지나가는 길의 개미를 모두 태웁니다.' },
  { tier: 12, id: 'vacuum', name: '청소기', mode: 'beam', beam: 'suction', damage: 8.5, cd: 0.12,
    radius: 158, pull: 210, execute: 0.32, cost: 186000,
    tip: '개미를 빨아들이며 갈아 버립니다. 약해진 개미는 통째로 빨려 들어가요.' },
]);

export const HELPER = Object.freeze({
  hireCost: [520, 4200],
  /* The first helper attacks at half the player's opening rate, the second a bit faster. */
  cdFactor: [2, 1.75],
  costFactor: 1.15,
  weaponFactor: 1.2,
});

export const TRACKS = Object.freeze({
  power: { name: '공격력', base: 34, growth: 1.36, step: 0.13, max: 60 },
  speed: { name: '공격 속도', base: 44, growth: 1.38, step: 0.07, max: 40 },
  range: { name: '공격 범위', base: 30, growth: 1.34, step: 0.06, max: 30 },
});

export const HUNT = Object.freeze({
  max: 30,
  base: 70, growth: 1.55,
  startSeconds: 10, secondsPerLevel: 5,
  startConcurrent: 6, concurrentPerLevel: 3,
  speedPerLevel: 0.015,
});

/* Cumulative season kills unlock the next kind of ant, the swarm and the queen. */
export const STAGES = Object.freeze([
  { at: 0, weights: [100], concurrent: 1, rate: 1 },
  { at: 150, weights: [55, 45], concurrent: 1.15, rate: 1.12 },
  { at: 1500, weights: [24, 44, 32], concurrent: 1.32, rate: 1.28 },
  { at: 9000, weights: [9, 28, 41, 22], concurrent: 1.55, rate: 1.5 },
  { at: 32000, weights: [3, 11, 29, 36, 21], concurrent: 1.95, rate: 1.85 },
  { at: 80000, weights: [9, 13, 21, 26, 31], concurrent: 2.6, rate: 2.2 },
]);
export const QUEEN_UNLOCK = 150000;
export const CONCURRENT_CAP = [40, 64, 96, 150, 230, 320];

export const SPECIES_TINT = Object.freeze([
  'rgba(255,236,214,0)', 'rgba(255,214,200,0)', 'rgba(206,226,255,0)',
  'rgba(255,226,196,0)', 'rgba(196,214,255,0)',
]);

/* Seasons 2-4 are data-only extensions: art and balance arrive later, records stay. */
export const SEASONS = Object.freeze([
  { id: 'ants', index: 1, name: '시즌 1 · 개미의 뜰', unlocked: true,
    species: '개미 5종', boss: '여왕개미',
    intro: '마당 나무바닥에 개미가 올라왔어요. 도구를 들고 한 마리부터 쫓아내세요.' },
  { id: 'roaches', index: 2, name: '시즌 2 · 바퀴의 밤', unlocked: false,
    species: '바퀴벌레 5종', boss: '여왕바퀴벌레',
    intro: '싱크대 아래에서 바퀴가 나왔어요. 준비 중인 시즌이에요.' },
  { id: 'centipedes', index: 3, name: '시즌 3 · 지네의 틈', unlocked: false,
    species: '지네 5종', boss: '거대지네',
    intro: '축축한 틈에서 지네가 기어 나왔어요. 준비 중인 시즌이에요.' },
  { id: 'rats', index: 4, name: '시즌 4 · 쥐의 창고', unlocked: false,
    species: '쥐 5종', boss: '대왕쥐',
    intro: '창고 뒤에서 쥐가 나왔어요. 준비 중인 시즌이에요.' },
]);

export const OBSTACLES = Object.freeze([
  { id: 'rock', name: '돌', hp: 0, size: 86, hide: true, hideRadius: 46, weight: 22,
    note: '단단해서 부술 수 없지만, 개미가 뒤에 숨을 수 있어요.' },
  { id: 'leaf', name: '나뭇잎', hp: 7, size: 70, hide: true, hideRadius: 40, weight: 26,
    note: '아래에 개미가 숨죠. 몇 번 때리면 치울 수 있어요.' },
  { id: 'crate', name: '상자', hp: 26, size: 84, hide: true, hideRadius: 52, weight: 18,
    note: '개미가 상자 안으로 숨습니다. 오래 때려야 부서져요.' },
  { id: 'crumb', name: '음식물', hp: 12, size: 52, hide: false, lure: 130, weight: 20,
    note: '개미가 모여듭니다. 몰려올 때 크게 쓸어 버리세요.' },
  { id: 'hole', name: '구멍', hp: 24, size: 76, hide: false, spawner: true, weight: 14,
    note: '개미가 계속 올라옵니다. 막아 두면 나오지 않아요.' },
]);

export const ACHIEVEMENTS = Object.freeze([
  { id: 'first', name: '첫 사냥', desc: '개미 한 마리를 쫓아냈어요.' },
  { id: 'kills100', name: '백 마리', desc: '개미 100마리를 쫓아냈어요.' },
  { id: 'kills1000', name: '천 마리', desc: '개미 1,000마리를 쫓아냈어요.' },
  { id: 'kills10000', name: '만 마리', desc: '개미 10,000마리를 쫓아냈어요.' },
  { id: 'combo50', name: '연속 50', desc: '한 번에 50마리를 이어 잡았어요.' },
  { id: 'golden', name: '황금개미', desc: '황금개미를 잡았어요.' },
  { id: 'golden10', name: '황금 사냥꾼', desc: '황금개미 10마리를 잡았어요.' },
  { id: 'helper2', name: '둘도 없는 조수', desc: '조수 두 명을 고용했어요.' },
  { id: 'weapon12', name: '청소기까지', desc: '12단계 무기 청소기를 들었어요.' },
  { id: 'queen', name: '여왕 퇴치', desc: '여왕개미를 물리쳤어요.' },
  { id: 'season1', name: '시즌 1 완료', desc: '개미의 뜰을 정리했어요.' },
]);

/* ------------------------------------------------------------------ math -- */

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function huntCost(level) {
  return Math.round(HUNT.base * HUNT.growth ** Math.max(0, level - 1));
}

export function trackCost(kind, level) {
  const t = TRACKS[kind];
  return Math.round(t.base * t.growth ** Math.max(0, level - 1));
}

export function weaponCost(tier) {
  const w = WEAPONS[Math.max(0, Math.min(WEAPONS.length - 1, tier - 1))];
  return w.cost;
}

export function runSeconds(huntLevel) {
  return HUNT.startSeconds + HUNT.secondsPerLevel * (huntLevel - 1);
}

export function huntSpeedFactor(huntLevel) {
  return 1 + HUNT.speedPerLevel * (huntLevel - 1);
}

export function concurrentTarget(huntLevel, stageIndex) {
  const base = HUNT.startConcurrent + HUNT.concurrentPerLevel * (huntLevel - 1);
  const cap = CONCURRENT_CAP[Math.min(CONCURRENT_CAP.length - 1, stageIndex)];
  return Math.round(clamp(base * STAGES[stageIndex].concurrent, 1, cap));
}

export function stageIndexFor(killsSeason) {
  let index = 0;
  for (let i = 0; i < STAGES.length; i += 1) if (killsSeason >= STAGES[i].at) index = i;
  return index;
}

export function pickSpecies(weights, roll) {
  let total = 0;
  for (const w of weights) total += w;
  let point = roll * total;
  for (let i = 0; i < weights.length; i += 1) {
    point -= weights[i];
    if (point <= 0) return i;
  }
  return weights.length - 1;
}

/* Attack values for one weapon tier at the given upgrade levels. */
export function attackOf(tier, { powerLev = 0, speedLev = 0, rangeLev = 0, huntLevel = 1, cdFactor = 1 } = {}) {
  const w = WEAPONS[Math.max(0, Math.min(WEAPONS.length - 1, tier - 1))];
  const damage = w.damage * (1 + TRACKS.power.step * powerLev);
  const cd = (w.cd / (1 + TRACKS.speed.step * speedLev) / huntSpeedFactor(huntLevel)) * cdFactor;
  const radius = w.radius * (1 + TRACKS.range.step * rangeLev);
  return { ...w, damage, cd, radius };
}

export function dpsOf(attack, targets = 1) {
  if (attack.mode === 'multi') return (attack.damage * attack.picks) / attack.cd;
  if (attack.mode === 'beam') return attack.damage / attack.cd;
  if (attack.mode === 'mist') return (attack.damage * attack.cloudLife) / attack.cd;
  return (attack.damage * targets) / attack.cd;
}

export function queenHp(huntLevel) {
  return Math.round(4500 + 1900 * huntLevel);
}

export function newProfile(owner = 'guest') {
  return {
    version: 1, owner, season: 'ants',
    gold: 0, huntLevel: 1,
    weaponTier: 1,
    tracks: { power: 0, speed: 0, range: 0 },
    helpers: [],
    kills: 0, killsSeason: 0, bossWins: 0, goldenKills: 0,
    bestRun: { kills: 0, gold: 0, combo: 0 },
    bestCombo: 0,
    monthly: { key: '', kills: 0 },
    codex: {},
    achievements: {},
    seasons: { ants: { kills: 0, cleared: false, bestBoss: null } },
    settings: { bgm: true, sfx: true, haptics: true },
    updatedAt: 0,
  };
}
