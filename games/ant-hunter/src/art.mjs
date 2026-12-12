/*
 * 개미 사냥 — art: sprite loading, baked animation frames, tools, effects.
 *
 * Every creature is a generated studio render of its body only. The limbs are
 * drawn procedurally and baked into six animation frames at load time, so
 * hundreds of creatures stay cheap to draw:
 *   ant       six legs on the thorax, two antennae, abdomen bob
 *   roach     six long spiny legs, very long antennae, wing shimmer, flight pose
 *   centipede a segmented trunk that slithers, a wave of legs down both sides
 *   rat       four legs, a long tapered tail, whiskers
 */
import { SEASONS, OBSTACLES, WEAPONS, seasonById } from './balance.mjs';

const BASE = '/games/ant-hunter/art';
const VER = '20261212-helperart4';
const url = name => `${BASE}/${name}.png?v=${VER}`;

const OBSTACLE_FILES = { rock: 'o-rock', leaf: 'o-leaf', crate: 'o-crate', crumb: 'o-crumb', hole: 'o-hole', counter: 'o-counter', slab: 'o-slab' };

/* Body-only render of every species and boss, keyed by the id in balance.mjs. */
const CREATURE_FILES = {
  ant1: 'ant1-body', ant2: 'ant2-body', ant3: 'ant3-body', ant4: 'ant4-body', ant5: 'ant5-body', queen: 'queen-body',
  roach1: 'roach1-body', roach2: 'roach2-body', roach3: 'roach3-body', roach4: 'roach4-body', roach5: 'roach5-body',
  queenroach: 'queenroach-body',
  cent1: 'cent1-body', cent2: 'cent2-body', cent3: 'cent3-body', cent4: 'cent4-body', cent5: 'cent5-body',
  queencent: 'queencent-body',
  rat1: 'rat1-body', rat2: 'rat2-body', rat3: 'rat3-body', rat4: 'rat4-body', rat5: 'rat5-body', queenrat: 'queenrat-body',
};

/* Where the limbs attach, per rig. All values are fractions of the body box. */
const RIGS = {
  ant: {
    frame: 128, bodyRatio: 0.58, kind: 'hexapod',
    hip: [0.365, 0.425, 0.485], hipX: 0.17, head: 0.07,
    femur: 0.082, tibia: 0.098, tarsus: 0.043, legWidth: 5.0,
    antenna: { len: 0.155, spread: 0.95, width: 1.7, from: 0.026 },
    colors: ['#5e2f16', '#c98a52', '#8a4a2a'],
  },
  roach: {
    frame: 128, bodyRatio: 0.6, kind: 'hexapod',
    hip: [0.3, 0.37, 0.44], hipX: 0.3, head: 0.09,
    femur: 0.115, tibia: 0.135, tarsus: 0.06, legWidth: 4.4, spikes: true,
    antenna: { len: 0.34, spread: 1.05, width: 1.5, from: 0.03 },
    colors: ['#3a2313', '#c08a4e', '#7d5227'],
  },
  centipede: {
    frame: 132, bodyRatio: 0.74, kind: 'myriapod',
    pairs: 13, legLen: 0.085, legWidth: 3.2, wave: 1.15,
    antenna: { len: 0.075, spread: 0.5, width: 1.6, from: 0.012 },
    colors: ['#4a2a12', '#d0a05a', '#8a5c22'],
  },
  rat: {
    frame: 132, bodyRatio: 0.64, kind: 'quadruped',
    hip: [0.3, 0.72], hipX: 0.33,
    femur: 0.075, tibia: 0.07, foot: 0.045, legWidth: 7.5,
    tail: { len: 0.62, width: 0.011 },
    colors: ['#4a3a30', '#b3a08d', '#7d6a5a'],
  },
};

/* Per-species palettes keep five creatures of one rig readable apart. */
const PALETTES = {
  ant1: ['#5e2f16', '#c98a52', '#8a4a2a'],
  ant2: ['#4d1f10', '#c07349', '#7b3320'],
  ant3: ['#241c19', '#8b7b72', '#3b302c'],
  ant4: ['#4a2112', '#c07f55', '#7d3a22'],
  ant5: ['#12100f', '#776b64', '#241f1e'],
  queen: ['#361209', '#a8623c', '#5a2417'],
  roach1: ['#6b4a24', '#e0c088', '#9c7434'],
  roach2: ['#4a2c14', '#d3a463', '#8a5c2a'],
  roach3: ['#33200f', '#b98a4f', '#71491f'],
  roach4: ['#452112', '#cf8c4f', '#8a4a22'],
  roach5: ['#241a13', '#8a7565', '#3d2f26'],
  queenroach: ['#3a1a0d', '#b86a35', '#6d3316'],
  cent1: ['#8a6a2c', '#efd79a', '#b39149'],
  cent2: ['#6d2412', '#e08a66', '#9a3a20'],
  cent3: ['#5d5220', '#d9cd7d', '#8a7a30'],
  cent4: ['#1c2622', '#7f9a8a', '#31423a'],
  cent5: ['#3b2a18', '#b59a70', '#6d5233'],
  queencent: ['#3a1208', '#b0603a', '#6a2414'],
  rat1: ['#6f6a68', '#d6cfca', '#9a948f'],
  rat2: ['#5a4026', '#c6a173', '#8a6540'],
  rat3: ['#4a4a4c', '#b6b6b8', '#7d7d80'],
  rat4: ['#4a3520', '#b09060', '#7c5c34'],
  rat5: ['#33281f', '#8f7a62', '#584839'],
  queenrat: ['#242424', '#8d8d90', '#4a4a4c'],
};

export const art = {
  ready: false, images: {}, frames: {}, deadFrames: {}, bossFrames: {}, bossDead: {},
  floorTheme: null, floorCache: null, shadowSprite: null, helper: [], weapons: {}, previews: {},
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image ' + src));
    img.src = src;
  });
}

const weaponFile = w => `w${String(w.tier).padStart(2, '0')}-${w.id}`;

