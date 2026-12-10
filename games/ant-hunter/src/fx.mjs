/* 개미 사냥 — effects: sparks, dust, floating gold, shockwaves, screen shake. */

const rnd = (a, b) => a + Math.random() * (b - a);

export function createFx() {
  return { parts: [], texts: [], rings: [], beams: [], bolts: [], shake: 0, flash: 0 };
}

export function updateFx(fx, dt) {
  for (const p of fx.parts) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - p.drag * dt;
    p.vy = p.vy * (1 - p.drag * dt) + (p.gravity || 0) * dt;
    p.rot += (p.spin || 0) * dt;
  }
  fx.parts = fx.parts.filter(p => p.life > 0);
  for (const t of fx.texts) { t.life -= dt; t.y -= dt * 34; }
  fx.texts = fx.texts.filter(t => t.life > 0);
  for (const r of fx.rings) { r.life -= dt; }
  fx.rings = fx.rings.filter(r => r.life > 0);
  for (const b of fx.beams) { b.life -= dt; }
  fx.beams = fx.beams.filter(b => b.life > 0);
  for (const b of fx.bolts) { b.life -= dt; }
  fx.bolts = fx.bolts.filter(b => b.life > 0);
  fx.shake = Math.max(0, fx.shake - dt * 26);
  fx.flash = Math.max(0, fx.flash - dt * 3.2);
}

function puff(fx, x, y, n, color, power = 1, opts = {}) {
  for (let i = 0; i < n; i += 1) {
    const a = Math.random() * Math.PI * 2, sp = rnd(20, 90) * power;
    fx.parts.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10,
      life: rnd(0.25, 0.6), max: 0.6, size: rnd(1.6, 4) * power,
      color, drag: 3.2, gravity: 40, rot: 0, spin: 0, shape: opts.shape || 'circle',
    });
  }
}

export function onAttack(fx, ev) {
  if (ev.mode === 'beam') return;
  if (ev.mode === 'single' || ev.mode === 'multi') {
    puff(fx, ev.x, ev.y, 4, '#ffe0a8', 0.8);
  } else if (ev.mode === 'wedge') {
    const a = Math.atan2(ev.dir.y, ev.dir.x);
    for (let i = 0; i < 7; i += 1) {
      const ang = a - 0.5 + i * 0.16;
      fx.parts.push({ x: ev.x + Math.cos(ang) * 18, y: ev.y + Math.sin(ang) * 18,
        vx: Math.cos(ang) * 120, vy: Math.sin(ang) * 120, life: 0.24, max: 0.24,
        size: 2.2, color: '#ffe2ae', drag: 5, gravity: 0, rot: 0, spin: 0 });
    }
  } else if (ev.mode === 'circle') {
    fx.rings.push({ x: ev.x, y: ev.y, r: 8, max: ev.radius || 70, life: 0.34, maxLife: 0.34, color: 'rgba(255,226,170,.7)' });
    puff(fx, ev.x, ev.y, 10, '#d8b991', 1.2);
  }
}

export function onHit(fx, ev, tier) {
  const heavy = tier >= 8;
  puff(fx, ev.x, ev.y, heavy ? 6 : 3, '#ffd79a', heavy ? 1.2 : 0.7);
  fx.parts.push({ x: ev.x, y: ev.y, vx: rnd(-30, 30), vy: rnd(-60, -20), life: 0.3, max: 0.3,
    size: heavy ? 3 : 2, color: '#fff2cf', drag: 2, gravity: 120, rot: 0, spin: 0 });
}

export function onKill(fx, ev) {
  const big = ev.sp >= 3;
  puff(fx, ev.x, ev.y, big ? 10 : 5, ev.golden ? '#ffd166' : '#c9a77c', big ? 1.5 : 0.9);
  fx.texts.push({ x: ev.x, y: ev.y - 8, life: 0.75, max: 0.75,
    text: '+' + ev.gold, color: ev.golden ? '#ffd166' : '#ffe7b8', size: ev.golden ? 13 : 10.5 });
  if (ev.combo && ev.combo % 10 === 0) {
    fx.rings.push({ x: ev.x, y: ev.y, r: 6, max: 54, life: 0.45, maxLife: 0.45, color: 'rgba(255,214,120,.8)' });
  }
}

