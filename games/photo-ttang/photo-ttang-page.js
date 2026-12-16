/* One unrestricted guest round; full play uses the same 19+ member gate as Matgo. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const trialKey = 'ojjuda-photo-ttang-demo-v1';
  const gameUrl = '/games/photo-ttang.html?v=20261216-photo-login1';
  const access = window.OjjudaPhotoTtangAccess;
  const config = window.OJJUDA_CONFIG;
  const client = window.ojjudaSupabase?.auth ? window.ojjudaSupabase
    : config?.supabaseUrl && config?.supabaseKey && window.supabase?.createClient
      ? window.supabase.createClient(config.supabaseUrl, config.supabaseKey) : null;
  if (client) window.ojjudaSupabase = client;
  let member = null, signedUser = null, ageCode = '', frame = null, loading = false, reserved = false, started = false;
  let authEpoch = 0, loadTimer = null, rankDispose = null, identityPending = true, identityUnavailable = false;
  let demoRound = null, guestCompletion = null, loginTimer = null;
  window.OjjudaPhotoTtangBridge = { client: null, nick: '' };
  access?.configure(client);

  function cancelGuestLogin() {
    clearTimeout(loginTimer); loginTimer = null; guestCompletion = null;
  }
  function scheduleGuestLogin() {
    clearTimeout(loginTimer); loginTimer = null;
    if (!guestCompletion || identityPending || identityUnavailable || signedUser || member) return;
    const completion = guestCompletion, epoch = authEpoch;
    loginTimer = setTimeout(() => {
      loginTimer = null;
      if (guestCompletion !== completion || epoch !== authEpoch || identityPending || identityUnavailable || signedUser || member) return;
      guestCompletion = null;
      location.assign('/?auth=login&next=photo');
    }, Math.max(0, completion.dueAt - Date.now()));
  }
  function demoFinished(message) {
    const round = demoRound;
    if (!round || round.frame !== frame || frame?.dataset.demo !== '1' || !started || round.completed || round.ownerChanged
      || message.source !== 'ojjuda-photo-ttang-game' || message.runId !== round.id
      || !['win', 'loss'].includes(message.outcome)) return;
    round.completed = true;
    if (round.owner || signedUser || member) return;
    guestCompletion = { dueAt: Date.now() + 1600 };
    scheduleGuestLogin();
  }

  function usedTrial() {
    try { return localStorage.getItem(trialKey) === '1'; }
    catch { return true; }
  }
  async function reserveTrial() {
    const reserve = () => {
      if (usedTrial()) return false;
      try { localStorage.setItem(trialKey, '1'); return localStorage.getItem(trialKey) === '1'; }
      catch { return false; }
    };
    return navigator.locks?.request ? navigator.locks.request(trialKey, reserve) : reserve();
  }
  function renderEntry() {
    const unavailable = identityUnavailable || Boolean(signedUser && ageCode === 'unavailable');
    const used = !member && !unavailable && usedTrial();
    $('hero-wrap').hidden = loading || identityPending;
    $('entry-loading').hidden = !(loading || identityPending);
    $('game-shell').hidden = true;
    document.body.classList.remove('playing');
    $('exit-game').hidden = true;
    $('header-login').hidden = identityPending || unavailable || Boolean(signedUser);
    $('trial-badge').textContent = unavailable ? '연결 확인 필요' : member ? '솔로 게임' : used ? '체험 완료' : signedUser ? '한 판 체험' : '로그인 없이 한 판';
    $('trial-title').textContent = used ? '체험이 끝났어요' : '포토땅따먹기';
    $('trial-intro').textContent = used ? '무료 체험은 1판이에요.' : '90%를 채우고 사진을 열어보세요.';
    $('start-demo').hidden = used || unavailable;
    $('start-demo').disabled = loading;
    $('start-demo').textContent = member ? '게임 시작하기' : '한 판 체험하기';
    $('continue-login').hidden = unavailable || !used || Boolean(signedUser && ageCode);
    $('complete-identity').hidden = !(used && signedUser && ageCode === 'identity');
    $('retry-age').hidden = !(unavailable || used && signedUser && ageCode);
    $('signup-link').hidden = unavailable || Boolean(signedUser);
    $('trial-note').hidden = Boolean(member);
    $('page-status').textContent = loading ? '불러오는 중…' : identityUnavailable ? '로그인 상태를 확인하지 못했어요. 다시 확인해 주세요.' : signedUser ? ({underage:window.OjjudaMatgoAccess?.eligibilityNotice || '성인 회원만 이용할 수 있어요.',identity:'본게임을 하려면 생년월일을 등록해 주세요.',unavailable:'나이를 확인하지 못했어요. 다시 시도해 주세요.'}[ageCode] || '') : '';
  }
  function stopFrame() {
    clearTimeout(loadTimer);
    rankDispose?.(); rankDispose = null;
    frame?.remove(); $('photo-ranking-status')?.remove(); frame = null;
    demoRound = null;
    reserved = started = loading = false;
  }
  function closeGame(force=false) {
    if(force!==true&&frame?.contentWindow?.OjjudaPhotoTtang?.canLeave?.()===false){$('page-status').textContent='구매 결과를 확인 중이에요.';return false;}
    // A completed photo may still be in its reveal animation when the player closes it.
    const result = frame?.dataset.demo === '1' && frame.contentWindow?.OjjudaPhotoTtang?.demoResult?.();
    if (result) demoFinished({ source: 'ojjuda-photo-ttang-game', ...result });
    stopFrame(); renderEntry();
  }
  function loadFailure(candidate) {
    if (candidate !== frame) return;
    stopFrame(); renderEntry();
    $('page-status').textContent = '게임을 불러오지 못했어요. 다시 눌러 주세요.';
  }
  function showGame(candidate) {
    if (candidate !== frame) return;
    clearTimeout(loadTimer); loading = false;
    $('hero-wrap').hidden = true;
    $('entry-loading').hidden = true;
    $('game-shell').hidden = false;
    $('exit-game').hidden = false;
    document.body.classList.add('playing');
    candidate.focus();
  }
  function openGame(demo) {
    if (loading || frame || identityPending || identityUnavailable || signedUser && ageCode === 'unavailable') return;
    if (!demo && !access?.allowed()) { void verifyIdentity(); return; }
    loading = true;
    renderEntry();
    const candidate = document.createElement('iframe');
    candidate.title = demo ? '포토땅따먹기 한 판 체험' : '포토땅따먹기';
    candidate.dataset.demo = demo ? '1' : '0';
    candidate.allow = 'vibrate; web-share; clipboard-write';
    frame = candidate;
    demoRound = demo ? { frame: candidate, id: crypto.randomUUID(), owner: signedUser?.id || null, completed: false } : null;
    candidate.addEventListener('load', async () => {
      if (frame !== candidate) return;
      const api = candidate.contentWindow?.OjjudaPhotoTtang;
      if (!api) return loadFailure(candidate);
      if (demo) {
        const allowed = await reserveTrial();
        if (frame !== candidate) return;
        if (!allowed) { stopFrame(); renderEntry(); return; }
        reserved = true;
        showGame(candidate);
        if (!api.demo(demoRound.id)) { stopFrame(); renderEntry(); return; }
      } else if (!member || !access?.allowed()) { closeGame(true); return; }
      showGame(candidate);
    });
    candidate.addEventListener('error', () => loadFailure(candidate));
    candidate.src = gameUrl + (demo ? '&demo=1' : '');
    $('game-shell').append(candidate);
    if (!demo && member) {
      const owner = member.id, status = document.createElement('button');
      status.id = 'photo-ranking-status'; status.type = 'button'; status.disabled = true;
      status.textContent = '이번 달 완료 사진 수로 순위 집계';
      status.style.cssText = 'font:11px sans-serif;background:none;color:inherit;border:0;padding:0;min-width:0;flex:1';
      $('exit-game').before(status);
      rankDispose = window.OjjudaPhotoRanking?.bind({frame:candidate,client,owner,authorized:()=>member?.id===owner&&access.allowed(),status});
    }
    loadTimer = setTimeout(() => loadFailure(candidate), 20000);
  }
  window.OjjudaPhotoTtangDemo = {
    allowed() { return Boolean(frame?.dataset.demo === '1' && (reserved || started)); },
    beginRound(runId) {
      if (!frame || frame.dataset.demo !== '1' || !reserved || started || identityPending
        || demoRound?.frame !== frame || demoRound.id !== runId || demoRound.owner !== (signedUser?.id || null)) return false;
      started = true; reserved = false; return true;
    }
  };

  async function verifyIdentity() {
    const epoch = ++authEpoch;
    identityPending = true;
    clearTimeout(loginTimer); loginTimer = null;
    let user = null, verified = null, code = '', unavailable = false;
    try {
      const result = await client?.auth.getUser();
      if (!result || (result.error && result.error.name !== 'AuthSessionMissingError')) throw result?.error || new Error('Auth unavailable');
      if (!result.error && result.data?.user?.id && !result.data.user.is_anonymous) user = result.data.user;
    } catch { unavailable = true; }
    if (user) {
      try {
        if (!access) throw Object.assign(new Error(), {code:'unavailable'});
        const grant = await access.refresh();
        if (grant.userId === user.id) verified = user;
      } catch (error) { code = error?.code || 'unavailable'; }
    }
    if (epoch !== authEpoch) return;
    identityPending = false; identityUnavailable = unavailable;
    signedUser = user; ageCode = code;
    if (demoRound && demoRound.owner !== (user?.id || null)) demoRound.ownerChanged = true;
    const oldId = member?.id;
    member = verified;
    if (signedUser || identityUnavailable) cancelGuestLogin();
    else scheduleGuestLogin();
    window.OjjudaPhotoTtangBridge.client = member ? client : null;
    window.OjjudaPhotoTtangBridge.nick = String(member?.user_metadata?.nickname || '');
    if (member) {
      $('header-login').hidden = true;
      if (oldId === member.id) {
        if (!frame) renderEntry();
        return;
      }
      stopFrame(); openGame(false);
    } else if (oldId) {
      closeGame(true);
    } else if (!frame) {
      renderEntry();
    }
  }
  access?.subscribe(error => {
    member = null; ageCode = error.code;
    window.OjjudaPhotoTtangBridge.client = null;
    window.OjjudaPhotoTtangBridge.nick = '';
    if (frame?.dataset.demo === '0') closeGame(true);
    else if (!frame) renderEntry();
  });
  $('retry-age').addEventListener('click', () => { void verifyIdentity(); });
  $('start-demo').addEventListener('click', () => openGame(!member));
  $('exit-game').addEventListener('click', closeGame);
  addEventListener('message', event => {
    if (!frame || event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'ojjuda:photottang:close') closeGame();
    else if (event.data?.type === 'ojjuda:photottang:demo-finished') demoFinished(event.data);
  });
  addEventListener('storage', event => {
    if (event.key === trialKey && !frame && !member) renderEntry();
  });
  addEventListener('pageshow', event => { if (event.persisted) void verifyIdentity(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (member || identityUnavailable || ageCode === 'unavailable')) void verifyIdentity(); });
  addEventListener('online', () => { if (identityUnavailable || ageCode === 'unavailable') void verifyIdentity(); });
  setInterval(() => { if (member) void verifyIdentity(); }, 30000);
  client?.auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION') return;
    if (event === 'SIGNED_OUT') {
      authEpoch++; identityPending = identityUnavailable = false; member = signedUser = null; ageCode = '';
      window.OjjudaPhotoTtangBridge.client = null;
      window.OjjudaPhotoTtangBridge.nick = '';
      if (frame?.dataset.demo === '0') closeGame(true);
      else if (!frame) renderEntry();
      scheduleGuestLogin();
    } else if (['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) {
      authEpoch++;
      identityPending = true;
      clearTimeout(loginTimer); loginTimer = null;
      if (session?.user?.id && !session.user.is_anonymous) {
        if (demoRound && demoRound.owner !== session.user.id) demoRound.ownerChanged = true;
        cancelGuestLogin();
      }
      setTimeout(() => { void verifyIdentity(); }, 0);
    }
  });
  renderEntry();
  void verifyIdentity();
})();
