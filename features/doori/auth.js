// Use the same login and refresh owner as Agit, Park and the Ojjuda portal.
// Old Doori sessions are migrated once; shared access/refresh tokens are never copied to a second store.
const dooriSharedAuthEnabled = typeof window.OjjudaGetClient === 'function';
let dooriAuthLoading = dooriSharedAuthEnabled;
let dooriAuthSwitching = false;
let dooriAuthError = null;
let dooriSharedClient = null, dooriSharedSession = null, dooriAuthWork = null;
let dooriSharedRefresh = null, dooriSharedReady = false, dooriSharedAction = 0, dooriAuthClick = 0, dooriSharedEvent = 0;
let dooriLatestAuthUser = null;
const dooriLegacyGetSession = dooriGetSession, dooriLegacyStore = dooriStore;
const dooriLegacyFresh = dooriFresh, dooriLegacyApi = api, dooriLegacyPoll = poll;
const dooriLegacyAcceptLogin = dooriAcceptLogin;
const dooriSharedIdentityKey = 'doori.ojjuda.identity.v1';

function dooriSharedIdentity(user) {
  if (dooriSharedSession?.user === user) return dooriSharedSession.instance;
  try {
    const saved = JSON.parse(sessionStorage.getItem(dooriSharedIdentityKey));
    if (saved?.user === user && typeof saved.instance === 'string') return saved.instance;
  } catch {}
  const legacy = dooriLegacyGetSession();
  return legacy?.user === user && legacy.instance || crypto.randomUUID();
}
function dooriUseSharedSession(session, initial = false, ownLogin = false) {
  dooriAuthSwitching = false;
  const previous = dooriSharedSession;
  const next = session?.user?.id && session.access_token && session.refresh_token
    ? {...dooriNewSession(session),instance:dooriSharedIdentity(session.user.id)} : null;
  dooriSharedSession = next;
  if (next) dooriLegacyStore(null);
  try {
    if (next) sessionStorage.setItem(dooriSharedIdentityKey,JSON.stringify({user:next.user,instance:next.instance}));
    else sessionStorage.removeItem(dooriSharedIdentityKey);
  } catch {}
  const changed = (previous?.instance || null) !== (next?.instance || null);
  if (initial) {
    dooriActiveId = next?.instance || null;
    dooriRestoreSpace();
  } else if (changed) {
    // Stop sharing under the previous identity before clearing its visible state.
    const pair = remote.pair?.id, lease = dooriLease;
    if (previous && pair && lease) void dooriRequest(dooriLocationRoute,
      {action:'location',payload:{pair_id:pair,mode:'off',lease}},previous.access,true).catch(()=>{});
    if (previous && next && previous.user !== next.user) {
      // Scoped native collectors are bound to this Auth session, including rooms
      // that are no longer open. Revoke the old session on an account switch.
      void dooriRequest('/auth/v1/logout?scope=local',{},previous.access,true).catch(()=>{});
    }
    if (!ownLogin) dooriAuthAttempt++;
    dooriAuthClick++;
    dooriOutgoing = null; dooriInvitePrompted = false;
    if (!next) dooriResetInvites();
    const busy = remote.busy;
    const wanted = ownLogin && typeof dooriMembersWanted !== 'undefined' && dooriMembersWanted;
    dooriClearDisplay();
    if (ownLogin) {
      remote.busy = busy;
      if (wanted) dooriMembersWanted = true;
    }
    dooriActiveId = next?.instance || null;
  }
  dooriBackoffUntil = 0; dooriPollFailures = 0;
  return next;
}
async function dooriAccountReady() {
  if (!dooriSharedAuthEnabled || dooriSharedReady) return;
  if (dooriAuthWork) return dooriAuthWork;
  dooriAuthLoading = true; dooriAuthError = null;
  dooriAuthWork = (async () => {
    const legacy = dooriLegacyGetSession();
    const client = await window.OjjudaGetClient();
    const {data,error} = await client.auth.getSession();
    if (error) throw error;
    let session = data?.session || null;
    if (!session && legacy?.access && legacy.refresh) {
      const migrated = await client.auth.setSession({access_token:legacy.access,refresh_token:legacy.refresh});
      if (migrated.error) {
        if (![400,401,403].includes(migrated.error.status)) throw migrated.error;
        dooriLegacyStore(null);
      } else session = migrated.data?.session || null;
    }
    dooriSharedClient = client;
    dooriUseSharedSession(session,true);
    dooriSharedReady = true;
    client.auth.onAuthStateChange((_event,next) => {
      const event = ++dooriSharedEvent;
      dooriLatestAuthUser = next?.user?.id || null;
      if ((next?.user?.id || null) !== (dooriSharedSession?.user || null)) {
        // Invalidate old requests immediately, before their promise callbacks can paint.
        // The listener must not await the SDK while its auth lock is held.
        dooriAuthSwitching = true;
        dooriRevision++; dooriSelectionGeneration++; dooriAuthClick++;
      }
      // Supabase owns its auth lock while calling listeners. Start RPC work afterwards.
      setTimeout(() => {
        if (!dooriSharedReady || event !== dooriSharedEvent) return;
        const previous = dooriSharedSession?.instance || null;
        dooriUseSharedSession(next);
        if (previous !== (dooriSharedSession?.instance || null)) {
          render();
          if (dooriSharedSession) void poll();
        }
      },0);
    });
  })().catch(error => {
    dooriAuthError = error;
    throw error;
  }).finally(() => { dooriAuthLoading = false; dooriAuthWork = null; });
  return dooriAuthWork;
}
dooriGetSession = function() {
  return dooriSharedAuthEnabled ? dooriAuthSwitching ? null : dooriSharedSession : dooriLegacyGetSession();
};
dooriFresh = async function(forceToken) {
  if (!dooriSharedAuthEnabled) return dooriLegacyFresh(forceToken);
  await dooriAccountReady();
  const session = dooriGetSession();
  if (!session) throw dooriFailure('로그인해 주세요.',401);
  if (session.expires > Date.now()/1000+45 && forceToken !== session.access) return session;
  if (dooriSharedRefresh) return dooriSharedRefresh;
  dooriSharedRefresh = (async () => {
    const {data,error} = await dooriSharedClient.auth.refreshSession();
    if (error) throw dooriFailure(dooriMessage(error,error.status),error.status);
    if (dooriGetSession()?.instance !== session.instance) throw dooriFailure('로그인 상태가 바뀌었어요.',401);
    return dooriUseSharedSession(data?.session);
  })();
  try { return await dooriSharedRefresh; } finally { dooriSharedRefresh = null; }
};
dooriAcceptLogin = async function(data) {
  if (!dooriSharedAuthEnabled) return dooriLegacyAcceptLogin(data);
  await dooriAccountReady();
  const result = await dooriSharedClient.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});
  if (result.error) throw dooriFailure(dooriMessage(result.error,result.error.status),result.error.status);
  dooriUseSharedSession(result.data?.session,false,true);
};
api = async function(path,data={}) {
  if (!dooriSharedAuthEnabled) return dooriLegacyApi(path,data);
  await dooriAccountReady();
  if (path === 'login') {
    ++dooriAuthAttempt;
    const attempt = ++dooriSharedAction, event = dooriSharedEvent;
    const result = await dooriSharedClient.auth.signInWithPassword({email:data.email.trim(),password:data.password});
    if (attempt !== dooriSharedAction || dooriSharedEvent !== event && dooriLatestAuthUser !== result.data?.session?.user?.id)
      throw dooriFailure('로그인 요청이 변경됐어요.');
    if (result.error) throw dooriFailure(dooriMessage(result.error,result.error.status),result.error.status);
    dooriUseSharedSession(result.data?.session,false,true);
    return dooriRPC('state',{},dooriContext());
  }
  if (path === 'logout') {
    ++dooriSharedAction;
    const session = dooriSharedSession, pair = remote.pair?.id, lease = dooriLease;
    dooriEndWatch();
    if (session && pair && lease) {
      try { await dooriRequest(dooriLocationRoute,{action:'location',payload:{pair_id:pair,mode:'off',lease}},session.access); }
      catch { /* Local tracking is already stopped; a disconnected lease expires server-side. */ }
    }
    const {error} = await dooriSharedClient.auth.signOut({scope:'local'});
    if (error) { remote.busy = false; throw dooriFailure(dooriMessage(error,error.status),error.status); }
    dooriUseSharedSession(null);
    dooriLegacyStore(null);
    return {};
  }
  return dooriLegacyApi(path,data);
};
async function dooriInvalidateSharedSession() {
  if (!dooriSharedAuthEnabled || !dooriSharedClient) return false;
  ++dooriSharedAction;
  const instance = dooriSharedSession?.instance;
  try { await dooriSharedClient.auth.signOut({scope:'local'}); }
  finally {
    if (dooriSharedSession?.instance === instance) dooriUseSharedSession(null);
    dooriLegacyStore(null);
  }
  return true;
}
let dooriSharedPoll = null, dooriSharedPollAgain = false;
poll = function() {
  if (!dooriSharedAuthEnabled) return dooriLegacyPoll();
  if (dooriSharedPoll) {
    if (dooriSharedPoll.identity !== dooriSharedSession?.instance) dooriSharedPollAgain = true;
    return dooriSharedPoll.promise;
  }
  const work = {identity:dooriSharedSession?.instance,promise:null};
  dooriSharedPoll = work;
  work.promise = (async () => {
    const restoring = !dooriSharedReady;
    await dooriAccountReady();
    work.identity = dooriSharedSession?.instance;
    if (!dooriSharedSession) {
      if (restoring && !remote.user) render();
      return;
    }
    await dooriLegacyPoll();
  })().catch(() => { if (!remote.user) render(); })
    .finally(() => {
      dooriSharedPoll = null;
      if (dooriSharedPollAgain) { dooriSharedPollAgain = false; if (dooriSharedSession) void poll(); }
    });
  return work.promise;
};
function dooriResumeAfterAuth(event) {
  if (!dooriSharedAuthEnabled || remote.user || !dooriAuthLoading && !dooriGetSession() && !dooriAuthError ||
      event.target.closest('#dooriReconnect')) return false;
  const control = event.target.closest('button[data-action],button[data-page],#left,#right');
  if (!control) return false;
  event.preventDefault(); event.stopImmediatePropagation();
  const ticket = ++dooriAuthClick, action = control.dataset.action, id = control.dataset.id;
  const targetPage = control.dataset.page, buttonId = control.id;
  control.setAttribute('aria-busy','true');
  toast('오쭈다 로그인으로 연결하고 있어요.');
  dooriBackoffUntil = 0;
  void poll().then(() => {
    if (ticket !== dooriAuthClick) return;
    control.removeAttribute('aria-busy');
    if (remote.user && dooriGetSession()?.user === remote.user.id) {
      if (targetPage) setPage(targetPage);
      else if (action) actions[action]?.(id);
      else document.getElementById(buttonId)?.click();
      return;
    }
    if (!dooriAuthError && !dooriGetSession()) return account();
    openSheet('연결 확인','<div id="dooriReconnect"><p>계정에 연결하지 못했어요. 다시 연결해 주세요.</p>'+
      '<button class="pink" id="dooriRetry">다시 연결</button></div>');
    $('#dooriRetry').onclick=()=>{close();dooriBackoffUntil=0;void poll();};
  });
  return true;
}