export function onObstacleBreak(fx, ev) {
  for (let i = 0; i < 12; i += 1) {
    const a = Math.random() * Math.PI * 2, sp = rnd(40, 160);
    fx.parts.push({ x: ev.x, y: ev.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      life: rnd(0.4, 0.8), max: 0.8, size: rnd(2, 5), color: '#b08a5f', drag: 1.6,
      gravity: 220, rot: Math.random() * 6, spin: rnd(-6, 6), shape: 'chunk' });
  }
}

export function onSwarm(fx, w, h) {
  fx.flash = 0.5;
  for (let i = 0; i < 22; i += 1) {
    fx.parts.push({ x: rnd(0, w), y: rnd(0, h), vx: rnd(-20, 20), vy: rnd(20, 60),
      life: rnd(0.5, 1.1), max: 1.1, size: rnd(2, 4), color: '#e8c79a', drag: 0.6, gravity: 10, rot: 0, spin: 0 });
  }
}

export function onBossDown(fx) {
  fx.shake = 22;
  fx.flash = 1;
}

export function pushBolt(fx, points, color = 'rgba(150,225,255,.9)', width = 2, life = 0.18) {
  if (!points || points.length < 2) return;
  fx.bolts.push({ points: points.map(p => ({ x: p.x, y: p.y })), color, width, life, maxLife: life });
  if (fx.bolts.length > 24) fx.bolts.shift();
}

export function onChain(fx, ev) {
  const points = ev.points || [];
  for (let i = 1; i < points.length; i += 1) pushBolt(fx, [points[i - 1], points[i]], 'rgba(150,225,255,.95)', 2.4, 0.16);
  for (const p of points) puff(fx, p.x, p.y, 3, '#bce8ff', 0.8);
}

export function onDrone(fx, ev) {
  for (const p of ev.points || []) {
    pushBolt(fx, [{ x: p.x, y: p.y - 120 }, p], 'rgba(255,235,160,.85)', 1.6, 0.14);
    fx.rings.push({ x: p.x, y: p.y, r: 4, max: 26, life: 0.26, maxLife: 0.26, color: 'rgba(255,236,170,.85)' });
  }
}

export function onPulse(fx, ev) {
  fx.rings.push({ x: ev.x, y: ev.y, r: 10, max: ev.radius || 140, life: 0.5, maxLife: 0.5, color: 'rgba(190,255,220,.8)' });
  fx.rings.push({ x: ev.x, y: ev.y, r: 10, max: (ev.radius || 140) * 0.6, life: 0.36, maxLife: 0.36, color: 'rgba(255,255,255,.7)' });
}

export function onHook(fx, ev) {
  pushBolt(fx, [{ x: ev.aimx ?? ev.x, y: ev.aimy ?? ev.y }, ev], 'rgba(255,222,170,.8)', 1.6, 0.16);
  puff(fx, ev.x, ev.y, 4, '#ffd6a0', 0.8);
}

export function onDodge(fx, ev) {
  puff(fx, ev.x, ev.y, 5, '#cdbfa8', 0.9);
  fx.rings.push({ x: ev.x, y: ev.y, r: 4, max: 30, life: 0.28, maxLife: 0.28, color: 'rgba(220,235,255,.5)' });
}

export function onTakeoff(fx, ev) {
  puff(fx, ev.x, ev.y, 7, '#e6d6bd', 1);
}

export function onLand(fx, ev) {
  fx.rings.push({ x: ev.x, y: ev.y, r: 4, max: 24, life: 0.24, maxLife: 0.24, color: 'rgba(240,230,210,.55)' });
  puff(fx, ev.x, ev.y, 4, '#ded0b8', 0.7);
}

export function onDive(fx, ev) {
  fx.rings.push({ x: ev.x, y: ev.y, r: 2, max: 20, life: 0.3, maxLife: 0.3, color: 'rgba(120,100,80,.6)' });
  puff(fx, ev.x, ev.y, 6, '#8a7a62', 0.8);
}

export function onSurface(fx, ev) {
  fx.rings.push({ x: ev.x, y: ev.y, r: 2, max: 26, life: 0.3, maxLife: 0.3, color: 'rgba(255,220,170,.6)' });
}

export function onCratePush(fx, ev) {
  puff(fx, ev.x, ev.y, 6, '#c8b08a', 0.9);
}

