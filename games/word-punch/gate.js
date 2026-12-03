// This public entry contains no game program or dictionary. The Edge function
// independently checks the current member before returning the private payload.
const ASSET_BASE = 'https://ojjuda.kr/games/word-punch/';
const errorFor = code => Object.assign(new Error(code), {code});
const memberId = session => session?.user?.id && !session.user.is_anonymous ? session.user.id : null;

export function validatePayload(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || typeof value.version !== 'string' || !/^1\.\d+\.\d+$/.test(value.version)
      || typeof value.revision !== 'string' || !/^\d{8}-[a-z0-9-]{1,80}$/.test(value.revision)) throw errorFor('unavailable');
  for (const [key, maximum] of [['html',200000],['css',300000],['program',2000000]]) {
    if (typeof value[key] !== 'string' || !value[key].trim() || value[key].length > maximum) throw errorFor('unavailable');
  }
  // The one executable is loaded through a revocable Blob, never body markup.
  if (/<\s*(?:script|base|iframe|object|embed)\b/i.test(value.html) || /<\s*\/\s*style\b/i.test(value.css)) throw errorFor('unavailable');
  return value;
}

function abortable(value, signal) {
  return new Promise((resolve, reject) => {
    const cancelled = () => finish(reject, errorFor(signal.reason === 'timeout' ? 'unavailable' : 'cancelled'));
    const finish = (callback, result) => { signal.removeEventListener('abort', cancelled); callback(result); };
    Promise.resolve(value).then(result => finish(resolve, result), error => finish(reject, error));
    if (signal.aborted) cancelled();
    else signal.addEventListener('abort', cancelled, {once:true});
  });
}

