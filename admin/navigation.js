(function (global) {
  'use strict';
  const STORE = 'ojjuda.world.admin-favorites-v1';
  const GROUPS = Object.freeze([
    { id:'status', label:'운영 현황', items:[
      ['account','overview','운영 요약'],['account','visitors','방문·이용 통계'],
      ['operations','errors','오류 현황'] ] },
    { id:'members', label:'회원·ZU', items:[
      ['account','users','가입자 관리'],['account','suspended','정지 계정'],
      ['trash','trash-accounts','탈퇴 계정'],['account','referrals','추천인'],
      ['payment','users','사용자별 ZU'],['payment','fortune-purchases','운세·리듬 구매내역'],
      ['payment','settings','첫 방문·무료 충전 설정'] ] },
    { id:'content', label:'콘텐츠 관리', items:[
      ['content','cards','카드'],['content','messages','쪽지 관리'],
      ['content','pajang-answers','파장 답변 관리'],['content','pajang-catalog','질문 목록'],['content','pajang-assessments','성향검사'],['content','pajang-questions','질문 제안'],['content','pajang-chats','파장 채팅 관리'],['content','pajang-characters','캐릭터 도감'],
      ['content','groups','그룹 관리'],['content','photo-stages','포토땅따먹기'],
      ['content','drinking-prompts','술게임 질문·단어 관리'],
      ['content','map','위치 지도'],['library','assets','자료 모아보기'] ] },
    { id:'safety', label:'신고·안전', items:[
      ['support','reports','신고 처리'],['support','feedback','문의·의견'],
      ['content','risk','위험 신호'],['support','note-users','카드 이용 제한'],
      ['operations','spam','도배 방지'],['operations','words','금칙어'] ] },
    { id:'system', label:'운영·보관', items:[
      ['operations','notice','공지 관리'],['operations','connections','운영 연결'],
      ['operations','activity','작업 기록'],['trash','trash-all','휴지통 전체'],
      ['trash','trash-cards','삭제한 카드'],['trash','trash-messages','삭제한 쪽지'],
      ['trash','trash-other','기타 보관'] ] }
  ]);
  const key = (area, tab) => `${area}:${tab}`;
  const allItems = GROUPS.flatMap(group => group.items.map(([area,tab,label])=>({area,tab,label,group:group.id})));
  const known = new Set(allItems.map(item=>key(item.area,item.tab)));
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  let pins = [];
  try {
    const saved = JSON.parse(global.localStorage.getItem(STORE) || '[]');
    if (Array.isArray(saved)) pins = [...new Set(saved.filter(item=>typeof item==='string'&&known.has(item)))].slice(0,6);
  } catch {}
  let query = '', lastLocation = '', folderSelection = null, directoryOpen = false;

  function activeGroup(area,tab) {
    return allItems.find(item=>item.area===area&&item.tab===tab)?.group || 'status';
  }
  function badgeNumber(summary,area,tab) {
    const field = ({'support:reports':'reports_open','support:feedback':'feedback_open','operations:errors':'errors_24h'})[key(area,tab)];
    const value = field ? Number(summary?.[field]) : 0;
    return Number.isSafeInteger(value)&&value>0 ? value : 0;
  }
  function itemHtml(item,area,tab,summary,groupLabel='',service='agit') {
    const current=item.area===area&&item.tab===tab;
    const pinned=pins.includes(key(item.area,item.tab));
    const count=badgeNumber(summary,item.area,item.tab);
    const search=(item.label+' '+groupLabel).toLocaleLowerCase('ko-KR');
    const hidden=query&&!search.includes(query)?' hidden':'';
    const label=`<span>${escape(item.label)}</span><span class="adm-menu-count" data-admin-count="${item.area}:${item.tab}"${count?'':' hidden'}>${count?count.toLocaleString('ko-KR'):''}</span>`;
    const link=`<button type="button" class="adm-menu-link${current?' is-current':''}" data-act="adm-open" data-area="${item.area}" data-v="${item.tab}"${current?' aria-current="page"':''}>${label}</button>`;
    return `<div class="adm-menu-item" data-admin-nav-item data-search="${escape(search)}"${hidden}>
      ${link}
      <button type="button" class="adm-menu-pin${pinned?' is-pinned':''}" data-act="adm-pin" data-area="${item.area}" data-v="${item.tab}" aria-label="${escape(item.label)} 즐겨찾기 ${pinned?'해제':'추가'}" aria-pressed="${pinned}" title="즐겨찾기 ${pinned?'해제':'추가'}">${pinned?'★':'☆'}</button>
    </div>`;
  }
  function render({area='account',tab='overview',summary=null,service}={}) {
    const scope=global.OjjudaAdminScope;
    service=scope?.resolve(service,tab)||'agit';
    const allowed=item=>!scope||scope.allows(service,item.tab);
    const groups=GROUPS.map(group=>({...group,label:group.id==='content'&&scope?scope.services[service].label+' 관리':group.label,items:group.items.filter(([,target])=>!scope||scope.allows(service,target))}));
    const locationKey=service+':'+key(area,tab);
    if(lastLocation&&lastLocation!==locationKey){query='';folderSelection=null;directoryOpen=false;}
    lastLocation=locationKey;
    const selected=activeGroup(area,tab);
    const folder=query?'all':folderSelection||selected;
    const favorites=pins.map(id=>allItems.find(item=>key(item.area,item.tab)===id)).filter(item=>item&&allowed(item));
    const favoriteHtml=favorites.map(item=>itemHtml(item,area,tab,summary,GROUPS.find(group=>group.id===item.group)?.label,service)).join('');
    const focusSearch='포커스 사진 상세보정 AI 학습 검토'.toLocaleLowerCase('ko-KR');
    const focusMatch=service==='agit'&&(!query||focusSearch.includes(query));
    const groupsHtml=groups.map(group=>{
      const extra=group.id==='members'
        ? `<div class="adm-menu-item" data-admin-nav-item data-search="상품권 등록 회원·zu"${query&&!('상품권 등록 회원·zu').includes(query)?' hidden':''}><a class="adm-menu-link" href="/admin/rewards.html?v=20261201-one-am-rankings4${service==='agit'?'':'&from='+service}">상품권 등록</a></div>` : '';
      const focusLink=group.id==='content'&&service==='agit'
        ? `<div class="adm-menu-item" data-admin-nav-item data-search="${focusSearch}"${focusMatch?'':' hidden'}><a class="adm-menu-link" href="/admin/focus-review/">포커스 보정 검토</a></div>` : '';
      const matched=(group.id==='content'&&focusMatch)||group.items.some(([, ,label])=>!query||(label+' '+group.label).toLocaleLowerCase('ko-KR').includes(query))
        ||(group.id==='members'&&(!query||('상품권 등록 회원·zu').includes(query)));
      const items=group.items.map(([targetArea,targetTab,label])=>itemHtml({area:targetArea,tab:targetTab,label},area,tab,summary,group.label,service)).join('')+extra+focusLink;
      return `<section class="adm-menu-group" data-group="${group.id}"${(query&&!matched)||(!query&&folder!=='all'&&folder!==group.id)?' hidden':''}><h3>${escape(group.label)}</h3><div class="adm-menu-group-items">${items}</div></section>`;
    }).join('');
    const foldersHtml=[...groups,{id:'all',label:'전체 보기',items:[]}].map(group=>{
      const total=group.id==='all'?0:group.items.reduce((sum,[a,t])=>sum+badgeNumber(summary,a,t),0);
      return `<button type="button" class="adm-folder-tab${folder===group.id?' is-current':''}" data-act="adm-folder" data-admin-folder="${group.id}" data-v="${group.id}" aria-pressed="${folder===group.id}"><span>${escape(group.label)}</span><span class="adm-menu-count" data-admin-group-count="${group.id}"${total?'':' hidden'}>${total?total.toLocaleString('ko-KR'):''}</span></button>`;
    }).join('');
    const currentLabel=allItems.find(item=>item.area===area && item.tab===tab)?.label || '관리 메뉴';
    const externalMatch=!query || '원고실'.includes(query);
    const hasResults=groups.some(group=>group.items.some(([, ,label])=>(label+' '+group.label).toLocaleLowerCase('ko-KR').includes(query))) ||
      '상품권 등록 회원·zu'.includes(query) || externalMatch || focusMatch;
    return `<aside class="adm-navigation" aria-label="관리자 메뉴" data-area="${escape(area)}" data-tab="${escape(tab)}" data-service="${service}">
      <button type="button" class="adm-directory-toggle" data-admin-directory aria-controls="adm-directory-body" aria-expanded="${directoryOpen}">
        <span>업무 메뉴</span><strong>${escape(currentLabel)}</strong><i aria-hidden="true"></i>
      </button>
      <div class="adm-nav-body" id="adm-directory-body">
        <label class="adm-menu-search-label" for="adm-menu-search">기능 찾기</label>
        <input class="adm-menu-search" id="adm-menu-search" data-admin-search type="search" autocomplete="off" placeholder="회원, 신고, 공지 등" value="${escape(query)}">
        <section class="adm-menu-favorites" data-admin-pins${!query&&favorites.length?'':' hidden'}><h3>즐겨찾기</h3>${favoriteHtml}</section>
        <nav class="adm-folder-tabs" aria-label="관리 분류">${foldersHtml}</nav>
        <div class="adm-menu-groups" aria-label="관리 기능 목록">${groupsHtml}</div>
        <div class="adm-menu-external"${externalMatch?'':' hidden'}><a href="https://yeoul-spring-reader.mj830417686850.chatgpt.site/">원고실</a></div>
        <p class="adm-menu-empty" role="status"${hasResults?' hidden':''}>일치하는 관리 기능이 없어요.</p>
      </div>
    </aside><!--adm-main-->`;
  }

  function renderOverview(summary) {
    const value=field=>{
      const raw=summary?.[field];
      const count=Number(raw);
      return raw!=null && raw!=='' && Number.isSafeInteger(count) && count>=0 ? count.toLocaleString('ko-KR') : '—';
    };
    const queue=[
      ['reports_open','미처리 신고','support','reports'],
      ['feedback_open','미처리 문의·의견','support','feedback'],
      ['errors_24h','최근 24시간 오류','operations','errors']
    ];
    const queueRows=queue.map(([field,label,area,tab])=>`<button type="button" class="adm-queue-row" data-act="adm-open" data-area="${area}" data-v="${tab}"><span>${label}</span><strong>${value(field)}</strong><i aria-hidden="true"></i></button>`).join('');
    const metrics=[
      ['users','이용 계정','data-act="adm-members" data-filter="all"'],
      ['users_today','오늘 가입','data-act="adm-members" data-filter="today"'],
      ['banned','정지 계정','data-act="adm-open" data-area="account" data-v="suspended"'],
      ['charges_today','오늘 충전 횟수','']
    ];
    const cards=metrics.map(([field,label,action])=>{
      const tag=action?'button':'div';
      return `<${tag} class="adm-stat"${action?' type="button" '+action:''}><span class="adm-l">${label}</span><strong class="adm-n">${value(field)}</strong></${tag}>`;
    }).join('');
    return `<section class="adm-queue" aria-labelledby="adm-queue-heading"><h3 id="adm-queue-heading">확인할 업무</h3>${queueRows}</section>
      <section class="adm-metrics" aria-labelledby="adm-metrics-heading"><h3 id="adm-metrics-heading">회원·이용 현황</h3><div class="adm-stats">${cards}</div></section>`;
  }

  function showFolder(nav,folder){
    nav.querySelectorAll('[data-admin-folder]').forEach(button=>{
      const current=button.dataset.adminFolder===folder;
      button.classList.toggle('is-current',current);
      button.setAttribute('aria-pressed',String(current));
    });
    nav.querySelectorAll('.adm-menu-group').forEach(group=>{
      if(!query)group.hidden=folder!=='all'&&group.dataset.group!==folder;
    });
  }
  function selectFolder(button){
    const nav=button.closest('.adm-navigation'),folder=button.dataset.adminFolder;
    if(!nav||!(folder==='all'||GROUPS.some(group=>group.id===folder)))return;
    folderSelection=folder;query='';
    const search=nav.querySelector('[data-admin-search]');if(search){search.value='';filter(search);}
    showFolder(nav,folder);
  }
  function filter(input) {
    const nav=input.closest('.adm-navigation');if(!nav)return;
    query=input.value.trim().toLocaleLowerCase('ko-KR');
    let found=false;
    nav.querySelectorAll('.adm-menu-group').forEach(group=>{
      let visible=false;
      group.querySelectorAll('[data-admin-nav-item]').forEach(item=>{
        const match=!query||item.dataset.search.includes(query);
        item.hidden=!match;if(match)visible=true;
      });
      group.hidden=query?!visible:(folderSelection||activeGroup(nav.dataset.area,nav.dataset.tab))!=='all'&&group.dataset.group!==(folderSelection||activeGroup(nav.dataset.area,nav.dataset.tab));
      found ||= visible;
    });
    showFolder(nav,query?'all':folderSelection||activeGroup(nav.dataset.area,nav.dataset.tab));
    const favorites=nav.querySelector('[data-admin-pins]');
    if(favorites){
      favorites.hidden=!!query || !favorites.querySelector('[data-admin-nav-item]');
      if(!query) favorites.querySelectorAll('[data-admin-nav-item]').forEach(item=>{item.hidden=false;});
    }
    const external=nav.querySelector('.adm-menu-external');
    external.hidden=!!query && !'원고실'.includes(query);
    nav.querySelector('.adm-menu-empty').hidden=!query || found || !external.hidden;
  }
  function updateCounts(summary) {
    global.document.querySelectorAll('.adm-navigation [data-admin-count]').forEach(badge=>{
      const [area,tab]=badge.dataset.adminCount.split(':');
      const n=badgeNumber(summary,area,tab);badge.textContent=n?n.toLocaleString('ko-KR'):'';badge.hidden=!n;
    });
    global.document.querySelectorAll('.adm-navigation [data-admin-group-count]').forEach(badge=>{
      const group=GROUPS.find(item=>item.id===badge.dataset.adminGroupCount);
      const n=group?group.items.reduce((sum,[area,tab])=>sum+badgeNumber(summary,area,tab),0):0;
      badge.textContent=n?n.toLocaleString('ko-KR'):'';badge.hidden=!n;
    });
  }
  function togglePin(area,tab) {
    const id=key(area,tab);if(!known.has(id))return false;
    pins=pins.includes(id)?pins.filter(saved=>saved!==id):[...pins.slice(-5),id];
    try { global.localStorage.setItem(STORE,JSON.stringify(pins)); } catch {}
    return true;
  }
  function replaceNav(options,focusKey='') {
    const old=global.document.querySelector('.adm-navigation');if(!old)return;
    const scrollTop=old.scrollTop;
    const template=global.document.createElement('template');template.innerHTML=render(options);
    const next=template.content.querySelector('.adm-navigation');if(!next)return;
    old.replaceWith(next);next.scrollTop=scrollTop;
    if(focusKey){const [area,tab]=focusKey.split(':');const candidates=next.querySelectorAll(`[data-act="adm-pin"][data-area="${area}"][data-v="${tab}"]`);const target=[...candidates].find(node=>node.getClientRects().length) || next.querySelector('[data-admin-search]');target?.focus({preventScroll:true});}
  }
  global.document.addEventListener('input',event=>{
    if(event.target?.matches?.('[data-admin-search]')) filter(event.target);
  });
  function toggleDirectory(button,open) {
    directoryOpen=open;
    button.setAttribute('aria-expanded',String(open));
    button.focus({preventScroll:true});
  }
  function finishSelection() {
    directoryOpen=false;
    const button=global.document.querySelector?.('[data-admin-directory]');
    if(!button)return;
    button.setAttribute('aria-expanded','false');
    global.requestAnimationFrame?.(()=>{
      const workspace=global.document.querySelector('.adm-shell .adm-workspace');
      if(!workspace)return;
      workspace.tabIndex=-1;
      workspace.focus({preventScroll:true});
      if(workspace.getBoundingClientRect().top<0 || workspace.getBoundingClientRect().top>global.innerHeight*.7) workspace.scrollIntoView({block:'start'});
    });
  }
  global.document.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-admin-directory]');
    if(button) toggleDirectory(button,button.getAttribute('aria-expanded')!=='true');
  });
  global.document.addEventListener('keydown',event=>{
    if(event.isComposing || event.key!=='Escape')return;
    const button=event.target.closest?.('.adm-navigation')?.querySelector('[data-admin-directory]');
    if(!button || !directoryOpen || !button.getClientRects().length)return;
    event.preventDefault();event.stopPropagation();toggleDirectory(button,false);
  });
  global.OjjudaAdminNavigation={GROUPS,render,renderOverview,finishSelection,filter,selectFolder,updateCounts,togglePin,replaceNav,activeGroup,
    resetQuery(){query='';lastLocation='';folderSelection=null;directoryOpen=false;}};
})(window);
