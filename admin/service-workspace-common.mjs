function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(label, action) {
  const value = element('button', label, 'btn');
  value.type = 'button'; value.addEventListener('click', action);
  return value;
}
async function read(query) {
  const {data, error} = await query;
  if (error) throw error;
  return data;
}

export function combinedReportCount(common, park) {
  const valid=value=>value!==null&&value!==undefined&&value!==''&&Number.isSafeInteger(Number(value))&&Number(value)>=0;
  if(!valid(common)||!valid(park))return null;
  const total=Number(common)+Number(park);
  return Number.isSafeInteger(total)?total:null;
}

export function memberActions(ctx, record) {
  const {client, rpc, mutate, renderModal, getAdminId, refresh, owner, area} = ctx;
  const controls = element('div', null, 'admin-controls'), name = record.nickname || '회원';
  const identity = {client, renderModal, userId:record.id, nickname:name, getAdminId, onSaved:refresh};
  controls.append(button('ZU 수정', () => {
    const input = window.prompt(name + '님에게 지급할 ZU를 입력하세요. 차감은 음수로 입력하세요.');
    if (input === null) return;
    const amount = Number(input), balance = Number(record.coins || 0);
    if (!Number.isSafeInteger(amount) || !amount || Math.abs(amount) > 1000000 || balance + amount < 0) {
      window.alert('보유 잔액 범위에서 1~1,000,000 ZU를 입력해 주세요.'); return;
    }
    const reason = window.prompt('작업 기록에 남길 사유를 입력하세요 (2~60자).')?.trim();
    if (!reason || reason.length < 2 || reason.length > 60) return;
    if (window.confirm(name + '님의 ZU를 ' + amount.toLocaleString('ko-KR') + '만큼 변경할까요?')) {
      void mutate(() => rpc('admin_adjust_coins', {p_user:record.id, p_delta:amount, p_reason:reason}));
    }
  }));
  if (area !== 'payment') {
    controls.append(button('닉네임 변경', () => {
      const nick = window.prompt('새 닉네임을 입력하세요.', name)?.trim();
      if (nick && nick !== name && [...nick].length <= 12 && window.confirm(name + '님의 닉네임을 ' + nick + '(으)로 변경할까요?')) void mutate(() => rpc('admin_rename_user', {p_user:record.id, p_nick:nick}));
    }), button('회원정보 수정', () => window.OjjudaAdminIdentity.open(identity)),
    button('긴급 연락처', () => window.OjjudaAdminIdentity.emergency(identity)));
    if (record.id !== owner) {
      const label = record.is_admin ? '관리자 권한 해제' : '관리자 권한 부여';
      controls.append(button(label, () => {
        if (window.confirm(name + '님에게 ' + label + '를 적용할까요? 변경 후 다른 관리자가 다시 변경할 수 있어요.')) void mutate(() => rpc('admin_set_admin', {p_user:record.id, p_on:!record.is_admin}));
      }));
    }
  }
  return controls;
}

