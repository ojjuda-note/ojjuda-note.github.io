/* Ojjuda Agit: daily visits, five missions, and mini-puzzles. */
(function (root) {
  'use strict';

  const gameIds = ['spot', 'sacheonseong', 'archery', 'mines', 'breakout', 'stacker', 'solitaire', 'screw', 'mole', 'saetbyeol', 'runner'];
  const consonants = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const previousVisitPages = [
    {id:'festival', name:'축제'},
    {id:'restaurants', name:'맛집'},
    {id:'group', name:'그룹'}
  ];
  const missionLabels = {
    park: ['오쭈다 마음에 글 남기기', '🌷'],
    baseball: ['숫자야구', '⚾'],
    quiz: ['오늘의 퀴즈', '🧩'],
    recommend: ['추천게임 시작하기', '🎮'],
    visit: ['오쭈다 라운지 페이지 들어가기', '🚪']
  };
  const triviaQuestions = [
    ['대한민국의 수도는?', ['부산', '서울', '대전', '인천'], 1],
    ['태양계에서 가장 큰 행성은?', ['지구', '화성', '목성', '금성'], 2],
    ['한글을 창제한 왕은?', ['세종대왕', '정조', '태종', '영조'], 0],
    ['1년 중 날짜가 가장 적은 달은?', ['4월', '6월', '2월', '11월'], 2],
    ['무지개 색은 보통 몇 가지로 나눌까?', ['5가지', '6가지', '7가지', '8가지'], 2],
    ['지구의 위성은?', ['금성', '태양', '화성', '달'], 3],
    ['올림픽 오륜기의 고리 개수는?', ['4개', '5개', '6개', '7개'], 1],
    ['곤충의 다리는 몇 개일까?', ['4개', '6개', '8개', '10개'], 1],
    ['대한민국의 국화는?', ['장미', '진달래', '무궁화', '개나리'], 2],
    ['피아노 건반에서 한 옥타브의 흰 건반은?', ['5개', '6개', '7개', '8개'], 2],
    ['지구에서 가장 넓은 바다는?', ['대서양', '태평양', '인도양', '북극해'], 1],
    ['물의 화학식은?', ['CO₂', 'O₂', 'H₂O', 'NaCl'], 2]
  ];
  const wordQuestions = [
    ['바나나', '노란색 긴 과일'], ['무지개', '비 온 뒤 하늘'],
    ['도서관', '책을 빌리는 곳'], ['사과나무', '빨간 과일이 열리는 나무'],
    ['해바라기', '태양을 닮은 꽃'], ['눈사람', '겨울에 만드는 친구'],
    ['비행기', '하늘을 나는 교통수단'], ['고양이', '야옹 하는 동물'],
    ['딸기우유', '분홍색 달콤한 음료'], ['우산', '비 오는 날 펼치는 물건'],
    ['수박', '여름에 먹는 초록 껍질 과일'], ['컴퓨터', '키보드와 마우스로 쓰는 기계']
  ];

  function kstDate(date = new Date()) {
    return new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  }
  function dayNumber(date) {
    return Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
  }
  function addDays(date, offset) {
    return new Date(Date.parse(date + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
  }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  function missions(date = kstDate()) {
    return ['park', 'baseball', 'quiz', 'recommend', 'visit'];
  }
  function visitTarget(date = kstDate()) {
    if (date >= '2026-12-04') return {id:'apps', name:'나들이'};
    const offset = dayNumber(date) - dayNumber('2026-11-10');
    return previousVisitPages[((offset % previousVisitPages.length) + previousVisitPages.length) % previousVisitPages.length];
  }
  function quizMode(date = kstDate()) {
    return dayNumber(date) % 2 === 0 ? 'chosung' : 'trivia';
  }
  function recommended(games, date = kstDate()) {
    const list = gameIds.filter(id => games && games[id] && !(games[id].age >= 19));
    if (!list.length) return null;
    const id = list[((dayNumber(date) % list.length) + list.length) % list.length];
    return {id, ...games[id]};
  }
  // Keep only game IDs on this device, separated by member.
  function recentGames(owner, add) {
    if (!owner) return [];
    try {
      const key = 'ojjuda:agit:recent:' + owner;
      const saved = JSON.parse(root.localStorage.getItem(key) || '[]');
      const ids = Array.isArray(saved) ? saved.filter(id => gameIds.includes(id)) : [];
      if (gameIds.includes(add)) {
        ids.unshift(add);
        root.localStorage.setItem(key, JSON.stringify(ids.slice(0, 8)));
      }
      return ids.slice(0, 8);
    } catch { return []; }
  }
  function personalPicks(games, date, owner) {
    const eligible = id => games?.[id] && !(games[id].age >= 19);
    const recent = recentGames(owner).filter(eligible);
    if (!recent.length) return [];
    const last = recent[0], daily = recommended(games,date)?.id;
    const groups = [['spot','sacheonseong','mines','solitaire','screw'],['archery','breakout','stacker','mole','saetbyeol','runner']];
    const similar = groups.find(group => group.includes(last));
    const choices = (similar || []).filter(id => eligible(id) && id !== daily && !recent.includes(id));
    const pick = choices.length ? choices[Math.abs(dayNumber(date)) % choices.length] : null;
    return [last, pick].filter(Boolean).map(id => ({id, name:games[id].name}));
  }
  function replayMarkup(games, date, options) {
    if (options.guest || options.communityOnly) return '';
    const picks = personalPicks(games,date,options.owner);
    if (!picks.length) return '<p class="agit-replay" role="status">최근 게임을 시작하면 여기에 표시돼요.</p>';
    return '<section class="agit-replay" id="agit-recent" aria-label="최근 게임과 비슷한 게임">' + picks.map(({id,name},i) =>
      `<button type="button" data-act="agit-replay" data-v="${id}"><img src="/assets/design/games/${id}.svg" alt="" width="32" height="32"><span>${i ? '비슷한 게임' : '다시 한 판'}<strong>${escapeHtml(name)}</strong></span></button>`
    ).join('') + '</section>';
  }
  function themeFor(date = kstDate()) {
    const month = Number(date.slice(5, 7));
    const calendar = root.OjjudaThemes;
    const instant = new Date(date + 'T03:00:00Z');
    const season = calendar?.seasonFor?.(instant) || (month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter');
    const key = calendar?.resolve(instant) || season;
    const names = {spring:'봄', summer:'여름', autumn:'가을', winter:'겨울'};
    const entry = calendar?.catalog?.[key];
    return {key, season, name:entry?.name || names[key] || '오늘', headline:entry?.headline || ['오늘도','여기서 만나!'], copy:entry?.agitCopy || entry?.copy || '단체 사진 한 장 올리고, 우리 모임에 안부를 전해요.'};
  }
  function safeState(settings) {
    const raw = settings && typeof settings.agitHub === 'object' && settings.agitHub || {};
    const stamps = Array.isArray(raw.stamps) ? raw.stamps.filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) : [];
    const completed = raw.completed && typeof raw.completed === 'object' && !Array.isArray(raw.completed) ? {...raw.completed} : {};
    const guesses = raw.guesses && typeof raw.guesses === 'object' && !Array.isArray(raw.guesses) ? {...raw.guesses} : {};
    return {stamps: [...new Set(stamps)].sort().slice(-120), completed, guesses};
  }
  function mergeProgress(remote, local, date = kstDate()) {
    const first = safeState({agitHub:remote}), second = safeState({agitHub:local});
    const stamps = [...new Set([...first.stamps, ...second.stamps])].filter(d => d <= date).sort().slice(-120);
    const completed = {}, guesses = {};
    for (const day of new Set([...Object.keys(first.completed), ...Object.keys(second.completed)])) {
      if (day < addDays(date, -35) || day > date || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      const ids = [...(Array.isArray(first.completed[day]) ? first.completed[day] : []),
        ...(Array.isArray(second.completed[day]) ? second.completed[day] : [])];
      const valid = [...new Set(ids.filter(id => missions(day).includes(id)))];
      if (valid.length) completed[day] = valid;
    }
    for (const day of new Set([...Object.keys(first.guesses), ...Object.keys(second.guesses)])) {
      if (day < addDays(date, -7) || day > date || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      const entries = [...(Array.isArray(first.guesses[day]) ? first.guesses[day] : []),
        ...(Array.isArray(second.guesses[day]) ? second.guesses[day] : [])];
      const unique = new Map();
      for (const entry of entries) if (entry && typeof entry.guess === 'string' && /^[1-9]{3}$/.test(entry.guess) && new Set(entry.guess).size === 3) unique.set(entry.guess, entry);
      if (unique.size) guesses[day] = [...unique.values()].slice(-25);
    }
    return {stamps, completed, guesses};
  }
  function visitStreak(settings, date = kstDate()) {
    const stamps = new Set(safeState(settings).stamps);
    let current = stamps.has(date) ? date : addDays(date, -1), count = 0;
    while (stamps.has(current) && count < 120) {
      count++;
      current = addDays(current, -1);
    }
    return count;
  }
  function save(settings, state, date) {
    // Daily visits and missions count independently of the game preview mode.
    if (!settings || typeof settings !== 'object') return false;
    state.stamps = state.stamps.filter(d => d <= date).slice(-120);
    state.completed = Object.fromEntries(Object.entries(state.completed).filter(([d]) => d >= addDays(date, -35) && d <= date));
    state.guesses = Object.fromEntries(Object.entries(state.guesses).filter(([d]) => d >= addDays(date, -7) && d <= date));
    settings.agitHub = state;
    return true;
  }
  function isComplete(settings, id, date = kstDate()) {
    return !!safeState(settings).completed[date]?.includes?.(id);
  }
  function complete(settings, id, date = kstDate()) {
    if (!missions(date).includes(id) || isComplete(settings, id, date)) return false;
    const state = safeState(settings), done = Array.isArray(state.completed[date]) ? state.completed[date] : [];
    state.completed[date] = [...done, id];
    return save(settings, state, date);
  }
  function stamp(settings, date = kstDate()) {
    const state = safeState(settings);
    if (state.stamps.includes(date)) return false;
    state.stamps.push(date);
    return save(settings, state, date);
  }
  function trivia(date = kstDate()) {
    return triviaQuestions[quizQuestionIndex(date, 'trivia', triviaQuestions.length)];
  }
  function chosung(date = kstDate()) {
    return wordQuestions[quizQuestionIndex(date, 'chosung', wordQuestions.length)];
  }
  function quizQuestionIndex(date, mode, count) {
    // Keep already-issued questions through Dec 10. Each format then advances
    // once on its own day, so alternating formats still use their whole pool.
    const start = '2026-12-11', day = dayNumber(date);
    const first = dayNumber(start) + (quizMode(start) === mode ? 0 : 1);
    const index = date < start ? day : first + Math.max(0, Math.floor((day - first) / 2));
    return ((index % count) + count) % count;
  }
  function initials(word) {
    return Array.from(word).map(char => {
      const code = char.charCodeAt(0) - 44032;
      return code >= 0 && code < 11172 ? consonants[Math.floor(code / 588)] : char;
    }).join('');
  }
  function baseballAnswer(date = kstDate()) {
    let seed = (dayNumber(date) * 1664525 + 1013904223) >>> 0;
    const digits = '123456789'.split('');
    for (let i = digits.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [digits[i], digits[j]] = [digits[j], digits[i]];
    }
    return digits.slice(0, 3).join('');
  }
  function guessBaseball(settings, guess, date = kstDate()) {
    if (!/^[1-9]{3}$/.test(guess) || new Set(guess).size !== 3) return {valid:false};
    const state = safeState(settings), previous = Array.isArray(state.guesses[date]) ? state.guesses[date] : [];
    const answer = baseballAnswer(date);
    const strike = [...guess].filter((digit, i) => answer[i] === digit).length;
    const ball = [...guess].filter((digit, i) => answer.includes(digit) && answer[i] !== digit).length;
    if (!previous.some(item => item.guess === guess)) state.guesses[date] = [...previous, {guess, strike, ball}].slice(-25);
    const won = strike === 3;
    if (won && missions(date).includes('baseball')) state.completed[date] = [...new Set([...(state.completed[date] || []), 'baseball'])];
    save(settings, state, date);
    return {valid:true, strike, ball, won};
  }
  function appendBaseballDigit(current, digit) {
    const value = String(current || ''), next = String(digit);
    return /^[1-9]$/.test(next) && /^[1-9]{0,3}$/.test(value) && value.length < 3 && !value.includes(next) ? value + next : value;
  }
  function baseballResultMarkup(strike, ball) {
    return Number(strike) === 0 && Number(ball) === 0
      ? '<span class="agit-baseball-chip is-out">OUT · 아웃</span>'
      : `<span class="agit-baseball-chip is-strike">${Number(strike)} 스트라이크</span><span class="agit-baseball-chip is-ball">${Number(ball)} 볼</span>`;
  }
  const icons = {
    pulse:'M2 12h5l3-8 4 16 3-8h5',
    sparkle:'M10 4C9 10 8 12 2 13c6 1 7 3 8 9 1-6 2-8 8-9-6-1-7-3-8-9ZM19 2v6m-3-3h6',
    calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4',
    tasks:'M3 7l2 2 4-5m3 3h9M3 16l2 2 4-5m3 3h9',
    game:'M7 6h10c3 0 4 4 5 11 0 3-3 3-5 1l-2-2H9l-2 2c-2 2-5 2-5-1C3 10 4 6 7 6ZM6 11h4m-2-2v4m7-1h.2m2.5-2h.2',
    trophy:'M7 4h10v5a5 5 0 0 1-10 0ZM7 6H3q0 6 5 6m9-6h4q0 6-5 6m-4 2v6m-4 0h8'
  };
  function lineIcon(name) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
  }
  function missionMarkup(settings, date, communityOnly = false) {
    const today = missions(date).filter(id => !communityOnly || id !== 'recommend');
    const done = today.filter(id => isComplete(settings, id, date)).length;
    return `<details class="agit-fold" id="agit-missions">
      <summary class="agit-row">${lineIcon('tasks')}오늘의 미션${!done && /^\d{4}-\d{2}-\d{2}$/.test(date) ? badge('missions',date,'TODAY') : ''}<span class="agit-value" role="progressbar" aria-label="미션 완료" aria-valuemin="0" aria-valuemax="${today.length}" aria-valuenow="${done}" aria-valuetext="${today.length}개 중 ${done}개 완료">${done} / ${today.length}</span></summary>
      <p class="agit-day-context" data-ojjuda-day-context ${root.OjjudaDayContext?.copy()?'':'hidden'}>${escapeHtml(root.OjjudaDayContext?.copy()||'')}</p><div class="agit-quest-grid">${today.map((id,i) => {
        const target=id==='visit'?visitTarget(date):null;
        const [label]=target?.id==='apps'?['오쭈다 나들이 방문']:target?[`${target.name} 페이지 들어가기`,'🚪']:
          id==='quiz'?(quizMode(date)==='chosung'?['초성 퀴즈','🔤']:['상식 퀴즈','💡']):missionLabels[id];
        const compactLabel=target?.id==='apps'?label:target?`${target.name}방문`:id==='park'?'오쭈다 마음에 글쓰기':id==='recommend'?'추천게임':id==='quiz'?label.replace(' ',''):label;
        const displayLabel=target?target.name:id==='park'?'오쭈다 마음 글쓰기':compactLabel;
        const finished=isComplete(settings,id,date);
        const direct=id==='park'&&!finished;
        const tag=direct?'a':'button';
        const action=direct?'href="/park/?compose=memo&amp;from=agit" target="_top"':'type="button" data-act="agit-task" data-v="'+id+'"';
        return `<${tag} ${action} class="agit-quest-card agit-quest-card--${i+1}${finished?' is-done':''}" title="${label}" aria-label="${finished?'완료한 미션':'오늘의 미션'}: ${compactLabel}">
          <span class="agit-quest-orb" aria-hidden="true"><img class="agit-quest-icon" src="/features/home/mission-icons/${id}.svg?v=20261121-mission-capsules1" width="32" height="32" alt="" decoding="async">${finished?'<span class="agit-quest-check">✓</span>':''}</span>
          <span class="agit-quest-name">${displayLabel}</span>
        </${tag}>`;
      }).join('')}</div></details>`;
  }
  function guestEntrance(theme) {
    return `<header class="agit-hero agit-guest-hero" data-guest-entrance aria-label="오쭈다 라운지 시작하기">
      <div class="agit-entry-top">${escapeHtml(theme.name)}의 오쭈다 라운지</div>
      <div class="agit-entry-story"><h1>우리 모임의<br><em>파티룸</em></h1></div>
      <div class="agit-entry-note"><strong>오늘의 미션</strong> · 오쭈다 마음 카드, 숫자야구, 퀴즈, 추천 게임, 나들이<br><a href="/?auth=login&next=world&from=agit">로그인하고 미션·방문 도장 기록하기</a></div>
      <figure class="agit-entry-art" aria-hidden="true"><img class="agit-hero-theme-art" src="/features/home/theme-illustrations/${theme.key}.webp?v=20261110-themes3" alt="" width="960" height="640" decoding="async" fetchpriority="high"></figure>
      <p class="agit-entry-copy">모이면 신나고, 놀수록 가까워지는 우리. 동아리 친구도 새 얼굴도 편하게 어울려요.</p>
      <div class="agit-entry-actions"><nav class="agit-entry-services" aria-label="오쭈다 둘러보기"><button type="button" class="agit-entry-primary" data-act="tab" data-tab="arcade">오락실 둘러보기</button><a class="agit-entry-secondary" href="/park/">오쭈다 마음</a><a class="agit-entry-secondary" href="/pajang/">오쭈다 소개팅</a></nav><nav class="agit-entry-account" aria-label="오쭈다 라운지 계정"><a id="agit-entry-signup" href="/?auth=signup&next=world&from=agit">회원가입</a><a id="agit-entry-login" href="/?auth=login&next=world&from=agit">로그인</a><button type="button" class="agit-entry-group" data-act="party-group-find">그룹 찾기</button></nav></div>
      <p class="agit-entry-note">그룹을 만들거나 가입하려면 로그인해 주세요.</p>
    </header>`;
  }
  function markup(settings, games, date = kstDate(), options = {}) {
    const state = safeState(options.guest ? {} : settings), game = recommended(games, date), theme = themeFor(date);
    const weekStart = addDays(date, -((new Date(date+'T00:00:00Z').getUTCDay()+6)%7));
    const weekDays = Array.from({length:7}, (_, i) => addDays(weekStart, i));
    const stamped = state.stamps.includes(date);
    const stampedCount = weekDays.filter(d => state.stamps.includes(d)).length;
    const streak = options.guest ? 0 : visitStreak(settings, date);
    const replay = replayMarkup(games, date, options);
    const [, month, day] = date.split('-');
    const weekday = ['일','월','화','수','목','금','토'][new Date(date+'T00:00:00Z').getUTCDay()];
    const actions = `<div class="agit-actions">
        <div class="agit-checkin" id="agit-stamp">
          <details class="agit-fold" id="agit-calendar">
            <summary class="agit-row">${lineIcon('calendar')}방문 도장</summary>
            <div class="agit-stamp-info">${streak?streak+'일 연속 방문 (지난주 포함) · ':''}이번 주 ${stampedCount}/7</div>
            <div class="agit-stamp-days">${weekDays.map(d => {
              const name=['일','월','화','수','목','금','토'][new Date(d+'T00:00:00Z').getUTCDay()],on=state.stamps.includes(d),upcoming=d>date;
              return `<div class="agit-stamp-day${on?' is-stamped':''}${d===date?' is-today':''}${upcoming?' is-upcoming':''}" aria-label="${d} ${on?'방문 완료':upcoming?'방문 예정':'미방문'}"><span>${name}</span><strong aria-hidden="true">${on?'✓':'·'}</strong><small>${Number(d.slice(-2))}</small></div>`;
            }).join('')}</div>
          </details>
          <button type="button" class="agit-stamp-button" data-act="agit-stamp"${stamped&&!options.guest?' disabled':''}>${options.guest?'로그인하고 도장 찍기':stamped?'오늘 도장 완료 ✓':'도장 콕 찍기'}</button>
        </div>
        ${options.guest ? '' : missionMarkup(settings,date,options.communityOnly)}
        ${!options.guest && !options.communityOnly && game ? `<button type="button" class="agit-row" id="agit-recommend" data-act="agit-play" data-v="${game.id}" aria-label="오늘의 추천게임 ${escapeHtml(game.name)} 시작">
          ${lineIcon('game')}추천 게임<span class="agit-value">${escapeHtml(game.name)}</span></button>` : ''}
        ${options.weekly && !options.guest && !options.communityOnly ? `<details class="agit-fold" id="agit-competition"${options.challenge ? ' open' : ''}>
        <summary class="agit-row">${lineIcon('trophy')}주간 대회<span class="agit-value">탑 쌓기</span></summary>
        <section class="agit-week" data-stack-week aria-label="탑 쌓기 주간 대회">
        <header><span>주간 대회 · ${weekStart.slice(5).replace('-','/')} – ${weekDays[6].slice(5).replace('-','/')}</span>
          <button type="button" data-week-refresh>새로고침</button></header>
        <div class="agit-week-body"><img src="/assets/design/games/stacker.svg" width="56" height="56" alt="">
          <div><h2>탑 쌓기</h2><span role="status">이번 주 기록 확인 중…</span></div>
          <div class="agit-week-score">내 최고 기록<strong data-week-best>—</strong></div></div>
        <p data-week-target></p>
        <div class="agit-week-actions"><button type="button" data-act="agit-week">한 판 도전</button>
          <button type="button" data-week-share hidden>친구에게 도전</button></div>
        <input readonly hidden aria-label="친구 도전 링크">
        <small>1층부터 집계 · 한국시간 월요일 0시에 새로 시작해요.</small>
      </section></details>` : ''}
        ${replay}
      </div>`;
    if (root.OjjudaPartyHome && root.OjjudaPartyRooms && root.OjjudaArcadeRooms && !options.communityOnly) {
      const tasks = missions(date);
      return root.OjjudaPartyHome.markup({options, games, actions, stamped, total:tasks.length,
        done:tasks.filter(id => isComplete(settings,id,date)).length});
    }
    // Still usable if an optional party script could not load.
    return `<div class="agit-hub" id="agit-hub-view" data-agit-hub data-agit-season="${theme.season}" data-agit-theme="${theme.key}">
      ${options.guest ? guestEntrance(theme) : `      <header class="agit-hero" aria-label="오쭈다 라운지 · 우리 모임의 파티룸">
        <div class="agit-hero-story">
          <span class="agit-hero-eyebrow">${Number(month)}월 ${Number(day)}일 ${weekday}요일</span>
          <h1><span class="agit-hero-highlight">${escapeHtml(theme.headline[0])} <em>${escapeHtml(theme.headline[1])}</em></span></h1>
          <p${options.greeting ? '' : ' hidden'}><span class="agit-hero-highlight agit-hero-highlight--copy" data-agit-home-copy>${escapeHtml(options.greeting || theme.copy)}</span></p>
          <button type="button" class="btn agit-my-groups" data-act="agit-my-groups" aria-label="내 그룹 바로가기">내 그룹</button><button type="button" class="btn" data-act="party-group-find">그룹 찾기</button>
        </div>
        <div class="agit-hero-visual" aria-hidden="true"><img class="agit-hero-theme-art" src="/features/home/theme-illustrations/${theme.key}.webp?v=20261110-themes3" alt="" width="960" height="640" decoding="async" loading="eager" fetchpriority="high"></div>
      </header>`}
      ${actions}
      <a class="agit-row" href="/star/" aria-label="오늘 밤 하늘 오쭈다 별밤">오늘 밤 하늘<span class="agit-value">오쭈다 별밤 →</span></a>
      <section class="agit-life" id="agit-daily" aria-label="일상"><header class="agit-section-head"><div><h2>일상 둘러보기</h2></div></header>
        <div class="agit-life-grid">
          <a class="agit-life-tile agit-life-tile--1" href="/doori/" aria-label="오쭈다 나들이">
            <span class="agit-life-top"><span class="agit-life-tile-arrow" aria-hidden="true">→</span></span>
            <span class="agit-life-art agit-life-art--scene"><img src="/features/home/theme-illustrations/classic.webp" alt="" width="960" height="640" loading="lazy"></span>
            <span class="agit-life-title"><strong>오쭈다 나들이</strong><small>맛집 · 축제 · 데이트</small></span>
          </a>

        </div>
      </section>
      <nav class="agit-reading-grid" aria-label="바이오리듬과 오늘의 운세">
        <a class="agit-life-tile agit-reading-card agit-biorhythm-banner" href="/features/biorhythm/" aria-label="바이오리듬">
          ${lineIcon('pulse')}
          <span class="agit-life-top"><span class="agit-life-tile-arrow" aria-hidden="true">→</span></span>
          <span class="agit-life-art"><img src="/features/home/daily-biorhythm.webp" width="600" height="400" alt="" loading="lazy"></span>
          <span class="agit-life-title"><strong>바이오리듬</strong><small>5 ZU · 24시간</small></span>
        </a>
        <a class="agit-life-tile agit-reading-card agit-fortune-banner" href="/features/fortune/" aria-label="오늘의 운세">
          ${lineIcon('sparkle')}
          <span class="agit-life-top"><span class="agit-life-tile-arrow" aria-hidden="true">→</span></span>
          <span class="agit-life-art"><img src="/features/home/daily-fortune.webp" width="600" height="400" alt="" loading="lazy"></span>
          <span class="agit-life-title"><strong>오늘의 운세</strong><small>10 ZU · 24시간</small></span>
        </a>
      </nav>
      <footer class="agit-footer"><button type="button" data-act="feedback-open">의견 보내기 <span aria-hidden="true">→</span></button></footer>
    </div>`;
  }
  function puzzleMarkup(settings, id, date = kstDate()) {
    if (id === 'trivia') {
      const [question, answers] = trivia(date);
      return `<h3 class="agit-puzzle-question">${escapeHtml(question)}</h3><div class="agit-choices">${answers.map((answer, i) => `<button class="btn" type="button" data-act="agit-quiz-answer" data-v="${i}">${escapeHtml(answer)}</button>`).join('')}</div><p class="agit-puzzle-feedback" role="status"></p>`;
    }
    if (id === 'chosung') {
      const [answer, hint] = chosung(date);
      return `<p class="agit-puzzle-symbol">${initials(answer)}</p><p class="agit-puzzle-hint">${escapeHtml(hint)}</p><div class="agit-puzzle-input"><input id="agit-puzzle-answer" class="inp" type="text" maxlength="20" autocomplete="off" aria-label="초성 정답" placeholder="정답 입력"><button type="button" class="btn pri" data-act="agit-solve">확인</button></div><p class="agit-puzzle-feedback" role="status"></p>`;
    }
    if (id === 'baseball') {
      const history = safeState(settings).guesses[date] || [];
      return `<p class="agit-puzzle-hint">서로 다른 숫자 3개를 순서대로 눌러봐요.</p>
        <div class="agit-baseball-picked" role="status" aria-live="polite" aria-label="선택한 숫자 없음">${[1,2,3].map(i=>`<span class="agit-baseball-slot" data-baseball-slot="${i}" aria-hidden="true">·</span>`).join('')}</div>
        <input id="agit-puzzle-answer" type="hidden" value="">
        <div class="agit-baseball-keypad" role="group" aria-label="숫자 선택">${[1,2,3,4,5,6,7,8,9].map(digit=>`<button type="button" class="agit-baseball-key" data-act="agit-baseball-digit" data-v="${digit}" aria-label="숫자 ${digit} 선택">${digit}</button>`).join('')}
          <button type="button" class="agit-baseball-key is-utility" data-act="agit-baseball-backspace">← 지우기</button>
          <button type="button" class="agit-baseball-key is-utility" data-act="agit-baseball-clear">초기화</button>
          <button type="button" class="agit-baseball-key is-submit" data-act="agit-solve" disabled>확인 ↗</button>
        </div>
        <div class="agit-baseball-legend"><span class="is-strike">● 스트라이크</span><span class="is-ball">● 볼</span><span class="is-out">● 아웃</span></div>
        <p class="agit-puzzle-feedback" role="status"></p>
        <div class="agit-guess-list" role="list">${history.slice(-8).reverse().map(item => `<div class="agit-baseball-history-row" role="listitem"><strong>${escapeHtml(item.guess)}</strong><span class="agit-baseball-result">${baseballResultMarkup(item.strike,item.ball)}</span></div>`).join('')}</div>`;
    }
    return '';
  }
  // Show one label per actual release, day or qualifying competition.
  const seen = new Map();
  function badge(id, rev, label, read = false) {
    const key = 'ojjuda:agit:seen:' + id;
    if (read) {
      seen.set(id, rev);
      try { root.localStorage.setItem(key, rev); } catch {}
      return '';
    }
    if (seen.get(id) === rev) return '';
    try { if (root.localStorage.getItem(key) === rev) return ''; } catch {}
    return '<small class="agit-mark agit-mark-'+id+'" data-agit-mark="'+id+'" data-revision="'+rev+'">'+label+'</small>';
  }
  function menuMark(id, selected, today = kstDate()) {
    if (id !== 'together' && id !== 'arcade') return '';
    const release = id === 'together' ? '2026-12-16' : '2026-12-15';
    const age = dayNumber(today) - dayNumber(release);
    if (!(age >= 0 && age < 7)) return '';
    return badge(id, release, id === 'together' ? 'NEW' : 'UPDATE', selected);
  }
  function competitionMark(card, data) {
    const fold = card.closest?.('#agit-competition');
    const row = fold?.querySelector('summary');
    if (!row) return;
    row.querySelector('.agit-mark')?.remove();
    if (data.players >= 10 && /^\d{4}-\d{2}-\d{2}$/.test(data.week))
      row.querySelector('.agit-value')?.insertAdjacentHTML('beforebegin', badge('competition',data.week,'HOT',fold.open));
  }
  function dismissMark(node) {
    const mark = node?.querySelector?.('[data-agit-mark]');
    if (!mark) return;
    const {agitMark,revision} = mark.dataset;
    badge(agitMark, revision, '', true);
    root.document.querySelectorAll('[data-agit-mark]').forEach(el => {
      if (el.dataset.agitMark === agitMark && el.dataset.revision === revision) el.remove();
    });
  }
  root.document?.addEventListener?.('toggle', e => {
    if (e.target.open && ['agit-missions','agit-competition'].includes(e.target.id)) dismissMark(e.target);
  }, true);
  root.document?.addEventListener?.('click', e => {
    dismissMark(e.target.closest?.('.agit-together-link,[data-tab="arcade"]'));
  }, true);
  const api = {menuMark, competitionMark, recentGames, personalPicks, kstDate, missions, visitTarget, quizMode, recommended, themeFor, safeState, mergeProgress, visitStreak, isComplete, complete, stamp, trivia, chosung, initials, baseballAnswer, appendBaseballDigit, baseballResultMarkup, guessBaseball, markup, puzzleMarkup};
  root.OjjudaAgitHub = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