/** Dependencies allow the account-switch paths to be tested without a browser. */
export function createAccessController({getClient, mount, onState, isVisible = () => true, isOnline = () => true,
  setTimer = setTimeout, clearTimer = clearTimeout, timeoutMs = 15000, recheckMs = 55000}) {
  let revision = 0, disposed = false, active = null, clientPromise = null, subscribedClient = null;
  let subscription = null, authId, runtime = null, runtimeOwner = null, recheckTimer = null;
  const clearRecheck = () => { if (recheckTimer !== null) clearTimer(recheckTimer); recheckTimer = null; };
  function removeRuntime() {
    const previous = runtime; runtime = null; runtimeOwner = null;
    previous?.dispose();
  }
  function invalidate(state = 'checking') {
    revision++; clearRecheck();
    const previous = active; active = null; previous?.controller.abort('cancelled');
    removeRuntime(); onState(state);
  }
  function schedule(delay, background = false) {
    clearRecheck();
    if (disposed || !isVisible() || !isOnline()) return;
    recheckTimer = setTimer(() => { recheckTimer = null; void verify({background}); }, delay);
  }
  function bindClient(db) {
    if (subscribedClient === db) return;
    subscription?.unsubscribe(); subscribedClient = db; authId = undefined;
    subscription = db.auth.onAuthStateChange((event, session) => {
      if (disposed) return;
      const nextId = memberId(session), previousId = authId;
      authId = nextId;
      const expected = active?.userId || runtimeOwner;
      if (event === 'SIGNED_OUT' || (previousId !== undefined && previousId !== nextId) || (expected && expected !== nextId)) {
        invalidate(nextId ? 'checking' : 'login');
        // Auth callbacks stay synchronous. Starting outside the callback avoids
        // awaiting the SDK's own session lock from inside that lock.
        if (nextId) schedule(0);
      } else if (event === 'SIGNED_IN' && nextId && !active && !runtime) schedule(0);
    })?.data?.subscription || null;
  }
  function assertCurrent(request) {
    if (disposed || active !== request || request.revision !== revision || !isVisible()) throw errorFor('cancelled');
    if (!isOnline()) throw errorFor('unavailable');
    if (request.controller.signal.aborted) throw errorFor(request.controller.signal.reason === 'timeout' ? 'unavailable' : 'cancelled');
    if (request.userId && authId !== undefined && request.userId !== authId) throw errorFor('login');
  }
  async function current(request, work) {
    assertCurrent(request);
    const result = await abortable(work(), request.controller.signal);
    assertCurrent(request); return result;
  }
  async function confirmSession(db, request) {
    const result = await current(request, () => db.auth.getSession());
    if (result.error) throw errorFor('unavailable');
    const session = result.data?.session;
    if (!memberId(session) || memberId(session) !== request.userId || !session.access_token) throw errorFor('login');
    return session;
  }
  async function run(request) {
    try {
      const db = await current(request, () => {
        clientPromise ||= Promise.resolve().then(getClient).catch(error => {clientPromise = null; throw error;});
        return clientPromise;
      });
      bindClient(db);
      const initial = await current(request, () => db.auth.getSession());
      if (initial.error) throw errorFor('unavailable');
      const session = initial.data?.session;
      request.userId = memberId(session);
      if (!request.userId || !session.access_token) throw errorFor('login');
      assertCurrent(request);
      const identity = await current(request, () => db.auth.getUser(session.access_token));
      if (identity.error || !identity.data?.user?.id || identity.data.user.is_anonymous || identity.data.user.id !== request.userId) {
        throw errorFor(identity.error?.status >= 500 || identity.error?.name === 'AuthRetryableFetchError' ? 'unavailable' : 'login');
      }
      const access = await current(request, () => db.rpc('pajang_age_group')
        .setHeader('Authorization', 'Bearer ' + session.access_token).abortSignal(request.controller.signal));
      if (access.error) throw errorFor('unavailable');
      if (access.data !== 'adult') throw errorFor(access.data === 'teen' ? 'underage' : access.data === 'blocked' ? 'blocked' : 'unavailable');
      await confirmSession(db, request);
      if (runtime && runtimeOwner !== request.userId) removeRuntime();
      if (!runtime) {
        onState('loading');
        const response = await current(request, () => db.functions.invoke('word-punch-program', {
          method:'POST', body:{}, headers:{Authorization:'Bearer ' + session.access_token}, signal:request.controller.signal,
        }));
        if (response.error) throw errorFor('unavailable');
        const payload = validatePayload(response.data);
        const latest = await confirmSession(db, request);
        const verified = await current(request, () => db.auth.getUser(latest.access_token));
        if (verified.error || verified.data?.user?.id !== request.userId || verified.data.user.is_anonymous) throw errorFor('login');
        assertCurrent(request);
        runtimeOwner = request.userId;
        runtime = mount(payload, {userId:request.userId});
        // Store the handle before waiting, so sign-out can tear down a loading frame.
        await current(request, () => runtime.ready);
        await confirmSession(db, request);
      }
      assertCurrent(request); runtime.show(); onState('ready'); schedule(recheckMs, true);
      return true;
    } catch (error) {
      if (active === request && !disposed) {
        const code = ['login','underage','blocked'].includes(error?.code) ? error.code : 'unavailable';
        invalidate(code);
      }
      return false;
    } finally {
      clearTimer(request.deadline);
      if (active === request) active = null;
    }
  }
  function verify({background = false} = {}) {
    if (disposed || !isVisible()) return Promise.resolve(false);
    if (!isOnline()) {invalidate('unavailable'); return Promise.resolve(false);}
    if (active) return active.promise;
    clearRecheck();
    // A periodic check keeps the already-approved game visible. Any denial,
    // failed request or account event still removes it immediately.
    if (!background || !runtime) {runtime?.hide(); onState('checking');}
    const request = {revision:++revision, controller:new AbortController(), userId:null, deadline:null, promise:null};
    active = request;
    request.deadline = setTimer(() => request.controller.abort('timeout'), timeoutMs);
    request.promise = run(request); return request.promise;
  }
  function suspend() { if (!disposed) invalidate('checking'); }
  function offline() { if (!disposed) invalidate('unavailable'); }
  function destroy() {
    if (disposed) return;
    invalidate('checking'); disposed = true;
    subscription?.unsubscribe(); subscription = null; subscribedClient = null;
  }
  return Object.freeze({verify, suspend, offline, destroy});
}

