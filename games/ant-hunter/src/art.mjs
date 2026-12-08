/*
 * 개미 사냥 — art: sprite loading, baked walk frames, tools, effects drawing.
 * Every creature is a generated studio render; the articulated legs are baked
 * into six walk frames at load time so hundreds of ants stay cheap to draw.
 */
import { SPECIES, OBSTACLES, WEAPONS } from './balance.mjs';

const BASE = '/games/ant-hunter/art';
const VER = '20261209-ant11';
const url = name => `${BASE}/${name}.png?v=${VER}`;

const ANT_FILES = ['ant1', 'ant2', 'ant3', 'ant4', 'ant5'];
const ANT_KEYS = ['ant1', 'ant2', 'ant3', 'ant4', 'ant5', 'queen'];
/* Where the body render's segments sit, as a fraction of its height measured
   from the head front (0) to the abdomen tip (1). The three leg pairs and the
   two antennae attach at these anchors, so every leg grows from the thorax. */
const RIG = {
  ant1: { hip: [0.435, 0.49, 0.545], head: 0.075, hipX: 0.050 },
  ant2: { hip: [0.365, 0.425, 0.485], head: 0.07, hipX: 0.055 },
  ant3: { hip: [0.355, 0.415, 0.475], head: 0.07, hipX: 0.055 },
  ant4: { hip: [0.385, 0.445, 0.505], head: 0.08, hipX: 0.055 },
  ant5: { hip: [0.355, 0.415, 0.475], head: 0.065, hipX: 0.055 },
  queen: { hip: [0.275, 0.33, 0.385], head: 0.05, hipX: 0.045 },
};
const WEAPON_FILES = WEAPONS.map(w => `w${String(w.tier).padStart(2, '0')}-${w.id}`);
const OBSTACLE_FILES = { rock: 'o-rock', leaf: 'o-leaf', crate: 'o-crate', crumb: 'o-crumb', hole: 'o-hole' };

export const art = {
  ready: false, images: {}, antFrames: [], queenFrames: [], deadFrames: [], queenDead: null,
  floor: null, floorSoil: null, helper: [], weapons: {},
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

export async function loadArt() {
  const jobs = [];
  const key = (k, src) => jobs.push(loadImage(src).then(img => { art.images[k] = img; }).catch(() => {}));
  ANT_FILES.forEach((f, i) => key(f + 'body', url(f + '-body')));
  key('queenbody', url('queen-body'));
  WEAPON_FILES.forEach(f => key(f, url(f)));
  Object.entries(OBSTACLE_FILES).forEach(([k, f]) => key('obstacle-' + k, url(f)));
  key('helper1', url('helper1'));
  key('helper2', url('helper2'));
  await Promise.all(jobs);

  art.helper = [art.images.helper1, art.images.helper2].filter(Boolean);
  WEAPONS.forEach((w, i) => {
    const img = art.images[WEAPON_FILES[i]];
    if (img) art.weapons[w.id] = img;
  });
  ANT_FILES.forEach((f, i) => {
    const img = art.images[f + 'body'];
    if (!img) { art.antFrames[i] = []; return; }
    const built = buildFrames(img, i);
    art.antFrames[i] = built.walk;
    art.deadFrames[i] = built.dead;
  });
  if (art.images.queenbody) {
    const built = buildFrames(art.images.queenbody, 5, 192);
    art.queenFrames = built.walk;
    art.queenDead = built.dead;
  }
  art.ready = true;
  return art;
}

/* ----------------------------------------------------------- leg rigging -- */

const LEG_COLORS = [
  ['#5e2f16', '#c98a52', '#8a4a2a'],
  ['#4d1f10', '#c07349', '#7b3320'],
  ['#241c19', '#8b7b72', '#3b302c'],
  ['#4a2112', '#c07f55', '#7d3a22'],
  ['#12100f', '#776b64', '#241f1e'],
  ['#361209', '#a8623c', '#5a2417'],
];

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
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = dark;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - r * 0.28, y - r * 0.32, r * 0.6, 0, Math.PI * 2);
  ctx.fillStyle = light;
  ctx.globalAlpha = 0.5;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/*
 * Bakes one ant into six gait frames plus a tipped-over frame.
 * The studio render supplies head, thorax and abdomen; the jointed legs all
 * grow out of the thorax (front pair forward, middle pair sideways, rear pair
 * back over the abdomen) and the two antennae come out of the head front.
 */