export function renderCommon({client, container, rpc, mutate, isCurrent, service, tab, choose}) {
  const labels = {overview:'운영 요약', errors:'오류 현황', settings:'첫 방문·무료 충전 설정', words:'금칙어'};
  // 같은 화면 안에서 다시 불러와도 보고 있던 탭·검색어를 유지한다.
  const wordsView = {tab:'added', query:'', category:''};
  const heading = element('h2', labels[tab]), body = element('div'), status = element('div');
  status.setAttribute('role','status');
  container.replaceChildren(heading, status, body);
  let run = 0;
  function numberForm(parent, label, value, max, save) {
    const form = element('form', null, 'admin-controls'), input = element('input'), caption = element('label', label);
    input.type = 'number'; input.required = true; input.min = '0'; input.max = String(max);
    input.value = input.defaultValue = String(value ?? ''); caption.append(input);
    form.append(caption, element('button', '저장'));
    form.addEventListener('submit', event => { event.preventDefault(); if (form.reportValidity()) void mutate(() => save(input.valueAsNumber)); });
    parent.append(form);
  }
  async function overview(panel) {
    const [accountResult, notesResult, logsResult] = await Promise.allSettled([rpc('admin_overview'), read(client.schema('ojjuda_note').rpc('admin_overview')), rpc('admin_log_list', {p_limit:20})]);
    const account=accountResult.status==='fulfilled'?accountResult.value:null;
    const notes=notesResult.status==='fulfilled'?notesResult.value:null;
    const logs=logsResult.status==='fulfilled'?logsResult.value:null;
    const counts = {...account, reports_open: combinedReportCount(account?.reports_open, notes?.open_reports)};
    if (accountResult.status==='rejected'||notesResult.status==='rejected'||logsResult.status==='rejected'||counts.reports_open===null) {
      const note=element('p','일부 통계를 확인하지 못했어요. — 는 미확인 값이에요.');
      panel.append(note,button('다시 확인',refresh));
    }
    const dashboard = element('div');
    dashboard.innerHTML = window.OjjudaAdminNavigation.renderOverview(counts);
    panel.append(dashboard);
    if (service==='pajang') {
      panel.append(element('h3','답변에서 첫 대화까지'));
      try {
        const stats=await rpc('admin_pajang_answer_conversion');
        panel.append(element('p',stats.from+' ~ '+stats.through+' · 집계 시작 후, 단계별 회원 수'));
        const list=element('ol');
        for (const [key,label] of [['readers','답변 열람'],['senders','신호 보냄'],['matched','서로 신호'],['chatted','첫 대화']]) {
          list.append(element('li',label+' '+Number(stats[key]).toLocaleString('ko-KR')+'명'));
        }
        panel.append(list);
      } catch {
        panel.append(element('p','대화 통계를 불러오지 못했어요.'));
      }
    }
    panel.append(element('h3','최근 관리자 기록'));
    if(logsResult.status==='rejected') panel.append(element('p','작업 기록을 불러오지 못했어요.'));
    else if(!logs?.length) panel.append(element('p','최근 작업 기록이 없어요.'));
    for (const log of logs || []) panel.append(element('p', [log.created_at, log.admin_nick, log.action, log.target_nick, log.reason].filter(Boolean).join(' · ')));
    panel.append(button('전체 기록', () => choose('activity')));
  }
  async function errors(panel) {
    const records = await rpc('admin_errors');
    if (!records?.length) panel.append(element('p','오류 기록이 없어요.'));
    for (const entry of records || []) {
      const item = element('details');
      item.append(element('summary',entry.message), element('p',[entry.created_at,entry.nickname,entry.screen,entry.app_version].filter(Boolean).join(' · ')),
        element('pre',entry.stack), element('small',entry.user_agent));
      panel.append(item);
    }
  }
  async function settings(panel) {
    const rows = await read(client.from('app_config').select('key,value'));
    const config = Object.fromEntries(rows.map(row => [row.key,row.value]));
    numberForm(panel, '첫 방문 선물 (ZU)', config.first_visit_ju, 1000000, amount => rpc('admin_set_first_visit_ju',{p_amount:amount}));
    const free = config.beta_free_charge !== false;
    panel.append(element('p','무료 충전 ' + (free ? '사용 중' : '중지됨')), button(free ? '무료 충전 끄기' : '무료 충전 켜기', () => {
      if (window.confirm('무료 충전 설정을 변경할까요?')) void mutate(() => rpc('admin_set_config',{cfg_key:'beta_free_charge',cfg_value:!free}));
    }));
    numberForm(panel, '1인 하루 충전 횟수', config.beta_charge_daily_limit ?? 5, 100, amount => rpc('admin_set_config',{cfg_key:'beta_charge_daily_limit',cfg_value:amount}));
  }
  async function words(panel) {
    const [added, exceptions, base] = await Promise.all([
      read(client.from('banned_words').select('word,category').order('category').order('word')),
      read(client.from('banned_allow').select('phrase').order('phrase')), read(client.from('banned_base').select('word,active').order('word'))]);
    const categories = {profanity:'욕설', sexual:'음란', drugs:'마약', etc:'기타'};
    const categoryName = value => categories[value] || '기타';
    const view = wordsView;
    if (!['added', 'base', 'exceptions'].includes(view.tab)) view.tab = 'added';

    function form(parent, title, label, max, action, extra, placeholder) {
      const box = element('form', null, 'word-form');
      const row = element('div', null, 'word-form-row');
      const field = element('input'), caption = element('label', title);
      field.required = true; field.maxLength = max; field.placeholder = placeholder || '';
      caption.append(field);
      row.append(caption);
      if (extra) {
        const category = element('label', '분류');
        category.className = 'word-form-cat';
        category.append(extra);
        row.append(category);
      }
      row.append(element('button', label));
      box.append(row);
      box.addEventListener('submit', event => {
        event.preventDefault();
        const text = field.value.trim();
        if (!text) return;
        action(text);
        field.value = '';
      });
      parent.append(box);
      return box;
    }

    const forms = element('section', null, 'word-forms');
    panel.append(forms);

    const preview = element('output', null, 'word-preview');
    const checker = form(forms, '문장 검사', '검사', 80, text => {
      preview.textContent = window.OjjudaWordMask.maskText(text, {
        words: added.map(row => row.word).concat(base.filter(row => row.active).map(row => row.word)),
        allow: exceptions.map(row => row.phrase)
      });
    }, null, '검사할 문장을 입력하세요');
    checker.append(preview);
    forms.append(checker);

    const category = element('select');
    category.setAttribute('aria-label', '금칙어 분류');
    for (const [id, name] of Object.entries(categories)) category.add(new Option(name, id));
    forms.append(form(forms, '금칙어 추가', '추가', 30, word => void mutate(() => rpc('admin_banned_add', {p_word: word, p_category: category.value})), category, '추가할 단어'));
    forms.append(form(forms, '예외 단어 추가', '추가', 40, phrase => void mutate(() => rpc('admin_allow_add', {p_phrase: phrase})), null, '예외로 둘 단어·문장'));

    const filters = element('div', null, 'word-filters');
    const searchLabel = element('label', '찾기');
    const search = element('input');
    search.type = 'search'; search.placeholder = '단어 검색'; search.value = view.query;
    searchLabel.append(search);
    const categoryLabel = element('label', '분류');
    const categoryFilter = element('select');
    categoryFilter.add(new Option('전체', ''));
    for (const [id, name] of Object.entries(categories)) categoryFilter.add(new Option(name, id));
    categoryFilter.add(new Option('분류 없음(기본 목록)', '__none'));
    categoryFilter.value = view.category;
    categoryLabel.append(categoryFilter);
    filters.append(searchLabel, categoryLabel);
    panel.append(filters);

    const tabBar = element('div', null, 'word-tabs');
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', '금칙어 목록');
    const tabs = [
      ['added', '추가한 금칙어', added.length],
      ['base', '기본 금칙어', base.length],
      ['exceptions', '예외 단어', exceptions.length]
    ].map(([id, name, count]) => {
      const tab = element('button', name + ' ' + count);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(view.tab === id));
      tab.tabIndex = view.tab === id ? 0 : -1;
      tab.onclick = () => {view.tab = id; draw();};
      tabBar.append(tab);
      return tab;
    });
    panel.append(tabBar);

    const listStatus = element('p', null, 'word-status');
    listStatus.setAttribute('role', 'status');
    const list = element('ul', null, 'word-list');
    panel.append(listStatus, list);

    function entries() {
      if (view.tab === 'added') return added.map(row => ({key: row.word, word: row.word, category: row.category, kind: 'added'}));
      if (view.tab === 'base') return base.map(row => ({key: row.word, word: row.word, active: row.active, kind: 'base'}));
      return exceptions.map(row => ({key: row.phrase, word: row.phrase, category: null, kind: 'exception'}));
    }

    function draw() {
      const query = view.query.trim().toLocaleLowerCase('ko-KR');
      const selected = view.category;
      const rows = entries().filter(row => {
        if (query && !row.word.toLocaleLowerCase('ko-KR').includes(query)) return false;
        if (!selected) return true;
        if (selected === '__none') return !row.kind.startsWith('added') || !categories[row.category];
        return row.kind === 'added' && row.category === selected;
      });
      tabs.forEach((tab, index) => {
        const on = tab.getAttribute('role') === 'tab' && index === ['added', 'base', 'exceptions'].indexOf(view.tab);
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
      });
      list.replaceChildren();
      if (!rows.length) {
        listStatus.textContent = '';
        list.append(element('li', '조건에 맞는 단어가 없어요.', 'word-empty'));
        return;
      }
      listStatus.textContent = rows.length + '개';
      for (const row of rows) {
        const item = element('li', null, 'word-row');
        const main = element('div', null, 'word-main');
        main.append(element('strong', row.word));
        if (row.kind === 'added') {
          main.append(element('span', categoryName(row.category), 'word-badge'));
        } else if (row.kind === 'base') {
          main.append(element('span', row.active ? '켜짐' : '꺼짐', 'word-badge ' + (row.active ? 'on' : 'off')));
        } else {
          main.append(element('span', '예외', 'word-badge allow'));
        }
        const action = element('button', row.kind === 'base' ? (row.active ? '끄기' : '켜기') : '삭제', 'word-action');
        action.type = 'button';
        action.onclick = () => {
          const question = row.kind === 'added' ? '"' + row.word + '" 금칙어를 삭제할까요?'
            : row.kind === 'base' ? '"' + row.word + '" 기본 금칙어를 ' + (row.active ? '끌까요? 끄면 검사에서 빠져요.' : '켤까요?')
            : '"' + row.word + '" 예외 단어를 삭제할까요?';
          if (!window.confirm(question)) return;
          if (row.kind === 'added') void mutate(() => rpc('admin_banned_remove', {p_word: row.word}));
          else if (row.kind === 'base') void mutate(() => rpc('admin_base_toggle', {p_word: row.word, p_active: !row.active}));
          else void mutate(() => rpc('admin_allow_remove', {p_phrase: row.word}));
        };
        item.append(main, action);
        list.append(item);
      }
    }

    search.addEventListener('input', () => {view.query = search.value; draw();});
    categoryFilter.addEventListener('change', () => {view.category = categoryFilter.value; draw();});
    draw();
  }
  async function refresh() {
    const ticket=++run, fragment=document.createDocumentFragment();
    status.textContent='불러오는 중이에요.';
    if(!body.childElementCount){
      const skeleton=element('div',null,'oj-skeleton admin-status-skeleton');skeleton.setAttribute('aria-hidden','true');
      skeleton.append(element('span'),element('span'),element('span'));status.append(skeleton);
    }
    try {
      await ({overview,errors,settings,words})[tab](fragment);
      if(isCurrent() && ticket===run){ body.replaceChildren(fragment);status.textContent=''; }
    } catch {
      if(isCurrent() && ticket===run) status.replaceChildren('불러오지 못했어요. ',button('다시 확인',refresh));
    }
  }
  void refresh();
  return {refresh, destroy(){++run;}, hasDraft:()=>[...body.querySelectorAll('input')].some(field=>field.value!==field.defaultValue)};
}
