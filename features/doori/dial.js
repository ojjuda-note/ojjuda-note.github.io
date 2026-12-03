// The dial selects an existing two-person room; it never joins or creates one on its own.
const dooriDialPageSize = 8;
let dooriDialPage = 0, dooriDialOwner = null;
paths.dial = '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 5h.01M17 8h.01M18 14h.01M14 18h.01M8 17h.01M5 12h.01M7 7h.01"/>';

function dooriDialSpaces() {
  const owner = remote.user?.id || null;
  if (owner !== dooriDialOwner) { dooriDialOwner = owner; dooriDialPage = 0; }
  return owner ? (remote.spaces || []).filter(space => space && typeof space.id === 'string' && space.partner) : [];
}
function dooriDialRequestEntry() {
  if (!remote.user) return '';
  const count = typeof dooriMemberState === 'function' ? dooriMemberState().incoming.length : 0;
  return '<button type="button" class="doori-dial-requests" data-action="memberRequests">'+icon('bell')+
    '<span>연결 요청</span><span class="doori-request-count doori-dial-request-count" data-doori-request-count'+(count?'':' hidden')+'>'+count+'</span></button>';
}
function dooriRenderDial({loading=false}={}) {
  const opening = !loading && remote.busy && !!dooriSelectedSpace && !remote.pair;
  const spaces = loading ? [] : dooriDialSpaces();
  const active = spaces.filter(space => !space.archived_at), archived = spaces.filter(space => space.archived_at);
  const pages = Math.max(1,Math.ceil(active.length/dooriDialPageSize));
  dooriDialPage = Math.min(Math.max(0,dooriDialPage),pages-1);
  const contacts = active.slice(dooriDialPage*dooriDialPageSize,(dooriDialPage+1)*dooriDialPageSize);
  const holes = Array.from({length:dooriDialPageSize},(_,index) => {
    const space = contacts[index], position = ' style="--dial-angle:'+index*45+'deg"';
    if (!space) return '<span class="doori-dial-placeholder"'+position+' aria-hidden="true"></span>';
    const name = space.partner.name || '상대';
    return '<button type="button" class="doori-dial-contact" data-action="openSpace" data-id="'+esc(space.id)+'"'+position+
      ' aria-label="'+esc(name)+'님과 둘만의 공간 열기" title="'+esc(name)+'">'+
      '<span class="doori-dial-face" aria-hidden="true">'+esc(dooriInitials(name))+'</span><span class="doori-dial-name">'+esc(name)+'</span></button>';
  }).join('');
  const center = loading ? '<div class="doori-dial-center" role="status"><span class="doori-dial-center-mark" aria-hidden="true">♡</span><strong>둘이</strong><small>로그인 확인 중</small></div>' :
    '<button type="button" class="doori-dial-add" data-action="newSpace" aria-label="사람 추가"><span class="doori-dial-plus" aria-hidden="true">＋</span><span class="doori-dial-add-label">사람 추가</span></button>';
  page.innerHTML = '<section class="doori-dial-page'+(loading?' is-loading':'')+(opening?' is-opening':'')+'" aria-label="둘이 다이얼">'+
    '<div class="doori-dial-intro"><h2>누구와 함께할까요?</h2><p>'+
    (loading?'오쭈다 로그인으로 연결하고 있어요.':active.length?'이름을 누르면 둘만의 공간으로 들어가요.':'＋를 눌러 함께할 사람을 추가해요.')+'</p></div>'+
    '<div class="doori-dial-phone"><div class="doori-dial-handle" aria-hidden="true"></div><div class="doori-dial-wheel'+
    (loading?' is-loading':'')+(opening?' is-opening':'')+(!active.length?' is-empty':'')+'" data-empty="'+(!active.length)+'"'+(loading||opening?' aria-busy="true"':'')+'>'+holes+center+'</div>'+
    '<p class="doori-dial-caption" role="status">'+(opening?'공간을 여는 중이에요.':loading?'잠시만 기다려 주세요.':'우리 둘만의 이야기가 시작되는 곳')+'</p></div>'+
    (pages>1?'<nav class="doori-dial-pagination" aria-label="연결된 사람 페이지"><button type="button" data-action="dialPage" data-id="previous"'+(dooriDialPage===0?' disabled':'')+' aria-label="이전 사람들">‹ 이전</button>'+
      '<span class="doori-dial-page-count" role="status" aria-live="polite">'+(dooriDialPage+1)+' / '+pages+'</span><button type="button" data-action="dialPage" data-id="next"'+(dooriDialPage===pages-1?' disabled':'')+' aria-label="다음 사람들">다음 ›</button></nav>':'')+
    (!loading?dooriDialRequestEntry():'')+
    (archived.length?'<details class="doori-dial-archive"><summary>보관된 공간 <span>'+archived.length+'</span></summary><div class="doori-spaces-list">'+archived.map(dooriSpaceCard).join('')+'</div></details>':'')+
    (loading?'<button type="button" class="doori-dial-reconnect secondary" data-action="account">연결 상태 확인</button>':'')+'</section>';
  if (opening) page.querySelectorAll('button').forEach(button => { button.disabled = true; });
}
actions.dialPage = direction => {
  if (current !== 'home' || remote.pair || remote.busy || !sheet.hidden) return;
  const count = dooriDialSpaces().filter(space=>!space.archived_at).length;
  const pages = Math.max(1,Math.ceil(count/dooriDialPageSize));
  const next = Math.min(Math.max(0,dooriDialPage+(direction==='previous'?-1:direction==='next'?1:0)),pages-1);
  if (next === dooriDialPage) return;
  dooriDialPage = next;
  render();
  const button = page.querySelector('[data-action="dialPage"][data-id="'+direction+'"]:not([disabled])');
  (button || page.querySelector('.doori-dial-contact') || page.querySelector('.doori-dial-add'))?.focus({preventScroll:true});
};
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
