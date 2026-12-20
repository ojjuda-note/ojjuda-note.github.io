/*
 * 개미 사냥 — 화면과 입력. 시뮬레이션은 world.mjs, 그림은 art.mjs가 맡습니다.
 */
import {
  WEAPONS, TRACKS, TRACK_ORDER, TRACK_GROUPS, HUNT, SEASONS, PLAYABLE_SEASONS, ACHIEVEMENTS, STAGES, PLANNED_WEAPONS,
  attackOf, dpsOf, huntCost, trackCost, trackExpNeed, huntExpNeed, weaponCost, weaponSeason, runSeconds,
  concurrentTarget, stageIndexFor, queenHp, HELPER, newProfile, combatStats,
  seasonById, seasonUnlocked, nextSeason, seasonIndex,
} from './balance.mjs';
import { createWorld, update as stepWorld, finishRun, rngFrom } from './world.mjs';
import {
  loadArt, art, buildFloor, drawFloor, drawAnt, drawObstacle, drawWeapon, drawHelper, drawAim, drawCloud,
  drawCracks, previewFor, bossPreviewFor, weaponSrc,
} from './art.mjs';
import {
  createFx, updateFx, drawFx, drawBeams, onAttack, onHit, onKill, onObstacleBreak, onSwarm, onBossDown,
  onChain, onDrone, onPulse, onHook, onDodge, onTakeoff, onLand, onDive, onSurface, onCratePush, onCrackOpen, onCrit,
} from './fx.mjs';
import { createAudio } from './audio.mjs?v=20261220-night14';
import { loadProfile, saveProfile, switchSeason, seasonIdForWeapon } from './storage.mjs';

const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('ko-KR');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/* 월간 게임순위는 매월 1일 01:00(한국 시간)에 새로 시작해요. */
const rankingMonth = (now = Date.now()) => new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
const monthLabel = key => `${Number(key.slice(0, 4))}년 ${Number(key.slice(5, 7))}월`;
const newRunId = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : null);
const SUBMIT_TIMEOUT = 12000;
const RANKING_GAME = 'ant';
/* 오락실 점수 상한(score_limit('ant'))과 같은 값이에요. */
const MAX_SCORE = 200000;

const el = {
  canvas: $('arena'), hud: $('hud'), gold: $('hud-gold').querySelector('b'), timer: $('hud-timer'),
  kills: $('hud-kills').querySelector('b'), points: $('hud-points')?.querySelector('b'),
  combo: $('combo'), comboN: $('combo').querySelector('b'),
  toast: $('toast'), bossBar: $('boss-bar'), bossFill: $('boss-fill'), bossHp: $('boss-hp'), bossName: $('boss-name'),
  entry: $('entry'), start: $('start'), result: $('result'), sheet: $('sheet'),
  sheetTitle: $('sheet-title'), sheetBody: $('sheet-body'),
  weaponChip: $('weapon-chip'), weaponIcon: $('weapon-icon'), weaponName: $('weapon-name'), weaponDps: $('weapon-dps'),
  dockUpgrade: $('dock-upgrade'), dockCodex: $('dock-codex'),
  entryGold: $('entry-gold'), factTime: $('fact-time'), factConcurrent: $('fact-concurrent'),
  factWeapon: $('fact-weapon'), startRecord: $('start-record'), btnBoss: $('btn-boss'),
  entrySeason: $('entry-season'), entryTitle: $('entry-title'), entryCopy: $('entry-copy'),
  resultEyebrow: $('result-eyebrow'), resultTitle: $('result-title'), resultKills: $('result-kills'),
  resultPoints: $('result-points'),
  resultGold: $('result-gold'), resultCombo: $('result-combo'), resultNote: $('result-note'),
  resultRank: $('result-rank'), resultNext: $('btn-next-season'),
  ladder: $('ant-ladder'), ladderMonth: $('ant-ladder-month'), ladderMe: $('ant-ladder-me'), ladderList: $('ant-ladder-list'), ladderRetry: $('ant-ladder-retry'),
};

const audio = createAudio();
const fx = createFx();

const state = {
  owner: 'guest', profile: loadProfile('guest'), embedded: window.parent !== window,
  world: null, mode: 'hunt', running: false, paused: false, sheet: null,
  aim: null, active: false, pointerDown: false, last: 0, clock: 0, dpr: 1,
  anims: [], toastTimer: null, comboPop: 0, startedAt: 0, seenAchievements: new Set(),
  width: 390, height: 700, ready: false, guestUsed: false, upgradeTab: 'gear',
  pending: null, retryTimer: 0, ranking: { allowed: null, rows: [], requestId: 0, timer: null },
  lastClear: null, idleStatus: {},
};

/* The strike point sits above the finger so the aim ring and tool stay visible. */
const TOUCH_LIFT = { mouse: 0, pen: 46, touch: 62 };

const season = () => seasonById(state.profile.season);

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
  if (art.ready) buildFloor(state.width, state.height, season().theme);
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

function heroKills(seasonId) {
  return state.profile.seasons[seasonId]?.kills || 0;
}

function refreshDock() {
  const p = state.profile;
  const s = season();
  const canBuy = canBuyAnything();
  el.dockUpgrade.hidden = !canBuy;
  el.dockUpgrade.parentElement.classList.toggle('alert', canBuy);
  const seenIndex = stageIndexFor(heroKills(s.id), s.stages);
  const known = s.species.filter((spec, i) => (p.codex[spec.id] || 0) > 0 || i <= seenIndex).length;
  el.dockCodex.textContent = `${Math.min(known, s.species.length)}/${s.species.length}`;
}

function canBuyAnything() {
  const p = state.profile;
  if (canLevelHunt()) return true;
  if (p.weaponTier < WEAPONS.length && canBuyTier(p.weaponTier + 1) && p.gold >= weaponCost(p.weaponTier + 1)) return true;
  for (const key of TRACK_ORDER) {
    if (!trackOpen(key)) continue;
    if (p.tracks[key] < TRACKS[key].max && p.exp >= trackExpNeed(key, p.tracks[key] + 1)) return true;
  }
  for (let i = p.helpers.length; i < 2; i += 1) if (p.gold >= HELPER.hireCost[i]) return true;
  return false;
}

function canLevelHunt() {
  const p = state.profile;
  return p.huntLevel < HUNT.max && p.exp >= huntExpNeed(p.huntLevel + 1);
}

function trackOpen(key) {
  const need = TRACKS[key].unlockSeason || 1;
  return SEASONS.some(s => s.index === need && seasonUnlocked(state.profile, s.id));
}

function seasonIdForIndex(index) {
  return SEASONS.find(s => s.index === index)?.id || 'ants';
}

function canBuyTier(tier) {
  const need = weaponSeason(tier);
  return need <= 1 || seasonUnlocked(state.profile, seasonIdForIndex(need));
}

