/*
 * 개미 사냥 — 화면과 입력. 시뮬레이션은 world.mjs, 그림은 art.mjs가 맡습니다.
 */
import {
  WEAPONS, TRACKS, HUNT, SPECIES, QUEEN, SEASONS, ACHIEVEMENTS, OBSTACLES, STAGES,
  QUEEN_UNLOCK, BOSS, attackOf, dpsOf, huntCost, trackCost, weaponCost, runSeconds,
  concurrentTarget, stageIndexFor, queenHp, HELPER, newProfile,
} from './balance.mjs';
import { createWorld, update as stepWorld, finishRun, bestAim, rngFrom } from './world.mjs';
import { loadArt, art, buildFloor, drawFloor, drawAnt, drawObstacle, drawWeapon, drawHelper, drawAim, drawCloud } from './art.mjs';
import { createFx, updateFx, drawFx, drawBeams, onAttack, onHit, onKill, onObstacleBreak, onSwarm, onBossDown } from './fx.mjs';
import { createAudio } from './audio.mjs';
import { loadProfile, saveProfile } from './storage.mjs';

const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('ko-KR');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TOOL_SFX = ['needle', 'fork', 'fork', 'fork', 'spoon', 'slam', 'slam', 'stomp', 'spray', 'flame', 'laser', 'vacuum'];
/* 월간 게임순위는 매월 1일 01:00(한국 시간)에 새로 시작해요. */
const rankingMonth = (now = Date.now()) => new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
const monthLabel = key => `${Number(key.slice(0, 4))}년 ${Number(key.slice(5, 7))}월`;
const newRunId = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : null);
const SUBMIT_TIMEOUT = 12000;

const el = {
  canvas: $('arena'), hud: $('hud'), gold: $('hud-gold').querySelector('b'), timer: $('hud-timer'),
  kills: $('hud-kills').querySelector('b'), combo: $('combo'), comboN: $('combo').querySelector('b'),
  toast: $('toast'), bossBar: $('boss-bar'), bossFill: $('boss-fill'), bossHp: $('boss-hp'),
  entry: $('entry'), start: $('start'), result: $('result'), sheet: $('sheet'),
  sheetTitle: $('sheet-title'), sheetBody: $('sheet-body'),
  weaponChip: $('weapon-chip'), weaponIcon: $('weapon-icon'), weaponName: $('weapon-name'), weaponDps: $('weapon-dps'),
  dockUpgrade: $('dock-upgrade'), dockCodex: $('dock-codex'),
  entryGold: $('entry-gold'), factTime: $('fact-time'), factConcurrent: $('fact-concurrent'),
  factWeapon: $('fact-weapon'), startRecord: $('start-record'), btnBoss: $('btn-boss'),
  resultEyebrow: $('result-eyebrow'), resultTitle: $('result-title'), resultKills: $('result-kills'),
  resultGold: $('result-gold'), resultCombo: $('result-combo'), resultNote: $('result-note'),
  resultRank: $('result-rank'), ladder: $('ant-ladder'), ladderMonth: $('ant-ladder-month'),
  ladderMe: $('ant-ladder-me'), ladderList: $('ant-ladder-list'),
};

const audio = createAudio();
const fx = createFx();

const state = {
  owner: 'guest', profile: loadProfile('guest'), embedded: window.parent !== window,
  world: null, mode: 'hunt', running: false, paused: false, sheet: null,
  aim: null, active: false, pointerDown: false, last: 0, clock: 0, dpr: 1,
  anims: [], toastTimer: null, comboPop: 0, startedAt: 0, seenAchievements: new Set(),
  width: 390, height: 700, ready: false, guestUsed: false, upgradeTab: 'gear',
  pending: null, retryTimer: 0, ranking: { allowed: false, rows: [] },
};

/* The strike point sits above the finger so the aim ring and tool stay visible. */
const TOUCH_LIFT = { mouse: 0, pen: 46, touch: 62 };

/* ------------------------------------------------------------------ setup -- */

function post(message) {
  if (!state.embedded) return;
  window.parent.postMessage({ source: 'ojjuda-ant-hunter', ...message }, location.origin);
}

function resize() {
  const rect = el.canvas.getBoundingClientRect();
  state.width = Math.max(240, Math.round(rect.width));
  state.height = Math.max(280, Math.round(rect.height));
  state.dpr = Math.min(2, window.devicePixelRatio || 1);
  el.canvas.width = Math.round(state.width * state.dpr);
  el.canvas.height = Math.round(state.height * state.dpr);
  if (art.ready) buildFloor(state.width, state.height);
  else art.floorCache = null;
  if (state.world) {
    state.world.arena.width = state.width;
    state.world.arena.height = state.height;
    for (const ant of state.world.ants) {
      ant.x = clamp(ant.x, 8, state.width - 8);
      ant.y = clamp(ant.y, 8, state.height - 8);
    }
  }
}

function applySettings() {
  audio.apply(state.profile.settings);
}

function toast(text, ms = 1600) {
  el.toast.textContent = text;
  el.toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
}

/* -------------------------------------------------------------- profile -- */

function persist() {
  saveProfile(state.profile);
}

function attackFor(tier, tracks, huntLevel, cdFactor = 1) {
  return attackOf(tier, {
    powerLev: tracks.power, speedLev: tracks.speed, rangeLev: tracks.range, huntLevel, cdFactor,
  });
}

function refreshDock() {
  const p = state.profile;
  const canBuy = canBuyAnything();
  el.dockUpgrade.hidden = !canBuy;
  el.dockUpgrade.parentElement.classList.toggle('alert', canBuy);
  const known = Object.keys(p.codex).length;
  el.dockCodex.textContent = `${Math.min(known, SPECIES.length)}/${SPECIES.length}`;
}

function canBuyAnything() {
  const p = state.profile;
  if (p.huntLevel < HUNT.max && p.gold >= huntCost(p.huntLevel + 1)) return true;
  if (p.weaponTier < WEAPONS.length && p.gold >= weaponCost(p.weaponTier + 1)) return true;
  for (const k of ['power', 'speed', 'range']) if (p.tracks[k] < TRACKS[k].max && p.gold >= trackCost(k, p.tracks[k] + 1)) return true;
  for (let i = p.helpers.length; i < 2; i += 1) if (p.gold >= HELPER.hireCost[i]) return true;
  return false;
}

