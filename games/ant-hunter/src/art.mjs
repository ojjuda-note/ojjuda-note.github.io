/*
 * 개미 사냥 — art: sprite loading, baked walk frames, tools, effects drawing.
 * Every creature is a generated studio render; the articulated legs are baked
 * into six walk frames at load time so hundreds of ants stay cheap to draw.
 */
import { SPECIES, OBSTACLES, WEAPONS } from './balance.mjs';

const BASE = '/games/ant-hunter/art';
const VER = '20261209-ant1';
const url = name => `${BASE}/${name}.png?v=${VER}`;

const ANT_FILES = ['ant1', 'ant2', 'ant3', 'ant4', 'ant5'];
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
  key('floor', `${BASE}/floor-wood.webp?v=${VER}`);
  key('floor-soil', `${BASE}/floor-soil.webp?v=${VER}`);
  key('cover', `/assets/design/games/ant.webp?v=${VER}`);
  await Promise.all(jobs);

  art.floor = art.images.floor || null;
  art.floorSoil = art.images['floor-soil'] || null;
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
    const built = buildFrames(art.images.queenbody, 5, 144);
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
 * The source studio render is the leg-free body; three jointed legs grow out
 * of each side of the thorax and step in an alternating tripod.
 */
function buildFrames(img, species, size = 112) {
  const walk = [];
  const bodyLong = size * 0.58;
  const scale = bodyLong / Math.max(img.width, img.height);
  const bw = img.width * scale, bh = img.height * scale;
  const colors = LEG_COLORS[species % LEG_COLORS.length];
  const unit = size / 112;

  for (let f = 0; f < 6; f += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.translate(size / 2, size / 2);
    const phase = (f / 6) * Math.PI * 2;
    ctx.save();
    ctx.translate(0, bh * 0.5);
    drawLegs(ctx, phase, size, colors, species, false, unit);
    ctx.restore();
    ctx.save();
    ctx.rotate(Math.sin(phase * 2) * 0.02);
    ctx.drawImage(img, -bw / 2, -bh / 2, bw, bh);
    ctx.restore();
    ctx.save();
    ctx.translate(0, bh * 0.5);
    drawAntennae(ctx, phase, size, colors, unit);
    ctx.restore();
    walk.push(canvas);
  }

  const dead = document.createElement('canvas');
  dead.width = dead.height = size;
  const dctx = dead.getContext('2d');
  dctx.translate(size / 2, size / 2);
  dctx.save();
  dctx.rotate(Math.PI * 0.94);
  dctx.translate(0, bh * 0.5);
  drawLegs(dctx, 0, size, colors, species, true, unit);
  dctx.restore();
  dctx.globalAlpha = 0.95;
  dctx.drawImage(img, -bw / 2, -bh / 2, bw, bh);
  dctx.globalAlpha = 1;
  return { walk, dead };
}

/* origin sits at the middle of the thorax */
function drawLegs(ctx, phase, size, colors, species, curled, unit) {
  const [dark, light, mid] = colors;
  const hipY = [-size * 0.088, -size * 0.022, size * 0.042];
  const angle = [-0.78, 0.06, 0.86];
  const femur = size * 0.125, tibia = size * 0.145, tarsus = size * 0.055;
  const thick = Math.max(1.5, 4.2 * unit) * (curled ? 0.9 : 1);
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 3; i += 1) {
      const tripod = i === 1 ? Math.PI : 0;
      const step = curled ? 0 : Math.sin(phase + tripod + (side > 0 ? Math.PI : 0));
      const lift = curled ? 0 : Math.max(0, Math.cos(phase + tripod + (side > 0 ? Math.PI : 0)));
      const a = angle[i] + step * 0.16;
      const hipX = side * size * 0.032;
      const hipYY = hipY[i];
      const kx = hipX + side * Math.cos(a) * femur;
      const ky = hipYY + Math.sin(a) * femur - lift * femur * 0.16;
      const a2 = a + 0.72 + step * 0.1;
      const tx = kx + side * Math.cos(a2) * tibia;
      const ty = ky + Math.sin(a2) * tibia * 0.9 - lift * tibia * 0.1;
      const a3 = a2 + 0.42;
      const fx = tx + side * Math.cos(a3) * tarsus;
      const fy = ty + Math.sin(a3) * tarsus * 0.8;
      limb(ctx, hipX, hipYY, kx, ky, thick * 0.72, thick * 0.5, dark, light, mid);
      limb(ctx, kx, ky, tx, ty, thick * 0.5, thick * 0.32, dark, light, mid);
      limb(ctx, tx, ty, fx, fy, thick * 0.3, thick * 0.14, dark, light, mid);
      joint(ctx, kx, ky, thick * 0.44, dark, light);
      joint(ctx, tx, ty, thick * 0.3, dark, light);
    }
  }
}

function drawAntennae(ctx, phase, size, colors, unit) {
  const [dark, light, mid] = colors;
  const thick = Math.max(1.1, 2.5 * unit);
  const top = -size * 0.375;
  for (let side = -1; side <= 1; side += 2) {
    const sway = Math.sin(phase + (side > 0 ? 1.1 : 0)) * 0.22;
    const x0 = side * size * 0.014, y0 = top + size * 0.03;
    const x1 = x0 + side * size * 0.055 * (0.8 + sway * 0.5), y1 = y0 - size * 0.075;
    const x2 = x1 + side * size * 0.075 * (0.7 + sway), y2 = y1 - size * 0.06;
    limb(ctx, x0, y0, x1, y1, thick, thick * 0.72, dark, light, mid);
    limb(ctx, x1, y1, x2, y2, thick * 0.7, thick * 0.34, dark, light, mid);
    joint(ctx, x1, y1, thick * 0.6, dark, light);
  }
}

/* --------------------------------------------------------------- drawing -- */

/* The floor is baked once per size: a full-screen texture plus its vignette. */
export function buildFloor(w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const img = art.floor;
  if (img) {
    const scale = Math.max(w / img.width, h / img.height) * 1.12;
    const dw = img.width * scale, dh = img.height * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#6a5238'); g.addColorStop(1, '#3c2c1e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.8);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.7, 'rgba(24,14,8,.26)');
  vig.addColorStop(1, 'rgba(14,8,5,.7)');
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
  if (!dying) drawShadow(ctx, 0, size * 0.16, size * 0.52, ant.hidden ? 0.18 : 0.36);
  ctx.globalAlpha = ant.hidden ? 0.24 : 1;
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
  ctx.strokeStyle = 'rgba(255,214,140,.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(0, 0, radius * 0.28 * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,214,140,.22)';
  ctx.beginPath(); ctx.arc(0, 0, radius * 0.52, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-7, 0); ctx.lineTo(-2, 0); ctx.moveTo(2, 0); ctx.lineTo(7, 0);
  ctx.moveTo(0, -7); ctx.lineTo(0, -2); ctx.moveTo(0, 2); ctx.lineTo(0, 7);
  ctx.stroke();
  ctx.restore();
}

export { SPECIES, OBSTACLES, WEAPONS };