function buildFrames(img, species, size = 128) {
  const walk = [];
  const bodyLong = size * 0.58;
  const scale = bodyLong / Math.max(img.width, img.height);
  const bw = img.width * scale, bh = img.height * scale;
  const colors = LEG_COLORS[species % LEG_COLORS.length];
  const unit = size / 128;
  const rig = RIG[ANT_KEYS[species]] || RIG.ant1;

  for (let f = 0; f < 6; f += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.translate(size / 2, size / 2);
    const phase = (f / 6) * Math.PI * 2;
    drawLegs(ctx, phase, size, colors, species, false, unit, rig, bh);
    ctx.save();
    ctx.rotate(Math.sin(phase * 2) * 0.02);
    ctx.drawImage(img, -bw / 2, -bh / 2, bw, bh);
    ctx.restore();
    drawAntennae(ctx, phase, size, colors, unit, rig, bh);
    walk.push(stylizeFrame(canvas, size));
  }

  const dead = document.createElement('canvas');
  dead.width = dead.height = size;
  const dctx = dead.getContext('2d');
  dctx.translate(size / 2, size / 2);
  dctx.save();
  dctx.rotate(Math.PI * 0.94);
  drawLegs(dctx, 0, size, colors, species, true, unit, rig, bh);
  dctx.restore();
  dctx.globalAlpha = 0.95;
  dctx.drawImage(img, -bw / 2, -bh / 2, bw, bh);
  dctx.globalAlpha = 1;
  return { walk, dead: stylizeFrame(dead, size) };
}

/* A cream halo outside a dark rim keeps each ant readable on any floor. Baked
   once per frame, so nothing is added to the per-frame draw cost. */
function stylizeFrame(src, size) {
  const out = document.createElement('canvas');
  out.width = out.height = size;
  const ctx = out.getContext('2d');
  ctx.save();
  ctx.shadowColor = 'rgba(255,247,229,.55)';
  ctx.shadowBlur = size * 0.045;
  ctx.drawImage(src, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = 'rgba(26,14,7,.95)';
  ctx.shadowBlur = size * 0.022;
  ctx.drawImage(src, 0, 0);
  ctx.restore();
  ctx.drawImage(src, 0, 0);
  return out;
}

/* origin sits at the middle of the thorax */
function drawLegs(ctx, phase, size, colors, species, curled, unit, rig, bh) {
  const [dark, light, mid] = colors;
  const top = -bh / 2;
  /* front pair reaches forward, middle pair straight out, rear pair back */
  const angles = [-0.26, 0.18, 0.74];
  const femur = size * 0.080, tibia = size * 0.097, tarsus = size * 0.042;
  const thick = Math.max(1.8, 5.0 * unit) * (curled ? 0.9 : 1);
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 3; i += 1) {
      const hipX = side * size * rig.hipX;
      const hipY = top + rig.hip[i] * bh;
      const tripod = i === 1 ? Math.PI : 0;
      const walkPhase = phase + tripod + (side > 0 ? Math.PI : 0);
      const step = curled ? 0 : Math.sin(walkPhase);
      const lift = curled ? 0 : Math.max(0, Math.cos(walkPhase));
      const a = angles[i] + step * 0.13;
      const kx = hipX + side * Math.cos(a) * femur;
      const ky = hipY + Math.sin(a) * femur - lift * femur * 0.16;
      const a2 = a + 0.46;
      const tx = kx + side * Math.cos(a2) * tibia;
      const ty = ky + Math.sin(a2) * tibia - lift * tibia * 0.12;
      const a3 = a2 + 0.44;
      const fx = tx + side * Math.cos(a3) * tarsus;
      const fy = ty + Math.sin(a3) * tarsus;
      limb(ctx, hipX, hipY, kx, ky, thick * 0.74, thick * 0.52, dark, light, mid);
      limb(ctx, kx, ky, tx, ty, thick * 0.52, thick * 0.34, dark, light, mid);
      limb(ctx, tx, ty, fx, fy, thick * 0.32, thick * 0.14, dark, light, mid);
      joint(ctx, kx, ky, thick * 0.46, dark, light);
      joint(ctx, tx, ty, thick * 0.3, dark, light);
    }
  }
}

