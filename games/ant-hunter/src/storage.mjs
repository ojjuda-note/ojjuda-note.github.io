/* 개미 사냥 — per-account save in localStorage. */
import { newProfile, WEAPONS, TRACKS, HUNT } from './balance.mjs';

const KEY = 'ojjuda:ant-hunter:v1:';

function sanitize(raw, owner) {
  const base = newProfile(owner);
  if (!raw || typeof raw !== 'object') return base;
  const num = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : fallback);
  const out = { ...base };
  out.gold = num(raw.gold, 0, 1e12, 0);
  out.huntLevel = num(raw.huntLevel, 1, HUNT.max, 1);
  out.weaponTier = num(raw.weaponTier, 1, WEAPONS.length, 1);
  out.tracks = {
    power: num(raw.tracks?.power, 0, TRACKS.power.max, 0),
    speed: num(raw.tracks?.speed, 0, TRACKS.speed.max, 0),
    range: num(raw.tracks?.range, 0, TRACKS.range.max, 0),
  };
  out.helpers = Array.isArray(raw.helpers) ? raw.helpers.slice(0, 2).map(h => ({
    tier: num(h?.tier, 1, WEAPONS.length, 1),
    power: num(h?.power, 0, TRACKS.power.max, 0),
    speed: num(h?.speed, 0, TRACKS.speed.max, 0),
    range: num(h?.range, 0, TRACKS.range.max, 0),
  })) : [];
  out.kills = num(raw.kills, 0, 1e12, 0);
  out.killsSeason = num(raw.killsSeason, 0, 1e12, 0);
  out.bossWins = num(raw.bossWins, 0, 1e9, 0);
  out.goldenKills = num(raw.goldenKills, 0, 1e9, 0);
  out.bestCombo = num(raw.bestCombo, 0, 1e9, 0);
  out.monthly = {
    key: typeof raw.monthly?.key === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.monthly.key) ? raw.monthly.key : '',
    kills: num(raw.monthly?.kills, 0, 1e9, 0),
  };
  out.bestRun = {
    kills: num(raw.bestRun?.kills, 0, 1e9, 0),
    gold: num(raw.bestRun?.gold, 0, 1e12, 0),
    combo: num(raw.bestRun?.combo, 0, 1e9, 0),
  };
  out.codex = {};
  if (raw.codex && typeof raw.codex === 'object') {
    for (const [k, v] of Object.entries(raw.codex)) if (/^(ant[1-5]|queen)$/.test(k)) out.codex[k] = num(v, 0, 1e12, 0);
  }
  out.achievements = {};
  if (raw.achievements && typeof raw.achievements === 'object') {
    for (const [k, v] of Object.entries(raw.achievements)) if (v === true) out.achievements[k] = true;
  }
  out.seasons = { ants: { kills: 0, cleared: false, bestBoss: null } };
  if (raw.seasons?.ants) {
    out.seasons.ants = {
      kills: num(raw.seasons.ants.kills, 0, 1e12, 0),
      cleared: raw.seasons.ants.cleared === true,
      bestBoss: Number.isFinite(raw.seasons.ants.bestBoss) ? Math.round(raw.seasons.ants.bestBoss) : null,
    };
  }
  out.settings = {
    bgm: raw.settings?.bgm !== false,
    sfx: raw.settings?.sfx !== false,
    haptics: raw.settings?.haptics !== false,
  };
  out.updatedAt = num(raw.updatedAt, 0, 4e12, 0);
  return out;
}

export function loadProfile(owner) {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + (owner || 'guest')) || 'null');
    return sanitize(raw, owner || 'guest');
  } catch {
    return newProfile(owner || 'guest');
  }
}

let pending = null;
export function saveProfile(profile) {
  profile.updatedAt = Date.now();
  try {
    localStorage.setItem(KEY + (profile.owner || 'guest'), JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

/* Small helpers shared by the UI. */
export const totalKills = profile => profile.kills + profile.killsSeason - profile.killsSeason + profile.kills;
