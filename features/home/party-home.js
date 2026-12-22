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
  function markup({options,games,actions,done,total}) {
    const {guest,owner,challenge,weekly,greeting} = options;
    const last = lastGame(guest ? null : owner,games);
    const make = `${icon('plus')}방 만들기`;
    const create = guest
      ? `<a class="party-primary" data-party-login="create" aria-label="로그인하고 방 만들기" href="${login}">${make}</a>`
      : button(`class="party-primary" data-arcade-action="create" data-kind="${online.has(last)?last:'yut'}" aria-haspopup="dialog"`,make);
    const find=button('class="party-find" data-act="party-group-find"','모임 찾기'+icon('next'));
    const makeGroup=guest
      ? `<a id="agit-entry-login" class="party-make-group" href="${login}">로그인</a>`
      : button('class="party-make-group" data-act="party-group-create"',icon('plus')+'모임 만들기');
    return `<div id="agit-hub-view" class="party-home" data-agit-hub data-party-home data-home-layout="community"${guest?' data-guest-entrance':''}${challenge?' data-week-challenge':''}>
      <section class="party-group-section" aria-labelledby="party-meetings-heading">
        <div class="party-bar"><h1 id="party-meetings-heading">모임</h1><div class="party-group-actions">${find}${makeGroup}</div></div>
        <div class="party-meetings" data-party-meetings${guest?'':' aria-busy="true"'}><p class="party-meeting-state" role="status">${guest?'로그인하면 모임을 찾고 참여할 수 있어요.':'모임을 불러오는 중…'}</p></div>
      </section>
      <section class="party-hero" aria-labelledby="party-room-heading">
        <img class="party-scene" src="/features/home/party-night.webp?v=1" alt="" width="1983" height="793" decoding="async">
        <h2 id="party-room-heading">파티룸</h2>
        <div class="party-cta" data-party-return hidden></div>
        <div class="party-cta party-start">${create}${button('data-party-browse aria-controls="party-room-panel" aria-haspopup="dialog"',icon('door')+'방 찾기')}</div>
      </section>
      ${button('class="party-outing" data-act="tab" data-tab="together" aria-label="나들이: 맛집, 축제, 데이트"',`<span class="party-outing-copy"><strong>나들이</strong><small>맛집 · 축제 · 데이트</small></span><img src="/assets/cozy-scenes/063-coastal-railway-v1.webp" width="640" height="640" decoding="async" loading="lazy" alt="">${icon('next')}`)}
      <div class="party-footer">${button(panel('party-more'),icon('more')+'더보기'+icon('next'))}</div>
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
  const groupId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const eligible = r => r && groupId.test(r.id) && typeof r.name==='string' && r.name.trim() && !r.deleting && r.age_eligible!==false;
  function meetingRows(data,owner) {
    const joined=(Array.isArray(data?.rooms)?data.rooms:[]).filter(r=>eligible(r)&&r.is_member===true);
    let last;
    try {last=localStorage.getItem('ojjuda:agit:last-group:'+owner);} catch {}
    const recent=joined.find(r=>r.id===last)||joined[0];
    const directory=(Array.isArray(data?.directory)?data.directory:[]).filter(r=>eligible(r)&&r.is_member===false);
    const seen=new Set();
    const rows=[recent,...joined,...directory].filter(r=>{
      if(!r||seen.has(r.id))return false;
      seen.add(r.id);return true;
    }).slice(0,4).map(r=>({
      id:r.id,name:r.name,member:r.is_member,
      description:typeof r.description==='string'?r.description.trim().replace(/\s+/g,' ').slice(0,160):'',
      artwork:window.OjjudaCozyArt?.forGroup(r)?.src||'',
      label:r.is_member?'내 그룹':r.requested?'가입 신청 중':r.password_required?'비밀번호 가입':'가입 가능',
      count:Number.isInteger(r.member_count)&&r.member_count>=0?r.member_count:null
    }));
    return {rows,recent};
  }
  function paintMeetings(home,state,rows=[],recent) {
    if (!home) return;
    const box=home.querySelector('[data-party-meetings]');
    if (!box) return;
    const signature=JSON.stringify([state,rows]);
    if(box.dataset.signature===signature)return;
    box.dataset.signature=signature;
    if(state==='loading')box.setAttribute('aria-busy','true');else box.removeAttribute('aria-busy');
    if(rows.length) {
      box.innerHTML=rows.map(r=>button(
        `class="party-meeting" data-act="${r.member?'party-group':'party-group-find'}" data-v="${escape(r.member?r.id:r.name)}"`,
        `<span class="party-meeting-art">${r.artwork?`<img src="${escape(r.artwork)}" width="640" height="640" decoding="async" loading="lazy" alt="">`:icon('users')}</span><span class="party-meeting-copy"><small class="party-meeting-status">${escape(r.label)}${r.count===null?'':' · '+r.count+'명'}</small><strong>${escape(r.name)}</strong>${r.description?`<span class="party-meeting-description">${escape(r.description)}</span>`:''}</span>${icon('next')}`
      )).join('');
      return;
    }
    const message={guest:'로그인하면 모임을 찾고 참여할 수 있어요.',loading:'모임을 불러오는 중…',error:'모임을 불러오지 못했어요. 그룹 찾기에서 다시 확인해 주세요.',ready:'아직 모임이 없어요. 첫 모임을 만들어 보세요.'}[state];
    box.innerHTML=`<p class="party-meeting-state" role="status">${message}</p>`;
  }
  function syncGroupPreview(home,owner,loadGroups) {
    if (!owner || home?.hasAttribute('data-guest-entrance')) {
      groupPreview=null;paintMeetings(home,'guest');return;
    }
    if (!home || typeof loadGroups!=='function') return;
    if (groupPreview?.owner===owner && (groupPreview.state==='loading'||groupPreview.until>Date.now())) {
      paintMeetings(home,groupPreview.state,groupPreview.rows,groupPreview.recent);return;
    }
    const request=groupPreview={owner,state:'loading',rows:[]};
    paintMeetings(home,'loading');
    const current=()=>groupPreview===request&&member===owner;
    Promise.resolve().then(loadGroups).then(({data,error})=>{
      if(error)throw error;
      if(!current())return;
      Object.assign(request,meetingRows(data,owner),{state:'ready',until:Date.now()+60000});
      paintMeetings(document.querySelector('[data-party-home]:not([data-guest-entrance])'),request.state,request.rows,request.recent);
    }).catch(()=>{
      if(!current())return;
      Object.assign(request,{state:'error',until:Date.now()+15000});
      paintMeetings(document.querySelector('[data-party-home]:not([data-guest-entrance])'),request.state);
    });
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
    if (node.matches('a[data-v="yut"],a[data-v="onecard"]') && node.closest('.arcade-home'))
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
