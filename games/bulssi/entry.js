/* Local progress is account-scoped; only normal play reaches public rankings. */
(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const names = ['잿불','원시별','주계열성','적색거성','블랙홀','차원의 씨앗','루미별의 바다','수정의 숲','진화의 하늘','생명의 별'];
  const prefix = 'ojjuda.saetbyeol.save.v1:';
  let game, owner, ready = false, started = false, sent = 0, queued = null, flight = null, timer, timeout;
  let boost = null, boostTimer;
  let historyRequest = null, historyTimer;
  function post(message) { parent.postMessage({source:'ojjuda-saetbyeol', ...message}, location.origin); }
  function canPlay() {
    if (owner !== 'guest') return true;
    try { return parent.OjjudaGuestAccess?.canPlay?.() !== false; } catch { return false; }
  }
  function sendBoost() {
    clearTimeout(boostTimer);
    if (!boost) return;
    post({type:'ojjuda-game-booster', requestId:boost.requestId, runId:boost.runId, stage:boost.stage, demo:false});
    // A lost response retries the same receipt, never a new charge.
    boostTimer = setTimeout(sendBoost, 12000);
  }
  function buyBooster(runId, requestId) {
    if (!ready || owner === 'guest') return Promise.resolve({ok:false, reason:'sign_in'});
    if (game.isDemo() || !game.isRunning() || game.getState().stage > 4 || boost) return Promise.resolve({ok:false, reason:'unavailable'});
    return new Promise(resolve => {
      boost = {runId, requestId, stage:game.getState().stage, resolve};
      sendBoost();
    });
  }
  function score(state) {
    // maxStage 5 is the portal opened by the original ending, not a second boss win.
    const stage = Math.max(state.stage, state.maxStage);
    const evolutions = Math.min(stage, 4) + Math.max(0, stage - 5);
    const endings = Number(state.ended) + Number(state.lifeEnded);
    const levels = game.upgrades.reduce((sum, upgrade) => sum + (state.lv[upgrade.id] || 0), 0);
    const memories = state.mem.reduce((sum, count) => sum + count, 0);
    return (evolutions + endings) * 10000 + levels * 10 + memories * 100 + state.foodCollected + state.legacyFoodCredit;
  }
  function status(text, retry = false) {
    $('#starRecordText').textContent = text;
    $('#starRetry').hidden = !retry;
  }
  function refresh() {
    const state = game.getState();
    const points = score(state);
    const growth=game.upgrades.filter(u=>Number(state.lv?.[u.id])>0).length;
    const chapter=state.stage>=5?state.stage-3:1;
    $('#starProgress').textContent=state.stage>=5?`${chapter}챕터 · ${names[state.stage]} · 성장 ${growth} / 1,200 · 생명력 ${window.OjjudaScoreFormat(Math.floor(Number(state.cur?.life)||0))} · 성장 점수 ${window.OjjudaScoreFormat(points)}점`:
      `1챕터 · ${names[state.stage] || names[0]} · 성장 점수 ${window.OjjudaScoreFormat(points)}점`;
    $('#starProgress').title=points.toLocaleString('ko-KR')+'점';
    const foodNote = state.legacyFoodCredit > 0
      ? '과거 먹이 추정 +' + state.legacyFoodCredit.toLocaleString('ko-KR') + '점 포함'
      : state.pendingLegacyFoodCredit > 0 ? '이전 플레이 기록 확인 후 먹이 보정 점수가 반영돼요.' : '';
    for (const selector of ['#entryFoodCredit', '#starFoodCredit']) {
      const note = $(selector);
      note.textContent = foodNote;
      note.hidden = !foodNote;
    }
    $('#starStart').textContent=state.stage===4&&state.ended&&!state.lifeStarted?'차원문 열기':state.intro?'이어서 키우기':'시작하기';
  }
  function checkFoodHistory() {
    if (!ready || game.isDemo()) return;
    const state = game.getState();
    if (!state.pendingLegacyFoodCredit || historyRequest?.state === state) return;
    clearTimeout(historyTimer);
    historyRequest = {id:crypto.randomUUID(), state};
    post({type:'ojjuda-saetbyeol-legacy-food-check', requestId:historyRequest.id});
    historyTimer = setTimeout(() => { historyRequest = null; }, 15000);
  }
  function flush() {
    clearTimeout(timer);
    if (!ready || !queued || flight) return;
    flight = queued; queued = null;
    status('성장 점수를 순위에 등록하는 중…');
    post({type:'ojjuda-game-result', runId:flight.id, score:flight.score, demo:false});
    timeout = setTimeout(() => {
      if (!flight) return;
      if (!queued || queued.score <= flight.score) queued = flight;
      flight = null;
      status('기록을 보관했어요. 연결되면 다시 등록해 주세요.', true);
    }, 15000);
  }
  function save(state) {
    if (!ready || game.isDemo()) return;
    try { if(owner!=='guest')localStorage.setItem(prefix + owner, JSON.stringify(state)); } catch {}
    const points = score(state);
    if (started && points > sent && points > (flight?.score || 0) && points > (queued?.score || 0)) {
      queued = {id:crypto.randomUUID(), score:points};
      clearTimeout(timer); timer = setTimeout(flush, 600);
    }
    refresh();
  }
  function init(id, admin) {
    if (ready || typeof id !== 'string' || !/^(guest|[a-f0-9-]{36})$/i.test(id)) return;
    owner = id;
    let raw = null;
    try {
      const saved = owner === 'guest' ? null : localStorage.getItem(prefix + owner);
      raw = JSON.parse(saved || 'null');
    } catch {}
    game.loadState(raw);
    game.allowDemo(admin === true && id !== 'guest');
    ready = true;
    $('#starStart').disabled = $('#starGrowth').disabled = $('#starChapters').disabled = false;
    $('#starEntryHint').textContent = owner === 'guest' ? '손님은 첫 단계부터 체험해요.' : '진행 상황은 이 기기에 자동 저장돼요.';
    // Freeze the estimate before any new play changes the saved growth or food.
    if (raw && !Object.hasOwn(raw, 'legacyFoodCredit')) save(game.getState());
    else refresh();
    checkFoodHistory();
  }
  let confirmingExit = false;
  async function requestExit(fromBack = false) {
    if (boost) { game.notice('부스터 결제를 확인하고 있어요. 잠시만 기다려 주세요.'); return; }
    if (confirmingExit) return;
    if (!fromBack && game.isRunning()) {
      const message = '게임을 나갈까요?\n키운 별은 자동 저장돼요.';
      confirmingExit = true;
      try {
        const results = parent.OjjudaGameResults;
        if (!(results?.confirmExit ? await results.confirmExit(message) : confirm(message))) return;
      } finally { confirmingExit = false; }
    }
    save(game.getState()); flush(); post({type:'ojjuda-game-exit'});
  }
  function receive(event) {
    if (event.origin !== location.origin || event.source !== parent || event.data?.source !== 'ojjuda-world') return;
    const m = event.data;
    if (m.type === 'ojjuda-saetbyeol-init') init(m.owner, m.admin);
    if (!ready) return;
    if (m.type === 'ojjuda-saetbyeol-legacy-food' && historyRequest && m.requestId === historyRequest.id) {
      const {state} = historyRequest;
      clearTimeout(historyTimer);
      historyRequest = null;
      if (game.isDemo() || game.getState() !== state || typeof m.eligible !== 'boolean') return;
      if (m.eligible) state.legacyFoodCredit = state.pendingLegacyFoodCredit;
      state.pendingLegacyFoodCredit = 0;
      save(state);
    }
    if (m.type === 'ojjuda-saetbyeol-booster' && boost && boost.requestId === m.requestId && boost.runId === m.runId) {
      const result = m.result;
      if (!result || result.reason === 'pending') return;
      if (result.ok === true && (result.price !== 3 || result.seconds !== 5 || result.density !== 2 ||
          result.run_id !== boost.runId || result.stage !== boost.stage)) return;
      if (result.ok !== true && result.ok !== false) return;
      clearTimeout(boostTimer);
      const resolve = boost.resolve; boost = null; resolve(result);
    }
    if (m.type === 'ojjuda-saetbyeol-exit-request') void requestExit(m.fromBack === true);
    if (m.type === 'ojjuda-saetbyeol-record' && flight?.id === m.runId) {
      clearTimeout(timeout);
      if (m.ok === true) {
        sent = Math.max(sent, flight.score); flight = null;
        status(`성장 ${window.OjjudaScoreFormat(sent)}점 · 게임순위 등록 완료`);
        if (queued) timer = setTimeout(flush, 5500);
      } else {
        if (!queued || queued.score <= flight.score) queued = flight;
        flight = null; status('순위 등록을 다시 시도해 주세요.', true);
      }
    }
    if (m.type === 'ojjuda-saetbyeol-ranking') {
      const list = $('#starRanking'); list.replaceChildren();
      if (m.error) { list.textContent = '순위를 불러오지 못했어요. 다시 열어 주세요.'; return; }
      const rows = Array.isArray(m.rows) ? m.rows.slice(0, 5) : [];
      if (!rows.length) list.textContent = '아직 기록이 없어요. 첫 샛별을 키워 보세요.';
      for (const row of rows) {
        const li = document.createElement('li'), points = document.createElement('b');
        li.textContent = String(row.nick || '손님').slice(0, 20);
        const total = Math.max(0, Number(row.score) || 0);
        points.textContent = window.OjjudaScoreFormat(total) + '점';
        points.title = total.toLocaleString('ko-KR') + '점';
        li.append(points); list.append(li);
      }
    }
  }
  window.OjjudaSaetbyeolEntry = {
    save, buyBooster, canPlay, requestExit, checkFoodHistory,
    get confirmingExit(){ return confirmingExit; },
    ended(runId) { if (ready && !game.isDemo()) post({type:'ojjuda-game-finished', runId, demo:false}); },
    connect(controller) {
      game = controller;
      const enter = (growth=false,chapters=false) => {
        if (!ready || !canPlay()) return;
        started = true; $('#starEntry').hidden = true;
        game.start(growth);if(chapters)game.openChapters();save(game.getState());checkFoodHistory();
      };
      $('#starStart').onclick = () => enter();
      $('#starChapters').onclick = () => enter(true,true);
      $('#starGrowth').onclick = () => enter(true);
      $('#starRetry').onclick = flush;
      $('#starRankingDetails').ontoggle = () => {
        if (!$('#starRankingDetails').open) return;
        $('#starRanking').textContent = '순위를 불러오는 중…';
        post({type:'ojjuda-game-ranking'});
      };
      addEventListener('message', receive);
      addEventListener('online', flush);
      addEventListener('online', checkFoodHistory);
      addEventListener('online', sendBoost);
      addEventListener('pagehide', () => save(game.getState()));
      if (parent === window) {
        location.replace('/world.html?game=saetbyeol');
      } else post({type:'ojjuda-game-ready'});
    }
  };
})();