export async function loadArt() {
  const jobs = [];
  const key = (k, src) => jobs.push(loadImage(src).then(img => { art.images[k] = img; }).catch(() => {}));
  for (const [id, file] of Object.entries(CREATURE_FILES)) key(id, url(file));
  WEAPONS.forEach(w => key(w.id, url(weaponFile(w))));
  Object.entries(OBSTACLE_FILES).forEach(([k, f]) => key('obstacle-' + k, url(f)));
  key('helper1', url('helper1'));
  key('helper2', url('helper2'));
  await Promise.all(jobs);

  art.helper = [art.images.helper1, art.images.helper2].filter(Boolean);
  WEAPONS.forEach(w => { if (art.images[w.id]) art.weapons[w.id] = art.images[w.id]; });

  for (const season of SEASONS) {
    if (season.planned) continue;
    season.species.forEach((spec, index) => {
      const img = art.images[spec.id];
      if (!img) return;
      const built = buildFrames(img, spec);
      art.frames[`${season.id}:${index}`] = built.walk;
      art.deadFrames[`${season.id}:${index}`] = built.dead;
    });
    const boss = season.boss;
    const bossImg = boss && art.images[boss.id];
    if (bossImg) {
      const built = buildFrames(bossImg, { ...boss, boss: true });
      art.bossFrames[season.id] = built.walk;
      art.bossDead[season.id] = built.dead;
    }
  }
  art.ready = true;
  return art;
}

/* ------------------------------------------------------------ rig baking -- */

const TAU = Math.PI * 2;

function limb(ctx, ax, ay, bx, by, w0, w1, dark, light, mid) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  ctx.beginPath();
  ctx.moveTo(ax + nx * w0, ay + ny * w0);
  ctx.lineTo(bx + nx * w1, by + ny * w1);
  ctx.lineTo(bx - nx * w1, by - ny * w1);
  ctx.lineTo(ax - nx * w0, ay - ny * w0);
  ctx.closePath();
  const g = ctx.createLinearGradient(ax + nx * w0, ay + ny * w0, ax - nx * w0, ay - ny * w0);
  g.addColorStop(0, dark); g.addColorStop(0.34, mid); g.addColorStop(0.62, light); g.addColorStop(1, mid);
  ctx.fillStyle = g;
  ctx.fill();
}

function joint(ctx, x, y, r, dark, light) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = dark;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - r * 0.28, y - r * 0.32, r * 0.6, 0, TAU);
  ctx.fillStyle = light;
  ctx.globalAlpha = 0.5;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function rigFor(spec) {
  const base = RIGS[spec.rig] || RIGS.ant;
  const colors = PALETTES[spec.id] || base.colors;
  return { ...base, colors };
}

/*
 * Bakes one creature into six animation frames plus a tipped-over frame.
 * The studio render supplies the body; the limbs are drawn from the anchors the
 * rig defines so every leg grows from the right place on that shape.
 */
function buildFrames(img, spec) {
  const rig = rigFor(spec);
  const size = spec.boss ? Math.round(rig.frame * 1.45) : rig.frame;
  const bodyLong = size * rig.bodyRatio;
  const scale = bodyLong / Math.max(img.width, img.height);
  const bw = img.width * scale, bh = img.height * scale;
  const colors = rig.colors;
  const walk = [];
  for (let f = 0; f < 6; f += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.translate(size / 2, size / 2);
    const phase = (f / 6) * TAU;
    if (rig.kind === 'myriapod') drawMyriapod(ctx, phase, size, rig, colors, img, bw, bh, false);
    else if (rig.kind === 'quadruped') drawQuadruped(ctx, phase, size, rig, colors, img, bw, bh, false);
    else drawHexapod(ctx, phase, size, rig, colors, img, bw, bh, false);
    walk.push(stylizeFrame(canvas, size));
  }
  const dead = document.createElement('canvas');
  dead.width = dead.height = size;
  const dctx = dead.getContext('2d');
  dctx.translate(size / 2, size / 2);
  dctx.save();
  dctx.rotate(Math.PI * 0.94);
  if (rig.kind === 'myriapod') drawMyriapod(dctx, 0, size, rig, colors, img, bw, bh, true);
  else if (rig.kind === 'quadruped') drawQuadruped(dctx, 0, size, rig, colors, img, bw, bh, true);
  else drawHexapod(dctx, 0, size, rig, colors, img, bw, bh, true);
  dctx.restore();
  return { walk, dead: stylizeFrame(dead, size) };
}

/* A cream halo outside a dark rim keeps every creature readable on any floor. */
function stylizeFrame(src, size) {
  const out = document.createElement('canvas');
  out.width = out.height = size;
  const ctx = out.getContext('2d');
  ctx.save();
  ctx.shadowColor = 'rgba(255,247,229,.6)';
  ctx.shadowBlur = size * 0.05;
  ctx.drawImage(src, 0, 0);
  ctx.shadowColor = 'rgba(255,247,229,.4)';
  ctx.drawImage(src, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = 'rgba(20,11,6,.95)';
  ctx.shadowBlur = size * 0.022;
  ctx.drawImage(src, 0, 0);
  ctx.restore();
  ctx.drawImage(src, 0, 0);
  return out;
}

/* ------------------------------------------------------------ hexapods -- */

function drawHexapod(ctx, phase, size, rig, colors, img, bw, bh, dead) {
  const [dark, light, mid] = colors;
  const top = -bh / 2;
  const angles = [-0.26, 0.16, 0.7];
  const femur = size * rig.femur, tibia = size * rig.tibia, tarsus = size * rig.tarsus;
  const thick = Math.max(1.8, rig.legWidth * (size / 128)) * (dead ? 0.92 : 1);
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 3; i += 1) {
      const hipX = side * bw * rig.hipX;
      const hipY = top + rig.hip[i] * bh;
      const tripod = i === 1 ? Math.PI : 0;
      const walkPhase = phase + tripod + (side > 0 ? Math.PI : 0);
      const step = dead ? 0 : Math.sin(walkPhase);
      const lift = dead ? 0 : Math.max(0, Math.cos(walkPhase));
      const a = angles[i] + step * 0.15;
      const kx = hipX + side * Math.cos(a) * femur;
      const ky = hipY + Math.sin(a) * femur - lift * femur * 0.16;
      const a2 = a + (rig.spikes ? 0.5 : 0.46);
      const tx = kx + side * Math.cos(a2) * tibia;
      const ty = ky + Math.sin(a2) * tibia - lift * tibia * 0.12;
      const a3 = a2 + 0.46;
      const fx = tx + side * Math.cos(a3) * tarsus;
      const fy = ty + Math.sin(a3) * tarsus;
      limb(ctx, hipX, hipY, kx, ky, thick * 0.74, thick * 0.52, dark, light, mid);
      limb(ctx, kx, ky, tx, ty, thick * 0.52, thick * 0.34, dark, light, mid);
      limb(ctx, tx, ty, fx, fy, thick * 0.32, thick * 0.14, dark, light, mid);
      joint(ctx, kx, ky, thick * 0.46, dark, light);
      joint(ctx, tx, ty, thick * 0.3, dark, light);
      if (rig.spikes && !dead) {
        // spiny tibia, like a cockroach leg
        for (const t of [0.3, 0.6]) {
          const sx = kx + (tx - kx) * t, sy = ky + (ty - ky) * t;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + Math.cos(a2 + 1.15) * tibia * 0.22, sy + Math.sin(a2 + 1.15) * tibia * 0.22);
          ctx.strokeStyle = dark;
          ctx.lineWidth = thick * 0.3;
          ctx.stroke();
        }
      }
    }
  }
  ctx.save();
  ctx.rotate(dead ? 0 : Math.sin(phase * 2) * 0.022);
  ctx.drawImage(img, -bw / 2, -bh / 2, bw, bh);
  ctx.restore();
  drawAntennae(ctx, phase, size, rig, colors, bh, dead);
}

