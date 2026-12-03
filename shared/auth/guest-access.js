/* One completed round per browsing session; signed-in play is unaffected. */
(() => {
  'use strict';
  // Direct links to embedded games use the same account and round lifecycle as the arcade.
  const embeddedGame = document.currentScript?.dataset?.arcadeEmbed;
  if (embeddedGame) {
    if (window === window.top) {
      const target = new URL('/world.html', location.origin);
      target.searchParams.set('game', embeddedGame);
      location.replace(target.href);
    }
    return;
  }
  const key = 'ojjuda.guest-round-completed.v1';
  let isGuest = () => false, completed = false, timer = null, leaving = false;
  const used = () => {
    try { return completed || sessionStorage.getItem(key) === '1'; }
    catch { return completed; }
  };
  function signup() {
    if (!isGuest() || leaving) return;
    leaving = true;
    clearTimeout(timer);
    location.assign('/?auth=login&next=world');
  }
  function canPlay() {
    if (!isGuest() || !used()) return true;
    signup(); return false;
  }
  function finished() {
    if (!isGuest() || completed) return;
    completed = true;
    try { sessionStorage.setItem(key, '1'); } catch {}
    // Every completed guest round opens login after a brief result display.
    // Saving, sharing, and a caller's old retainResult option cannot defer it.
    timer = setTimeout(signup, 1600);
  }
  document.addEventListener('click', event => {
    if (!event.target.closest?.('[data-g="start"], [data-g="screw-start"], [data-act="bl-start"], [data-act="bl-resume"], [data-act="bd-start"], [data-act="bd-resume"], [data-act="bd-new"], [data-bl="again"]')) return;
    if (!canPlay()) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  addEventListener('pageshow', event => {
    leaving = false;
    if(event?.persisted && used()) signup();
  });
  // A guest may use working state within a game, but never a previous visit's save.
  let progress = new Map();
  const trialStorage = {
    get length() { return progress.size; },
    key(index) { return [...progress.keys()][index] ?? null; },
    getItem(name) { return progress.get(name) ?? null; },
    setItem(name, value) { progress.set(name, String(value)); },
    removeItem(name) { progress.delete(name); }
  };
  async function standalone(onIdentity) {
    let guest = true;
    isGuest = () => guest;
    try {
      const client = await window.OjjudaGetClient();
      const session = await client.auth.getSession();
      const identify = value => {
        guest = !value?.user?.id || value.user.is_anonymous === true;
        onIdentity?.(guest);
      };
      if (!session.error) identify(session.data?.session);
      client.auth.onAuthStateChange((_event, value) => identify(value));
    } catch { /* Offline play uses a fresh guest trial. */ }
    return canPlay();
  }
  window.OjjudaGuestAccess = Object.freeze({
    configure(check) { isGuest = check; }, isGuest: () => isGuest(), standalone,
    beginVisit() { progress = new Map(); },
    progressStorage() { return isGuest() ? trialStorage : window.localStorage; }, canPlay, finished
  });
})();
