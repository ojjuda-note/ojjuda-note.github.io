(() => {
  'use strict';

  const access = document.getElementById('access');
  const status = document.getElementById('access-status');
  const login = document.getElementById('login');
  const retry = document.getElementById('retry');
  const board = document.getElementById('launch-board');
  const panel = document.getElementById('apps');
  const tabs = [...board.querySelectorAll('[role="tab"]')];
  const cards = [...panel.querySelectorAll('.app')];
  const checks = [...board.querySelectorAll('[role="checkbox"]')];
  const progress = document.getElementById('check-progress');
  let client;
  let member;
  let checkVersion = 0;

  function activateTab(selected) {
    for (const tab of tabs) {
      tab.setAttribute('aria-selected', String(tab === selected));
      tab.tabIndex = tab === selected ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', selected.id);
    const filter = selected.dataset.filter;
    for (const card of cards) {
      card.hidden = (filter === 'progress' && card.hasAttribute('data-blocked')) ||
        (filter === 'action' && !card.querySelector('[data-action]'));
    }
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', event => {
      const next = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      activateTab(tabs[next]);
      tabs[next].focus();
    });
  });

  function updateProgress() {
    const count = checks.filter(check => check.getAttribute('aria-checked') === 'true').length;
    progress.textContent = `${count}/${checks.length} 완료`;
  }

  for (const check of checks) {
    const key = 'launch_board_check_' + check.dataset.check;
    try {
      check.setAttribute('aria-checked', String(localStorage.getItem(key) === '1'));
    } catch {}
    check.addEventListener('click', () => {
      const checked = check.getAttribute('aria-checked') !== 'true';
      check.setAttribute('aria-checked', String(checked));
      try {
        if (checked) localStorage.setItem(key, '1');
        else localStorage.removeItem(key);
      } catch {}
      updateProgress();
    });
  }
  updateProgress();

  function showAccess(message) {
    board.hidden = true;
    access.hidden = false;
    login.hidden = true;
    retry.hidden = true;
    status.textContent = message;
  }

  async function checkAdmin() {
    const version = ++checkVersion;
    showAccess('관리자 권한을 확인하고 있어요.');
    try {
      if (!client) {
        client = await window.OjjudaGetClient();
        client.auth.onAuthStateChange((event, session) => {
          if (event === 'INITIAL_SESSION') return;
          const next = session?.user?.id ?? null;
          if (next === member) return;
          member = next;
          ++checkVersion;
          showAccess('관리자 권한을 확인하고 있어요.');
          // Run outside the authentication callback so the SDK can release its lock.
          setTimeout(checkAdmin, 0);
        });
      }
      const {data: sessionData, error: sessionError} = await client.auth.getSession();
      if (version !== checkVersion) return;
      if (sessionError) throw sessionError;
      member = sessionData.session?.user?.id ?? null;
      if (!member) {
        status.textContent = '관리자로 로그인해 주세요.';
        login.hidden = false;
        return;
      }
      const {data, error} = await client.rpc('is_admin');
      if (version !== checkVersion) return;
      if (error) throw error;
      if (data !== true) {
        status.textContent = '이 화면을 볼 수 있는 관리자 권한이 없어요.';
        return;
      }
      access.hidden = true;
      board.hidden = false;
    } catch {
      if (version !== checkVersion) return;
      status.textContent = '관리자 권한을 확인하지 못했어요.';
      retry.hidden = false;
    }
  }

  // config.js loads the shared navigation logger on production. Let these
  // links navigate normally without forwarding their clicks to that logger.
  window.addEventListener('click', event => {
    if (event.target.closest?.('main a[href]')) event.stopPropagation();
  }, true);
  retry.addEventListener('click', checkAdmin);
  window.addEventListener('pagehide', () => {
    ++checkVersion;
    board.hidden = true;
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) checkAdmin();
  });
  checkAdmin();
})();
