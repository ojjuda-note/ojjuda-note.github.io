// A decorative film for the existing member-loading gate. It never owns navigation.
const gate = document.getElementById('gate');
const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const TITLE_START = 1.2;
const TITLE_DURATION = 1.9;
let active;
let suspended = false;

function playFilm(scene) {
  const video = scene.querySelector('.flight-video');
  const poster = scene.querySelector('.flight-poster');
  const meta = document.querySelector('meta[name="theme-color"]');
  const previousTheme = meta?.getAttribute('content');
  let disposed = false, failed = false, started = false;
  let videoFrame = 0, animationFrame = 0, startTimer = 0;

  meta?.setAttribute('content', '#080d18');
  function hidePoster() {
    if (poster) poster.dataset.ready = 'false';
  }
  async function showPoster() {
    if (!poster?.complete || !poster.naturalWidth) return hidePoster();
    try {
      if (typeof poster.decode === 'function') await poster.decode();
      if (!disposed && poster.naturalWidth) poster.dataset.ready = 'true';
    } catch { hidePoster(); }
  }
  // Failed pictures stay invisible, so the dark still never gains a broken-image frame.
  hidePoster();
  poster?.addEventListener('load', showPoster);
  poster?.addEventListener('error', hidePoster);
  void showPoster();
  function title(progress) {
    scene.style.setProperty('--flight-title-progress', String(progress));
  }
  function cancelFrame() {
    if (videoFrame) video?.cancelVideoFrameCallback?.(videoFrame);
    if (animationFrame) cancelAnimationFrame(animationFrame);
    videoFrame = animationFrame = 0;
  }
  function releaseVideo() {
    cancelFrame();
    clearTimeout(startTimer);
    if (!video) return;
    video.pause();
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
  }
  function fallback() {
    if (disposed || failed) return;
    failed = true;
    scene.dataset.filmState = 'poster';
    title(1);
    releaseVideo();
  }
  function frame() {
    videoFrame = animationFrame = 0;
    if (disposed || failed || document.hidden || !video) return;
    const progress = Math.max(0, Math.min(1, (video.currentTime - TITLE_START) / TITLE_DURATION));
    title(progress * progress * (3 - 2 * progress));
    if (!video.paused && !video.ended) {
      if (typeof video.requestVideoFrameCallback === 'function') videoFrame = video.requestVideoFrameCallback(frame);
      else animationFrame = requestAnimationFrame(frame);
    }
  }
  function playing() {
    if (disposed || failed || !video) return;
    started = true;
    clearTimeout(startTimer);
    scene.dataset.filmState = 'playing';
    cancelFrame();
    frame();
  }
  function ended() {
    if (disposed || failed) return;
    cancelFrame();
    scene.dataset.filmState = 'complete';
    title(1);
  }
  function resume() {
    if (disposed || failed || !video || document.hidden || video.ended) return;
    // A background tab must not turn a deferred autoplay promise into an error still.
    Promise.resolve(video.play()).catch(() => {
      if (!disposed && !document.hidden) fallback();
    });
    if (!started) {
      clearTimeout(startTimer);
      startTimer = window.setTimeout(fallback, 5000);
    }
  }
  function visibility() {
    if (document.hidden) {
      cancelFrame();
      clearTimeout(startTimer);
      video?.pause();
    } else resume();
  }

  // Select one supported codec before assigning src; never download both versions.
  const source = !video || motion?.matches ? ''
    : video.dataset.src && video.canPlayType('video/mp4; codecs="avc1.640029"') ? video.dataset.src
    : video.dataset.webmSrc && video.canPlayType('video/webm; codecs="vp9"') ? video.dataset.webmSrc
    : '';
  if (!source) {
    fallback();
  } else {
    scene.dataset.filmState = 'pending';
    title(0);
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.addEventListener('playing', playing);
    video.addEventListener('ended', ended);
    video.addEventListener('error', fallback);
    // Only a connected, visible gate reaches here; templates do not fetch the film.
    video.src = new URL(source, document.baseURI).href;
    resume();
  }

  return {
    scene,
    visibility,
    dispose() {
      if (disposed) return;
      disposed = true;
      video?.removeEventListener('playing', playing);
      video?.removeEventListener('ended', ended);
      video?.removeEventListener('error', fallback);
      poster?.removeEventListener('load', showPoster);
      poster?.removeEventListener('error', hidePoster);
      releaseVideo();
      scene.dataset.filmState = 'poster';
      title(1);
      if (meta?.getAttribute('content') === '#080d18') {
        if (previousTheme == null) meta.removeAttribute('content');
        else meta.setAttribute('content', previousTheme);
      }
    }
  };
}

function sync() {
  const scene = !suspended && gate?.isConnected && !gate.hidden
    ? gate.querySelector(':scope > .flight-scene') : null;
  if (active?.scene === scene) return;
  active?.dispose();
  active = undefined;
  if (scene && !document.hidden) active = playFilm(scene);
}

const observer = new MutationObserver(sync);
function observe() {
  if (!gate) return;
  observer.observe(gate, {childList:true, subtree:true, attributes:true, attributeFilter:['hidden']});
  // The gate is a direct body child; removing it also releases its media request.
  observer.observe(document.body, {childList:true});
}
function visibility() {
  sync();
  active?.visibility();
}
function preferenceChanged() {
  active?.dispose();
  active = undefined;
  sync();
}

if (gate) {
  observe();
  sync();
  document.addEventListener('visibilitychange', visibility);
  motion?.addEventListener?.('change', preferenceChanged);
  window.addEventListener('pagehide', () => {
    suspended = true;
    observer.disconnect();
    active?.dispose();
    active = undefined;
  });
  window.addEventListener('pageshow', () => {
    suspended = false;
    observe();
    sync();
  });
}