export function onCrackOpen(fx, ev) {
  fx.rings.push({ x: ev.x, y: ev.y, r: 6, max: 60, life: 0.6, maxLife: 0.6, color: 'rgba(255,180,120,.55)' });
}

export function onCrit(fx, ev) {
  fx.texts.push({ x: ev.x, y: ev.y - 12, life: 0.5, max: 0.5, text: '치명타!', color: '#ffd166', size: 11 });
}

export function drawFx(ctx, fx, additive = false) {
  ctx.save();
  if (additive) ctx.globalCompositeOperation = 'lighter';
  for (const b of fx.bolts) {
    const a = Math.max(0, b.life / b.maxLife);
    ctx.globalAlpha = a;
    ctx.strokeStyle = b.color || 'rgba(150,225,255,.9)';
    ctx.lineWidth = b.width || 2;
    ctx.beginPath();
    const pts = b.points;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1], cur = pts[i];
      const jx = (Math.random() - 0.5) * 6, jy = (Math.random() - 0.5) * 6;
      ctx.lineTo((prev.x + cur.x) / 2 + jx, (prev.y + cur.y) / 2 + jy);
      ctx.lineTo(cur.x, cur.y);
    }
    ctx.stroke();
  }
  for (const p of fx.parts) {
    const a = Math.max(0, p.life / p.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    if (p.shape === 'chunk') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.8), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const r of fx.rings) {
    const p = 1 - r.life / r.maxLife;
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3 * (1 - p) + 0.6;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r + (r.max - r.r) * p, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  for (const t of fx.texts) {
    const a = Math.min(1, t.life / t.max * 1.6);
    ctx.globalAlpha = a;
    ctx.font = `900 ${t.size}px system-ui,-apple-system,sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(20,12,6,.55)';
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.restore();
}

export function drawBeams(ctx, world, fx) {
  for (const cloud of world.clouds) {
    ctx.save();
    const p = cloud.life / cloud.max;
    const g = ctx.createRadialGradient(cloud.x, cloud.y, 4, cloud.x, cloud.y, cloud.r);
    g.addColorStop(0, `rgba(198,236,180,${0.34 * p})`);
    g.addColorStop(0.55, `rgba(150,214,150,${0.2 * p})`);
    g.addColorStop(1, 'rgba(120,190,130,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cloud.x, cloud.y, cloud.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const b of fx.beams) {
    const p = b.life / b.maxLife;
    ctx.save();
    if (b.kind === 'cone') {
      const g = ctx.createLinearGradient(b.x, b.y, b.x + b.dir.x * b.len, b.y + b.dir.y * b.len);
      g.addColorStop(0, `rgba(255,244,190,${0.85 * p})`);
      g.addColorStop(0.35, `rgba(255,170,60,${0.6 * p})`);
      g.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.arc(b.x, b.y, b.len, Math.atan2(b.dir.y, b.dir.x) - b.arc / 2, Math.atan2(b.dir.y, b.dir.x) + b.arc / 2);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.7 * p;
      ctx.fillStyle = 'rgba(255,220,140,.5)';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.arc(b.x, b.y, b.len * 0.55, Math.atan2(b.dir.y, b.dir.x) - b.arc / 2.6, Math.atan2(b.dir.y, b.dir.x) + b.arc / 2.6);
      ctx.closePath();
      ctx.fill();
    } else if (b.kind === 'line') {
      const ex = b.x + b.dir.x * b.len, ey = b.y + b.dir.y * b.len;
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(120,240,255,${0.16 * p})`;
      ctx.lineWidth = b.width * 2.1;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = `rgba(220,255,255,${0.7 * p})`;
      ctx.lineWidth = b.width * 0.55;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * p})`;
      ctx.lineWidth = Math.max(1, b.width * 0.22);
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke();
    } else if (b.kind === 'suction') {
      ctx.translate(b.x, b.y);
      for (let i = 0; i < 5; i += 1) {
        const rr = b.radius * (0.25 + i * 0.16) * (1 + (1 - p) * 0.1);
        ctx.strokeStyle = `rgba(180,220,255,${(0.4 - i * 0.05) * p})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, rr, performance.now() / 260 + i, performance.now() / 260 + i + 2.1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export { rnd };