function drawAntennae(ctx, phase, size, rig, colors, bh, dead) {
  const [dark, light, mid] = colors;
  const cfg = rig.antenna || RIGS.ant.antenna;
  const thick = Math.max(1.0, cfg.width * (size / 128));
  const baseY = -bh / 2 + (rig.head || 0.07) * bh;
  for (let side = -1; side <= 1; side += 2) {
    const sway = dead ? 0 : Math.sin(phase + (side > 0 ? 1.1 : 0)) * 0.16;
    const x0 = side * size * cfg.from, y0 = baseY;
    const a1 = -cfg.spread + sway * 0.3;
    const x1 = x0 + side * Math.cos(a1) * size * cfg.len * 0.55;
    const y1 = y0 + Math.sin(a1) * size * cfg.len * 0.55;
    const a2 = -cfg.spread - 0.35 + sway;
    const x2 = x1 + side * Math.cos(a2) * size * cfg.len * 0.5;
    const y2 = y1 + Math.sin(a2) * size * cfg.len * 0.5;
    const a3 = a2 - 0.5 + sway * 1.2;
    const x3 = x2 + side * Math.cos(a3) * size * cfg.len * 0.35;
    const y3 = y2 + Math.sin(a3) * size * cfg.len * 0.35;
    limb(ctx, x0, y0, x1, y1, thick, thick * 0.75, dark, light, mid);
    limb(ctx, x1, y1, x2, y2, thick * 0.7, thick * 0.45, dark, light, mid);
    limb(ctx, x2, y2, x3, y3, thick * 0.42, thick * 0.18, dark, light, mid);
    joint(ctx, x1, y1, thick * 0.6, dark, light);
  }
}

/* ----------------------------------------------------------- centipedes -- */

/*
 * The body is drawn in thin horizontal slices, each shifted sideways by a
 * travelling wave, which is what makes the trunk slither. Legs step in a
 * metachronal wave down the body — the movement a centipede is known for.
 */
function drawMyriapod(ctx, phase, size, rig, colors, img, bw, bh, dead) {
  const [dark, light, mid] = colors;
  const top = -bh / 2;
  const pairs = rig.pairs;
  const legLen = size * rig.legLen;
  const thick = Math.max(1.2, rig.legWidth * (size / 132));
  const swing = dead ? 0 : bw * 0.07;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < pairs; i += 1) {
      const t = (i + 0.6) / pairs;
      const y = top + t * bh;
      const wave = dead ? 0 : Math.sin(phase * 1.0 - t * Math.PI * 2.2 + (side > 0 ? Math.PI : 0));
      const lift = dead ? 0 : Math.max(0, Math.cos(phase - t * Math.PI * 2.2 + (side > 0 ? Math.PI : 0)));
      const hx = side * bw * 0.32 + Math.sin(phase - t * Math.PI * 2.2) * bw * 0.05;
      const kneeX = hx + side * legLen * 0.75;
      const kneeY = y + wave * legLen * 0.35;
      const footX = kneeX + side * legLen * 0.8;
      const footY = kneeY + legLen * 0.55 - lift * legLen * 0.3;
      limb(ctx, hx, y, kneeX, kneeY, thick * 0.9, thick * 0.6, dark, light, mid);
      limb(ctx, kneeX, kneeY, footX, footY, thick * 0.55, thick * 0.22, dark, light, mid);
    }
  }
  /* body slices */
  const slices = Math.max(24, Math.round(bh / 3));
  for (let i = 0; i < slices; i += 1) {
    const y0 = top + (i / slices) * bh;
    const sy = (i / slices) * bh;
    const dx = dead ? 0 : Math.sin(phase * 2 + (sy / bh) * TAU * rig.wave) * swing;
    ctx.drawImage(img, 0, (i / slices) * img.height, img.width, img.height / slices + 1,
      -bw / 2 + dx, y0, bw, bh / slices + 1.6);
  }
  drawAntennae(ctx, phase, size, { ...rig, head: 0.02 }, colors, bh, dead);
}

/* ------------------------------------------------------------- quadrupeds -- */

function drawQuadruped(ctx, phase, size, rig, colors, img, bw, bh, dead) {
  const [dark, light, mid] = colors;
  const top = -bh / 2;
  const femur = size * rig.femur, tibia = size * rig.tibia, foot = size * rig.foot;
  const thick = Math.max(2.4, rig.legWidth * (size / 132));
  /* tail first so it lies under the body */
  if (rig.tail) {
    const len = size * rig.tail.len;
    const cx = 0, cy = top + bh * 0.94;
    const sway = dead ? 0 : Math.sin(phase * 1.2) * 0.5;
    const dirs = dead ? 0 : [0.4, 1.2, 1.9];
    let px = cx, py = cy;
    for (let i = 0; i < 3; i += 1) {
      const a = Math.PI / 2 + (dirs ? dirs[i] : 1.4) - 1.2 + sway * 0.4 * (i + 1);
      const nx = px + Math.cos(a) * len * 0.36;
      const ny = py + Math.sin(a) * len * 0.36;
      limb(ctx, px, py, nx, ny, thick * (0.55 - i * 0.12), thick * (0.4 - i * 0.1), dark, light, mid);
      px = nx; py = ny;
    }
  }
  const hips = rig.hip;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < hips.length; i += 1) {
      const hipX = side * bw * rig.hipX;
      const hipY = top + hips[i] * bh;
      const walkPhase = phase + (i === 0 ? 0 : Math.PI) + (side > 0 ? Math.PI : 0);
      const step = dead ? 0 : Math.sin(walkPhase);
      const lift = dead ? 0 : Math.max(0, Math.cos(walkPhase));
      const a = (i === 0 ? -0.15 : 0.35) + step * 0.2;
      const kx = hipX + side * Math.cos(a) * femur;
      const ky = hipY + Math.sin(a) * femur - lift * femur * 0.2;
      const tx = kx + side * Math.cos(a + 0.4) * tibia;
      const ty = ky + Math.sin(a + 0.4) * tibia;
      const fx = tx + side * Math.cos(a + 0.2) * foot;
      const fy = ty + Math.sin(a + 0.2) * foot;
      limb(ctx, hipX, hipY, kx, ky, thick * 0.78, thick * 0.55, dark, light, mid);
      limb(ctx, kx, ky, tx, ty, thick * 0.5, thick * 0.34, dark, light, mid);
      joint(ctx, kx, ky, thick * 0.42, dark, light);
      ctx.beginPath();
      ctx.ellipse(fx, fy, thick * 0.55, thick * 0.34, a, 0, TAU);
      ctx.fillStyle = dark;
      ctx.fill();
    }
  }
  ctx.save();
  ctx.rotate(dead ? 0 : Math.sin(phase * 2) * 0.03);
  ctx.drawImage(img, -bw / 2, -bh / 2, bw, bh);
  ctx.restore();
  /* whiskers */
  const headY = top + bh * 0.12;
  ctx.strokeStyle = 'rgba(240,236,228,.55)';
  ctx.lineWidth = Math.max(0.8, size * 0.005);
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(side * bw * 0.18, headY + i * size * 0.012);
      ctx.lineTo(side * bw * 0.5, headY - size * 0.05 + i * size * 0.03);
      ctx.stroke();
    }
  }
}

