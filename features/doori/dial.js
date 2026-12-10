// Choose an existing two-person space. Browsing this list never reads its private records.
const dooriDialLimit = 8;
const dooriDialRecentKey = 'doori.dial.recent.v1:';
let dooriLauncherQuery = '', dooriLauncherOwner = null;
paths.dial = '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 17.5h7m-3.5-3.5v7"/>';
paths.dialSearch = '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>';
paths.dooriLock = '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>';
paths.dooriArrow = '<path d="M4 12h16m-6-6 6 6-6 6"/>';

function dooriDialSpaces() {
  return remote.user ? (remote.spaces || []).filter(space => space && typeof space.id === 'string' && space.partner) : [];
}
function dooriDialRecent(owner) {
  if (!owner) return [];
  try {
    const saved = JSON.parse(sessionStorage.getItem(dooriDialRecentKey+owner));
    if (saved?.user !== owner || !Array.isArray(saved.ids)) return [];
    return [...new Set(saved.ids.filter(id => typeof id === 'string'))].slice(0,dooriDialLimit);
  } catch { return []; }
}
function dooriDialContacts(active) {
  const available = new Map(active.map(space => [space.id,space]));
  const recent = dooriDialRecent(remote.user?.id).map(id => available.get(id)).filter(Boolean);
  const chosen = new Set(recent.map(space => space.id));
  return [...recent,...active.filter(space => !chosen.has(space.id))];
}
function dooriDialRemember(id,owner) {
  if (!owner || owner !== remote.user?.id || owner !== dooriGetSession()?.user) return;
  const active = new Set(dooriDialSpaces().filter(space => !space.archived_at).map(space => space.id));
  if (!active.has(id)) return;
  const ids = [...new Set([id,...dooriDialRecent(owner)])].filter(value => active.has(value)).slice(0,dooriDialLimit);
  try { sessionStorage.setItem(dooriDialRecentKey+owner,JSON.stringify({user:owner,ids})); } catch {}
}
async function dooriDialOpenSpace(id) {
  const context = dooriContext();
  if (!context.userId || context.userId !== remote.user?.id || !dooriDialSpaces().some(space => space.id === id)) return false;
  if (!await selectSpace(id)) return false;
  const currentContext = dooriContext();
  if (currentContext.userId !== context.userId || currentContext.instance !== context.instance) return false;
  if (remote.pair?.id === id) {
    if (!remote.pair.archived_at) dooriDialRemember(id,context.userId);
    dooriLauncherQuery = '';
    setPage('home'); return true;
  }
  if (!remote.pair && !currentContext.pairId) setPage('home');
  return false;
}
function dooriDialPerson(space,{single=false,directory=false,forCourse=false,index=0}={}) {
  const name = space.partner.name || '상대';
  const initial = Array.from(String(name).trim())[0] || '·';
  const attributes = directory ? 'data-dial-person="'+esc(space.id)+'"' : 'data-action="openSpace" data-id="'+esc(space.id)+'"';
  if(single) return '<button type="button" class="doori-dial-contact doori-launcher-single" '+attributes+' aria-label="'+esc(name)+'님과 둘만의 공간 열기" title="'+esc(name)+'">'+
    '<span class="doori-launcher-aperture" aria-hidden="true">'+esc(initial)+'</span><span class="doori-launcher-single-name">'+esc(name)+'</span><span class="doori-launcher-enter" aria-hidden="true">'+icon('dooriArrow')+'</span></button>';
  const label=forCourse?name+'님 공간에 코스 저장':name+'님과 둘만의 공간 열기';
  return '<li><button type="button" class="doori-dial-person'+(directory?'':' doori-dial-contact')+'" '+attributes+' aria-label="'+esc(label)+'" title="'+esc(name)+'">'+
    '<span class="doori-dial-person-index" aria-hidden="true">'+String(index+1).padStart(2,'0')+'</span><span class="doori-dial-person-initial" aria-hidden="true">'+esc(initial)+'</span><span class="doori-dial-person-name">'+esc(name)+'</span>'+icon('dooriArrow')+'</button></li>';
}
function dooriDialSearchMatches(spaces,query) {
  const needle = query.trim().normalize('NFKC').toLocaleLowerCase('ko');
  return spaces.filter(space => String(space.partner.name || '상대').normalize('NFKC').toLocaleLowerCase('ko').includes(needle));
}
function dooriOpenDialDirectory({saveToSpace}={}) {
  if (remote.busy || !remote.user || !dooriDialSpaces().some(space => !space.archived_at) || !canDismissSheet()) return;
  const context = dooriContext();
  if (!context.userId || context.userId !== remote.user.id) return;
  openSheet(saveToSpace?'코스를 저장할 공간 선택':'연결된 사람','<section class="doori-dial-directory"><label class="doori-dial-search">'+icon('dialSearch')+'<span class="doori-dial-sr-only">이름 검색</span><input type="search" autocomplete="off" placeholder="이름으로 찾기" aria-label="연결된 사람 이름 검색"></label>'+
    '<p class="doori-dial-directory-count" role="status" aria-live="polite"></p><ul class="doori-dial-people"></ul></section>');
  const panel = body.querySelector('.doori-dial-directory'), input = panel.querySelector('input');
  const people = panel.querySelector('.doori-dial-people'), count = panel.querySelector('.doori-dial-directory-count');
  const active = () => panel.isConnected && !sheet.hidden && dooriSameContext(context) && remote.user?.id === context.userId;
  const update = () => {
    if (!active()) return;
    const spaces = dooriDialContacts(dooriDialSpaces().filter(space => !space.archived_at));
    const matches = dooriDialSearchMatches(spaces,input.value);
    people.innerHTML = matches.length ? matches.map((space,index)=>dooriDialPerson(space,{directory:true,forCourse:!!saveToSpace,index})).join('') : '<li class="doori-dial-empty">찾는 사람이 없어요.</li>';
    count.textContent = input.value.trim() ? matches.length+'명 · 전체 '+spaces.length+'명' : '전체 '+spaces.length+'명';
  };
  input.oninput = update;
  people.addEventListener('click',event => {
    const control = event.target.closest('[data-dial-person]');
    if (!control || !people.contains(control) || control.disabled || !active() || remote.busy) return;
    void (saveToSpace || dooriDialOpenSpace)(control.dataset.dialPerson);
  });
  update(); input.focus();
}
function dooriDialRequestEntry() {
  if (!remote.user) return '';
  const count = typeof dooriMemberState === 'function' ? dooriMemberState().incoming.length : 0;
  return '<button type="button" class="doori-dial-requests" data-action="memberRequests" aria-label="연결 요청">'+icon('bell')+
    '<span class="doori-dial-sr-only">연결 요청</span><span class="doori-request-count doori-dial-request-count" data-doori-request-count'+(count?'':' hidden')+'>'+count+'</span></button>';
}
function dooriRenderDial({ready, loading, failed}) {
  const owner = remote.user?.id || null;
  if (owner !== dooriLauncherOwner) { dooriLauncherOwner=owner; dooriLauncherQuery=''; }
  const opening = ready && remote.busy && !!dooriSelectedSpace && !remote.pair;
  const spaces = ready ? dooriDialSpaces() : [];
  const active = spaces.filter(space => !space.archived_at), archived = spaces.filter(space => space.archived_at);
  const contacts = dooriDialContacts(active);
  document.body.classList.toggle('doori-sparse-launcher',contacts.length<=1);
  const add = '<button type="button" class="doori-dial-add" data-action="newSpace" aria-label="사람 추가">'+icon('plus')+'<span class="doori-dial-sr-only">사람 추가</span></button>';
  const banners='<ojjuda-outings variant="banners" in-doori></ojjuda-outings>';
  page.innerHTML = '<section class="doori-dial-page'+(loading?' is-loading':'')+(opening?' is-opening':'')+(contacts.length===1?' is-single':'')+'" aria-label="오쭈다 같이 공간 선택"'+(loading||opening?' aria-busy="true"':'')+'>'+
    '<div class="doori-launcher-toolbar"><h2>연결'+(!loading&&!failed?' <span>'+contacts.length+'</span>':'')+'</h2><div>'+(ready?dooriDialRequestEntry()+(contacts.length?add:''):'')+'</div></div>'+
    (loading?'<div class="doori-launcher-loading" role="status"><span class="doori-launcher-loading-mark" aria-hidden="true"></span><span>연결 확인 중</span></div>':
      failed?'<div class="doori-launcher-loading" role="status">연결 목록을 불러오지 못했어요.</div><button type="button" class="doori-dial-reconnect secondary">다시 시도</button>':
      contacts.length===1?dooriDialPerson(contacts[0],{single:true}):
      contacts.length>1?'<label class="doori-dial-search doori-launcher-search">'+icon('dialSearch')+'<span class="doori-dial-sr-only">이름 검색</span><input type="search" autocomplete="off" placeholder="이름 검색" aria-label="연결된 사람 이름 검색" value="'+esc(dooriLauncherQuery)+'"></label><p class="doori-launcher-results doori-dial-sr-only" role="status" aria-live="polite"></p>'+banners+'<ul class="doori-launcher-people"></ul>':
        '<div class="doori-launcher-empty"><button type="button" class="doori-dial-add doori-launcher-create" data-action="newSpace"><span class="doori-launcher-create-mark" aria-hidden="true">'+icon('plus')+'</span><span>사람 추가</span></button></div>')+
    (contacts.length<2?banners:'')+
    (opening?'<p class="doori-launcher-opening" role="status">공간을 여는 중이에요.</p>':'')+
    (archived.length?'<details class="doori-dial-archive"><summary>보관된 공간 <span>'+archived.length+'</span></summary><div class="doori-spaces-list">'+archived.map(dooriSpaceCard).join('')+'</div></details>':'')+
    '</section>';
  const panel=page.querySelector('.doori-dial-page'),input=panel.querySelector('.doori-launcher-search input');
  if(failed) panel.querySelector('.doori-dial-reconnect').onclick=()=>{
    dooriBackoffUntil=0;
    dooriPollFailures=0;
    void poll();
    render();
  };
  if(input) {
    const context=dooriContext(), people=panel.querySelector('.doori-launcher-people'), count=panel.querySelector('.doori-launcher-results');
    const update=()=>{
      if(!panel.isConnected || !sheet.hidden || !dooriSameContext(context) || remote.user?.id!==context.userId || remote.pair)return;
      dooriLauncherQuery=input.value;
      const searching=!!input.value.trim();
      panel.querySelector('ojjuda-outings').hidden=searching;
      const list=dooriDialSearchMatches(dooriDialContacts(dooriDialSpaces().filter(space=>!space.archived_at)),input.value);
      people.innerHTML=list.length?list.map((space,index)=>dooriDialPerson(space,{index})).join(''):'<li class="doori-dial-empty">검색 결과가 없어요.</li>';
      count.textContent=searching?'검색 결과 '+list.length+'명':'';
      count.classList.toggle('doori-dial-sr-only',!searching);
      if(opening)people.querySelectorAll('button').forEach(control=>{control.disabled=true;});
    };
    input.oninput=update; update();
  }
  if(opening) panel.querySelectorAll('button,input').forEach(control=>{control.disabled=true;});
}
actions.openSpace = dooriDialOpenSpace;
actions.dialDirectory = dooriOpenDialDirectory;
actions.dial = showSpaces;
// A newly opened app starts at the connection list, even when an old tab remembered a room.
// Stored records and explicit invitation acceptance are unchanged.
dooriRestoreSpace = function() {
  if (dooriSelectedSpace !== null) { dooriSelectedSpace = null; dooriSelectionGeneration++; }
  try { sessionStorage.removeItem(dooriSelectionKey); } catch {}
};
dooriRestoreSpace();
const dooriSetPageBeforeDial = setPage;
setPage = function(next,...args) {
  if (next !== 'home') document.body.classList.remove('doori-dial-mode');
  return dooriSetPageBeforeDial(next,...args);
};
