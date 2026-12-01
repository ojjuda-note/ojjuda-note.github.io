// Invitation links stay in this tab and never submit a join without a button press.
const dooriIncomingKey = 'doori.invite.incoming.v1';
const dooriOutgoingKey = 'doori.invite.outgoing.v1';
let dooriIncoming = null;
let dooriOutgoing = null;
let dooriInvitePrompted = false;
let dooriInviteProblem = '';
let dooriInvitePreparing = null;
let dooriInviteSharing = false;

function dooriReadInvite(key) {
  try { return JSON.parse((key === dooriOutgoingKey ? localStorage : sessionStorage).getItem(key)); } catch { return null; }
}
function dooriWriteInvite(key, value) {
  try {
    const storage = key === dooriOutgoingKey ? localStorage : sessionStorage;
    if (value) storage.setItem(key, JSON.stringify(value));
    else storage.removeItem(key);
    return true;
  } catch { return false; }
}
function dooriInviteCode(value) {
  const text = String(value || '').trim();
  if (/^[a-f0-9]{32}$/i.test(text)) return text.toLowerCase();
  try {
    const url = new URL(text);
    if (url.origin !== 'https://ojjuda.kr' || !/^\/doori\/?$/.test(url.pathname)) return '';
    const code = new URLSearchParams(url.hash.slice(1)).get('invite') || url.searchParams.get('invite') || '';
    return /^[a-f0-9]{32}$/i.test(code) ? code.toLowerCase() : '';
  } catch { return ''; }
}
function dooriPendingInvite() {
  if (!dooriIncoming) dooriIncoming = dooriReadInvite(dooriIncomingKey);
  if (dooriIncoming && Number.isFinite(dooriIncoming.received) && Date.now() - dooriIncoming.received > 900000) {
    dooriInviteProblem = '초대가 만료됐어요. 상대에게 새 링크를 받아 주세요.';
  }
  if (!dooriIncoming || !/^[a-f0-9]{32}$/.test(dooriIncoming.code || '') ||
      !Number.isFinite(dooriIncoming.received) || Date.now() - dooriIncoming.received > 900000) {
    dooriIncoming = null;
    dooriWriteInvite(dooriIncomingKey, null);
  }
  return dooriIncoming;
}
function dooriForgetIncoming() {
  dooriIncoming = null;
  dooriInvitePrompted = false;
  dooriWriteInvite(dooriIncomingKey, null);
  const url = new URL(location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  if (hash.has('invite') || url.searchParams.has('invite')) {
    hash.delete('invite'); url.searchParams.delete('invite');
    url.hash = hash.toString();
    history.replaceState(history.state, '', url.href);
  }
}
function dooriResetInvites() {
  dooriForgetIncoming();
  dooriInviteProblem = '';
  dooriOutgoing = null;
  dooriWriteInvite(dooriOutgoingKey, null);
}
function dooriCaptureInvite() {
  const url = new URL(location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  if (!hash.has('invite') && !url.searchParams.has('invite')) return false;
  const raw = hash.has('invite') ? hash.get('invite') : url.searchParams.get('invite');
  const code = /^[a-f0-9]{32}$/i.test(raw || '') ? raw.toLowerCase() : '';
  dooriInviteProblem = code ? '' : '초대 링크가 올바르지 않아요. 상대에게 새 링크를 받아 주세요.';
  dooriIncoming = code ? {code, received:Date.now()} : null;
  dooriInvitePrompted = false;
  // Keep the fragment as a reload fallback when tab storage is unavailable.
  if (dooriWriteInvite(dooriIncomingKey, dooriIncoming) || !code) {
    hash.delete('invite'); url.searchParams.delete('invite');
    url.hash = hash.toString();
    history.replaceState(history.state, '', url.href);
  }
  return true;
}
function dooriInviteIdentity() {
  const session = dooriGetSession();
  return remote.user && session?.user === remote.user.id ? remote.user.id + ':' + session.instance : '';
}
function dooriOwnInvite() {
  // All tabs reuse this account's active link instead of invalidating one another.
  try { dooriOutgoing = JSON.parse(localStorage.getItem(dooriOutgoingKey)); } catch {}
  if (!dooriOutgoing || dooriOutgoing.identity !== dooriInviteIdentity() ||
      !/^[a-f0-9]{32}$/.test(dooriOutgoing.code || '') || !/^[a-f0-9]{64}$/.test(dooriOutgoing.version || '') || !(dooriOutgoing.expires > Date.now() + 3000)) return null;
  return dooriOutgoing;
}
function dooriObserveInvites(snapshot) {
  if (!Object.prototype.hasOwnProperty.call(snapshot,'invite_version')) return;
  const cached = dooriOwnInvite();
  if (!cached || cached.version === snapshot.invite_version) return;
  dooriOutgoing = null; dooriWriteInvite(dooriOutgoingKey,null);
  const send = $('#dooriSendInvite'), copy = $('#dooriCopyInvite');
  if (send) {
    send.textContent = '새 초대 링크 준비하기'; send.onclick = dooriPrepareInvitation;
    if (copy) copy.hidden = true;
    dooriInviteStatus('이 초대는 사용됐거나 만료됐어요. 새 링크를 준비해 주세요.');
  }
}
async function dooriGetOrCreateInvite(identity) {
  async function prepare() {
    if (identity !== dooriInviteIdentity()) throw Error('로그인 상태가 바뀌었어요. 다시 연결 화면을 열어 주세요.');
    const cached = dooriOwnInvite();
    if (cached) return cached;
    const result = await api('invite');
    if (identity !== dooriInviteIdentity()) throw Error('로그인 상태가 바뀌었어요. 다시 연결 화면을 열어 주세요.');
    const expires = Date.parse(result.expires_at);
    if (!/^[a-f0-9]{32}$/.test(result.code || '') || !/^[a-f0-9]{64}$/.test(result.invite_version || '') || !Number.isFinite(expires) || expires <= Date.now()) throw Error('초대 링크를 준비하지 못했어요. 다시 눌러 주세요.');
    const invite = {code:result.code, expires, identity, version:result.invite_version};
    dooriOutgoing = invite;
    dooriWriteInvite(dooriOutgoingKey, invite);
    return invite;
  }
  return navigator.locks ? navigator.locks.request('doori-invite-create', prepare) : prepare();
}
function dooriInviteURL(code) { return 'https://ojjuda.kr/doori/#invite=' + code; }
function dooriInviteLoginNote() {
  const note = dooriPendingInvite() ? '<p class="doori-connect-note">♡ 함께 쓸 공간의 초대가 도착했어요.<br>로그인하면 바로 연결할 수 있어요.</p>' :
    '<p class="doori-connect-note">로그인한 뒤 초대 링크를 보내면 돼요.</p>';
  return note + '<button class="secondary doori-preview-entry" data-action="previewFirstSpace">연결 후 미리보기</button>';
}
function dooriResumeInvite() {
  if (dooriInvitePrompted || remote.busy || !sheet.hidden) return;
  const pending = dooriPendingInvite();
  if (dooriInviteProblem) return dooriShowInviteProblem();
  if (!pending || (dooriGetSession() && !remote.user)) return;
  dooriInvitePrompted = true;
  void account();
}
function dooriShowInviteProblem() {
  const message = dooriInviteProblem;
  dooriInviteProblem = '';
  dooriInvitePrompted = true;
  openSheet('초대 링크 확인', '<p class="privacy">' + esc(message) + '</p>');
}
function dooriInviteStatus(message) {
  const status = $('#dooriInviteStatus');
  if (status) status.textContent = message;
}
function dooriShowCopyField(value) {
  const region = $('#dooriInviteFallback');
  if (!region) return;
  region.hidden = false;
  region.innerHTML = '<label for="dooriCopyValue">초대 링크를 길게 눌러 복사해 주세요</label><input id="dooriCopyValue" readonly value="' + esc(value) + '">';
  const input = $('#dooriCopyValue');
  input.focus(); input.select();
}
async function dooriCopyInvitation() {
  const invite = dooriOwnInvite();
  if (!invite) return dooriPrepareInvitation();
  const value = dooriInviteURL(invite.code);
  try {
    await navigator.clipboard.writeText(value);
    if (dooriInviteIdentity() === invite.identity) dooriInviteStatus('초대 링크를 복사했어요. 상대에게 보내 주세요.');
  } catch {
    if (dooriInviteIdentity() !== invite.identity) return;
    dooriShowCopyField(value);
    dooriInviteStatus('아래 링크를 직접 복사해서 보내 주세요.');
  }
}
async function dooriShareInvitation() {
  if (dooriInviteSharing) return;
  const invite = dooriOwnInvite();
  if (!invite) return dooriPrepareInvitation();
  if (typeof navigator.share !== 'function') return dooriCopyInvitation();
  dooriInviteSharing = true;
  try {
    // The link is already ready, so share runs directly within this button gesture.
    await navigator.share({title:'둘이에서 함께해요 ♡', text:'함께 쓸 공간을 만들어요. 링크를 열고 연결해 주세요.', url:dooriInviteURL(invite.code)});
    if (dooriInviteIdentity() === invite.identity) dooriInviteStatus('상대가 링크를 열고 연결하면 여기에 바로 알려드려요.');
  } catch (error) {
    if (error.name !== 'AbortError' && dooriInviteIdentity() === invite.identity) {
      dooriInviteStatus('공유창을 열 수 없어요. 아래 링크 복사를 눌러 주세요.');
    }
  } finally { dooriInviteSharing = false; }
}
async function dooriPrepareInvitation() {
  const panel = $('#dooriSendPanel');
  const identity = dooriInviteIdentity();
  const context = dooriContext();
  if (!panel || !identity) return;
  const send = $('#dooriSendInvite'), copy = $('#dooriCopyInvite');
  if (remote.busy || dooriInvitePreparing) {
    send.disabled = false; send.textContent = '초대 링크 준비하기'; send.onclick = dooriPrepareInvitation;
    return;
  }
  send.disabled = true; copy.hidden = true;
  send.textContent = '초대 링크 준비 중…';
  const fallback = $('#dooriInviteFallback');
  if (fallback) { fallback.hidden = true; fallback.innerHTML = ''; }
  const manualSubmit = $('#joinForm')?.querySelector('[type=submit]');
  if (manualSubmit) manualSubmit.disabled = true;
  dooriInviteStatus('초대 링크를 준비하고 있어요. 잠시만 기다려 주세요.');
  const operation = {};
  dooriInvitePreparing = operation;
  remote.busy = true;
  try {
    await dooriGetOrCreateInvite(identity);
    if (!panel.isConnected || identity !== dooriInviteIdentity()) return;
    send.textContent = '초대 링크 보내기'; send.onclick = dooriShareInvitation;
    copy.hidden = false; copy.onclick = dooriCopyInvitation;
    dooriInviteStatus('발급 후 15분 동안 한 번 연결할 수 있어요.');
  } catch (error) {
    if (panel.isConnected && identity === dooriInviteIdentity()) {
      send.textContent = '초대 링크 다시 준비하기'; send.onclick = dooriPrepareInvitation;
      dooriInviteStatus(error.message);
    }
  } finally {
    if (dooriInvitePreparing === operation) dooriInvitePreparing = null;
    if (identity === dooriInviteIdentity() && dooriSameContext(context)) remote.busy = false;
    if (panel.isConnected) send.disabled = false;
    if (manualSubmit?.isConnected) manualSubmit.disabled = false;
    else if ($('#dooriSendPanel') && identity === dooriInviteIdentity()) queueMicrotask(dooriPrepareInvitation);
  }
}
async function dooriJoinInvitation(raw, identity, submit) {
  if (remote.busy) return dooriInviteStatus('현재 요청을 마치고 있어요. 잠시 뒤 다시 눌러 주세요.');
  const code = dooriInviteCode(raw);
  if (!code) return dooriInviteStatus('받은 초대 링크나 코드를 그대로 붙여넣어 주세요.');
  if (submit.id === 'dooriAcceptInvite' && dooriPendingInvite()?.code !== code) return account();
  if (!identity || identity !== dooriInviteIdentity()) {
    toast('로그인 상태가 바뀌었어요. 계정을 확인하고 다시 연결해 주세요.');
    return account();
  }
  let context = dooriContext();
  const label = submit.textContent;
  remote.busy = true; submit.disabled = true; submit.textContent = '연결 중…';
  dooriIncoming = {code, received:Date.now()};
  dooriWriteInvite(dooriIncomingKey, dooriIncoming);
  try {
    const result = await api('join', {code});
    if (identity !== dooriInviteIdentity() || !dooriSameContext(context)) return;
    if (!result?.pair?.id) throw Error('함께 쓸 공간을 확인하지 못했어요. 다시 시도해 주세요.');
    if (await selectSpace(result.pair.id,{snapshot:result,confirmed:true})) {
      context = dooriContext();
      dooriForgetIncoming(); dooriInviteProblem = '';
      setPage('home'); toast(result.reused ? '이미 함께 쓰는 공간을 열었어요.' : '함께 쓸 공간이 생겼어요 ♡');
    }
  } catch (error) {
    if (identity === dooriInviteIdentity() && dooriSameContext(context)) {
      const message = /초대 코드/.test(error.message) ? '사용할 수 없는 초대예요. 상대에게 새 링크를 받아 주세요.' : error.message;
      dooriInviteStatus(message);
      if (!$('#dooriInviteStatus')) toast(message);
    } else if (!dooriGetSession()) {
      toast('다시 로그인하면 이 초대로 이어서 연결할 수 있어요.');
      void account();
    }
  } finally {
    if (identity === dooriInviteIdentity() && dooriSameContext(context)) remote.busy = false;
    if (submit.isConnected) { submit.disabled = false; submit.textContent = label; }
  }
}
function dooriConnectAccount() {
  if (!dooriInviteIdentity()) return account();
  const pending = dooriPendingInvite();
  const own = dooriOwnInvite();
  const identity = dooriInviteIdentity();
  if (pending && own?.code === pending.code) dooriForgetIncoming();
  const incoming = dooriPendingInvite();
  if (incoming) {
    openSheet('함께 쓸 공간의 초대가 도착했어요', '<div class="doori-connect-note"><b>' + esc(remote.user.name) + '</b> 계정으로 연결해요.<br>수락하면 이 사람과 일기·사진·일정을 함께 쓸 공간이 생겨요. 다른 공간과는 따로 보관돼요.</div>' +
      '<button class="secondary doori-preview-entry" data-action="previewFirstSpace">연결 후 미리보기</button>' +
      '<button class="pink" id="dooriAcceptInvite">함께 쓸 공간 연결하기</button><p class="privacy" id="dooriInviteStatus" role="status"></p>' +
      '<div class="doori-connect-options"><button class="secondary" id="dooriCancelInvite">초대 취소</button><button class="secondary" id="dooriSwitchAccount">다른 계정으로 로그인</button></div>');
    const accept = $('#dooriAcceptInvite');
    accept.onclick = () => dooriJoinInvitation(incoming.code, identity, accept);
    $('#dooriCancelInvite').onclick = () => { if (remote.busy) return; dooriForgetIncoming(); close(); render(); };
    $('#dooriSwitchAccount').onclick = async () => {
      if (remote.busy) return;
      remote.busy = true;
      try {
        await api('logout');
        if (dooriGetSession()) return;
        dooriIncoming = incoming;
        dooriWriteInvite(dooriIncomingKey, incoming);
        void account();
      } finally { if (!dooriGetSession()) remote.busy = false; }
    };
    accept.focus();
    return;
  }
  openSheet('함께 쓸 공간 만들기', '<div id="dooriSendPanel"><p class="doori-connect-note">초대 링크를 보내 주세요.<br>상대가 링크를 열고 연결하면 끝이에요.</p>' +
    '<button class="secondary doori-preview-entry" data-action="previewFirstSpace">연결 후 미리보기</button>' +
    '<button class="pink" id="dooriSendInvite" disabled>초대 링크 준비 중…</button>' +
    '<button class="secondary doori-copy-invite" id="dooriCopyInvite" hidden>링크 복사</button><p class="privacy" id="dooriInviteStatus" role="status"></p><div id="dooriInviteFallback" hidden></div>' +
    '<details class="doori-connect-manual"><summary tabindex="0">코드로 연결하기</summary><form id="joinForm"><label for="dooriManualCode">받은 초대 코드 또는 링크</label>' +
    '<input id="dooriManualCode" name="code" autocomplete="off" autocapitalize="off" spellcheck="false" required maxlength="512" placeholder="여기에 붙여넣어 주세요">' +
    '<button class="pink" type="submit">함께 쓸 공간 연결하기</button></form></details>' +
    '<button class="doori-connect-logout" data-action="logout">로그아웃</button></div>');
  $('#joinForm').onsubmit = event => {
    event.preventDefault();
    void dooriJoinInvitation(new FormData(event.target).get('code'), identity, event.target.querySelector('[type=submit]'));
  };
  body.querySelector('h2').tabIndex = -1;
  body.querySelector('h2').focus();
  queueMicrotask(dooriPrepareInvitation);
}

actions.invite = dooriConnectAccount;
dooriCaptureInvite();
document.addEventListener('DOMContentLoaded', dooriResumeInvite);
window.addEventListener('hashchange', () => { if (dooriCaptureInvite()) dooriResumeInvite(); });
