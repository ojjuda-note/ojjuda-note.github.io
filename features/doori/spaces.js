// Each card opens a separate two-person space. Relationship labels are private to its owner.
let dooriDemoRoomOpen = false;
const dooriRelationNames = ['호감','지인','친구','썸','연인','부부'];
const dooriPageLabels = {home:'우리의 공간',diary:'함께 쓰는 일기',album:'사진 앨범',calendar:'함께 보는 일정',location:'위치 공유',radio:'마음 보내기',wallet:'함께 쓰는 가계부',more:'설정'};
paths.spaceSwitch='<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>';
paths.lock='<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>';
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
  footer.innerHTML='<details class="doori-services-disclosure"><summary>오쭈다 서비스<span aria-hidden="true">＋</span></summary><ojjuda-service-banners current="doori"></ojjuda-service-banners></details>';
  page.append(footer);
}
function dooriSpaceCard(space) {
  const relation=dooriRelationNames.includes(space.relation)?space.relation:'';
  const name=space.partner?.name || '상대';
  return '<button class="doori-space-card" data-action="openSpace" data-id="'+esc(space.id)+'" aria-label="'+esc(name)+'님과의 공간 열기">'+
    dooriSpaceAvatar(name)+'<span class="doori-space-card-copy"><strong>'+esc(name)+'</strong><span>'+(space.archived_at?'보관된 공간 · 기록 보기':'둘만의 일기 · 사진 · 일정')+'</span>'+
    (relation?'<span class="doori-private-tag">나만 보는 분류 · '+esc(relation)+'</span>':'')+'</span><span class="doori-space-arrow" aria-hidden="true">›</span></button>';
}
function renderSpacesHome() {
  const session = dooriGetSession();
  const ready = !!session && remote.user?.id === session.user;
  const failed = !ready && (dooriAuthError || session && dooriPollFailures > 0);
  const loading = !ready && !failed && (dooriAuthLoading || dooriAuthSwitching || session);
  dooriRenderDial({ready, loading:!!loading, failed:!!failed});
}

