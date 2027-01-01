(function () {
  'use strict';
  const games = { onecard: ['▦', '원카드'], yut: ['♧', '윷놀이'], drinking: ['🎉', '파티게임'], tank: ['🪖', '탱크게임'], tour: ['🌏', '마블'], ttang: ['🟣', '월드땅따먹기'], janggi: ['🀄', '장기'], chess: ['♟️', '체스'], carom4: ['🎱', '4구'], carom3: ['🎯', '3구'], pool8: ['🎱', '포켓볼'], matgo: ['🎴', '막고'] };
  const drinkingKinds = new Set(['drinking','croc','liar','king','minority','mission','bottle','bomb','stopwatch','truth','initial','fingers','imagevote','updown']);
  const nativeGames = new Set(['onecard','yut','tank','tour','ttang']);
  const drinkingLink = (shortcut = false) => `<a class="btn pri" data-drinking-hub${shortcut ? ' data-drinking-shortcut' : ''} href="/games/drinking/?mode=multi">파티게임 입장</a>`;
  const roomNumberOrder = new Intl.Collator(undefined,{numeric:true}).compare;
  const ACTIVE_POLL_MS = 4000, IDLE_POLL_MS = 6000;
  const layouts = [['eheh', '상마상마'], ['hehe', '마상마상'], ['ehhe', '상마마상'], ['heeh', '마상상마']];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const errors = {
    not_signed_in: '로그인한 회원만 대전방을 이용할 수 있어요.', banned: '지금은 대전방을 이용할 수 없어요.',
    invalid_password: '비밀번호는 4~32자로 정해 주세요.', invalid_title: '방 제목을 1~40자로 입력해 주세요.', room_full: '다른 사람이 먼저 참여했어요. 다른 방을 골라 주세요.',
    room_unavailable: '이미 닫혔거나 참여할 수 없는 방이에요.', room_in_progress: '참여 중인 방이 있어요. 내 방의 새 게임을 누르거나 대기를 취소해 주세요.',
    match_in_progress: '진행 중인 막고를 먼저 마무리해 주세요.', room_rate_limit: '방을 너무 빠르게 만들었어요. 잠시 후 다시 시도해 주세요.',
    room_already_started: '상대가 참여해 대전이 시작됐어요. 나가려면 내 방의 새 게임을 눌러 주세요.',
    adult_required: '이 게임은 생년월일을 등록한 성인 회원만 이용할 수 있어요.',
    gold_empty: '막고 골드를 먼저 충전해 주세요.', not_room_owner: '방장만 대기를 취소할 수 있어요.'
  };
  function message(error) {
    const code = Object.keys(errors).find(key => String(error?.message || error?.code || '').includes(key));
    return errors[code] || '연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
  }
  function shortcut(kind) {
    if (drinkingKinds.has(kind)) return window.OjjudaMatgoAccess?.visible(19) === true ? drinkingLink(true) : '';
    return `<button class="btn pri arcade-create-shortcut" data-arcade-action="create" data-kind="${escape(kind)}">방 제목을 정하고 공개 대전방 만들기</button>`;
  }
  function markup() { return '<section class="arcade-rooms" data-arcade-rooms aria-label="오락실 대전방"></section>'; }
  function feedMarkup() { return '<div class="arcade-room-feed" data-arcade-room-feed data-room-list aria-label="열린 대전방"></div>'; }
  function create(options) {
    const fixedKind = Object.hasOwn(games, options.fixedKind) ? options.fixedKind : '';
    let root = null, list = null, owner = null, epoch = 0, timer = null, polling = false, pollAgain = false, lastRead = null, busy = false, disposed = false;
    let rooms = [], mine = null, canMatgo = false, issue = '', signature = '', openedMatch = null, waitingRoom = null;
    let openingRoom = null, retryDelay = 0, readController = null;
    let filter = fixedKind, query = '', availableOnly = false;
    const inPlay = () => document.documentElement.dataset.playStoreAgit === 'true';
    const allowedRoom = room => !drinkingKinds.has(room.kind) && !['poker','roulette','bang'].includes(room.kind) &&
      (!fixedKind || room.kind === fixedKind);
    const joinable = room => room.status === 'waiting' && !room.is_member && !room.is_host &&
      Number(room.players) < Number(room.capacity) && (room.kind !== 'matgo' || canMatgo);
    const current = id => !disposed && id && options.getUserId() === id;
    const drinkingAllowed = () => Boolean(!inPlay() && current(owner) && options.matgoAllowed?.() === true);
    const offline = () => window.navigator.onLine === false;
    const paused = () => offline() || document.hidden || document.body.classList.contains('gaming') || document.body.classList.contains('matgo-open') || !!document.querySelector('#gov,#matgo-overlay,#ttang-overlay,.tour-game-dialog,#bd-root');
    const needsUpdates = () => !disposed && owner && !paused() && (root?.isConnected || mine?.status === 'waiting' || mine?.status === 'playing');
    // Detect an opponent promptly; casual lobby browsing needs fewer server reads.
    const pollInterval = () => mine?.status === 'waiting' || mine?.status === 'playing' ? ACTIVE_POLL_MS : IDLE_POLL_MS;
    async function call(action, params = {}, signal) {
      const request = options.client.rpc('arcade_room_service', { p_action: action, ...params });
      const { data, error } = await (signal && request.abortSignal ? request.abortSignal(signal) : request);
      if (error) throw error;
      if (!data?.ok) throw Error('unavailable');
      return data;
    }
    function schedule() {
      if (!needsUpdates()) { clearTimeout(timer); timer = null; return; }
      if (timer || polling || busy) return;
      timer = setTimeout(() => void poll(), retryDelay || pollInterval());
    }
    function backoff() {
      const base = Math.max(pollInterval(), retryDelay);
      retryDelay = Math.min(60000, Math.round(base * (1.5 + Math.random() * 0.5)));
    }
    let suspended = paused();
    function activityChanged() {
      const next = paused();
      if (next === suspended) return;
      suspended = next;
      if (next) { clearTimeout(timer); timer = null; }
      else if (needsUpdates()) void poll(true);
    }
    function connectionChanged() {
      activityChanged();
      render();
    }
    function card(room) {
      const [, name] = games[room.kind] || ['', '게임'];
      const artwork = /^(carom|pool)/.test(room.kind) ? 'carom4' : Object.hasOwn(games, room.kind) ? room.kind : 'tank';
      const artworkUrl = room.kind === 'yut' ? '/games/yut/cover.webp?v=1' : room.kind === 'onecard' ? '/assets/design/games/onecard.webp?v=20261120-onecard7' : `/assets/design/games/${artwork}.svg`;
      const playing = room.status === 'playing';
      const full = room.status === 'waiting' && Number(room.players) >= Number(room.capacity);
      let action = room.is_member ? (playing ? '새 게임' : room.native ? '대기실 열기' : '대기 중') : playing ? '대전 중' : full ? '만석' : '참여';
      if (['onecard','yut'].includes(room.kind) && room.is_member && playing) action = '게임 이어하기';
      if (openingRoom?.roomNo === room.room_no) action = '입장 중…';
      return `<article class="arcade-room-card${room.is_member ? ' mine' : ''}">
        <div class="arcade-room-game"><img src="${artworkUrl}" alt="" width="36" height="28"><b>${name}</b></div>
        <div class="arcade-room-copy"><span class="arcade-room-number">방 #${escape(room.room_no)}${room.is_host ? ' · 내 방' : room.is_member ? ' · 참여한 방' : ''}</span><h4>${escape(room.title)}</h4><p>${escape(room.host_name)} <span>· ${escape(room.players)}/${escape(room.capacity)}명</span></p>
          ${room.is_member && !playing && window.OjjudaPartyRooms && root?.closest('.arcade-home,#party-room-panel') ?
            `<div class="party-share">${root.closest('#party-room-panel') ? '' : `<button type="button" class="btn sm" data-party-invite="${escape(room.room_no)}">친구 초대</button>`}<button type="button" class="btn sm" data-act="party-invite-group" data-v="${escape(room.room_no)}">그룹에 초대</button><span role="status"></span></div>` : ''}</div>
        <div class="arcade-room-actions"><span class="arcade-room-state${playing ? ' playing' : ''}">${playing ? '대전 중' : full ? '시작 대기' : '상대 기다리는 중'}</span>
        <div class="arcade-room-buttons">${room.is_host && !playing ? `<button class="btn sm arcade-cancel" data-arcade-action="cancel" data-room="${escape(room.room_no)}"${busy ? ' disabled' : ''}>대기 취소</button>` : ''}
        <button class="btn sm${(!playing && !full) || room.is_member ? ' pri' : ''}" data-arcade-action="join" data-room="${escape(room.room_no)}"${busy || (playing && !room.is_member) || (!playing && room.is_member && !room.native) || (!room.is_member && room.players>=room.capacity) ? ' disabled' : ''}>${action}</button></div></div></article>`;
    }
    function emptyRoomMessage(search, status) {
      if (!owner) return '로그인하면 대전방을 만들고 참여할 수 있어요.';
      if (status) return '';
      if (lastRead === null) return '열린 대전방을 불러오는 중이에요.';
      return search || filter ? '조건에 맞는 방이 없어요.' : '아직 열린 방이 없어요.<br>첫 대전방을 만들어 보세요.';
    }
    function render() {
      const canDrink = drinkingAllowed();
      if (!canDrink) document.querySelectorAll('[data-drinking-shortcut]').forEach(link => link.remove());
      const form = document.getElementById('arcade-room-form');
      if (form) {
        const select = form.elements.kind;
        const option = select.querySelector('option[value="drinking"]');
        if (Boolean(option) !== canDrink) {
          const wasSelected = select.value === 'drinking';
          if (canDrink) {
            const choice = new Option(games.drinking.join(' '), 'drinking');
            select.add(choice, 0);
          } else {
            option.remove();
            if (wasSelected) select.value = 'janggi';
          }
          form.querySelector('[data-create-drinking]').innerHTML = canDrink ? drinkingLink() : '';
          if (wasSelected) select.onchange();
        }
      }
      if (!root?.isConnected) return;
      if (!root.querySelector('[data-room-filter]')) {
        root.innerHTML = `<div class="arcade-rooms-head"><div><h3>${root.closest('#party-room-panel') ? '방 찾기' : '대전방'}</h3><p>함께할 상대를 찾아보세요.</p></div><button class="btn pri" data-arcade-action="create">＋ 방 만들기</button></div>
          <div class="arcade-room-filters"><select aria-label="대전방 게임 선택" data-room-filter><option value="">모든 게임</option></select><input class="inp" type="search" data-room-search maxlength="40" placeholder="방번호 또는 제목 검색" aria-label="방번호 또는 제목 검색"></div>
          <button type="button" class="btn sm ghost" data-arcade-action="toggle-available" hidden>참여 가능만 보기</button>
          <p class="arcade-room-issue" data-room-issue role="status" hidden></p>
          <button class="arcade-room-retry" data-arcade-action="refresh">방 목록 새로고침</button>${feedMarkup()}`;
        root.querySelector('[data-room-search]').value = query;
        signature = '';
      }
      let nextList = root.querySelector('[data-arcade-room-feed]') || root.querySelector('[data-room-list]');
      // Older cached shells can still display rooms until their next refresh.
      if (!nextList) { nextList = document.createElement('div'); nextList.dataset.roomList = ''; root.append(nextList); }
      if (list !== nextList) { list = nextList; signature = ''; }
      const select = root.querySelector('[data-room-filter]');
      const choices = Object.entries(games).filter(([kind]) => (!fixedKind || kind === fixedKind) && (kind === 'drinking' ? canDrink : !['matgo'].includes(kind) || canMatgo));
      if (select.options.length !== choices.length + 1 || choices.some(([kind], i) => select.options[i + 1]?.value !== kind)) {
        select.innerHTML = '<option value="">모든 게임</option>' + choices.map(([kind, [, name]]) => `<option value="${kind}">${name}</option>`).join('');
      }
      if (filter && !choices.some(([kind]) => kind === filter)) filter = '';
      select.value = filter;
      select.hidden = !!fixedKind;
      const drinking = filter === 'drinking';
      root.querySelector('[data-room-search]').disabled = drinking;
      const warning = root.querySelector('[data-room-issue]');
      const status = offline() ? '연결이 끊겼어요. 연결되면 방 목록을 다시 확인해요.' : issue;
      if (warning.hidden !== !status) warning.hidden = !status;
      if (warning.textContent !== status) warning.textContent = status;
      const jump = document.querySelector('[data-arcade-action="available"]');
      const toggle = root.querySelector('[data-arcade-action="toggle-available"]');
      const ready = owner && !status && lastRead !== null;
      const count = ready ? rooms.filter(joinable).length : 0;
      if (jump && !fixedKind) {
        jump.hidden = !owner;
        jump.disabled = !ready;
        const label = ready ? '참여 가능 '+count+'개' : status ? '대전방 확인 불가' : '대전방 확인 중';
        if (jump.textContent !== label) jump.textContent = label;
      }
      if (toggle) {
        toggle.hidden = !owner;
        toggle.setAttribute('aria-pressed', String(availableOnly));
        const label = availableOnly ? '모든 방 보기' : '참여 가능만 보기';
        if (toggle.textContent !== label) toggle.textContent = label;
      }
      const text = query.trim().replace(/^#/, '').toLocaleLowerCase();
      const shown = rooms.filter(r => (!availableOnly || (ready && joinable(r))) && (!filter || r.kind === filter) && (!text || String(r.room_no).toLowerCase().includes(text) || r.title.toLocaleLowerCase().includes(text)));
      if (!availableOnly && !drinking && mine && !shown.some(r => r.room_no === mine.room_no)) shown.unshift(mine);
      shown.sort((a, b) => roomNumberOrder(String(a.room_no),String(b.room_no)));
      const empty = !drinking && !shown.length ? (availableOnly && ready && count === 0 ? '지금 참여 가능한 방이 없어요.' : emptyRoomMessage(text, status)) : '';
      const next = JSON.stringify([shown, busy, owner, filter, empty]);
      if (signature !== next) {
        const chat = list.closest('.plog'), atBottom = chat && chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
        signature = next;
        list.innerHTML = drinking ? drinkingLink() : shown.length ? shown.map(card).join('')
          : empty ? `<p class="arcade-room-empty">${empty}</p>` : '';
        if (atBottom) chat.scrollTop = chat.scrollHeight;
      }
      root.querySelector('[data-arcade-action="create"]').disabled = busy || !owner;
    }
    async function openMatch(room, automatic = false) {
      const actor = owner;
      if (!room?.match_id || room.status !== 'playing' || !room.is_member || !current(actor)) return;
      if (automatic && (paused() || openedMatch === room.match_id || !options.canOpen())) return;
      // Mark before awaiting to prevent overlapping polls opening the same game twice.
      const previous = openedMatch; openedMatch = room.match_id;
      try { await options.onOpen(room, actor); }
      catch (error) { if (current(actor)) { openedMatch = previous; options.notify(message(error)); } }
    }
    async function poll(fresh = false) {
      clearTimeout(timer); timer = null;
      if (!needsUpdates()) return;
      if (polling || busy) { if (fresh) pollAgain = true; schedule(); return; }
      const actor = owner, revision = epoch;
      polling = true; pollAgain = false;
      const controller = new AbortController();
      readController = controller;
      const deadline = setTimeout(() => controller.abort(), 10000);
      try {
        const [primary,extra] = await Promise.allSettled([
          options.readRooms ? options.readRooms(controller.signal) : call('list', {}, controller.signal), options.extraRooms?.(controller.signal) || []
        ]);
        // A return/manual refresh supersedes this read. Applying it first could
        // open an old match and pause the fresh read queued below.
        if (!current(actor) || revision !== epoch || pollAgain || offline()) return;
        if (primary.status === 'rejected') throw primary.reason;
        const data = primary.value;
        const partial = extra.status === 'rejected';
        rooms = [...(data.rooms || []), ...(partial ? [] : extra.value)].filter(allowedRoom);
        mine = data.mine && allowedRoom(data.mine) ? data.mine : rooms.find(room => room.is_member) || null;
        canMatgo = data.can_matgo === true;
        issue = partial ? '일부 게임의 방 목록을 불러오지 못했어요. 잠시 후 다시 확인해요.' : '';
        if (partial) backoff(); else retryDelay = 0;
        lastRead = Date.now();
        if (mine?.status === 'waiting') waitingRoom = mine.room_no;
        else if (!mine) waitingRoom = null;
        // Only a waiting room observed in this visit may enter automatically.
        // A saved playing room from a previous visit is never resumed.
        const justStarted = mine?.status === 'playing' && waitingRoom === mine.room_no;
        render();
        if (!mine?.native && justStarted) { await openMatch(mine, true); if (openedMatch === mine.match_id) waitingRoom = null; }
      } catch (error) { if (current(actor) && revision === epoch && !pollAgain && !offline()) { backoff(); issue = message(error); render(); } }
      finally { clearTimeout(deadline); readController = null; polling = false; if (pollAgain) { pollAgain = false; void poll(); } else schedule(); }
    }
    function sync() {
      if (disposed) return;
      const actor = options.getUserId();
      const changedOwner = actor !== owner;
      if (changedOwner) {
        readController?.abort();
        if (openingRoom) { openingRoom = null; busy = false; }
        if (owner && document.getElementById('arcade-room-form')) options.closeModal();
        epoch++; owner = actor; rooms = []; mine = null; openedMatch = null; waitingRoom = null; issue = ''; signature = '';
        lastRead = null; retryDelay = 0; availableOnly = false; canMatgo = options.matgoAllowed?.() === true; clearTimeout(timer); timer = null;
      }
      const node = document.querySelector('[data-arcade-rooms]');
      const changed = root !== node; root = node;
      if (changed) signature = '';
      render();
      if (changedOwner && owner) void poll(true);
      else if (changed && root && owner && !retryDelay && (lastRead === null || Date.now() - lastRead >= pollInterval())) void poll();
      else schedule();
    }
    function layoutSelect(selected) {
      return `<label class="field">장기 시작 배치<select class="inp" name="layout">${layouts.map(([code, label]) => `<option value="${code}"${code === selected ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`;
    }
    function revealMine() { list?.querySelector('.arcade-room-card.mine')?.scrollIntoView({ block: 'nearest' }); }
    function created(room) {
      sync();
      if (drinkingKinds.has(room?.kind)) return;
      if (!owner || !room?.is_host || !room.is_member || !Number.isSafeInteger(room.room_no) || !games[room.kind] || typeof room.title !== 'string' || room.status !== 'waiting') { void poll(true); return; }
      // The same-origin game sends the server's safe room card; joining still requires the RPC.
      epoch++; mine = room; waitingRoom = room.room_no; rooms = rooms.filter(r => r.room_no !== room.room_no); rooms.push(room);
      issue = ''; render(); revealMine(); void poll(true);
    }
    async function perform(action, params, actor) {
      busy = true; epoch++; render();
      try {
        const data = await call(action, params);
        if (!current(actor)) return null;
        mine = data.room.status === 'closed' ? null : data.room;
        if (mine?.status === 'waiting') waitingRoom = mine.room_no;
        else if (!mine) waitingRoom = null;
        rooms = rooms.filter(r => r.room_no !== data.room.room_no);
        if (mine) rooms.unshift(mine);
        issue = ''; render(); return data.room;
      } finally { busy = false; render(); schedule(); }
    }
    function openCreate(kind = filter || 'janggi') {
      sync();
      if (drinkingKinds.has(kind)) kind = 'drinking';
      if (!owner) { options.notify(errors.not_signed_in); return; }
      const canDrink = drinkingAllowed();
      if (kind === 'drinking' && !canDrink) { options.notify(errors.adult_required); return; }
      if (mine && kind !== 'drinking') { options.goArcade(); options.closeModal(); options.notify(errors.room_in_progress); return; }
      const allowed = Object.entries(games).filter(([id]) => (!fixedKind || id === fixedKind) && (id === 'drinking' ? canDrink : !['matgo'].includes(id) || (canMatgo || options.matgoAllowed?.() === true)));
      if (!allowed.some(([id]) => id === kind)) kind = allowed[0][0];
      const actor = owner, initial = games[kind][1] + ' 같이 한 판 해요';
      options.renderModal(`<div class="mhead"><h3>대전방 만들기</h3><button class="btn sm ghost" data-act="close">닫기</button></div>
        <form id="arcade-room-form" class="arcade-room-form"><label class="field">게임<select class="inp" name="kind">${allowed.map(([id, [emoji, name]]) => `<option value="${id}"${id === kind ? ' selected' : ''}>${emoji} ${name}</option>`).join('')}</select></label>
        <div data-create-drinking hidden>${canDrink ? drinkingLink() : ''}</div>
        <div data-create-fields><label class="field">방 제목<input class="inp" name="title" maxlength="40" required value="${escape(initial)}" autocomplete="off"></label>
        <div data-create-layout${kind === 'janggi' ? '' : ' hidden'}>${layoutSelect('eheh')}</div>
        <div data-create-capacity hidden><label class="field">최대 인원<select class="inp" name="capacity"></select></label></div>
        <p class="note">방번호는 자동으로 붙어요. 만든 방은 오락실 대전방 목록에 표시돼요.</p><p data-room-message role="status"></p>
        <div class="mfoot"><button class="btn" type="button" data-act="close">취소</button><button class="btn pri" type="submit">방 만들고 기다리기</button></div></div></form>`, '대전방 만들기');
      const form = document.getElementById('arcade-room-form');
      let previousTitle = initial, configuredKind = '', request = null, lastParams = '';
      const chooseKind = () => {
        const value = form.elements.kind.value;
        const drinking = value === 'drinking';
        form.querySelector('[data-create-drinking]').hidden = !drinking;
        form.querySelector('[data-create-fields]').hidden = drinking;
        form.elements.title.required = !drinking;
        form.querySelector('[data-room-message]').textContent = '';
        if (drinking || value === configuredKind) return;
        configuredKind = value;
        if (form.elements.title.value === previousTitle) form.elements.title.value = games[value][1] + ' 같이 한 판 해요';
        previousTitle = games[value][1] + ' 같이 한 판 해요';
        form.querySelector('[data-create-layout]').hidden = value !== 'janggi';
        const min=value==='onecard'?5:2,max=value==='onecard'?5:value==='tank'?12:['tour','yut'].includes(value)?8:2;
        form.querySelector('[data-create-capacity]').hidden=min===max;
        form.elements.capacity.innerHTML=Array.from({length:max-min+1},(_,i)=>`<option value="${i+min}"${i+min===(value==='onecard'?5:Math.min(4,max))?' selected':''}>${i+min}명</option>`).join('');
      };
      form.elements.kind.onchange=chooseKind;chooseKind();
      form.onsubmit = async event => {
        event.preventDefault(); if (busy || !current(actor)) return;
        const title = form.elements.title.value.trim(), kind = form.elements.kind.value, layout = form.elements.layout.value;
        if (kind === 'drinking') { form.querySelector('[data-drinking-hub]').click(); return; }
        if (mine) { form.querySelector('[data-room-message]').textContent = errors.room_in_progress; return; }
        if (!title || [...title].length > 40) { form.querySelector('[data-room-message]').textContent = errors.invalid_title; return; }
        const capacity=Number(form.elements.capacity.value)||2;
        const fingerprint = JSON.stringify([kind, title, layout,capacity]);
        if (fingerprint !== lastParams) { request = crypto.randomUUID(); lastParams = fingerprint; }
        const controls = [...form.querySelectorAll('input,select,button')]; controls.forEach(el => el.disabled = true);
        form.querySelector('[data-room-message]').textContent = '방을 만들고 있어요…';
        try {
          if(nativeGames.has(kind)){
            busy=true;render();options.goArcade();
            await options.onCreateNative(kind,{title,capacity,request_id:request});
            if(!current(actor))return;
            options.closeModal();options.goArcade();void poll(true);return;
          }
          if(kind==='matgo'&&typeof window.openMatgo==='function'){options.closeModal();options.goArcade();await window.openMatgo({createTitle:title,createRequest:request});return;}
          const room = await perform('create', { p_kind: kind, p_title: title, p_options: { request_id: request, layout } }, actor);
          if (!room) return;
          if (form.isConnected) options.closeModal(); options.goArcade(); sync(); revealMine();
          options.notify(`방 #${room.room_no}을 만들었어요. 상대가 참여하면 시작해요.`); void poll(true);
        } catch (error) { if (current(actor) && form.isConnected) form.querySelector('[data-room-message]').textContent = message(error); }
        finally { busy=false;controls.forEach(el => el.disabled = false);render();schedule(); }
      };
      if (kind === 'drinking') form.querySelector('[data-drinking-hub]').focus();
      else if (document.querySelector('#party-room-panel')) {
        // The default title is ready. Keep the keyboard closed until the host edits it.
        form.elements.kind.focus({preventScroll:true});
      } else { form.elements.title.focus(); form.elements.title.select(); }
    }
    async function join(room, layout) {
      const actor = owner;
      if (busy || !current(actor)) return;
      try {
        if(room.kind==='matgo'&&!room.is_member&&typeof window.openMatgo==='function'){await window.openMatgo({joinRoom:room.room_no});return;}
        const updated = await perform('join', { p_room: room.room_no, p_options: layout ? { layout } : {} }, actor);
        if (!updated) return;
        if (document.getElementById('arcade-join-form')) options.closeModal();
        await openMatch(updated); void poll(true);
      } catch (error) { if (current(actor)) { options.notify(message(error)); void poll(true); } }
    }
    async function chooseRoom(room) {
      const fresh = room.is_member && room.status === 'playing';
      if (fresh || room.native) {
        const actor = owner, open = fresh ? options.onFreshGame : options.onOpen;
        if (busy || !current(actor) || typeof open !== 'function') return;
        const entry = { roomNo: room.room_no };
        openingRoom = entry; busy = true; epoch++; render();
        try {
          await Promise.resolve();
          if (openingRoom === entry && current(actor)) await open.call(options, room, actor);
        } catch (error) {
          if (openingRoom === entry && current(actor)) options.notify(message(error));
        } finally {
          if (openingRoom === entry) {
            openingRoom = null; busy = false; render();
            if (fresh && current(actor)) void poll(true);
            else schedule();
          }
        }
        return;
      }
      if (room.kind !== 'janggi' || room.is_member) { void join(room); return; }
      options.renderModal(`<div class="mhead"><h3>방 #${escape(room.room_no)} 참여</h3><button class="btn sm ghost" data-act="close">닫기</button></div><form id="arcade-join-form"><p>${escape(room.title)}</p>${layoutSelect('hehe')}<div class="mfoot"><button type="button" class="btn" data-act="close">취소</button><button type="submit" class="btn pri">이 배치로 참여</button></div></form>`, '장기방 참여');
      document.getElementById('arcade-join-form').onsubmit = event => { event.preventDefault(); void join(room, event.target.elements.layout.value); };
    }
    async function cancelNative(room, actor) {
      busy = true;
      const revision = ++epoch;
      render();
      try {
        await options.onCancelNative(room);
        if (!current(actor) || revision !== epoch) return false;
        rooms = rooms.filter(item => item.room_no !== room.room_no);
        if (mine?.room_no === room.room_no) {
          mine = null;
          waitingRoom = null;
        }
        return true;
      } finally {
        busy = false;
        render();
        schedule();
      }
    }
    async function click(event) {
      if (event.target.closest('[data-drinking-hub]') && !drinkingAllowed()) {
        event.preventDefault();
        sync();
        options.notify(owner ? errors.adult_required : errors.not_signed_in);
        return;
      }
      const button = event.target.closest('[data-arcade-action]');
      if (!button || button.disabled || disposed) return;
      const action = button.dataset.arcadeAction;
      if (action === 'available' || action === 'toggle-available') {
        if (!root?.isConnected || !current(owner)) return;
        availableOnly = action === 'available' || !availableOnly;
        if (action === 'available') {
          filter = fixedKind; query = '';
          root.querySelector('[data-room-search]').value = '';
        }
        render();
        if (action === 'available') root.scrollIntoView?.({block:'start'});
        return;
      }
      if (action === 'create') { openCreate(button.dataset.kind); return; }
      if (action === 'refresh') { void poll(true); return; }
      const room = rooms.find(r => String(r.room_no) === button.dataset.room) || (String(mine?.room_no) === button.dataset.room ? mine : null);
      if (!room || busy) return;
      if (action === 'join') void chooseRoom(room);
      if (action === 'cancel') {
        const actor = owner;
        if (!current(actor)) return;
        try {
          const canceled = room.native ? await cancelNative(room, actor) : await perform('cancel', { p_room: room.room_no }, actor);
          if (canceled && current(actor)) options.notify('대전방을 닫았어요.');
        }
        catch (error) { if (current(actor)) options.notify(message(error)); }
        void poll(true);
      }
    }
    function input(event) {
      if (!root?.contains(event.target)) return;
      if (event.target.matches('[data-room-search]') && query !== event.target.value) { query = event.target.value; render(); }
      if (event.target.matches('[data-room-filter]') && filter !== event.target.value) { filter = event.target.value; if (filter === 'drinking') availableOnly = false; render(); }
    }
    document.addEventListener('click', click);
    document.addEventListener('input', input);
    document.addEventListener('change', input);
    document.addEventListener('visibilitychange', activityChanged);
    window.addEventListener('offline', connectionChanged);
    window.addEventListener('online', connectionChanged);
    const stopAccessWatch = window.OjjudaMatgoAccess?.subscribe?.(sync);
    const observer = new MutationObserver(activityChanged);
    observer.observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] });
    const modalRoot = document.getElementById('modal-root');
    if (modalRoot) observer.observe(modalRoot, { childList: true });
    const refresh = () => poll(true);
    window.addEventListener('ojjuda:arcade-rooms-changed', refresh);
    function waitingFor(actor,number) {
      return current(actor) && actor===owner && !issue && !busy && mine?.status==='waiting' &&
        mine.is_member && mine.room_no===number && Number.isSafeInteger(number) && number>0;
    }
    return { sync, openCreate, created, refresh, waitingFor, dispose() { disposed = true; epoch++; readController?.abort(); clearTimeout(timer); stopAccessWatch?.(); observer.disconnect(); window.removeEventListener('offline', connectionChanged); window.removeEventListener('online', connectionChanged); document.removeEventListener('visibilitychange', activityChanged); document.removeEventListener('click', click); document.removeEventListener('input', input); document.removeEventListener('change', input); window.removeEventListener('ojjuda:arcade-rooms-changed', refresh); } };
  }
  window.OjjudaArcadeRooms = { create, markup, feedMarkup, shortcut, message };
})();