function refreshStart() {
  const p = state.profile;
  const s = season();
  if (!state.running) {
    el.hud.dataset.idle = 'true';
    el.weaponChip.hidden = true;
  }
  const atk = attackFor(p.weaponTier, p.tracks, p.huntLevel);
  el.factTime.textContent = `${runSeconds(p.huntLevel)}초`;
  el.factConcurrent.textContent = `${concurrentTarget(p.huntLevel, stageIndexFor(heroKills(s.id), s.stages), s)}마리`;
  el.factWeapon.textContent = WEAPONS[p.weaponTier - 1].name;
  el.entryGold.textContent = `${fmt(p.gold)} G`;
  if (el.entrySeason) el.entrySeason.textContent = s.name;
  if (el.entryTitle) el.entryTitle.textContent = '개미 사냥';
  if (el.entryCopy) {
    el.entryCopy.innerHTML = `개미를 탭하면 <strong>추적</strong>해요. 끌면 손끝 위를 공격해요. <br>${s.intro}`;
  }
  const rec = p.seasons[s.id];
  el.startRecord.textContent = rec?.kills
    ? `${s.short} 누적 ${fmt(rec.kills)}마리 · 최고 ${fmt(p.bestRun.points || 0)} P · 보스 퇴치 ${fmt(rec.bossWins)}회`
    : '첫 사냥이에요. 도구는 자동으로 계속 공격합니다.';
  if (el.ladderMonth) el.ladderMonth.textContent = monthLabel(rankingMonth());
  const unlocked = heroKills(s.id) >= s.queenUnlock;
  el.btnBoss.hidden = !unlocked;
  el.btnBoss.textContent = `${s.bossLabel} 도전 · 체력 ${fmt(queenHp(p.huntLevel, s))}`;
  if (el.bossName) el.bossName.textContent = s.bossLabel;
  el.weaponIcon.src = weaponSrc(p.weaponTier);
  el.weaponName.textContent = WEAPONS[p.weaponTier - 1].name;
  el.weaponDps.textContent = `초당 ${dpsOf(atk, atk.mode === 'multi' ? atk.picks : 1).toFixed(1)}`;
  refreshDock();
}

/* --------------------------------------------------------------- the run -- */

function ensureIdleWorld() {
  if (state.running) return;
  const key = `${state.profile.season}:${state.width}x${state.height}`;
  if (!state.idleWorld || state.idleStatus.key !== key) {
    state.idleWorld = createWorld({
      profile: { ...state.profile, huntLevel: Math.max(4, Math.min(10, state.profile.huntLevel)), killsSeason: 600 },
      arena: { width: state.width, height: state.height }, seed: 77, mode: 'hunt',
    });
    state.idleWorld.limit = 1e9;
    state.idleWorld.silent = true;
    state.idleStatus.key = key;
  }
}

function startRun(mode = 'hunt') {
  if (state.running) return;
  state.mode = mode;
  const p = state.profile;
  const s = season();
  state.world = createWorld({
    profile: { ...p, season: s.id, killsSeason: heroKills(s.id) },
    arena: { width: state.width, height: state.height },
    seed: (Date.now() % 2147483647) ^ (p.kills + 1), mode,
  });
  state.world.silent = false;
  resetDrag();
  state.aim = null;
  state.active = false;
  state.lockedAnt = null;
  state.anims = [];
  fx.parts.length = 0; fx.texts.length = 0; fx.rings.length = 0; fx.beams.length = 0; fx.bolts.length = 0;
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
  if (el.bossName) el.bossName.textContent = s.bossLabel;
  audio.startBgm(mode === 'boss' ? 'boss' : 'hunt');
  if (mode === 'boss') audio.play('boss');
  refreshHud(true);
}

function endRun() {
  const world = state.world;
  if (!world) return;
  const result = finishRun(world);
  const p = state.profile;
  const s = season();
  const rec = p.seasons[s.id] || (p.seasons[s.id] = { kills: 0, cleared: false, bestBoss: null, bossWins: 0 });
  state.running = false;
  audio.stopBgm();
  p.gold += result.gold;
  p.exp += result.points;
  p.kills += result.kills;
  p.killsSeason += result.kills;
  rec.kills += result.kills;
  p.codex = p.codex || {};
  for (const ant of world.ants) {
    if (ant.boss || (ant.state !== 'dying' && ant.state !== 'dead')) continue;
    const key = ant.speciesId;
    if (key) p.codex[key] = (p.codex[key] || 0) + 1;
  }
  state.lastClear = null;
  if (result.mode === 'boss' && result.outcome === 'clear') {
    p.bossWins += 1;
    rec.bossWins += 1;
    const bossId = s.boss?.id;
    if (bossId) p.codex[bossId] = (p.codex[bossId] || 0) + 1;
    const first = !rec.cleared;
    rec.cleared = true;
    rec.bestBoss = rec.bestBoss === null ? Math.round(result.time) : Math.min(rec.bestBoss, Math.round(result.time));
    audio.play('win');
    const next = nextSeason(s.id);
    if (first && next) {
      state.lastClear = next.id;
      toast(`${next.name} 열렸어요!`, 2600);
    }
  } else if (result.mode === 'boss') {
    audio.play('lose');
  }
  forceUnlockSeen();
  const golden = world.ants.filter(a => a.golden && a.state === 'dying').length;
  p.goldenKills += golden;
  p.bestCombo = Math.max(p.bestCombo, result.combo);
  if (result.points > (p.bestRun.points || 0)) p.bestRun = { kills: result.kills, gold: result.gold, combo: result.combo, points: result.points };
  else if (result.kills > p.bestRun.kills) p.bestRun.kills = result.kills;
  if (result.gold > p.bestRun.gold) p.bestRun.gold = result.gold;
  checkAchievements();
  rememberMonthly(Math.round(result.points));
  persist();
  showResult(result);
  refreshStart();
  submitRun({ runId: newRunId(), points: Math.round(result.points), kills: Math.round(result.kills), finishedAt: Date.now() });
  if (!state.embedded && !p.owner) post({ type: 'ojjuda-game-finished', demo: false });
}

function forceUnlockSeen() {
  const p = state.profile;
  const s = season();
  s.species.forEach((spec, i) => {
    if (heroKills(s.id) >= (s.stages[i]?.at ?? 0)) p.codex[spec.id] = p.codex[spec.id] || 0;
  });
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
  if (p.weaponTier >= 15) unlock('weapon15');
  if (p.weaponTier >= 18) unlock('weapon18');
  if (p.weaponTier >= 21) unlock('weapon21');
  if (p.seasons.ants?.bossWins) unlock('queen');
  if (p.seasons.ants?.cleared) unlock('season1');
  if (p.seasons.roaches?.bossWins) unlock('queenroach');
  if (p.seasons.roaches?.cleared) unlock('season2');
  if (p.seasons.centipedes?.bossWins) unlock('queencent');
  if (p.seasons.centipedes?.cleared) unlock('season3');
  if (p.seasons.rats?.bossWins) unlock('queenrat');
  if (p.seasons.rats?.cleared) unlock('season4');
}

