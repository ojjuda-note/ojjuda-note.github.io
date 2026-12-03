/* A short-lived, write-only handoff. Account access/refresh tokens never leave the web app. */
const dooriBackgroundLocationRoute = '/rest/v1/rpc/doori_location_background';
let dooriBackgroundHandoff = null;
let dooriBackgroundExpiry = null;
let dooriBackgroundWork = null;

function dooriResetBackgroundHandoff() {
  dooriBackgroundHandoff = null;
  dooriBackgroundWork = null;
  clearTimeout(dooriBackgroundExpiry);
  dooriBackgroundExpiry = null;
  const link = $('#dooriBackgroundOpen');
  if (link) {
    link.removeAttribute('href');link.textContent = '연결 시간이 끝났어요.';
    if (!$('#dooriBackgroundRetry')) {
      const retry = document.createElement('button');
      retry.id = 'dooriBackgroundRetry';retry.type = 'button';retry.className = 'secondary';retry.textContent = '앱 연결 다시 준비';
      retry.onclick = dooriStartBackgroundLocation;link.after(retry);
    }
  }
}
function dooriStartBackgroundLocation() {
  if (!remote.pair || remote.pair.archived_at || !dooriGetSession()) return;
  dooriResetBackgroundHandoff();
  const context = dooriContext();
  openSheet('앱에서 백그라운드 공유',
    '<div id="dooriBackgroundSetup"><p><b>'+esc(remote.pair.partner.name)+'님과의 공간</b>에 내 위치와 오늘 동선을 공유해요.</p>'+
    '<p>이 기능을 지원하는 <b>아지트 안드로이드 앱 업데이트</b>가 필요해요. 앱에서 계정과 상대를 확인하고 공유 시작을 누르면, 화면을 꺼도 10분 간격으로 위치를 확인해요.</p>'+
    '<p class="privacy">휴대폰에 공유 중 알림이 표시돼요. 알림에서 언제든 끌 수 있고, 한국 시간 자정에 공유가 끝나요. 절전 상태에서는 갱신이 늦어질 수 있어요.</p>'+
    '<button class="pink" type="button" id="dooriBackgroundPrepare">동의하고 앱 연결 준비</button><p id="dooriBackgroundMessage" role="status"></p></div>');
  $('#dooriBackgroundPrepare').onclick = async () => {
    if (!dooriSameContext(context) || dooriBackgroundWork || !$('#dooriBackgroundSetup')) return;
    if (!/Android/i.test(navigator.userAgent)) {
      $('#dooriBackgroundMessage').textContent = '아지트 앱이 설치된 안드로이드 휴대폰에서 이 공간을 열어 주세요.';
      return;
    }
    const operation = {}, button = $('#dooriBackgroundPrepare');
    dooriBackgroundWork = operation;button.disabled = true;
    $('#dooriBackgroundMessage').textContent = '앱 연결을 준비하고 있어요…';
    try {
      const result = await dooriRPC('issue',{pair_id:context.pairId},context,dooriBackgroundLocationRoute);
      if (dooriBackgroundWork !== operation || !dooriSameContext(context) || !$('#dooriBackgroundSetup') || document.hidden) return;
      if (!/^[a-f0-9]{64}$/.test(result?.handoff_code || '') || !Number.isFinite(result.expires_at) ||
          result.expires_at <= Date.now()/1000 || result.expires_at > Date.now()/1000+180) throw new Error('앱 연결을 다시 준비해 주세요.');
      dooriBackgroundHandoff = {context,expires:result.expires_at};
      const fallback = encodeURIComponent('https://ojjuda.kr/doori/?background=update');
      const target = 'intent://doori-location/share?code='+result.handoff_code+'#Intent;scheme=ojjuda;package=kr.ojjuda.agit;S.browser_fallback_url='+fallback+';end';
      const link = document.createElement('a');
      link.id = 'dooriBackgroundOpen';link.className = 'pink doori-background-open';link.textContent = '아지트 앱 열고 공유 시작';link.href = target;
      link.onclick = event => {
        if (!dooriBackgroundHandoff || !dooriSameContext(context) || dooriBackgroundHandoff.expires <= Date.now()/1000) {
          event.preventDefault();dooriResetBackgroundHandoff();return;
        }
        // Revoke only this tab's old lease. A later native claim creates a new one.
        const oldPair = remote.pair?.id, oldLease = dooriLease;
        dooriEndWatch();
        if (oldLease) void dooriOff(oldPair,oldLease,true).catch(()=>{});
        if (remote.snap?.location && oldLease) remote.snap.location = {...remote.snap.location,mine:false,history_mine:false,shared_until:null,points:[]};
      };
      button.replaceWith(link);
      $('#dooriBackgroundMessage').textContent = '90초 안에 앱을 열어 주세요. 앱의 시작 버튼을 눌러야 위치를 수집해요.';
      dooriBackgroundExpiry = setTimeout(dooriResetBackgroundHandoff,Math.max(1,result.expires_at*1000-Date.now()));
    } catch(error) {
      if (dooriBackgroundWork === operation && dooriSameContext(context) && $('#dooriBackgroundMessage')) {
        $('#dooriBackgroundMessage').textContent = error.message;button.disabled = false;
      }
    } finally {if (dooriBackgroundWork === operation) dooriBackgroundWork = null;}
  };
}
document.addEventListener('visibilitychange',() => {if (document.hidden) dooriResetBackgroundHandoff();});
window.addEventListener('pagehide',dooriResetBackgroundHandoff);
window.addEventListener('storage',event => {if (event.key === dooriSessionKey || event.key === null) dooriResetBackgroundHandoff();});
const dooriBackgroundCloseSheet = close;
close = function(...args) {dooriResetBackgroundHandoff();return dooriBackgroundCloseSheet(...args);};
if (new URL(location.href).searchParams.get('background') === 'update') {
  const url = new URL(location.href);url.searchParams.delete('background');history.replaceState(history.state,'',url.href);
  setTimeout(() => toast('백그라운드 공유를 지원하는 아지트 안드로이드 앱 업데이트가 필요해요.'),500);
}
