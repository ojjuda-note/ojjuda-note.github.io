(() => {
  'use strict';

  import('/shared/app-icons/monthly.mjs?v=20261210-monthly1')
    .then(({mountMonthlyIcons}) => mountMonthlyIcons(document))
    .catch(() => {});

  // Same Google Form the site-wide tester popup posts to. The tester auto-register
  // job reads that response sheet every 5 minutes and opens Play Console access.
  const FORM_ACTION = 'https://docs.google.com/forms/d/e/1FAIpQLSekjXwmF-rNTsG03KKAuQP37aK1R2gNH3tevZptjYt240EItQ/formResponse';
  const ENTRY_EMAIL = 'entry.871701563';
  const ENTRY_PATH = 'entry.713067674';
  const SUBMITTED_KEY = 'ojjuda:tester-popup:submitted';

  const form = document.getElementById('testerForm');
  const emailInput = document.getElementById('email');
  const errorEl = document.getElementById('formError');
  const submitBtn = document.getElementById('submitBtn');
  const registerCard = document.getElementById('register');
  const donePanel = document.getElementById('done');
  const doneMeta = document.getElementById('doneMeta');

  const readSubmitted = () => {
    try {
      const value = localStorage.getItem(SUBMITTED_KEY);
      return value && value.trim() ? value.trim() : '';
    } catch {
      return '';
    }
  };

  const rememberSubmitted = (email) => {
    try {
      localStorage.setItem(SUBMITTED_KEY, email);
    } catch {}
  };

  const showDone = (email) => {
    registerCard.hidden = true;
    donePanel.hidden = false;
    doneMeta.textContent = email ? '신청 계정 · ' + email : '';
  };

  const showForm = (focus) => {
    donePanel.hidden = true;
    registerCard.hidden = false;
    if (focus && emailInput) emailInput.focus({ preventScroll: true });
  };

  // Which app banner the visitor came from (/tester/?from=park) stays highlighted
  // so the install link they wanted is easy to find again.
  const from = (() => {
    try {
      return (new URLSearchParams(location.search).get('from') || '').toLowerCase();
    } catch {
      return '';
    }
  })();

  if (from) {
    const card = Array.from(document.querySelectorAll('.app-card')).find(el => el.dataset.app === from);
    if (card) {
      card.classList.add('is-from');
      if (readSubmitted()) card.scrollIntoView({ block: 'center' });
    }
  }

  const previous = readSubmitted();
  if (previous) showDone(previous);
  else showForm(false);

  const resetBtn = document.getElementById('resetBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      errorEl.textContent = '';
      emailInput.value = '';
      showForm(true);
    });
  }

  if (!form) return;

  const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitBtn.disabled) return;
    const email = (emailInput.value || '').trim();

    if (!isValidEmail(email)) {
      errorEl.textContent = '올바른 이메일 주소를 입력해 주세요.';
      emailInput.focus();
      return;
    }

    errorEl.textContent = '';
    submitBtn.disabled = true;
    emailInput.readOnly = true;
    submitBtn.textContent = '등록 중...';

    try {
      const body = new FormData();
      body.append(ENTRY_EMAIL, email);
      body.append(ENTRY_PATH, '/tester/' + (from ? '?from=' + from : ''));
      const request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 15000);
      try {
        await fetch(FORM_ACTION, { method: 'POST', mode: 'no-cors', body, signal: request.signal });
      } finally {
        clearTimeout(timeout);
      }
      rememberSubmitted(email);
      showDone(email);
      donePanel.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch {
      errorEl.textContent = '잠시 후 다시 시도해 주세요.';
    } finally {
      emailInput.readOnly = false;
      submitBtn.disabled = false;
      submitBtn.textContent = '테스터 등록하기';
    }
  });
})();
