/* 개미 사냥 — sound: synthesised tool hits, coin chimes and a small loop. */

export function createAudio() {
  let ctx = null, master = null, sfxGain = null, bgmGain = null, noiseBuf = null;
  let bgm = null, bgmTimer = null, bgmStep = 0;
  const settings = { bgm: true, sfx: true, haptics: true };
  const budget = new Map();

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.5;
    sfxGain.connect(master);
    bgmGain = ctx.createGain();
    bgmGain.gain.value = 0.16;
    bgmGain.connect(master);
    const len = Math.floor(ctx.sampleRate * 1.2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function noise(dur, gain, filter, type = 'lowpass', freq = 1200, q = 1) {
    const c = ensure();
    if (!c) return;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const g = c.createGain();
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0008, c.currentTime + dur);
    src.connect(f); f.connect(g); g.connect(filter || sfxGain);
    src.start();
    src.stop(c.currentTime + dur + 0.02);
  }

  function tone(freq, dur, gain, type = 'sine', slide = 0, delay = 0, out = null) {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out || sfxGain);
    o.start(t); o.stop(t + dur + 0.02);
  }

  const SFX = {
    needle: () => { tone(1500, 0.05, 0.12, 'sine', -700); noise(0.04, 0.06, sfxGain, 'highpass', 3000); },
    fork: () => { tone(1150, 0.07, 0.1, 'triangle', -500); noise(0.05, 0.05, sfxGain, 'bandpass', 2400, 2); },
    spoon: () => { tone(620, 0.1, 0.13, 'triangle', -260); noise(0.08, 0.07, sfxGain, 'bandpass', 1500, 1.4); },
    slam: () => { tone(180, 0.13, 0.16, 'sine', -80); noise(0.1, 0.12, sfxGain, 'lowpass', 900); },
    stomp: () => { tone(95, 0.2, 0.24, 'sine', -40); noise(0.16, 0.16, sfxGain, 'lowpass', 620); },
    spray: () => { noise(0.22, 0.1, sfxGain, 'bandpass', 3800, 0.9); },
    flame: () => { noise(0.14, 0.09, sfxGain, 'lowpass', 1000); },
    laser: () => { tone(2400, 0.06, 0.06, 'sawtooth', -1600); },
    vacuum: () => { noise(0.16, 0.07, sfxGain, 'lowpass', 500); tone(120, 0.14, 0.05, 'sawtooth', 40); },
    kill: () => { tone(760 + Math.random() * 180, 0.05, 0.06, 'triangle', 220); },
    gold: () => { tone(1180, 0.09, 0.07, 'sine'); tone(1560, 0.11, 0.05, 'sine', 0, 0.05); },
    combo: () => { tone(880, 0.07, 0.05, 'square'); tone(1320, 0.09, 0.04, 'square', 0, 0.06); },
    boss: () => { tone(70, 0.5, 0.18, 'sawtooth', -20); noise(0.4, 0.08, sfxGain, 'lowpass', 300); },
    win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 0.1, 'triangle', 0, i * 0.11)); },
    lose: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.26, 0.1, 'sine', 0, i * 0.13)); },
    ui: () => { tone(620, 0.045, 0.05, 'sine'); },
    buy: () => { tone(720, 0.07, 0.08, 'triangle'); tone(1080, 0.09, 0.06, 'triangle', 0, 0.06); },
    /* 시즌 2~4 도구 */
    zap: () => { tone(1800, 0.06, 0.08, 'square', -1200); noise(0.09, 0.07, sfxGain, 'highpass', 2600); tone(420, 0.1, 0.05, 'sawtooth', -160, 0.02); },
    trap: () => { noise(0.16, 0.09, sfxGain, 'bandpass', 900, 1.6); tone(320, 0.12, 0.07, 'sine', -140); },
    freeze: () => { noise(0.26, 0.1, sfxGain, 'highpass', 4200); tone(2400, 0.18, 0.05, 'sine', -1700); },
    sonic: () => { tone(880, 0.22, 0.08, 'sine', -420); tone(1320, 0.18, 0.05, 'sine', -700, 0.03); noise(0.2, 0.05, sfxGain, 'bandpass', 2200, 3); },
    drone: () => { tone(520, 0.1, 0.05, 'triangle', -60); noise(0.1, 0.05, sfxGain, 'lowpass', 1200); },
    plasma: () => { tone(240, 0.16, 0.1, 'sawtooth', -120); tone(1600, 0.12, 0.06, 'square', -900); },
    hook: () => { tone(700, 0.07, 0.08, 'triangle', -420); noise(0.08, 0.06, sfxGain, 'bandpass', 1600, 4); },
    press: () => { tone(70, 0.34, 0.3, 'sine', -30); noise(0.3, 0.2, sfxGain, 'lowpass', 420); },
    fog: () => { noise(0.34, 0.09, sfxGain, 'lowpass', 700); tone(160, 0.3, 0.05, 'sine', -40); },
    /* 시즌 방해 요소 */
    takeoff: () => { noise(0.16, 0.05, sfxGain, 'highpass', 2600); tone(760, 0.1, 0.04, 'triangle', 420); },
    land: () => { tone(190, 0.08, 0.07, 'sine', -60); noise(0.06, 0.04, sfxGain, 'lowpass', 900); },
    dive: () => { noise(0.2, 0.06, sfxGain, 'lowpass', 500); tone(340, 0.18, 0.05, 'sine', -220); },
    surface: () => { noise(0.14, 0.05, sfxGain, 'bandpass', 1100, 2); tone(520, 0.1, 0.04, 'triangle', 180); },
    crack: () => { noise(0.3, 0.08, sfxGain, 'lowpass', 380); tone(120, 0.24, 0.06, 'sawtooth', -40); },
    crate: () => { noise(0.22, 0.07, sfxGain, 'lowpass', 1400); tone(160, 0.16, 0.07, 'square', -50); },
    burrow: () => { noise(0.18, 0.06, sfxGain, 'lowpass', 620); tone(240, 0.14, 0.05, 'sine', -140); },
    crit: () => { tone(1500, 0.05, 0.05, 'square', 500); },
  };

  function play(kind) {
    if (!settings.sfx) return;
    if (document.visibilityState === 'hidden') return;
    const now = performance.now();
    const b = budget.get(kind) || { t: 0, n: 0 };
    if (now - b.t > 1000) { b.t = now; b.n = 0; }
    if (b.n > 9) return;
    b.n += 1;
    budget.set(kind, b);
    try { SFX[kind]?.(); } catch { /* audio must never break the game */ }
  }

  function buzz(pattern) {
    if (!settings.haptics) return;
    try { navigator.vibrate?.(pattern); } catch { /* ignore */ }
  }

  const BGM_SCALE = [220, 261.6, 293.7, 329.6, 392, 440, 523.3];

  function bgmTick() {
    if (!ctx || !bgm) return;
    const boss = bgm === 'boss';
    const step = bgmStep % 8;
    const root = boss ? 98 : 130.8;
    if (step === 0) tone(root, 1.1, 0.05, 'sine', 0, 0, bgmGain);
    if (step === 4) tone(root * 1.5, 0.9, 0.04, 'sine', 0, 0, bgmGain);
    if (!boss) {
      if (step % 2 === 0) {
        const f = BGM_SCALE[(bgmStep * 3 + (step / 2)) % BGM_SCALE.length];
        tone(f, 0.32, 0.035, 'triangle', 0, 0, bgmGain);
      }
    } else {
      const f = BGM_SCALE[(bgmStep * 5 + step) % BGM_SCALE.length] * 0.75;
      tone(f, 0.22, 0.045, 'sawtooth', 0, 0, bgmGain);
      if (step % 4 === 2) noise(0.12, 0.03, bgmGain, 'lowpass', 500);
    }
    bgmStep += 1;
  }

  function startBgm(kind = 'hunt') {
    if(globalThis.OjjudaArcadeMusic){globalThis.OjjudaArcadeMusic.mount('ant',null,!!settings.bgm);return}
    if (!settings.bgm) return;
    ensure();
    if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
    if (bgm === kind) return;
    bgm = kind;
    bgmStep = 0;
    clearInterval(bgmTimer);
    bgmTimer = setInterval(bgmTick, kind === 'boss' ? 320 : 460);
  }

  function stopBgm() {
    globalThis.OjjudaArcadeMusic?.stop('ant');
    clearInterval(bgmTimer);
    bgmTimer = null;
    bgm = null;
  }

  function apply(next) {
    Object.assign(settings, next);
    if (!settings.bgm) stopBgm();
    if (master) master.gain.value = 0.9;
  }

  return { play, buzz, startBgm, stopBgm, apply, settings, resume: ensure };
}
