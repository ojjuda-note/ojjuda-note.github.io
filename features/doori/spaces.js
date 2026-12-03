// Each card opens a separate two-person space. Relationship labels are private to its owner.
let dooriDemoRoomOpen = false;
const dooriRelationNames = ['호감','지인','친구','썸','연인','부부'];
const dooriPageLabels = {home:'공간 홈',diary:'함께 쓰는 일기',album:'사진 앨범',calendar:'함께 보는 일정',location:'위치 공유',radio:'마음 보내기',wallet:'함께 쓰는 가계부',more:'더보기'};
Object.assign(names, dooriPageLabels);
for (const item of features) item[1] = {diary:'일기',album:'사진 앨범',calendar:'일정',location:'위치 공유',radio:'마음 보내기',wallet:'가계부'}[item[0]];

function dooriInitials(name) { return Array.from(String(name || '?').trim()).slice(0,2).join('') || '?'; }
function dooriSpaceAvatar(name, extra='') {
  return '<span class="doori-space-avatar '+extra+'" aria-hidden="true">'+esc(dooriInitials(name))+'</span>';
}
function dooriActiveSpace() { return (remote.spaces || []).find(space => space.id === remote.pair?.id); }
function dooriArchiveOpen() { return !!remote.pair?.archived_at; }
function dooriRoomIsOpen() { return !!remote.pair || !remote.user && dooriDemoRoomOpen; }
function dooriResetSpaceView() {
  diaryDate=today; diaryQuery=''; albumQuery=''; albumFilter='전체'; albumFav=false; albumSort='new';
  calDate=new Date(now.getFullYear(),now.getMonth(),1); selected=today; selectedOnly=false; eventFilter='전체';
  expenseMonth=month; expenseFilter='전체'; walletFlow='전체'; walletQuery=''; heartFilter='전체'; heartFlash=0;
  dooriPhotoContext=null; dooriPhotoTicket++;
  const input=$('#photoInput'); if(input)input.value='';
  dooriDemoRoomOpen=false;
}
function dooriGuestCanLeave() {
  if(!canDismissSheet())return false;
  const draft=Array.from(page.querySelectorAll('form[data-comment] input')).some(input=>input.value.trim());
  return !draft || confirm('작성 중인 댓글이 있어요. 저장하지 않고 이동할까요?');
}
async function showSpaces() {
  if(remote.user) {
    if(!await selectSpace(null))return false;
  } else {
    if(!dooriGuestCanLeave())return false;
    close(); dooriDemoRoomOpen=false;
  }
  setPage('home');
  return true;
}
async function dooriOpenSpace(id) {
  if(!remote.user || !(remote.spaces || []).some(space=>space.id===id))return;
  if(await selectSpace(id))setPage('home');
}
function dooriOpenDemoSpace() {
  if(remote.user)return showSpaces();
  if(!dooriGuestCanLeave())return;
  close(); dooriDemoRoomOpen=true; setPage('home');
}
function dooriInviteToSpace() {
  if(remote.busy)return toast('현재 요청을 마친 뒤 다시 시도해 주세요.');
  if(!canDismissSheet())return;
  dooriOpenMembers();
}
function dooriAppendServices() {
  const footer=document.createElement('footer');
  footer.className='doori-services';
  footer.innerHTML='<ojjuda-service-banners current="doori"></ojjuda-service-banners>';
  page.append(footer);
}
function dooriSpaceCard(space) {
  const relation=dooriRelationNames.includes(space.relation)?space.relation:'';
  const name=space.partner?.name || '상대';
  return '<button class="doori-space-card" data-action="openSpace" data-id="'+esc(space.id)+'" aria-label="'+esc(name)+'님과의 공간 열기">'+
    dooriSpaceAvatar(name)+'<span class="doori-space-card-copy"><strong>'+esc(name)+'</strong><span>'+(space.archived_at?'보관된 공간 · 기록 보기':'둘만의 일기 · 사진 · 일정')+'</span>'+
    (relation?'<span class="doori-private-tag">나만 보는 분류 · '+esc(relation)+'</span>':'')+'</span><span class="doori-space-arrow" aria-hidden="true">›</span></button>';
}
function renderFirstSpaceLanding() {
  page.innerHTML='<section class="doori-first-intro"><h2>첫 공간을 만들어보세요</h2></section>'+
    (typeof dooriMemberEntry==='function'?dooriMemberEntry():'')+
    '<div id="dooriFirstSpaceCanvas">'+dooriFirstSpaceHome()+'</div>'+
    '<button class="pink doori-new-space doori-first-invite" data-action="newSpace">＋ 연인 추가</button>';
}
function renderSpacesHome() {
  const restoring=typeof dooriGetSession==='function' && dooriGetSession() && !remote.user;
  if(restoring) {
    page.innerHTML='<section class="doori-spaces-intro"><p class="doori-eyebrow">DOORI · 둘이</p><h2>내 공간을 불러오고 있어요</h2><p>잠시만 기다려 주세요.</p></section>'+button('account','연결 상태 확인','secondary');
    return;
  }
  const spaces=remote.spaces || [];
  if(!remote.user || !spaces.length) {
    renderFirstSpaceLanding();
    return;
  }
  page.innerHTML='<section class="doori-spaces-intro"><p class="doori-eyebrow">DOORI · 둘이</p><h2>'+esc(remote.user.name)+'님의 공간</h2><p>함께할 사람을 골라 들어가세요.<br>공간마다 기록을 따로 나눠요.</p></section>'+
    (typeof dooriMemberEntry==='function'?dooriMemberEntry():'')+
    '<div class="doori-spaces-list">'+spaces.filter(space=>!space.archived_at).map(dooriSpaceCard).join('')+'</div>'+
    (spaces.some(space=>space.archived_at)?'<h3>보관된 공간</h3><div class="doori-spaces-list">'+spaces.filter(space=>space.archived_at).map(dooriSpaceCard).join('')+'</div>':'')+
    '<button class="pink doori-new-space" data-action="newSpace">＋ 연인 추가</button>';
}