/* Two antennae only, from the front of the head, bent at the scape joint. */
function drawAntennae(ctx, phase, size, colors, unit, rig, bh) {
  const [dark, light, mid] = colors;
  const thick = Math.max(1.1, 1.7 * unit);
  const baseY = -bh / 2 + rig.head * bh;
  for (let side = -1; side <= 1; side += 2) {
    const sway = Math.sin(phase + (side > 0 ? 1.1 : 0)) * 0.14;
    const x0 = side * size * 0.026, y0 = baseY;
    const a1 = -0.95 + sway * 0.25;
    const x1 = x0 + side * Math.cos(a1) * size * 0.078;
    const y1 = y0 + Math.sin(a1) * size * 0.078;
    const a2 = -1.5 + sway;
    const x2 = x1 + side * Math.cos(a2) * size * 0.075;
    const y2 = y1 + Math.sin(a2) * size * 0.075;
    limb(ctx, x0, y0, x1, y1, thick, thick * 0.72, dark, light, mid);
    limb(ctx, x1, y1, x2, y2, thick * 0.7, thick * 0.32, dark, light, mid);
    joint(ctx, x1, y1, thick * 0.6, dark, light);
  }
}

/* --------------------------------------------------------------- drawing -- */

/*
 * The floor is baked once per size. It is drawn, not photographed: a quiet
 * warm deck with soft plank seams, so nothing in the texture competes with
 * the ants for attention.
 */
