/* Only the signed-in user's tap can request a short-lived native handoff. */
const dooriBackgroundLocationRoute = '/rest/v1/rpc/doori_location_background';
const dooriAgitTestingUrl = 'https://play.google.com/apps/testing/kr.ojjuda.agit?hl=ko';
const dooriAgitStoreUrl = 'https://play.google.com/store/apps/details?id=kr.ojjuda.agit&hl=ko';
let dooriBackgroundHandoff = null;
let dooriBackgroundExpiry = null;
let dooriBackgroundWork = null;

function dooriCanOpenLocationApp() {
  return /Android/i.test(navigator.userAgent) && Object.hasOwn(remote.snap?.location || {},'background_mine');
}
function dooriLocationInstallLinks() {
  return '<div class="doori-install-links"><a class="secondary" rel="noreferrer" href="'+dooriAgitTestingUrl+'">아지트 앱 설치</a>'+
    '<small>테스트에 등록한 Google 계정으로 참여한 뒤 설치해 주세요. '+
    '<a rel="noreferrer" href="'+dooriAgitStoreUrl+'">이미 참여했다면 Google Play 열기</a></small></div>';
}
function dooriResetBackgroundHandoff() {
  dooriBackgroundHandoff = null;
  dooriBackgroundWork = null;
  clearTimeout(dooriBackgroundExpiry);
  dooriBackgroundExpiry = null;
  const link = $('#dooriBackgroundOpen');
  if (link) {
    link.hidden = true;
    link.removeAttribute('href');
  }
}
async function dooriStartBackgroundLocation() {
  if (!dooriCanOpenLocationApp() || !dooriLocationOpen() || !dooriGetSession() || document.hidden || dooriBackgroundWork) return;
  dooriResetBackgroundHandoff();
  const context = dooriContext();
  openSheet('위치 공유', '<div id="dooriBackgroundSetup"><p id="dooriBackgroundMessage" role="status">아지트 앱을 열고 있어요…</p>'+
    '<a id="dooriBackgroundOpen" class="doori-background-open" hidden>아지트 앱 열기</a>'+
    '<button id="dooriBackgroundRetry" class="secondary" type="button" hidden>다시 시도</button>'+
    dooriLocationInstallLinks()+'<button id="dooriBackgroundWeb" class="secondary" type="button">이 화면에서만 공유</button></div>');
  const panel = $('#dooriBackgroundSetup'), link = $('#dooriBackgroundOpen'), retry = $('#dooriBackgroundRetry');
  const message = $('#dooriBackgroundMessage');
  panel.querySelector('.doori-install-links').addEventListener('click',event => {
    if (event.target.closest('a')) dooriResetBackgroundHandoff();
  });
  const operation = {};
  dooriBackgroundWork = operation;
  const currentPanel = () => panel.isConnected && !sheet.hidden && !document.hidden &&
    dooriLocationOpen() && dooriSameContext(context);
  function showRetry(reason) {
    dooriResetBackgroundHandoff();
    message.textContent = reason;
    retry.hidden = false;
  }
  retry.onclick = () => { if (currentPanel()) void dooriStartBackgroundLocation(); };
  const installed = window.OjjudaOutingPosition?.nativeApp?.();
  $('#dooriBackgroundWeb').hidden = installed || !!remote.snap.location.mine;
  if (installed) panel.querySelector('.doori-install-links').hidden = true;
  $('#dooriBackgroundWeb').onclick = () => {
    if (!currentPanel()) return;
    close();
    void startShare();
  };
  try {
    const result = await dooriRPC('issue',{pair_id:context.pairId},context,dooriBackgroundLocationRoute);
    if (dooriBackgroundWork !== operation || !currentPanel()) return;
    if (!/^[a-f0-9]{64}$/.test(result?.handoff_code || '') || !Number.isFinite(result.expires_at) ||
        result.expires_at <= Date.now()/1000 || result.expires_at > Date.now()/1000+180) throw new Error('앱 연결 시간이 지났어요.');
    dooriBackgroundHandoff = {context,expires:result.expires_at};
    const fallback = encodeURIComponent(dooriAgitTestingUrl);
    link.href = 'intent://doori-location/share?code='+result.handoff_code+'#Intent;scheme=ojjuda;package=kr.ojjuda.agit;'+(installed?'':'S.browser_fallback_url='+fallback+';')+'end';
    link.hidden = false;
    link.onclick = event => {
      if (!currentPanel()) {
        event.preventDefault();
        return;
      }
      if (!dooriBackgroundHandoff || dooriBackgroundHandoff.expires <= Date.now()/1000) {
        event.preventDefault();
        showRetry('앱 연결 시간이 지났어요.');
      }
    };
    message.textContent = '앱이 열리면 ‘위치 공유 시작’을 눌러 주세요.';
    dooriBackgroundExpiry = setTimeout(() => showRetry('앱 연결 시간이 지났어요.'),Math.max(1,result.expires_at*1000-Date.now()));
    // A slow response may outlast the browser's tap activation. The same link stays available.
    if (navigator.userActivation?.isActive) link.click();
  } catch(error) {
    if (dooriBackgroundWork === operation && currentPanel()) showRetry(error.message);
  } finally {
    if (dooriBackgroundWork === operation) dooriBackgroundWork = null;
  }
}
function dooriLeaveBackgroundSetup() {
  if ($('#dooriBackgroundSetup') && !sheet.hidden) close();
  else dooriResetBackgroundHandoff();
}
document.addEventListener('visibilitychange',() => {if (document.hidden) dooriLeaveBackgroundSetup();});
window.addEventListener('pagehide',dooriLeaveBackgroundSetup);
window.addEventListener('storage',event => {if (event.key === dooriSessionKey || event.key === null) dooriLeaveBackgroundSetup();});
const dooriBackgroundCloseSheet = close;
close = function(...args) {dooriResetBackgroundHandoff();return dooriBackgroundCloseSheet(...args);};
// Older installed web clients still open this URL when Android cannot handle the app intent.
if (new URL(location.href).searchParams.get('background') === 'update') {
  const url = new URL(location.href);
  url.searchParams.delete('background');
  try { if (sessionStorage.getItem(dooriSelectionKey)) current = 'location'; } catch {}
  history.replaceState({...history.state,dooriPage:current},'',url.href);
  if (/Android/i.test(navigator.userAgent)) location.assign(dooriAgitTestingUrl);
}