function renderSpaceHome() {
  const name=remote.pair?.partner.name || state.profile.partner;
  const relation=dooriActiveSpace()?.relation;
  page.innerHTML='<section class="doori-room-hero"><p class="doori-eyebrow">'+(remote.pair?'OUR SPACE':'이 기기의 체험 공간')+'</p>'+pair()+
    '<p class="doori-room-motto">'+esc(state.profile.motto)+'</p><span class="doori-room-days">D+ '+days()+'일</span>'+
    (remote.pair?'<button class="doori-relation-link" data-action="privateRelation">나만 보는 분류 · '+esc(relation||'분류 안 함')+' <span aria-hidden="true">›</span></button>':'<p class="small">예시 기록과 직접 쓴 체험 기록을 볼 수 있어요.</p>')+'</section>'+
    '<div class="tiles">'+features.map(([id,label])=>'<button class="tile" data-page="'+id+'">'+icon(id)+'<span>'+esc(label)+'</span></button>').join('')+'</div>'+
    '<section class="paper"><div class="row"><h2 style="margin:0">'+icon('calendar')+' 다가오는 일정</h2><span class="schedule-count">'+upcoming().length+'건</span></div>'+
    (upcoming().slice(0,3).map(event=>eventRow(event,true)).join('')||'<p class="emptymsg">아직 일정이 없어요.</p>')+'</section>';
  const alerts=v4Upcoming().filter(event=>event.remind!=='off'&&Math.round((parse(event.date)-parse(today))/86400000)<=Number(event.remind??1));
  if(alerts.length)page.insertAdjacentHTML('beforeend','<section class="paper"><h2>🔔 이 공간의 일정 알림</h2>'+alerts.slice(0,3).map(event=>eventRow(event,true)).join('')+'</section>');
  page.insertAdjacentHTML('beforeend','<p class="doori-spaces-footnote">'+(remote.pair?esc(name)+'님과 함께 쓰는 공간이에요.':'체험 기록은 이 기기에만 저장돼요.')+'</p>');
}
function dooriManageSpace() {
  if(!remote.pair)return showSpaces();
  if(dooriArchiveOpen()) return openSheet('보관된 공간','<p>기존 기록을 볼 수 있어요. 새 기록·마음 보내기·위치 공유는 종료됐어요.</p>');
  openSheet('이 공간 관리','<div class="doori-connect-note">'+esc(remote.user.name)+' · '+esc(remote.pair.partner.name)+'<br>두 사람만 함께 쓰는 공간이에요.</div>'+
    '<div class="doori-space-actions">'+button('privateRelation','나만 보는 관계 분류','secondary')+button('profile','함께 쓰는 공간 설정','secondary')+button('spaces','내 공간 목록','secondary')+'</div>'+
    '<details class="doori-space-danger"><summary>이 공간 연결 해제</summary><p class="privacy">연결을 해제하면 기존 기록은 그대로 보관돼요. 각자의 개인 기록은 본인만 볼 수 있어요. 새 기록과 위치 공유는 멈추고 다른 공간에는 영향이 없어요.</p>'+button('unpair','이 공간 연결 해제','secondary')+'</details>');
}
function dooriPrivateRelation() {
  if(!remote.pair)return showSpaces();
  const context=dooriRecordContext();
  const selectedRelation=dooriActiveSpace()?.relation || '';
  openSheet('나만 보는 관계 분류','<p class="doori-connect-note">'+esc(remote.pair.partner.name)+'님을 나만의 기준으로 분류해요.<br>상대에게 보이거나 알림이 가지 않아요.</p>'+
    '<form id="dooriRelationForm">'+select('relation','관계 분류',[['','분류 안 함'],...dooriRelationNames.map(value=>[value,value])],selectedRelation)+'<button class="pink" type="submit">저장하기</button></form>');
  const relationForm=$('#dooriRelationForm');
  relationForm.onsubmit=async event=>{
    event.preventDefault();
    if(remote.busy || !relationForm.isConnected)return;
    if(!dooriRecordContextCurrent(context))return toast('공간이 바뀌었어요. 다시 열어 주세요.');
    const value=new FormData(relationForm).get('relation');
    if(value && !dooriRelationNames.includes(value))return;
    const submit=relationForm.querySelector('[type=submit]');submit.disabled=true;remote.busy=true;
    try {
      const snapshot=await api('relation',{pair_id:context.pairId,relation:value||null});
      if(!dooriRecordContextCurrent(context))return;
      apply(snapshot);
      if(relationForm.isConnected)close();
      render();toast('나만 보는 분류를 저장했어요.');
    } catch(error) {
      if(dooriRecordContextCurrent(context))toast(error.message);
    } finally {
      if(dooriRecordContextCurrent(context))remote.busy=false;
      if(relationForm.isConnected)submit.disabled=false;
    }
  };
}
renderMore=function() {
  const room=dooriRoomIsOpen();
  const name=remote.pair?.partner.name || (!remote.user&&room?state.profile.partner:remote.user?.name||'둘이');
  const title=remote.pair?name+'님과의 공간':remote.user?'내 계정':'체험 공간';
  page.innerHTML='<section class="paper doori-more-profile">'+dooriSpaceAvatar(name)+'<div><h2>'+esc(title)+'</h2><p>'+(!remote.user?'체험 기록은 이 기기에만 저장돼요.':remote.pair?'이 공간의 기록과 설정을 관리해요.':(remote.spaces||[]).length+'개의 독립된 공간을 쓰고 있어요.')+'</p></div></section>'+
    '<div class="moregrid">'+(room?features.map(([id,label])=>'<button data-page="'+id+'">'+icon(id)+esc(label)+'</button>').join(''):'')+
    '<button data-action="spaces">'+icon('home')+'내 공간 목록</button><button data-action="newSpace">'+icon('plus')+'연인 추가</button>'+
    (remote.user?'<button data-action="memberRequests">'+icon('bell')+'연인 신청함<span class="doori-request-count" data-doori-request-count hidden>0</span></button>':'')+
    (remote.pair?'<button data-action="privateRelation">'+icon('heart')+'나만 보는 관계</button><button data-action="manageSpace">'+icon('settings')+'이 공간 관리</button>':
      !remote.user?'<button data-action="openDemoSpace">'+icon('diary')+'체험 공간 열기</button><button data-action="profile">'+icon('settings')+'체험 공간 설정</button><button data-action="reset">'+icon('heart')+'예시 데이터 초기화</button>':'')+
    (remote.user?'<button data-action="logout">'+icon('back')+'로그아웃</button>':'')+'</div>'+
    '<p class="doori-spaces-footnote">둘이 · 소중한 사람마다, 둘만의 공간</p>';
};
function dooriRenderHeader(room) {
  const header=$('#heading').parentElement;
  header.classList.toggle('doori-space-header',room);
  const left=$('#left'),right=$('#right'),heading=$('#heading');
  if(room) {
    const name=remote.pair?.partner.name || state.profile.partner;
    heading.innerHTML='<button class="doori-space-heading" data-action="spaceHome" aria-label="'+esc(name)+'님과의 공간 홈">'+dooriSpaceAvatar(name,'small')+'<span><strong>'+esc(name)+'</strong><small>'+esc(names[current])+'</small></span></button>';
    left.innerHTML=icon('back')+'<span>내 공간</span>';left.setAttribute('aria-label','내 공간 목록으로');left.onclick=()=>void showSpaces();
    const action={home:['bell','이 공간의 일정 알림',()=>openSheet('이 공간의 일정',upcoming().map(event=>eventRow(event,true)).join('')||'<p>예정된 일정이 없어요.</p>')],diary:['plus','일기 쓰기',()=>diaryForm()],album:['plus','사진 추가',()=>actions.addPhoto()],calendar:['plus','일정 추가',()=>eventForm()],location:['info','위치 공유 안내',()=>actions.locationHelp()],radio:['settings','마음 알림 설정',()=>actions.radioHelp()],wallet:['plus','지출 입력',()=>expenseForm()],more:['settings','이 공간 설정',()=>remote.pair?dooriManageSpace():actions.profile()]}[current];
    right.innerHTML=icon(action[0]);right.setAttribute('aria-label',action[1]);right.onclick=action[2];
    right.hidden=dooriArchiveOpen();
  } else {
    right.hidden=false;
    heading.textContent=current==='more'?'더보기':'내 공간';
    left.innerHTML=icon(current==='more'?'back':'menu');left.setAttribute('aria-label',current==='more'?'내 공간 목록':'더보기');left.onclick=()=>current==='more'?void showSpaces():setPage('more');
    right.innerHTML=icon('plus');right.setAttribute('aria-label','연인 추가');right.onclick=dooriInviteToSpace;
  }
}
render=function() {
  if(remote.user && !remote.pair && !['home','more'].includes(current))current='home';
  if(!remote.user && !['home','more'].includes(current))dooriDemoRoomOpen=true;
  const room=dooriRoomIsOpen();
  dooriRenderHeader(room);
  page.className='page '+(current==='home'?'home':current==='radio'?'ptt-page':'');
  $('#nav').classList.toggle('doori-global-nav',!room);
  $('#nav').innerHTML=room?
    '<button data-action="spaces">'+icon('home')+'내 공간</button>'+[['diary','일기'],['album','앨범'],['calendar','일정'],['more','더보기']].map(([id,label])=>{
      const active=current===id||id==='more'&&['location','radio','wallet'].includes(current);
      return '<button data-page="'+id+'" class="'+(active?'active':'')+'"'+(active?' aria-current="page"':'')+'>'+icon(id)+label+'</button>';
    }).join(''):
    '<button data-action="spaces" class="'+(current==='home'?'active':'')+'"'+(current==='home'?' aria-current="page"':'')+'>'+icon('home')+'내 공간</button><button data-page="more" class="'+(current==='more'?'active':'')+'"'+(current==='more'?' aria-current="page"':'')+'>'+icon('more')+'더보기</button>';
  if(current==='home')room?renderSpaceHome():renderSpacesHome();
  else ({diary:renderDiary,album:renderAlbum,calendar:renderCalendar,location:renderLocation,radio:renderRadio,wallet:renderWallet,more:renderMore}[current]||renderSpacesHome)();
  if(remote.pair && current==='wallet'){
    const note=page.querySelector('.dark-note');if(note)note.textContent='공동 내역과 월 예산은 이 공간에서 함께 봐요. 개인 내역은 본인에게만 보여요.';
  }
  if(dooriArchiveOpen()) {
    if(current==='location') page.innerHTML='<section class="paper"><h2>위치 공유 종료</h2><p>보관된 공간에서는 위치를 공유하지 않아요.</p></section>';
    page.insertAdjacentHTML('afterbegin','<p class="paper" role="status">보관된 공간 · 기존 기록만 볼 수 있어요.</p>');
    dooriHideArchiveControls(page);
  }
  if(current==='home'||current==='more')dooriAppendServices();
  if(typeof dooriMemberBadges==='function') {
    dooriMemberBadges();
    queueMicrotask(()=>void dooriRefreshMemberRequests());
  }
};
// Keep ordinary navigation, filtering and record viewing; suppress edits in archived rooms.
const dooriArchiveReadActions=new Set(['spaces','openSpace','spaceHome','close','logout','prevDiary','nextDiary','prevMonth','nextMonth','prevWallet','nextWallet','selectDay','eventFilter','albumFilter','expenseFilter','heartFilter','viewAlbum','stats','exportWallet','openPhoto','viewPhoto','diaryFilter','albumSort','walletFlow','selectedOnly','cycleRecords','cycleRefresh','cycleTab']);
function dooriHideArchiveControls(root) {
  root.querySelectorAll('form[data-comment]').forEach(form=>{form.remove();});
  root.querySelectorAll('[data-action]').forEach(control=>{
    if(!dooriArchiveReadActions.has(control.dataset.action))control.remove();
  });
}
const dooriActiveLocationView = locView;
locView=function() { if(!dooriArchiveOpen())return dooriActiveLocationView(); };
const dooriArchiveSheet = openSheet;
openSheet=function(...args) {
  const result=dooriArchiveSheet(...args);
  if(dooriArchiveOpen()) dooriHideArchiveControls($('#sheetbody'));
  return result;
};
document.addEventListener('click',event=>{
  if(!dooriArchiveOpen())return;
  const control=event.target.closest('#page [data-action], #sheetbody [data-action]');
  if(control&&!dooriArchiveReadActions.has(control.dataset.action)){
    event.preventDefault(); event.stopImmediatePropagation();
  }
},true);
actions.spaces=showSpaces;actions.openSpace=dooriOpenSpace;actions.openDemoSpace=dooriOpenDemoSpace;
actions.newSpace=dooriInviteToSpace;actions.manageSpace=dooriManageSpace;actions.privateRelation=dooriPrivateRelation;
actions.spaceHome=()=>setPage('home');
