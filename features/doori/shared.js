// Legacy account transport. auth.js bridges the shared Ojjuda session; offline notes stay separate.
const dooriService = 'https://ziezbdjofcugznowiuda.supabase.co'.replace(/\/$/, '');
const dooriPublicKey = 'sb_publishable_iUpPUBr2HlJr9LhDRVtB0Q_toJUMazo';
const dooriSessionKey = 'doori.account.v1';
const dooriVerifierKey = 'doori.signup.pkce.v1';
const dooriSelectionKey = 'doori.space.selection.v1';
const dooriSpacesRoute = '/rest/v1/rpc/doori_spaces';
const dooriLocationRoute = '/rest/v1/rpc/doori_location';
const dooriLocationInterval = 10 * 60 * 1000;
const dooriLocationRetryInterval = 60000;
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
let dooriSelectedSpace = null;
let dooriSelectionGeneration = 0;
let dooriSelectionWork = null;
remote.spaces = [];

function dooriContext() {
  const session = dooriGetSession();
  return {generation:dooriSelectionGeneration, pairId:dooriSelectedSpace,
    userId:session?.user || null, instance:session?.instance || null};
}
function dooriSameContext(context) {
  const now = dooriContext();
  return !!context && context.generation === now.generation && context.pairId === now.pairId &&
    context.userId === now.userId && context.instance === now.instance;
}
function dooriRememberSpace() {
  const session = dooriGetSession();
  try {
    if (session && dooriSelectedSpace) sessionStorage.setItem(dooriSelectionKey,
      JSON.stringify({user:session.user,instance:session.instance,id:dooriSelectedSpace}));
    else sessionStorage.removeItem(dooriSelectionKey);
  } catch {}
}
function dooriRestoreSpace() {
  const session = dooriGetSession();
  try {
    const saved = JSON.parse(sessionStorage.getItem(dooriSelectionKey));
    dooriSelectedSpace = session && saved?.user === session.user && saved?.instance === session.instance && typeof saved.id === 'string' ? saved.id : null;
  } catch { dooriSelectedSpace = null; }
}
function dooriCommentDraft() {
  return Array.from(page.querySelectorAll('form[data-comment] input:not([type=hidden])')).some(input => input.value.trim());
}
async function selectSpace(id, options = {}) {
  id = typeof id === 'string' && id ? id : null;
  const session = dooriGetSession();
  if (!session || !remote.user) return false;
  if (remote.busy && !options.snapshot) { toast('현재 요청을 마친 뒤 공간을 바꿔 주세요.'); return false; }
  if (!options.confirmed && (!canDismissSheet() || dooriCommentDraft() && !confirm('아직 보내지 않은 댓글이 있어요. 이동할까요?'))) return false;
  if (id === dooriSelectedSpace && remote.snap && !options.snapshot) { close(); return true; }
  const oldPair = remote.pair?.id, oldLease = dooriLease;
  dooriEndWatch(); clearVoice(); close();
  if (oldPair && oldLease) void dooriOff(oldPair,oldLease,true).catch(()=>{});
  const operation = {};
  dooriSelectionWork = operation;
  dooriSelectionGeneration++; dooriRevision++;
  dooriSelectedSpace = id; dooriRememberSpace();
  if (typeof dooriResetSpaceView === 'function') dooriResetSpaceView();
  remote.pair = null; remote.snap = null;
  state = blank(); remote.busy = true;
  const context = dooriContext();
  render();
  try {
    const snapshot = options.snapshot || await api('state');
    if (dooriSelectionWork !== operation || !dooriSameContext(context)) return false;
    if (snapshot.user?.id !== session.user || snapshot.pair && snapshot.pair.id !== id) throw dooriFailure('공간 정보를 다시 확인해 주세요.');
    if (!snapshot.pair && id) {
      dooriSelectedSpace = null; dooriSelectionGeneration++; dooriRememberSpace();
      toast('더 이상 함께 쓰는 공간이 아니에요. 공간 목록을 열었어요.');
    }
    dooriObserveInvites(snapshot);
    apply(snapshot); render();
    return true;
  } catch (error) {
    if (dooriSelectionWork === operation && dooriSameContext(context)) {
      dooriSelectedSpace = null; dooriSelectionGeneration++; dooriRememberSpace();
      remote.pair = null; remote.snap = null; state = blank(); render();
      toast(error.message);
    }
    return false;
  } finally {
    if (dooriSelectionWork === operation && dooriGetSession()?.instance === session.instance) {
      dooriSelectionWork = null; remote.busy = false;
    }
  }
}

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
  dooriSelectionGeneration++;
  dooriSelectionWork = null;
  dooriSelectedSpace = null;
  dooriRememberSpace();
  dooriEndWatch();
  clearVoice();
  Object.assign(remote, {user:null, pair:null, snap:null, spaces:[], busy:false});
  if (typeof dooriResetMembers === 'function') dooriResetMembers();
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
  const detail = [data?.error,data?.message,data?.msg,data?.error_description]
    .find(value => typeof value === 'string' && /[가-힣]/.test(value));
  if (detail) return detail.slice(0,220);
  if (status === 401) return '다시 로그인해 주세요.';
  if (status === 409) return '상대가 먼저 수정했어요. 최신 내용을 확인하고 다시 저장해 주세요.';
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
async function dooriRPC(action,payload = {},context = null,route = dooriSpacesRoute) {
  const initial = dooriGetSession();
  const session = await dooriFresh();
  const changed = () => dooriGetSession()?.instance !== initial?.instance || context && !dooriSameContext(context);
  async function send(s) {
    if (changed()) throw dooriFailure('계정이나 선택한 공간이 바뀌었어요. 현재 공간을 확인해 주세요.');
    const result = await dooriRequest(route,{action,payload},s.access);
    if (changed()) {
      // A late consent response must still revoke its exact old lease.
      if (action === 'location' && payload.mode === 'on' && result?.lease) {
        void dooriRequest(route,{action:'location',payload:{pair_id:payload.pair_id,mode:'off',lease:result.lease}},s.access,true).catch(()=>{});
      }
      throw dooriFailure('계정이나 선택한 공간이 바뀌었어요. 현재 공간을 확인해 주세요.');
    }
    return result;
  }
  try { return await send(session); }
  catch (error) {
    if (changed()) throw error;
    if (error.status === 403 && error.authCode === '42501' && /로그인/.test(error.message)) {
      if (typeof dooriInvalidateSharedSession === 'function') await dooriInvalidateSharedSession();
      dooriStore(null); dooriActiveId = null; dooriClearDisplay();
      throw dooriFailure('다시 로그인해 주세요.',401);
    }
    if (error.status !== 401) throw error;
    return send(await dooriFresh(session.access));
  }
}
function dooriAcceptLogin(data) {
  const session = dooriNewSession(data);
  dooriRevision++;
  dooriSelectionGeneration++;
  dooriSelectedSpace = null;
  dooriSelectionWork = null;
  dooriBackoffUntil = 0;
  dooriPollFailures = 0;
  dooriStore(session);
  dooriActiveId = session.instance;
  dooriRememberSpace();
}
let dooriAuthAttempt = 0;
api = async function(path, data = {}) {
  if (!remote.enabled) throw dooriFailure('이 파일은 기기 체험용이에요. 오쭈다 같이 웹사이트에서 로그인해 주세요.');
  if (path === 'login') {
    const attempt = ++dooriAuthAttempt;
    const result = await dooriRequest('/auth/v1/token?grant_type=password',{
      email:data.email.trim(),password:data.password
    });
    if (attempt !== dooriAuthAttempt) throw dooriFailure('로그인 요청이 변경됐어요.');
    await dooriAcceptLogin(result);
    return dooriRPC('state',{},dooriContext());
  }
  if (path === 'logout') {
    const session = dooriGetSession();
    const pairId = remote.pair?.id;
    if (session && pairId && dooriLease) {
      dooriRequest(dooriLocationRoute,{action:'location',payload:{pair_id:pairId,mode:'off',lease:dooriLease}},session.access,true).catch(()=>{});
    }
    dooriAuthAttempt++;
    dooriResetInvites();
    dooriStore(null);
    dooriActiveId = null;
    dooriClearDisplay();
    if (session) {
      try { await dooriRequest('/auth/v1/logout?scope=local',{},session.access); }
      catch { toast('이 기기에서 로그아웃했어요.'); }
    }
    return {};
  }
  if (!['state','status','profile','invite','join','unpair','sync','heart','location','relation'].includes(path)) {
    throw dooriFailure('지원하지 않는 요청이에요.');
  }
  const context = dooriContext();
  const scoped = !['invite','join'].includes(path);
  if (scoped) {
    if (Object.prototype.hasOwnProperty.call(data,'pair_id') && (data.pair_id || null) !== context.pairId) {
      throw dooriFailure('선택한 공간이 바뀌었어요. 현재 공간에서 다시 시도해 주세요.');
    }
    data = {...data,pair_id:context.pairId};
  }
  if (['unpair','sync','heart','location','relation'].includes(path) && (!context.pairId || remote.pair?.id !== context.pairId)) {
    throw dooriFailure('함께 쓸 공간을 먼저 열어 주세요.');
  }
  if (remote.pair?.archived_at && ['unpair','sync','heart','location','relation'].includes(path)) {
    throw dooriFailure('보관된 공간에서는 기록을 읽기만 할 수 있어요.');
  }
  if (path !== 'state' && path !== 'status') dooriRevision++;
  return dooriRPC(path,data,path === 'invite' ? null : context,path === 'location' ? dooriLocationRoute : dooriSpacesRoute);
};
const dooriOldAccount = account;
account = function() {
  if (!remote.enabled) return dooriOldAccount();
  dooriPendingInvite();
  if (dooriInviteProblem) return dooriShowInviteProblem();
  if (remote.user) {
    if (dooriPendingInvite()) return dooriConnectAccount();
    return showSpaces();
  }
  openSheet(dooriPendingInvite() ? '로그인하고 초대 연결하기' : '함께 쓸 공간 시작하기',
    dooriInviteLoginNote() + '<form id="accountForm"><label for="dooriEmail">오쭈다 계정 이메일</label><input id="dooriEmail" name="email" type="email" autocomplete="username" maxlength="254" required>'+
    '<label for="dooriPassword">비밀번호</label><input id="dooriPassword" name="password" type="password" autocomplete="current-password" maxlength="128" required>'+
    '<button class="pink" type="submit">로그인하고 계속</button></form>'+
    '<p><a class="secondary" href="https://ojjuda.kr/?auth=signup" target="_blank" rel="noopener noreferrer">오쭈다 회원가입</a> '+
    '<a class="secondary" href="https://ojjuda.kr/?auth=forgot" target="_blank" rel="noopener noreferrer">비밀번호 찾기</a></p>'+
    '<p class="privacy">오쭈다 계정이 있으면 그대로 로그인하세요. 회원가입은 새 탭에서 진행한 뒤 여기로 돌아오면 돼요.</p>');
  dooriLoginForm();
};
function dooriLoginForm() {
  const form = $('#accountForm');
  form.onsubmit = async e => {
    e.preventDefault();
    if (remote.busy) return;
    remote.busy = true;
    const attempt = dooriAuthAttempt + 1;
    let ownsBusy = true;
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(form));
      const result = await api('login',data);
      dooriObserveInvites(result);
      apply(result);
      close();
      render();
      ownsBusy = false; remote.busy = false;
      account();
    } catch (error) { toast(error.message); }
    finally { if (ownsBusy && attempt === dooriAuthAttempt) remote.busy = false; if (submit.isConnected) submit.disabled = false; }
  };
}
actions.account = account;
actions.logout = async () => {
  if (remote.busy) return;
  remote.busy = true;
  await api('logout');
};
actions.unpair = async () => {
  if (remote.busy || !remote.pair || remote.pair.archived_at) return;
  if (!Object.hasOwn(remote.pair,'archived_at')) return toast('기록 보관 기능이 준비된 뒤 연결을 해제할 수 있어요.');
  if (!confirm('이 공간의 연결을 해제할까요? 기존 기록은 보관되고 새 공유와 위치 공유는 멈춰요.')) return;
  remote.busy = true;
  let context = dooriContext();
  try {
    if (remote.watch !== null || dooriStartingLocation || remote.snap?.location?.mine) await stopShare();
    if (!dooriSameContext(context)) return;
    const snapshot = await api('unpair');
    if (!dooriSameContext(context)) return;
    if (await selectSpace(null,{snapshot,confirmed:true})) {
      context = dooriContext(); setPage('home'); toast('연결을 해제했어요. 보관된 공간에서 기존 기록을 다시 볼 수 있어요.');
    }
  } catch (e) { if (dooriSameContext(context)) toast(e.message); }
  finally { if (dooriSameContext(context)) remote.busy = false; }
};
// Finish outstanding email links issued by earlier versions. New accounts use the Ojjuda portal.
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
    await dooriAcceptLogin(result);
    try { localStorage.removeItem(dooriVerifierKey); } catch {}
    apply(await api('state')); render(); account();
  } catch { toast('이메일 인증 후 가입한 이메일로 로그인해 주세요.'); }
}
let dooriLease = null;
let dooriPointInFlight = false;
let dooriPendingPoint = null;
let dooriLastPointTimestamp = 0;
let dooriLocationFixPending = false;
let dooriNextLocationAt = 0;
let dooriNextFirstFixAt = 0;
let dooriLocationFailures = 0;
function dooriEndWatch() {
  // A status request started before a stop/hide must not restore old locations.
  dooriRevision++;
  dooriLocationEpoch++;
  dooriStartingLocation = null;
  dooriLease = null;
  dooriPendingPoint = null;
  dooriLastPointTimestamp = 0;
  dooriLocationFixPending = false;
  dooriNextLocationAt = 0;
  dooriNextFirstFixAt = 0;
  dooriLocationFailures = 0;
  clearLoc();
  if (typeof dooriClearLocationView === 'function') dooriClearLocationView();
}
function dooriOff(pairId, lease, unload = false) {
  const session = dooriGetSession();
  if (!session || !pairId) return Promise.resolve(null);
  const payload = {pair_id:pairId,mode:'off'};
  if (lease) payload.lease = lease;
  return unload ? dooriRequest(dooriLocationRoute,{action:'location',payload},session.access,true) : dooriRPC('location',payload,null,dooriLocationRoute);
}
stopShare = async function() {
  const pairId = remote.pair?.id, lease = dooriLease, context = dooriContext();
  const pending = dooriStartingLocation;
  dooriEndWatch();
  if (!pairId || pending && !lease) return;
  if (remote.snap?.location) remote.snap.location = {...remote.snap.location,mine:false,history_mine:false,shared_until:null,points:[]};
  if (current === 'location') render();
  try {
    const response = await dooriOff(pairId,lease);
    if (dooriSameContext(context) && remote.snap && !dooriLease && response?.location) remote.snap.location = response.location;
  } catch { if (dooriSameContext(context)) toast('위치 전송을 멈췄어요. 인터넷 연결이 끊겨도 마지막 공유는 최대 15분 뒤 만료돼요.'); }
  if (dooriSameContext(context) && current === 'location') render();
};
function dooriQueuePoint(position, generation) {
  if (generation !== dooriLocationEpoch || document.hidden || !dooriLease) return false;
  if (!Number.isFinite(position.timestamp) || Date.now()-position.timestamp > 90000 || position.timestamp > Date.now()+5000 || position.timestamp <= dooriLastPointTimestamp) return false;
  if (!position.coords || !Number.isFinite(position.coords.latitude) || !Number.isFinite(position.coords.longitude) ||
      !Number.isFinite(position.coords.accuracy) || position.coords.latitude < -90 || position.coords.latitude > 90 ||
      position.coords.longitude < -180 || position.coords.longitude > 180 || position.coords.accuracy < 0 || position.coords.accuracy > 150) return false;
  dooriLastPointTimestamp = position.timestamp;
  dooriPendingPoint = {
    lat:position.coords.latitude,lng:position.coords.longitude,accuracy:position.coords.accuracy,sampled_at:Math.floor(position.timestamp)
  };
  void sendPoint();
  return true;
}
function dooriRetryLocation() {
  if (++dooriLocationFailures > 3) {
    void stopShare();
    toast('위치를 공유하지 못했어요. 정확한 위치 권한과 인터넷 연결을 확인한 뒤 다시 켜 주세요.');
    return;
  }
  dooriNextFirstFixAt = dooriNextLocationAt = Date.now() + dooriLocationRetryInterval;
}
sendPoint = async function() {
  if (dooriPointInFlight || !dooriPendingPoint || !dooriLease || document.hidden) return;
  const generation = dooriLocationEpoch, point = dooriPendingPoint;
  dooriPendingPoint = null;
  dooriPointInFlight = true;
  try {
    const result = await api('location',{pair_id:remote.pair.id,mode:'point',lease:dooriLease,...point});
    if (generation === dooriLocationEpoch && remote.snap && result.location) {
      dooriRevision++;
      dooriLocationFailures = 0;
      remote.snap.location = result.location;
      if (current === 'location' && sheet.hidden) render();
    }
  } catch(e) {
    if (generation !== dooriLocationEpoch) return;
    if (e.status === 0 || e.status >= 500) dooriRetryLocation();
    else { await stopShare(); toast(e.message); }
  } finally {
    dooriPointInFlight = false;
    if (dooriPendingPoint) void sendPoint();
  }
};
function dooriCollectLocation(generation = dooriLocationEpoch) {
  if (generation !== dooriLocationEpoch || document.hidden || !dooriLease || dooriLocationFixPending || dooriPointInFlight) return;
  const location = remote.snap?.location, now = Date.now();
  if (!location?.mine) return;
  const shared = location.theirs && location.shared_until > now / 1000;
  // The server discards fixes taken before the second person's consent.
  const missingFirstFix = shared && !location.points?.some(point => point.user_id === remote.user?.id);
  if (now < dooriNextLocationAt && !(missingFirstFix && now >= dooriNextFirstFixAt)) return;
  dooriLocationFixPending = true;
  dooriNextLocationAt = now + dooriLocationInterval;
  dooriNextFirstFixAt = shared ? now + dooriLocationRetryInterval : 0;
  const finish = () => { if (generation === dooriLocationEpoch) dooriLocationFixPending = false; };
  navigator.geolocation.getCurrentPosition(position => {
    finish();
    if (generation === dooriLocationEpoch && !dooriQueuePoint(position,generation)) dooriRetryLocation();
  }, error => {
    finish();
    if (generation !== dooriLocationEpoch) return;
    if (error?.code === 1) {
      void stopShare();
      toast('위치 권한을 허용해야 공유할 수 있어요.');
    } else dooriRetryLocation();
  }, {enableHighAccuracy:true,maximumAge:0,timeout:30000});
}
startShare = async function() {
  const pairId = remote.pair?.id;
  if (!pairId) return account();
  if (!navigator.geolocation || !window.isSecureContext) return toast('위치 확인을 지원하는 브라우저에서 열어 주세요.');
  if (dooriLease || remote.watch !== null || dooriStartingLocation) return;
  if (!confirm('이 공간의 상대에게 내 위치와 오늘 동선을 공유할까요?\n\n두 사람 모두 켜면 10분마다 새 위치를 확인해요. 오늘 동선은 한국 시간 자정에 지워지며, 언제든 공유를 끄거나 내 동선을 지울 수 있어요.\n\n현재 웹에서는 화면을 닫거나 다른 앱으로 이동하면 공유가 멈춰요.')) return;
  const generation = ++dooriLocationEpoch;
  dooriStartingLocation = generation;
  try {
    const result = await api('location',{pair_id:pairId,mode:'on',share_today:true});
    if (generation !== dooriLocationEpoch || document.hidden || remote.pair?.id !== pairId) {
      await dooriOff(pairId,result.lease,true);
      return;
    }
    dooriRevision++;
    dooriLease = result.lease;
    remote.snap.location = result.location;
    dooriNextLocationAt = 0;
    dooriCollectLocation(generation);
    remote.timer = setInterval(() => dooriCollectLocation(generation),10000);
    if (current === 'location') render();
  } catch(e) {
    if (generation === dooriLocationEpoch) { if (dooriLease) await stopShare(); toast(e.message); }
  } finally {
    if (dooriStartingLocation === generation) {
      dooriStartingLocation = null;
      if (current === 'location') render();
    }
  }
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
  const serial = dooriRevision, context = dooriContext();
  const available = () => dooriSameContext(context) && serial === dooriRevision && !remote.busy && !document.hidden;
  try {
    if (remote.snap) {
      const status = await api('status');
      if (!available()) return;
      dooriObserveInvites(status);
      const listChanged = JSON.stringify(remote.spaces) !== JSON.stringify(status.spaces || []);
      remote.spaces = status.spaces || [];
      remote.snap.spaces = remote.spaces;
      if (dooriSelectedSpace && status.pair_id === null) {
        dooriEndWatch(); clearVoice(); close();
        dooriSelectedSpace = null; dooriSelectionGeneration++; dooriRevision++; dooriRememberSpace();
        apply({...status,pair:null,records:[],hearts:[]}); render();
        toast('이 공간의 연결이 해제됐어요. 다른 공간은 그대로예요.');
        dooriResumeInvite();
        return;
      }
      if (status.pair?.archived_at && !remote.pair?.archived_at) {
        dooriEndWatch(); clearVoice(); close();
        remote.pair = status.pair;
        remote.snap = {...remote.snap,pair:status.pair,location:status.location};
        state = blank(); remote.snap.records_version = null;
        render();
        toast('이 공간은 보관됐어요. 기존 기록은 계속 볼 수 있어요.');
      }
      if ((status.pair_id || null) !== dooriSelectedSpace) throw dooriFailure('공간 정보를 확인할 수 없어요.');
      if (status.version === remote.snap?.version) { dooriResumeInvite(); return; }
      if (status.records_version && status.records_version === remote.snap.records_version && status.location) {
        remote.snap.location = status.location;
        remote.snap.version = status.version;
        if (!status.location.mine && dooriLease) dooriEndWatch();
        if (!dooriIsDraftOpen() && (listChanged || current === 'location')) render();
        dooriResumeInvite();
        return;
      }
      if (dooriIsDraftOpen()) return;
    }
    const snapshot = await api('state');
    if (!available() || remote.snap && dooriIsDraftOpen()) return;
    if (snapshot.user?.id !== session.user || snapshot.pair && snapshot.pair.id !== dooriSelectedSpace) throw dooriFailure('공간 정보를 확인할 수 없어요.');
    if (!snapshot.pair && dooriSelectedSpace) {
      dooriSelectedSpace = null; dooriSelectionGeneration++; dooriRememberSpace();
      dooriEndWatch(); clearVoice(); close();
    }
    dooriObserveInvites(snapshot);
    if (!snapshot.pair?.archived_at) checkIncoming(snapshot);
    apply(snapshot); render();
    if (dooriPendingInvite() && $('#accountForm')) { close(); dooriInvitePrompted = false; }
    dooriResumeInvite();
    if (snapshot.location && !snapshot.location.mine && dooriLease) dooriEndWatch();
    dooriPollFailures = 0; dooriBackoffUntil = 0;
  } catch(error) {
    if (!dooriSameContext(context)) return;
    if (error.status === 401 && !dooriGetSession()) { dooriResumeInvite(); return; }
    dooriPollFailures++;
    dooriBackoffUntil = Date.now()+Math.min(60000,3000*2**Math.min(5,dooriPollFailures));
    if (!remote.user && current === 'home') render();
  } finally { dooriPollPending = false; }
};
function dooriHide() {
  const pairId = remote.pair?.id, lease = dooriLease;
  if (typeof dooriClearLocationView === 'function') dooriClearLocationView();
  if (lease || dooriStartingLocation) {
    dooriEndWatch();
    if (remote.snap?.location) remote.snap.location = {...remote.snap.location,mine:false,history_mine:false,shared_until:null,points:[]};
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
  dooriOutgoing = null;
  dooriInvitePrompted = false;
  if (!id) dooriResetInvites();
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
  if (typeof dooriResumeAfterAuth === 'function' && dooriResumeAfterAuth(event)) return;
  if (!remote.enabled || !dooriGetSession() || remote.user || event.target.closest('#dooriReconnect') ||
      !event.target.closest('button[data-action],button[data-page],#left,#right')) return;
  event.preventDefault(); event.stopImmediatePropagation();
  openSheet('로그인 확인 중','<div id="dooriReconnect"><p>저장된 계정과 연결하고 있어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p>'+
    '<button class="pink" id="dooriRetry">다시 연결</button><button class="secondary" data-action="logout">이 기기에서 로그아웃</button></div>');
  $('#dooriRetry').onclick=()=>{close();dooriBackoffUntil=0;void poll();};
},true);
if (remote.enabled) {
  dooriActiveId = dooriGetSession()?.instance || null;
  dooriRestoreSpace();
  setInterval(poll,6500);
  void dooriHandleAuthReturn();
}