function mountRuntime(payload) {
  const frame = document.createElement('iframe');
  frame.className = 'word-punch-runtime'; frame.title = '욕펀치 스트레스 해소'; frame.hidden = true;
  frame.referrerPolicy = 'same-origin'; frame.allow = 'clipboard-write';
  const nonce = crypto.randomUUID(), origin = location.origin;
  let disposed = false, settled = false, resolveReady, rejectReady;
  const ready = new Promise((resolve, reject) => {resolveReady = resolve; rejectReady = reject;});
  function finish(ok) {
    if (settled) return; settled = true;
    window.removeEventListener('message', receive);
    if (ok) resolveReady(); else rejectReady(errorFor('unavailable'));
  }
  function receive(event) {
    if (disposed || event.source !== frame.contentWindow || event.origin !== origin || event.data?.nonce !== nonce) return;
    if (event.data.type === 'ojjuda:word-punch-ready') finish(true);
    if (event.data.type === 'ojjuda:word-punch-error') finish(false);
  }
  const notify = (type) => 'window.parent.postMessage(' + JSON.stringify({type,nonce}) + ',' + JSON.stringify(origin) + ');';
  const program = '"use strict";try{\n' + payload.program + '\n;' + notify('ojjuda:word-punch-ready')
    + '}catch(error){' + notify('ojjuda:word-punch-error') + '}';
  const url = URL.createObjectURL(new Blob([program], {type:'application/javascript'}));
  const policy = "default-src 'none'; script-src blob:; style-src 'unsafe-inline'; img-src https://ojjuda.kr https://ziezbdjofcugznowiuda.supabase.co/storage/v1/object/public/word-punch-images/v10/ data: blob:; font-src https://ojjuda.kr; connect-src 'none'; base-uri https://ojjuda.kr; form-action 'none'; object-src 'none'";
  frame.srcdoc = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
    + '<meta http-equiv="Content-Security-Policy" content="' + policy + '"><base href="' + ASSET_BASE + '"><title>욕펀치 스트레스 해소</title>'
    + '<style>' + payload.css + '</style></head><body data-controls="collapsed">' + payload.html
    + '<script src="' + url + '"></script></body></html>';
  window.addEventListener('message', receive); document.body.append(frame);
  return {
    ready,
    show() { if (!disposed) frame.hidden = false; },
    hide() { frame.hidden = true; },
    dispose() {
      if (disposed) return; disposed = true;
      finish(false); frame.remove(); frame.removeAttribute('srcdoc'); URL.revokeObjectURL(url);
    },
  };
}

if (typeof document !== 'undefined' && document.getElementById('word-punch-gate')) {
  const gate = document.getElementById('word-punch-gate'), status = document.getElementById('word-punch-status');
  const login = document.getElementById('word-punch-login'), identity = document.getElementById('word-punch-identity');
  const retry = document.getElementById('word-punch-retry');
  const messages = {checking:'회원 정보를 확인하고 있어요.', loading:'욕펀치를 여는 중이에요.',
    login:'로그인한 뒤 이용할 수 있어요.', underage:'만 19세부터 이용할 수 있어요.',
    blocked:'회원 정보를 확인해 주세요.', unavailable:'확인하지 못했어요. 잠시 후 다시 시도해 주세요.'};
  const access = createAccessController({
    getClient:() => window.OjjudaGetClient(), mount:mountRuntime,
    isVisible:() => !document.hidden, isOnline:() => navigator.onLine !== false,
    onState(state) {
      gate.dataset.state = state; gate.hidden = state === 'ready';
      gate.setAttribute('aria-busy', String(state === 'checking' || state === 'loading'));
      status.textContent = messages[state] || '';
      login.hidden = state !== 'login'; identity.hidden = state !== 'blocked';
      retry.hidden = !['underage','blocked','unavailable'].includes(state);
    },
  });
  retry.addEventListener('click', () => {void access.verify();});
  document.addEventListener('visibilitychange', () => {if (document.hidden) access.suspend(); else void access.verify();});
  window.addEventListener('pagehide', event => {if (event.persisted) access.suspend(); else access.destroy();});
  window.addEventListener('pageshow', event => {if (event.persisted) {access.suspend(); void access.verify();}});
  window.addEventListener('offline', () => access.offline());
  window.addEventListener('online', () => {void access.verify();});
  void access.verify();
}