function refreshStart() {
  const p = state.profile;
  if (!state.running) {
    el.hud.dataset.idle = 'true';
    el.weaponChip.hidden = true;
  }
  const atk = attackFor(p.weaponTier, p.tracks, p.huntLevel);
  el.factTime.textContent = `${runSeconds(p.huntLevel)}초`;
  el.factConcurrent.textContent = `${concurrentTarget(p.huntLevel, stageIndexFor(p.killsSeason))}마리`;
  el.factWeapon.textContent = WEAPONS[p.weaponTier - 1].name;
  el.entryGold.textContent = `${fmt(p.gold)} G`;
  const best = p.bestRun;
  el.startRecord.textContent = best.kills
    ? `최고 기록 ${fmt(best.kills)}마리 · ${fmt(best.gold)} G · 시즌 누적 ${fmt(p.killsSeason)}마리 · 최고 연속 ${fmt(best.combo)}`
    : '첫 사냥이에요. 도구는 자동으로 계속 공격합니다.';
  if (el.ladderMonth) el.ladderMonth.textContent = monthLabel(rankingMonth());
  el.btnBoss.hidden = p.killsSeason < QUEEN_UNLOCK;
  el.btnBoss.textContent = `여왕개미 도전 · 체력 ${fmt(queenHp(p.huntLevel))}`;
  el.weaponIcon.src = `/games/ant-hunter/art/w${String(p.weaponTier).padStart(2, '0')}-${WEAPONS[p.weaponTier - 1].id}.png?v=20261209-ant11`;
  el.weaponName.textContent = WEAPONS[p.weaponTier - 1].name;
  el.weaponDps.textContent = `초당 ${dpsOf(atk, atk.mode === 'multi' ? atk.picks : 1).toFixed(1)}`;
  refreshDock();
}

/* --------------------------------------------------------------- the run -- */

function ensureIdleWorld() {
  if (state.running) return;
  if (!state.idleWorld) {
    state.idleWorld = createWorld({ profile: { ...state.profile, huntLevel: 6 }, arena: { width: state.width, height: state.height }, seed: 77, mode: 'hunt' });
    state.idleWorld.limit = 1e9;
    state.idleWorld.silent = true;
  }
}

function startRun(mode = 'hunt') {
  if (state.running) return;
  state.mode = mode;
  const p = state.profile;
  state.world = createWorld({ profile: { ...p, season: 'ants' }, arena: { width: state.width, height: state.height },
    seed: (Date.now() % 2147483647) ^ (p.kills + 1), mode });
  state.world.silent = false;
  state.aim = null;
  state.active = false;
  state.anims = [];
  fx.parts.length = 0; fx.texts.length = 0; fx.rings.length = 0; fx.beams.length = 0;
  state.running = true;
  state.paused = false;
  state.startedAt = state.clock;
  el.entry.hidden = true;
  el.result.hidden = true;
  setResultRank('');
  closeSheet(true);
  el.hud.dataset.idle = 'false';
  el.weaponChip.hidden = false;
  el.bossBar.hidden = mode !== 'boss';
  audio.startBgm(mode === 'boss' ? 'boss' : 'hunt');
  if (mode === 'boss') audio.play('boss');
  refreshHud(true);
}

function endRun() {
  const world = state.world;
  if (!world) return;
  const result = finishRun(world);
  const p = state.profile;
  state.running = false;
  audio.stopBgm();
  p.gold += result.gold;
  p.kills += result.kills;
  p.killsSeason += result.kills;
  p.seasons.ants.kills += result.kills;
  p.codex = p.codex || {};
  for (const ant of world.ants) {
    if (ant.boss || ant.state !== 'dying') continue;
    const key = SPECIES[ant.sp]?.id;
    if (key) p.codex[key] = (p.codex[key] || 0) + 1;
  }
  if (result.mode === 'boss' && result.outcome === 'clear') {
    p.bossWins += 1;
    p.codex.queen = (p.codex.queen || 0) + 1;
    p.seasons.ants.cleared = true;
    p.seasons.ants.bestBoss = Math.round(result.time);
    audio.play('win');
  } else if (result.mode === 'boss') {
    audio.play('lose');
    const prev = p.seasons.ants.bestBoss;
    if (prev === null) p.seasons.ants.bestBoss = null;
  }
  forceUnlockSeen();
  const golden = world.ants.filter(a => a.golden && a.state === 'dying').length;
  p.goldenKills += golden;
  p.bestCombo = Math.max(p.bestCombo, result.combo);
  if (result.kills > p.bestRun.kills) p.bestRun = { kills: result.kills, gold: result.gold, combo: result.combo };
  else if (result.gold > p.bestRun.gold) p.bestRun.gold = result.gold;
  checkAchievements();
  rememberMonthly(Math.round(result.kills));
  persist();
  showResult(result);
  refreshStart();
  submitRun({ runId: newRunId(), kills: Math.round(result.kills), finishedAt: Date.now() });
  if (!state.embedded && !p.owner) post({ type: 'ojjuda-game-finished', demo: false });
}

function forceUnlockSeen() {
  const p = state.profile;
  if (p.killsSeason >= 150) p.codex.ant2 = p.codex.ant2 || 0;
  if (p.killsSeason >= 1500) p.codex.ant3 = p.codex.ant3 || 0;
  if (p.killsSeason >= 9000) p.codex.ant4 = p.codex.ant4 || 0;
  if (p.killsSeason >= 32000) p.codex.ant5 = p.codex.ant5 || 0;
}

function checkAchievements() {
  const p = state.profile;
  const total = p.kills;
  const unlock = id => {
    if (p.achievements[id]) return;
    p.achievements[id] = true;
    const a = ACHIEVEMENTS.find(x => x.id === id);
    if (a) toast(`업적 · ${a.name}`, 2000);
    audio.play('combo');
  };
  if (total >= 1) unlock('first');
  if (total >= 100) unlock('kills100');
  if (total >= 1000) unlock('kills1000');
  if (total >= 10000) unlock('kills10000');
  if (p.bestCombo >= 50) unlock('combo50');
  if (p.goldenKills >= 1) unlock('golden');
  if (p.goldenKills >= 10) unlock('golden10');
  if (p.helpers.length >= 2) unlock('helper2');
  if (p.weaponTier >= 12) unlock('weapon12');
  if (p.bossWins >= 1) unlock('queen');
  if (p.seasons.ants.cleared) unlock('season1');
}

