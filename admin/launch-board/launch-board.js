(() => {
  'use strict';

  const access = document.getElementById('access');
  const status = document.getElementById('access-status');
  const login = document.getElementById('login');
  const retry = document.getElementById('retry');
  const board = document.getElementById('launch-board');
  const boardStatus = document.getElementById('board-status');
  const dates = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short'
  });
  let client;
  let member;
  let checkVersion = 0;
  let boardVersion = 0;
  let checkState = {};

  function showBoardStatus(message) {
    if (!boardStatus) return;
    boardStatus.textContent = message;
    boardStatus.hidden = !message;
  }

  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
  };

  // 서버(launch_board_state)가 있으면 그 값으로, 없으면 HTML에 든 스냅샷을 그대로 보여 준다.
  function checked(name) {
    if (Object.hasOwn(checkState, name)) return checkState[name] === true;
    try { return localStorage.getItem('launch_board_check_' + name) === '1'; } catch { return false; }
  }

  function checkbox(name, title, detail) {
    const button = node('button');
    button.type = 'button';
    button.setAttribute('role', 'checkbox');
    button.setAttribute('aria-checked', String(checked(name)));
    button.setAttribute('aria-labelledby', name + '-title');
    button.setAttribute('aria-describedby', name + '-detail');
    const t = node('span', title); t.id = name + '-title';
    const d = node('small', detail); d.id = name + '-detail';
    button.append(t, d);
    button.addEventListener('click', () => {
      const next = button.getAttribute('aria-checked') !== 'true';
      button.setAttribute('aria-checked', String(next));
      checkState[name] = next;
      updateProgress();
      // 오프라인에서도 방금 누른 상태를 유지하고, 서버에는 이어서 저장한다.
      try {
        if (next) localStorage.setItem('launch_board_check_' + name, '1');
        else localStorage.removeItem('launch_board_check_' + name);
      } catch {}
      if (!client) return;
      client.rpc('launch_board_check_set', {p_name: name, p_done: next}).then(({error}) => {
        if (error) showBoardStatus('체크 상태를 서버에 저장하지 못했어요. 이 화면에만 임시로 표시됩니다.');
      });
    });
    const item = node('li');
    item.append(button);
    return item;
  }

  function updateProgress() {
    const progress = document.getElementById('check-progress');
    if (!progress) return;
    const checks = [...board.querySelectorAll('[role="checkbox"]')];
    const count = checks.filter(check => check.getAttribute('aria-checked') === 'true').length;
    progress.textContent = `${count}/${checks.length} 완료`;
  }

  function timestamp(value) {
    const time = new Date(value);
    if (!Number.isFinite(time.getTime())) return '최근';
    return dates.format(time) + ' KST';
  }

  function render(state) {
    const {label, copy} = window.OjjudaServiceDisplay;
    const apps = Array.isArray(state.apps) ? state.apps : [];
    const metrics = Array.isArray(state.metrics) ? state.metrics : [];
    const checks = Array.isArray(state.checks) ? state.checks : [];
    board.replaceChildren();

    const snap = node('p');
    snap.className = 'snapshot';
    const time = node('time', timestamp(state.snapshot_at));
    if (state.snapshot_at) time.dateTime = state.snapshot_at;
    snap.append(time, document.createTextNode(' 기준'));
    board.append(snap);

    const dl = node('dl', null, 'metrics');
    dl.setAttribute('aria-label', '출시 요약');
    for (const metric of metrics) {
      const card = node('div', null, 'card');
      card.append(node('dt', copy(metric.label)), node('dd', copy(metric.value), 'metric-value'),
        node('dd', copy(metric.note), 'muted'));
      dl.append(card);
    }
    board.append(dl);

    const section = node('section');
    section.setAttribute('aria-labelledby', 'apps-title');
    const title = node('h2', '앱별 출시 현황'); title.id = 'apps-title';
    const tabs = node('div', null, 'tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', '앱 상태 필터');
    const grid = node('div', null, 'app-grid');
    grid.id = 'apps';
    grid.setAttribute('role', 'tabpanel');
    grid.setAttribute('tabindex', '0');
    const progress = apps.filter(app => !app.blocked).length;
    const action = apps.filter(app => (app.tasks || []).some(task => task.action)).length;
    const tabList = [
      ['all', `전체(${apps.length})`],
      ['progress', `진행 중(${progress})`],
      ['action', `조치 필요(${action})`]
    ].map(([filter, label], index) => {
      const button = node('button', label);
      button.type = 'button';
      button.id = 'tab-' + filter;
      button.setAttribute('role', 'tab');
      button.dataset.filter = filter;
      button.setAttribute('aria-selected', String(index === 0));
      button.tabIndex = index === 0 ? 0 : -1;
      button.setAttribute('aria-controls', 'apps');
      return button;
    });
    tabs.append(...tabList);
    grid.setAttribute('aria-labelledby', tabList[0].id);

    for (const app of apps) {
      const card = node('article', null, 'card app');
      if (app.blocked) card.dataset.blocked = '1';
      const head = node('header');
      head.append(node('h3', label(app.name)), node('span', app.badge, 'badge ' + (app.kind || '')));
      card.append(head);
      if (app.package) card.append(node('p', app.package, 'package'));
      const chips = node('ul', null, 'chips');
      chips.setAttribute('aria-label', '버전 및 주요 정보');
      (app.chips || []).forEach((text, index) => {
        const chip = node('li', copy(text));
        if ((app.warn || []).includes(index)) chip.className = 'warning';
        chips.append(chip);
      });
      card.append(chips);
      if (app.desc) card.append(node('p', copy(app.desc)));
      if ((app.tasks || []).length) {
        card.append(node('h4', '지금 할 일'));
        const list = node('ul', null, 'tasks');
        for (const task of app.tasks) {
          const item = node('li');
          if (task.action) {
            item.dataset.action = '1';
            item.append(node('strong', '조치', 'action-label'), document.createTextNode(' ' + copy(task.text)));
          } else item.textContent = copy(task.text);
          list.append(item);
        }
        card.append(list);
      }
      grid.append(card);
    }
    section.append(title, tabs, grid);
    board.append(section);

    const checkSection = node('section', null, 'card checklist');
    checkSection.setAttribute('aria-labelledby', 'checklist-title');
    const checkHead = node('header');
    const checkTitle = node('h2', '운영 체크리스트'); checkTitle.id = 'checklist-title';
    const progressLabel = node('span', null, 'check-progress'); progressLabel.id = 'check-progress';
    progressLabel.setAttribute('role', 'status');
    checkHead.append(checkTitle, progressLabel);
    const list = node('ul');
    for (const check of checks) list.append(checkbox(check.name, copy(check.title), copy(check.detail)));
    checkSection.append(checkHead, list);
    board.append(checkSection);

    let active = 'all';
    function sync() {
      for (const tab of tabList) {
        const on = tab.dataset.filter === active;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
      }
      grid.setAttribute('aria-labelledby', tabList.find(tab => tab.dataset.filter === active)?.id || '');
      for (const card of grid.querySelectorAll('.app')) {
        card.hidden = (active === 'progress' && card.hasAttribute('data-blocked')) ||
          (active === 'action' && !card.querySelector('[data-action]'));
      }
    }
    tabList.forEach((tab, index) => {
      tab.addEventListener('click', () => { active = tab.dataset.filter; sync(); });
      tab.addEventListener('keydown', event => {
        const next = {
          ArrowLeft: (index + tabList.length - 1) % tabList.length,
          ArrowRight: (index + 1) % tabList.length,
          Home: 0,
          End: tabList.length - 1
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        active = tabList[next].dataset.filter;
        sync();
        tabList[next].focus();
      });
    });
    sync();
    updateProgress();
  }

  // DB에 저장된 현황이 없을 때는 HTML 스냅샷의 체크박스에 서버 상태를 입힌다.
  function applyStaticChecks() {
    showBoardStatus('서버에 저장된 현황이 없어 내장 스냅샷을 보여 줄게요.');
    for (const check of board.querySelectorAll('[role="checkbox"]')) {
      const name = check.dataset.check;
      if (!name) continue;
      check.setAttribute('aria-checked', String(checked(name)));
      if (check.dataset.bound === '1') continue;
      check.dataset.bound = '1';
      check.addEventListener('click', () => {
        const next = check.getAttribute('aria-checked') !== 'true';
        check.setAttribute('aria-checked', String(next));
        checkState[name] = next;
        updateProgress();
        try {
          if (next) localStorage.setItem('launch_board_check_' + name, '1');
          else localStorage.removeItem('launch_board_check_' + name);
        } catch {}
        client?.rpc('launch_board_check_set', {p_name: name, p_done: next});
      });
    }
    updateProgress();
  }

  async function loadBoard(version) {
    const ticket = ++boardVersion;
    try {
      const {data, error} = await client.rpc('launch_board_read');
      if (version !== checkVersion || ticket !== boardVersion) return;
      if (error) {
        showBoardStatus('서버 현황을 불러오지 못해 내장 스냅샷을 보여 줄게요.');
        return;
      }
      checkState = data?.checks && typeof data.checks === 'object' ? data.checks : {};
      if (data?.state) {
        showBoardStatus('');
        render(data.state);
      } else applyStaticChecks();
      if (data?.state) updateProgress();
    } catch {
      if (version === checkVersion) status.textContent = '서버 현황을 불러오지 못해 내장 스냅샷을 보여 줄게요.';
    }
  }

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
      retry.hidden = true;
      board.hidden = false;
      showBoardStatus('');
      await loadBoard(version);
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
    ++boardVersion;
    board.hidden = true;
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) checkAdmin();
  });
  checkAdmin();
})();