function showResult(result) {
  const s = season();
  const clear = result.mode === 'boss' && result.outcome === 'clear';
  const fail = result.mode === 'boss' && result.outcome !== 'clear';
  el.resultEyebrow.textContent = result.mode === 'boss' ? `${s.bossLabel} 도전` : `${s.short} 사냥 결과`;
  el.resultTitle.textContent = clear ? `${s.bossLabel}를 몰아냈어요!` : fail ? `${s.bossLabel}가 버텼어요` : '사냥을 마쳤어요';
  if (el.resultPoints) el.resultPoints.textContent = `${fmt(result.points)} P`;
  el.resultKills.textContent = fmt(result.kills);
  el.resultGold.textContent = `${fmt(result.gold)} G`;
  el.resultCombo.textContent = fmt(result.combo);
  const p = state.profile;
  const next = state.lastClear ? seasonById(state.lastClear) : null;
  if (el.resultNext) {
    el.resultNext.hidden = !next;
    if (next) el.resultNext.textContent = `${next.name} 시작하기`;
  }
  if (clear) {
    el.resultNote.textContent = next
      ? `${s.name}을 정리했습니다. 이제 ${next.name}이 열려요. 키운 무기와 조수는 그대로 이어집니다.`
      : `${s.name}을 정리했습니다. 이번 도전 ${Math.round(result.time)}초 · 누적 ${fmt(p.seasons[s.id].bossWins)}번 퇴치 · 한 판 ${fmt(result.points)} P.`;
  } else if (fail) {
    el.resultNote.textContent = `남은 체력 ${fmt(result.queenLeft)}. 도구와 업그레이드를 더 키워 다시 도전해 보세요.`;
  } else if (heroKills(s.id) >= s.queenUnlock) {
    el.resultNote.textContent = `${s.bossLabel}에게 도전할 수 있어요. 시작 화면에서 도전해 보세요.`;
  } else {
    el.resultNote.textContent = `${s.short} 누적 ${fmt(heroKills(s.id))}마리 · ${s.bossLabel}까지 ${fmt(Math.max(0, s.queenUnlock - heroKills(s.id)))}마리 남았어요.`;
  }
  el.result.hidden = false;
  el.hud.dataset.idle = 'true';
  el.weaponChip.hidden = true;
}

/* ------------------------------------------------------- monthly ranking -- */

function monthlyBest() {
  const p = state.profile;
  if (!p.monthly || p.monthly.key !== rankingMonth()) return 0;
  return Number(p.monthly.points) || 0;
}

function rememberMonthly(points) {
  const p = state.profile, key = rankingMonth();
  p.monthly = p.monthly && p.monthly.key === key
    ? { key, points: Math.max(Number(p.monthly.points) || 0, points) }
    : { key, points };
}

function setResultRank(text) {
  if (el.resultRank) el.resultRank.textContent = text;
}

/* 한 판 점수는 그 판에서 쫓아낸 생물 수예요. 이번 달 최고 기록으로 순위를 정해요. */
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
  if (mine) el.ladderMe.textContent = `내 순위 ${list.indexOf(mine) + 1}위 · ${fmt(Number(mine.score))} P`;
  else if (best > 0) el.ladderMe.textContent = `이번 달 내 최고 ${fmt(best)} P · 10위 안에 들면 여기에 내 순위가 보여요.`;
  else if (list.length) el.ladderMe.textContent = `이번 달 1위 ${fmt(Number(list[0].score))} P · 한 판을 마치면 내 기록도 올라가요.`;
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
    count.className = 'ant-count'; count.textContent = `${fmt(Number(row.score))} P`;
    li.append(place, who, count);
    el.ladderList.append(li);
  }
}

function ladderFailure() {
  state.ranking.timer = null;
  el.ladderList.replaceChildren();
  el.ladderMe.textContent = '순위를 불러오지 못했어요.';
  el.ladderRetry.hidden = false;
}

function requestLadder() {
  if (!el.ladderMe) return;
  if (!state.embedded) {
    el.ladderList.replaceChildren();
    el.ladderMe.textContent = '오락실에서 열면 이번 달 순위와 내 순위가 보여요.';
    return;
  }
  if (state.ranking.timer !== null) return;
  el.ladderRetry.hidden = true;
  if (state.ranking.allowed === false) { paintLadder(state.ranking.rows); return; }
  el.ladderMe.textContent = '순위를 불러오는 중…';
  state.ranking.timer = setTimeout(ladderFailure, 4700);
  if (state.ranking.allowed === null) post({ type: 'ojjuda-game-ready' });
  else post({ type: 'ojjuda-game-ranking', requestId: ++state.ranking.requestId });
}

function submitRun(run) {
  if (!state.embedded || !run || !(run.points > 0) || !run.runId || !state.ready) return;
  state.pending = run;
  setResultRank('게임순위 등록 중…');
  post({ type: 'ojjuda-game-result', runId: run.runId, score: Math.min(MAX_SCORE, Math.round(run.points)), completed: true,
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
    setResultRank(`게임순위 등록 완료 · 이번 달 내 최고 ${fmt(monthlyBest())} P`);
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
        if (ev.crit) onCrit(fx, ev);
        break;
      case 'kill':
        onKill(fx, ev);
        comboKills += 1;
        if (ev.golden) { audio.play('gold'); audio.buzz(18); toast('황금 생물! 값이 열두 배예요', 1500); }
        else audio.play('kill');
        if (ev.air) recordAchievement('airshot');
        break;
      case 'obstacle-break':
        onObstacleBreak(fx, ev);
        audio.play('slam');
        if (ev.pushable) recordAchievement('boxbreak');
        break;
      case 'swarm':
        onSwarm(fx, state.width, state.height);
        toast('대규모 습격! 떼가 몰려옵니다', 2200);
        audio.play('boss');
        audio.buzz([12, 40, 12]);
        break;
      case 'escort': break;
      case 'queen-charge': toast(`${season().bossLabel}가 몸을 웅크려요`, 1200); break;
      case 'boss-down': onBossDown(fx); audio.buzz([30, 60, 30]); break;
      case 'hole-spawn': break;
      case 'chain': onChain(fx, ev); break;
      case 'drone': onDrone(fx, ev); break;
      case 'pulse': onPulse(fx, ev); break;
      case 'hook': onHook(fx, { ...ev, aimx: ev.x, aimy: ev.y }); break;
      case 'dodge': onDodge(fx, ev); audio.play('ui'); break;
      case 'takeoff': onTakeoff(fx, ev); audio.play('takeoff'); break;
      case 'land': onLand(fx, ev); audio.play('land'); break;
      case 'dive': onDive(fx, ev); audio.play('dive'); break;
      case 'surface': onSurface(fx, ev); audio.play('surface'); break;
      case 'burrow':
        onSurface(fx, ev);
        audio.play('burrow');
        toast('쥐가 구멍으로 도망쳤어요', 1100);
        break;
      case 'crate-push': onCratePush(fx, ev); audio.play('crate'); break;
      case 'crack-open': onCrackOpen(fx, ev); audio.play('crack'); break;
      case 'spark': break;
      default: break;
    }
  }
  world.events.length = 0;
  if (comboKills) state.comboPop += comboKills;
}