/* ----------------------------------------------------------------- floors -- */

/*
 * Each season's floor is drawn, not photographed, and baked once per size.
 * The palettes stay light enough that the dark creatures keep their contrast,
 * with a warm pool of light in the middle and a soft vignette at the edges.
 */
const FLOORS = {
  garden: {
    base: ['#f5e9d3', '#e8d8bd'], seam: 'rgba(151,119,84,.2)', seamLight: 'rgba(255,251,240,.55)',
    grain: 'rgba(140,105,70,', light: 'rgba(255,251,238,.6)',
  },
  sink: {
    base: ['#ccd3d6', '#aab4ba'], seam: 'rgba(70,84,92,.3)', seamLight: 'rgba(226,234,238,.5)',
    grain: 'rgba(76,90,98,', light: 'rgba(238,247,252,.5)', theme: 'tile',
  },
  crack: {
    base: ['#c9cdc3', '#a8ada2'], seam: 'rgba(70,78,68,.28)', seamLight: 'rgba(232,238,228,.45)',
    grain: 'rgba(62,70,58,', light: 'rgba(238,246,232,.42)', theme: 'concrete',
  },
  warehouse: {
    base: ['#d9cbb4', '#bfae93'], seam: 'rgba(92,72,50,.26)', seamLight: 'rgba(248,238,220,.45)',
    grain: 'rgba(96,76,52,', light: 'rgba(252,242,224,.5)', theme: 'plank',
  },
};

