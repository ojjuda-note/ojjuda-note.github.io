/*
 * 개미 사냥 — balance data and pure progression math.
 * Shared by the browser game (src/world.mjs) and the Node balance simulation
 * (sim/balance-sim.mjs) so the simulated result describes the shipped rules.
 *
 * Four seasons share one growth curve: gear, gold and every upgrade carry over
 * when a season opens, so later seasons raise enemy health, speed and their own
 * hazard instead of resetting the player.
 */

export const ARENA = Object.freeze({ width: 390, height: 780 });

/*
 * Global attack rhythm. Every tool and helper multiplies its cooldown by
 * `intervalScale`, and every hit scales its damage by `damageScale`, so the
 * attack cadence is twice as loose while damage per second and the whole
 * growth curve stay where they were tuned. (2026-12-09: 화면에서 공격이 너무
 * 잦아 보인다는 요청으로 간격을 2배로 늦추고 한 방 피해를 2배로 맞춤)
 * The cooldown floors in src/world.mjs use the same factor.
 */
export const ATTACK = Object.freeze({ intervalScale: 2, damageScale: 2 });

/* --------------------------------------------------------------- upgrades -- */

/*
 * Ten base tracks plus two per season that answer that season's hazard.
 * `unlockSeason` keeps a track out of the shop until its season opens.
 */
export const TRACKS = Object.freeze({
  power: { name: '공격력', base: 34, growth: 1.36, step: 0.13, max: 60, unlockSeason: 1, expBase: 140, expGrowth: 1.26,
    unit: '%', note: '모든 도구의 한 번 공격 피해를 올립니다.' },
  speed: { name: '공격 속도', base: 44, growth: 1.38, step: 0.07, max: 40, unlockSeason: 1, expBase: 150, expGrowth: 1.27,
    unit: '%', note: '도구를 다시 휘두르는 간격을 줄입니다.' },
  range: { name: '공격 범위', base: 30, growth: 1.34, step: 0.06, max: 30, unlockSeason: 1, expBase: 160, expGrowth: 1.27,
    unit: '%', note: '도구가 닿는 거리를 넓힙니다.' },
  crit: { name: '치명타 확률', base: 90, growth: 1.42, step: 0.006, max: 30, unlockSeason: 1, expBase: 220, expGrowth: 1.3,
    unit: '%p', note: '한 번 공격이 치명타로 터질 확률입니다.' },
  critDmg: { name: '치명타 피해', base: 130, growth: 1.44, step: 0.06, max: 30, unlockSeason: 1, expBase: 240, expGrowth: 1.3,
    unit: 'x', note: '치명타가 터졌을 때의 피해 배율입니다.' },
  gold: { name: '골드 획득', base: 150, growth: 1.43, step: 0.012, max: 40, unlockSeason: 1, expBase: 260, expGrowth: 1.31,
    unit: '%', note: '쫓아낸 생물에게서 받는 골드를 늘립니다.' },
  combo: { name: '콤보 보너스', base: 180, growth: 1.45, step: 0.02, max: 30, unlockSeason: 1, expBase: 280, expGrowth: 1.31,
    unit: '%', note: '연속으로 잡을수록 붙는 골드 보너스를 키웁니다.' },
  break: { name: '장애물 파괴력', base: 210, growth: 1.44, step: 0.05, max: 40, unlockSeason: 1, expBase: 300, expGrowth: 1.32,
    unit: '%', note: '상자·찬장·돌판처럼 가로막는 것을 더 빨리 부숩니다.' },
  lucky: { name: '황금 출현', base: 240, growth: 1.46, step: 0.03, max: 25, unlockSeason: 1, expBase: 340, expGrowth: 1.33,
    unit: '%', note: '값이 열두 배인 황금 생물이 더 자주 나옵니다.' },
  synergy: { name: '조수 시너지', base: 260, growth: 1.46, step: 0.01, max: 30, unlockSeason: 1, expBase: 320, expGrowth: 1.32,
    unit: '%', note: '조수의 공격 속도와 피해를 함께 올립니다.' },
  air: { name: '대공 요격', base: 420, growth: 1.5, step: 0.06, max: 30, unlockSeason: 2, expBase: 360, expGrowth: 1.33,
    unit: '%', note: '날아오른 바퀴벌레에게 더 아프게 맞히고, 지상 도구도 조금씩 닿게 합니다.' },
  detect: { name: '은신 탐지', base: 460, growth: 1.5, step: 0.04, max: 30, unlockSeason: 2, expBase: 360, expGrowth: 1.33,
    unit: '%', note: '가구 밑에 숨은 생물을 찾아내 피해를 그대로 줍니다.' },
  crack: { name: '균열 봉쇄', base: 560, growth: 1.52, step: 0.05, max: 30, unlockSeason: 3, expBase: 420, expGrowth: 1.34,
    unit: '%', note: '바닥 균열이 덜 생기고, 지네가 균열에 숨는 시간이 짧아집니다.' },
  chain: { name: '연쇄 타격', base: 620, growth: 1.52, step: 0.02, max: 30, unlockSeason: 3, expBase: 420, expGrowth: 1.34,
    unit: '%', note: '한 번 공격이 옆의 생물까지 이어져 맞힐 확률입니다.' },
  smash: { name: '상자 분쇄', base: 760, growth: 1.54, step: 0.06, max: 30, unlockSeason: 4, expBase: 480, expGrowth: 1.35,
    unit: '%', note: '쥐가 미는 상자를 부수고, 상자가 밀려나는 것을 막습니다.' },
  pursuit: { name: '도주 저지', base: 820, growth: 1.54, step: 0.04, max: 25, unlockSeason: 4, expBase: 480, expGrowth: 1.35,
    unit: '%', note: '구멍으로 도망치는 쥐를 붙잡아 더 오래 맞힙니다.' },
});

