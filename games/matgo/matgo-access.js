/* Matgo uses the immutable member birth date and adult eligibility from the server.
 * This is a registered-birth-date restriction, not identity-provider verification.
 */
(function (root) {
  'use strict';
  try {
    if (root.parent !== root && root.parent.location.origin === root.location.origin && root.parent.OjjudaMatgoAccess) {
      root.OjjudaMatgoAccess = root.parent.OjjudaMatgoAccess;
      return;
    }
  } catch (_) {}
  // Hide restricted games before eligibility resolves, including newly rendered buttons.
  if(root.document?.head&&!root.document.getElementById('ojjuda-adult-visibility')){
    const style=root.document.createElement('style');style.id='ojjuda-adult-visibility';
    style.textContent='html:not([data-ojjuda-adult="true"]) [data-arcade-adult],html:not([data-ojjuda-adult="true"]) [data-act="game-open"][data-v="photo_ttang"]{display:none!important}';
    root.document.head.append(style);
  }
  let client = null, subscription = null, pending = null, revision = 0;
  let memberAge = null, memberId = null, authUserId = null, checkedAt = 0;
  const listeners = new Set();
  const eligibilityNotice = '한국 시간으로 만 19세가 되는 해의 1월 1일부터 이용할 수 있어요.';
  const messages = {
    login: '막고는 로그인한 성인 회원만 이용할 수 있어요.',
    identity: '내 정보에서 생년월일을 등록한 뒤 다시 입장해 주세요.',
    underage: eligibilityNotice,
    unavailable: '나이를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.'
  };
  function reject(code) {
    const error = new Error(messages[code] || messages.unavailable);
    error.code = code;
    return error;
  }
  function invalidate(code = 'login') {
    revision++;
    memberId = null;
    memberAge = null;
    checkedAt = 0;
    root.document?.documentElement?.removeAttribute('data-ojjuda-adult');
    root.document?.querySelectorAll('[data-arcade-adult],[data-act="matgo-open"],.board-comics').forEach(button => button.remove());
    for (const listener of listeners) { try { listener(reject(code)); } catch (_) {} }
  }
  function configure(value) {
    if (client === value) return;
    if (subscription) subscription.unsubscribe();
    invalidate();
    authUserId = null;
    client = value;
    subscription = client?.auth?.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') { authUserId = null; invalidate(); return; }
      const nextUserId = session?.user?.id;
      if (!nextUserId) return;
      // Returning to a tab can emit SIGNED_IN for the same user while age is loading.
      // Track the session separately from eligibility so this does not cancel that check.
      if ((authUserId && nextUserId !== authUserId) || session.user.is_anonymous) invalidate();
      authUserId = nextUserId;
    })?.data?.subscription || null;
  }
  function getClient() {
    if (client) return client;
    const shared = root.ojjudaSupabase || root.supabaseClient || root.sb;
    if (shared) {root.ojjudaSupabase = shared;configure(shared);}
    else {
      const config = root.OJJUDA_CONFIG;
      if (!config?.supabaseUrl || !config.supabaseKey || !root.supabase?.createClient) throw reject('unavailable');
      // An early age check may run before World's module; make its auth client reusable.
      root.ojjudaSupabase = root.supabase.createClient(config.supabaseUrl, config.supabaseKey);
      configure(root.ojjudaSupabase);
    }
    return client;
  }
  function timed(promise) {
    let timer;
    return Promise.race([promise, new Promise((_, fail) => { timer = setTimeout(() => fail(reject('unavailable')), 10000); })])
      .finally(() => clearTimeout(timer));
  }
  const restricted = () => root.document?.documentElement?.dataset?.playStoreAgit === 'true';
  function check() {
    if (restricted()) return Promise.reject(reject('underage'));
    if (pending?.revision === revision) return pending.promise;
    const request = { revision, promise: null };
    pending = request;
    request.promise = (async () => {
      let attempt;
      try {
        const service = getClient();
        attempt = request.revision = revision;
        // getUser validates with Auth; editable user_metadata and local age flags are never used.
        const auth = await timed(service.auth.getUser());
        if (auth.error?.name === 'AuthRetryableFetchError' || auth.error?.status === 0 || auth.error?.status >= 500) throw reject('unavailable');
        if (auth.error || !auth.data?.user?.id || auth.data.user.is_anonymous) throw reject('login');
        const userId = auth.data.user.id;
        if (attempt !== revision || (authUserId && authUserId !== userId)) throw reject('login');
        authUserId = userId;
        const result = await timed(service.rpc('get_my_member_identity'));
        if (result.error) throw reject('unavailable');
        if (!result.data) throw reject('identity');
        if (result.data.locked !== true || !Number.isInteger(result.data.age) || result.data.age < 0 || result.data.age > 150) throw reject('unavailable');
        if (typeof result.data.adult_eligible !== 'boolean') throw reject('unavailable');
        if (!result.data.adult_eligible) throw reject('underage');
        if (attempt !== revision) throw reject('login');
        memberId = userId;
        memberAge = result.data.age;
        root.document?.documentElement?.setAttribute('data-ojjuda-adult','true');
        checkedAt = Date.now();
        return { userId, age: memberAge, adultEligible: true };
      } catch (error) {
        const code = Object.hasOwn(messages, error?.code) ? error.code : 'unavailable';
        // A response for an old account must not revoke a newer account's result.
        if (attempt === undefined || attempt === revision) invalidate(code);
        throw reject(code);
      }
    })().finally(() => { if (pending === request) pending = null; });
    return request.promise;
  }
  function allowed() { return !restricted() && !!memberId && Date.now() - checkedAt < 65000; }
  async function refresh() {
    // A check started before an identity save may still return the old record.
    if (pending?.revision === revision) { try { await pending.promise; } catch (_) {} }
    return check();
  }
  root.OjjudaMatgoAccess = Object.freeze({
    configure, check, refresh, allowed, eligibilityNotice, getClient,
    visible: (minimumAge = 19) => !restricted() && !!memberId && (minimumAge === 19 || memberAge >= minimumAge),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  });
})(window);