export function buildFloor(w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  let seed = 0x9e3779b9;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#f5e9d3');
  base.addColorStop(1, '#e8d8bd');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  let y = -24;
  while (y < h) {
    const ph = 62 + rand() * 34;
    const shade = (rand() - 0.5) * 0.07;
    ctx.fillStyle = shade > 0 ? `rgba(255,250,236,${shade})` : `rgba(122,90,58,${-shade})`;
    ctx.fillRect(0, y, w, ph);
    ctx.fillStyle = 'rgba(151,119,84,.20)';
    ctx.fillRect(0, y + ph - 1.5, w, 1.5);
    ctx.fillStyle = 'rgba(255,251,240,.55)';
    ctx.fillRect(0, y + ph, w, 1);
    y += ph;
  }
  for (let i = 0; i < (w * h) / 1100; i += 1) {
    ctx.fillStyle = `rgba(140,105,70,${0.03 + rand() * 0.05})`;
    ctx.beginPath();
    ctx.arc(rand() * w, rand() * h, 0.5 + rand() * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  const light = ctx.createRadialGradient(w / 2, h * 0.2, 0, w / 2, h * 0.2, Math.max(w, h) * 1.05);
  light.addColorStop(0, 'rgba(255,251,238,.6)');
  light.addColorStop(0.62, 'rgba(255,247,228,.12)');
  light.addColorStop(1, 'rgba(255,244,220,0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.9);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.72, 'rgba(72,48,28,.07)');
  vig.addColorStop(1, 'rgba(58,38,22,.2)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
  art.floorCache = canvas;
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

export function drawFloor(ctx, w, h) {
  if (!art.floorCache) buildFloor(w, h);
  ctx.drawImage(art.floorCache, 0, 0, w, h);
}

export function drawShadow(ctx, x, y, r, alpha = 0.34) {
  const sprite = art.shadowSprite || bakeShadow();
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite, x - r, y + r * 0.1 - r * 0.78, r * 2, r * 1.56);
  ctx.globalAlpha = 1;
}

export function drawAnt(ctx, ant, time) {
  const frames = ant.boss ? art.queenFrames : art.antFrames[ant.sp] || [];
  const deadFrame = ant.boss ? art.queenDead : art.deadFrames[ant.sp];
  if (!frames.length && !deadFrame) return;
  /* `ant.size` is the body length; the baked frame also carries the legs. */
  const size = ant.size / 0.58;
  const dying = ant.state === 'dying' || ant.state === 'dead';
  const frame = dying ? deadFrame : frames[Math.floor(ant.gait) % frames.length];
  if (!frame) return;
  ctx.save();
  ctx.translate(ant.x, ant.y);
  if (!dying) drawShadow(ctx, 0, size * 0.17, size * 0.42, ant.hidden ? 0.14 : 0.34);
  ctx.globalAlpha = ant.hidden ? 0.26 : 1;
  if (dying) {
    const p = Math.min(1, ant.dieT / 0.85);
    ctx.globalAlpha = (1 - p) * 0.95;
    ctx.rotate(ant.flip * 0.5 * p);
    ctx.scale(1 - p * 0.12, 1 - p * 0.12);
  } else {
    ctx.rotate(ant.dir + Math.PI / 2);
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
  if (ant.golden && !dying) {
    const g = ctx.createRadialGradient(ant.x, ant.y, 0, ant.x, ant.y, size * 0.75);
    g.addColorStop(0, 'rgba(255,205,90,.24)');
    g.addColorStop(1, 'rgba(255,205,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(ant.x, ant.y, size * 0.75, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawObstacle(ctx, ob, time) {
  const img = art.images['obstacle-' + ob.def.id];
  const appear = Math.min(1, ob.born / 0.35);
  const s = ob.def.size * (0.7 + appear * 0.3);
  ctx.save();
  ctx.translate(ob.x, ob.y);
  if (ob.born < ob.warn) {
    // telegraph: a soft warning ring before the obstacle lands
    const p = ob.born / ob.warn;
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = `rgba(255,196,120,${0.5 + Math.sin(time * 12) * 0.25})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, s * (0.8 + p * 0.2), 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([6, 7]);
    ctx.strokeStyle = `rgba(255,150,90,${0.35 + p * 0.4})`;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0, Math.PI * 2); ctx.stroke();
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
    ctx.beginPath(); ctx.ellipse(0, 0, s / 2, s / 2.6, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (ob.hurt > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = ob.hurt / 0.2 * 0.5;
    ctx.fillStyle = '#ffd08a';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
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

export function drawCloud(ctx, cloud) {
  const p = cloud.life / cloud.max;
  const r = cloud.r * (0.75 + (1 - p) * 0.45);
  const g = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, r);
  g.addColorStop(0, `rgba(168,224,168,${0.3 * p})`);
  g.addColorStop(0.6, `rgba(126,196,138,${0.18 * p})`);
  g.addColorStop(1, 'rgba(110,180,120,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cloud.x, cloud.y, r, 0, Math.PI * 2); ctx.fill();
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
};

export function drawWeapon(ctx, anim, time) {
  const img = art.weapons[anim.id];
  if (!img) return;
  const cfg = TOOL_ANIM[anim.id] || TOOL_ANIM.needle;
  const p = Math.min(1, anim.age / cfg.dur);
  const ease = 1 - (1 - p) * (1 - p);
  const dir = anim.dir || { x: 0, y: -1 };
  const base = Math.atan2(dir.y, dir.x) + Math.PI / 2;
  const s = cfg.size * (anim.helper ? 0.72 : 1);
  const back = cfg.kind === 'spray' ? 0.5 : 0.22;
  ctx.save();
  // The tool hangs back from the strike so the ants under the aim stay visible.
  ctx.translate(anim.x - dir.x * s * back, anim.y - dir.y * s * back);
  ctx.rotate(base);
  if (cfg.kind === 'stab') {
    const back = 40 * (1 - ease);
    ctx.translate(0, -back);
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
    ctx.scale(1 + (1 - ease) * 867 * 0.0004, 1 + (1 - ease) * 0.1);
  } else if (cfg.kind === 'spray') {
    ctx.rotate(-0.22);
    ctx.translate(0, -8 - Math.sin(time * 12) * 2);
  }
  ctx.globalAlpha = (cfg.kind === 'stab' ? 0.24 + ease * 0.7 : Math.min(1, p * 1.8)) * (cfg.kind === 'spray' ? 0.86 : 0.94);
  ctx.drawImage(img, -s / 2, -s / 2, s, s);
  ctx.restore();
}

export function drawHelper(ctx, helper, time, index) {
  const img = art.helper[index];
  const s = 54;
  ctx.save();
  ctx.translate(helper.x, helper.y);
  drawShadow(ctx, 0, 2, 18, 0.3);
  const bob = Math.sin(time * 2.4 + index) * 1.6;
  if (img) ctx.drawImage(img, -s / 2, -s + bob, s, s);
  const target = helper.aim;
  if (target) {
    ctx.strokeStyle = 'rgba(255,226,168,.22)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.7);
    ctx.lineTo(target.x - helper.x, target.y - helper.y);
    ctx.stroke();
    ctx.setLineDash([]);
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
  ctx.beginPath(); ctx.arc(0, 0, radius * 0.3 * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,206,120,.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(0, 0, radius * 0.54, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-8, 0); ctx.lineTo(-3, 0); ctx.moveTo(3, 0); ctx.lineTo(8, 0);
  ctx.moveTo(0, -8); ctx.lineTo(0, -3); ctx.moveTo(0, 3); ctx.lineTo(0, 8);
  ctx.stroke();
  ctx.restore();
}

export { SPECIES, OBSTACLES, WEAPONS };