export const TRACK_ORDER = Object.freeze([
  'power', 'speed', 'range', 'crit', 'critDmg', 'gold', 'combo', 'break', 'lucky', 'synergy',
  'air', 'detect', 'crack', 'chain', 'smash', 'pursuit',
]);

export const TRACK_GROUPS = Object.freeze([
  { id: 'attack', name: '공격', keys: ['power', 'speed', 'range', 'crit', 'critDmg'] },
  { id: 'reward', name: '보상', keys: ['gold', 'combo', 'lucky', 'break'] },
  { id: 'support', name: '조수', keys: ['synergy'] },
  { id: 'hazard', name: '시즌 대응', keys: ['air', 'detect', 'crack', 'chain', 'smash', 'pursuit'] },
]);

export const HUNT = Object.freeze({
  max: 30,
  base: 70, growth: 1.55,
  /* 사냥 레벨도 같은 경험치 풀에서 올려요. */
  expBase: 200, expGrowth: 1.35,
  startSeconds: 10, secondsPerLevel: 5,
  startConcurrent: 6, concurrentPerLevel: 3,
  speedPerLevel: 0.015,
});

export const HELPER = Object.freeze({
  hireCost: [520, 4200],
  /* The first helper attacks at half the player's opening rate, the second a bit faster. */
  cdFactor: [2, 1.75],
  costFactor: 1.15,
  weaponFactor: 1.2,
});

/* --------------------------------------------------------------- weapons -- */

/*
 * Twenty-one tools. `unlockSeason` opens a tier when that season opens; the
 * three tools of each new season answer the hazard that season brings
 * (zap/trap/freeze for the flying roaches, sonic/drone/plasma for the cracks,
 * hook/press/fog for the box-pushing rats).
 */
