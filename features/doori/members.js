// Member requests belong to the signed-in account, never to a selected room.
const dooriMembersRoute = '/rest/v1/rpc/doori_members';
let dooriMemberRequests = {identity:'',incoming:[],outgoing:[],loaded:false};
let dooriMemberRefresh = null;
let dooriMemberRefreshAfter = 0;
let dooriMemberQuery = 0;
let dooriMembersWanted = false;

function dooriResetMembers() {
  dooriMemberRequests = {identity:'',incoming:[],outgoing:[],loaded:false};
  dooriMemberRefresh = null;
  dooriMemberRefreshAfter = 0;
  dooriMemberQuery++;
  dooriMembersWanted = false;
}
function dooriMemberState() {
  const identity = dooriInviteIdentity();
  if (dooriMemberRequests.identity !== identity) {
    dooriMemberRequests = {identity,incoming:[],outgoing:[],loaded:false};
    dooriMemberRefreshAfter = 0;
  }
  return dooriMemberRequests;
}
function dooriMemberEntry() {
  if (!remote.user) return '';
  const count = dooriMemberState().incoming.length;
  return '<button class="secondary doori-requests-entry" data-action="memberRequests">연결 요청'+
    '<span class="doori-request-count" data-doori-request-count'+(count?'':' hidden')+'>'+count+'</span></button>';
}
function dooriMemberBadges() {
  const count = dooriMemberState().incoming.length;
  document.querySelectorAll('[data-doori-request-count]').forEach(badge => {
    badge.textContent = String(count); badge.hidden = !count;
  });
}
function dooriMemberWho(member) {
  return dooriSpaceAvatar(member.name)+'<div class="doori-member-name"><strong>'+esc(member.name)+'</strong>'+
    '<small>회원 '+esc(String(member.user_id || member.id || '').slice(0,6))+'</small></div>';
}
function dooriMemberButton(action,id,label,primary=false) {
  return '<button type="button" class="'+(primary?'pink':'secondary')+'" data-member-action="'+action+'" data-member-id="'+esc(id)+'">'+label+'</button>';
}
function dooriMemberRequestRow(item,incoming) {
  return '<li class="doori-member-row">'+dooriMemberWho(item)+'<div class="doori-member-actions">'+
    (incoming?dooriMemberButton('accept',item.id,'수락',true)+dooriMemberButton('decline',item.id,'거절'):
      '<span class="doori-request-waiting">수락 대기</span>'+dooriMemberButton('cancel',item.id,'취소'))+'</div></li>';
}
function dooriRenderMemberRequests() {
  const host = $('#dooriMemberRequests');
  if (!host) return;
  const state = dooriMemberState();
  if (!state.loaded) { host.innerHTML = '<p class="small">요청 내역을 불러오고 있어요.</p>'; return; }
  host.innerHTML = '<section><h3>받은 요청 <span>'+state.incoming.length+'</span></h3>'+
    (state.incoming.length?'<ul class="doori-member-list">'+state.incoming.map(item=>dooriMemberRequestRow(item,true)).join('')+'</ul>':'<p class="small">받은 요청이 없어요.</p>')+
    '</section><section><h3>보낸 요청 <span>'+state.outgoing.length+'</span></h3>'+
    (state.outgoing.length?'<ul class="doori-member-list">'+state.outgoing.map(item=>dooriMemberRequestRow(item,false)).join('')+'</ul>':'<p class="small">보낸 요청이 없어요.</p>')+'</section>';
}
function dooriStoreMemberRequests(result,identity) {
  if (!identity || identity !== dooriInviteIdentity() || !Array.isArray(result?.incoming) || !Array.isArray(result?.outgoing)) return false;
  dooriMemberRequests = {identity,incoming:result.incoming,outgoing:result.outgoing,loaded:true};
  dooriMemberRefreshAfter = Date.now()+20000;
  dooriMemberBadges();
  dooriRenderMemberRequests();
  $('#dooriMembersPanel')?.dooriRenderResults?.(result);
  return true;
}
async function dooriRefreshMemberRequests(force=false) {
  const identity = dooriInviteIdentity();
  dooriMemberState();
  if (!identity || document.hidden || remote.busy || !force && Date.now()<dooriMemberRefreshAfter) return;
  if (dooriMemberRefresh?.identity === identity) return dooriMemberRefresh.promise;
  const work = {identity,revision:dooriRevision};
  dooriMemberRefresh = work;
  work.promise = (async () => {
    try {
      const result = await dooriRPC('requests',{},null,dooriMembersRoute);
      if (dooriMemberRefresh !== work || work.revision !== dooriRevision || remote.busy) return;
      if (!dooriStoreMemberRequests(result,identity)) return;
      const status = $('#dooriMemberRequestStatus');
      if (status) status.textContent = '';
    } catch (error) {
      if (identity !== dooriInviteIdentity() || dooriMemberRefresh !== work || work.revision !== dooriRevision || remote.busy) return;
      dooriMemberRefreshAfter = Date.now()+60000;
      const status = $('#dooriMemberRequestStatus');
      if (status) status.textContent = error.message+' 새로고침을 눌러 다시 확인해 주세요.';
      const host = $('#dooriMemberRequests');
      if (host && !dooriMemberState().loaded) host.innerHTML = '';
    } finally {
      if (dooriMemberRefresh === work) dooriMemberRefresh = null;
    }
  })();
  return work.promise;
}
function dooriMemberResultRow(member) {
  const requests = dooriMemberState();
  const incoming = requests.incoming.find(item=>item.user_id===member.id);
  const outgoing = requests.outgoing.find(item=>item.user_id===member.id);
  const pair = (remote.spaces || []).find(space=>!space.archived_at && space.partner?.id===member.id);
  let controls;
  if (member.connected || pair) controls = dooriMemberButton('open',pair?.id || member.pair_id,'공간 열기');
  else if (incoming || member.request_direction==='incoming') controls = '<span class="doori-request-waiting">받은 요청</span>'+dooriMemberButton('accept',incoming?.id || member.request_id,'수락',true);
  else if (outgoing || member.request_direction==='outgoing') controls = '<span class="doori-request-waiting">요청 보냄</span>';
  else controls = dooriMemberButton('send',member.id,'연결 요청',true);
  return '<li class="doori-member-row">'+dooriMemberWho(member)+'<div class="doori-member-actions">'+controls+'</div></li>';
}
function dooriOpenMembers(options={}) {
  if (remote.busy) return toast('현재 요청을 마친 뒤 다시 시도해 주세요.');
  if (!canDismissSheet()) return;
  if (remote.user && !dooriInviteIdentity()) dooriClearDisplay();
  if (!remote.user || !dooriInviteIdentity()) {
    dooriMembersWanted = true;
    if (dooriGetSession()) void poll().then(() => {
      if (dooriMembersWanted && dooriInviteIdentity()) dooriOpenMembers(options);
    });
    return account();
  }
  dooriMembersWanted = false;
  if (dooriPendingInvite()) return dooriConnectAccount();
  const identity = dooriInviteIdentity();
  openSheet('사람 추가', '<div id="dooriMembersPanel"><p class="doori-connect-note">오쭈다 회원을 찾아 연결해요.<br>상대가 수락하면 둘만의 공간이 생겨요.</p>'+
    '<form id="dooriMemberSearch"><label for="dooriMemberQuery">상대의 오쭈다 닉네임</label><div class="doori-member-search">'+
    '<input id="dooriMemberQuery" name="query" type="search" required maxlength="40" autocomplete="off" placeholder="닉네임 입력" enterkeyhint="search">'+
    '<button type="submit" class="pink">검색</button></div></form>'+
    '<p id="dooriMemberSearchStatus" class="small" role="status"></p><ul id="dooriMemberResults" class="doori-member-list"></ul>'+
    '<p id="dooriMemberActionStatus" class="privacy" role="status"></p>'+
    '<div class="doori-member-request-heading"><h3>연결 요청</h3><button type="button" id="dooriMemberRefresh" class="secondary">새로고침</button></div>'+
    '<p id="dooriMemberRequestStatus" class="small" role="status"></p><div id="dooriMemberRequests"></div>'+
    '<p class="privacy">요청은 7일 동안 유효해요.</p><button type="button" class="secondary doori-member-link" id="dooriMemberInviteLink">초대 링크로 연결하기</button></div>');
  const panel = $('#dooriMembersPanel'), form = $('#dooriMemberSearch'), input = $('#dooriMemberQuery');
  const results = $('#dooriMemberResults'), searchStatus = $('#dooriMemberSearchStatus'), actionStatus = $('#dooriMemberActionStatus');
  let members = [], searchBusy = false;
  const active = () => panel.isConnected && identity === dooriInviteIdentity();
  const renderResults = requests => {
    if (!active()) return;
    if (requests) members = members.map(member => {
      const incoming = requests.incoming.find(item=>item.user_id===member.id);
      const outgoing = requests.outgoing.find(item=>item.user_id===member.id);
      return {...member,request_id:incoming?.id || outgoing?.id || null,request_direction:incoming?'incoming':outgoing?'outgoing':null};
    });
    results.innerHTML = members.map(dooriMemberResultRow).join('');
  };
  panel.dooriRenderResults = renderResults;
  form.onsubmit = async event => {
    event.preventDefault();
    if (!active() || remote.busy || searchBusy) return;
    const query = input.value.trim();
    if (!query) { input.focus(); return; }
    const ticket = ++dooriMemberQuery, submit = form.querySelector('[type=submit]');
    searchBusy = true; submit.disabled = true; results.innerHTML = ''; members = [];
    searchStatus.textContent = '회원을 찾고 있어요.'; actionStatus.textContent = '';
    try {
      const result = await dooriRPC('search',{query},null,dooriMembersRoute);
      if (!active() || ticket !== dooriMemberQuery || query !== input.value.trim()) return;
      members = Array.isArray(result?.members) ? result.members : [];
      renderResults();
      searchStatus.textContent = members.length ? members.length+'명의 회원을 찾았어요.' : '일치하는 회원이 없어요. 상대의 닉네임을 확인해 주세요.';
    } catch (error) {
      if (active() && ticket === dooriMemberQuery) searchStatus.textContent = error.message;
    } finally {
      searchBusy = false;
      if (submit.isConnected) submit.disabled = false;
    }
  };
  input.oninput = () => { dooriMemberQuery++; members = []; results.innerHTML = ''; searchStatus.textContent = ''; };
  panel.addEventListener('click',async event => {
    const control = event.target.closest('[data-member-action]');
    if (!control || !panel.contains(control) || !active() || remote.busy || control.disabled) return;
    const action = control.dataset.memberAction, id = control.dataset.memberId;
    if (!['send','accept','decline','cancel','open'].includes(action) || !id) return;
    const context = dooriContext();
    dooriMemberQuery++;
    searchStatus.textContent = '';
    const controls = [...panel.querySelectorAll('button')];
    controls.forEach(button=>button.disabled=true);
    remote.busy = true;
    dooriRevision++;
    actionStatus.textContent = action==='accept'?'둘만의 공간을 연결하고 있어요.':'처리하고 있어요.';
    try {
      if (action==='open') {
        const snapshot = await dooriRPC('state',{pair_id:id});
        if (!active() || !dooriSameContext(context)) return;
        if (snapshot?.pair?.id !== id) throw Error('공간 정보를 다시 확인해 주세요.');
        if (await selectSpace(id,{snapshot,confirmed:true})) setPage('home');
        return;
      }
      const result = await dooriRPC(action,action==='send'?{user_id:id}:{id},context,dooriMembersRoute);
      if (!active() || !dooriSameContext(context)) return;
      if (action==='accept') {
        if (!result?.pair?.id) throw Error('공간 정보를 다시 확인해 주세요.');
        dooriMemberRequests.incoming = dooriMemberState().incoming.filter(item=>item.id!==id);
        dooriMemberRefreshAfter = 0;
        if (await selectSpace(result.pair.id,{snapshot:result,confirmed:true})) {
          setPage('home'); toast('둘만의 공간이 연결됐어요.');
        }
        return;
      }
      dooriStoreMemberRequests(result,identity);
      if (result?.connected) {
        members = members.map(member=>member.id===id?{...member,connected:true,pair_id:result.pair_id}:member);
      }
      renderResults();
      actionStatus.textContent = action==='send' ? result?.connected ? '이미 함께 쓰는 공간이 있어요.' : result?.received ? '상대가 먼저 연결 요청을 보냈어요. 받은 요청에서 수락해 주세요.' : '연결 요청을 보냈어요. 상대가 수락하면 연결돼요.' : action==='decline'?'요청을 거절했어요.':'요청을 취소했어요.';
    } catch (error) {
      if (active()) actionStatus.textContent = error.message;
    } finally {
      if (identity === dooriInviteIdentity()) remote.busy = false;
      controls.forEach(button=>{ if(button.isConnected)button.disabled=false; });
      if (identity === dooriInviteIdentity()) void dooriRefreshMemberRequests(true);
    }
  });
  $('#dooriMemberRefresh').onclick = () => { if (!remote.busy) void dooriRefreshMemberRequests(true); };
  $('#dooriMemberInviteLink').onclick = () => { if (!remote.busy && active()) dooriConnectAccount(); };
  dooriRenderMemberRequests();
  void dooriRefreshMemberRequests(true);
  if (options.requests) $('#dooriMemberRequests').scrollIntoView({block:'nearest'});
  else input.focus();
}

const dooriAccountBeforeMembers = account;
account = function() {
  if (remote.user && dooriInviteIdentity() && dooriMembersWanted && !dooriPendingInvite()) return dooriOpenMembers();
  return dooriAccountBeforeMembers();
};
actions.account = account;
actions.memberRequests = () => dooriOpenMembers({requests:true});
actions.invite = dooriOpenMembers;
document.addEventListener('DOMContentLoaded',() => { void dooriRefreshMemberRequests(); });
document.addEventListener('visibilitychange',() => { if (!document.hidden) void dooriRefreshMemberRequests(true); });
setInterval(()=>void dooriRefreshMemberRequests(),30000);
