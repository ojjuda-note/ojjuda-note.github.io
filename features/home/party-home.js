/* The home is a launcher. The existing games and groups still own each session. */
(()=>{
  'use strict';
  const defaults = ['yut','onecard','tank','stacker'];
  const online = new Set(['yut','onecard','tank','tour','ttang']);
  const titles = {yut:'윷놀이', onecard:'원카드', tank:'탱크', stacker:'탑 쌓기', tour:'마블'};
  const login = '/?auth=login&amp;next=world&amp;from=agit';
  const requestKey = 'ojjuda:party:after-login';
  const lastKey = id => 'ojjuda:party:last:' + id;
  const glyph = {
    plus:'M12 5v14M5 12h14',
    door:'M4 12h12m-5-5 5 5-5 5M14 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5',
    close:'M6 6l12 12M6 18 18 6', next:'m9 6 6 6-6 6',
    users:'M15 20v-1a6 6 0 0 0-12 0v1M12.5 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M16 5a3.2 3.2 0 0 1 0 6m1 3a5 5 0 0 1 4 5v1',
    tasks:'M21 12a9 9 0 1 1-6-8.5M8 11l4 4 9-10',
    cup:'M6 4h12v5a6 6 0 0 1-12 0V4Zm0 2H2c0 5 2 6 5 6m11-6h4c0 5-2 6-5 6m-5 3v5m-5 1h10',
    more:'M5 12h.3m6.5 0h.3m6.6 0h.3',
    play:'M7 6h10c2 0 3 2 3.6 5l1.2 6c.4 2.6-2.3 3.6-4 2L15 16H9l-2.8 3c-1.7 1.6-4.4.6-4-2l1.2-6C4 8 5 6 7 6ZM6 11h4M8 9v4m7-1h.2M17 10h.2',
    moon:'M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10Z',
    pulse:'M2 12h5l3-7 4 14 3-7h5',
    star:'M12 2c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10Z',
    chat:'M3 5h18v12H9l-6 4V5ZM7 9h10M7 13h6',
    pin:'M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0Zm-4 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z'
  };
  const icon = id => `<svg width="22" height="22" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${id==='more'?4:1.9}" stroke-linecap="round" stroke-linejoin="round"><path d="${glyph[id]}"/></svg>`;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const button = (attrs, content) => `<button type="button" ${attrs}>${content}</button>`;
  const dialog = (id,title,html) => `<dialog id="${id}" class="party-sheet" aria-labelledby="${id}-title" data-world-swipe="off">
    <header><h2 id="${id}-title">${title}</h2>${button('data-party-close aria-label="닫기"',icon('close'))}</header>${html}</dialog>`;
  const panel = id => `data-party-panel="${id}" aria-controls="${id}" aria-haspopup="dialog"`;
  const links = entries => entries.map(([glyph,label,href,fee])=>
    `<a href="${href}">${icon(glyph)}${label}${fee?`<small>${fee}</small>`:''}${icon('next')}</a>`).join('');
  const ranking = '/features/arcade/monthly-ranking.html?v=20261220-table11';
  const artwork = new Set([...defaults,'archery','breakout','mines','mole','sacheonseong','saetbyeol','solitaire','screw','spot','runner','tour','ttang']);
  let member, groupPreview, challengeOpened = false;
  function remember(owner,id) {
    if (owner && artwork.has(id)) {
      try { localStorage.setItem(lastKey(owner),id); } catch {}
    }
  }
  function playable(id,games) {
    // Tank and Tour launch through standalone loaders, outside the score catalog.
    return artwork.has(id) && !(games[id]?.age >= 19) && !!(titles[id] || games[id]);
  }
  function lastGame(owner,games) {
    if (!owner) return '';
    let id;
    try { id = localStorage.getItem(lastKey(owner)); } catch {}
    if (!id) id = window.OjjudaAgitHub.recentGames(owner)[0];
    return playable(id,games) ? id : '';
  }
  function gameTile(id,games,recent) {
    const name = escape(titles[id] || games[id].name);
    const pic =
      `<img class="party-cover" width="480" height="320" decoding="async" src="${id==='yut'?'/games/yut/cover.webp':'/assets/design/games/'+id+'.webp'}" alt="">`;
    const label = `${pic}<span class="party-game-name">${name}</span>${recent?'<small>최근</small>':''}`;
    const target = id==='yut' ? '/games/yut/?v=20261216-yut-ai1' : id==='onecard' ? '/games/onecard/?v=20261204-onecard-account1' : '';
    const attrs = `class="party-game" data-v="${id}" aria-label="${name}${recent?' 다시 한 판':''}"`;
    return target ? `<a ${attrs} href="${target}">${label}</a>` : button(`${attrs} data-act="party-game"`,label);
  }
  function markup({options,games,actions,done,total}) {
    const {guest,owner,challenge,weekly,greeting} = options;
    const last = lastGame(guest ? null : owner,games);
    const available = id => document.documentElement?.dataset?.playStoreAgit !== 'true' ||
      window.OjjudaPlayScope?.allowsFeature(id) === true;
    const picks = [...new Set([last,...defaults,'mole','archery','runner'])]
      .filter(id => id && playable(id,games) && available(id)).slice(0,4);
    const make = `${icon('plus')}방 만들기`;
    const create = guest
      ? `<a class="party-primary" data-party-login="create" aria-label="로그인하고 방 만들기" href="${login}">${make}</a>`
      : button(`class="party-primary" data-arcade-action="create" data-kind="${online.has(last)?last:'yut'}" aria-haspopup="dialog"`,make);
    const quick = guest
      ? button('data-act="party-group-find"',icon('users')+'그룹 둘러보기') + `<a id="agit-entry-login" href="${login}">${icon('door')}로그인</a>`
      : button('data-act="party-group" data-party-group-preview',icon('users')+'<span class="party-group-label">내 그룹<small hidden></small></span>')+
        button('data-act="party-group-find"',icon('plus')+'그룹 찾기');
    return `<div id="agit-hub-view" class="party-home" data-agit-hub data-party-home${guest?' data-guest-entrance':''}${challenge?' data-week-challenge':''}>
      <header class="party-hero">
        <img class="party-scene" src="/features/home/party-night.webp?v=1" alt="" width="1983" height="793" decoding="async" fetchpriority="high">
        <h1>우리들의<strong>파티룸<svg aria-hidden="true" viewBox="0 0 40 40"><path d="M16 0C17 12 20 15 32 16 20 17 17 20 16 32 15 20 12 17 0 16 12 15 15 12 16 0ZM32 24Q32 32 40 32 32 32 32 40 32 32 24 32 32 32 32 24Z"/></svg></strong></h1>
        <div class="party-cta" data-party-return hidden></div>
        <div class="party-cta party-start">${create}${button('data-party-browse aria-controls="party-room-panel" aria-haspopup="dialog"',icon('door')+'방 찾기')}</div>
      </header>
      <nav class="party-tools party-community" aria-label="그룹 및 더보기">${quick}${button(panel('party-more'),icon('more')+'더보기')}</nav>
      <section aria-labelledby="party-games-heading">
        <div class="party-bar"><h2 id="party-games-heading">${icon('play')}바로 한 판</h2>
          ${button('data-act="tab" data-tab="arcade" aria-label="오락실 전체 게임 보기"','전체 게임'+icon('next'))}</div>
        <div class="party-games">${picks.map(id=>gameTile(id,games,id===last)).join('')}</div>
      </section>
      ${dialog('party-room-panel','방 찾기',window.OjjudaPartyRooms.markup({guest}))}
      ${guest?'':dialog('party-today','오늘의 활동',`<p class="party-greeting"${greeting?'':' hidden'}><span data-agit-home-copy>${escape(greeting)}</span></p><div class="agit-hub">${actions}</div>`)}
      ${dialog('party-more','더보기',`<div class="party-links">
        ${guest?`<a id="agit-entry-signup" href="/?auth=signup&amp;next=world&amp;from=agit">${icon('users')}회원가입${icon('next')}</a>`:
        button(panel('party-today'),`${icon('tasks')}오늘의 미션 <small>${done}/${total}</small>${icon('next')}`)}
        ${links([['cup','게임 순위',ranking]])}
        ${weekly?button('data-party-week',icon('play')+'주간 대회 · 탑 쌓기'+icon('next')):''}
        ${links([['moon','별보기','/star/'],['pulse','바이오리듬','/features/biorhythm/','5 ZU · 24시간'],['star','오늘의 운세','/features/fortune/','10 ZU · 24시간'],['chat','공원','/park/'],['users','파장','/pajang/'],['pulse','수명시계','/lifetime/'],['star','포커스(Android)','https://play.google.com/store/apps/details?id=kr.framenote.camera.studio&amp;hl=ko','테스터 전용'],['users','포커스 테스터 신청','/tester/?from=focus']])}
        ${button('data-act="feedback-open"',icon('chat')+'의견 보내기'+icon('next'))}</div>`)}
    </div>`;
  }

  function show(id,fold) {
    const sheet = document.getElementById(id);
    if (!sheet?.matches('.party-sheet')) return;
    if (fold) {
      const details = sheet.querySelector(fold);
      if (details) details.open = true;
    }
    if (!sheet.open) sheet.showModal();
    if (fold==='#agit-competition') sheet.querySelector(fold)?.scrollIntoView({block:'nearest'});
  }
  function paintGroupPreview(home,room) {
    const button=home?.querySelector('[data-party-group-preview]');
    const subtitle=button?.querySelector('small');
    if (!button || !subtitle || !room) return;
    button.dataset.v=room.id;
    subtitle.textContent=room.name;
    subtitle.hidden=false;
    button.setAttribute('aria-label','내 그룹: '+room.name);
  }
  function syncGroupPreview(home,owner,loadGroups) {
    if (!home || !owner || typeof loadGroups!=='function') {groupPreview=null;return;}
    if (groupPreview?.owner===owner && groupPreview.until>Date.now()) {
      paintGroupPreview(home,groupPreview.room);return;
    }
    const request=groupPreview={owner,until:Date.now()+60000};
    Promise.resolve().then(loadGroups).then(({data,error})=>{
      if(error||groupPreview!==request||member!==owner)return;
      const rooms=Array.isArray(data?.rooms)?data.rooms.filter(r=>r.is_member===true&&typeof r.id==='string'&&typeof r.name==='string'):[];
      let last;
      try {last=localStorage.getItem('ojjuda:agit:last-group:'+owner);} catch {}
      request.room=rooms.find(r=>r.id===last)||rooms[0];
      paintGroupPreview(document.querySelector('[data-party-home]'),request.room);
    }).catch(()=>{});
  }
  function sync(owner,loadGroups) {
    member = owner;
    const home = document.querySelector('[data-party-home]');
    syncGroupPreview(home,owner,loadGroups);
    if (!home || !owner || document.querySelector('#modal-root .modal')) return;
    if (home.querySelector('dialog[open]')) {
      try { sessionStorage.removeItem(requestKey); } catch {}
      return;
    }
    if (home.hasAttribute('data-week-challenge') && !challengeOpened) {
      challengeOpened = true;
      return show('party-today','#agit-competition');
    }
    // A login can restore the form, never a submission or a join.
    try {
      const request = JSON.parse(sessionStorage.getItem(requestKey));
      sessionStorage.removeItem(requestKey);
      if (request?.until > Date.now() && ['create','browse'].includes(request.action))
        home.querySelector(request.action==='create'?'.party-start [data-arcade-action="create"]':'[data-party-browse]')?.click();
    } catch {}
  }
  document.addEventListener('click', event=>{
    const node = event.target.closest('a,button,dialog');
    if (!node) return;
    if (node.matches('a[data-v="yut"],a[data-v="onecard"]') && node.closest('.party-games,.arcade-home'))
      remember(member,node.dataset.v);
    if (!node.closest('[data-party-home]')) return;
    if (node.matches('[data-party-login],.party-room-login') && !event.ctrlKey && !event.metaKey) {
      const action = node.dataset.partyLogin || 'browse';
      try { sessionStorage.setItem(requestKey,JSON.stringify({action,until:Date.now()+600000})); } catch {}
    }
    const sheet = node.closest('.party-sheet');
    if (node.matches('dialog') && event.target===node) {
      const r = node.getBoundingClientRect();
      if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) node.close();
    }
    if (node.matches('[data-party-close], [data-party-week], [data-act]:not([data-act="agit-stamp"]), a[href]')) sheet?.close();
    if (node.dataset.partyPanel) {sheet?.close();show(node.dataset.partyPanel,'#agit-missions');}
    if (node.hasAttribute('data-party-week')) show('party-today','#agit-competition');
  }, true);
  window.OjjudaPartyHome = {markup, sync, remember, playable};
})();
