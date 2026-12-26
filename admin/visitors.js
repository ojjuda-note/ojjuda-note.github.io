/* Administrator-only aggregate statistics. No individual browsing history is exposed. */
(() => {
  'use strict';
  const el = (tag, text, cls = '') => {
    const node = document.createElement(tag); node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const number = value => Number(value).toLocaleString('ko-KR');
  const validCount = value => (typeof value === 'number' || typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value))
    && Number.isSafeInteger(Number(value)) && Number(value) >= 0;
  const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0,10) === value;
  const validRows = (rows, key, countKey, pattern = /^[a-z][a-z0-9_]{0,63}$/, allowIdentical = false) => {
    if (!Array.isArray(rows)) return false;
    const seen = new Map();
    return rows.every(row => {
      if (!row || typeof row[key] !== 'string' || !pattern.test(row[key]) || !validCount(row[countKey])) return false;
      if (seen.has(row[key])) return allowIdentical && seen.get(row[key]) === Number(row[countKey]);
      seen.set(row[key],Number(row[countKey]));return true;
    });
  };
  const assertValid = valid => { if (!valid) throw Error('invalid_statistics_section'); };
  const sourceLabels = Object.freeze({ direct:'직접 방문',naver:'네이버 검색',google:'구글 검색',
    search:'기타 검색',social:'SNS·메신저',external:'외부 사이트',internal:'사이트 내부',campaign:'캠페인' });
  const featureLabels = Object.freeze({
    agit:'오쭈다 라운지',arcade:'오락실',park:'오쭈다 마음',pajang:'오쭈다 소개팅',settings:'설정',portal:'첫 화면',
    group:'그룹',restaurants:'인증맛집',festival:'축제일정',biorhythm:'바이오리듬',fortune:'오늘의 운세',
    fanpages:'팬페이지 · 이전 서비스',tarot:'타로 · 이전 서비스',saju:'사주 · 이전 서비스',game_ant:'개미 게임',
    game_chacha_rush:'차차 러시',game_solitaire:'솔리테어',game_archery:'바람의 궁수',
    game_sacheonseong:'사천성',game_mines:'지뢰찾기',game_saetbyeol:'새별',
    game_mole:'두더지 잡기',game_runner:'달리기',game_stacker:'탑 쌓기',
    game_breakout:'벽돌깨기',game_spot:'틀린그림찾기',game_screw:'나사 풀기',
    game_bang:'뱅',game_tank:'탱크게임',game_tour:'오쭈다 투어',
    game_ttang:'땅따먹기',game_janggi:'장기',game_chess:'체스',
    game_billiards:'당구',game_matgo:'막고',game_poker:'포커',
    game_roulette:'룰렛',game_photo_ttang:'포토땅따먹기',game_other:'기타 게임'
  });
  const guestBoardLabels = Object.freeze({park:'오쭈다 마음 카드',group:'그룹',restaurants:'인증맛집',fanpages:'팬페이지 · 이전 서비스'});
  const agitDetailLabels = Object.freeze({
    agit_stamp:'방문 도장',agit_mission:'오늘의 미션',agit_recommended_game:'오늘의 추천게임',
    agit_group:'그룹',agit_festival:'축제 일정',agit_restaurants:'인증맛집',agit_fanpages:'팬페이지 · 이전 서비스'
  });
  const arcadeDetailLabels = Object.freeze(Object.fromEntries(Object.entries(featureLabels)
    .filter(([key]) => key.startsWith('game_')).map(([key,label]) => ['arcade_' + key,label])));
  const chart = (title, subtitle, rows, kind, labels) => {
    const card = el('section', undefined, 'visitor-chart-card');
    card.append(el('h4', title), el('p', subtitle, 'visitor-chart-subtitle'));
    const scroll = el('div', undefined, 'visitor-chart-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('aria-label', `${title} 그래프 · 좌우로 이동 가능`);
    const content = el('div', undefined, `visitor-chart-bars is-${kind}`);
    const max = Math.max(1, ...rows.map(row => Number(row.visits)));
    content.setAttribute('role','img');
    content.setAttribute('aria-label', `${title}: ${rows.map((row,i) => `${labels[i]} ${number(row.visits)}회`).join(', ')}`);
    rows.forEach((row,i) => {
      const col = el('div', undefined, 'visitor-chart-col');
      const count = el('span', Number(row.visits) ? number(row.visits) : '', 'visitor-chart-value');
      const track = el('div', undefined, 'visitor-chart-track');
      const bar = el('div', undefined, 'visitor-chart-fill');
      bar.style.height = `${100 * Number(row.visits) / max}%`;
      track.title = `${labels[i]} · ${number(row.visits)}회`;
      track.append(bar);
      const name = el('span', kind === 'weekday' || kind === 'date' && i % 3 === 0 || kind === 'hour' && i % 3 === 0 ? labels[i] : '', 'visitor-chart-label');
      col.append(count,track,name); content.append(col);
    });
    if (rows.every(row => Number(row.visits) === 0)) {
      card.append(el('p', '아직 집계된 기록이 없어요.', 'visitor-chart-empty'));
    }
    scroll.append(content); card.append(scroll); return card;
  };
  const horizontalChart = (title, subtitle, rows, key, labelMap, options = {}) => {
    const card = el('section', undefined, 'visitor-chart-card');
    card.append(el('h4', title), el('p', subtitle, 'visitor-chart-subtitle'));
    if (!rows.length || !options.showZeroRows && rows.every(row => Number(row[key]) === 0)) {
      card.append(el('p', '아직 집계된 기록이 없어요.', 'visitor-empty')); return card;
    }
    const list = el('div', undefined, 'visitor-rank-list');
    const max = Math.max(1,...rows.map(row => Number(row[key])));
    rows.forEach(row => {
      const item = el('div', undefined, 'visitor-rank-row');
      if (row.feature) item.dataset.feature = row.feature;
      if (row.detail) item.dataset.detail = row.detail;
      const code = row.feature || row.source || row.detail;
      const label = Object.hasOwn(labelMap,code) ? labelMap[code] : `이름 확인 필요 · ${code}`;
      const top = el('div',undefined,'visitor-rank-top');
      top.append(el('span',label),el('strong',`${number(row[key])}회`));
      const track = el('div',undefined,'visitor-rank-track');
      const fill = el('div',undefined,'visitor-rank-fill');
      fill.style.width = `${100 * Number(row[key]) / max}%`;
      track.append(fill); item.append(top,track); list.append(item);
    });
    card.append(list);
    const unknown = rows.filter(row => !Object.hasOwn(labelMap,row.feature || row.source || row.detail));
    if (unknown.length) card.append(el('p',`이름이 등록되지 않은 항목 ${unknown.length}개가 있어요. 집계 횟수는 그대로 표시합니다.`,'visitor-note visitor-unknown-features'));
    return card;
  };
  function fortuneTotals(data, today, products = ['tarot', 'saju'], startKey = 'started_at') {
    // This optional data has its own validation. Older servers or one malformed
    // product report must not hide the existing site-wide statistics.
    const todayTime = /^\d{4}-\d{2}-\d{2}$/.test(today || '') ? Date.parse(today + 'T00:00:00Z') : NaN;
    const started = typeof data?.[startKey] === 'string' ? Date.parse(data[startKey]) : NaN;
    if (!Number.isFinite(todayTime) || !Number.isFinite(started) || !Array.isArray(data?.daily) || data.daily.length !== 30) return null;
    const startParts = new Intl.DateTimeFormat('en', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date(started));
    const startDay = ['year', 'month', 'day'].map(type => startParts.find(part => part.type === type).value).join('-');
    const safeCount = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
    if (startDay > today || new Date(todayTime).toISOString().slice(0, 10) !== today || !data.daily.every((row, i) => row
      && row.period === new Date(todayTime - (29 - i) * 86400000).toISOString().slice(0, 10)
      && products.every(product => row.period < startDay
        ? row[product] === (product === 'biorhythm' ? null : 0)
        : safeCount(row[product])))) return null;
    const totals = Object.fromEntries(products.map(product => [product, 0]));
    for (const row of data.daily) if (row.period >= startDay) {
      for (const product of products) totals[product] += row[product];
    }
    if (!products.every(product => safeCount(totals[product]))) return null;
    const startLabel = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric'
    }).format(new Date(started));
    return { startLabel, rows: products.map(feature => ({ feature, uses: totals[feature] })) };
  }
  function featureChart(data) {
    const fortune = fortuneTotals(data.fortune_visits, data.today_date);
    const biorhythm = fortuneTotals(data.fortune_visits, data.today_date, ['biorhythm'], 'biorhythm_started_at');
    const pajang = data.pajang_visits;
    const hasPajang = typeof pajang?.started_at === 'string' && Number.isFinite(Date.parse(pajang.started_at))
      && Date.parse(pajang.started_at) <= Date.parse(data.today_date + 'T23:59:59.999+09:00')
      && typeof pajang.uses === 'number' && validCount(pajang.uses);
    // Dedicated product/PaJang totals require their collection metadata. Generic
    // rows cannot stand in for an absent report or include pre-collection visits.
    // Every other valid feature, including newly introduced keys, remains visible.
    const features = new Map(data.features.filter(row => !['tarot', 'saju', 'biorhythm', 'pajang'].includes(row.feature))
      .map(row => [row.feature, { feature: row.feature, uses: Number(row.uses) }]));
    if (fortune) for (const row of fortune.rows) features.set(row.feature, row);
    if (biorhythm) for (const row of biorhythm.rows) features.set(row.feature, row);
    if (hasPajang) features.set('pajang', { feature: 'pajang', uses: pajang.uses });
    const rows = [...features.values()].sort((a, b) => b.uses - a.uses
      || (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0));
    const card = horizontalChart('많이 선택한 기능', '최근 30일 · 브라우저당 기능별 하루 1회',
      rows, 'uses', featureLabels, { showZeroRows: hasPajang || !!fortune || !!biorhythm });
    card.dataset.chart = 'features';
    for (const [key, label, report] of [['fortune', '타로·사주 (이전 서비스)', fortune], ['biorhythm', '바이오리듬', biorhythm]]) {
      const note = el('p', report ? `${label}: ${report.startLabel}부터 집계 · 이전 방문 제외`
        : `${label} 방문 집계를 아직 불러오지 못했어요. 새로고침해 주세요.`, 'visitor-note visitor-feature-note');
      note.dataset.collection = key;
      card.append(note);
    }
    return card;
  }
  function renderInsights(host, data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('invalid_site_usage_statistics');
    host.replaceChildren(el('h3','사이트 방문·이용 분석'));
    host.append(el('p','방문은 브라우저 기준 하루 1회만 집계합니다. 시간은 한국 시간이며 개인정보·개별 방문 기록은 표시하지 않습니다.','visitor-note'));
    if (validDay(data.today_date) && typeof data.started_at === 'string' && Number.isFinite(Date.parse(data.started_at))
        && ['today','month','total'].every(key => validCount(data[key]))) {
      const summary = el('div',undefined,'visitor-cards visitor-site-cards');
      for (const [label,key] of [['오늘','today'],['이번 달','month'],['집계 이후','total']]) {
        const card = el('div',undefined,'visitor-card');
        card.append(el('span',label),el('strong',`${number(data[key])}회`),el('small','일별 브라우저 방문 합계'));summary.append(card);
      }
      host.append(summary);
      const start = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric'}).format(new Date(data.started_at));
      host.append(el('p',`${start}부터 수집 · 실제 사람 수나 페이지 조회수와 다를 수 있어요.`, 'visitor-note'));
    } else {
      const error = el('p','방문 합계를 확인하지 못했어요. 새로고침해 주세요.','visitor-status visitor-summary-error');
      error.setAttribute('role','alert');host.append(error);
    }
    const grid = el('div',undefined,'visitor-chart-grid');
    const add = (title,key,render) => {
      let card;
      try { card = render(); }
      catch {
        card = el('section',undefined,'visitor-chart-card visitor-chart-error');
        const error = el('p','이 통계를 확인하지 못했어요. 새로고침해 주세요.','visitor-status');error.setAttribute('role','alert');
        card.append(el('h4',title),error);
      }
      card.dataset.chart = key;grid.append(card);
    };
    add('날짜별 방문','daily',() => {
      assertValid(validDay(data.today_date) && Array.isArray(data.daily) && data.daily.length === 30
        && data.daily.every((row,i) => row && validDay(row.period) && validCount(row.visits)
          && row.period === new Date(Date.parse(data.today_date + 'T00:00:00Z') - (29-i)*86400000).toISOString().slice(0,10)));
      return chart('날짜별 방문','최근 30일 · 아래 그래프는 옆으로 넘길 수 있어요.',data.daily,'date',data.daily.map(row => row.period.slice(5).replace('-','.')));
    });
    add('시간별 방문','hourly',() => {
      assertValid(Array.isArray(data.hourly) && data.hourly.length === 24
        && data.hourly.every((row,i) => row && validCount(row.hour) && Number(row.hour) === i && validCount(row.visits)));
      return chart('시간별 방문','오늘 · 0시부터 23시까지',data.hourly,'hour',data.hourly.map(row => `${row.hour}시`));
    });
    add('요일별 방문','weekday',() => {
      assertValid(Array.isArray(data.weekday) && data.weekday.length === 7
        && data.weekday.every((row,i) => row && validCount(row.day) && Number(row.day) === i+1 && validCount(row.visits)));
      return chart('요일별 방문','최근 30일 합계',data.weekday,'weekday',['월','화','수','목','금','토','일']);
    });
    add('많이 선택한 기능','features',() => {assertValid(validRows(data.features,'feature','uses',undefined,true));return featureChart(data);});
    add('유입 경로','sources',() => {assertValid(validRows(data.sources,'source','visits'));return horizontalChart('유입 경로','최근 30일 · 방문 시 분류된 경로',data.sources,'visits',sourceLabels);});
    add('비회원 인기 게임','guest-games',() => {assertValid(validRows(data.guest_games,'feature','uses',/^game_[a-z0-9_]{1,58}$/));return horizontalChart('비회원 인기 게임','최근 30일 · 로그인하지 않은 브라우저당 하루 1회',data.guest_games,'uses',featureLabels);});
    add('비회원 인기 게시판','guest-boards',() => {assertValid(validRows(data.guest_boards,'feature','uses'));return horizontalChart('비회원 인기 게시판','최근 30일 · 게시판 진입 선택 기준',data.guest_boards,'uses',guestBoardLabels);});
    add('오쭈다 라운지 · 세부 항목','agit-details',() => {assertValid(validRows(data.agit_details,'detail','uses',/^agit_[a-z0-9_]{1,58}$/));return horizontalChart('오쭈다 라운지 · 세부 항목','방문 도장, 미션, 추천게임, 생활 메뉴 · 최근 30일',data.agit_details,'uses',agitDetailLabels);});
    add('오락실 · 게임별','arcade-details',() => {assertValid(validRows(data.arcade_details,'detail','uses',/^arcade_game_[a-z0-9_]{1,51}$/));return horizontalChart('오락실 · 게임별','각 게임 선택 횟수 · 최근 30일 · 브라우저당 하루 1회',data.arcade_details,'uses',arcadeDetailLabels);});
    host.append(grid);
  }
  function renderCampaigns(host, data) {
    const channels = {threads:'스레드',naver:'네이버',instagram:'인스타그램',facebook:'페이스북',
      youtube:'유튜브',tiktok:'틱톡',kakao:'카카오',x:'X',google:'구글',other:'기타'};
    const metrics = ['visits','signup_starts','confirmed_signups'];
    if (data?.model !== 'session24h-confirm7d' || !Number.isFinite(Date.parse(data.started_at))
        || !/^\d{4}-\d{2}-\d{2}$/.test(data.date_from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(data.date_to || '')
        || !metrics.every(key => validCount(data.totals?.[key])) || !Array.isArray(data.rows) || data.rows.length>100
        || !data.rows.every(row => Object.hasOwn(channels,row.source) && ['social','blog','video','search','referral','organic','paid','other'].includes(row.medium)
          && /^[a-z][a-z0-9_-]{0,63}$/.test(row.campaign || '') && /^[a-z][a-z0-9_-]{0,63}$/.test(row.content || '')
          && metrics.every(key => validCount(row[key])))) throw Error('invalid_campaign_statistics');
    host.replaceChildren(el('h3','홍보 글별 가입'));
    const start = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric'}).format(new Date(data.started_at));
    host.append(el('p',`${start}부터 측정 · 최근 30일에 유입된 방문 기준`, 'visitor-note'));
    const cards = el('div',undefined,'visitor-cards');
    for (const [key,label,unit] of [['visits','홍보 링크 방문','회'],['signup_starts','가입 화면 시작','회'],['confirmed_signups','가입 확인 완료','계정']]) {
      const card=el('div',undefined,'visitor-card');
      card.append(el('span',label),el('strong',number(data.totals[key])+unit));cards.append(card);
    }
    host.append(cards,el('p','같은 탭의 유효한 홍보 링크를 24시간 연결하고, 새 계정의 이메일 확인이 7일 안에 끝나면 완료로 셉니다. 기존 회원의 로그인은 제외합니다.','visitor-note'));
    host.append(el('p','방문은 사람 수가 아니며 회원 총계와 다릅니다. 태그 없는 과거 글, 추적 방지 설정, 다른 기기·탭의 가입은 연결되지 않을 수 있어요.','visitor-note'));
    if (!data.rows.length) { host.append(el('p','아직 측정된 홍보 링크 방문이 없어요.','visitor-empty')); return; }
    const wrap=el('div',undefined,'visitor-table-wrap');wrap.tabIndex=0;wrap.setAttribute('aria-label','홍보 글별 방문과 가입 통계');
    const table=el('table');table.append(el('caption',`${data.date_from} ~ ${data.date_to} 홍보 유입별 가입`));
    const head=el('thead'),hr=el('tr');
    for(const title of ['채널','캠페인','게시글','방문','가입 시작','확인 완료']) { const th=el('th',title);th.scope='col';hr.append(th); }
    head.append(hr);const body=el('tbody');
    for(const row of data.rows) {
      const tr=el('tr'),name=el('th',channels[row.source]+(row.medium==='blog'?' 블로그':''));name.scope='row';
      tr.append(name,el('td',row.campaign),el('td',row.content==='unlabeled'?'게시글 미지정':row.content),
        ...metrics.map(key => el('td',number(row[key]))));body.append(tr);
    }
    table.append(head,body);wrap.append(table);host.append(wrap);
    if(data.truncated===true)host.append(el('p','표는 상위 100개 글입니다. 위 합계에는 나머지 글도 포함합니다.','visitor-note'));
  }
  function mount({ container, client, getAdminId, isCurrent = () => container.isConnected }) {
    const owner = getAdminId?.();
    let disposed = false, request = 0, subscription;
    const current = () => !disposed && isCurrent() && !!owner && getAdminId?.() === owner;
    const section = el('section', undefined, 'visitor-stats');
    section.setAttribute('aria-label', '방문·이용 통계');
    const header = el('div', undefined, 'visitor-heading');
    const heading = el('h3', '방문·이용 통계');
    heading.title = '시간·요일·날짜별 방문과 기능 이용을 한국 시간 기준으로 확인합니다.';
    const refreshButton = el('button', '새로고침', 'btn sm'); refreshButton.type = 'button';
    header.append(heading, refreshButton);
    const status = el('p', '', 'visitor-status'); status.setAttribute('role', 'status'); status.hidden = true;
    const body = el('div', undefined, 'visitor-body');
    const legacy = el('details', undefined, 'visitor-history visitor-legacy');
    legacy.append(el('summary', '비회원 방문 기록 · 기존 집계'),
      el('p', '로그인하지 않은 방문만 따로 집계했던 기록입니다. 새 사이트 전체 방문 통계와 집계 기준이 달라요.', 'visitor-note'),
      body);
    const insights = el('section', undefined, 'visitor-insights');
    insights.setAttribute('aria-label','사이트 방문·이용 분석');
    const campaigns = el('section', undefined, 'visitor-campaigns');
    campaigns.setAttribute('aria-label','홍보 글별 가입 통계');
    section.append(header, status, insights, campaigns, legacy); container.replaceChildren(section);
    refreshButton.addEventListener('click', () => void refresh());
    function clear(message) {
      request++; body.replaceChildren(); insights.replaceChildren(); campaigns.replaceChildren(); refreshButton.disabled = true;
      section.setAttribute('aria-busy', 'false'); status.textContent = message; status.hidden = false;
    }
    function table(title, rows, monthly) {
      const details = el('details', undefined, 'visitor-history');
      details.open = !monthly;
      const summary = el('summary', title);
      const wrap = el('div', undefined, 'visitor-table-wrap');
      const table = el('table'); table.append(el('caption', title));
      const head = el('thead'), hr = el('tr');
      for (const text of [monthly ? '월' : '날짜', monthly ? '방문 합계' : '비회원 방문']) {
        const th = el('th', text); th.scope = 'col'; hr.append(th);
      }
      head.append(hr); const tbody = el('tbody');
      for (const row of rows) {
        const tr = el('tr'), date = el('th', row.period.replaceAll('-', '. ')); date.scope = 'row';
        tr.append(date, el('td', `${number(row.visits)}회`)); tbody.append(tr);
      }
      table.append(head, tbody); wrap.append(table); details.append(summary, wrap); return details;
    }
    function render(data) {
      const cards = el('div', undefined, 'visitor-cards');
      for (const [label, value, explanation] of [
        ['오늘', data.today, '오늘 방문'],
        ['이번 달', data.month, '일별 합계'],
        ['누적', data.total, '집계 이후']
      ]) {
        const card = el('div', undefined, 'visitor-card');
        card.title = label === '오늘' ? '다른 브라우저·주소, 데이터 삭제, 추적 방지 설정에 따라 차이가 날 수 있어요.'
          : '일별 방문 수 합계이며 서로 다른 사람의 총인원은 아니에요.';
        card.append(el('span', label), el('strong', `${number(value)}회`), el('small', explanation)); cards.append(card);
      }
      const since = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(data.started_at));
      body.append(cards, el('p', `${since}부터 집계`, 'visitor-note'));
      body.append(table('최근 30일', data.daily, false), table('최근 12개월', data.monthly, true));
    }
    async function refresh() {
      if (!current()) { if (!disposed && isCurrent()) clear('관리자로 로그인해 주세요.'); return; }
      const version = ++request; refreshButton.disabled = true;
      section.setAttribute('aria-busy', 'true'); status.textContent = '불러오는 중'; status.hidden = false; body.replaceChildren();
      const insightsRequest = Promise.resolve().then(() => client.rpc('admin_site_usage_stats')).catch(error => ({ error }));
      const campaignRequest = Promise.resolve().then(() => client.rpc('admin_campaign_signup_stats')).catch(error => ({ error }));
      insights.replaceChildren(el('p','방문 그래프를 불러오는 중이에요…','visitor-status'));
      campaigns.replaceChildren(el('p','홍보별 가입 통계를 불러오는 중이에요…','visitor-status'));
      try {
        const { data, error } = await client.rpc('admin_guest_visit_stats');
        if (version !== request || !current()) return;
        if (error) throw error;
        if (!data || !['today', 'month', 'total'].every(k => validCount(data[k])) || !Number.isFinite(Date.parse(data.started_at))
          || !Array.isArray(data.daily) || !Array.isArray(data.monthly)
          || ![...data.daily, ...data.monthly].every(r => /^\d{4}-\d{2}(-\d{2})?$/.test(r.period) && validCount(r.visits))) throw new Error('invalid_statistics');
        render(data); status.textContent = ''; status.hidden = true;
      } catch (error) {
        if (version !== request || !current()) return;
        status.textContent = /admin_required|permission denied|not_admin/.test(String(error?.message || ''))
          ? '관리자 권한이 필요해요.' : '통계를 불러오지 못했어요.';
      } finally {
        if (version === request && current()) { refreshButton.disabled = false; section.setAttribute('aria-busy', 'false'); }
      }
      const insightsResult = await insightsRequest;
      if (version !== request || !current()) return;
      try {
        if (insightsResult.error) throw insightsResult.error;
        renderInsights(insights,insightsResult.data);
      } catch {
        insights.replaceChildren(el('h3','사이트 방문·이용 분석'),
          el('p','통계 그래프를 불러오지 못했어요. 잠시 후 새로고침해 주세요.','visitor-status'));
      }
      const campaignResult = await campaignRequest;
      if (version !== request || !current()) return;
      try {
        if (campaignResult.error) throw campaignResult.error;
        renderCampaigns(campaigns,campaignResult.data);
      } catch {
        campaigns.replaceChildren(el('h3','홍보 글별 가입'),
          el('p','홍보별 가입 통계를 확인하지 못했어요. 잠시 후 새로고침해 주세요.','visitor-status'));
      }
    }
    subscription = client.auth?.onAuthStateChange?.((_event, session) => {
      if (!disposed && container.isConnected && (session?.user?.id !== owner || !current())) clear('관리자로 다시 로그인해 주세요.');
    })?.data?.subscription;
    void refresh();
    return { refresh, destroy() { disposed = true; request++; subscription?.unsubscribe?.(); container.replaceChildren(); } };
  }
  window.OjjudaAdminVisitors = Object.freeze({ mount });
})();
