/* Location data stays in memory and belongs to one signed-in, selected space. */
let dooriLocationPageContext = null;
let dooriLocationMapController = null;
let dooriLocationMapLoading = null;
let dooriLocationMode = 'live';
let dooriLocationHistory = null;
let dooriLocationHistoryWork = null;
let dooriLocationHistoryReadAt = 0;
let dooriLocationHistoryError = '';
let dooriLocationViewEpoch = 0;
let dooriLocationExpiryTimer = null;
let dooriLocationClearPending = false;

function dooriLocationDay(time = Date.now()) {
  return new Date(time + 9 * 3600000).toISOString().slice(0,10);
}
function dooriLocationTime(seconds) {
  return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(seconds * 1000));
}
function dooriLocationOpen() {
  return current === 'location' && !!remote.user && !!remote.pair && !remote.pair.archived_at;
}
function dooriLocationShared(history = false) {
  const data = remote.snap?.location;
  if (document.hidden || !dooriLocationOpen() || !data?.mine || !data.theirs ||
      !Number.isFinite(data.shared_until) || data.shared_until <= Date.now()/1000) return false;
  return !history || data.history_mine === true && data.history_theirs === true && data.day === dooriLocationDay();
}
function dooriLocationPointValid(point, today = false) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng) ||
      Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180 ||
      !Number.isFinite(point.updated) || point.updated > Date.now()/1000 + 5 ||
      !Number.isFinite(point.accuracy) || point.accuracy < 0) return false;
  return today ? dooriLocationDay(point.updated * 1000) === dooriLocationDay() : point.updated >= Date.now()/1000 - 900;
}
visiblePoints = function() {
  if (!dooriLocationShared()) return [];
  const ids = new Set([remote.user.id,remote.pair.partner.id]);
  return (Array.isArray(remote.snap.location.points) ? remote.snap.location.points : [])
    .filter(point => ids.has(point.user_id) && dooriLocationPointValid(point));
};
function dooriClearLocationView() {
  dooriLocationViewEpoch++;
  dooriLocationHistory = null;
  dooriLocationHistoryWork = null;
  dooriLocationHistoryReadAt = 0;
  dooriLocationHistoryError = '';
  dooriLocationClearPending = false;
  clearTimeout(dooriLocationExpiryTimer);
  dooriLocationExpiryTimer = null;
  dooriLocationMapController?.update({people:[],mode:dooriLocationMode});
}
function dooriDisposeLocationPage() {
  dooriClearLocationView();
  dooriLocationMapController?.destroy();
  dooriLocationMapController = null;
  dooriLocationMapLoading = null;
  dooriLocationPageContext = null;
}
function dooriLocationPeople() {
  if (!dooriLocationOpen()) return [];
  const points = visiblePoints();
  const history = dooriLocationShared(true) && dooriLocationHistory?.day === dooriLocationDay() &&
    dooriLocationHistory.shared_until > Date.now()/1000 ? dooriLocationHistory.trails : [];
  return [{id:remote.user.id,name:remote.user.name || state.profile.me,color:'#b64969'},
    {id:remote.pair.partner.id,name:remote.pair.partner.name || state.profile.partner,color:'#397aab'}].map(person => ({
      ...person,current:points.find(point => point.user_id === person.id) || null,
      trail:dooriLocationMode === 'today' ? history.find(trail => trail.user_id === person.id)?.points || [] : []
    }));
}
function dooriLocationAcceptHistory(data) {
  if (!data || data.pair_id !== remote.pair?.id || data.day !== dooriLocationDay()) return null;
  if (!data.shared) return {...data,trails:[]};
  if (!Number.isFinite(data.shared_until) || data.shared_until <= Date.now()/1000 || !Array.isArray(data.trails)) return null;
  const ids = new Set([remote.user.id,remote.pair.partner.id]);
  if (data.trails.length > 2 || new Set(data.trails.map(trail => trail.user_id)).size !== data.trails.length ||
      data.trails.some(trail => !ids.has(trail.user_id) || !Array.isArray(trail.points))) return null;
  return {...data,trails:data.trails.map(trail => ({user_id:trail.user_id,
    points:trail.points.slice(0,2880).filter(point => dooriLocationPointValid(point,true)).map(point => ({
      lat:point.lat,lng:point.lng,accuracy:point.accuracy,updated:point.updated,segment:point.segment
    }))}))};
}
async function dooriRefreshLocationHistory(force = false) {
  if (!dooriLocationShared(true) || dooriLocationMode !== 'today' || dooriLocationHistoryWork || dooriLocationClearPending) return;
  if (!force && Date.now()-dooriLocationHistoryReadAt < 20000) return;
  const context = dooriContext(), epoch = dooriLocationViewEpoch, operation = {};
  dooriLocationHistoryWork = operation;
  dooriLocationHistoryReadAt = Date.now();
  dooriLocationHistoryError = '';
  try {
    const data = await dooriRPC('today',{pair_id:context.pairId},context,dooriLocationRoute);
    if (epoch !== dooriLocationViewEpoch || !dooriSameContext(context) || !dooriLocationShared(true)) return;
    dooriLocationHistory = dooriLocationAcceptHistory(data);
    if (!dooriLocationHistory) dooriLocationHistoryError = '오늘 동선을 다시 확인해 주세요.';
  } catch(error) {
    if (epoch !== dooriLocationViewEpoch || !dooriSameContext(context)) return;
    dooriLocationHistoryError = error.message;
    if ([401,403].includes(error.status)) dooriLocationHistory = null;
  } finally {
    if (dooriLocationHistoryWork === operation) {
      dooriLocationHistoryWork = null;
      if (dooriLocationOpen() && dooriSameContext(context)) dooriUpdateLocationPage();
    }
  }
}
async function dooriClearTodayLocation() {
  if (!dooriLocationOpen() || dooriLocationClearPending || !confirm('이 공간에서 내 오늘 동선을 지울까요? 상대의 동선은 그대로이며, 공유 중이면 다음 측정부터 새로 기록해요.')) return;
  const context = dooriContext();
  dooriClearLocationView();
  const epoch = dooriLocationViewEpoch;
  dooriLocationClearPending = true;
  dooriUpdateLocationPage();
  try {
    const data = await dooriRPC('clear',{pair_id:context.pairId},context,dooriLocationRoute);
    if (epoch !== dooriLocationViewEpoch || !dooriSameContext(context)) return;
    dooriLocationHistory = dooriLocationAcceptHistory(data);
    dooriLocationHistoryReadAt = Date.now();
    toast('내 오늘 동선을 지웠어요.');
  } catch(error) {
    if (epoch === dooriLocationViewEpoch && dooriSameContext(context)) {
      dooriLocationHistoryError = error.message;
      toast('동선을 지우지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
    }
  } finally {
    if (epoch === dooriLocationViewEpoch && dooriSameContext(context)) {
      dooriLocationClearPending = false;
      dooriUpdateLocationPage();
    }
  }
}
function dooriLocationDistance(points) {
  if (points.length !== 2) return '';
  const [a,b] = points, rad = value => value * Math.PI / 180;
  const h = Math.sin(rad(b.lat-a.lat)/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lng-a.lng)/2)**2;
  const distance = 6371000 * 2 * Math.asin(Math.min(1,Math.sqrt(h)));
  return '마지막 측정 위치 사이 ' + (distance < 1000 ? Math.round(distance)+'m' : (distance/1000).toFixed(1)+'km') + ' · 직선 기준';
}
function dooriUpdateLocationPage() {
  const root = $('#dooriLocationPage');
  if (!root || !dooriLocationOpen() || !dooriSameContext(dooriLocationPageContext)) return;
  const data = remote.snap?.location || {}, people = dooriLocationPeople();
  if (!dooriLocationShared(true)) dooriLocationHistory = null;
  const set = (selector,text) => { const element = root.querySelector(selector); if (element) element.textContent = text; };
  const status = document.hidden ? (data.background_mine ? '앱에서 백그라운드 위치 공유 중' : '화면을 벗어나 위치 공유를 멈췄어요.') :
    dooriStartingLocation ? '위치 공유를 켜고 있어요…' :
    data.background_mine ? '앱에서 백그라운드 공유 중 · 10분 간격' :
    data.mine && data.theirs && dooriLocationShared() ? '서로 위치 공유 중 · 10분마다 갱신' :
    data.mine ? '내 공유 켜짐 · 상대의 공유를 기다리고 있어요.' :
    data.theirs ? '상대가 공유를 켰어요. 내 위치 공유도 켜면 서로 볼 수 있어요.' : '위치 공유 꺼짐';
  const appAvailable = typeof dooriCanOpenLocationApp === 'function' && dooriCanOpenLocationApp();
  set('#dooriLocationStatus',status);
  root.querySelector('#dooriLocationShare').hidden = !!(data.mine || dooriStartingLocation);
  root.querySelector('#dooriLocationShare').disabled = !!dooriStartingLocation;
  root.querySelector('#dooriLocationStop').hidden = !(data.mine || dooriStartingLocation);
  root.querySelector('#dooriLocationBackgroundStart').hidden = !appAvailable || data.background_mine || !data.mine;
  const installed = window.OjjudaOutingPosition?.nativeApp?.();
  root.querySelector('#dooriLocationInstall').hidden = installed || !/Android/i.test(navigator.userAgent);
  root.querySelector('#dooriLocationWebShare').hidden = installed || !appAvailable || !!data.mine;
  root.querySelector('#dooriLocationClear').disabled = dooriLocationClearPending;
  root.querySelector('#dooriLocationClear').textContent = dooriLocationClearPending ? '지우는 중…' : '내 오늘 동선 지우기';
  root.querySelectorAll('[data-location-mode]').forEach(button => {
    const active = button.dataset.locationMode === dooriLocationMode;
    button.classList.toggle('on',active);button.setAttribute('aria-selected',String(active));
  });
  for (const [index,person] of people.entries()) {
    set('[data-location-name="'+index+'"]',person.name);
    const button = root.querySelector('[data-location-person="'+index+'"]');
    button.disabled = !person.current && !person.trail.length;
    button.setAttribute('aria-label',person.name+' 위치로 지도 이동');
    set('[data-location-update="'+index+'"]',person.current ?
      '마지막 갱신 '+dooriLocationTime(person.current.updated)+' · 정확도 약 '+Math.round(person.current.accuracy)+'m' :
      dooriLocationShared() ? (index === 1 ? '상대 기기에서 새 위치를 보내면 표시돼요.' : '내 위치를 확인하고 있어요. 휴대폰의 정확한 위치 권한을 확인해 주세요.') :
      '두 사람 모두 공유를 켜면 보여요.');
    const trail = person.trail;
    set('[data-location-trail="'+index+'"]',dooriLocationMode !== 'today' ? '' :
      trail.length ? '오늘 '+trail.length+'개 지점 · '+dooriLocationTime(trail[0].updated)+'–'+dooriLocationTime(trail[trail.length-1].updated) : '오늘 기록된 지점 없음');
  }
  const points = people.map(person => person.current).filter(Boolean);
  set('#dooriLocationDistance',dooriLocationDistance(points));
  const todayStatus = !data.mine ? '두 사람 모두 위치·동선 공유를 켜면 오늘 동선을 볼 수 있어요.' :
    !data.history_mine || data.day !== dooriLocationDay() ? '공유를 껐다 다시 켜면 오늘 동선 기록도 시작해요.' :
    !data.theirs || !data.history_theirs ? '상대도 오늘 동선 공유를 켜면 함께 볼 수 있어요.' :
    !dooriLocationShared(true) ? '공유가 만료됐어요. 두 사람의 위치 공유 상태를 확인해 주세요.' :
    dooriLocationHistoryError || (dooriLocationHistoryWork ? '오늘 동선을 확인하고 있어요…' :
      people.some(person => person.trail.length) ? '10분마다 측정한 지점을 이은 선이에요. 지점 사이의 실제 이동 경로와는 다를 수 있어요.' : '새 위치가 기록되면 오늘 동선이 여기에 나타나요.');
  set('#dooriLocationTodayStatus',todayStatus);
  root.querySelector('#dooriLocationTodayStatus').hidden = dooriLocationMode !== 'today';
  set('#dooriLocationNext',data.background_mine ? '한국 시간 자정에 끝나요. 앱 알림에서도 끌 수 있어요.' :
    dooriLease && dooriNextLocationAt ? '다음 위치 확인 '+dooriLocationTime(dooriNextLocationAt/1000) : '공유 중에는 약 10분마다 위치를 확인해요.');
  const partner = remote.pair.partner.name || '상대방';
  set('#dooriLocationBackground',data.background_mine ? '화면을 꺼도 오늘 자정까지 공유해요.' :
    data.mine ? '이 화면을 벗어나면 내 위치 공유가 멈춰요.' :
    appAvailable ? partner+'님과 위치·오늘 동선을 공유해요. 앱에서 시작하면 화면을 꺼도 자정까지 이어져요.' :
    partner+'님과 이 화면을 보는 동안만 위치·오늘 동선을 공유해요.');
  dooriLocationMapController?.update({people,mode:dooriLocationMode});
  clearTimeout(dooriLocationExpiryTimer);
  const expiration = Math.min(Number(data.shared_until) || Infinity,Date.parse(dooriLocationDay()+'T15:00:00Z')/1000);
  if (dooriLocationShared() && Number.isFinite(expiration)) {
    dooriLocationExpiryTimer = setTimeout(() => dooriUpdateLocationPage(),Math.max(1,expiration*1000-Date.now()+10));
  }
}
function dooriRenderLocationPage() {
  if (!dooriLocationOpen()) return;
  if (!dooriSameContext(dooriLocationPageContext)) {
    dooriDisposeLocationPage();
    dooriLocationPageContext = dooriContext();
    dooriLocationMode = 'live';
  }
  if (!$('#dooriLocationPage')) {
    page.innerHTML = '<section class="doori-location-page" id="dooriLocationPage">'+
      '<div class="doori-location-heading"><div><p class="doori-location-eyebrow">둘이 함께 보는 지도</p><h2>위치와 오늘 동선</h2></div><span class="doori-location-cadence">10분 간격</span></div>'+
      '<div class="doori-location-controls"><p id="dooriLocationStatus" class="doori-location-status" role="status"></p>'+
      '<button class="pink" type="button" id="dooriLocationShare">위치 공유</button><button class="secondary" type="button" id="dooriLocationStop" hidden>공유 끄기</button>'+
      '<p id="dooriLocationBackground" class="small"></p></div>'+
      '<div class="tabs doori-location-tabs" role="tablist" aria-label="지도 보기 방식"><button class="tab on" type="button" role="tab" aria-selected="true" aria-controls="dooriLocationMap" data-location-mode="live">최근 위치</button><button class="tab" type="button" role="tab" aria-selected="false" aria-controls="dooriLocationMap" data-location-mode="today">오늘 동선</button></div>'+
      '<div id="dooriLocationMap" role="region" aria-label="두 사람의 위치와 오늘 동선 지도" tabindex="0"></div>'+
      '<div class="doori-location-map-tools"><button class="secondary" type="button" id="dooriLocationFit">둘 다 보기</button><button class="secondary" type="button" id="dooriLocationRefresh">지도 새로고침</button></div>'+
      '<p id="dooriLocationTodayStatus" class="doori-location-note" hidden></p>'+
      '<div class="doori-location-people">'+[0,1].map(index=>'<button class="doori-location-person" type="button" data-location-person="'+index+'"><span class="doori-location-dot '+(index?'partner':'')+'" aria-hidden="true"></span><span><strong data-location-name="'+index+'"></strong><small data-location-update="'+index+'"></small><small data-location-trail="'+index+'"></small></span></button>').join('')+'</div>'+
      '<p id="dooriLocationDistance" class="doori-location-distance"></p>'+
      '<details class="paper doori-location-sharing"><summary>공유 설정</summary><p id="dooriLocationNext" class="small"></p>'+
      '<div class="doori-location-actions"><button class="secondary" type="button" id="dooriLocationWebShare" hidden>이 화면에서만 공유</button><button class="secondary" type="button" id="dooriLocationBackgroundStart" hidden>앱에서 화면을 꺼도 공유</button><button class="secondary" type="button" id="dooriLocationClear">내 오늘 동선 지우기</button></div>'+
      '<div id="dooriLocationInstall" hidden>'+(typeof dooriLocationInstallLinks === 'function' ? dooriLocationInstallLinks() : '')+'</div>'+
      '<p class="privacy">두 사람 모두 켜야 서로 볼 수 있어요. 오늘 동선은 한국 시간 자정에 지워져요.</p></details></section>';
    $('#dooriLocationShare').onclick = () => {
      if (typeof dooriCanOpenLocationApp === 'function' && dooriCanOpenLocationApp()) void dooriStartBackgroundLocation();
      else if (window.OjjudaOutingPosition?.nativeApp?.()) toast('위치 공유를 준비하지 못했어요. 다시 시도해 주세요.');
      else void startShare();
    };
    $('#dooriLocationWebShare').onclick = () => void startShare();
    $('#dooriLocationStop').onclick = () => void stopShare();
    $('#dooriLocationBackgroundStart').onclick = () => typeof dooriStartBackgroundLocation === 'function' && dooriStartBackgroundLocation();
    $('#dooriLocationClear').onclick = () => void dooriClearTodayLocation();
    $('#dooriLocationFit').onclick = () => dooriLocationMapController?.fit();
    $('#dooriLocationRefresh').onclick = async () => {
      const context = dooriContext();
      await poll();
      if (dooriSameContext(context)) {await dooriRefreshLocationHistory(true);dooriUpdateLocationPage();}
    };
    page.querySelectorAll('[data-location-mode]').forEach(button => {
      button.onclick = () => {
        dooriLocationMode = button.dataset.locationMode;
        dooriUpdateLocationPage();
        if (dooriLocationMode === 'today') void dooriRefreshLocationHistory();
      };
    });
    page.querySelectorAll('[data-location-person]').forEach(button => {
      button.onclick = () => { const person = dooriLocationPeople()[Number(button.dataset.locationPerson)];if (person) dooriLocationMapController?.focus(person.id); };
    });
  }
  dooriUpdateLocationPage();
  const element = $('#dooriLocationMap');
  if (!dooriLocationMapController && !dooriLocationMapLoading && window.dooriLocationMap) {
    const operation = {}, context = dooriContext();
    dooriLocationMapLoading = operation;
    void window.dooriLocationMap.mount(element,{people:dooriLocationPeople(),mode:dooriLocationMode}).then(controller => {
      if (dooriLocationMapLoading !== operation || !element.isConnected || !dooriSameContext(context) || !dooriLocationOpen()) {controller?.destroy();return;}
      dooriLocationMapController = controller;
      dooriUpdateLocationPage();
    }).catch(() => {}).finally(() => {if (dooriLocationMapLoading === operation) dooriLocationMapLoading = null;});
  }
  if (dooriLocationMode === 'today') void dooriRefreshLocationHistory();
}
const dooriLocationPreviousRender = render;
render = function(...args) {
  if (dooriLocationOpen() && $('#dooriLocationPage') && dooriSameContext(dooriLocationPageContext)) return dooriRenderLocationPage();
  dooriDisposeLocationPage();
  return dooriLocationPreviousRender(...args);
};
const dooriLocationPreviousPage = renderLocation;
renderLocation = function() { return remote.pair && !remote.pair.archived_at ? dooriRenderLocationPage() : dooriLocationPreviousPage(); };
locView = function() { if (dooriLocationOpen()) dooriRenderLocationPage(); };
names.location = '위치·동선';
actions.locationHelp = function() {
  openSheet('위치 공유 안내','<p>두 사람 모두 ‘위치 공유’를 켜면 서로의 최근 위치와 오늘 동선이 보여요.</p><p>안드로이드 앱에서 시작하면 화면을 꺼도 한국 시간 자정까지 공유해요. 웹에서는 이 화면을 보는 동안만 공유해요.</p>');
};
window.addEventListener('pagehide',dooriClearLocationView);
