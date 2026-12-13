(() => {
  'use strict';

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
    agit: '오쭈다 아지트',
    park: '오쭈다 공원',
    pajang: '오쭈다 파장',
    lifetime: '오쭈다 수명시계',
    star: '오쭈다 별보기',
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

    const json = sub.toJSON();
    const p256dh = json?.keys?.p256dh || '';
    const auth = json?.keys?.auth || '';
    await api({
      action: 'subscribe',
      app: APP,
      device_token: getDeviceToken(),
      endpoint: sub.endpoint,
      p256dh,
      auth,
    });
    markAppSaved(true);

    if (sendTest) {
      await api({
        action: 'test',
        app: APP,
        endpoint: sub.endpoint,
        p256dh,
        auth,
      }).catch(() => {});
    }
    refreshUI();
    return true;
  }

  async function disable() {
    const sub = await currentSubscription();
    await api({
      action: 'unsubscribe',
      app: APP,
      device_token: getDeviceToken(true),
      endpoint: sub?.endpoint || null,
    });
    // The server owns delivery. Keep the current setting and show the error if
    // revoking it fails, so a still-active subscription is never shown as off.
    markAppSaved(false);
    refreshUI();
    return true;
  }

  async function test() {
    const sub = await currentSubscription();
    if (!sub) return enable({ sendTest: true });
    const json = sub.toJSON();
    await api({
      action: 'test',
      app: APP,
      endpoint: sub.endpoint,
      p256dh: json?.keys?.p256dh || '',
      auth: json?.keys?.auth || '',
    });
    return true;
  }

  async function syncAuthIfSubscribed() {
    if (!supported() || Notification.permission !== 'granted') return;
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      const sub = await reg.pushManager.getSubscription();
      if (!sub || !appSaved()) return;
      const json = sub.toJSON();
      await api({
        action: 'subscribe',
        app: APP,
        device_token: getDeviceToken(),
        endpoint: sub.endpoint,
        p256dh: json?.keys?.p256dh || '',
        auth: json?.keys?.auth || '',
      });
    } catch { /* silent background sync */ }
  }

  // UI helpers
  let modalBtn = null;
  let promptBanner = null;
  let statusToastTimer = null;

  function showToast(msg) {
    let el = document.getElementById('ojjuda-push-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ojjuda-push-toast';
      Object.assign(el.style, {
        position: 'fixed',
        left: '50%',
        bottom: '24px',
        transform: 'translateX(-50%)',
        zIndex: '2147483000',
        background: '#222',
        color: '#fff',
        padding: '10px 16px',
        borderRadius: '999px',
        fontSize: '13px',
        fontWeight: '600',
        boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
        maxWidth: '90vw',
        textAlign: 'center',
        pointerEvents: 'none',
      });
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(statusToastTimer);
    statusToastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  async function handleToggleClick(btn) {
    if (btn) btn.disabled = true;
    try {
      const active = await isSubscribed();
      if (active) {
        await disable();
        showToast(`${APP_LABELS[APP]} 휴대폰 알림을 껐어요.`);
      } else {
        await enable({ sendTest: true });
        showToast(`${APP_LABELS[APP]} 휴대폰 알림을 켰어요!`);
      }
      await refreshUI();
    } catch (err) {
      showToast(err?.message || '알림 설정 중 문제가 생겼어요.');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function attachToMenu() {
    if (!supported() || modalBtn) return;
    if (HAS_INAPP_INBOX) {
      const toolbar = document.querySelector('#note-notification-dialog .nn-toolbar-actions');
      if (!toolbar) return;
      modalBtn = document.createElement('button');
      modalBtn.type = 'button';
      modalBtn.className = 'button';
      modalBtn.id = 'ojjuda-push-modal-btn';
      modalBtn.addEventListener('click', () => handleToggleClick(modalBtn));
      toolbar.prepend(modalBtn);
      return;
    }
    if (APP === 'star') {
      const links = document.querySelector('#mapTools .tool-links');
      if (!links) return;
      modalBtn = document.createElement('button');
      modalBtn.type = 'button';
      modalBtn.id = 'ojjuda-push-modal-btn';
      modalBtn.addEventListener('click', () => handleToggleClick(modalBtn));
      links.appendChild(modalBtn);
      return;
    }
    if (APP === 'lifetime') {
      const more = document.querySelector('details.more');
      if (!more) return;
      const wrap = document.createElement('p');
      wrap.style.margin = '12px 0 4px';
      modalBtn = document.createElement('button');
      modalBtn.type = 'button';
      modalBtn.id = 'ojjuda-push-modal-btn';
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
      modalBtn.addEventListener('click', () => handleToggleClick(modalBtn));
      wrap.appendChild(modalBtn);
      more.appendChild(wrap);
    }
  }

  function maybeShowPromptBanner(active) {
    if (!HAS_INAPP_INBOX || !supported() || active) {
      if (promptBanner) { promptBanner.remove(); promptBanner = null; }
      return;
    }
    if (Notification.permission === 'denied') return;
    try {
      const dismissedAt = Number(localStorage.getItem(PROMPT_DISMISS_KEY) || '0');
      if (dismissedAt && Date.now() - dismissedAt < 7 * 24 * 60 * 60 * 1000) return;
    } catch { /* ignore */ }
    if (promptBanner) return;

    promptBanner = document.createElement('div');
    promptBanner.id = 'ojjuda-push-banner';
    Object.assign(promptBanner.style, {
      position: 'fixed',
      left: '50%',
      bottom: '14px',
      transform: 'translateX(-50%)',
      zIndex: '2147481000',
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      padding: '10px 14px',
      borderRadius: '14px',
      background: '#fff',
      color: '#222',
      border: '1px solid rgba(0,0,0,0.12)',
      boxShadow: '0 10px 28px rgba(0,0,0,0.16)',
      fontSize: '13px',
      maxWidth: 'calc(100vw - 24px)',
    });
    const text = document.createElement('span');
    text.textContent = '답글·쪽지를 휴대폰 알림으로 받을까요?';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.textContent = '알림 켜기';
    Object.assign(okBtn.style, {
      background: '#111',
      color: '#fff',
      border: 'none',
      borderRadius: '8px',
      padding: '6px 10px',
      fontSize: '12px',
      fontWeight: '700',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
    });
    okBtn.addEventListener('click', () => handleToggleClick(okBtn));
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '닫기';
    Object.assign(closeBtn.style, {
      background: 'transparent',
      color: '#666',
      border: 'none',
      padding: '4px 6px',
      fontSize: '12px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
    });
    closeBtn.addEventListener('click', () => {
      try { localStorage.setItem(PROMPT_DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
      if (promptBanner) { promptBanner.remove(); promptBanner = null; }
    });
    promptBanner.append(text, okBtn, closeBtn);
    document.body.appendChild(promptBanner);
  }

  async function refreshUI() {
    const active = await isSubscribed();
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

    if (HAS_INAPP_INBOX) {
      const observer = new MutationObserver(() => {
        if (!modalBtn) {
          attachToMenu();
          if (modalBtn) void refreshUI();
        }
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
