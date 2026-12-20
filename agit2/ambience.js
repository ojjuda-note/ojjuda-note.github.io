// Rooftop, after the last train. Original 32-bar arrangement for a small trio.
const key = 'ojjuda.rooftop.audio.2';
let prefs = { music: false, fx: true };
try {
  const stored = JSON.parse(localStorage.getItem(key));
  prefs = { music: stored?.music === true, fx: stored?.fx !== false };
} catch {}

let ctx, main, fxBus, band, unlocked = false, onPage = true;
let idle, tick, tail = 0, lastCue = -1, cursor = 0, next = 0;
const samples = new Map();
const hz = n => 440 * 2 ** ((n - 69) / 12);
const visible = () => onPage && !document.hidden;
const wanted = () => visible() && prefs.music && document.body?.classList.contains('has-roof');

export function audioPrefs() { return { ...prefs }; }
export function audioSet({ music = prefs.music, fx = prefs.fx } = {}) {
  prefs = { music: !!music, fx: !!fx };
  try { localStorage.setItem(key, JSON.stringify(prefs)); } catch {}
  if (fxBus) fade(fxBus, prefs.fx ? 1 : 0);
  sync();
  return audioPrefs();
}

function fade(bus, level) {
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setTargetAtTime(level, now, .032);
}
function gain(to, level = 1) {
  const node = ctx.createGain();
  node.gain.value = level;
  node.connect(to);
  return node;
}
function wake() {
  if (!visible() || !unlocked) return false;
  try {
    if (!ctx) {
      const Engine = window.AudioContext || window.webkitAudioContext;
      if (!Engine) return false;
      ctx = new Engine({ latencyHint: 'interactive' });
      main = gain(ctx.destination, .72);
      fxBus = gain(main, prefs.fx ? 1 : 0);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    return true;
  } catch { return false; }
}

// One softly struck electric tine per octave. Separate decays for the body,
// hammer and inharmonic overtones make longer notes lose their edge naturally.
function sample(voice, root) {
  const id = voice + root;
  if (samples.has(id)) return samples.get(id);
  const rate = 24000;
  const length = { keys: 3.6, bass: 1.65, brush: .31, kick: .43, hat: .11 }[voice];
  const buffer = ctx.createBuffer(1, Math.round(rate * length), rate);
  const out = buffer.getChannelData(0), omega = Math.PI * 2 * hz(root);
  const { sin, exp } = Math;
  let last = 0, smooth = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, phase = omega * t;
    let v;
    if (voice === 'keys') {
      const bite = sin(phase * 2.004) * (.07 + .41 * exp(-9 * t));
      v = (.69 * sin(phase + bite) + .19 * sin(phase * 1.002)) * exp(-1.45 * t)
        + .12 * sin(phase * 4.013) * exp(-7 * t) + .045 * sin(phase * 6.81) * exp(-31 * t);
    } else if (voice === 'bass') {
      const p = phase + .17 * (1 - exp(-40 * t));
      v = (.71 * sin(p) + .33 * sin(2 * p) + .16 * sin(3 * p) * exp(-6 * t)) * exp(-2.8 * t);
    } else if (voice === 'kick') {
      v = sin(t * 327 + 10 * (1 - exp(-46 * t))) * exp(-15 * t);
    } else {
      const white = Math.random() * 2 - 1, high = white - last;
      last = white;
      smooth += .42 * (white - smooth);
      v = voice === 'brush' ? (.69 * smooth + .13 * high) * exp(-13 * t) : high * .55 * exp(-47 * t);
    }
    out[i] = v * Math.min(1, t * 260, (length - t) * 40);
  }
  samples.set(id, buffer);
  return buffer;
}
function strike(voice, midi, at, level, duration, pan = 0) {
  const root = voice === 'keys' ? Math.round(midi / 12) * 12 : voice === 'bass' ? 36 : midi;
  const player = ctx.createBufferSource();
  player.buffer = sample(voice, root);
  player.playbackRate.value = 2 ** ((midi - root) / 12);
  const panner = ctx.createStereoPanner();
  panner.pan.value = pan;
  panner.connect(band);
  if (voice === 'keys') panner.connect(band.room);
  const env = gain(panner, level);
  env.gain.setTargetAtTime(0, at + duration, .048);
  player.connect(env);
  player.start(at);
  player.stop(at + duration + .28);
}