export function buildFloor(w, h, theme = 'garden') {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const cfg = FLOORS[theme] || FLOORS.garden;
  let seed = 0x9e3779b9;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, cfg.base[0]);
  base.addColorStop(1, cfg.base[1]);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  if (cfg.theme === 'tile') {
    /* kitchen tiles under the sink */
    const tw = 86, th = 96;
    for (let ty = -th; ty < h + th; ty += th) {
      for (let tx = -tw; tx < w + tw; tx += tw) {
        const shade = (rand() - 0.5) * 0.09;
        ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(48,60,68,${-shade})`;
        const ox = (Math.round(ty / th) % 2) * tw * 0.5;
        ctx.fillRect(tx + ox, ty, tw, th);
      }
    }
    ctx.strokeStyle = cfg.seam;
    ctx.lineWidth = 2;
    for (let ty = -th; ty < h + th; ty += th) {
      ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(w, ty); ctx.stroke();
      const ox = (Math.round(ty / th) % 2) * tw * 0.5;
      for (let tx = -tw; tx < w + tw; tx += tw) {
        ctx.beginPath(); ctx.moveTo(tx + ox, ty); ctx.lineTo(tx + ox, ty + th); ctx.stroke();
      }
    }
    /* damp stains near the cabinet line */
    for (let i = 0; i < 26; i += 1) {
      ctx.fillStyle = `rgba(60,72,66,${0.03 + rand() * 0.05})`;
      ctx.beginPath();
      ctx.ellipse(rand() * w, rand() * h, 12 + rand() * 42, 8 + rand() * 26, rand() * 3, 0, TAU);
      ctx.fill();
    }
  } else if (cfg.theme === 'concrete') {
    /* damp stone slabs with hairline cracks and wet patches */
    let y = -30;
    while (y < h) {
      const ph = 74 + rand() * 46;
      ctx.fillStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '54,60,50'},${0.02 + rand() * 0.05})`;
      ctx.fillRect(0, y, w, ph);
      ctx.fillStyle = cfg.seam;
      ctx.fillRect(0, y + ph - 1.6, w, 1.6);
      ctx.fillStyle = cfg.seamLight;
      ctx.fillRect(0, y + ph, w, 1);
      y += ph;
    }
    ctx.strokeStyle = 'rgba(50,56,46,.34)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 16; i += 1) {
      let cx = rand() * w, cy = rand() * h;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 4; s += 1) {
        cx += (rand() - 0.5) * 70;
        cy += (rand() - 0.3) * 60;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 12; i += 1) {
      ctx.fillStyle = `rgba(120,150,150,${0.04 + rand() * 0.06})`;
      ctx.beginPath();
      ctx.ellipse(rand() * w, rand() * h, 16 + rand() * 40, 10 + rand() * 26, rand() * 3, 0, TAU);
      ctx.fill();
    }
  } else if (cfg.theme === 'plank') {
    /* warehouse: wide boards with cement patches */
    let y = -24;
    while (y < h) {
      const ph = 56 + rand() * 30;
      const shade = (rand() - 0.5) * 0.08;
      ctx.fillStyle = shade > 0 ? `rgba(255,250,236,${shade})` : `rgba(110,84,56,${-shade})`;
      ctx.fillRect(0, y, w, ph);
      ctx.fillStyle = cfg.seam;
      ctx.fillRect(0, y + ph - 1.5, w, 1.5);
      ctx.fillStyle = cfg.seamLight;
      ctx.fillRect(0, y + ph, w, 1);
      y += ph;
    }
    for (let i = 0; i < 5; i += 1) {
      const px = rand() * w, py = rand() * h, pw = 90 + rand() * 110, phh = 70 + rand() * 90;
      ctx.fillStyle = 'rgba(150,152,148,.35)';
      ctx.beginPath();
      ctx.ellipse(px, py, pw * 0.5, phh * 0.5, rand(), 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < 240; i += 1) {
      ctx.fillStyle = `rgba(120,96,64,${0.03 + rand() * 0.05})`;
      ctx.beginPath();
      ctx.arc(rand() * w, rand() * h, 0.6 + rand() * 1.6, 0, TAU);
      ctx.fill();
    }
  } else {
    let y = -24;
    while (y < h) {
      const ph = 62 + rand() * 34;
      const shade = (rand() - 0.5) * 0.07;
      ctx.fillStyle = shade > 0 ? `rgba(255,250,236,${shade})` : `rgba(122,90,58,${-shade})`;
      ctx.fillRect(0, y, w, ph);
      ctx.fillStyle = cfg.seam;
      ctx.fillRect(0, y + ph - 1.5, w, 1.5);
      ctx.fillStyle = cfg.seamLight;
      ctx.fillRect(0, y + ph, w, 1);
      y += ph;
    }
    for (let i = 0; i < (w * h) / 1100; i += 1) {
      ctx.fillStyle = `${cfg.grain}${0.03 + rand() * 0.05})`;
      ctx.beginPath();
      ctx.arc(rand() * w, rand() * h, 0.5 + rand() * 1.3, 0, TAU);
      ctx.fill();
    }
  }

  const light = ctx.createRadialGradient(w / 2, h * 0.2, 0, w / 2, h * 0.2, Math.max(w, h) * 1.05);
  light.addColorStop(0, cfg.light);
  light.addColorStop(0.62, 'rgba(255,247,228,.1)');
  light.addColorStop(1, 'rgba(255,244,220,0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.9);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.72, 'rgba(60,42,28,.07)');
  vig.addColorStop(1, 'rgba(44,30,20,.22)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
  art.floorCache = canvas;
  art.floorTheme = theme;
  art.shadowSprite = art.shadowSprite || bakeShadow();
  return canvas;
}

function bakeShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(22,12,6,.85)');
  g.addColorStop(0.55, 'rgba(22,12,6,.5)');
  g.addColorStop(1, 'rgba(22,12,6,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return c;
}

export function drawFloor(ctx, w, h, theme = 'garden') {
  if (!art.floorCache || art.floorTheme !== theme) buildFloor(w, h, theme);
  ctx.drawImage(art.floorCache, 0, 0, w, h);
}

export function drawShadow(ctx, x, y, r, alpha = 0.34) {
  const sprite = art.shadowSprite || bakeShadow();
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite, x - r, y + r * 0.1 - r * 0.78, r * 2, r * 1.56);
  ctx.globalAlpha = 1;
}

/* --------------------------------------------------------------- drawing -- */

const RATIO = { ant: 0.58, roach: 0.6, centipede: 0.74, rat: 0.64 };

export function drawAnt(ctx, ant, time, seasonId = 'ants') {
  const boss = !!ant.boss;
  const frames = boss ? art.bossFrames[seasonId] : art.frames[`${seasonId}:${ant.sp}`];
  const deadFrame = boss ? art.bossDead[seasonId] : art.deadFrames[`${seasonId}:${ant.sp}`];
  if (!frames?.length && !deadFrame) return;
  const rigName = ant.rig || 'ant';
  const ratio = RATIO[rigName] || 0.58;
  const size = ant.size / ratio;
  const dying = ant.state === 'dying' || ant.state === 'dead';
  if (ant.state === 'burrowed') return;
  const frame = dying ? deadFrame : frames[Math.floor(ant.gait) % frames.length];
  if (!frame) return;
  const diving = ant.state === 'diving';
  ctx.save();
  ctx.translate(ant.x, ant.y);
  if (!dying) {
    const lift = ant.air ? size * 0.09 : 0;
    drawShadow(ctx, 0, size * (ant.air ? 0.3 : 0.17) + lift * 0.3, size * (ant.air ? 0.34 : 0.42), ant.hidden ? 0.14 : ant.air ? 0.22 : 0.34);
  }
  ctx.globalAlpha = ant.hidden ? 0.3 : diving ? 0.45 : 1;
  if (dying) {
    const p = Math.min(1, ant.dieT / 0.85);
    ctx.globalAlpha = (1 - p) * 0.95;
    ctx.rotate(ant.flip * 0.5 * p);
    ctx.scale(1 - p * 0.12, 1 - p * 0.12);
  } else {
    ctx.rotate(ant.dir + Math.PI / 2);
    if (ant.air) {
      ctx.scale(1.1, 1.1);
      ctx.rotate(Math.sin(time * 9) * 0.08);
    }
    if (diving) ctx.scale(0.72, 0.72);
    if (ant.hurt > 0) {
      const k = ant.hurt / 0.22;
      ctx.scale(1 + k * 0.1, 1 - k * 0.12);
    }
  }
  if (ant.golden) {
    ctx.shadowColor = 'rgba(255,196,60,.95)';
    ctx.shadowBlur = 18;
  }
  ctx.drawImage(frame, -size / 2, -size / 2, size, size);
  ctx.restore();

  /* flight: a pair of blurred wings behind the body */
  if (ant.air && !dying) {
    ctx.save();
    ctx.translate(ant.x, ant.y - size * 0.05);
    ctx.rotate(ant.dir + Math.PI / 2);
    const flap = 0.5 + Math.sin(time * 34) * 0.22;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = 'rgba(238,246,255,.8)';
      ctx.beginPath();
      ctx.ellipse(size * 0.3, -size * 0.05, size * 0.28, size * 0.42 * flap, -0.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  if (ant.golden && !dying) {
    const g = ctx.createRadialGradient(ant.x, ant.y, 0, ant.x, ant.y, size * 0.75);
    g.addColorStop(0, 'rgba(255,205,90,.24)');
    g.addColorStop(1, 'rgba(255,205,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(ant.x, ant.y, size * 0.75, 0, TAU); ctx.fill();
  }
}

export function drawObstacle(ctx, ob, time) {
  const img = art.images['obstacle-' + ob.def.id];
  const appear = Math.min(1, ob.born / 0.35);
  const s = ob.def.size * (0.7 + appear * 0.3);
  ctx.save();
  ctx.translate(ob.x, ob.y);
  if (ob.born < ob.warn) {
    const p = ob.born / ob.warn;
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = `rgba(255,196,120,${0.5 + Math.sin(time * 12) * 0.25})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, s * (0.8 + p * 0.2), 0, TAU); ctx.stroke();
    ctx.setLineDash([6, 7]);
    ctx.strokeStyle = `rgba(255,150,90,${0.35 + p * 0.4})`;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1 - p;
    ctx.font = '900 18px system-ui';
    ctx.fillStyle = '#ffb277';
    ctx.textAlign = 'center';
    ctx.fillText('!', 0, -s * 0.62);
    ctx.globalAlpha = 1;
    ctx.restore();
    return;
  }
  ctx.globalAlpha = appear;
  if (ob.def.hide) drawShadow(ctx, 0, s * 0.18, s * 0.52, 0.4);
  if (img) ctx.drawImage(img, -s / 2, -s / 2, s, s);
  else {
    ctx.fillStyle = '#7a6a55';
    ctx.beginPath(); ctx.ellipse(0, 0, s / 2, s / 2.6, 0, 0, TAU); ctx.fill();
  }
  if (ob.hurt > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = ob.hurt / 0.2 * 0.5;
    ctx.fillStyle = '#ffd08a';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  if (ob.pushed > 0) {
    ctx.globalAlpha = Math.min(1, ob.pushed) * 0.7;
    ctx.strokeStyle = 'rgba(255,222,170,.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.52, 0, TAU); ctx.stroke();
  }
  if (ob.maxHp && ob.hp < ob.maxHp) {
    const p = Math.max(0, ob.hp / ob.maxHp);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillRect(-s * 0.3, -s * 0.62, s * 0.6, 4);
    ctx.fillStyle = p > 0.4 ? '#9fd88f' : '#e8a05c';
    ctx.fillRect(-s * 0.3, -s * 0.62, s * 0.6 * p, 4);
  }
  ctx.restore();
}

/* Floor cracks the centipedes dive into. */
export function drawCracks(ctx, cracks, time) {
  for (const crack of cracks) {
    if (crack.dead) continue;
    const open = Math.min(1, crack.born / crack.warn);
    const fade = Math.min(1, crack.life / 1.2);
    ctx.save();
    ctx.globalAlpha = 0.85 * fade;
    if (crack.born < crack.warn) {
      ctx.strokeStyle = `rgba(255,180,120,${0.5 + Math.sin(time * 14) * 0.3})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(crack.points[0].x, crack.points[0].y);
      for (const p of crack.points) ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      continue;
    }
    /* dark fissure with a faint glow inside */
    ctx.beginPath();
    ctx.moveTo(crack.points[0].x, crack.points[0].y);
    for (const p of crack.points) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = 'rgba(18,12,8,.86)';
    ctx.lineWidth = 13 * open;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,170,90,.16)';
    ctx.lineWidth = 5 * open;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,214,150,.1)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

export function drawCloud(ctx, cloud) {
  const p = cloud.life / cloud.max;
  const r = cloud.r * (0.75 + (1 - p) * 0.45);
  if (cloud.kind === 'trap') {
    const g = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, r);
    g.addColorStop(0, `rgba(226,186,96,${0.5 * p})`);
    g.addColorStop(0.72, `rgba(190,142,58,${0.34 * p})`);
    g.addColorStop(1, 'rgba(150,104,36,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cloud.x, cloud.y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(255,236,190,${0.35 * p})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cloud.x, cloud.y, r * 0.94, 0, TAU); ctx.stroke();
    return;
  }
  const g = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, r);
  g.addColorStop(0, `rgba(168,224,168,${0.3 * p})`);
  g.addColorStop(0.6, `rgba(126,196,138,${0.18 * p})`);
  g.addColorStop(1, 'rgba(110,180,120,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cloud.x, cloud.y, r, 0, TAU); ctx.fill();
}

/* ---------------------------------------------------------------- tools -- */

const TOOL_ANIM = {
  needle: { kind: 'stab', size: 66, dur: 0.18 },
  fork2: { kind: 'stab', size: 68, dur: 0.2 },
  fork3: { kind: 'stab', size: 72, dur: 0.2 },
  fork4: { kind: 'stab', size: 74, dur: 0.2 },
  spoon: { kind: 'swing', size: 78, dur: 0.26 },
  spatula: { kind: 'slam', size: 84, dur: 0.3 },
  swatter: { kind: 'slam', size: 88, dur: 0.32 },
  sneaker: { kind: 'stomp', size: 84, dur: 0.34 },
  spray: { kind: 'spray', size: 64, dur: 0.3 },
  flame: { kind: 'spray', size: 80, dur: 0.16 },
  laser: { kind: 'spray', size: 74, dur: 0.16 },
  vacuum: { kind: 'spray', size: 82, dur: 0.16 },
  zap: { kind: 'stab', size: 70, dur: 0.18 },
  trap: { kind: 'slam', size: 72, dur: 0.28 },
  freeze: { kind: 'spray', size: 72, dur: 0.22 },
  sonic: { kind: 'slam', size: 70, dur: 0.26 },
  drone: { kind: 'hover', size: 68, dur: 0.4 },
  plasma: { kind: 'spray', size: 84, dur: 0.2 },
  hook: { kind: 'stab', size: 70, dur: 0.22 },
  press: { kind: 'slam', size: 96, dur: 0.36 },
  fog: { kind: 'spray', size: 78, dur: 0.3 },
};

export function drawWeapon(ctx, anim, time) {
  const img = art.weapons[anim.id];
  if (!img) return;
  const cfg = TOOL_ANIM[anim.id] || TOOL_ANIM.needle;
  const p = Math.min(1, anim.age / cfg.dur);
  const ease = 1 - (1 - p) * (1 - p);
  const dir = anim.dir || { x: 0, y: -1 };
  const base = Math.atan2(dir.y, dir.x) + Math.PI / 2;
  /* 조수가 내려치는 도구는 손에 든 도구와 같은 정도 크기로 — 둘이 한 화면에 보여도 어색하지 않게. */
  const s = cfg.size * (anim.helper ? 0.58 : 1);
  const back = cfg.kind === 'spray' ? 0.5 : 0.22;
  ctx.save();
  ctx.translate(anim.x - dir.x * s * back, anim.y - dir.y * s * back);
  ctx.rotate(base);
  if (cfg.kind === 'stab') {
    ctx.translate(0, -40 * (1 - ease));
    ctx.scale(1, ease > 0.85 ? 1.06 : 1);
  } else if (cfg.kind === 'swing') {
    ctx.rotate(-1.15 + ease * 2.1);
    ctx.translate(0, -26);
  } else if (cfg.kind === 'slam') {
    const lift = (1 - ease) * 46;
    ctx.translate(0, -lift);
    ctx.rotate(-0.5 + ease * 0.5);
    ctx.scale(1 + (1 - ease) * 0.18, 1 - (1 - ease) * 0.1);
  } else if (cfg.kind === 'stomp') {
    const drop = (1 - ease) * 90;
    ctx.translate(0, -drop);
    ctx.scale(1 + (1 - ease) * 0.12, 1 + (1 - ease) * 0.1);
  } else if (cfg.kind === 'hover') {
    ctx.translate(0, -12 - Math.sin(time * 8) * 3);
    ctx.rotate(Math.sin(time * 5) * 0.12);
  } else if (cfg.kind === 'spray') {
    ctx.rotate(-0.22);
    ctx.translate(0, -8 - Math.sin(time * 12) * 2);
  }
  ctx.globalAlpha = (cfg.kind === 'stab' ? 0.24 + ease * 0.7 : Math.min(1, p * 1.8)) * (cfg.kind === 'spray' ? 0.86 : 0.94);
  ctx.drawImage(img, -s / 2, -s / 2, s, s);
  ctx.restore();
}

/*
 * 조수가 든 도구는 지금 무기 등급 그대로다. 도구 그림은 손잡이가 오른쪽 아래,
 * 날이 왼쪽 위로 그려져 있으므로 그 대각선(135°)을 진행 방향에 맞춘다.
 * 손 자리에서만 그리므로 얼굴이나 몸 위를 지나가지 않고, 내려칠 때는
 * 앞으로 짧게 뻗었다가 제자리로 돌아온다.
 */
function drawHelperTool(ctx, helper, s, dir, strike, swing, bob) {
  const tier = helper.attack?.tier || 1;
  const def = WEAPONS[tier - 1];
  const img = def && art.weapons[def.id];
  if (!img) return;
  const len = s * 0.52;
  const ratio = img.naturalHeight / Math.max(1, img.naturalWidth);
  const w = len, h = len * (Number.isFinite(ratio) && ratio > 0 ? ratio : 0.75);
  const reach = s * 0.34 + swing * 5;
  ctx.save();
  ctx.translate(helper.x + Math.cos(dir) * reach, helper.y + Math.sin(dir) * reach - bob);
  ctx.rotate(dir - Math.PI * 1.25);
  /* 내려치는 순간에는 도구가 사냥감 쪽으로 나간 것처럼 손에서 사라진다. */
  ctx.globalAlpha = 0.97 * Math.max(0, 1 - strike * 1.25);
  if (ctx.globalAlpha > 0.02) {
    /* 밝은 바닥에서도 도구 윤곽이 보이게 얇은 그림자를 깔아 준다. */
    ctx.shadowColor = 'rgba(58,38,18,.42)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 1.5;
    ctx.drawImage(img, -w, -h, w, h);
  }
  ctx.restore();
}

/*
 * 조수는 world.mjs가 움직인 자리에 탑뷰로 그린다.
 *  - 스프라이트는 위에서 내려다본 정사각 그림이다. 원본의 가로/세로 비율을
 *    그대로 써서(가로 = 크기 × naturalWidth/naturalHeight) 찌그러지지 않는다.
 *  - 좌우 반전 대신 몸을 진행·공격 방향으로 돌린다. 방향이 바뀌면 한 프레임에
 *    튀지 않고 짧게 미끄러지듯 돌아간다(화면에서만, 시뮬레이션 값은 그대로).
 *  - 걷는 동안은 걸음마다 살짝 튀고 좌우로 흔들리고, 내려칠 때는 사냥감 쪽으로
 *    몸이 반동한다. 그림자는 빛 방향(위 왼쪽)에 맞춰 오른쪽 아래로 깔린다.
 *  - 도구는 조수 몸 바깥, 사냥감 방향 앞쪽에서만 그린다(얼굴·몸을 덮지 않는다).
 */
export function drawHelper(ctx, helper, time, index) {
  const img = art.helper[index];
  const s = 68;
  const dir = Number.isFinite(helper.dir) ? helper.dir : -Math.PI / 2;

  /* 방향을 화면에서만 부드럽게 돌린다. */
  const dt = Math.min(0.06, Math.max(0, time - (helper.artT ?? time)));
  helper.artT = time;
  const prev = Number.isFinite(helper.viewDir) ? helper.viewDir : dir;
  const delta = ((dir - prev + Math.PI * 3) % TAU) - Math.PI;
  helper.viewDir = prev + delta * Math.min(1, dt * 15);

  const speed = helper.speedNow || 0;
  const move = Math.min(1, speed / 80);
  const step = (helper.walk || 0) / 12;
  const idle = Math.sin(time * 1.7 + index * 2.1);
  const bob = Math.abs(Math.sin(step)) * 1.6 * move + (idle * 0.5 + 0.5) * 0.5;
  const waddle = Math.sin(step) * 0.055 * move;
  /* world.mjs가 정한 휘두르는 시간(HELPER_AI.strike)에 맞춰 1 → 0으로 줄어든다. */
  const strike = Math.min(1, Math.max(0, (helper.strikeT || 0) / 0.12));
  const swing = 1 - strike;
  const lunge = Math.sin(swing * Math.PI) * 3.2;

  ctx.save();
  ctx.translate(helper.x, helper.y);
  drawShadow(ctx, 1.5, 3 - bob * 0.4, s * 0.31 + move * 1.2, 0.32 + move * 0.05);

  ctx.save();
  ctx.translate(Math.cos(dir) * lunge, Math.sin(dir) * lunge);
  ctx.translate(0, -bob);
  ctx.rotate(helper.viewDir + Math.PI / 2 + waddle);
  const squash = 1 + Math.sin(step * 2) * 0.02 * move + swing * 0.03;
  ctx.scale(squash, 1 / squash);
  if (img) {
    const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const w = s * (Number.isFinite(ratio) && ratio > 0 ? ratio : 1);
    ctx.drawImage(img, -w / 2, -s / 2, w, s);
  } else {
    ctx.fillStyle = index ? '#d9a13c' : '#4d7a52';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, TAU); ctx.fill();
  }
  ctx.restore();
  ctx.restore();

  /* 조수 손에 든 도구: 몸 앞쪽 손 자리에서 사냥감 방향으로만 뻗는다(얼굴·몸을 덮지 않는다). */
  drawHelperTool(ctx, helper, s, dir, strike, swing, bob);

  /* 도구가 지나간 자리 — 손에서 사냥감까지, 도구 종류에 맞는 모양으로 */
  if (helper.strikeT > 0) drawHelperSwing(ctx, helper, s, dir, strike, swing, bob);
}

/*
 * 조수가 휘두른 자리를 손에서 사냥감까지 그린다. 찌르는 도구는 곧은 선,
 * 내려치는 도구는 짧은 호, 뿌리는 도구는 앞으로 퍼지는 부채꼴이다.
 * 꼬리는 옅고 사냥감 쪽 끝이 밝아, 한 번 지나간 자리처럼 보인다.
 * 조수 몸 밖에서 시작하므로 얼굴·몸을 가리지 않는다.
 */
function drawHelperSwing(ctx, helper, s, dir, strike, swing, bob) {
  const def = WEAPONS[(helper.attack?.tier || 1) - 1];
  const cfg = def ? TOOL_ANIM[def.id] : null;
  const kind = cfg ? cfg.kind : 'slam';
  const aim = helper.aim;
  const gap = aim ? Math.hypot(aim.x - helper.x, aim.y - helper.y) : s * 0.7;
  const reach = Math.max(s * 0.52, Math.min(92, gap));
  const inner = s * 0.42;
  /* 내려치는 순간(swing 0)이 가장 길게 뻗은 상태이고, 끝나면서 손으로 돌아온다. */
  const r = inner + (reach - inner) * (1 - swing * 0.5);
  const fade = strike;
  const SEGS = 16;

  ctx.save();
  ctx.translate(helper.x, helper.y - bob);
  ctx.rotate(dir);
  ctx.lineCap = 'round';
  /* 바닥이 밝아서 흰 선만으로는 묻힌다 — 따뜻한 주황 밑선 위에 흰 심을 그린다. */
  const WARM = 'rgba(255,166,74,1)';
  if (kind === 'spray') {
    ctx.globalAlpha = fade * 0.2;
    ctx.fillStyle = WARM;
    ctx.beginPath();
    ctx.moveTo(inner * 0.7, 0);
    ctx.arc(0, 0, r, -0.34, 0.34);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < SEGS; i += 1) {
      const t0 = -0.3 + (0.6 * i) / SEGS;
      const t1 = -0.3 + (0.6 * (i + 1)) / SEGS;
      const k = 0.5 + 0.5 * ((i + 1) / SEGS);
      ctx.globalAlpha = fade * 0.5 * k;
      ctx.strokeStyle = WARM;
      ctx.lineWidth = 2.6 + 1.6 * k;
      ctx.beginPath(); ctx.arc(0, 0, r, t0, t1); ctx.stroke();
      ctx.globalAlpha = fade * 0.55 * k;
      ctx.strokeStyle = 'rgba(255,250,232,1)';
      ctx.lineWidth = 1 + 1.2 * k;
      ctx.beginPath(); ctx.arc(0, 0, r, t0, t1); ctx.stroke();
    }
  } else if (kind === 'stab' || kind === 'hover') {
    const grad = ctx.createLinearGradient(inner * 0.9, 0, r, 0);
    grad.addColorStop(0, 'rgba(255,166,74,0)');
    grad.addColorStop(0.5, `rgba(255,166,74,${(fade * 0.55).toFixed(3)})`);
    grad.addColorStop(1, `rgba(255,150,60,${(fade * 0.95).toFixed(3)})`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(inner * 0.9, 0);
    ctx.lineTo(r, 0);
    ctx.stroke();
    const core = ctx.createLinearGradient(inner * 0.9, 0, r, 0);
    core.addColorStop(0, 'rgba(255,252,240,0)');
    core.addColorStop(1, `rgba(255,254,246,${(fade * 0.95).toFixed(3)})`);
    ctx.strokeStyle = core;
    ctx.globalAlpha = fade * 0.9;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(inner * 0.95, 0);
    ctx.lineTo(r, 0);
    ctx.stroke();
  } else {
    const a0 = -0.66 + swing * 0.3;
    const a1 = 0.26 + swing * 0.24;
    for (let i = 0; i < SEGS; i += 1) {
      const t0 = a0 + ((a1 - a0) * i) / SEGS;
      const t1 = a0 + ((a1 - a0) * (i + 1)) / SEGS;
      const k = 0.5 + 0.5 * ((i + 1) / SEGS);
      ctx.globalAlpha = fade * 0.62 * k;
      ctx.strokeStyle = WARM;
      ctx.lineWidth = 3 + 3.6 * k;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.82, t0, t1); ctx.stroke();
      ctx.globalAlpha = fade * 0.95 * k;
      ctx.strokeStyle = 'rgba(255,252,238,1)';
      ctx.lineWidth = 1.4 + 2 * k;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.82, t0, t1); ctx.stroke();
    }
    ctx.globalAlpha = fade * 0.32;
    ctx.strokeStyle = WARM;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, a0 * 0.72, a1 * 0.78);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawAim(ctx, aim, radius, time) {
  if (!aim) return;
  const pulse = 1 + Math.sin(time * 6) * 0.05;
  ctx.save();
  ctx.translate(aim.x, aim.y);
  ctx.strokeStyle = 'rgba(255,255,255,.72)';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(0, 0, radius * 0.3 * pulse, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,206,120,.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(0, 0, radius * 0.54, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-8, 0); ctx.lineTo(-3, 0); ctx.moveTo(3, 0); ctx.lineTo(8, 0);
  ctx.moveTo(0, -8); ctx.lineTo(0, -3); ctx.moveTo(0, 3); ctx.lineTo(0, 8);
  ctx.stroke();
  ctx.restore();
}

/* A creature's in-game look for the codex: the baked frame itself, as a data URL. */
export function previewFor(seasonId, index) {
  const key = `${seasonId}:${index}`;
  if (art.previews[key]) return art.previews[key];
  const frames = art.frames[key];
  if (!frames?.length) return '';
  const src = frames[1] || frames[0];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const scale = 96 / Math.max(1, Math.max(src.width, src.height));
  const w = src.width * scale, h = src.height * scale;
  ctx.drawImage(src, (96 - w) / 2, (96 - h) / 2, w, h);
  const dataUrl = canvas.toDataURL('image/png');
  art.previews[key] = dataUrl;
  return dataUrl;
}

export function bossPreviewFor(seasonId) {
  const key = `boss:${seasonId}`;
  if (art.previews[key]) return art.previews[key];
  const frames = art.bossFrames[seasonId];
  if (!frames?.length) return '';
  const src = frames[1] || frames[0];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const scale = 96 / Math.max(1, Math.max(src.width, src.height));
  const w = src.width * scale, h = src.height * scale;
  ctx.drawImage(src, (96 - w) / 2, (96 - h) / 2, w, h);
  const dataUrl = canvas.toDataURL('image/png');
  art.previews[key] = dataUrl;
  return dataUrl;
}

export function weaponSrc(tier) {
  const w = WEAPONS[tier - 1];
  if (!w) return '';
  return `${BASE}/${weaponFile(w)}.png?v=${VER}`;
}

export { SEASONS, OBSTACLES, WEAPONS, seasonById, VER as ART_VERSION };