export const WEAPONS = Object.freeze([
  { tier: 1, id: 'needle', name: '바늘', mode: 'single', damage: 1, cd: 0.3, radius: 26, unlockSeason: 1,
    cost: 0, tip: '가장 가까운 생물 한 마리를 계속 찌릅니다.' },
  { tier: 2, id: 'fork2', name: '두 갈래 포크', mode: 'multi', picks: 2, damage: 1, cd: 0.4, radius: 34, unlockSeason: 1,
    cost: 150, tip: '끝 두 개로 가까운 생물 두 마리를 동시에 찌릅니다.' },
  { tier: 3, id: 'fork3', name: '세 갈래 포크', mode: 'multi', picks: 3, damage: 1.2, cd: 0.5, radius: 40, unlockSeason: 1,
    cost: 480, tip: '세 갈래 끝이 세 마리를 함께 찌릅니다.' },
  { tier: 4, id: 'fork4', name: '네 갈래 포크', mode: 'multi', picks: 4, damage: 1.4, cd: 0.58, radius: 46, unlockSeason: 1,
    cost: 1200, tip: '네 갈래 끝으로 네 마리를 한 번에 찌릅니다.' },
  { tier: 5, id: 'spoon', name: '수저', mode: 'wedge', damage: 2.6, cd: 0.68, radius: 58, arc: 1.5, unlockSeason: 1,
    cost: 2600, tip: '수저로 크게 훑어 부채꼴 안의 생물을 모두 칩니다.' },
  { tier: 6, id: 'spatula', name: '주걱', mode: 'circle', damage: 3.4, cd: 0.8, radius: 76, knock: 90, unlockSeason: 1,
    cost: 5400, tip: '주걱으로 내리쳐 넓은 원 안을 날려 버립니다.' },
  { tier: 7, id: 'swatter', name: '파리채', mode: 'circle', damage: 4.6, cd: 0.95, radius: 92, unlockSeason: 1,
    cost: 11000, tip: '파리채 머리로 탁! 넓게 내리칩니다.' },
  { tier: 8, id: 'sneaker', name: '운동화', mode: 'circle', damage: 7, cd: 1.15, radius: 110, shake: 9, unlockSeason: 1,
    cost: 21000, tip: '운동화로 쿵! 화면이 흔들릴 만큼 큰 충격을 줍니다.' },
  { tier: 9, id: 'spray', name: '스프레이', mode: 'mist', damage: 2.6, cd: 1.05, radius: 78, cloudLife: 3.2, unlockSeason: 1,
    antiAir: true, cost: 39000, tip: '뿌려 둔 안개가 남아 생물을 계속 약하게 만듭니다.' },
  { tier: 10, id: 'flame', name: '화염방사기', mode: 'beam', beam: 'cone', damage: 4.2, cd: 0.16, unlockSeason: 1,
    radius: 130, arc: 1.05, burn: 1.1, antiAir: true, cost: 68000, tip: '부채꼴 불꽃을 계속 뿜어 태웁니다.' },
  { tier: 11, id: 'laser', name: '레이저', mode: 'beam', beam: 'line', damage: 3.2, cd: 0.1, unlockSeason: 1,
    radius: 185, halfWidth: 13, antiAir: true, cost: 116000, tip: '직선 광선이 지나가는 길의 생물을 모두 태웁니다.' },
  { tier: 12, id: 'vacuum', name: '청소기', mode: 'beam', beam: 'suction', damage: 8.5, cd: 0.12, unlockSeason: 1,
    radius: 158, pull: 210, execute: 0.32, antiAir: true, cost: 186000,
    tip: '생물을 빨아들이며 갈아 버립니다. 약해진 생물은 통째로 빨려 들어가요.' },

  /* 시즌 2 · 바퀴의 밤 — 날아오르는 바퀴를 잡는 세 도구 */
  { tier: 13, id: 'zap', name: '전기충격기', mode: 'chain', damage: 45, cd: 0.55, radius: 92,
    chainCount: 3, chainRange: 88, antiAir: true, unlockSeason: 2, cost: 240000,
    tip: '한 마리를 찌르면 파란 전류가 옆의 세 마리까지 연쇄로 흐릅니다. 날아오른 바퀴에도 닿아요.' },
  { tier: 14, id: 'trap', name: '끈끈이트랩', mode: 'trap', damage: 3.4, cd: 1.15, radius: 72, cloudLife: 4.2,
    slow: 0.42, rootT: 0.9, unlockSeason: 2, cost: 320000,
    tip: '끈끈한 판을 깔아 지나가는 생물을 붙잡습니다. 붙은 동안은 거의 움직이지 못해요.' },
  { tier: 15, id: 'freeze', name: '냉동스프레이', mode: 'beam', beam: 'cone', damage: 34, cd: 0.42, radius: 122,
    arc: 0.95, freeze: 1.5, antiAir: true, unlockSeason: 2, cost: 430000,
    tip: '차가운 안개를 뿜어 얼립니다. 나는 바퀴벌레는 얼어서 바닥으로 떨어져요.' },

  /* 시즌 3 · 지네의 틈 — 균열에 숨는 지네를 잡는 세 도구 */
  { tier: 16, id: 'sonic', name: '초음파기', mode: 'pulse', damage: 34, cd: 0.85, radius: 148,
    reveal: 2.6, antiAir: true, unlockSeason: 3, cost: 580000,
    tip: '둥근 충격파가 퍼지며 숨은 생물을 드러내고 균열에서 끌어냅니다.' },
  { tier: 17, id: 'drone', name: '드론', mode: 'drone', damage: 22, cd: 0.34, radius: 190, picks: 2,
    antiAir: true, unlockSeason: 3, cost: 760000,
    tip: '드론이 알아서 가장 붐비는 곳을 찾아 내려찍습니다. 공중의 적도 함께 노려요.' },
  { tier: 18, id: 'plasma', name: '플라즈마 캐논', mode: 'beam', beam: 'line', damage: 62, cd: 0.72, radius: 236,
    halfWidth: 22, antiAir: true, obstaclePower: 3.4, unlockSeason: 3, cost: 980000,
    tip: '굵은 광선이 지나가는 길을 모두 뚫고, 장애물도 한 번에 부숩니다.' },

  /* 시즌 4 · 쥐의 창고 — 상자를 밀고 도망치는 쥐를 잡는 세 도구 */
  { tier: 19, id: 'hook', name: '갈고리 사출기', mode: 'hook', damage: 42, cd: 0.78, radius: 150,
    pullBack: 76, antiAir: true, unlockSeason: 4, cost: 1250000,
    tip: '갈고리가 가장 가까운 쥐를 낚아채 되돌립니다. 구멍으로 도망치던 쥐도 끌려나와요.' },
  { tier: 20, id: 'press', name: '유압 분쇄기', mode: 'circle', damage: 72, cd: 1.35, radius: 132, shake: 14,
    obstaclePower: 5, stun: 0.8, unlockSeason: 4, cost: 1600000,
    tip: '무거운 판이 쿵 내려앉아 넓게 짓누릅니다. 밀려온 상자는 그 자리에서 부서져요.' },
  { tier: 21, id: 'fog', name: '훈증기', mode: 'mist', damage: 9, cd: 1.1, radius: 118, cloudLife: 5.2,
    antiAir: true, slow: 0.7, unlockSeason: 4, cost: 2000000,
    tip: '짙은 연무가 오래 남아 지나가는 쥐를 느리게 만들고 계속 태웁니다.' },
]);

/* Seasons 5-8 keep their weapon slots in the data so the shop and codex grow
   without changing shape. They are marked planned until their art arrives. */
export const PLANNED_WEAPONS = Object.freeze([
  { season: 5, names: ['모기 퇴치 램프', '회오리 선풍기', '초음파 유인기'] },
  { season: 6, names: ['거미줄 절단기', '화염 토치', '접착 제거 스프레이'] },
  { season: 7, names: ['외피 균열 드릴', '해독 주사기', '충격 해머'] },
  { season: 8, names: ['분열 억제기', '보호막 파쇄기', '괴생물 격리장'] },
]);

/* -------------------------------------------------------------- obstacles -- */

export const OBSTACLES = Object.freeze([
  { id: 'rock', name: '돌', hp: 0, size: 86, hide: true, hideRadius: 46, weight: 22,
    note: '단단해서 부술 수 없지만, 생물이 뒤에 숨을 수 있어요.' },
  { id: 'leaf', name: '나뭇잎', hp: 7, size: 70, hide: true, hideRadius: 40, weight: 26,
    note: '아래에 생물이 숨죠. 몇 번 때리면 치울 수 있어요.' },
  { id: 'crate', name: '상자', hp: 26, size: 84, hide: true, hideRadius: 52, weight: 18,
    note: '생물이 상자 안으로 숨습니다. 오래 때려야 부서져요.' },
  { id: 'crumb', name: '음식물', hp: 12, size: 52, hide: false, lure: 130, weight: 20,
    note: '생물이 모여듭니다. 몰려올 때 크게 쓸어 버리세요.' },
  { id: 'hole', name: '구멍', hp: 24, size: 76, hide: false, spawner: true, weight: 14,
    note: '생물이 계속 올라옵니다. 막아 두면 나오지 않아요.' },
  { id: 'counter', name: '찬장', hp: 40, size: 96, hide: true, hideRadius: 60, weight: 20,
    note: '싱크대 아래 찬장. 바퀴벌레가 밑으로 숨고, 세게 때리면 뜯겨요.' },
  { id: 'slab', name: '돌판', hp: 34, size: 88, hide: true, hideRadius: 54, weight: 20,
    note: '축축한 돌판. 지네가 아래로 들어가 몸을 숨깁니다.' },
]);