function recordAchievement(id) {
  const p = state.profile;
  if (p.achievements[id]) return;
  p.achievements[id] = true;
  const a = ACHIEVEMENTS.find(x => x.id === id);
  if (a) toast(`업적 · ${a.name}`, 1800);
}

const TOOL_SFX = {
  needle: 'needle', fork2: 'fork', fork3: 'fork', fork4: 'fork', spoon: 'spoon', spatula: 'slam',
  swatter: 'slam', sneaker: 'stomp', spray: 'spray', flame: 'flame', laser: 'laser', vacuum: 'vacuum',
  zap: 'zap', trap: 'trap', freeze: 'freeze', sonic: 'sonic', drone: 'drone', plasma: 'plasma',
  hook: 'hook', press: 'press', fog: 'fog',
};

function spawnAnim(ev) {
  const tierDef = WEAPONS[ev.tier - 1];
  if (!tierDef) return;
  const atk = ev.attacker === 'helper'
    ? (state.world.helpers.find(h => h.attack.tier === ev.tier)?.attack || state.world.player.attack)
    : state.world.player.attack;
  state.anims.push({
    id: tierDef.id, x: ev.x, y: ev.y, dir: ev.dir, age: 0,
    dur: ev.attacker === 'helper' ? 0.2 : 0.26, helper: ev.attacker === 'helper',
  });
  onAttack(fx, { ...ev, radius: atk.radius });
  if (ev.mode === 'beam') {
    /* 공격 간격이 2배로 늘어난 만큼 광선·불꽃도 조금 더 오래 남겨
       틱 사이가 끊겨 보이지 않게 한다(간격의 80%, 0.13~0.34초). */
    const life = Math.max(0.13, Math.min(0.34, atk.cd * 0.8));
    fx.beams.push({
      kind: tierDef.beam, x: ev.x, y: ev.y, dir: ev.dir, len: atk.radius, width: (tierDef.halfWidth || 12) * 1.4,
      arc: tierDef.arc || 1, radius: atk.radius, life, maxLife: life,
    });
  }
  if (ev.mode === 'pulse') onPulse(fx, { x: ev.x, y: ev.y, radius: atk.radius });
  if (ev.attacker === 'player') {
    audio.play(TOOL_SFX[tierDef.id] || 'needle');
    if (ev.tier >= 6 && ev.tier <= 12) audio.buzz(6);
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
  const world = state.running ? state.world : state.idleWorld;
  const theme = world?.season?.theme || season().theme;
  drawFloor(ctx, w, h, theme);
  if (world) {
    if (world.cracks?.length) drawCracks(ctx, world.cracks, state.clock);
    for (const cloud of world.clouds) drawCloud(ctx, cloud);
    drawBeams(ctx, { clouds: [] }, fx);
    const list = world.ants;
    for (const ant of list) if (!ant.hidden && ant.state !== 'diving' && ant.state !== 'burrowed') drawAnt(ctx, ant, state.clock, world.season.id);
    for (const ob of world.obstacles) if (ob.born < ob.warn) drawObstacle(ctx, ob, state.clock);
    for (const ant of list) if (ant.hidden && ant.state !== 'burrowed') drawAnt(ctx, ant, state.clock, world.season.id);
    for (const ob of world.obstacles) if (ob.born >= ob.warn) drawObstacle(ctx, ob, state.clock);
    /* 조수가 내려치는 도구는 조수 몸 아래층에 그린다. 사냥감이 코앞이어도
       도구가 조수 얼굴·몸을 덮지 않고 앞쪽 사냥감 위로만 내려온다. */
    for (const anim of state.anims) if (anim.helper) drawWeapon(ctx, anim, state.clock);
    for (const [i, helper] of world.helpers.entries()) drawHelper(ctx, helper, state.clock, i);
    if (state.pointerDown && state.aim && state.running) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(state.aim.x, state.aim.y, world.player.attack.radius + 4, 0, Math.PI * 2);
      const count=list.reduce((n,a)=>n+Number(!a.hidden&&!['dying','diving','burrowed'].includes(a.state)&&Math.hypot(a.x-state.aim.x,a.y-state.aim.y)<=world.player.attack.radius),0);
      if(count>1){
        const x=clamp(state.aim.x,26,w-26),y=Math.max(22,state.aim.y-world.player.attack.radius-10);
        ctx.font='bold 15px system-ui';ctx.textAlign='center';ctx.fillStyle='#152933';ctx.fillRect(x-23,y-16,46,21);
        ctx.fillStyle='#ffdf75';ctx.fillText(count+'마리',x,y);
      }
      ctx.strokeStyle = count>1?'#82ffd3':'#fff3b9';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    if (state.aim && state.running) drawAim(ctx, state.aim, world.player.attack.radius, state.clock);
    if (state.running && state.lockedAnt && canTrack(world,state.lockedAnt)) drawLock(ctx,world,state.lockedAnt,w,h);
    for (const anim of state.anims) if (!anim.helper) drawWeapon(ctx, anim, state.clock);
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
  if (el.points) el.points.textContent = fmt(world.pointsRun);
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
    const target = state.lockedAnt;
    if (target) {
      if (!canTrack(world,target) || !world.ants.includes(target)) state.lockedAnt=null;
      else state.aim={x:target.x, y:target.y};
    }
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
  // Fade the offset at both edges so the entire field stays reachable.
  const y = (event.clientY - rect.top) * sy;
  const lift = Math.min(TOUCH_LIFT[event.pointerType] ?? 0,
    Math.max(0, y * .48), Math.max(0, (state.height - y) * .65));
  return {
    x: clamp((event.clientX - rect.left) * sx, 8, state.width - 8),
    y: clamp((event.clientY - rect.top) * sy - lift, 8, state.height - 8),
  };
}

function canTrack(world, ant) {
  return ant.hp > 0 && !ant.hidden && !['diving','burrowed','dying','dead'].includes(ant.state)
    && ant.x >= 0 && ant.y >= 0 && ant.x <= world.arena.width && ant.y <= world.arena.height
    && (!ant.air || world.player.attack.antiAir || world.stats?.airClip || world.player.attack.mode === 'pulse');
}

function lockTappedAnt(event) {
  const world = state.world;
  const pos = pointerPos({ clientX:event.clientX, clientY:event.clientY, pointerType:'mouse' });
  let best = 10;
  for (const ant of world.ants) {
    if (!canTrack(world,ant)) continue;
    const gap = Math.hypot(pos.x-ant.x,pos.y-ant.y) - ant.r;
    if (gap < best) { state.lockedAnt = ant; best = gap; }
  }
}

function drawLock(ctx, world, ant, w, h) {
  const r = Math.max(14, ant.r+5);
  const x = clamp(ant.x,22,w-22), y = clamp(ant.y<r+14?ant.y+r+9:ant.y-r-9,7,h-7);
  const ready = clamp(1-world.player.next/Math.max(.01,world.player.attack.cd),0,1);
  ctx.save();
  ctx.lineCap='round';
  ctx.beginPath(); ctx.arc(ant.x,ant.y,r,0,2*Math.PI);
  ctx.strokeStyle='#102532cf'; ctx.lineWidth=5; ctx.stroke();
  ctx.beginPath(); ctx.arc(ant.x,ant.y,r,-Math.PI/2,Math.PI*(ready*2-.5));
  ctx.strokeStyle='#6afbe8'; ctx.lineWidth=2.5; ctx.stroke();
  ctx.fillStyle='#102532'; ctx.fillRect(x-20,y-4,40,8);
  ctx.fillStyle=ant.hp<ant.maxHp*.3?'#ff8576':'#ffe599';
  ctx.fillRect(x-18,y-2,36*clamp(ant.hp/ant.maxHp,0,1),4);
  ctx.restore();
}

function resetDrag() {
  state.lockPress = null;
  state.pointerDown = false;
  state.dragId = null;
}

function bindInput() {
  const canvas = el.canvas;
  canvas.addEventListener('pointerdown', event => {
    if (!state.running || state.paused || state.pointerDown || event.isPrimary === false || event.button !== 0) return;
    state.dragId = event.pointerId;
    event.preventDefault();
    try { canvas.setPointerCapture?.(event.pointerId); } catch { /* capture is optional */ }
    state.pointerDown = true;
    state.lockedAnt = null;
    state.lockPress = {x:event.clientX, y:event.clientY};
    lockTappedAnt(event);
    state.aim = state.lockedAnt ? {x:state.lockedAnt.x,y:state.lockedAnt.y} : pointerPos(event);
    state.active = true;
    audio.resume();
  });
  canvas.addEventListener('pointermove', event => {
    if (!state.pointerDown || state.dragId !== event.pointerId || !state.running || state.paused) return;
    event.preventDefault();
    const press = state.lockPress;
    if (press && Math.hypot(event.clientX-press.x,event.clientY-press.y)>10) {
      state.lockPress=null;
      state.lockedAnt=null;
    }
    state.aim = pointerPos(event);
  });
  const release = event => {
    if (!state.pointerDown || event.pointerId !== state.dragId) return;
    const press = state.lockPress;
    resetDrag();
    if (state.running && !state.paused && canvas.getBoundingClientRect().width>0) {
      const end=pointerPos(event);
      if (state.lockedAnt && press && Math.hypot(event.clientX-press.x,event.clientY-press.y)<=10) return;
      state.lockedAnt=null;
      if (event.pointerType!=='touch'||!state.aim||Math.hypot(end.x-state.aim.x,end.y-state.aim.y)>2) state.aim=end;
    }
  };
  window.addEventListener('blur',resetDrag);
  canvas.addEventListener('pointerup', release);
  // Cancellation has no valid lift position. Keep the last valid target.
  const cancel = e => { if (state.dragId === e.pointerId) { state.lockedAnt=null; resetDrag(); } };
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}

/* ---------------------------------------------------------------- sheets -- */

function openSheet(name) {
  resetDrag();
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

  if (name === 'codex') { renderCodex(p); return; }
  if (name === 'season') { renderSeasonSheet(p); return; }

  if (name === 'settings') {
    const s = p.settings;
    el.sheetBody.innerHTML = `
      <p class="sheet-note">소리와 진동은 이 기기에만 저장됩니다. 시즌을 바꿔도 키운 도구와 업그레이드는 그대로예요.</p>
      ${switchRow('bgm', '배경 음악', '사냥할 때 잔잔한 음악이 흐릅니다.', s.bgm)}
      ${switchRow('sfx', '효과음', '도구 소리와 생물을 쫓는 소리입니다.', s.sfx)}
      ${switchRow('haptics', '진동', '큰 도구를 쓸 때 짧게 울립니다.', s.haptics)}
      <button class="danger" id="reset-save" type="button">기록 지우고 처음부터</button>
      <p class="sheet-note" style="margin-top:12px">개미 사냥 · 시즌 1~4 · 저장 위치: 이 기기 (로그인 계정별)</p>`;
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
      if (!confirm('저장한 골드·강화·도감·시즌 기록을 모두 지우고 처음부터 시작할까요?')) return;
      state.profile = newProfile(state.owner);
      applySettings();
      persist();
      resize();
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

/* ------------------------------------------------------------- season UI -- */

function renderSeasonSheet(p) {
  const html = [];
  html.push('<p class="sheet-note">시즌을 바꿔도 키운 골드·도구·조수·업그레이드는 그대로 이어집니다. 보스를 물리치면 다음 시즌이 열리고, 지난 시즌 기록은 남습니다.</p>');
  for (const s of SEASONS) {
    if (s.planned) { html.push(plannedSeasonCard(s)); continue; }
    const rec = p.seasons[s.id] || { kills: 0, cleared: false, bestBoss: null, bossWins: 0 };
    const unlocked = seasonUnlocked(p, s.id);
    const current = p.season === s.id;
    const progress = Math.min(1, rec.kills / Math.max(1, s.queenUnlock));
    html.push(`<article class="season-card ${current ? 'now' : unlocked ? 'open' : 'locked'}">
      <header class="season-head">
        <h4>${s.name}</h4>
        ${current ? '<span class="season-tag">하는 중</span>' : unlocked ? '<span class="season-tag open">열림</span>' : '<span class="season-tag locked">잠김</span>'}
      </header>
      <p>${s.intro}</p>
      <p class="season-hazard"><b>${s.hazard.label}</b> · ${s.hazard.detail}</p>
      <div class="meta"><span>${s.speciesLabel}</span><span>보스 ${s.bossLabel}</span><span>누적 ${fmt(rec.kills)}마리</span></div>
      <div class="meta"><span>${rec.cleared ? '완료' : '진행 중'}</span><span>보스 퇴치 ${fmt(rec.bossWins)}회</span>${rec.bestBoss ? `<span>최단 ${rec.bestBoss}초</span>` : ''}</div>
      ${unlocked ? `<div class="track"><i style="width:${(progress * 100).toFixed(1)}%"></i></div>` : `<p class="season-lock">${seasonById(s.requires)?.bossLabel || '이전 보스'}를 물리치면 열려요.</p>`}
      ${unlocked && !current ? `<button class="btn primary season-pick" type="button" data-season="${s.id}">${s.name} 시작</button>` : ''}
      ${current ? `<div class="season-stages">${stageRows(s, rec)}</div>` : ''}
    </article>`);
  }
  el.sheetBody.innerHTML = html.join('');
  el.sheetBody.querySelectorAll('[data-season]').forEach(button => {
    button.addEventListener('click', () => {
      const id = button.dataset.season;
      if (!switchSeason(state.profile, id)) return;
      persist();
      closeSheet(true);
      resize();
      refreshStart();
      ensureIdleWorld();
      toast(`${seasonById(id).name} · 키운 장비 그대로 시작합니다`, 2200);
      audio.play('buy');
    });
  });
}

function stageRows(s, rec) {
  const rows = [];
  s.stages.forEach((stage, i) => {
    const reached = rec.kills >= stage.at;
    const names = stage.weights.map((w, idx) => s.species[idx]?.name).filter(Boolean).join(' · ');
    rows.push(`<div class="row ${reached ? '' : 'locked'}"><div class="body"><b>${i + 1}단계 · ${names}</b>
      <small>누적 ${fmt(stage.at)}마리부터</small></div><span class="lvl">${reached ? '도달' : fmt(stage.at)}</span></div>`);
  });
  rows.push(`<div class="row ${rec.kills >= s.queenUnlock ? '' : 'locked'}"><div class="body"><b>${s.bossLabel}</b>
    <small>누적 ${fmt(s.queenUnlock)}마리부터 도전 · 체력 ${fmt(queenHp(state.profile.huntLevel, s))}</small></div>
    <span class="lvl">${rec.kills >= s.queenUnlock ? '도전 가능' : fmt(s.queenUnlock)}</span></div>`);
  return rows.join('');
}

function plannedSeasonCard(s) {
  const planned = PLANNED_WEAPONS.find(p => p.season === s.index);
  return `<article class="season-card planned">
    <header class="season-head"><h4>${s.name}</h4><span class="season-tag locked">준비 중</span></header>
    <p>${s.intro}</p>
    <p class="season-hazard"><b>${s.hazard.label}</b> · ${s.hazard.detail}</p>
    <div class="meta"><span>${s.speciesLabel}</span><span>보스 ${s.bossLabel}</span></div>
    ${planned ? `<p class="season-lock">새 도구 ${planned.names.join(' · ')}</p>` : ''}
  </article>`;
}

/* -------------------------------------------------------------- codex UI -- */

function renderCodex(p) {
  const html = [];
  html.push('<p class="sheet-note">쫓아낸 생물의 기록입니다. 시즌마다 다른 생물이 나오고, 처음 만난 생물은 도감에 남아요.</p>');
  for (const s of PLAYABLE_SEASONS) {
    const rec = p.seasons[s.id] || { kills: 0 };
    const unlocked = seasonUnlocked(p, s.id);
    const seenIndex = stageIndexFor(rec.kills, s.stages);
    html.push(`<section class="sheet-section"><h3>${s.name} · ${s.speciesLabel}</h3><div class="dex-grid">`);
    s.species.forEach((spec, i) => {
      const seen = unlocked && (i <= seenIndex || p.codex[spec.id]);
      const count = p.codex[spec.id] || 0;
      const img = seen ? previewFor(s.id, i) : '';
      html.push(`<div class="dex ${seen ? '' : 'unknown'}">
        ${img ? `<img src="${img}" alt="">` : '<span class="dex-blank">?</span>'}
        <div class="dex-wrap">
          <b>${seen ? spec.name : '아직 모르는 생물'}</b>
          <small>${seen ? spec.note : (unlocked ? '시즌 누적 마리가 쌓이면 모습을 드러내요.' : '이전 시즌 보스를 물리치면 열려요.')}</small>
          ${seen ? `<div class="stat-line"><span>체력 ${spec.hp}</span><span>${spec.gold} G</span></div>` : ''}
          <div class="count">${count ? fmt(count) + '마리' : ''}</div>
        </div></div>`);
    });
    const boss = s.boss;
    const bossSeen = unlocked && (p.codex[boss.id] || rec.bossWins > 0 || rec.kills >= s.queenUnlock);
    const bossImg = bossSeen ? bossPreviewFor(s.id) : '';
    html.push(`<div class="dex ${bossSeen ? '' : 'unknown'}">
      ${bossImg ? `<img src="${bossImg}" alt="">` : '<span class="dex-blank">?</span>'}
      <div class="dex-wrap"><b>${bossSeen ? boss.name : '아직 모르는 보스'}</b>
      <small>${bossSeen ? boss.note : `누적 ${fmt(s.queenUnlock)}마리를 넘기면 나타나요.`}</small>
      ${bossSeen ? `<div class="stat-line"><span>보스</span><span>${boss.gold} G</span></div>` : ''}
      <div class="count">${rec.bossWins ? rec.bossWins + '번 퇴치' : ''}</div></div></div>`);
    html.push('</div></section>');
  }
  html.push('<section class="sheet-section"><h3>도구 21단계</h3><div class="weapon-list">');
  WEAPONS.forEach((w, i) => {
    const open = canBuyTier(i + 1);
    const owned = i + 1 <= p.weaponTier;
    const label = open ? '' : `<span class="lock-tag">시즌 ${w.unlockSeason}</span>`;
    html.push(`<div class="weapon-item ${owned ? 'owned' : open ? 'locked' : 'sealed'} ${i + 1 === p.weaponTier ? 'current' : ''}">
      <img src="${weaponSrc(i + 1)}" alt=""><div><b>${i + 1}. ${w.name} ${label}</b><small>${w.tip}</small></div></div>`);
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
}

/* ------------------------------------------------------- upgrade sheet -- */

function trackValueText(key, level) {
  const t = TRACKS[key];
  if (key === 'crit') return `${(level * t.step * 100).toFixed(1)}%`;
  if (key === 'critDmg') return `x${(1.5 + level * t.step).toFixed(2)}`;
  return `+${(level * t.step * 100).toFixed(0)}%`;
}

/* The upgrade sheet shows one thing at a time: tools and abilities, or the helpers. */
function renderUpgradeSheet(p) {
  const tab = state.upgradeTab === 'helpers' ? 'helpers' : 'gear';
  const atk = attackFor(p.weaponTier, p.tracks, p.huntLevel);
  const s = season();
  const html = [];
  html.push(`<div class="sheet-gold"><span>보유</span><b>${fmt(p.gold)} G</b></div>`);
  html.push(expBar(p));
  html.push(`<p class="sheet-note season-line">${s.name} · ${s.hazard.label}</p>`);
  html.push(`<div class="seg-tabs" role="tablist">
    <button type="button" role="tab" data-tab="gear" class="${tab === 'gear' ? 'on' : ''}" aria-selected="${tab === 'gear'}">도구 · 업그레이드</button>
    <button type="button" role="tab" data-tab="helpers" class="${tab === 'helpers' ? 'on' : ''}" aria-selected="${tab === 'helpers'}">조수 ${p.helpers.length}/2</button>
  </div>`);

  if (tab === 'gear') {
    html.push('<section class="sheet-section"><h3>사냥 레벨</h3>');
    const huntNeed = p.huntLevel < HUNT.max ? huntExpNeed(p.huntLevel + 1) : null;
    html.push(upRow({
      title: `사냥 레벨 ${p.huntLevel}`,
      value: `${runSeconds(p.huntLevel)}초`,
      note: p.huntLevel < HUNT.max
        ? `다음 ${runSeconds(p.huntLevel + 1)}초 · ${p.exp >= huntNeed ? '경험치 MAX' : `경험치 ${fmt(p.exp)} / ${fmt(huntNeed)}`}`
        : '최고 레벨이에요',
      action: levelButton('upgrade:hunt', p.exp, huntNeed),
      progress: huntNeed ? Math.min(1, p.exp / huntNeed) : 1,
    }));
    html.push('</section>');

    const cur = WEAPONS[p.weaponTier - 1];
    const next = p.weaponTier < WEAPONS.length ? WEAPONS[p.weaponTier] : null;
    const nextOpen = next ? canBuyTier(next.tier) : false;
    html.push('<section class="sheet-section"><h3>도구</h3>');
    html.push(upRow({
      thumb: weaponSrc(p.weaponTier),
      title: `${cur.name} · ${p.weaponTier}단계`,
      value: `초당 ${dpsOf(atk, atk.mode === 'multi' ? atk.picks : 1).toFixed(1)}`,
      note: next ? (nextOpen ? `다음 ${next.name}` : `다음 ${next.name} · 시즌 ${next.unlockSeason}에서 열려요`) : '마지막 도구예요',
      action: next
        ? (nextOpen ? buyButton(weaponCost(p.weaponTier + 1), p.gold, true, 'upgrade:weapon')
          : `<span class="buy locked">시즌 ${next.unlockSeason}</span>`)
        : '<span class="buy max">최고</span>',
      progress: p.weaponTier / WEAPONS.length,
    }));
    html.push('</section>');

    for (const group of TRACK_GROUPS) {
      const keys = group.keys.filter(key => key in TRACKS);
      if (!keys.length) continue;
      html.push(`<section class="sheet-section"><h3>${group.name}</h3>`);
      for (const key of keys) {
        const t = TRACKS[key];
        const lv = p.tracks[key];
        const open = trackOpen(key);
        if (!open) {
          html.push(`<div class="up-row locked"><div class="up-main"><div class="up-line"><b>${t.name}</b><em>시즌 ${t.unlockSeason}</em></div>
            <small>${t.note}</small></div><span class="buy locked">잠김</span></div>`);
          continue;
        }
        const need = lv < t.max ? trackExpNeed(key, lv + 1) : null;
        html.push(upRow({
          title: t.name,
          value: `Lv.${lv} ${trackValueText(key, lv)}`,
          note: lv < t.max
            ? `다음 Lv.${lv + 1} ${trackValueText(key, lv + 1)} · ${p.exp >= need ? '경험치 MAX' : `경험치 ${fmt(p.exp)} / ${fmt(need)}`}`
            : `최고 레벨(MAX) · ${t.note}`,
          action: levelButton(`upgrade:track:${key}`, p.exp, need),
          progress: need ? Math.min(1, p.exp / need) : 1,
        }));
      }
      html.push('</section>');
    }
  } else {
    html.push('<section class="sheet-section"><h3>조수</h3>');
    if (!p.helpers.length) html.push('<p class="sheet-note">조수는 마당을 걸어 다니며 몰린 곳을 찾아 공격하고, 사냥 중에 고용해도 바로 합류해요.</p>');
    p.helpers.forEach((helper, i) => {
      const w = WEAPONS[helper.tier - 1];
      const nextW = helper.tier < WEAPONS.length ? WEAPONS[helper.tier] : null;
      const nextOpen = nextW ? canBuyTier(nextW.tier) : false;
      const hAtk = attackFor(helper.tier, helper, p.huntLevel, HELPER.cdFactor[i]);
      html.push(`<div class="helper-head"><b>${i + 1}번 조수 · ${w.name}</b><em>초당 ${dpsOf(hAtk, hAtk.mode === 'multi' ? hAtk.picks : 1).toFixed(1)}</em></div>`);
      html.push(upRow({
        thumb: weaponSrc(helper.tier),
        title: nextW ? (nextOpen ? `무기 → ${nextW.name}` : `${nextW.name} · 시즌 ${nextW.unlockSeason}`) : '무기 최고 단계',
        value: `${helper.tier}단계`,
        note: nextW ? (nextOpen ? '조수 무기도 따로 올려요' : '다음 시즌이 열리면 올릴 수 있어요') : '더 올릴 무기가 없어요',
        action: nextW
          ? (nextOpen ? buyButton(Math.round(weaponCost(helper.tier + 1) * HELPER.weaponFactor), p.gold, true, `upgrade:helperWeapon:${i}`)
            : `<span class="buy locked">시즌 ${nextW.unlockSeason}</span>`)
          : '<span class="buy max">최고</span>',
        progress: helper.tier / WEAPONS.length,
      }));
      html.push('<div class="mini-grid">');
      for (const key of ['power', 'speed', 'range']) {
        const lv = helper[key];
        html.push(miniCard({
          label: TRACKS[key].name,
          value: trackValueText(key, lv),
          cost: lv < TRACKS[key].max ? Math.round(trackCost(key, lv + 1) * HELPER.costFactor) : null,
          gold: p.gold,
          action: `upgrade:helperTrack:${i}:${key}`,
        }));
      }
      html.push('</div>');
    });
    for (let i = p.helpers.length; i < 2; i += 1) {
      html.push(upRow({
        thumb: `/games/ant-hunter/art/helper${i + 1}.png?v=20261212-helperart4`,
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

function expBar(p) {
  const maxed = p.huntLevel >= HUNT.max;
  const need = maxed ? null : huntExpNeed(p.huntLevel + 1);
  const ready = !maxed && p.exp >= need;
  const pct = maxed || ready ? 100 : Math.min(100, (p.exp / need) * 100);
  return `<div class="sheet-exp ${ready ? 'ready' : ''} ${maxed ? 'maxed' : ''}">
    <div class="exp-line"><span>경험치</span><b>${ready || maxed ? 'MAX' : fmt(p.exp) + ' EXP'}</b></div>
    <div class="exp-track"><i style="width:${pct.toFixed(1)}%"></i></div>
    <small>${maxed
      ? '사냥 레벨이 최고예요. 남은 경험치는 다른 능력에 쓰세요.'
      : ready
        ? `가득 찼어요. 다음 레벨까지 ${fmt(need)} EXP · 레벨 업을 누르면 경험치는 0부터 다시 쌓입니다.`
        : `다음 레벨까지 ${fmt(need)} EXP · 생물을 쫓아낼 때마다 쌓여요.`}</small>
  </div>`;
}

/* 능력 레벨은 경험치로만 올려요. 가득 차면 MAX와 함께 버튼이 활성화됩니다. */
function levelButton(action, exp, need) {
  if (need === null) return '<span class="buy max">MAX</span>';
  const ready = exp >= need;
  return `<button class="buy level ${ready ? 'ready' : ''}" data-buy="${action}" ${ready ? '' : 'disabled'}>${ready ? '레벨 업' : `${fmt(need)} EXP`}</button>`;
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
    button.addEventListener('click', () => buy(button.dataset.buy));
  });
}

function buy(action) {
  const p = state.profile;
  const [, kind, a, b] = action.split(':');
  let cost = 0, done = false;
  if (kind === 'hunt' && p.huntLevel < HUNT.max) {
    const need = huntExpNeed(p.huntLevel + 1);
    if (p.exp >= need) { p.exp = 0; p.huntLevel += 1; done = true; }
  } else if (kind === 'weapon' && p.weaponTier < WEAPONS.length && canBuyTier(p.weaponTier + 1)) {
    cost = weaponCost(p.weaponTier + 1);
    if (p.gold >= cost) { p.gold -= cost; p.weaponTier += 1; done = true; }
  } else if (kind === 'track' && trackOpen(a) && p.tracks[a] < TRACKS[a].max) {
    const need = trackExpNeed(a, p.tracks[a] + 1);
    if (p.exp >= need) { p.exp = 0; p.tracks[a] += 1; done = true; }
  } else if (kind === 'helper' && p.helpers.length <= Number(a) && p.helpers.length < 2) {
    cost = HELPER.hireCost[p.helpers.length];
    if (p.gold >= cost) { p.gold -= cost; p.helpers.push({ tier: 1, power: 0, speed: 0, range: 0 }); done = true; }
  } else if (kind === 'helperWeapon' && p.helpers[a] && p.helpers[a].tier < WEAPONS.length && canBuyTier(p.helpers[a].tier + 1)) {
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
    const world = state.world;
    world.stats = combatStats(p);
    world.player.attack = attackFor(p.weaponTier, p.tracks, p.huntLevel);
    world.helpers.forEach((helper, i) => {
      if (!p.helpers[i]) return;
      helper.attack = attackFor(p.helpers[i].tier, p.helpers[i], p.huntLevel, HELPER.cdFactor[i]);
    });
    if (p.helpers.length > world.helpers.length) {
      for (let i = world.helpers.length; i < p.helpers.length; i += 1) {
        /* 사냥 중에 고용한 조수도 바로 합류해 같은 방식으로 걷는다. */
        world.helpers.push({
          kind: 'helper', index: i, x: state.width * (i ? 0.86 : 0.14), y: state.height * 0.94,
          vx: 0, vy: 0, dir: -Math.PI / 2, flip: 1, walk: 0, speedNow: 0, strikeT: 0, swings: 0,
          attack: attackFor(p.helpers[i].tier, p.helpers[i], p.huntLevel, HELPER.cdFactor[i]),
          next: 0.6, aim: null, retarget: 0, target: null, patrol: null, patrolWait: 0,
        });
      }
    }
  }
  renderSheet();
  refreshHud(true);
}

/* ----------------------------------------------------------------- boot -- */

function bindUi() {
  $('btn-start').addEventListener('click', () => startRun('hunt'));
  $('btn-again').addEventListener('click', () => startRun('hunt'));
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
  if (el.resultNext) {
    el.resultNext.addEventListener('click', () => {
      const id = state.lastClear;
      if (!id) return;
      switchSeason(state.profile, id);
      persist();
      el.result.hidden = true;
      el.entry.hidden = false;
      state.world = null;
      state.lastClear = null;
      resize();
      refreshStart();
      ensureIdleWorld();
      openSheet('season');
    });
  }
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
      resetDrag();
      if (state.running && !state.sheet) { state.paused = true; }
      audio.stopBgm();
      persist();
    } else if (state.running && !state.sheet) {
      state.last = performance.now();
      state.paused = false;
      audio.startBgm(state.mode === 'boss' ? 'boss' : 'hunt');
    }
  });
  window.addEventListener('resize', () => { resize(); });
  window.addEventListener('beforeunload', () => persist());
}

function receive(event) {
  if (event.source !== window.parent || event.origin !== location.origin) return;
  const message = event.data;
  if (message?.source !== 'ojjuda-world') return;
  if (message.type === 'ojjuda-ant-init' && state.ranking.allowed === null) {
    const owner = typeof message.owner === 'string' && message.owner !== 'guest' ? message.owner : null;
    state.owner = owner || 'guest';
    state.ranking.allowed = message.ranking === true;
    clearTimeout(state.ranking.timer);
    state.ranking.timer = null;
    state.profile = loadProfile(state.owner);
    if (state.ready && !state.running) {
      applySettings();
      resize();
      refreshStart();
      ensureIdleWorld();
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
    if (!state.ranking.allowed || state.ranking.timer === null || message.requestId !== state.ranking.requestId) return;
    clearTimeout(state.ranking.timer);
    state.ranking.timer = null;
    if (message.error) { ladderFailure(); return; }
    state.ranking.rows = Array.isArray(message.rows) ? message.rows : [];
    paintLadder(state.ranking.rows);
  }
}

async function boot() {
  bindUi();
  bindInput();
  resize();
  el.ladderRetry.addEventListener('click', requestLadder);
  if (state.embedded) window.addEventListener('message', receive);
  requestLadder();
  await loadArt().catch(error => console.warn('art', error));
  buildFloor(state.width, state.height, season().theme);
  applySettings();
  refreshStart();
  state.ready = true;
  if (!state.embedded) {
    el.ladderMe.textContent = '오락실에서 열면 이번 달 순위와 내 순위가 보여요.';
    el.ladderList.hidden = true;
  }
  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

window.addEventListener('error', event => {
  console.error(event.error || event.message);
});

window.OjjudaAntHunter = { state, art, fx };
export { state };
