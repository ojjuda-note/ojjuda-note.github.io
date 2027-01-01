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
  const icon = id => `<svg class="oj-action-icon" ${id==='more'?'style="--oj-stroke-width:4"':''} width="22" height="22" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${id==='more'?4:1.9}" stroke-linecap="round" stroke-linejoin="round"><path d="${glyph[id]}"/></svg>`;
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
  function markup({options,games,actions,done,total,stamped=false}) {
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
      ${guest?'<agit-sky></agit-sky>':'<agit-sky compact></agit-sky>'}
      <p class="party-swipe-tip">왼쪽으로 밀면 오락실</p>
      <section class="party-group-section" aria-labelledby="party-meetings-heading">
        <div class="party-bar"><h1 id="party-meetings-heading">모임</h1><div class="party-group-actions">${find}${makeGroup}</div></div>
        <div class="party-meetings" data-party-meetings${guest?'':' aria-busy="true"'}>${meetingStatus(guest?'guest':'loading')}</div>
      </section>
      <section class="party-hero" aria-labelledby="party-room-heading">
        <img class="party-scene" src="/features/home/party-night.webp?v=1" alt="" width="1983" height="793" decoding="async">
        <h2 id="party-room-heading">함께 게임하기</h2>
        <div class="party-cta" data-party-return hidden></div>
        <div class="party-cta party-start">${create}${button('data-party-browse aria-controls="party-room-panel" aria-haspopup="dialog"',icon('door')+'방 찾기')}</div>
      </section>
      ${guest?'<a class="party-activity" href="'+login+'">미션·도장 <small>로그인 후 이용</small></a>':button('class="party-activity" '+panel('party-today'),'<strong>미션·도장</strong><small>미션 '+done+'/'+total+' · 도장 '+(stamped?'완료':'미완료')+'</small>'+icon('next'))}
      ${button('class="party-outing" data-act="tab" data-tab="together" aria-label="나들이: 맛집, 축제, 데이트"',`<span class="party-outing-copy"><strong>나들이</strong><small>맛집 · 축제 · 데이트</small></span><img src="/assets/cozy-scenes/063-coastal-railway-v1.webp" width="640" height="640" decoding="async" loading="lazy" alt="">${icon('next')}`)}
      <div class="party-footer">${button(panel('party-more'),icon('more')+'더보기'+icon('next'))}</div>
      ${dialog('party-room-panel','방 찾기',window.OjjudaPartyRooms.markup({guest}))}
      ${guest?'':dialog('party-today','미션·도장',`<p class="party-greeting"${greeting?'':' hidden'}><span data-agit-home-copy>${escape(greeting)}</span></p><div class="agit-hub">${actions}</div>`)}
      ${dialog('party-more','더보기',`<div class="party-links">
        ${guest?`<a id="agit-entry-signup" href="/?auth=signup&amp;next=world&amp;from=agit">${icon('users')}회원가입${icon('next')}</a>`:
        button(panel('party-today'),`${icon('tasks')}오늘의 미션 <small>${done}/${total}</small>${icon('next')}`)}
        ${links([['cup','게임 순위',ranking]])}
        ${weekly?button('data-party-week',icon('play')+'주간 대회 · 탑 쌓기'+icon('next')):''}
        ${links([['pulse','바이오리듬','/features/biorhythm/','5 ZU · 24시간'],['star','오늘의 운세','/features/fortune/','10 ZU · 24시간']])}
        <ojjuda-directory current="agit"></ojjuda-directory><div class="od-agit-fallback"><span>오쭈다 라운지 · 현재 앱</span>${links([['chat','오쭈다 마음','/park/'],['users','오쭈다 소개팅','/pajang/'],['moon','오쭈다 별밤','/star/'],['pulse','오쭈다 건강노트','/lifetime/'],['star','오쭈다 카메라','https://play.google.com/store/apps/details?id=kr.framenote.camera.studio&amp;hl=ko']])}</div>
        ${button('data-act="feedback-open"',icon('chat')+'의견 보내기'+icon('next'))}</div>`)}
    </div>`;
  }

  function show(id,fold) {
    const sheet = document.getElementById(id);
    if (!sheet?.matches('.party-sheet')) return;
    if (id==='party-today' && fold!=='#agit-competition') {
      for(const details of sheet.querySelectorAll('#agit-calendar,#agit-missions')) details.open=true;
    }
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
    const joined=(Array.isArray(data?.rooms)?data.rooms:[]).filter(eligible).map(r=>({...r,is_member:true}));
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
  function meetingStatus(state) {
    const message={guest:'로그인하면 모임에 참여할 수 있어요.',loading:'모임을 불러오는 중…',error:'모임을 불러오지 못했어요.',ready:'아직 참여할 모임이 없어요.'}[state];
    const next=state==='loading'?'<div class="oj-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>':
      state==='guest'?'<a class="oj-action party-state-action" href="'+login+'">로그인</a>':
      button('class="oj-action party-state-action" data-act="party-group-find"',state==='error'?'모임 다시 확인':'모임 찾기')+
      (state==='ready'?button('class="oj-action party-state-action" data-act="party-group-create"','모임 만들기'):'');
    return '<div class="party-meeting-state"><p role="status">'+message+'</p>'+next+'</div>';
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
    box.innerHTML=meetingStatus(state);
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
    const url=new URL(location.href);
    if(url.searchParams.has('activities')){url.searchParams.delete('activities');history.replaceState(history.state,'',url);show('party-today');return;}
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

/* Agit directory skyline. Weather comes only from the existing consent-aware service. */
(()=>{
 if(customElements.get('agit-sky'))return;
 class AgitSky extends HTMLElement {
  connectedCallback(){
   if(!this.shadowRoot){
    const root=this.attachShadow({mode:'open'});
    root.innerHTML=`<style>
    :host{display:block;width:100%;box-sizing:border-box;max-width:920px;margin:0 auto 14px}
    :host([directory]){padding:0 clamp(12px,4vw,20px);margin-bottom:16px}
    :host([compact]){margin:0}
    :host([compact]) section{min-height:44px;padding:6px 12px;display:flex;flex-flow:row wrap;align-items:center;justify-content:space-between;gap:4px 8px;border-radius:12px}
    :host([compact]) time{font-size:21px;align-self:center}
    :host([compact]) span{display:none}
    :host([compact]) .weather-actions{margin:0}
    :host([compact]) .weather-actions :is(button,a){font-size:11px;min-height:32px;padding:4px 7px}
    section{position:relative;overflow:hidden;isolation:isolate;border-radius:20px;background:#1d3452;color:white;
      padding:18px 20px;box-sizing:border-box;min-height:146px;display:flex;flex-direction:column;justify-content:center;
      font-family:inherit;text-shadow:0 1px 5px #08142688}
    canvas,section:after{position:absolute;inset:0;width:100%;height:100%;z-index:-2;pointer-events:none}
    section:after{content:"";z-index:-1;background:linear-gradient(90deg,#08172ebf,transparent 80%)}
    time{align-self:flex-start;font-size:clamp(38px,10vw,52px);font-weight:600;letter-spacing:-.04em;line-height:1.22;font-variant-numeric:tabular-nums}
    span{font-size:14px;font-weight:600;line-height:1.6}
    small{font-size:13px;line-height:1.6}
    .weather-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
    button,a{color:#fff5e5;background:#16263be6;border:1px solid #ffffff66;padding:8px 12px;min-height:40px;box-sizing:border-box;border-radius:14px;font:inherit;font-size:13px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
    [hidden]{display:none!important}
    @media(max-width:360px){section{padding:15px}}
    </style><section aria-label="시계와 날씨"><canvas aria-hidden="true"></canvas><span></span><time></time><small role="status"></small><div class="weather-actions" hidden><button type="button">날씨 다시 확인</button><a href="/world.html?tab=my">위치 설정</a></div></section>`;
    const retry=root.querySelector('button');
    retry.addEventListener('click',async()=>{
      retry.disabled=true;
      this.cityRetry=0;this.cityWeather=null;retry.textContent='확인 중…';
      try{await window.OjjudaWeather?.retry?.();}finally{retry.disabled=false;this.tick();}
    });
   }
   this.tick=()=>{
    clearTimeout(this.timer);
    if(document.hidden||!this.isConnected||!this.getClientRects().length)return;
    const now=new Date(),hour=now.getHours(),root=this.shadowRoot;
    const weather=window.OjjudaWeather?.getState?.();
    if(!this.cityPending && (!this.cityWeather || this.cityWeather.expiresAt < Date.now()) && Date.now()>(this.cityRetry||0)){
      this.cityPending=true;this.cityRetry=Date.now()+60000;
      import('/shared/location/regional-weather.mjs?v=20261224-evening1').then(m=>m.currentWeather(m.defaultCity)).then(row=>{
        this.cityWeather={kind:row.kind==='fog'?'cloudy':row.kind,temp:row.temp,label:row.label,expiresAt:row.at+600000};
      }).catch(()=>{}).finally(()=>{this.cityPending=false;this.tick();});
    }
    const valid=weather?.expiresAt>now.getTime(),city=this.cityWeather?.expiresAt>now.getTime()?this.cityWeather:null,kind=valid?weather.kind:city?.kind||null;
    const phase=hour<5||hour>=20?'night':hour<8?'dawn':hour<17?'day':'dusk';
    root.querySelector('span').textContent=now.toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'long'});
    root.querySelector('time').textContent=[hour,now.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
    const status=window.OjjudaWeather?.getStatus?.();
    const cityLabel=city?'대전 기준 '+city.temp+'°C · '+city.label:'';
    root.querySelector('small').textContent=valid?('내 위치 · '+(kind==='snow'?'눈':kind==='rain'?'비':'강수 없음')+(cityLabel?' / '+cityLabel:'')):cityLabel||status?.reason||(this.cityPending?'날씨 확인 중…':'날씨를 확인하지 못했어요.');
    const actions=root.querySelector('.weather-actions'),retry=actions.querySelector('button');
    if(!retry.disabled){
      const action=status?.action;
      retry.hidden=action!=='retry';
      retry.textContent='날씨 다시 확인';
      actions.querySelector('a').hidden=action!=='settings';
      actions.hidden=valid||!this.hasAttribute('directory')||(action!=='settings'&&action!=='retry');
    }
    const canvas=root.querySelector('canvas'),w=canvas.clientWidth,h=canvas.clientHeight;
    const key=[w,h,phase,kind].join('/');
    if(w&&h&&this.key!==key){this.key=key;draw(canvas,w,h,phase,kind);}
    this.timer=setTimeout(this.tick,60030-Date.now()%60000);
   };
   this.resize=new ResizeObserver(this.tick);this.resize.observe(this);
   window.addEventListener('ojjuda:weatherchange',this.tick);
   document.addEventListener('visibilitychange',this.tick);this.tick();
  }
  disconnectedCallback(){
   clearTimeout(this.timer);this.resize.disconnect();
   window.removeEventListener('ojjuda:weatherchange',this.tick);
   document.removeEventListener('visibilitychange',this.tick);
  }
 }
 function draw(canvas,w,h,phase,kind){
  const d=Math.min(devicePixelRatio||1,2);
  canvas.width=w*d;canvas.height=h*d;
  const c=canvas.getContext('2d');if(!c)return;c.scale(d,d);
  let seed=37;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const night=phase==='night',wet=kind==='rain'||kind==='snow';
  const shades=wet?(night?['#101e39','#354365','#8998ae']:['#506885','#90a9bf','#d9e0e6']):
   {night:['#091636','#253e74','#b78898'],dawn:['#475789','#eb9b97','#ffe1aa'],day:['#2384c8','#75c3e7','#ffedcb'],dusk:['#463573','#ca6686','#ffb16c']}[phase];
  const gradient=c.createLinearGradient(0,0,0,h*.86);
  shades.forEach((s,i)=>gradient.addColorStop(i*.5,s));c.fillStyle=gradient;c.fillRect(0,0,w,h);
  function dot(x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
  if(night&&!wet)for(let i=0;i<w/5;i++)dot(rand()*w,rand()*h*.6,.3+rand()*.8,'#fff5dcb0');
  const x=w*.76,y=h*.27;
  if(!wet){
   const glow=c.createRadialGradient(x,y,10,x,y,54);
   glow.addColorStop(0,'#fff3b568');glow.addColorStop(1,'#ffda9900');
   dot(x,y,54,glow);dot(x,y,night?14:17,'#fff2bf');
   if(night)dot(x-5,y-5,12,'#243965');
  }
  for(let i=0;i<(wet?9:5);i++){
   const a=w*rand(),b=h*(.08+rand()*.44);
   c.fillStyle=wet?'#dce8ff14':'#fff5ec24';c.beginPath();
   c.ellipse(a,b,20+rand()*65,1+rand()*(wet?8:3),-.04,0,Math.PI*2);c.fill();
  }
  for(let j=0;j<3;j++){
   c.fillStyle=['#4b608482','#314b70ba','#1a3555'][j];
   c.beginPath();c.moveTo(0,h);
   for(let i=0;i<=w+4;i+=4)c.lineTo(i,h*(.57+.085*j+.065*Math.sin(i/48+j)+.04*Math.cos(i/24+j)+rand()*.012));
   c.lineTo(w,h);c.fill();
  }
  for(let i=0;i<w;){
   const bw=9+rand()*22,top=h*(.68+rand()*.23);
   c.fillStyle=night?'#111e39':'#233f58';c.fillRect(i,top,bw,h-top);
   for(let a=i+3;a<i+bw-2;a+=5)for(let b=top+4;b<h;b+=7)if(rand()>.55){c.fillStyle=night||phase==='dusk'?'#ffd598cc':'#b6d9e563';c.fillRect(a,b,2,3)}
   i+=bw+1;
  }
  const tx=w*.60;c.fillStyle='#12223c';c.fillRect(tx-2,h*.49,4,h*.4);c.fillRect(tx-6,h*.46,12,6);
  c.fillRect(tx-1,h*.31,2,h*.16);dot(tx,h*.31,1.5,'#ff6d71');
  if(wet)for(let i=0;i<w*.39;i++){
   const a=rand()*w,b=rand()*h;
   if(kind==='snow')dot(a,b,.5+rand()*1.6,'#ffffffba');
   else{c.strokeStyle='#d4efff66';c.beginPath();c.moveTo(a,b);c.lineTo(a-3,b+9);c.stroke()}
  }
 }
 customElements.define('agit-sky',AgitSky);
})();
