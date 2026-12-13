(function () {
  'use strict';
  const M = window.OjjudaDateGuide;
  const Geo = window.OjjudaDateLocation;
  if (!M) return;
  const $ = id => document.getElementById(id);
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const paths = {
    all:'M12 3v18M3 12h18M5.6 5.6l12.8 12.8M5.6 18.4 18.4 5.6',
    cafe:'M4 8h12v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm12 1h2a3 3 0 0 1 0 6h-2M7 3v2m5-2v2M3 22h15',
    walk:'m12 2-7 9h4l-5 7h16l-5-7h4L12 2Zm0 16v4',
    drive:'m5 10 2-6h10l2 6M3 11h18v8H3v-8Zm2 8v3m14-3v3M6 14h2m8 0h2M1 9h3m16 0h3',
    unique:'m12 2 2.8 6.2L22 9l-5.2 5 1.4 7-6.2-3.4L5.8 21l1.4-7L2 9l7.2-.8L12 2Z',
    bookmark:'M6 3h12v18l-6-4-6 4V3Z',
    heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
    close:'m6 6 12 12M6 18 18 6',
    share:'M8 8H4v13h16V8h-4M12 15V2m-4 4 4-4 4 4',
    pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    photo:'M3 5h18v15H3V5Zm0 11 5-5 5 5 3-3 5 5M15 9h.01'
  };
  const icon = type => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (paths[type] || paths.all) + '"></path></svg>';
  const mapPoint = place => M.point(place.category === 'drive' ? place.route[0] : place);
  const STORAGE_KEY = 'ojjuda.dateGuide.saved.v1';
  const PAGE_SIZE = 25;
  let saved = new Set();
  try { const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); if (Array.isArray(value)) saved = new Set(value.filter(id => typeof id === 'string' && id.length <= 120).slice(0,500)); } catch (_) {}
  const params = new URLSearchParams(location.search);
  const embedded = params.get('embedded') === '1' && window.self !== window.top;
  document.documentElement.dataset.embedded = String(embedded);
  if (embedded) document.querySelector('.brand').href = '/date/?embedded=1';
  function filtersFrom(query) {
    return {
      category:Object.hasOwn(M.CATEGORIES,query.get('category')) ? query.get('category') : 'all',
      region:M.REGIONS.includes(query.get('region')) ? query.get('region') : 'all',
      environment:['indoor','outdoor'].includes(query.get('environment')) ? query.get('environment') : 'all',
      query:(query.get('q') || '').slice(0,200), savedOnly:query.get('saved') === '1', photosOnly:query.get('photos') === '1',
      view:query.get('view') === 'list' ? 'list' : 'map', preferredSort:['balanced','distance','name','recent','registered'].includes(query.get('sort')) ? query.get('sort') : 'distance'
    };
  }
  const initialFilters = filtersFrom(params);
  const state = {
    ...initialFilters, sort:initialFilters.preferredSort,
    places:[], visible:[], page:1, selected:'', loaded:false, position:null, nearbyOnly:false
  };
  let detailGeneration = 0, toastTimer, searchTimer, mainMap, placePins, mainLocationMarker, detailMap, leafletPromise, mainMapPromise, lastMapIds = '';
  let background;
  const mapControls = window.OjjudaOutingMap.controls({
    canvas:$('places-map'), getMap:()=>mainMap, locate:()=>locateUser({intent:'map'}), retry:()=>background ? background.show(true) : showMainMap()
  });
  let photoIndex = 0, detailOpener = null;
  const failedPhotos = new Set();
  let lastFilterKey = '';
  let locationController, locationRequest = 0, locationExpiryTimer, locationPermission, permissionWatch;
  let pendingSpot = params.get('spot'), returningToList = false, nextDetail = null;
  $('region').insertAdjacentHTML('beforeend',M.REGIONS.map(region => '<option value="' + region + '">' + region + '</option>').join(''));
  function syncControls() {
    $('query').value = state.query; $('region').value = state.region; $('environment').value = state.environment; $('sort').value = state.sort === 'distance' && !state.position ? 'pending' : state.sort;
    syncLocationControls();
  }
  function syncLocationControls() {
    const active = state.nearbyOnly && !!Geo?.isRecent(state.position);
    $('nearby-search').setAttribute('aria-pressed',String(active));
    $('nearby-search').setAttribute('aria-busy',String(!!locationController));
    $('nearby-label').textContent = locationController && locationIntent === 'nearby' ? '확인 중' : active ? '거리순' : '내 주변';
  }
  function setLocationFeedback(message, retry = false) {
    $('location-feedback').querySelector('[data-phone-location]')?.remove();
    $('location-feedback').hidden = !message;
    $('location-feedback-text').textContent = message;
    $('location-retry').hidden = !retry;
    $('location-region').hidden = !retry;
  }
  function forgetPosition() {
    clearTimeout(locationExpiryTimer);
    state.position = null; state.nearbyOnly = false;
    if (state.sort === 'distance') state.sort = 'balanced';
    if (mainMap && mainLocationMarker) mainMap.removeLayer(mainLocationMarker);
    mainLocationMarker = null;
    lastMapIds = '';
  }
  function clearPosition(message) {
    forgetPosition(); syncControls(); render();
    setLocationFeedback(message,!!message);
  }
  function cancelLocation(announce = false) {
    locationRequest++;
    locationController?.abort(); locationController = null;
    syncLocationControls();
    if (announce) {
      if (!Geo?.isRecent(state.position)) { forgetPosition(); syncControls(); render(); }
      setLocationFeedback('위치 확인을 취소했어요. 다시 찾거나 지역을 선택해 주세요.',true);
    }
  }
  let locationIntent = 'passive', retryIntent = 'nearby';
  function cancelResultNavigation() {
    if (locationController && locationIntent !== 'passive') cancelLocation();
  }
  function selectResults(changes) {
    cancelResultNavigation();
    Object.assign(state,changes,{nearbyOnly:false});
    render();
  }
  function watchLocationPermission() {
    if (window.OjjudaOutingPosition?.nativeApp?.()) return;
    if (permissionWatch || !navigator.permissions?.query) return;
    permissionWatch = Promise.resolve().then(() => navigator.permissions.query({name:'geolocation'})).then(permission => {
      locationPermission = permission;
      permission.addEventListener?.('change',() => {
        if (permission.state === 'granted') return;
        const show = locationIntent !== 'passive' && !!locationController;
        cancelLocation();clearPosition(show ? '위치 권한이 꺼져 있어요.' : '');
      });
    }).catch(() => {});
  }
  async function locateUser({intent = 'sort',force = false} = {}) {
    const interactive = intent !== 'passive';
    if(interactive && window.OjjudaOutingPosition?.hasContext())force=true;
    if (locationController) {
      if (!interactive) return;
      if (intent === locationIntent) { cancelLocation(true); return; }
      cancelLocation();
    }
    if (!Geo) { forgetPosition(); syncControls(); render(); setLocationFeedback('위치 기능을 불러오지 못했어요. 새로고침하거나 지역을 선택해 주세요.',true); return; }
    const controller = new AbortController(), token = ++locationRequest;
    locationController = controller; locationIntent = intent;
    if (interactive) retryIntent = intent;
    syncLocationControls();
    setLocationFeedback(interactive ? '내 위치를 확인하고 있어요.' : '');
    watchLocationPermission();
    try {
      const position = !force && Geo.isRecent(state.position) && locationPermission?.state === 'granted' ? state.position :
        await Geo.readPosition({signal:controller.signal,force,interactive,onProgress:message=>{
          if(token===locationRequest && !controller.signal.aborted)setLocationFeedback(message);
        }});
      if (token !== locationRequest || controller.signal.aborted) return;
      if (!Geo.isRecent(position)) throw Object.assign(new Error('invalid position'),{code:'invalid'});
      state.position = position;
      if (intent !== 'map') { state.sort = 'distance'; state.preferredSort = 'distance'; }
      if (intent === 'nearby') { state.page = 1; state.nearbyOnly = true; }
      if (intent === 'sort') state.nearbyOnly = false;
      clearTimeout(locationExpiryTimer);
      locationExpiryTimer = setTimeout(() => clearPosition('위치를 확인한 지 시간이 지났어요. 다시 찾기를 눌러 주세요.'),Math.max(1,Geo.MAX_AGE_MS - (Date.now() - position.checkedAt) + 10));
      syncControls(); render();
      if (intent === 'map' && state.view === 'map') {
        await showMainMap();
        if (token===locationRequest && state.view==='map' && state.position===position)
          mainMap?.setView([position.lat,position.lng],14,{animate:false});
      }
      if (token !== locationRequest) return;
      setLocationFeedback(position.accuracy > 1000 ? '대략적인 위치 기준이에요.' : '');
    } catch (error) {
      if (token !== locationRequest || controller.signal.aborted || error?.code === 'cancelled') return;
      if (['denied','disabled','account'].includes(error?.code) || !Geo.isRecent(state.position)) forgetPosition();
      syncControls(); render();
      const messages = {
        denied:'위치 권한이 꺼져 있어요. 휴대폰의 앱 또는 브라우저 위치 권한을 허용하거나 지역을 선택해 주세요.',
        timeout:'위치 확인이 오래 걸리고 있어요. 휴대폰 위치 설정을 확인한 뒤 다시 찾아 주세요.',
        invalid:'최근 위치를 확인하지 못했어요. 다시 찾거나 지역을 선택해 주세요.',
        unavailable:'현재 위치를 사용할 수 없어요. 휴대폰 위치 설정을 확인하거나 지역을 선택해 주세요.'
      };
      setLocationFeedback(interactive ? window.OjjudaOutingPosition?.message(error) || messages[error?.code] || messages.unavailable : '',interactive);
      if(interactive)window.OjjudaOutingPosition?.settingsLink?.($('location-feedback'),error,()=>locateUser({intent,force:true}));
    } finally {
      if (token === locationRequest) { locationController = null; syncLocationControls(); }
    }
  }
  function updateUrl(method = 'replaceState') {
    if (returningToList) return;
    const query = new URLSearchParams();
    if (params.get('from') === 'together' || params.get('source') === 'doori') query.set('from','together');
    if (embedded) query.set('embedded','1');
    if (state.category !== 'all') query.set('category',state.category);
    if (state.region !== 'all') query.set('region',state.region);
    if (state.environment !== 'all') query.set('environment',state.environment);
    if (state.query) query.set('q',state.query);
    if (state.savedOnly) query.set('saved','1');
    if (state.photosOnly) query.set('photos','1');
    if (state.view === 'list') query.set('view','list');
    // Keep an explicit ordering choice, never a visitor's coordinate.
    if (state.preferredSort !== 'distance') query.set('sort',state.preferredSort);
    const spot = state.selected || pendingSpot;
    if (spot) query.set('spot',spot);
    const route = {...history.state};
    if (state.selected) route.dateGuideDetail = state.selected;
    else if (!pendingSpot) delete route.dateGuideDetail;
    history[method](route,'',location.pathname + (query.size ? '?' + query.toString() : '') + location.hash);
  }
  function toast(message) {
    const host = $('detail').open ? $('detail') : document.body;
    if ($('toast').parentElement !== host) host.append($('toast'));
    $('toast').textContent = message; $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; },3300);
  }
  function savePlace(id) {
    if (!state.places.some(place => place.id === id)) return;
    const focused = document.activeElement, inDialog = $('detail').contains(focused);
    const next = new Set(saved); if (next.has(id)) next.delete(id); else next.add(id);
    let persisted = true;
    try { localStorage.setItem(STORAGE_KEY,JSON.stringify([...next])); } catch (_) { persisted = false; }
    saved = next;
    render();
    document.querySelectorAll('[data-save]').forEach(button => {
      const place = state.places.find(p => p.id === button.dataset.save);
      if (place) { button.setAttribute('aria-pressed',String(saved.has(place.id))); button.setAttribute('aria-label',place.name + (saved.has(place.id) ? ' 저장 해제' : ' 저장')); }
    });
    const detailSave = $('detail-save-label'); if (detailSave) detailSave.textContent = saved.has(state.selected) ? '저장했어요' : '저장하기';
    if (!inDialog && focused && focused.dataset.save === id) [...document.querySelectorAll('.cards [data-save]')].find(button => button.dataset.save === id)?.focus({preventScroll:true});
    toast(persisted ? saved.has(id) ? '이 브라우저에 저장했어요.' : '저장을 해제했어요.' : '기기 저장이 막혀 있어 이번 화면에서만 반영돼요.');
  }
  function photoCredit(photo, compact = false) {
    const title = photo.title ? (compact ? '<details class="photo-original-title"><summary>원제목</summary>' + escape(photo.title) + '</details>' : '<span class="photo-original-title">' + escape(photo.title) + '</span>') : '';
    return '<a href="' + escape(photo.sourceUrl) + '" target="_blank" rel="noopener noreferrer">사진: ' + escape(photo.credit) + '</a> · <a href="' + escape(photo.licenseUrl) + '" target="_blank" rel="noopener noreferrer">' + escape(photo.license) + '</a>' + title;
  }
  function photoImage(photo, place, role) {
    const thumbnail = photo.thumbnailUrl || photo.url;
    const preferred = role === 'card' ? thumbnail : photo.url;
    const alternate = role === 'card' ? photo.url : thumbnail;
    const src = failedPhotos.has(preferred) ? alternate : preferred;
    const retry = alternate !== src && !failedPhotos.has(alternate) ? ' data-photo-retry="' + escape(alternate) + '"' : '';
    const failed = failedPhotos.has(src);
    const fallback = role === 'card' ? '미리보기 없음' : '사진을 불러오지 못했어요.<br>아래 출처에서 볼 수 있어요.';
    return '<img data-place-photo="' + role + '"' + retry + ' src="' + escape(src) + '" alt="' + escape(photo.alt || place.name + ' 사진') + '" loading="' + (role === 'card' ? 'lazy' : 'eager') + '" decoding="async" referrerpolicy="no-referrer"' + (role === 'card' ? ' width="240" height="180"' : '') + (failed ? ' hidden' : '') + '><span class="photo-unavailable"' + (failed ? '' : ' hidden') + '>' + fallback + '</span>';
  }
  function officialPhotoSource(place) {
    if (place.photoPageUrl) return {url:place.photoPageUrl,label:'공식 사진 보기',description:'시설에서 공개한 실제 장소 사진을 볼 수 있어요.'};
    const instagram = [place.website,...place.verificationSources].find(value => {
      try { return ['instagram.com','www.instagram.com','m.instagram.com'].includes(new URL(value).hostname); } catch (_) { return false; }
    });
    return instagram ? {url:instagram,label:'인스타에서 사진 보기',description:'이 장소의 공식 인스타에서 사진을 볼 수 있어요.'} :
      {url:place.sourceUrl,label:'공식 안내 보기',description:'아직 등록된 사진이 없어요.'};
  }
  function photoSearchLink(place, className) {
    const stop = place.route[0];
    const query = [place.region,place.city,stop ? stop.name : place.name].filter(Boolean).join(' ');
    const url = 'https://search.naver.com/search.naver?where=image&query=' + encodeURIComponent(query);
    return '<a class="' + className + '" href="' + escape(url) + '" target="_blank" rel="noopener noreferrer" aria-label="' +
      escape(query) + ' 네이버 사진 검색">' + icon('photo') + '<span>사진 검색</span></a>';
  }
  function cardMedia(place) {
    const photo = place.photos[0];
    return '<figure class="card-photo"><button type="button" data-open="' + escape(place.id) + '" aria-label="' + escape(place.name) + ' 사진과 상세 보기">' + photoImage(photo,place,'card') + '</button><figcaption><details class="outing-photo-credit"><summary>사진 출처</summary>' + photoCredit(photo,true) + '</details></figcaption></figure>';
  }
  function photoGallery(place, expanded = false) {
    const source = officialPhotoSource(place);
    if (!place.photos.length) return '<div class="photo-empty-detail">' + icon('photo') + '<p>' + source.description + '</p><a class="secondary-button" href="' + escape(source.url) + '" target="_blank" rel="noopener noreferrer">' + source.label + ' ↗</a>' + photoSearchLink(place,'secondary-button') + '</div>';
    const photo = place.photos[photoIndex];
    const media = photoImage(photo,place,expanded ? 'expanded' : 'detail');
    return '<section class="photo-gallery" aria-label="' + escape(place.name) + ' 사진"><figure><div class="photo-stage">' + (expanded ? media : '<button type="button" data-photo-expand aria-label="' + escape(place.name) + ' 사진 크게 보기">' + media + '<span class="photo-expand-label">크게 보기 ↗</span></button>') + '</div><figcaption class="photo-credit">' + (photo.alt ? '<span class="photo-description">' + escape(photo.alt) + '</span>' : '') + photoCredit(photo) + '</figcaption></figure><div class="photo-controls"><button type="button" data-photo-prev aria-label="이전 사진"' + (place.photos.length === 1 ? ' hidden' : '') + '>← 이전</button><span aria-live="polite">' + (photoIndex + 1) + ' / ' + place.photos.length + '</span><button type="button" data-photo-next aria-label="다음 사진"' + (place.photos.length === 1 ? ' hidden' : '') + '>다음 →</button></div></section>';
  }
  function changePhoto(step) {
    const place = state.places.find(p => p.id === state.selected);
    if (!place?.photos.length) return;
    photoIndex = (photoIndex + step + place.photos.length) % place.photos.length;
    const host = $('photo-viewer').open ? $('photo-content') : $('detail-photos');
    const focusedAttribute = ['data-photo-next','data-photo-prev','data-photo-expand'].find(attribute => document.activeElement?.hasAttribute(attribute));
    const focus = focusedAttribute ? '[' + focusedAttribute + ']' : '';
    $('detail-photos').innerHTML = photoGallery(place);
    if ($('photo-viewer').open) $('photo-content').innerHTML = photoGallery(place,true);
    if (focus) host.querySelector(focus)?.focus({preventScroll:true});
  }
  function openPhotoViewer() {
    const place = state.places.find(p => p.id === state.selected);
    if (!place?.photos.length) return;
    $('photo-title').textContent = place.name + ' 사진';
    $('photo-content').innerHTML = photoGallery(place,true);
    if (!$('photo-viewer').open) $('photo-viewer').showModal();
    $('photo-viewer').querySelector('[data-photo-close]').focus();
  }
  function card(place) {
    const isSaved = saved.has(place.id), label = M.CATEGORIES[place.category];
    const nearby = state.sort === 'distance' && Geo?.isRecent(state.position);
    const distance = nearby ? M.distanceKm(place,state.position) : Infinity;
    const registrations = window.OjjudaRegistrations;
    const distanceLabel = state.sort === 'registered' && registrations?.time(place.id) ?
      '<span class="card-distance">등록 ' + registrations.day(registrations.time(place.id)) + '</span>' : nearby ? '<span class="card-distance" title="확인한 내 위치에서의 직선거리">' +
      (Number.isFinite(distance) ? (place.category === 'drive' ? '출발지까지 약 ' : '약 ') + M.formatDistance(distance) : '거리 미확인') + '</span>' : '';
    return '<article class="place-card outing-card category-' + place.category + '" data-card="' + escape(place.id) + '">' +
      '<div class="card-body"><button class="outing-card-main" type="button" data-open="' + escape(place.id) + '" aria-label="' + escape(place.name + ' 상세 정보') + '">' +
      '<span class="card-region outing-card-meta"><span class="card-category">' + label + '</span>' + escape([place.region,place.city].filter(Boolean).join(' · ')) + distanceLabel + '</span>' +
      '<strong class="card-title outing-card-name">' + escape(place.name) + '</strong><span class="card-summary outing-card-info">' + escape(place.summary) + '</span></button></div>' +
      (place.photos.length ? cardMedia(place) : '') + '<button type="button" class="save-button outing-card-save" data-save="' + escape(place.id) + '" aria-pressed="' + isSaved + '" aria-label="' + escape(place.name + (isSaved ? ' 저장 해제' : ' 저장')) + '">' + icon('bookmark') + '</button></article>';
  }
  function renderPage() {
    const pages = Math.max(1,Math.ceil(state.visible.length / PAGE_SIZE));
    state.page = Math.min(Math.max(1,state.page),pages);
    const start = (state.page - 1) * PAGE_SIZE;
    const pagePlaces = state.visible.slice(start,start + PAGE_SIZE);
    $('page-summary').textContent = state.visible.length ? '전체 ' + state.visible.length + '곳 중 ' + (start + 1) + '–' + (start + pagePlaces.length) + '곳 · ' + PAGE_SIZE + '곳씩 보기' : '';
    $('pagination').hidden = pages <= 1;
    $('page-status').textContent = state.page + ' / ' + pages;
    $('page-prev').disabled = state.page <= 1;
    $('page-next').disabled = state.page >= pages;
    $('results').innerHTML = pagePlaces.map(card).join('');
    $('results').setAttribute('aria-busy','false');
  }
  function render(syncUrl = true) {
    if (state.position && !Geo?.isRecent(state.position)) {
      forgetPosition(); syncControls();
      setLocationFeedback('위치를 확인한 지 시간이 지났어요. 다시 찾기를 눌러 주세요.',true);
    }
    if (!state.loaded) return;
    const focusedCategory = document.activeElement && document.activeElement.dataset.category;
    const catalog = state.nearbyOnly ? state.places.filter(mapPoint) : state.places;
    const pool = M.filterPlaces(catalog,{...state,category:'all',photosOnly:false},saved);
    $('categories').innerHTML = [['all','전체'],...Object.entries(M.CATEGORIES)].map(([id,label]) => {
      const count = id === 'all' ? pool.length : pool.filter(place => place.category === id).length;
      return '<button type="button" class="category-button" data-category="' + id + '" aria-pressed="' + (state.category === id) + '">' + icon(id) + label + '<span class="category-count">' + count + '</span></button>';
    }).join('');
    if (focusedCategory) document.querySelector('[data-category="' + focusedCategory + '"]')?.focus({preventScroll:true});
    const savedCount = state.places.filter(place => saved.has(place.id)).length;
    $('saved-count').textContent = savedCount;
    $('saved-count').hidden = !savedCount;
    $('saved-filter').setAttribute('aria-pressed',String(state.savedOnly));
    $('photo-filter').setAttribute('aria-pressed',String(state.photosOnly));
    $('save-notice').hidden = !state.savedOnly;
    state.visible = M.filterPlaces(catalog,state,saved);
    if (state.sort === 'registered' && window.OjjudaRegistrations) state.visible.sort(window.OjjudaRegistrations.newest);
    const filterKey = JSON.stringify([state.category,state.region,state.environment,state.query,state.savedOnly,state.photosOnly,state.nearbyOnly,state.sort,state.sort === 'distance' && state.position ? [state.position.lat,state.position.lng] : null]);
    if (filterKey !== lastFilterKey) { state.page = 1; lastFilterKey = filterKey; }
    const categoryLabel = state.category === 'all' ? '데이트코스' : M.CATEGORIES[state.category];
    $('result-count').innerHTML = (state.nearbyOnly ? '내 주변 ' + categoryLabel : state.savedOnly ? '저장한 곳' : escape(state.region === 'all' ? '전국' : state.region) + ' ' + categoryLabel) +
      (state.photosOnly ? ' · 사진 있는 곳 ' : ' ') + '<strong class="outing-result-total">' + state.visible.length.toLocaleString('ko-KR') + '</strong>';
    const first = state.visible[0];
    const km = first && state.position ? M.distanceKm(first,state.position) : Infinity;
    window.OjjudaOutingPosition?.nearest?.(state.nearbyOnly && !!state.position,first?.name,Number.isFinite(km) ? (first.category === 'drive' ? '출발지까지 약 ' : '약 ') + M.formatDistance(km) : '',state.position?.accuracy);
    const withoutPhotoFilter = pool.filter(place => state.category === 'all' || place.category === state.category).length;
    $('photo-notice').hidden = !state.photosOnly;
    $('photo-notice-text').textContent = categoryLabel + ' 전체 ' + withoutPhotoFilter + '곳 중 사진이 있는 ' + state.visible.length + '곳을 보고 있어요.';
    $('list-label').textContent = state.sort === 'distance' && !Geo?.isRecent(state.position) ?
      (locationController ? '위치 확인 중 · 잠시 골고루 보여드려요' : '위치를 확인하면 가까운순으로 보여드려요') :
      {balanced:'골고루 모았어요',registered:'오쭈다 최근 등록순',recent:'최근 확인한 곳부터',name:'이름순으로 모았어요',distance:'내 위치에서 가까운순 · 직선거리'}[state.sort];
    renderPage();
    $('empty').hidden = state.visible.length > 0 || !state.loaded;
    $('empty-title').textContent = state.savedOnly && !savedCount ? '아직 저장한 곳이 없어요' : state.nearbyOnly ? '현재 조건에 위치가 확인된 장소가 없어요' : '조건에 맞는 곳이 아직 없어요';
    $('empty-copy').textContent = state.savedOnly && !savedCount ? '마음에 드는 장소의 책갈피를 눌러 모아두세요.' : '다른 지역이나 종류로 찾아보세요. 새로운 곳을 차근차근 모으고 있어요.';
    $('results-layout').classList.toggle('is-map',state.view === 'map');
    $('results-layout').dataset.view = state.view;
    $('map-panel').hidden = state.view !== 'map';
    $('map-view').setAttribute('aria-pressed',String(state.view === 'map')); $('list-view').setAttribute('aria-pressed',String(state.view === 'list'));
    syncLocationControls();
    if (syncUrl) updateUrl();
    if (state.view === 'map') showMainMap(); else background?.hide();
  }
  function resetFilters() {
    cancelLocation(); setLocationFeedback('');
    if (state.sort === 'distance' && !Geo?.isRecent(state.position)) forgetPosition();
    Object.assign(state,{category:'all',region:'all',environment:'all',query:'',savedOnly:false,photosOnly:false,nearbyOnly:false}); clearTimeout(searchTimer); syncControls(); render();
  }
  function changePage(step) {
    cancelResultNavigation();
    state.page += step;
    renderPage();
    $('results').scrollTop = 0;
    $('outing-list-panel').scrollIntoView?.({block:'start'});
    $('outing-list-panel').focus({preventScroll:true});
  }
  const CATALOG_REFRESH_MS = 5 * 60 * 1000;
  let catalogCheckedAt = 0, catalogLoading = false, catalogSignature = '';
  function refreshCatalog() {
    if (!document.hidden && !catalogLoading &&
        Date.now() - catalogCheckedAt >= CATALOG_REFRESH_MS) void load();
  }
  async function load() {
    if (catalogLoading) return;
    catalogLoading = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),20000);
    if (!state.loaded) $('result-count').textContent = '장소를 찾고 있어요';
    $('load-error').hidden = true; $('retry').disabled = true; $('results').setAttribute('aria-busy','true');
    try {
      const {places, drives, walks, exclusions} = globalThis.OjjudaOutingSources.dateGuide;
      const files = [places, drives, walks, exclusions];
      const values = await Promise.all(files.map(async url => {
        const response = await fetch(url,{credentials:'omit',cache:'no-cache',signal:controller.signal});
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      }));
      const fields = ['places','drives','walks','exclusions'];
      if (!values.every((value,index) => Array.isArray(value?.[fields[index]]))) throw new Error('Invalid date catalog');
      const catalog = M.normalizeCatalog(...values);
      const signature = JSON.stringify(catalog);
      catalogCheckedAt = Date.now();
      if (state.loaded && signature === catalogSignature) {
        $('results').setAttribute('aria-busy','false');
        return;
      }
      const previousDetail = state.selected && state.places.find(place => place.id === state.selected);
      catalogSignature = signature;
      state.places = catalog.places; state.loaded = true;
      const regions = new Set(state.places.map(place => place.region));
      $('freshness').textContent = regions.size + '개 지역 · ' + state.places.length + '곳' + (catalog.lastUpdated ? ' · 최근 확인 ' + catalog.lastUpdated.replaceAll('-','.') : '');
      render();
      if (previousDetail && $('detail').open) {
        const current = state.places.find(place => place.id === previousDetail.id);
        if (!current) unavailableDetail();
        else if (JSON.stringify(current) !== JSON.stringify(previousDetail)) renderDetail(current,true);
      }
      if (pendingSpot) {
        const id = pendingSpot;
        pendingSpot = null;
        const restored = history.state?.dateGuideDetail === id;
        if (!restored) updateUrl();
        if (state.places.some(place => place.id === id)) openDetail(id,null,restored ? 'replaceState' : 'pushState');
        else unavailableDetail();
      }
    } catch (_) {
      $('load-error-text').textContent = '장소 정보를 불러오지 못했어요. 연결을 확인하고 다시 눌러 주세요.';
      $('load-error').hidden = false; $('results').setAttribute('aria-busy','false');
      if (!state.loaded) { $('results').innerHTML = ''; $('result-count').textContent = '잠시 후 다시 찾아주세요'; $('freshness').textContent = '공식 안내로 확인한 데이트 장소'; }
    } finally { clearTimeout(timeout); catalogLoading = false; $('retry').disabled = false; }
  }
  function field(label, value) { return value ? '<dt>' + label + '</dt><dd>' + escape(value) + '</dd>' : ''; }
  function openDetail(id, opener, method = 'pushState') {
    cancelResultNavigation();
    if (returningToList) { nextDetail = {id,opener}; return; }
    if (state.selected === id && $('detail').open) return;
    const place = state.places.find(p => p.id === id); if (!place) return;
    if (!$('detail').open) detailOpener = opener || null;
    state.selected = id; updateUrl(method);
    renderDetail(place);
  }
  function renderDetail(place,refresh = false) {
    const dialog = $('detail');
    const scroll = refresh ? dialog.scrollTop : 0;
    const focused = document.activeElement;
    const focusPlanner = refresh && focused.closest('.detail-cta');
    const focusAttr = refresh && ['data-close','data-save','data-share','data-photo-expand','data-photo-next','data-photo-prev'].find(attr => focused.hasAttribute(attr));
    const generation = ++detailGeneration;
    if ($('photo-viewer').open && (!refresh || !place.photos.length)) $('photo-viewer').close();
    photoIndex = refresh ? Math.max(0,Math.min(photoIndex,place.photos.length - 1)) : 0;
    if (detailMap) { detailMap.remove(); detailMap = null; }
    const planner = M.plannerUrl(place), drive = place.category === 'drive';
    const mapLink = drive ? M.routeUrl(place.route,'car') : M.routeUrl([place]);
    const locationLink = drive ? M.routeUrl([place.route[0]]) || M.mapSearchUrl(place.route[0] || place) : mapLink || M.mapSearchUrl(place);
    const extraSources = place.verificationSources.filter(url => url !== place.sourceUrl && url !== place.website);
    const sourceDetails = extraSources.length ? '<details class="more-sources"><summary>운영 안내 출처 더 보기</summary><ul>' + extraSources.map((url,index) => '<li><a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + escape(place.name) + ' 운영 안내 ' + (index+1) + '</a></li>').join('') + '</ul></details>' : '';
    const reservation = place.bookingNote || ({required:'사전 예약이 필요해요. 공식 안내에서 일정을 확인해 주세요.',recommended:'방문 전 예약 안내를 확인하는 것을 권해요.','walk-in':'현장 이용 안내를 공식 페이지에서 확인해 주세요.',unknown:'예약 필요 여부는 공식 안내를 확인해 주세요.'}[place.reservation]);
    let route = '';
    if (drive) route = '<section class="route-section" aria-labelledby="route-title"><h3 id="route-title">이 순서로 둘러보세요</h3><ol class="route-list">' + place.route.map((stop,i) => '<li><span class="route-number">' + (i+1) + '</span><div><a href="' + escape(M.mapSearchUrl(stop)) + '" target="_blank" rel="noopener noreferrer">' + escape(stop.name) + '</a><small>' + escape(stop.address) + '</small></div></li>').join('') + '</ol><div class="detail-map" id="detail-map" aria-label="드라이브 방문지 순서 지도"></div><p class="route-note" id="route-note">' + escape(place.routeNote || '점선은 방문 순서예요. 실제 주행 경로와 교통 상황은 지도 앱에서 확인해 주세요.') + '</p>' + (mapLink ? '<a class="secondary-button drive-route-link" href="' + escape(mapLink) + '" target="_blank" rel="noopener noreferrer">' + icon('drive') + '카카오맵에서 전체 드라이브 길찾기</a>' : '') + '</section>';
    $('detail-content').innerHTML = '<div class="detail-top category-' + place.category + '"><span>' + icon(place.category) + M.CATEGORIES[place.category] + '</span><button type="button" data-close aria-label="상세 닫기" autofocus>' + icon('close') + '</button></div><div class="detail-body"><p class="detail-region">' + escape([place.region,place.city].filter(Boolean).join(' · ')) + '</p><h2 id="detail-title">' + escape(place.name) + '</h2><p class="detail-summary">' + escape(place.summary) + '</p><div class="detail-actions"><button class="secondary-button" type="button" data-save="' + escape(place.id) + '" aria-pressed="' + saved.has(place.id) + '" aria-label="' + escape(place.name + (saved.has(place.id) ? ' 저장 해제' : ' 저장')) + '">' + icon('heart') + '<span id="detail-save-label">' + (saved.has(place.id) ? '저장했어요' : '저장하기') + '</span></button><button class="secondary-button" type="button" data-share>' + icon('share') + '링크 복사</button><a class="secondary-button" href="' + escape(locationLink) + '" target="_blank" rel="noopener noreferrer">' + icon('pin') + (drive ? '출발지 지도' : '지도 · 길찾기') + '</a></div>' + route + '<dl class="detail-info">' + field(drive ? '출발지' : '주소',place.address) + field('운영 안내',place.scheduleNote || '방문일의 운영시간과 휴무는 공식 안내를 확인해 주세요.') + field('예약',reservation) + field('이용 요금',place.priceNote || '요금은 공식 안내에서 확인해 주세요.') + field('찾아가기',place.accessNote) + field('주차',place.parkingNote) + '</dl><div class="detail-source"><a href="' + escape(place.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + escape(place.sourceName || '공식 출처') + ' 안내 보기</a>' + (place.website && place.website !== place.sourceUrl ? ' · <a href="' + escape(place.website) + '" target="_blank" rel="noopener noreferrer">운영 홈페이지</a>' : '') + '<p>' + (place.sourceCheckedAt ? place.sourceCheckedAt.replaceAll('-','.') + ' 자료 확인. ' : '') + '운영시간·요금·예약 조건은 바뀔 수 있어요.</p>' + sourceDetails + '</div><div class="detail-cta">' + (planner ? '<a class="primary-link" href="' + escape(planner) + '" target="_top">' + (drive ? '이 출발지로 자동추천' : '이 장소로 자동추천') + '</a><p>' + (drive ? '첫 방문지를 출발지로 삼아 오쭈다 같이에서 자가용 코스를 만들어요.' : '오쭈다 같이에서 날짜와 이동수단을 고르면 이 장소를 포함해 짜드려요.') + '</p>' : '<p>코스 연결에 필요한 위치를 확인하고 있어요. 지도에서 장소를 먼저 찾아보세요.</p>') + '</div></div>';
    const gallery = document.createElement('div'); gallery.id = 'detail-photos'; gallery.innerHTML = photoGallery(place);
    $('detail-content').querySelector('.detail-summary').before(gallery);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = scroll;
    if ($('photo-viewer').open) {
      $('photo-title').textContent = place.name + ' 사진';
      $('photo-content').innerHTML = photoGallery(place,true);
    }
    const focusRoot = $('photo-viewer').open ? $('photo-viewer') : dialog;
    if (focusPlanner) (dialog.querySelector('.detail-cta a') || dialog.querySelector('[data-close]')).focus({preventScroll:true});
    else if (focusAttr) focusRoot.querySelector('[' + focusAttr + ']')?.focus({preventScroll:true});
    if (drive) showDetailMap(place,generation);
  }
  function closeDetail() { $('detail').close(); }
  function unavailableDetail() {
    state.selected = '';
    if ($('detail').open) {
      closeDetail();
      $('detail-content').replaceChildren();
      $('outing-list-panel').focus({preventScroll:true});
    }
    updateUrl();
    toast('이 장소는 현재 목록에 없어요. 다른 곳을 둘러보세요.');
  }
  window.addEventListener('popstate',() => {
    returningToList = false;
    cancelResultNavigation();
    const query = new URLSearchParams(location.search);
    const id = query.get('spot');
    if (!state.loaded) { pendingSpot = id; return; }
    const filters = filtersFrom(query);
    const changed = Object.keys(filters).some(key => filters[key] !== state[key]);
    if (changed) {
      if (filters.preferredSort !== state.preferredSort) state.sort = filters.preferredSort;
      Object.assign(state,filters,{nearbyOnly:false});
      syncControls();
    }
    if (id && !state.places.some(place => place.id === id)) unavailableDetail();
    else if (id) openDetail(id,null,'replaceState');
    else if ($('detail').open) closeDetail();
    if (changed) render(false);
    const queued = nextDetail;
    nextDetail = null;
    if (!id && queued) openDetail(queued.id,queued.opener);
  });
  $('detail').addEventListener('close',() => {
    if ($('detail').open) return;
    if ($('photo-viewer').open) $('photo-viewer').close();
    detailGeneration++;
    document.body.append($('toast'));
    const id = state.selected;
    state.selected = '';
    if (id && history.state?.dateGuideDetail === id) {
      returningToList = true;
      history.back();
    } else updateUrl();
    if (detailMap) { detailMap.remove(); detailMap = null; }
    const target = detailOpener?.isConnected && !detailOpener.closest('[hidden]') ? detailOpener :
      [...document.querySelectorAll('[data-open]')].find(button => button.dataset.open === id && !button.closest('[hidden]'));
    target?.focus({preventScroll:true});
    detailOpener = null;
  });
  $('detail').addEventListener('click',event => { if (event.target === $('detail')) closeDetail(); });
  $('photo-viewer').addEventListener('click',event => { if (event.target === $('photo-viewer')) $('photo-viewer').close(); });
  $('photo-viewer').addEventListener('close',() => {
    $('photo-content').replaceChildren();
    if ($('detail').open) $('detail-content').querySelector('[data-photo-expand]')?.focus({preventScroll:true});
  });
  document.addEventListener('keydown',event => {
    if (!$('photo-viewer').open && !event.target.closest('[data-photo-expand], [data-photo-prev], [data-photo-next]')) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); changePhoto(event.key === 'ArrowLeft' ? -1 : 1); }
  });
  document.addEventListener('error',event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.hasAttribute('data-place-photo')) return;
    failedPhotos.add(img.src);
    const retry = img.dataset.photoRetry;
    img.removeAttribute('data-photo-retry');
    if (retry && !failedPhotos.has(retry)) { img.src = retry; return; }
    img.hidden = true;
    const fallback = img.nextElementSibling; if (fallback?.classList.contains('photo-unavailable')) fallback.hidden = false;
  },true);
  async function copyLink() {
    const url = new URL(location.href); url.searchParams.delete('embedded'); url.searchParams.delete('v'); url.searchParams.delete('from'); url.searchParams.delete('source');
    try { await navigator.clipboard.writeText(url.href); toast(state.selected ? '장소 링크를 복사했어요.' : '데이트코스 링크를 복사했어요.'); }
    catch (_) { toast('주소창의 링크를 복사해 주세요.'); }
  }
  function loadLeaflet() {
    if (window.L && window.L.map) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    const prefix = '/games/festival-schedule/assets/vendor/';
    if (!$('date-guide-map-style')) { const link = document.createElement('link'); link.id = 'date-guide-map-style'; link.rel = 'stylesheet'; link.href = prefix + 'leaflet.css'; document.head.append(link); }
    leafletPromise = new Promise((resolve,reject) => {
      const script = document.createElement('script'); script.src = prefix + 'leaflet.js'; script.async = true;
      const timer = setTimeout(() => { script.remove(); reject(new Error('map timeout')); },12000);
      script.onload = () => { clearTimeout(timer); if (window.L && window.L.map) resolve(window.L); else reject(new Error('map missing')); };
      script.onerror = () => { clearTimeout(timer); script.remove(); reject(new Error('map failed')); };
      document.head.append(script);
    }).catch(error => { leafletPromise = null; throw error; });
    return leafletPromise;
  }
  function tiles(map, note) {
    const layer = window.OjjudaOutingMap.streetLayer(L);
    layer.on('tileerror',() => { if (note && note.isConnected) note.textContent = '배경지도를 일부 불러오지 못했어요. 장소 상세의 지도 링크를 이용해 주세요.'; });
    layer.addTo(map);
  }
  async function showMainMap() {
    if (!mainMap && !mainMapPromise) mainMapPromise = loadLeaflet().then(() => {
      $('places-map').replaceChildren();
      mainMap = window.OjjudaOutingMap.create(L,$('places-map'));
      background = window.OjjudaOutingMap.background(L,mainMap,mapControls.message);
    }).finally(() => { mainMapPromise = null; });
    try {
      if (mainMapPromise) await mainMapPromise;
      if (state.view !== 'map' || !mainMap) return;
      mainMap.invalidateSize(); background.show();
      const hasPosition=Geo?.isRecent(state.position);
      const nearby=state.sort==='distance' && hasPosition;
      const filtered=state.savedOnly||state.photosOnly||state.query||state.region!=='all'||state.category!=='all'||state.environment!=='all';
      const places=state.visible.filter(mapPoint);
      const ids=JSON.stringify([!!filtered,nearby,hasPosition ? [state.position.lat,state.position.lng] : null,
        places.map(place=>{const p=mapPoint(place);return [place.id,p.lat,p.lng];})]);
      window.OjjudaOutingPins.coverage($('map-note'), places.length, state.visible.length, () => $('list-view').click(),
        places.some(place => place.category === 'drive') ? '드라이브는 출발지 표시' : '');
      if (!placePins) placePins = window.OjjudaOutingPins.create({
        map:mainMap, container:$('places-map'),
        describe:place => ({id:place.id, title:place.name, ...mapPoint(place),
          detail:[place.region, place.city, place.category === 'drive' ? '드라이브 출발지' : M.CATEGORIES[place.category]].filter(Boolean).join(' · '),
          approximate:place.category === 'drive' ? place.route[0]?.geoApprox : place.geoApprox}),
        open:openDetail
      });
      placePins.update(places);
      if (ids === lastMapIds && places.length) return;
      lastMapIds = ids;
      if (mainLocationMarker) mainMap.removeLayer(mainLocationMarker);
      mainLocationMarker = null;
      if (hasPosition) mainLocationMarker = window.OjjudaOutingPins.locationMarker(mainMap, state.position);
      if (filtered && window.OjjudaOutingMap.fitResults(mainMap,places.map(mapPoint).map(p=>[p.lat,p.lng]))) return;
      if (nearby) mainMap.setView([state.position.lat,state.position.lng],10,{animate:false});
      else window.OjjudaOutingMap.fitNational(mainMap);
    } catch (_) { mapControls.message('지도를 불러오지 못했어요.'); }
  }
  async function showDetailMap(place,generation) {
    const container = $('detail-map');
    try {
      await loadLeaflet(); if (!$('detail').open || generation !== detailGeneration || state.selected !== place.id || !container || !container.isConnected || container !== $('detail-map')) return;
      const points = place.route.filter(M.point);
      if (!points.length) { $('detail-map').hidden = true; return; }
      detailMap = L.map($('detail-map'),{scrollWheelZoom:false}); tiles(detailMap,$('route-note'));
      points.forEach(stop => { const number = place.route.indexOf(stop)+1; L.marker([stop.lat,stop.lng],{title:stop.name,icon:L.divIcon({className:'date-marker category-drive',html:String(number),iconSize:[34,34],iconAnchor:[17,17]})}).addTo(detailMap).bindTooltip(escape(number + '. ' + stop.name)); });
      if (points.length === place.route.length) L.polyline(points.map(p => [p.lat,p.lng]),{color:'#396b78',weight:3,dashArray:'6 8'}).addTo(detailMap);
      detailMap.fitBounds(points.map(p => [p.lat,p.lng]),{padding:[28,28],maxZoom:13});
    } catch (_) { if (generation === detailGeneration && state.selected === place.id && container && container.isConnected && container === $('detail-map')) { container.hidden = true; $('route-note').textContent = '순서 지도는 불러오지 못했어요. 전체 드라이브 길찾기로 경로를 확인해 주세요.'; } }
  }
  document.addEventListener('click',event => {
    const button = event.target.closest('button');
    if (button?.hasAttribute('data-photo-expand')) { openPhotoViewer(); return; }
    if (button?.hasAttribute('data-photo-close')) { $('photo-viewer').close(); return; }
    if (button?.hasAttribute('data-photo-prev')) { changePhoto(-1); return; }
    if (button?.hasAttribute('data-photo-next')) { changePhoto(1); return; }
    if (button && button.dataset.save) { savePlace(button.dataset.save); return; }
    if (button && button.dataset.open) { openDetail(button.dataset.open, button); return; }
    if (button && button.hasAttribute('data-close')) { closeDetail(); return; }
    if (button && button.hasAttribute('data-share')) { copyLink(); return; }
    if (button && button.dataset.category) { selectResults({category:button.dataset.category}); return; }
    const article = event.target.closest('[data-card]'); if (article && !event.target.closest('a,button,details')) openDetail(article.dataset.card);
  });
  $('search-form').addEventListener('submit',event => { event.preventDefault(); clearTimeout(searchTimer); selectResults({query:$('query').value.trim()}); });
  $('query').addEventListener('input',event => {
    if ($('query').value.trim() !== state.query) cancelResultNavigation();
    if (event.isComposing) return; clearTimeout(searchTimer); searchTimer = setTimeout(() => { selectResults({query:$('query').value.trim()}); },180);
  });
  $('query').addEventListener('compositionend',() => { clearTimeout(searchTimer); selectResults({query:$('query').value.trim()}); });
  for (const key of ['region','environment']) $(key).addEventListener('change',() => { selectResults({[key]:$(key).value}); });
  $('sort').addEventListener('change',() => {
    const sort = $('sort').value;
    if (sort === 'distance') { syncControls(); locateUser(); return; }
    cancelLocation(); setLocationFeedback(''); selectResults({sort,preferredSort:sort});
  });
  $('nearby-search').addEventListener('click',() => {
    if (state.nearbyOnly && Geo?.isRecent(state.position)) {
      if (state.page === 1) selectResults({});
      else { state.page = 1; renderPage(); }
      return;
    }
    locateUser({intent:'nearby'});
  });
  $('location-retry').addEventListener('click',() => locateUser({intent:retryIntent,force:true}));
  $('location-region').addEventListener('click',() => { cancelLocation(); $('region').focus(); });
  $('saved-filter').addEventListener('click',() => { selectResults({savedOnly:!state.savedOnly}); });
  $('photo-filter').addEventListener('click',() => { selectResults({photosOnly:!state.photosOnly}); });
  $('photo-show-all').addEventListener('click',() => { selectResults({photosOnly:false}); });
  $('page-prev').addEventListener('click',() => changePage(-1));
  $('page-next').addEventListener('click',() => changePage(1));
  for (const view of ['list','map']) $(view+'-view').addEventListener('click',() => {
    cancelResultNavigation(); state.view = view; render();
  });
  $('reset').addEventListener('click',resetFilters); $('empty-reset').addEventListener('click',resetFilters); $('retry').addEventListener('click',load);
  window.addEventListener('storage',event => {
    if (event.key !== STORAGE_KEY) return;
    try { const value = JSON.parse(event.newValue || '[]'); if (Array.isArray(value)) { saved = new Set(value.filter(id => typeof id === 'string' && id.length <= 120).slice(0,500)); render(); if (state.selected) { const label = $('detail-save-label'), button = $('detail-content').querySelector('[data-save]'), place = state.places.find(p => p.id === state.selected); if (label) label.textContent = saved.has(state.selected) ? '저장했어요' : '저장하기'; if (button && place) { button.setAttribute('aria-pressed',String(saved.has(state.selected))); button.setAttribute('aria-label',place.name + (saved.has(state.selected) ? ' 저장 해제' : ' 저장')); } } } } catch (_) {}
  });
  document.addEventListener('visibilitychange',() => {
    if (window.OjjudaOutingPosition?.isMeasuring?.()) return;
    if (!document.hidden) {
      refreshCatalog();
      if (!state.position && !locationController && state.preferredSort === 'distance') void locateUser({intent:'passive'});
    }
    if (document.hidden && locationController) { cancelLocation(); setLocationFeedback('위치 확인이 멈췄어요. 다시 찾기를 눌러 주세요.',true); }
    else if (state.position && !Geo?.isRecent(state.position)) clearPosition('위치를 다시 확인하거나 지역을 선택해 주세요.');
  });
  window.addEventListener('pagehide',() => { cancelLocation(); forgetPosition(); });
  window.addEventListener('pageshow',event => { if (event.persisted) { syncControls(); render(); refreshCatalog(); if (state.preferredSort === 'distance') void locateUser({intent:'passive'}); } });
  window.setInterval(refreshCatalog,CATALOG_REFRESH_MS);
  window.OjjudaOutingPosition?.subscribe((_,reason)=>{
    const interrupted=reason==='account' && locationController && locationIntent!=='passive';
    if(reason==='account')cancelLocation();
    if(state.position)clearPosition('');
    if(interrupted)setLocationFeedback(window.OjjudaOutingPosition.message({code:reason}),true);
  });
  syncControls(); load();
  if (state.preferredSort === 'distance') locateUser({intent:'passive'});
})();
