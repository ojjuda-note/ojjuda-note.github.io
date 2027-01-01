(() => {
  'use strict';

  if (window.OjjudaPush) return;
  const PUSH_ENDPOINT = 'https://ziezbdjofcugznowiuda.supabase.co/functions/v1/ojjuda-push';
  const SUPABASE_AUTH_STORAGE_PREFIX = 'sb-ziezbdjofcugznowiuda-auth-token';

  function detectApp() {
    const p = location.pathname || '/';
    if (p.startsWith('/park') || p.startsWith('/note')) return 'park';
    if (p.startsWith('/features/pajang') || p.startsWith('/pajang')) return 'pajang';
    if (p.startsWith('/lifetime')) return 'lifetime';
    if (p.startsWith('/star')) return 'star';
    return 'agit';
  }

  const APP = detectApp();
  const DEVICE_KEY = 'ojjuda_push_device_token_v2:' + APP;
  const PROMPT_DISMISS_KEY = 'ojjuda_push_prompt_dismissed_v2:' + APP;
  const SUB_APP_KEY = 'ojjuda_push_enabled_v2:' + APP;
  const HAS_INAPP_INBOX = APP === 'agit' || APP === 'park' || APP === 'pajang';
  const APP_LABELS = {
    agit: '오쭈다 라운지',
    park: '오쭈다 마음',
    pajang: '오쭈다 소개팅',
    lifetime: '오쭈다 건강노트',
    star: '오쭈다 별밤',
  };

  function getDeviceToken(forRemoval = false) {
    try {
      let token = localStorage.getItem(DEVICE_KEY);
      if (!token && forRemoval) token = localStorage.getItem('ojjuda_push_device_token_v1');
      if (!token) {
        token = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2, 12));
        localStorage.setItem(DEVICE_KEY, token);
      }
      return token;
    } catch {
      return 'ephemeral-' + Math.random().toString(36).slice(2, 14);
    }
  }

  function getAccessToken() {
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (!k || !k.includes(SUPABASE_AUTH_STORAGE_PREFIX)) continue;
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed?.access_token) return parsed.access_token;
        if (parsed?.currentSession?.access_token) return parsed.currentSession.access_token;
      }
    } catch { /* ignore storage errors */ }
    return null;
  }

  function appSaved() {
    try {
      const value = localStorage.getItem(SUB_APP_KEY);
      if (value !== null) return value === '1';
      // Only import this app's previous choice. An explicit off overrides legacy state.
      const enabled = JSON.parse(localStorage.getItem('ojjuda_push_subscribed_apps_v1') || '{}')?.[APP] === true;
      markAppSaved(enabled);
      return enabled;
    } catch { return false; }
  }

  function markAppSaved(enabled) {
    try { localStorage.setItem(SUB_APP_KEY, enabled ? '1' : '0'); } catch { /* ignore */ }
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  async function api(body) {
    const headers = { 'Content-Type': 'application/json' };
    const token = getAccessToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(PUSH_ENDPOINT, {
      method: 'POST',
      signal: globalThis.AbortSignal?.timeout?.(15000),
      headers,
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || '알림 설정에 실패했어요.');
    return json;
  }

  function supported() {
    return typeof window !== 'undefined'
      && 'serviceWorker' in navigator
      && 'PushManager' in window
      && 'Notification' in window;
  }

  async function ensureRegistration() {
    if (!supported()) throw new Error('이 브라우저에서는 휴대폰 알림을 지원하지 않아요.');
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
    return reg;
  }

  async function currentSubscription() {
    if (!supported()) return null;
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) return null;
    return reg.pushManager.getSubscription();
  }

  async function isSubscribed() {
    if (!supported() || Notification.permission !== 'granted') return false;
    const sub = await currentSubscription();
    return Boolean(sub && appSaved());
  }

  // Keep background account sync and explicit settings in order for this app.
  // Web Locks also cover other tabs. Older browsers serialize this document's writes.
  let pendingWrite = Promise.resolve();
  function writeSubscription(operation) {
    if (navigator.locks?.request) return navigator.locks.request(SUB_APP_KEY, operation);
    const result = pendingWrite.then(operation);
    pendingWrite = result.catch(() => {});
    return result;
  }

  function subscriptionData(sub) {
    const keys = sub.toJSON().keys || {};
    return {app: APP, endpoint: sub.endpoint, p256dh: keys.p256dh || '', auth: keys.auth || ''};
  }

  async function enable({ sendTest = true } = {}) {
    if (!supported()) throw new Error('이 브라우저에서는 알림을 지원하지 않아요.');
    const perm = Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
    if (perm !== 'granted') {
      throw new Error('브라우저 알림 권한이 차단돼 있어요. 설정에서 알림을 허용해 주세요.');
    }

    const reg = await ensureRegistration();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { publicKey } = await api({ action: 'publicKey' });
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const details = subscriptionData(sub);
    await writeSubscription(async () => {
      await api({action: 'subscribe', device_token: getDeviceToken(), ...details});
      markAppSaved(true);
    });
    if (sendTest) await api({action: 'test', ...details}).catch(() => {});
    await refreshUI();
    return true;
  }

  async function disable() {
    await writeSubscription(async () => {
      const sub = await currentSubscription();
      await api({
        action: 'unsubscribe',
        app: APP,
        device_token: getDeviceToken(true),
        endpoint: sub?.endpoint || null,
      });
      // A failed removal must leave the control enabled for retry.
      markAppSaved(false);
    });
    await refreshUI();
    return true;
  }

  async function test() {
    const sub = await currentSubscription();
    if (!sub) return enable({ sendTest: true });
    await api({action: 'test', ...subscriptionData(sub)});
    return true;
  }

  async function syncAuthIfSubscribed() {
    if (!supported() || Notification.permission !== 'granted') return;
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      const sub = await reg.pushManager.getSubscription();
      if (!sub) return;
      await writeSubscription(async () => {
        // Recheck after waiting: a different tab may have just opted out.
        if (!appSaved() || Notification.permission !== 'granted') return;
        await api({action: 'subscribe', device_token: getDeviceToken(), ...subscriptionData(sub)});
      });
    } catch { /* silent background sync */ }
  }

  // UI helpers
  let modalBtn = null;
  let promptBanner = null;
  let promptDismissed = false;
  let statusToastTimer = null;

  function showToast(msg) {
    let el = document.getElementById('ojjuda-push-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ojjuda-push-toast';
      el.setAttribute('role', 'status');
      Object.assign(el.style, {
        position: 'fixed',
        left: '50%',
        bottom: APP === 'park' ? 'calc(148px + env(safe-area-inset-bottom, 0px))' : '24px',
        transform: 'translateX(-50%)',
        zIndex: '2147483000',
        background: '#222',
        color: '#fff',
        padding: '10px 16px',
        borderRadius: '14px',
        fontSize: '13px',
        fontWeight: '600',
        boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
        boxSizing: 'border-box',
        width: 'max-content',
        maxWidth: 'calc(100vw - 24px)',
        wordBreak: 'keep-all',
        overflowWrap: 'anywhere',
        lineHeight: '1.45',
        textAlign: 'center',
        pointerEvents: 'none',
      });
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(statusToastTimer);
    statusToastTimer = setTimeout(() => el.remove(), 3200);
  }

  let toggling = false;
  function setToggling(busy) {
    toggling = busy;
    if (modalBtn) modalBtn.disabled = busy;
  }

  async function handleToggleClick() {
    if (toggling) return;
    setToggling(true);
    try {
      const active = await isSubscribed();
      if (active) {
        await disable();
        showToast(`${APP_LABELS[APP]} 휴대폰 알림을 껐어요.`);
      } else {
        await enable({ sendTest: true });
        showToast(`${APP_LABELS[APP]} 휴대폰 알림을 켰어요!`);
      }
    } catch (err) {
      showToast(err?.message || '알림 설정 중 문제가 생겼어요.');
    } finally {
      setToggling(false);
    }
  }

  const menuSelector = HAS_INAPP_INBOX ? '#note-notification-dialog .nn-toolbar-actions'
    : APP === 'star' ? '#mapTools .tool-links' : 'details.more';

  function attachToMenu() {
    if (!supported() || modalBtn?.isConnected) return false;
    const menu = document.querySelector(menuSelector);
    if (!menu) return false;
    // The inbox can be rebuilt while a permission request is still open.
    if (!modalBtn) {
      modalBtn = document.createElement('button');
      modalBtn.type = 'button';
      modalBtn.id = 'ojjuda-push-modal-btn';
      modalBtn.disabled = toggling;
      modalBtn.textContent = '휴대폰 알림 설정';
      modalBtn.addEventListener('click', handleToggleClick);
    }
    if (HAS_INAPP_INBOX) {
      modalBtn.className = 'button';
      menu.prepend(modalBtn);
    } else if (APP === 'star') {
      menu.appendChild(modalBtn);
    } else {
      const wrap = document.createElement('p');
      wrap.style.margin = '12px 0 4px';
      Object.assign(modalBtn.style, {
        padding: '8px 14px',
        borderRadius: '8px',
        border: '1px solid rgba(15, 23, 42, 0.16)',
        background: '#ffffff',
        color: '#1e293b',
        fontSize: '13px',
        fontWeight: '600',
        cursor: 'pointer',
      });
      wrap.appendChild(modalBtn);
      menu.appendChild(wrap);
    }
    return true;
  }

  function removePrompt() {
    promptBanner?.remove();
    promptBanner = null;
  }

  function dismissPrompt() {
    // Keep it closed even during a pending permission request or a late UI refresh.
    promptDismissed = true;
    removePrompt();
    try { localStorage.setItem(PROMPT_DISMISS_KEY, String(Date.now())); } catch { /* session only */ }
  }

  async function acceptPrompt() {
    if (toggling) return;
    dismissPrompt();
    setToggling(true);
    try {
      // Never toggle off an existing subscription. Ask during the tap itself.
      if (Notification.permission === 'granted' && await isSubscribed()) {
        await refreshUI();
        return;
      }
      await enable({ sendTest: true });
      showToast(`${APP_LABELS[APP]} 휴대폰 알림을 켰어요!`);
    } catch (err) {
      showToast(Notification.permission === 'default'
        ? '알림을 켜지 않았어요. 알림 메뉴에서 다시 시도할 수 있어요.'
        : Notification.permission === 'denied' ? err.message
        : '알림을 켜지 못했어요. 알림 메뉴에서 다시 시도해 주세요.');
    } finally {
      setToggling(false);
    }
  }

  function maybeShowPromptBanner(active) {
    // Lounge keeps the group directory, outing map and arcade unobstructed.
    // Its existing inbox control is always available for a user's explicit choice.
    // Leave Park's independent inline prompt and app-specific settings untouched.
    if (APP === 'agit' || APP === 'pajang' || !HAS_INAPP_INBOX || !supported() || active || promptDismissed ||
        Notification.permission === 'denied') return removePrompt();
    try {
      const dismissedAt = Number(localStorage.getItem(PROMPT_DISMISS_KEY) || '0');
      if (dismissedAt && (APP === 'park' || Date.now() - dismissedAt < 7 * 24 * 60 * 60 * 1000)) return removePrompt();
    } catch { /* ignore */ }
    if (promptBanner) return;

    const parkSort = APP === 'park' && document.querySelector('#feed .feed-column > #park-feed-sort');
    promptBanner = document.createElement('div');
    promptBanner.id = 'ojjuda-push-banner';
    Object.assign(promptBanner.style, parkSort ? {
      width: '100%',
      margin: '0 auto 6px',
    } : {
      position: 'fixed',
      left: '50%',
      width: 'min(360px, calc(100vw - 24px))',
      bottom: 'calc(82px + env(safe-area-inset-bottom, 0px))',
      transform: 'translateX(-50%)',
      zIndex: '2147481000',
      boxShadow: '0 10px 28px rgba(0,0,0,0.16)',
    }, {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      boxSizing: 'border-box',
      gap: parkSort ? '2px 8px' : '10px',
      padding: parkSort ? '4px 8px' : '12px',
      borderRadius: '14px',
      background: '#fff',
      color: '#222',
      border: '1px solid rgba(0,0,0,0.12)',
      fontSize: '14px',
    });
    const text = document.createElement('span');
    text.textContent = '답글·쪽지 알림을 받을까요?';
    Object.assign(text.style, {
      gridColumn: '1 / -1',
      textAlign: 'center',
      lineHeight: '1.45',
      wordBreak: 'keep-all',
      overflowWrap: 'anywhere',
      whiteSpace: 'normal',
    });
    const buttonStyle = {
      border: 'none',
      borderRadius: '8px',
      minHeight: '44px',
      padding: '6px',
      fontSize: '14px',
      fontWeight: '700',
      cursor: 'pointer',
      wordBreak: 'keep-all',
      overflowWrap: 'anywhere',
      whiteSpace: 'normal',
    };
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.textContent = '알림 켜기';
    Object.assign(okBtn.style, buttonStyle, {
      background: parkSort ? '#456979' : '#111',
      color: '#fff',
    });
    okBtn.addEventListener('click', acceptPrompt, { once: true });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '닫기';
    Object.assign(closeBtn.style, buttonStyle, { background: '#f0f3f5', color: '#44535b' });
    closeBtn.addEventListener('click', dismissPrompt, { once: true });
    promptBanner.append(text, okBtn, closeBtn);
    if (parkSort) parkSort.after(promptBanner);
    else document.body.appendChild(promptBanner);
  }

  let refreshId = 0;
  async function refreshUI() {
    const id = ++refreshId;
    let active;
    try { active = await isSubscribed(); } catch { return; }
    if (id !== refreshId) return;
    attachToMenu();
    if (modalBtn) {
      if (APP === 'star') {
        modalBtn.innerHTML = '';
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.innerHTML = '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>';
        modalBtn.append(svg, document.createTextNode(active ? '휴대폰 알림 끄기' : '휴대폰 알림 켜기'));
      } else {
        modalBtn.textContent = active ? '휴대폰 알림 끄기' : '휴대폰 알림 켜기';
      }
    }
    maybeShowPromptBanner(active);
  }

  function init() {
    if (!supported()) return;
    attachToMenu();
    void syncAuthIfSubscribed();
    void refreshUI();

    window.addEventListener('storage', event => {
      if (event.key === SUB_APP_KEY || event.key === PROMPT_DISMISS_KEY) void refreshUI();
    });
    // Stories can mount the map later. Stop watching once its permanent menu exists.
    if (HAS_INAPP_INBOX || (APP === 'star' && !modalBtn)) {
      const observer = new MutationObserver(() => {
        if (!attachToMenu()) return;
        if (!HAS_INAPP_INBOX) observer.disconnect();
        void refreshUI();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  window.OjjudaPush = {
    enable,
    disable,
    test,
    isSubscribed,
    syncAuth: syncAuthIfSubscribed,
    getApp: () => APP,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
