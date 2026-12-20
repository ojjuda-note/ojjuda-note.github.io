(() => {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.top !== window.self) return;

  const path = location.pathname || '/';
  if (path === '/park' || path.startsWith('/park/') || path === '/note' || path.startsWith('/note/')) return;
  if (path.startsWith('/agit/junior/') || path === '/terms.html' || path === '/privacy.html') return;

  const isAgit = ['/', '/world.html', '/agit/app.html'].includes(path);
  // Keep the old key so a cached page also respects a permanent opt-out.
  const HIDDEN_KEY = 'ojjuda:tester-popup:hide-until';
  const HIDDEN_FOREVER = String(Number.MAX_SAFE_INTEGER);
  const DAY_KEY = 'ojjuda:tester-popup:last-shown-day';
  const day = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let interacted = false;
  const markInteraction = () => { interacted = true; };
  const SUBMITTED_KEY = 'ojjuda:tester-popup:submitted';
  const SESSION_CLOSED_KEY = 'ojjuda:tester-popup:session-closed';
  const ENTRY_PROMPT_KEY = 'ojjuda:agit:entry-prompt-shown';
  const HOST_ID = 'ojjuda-tester-popup-host';
  const OTHER_MODALS = 'dialog[open], [role="dialog"][aria-modal="true"], .modal.open, .ov.on, .auth-loading';
  const MODAL_WAIT_MS = 10000;

  function suppressed() {
    try {
      // A previous day-only selection still counts, even after its old deadline.
      const hidden = Number(localStorage.getItem(HIDDEN_KEY));
      return (isAgit && sessionStorage.getItem(ENTRY_PROMPT_KEY) === '1') ||
        (Number.isSafeInteger(hidden) && hidden > 0) ||
        !!localStorage.getItem(SUBMITTED_KEY) ||
        localStorage.getItem(DAY_KEY) === day() ||
        sessionStorage.getItem(SESSION_CLOSED_KEY) === '1';
    } catch {
      return true;
    }
  }
  if (suppressed()) return;
  document.addEventListener('pointerdown', markInteraction, {capture:true, once:true});
  document.addEventListener('keydown', markInteraction, {capture:true, once:true});

  const FORM_ACTION = 'https://docs.google.com/forms/d/e/1FAIpQLSekjXwmF-rNTsG03KKAuQP37aK1R2gNH3tevZptjYt240EItQ/formResponse';
  const ENTRY_EMAIL = 'entry.871701563';
  const ENTRY_PATH = 'entry.713067674';

  function mountPopup(stopWatching) {
    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,0.62);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);box-sizing:border-box;';

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Noto Sans KR", sans-serif; }
        .card::backdrop { background: transparent; }
        .card {
          width: calc(100% - 32px);
          border: 0;
          margin: auto;
          overscroll-behavior: contain;
          max-width: 420px;
          max-height: 90vh;
          max-height: min(94dvh, 100dvh - 24px);
          overflow-y: auto;
          background: #ffffff;
          color: #1e293b;
          border-radius: 20px;
          padding: 16px 14px 12px;
          box-shadow: 0 20px 50px rgba(15, 23, 42, 0.28);
          position: relative;
          animation: ojjudaPopIn 0.2s ease-out;
        }
        @keyframes ojjudaPopIn {
          from { opacity: 0; transform: translateY(10px) scale(0.97); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @media (max-height: 660px) and (min-height: 380px) {
          .card[open] { display: flex; flex-direction: column; }
          #pop-main { overflow-y: auto; overscroll-behavior: contain; padding: 2px; }
          .top-row, .footer, h2 { flex: none; }
        }
        .top-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
        .badge {
          display: inline-block;
          font-size: 10.5px;
          font-weight: 700;
          color: #6d28d9;
          background: #f3e8ff;
          padding: 4px 10px;
          border-radius: 999px;
        }
        .x-btn {
          border: none;
          background: transparent;
          color: #64748b;
          min-width: 40px;
          min-height: 40px;
          font-size: 20px;
          line-height: 1;
          cursor: pointer;
          padding: 4px 6px;
          border-radius: 8px;
        }
        .x-btn:focus-visible { outline: 2px solid #7952d6; }
        .x-btn:hover { background: #f1f5f9; color: #0f172a; }
        h2 { margin: 0 0 4px; font-size: 16.5px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
        .desc { margin: 0 0 10px; font-size: 12.5px; line-height: 1.45; color: #475569; }
        .desc br { display: none; }
        .desc strong { color: #0f172a; font-weight: 700; }
        .app-banners {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 6px;
          margin-bottom: 12px;
        }
        @media (min-width: 520px) {
          .card { max-width: 520px; }
          .app-banners { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
        .app-banner {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 4px;
          padding: 7px 5px;
          border-radius: 12px;
          text-decoration: none;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          transition: transform 0.12s, border-color 0.12s;
        }
        .app-banner:hover { transform: translateY(-1px); border-color: #c4b5fd; }
        .app-banner.is-current { border-color: #8b5cf6; background: #f5f3ff; }
        .ab-left { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; }
        .ab-icon {
          width: 32px;
          height: 32px;
          display: block;
          object-fit: contain;
          flex-shrink: 0;
        }
        .ab-text { width: 100%; min-width: 0; text-align: center; }
        .ab-name {
          display: flex;
          align-items: center;
          justify-content: center;
          flex-wrap: wrap;
          gap: 5px;
          font-size: 12px;
          font-weight: 700;
          color: #0f172a;
          line-height: 1.25;
        }
        .ab-tag {
          font-size: 9.5px;
          font-weight: 700;
          color: #6d28d9;
          background: #ede9fe;
          padding: 1px 5px;
          border-radius: 999px;
        }
        .ab-sub, .ab-go { display: none; }
        @media (max-height: 660px) {
          .card { padding: 10px 12px; }
          .top-row { margin-bottom: 0; }
          .app-banner { padding: 4px; min-height: 44px; }
          .ab-left { flex-direction: row; justify-content: center; }
          .ab-icon { width: 24px; height: 24px; }
          .ab-text { width: auto; }
          .ab-name { word-break: keep-all; gap: 1px; font-size: 11px; }
          .app-banners { gap: 4px; margin-bottom: 8px; }
        }
        .form { display: flex; flex-direction: column; gap: 8px; }
        .input {
          width: 100%;
          height: 44px;
          padding: 0 12px;
          border: 1.5px solid #cbd5e1;
          border-radius: 12px;
          font-size: 14px;
          color: #0f172a;
          background: #f8fafc;
          outline: none;
          transition: border-color 0.15s, background 0.15s;
        }
        .input:focus { border-color: #7c3aed; background: #ffffff; }
        .hint { margin: 0; font-size: 11.5px; line-height: 1.45; color: #64748b; }
        .error { margin: 0; font-size: 12px; color: #dc2626; min-height: 14px; }
        .error:empty { position: absolute; }
        .submit-btn {
          width: 100%;
          height: 42px;
          border: none;
          border-radius: 12px;
          background: linear-gradient(135deg, #7c3aed, #6366f1);
          color: #ffffff;
          font-size: 15px;
          font-weight: 700;
          cursor: pointer;
          transition: opacity 0.15s;
        }
        .submit-btn:disabled { opacity: 0.6; cursor: wait; }
        .footer {
          margin-top: 10px;
          padding-top: 10px;
          border-top: 1px solid #f1f5f9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .hide-label {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 13px;
          color: #475569;
          cursor: pointer;
          user-select: none;
        }
        .hide-label input { width: 16px; height: 16px; accent-color: #7c3aed; cursor: pointer; }
        .close-btn {
          border: none;
          background: #f1f5f9;
          color: #334155;
          font-size: 13px;
          font-weight: 600;
          padding: 7px 14px;
          border-radius: 8px;
          cursor: pointer;
        }
        .close-btn:hover { background: #e2e8f0; }
        .done-box { display: none; flex-direction: column; gap: 10px; }
        .done-box.show { display: flex; }
        .done-title { margin: 0; font-size: 16px; font-weight: 800; color: #15803d; }
        .links { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
        .app-link {
          display: inline-block;
          font-size: 12px;
          font-weight: 600;
          color: #4f46e5;
          background: #eef2ff;
          padding: 6px 10px;
          border-radius: 8px;
          text-decoration: none;
        }
      </style>
      <dialog class="card" role="dialog" aria-modal="true" aria-labelledby="ojjuda-pop-title">
        <div class="top-row">
          <span class="badge">안드로이드 앱 테스터 모집</span>
          <button type="button" class="x-btn" id="pop-x" aria-label="닫기">×</button>
        </div>
        <h2 id="ojjuda-pop-title">오쭈다 앱 14일 테스터를 찾아요</h2>
        <div id="pop-main">
          <p class="desc">플레이스토어 정식 출시를 위해 테스터를 모집 중이에요. <br>앱 설치 후 <strong>14일 동안 함께 사용</strong>해 주세요!</p>
          <div class="app-banners" aria-label="오쭈다 앱 둘러보기">
            <a class="app-banner${isAgit ? ' is-current' : ''}" href="/world.html?tab=hub">
              <div class="ab-left">
                <img class="ab-icon" data-monthly-app-icon="agit" src="/shared/app-icons/monthly/agit/christmas.svg?v=20261210-monthly1" alt="" width="48" height="48" decoding="async">
                <div class="ab-text">
                  <div class="ab-name">오쭈다 아지트${isAgit ? '<span class="ab-tag">현재 앱</span>' : ''}</div>
                  <div class="ab-sub">나의 방 · 일기 · 추억 공간</div>
                </div>
              </div>
              <span class="ab-go">보기 ›</span>
            </a>
            <a class="app-banner${path.startsWith('/park') ? ' is-current' : ''}" href="/park/">
              <div class="ab-left">
                <img class="ab-icon" data-monthly-app-icon="park" src="/shared/app-icons/monthly/park/christmas.svg?v=20261210-monthly1" alt="" width="48" height="48" decoding="async">
                <div class="ab-text">
                  <div class="ab-name">오쭈다 공원${path.startsWith('/park') ? '<span class="ab-tag">현재 앱</span>' : ''}</div>
                  <div class="ab-sub">익명 고민 나눔 · 동네 이야기</div>
                </div>
              </div>
              <span class="ab-go">보기 ›</span>
            </a>
            <a class="app-banner${path.includes('pajang') ? ' is-current' : ''}" href="/pajang/">
              <div class="ab-left">
                <img class="ab-icon" data-monthly-app-icon="pajang" src="/shared/app-icons/monthly/pajang/christmas.svg?v=20261210-monthly1" alt="" width="48" height="48" decoding="async">
                <div class="ab-text">
                  <div class="ab-name">오쭈다 파장${path.includes('pajang') ? '<span class="ab-tag">현재 앱</span>' : ''}</div>
                  <div class="ab-sub">질문으로 시작하는 소개팅</div>
                </div>
              </div>
              <span class="ab-go">보기 ›</span>
            </a>
            <a class="app-banner${path.startsWith('/focus') ? ' is-current' : ''}" href="/tester/?from=focus">
              <div class="ab-left">
                <img class="ab-icon" data-monthly-app-icon="focus" src="/shared/app-icons/monthly/focus/christmas.svg?v=20261210-monthly1" alt="" width="48" height="48" decoding="async">
                <div class="ab-text">
                  <div class="ab-name">오쭈다 포커스${path.startsWith('/focus') ? '<span class="ab-tag">현재 앱</span>' : ''}</div>
                  <div class="ab-sub">안드로이드 · 테스터 신청</div>
                </div>
              </div>
              <span class="ab-go">보기 ›</span>
            </a>
            <a class="app-banner${path.startsWith('/star') ? ' is-current' : ''}" href="/star/">
              <div class="ab-left">
                <img class="ab-icon" data-monthly-app-icon="star" src="/shared/app-icons/monthly/star/christmas.svg?v=20261210-monthly1" alt="" width="48" height="48" decoding="async">
                <div class="ab-text">
                  <div class="ab-name">오쭈다 별보기${path.startsWith('/star') ? '<span class="ab-tag">현재 앱</span>' : ''}</div>
                  <div class="ab-sub">밤하늘 별자리 · 천체 관측</div>
                </div>
              </div>
              <span class="ab-go">보기 ›</span>
            </a>
            <a class="app-banner${path.startsWith('/lifetime') ? ' is-current' : ''}" href="/lifetime/">
              <div class="ab-left">
                <img class="ab-icon" data-monthly-app-icon="lifetime" src="/shared/app-icons/monthly/lifetime/christmas.svg?v=20261210-monthly1" alt="" width="48" height="48" decoding="async">
                <div class="ab-text">
                  <div class="ab-name">오쭈다 수명시계${path.startsWith('/lifetime') ? '<span class="ab-tag">현재 앱</span>' : ''}</div>
                  <div class="ab-sub">남은 시간의 가치를 돌아보는 시계</div>
                </div>
              </div>
              <span class="ab-go">보기 ›</span>
            </a>
          </div>
          <form class="form" id="pop-form" novalidate>
            <input type="email" class="input" id="pop-email" aria-label="Google Play 계정 이메일" placeholder="Google Play 계정 이메일" autocomplete="email" required>
            <p class="hint">Play 스토어에 로그인한 계정으로 신청해 주세요.</p>
            <p class="error" id="pop-error" role="alert"></p>
            <button type="submit" class="submit-btn" id="pop-submit">테스터 등록하기</button>
          </form>
        </div>
        <div class="done-box" id="pop-done">
          <p class="done-title">테스터 신청을 보냈어요</p>
          <p class="desc" style="margin:0;">테스터로 등록되면 신청한 Google 계정으로 아래 앱을 선택해 주세요.</p>
          <div class="links">
            <a class="app-link" href="https://play.google.com/apps/testing/kr.ojjuda.pajang" target="_blank" rel="noopener">파장 참여</a>
            <a class="app-link" href="https://play.google.com/apps/testing/kr.ojjuda.park" target="_blank" rel="noopener">공원 참여</a>
            <a class="app-link" href="https://play.google.com/apps/testing/kr.ojjuda.star" target="_blank" rel="noopener">별보기 참여</a>
            <a class="app-link" href="https://play.google.com/apps/testing/kr.ojjuda.lifetime" target="_blank" rel="noopener">수명시계 참여</a>
            <a class="app-link" href="https://play.google.com/apps/testing/kr.framenote.camera.studio" target="_blank" rel="noopener">포커스 참여</a>
            <a class="app-link" href="https://play.google.com/apps/testing/kr.ojjuda.agit" target="_blank" rel="noopener">아지트 참여</a>
          </div>
        </div>
        <div class="footer">
          <label class="hide-label"><input type="checkbox" id="pop-hide-day"> 다시 보지 않기</label>
          <button type="button" class="close-btn" id="pop-close">닫기</button>
        </div>
      </dialog>
    `;

    const card = shadow.querySelector('.card');
    function show() {
      if (card.showModal) card.showModal();
      else card.setAttribute('open', '');
    }
    function hide() {
      if (card.close) card.close();
      else card.removeAttribute('open');
    }
    const errEl = shadow.getElementById('pop-error');
    const preferenceError = '이 브라우저에서 설정을 저장할 수 없어요.';
    const hideCheckbox = shadow.getElementById('pop-hide-day');
    let stopIcons = () => {};
    const closeModal = () => {
      stopWatching();
      stopIcons();
      try { sessionStorage.setItem(SESSION_CLOSED_KEY, '1'); } catch {}
      hide();
      host.remove();
    };

    for (const link of shadow.querySelectorAll('.app-banners a')) link.addEventListener('click', () => {
      try { sessionStorage.setItem(SESSION_CLOSED_KEY, '1'); } catch {}
    });
    hideCheckbox.addEventListener('change', () => {
      try {
        if (hideCheckbox.checked) {
          localStorage.setItem(HIDDEN_KEY, HIDDEN_FOREVER);
        } else {
          localStorage.removeItem(HIDDEN_KEY);
        }
        if (errEl.textContent === preferenceError) errEl.textContent = '';
      } catch {
        hideCheckbox.checked = !hideCheckbox.checked;
        errEl.textContent = preferenceError;
      }
    });

    shadow.getElementById('pop-x').addEventListener('click', closeModal);
    shadow.getElementById('pop-close').addEventListener('click', closeModal);
    card.addEventListener('cancel', event => {
      event.preventDefault();
      closeModal();
    });
    card.addEventListener('click', event => {
      if (event.target !== card || !event.detail) return;
      const rect = card.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) closeModal();
    });
    host.addEventListener('click', (e) => {
      // Shadow DOM retargets clicks inside the card to the host.
      if (e.composedPath()[0] === host) closeModal();
    });

    const form = shadow.getElementById('pop-form');
    const emailInput = shadow.getElementById('pop-email');
    const submitBtn = shadow.getElementById('pop-submit');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = (emailInput.value || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errEl.textContent = '올바른 이메일 주소를 입력해 주세요.';
        emailInput.focus();
        return;
      }
      errEl.textContent = '';
      if (submitBtn.disabled) return;
      submitBtn.disabled = true;
      emailInput.readOnly = true;
      submitBtn.textContent = '등록 중...';

      try {
        const body = new FormData();
        body.append(ENTRY_EMAIL, email);
        body.append(ENTRY_PATH, path);
        const request = new AbortController();
        const timeout = setTimeout(() => request.abort(), 15000);
        try {
          await fetch(FORM_ACTION, { method: 'POST', mode: 'no-cors', body, signal: request.signal });
        } finally {
          clearTimeout(timeout);
        }
        try {
          localStorage.setItem(SUBMITTED_KEY, email);
        } catch {}
        shadow.getElementById('pop-main').style.display = 'none';
        shadow.getElementById('pop-done').classList.add('show');
        if (card.open) shadow.getElementById('pop-close').focus();
        hideCheckbox.closest('.hide-label').style.visibility = 'hidden';
      } catch {
        errEl.textContent = '잠시 후 다시 시도해 주세요.';
        emailInput.readOnly = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '테스터 등록하기';
      }
    });

    document.body.appendChild(host);
    show();
    try { localStorage.setItem(DAY_KEY, day()); } catch {}
    import('/shared/app-icons/monthly.mjs?v=20261210-monthly1')
      .then(({mountMonthlyIcons}) => {
        if (host.isConnected) stopIcons = mountMonthlyIcons(shadow);
      })
      .catch(() => {});
    return { host, show, hide, stopIcons: () => stopIcons() };
  }

  function waitForModal() {
    if (interacted || document.getElementById(HOST_ID)) return;
    // Don't interrupt a visitor who has already started filling out a form.
    if (document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) return;

    let popup, timer, deadline = null;
    const observer = new MutationObserver(check);
    function stopWatching() {
      observer.disconnect();
      clearTimeout(timer);
    }

    function check() {
      clearTimeout(timer);
      const blocked = Array.from(document.querySelectorAll(OTHER_MODALS)).some(modal =>
        !modal.closest('[hidden]') && modal.getClientRects().length > 0 &&
        getComputedStyle(modal).visibility === 'visible'
      );
      if (blocked) {
        const now = performance.now();
        deadline ??= now + MODAL_WAIT_MS;
        if (now >= deadline) {
          stopWatching();
          try { sessionStorage.setItem(SESSION_CLOSED_KEY, '1'); } catch {}
          popup?.stopIcons();
          popup?.host.remove();
          return;
        }
        // An app may open its welcome or login dialog after the tester delay.
        if (popup && popup.host.style.display !== 'none') {
          popup.hide();
          popup.host.style.display = 'none';
          interacted = false;
          document.addEventListener('pointerdown', markInteraction, {capture:true, once:true});
          document.addEventListener('keydown', markInteraction, {capture:true, once:true});
        }
        timer = setTimeout(check, Math.min(100, deadline - now));
        return;
      }

      deadline = null;
      if (!popup) {
        // Another tab may have opted out while a welcome dialog was open.
        if (interacted || suppressed()) return stopWatching();
        document.removeEventListener('pointerdown', markInteraction, true);
        document.removeEventListener('keydown', markInteraction, true);
        popup = mountPopup(stopWatching);
        if (isAgit) {
          try { sessionStorage.setItem(ENTRY_PROMPT_KEY, '1'); } catch {}
        }
      } else if (popup.host.style.display === 'none') {
        document.removeEventListener('pointerdown', markInteraction, true);
        document.removeEventListener('keydown', markInteraction, true);
        if (interacted) {
          stopWatching();
          popup.stopIcons();
          popup.host.remove();
          return;
        }
        popup.host.style.display = 'flex';
        popup.show();
      }
    }

    observer.observe(document.documentElement, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['open', 'role', 'aria-modal', 'class', 'hidden', 'style'],
    });
    check();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(waitForModal, 600), { once: true });
  } else {
    setTimeout(waitForModal, 600);
  }
})();