// Bass, voicing, then a phrase in swung eighths. Zeroes leave room for replies.
const changes = [
  [38,[54,57,61,64],[0,69,73,0,76,0,73,69]],
  [37,[52,57,59,64],[71,0,0,0,0,64,66,69]],
  [35,[50,54,57,61],[73,0,69,66,0,0,0,64]],
  [33,[52,55,59,62],[66,0,0,0,0,0,0,0]],
  [31,[54,57,59,62],[0,62,66,0,69,0,71,0]],
  [30,[52,57,61,66],[73,0,0,69,0,66,0,0]],
  [28,[50,54,55,59],[64,0,67,71,0,0,0,69]],
  [33,[49,55,59,66],[66,0,64,0,0,0,0,0]],
  [31,[54,57,59,62],[71,0,0,73,74,0,0,0]],
  [36,[52,58,62,69],[0,67,69,0,70,0,69,67]],
  [30,[52,57,61,66],[69,0,0,0,0,66,0,64]],
  [35,[51,57,60,66],[63,0,0,0,0,66,0,0]],
  [28,[50,54,55,59],[64,0,0,67,71,0,74,0]],
  [33,[49,55,59,66],[73,0,69,0,71,0,0,64]],
  [38,[54,57,59,64],[66,0,0,0,64,0,62,0]],
  [33,[50,55,59,64],[0,0,0,0,0,0,0,0]]
];
const beat = 60 / 78;
function score(index, at) {
  const bar = Math.floor(index / 8) % 32, part = bar >> 3, k = index % 8;
  const n = (part === 2 ? 8 : 0) + bar % 8;
  const [root, notes, line] = changes[n];
  if (!k || (k === 5 && bar % 2 && part !== 3)) {
    notes.forEach((m, i) => strike('keys', m, at + i * .014, k ? .045 : .091,
      k ? .46 : beat * 2.5, -.43 + i * .21));
  }
  if (k === 0 || k === 4) {
    strike('bass', k && bar % 2 ? root + 7 : root, at, k ? .148 : .205, beat * 1.49);
    strike('kick', 0, at, k ? .052 : .104, .26);
  }
  if (k === 2 || k === 6) strike('brush', 0, at + .014, .112, .22, -.2);
  if ((part === 1 || part === 2) && k % 2) strike('hat', 0, at, .044, .08, .3);
  if (part === 1 && bar % 2 && !k) strike('keys', notes[2] + 12, at, .085, 1.5, .4);
  else if (line[k] && (part !== 1 || !(bar % 2)) && (part !== 3 || k < 5))
    strike('keys', line[k], at + .012, k % 2 ? .112 : .147, beat * (line[k + 1] ? .36 : 1.1), .29);
}
function pump() {
  if (!band || ctx.state !== 'running') return;
  if (next < ctx.currentTime) next = ctx.currentTime + .035;
  while (next < ctx.currentTime + .32) {
    score(cursor, next);
    next += beat * (cursor % 2 ? .425 : .575);
    cursor++;
  }
}
function start() {
  if (!wake() || band) return;
  band = gain(main, 0);
  const echo = ctx.createDelay(1), felt = ctx.createBiquadFilter();
  echo.delayTime.value = .264;
  felt.frequency.value = 1850;
  echo.connect(felt).connect(gain(band, .18));
  band.room = echo;
  band.gain.linearRampToValueAtTime(.77, ctx.currentTime + .55);
  next = ctx.currentTime + .055;
  pump();
  tick = setInterval(pump, 120);
}
function hush() {
  clearTimeout(idle);
  if (!ctx || band) return;
  idle = setTimeout(() => {
    if (!band) ctx.suspend().catch(() => {});
  }, Math.max(240, (tail - ctx.currentTime + .12) * 1000));
}
function sync() {
  if (wanted()) { start(); return; }
  if (band) {
    const old = band;
    clearInterval(tick);
    band = null;
    cursor -= cursor % 8;
    if (visible()) {
      fade(old, 0);
      setTimeout(() => old.disconnect(), 220);
    } else old.disconnect();
  }
  if (ctx && !visible()) {
    clearTimeout(idle);
    // A suspended audio clock can otherwise replay the end of a cue on return.
    if (tail > 0) {
      fxBus.disconnect();
      fxBus = gain(main, prefs.fx ? 1 : 0);
    }
    tail = 0;
    lastCue = -1;
    ctx.suspend().catch(() => {});
  } else hush();
}

const cues = {
  cat: [[65,74,.12],[74,70,.19]],
  duck: [[60,64,.09],[62,57,.123]],
  bunny: [[81,81,.135],[88,88,.24]],
  arcade: [[67,67,.07],[71,71,.07],[74,74,.15]],
  plan: [[74,74,.1],[78,78,.17]],
  go: [[69,69,.11],[76,76,.14]],
  tap: [[73,71,.089]]
};
export function chime(id = 'tap') {
  if (!prefs.fx || !wake() || ctx.currentTime - lastCue < .065) return;
  let at = ctx.currentTime + .005;
  lastCue = ctx.currentTime;
  const melody = Object.hasOwn(cues, id) ? cues[id] : cues.tap;
  for (const [a,b,d] of melody) {
    const osc = ctx.createOscillator(), env = gain(fxBus, .0001);
    osc.type = id === 'duck' || id === 'arcade' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(hz(a), at);
    osc.frequency.exponentialRampToValueAtTime(hz(b), at + d * .7);
    env.gain.setValueAtTime(.0001, at);
    env.gain.exponentialRampToValueAtTime(id === 'tap' ? .058 : .118, at + .012);
    env.gain.exponentialRampToValueAtTime(.0001, at + d + .05);
    osc.connect(env);
    osc.start(at); osc.stop(at + d + .06); tail = at + d + .06;
    at += d * .8;
  }
  hush();
}

function unlock(e) {
  if (!e.isTrusted || !visible()) return;
  unlocked = true;
  if (wanted() && (!band || ctx?.state !== 'running')) start();
}
for (const type of ['pointerup','keydown','click']) document.addEventListener(type, unlock, true);
new MutationObserver(sync).observe(document.body, { attributes:true, attributeFilter:['class'] });
document.addEventListener('visibilitychange', sync);
window.addEventListener('pagehide', () => { onPage = false; sync(); });
window.addEventListener('pageshow', () => { onPage = true; sync(); });