export const obstacleById = id => OBSTACLES.find(o => o.id === id);

/* ----------------------------------------------------------------- seasons -- */

/*
 * A season is everything that changes between acts: its five species, its boss,
 * its stage table, the hazard its creatures use and the props on its floor.
 * `requires` names the season whose boss clear opens this one. The four later
 * slots are visible in the panel but stay `planned` until their art is built.
 */
export const SEASONS = Object.freeze([
  {
    id: 'ants', index: 1, name: '시즌 1 · 개미의 뜰', short: '개미', theme: 'garden', requires: null,
    speciesLabel: '개미 5종', bossLabel: '여왕개미',
    intro: '마당 나무바닥에 개미가 올라왔어요. 도구를 들고 한 마리부터 쫓아내세요.',
    hazard: { kind: 'none', label: '돌과 나뭇잎', detail: '돌·나뭇잎·상자가 공격을 막고, 개미굴에서 계속 올라옵니다.' },
    obstacles: [
      { id: 'rock', weight: 22 }, { id: 'leaf', weight: 26 }, { id: 'crate', weight: 18 },
      { id: 'crumb', weight: 20 }, { id: 'hole', weight: 14 },
    ],
    species: [
      { id: 'ant1', name: '꼬마개미', rig: 'ant', size: 26, hp: 3, speed: 54, gold: 2, radius: 0.4, points: 1,
        note: '돌 틈에서 가장 먼저 나오는 작은 일개미. 바늘 두세 번이면 쓰러져요.' },
      { id: 'ant2', name: '붉은개미', rig: 'ant', size: 35, hp: 9, speed: 58, gold: 5, radius: 0.4, points: 3,
        note: '붉은 갑각이 빠른 일개미. 초소형보다 두 배 넘게 단단해요.' },
      { id: 'ant3', name: '검은개미', rig: 'ant', size: 46, hp: 22, speed: 47, gold: 12, radius: 0.4, points: 7,
        note: '큰 턱을 앞세운 검은 일개미. 물리기 전에 먼저 치세요.' },
      { id: 'ant4', name: '털보개미', rig: 'ant', size: 59, hp: 48, speed: 42, gold: 24, radius: 0.4, points: 15,
        note: '온몸에 뻣뻣한 털이 난 큰 개미. 잘 죽지 않아요.' },
      { id: 'ant5', name: '장수개미', rig: 'ant', size: 74, hp: 96, speed: 36, gold: 44, radius: 0.4, points: 30,
        note: '갑옷 같은 껍질을 두른 거대 일개미. 탄탄한 무기가 필요해요.' },
    ],
    boss: {
      id: 'queen', name: '여왕개미', rig: 'ant', size: 103, speed: 26, gold: 900, radius: 0.36, points: 350,
      note: '굵은 배에 알을 품은 여왕. 일개미 떼를 데리고 나옵니다.',
      hpBase: 4500, hpPerLevel: 1900,
      ai: { timeLimit: 100, escortEvery: 2.3, escortCap: 14, chargeEvery: 6 },
    },
    stages: [
      { at: 0, weights: [100], concurrent: 1, rate: 1 },
      { at: 150, weights: [55, 45], concurrent: 1.15, rate: 1.12 },
      { at: 1500, weights: [24, 44, 32], concurrent: 1.32, rate: 1.28 },
      { at: 9000, weights: [9, 28, 41, 22], concurrent: 1.55, rate: 1.5 },
      { at: 32000, weights: [3, 11, 29, 36, 21], concurrent: 1.95, rate: 1.85 },
      { at: 80000, weights: [9, 13, 21, 26, 31], concurrent: 2.6, rate: 2.2 },
    ],
    concurrentCap: [40, 64, 96, 150, 230, 320],
    queenUnlock: 150000,
  },
  {
    id: 'roaches', index: 2, name: '시즌 2 · 바퀴의 밤', short: '바퀴벌레', theme: 'sink', requires: 'ants',
    speciesLabel: '바퀴벌레 5종', bossLabel: '여왕바퀴벌레',
    intro: '싱크대 아래에서 바퀴가 나왔어요. 찬장 밑으로 숨고, 갑자기 날아오릅니다.',
    hazard: { kind: 'fly', label: '가구 은신 · 비행', detail: '찬장·상자 밑으로 숨고, 일정 시간마다 날개를 펴고 날아올라 지상 도구를 피합니다.',
      flyChance: 0.5, flyTime: [0.9, 1.7], flySpeed: 1.8 },
    obstacles: [
      { id: 'counter', weight: 26 }, { id: 'crate', weight: 20 }, { id: 'crumb', weight: 24 },
      { id: 'hole', weight: 16 }, { id: 'rock', weight: 8 },
    ],
    species: [
      { id: 'roach1', name: '꼬마바퀴', rig: 'roach', size: 24, hp: 5, speed: 64, gold: 3, radius: 0.42, points: 3,
        note: '갓 깨어난 작은 바퀴. 날개가 없어 날지는 못하지만 아주 빠릅니다.' },
      { id: 'roach2', name: '독일바퀴', rig: 'roach', size: 33, hp: 14, speed: 70, gold: 7, radius: 0.42, points: 6,
        note: '등에 두 줄무늬가 있는 바퀴. 부엌에서 가장 흔하고 빠릅니다.' },
      { id: 'roach3', name: '검은바퀴', rig: 'roach', size: 44, hp: 30, speed: 60, gold: 15, radius: 0.42, points: 13,
        note: '윤기 나는 갈색 날개를 가진 바퀴. 위협을 느끼면 날아오릅니다.' },
      { id: 'roach4', name: '붉은바퀴', rig: 'roach', size: 57, hp: 60, speed: 52, gold: 30, radius: 0.42, points: 26,
        note: '갑각 테두리가 밝은 큰 바퀴. 잘 날고 잘 도망칩니다.' },
      { id: 'roach5', name: '왕바퀴', rig: 'roach', size: 72, hp: 118, speed: 44, gold: 54, radius: 0.44, points: 50,
        note: '두꺼운 갑옷을 두른 거대 바퀴. 날아오르면 지상 도구는 닿지 않아요.' },
    ],
    boss: {
      id: 'queenroach', name: '여왕바퀴벌레', rig: 'roach', size: 108, speed: 30, gold: 1500, radius: 0.36, points: 450,
      note: '배에 알집을 단 여왕. 수많은 바퀴를 불러내고, 크게 날아올라 공격을 피합니다.',
      hpBase: 18000, hpPerLevel: 3000,
      ai: { timeLimit: 100, escortEvery: 2, escortCap: 18, chargeEvery: 5.2 },
    },
    stages: [
      { at: 0, weights: [100], concurrent: 1, rate: 1 },
      { at: 160, weights: [55, 45], concurrent: 1.14, rate: 1.1 },
      { at: 1600, weights: [24, 44, 32], concurrent: 1.3, rate: 1.26 },
      { at: 9500, weights: [9, 28, 41, 22], concurrent: 1.52, rate: 1.48 },
      { at: 33000, weights: [3, 11, 29, 36, 21], concurrent: 1.9, rate: 1.82 },
      { at: 82000, weights: [9, 13, 21, 26, 31], concurrent: 2.55, rate: 2.16 },
    ],
    concurrentCap: [40, 64, 96, 150, 230, 320],
    queenUnlock: 120000,
  },
  {
    id: 'centipedes', index: 3, name: '시즌 3 · 지네의 틈', short: '지네', theme: 'crack', requires: 'roaches',
    speciesLabel: '지네 5종', bossLabel: '거대지네',
    intro: '축축한 틈에서 지네가 기어 나왔어요. 바닥 균열로 숨으며 공격을 피합니다.',
    hazard: { kind: 'crack', label: '바닥 균열 · 회피', detail: '바닥에 균열이 벌어지고, 지네가 균열이나 돌판 밑으로 들어가 잠깐 사라집니다.',
      crackEvery: [7, 12], crackLife: 13, diveChance: 0.45, diveTime: [1.1, 1.9], dashChance: 0.16 },
    obstacles: [
      { id: 'slab', weight: 26 }, { id: 'rock', weight: 20 }, { id: 'leaf', weight: 18 },
      { id: 'hole', weight: 14 }, { id: 'crumb', weight: 14 },
    ],
    species: [
      { id: 'cent1', name: '꼬마지네', rig: 'centipede', size: 30, hp: 6, speed: 70, gold: 4, radius: 0.3, points: 4,
        note: '마디가 잘고 발이 빠른 작은 지네. 균열에 숨는 솜씨가 좋아요.' },
      { id: 'cent2', name: '붉은지네', rig: 'centipede', size: 42, hp: 17, speed: 72, gold: 8, radius: 0.3, points: 9,
        note: '붉은 마디가 이어지는 지네. 몸을 크게 휘저으며 달아납니다.' },
      { id: 'cent3', name: '노란다리지네', rig: 'centipede', size: 54, hp: 36, speed: 64, gold: 17, radius: 0.3, points: 19,
        note: '마디마다 노란 테가 있는 지네. 균열을 따라 순간이동하듯 사라집니다.' },
      { id: 'cent4', name: '검은왕지네', rig: 'centipede', size: 68, hp: 74, speed: 56, gold: 33, radius: 0.3, points: 38,
        note: '검푸른 갑판이 이어진 큰 지네. 돌판 아래로 파고듭니다.' },
      { id: 'cent5', name: '털보지네', rig: 'centipede', size: 82, hp: 146, speed: 47, gold: 60, radius: 0.3, points: 75,
        note: '마디마다 뻣뻣한 털이 난 거대 지네. 잘 맞지 않아요.' },
    ],
    boss: {
      id: 'queencent', name: '거대지네', rig: 'centipede', size: 124, speed: 34, gold: 2100, radius: 0.28, points: 600,
      note: '몸길이가 화면을 가로지르는 거대 지네. 균열 속을 자유롭게 오갑니다.',
      hpBase: 27000, hpPerLevel: 3900,
      ai: { timeLimit: 100, escortEvery: 2.6, escortCap: 12, chargeEvery: 7 },
    },
    stages: [
      { at: 0, weights: [100], concurrent: 1, rate: 1 },
      { at: 180, weights: [55, 45], concurrent: 1.13, rate: 1.08 },
      { at: 1800, weights: [24, 44, 32], concurrent: 1.28, rate: 1.24 },
      { at: 10500, weights: [9, 28, 41, 22], concurrent: 1.5, rate: 1.46 },
      { at: 36000, weights: [3, 11, 29, 36, 21], concurrent: 1.86, rate: 1.8 },
      { at: 88000, weights: [9, 13, 21, 26, 31], concurrent: 2.5, rate: 2.12 },
    ],
    concurrentCap: [40, 64, 96, 150, 230, 320],
    queenUnlock: 130000,
  },
  {
    id: 'rats', index: 4, name: '시즌 4 · 쥐의 창고', short: '쥐', theme: 'warehouse', requires: 'centipedes',
    speciesLabel: '쥐 5종', bossLabel: '대왕쥐',
    intro: '창고 뒤에서 쥐가 나왔어요. 상자를 밀어 공격을 막고 구멍으로 도망칩니다.',
    hazard: { kind: 'push', label: '상자 밀기 · 구멍 도주', detail: '쥐가 상자를 밀어 방패로 쓰고, 위험하면 쥐구멍으로 숨어버립니다.',
      pushEvery: [3.5, 6.5], pushSpeed: 46, escapeChance: 0.4, escapeTime: [1.4, 2.4] },
    obstacles: [
      { id: 'crate', weight: 30 }, { id: 'crumb', weight: 24 }, { id: 'hole', weight: 22 },
      { id: 'rock', weight: 12 }, { id: 'slab', weight: 12 },
    ],
    species: [
      { id: 'rat1', name: '새끼쥐', rig: 'rat', size: 30, hp: 8, speed: 60, gold: 5, radius: 0.4, points: 5,
        note: '아직 어린 쥐. 몸집은 작지만 재빠르게 구멍으로 달아납니다.' },
      { id: 'rat2', name: '들쥐', rig: 'rat', size: 42, hp: 22, speed: 64, gold: 10, radius: 0.4, points: 11,
        note: '갈색 털의 들쥐. 상자를 밀어 몸을 가립니다.' },
      { id: 'rat3', name: '회색쥐', rig: 'rat', size: 55, hp: 46, speed: 56, gold: 21, radius: 0.4, points: 24,
        note: '회색 털이 거친 창고 쥐. 잘 물고 잘 도망칩니다.' },
      { id: 'rat4', name: '뚱뚱한 쥐', rig: 'rat', size: 68, hp: 94, speed: 48, gold: 40, radius: 0.42, points: 48,
        note: '창고 음식을 다 먹고 살이 찐 쥐. 느리지만 아주 단단합니다.' },
      { id: 'rat5', name: '창고왕쥐', rig: 'rat', size: 82, hp: 180, speed: 42, gold: 72, radius: 0.42, points: 92,
        note: '창고를 지키는 우두머리 쥐. 상자를 밀어 방패로 만듭니다.' },
    ],
    boss: {
      id: 'queenrat', name: '대왕쥐', rig: 'rat', size: 128, speed: 30, gold: 2800, radius: 0.36, points: 780,
      note: '창고 아래를 지배하는 거대한 쥐. 상자를 밀어 공격을 막고 구멍으로 피합니다.',
      hpBase: 36000, hpPerLevel: 4800,
      ai: { timeLimit: 100, escortEvery: 1.9, escortCap: 20, chargeEvery: 5 },
    },
    stages: [
      { at: 0, weights: [100], concurrent: 1, rate: 1 },
      { at: 200, weights: [55, 45], concurrent: 1.12, rate: 1.06 },
      { at: 2000, weights: [24, 44, 32], concurrent: 1.26, rate: 1.22 },
      { at: 11500, weights: [9, 28, 41, 22], concurrent: 1.48, rate: 1.44 },
      { at: 39000, weights: [3, 11, 29, 36, 21], concurrent: 1.82, rate: 1.78 },
      { at: 94000, weights: [9, 13, 21, 26, 31], concurrent: 2.45, rate: 2.08 },
    ],
    concurrentCap: [40, 64, 96, 150, 230, 320],
    queenUnlock: 145000,
  },
  /* 다음 단계에서 만들 시즌. 패널에는 자리와 예고만 남긴다. */
  {
    id: 'mosquitoes', index: 5, name: '시즌 5 · 모기의 밤', short: '모기', theme: 'pond', requires: 'rats', planned: true,
    speciesLabel: '모기 5종', bossLabel: '여왕모기',
    intro: '바람을 타고 불규칙하게 나는 모기. 다음 단계에서 준비 중이에요.',
    hazard: { kind: 'wind', label: '불규칙 비행 · 바람', detail: '바람에 밀리며 갑자기 방향을 바꿔 날아다닙니다.' },
    obstacles: [], species: [], boss: null, stages: [], concurrentCap: [], queenUnlock: 0,
  },
  {
    id: 'spiders', index: 6, name: '시즌 6 · 거미의 그물', short: '거미', theme: 'attic', requires: 'mosquitoes', planned: true,
    speciesLabel: '거미 5종', bossLabel: '거미여왕',
    intro: '거미줄이 도구와 조수의 움직임을 묶습니다. 다음 단계에서 준비 중이에요.',
    hazard: { kind: 'web', label: '거미줄 속박', detail: '거미줄에 걸리면 공격 속도와 조수 움직임이 느려집니다.' },
    obstacles: [], species: [], boss: null, stages: [], concurrentCap: [], queenUnlock: 0,
  },
  {
    id: 'scorpions', index: 7, name: '시즌 7 · 전갈의 사막', short: '전갈', theme: 'sand', requires: 'spiders', planned: true,
    speciesLabel: '전갈 5종', bossLabel: '황제전갈',
    intro: '단단한 외피와 독침을 가진 전갈. 다음 단계에서 준비 중이에요.',
    hazard: { kind: 'venom', label: '외피 방어 · 독', detail: '단단한 외피로 피해를 줄이고, 독으로 조수를 잠시 마비시킵니다.' },
    obstacles: [], species: [], boss: null, stages: [], concurrentCap: [], queenUnlock: 0,
  },
  {
    id: 'mutants', index: 8, name: '시즌 8 · 괴생물의 둥지', short: '괴생물', theme: 'nest', requires: 'scorpions', planned: true,
    speciesLabel: '괴생물 5종', bossLabel: '괴생물의 어미',
    intro: '분열하고 되살아나는 괴생물. 다음 단계에서 준비 중이에요.',
    hazard: { kind: 'mutate', label: '분열 · 재생 · 보호막', detail: '몸이 갈라지고 체력을 되찾고, 보호막을 새로 만듭니다.' },
    obstacles: [], species: [], boss: null, stages: [], concurrentCap: [], queenUnlock: 0,
  },
]);

