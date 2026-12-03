// The dial selects an existing two-person room; it never joins or creates one on its own.
const dooriDialLimit = 8;
const dooriDialRecentKey = 'doori.dial.recent.v1:';
let dooriDialFocusId = null, dooriDialFocusOwner = null, dooriDialSuppressClickUntil = 0;
paths.dial = '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 5h.01M17 8h.01M18 14h.01M14 18h.01M8 17h.01M5 12h.01M7 7h.01"/>';
paths.dialSearch = '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>';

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
function dooriDialFocusIndex(contacts) {
  const owner = remote.user?.id || null;
  if (owner !== dooriDialFocusOwner) { dooriDialFocusOwner = owner; dooriDialFocusId = null; }
  let index = contacts.findIndex(space => space.id === dooriDialFocusId);
  if (index < 0) { index = 0; dooriDialFocusId = contacts[0]?.id || null; }
  return index;
}
function dooriDialCanMove() { return current === 'home' && !remote.pair && !remote.busy && sheet.hidden; }
function dooriDialMove(direction,focusControl=true) {
  if (!dooriDialCanMove() || !['previous','next'].includes(direction)) return;
  const contacts = dooriDialContacts(dooriDialSpaces().filter(space => !space.archived_at));
  if (contacts.length < 2) return;
  const index = dooriDialFocusIndex(contacts);
  dooriDialFocusId = contacts[(index+(direction==='previous'?-1:1)+contacts.length)%contacts.length].id;
  render();
  if (focusControl) page.querySelector('[data-action="dialStep"][data-id="'+direction+'"]')?.focus({preventScroll:true});
}
function dooriDialFocusPerson(id) {
  if (!dooriDialCanMove() || !dooriDialSpaces().some(space => space.id === id && !space.archived_at)) return;
  dooriDialFocusId = id; render();
  page.querySelector('.doori-dial-contact.is-current')?.focus({preventScroll:true});
}
function dooriBindDialSwipe(wheel) {
  let start = null;
  wheel.addEventListener('pointerdown',event => {
    if (!dooriDialCanMove() || event.isPrimary === false || event.button > 0) return;
    start = {id:event.pointerId,x:event.clientX,y:event.clientY,context:dooriContext()};
  });
  wheel.addEventListener('pointercancel',() => { start = null; });
  wheel.addEventListener('pointerup',event => {
    const gesture = start; start = null;
    if (!gesture || gesture.id !== event.pointerId || !wheel.isConnected || !dooriSameContext(gesture.context) || !dooriDialCanMove()) return;
    const dx = event.clientX-gesture.x, dy = event.clientY-gesture.y;
    if (Math.abs(dx)<36 || Math.abs(dx)<Math.abs(dy)*1.4) return;
    dooriDialSuppressClickUntil = Date.now()+400;
    event.preventDefault(); dooriDialMove(dx<0?'next':'previous',false);
  });
}
document.addEventListener('click',event => {
  if (event.detail > 0 && Date.now()<dooriDialSuppressClickUntil && event.target.closest('.doori-dial-wheel')) {
    dooriDialSuppressClickUntil = 0; event.preventDefault(); event.stopImmediatePropagation();
  }
},true);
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
    dooriDialFocusId = id;
    setPage('home'); return true;
  }
  if (!remote.pair && !currentContext.pairId) setPage('home');
  return false;
}
function dooriDialPerson(space) {
  const name = space.partner.name || '상대';
  return '<li><button type="button" class="doori-dial-person" data-dial-person="'+esc(space.id)+'" aria-label="'+esc(name)+'님과 둘만의 공간 열기" title="'+esc(name)+'">'+
    '<span class="doori-dial-person-initial" aria-hidden="true">'+esc(dooriInitials(name))+'</span><span class="doori-dial-person-name">'+esc(name)+'</span><span class="doori-dial-person-arrow" aria-hidden="true">›</span></button></li>';
}
function dooriOpenDialDirectory() {
  if (remote.busy || !remote.user || !dooriDialSpaces().some(space => !space.archived_at) || !canDismissSheet()) return;
  const context = dooriContext();
  if (!context.userId || context.userId !== remote.user.id) return;
  openSheet('연결된 사람','<section class="doori-dial-directory"><label class="doori-dial-search"><span>이름 검색</span><input type="search" autocomplete="off" placeholder="이름으로 찾기" aria-label="연결된 사람 이름 검색"></label>'+
    '<p class="doori-dial-directory-count" role="status" aria-live="polite"></p><ul class="doori-dial-people"></ul></section>');
  const panel = body.querySelector('.doori-dial-directory'), input = panel.querySelector('input');
  const people = panel.querySelector('.doori-dial-people'), count = panel.querySelector('.doori-dial-directory-count');
  const active = () => panel.isConnected && !sheet.hidden && dooriSameContext(context) && remote.user?.id === context.userId;
  const update = () => {
    if (!active()) return;
    const query = input.value.trim().normalize('NFKC').toLocaleLowerCase('ko');
    const spaces = dooriDialSpaces().filter(space => !space.archived_at);
    const matches = spaces.filter(space => String(space.partner.name || '상대').normalize('NFKC').toLocaleLowerCase('ko').includes(query));
    people.innerHTML = matches.length ? matches.map(dooriDialPerson).join('') : '<li class="doori-dial-empty">찾는 사람이 없어요.</li>';
    count.textContent = query ? matches.length+'명 · 전체 '+spaces.length+'명' : '전체 '+spaces.length+'명';
  };
  input.oninput = update;
  people.addEventListener('click',event => {
    const control = event.target.closest('[data-dial-person]');
    if (!control || !people.contains(control) || control.disabled || !active() || remote.busy) return;
    void dooriDialOpenSpace(control.dataset.dialPerson);
  });
  update(); input.focus();
}
function dooriDialRequestEntry() {
  if (!remote.user) return '';
  const count = typeof dooriMemberState === 'function' ? dooriMemberState().incoming.length : 0;
  return '<button type="button" class="doori-dial-requests" data-action="memberRequests" aria-label="연결 요청">'+icon('bell')+
    '<span class="doori-dial-sr-only">연결 요청</span><span class="doori-request-count doori-dial-request-count" data-doori-request-count'+(count?'':' hidden')+'>'+count+'</span></button>';
}
function dooriRenderDial({loading=false}={}) {
  const opening = !loading && remote.busy && !!dooriSelectedSpace && !remote.pair;
  const spaces = loading ? [] : dooriDialSpaces();
  const active = spaces.filter(space => !space.archived_at), archived = spaces.filter(space => space.archived_at);
  const contacts = dooriDialContacts(active);
  const centerIndex = dooriDialFocusIndex(contacts);
  const offsets = contacts.length>=5?[-2,-1,0,1,2]:contacts.length===4?[-1,0,1,2]:contacts.length===3?[-1,0,1]:contacts.length===2?[0,1]:contacts.length?[0]:[];
  const faces = offsets.map(offset => {
    const space = contacts[(centerIndex+offset+contacts.length)%contacts.length];
    const depth = Math.abs(offset), position = ' style="--dial-offset:'+offset+';--dial-depth:'+depth+';--dial-drop:'+depth*depth+';--dial-scale:'+(depth===0?1:depth===1?.78:.6)+'"';
    const name = space.partner.name || '상대';
    return '<button type="button" class="doori-dial-contact'+(offset===0?' is-current':'')+'" data-action="'+(offset===0?'openSpace':'dialFocus')+'" data-id="'+esc(space.id)+'"'+position+
      (offset===0?' aria-current="true"':'')+' aria-label="'+esc(name)+(offset===0?'님과 둘만의 공간 열기':'님 선택')+'" title="'+esc(name)+'">'+
      '<span class="doori-dial-face" aria-hidden="true">'+esc(Array.from(String(name).trim())[0] || '•')+'</span>'+
      (offset===0?'':'<span class="doori-dial-name">'+esc(name)+'</span>')+'</button>';
  }).join('');
  const add = '<button type="button" class="doori-dial-add" data-action="newSpace" aria-label="사람 추가"><span class="doori-dial-plus" aria-hidden="true">＋</span><span class="doori-dial-add-label">사람 추가</span></button>';
  const center = loading ? '<div class="doori-dial-center" role="status"><strong>둘이</strong><small>로그인 확인 중</small></div>' : contacts.length?'':add;
  const backdrop = '<div class="doori-dial-backdrop" aria-hidden="true"><div class="doori-dial-ghost-hero"><div class="doori-dial-ghost-pair"><i></i><i></i></div><b></b><b></b></div><div class="doori-dial-ghost-card"></div><div class="doori-dial-ghost-tiles">'+Array(6).fill('<span></span>').join('')+'</div></div>';
  page.innerHTML = backdrop+'<section class="doori-dial-page'+(loading?' is-loading':'')+(opening?' is-opening':'')+(contacts.length<2?' is-simple':'')+(contacts.length?' has-contacts':'')+'" aria-label="둘이 다이얼">'+
    '<div class="doori-dial-intro"><h2>함께할 사람</h2><p>'+
    (loading?'오쭈다 로그인으로 연결하고 있어요.':active.length?'가운데 프로필을 누르면 둘만의 공간이 열려요.':'＋를 눌러 함께할 사람을 추가해요.')+'</p></div>'+
    '<div class="doori-dial-stage"><div class="doori-dial-wheel'+
    (loading?' is-loading':'')+(opening?' is-opening':'')+(!active.length?' is-empty':'')+'" data-empty="'+(!active.length)+'"'+(loading||opening?' aria-busy="true"':'')+'>'+
    '<svg class="doori-dial-arc" viewBox="0 0 520 200" preserveAspectRatio="none" aria-hidden="true"><path d="M-24 100 Q260 -30 544 100 L544 204 Q260 74 -24 204 Z"/></svg>'+faces+center+'</div>'+
    (contacts.length?'<div class="doori-dial-selection">'+
      (contacts.length>1?'<button type="button" class="doori-dial-step is-prev" data-action="dialStep" data-id="previous" aria-label="이전 사람">‹</button>':'')+
      '<p class="doori-dial-selected-name" aria-live="polite">'+esc(contacts[centerIndex].partner.name || '상대')+'</p>'+
      (contacts.length>1?'<button type="button" class="doori-dial-step is-next" data-action="dialStep" data-id="next" aria-label="다음 사람">›</button>':'')+'</div>':'')+
    (opening||loading?'<p class="doori-dial-caption" role="status">'+(opening?'공간을 여는 중이에요.':'잠시만 기다려 주세요.')+'</p>':'')+'</div>'+
    (!loading?'<div class="doori-dial-tools">'+(active.length?add+'<button type="button" class="doori-dial-directory-open" data-action="dialDirectory" aria-haspopup="dialog">'+icon('dialSearch')+'<span>전체 '+active.length+'명</span></button>':'')+dooriDialRequestEntry()+'</div>':'')+
    (archived.length?'<details class="doori-dial-archive"><summary>보관된 공간 <span>'+archived.length+'</span></summary><div class="doori-spaces-list">'+archived.map(dooriSpaceCard).join('')+'</div></details>':'')+
    (loading?'<button type="button" class="doori-dial-reconnect secondary" data-action="account">연결 상태 확인</button>':'')+'</section>';
  if (opening) page.querySelectorAll('button').forEach(button => { button.disabled = true; });
  dooriBindDialSwipe(page.querySelector('.doori-dial-wheel'));
}
actions.openSpace = dooriDialOpenSpace;
actions.dialDirectory = dooriOpenDialDirectory;
actions.dialStep = direction => dooriDialMove(direction);
actions.dialFocus = dooriDialFocusPerson;
actions.dial = showSpaces;
// A newly opened app starts at the dial, even when an old tab remembered a room.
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
