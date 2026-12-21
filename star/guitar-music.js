const track = document.createElement('audio');
track.loop = true;
track.preload = 'none';
track.volume = 0.8;
track.hidden = true;
document.body.append(track);

const preference = 'ojjuda.star.guitar.enabled';
const bookmark = 'ojjuda.star.guitar.time';
const file = './assets/audio/starlight-guitar.mp3?v=steady-c';
let enabled = true;
let position = 0;
try { enabled = localStorage.getItem(preference) !== 'off'; } catch {}
try { position = Number(sessionStorage.getItem(bookmark)) || 0; } catch {}

let leaving = false;
let pending = false;
let sleepMode = Boolean(document.getElementById('sleep-screen'));

export function setSleepMode(active) {
  sleepMode = active;
  leaving = false;
  track.muted = active;
  if (active) suspend();
  updateMusicButtons();
}

export function updateMusicButtons() {
  const playing = !track.paused && !track.ended;
  for (const button of document.querySelectorAll('.music-toggle')) {
    button.setAttribute('aria-pressed', String(playing));
    button.title = playing ? '기타 배경음악 끄기' : '기타 배경음악 켜기';
  }
}
function canPlay() {
  const film = document.querySelector('#film');
  return !sleepMode && enabled && !leaving && !document.hidden && (!film || film.paused || film.ended);
}
async function start() {
  if (!track.paused || pending || !canPlay()) return;
  pending = true;
  if (!track.hasAttribute('src')) track.src = file;
  try {
    await track.play();
    if (!canPlay()) track.pause();
  } catch {
    // A browser may require a fresh tap after navigating or unlocking the phone.
  } finally {
    pending = false;
    updateMusicButtons();
  }
}
function savePosition() {
  if (!track.readyState) return;
  try { sessionStorage.setItem(bookmark, String(track.currentTime)); } catch {}
}
function suspend() {
  savePosition();
  track.pause();
}
// Native media controls can issue play without calling start().
track.addEventListener('play', () => { if (sleepMode) suspend(); });
track.addEventListener('loadedmetadata', () => {
  if (position > 0 && Number.isFinite(track.duration)) {
    track.currentTime = position % track.duration;
  }
  position = 0;
});
for (const event of ['playing','pause','error']) track.addEventListener(event, updateMusicButtons);

document.addEventListener('click', event => {
  if (sleepMode || !event.target.closest?.('.music-toggle')) return;
  enabled = track.paused && !pending;
  try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch {}
  if (enabled) {
    if (track.error) track.load();
    start();
  } else suspend();
  updateMusicButtons();
});
function firstInteraction(event) {
  if (event.target.closest?.('.music-toggle, video, #flight, a[href]') || track.error) return;
  start();
}
// Wait for the document router to prevent same-document links.
window.addEventListener('click', event => {
  const link = event.target.closest?.('a[href]');
  if (!link) return;
  const href = link.getAttribute('href') || '';
  if (!href || href.startsWith('#')) return;
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || link.target === '_blank') return;
  leaving = true;
  suspend();
});
document.addEventListener('click', firstInteraction);
document.addEventListener('pointerup', firstInteraction);
document.addEventListener('keydown', firstInteraction);
document.addEventListener('play', event => {
  if (event.target.id !== 'film') return;
  suspend();
}, true);
function resumeAfterFilm(event) {
  if (event.target.id !== 'film') return;
  start();
}
document.addEventListener('pause', resumeAfterFilm, true);
document.addEventListener('ended', resumeAfterFilm, true);
document.addEventListener('visibilitychange', () => document.hidden ? suspend() : start());
window.addEventListener('blur', () => suspend());
window.addEventListener('focus', () => { if (!leaving) start(); });
window.addEventListener('beforeunload', () => { leaving = true; suspend(); });
window.addEventListener('pagehide', () => { leaving = true; suspend(); });
document.addEventListener('freeze', () => { leaving = true; suspend(); });
window.addEventListener('pageshow', event => {
  leaving = false;
  try { enabled = localStorage.getItem(preference) !== 'off'; } catch {}
  if (event.persisted) {
    try {
      const saved = Number(sessionStorage.getItem(bookmark));
      if (saved > 0 && Number.isFinite(track.duration)) track.currentTime = saved % track.duration;
    } catch {}
  }
  start();
});
export function leaveFilm() {
  const film = document.querySelector('#film');
  if (film && !film.paused) {
    film.pause();
    start();
  }
}
window.addEventListener('storage', event => {
  if (event.key !== preference) return;
  enabled = event.newValue !== 'off';
  if (!enabled) suspend();
});