function showResult(result) {
  const clear = result.mode === 'boss' && result.outcome === 'clear';
  const fail = result.mode === 'boss' && result.outcome !== 'clear';
  el.resultEyebrow.textContent = result.mode === 'boss' ? '여왕개미 도전' : '사냥 결과';
  el.resultTitle.textContent = clear ? '여왕개미를 몰아냈어요!' : fail ? '여왕개미가 버텼어요' : '사냥을 마쳤어요';
  el.resultKills.textContent = fmt(result.kills);
  el.resultGold.textContent = `${fmt(result.gold)} G`;
  el.resultCombo.textContent = fmt(result.combo);
  const p = state.profile;
  if (clear) {
    el.resultNote.textContent = `시즌 1을 정리했습니다. 이번 도전 ${Math.round(result.time)}초 · 누적 ${fmt(p.bossWins)}번 퇴치.`;
  } else if (fail) {
    el.resultNote.textContent = `남은 체력 ${fmt(result.queenLeft)}. 무기와 공격력을 더 키워 다시 도전해 보세요.`;
  } else if (p.killsSeason >= QUEEN_UNLOCK) {
    el.resultNote.textContent = '여왕개미가 나타났어요. 시작 화면에서 도전해 보세요.';
  } else {
    const next = SPECIES[Math.min(4, stageIndexFor(p.killsSeason))];
    el.resultNote.textContent = `시즌 누적 ${fmt(p.killsSeason)}마리. ${next ? next.name + '까지 조금 더!' : ''}`;
  }
  el.result.hidden = false;
  el.hud.dataset.idle = 'true';
  el.weaponChip.hidden = true;
}

/* ------------------------------------------------------- monthly ranking -- */

function monthlyBest() {
  const p = state.profile;
  if (!p.monthly || p.monthly.key !== rankingMonth()) return 0;
  return Number(p.monthly.kills) || 0;
}

function rememberMonthly(kills) {
  const p = state.profile, key = rankingMonth();
  p.monthly = p.monthly && p.monthly.key === key
    ? { key, kills: Math.max(Number(p.monthly.kills) || 0, kills) }
    : { key, kills };
}

function setResultRank(text) {
  if (el.resultRank) el.resultRank.textContent = text;
}

/* 한 판 점수는 그 판에서 쫓아낸 개미 수예요. 이번 달 최고 기록으로 순위를 정해요. */
function paintLadder(rows) {
  if (!el.ladderMonth) return;
  el.ladderMonth.textContent = monthLabel(rankingMonth());
  el.ladderList.replaceChildren();
  const list = Array.isArray(rows) ? rows.filter(row => row && row.score != null && Number(row.score) > 0) : [];
  if (!state.ranking.allowed) {
    el.ladderMe.textContent = '로그인하면 이번 달 순위와 내 순위를 볼 수 있어요.';
    return;
  }
  const mine = list.find(row => row.me === true);
  const best = monthlyBest();
  if (mine) el.ladderMe.textContent = `내 순위 ${list.indexOf(mine) + 1}위 · ${fmt(Number(mine.score))}마리`;
  else if (best > 0) el.ladderMe.textContent = `이번 달 내 최고 ${fmt(best)}마리 · 10위 안에 들면 여기에 내 순위가 보여요.`;
  else if (list.length) el.ladderMe.textContent = `이번 달 1위 ${fmt(Number(list[0].score))}마리 · 한 판을 마치면 내 기록도 올라가요.`;
  else el.ladderMe.textContent = '이번 달 첫 기록을 남겨 보세요.';
  for (const [index, row] of list.slice(0, 3).entries()) {
    const li = document.createElement('li');
    const place = document.createElement('span');
    place.className = 'place'; place.textContent = `${index + 1}위`;
    const who = document.createElement('span');
    who.className = 'who'; who.textContent = String(row.nick || '손님').slice(0, 14);
    if (row.me === true) {
      li.classList.add('is-me');
      const tag = document.createElement('em'); tag.textContent = '나'; who.append(tag);
    }
    const count = document.createElement('span');
    count.className = 'ant-count'; count.textContent = `${fmt(Number(row.score))}마리`;
    li.append(place, who, count);
    el.ladderList.append(li);
  }
}

function requestLadder() {
  if (!el.ladderMe) return;
  if (!state.embedded) {
    el.ladderList.replaceChildren();
    el.ladderMe.textContent = '오락실에서 열면 이번 달 순위와 내 순위가 보여요.';
    return;
  }
  if (!state.ranking.allowed) { paintLadder(state.ranking.rows); return; }
  el.ladderMe.textContent = '순위를 불러오는 중…';
  post({ type: 'ojjuda-game-ranking' });
}

function submitRun(run) {
  if (!state.embedded || !run || !(run.kills > 0) || !run.runId || !state.ready) return;
  state.pending = run;
  setResultRank('게임순위 등록 중…');
  post({ type: 'ojjuda-game-result', runId: run.runId, score: Math.round(run.kills), completed: true,
    finishedAt: new Date(run.finishedAt).toISOString() });
  clearTimeout(state.retryTimer);
  state.retryTimer = setTimeout(() => {
    if (state.pending?.runId !== run.runId) return;
    state.pending = null;
    setResultRank('게임순위 등록을 다시 시도해 주세요.');
  }, SUBMIT_TIMEOUT);
}

function settleSubmit(ok) {
  clearTimeout(state.retryTimer);
  state.pending = null;
  if (ok) {
    setResultRank(`게임순위 등록 완료 · 이번 달 내 최고 ${fmt(monthlyBest())}마리`);
    if (state.ranking.allowed) requestLadder();
  } else {
    setResultRank('게임순위 등록을 다시 시도해 주세요.');
  }
}

/* ---------------------------------------------------------------- events -- */