export const PLAYABLE_SEASONS = SEASONS.filter(s => !s.planned);
export const seasonById = id => SEASONS.find(s => s.id === id) || SEASONS[0];
export const seasonIndex = id => Math.max(0, SEASONS.findIndex(s => s.id === id));
export const nextSeason = id => SEASONS.find(s => s.requires === id && !s.planned) || null;

export function seasonUnlocked(profile, seasonId) {
  const season = seasonById(seasonId);
  if (season.planned) return false;
  if (!season.requires) return true;
  return profile?.seasons?.[season.requires]?.cleared === true;
}

/* -------------------------------------------------------------- aliases -- */

/* Season 1 keeps its plain names for the art baker and the older call sites. */
export const SPECIES = SEASONS[0].species;
export const QUEEN = SEASONS[0].boss;
export const STAGES = SEASONS[0].stages;
export const QUEEN_UNLOCK = SEASONS[0].queenUnlock;
export const CONCURRENT_CAP = SEASONS[0].concurrentCap;
export const BOSS = { timeLimit: 100, escortEvery: 2.3, escortCap: 14 };

export const SPECIES_TINT = Object.freeze([
  'rgba(255,236,214,0)', 'rgba(255,214,200,0)', 'rgba(206,226,255,0)',
  'rgba(255,226,196,0)', 'rgba(196,214,255,0)',
]);


