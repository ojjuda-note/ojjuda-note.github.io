// Shared accounts use an app-specific session. The offline notebook keeps its own storage.
const dooriService = 'https://ziezbdjofcugznowiuda.supabase.co'.replace(/\/$/, '');
const dooriPublicKey = 'sb_publishable_iUpPUBr2HlJr9LhDRVtB0Q_toJUMazo';
const dooriSessionKey = 'doori.account.v1';
const dooriVerifierKey = 'doori.signup.pkce.v1';
remote.enabled = /^https:\/\//.test(dooriService) && !dooriPublicKey.startsWith('__');
let dooriMemory = null;
let dooriStorageWorks = true;
let dooriRevision = 0;
let dooriRefreshing = null;
let dooriPollPending = false;
let dooriBackoffUntil = 0;
let dooriPollFailures = 0;
let dooriActiveId = null;
let dooriStartingLocation = null;
let dooriLocationEpoch = 0;

function dooriFailure(message, status = 0) {
  return Object.assign(new Error(message), {status});
}
function dooriGetSession() {
  try {
    if (dooriStorageWorks) {
      const value = localStorage.getItem(dooriSessionKey);
      dooriMemory = value ? JSON.parse(value) : null;
    }
  } catch { dooriStorageWorks = false; }
  return dooriMemory;
}
function dooriStore(session) {
  dooriMemory = session;
  try {
    if (session) localStorage.setItem(dooriSessionKey, JSON.stringify(session));
    else localStorage.removeItem(dooriSessionKey);
  } catch { dooriStorageWorks = false; }
}
function dooriClearDisplay() {
  dooriRevision++;
  dooriEndWatch();
  clearVoice();
  Object.assign(remote, {user:null, pair:null, snap:null, busy:false});
  state = demoState();
  close();
  setPage('home');
}
function dooriMessage(data, status) {
  const code = data?.error_code || data?.code || '';
  const messages = {
    invalid_credentials:'이메일이나 비밀번호를 확인해 주세요.',
    email_not_confirmed:'인증 메일의 링크를 누른 뒤 로그인해 주세요.',
    weak_password:'더 긴 비밀번호를 입력해 주세요.',
    user_already_exists:'사용 중인 이메일이면 로그인해 주세요.',
    over_email_send_rate_limit:'메일 요청이 많아요. 잠시 뒤 다시 시도해 주세요.',
    email_address_invalid:'이메일 주소를 확인해 주세요.',
    email_address_not_authorized:'이 이메일로 인증 메일을 보낼 수 없어요.',
    signup_disabled:'현재 신규 가입을 받을 수 없어요.',
    validation_failed:'입력한 내용을 확인해 주세요.',
    otp_expired:'인증 링크가 만료됐어요. 인증 메일을 다시 요청해 주세요.'
  };
  if (messages[code]) return messages[code];
  if (status === 429) return '요청이 많아요. 잠시 후 다시 시도해 주세요.';
  if (status === 401) return '다시 로그인해 주세요.';
  const detail = data?.message || data?.msg || data?.error_description || '';
  if (/[가-힣]/.test(detail)) return detail.slice(0,220);
  if (status === 409) return '연인이 먼저 수정했어요. 최신 내용을 확인하고 다시 저장해 주세요.';
  return '요청을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.';
}
async function dooriRequest(route, payload, token, keepalive = false) {
  let response;
  const headers = {apikey:dooriPublicKey, 'Content-Type':'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  try {
    response = await fetch(dooriService + route, {
      method:'POST', headers, body:JSON.stringify(payload), cache:'no-store', credentials:'omit',
      referrerPolicy:'no-referrer', keepalive, signal:typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(20000) : undefined
    });
  } catch { throw dooriFailure('서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.'); }
  let result = null;
  try { result = await response.json(); } catch {}
  if (!response.ok) throw Object.assign(dooriFailure(dooriMessage(result,response.status),response.status), {
    authCode:result?.error_code || result?.code
  });
  return result;
}
function dooriNewSession(data, previous) {
  if (!data?.access_token || !data.refresh_token || !data.user?.id) {
    throw dooriFailure('로그인 정보를 확인할 수 없어요. 다시 로그인해 주세요.');
  }
  return {
    access:data.access_token, refresh:data.refresh_token, expires:Number(data.expires_at) || Date.now()/1000 + Number(data.expires_in || 3600),
    user:data.user.id, instance:previous?.instance || crypto.randomUUID()
  };
}
async function dooriFresh(forceToken) {
  const initial = dooriGetSession();
  if (!initial) throw dooriFailure('로그인해 주세요.',401);
  if (initial.expires > Date.now()/1000 + 45 && forceToken !== initial.access) return initial;
  if (dooriRefreshing) return dooriRefreshing;
  async function refresh() {
    const latest = dooriGetSession();
    if (latest?.instance !== initial.instance) throw dooriFailure('로그인 상태가 바뀌었어요.',401);
    if (latest.access !== initial.access && latest.expires > Date.now()/1000 + 45) return latest;
    let result;
    try {
      result = await dooriRequest('/auth/v1/token?grant_type=refresh_token',{refresh_token:latest.refresh});
    } catch (error) {
      const currentSession = dooriGetSession();
      if (currentSession?.instance === latest.instance && currentSession.refresh !== latest.refresh) return currentSession;
      if (currentSession?.instance === latest.instance && [400,401,403].includes(error.status)) {
        dooriStore(null);
        dooriActiveId = null;
        dooriClearDisplay();
        throw dooriFailure('로그인 기간이 끝났어요. 다시 로그인해 주세요.',401);
      }
      throw error;
    }
    if (dooriGetSession()?.refresh !== latest.refresh) throw dooriFailure('로그인 상태가 바뀌었어요.',401);
    const renewed = dooriNewSession(result,latest);
    dooriStore(renewed);
    return renewed;
  }
  dooriRefreshing = navigator.locks ? navigator.locks.request('doori-session-refresh',refresh) : refresh();
  try { return await dooriRefreshing; } finally { dooriRefreshing = null; }
}
async function dooriRPC(action,payload = {}) {
  const session = await dooriFresh();
  async function send(s) {
    const result = await dooriRequest('/rest/v1/rpc/doori_couple',{action,payload},s.access);
    if (dooriGetSession()?.instance !== s.instance) throw dooriFailure('로그인 상태가 바뀌었어요.',401);
    return result;
  }
  try { return await send(session); }
  catch (error) {
    if (dooriGetSession()?.instance !== session.instance) throw error;
    if (error.status === 403 && error.authCode === '42501' && /로그인/.test(error.message)) {
      dooriStore(null); dooriActiveId = null; dooriClearDisplay();
      throw dooriFailure('다시 로그인해 주세요.',401);
    }
    if (error.status !== 401) throw error;
    return send(await dooriFresh(session.access));
  }
}
function dooriBase64URL(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function dooriChallenge() {
  const verifier = dooriBase64URL(crypto.getRandomValues(new Uint8Array(48)));
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
  try { localStorage.setItem(dooriVerifierKey,JSON.stringify({verifier,created:Date.now()})); } catch {}
  return {code_challenge:dooriBase64URL(hash),code_challenge_method:'s256'};
}
function dooriAcceptLogin(data) {
  const session = dooriNewSession(data);
  dooriRevision++;
  dooriBackoffUntil = 0;
  dooriPollFailures = 0;
  dooriStore(session);
  dooriActiveId = session.instance;
}
let dooriAuthAttempt = 0;
api = async function(path, data = {}) {
  if (!remote.enabled) throw dooriFailure('이 파일은 기기 체험용이에요. 둘이 웹사이트에서 로그인해 주세요.');
  if (path === 'login' || path === 'register') {
    const attempt = ++dooriAuthAttempt;
    let result;
    if (path === 'register') {
      const credentials = {email:data.email.trim(),password:data.password,data:{name:String(data.name || '나').trim() || '나'}};
      const challenge = await dooriChallenge();
      result = await dooriRequest('/auth/v1/signup?redirect_to='+encodeURIComponent('https://ojjuda.kr/doori/'),{...credentials,...challenge});
      if (!result?.access_token) return {confirmation:true};
    } else {
      result = await dooriRequest('/auth/v1/token?grant_type=password',{email:data.email.trim(),password:data.password});
    }
    if (attempt !== dooriAuthAttempt) throw dooriFailure('로그인 요청이 변경됐어요.');
    dooriAcceptLogin(result);
    return dooriRPC('state');
  }
  if (path === 'logout') {
    const session = dooriGetSession();
    const pairId = remote.pair?.id;
    if (session && pairId && dooriLease) {
      dooriRequest('/rest/v1/rpc/doori_couple',{action:'location',payload:{pair_id:pairId,mode:'off',lease:dooriLease}},session.access,true).catch(()=>{});
    }
    dooriAuthAttempt++;
    dooriStore(null);
    dooriActiveId = null;
    dooriClearDisplay();
    if (session) {
      try { await dooriRequest('/auth/v1/logout?scope=local',{},session.access); }
      catch { toast('이 기기에서 로그아웃했어요.'); }
    }
    return {};
  }
  if (!['state','status','profile','invite','join','unpair','sync','heart','location'].includes(path)) {
    throw dooriFailure('지원하지 않는 요청이에요.');
  }
  if (path !== 'state' && path !== 'status') dooriRevision++;
  if (path === 'unpair') data = {pair_id:remote.pair?.id};
  const sourcePair = remote.pair?.id || null;
  const result = await dooriRPC(path,data);
  if (['heart','sync','profile','location'].includes(path) && sourcePair !== (remote.pair?.id || null)) {
    throw dooriFailure('커플 연결이 바뀌었어요. 현재 공간을 확인해 주세요.');
  }
  return result;
};
const dooriOldAccount = account;
account = function() {
  if (!remote.enabled || remote.user) return dooriOldAccount();
  openSheet('둘이 로그인',
    '<form id="accountForm"><label for="dooriEmail">이메일</label><input id="dooriEmail" name="email" type="email" autocomplete="email" maxlength="254" required>'+
    '<label for="dooriPassword">비밀번호</label><input id="dooriPassword" name="password" type="password" autocomplete="current-password" maxlength="128" required>'+
    '<button class="pink" type="submit">로그인</button></form><button class="secondary" data-action="signupView">처음이라면 가입하기</button>'+
    '<p class="privacy">로그인 후 연인과 초대 코드로 연결할 수 있어요. 체험판 기록은 이 기기에 따로 보관해요.</p>');
  dooriAuthForm('login');
};
function dooriAuthForm(mode) {
  const form = $('#accountForm');
  form.onsubmit = async e => {
    e.preventDefault();
    if (remote.busy) return;
    remote.busy = true;
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(form));
      const result = await api(mode,data);
      if (result.confirmation) {
        if (form.isConnected) openSheet('이메일 인증',
          '<p>입력한 주소로 온 인증 메일의 링크를 눌러 주세요. 이미 가입한 이메일이라면 바로 로그인할 수 있어요.</p>'+
          '<button class="pink" data-action="account">로그인하기</button>');
        return;
      }
      apply(result);
      close();
      render();
      account();
    } catch (error) { toast(error.message); }
    finally { remote.busy = false; submit.disabled = false; }
  };
}
actions.signupView = () => {
  openSheet('둘이 가입하기',
    '<form id="accountForm"><label for="dooriNickname">연인에게 보일 이름</label><input id="dooriNickname" name="name" maxlength="16" required autocomplete="nickname">'+
    '<label for="dooriEmail">이메일</label><input id="dooriEmail" name="email" type="email" autocomplete="email" maxlength="254" required>'+
    '<label for="dooriPassword">비밀번호 (10자 이상)</label><input id="dooriPassword" name="password" type="password" autocomplete="new-password" minlength="10" maxlength="128" required>'+
    '<button class="pink" type="submit">가입하기</button></form><button class="secondary" data-action="account">로그인으로 돌아가기</button>');
  dooriAuthForm('register');
};
actions.account = account;
actions.logout = async () => {
  if (remote.busy) return;
  remote.busy = true;
  await api('logout');
};
actions.unpair = async () => {
  if (remote.busy || !remote.pair || !confirm('커플 연결을 해제하고 이 공간의 모든 기록을 영구 삭제할까요?')) return;
  remote.busy = true;
  try {
    if (remote.watch !== null || dooriStartingLocation || remote.snap?.location?.mine) await stopShare();
    apply(await api('unpair'));
    close(); setPage('home'); toast('커플 연결을 해제했어요.');
  } catch (e) { toast(e.message); }
  finally { remote.busy = false; }
};
async function dooriHandleAuthReturn() {
  if (!remote.enabled) return;
  const url = new URL(location.href);
  const implicit = new URLSearchParams(url.hash.slice(1));
  const code = url.searchParams.get('code');
  const error = url.searchParams.has('error') || implicit.has('error');
  if (!code && !error && !implicit.has('access_token')) return;
  for (const k of ['code','error','error_code','error_description']) url.searchParams.delete(k);
  url.hash = '';
  history.replaceState(history.state,'',url.href);
  if (error) { toast('인증 링크의 유효 기간을 확인하고 다시 로그인해 주세요.'); return; }
  let pending;
  try { pending = JSON.parse(localStorage.getItem(dooriVerifierKey)); } catch {}
  // Confirmation can be opened on another phone. In that case the user chooses the account via password.
  if (!code || !pending || Date.now()-pending.created > 86400000 || dooriGetSession()) {
    toast('이메일 인증 후 가입한 이메일로 로그인해 주세요.');
    return;
  }
  const attempt = ++dooriAuthAttempt;
  try {
    const result = await dooriRequest('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:pending.verifier});
    if (attempt !== dooriAuthAttempt || dooriGetSession()) return;
    dooriAcceptLogin(result);
    try { localStorage.removeItem(dooriVerifierKey); } catch {}
    apply(await api('state')); render(); account();
  } catch { toast('이메일 인증 후 가입한 이메일로 로그인해 주세요.'); }
}
let dooriLease = null;
let dooriPointInFlight = false;
let dooriPendingPoint = null;
let dooriLastPointTimestamp = 0;
function dooriEndWatch() {
  dooriLocationEpoch++;
  dooriStartingLocation = null;
  dooriLease = null;
  dooriPendingPoint = null;
  dooriLastPointTimestamp = 0;
  clearLoc();
}
function dooriOff(pairId, lease, unload = false) {
  const session = dooriGetSession();
  if (!session || !pairId) return Promise.resolve(null);
  const payload = {pair_id:pairId,mode:'off'};
  if (lease) payload.lease = lease;
  return unload ? dooriRequest('/rest/v1/rpc/doori_couple',{action:'location',payload},session.access,true) : api('location',payload);
}
stopShare = async function() {
  const pairId = remote.pair?.id, lease = dooriLease;
  const pending = dooriStartingLocation;
  dooriEndWatch();
  if (!pairId || pending && !lease) return;
  if (remote.snap?.location) remote.snap.location = {...remote.snap.location,mine:false,points:[]};
  if (current === 'location') render();
  try {
    const response = await dooriOff(pairId,lease);
    if (remote.pair?.id === pairId && !dooriLease && response?.location) remote.snap.location = response.location;
  } catch { toast('휴대폰의 위치 전송을 멈췄어요. 연결이 끊겨도 마지막 위치는 2분 뒤 만료돼요.'); }
  if (current === 'location') render();
};
function dooriQueuePoint(position, generation) {
  if (generation !== dooriLocationEpoch || document.hidden || !dooriLease) return;
  if (!Number.isFinite(position.timestamp) || Date.now()-position.timestamp > 90000 || position.timestamp <= dooriLastPointTimestamp) return;
  dooriLastPointTimestamp = position.timestamp;
  dooriPendingPoint = {
    lat:position.coords.latitude,lng:position.coords.longitude,accuracy:position.coords.accuracy,sampled_at:Math.floor(position.timestamp)
  };
  void sendPoint();
}
sendPoint = async function() {
  if (dooriPointInFlight || !dooriPendingPoint || !dooriLease || document.hidden) return;
  const generation = dooriLocationEpoch, point = dooriPendingPoint;
  dooriPendingPoint = null;
  dooriPointInFlight = true;
  try {
    const result = await api('location',{pair_id:remote.pair.id,mode:'point',lease:dooriLease,...point});
    if (generation === dooriLocationEpoch && remote.snap && result.location) {
      remote.snap.location = result.location;
      if (current === 'location' && sheet.hidden) render();
    }
  } catch(e) {
    if (generation === dooriLocationEpoch) { await stopShare(); toast(e.message); }
  } finally {
    dooriPointInFlight = false;
    if (dooriPendingPoint) void sendPoint();
  }
};
startShare = async function() {
  const pairId = remote.pair?.id;
  if (!pairId) return account();
  if (!navigator.geolocation || !window.isSecureContext) return toast('위치 확인을 지원하는 브라우저에서 열어 주세요.');
  if (remote.watch !== null || dooriStartingLocation) return;
  if (!confirm('두 사람 모두 동의하면 이 화면을 사용하는 동안 연인에게 내 위치가 표시돼요. 위치 공유를 켤까요?')) return;
  const generation = ++dooriLocationEpoch;
  dooriStartingLocation = generation;
  try {
    const result = await api('location',{pair_id:pairId,mode:'on'});
    if (generation !== dooriLocationEpoch || document.hidden || remote.pair?.id !== pairId) {
      await dooriOff(pairId,result.lease);
      return;
    }
    dooriLease = result.lease;
    remote.snap.location = result.location;
    const fresh = p => dooriQueuePoint(p,generation);
    const failed = () => {
      if (generation === dooriLocationEpoch) { void stopShare(); toast('이 기기의 위치 권한과 신호를 확인해 주세요.'); }
    };
    const options = {enableHighAccuracy:true,maximumAge:0,timeout:15000};
    remote.watch = navigator.geolocation.watchPosition(fresh,failed,options);
    remote.timer = setInterval(() => {
      if (generation === dooriLocationEpoch && !document.hidden) navigator.geolocation.getCurrentPosition(fresh,failed,options);
    },30000);
    if (current === 'location') render();
  } catch(e) {
    if (generation === dooriLocationEpoch) { if (dooriLease) await stopShare(); toast(e.message); }
  } finally { if (dooriStartingLocation === generation) dooriStartingLocation = null; }
};
actions.startShare = startShare;
actions.stopShare = stopShare;

function dooriIsDraftOpen() {
  if (!sheet.hidden) return true;
  if (page.querySelector('form[data-comment] input:not([type=hidden])') &&
      Array.from(page.querySelectorAll('form[data-comment] input')).some(input => input.value)) return true;
  return !!page.querySelector('input:focus, textarea:focus, select:focus') ||
    [...page.querySelectorAll('input[type=search]')].some(input => input.value !== input.defaultValue);
}
poll = async function() {
  const session = dooriGetSession();
  if (!remote.enabled || !session || remote.busy || document.hidden || dooriPollPending || Date.now()<dooriBackoffUntil) return;
  dooriPollPending = true;
  const serial = dooriRevision;
  const available = () => dooriGetSession()?.instance === session.instance && serial === dooriRevision && !remote.busy && !document.hidden;
  try {
    let pairChanged = false;
    if (remote.snap) {
      const status = await api('status');
      if (!available() || status.version === remote.snap?.version) return;
      pairChanged = (remote.pair?.id || null) !== status.pair_id;
      if (!pairChanged && status.records_version && status.records_version === remote.snap.records_version && status.location) {
        remote.snap.location = status.location;
        remote.snap.version = status.version;
        if (!status.location.mine && dooriLease) dooriEndWatch();
        if (current === 'location' && sheet.hidden) render();
        return;
      }
      if (pairChanged) {
        dooriEndWatch();
        clearVoice();
        close();
        remote.pair = null;
        remote.snap = null;
        state = blank();
        render();
      } else if (dooriIsDraftOpen()) return;
    }
    const snapshot = await api('state');
    if (!available() || !pairChanged && remote.snap && dooriIsDraftOpen()) return;
    checkIncoming(snapshot); apply(snapshot); render();
    if (pairChanged) toast(snapshot.pair?'둘이 연결되었어요 ♡':'커플 연결이 해제되었어요.');
    if (snapshot.location && !snapshot.location.mine && dooriLease) dooriEndWatch();
    dooriPollFailures = 0; dooriBackoffUntil = 0;
  } catch(error) {
    if (error.status === 401 && !dooriGetSession()) return;
    dooriPollFailures++;
    dooriBackoffUntil = Date.now()+Math.min(60000,3000*2**Math.min(5,dooriPollFailures));
  } finally { dooriPollPending = false; }
};
function dooriHide() {
  const pairId = remote.pair?.id, lease = dooriLease;
  if (lease || dooriStartingLocation) {
    dooriEndWatch();
    if (remote.snap?.location) remote.snap.location = {...remote.snap.location,mine:false,points:[]};
    if (lease) void dooriOff(pairId,lease,true).catch(()=>{});
    if (current === 'location') render();
  }
}
window.addEventListener('storage',event => {
  if (event.key !== dooriSessionKey && event.key !== null) return;
  const id = dooriGetSession()?.instance || null;
  if (id === dooriActiveId) return;
  dooriActiveId = id;
  dooriAuthAttempt++;
  dooriBackoffUntil = 0; dooriPollFailures = 0;
  dooriEndWatch(); dooriClearDisplay();
  if (id) void poll();
});
document.addEventListener('visibilitychange',() => {
  if (document.hidden) dooriHide();
  else { dooriBackoffUntil = 0; void poll(); }
});
window.addEventListener('pagehide',dooriHide);
window.addEventListener('pageshow',() => {
  const active = dooriGetSession()?.instance || null;
  if (active !== dooriActiveId) { dooriActiveId = active; dooriEndWatch(); dooriClearDisplay(); }
  void poll();
});
// A restored login must resolve before sample forms can open under that identity.
document.addEventListener('click',event => {
  if (!remote.enabled || !dooriGetSession() || remote.user || event.target.closest('#dooriReconnect') ||
      !event.target.closest('[data-action],[data-page],#left,#right')) return;
  event.preventDefault(); event.stopImmediatePropagation();
  openSheet('로그인 확인 중','<div id="dooriReconnect"><p>저장된 계정과 연결하고 있어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p>'+
    '<button class="pink" id="dooriRetry">다시 연결</button><button class="secondary" data-action="logout">이 기기에서 로그아웃</button></div>');
  $('#dooriRetry').onclick=()=>{close();dooriBackoffUntil=0;void poll();};
},true);
if (remote.enabled) {
  dooriActiveId = dooriGetSession()?.instance || null;
  setInterval(poll,6500);
  void dooriHandleAuthReturn();
}