function drainEvents() {
  const world = state.world;
  if (!world) return;
  let comboKills = 0;
  for (const ev of world.events) {
    switch (ev.t) {
      case 'attack': spawnAnim(ev); break;
      case 'hit':
        onHit(fx, ev, ev.tier || world.player.attack.tier);
        break;
      case 'kill':
        onKill(fx, ev);
        comboKills += 1;
        if (ev.golden) { audio.play('gold'); audio.buzz(18); toast('황금개미! 값이 열두 배예요', 1500); }
        else audio.play('kill');
        break;
      case 'obstacle-break': onObstacleBreak(fx, ev); audio.play('slam'); break;
      case 'swarm':
        onSwarm(fx, state.width, state.height);
        toast('대규모 습격! 개미 떼가 몰려옵니다', 2200);
        audio.play('boss');
        audio.buzz([12, 40, 12]);
        break;
      case 'escort': break;
      case 'queen-charge':
        toast('여왕개미가 몸을 웅크려요', 1200);
        break;
      case 'boss-down':
        onBossDown(fx);
        audio.buzz([30, 60, 30]);
        break;
      case 'hole-spawn': break;
      default: break;
    }
  }
  world.events.length = 0;
  if (comboKills) state.comboPop += comboKills;
}

function spawnAnim(ev) {
  const atk = ev.attacker === 'helper'
    ? attackOf(ev.tier, { powerLev: 0, speedLev: 0, rangeLev: 0, huntLevel: 1 })
    : state.world.player.attack;
  if (ev.attacker === 'helper' && state.world.helpers.length) {
    const helper = state.world.helpers.find(h => h.attack.tier === ev.tier) || state.world.helpers[0];
    if (helper) state.anims.push({ id: WEAPONS[ev.tier - 1].id, x: ev.x, y: ev.y, dir: ev.dir,
      age: 0, dur: 0.2, scaleHint: 200, helper: true });
  } else {
    state.anims.push({ id: WEAPONS[ev.tier - 1].id, x: ev.x, y: ev.y, dir: ev.dir,
      age: 0, dur: 0.26, scaleHint: 260 });
  }
  onAttack(fx, { ...ev, radius: atk.radius });
  if (ev.mode === 'beam') {
    const tier = WEAPONS[ev.tier - 1];
    fx.beams.push({
      kind: tier.beam, x: ev.x, y: ev.y, dir: ev.dir, len: atk.radius, width: (tier.halfWidth || 12) * 1.4,
      arc: tier.arc || 1, radius: atk.radius, life: 0.13, maxLife: 0.13,
    });
    if (ev.attacker === 'player') audio.play(TOOL_SFX[ev.tier - 1]);
  } else if (ev.attacker === 'player') {
    audio.play(TOOL_SFX[ev.tier - 1]);
    if (ev.tier >= 6) audio.buzz(6);
  }
  if (state.anims.length > 40) state.anims.splice(0, state.anims.length - 40);
}

/* --------------------------------------------------------------- render -- */

