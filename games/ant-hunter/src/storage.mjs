/* 개미 사냥 — per-account save in localStorage (season 1 saves stay valid). */
import {
  newProfile, WEAPONS, TRACKS, HUNT, TRACK_ORDER, SEASONS, seasonById, weaponSeason, seasonUnlocked,
} from './balance.mjs';

const KEY = 'ojjuda:ant-hunter:v1:';
const SPECIES_IDS = /^(ant[1-5]|roach[1-5]|cent[1-5]|rat[1-5]|queen|queenroach|queencent|queenrat)$/;

function sanitize(raw, owner) {
  const base = newProfile(owner);
  if (!raw || typeof raw !== 'object') return base;
  const num = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : fallback);
  const out = { ...base };

  /* season: only a playable, unlocked season can be current */
  const wanted = seasonById(typeof raw.season === 'string' ? raw.season : 'ants');
  out.season = wanted.planned ? 'ants' : wanted.id;

  out.gold = num(raw.gold, 0, 1e12, 0);
  /* 경험치는 능력 레벨업에만 쓰는 풀이에요. 레벨 업을 누르면 0부터 다시 쌓입니다. */
  out.exp = num(raw.exp, 0, 1e12, 0);
  out.huntLevel = num(raw.huntLevel, 1, HUNT.max, 1);
  out.weaponTier = num(raw.weaponTier, 1, WEAPONS.length, 1);
  out.tracks = {};
  for (const key of TRACK_ORDER) out.tracks[key] = num(raw.tracks?.[key], 0, TRACKS[key].max, 0);
  out.helpers = Array.isArray(raw.helpers) ? raw.helpers.slice(0, 2).map(h => ({
    tier: num(h?.tier, 1, WEAPONS.length, 1),
    power: num(h?.power, 0, TRACKS.power.max, 0),
    speed: num(h?.speed, 0, TRACKS.speed.max, 0),
    range: num(h?.range, 0, TRACKS.range.max, 0),
  })) : [];
  out.kills = num(raw.kills, 0, 1e12, 0);
  out.bossWins = num(raw.bossWins, 0, 1e9, 0);
  out.goldenKills = num(raw.goldenKills, 0, 1e9, 0);
  out.bestCombo = num(raw.bestCombo, 0, 1e9, 0);
  /* monthly.points is this month's best single run in points (older saves held a kill count). */
  out.monthly = {
    key: typeof raw.monthly?.key === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.monthly.key) ? raw.monthly.key : '',
    points: num(raw.monthly?.points ?? raw.monthly?.kills, 0, 1e9, 0),
  };
  out.bestRun = {
    kills: num(raw.bestRun?.kills, 0, 1e9, 0),
    gold: num(raw.bestRun?.gold, 0, 1e12, 0),
    combo: num(raw.bestRun?.combo, 0, 1e9, 0),
  };
  out.codex = {};
  if (raw.codex && typeof raw.codex === 'object') {
    for (const [k, v] of Object.entries(raw.codex)) if (SPECIES_IDS.test(k)) out.codex[k] = num(v, 0, 1e12, 0);
  }
  out.achievements = {};
  if (raw.achievements && typeof raw.achievements === 'object') {
    for (const [k, v] of Object.entries(raw.achievements)) if (v === true) out.achievements[k] = true;
  }
  /* Per-season records. A season 1 save from before seasons existed keeps its
     killsSeason as the season 1 record, and bossWins stays as it was. */
  out.seasons = {};
  for (const season of SEASONS) {
    if (season.planned) continue;
    out.seasons[season.id] = { kills: 0, cleared: false, bestBoss: null, bossWins: 0 };
  }
  if (raw.seasons && typeof raw.seasons === 'object') {
    for (const [id, rec] of Object.entries(raw.seasons)) {
      if (!out.seasons[id] || !rec || typeof rec !== 'object') continue;
      out.seasons[id] = {
        kills: num(rec.kills, 0, 1e12, 0),
        cleared: rec.cleared === true,
        bestBoss: Number.isFinite(rec.bestBoss) ? Math.round(rec.bestBoss) : null,
        bossWins: num(rec.bossWins, 0, 1e9, 0),
      };
    }
  }
  /* Legacy: a v1 save tracked the running season as killsSeason and every boss
     win as one counter. Carry that into the season 1 record once. */
  const legacyKills = num(raw.killsSeason, 0, 1e12, 0);
  if (legacyKills > out.seasons.ants.kills) out.seasons.ants.kills = legacyKills;
  if (out.seasons.ants.bossWins === 0 && out.bossWins > 0) out.seasons.ants.bossWins = out.bossWins;
  if (out.bossWins === 0) out.bossWins = Object.values(out.seasons).reduce((sum, rec) => sum + rec.bossWins, 0);
  /* A cleared season is recorded as cleared even if only the boss counter survived. */
  if (out.seasons.ants.bossWins > 0) out.seasons.ants.cleared = true;

  /* The current season cannot be one that is still locked. */
  if (!seasonUnlocked(out, out.season)) out.season = 'ants';
  out.killsSeason = out.seasons[out.season]?.kills || 0;

  /* A weapon unlocked by a season that is not open yet falls back to the best owned one. */
  if (weaponSeason(out.weaponTier) > 1 && !seasonUnlocked(out, seasonIdForWeapon(out.weaponTier))) {
    let tier = out.weaponTier;
    while (tier > 1 && !seasonUnlocked(out, seasonIdForWeapon(tier))) tier -= 1;
    out.weaponTier = tier;
  }

  out.settings = {
    bgm: raw.settings?.bgm !== false,
    sfx: raw.settings?.sfx !== false,
    haptics: raw.settings?.haptics !== false,
  };
  out.updatedAt = num(raw.updatedAt, 0, 4e12, 0);
  return out;
}

/* Which season a weapon tier belongs to. */
export function seasonIdForWeapon(tier) {
  const seasonIndex = weaponSeason(tier);
  const season = SEASONS.find(s => s.index === seasonIndex);
  return season ? season.id : 'ants';
}

export function loadProfile(owner) {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + (owner || 'guest')) || 'null');
    return sanitize(raw, owner || 'guest');
  } catch {
    return newProfile(owner || 'guest');
  }
}

export function saveProfile(profile) {
  profile.updatedAt = Date.now();
  try {
    localStorage.setItem(KEY + (profile.owner || 'guest'), JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

/* Switching seasons keeps every upgrade; only the running record changes. */
export function switchSeason(profile, seasonId) {
  const season = seasonById(seasonId);
  if (season.planned || !seasonUnlocked(profile, season.id)) return false;
  profile.season = season.id;
  profile.killsSeason = profile.seasons[season.id]?.kills || 0;
  return true;
}

export const totalKills = profile => profile.kills;
export { sanitize };