/* ------------------------------------------------------------ achievements -- */

export const ACHIEVEMENTS = Object.freeze([
  { id: 'first', name: '첫 사냥', desc: '생물 한 마리를 쫓아냈어요.' },
  { id: 'kills100', name: '백 마리', desc: '생물 100마리를 쫓아냈어요.' },
  { id: 'kills1000', name: '천 마리', desc: '생물 1,000마리를 쫓아냈어요.' },
  { id: 'kills10000', name: '만 마리', desc: '생물 10,000마리를 쫓아냈어요.' },
  { id: 'combo50', name: '연속 50', desc: '한 번에 50마리를 이어 잡았어요.' },
  { id: 'golden', name: '황금 생물', desc: '황금 생물을 잡았어요.' },
  { id: 'golden10', name: '황금 사냥꾼', desc: '황금 생물 10마리를 잡았어요.' },
  { id: 'helper2', name: '둘도 없는 조수', desc: '조수 두 명을 고용했어요.' },
  { id: 'weapon12', name: '청소기까지', desc: '12단계 무기 청소기를 들었어요.' },
  { id: 'weapon15', name: '야간 장비', desc: '15단계 냉동스프레이를 들었어요.' },
  { id: 'weapon18', name: '균열 돌파', desc: '18단계 플라즈마 캐논을 들었어요.' },
  { id: 'weapon21', name: '창고 정리', desc: '21단계 훈증기를 들었어요.' },
  { id: 'queen', name: '여왕개미 퇴치', desc: '여왕개미를 물리쳤어요.' },
  { id: 'season1', name: '시즌 1 완료', desc: '개미의 뜰을 정리했어요.' },
  { id: 'queenroach', name: '여왕바퀴 퇴치', desc: '여왕바퀴벌레를 물리쳤어요.' },
  { id: 'season2', name: '시즌 2 완료', desc: '바퀴의 밤을 정리했어요.' },
  { id: 'queencent', name: '거대지네 퇴치', desc: '거대지네를 물리쳤어요.' },
  { id: 'season3', name: '시즌 3 완료', desc: '지네의 틈을 정리했어요.' },
  { id: 'queenrat', name: '대왕쥐 퇴치', desc: '대왕쥐를 물리쳤어요.' },
  { id: 'season4', name: '시즌 4 완료', desc: '쥐의 창고를 정리했어요.' },
  { id: 'airshot', name: '공중 요격', desc: '날아오른 바퀴벌레를 공중에서 잡았어요.' },
  { id: 'crackshot', name: '균열 저지', desc: '균열로 숨기 전에 지네를 잡았어요.' },
  { id: 'boxbreak', name: '상자 분쇄', desc: '쥐가 민 상자를 부쉈어요.' },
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
  return weaponAt(tier).cost;
}

/*
 * 경험치: 한 마리를 쫓아낼 때마다 그 생물의 포인트만큼 경험치가 쌓입니다.
 * 항목마다 필요 경험치가 있고, 가득 찬 뒤 레벨 업을 누르면 남는 경험치는
 * 이월하지 않고 0부터 다시 쌓습니다.
 */
export function trackExpNeed(kind, level) {
  const t = TRACKS[kind];
  if (!t?.expBase) return Infinity;
  return Math.round(t.expBase * t.expGrowth ** Math.max(0, level - 1));
}

export function huntExpNeed(level) {
  return Math.round(HUNT.expBase * HUNT.expGrowth ** Math.max(0, level - 1));
}

export function weaponAt(tier) {
  return WEAPONS[clamp(tier, 1, WEAPONS.length) - 1];
}

/* A tier opens with its season; tiers 1-12 belong to season 1. */
export function weaponSeason(tier) {
  return weaponAt(tier).unlockSeason || 1;
}

export function runSeconds(huntLevel) {
  return HUNT.startSeconds + HUNT.secondsPerLevel * (huntLevel - 1);
}

export function huntSpeedFactor(huntLevel) {
  return 1 + HUNT.speedPerLevel * (huntLevel - 1);
}

export function concurrentTarget(huntLevel, stageIndex, season = SEASONS[0]) {
  const stages = season.stages?.length ? season.stages : SEASONS[0].stages;
  const caps = season.concurrentCap?.length ? season.concurrentCap : SEASONS[0].concurrentCap;
  const base = HUNT.startConcurrent + HUNT.concurrentPerLevel * (huntLevel - 1);
  const stage = stages[Math.min(stages.length - 1, stageIndex)] || stages[0];
  const cap = caps[Math.min(caps.length - 1, stageIndex)] || 40;
  return Math.round(clamp(base * stage.concurrent, 1, cap));
}

export function stageIndexFor(killsSeason, stages = STAGES) {
  let index = 0;
  for (let i = 0; i < stages.length; i += 1) if (killsSeason >= stages[i].at) index = i;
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

/* Everything the battle math needs from the profile's upgrades, resolved once. */
export function combatStats(profile) {
  const t = profile?.tracks || {};
  const lv = key => Math.max(0, Math.min(TRACKS[key]?.max ?? 0, t[key] || 0));
  return {
    power: lv('power'), speed: lv('speed'), range: lv('range'),
    critChance: Math.min(0.6, lv('crit') * TRACKS.crit.step),
    critMul: 1.5 + lv('critDmg') * TRACKS.critDmg.step,
    goldMul: 1 + lv('gold') * TRACKS.gold.step,
    comboMul: 1 + lv('combo') * TRACKS.combo.step,
    breakMul: 1 + lv('break') * TRACKS.break.step,
    luckyMul: 1 + lv('lucky') * TRACKS.lucky.step,
    synergy: 1 + lv('synergy') * TRACKS.synergy.step,
    airMul: 1 + lv('air') * TRACKS.air.step,
    airClip: lv('air') >= 5,
    detect: Math.min(1, lv('detect') * TRACKS.detect.step),
    crackMul: 1 + lv('crack') * TRACKS.crack.step,
    chainChance: Math.min(0.6, lv('chain') * TRACKS.chain.step),
    smashMul: 1 + lv('smash') * TRACKS.smash.step,
    pursuitMul: 1 + lv('pursuit') * TRACKS.pursuit.step,
  };
}

/* Attack values for one weapon tier at the given upgrade levels. */
export function attackOf(tier, { powerLev = 0, speedLev = 0, rangeLev = 0, huntLevel = 1, cdFactor = 1 } = {}) {
  const w = weaponAt(tier);
  const damage = w.damage * ATTACK.damageScale * (1 + TRACKS.power.step * powerLev);
  const cd = (w.cd * ATTACK.intervalScale / (1 + TRACKS.speed.step * speedLev) / huntSpeedFactor(huntLevel)) * cdFactor;
  const radius = w.radius * (1 + TRACKS.range.step * rangeLev);
  const attack = { ...w, damage, cd, radius };
  /* 화염의 지속 피해도 같은 배율로 키워 태우는 피해가 반으로 줄지 않게 한다. */
  if (w.burn) attack.burn = w.burn * ATTACK.damageScale;
  return attack;
}

export function dpsOf(attack, targets = 1) {
  if (attack.mode === 'multi') return (attack.damage * attack.picks) / attack.cd;
  if (attack.mode === 'chain') return (attack.damage * (1 + (attack.chainCount || 0) * 0.6)) / attack.cd;
  if (attack.mode === 'beam') return attack.damage / attack.cd;
  if (attack.mode === 'mist') return (attack.damage * attack.cloudLife) / attack.cd;
  if (attack.mode === 'trap') return (attack.damage * attack.cloudLife) / attack.cd;
  if (attack.mode === 'pulse') return (attack.damage * 2.4) / attack.cd;
  if (attack.mode === 'drone') return (attack.damage * (attack.picks || 1)) / attack.cd;
  return (attack.damage * targets) / attack.cd;
}

export function queenHp(huntLevel, season = SEASONS[0]) {
  const boss = season.boss || SEASONS[0].boss;
  return Math.round(boss.hpBase + boss.hpPerLevel * huntLevel);
}

export function newProfile(owner = 'guest') {
  const tracks = {};
  for (const key of TRACK_ORDER) tracks[key] = 0;
  const seasons = {};
  for (const s of SEASONS) {
    if (s.planned) continue;
    seasons[s.id] = { kills: 0, cleared: false, bestBoss: null, bossWins: 0 };
  }
  return {
    version: 2, owner, season: 'ants',
    gold: 0, exp: 0, huntLevel: 1,
    weaponTier: 1,
    tracks,
    helpers: [],
    kills: 0, killsSeason: 0, bossWins: 0, goldenKills: 0,
    bestRun: { kills: 0, gold: 0, combo: 0, points: 0 },
    bestCombo: 0,
    monthly: { key: '', points: 0 },
    codex: {},
    achievements: {},
    seasons,
    settings: { bgm: true, sfx: true, haptics: true },
    updatedAt: 0,
  };
}