function render() {
  const ctx = el.canvas.getContext('2d');
  const w = state.width, h = state.height;
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  if (fx.shake > 0) {
    const s = fx.shake;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawFloor(ctx, w, h);
  const world = state.running ? state.world : state.idleWorld;
  if (world) {
    for (const cloud of world.clouds) drawCloud(ctx, cloud);
    drawBeams(ctx, { clouds: [] }, fx);
    const list = world.ants;
    for (const ant of list) if (!ant.hidden) drawAnt(ctx, ant, state.clock);
    for (const ob of world.obstacles) if (ob.born < ob.warn) drawObstacle(ctx, ob, state.clock);
    for (const ant of list) if (ant.hidden) drawAnt(ctx, ant, state.clock);
    for (const ob of world.obstacles) if (ob.born >= ob.warn) drawObstacle(ctx, ob, state.clock);
    for (const [i, helper] of world.helpers.entries()) drawHelper(ctx, helper, state.clock, i);
    if (state.aim && state.running) drawAim(ctx, state.aim, world.player.attack.radius, state.clock);
    for (const anim of state.anims) drawWeapon(ctx, anim, state.clock);
  }
  drawFx(ctx, fx, true);
  ctx.restore();
  if (fx.flash > 0) {
    ctx.fillStyle = `rgba(255,196,120,${Math.min(0.32, fx.flash * 0.3)})`;
    ctx.fillRect(0, 0, w, h);
  }
}

function refreshHud(force = false) {
  const world = state.world;
  if (!world) return;
  el.gold.textContent = fmt(state.profile.gold + world.goldRun);
  const left = Math.max(0, world.limit - world.time);
  const m = Math.floor(left / 60), s = Math.floor(left % 60);
  el.timer.textContent = `${m}:${String(s).padStart(2, '0')}`;
  el.timer.classList.toggle('warn', left <= 5.5 && world.mode === 'hunt');
  el.kills.textContent = fmt(world.killsRun);
  if (world.mode === 'boss') {
    const queen = world.ants.find(a => a.boss);
    const pct = queen ? Math.max(0, queen.hp / queen.maxHp) : 0;
    el.bossFill.style.width = `${pct * 100}%`;
    el.bossHp.textContent = queen ? fmt(queen.hp) : '0';
  }
  const combo = world.combo;
  if (combo >= 3) {
    el.combo.hidden = false;
    el.comboN.textContent = combo;
    if (state.comboPop > 0) {
      el.combo.classList.remove('pop');
      void el.combo.offsetWidth;
      el.combo.classList.add('pop');
      state.comboPop = 0;
    }
  } else {
    el.combo.hidden = true;
  }
}

/* ----------------------------------------------------------------- loop -- */

function frame(now) {
  const dt = state.last ? Math.min(0.05, (now - state.last) / 1000) : 0.016;
  state.last = now;
  state.clock += dt;
  const workStart = performance.now();
  let world = state.world;
  if (!state.running) {
    ensureIdleWorld();
    world = state.idleWorld;
    world.arena.width = state.width;
    world.arena.height = state.height;
    stepWorld(world, dt, { aim: null, active: false });
    if (world.ants.length > 26) world.ants.splice(0, world.ants.length - 26);
  }
  if (state.running && !state.paused && world) {
    stepWorld(world, dt, { aim: state.aim, active: state.active && !!state.aim });
    drainEvents();
    if (world.ended) endRun();
  }
  for (const anim of state.anims) anim.age += dt;
  state.anims = state.anims.filter(a => a.age < (a.dur || 0.3) * 1.6);
  updateFx(fx, dt);
  render();
  state.frameMs = (state.frameMs || 0) * 0.9 + (performance.now() - workStart) * 0.1;
  state.hudClock = (state.hudClock || 0) + dt;
  if (world && state.running && state.hudClock > 0.1) { state.hudClock = 0; refreshHud(); }
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------------- input -- */

function pointerPos(event) {
  const rect = el.canvas.getBoundingClientRect();
  const sx = state.width / rect.width, sy = state.height / rect.height;
  const lift = TOUCH_LIFT[event.pointerType] ?? 0;
  // Touch aims above the fingertip and always stays inside the play area under the HUD.
  return {
    x: clamp((event.clientX - rect.left) * sx, 8, state.width - 8),
    y: clamp((event.clientY - rect.top) * sy - lift, 8, state.height - 8),
  };
}

function bindInput() {
  const canvas = el.canvas;
  canvas.addEventListener('pointerdown', event => {
    if (!state.running || state.paused) return;
    event.preventDefault();
    try { canvas.setPointerCapture?.(event.pointerId); } catch { /* capture is optional */ }
    state.pointerDown = true;
    state.aim = pointerPos(event);
    state.active = true;
    audio.resume();
  });
  canvas.addEventListener('pointermove', event => {
    if (!state.pointerDown || !state.running) return;
    event.preventDefault();
    state.aim = pointerPos(event);
  });
  const release = event => {
    if (!state.pointerDown) return;
    state.pointerDown = false;
    if (state.running) state.aim = pointerPos(event);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}

/* ---------------------------------------------------------------- sheets -- */

function openSheet(name) {
  state.sheet = name;
  el.sheet.hidden = false;
  if (state.running) state.paused = true;
  el.sheetTitle.textContent = { upgrade: '강화', codex: '도감과 업적', season: '시즌', settings: '설정', pause: '잠시 멈춤' }[name] || '도감';
  renderSheet();
  el.sheetBody.scrollTop = 0;
  audio.play('ui');
}

function closeSheet(silent = false) {
  if (!state.sheet) return;
  state.sheet = null;
  el.sheet.hidden = true;
  if (state.running) state.paused = false;
  if (!silent) audio.play('ui');
}

function renderSheet() {
  const p = state.profile;
  const name = state.sheet;
  if (name === 'upgrade') { renderUpgradeSheet(p); return; }

  if (name === 'codex') {
    const html = [];
    html.push('<p class="sheet-note">쫓아낸 개미의 기록입니다. 처음 만난 개미는 도감에 남아요.</p>');
    html.push('<section class="sheet-section"><h3>개미 5종</h3><div class="dex-grid">');
    const unlockedIndex = stageIndexFor(p.killsSeason);
    SPECIES.forEach((spec, i) => {
      const seen = i <= unlockedIndex || p.codex[spec.id];
      const count = p.codex[spec.id] || 0;
      html.push(`<div class="dex ${seen ? '' : 'unknown'}">
        <img src="/games/ant-hunter/art/ant${i + 1}.png?v=20261209-ant11" alt="">
        <div class="dex-wrap">
          <b>${seen ? spec.name : '아직 모르는 개미'}</b>
          <small>${seen ? spec.note : '시즌 누적 마리가 쌓이면 모습을 드러내요.'}</small>
          ${seen ? `<div class="stat-line"><span>체력 ${spec.hp}</span><span>${spec.gold} G</span></div>` : ''}
          <div class="count">${count ? fmt(count) + '마리' : ''}</div>
        </div></div>`);
    });
    const queenSeen = p.codex.queen || p.killsSeason >= QUEEN_UNLOCK;
    html.push(`<div class="dex ${queenSeen ? '' : 'unknown'}">
      <img src="/games/ant-hunter/art/queen.png?v=20261209-ant11" alt="">
      <div class="dex-wrap"><b>${queenSeen ? QUEEN.name : '아직 모르는 보스'}</b>
      <small>${queenSeen ? QUEEN.note : '시즌 누적 15만 마리를 넘기면 나타나요.'}</small>
      ${queenSeen ? `<div class="stat-line"><span>보스</span><span>${QUEEN.gold} G</span></div>` : ''}
      <div class="count">${p.bossWins ? p.bossWins + '번 퇴치' : ''}</div></div></div>`);
    html.push('</div></section>');
    html.push('<section class="sheet-section"><h3>도구 12단계</h3><div class="weapon-list">');
    WEAPONS.forEach((w, i) => {
      const owned = i + 1 <= p.weaponTier;
      html.push(`<div class="weapon-item ${owned ? 'owned' : 'locked'} ${i + 1 === p.weaponTier ? 'current' : ''}">
        <img src="${weaponSrc(i + 1)}" alt=""><div><b>${i + 1}. ${w.name}</b><small>${w.tip}</small></div></div>`);
    });
    html.push('</div></section>');
    html.push('<section class="sheet-section"><h3>업적</h3>');
    ACHIEVEMENTS.forEach(a => {
      const done = !!p.achievements[a.id];
      html.push(`<div class="ach ${done ? 'done' : ''}"><span class="mark">${done ? '✓' : '·'}</span>
        <div><b>${a.name}</b><small>${a.desc}</small></div></div>`);
    });
    html.push('</section>');
    el.sheetBody.innerHTML = html.join('');
    return;
  }

  if (name === 'season') {
    const html = [];
    html.push('<p class="sheet-note">시즌마다 다른 벌레가 나옵니다. 기록은 시즌별로 남고, 새 시즌이 열려도 지난 기록은 사라지지 않아요.</p>');
    SEASONS.forEach(s => {
      const now = s.id === 'ants';
      const rec = p.seasons.ants;
      html.push(`<div class="season-card ${now ? 'now' : 'locked'}">
        <h4>${s.name}</h4><p>${s.intro}</p>
        <div class="meta"><span>${s.species}</span><span>보스 ${s.boss}</span>${now ? `<span>누적 ${fmt(rec.kills)}마리</span>` : '<span>준비 중</span>'}</div>
        ${now ? `<div class="meta"><span>${rec.cleared ? '완료' : '진행 중'}</span><span>여왕 퇴치 ${p.bossWins}회</span>${rec.bestBoss ? `<span>최단 ${rec.bestBoss}초</span>` : ''}</div>` : ''}
      </div>`);
    });
    html.push('<section class="sheet-section"><h3>시즌 1 성장 단계</h3>');
    STAGES.forEach((stage, i) => {
      const reached = p.killsSeason >= stage.at;
      const names = stage.weights.map((w, idx) => SPECIES[idx].name).join(' · ');
      html.push(`<div class="row ${reached ? '' : 'locked'}"><div class="body"><b>${i + 1}단계 · ${names}</b>
        <small>누적 ${fmt(stage.at)}마리부터 · 동시 ${concurrentTarget(p.huntLevel, i)}마리</small></div>
        <span class="lvl">${reached ? '도달' : fmt(stage.at) + '마리'}</span></div>`);
    });
    html.push(`<div class="row ${p.killsSeason >= QUEEN_UNLOCK ? '' : 'locked'}"><div class="body"><b>여왕개미</b>
      <small>누적 ${fmt(QUEEN_UNLOCK)}마리부터 도전할 수 있어요 · 체력 ${fmt(queenHp(p.huntLevel))}</small></div>
      <span class="lvl">${p.killsSeason >= QUEEN_UNLOCK ? '도전 가능' : fmt(QUEEN_UNLOCK) + '마리'}</span></div>`);
    html.push('</section>');
    el.sheetBody.innerHTML = html.join('');
    return;
  }

  if (name === 'settings') {
    const s = p.settings;
    el.sheetBody.innerHTML = `
      <p class="sheet-note">소리와 진동은 이 기기에만 저장됩니다.</p>
      ${switchRow('bgm', '배경 음악', '사냥할 때 잔잔한 음악이 흐릅니다.', s.bgm)}
      ${switchRow('sfx', '효과음', '도구 소리와 개미를 쫓는 소리입니다.', s.sfx)}
      ${switchRow('haptics', '진동', '큰 도구를 쓸 때 짧게 울립니다.', s.haptics)}
      <button class="danger" id="reset-save" type="button">기록 지우고 처음부터</button>
      <p class="sheet-note" style="margin-top:12px">개미 사냥 · 시즌 1 · 저장 위치: 이 기기 (로그인 계정별)</p>`;
    el.sheetBody.querySelectorAll('.switch').forEach(node => {
      node.addEventListener('click', () => {
        const key = node.dataset.key;
        p.settings[key] = !p.settings[key];
        node.setAttribute('aria-checked', String(p.settings[key]));
        applySettings();
        persist();
        audio.play('ui');
      });
    });
    $('reset-save').addEventListener('click', () => {
      if (!confirm('저장한 골드·강화·도감 기록을 모두 지우고 처음부터 시작할까요?')) return;
      state.profile = newProfile(state.owner);
      applySettings();
      persist();
      el.sheetBody.innerHTML = '<p class="sheet-note">기록을 지웠어요. 처음부터 다시 시작합니다.</p>';
      refreshStart();
      setTimeout(() => closeSheet(true), 900);
    });
    return;
  }

  if (name === 'pause') {
    el.sheetBody.innerHTML = `
      <p class="sheet-note">사냥을 잠시 멈췄어요.</p>
      <button class="btn primary big" id="pause-resume" type="button">계속하기</button>
      <div class="start-sub"><button class="btn ghost" id="pause-upgrade" type="button">강화</button>
      <button class="btn ghost" id="pause-quit" type="button">사냥 그만두기</button></div>`;
    $('pause-resume').addEventListener('click', () => closeSheet());
    $('pause-upgrade').addEventListener('click', () => openSheet('upgrade'));
    $('pause-quit').addEventListener('click', () => {
      closeSheet(true);
      if (state.world) { state.world.ended = true; state.world.outcome = 'quit'; endRun(); }
    });
  }
}

function weaponSrc(tier) {
  const w = WEAPONS[tier - 1];
  return `/games/ant-hunter/art/w${String(tier).padStart(2, '0')}-${w.id}.png?v=20261209-ant11`;
}

/* The upgrade sheet shows one thing at a time: weapons and abilities, or the helpers. */
function renderUpgradeSheet(p) {
  const tab = state.upgradeTab === 'helpers' ? 'helpers' : 'gear';
  const atk = attackFor(p.weaponTier, p.tracks, p.huntLevel);
  const html = [];
  html.push(`<div class="sheet-gold"><span>보유</span><b>${fmt(p.gold)} G</b></div>`);
  html.push(`<div class="seg-tabs" role="tablist">
    <button type="button" role="tab" data-tab="gear" class="${tab === 'gear' ? 'on' : ''}" aria-selected="${tab === 'gear'}">무기 · 능력</button>
    <button type="button" role="tab" data-tab="helpers" class="${tab === 'helpers' ? 'on' : ''}" aria-selected="${tab === 'helpers'}">조수 ${p.helpers.length}/2</button>
  </div>`);

  if (tab === 'gear') {
    html.push('<section class="sheet-section"><h3>사냥 레벨</h3>');
    html.push(upRow({
      title: `사냥 레벨 ${p.huntLevel}`,
      value: `${runSeconds(p.huntLevel)}초`,
      note: p.huntLevel < HUNT.max
        ? `사냥 시간 ${runSeconds(p.huntLevel + 1)}초 · 동시 ${concurrentTarget(p.huntLevel + 1, stageIndexFor(p.killsSeason))}마리`
        : '최고 레벨이에요',
      action: buyButton(p.huntLevel < HUNT.max ? huntCost(p.huntLevel + 1) : null, p.gold, p.huntLevel < HUNT.max, 'upgrade:hunt'),
      progress: p.huntLevel / HUNT.max,
    }));
    html.push('</section>');

    const cur = WEAPONS[p.weaponTier - 1];
    const next = p.weaponTier < WEAPONS.length ? WEAPONS[p.weaponTier] : null;
    html.push('<section class="sheet-section"><h3>무기</h3>');
    html.push(upRow({
      thumb: weaponSrc(p.weaponTier),
      title: `${cur.name} · ${p.weaponTier}단계`,
      value: `초당 ${dpsOf(atk, atk.mode === 'multi' ? atk.picks : 1).toFixed(1)}`,
      note: next ? `다음 ${next.name}` : '마지막 도구예요',
      action: next ? buyButton(weaponCost(p.weaponTier + 1), p.gold, true, 'upgrade:weapon') : '<span class="buy max">최고</span>',
      progress: p.weaponTier / WEAPONS.length,
    }));
    html.push('</section>');

    html.push('<section class="sheet-section"><h3>능력</h3>');
    for (const key of ['power', 'speed', 'range']) {
      const t = TRACKS[key];
      const lv = p.tracks[key];
      const pct = v => `+${(v * t.step * 100).toFixed(0)}%`;
      html.push(upRow({
        title: t.name,
        value: `Lv.${lv} ${pct(lv)}`,
        note: lv < t.max ? `다음 Lv.${lv + 1} ${pct(lv + 1)}` : '최대',
        action: lv < t.max ? buyButton(trackCost(key, lv + 1), p.gold, true, `upgrade:track:${key}`) : '<span class="buy max">최대</span>',
        progress: lv / t.max,
      }));
    }
    html.push('</section>');
  } else {
    html.push('<section class="sheet-section"><h3>조수</h3>');
    if (!p.helpers.length) html.push('<p class="sheet-note">조수는 스스로 몰린 곳을 찾아 공격하고, 사냥 중에 고용해도 바로 합류해요.</p>');
    p.helpers.forEach((helper, i) => {
      const w = WEAPONS[helper.tier - 1];
      const nextW = helper.tier < WEAPONS.length ? WEAPONS[helper.tier] : null;
      const hAtk = attackFor(helper.tier, helper, p.huntLevel, HELPER.cdFactor[i]);
      html.push(`<div class="helper-head"><b>${i + 1}번 조수 · ${w.name}</b><em>초당 ${dpsOf(hAtk, hAtk.mode === 'multi' ? hAtk.picks : 1).toFixed(1)}</em></div>`);
      html.push(upRow({
        thumb: weaponSrc(helper.tier),
        title: nextW ? `무기 → ${nextW.name}` : '무기 최고 단계',
        value: `${helper.tier}단계`,
        note: nextW ? '조수 무기도 따로 올려요' : '더 올릴 무기가 없어요',
        action: nextW ? buyButton(Math.round(weaponCost(helper.tier + 1) * HELPER.weaponFactor), p.gold, true, `upgrade:helperWeapon:${i}`) : '<span class="buy max">최고</span>',
        progress: helper.tier / WEAPONS.length,
      }));
      html.push('<div class="mini-grid">');
      for (const key of ['power', 'speed', 'range']) {
        const lv = helper[key];
        html.push(miniCard({
          label: TRACKS[key].name,
          value: `+${(lv * TRACKS[key].step * 100).toFixed(0)}%`,
          cost: lv < TRACKS[key].max ? Math.round(trackCost(key, lv + 1) * HELPER.costFactor) : null,
          gold: p.gold,
          action: `upgrade:helperTrack:${i}:${key}`,
        }));
      }
      html.push('</div>');
    });
    for (let i = p.helpers.length; i < 2; i += 1) {
      html.push(upRow({
        thumb: `/games/ant-hunter/art/helper${i + 1}.png?v=20261209-ant11`,
        title: `${i + 1}번 조수 고용`,
        value: '미고용',
        note: i === 0 ? '내 공격 속도의 절반으로 시작해요' : '두 번째 조수는 조금 더 빨라요',
        action: buyButton(HELPER.hireCost[i], p.gold, true, `upgrade:helper:${i}`),
        progress: 0,
      }));
    }
    html.push('</section>');
  }
  el.sheetBody.innerHTML = html.join('');
  bindBuy();
  el.sheetBody.querySelectorAll('[data-tab]').forEach(button => {
    button.addEventListener('click', () => { state.upgradeTab = button.dataset.tab; renderSheet(); });
  });
}

function upRow({ thumb, title, value, note, action, progress = 0 }) {
  return `<div class="up-row">
    ${thumb ? `<span class="thumb"><img src="${thumb}" alt=""></span>` : ''}
    <div class="up-main">
      <div class="up-line"><b>${title}</b><em>${value}</em></div>
      ${note ? `<small>${note}</small>` : ''}
      ${progress ? `<div class="track"><i style="width:${Math.min(100, progress * 100)}%"></i></div>` : ''}
    </div>${action || ''}</div>`;
}

function miniCard({ label, value, cost, gold, action }) {
  const maxed = cost === null;
  const can = !maxed && gold >= cost;
  return `<div class="mini"><span>${label}</span><b>${value}</b>${maxed
    ? '<button type="button" disabled class="max">최대</button>'
    : `<button type="button" data-buy="${action}" ${can ? '' : 'disabled'}>${fmt(cost)} G</button>`}</div>`;
}

function row({ thumb, title, sub, action, progress = 0, muted = false, compact = false }) {
  return `<div class="row ${muted ? 'locked' : ''}" style="${compact ? 'padding:7px 10px' : ''}">
    ${thumb ? `<span class="thumb"><img src="${thumb}" alt=""></span>` : ''}
    <div class="body"><b>${title}</b><small>${sub}</small>
      ${progress ? `<div class="track"><i style="width:${Math.min(100, progress * 100)}%"></i></div>` : ''}
    </div>${action || ''}</div>`;
}

function buyButton(cost, gold, enabled, action) {
  if (cost === null) return '<span class="buy max">최대</span>';
  const can = enabled && gold >= cost;
  return `<button class="buy" data-buy="${action}" ${can ? '' : 'disabled'}>${fmt(cost)} G</button>`;
}

function switchRow(key, title, sub, on) {
  return `<div class="switch-row"><div><b>${title}</b><small>${sub}</small></div>
    <button class="switch" type="button" role="switch" data-key="${key}" aria-checked="${on}" aria-label="${title}"><i></i></button></div>`;
}

function bindBuy() {
  el.sheetBody.querySelectorAll('[data-buy]').forEach(button => {
    button.addEventListener('click', () => {
      buy(button.dataset.buy);
    });
  });
}

function buy(action) {
  const p = state.profile;
  const [, kind, a, b] = action.split(':');
  let cost = 0, done = false;
  if (kind === 'hunt' && p.huntLevel < HUNT.max) {
    cost = huntCost(p.huntLevel + 1);
    if (p.gold >= cost) { p.gold -= cost; p.huntLevel += 1; done = true; }
  } else if (kind === 'weapon' && p.weaponTier < WEAPONS.length) {
    cost = weaponCost(p.weaponTier + 1);
    if (p.gold >= cost) { p.gold -= cost; p.weaponTier += 1; done = true; }
  } else if (kind === 'track' && p.tracks[a] < TRACKS[a].max) {
    cost = trackCost(a, p.tracks[a] + 1);
    if (p.gold >= cost) { p.gold -= cost; p.tracks[a] += 1; done = true; }
  } else if (kind === 'helper' && p.helpers.length <= Number(a) && p.helpers.length < 2) {
    cost = HELPER.hireCost[p.helpers.length];
    if (p.gold >= cost) { p.gold -= cost; p.helpers.push({ tier: 1, power: 0, speed: 0, range: 0 }); done = true; }
  } else if (kind === 'helperWeapon' && p.helpers[a] && p.helpers[a].tier < WEAPONS.length) {
    cost = Math.round(weaponCost(p.helpers[a].tier + 1) * HELPER.weaponFactor);
    if (p.gold >= cost) { p.gold -= cost; p.helpers[a].tier += 1; done = true; }
  } else if (kind === 'helperTrack' && p.helpers[a] && p.helpers[a][b] < TRACKS[b].max) {
    cost = Math.round(trackCost(b, p.helpers[a][b] + 1) * HELPER.costFactor);
    if (p.gold >= cost) { p.gold -= cost; p.helpers[a][b] += 1; done = true; }
  }
  if (!done) { audio.play('ui'); return; }
  audio.play('buy');
  checkAchievements();
  persist();
  refreshStart();
  if (state.world && state.running) {
    // live update of the current run so a mid-hunt purchase counts immediately
    const world = state.world;
    world.player.attack = attackFor(p.weaponTier, p.tracks, p.huntLevel);
    world.helpers.forEach((helper, i) => {
      if (!p.helpers[i]) return;
      helper.attack = attackFor(p.helpers[i].tier, p.helpers[i], p.huntLevel, HELPER.cdFactor[i]);
    });
    if (p.helpers.length > world.helpers.length) {
      for (let i = world.helpers.length; i < p.helpers.length; i += 1) {
        world.helpers.push({ kind: 'helper', index: i, x: state.width * (i ? 0.86 : 0.14), y: state.height * 0.94,
          attack: attackFor(p.helpers[i].tier, p.helpers[i], p.huntLevel, HELPER.cdFactor[i]),
          next: 0.6, aim: null, retarget: 0 });
      }
    }
  }
  renderSheet();
  refreshHud(true);
}

/* ----------------------------------------------------------------- boot -- */

function bindUi() {
  $('btn-start').addEventListener('click', () => startRun('hunt'));
  $('btn-again').addEventListener('click', () => startRun(state.mode === 'boss' && state.profile.bossWins === 0 ? 'boss' : 'hunt'));
  $('btn-upgrade-first').addEventListener('click', () => openSheet('upgrade'));
  $('btn-upgrade-again').addEventListener('click', () => openSheet('upgrade'));
  $('btn-result-close').addEventListener('click', () => {
    el.result.hidden = true;
    el.entry.hidden = false;
    state.world = null;
    setResultRank('');
    refreshStart();
    requestLadder();
  });
  el.btnBoss.addEventListener('click', () => startRun('boss'));
  $('btn-pause').addEventListener('click', () => {
    if (!state.running) return;
    if (state.sheet) closeSheet(); else openSheet('pause');
  });
  $('sheet-close').addEventListener('click', () => closeSheet());
  document.querySelectorAll('.dock button').forEach(button => {
    button.addEventListener('click', () => {
      const name = button.dataset.sheet;
      if (state.sheet === name) closeSheet(); else openSheet(name);
    });
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (state.sheet) { event.preventDefault(); closeSheet(); }
      else if (state.running) openSheet('pause');
    }
    if (event.key === ' ' && state.running && !state.sheet) {
      event.preventDefault();
      openSheet('pause');
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (state.running && !state.sheet) { state.paused = true; }
      audio.stopBgm();
      persist();
    } else if (state.running && !state.sheet) {
      state.paused = false;
      audio.startBgm(state.mode === 'boss' ? 'boss' : 'hunt');
    }
  });
  window.addEventListener('resize', () => { resize(); });
  window.addEventListener('beforeunload', () => persist());
}

function receive(event) {
  if (event.origin !== location.origin && event.origin !== 'null') return;
  const message = event.data;
  if (message?.source !== 'ojjuda-world') return;
  if (message.type === 'ojjuda-ant-init') {
    const owner = typeof message.owner === 'string' && message.owner !== 'guest' ? message.owner : null;
    state.owner = owner || 'guest';
    state.ranking.allowed = message.ranking === true;
    if (!state.running) {
      state.profile = loadProfile(state.owner);
      applySettings();
      refreshStart();
    }
    requestLadder();
    return;
  }
  if (message.type === 'ojjuda-ant-record') {
    if (!state.pending || state.pending.runId !== message.runId) return;
    settleSubmit(message.ok === true);
    return;
  }
  if (message.type === 'ojjuda-ant-ranking') {
    if (!state.ranking.allowed) return;
    if (message.error) {
      el.ladderList.replaceChildren();
      el.ladderMe.textContent = '순위를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.';
      return;
    }
    state.ranking.rows = Array.isArray(message.rows) ? message.rows : [];
    paintLadder(state.ranking.rows);
  }
}

async function boot() {
  bindUi();
  bindInput();
  resize();
  await loadArt().catch(error => console.warn('art', error));
  buildFloor(state.width, state.height);
  applySettings();
  refreshStart();
  state.ready = true;
  if (!state.embedded) {
    el.ladderMe.textContent = '오락실에서 열면 이번 달 순위와 내 순위가 보여요.';
    el.ladderList.hidden = true;
  }
  post({ type: 'ojjuda-game-ready' });
  requestAnimationFrame(frame);
  if (state.embedded) window.addEventListener('message', receive);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

window.addEventListener('error', event => {
  console.error(event.error || event.message);
});

window.OjjudaAntHunter = { state, art, fx };
export { state };