function dooriRoomTool(id,label,action=false,extra='') {
  return '<button class="doori-tool-row '+extra+'" '+(action?'data-action':'data-page')+'="'+id+'"><span class="doori-tool-icon">'+icon({datePlanner:'calendar',cycleRecords:'calendar',profile:'settings',privateRelation:'lock',manageSpace:'settings',dial:'spaceSwitch',newSpace:'plus',memberRequests:'bell',logout:'back',account:'lock',openDemoSpace:'diary',reset:'back'}[id]||id)+'</span><span class="doori-tool-copy"><strong>'+esc(label)+'</strong></span>'+(id==='memberRequests'?'<span class="doori-request-count" data-doori-request-count hidden>0</span>':'')+'<span class="doori-tool-chevron" aria-hidden="true">›</span></button>';
}
function renderSpaceHome() {
  const name=remote.pair?.partner.name || state.profile.partner;
  const ownName=remote.user?.name || state.profile.me;
  const settings=remote.user?(remote.snap?.records||[]).find(row=>row.kind==='settings')?.data:null;
  const start=typeof dooriOccasionStart==='function'?dooriOccasionStart():remote.user?settings?.start:state.profile.start;
  const validStart=/^\d{4}-\d{2}-\d{2}$/.test(start||'') && Number.isFinite(parse(start).getTime()) && key(parse(start))===start && start<=today;
  const elapsed=validStart?Math.round((parse(today)-parse(start))/86400000)+1:null;
  const motto=(remote.user?settings?.motto:state.profile.motto)||'';
  const cover=[...state.albums].sort((a,b)=>b.date.localeCompare(a.date)).find(album=>photo(album.photo)||builtinPhotos.includes(album.photo));
  const next=upcoming().slice(0,3);
  const recent=[...state.diaries].sort((a,b)=>b.date.localeCompare(a.date))[0];
  const recentPhoto=recent&&recent.photo!==cover?.photo?img(recent.photo,'doori-recent-photo',recent.title):'';
  page.innerHTML='<section class="doori-room-hero '+(cover?'has-cover':'is-empty')+'">'+
    (cover?'<button class="doori-room-cover" data-page="album" aria-label="사진 앨범 열기">'+img(cover.photo,'',cover.title)+'</button>':'')+
    '<div class="doori-room-identity">'+(!cover?'<div class="doori-room-initials" aria-hidden="true"><span>'+esc(Array.from(ownName).slice(0,1).join(''))+'</span><span>'+esc(Array.from(name).slice(0,1).join(''))+'</span></div>':'')+
    '<h2><span>'+esc(ownName)+'</span><span class="doori-room-amp" aria-hidden="true">·</span><span>'+esc(name)+'</span></h2>'+
    (elapsed!==null?'<div class="doori-room-bottom" aria-label="함께 기록한 지 '+elapsed+'일"><span>D +</span><b>'+elapsed.toLocaleString('ko-KR')+'</b></div>':'')+
    (motto?'<p class="doori-room-motto">'+esc(motto)+'</p>':'')+'</div></section>'+
    '<div class="doori-quick-actions"><button data-action="addDiary">'+icon('diary')+'<span>일기 쓰기</span></button><button data-action="addPhoto">'+icon('album')+'<span>사진 추가</span></button></div>'+
    '<section class="doori-room-section"><div class="doori-section-heading"><h2>다가오는 일정</h2><button data-page="calendar">전체 <span aria-hidden="true">›</span></button></div>'+
    (next.length?next.map(event=>'<button class="doori-next-event'+(event.automatic?' is-automatic':'')+'" '+(event.automatic?'data-action="occasionDate" data-id="'+esc(event.date)+'"':'data-page="calendar"')+'><span class="doori-event-date"><small>'+Number(event.date.slice(5,7))+'월</small><strong>'+Number(event.date.slice(8,10))+'</strong></span><span class="doori-event-copy"><strong>'+esc(event.title)+'</strong><small>'+esc(event.automatic?dooriOccasionLabel(event):event.time||event.category||'')+'</small></span><span class="doori-event-distance">'+esc(dday(event.date))+'</span></button>').join(''):
      '<div class="doori-next-empty"><span>예정된 일정 없음</span><button data-action="addEvent" aria-label="일정 추가">'+icon('plus')+'</button></div>')+'</section>'+
    (recent?'<section class="doori-room-section"><div class="doori-section-heading"><h2>최근 일기</h2><button data-page="diary">전체 <span aria-hidden="true">›</span></button></div><button class="doori-recent-diary" data-action="roomDiary" data-id="'+esc(recent.id)+'">'+recentPhoto+'<span class="doori-recent-copy"><span class="doori-recent-date">'+esc(recent.date.replaceAll('-','.'))+'</span><strong>'+esc(recent.title)+'</strong><span class="doori-recent-text">'+esc(String(recent.text||'').slice(0,140))+'</span></span></button></section>':'')+
    '<div class="doori-room-tools">'+dooriRoomTool('location','위치')+dooriRoomTool('radio','마음')+dooriRoomTool('wallet','가계부')+dooriRoomTool('datePlanner','데이트코스',true,'dc-entry')+'</div>'+
    (!remote.user?'<p class="doori-spaces-footnote">체험 기록 · 이 기기에 저장</p>':'');
}
function dooriManageSpace() {
  if(!remote.pair)return showSpaces();
  if(dooriArchiveOpen()) return openSheet('보관된 공간','<p>기존 기록을 볼 수 있어요. 새 기록·마음 보내기·위치 공유는 종료됐어요.</p>');
  openSheet('이 공간 관리','<div class="doori-connect-note">'+esc(remote.user.name)+' · '+esc(remote.pair.partner.name)+'<br>두 사람만 함께 쓰는 공간이에요.</div>'+
    '<div class="doori-space-actions">'+button('dial',icon('spaceSwitch')+' 공간 전환','secondary')+button('privateRelation','나만 보는 관계 분류','secondary')+button('profile','함께 쓰는 공간 설정','secondary')+'</div>'+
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
  const name=remote.pair?.partner.name || (!remote.user&&room?state.profile.partner:remote.user?.name||'오쭈다 같이');
  const title=remote.pair?(remote.user.name+' · '+name):remote.user?remote.user.name:'오쭈다 같이';
  page.innerHTML='<section class="doori-more-profile"><h2>'+esc(title)+'</h2></section>'+
    (room?'<section class="doori-settings-section"><h3>공간</h3><div class="doori-tool-list">'+
      dooriRoomTool('profile','공간 설정',true)+(remote.pair?dooriRoomTool('privateRelation','나만 보는 관계',true):'')+
      dooriRoomTool('cycleRecords','생리·잠자리 기록',true)+dooriRoomTool('datePlanner','데이트 계획',true,'dc-entry')+
      (remote.pair?dooriRoomTool('manageSpace','연결 관리',true):'')+'</div></section>':'')+
    '<section class="doori-settings-section"><h3>연결</h3><div class="doori-tool-list">'+
    dooriRoomTool('dial','공간 전환',true)+dooriRoomTool('newSpace','사람 추가',true)+
    (remote.user?dooriRoomTool('memberRequests','연결 요청',true):'')+'</div></section>'+
    '<section class="doori-settings-section"><h3>계정</h3><div class="doori-tool-list">'+
    (remote.user?dooriRoomTool('logout','로그아웃',true):dooriRoomTool('account','로그인',true)+dooriRoomTool('openDemoSpace','체험 공간 열기',true)+dooriRoomTool('reset','체험 기록 초기화',true))+'</div></section>';
};
function dooriRenderHeader(room) {
  const header=$('#heading').parentElement;
  header.classList.toggle('doori-space-header',room);
  header.classList.toggle('doori-launcher-header',!room&&current==='home');
  const left=$('#left'),right=$('#right'),heading=$('#heading');
  left.hidden=!room&&current==='home';
  if(room) {
    const name=remote.pair?.partner.name || state.profile.partner;
    heading.innerHTML='<button class="doori-space-heading" data-action="spaceHome" aria-label="'+esc(name)+'님과의 공간 홈"><span><strong>'+esc(name)+'</strong><small>'+esc(names[current])+'</small></span></button>';
    left.innerHTML=icon('spaceSwitch')+'<span>공간 전환</span>';left.setAttribute('aria-label','다른 사람의 공간 선택');left.onclick=()=>void showSpaces();
    const action={home:['bell','이 공간의 일정 알림',()=>openSheet('이 공간의 일정','<div id="dooriUpcomingEvents">'+(upcoming().map(event=>eventRow(event,true)).join('')||'<p>예정된 일정이 없어요.</p>')+'</div>')],diary:['plus','일기 쓰기',()=>diaryForm()],album:['plus','사진 추가',()=>actions.addPhoto()],calendar:['plus','일정 추가',()=>eventForm()],location:['info','위치 공유 안내',()=>actions.locationHelp()],radio:['settings','마음 알림 설정',()=>actions.radioHelp()],wallet:['plus','지출 입력',()=>expenseForm()],more:['settings','이 공간 설정',()=>remote.pair?dooriManageSpace():actions.profile()]}[current];
    right.innerHTML=icon(action[0]);right.setAttribute('aria-label',action[1]);right.onclick=action[2];
    right.hidden=dooriArchiveOpen()||current==='more';
  } else {
    right.hidden=current!=='home';
    heading.innerHTML=current==='more'?'설정':'<span class="doori-wordmark">오쭈다 같이</span>';
    left.innerHTML=icon('back');left.setAttribute('aria-label','연결된 사람으로 돌아가기');left.onclick=()=>void showSpaces();
    right.innerHTML=icon('settings');right.setAttribute('aria-label','설정');right.onclick=()=>setPage('more');
  }
}
render=function() {
  if(remote.user && !remote.pair && !['home','more'].includes(current))current='home';
  if(!remote.user && !['home','more'].includes(current))dooriDemoRoomOpen=true;
  const room=dooriRoomIsOpen();
  document.body.classList.toggle('doori-dial-mode',current==='home'&&!room);
  document.body.classList.toggle('doori-room-open',room);
  document.body.dataset.page=current;
  $('#nav').hidden=current==='home'&&!room;
  dooriRenderHeader(room);
  page.className='page '+(current==='home'?'home':current==='radio'?'ptt-page':'');
  $('#nav').classList.toggle('doori-global-nav',!room);
  $('#nav').innerHTML=room?
    [['home','홈'],['diary','일기'],['album','앨범'],['calendar','일정'],['more','설정']].map(([id,label])=>{
      const active=current===id||id==='more'&&['location','radio','wallet'].includes(current);
      return '<button data-page="'+id+'" class="'+(active?'active':'')+'"'+(active?' aria-current="page"':'')+'>'+icon(id==='more'?'settings':id)+label+'</button>';
    }).join(''):
    '<button data-action="dial" class="'+(current==='home'?'active':'')+'"'+(current==='home'?' aria-current="page"':'')+'>'+icon('spaceSwitch')+'연결된 사람</button><button data-page="more" class="'+(current==='more'?'active':'')+'"'+(current==='more'?' aria-current="page"':'')+'>'+icon('settings')+'설정</button>';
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
  if(current==='more')dooriAppendServices();
  if(typeof dooriMemberBadges==='function') {
    dooriMemberBadges();
    queueMicrotask(()=>void dooriRefreshMemberRequests());
  }
};
// Keep ordinary navigation, filtering and record viewing; suppress edits in archived rooms.
const dooriArchiveReadActions=new Set(['dial','spaces','openSpace','spaceHome','roomDiary','close','logout','prevDiary','nextDiary','prevMonth','nextMonth','prevWallet','nextWallet','selectDay','eventFilter','albumFilter','expenseFilter','heartFilter','viewAlbum','stats','exportWallet','openPhoto','viewPhoto','diaryFilter','albumSort','walletFlow','selectedOnly','cycleRecords','cycleRefresh','cycleTab','searchDiary','allDiary','diaryToday','searchAlbum','albumFav','searchWallet','viewEvent','viewExpense','calendarToday','toggleDay','calendarExport','downloadAlbum']);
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

actions.roomDiary=id=>{const entry=state.diaries.find(item=>item.id===id);if(!entry)return;diaryDate=entry.date;diaryQuery='';setPage('diary');};
