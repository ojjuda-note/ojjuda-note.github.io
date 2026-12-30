/* Source-backed guide selections and locations, with separate member ratings. */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const CATEGORIES = ['한식', '중식', '일식', '양식', '분식', '디저트', '기타'];
  const PROVIDERS = { michelin: '미쉐린', 'blue-ribbon': '블루리본', 'post-office': '우체국', 'local-guide': '공식 소개·선정' };
  // Verified original publication registration dates. Never infer these from verification or page edits.
  const SOURCE_REGISTRATIONS = Object.freeze({ 'https://www.daejeon.go.kr/its/ItsdjNormalboardView.do?boardGubun=itsdj01&boardSeq=2211': '2022-10-24' });
  // The build reads the same checked public records and never initializes the member UI.
  if (typeof window === 'undefined' && typeof module === 'object' && module.exports) {
    module.exports = { loadPublicCatalog, loadDirectoryCatalog };
    return;
  }
  const STORAGE_KEY = 'ojjuda-certified-restaurants-saved-v1';
  const LOCATION_CHOICE_KEY = 'ojjuda-certified-restaurants-location-v1';
  const VIEW_KEY = 'ojjuda-certified-restaurants-view-v1';
  const LOCATION_MAX_AGE_MS = 300000;
  const LIST_PAGE_SIZE = 25;
  let listPage = 0, previousListFilters;
  const entryParams = new URLSearchParams(location.search);
  const embedded = entryParams.get('embedded') === '1' && window.parent !== window;
  const fromTogether = entryParams.get('from') === 'together' || entryParams.get('source') === 'doori';
  const validPublicId = id => typeof id === 'string' && id.length <= 80 && /^[a-z0-9가-힣]+(?:-[a-z0-9가-힣]+)*$/.test(id);
  let initialRestaurantId = entryParams.getAll('restaurantId').length === 1 ? entryParams.get('restaurantId') : '';
  function memberUrl(id, signIn = false) {
    const url = new URL(signIn ? '/?auth=login&next=restaurants' : '/world.html?game=restaurants', location.origin);
    if (validPublicId(id)) url.searchParams.set('restaurantId', id);
    if (fromTogether) url.searchParams.set('from', 'together');
    return url.pathname + url.search;
  }
  // Older Together banners can still be in the browser's HTTP cache.
  if(window.self===window.top && entryParams.get('source')==='doori'){
    location.replace(memberUrl(initialRestaurantId));
    return;
  }
  const ratingUI = window.OjjudaRestaurantRatings;
  const memberRatings = !!ratingUI && embedded && entryParams.get('member-ratings') === '1' && window.parent !== window;
  const commentsUI = window.OjjudaRestaurantComments;
  const memberComments = !!commentsUI && embedded && entryParams.get('member-comments') === '1' && window.parent !== window;
  const canComment = memberComments && entryParams.get('can-comment') === '1';
  const memberRecommendations = embedded && entryParams.get('member-recommendations') === '1' && window.parent !== window;
  const recommendationRequests = new Map();
  let recommendationSequence = 0, recommendationLoad = 0, recommendationPending = memberRecommendations;
  const ratingCache = new Map(), ratingRequests = new Map(), ratingVersions = new Map(), ratingLoads = new Map();
  let ratingSequence = 0, ratingEditor = null, ratingEpoch = 0, sortRequest = 0;
  const commentRequests = new Map();
  let commentSequence = 0, commentEditor = null;
  const mobile = window.matchMedia('(max-width: 760px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const initialSort = ['distance', 'name', 'recent', ...(memberRatings ? ['popular'] : [])].includes(entryParams.get('sort')) ? entryParams.get('sort') : '';
  const state = { restaurants: [], certified: [], recommended: [], collections: [], visible: [], renderedCount: 0, category: '', guide: entryParams.get('guide') === 'broadcast' ? 'broadcast' : '', region: '', query: '', savedOnly: false, saved: new Set(), selected: '', position: null, view: 'map', sort: initialSort || 'distance', sortBusy: false, sortError: false, loading: true, loadError: false };
  let map = null, backgroundLayer = null, placePins = null, userMarker = null, searchTimer = null, storageWarned = false, loadController = null, locationRequest = 0;
  let locationExpiryTimer = null, locationPermission = null;
  let nearbyListPending = false, nearbyOnly = false;
  const mapControls = window.OjjudaOutingMap.controls({
    canvas:$('map'), getMap:()=>map, locate:()=>requestLocation({centerMap:true}), retry:()=>map ? backgroundLayer.show(true) : ensureMap() && syncMap(true)
  });
  const mapLocate = $('map-locate-direct');
  const mapFeedback = document.createElement('p');
  mapFeedback.className = 'restaurant-location-feedback';
  mapFeedback.hidden = true;
  mapFeedback.setAttribute('role', 'status');
  mapLocate?.closest('.outing-map-viewport')?.append(mapFeedback);
  let feedbackTimer, accessDialog = null, resumeAccess = null;
  function showMapFeedback(text, duration = 0) {
    clearTimeout(feedbackTimer);
    mapFeedback.textContent = text;
    mapFeedback.hidden = !text;
    if (duration) feedbackTimer = setTimeout(() => { mapFeedback.hidden = true; }, duration);
  }
  const bookmarkSvg = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M5 3h10v14l-5-3-5 3V3Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function requestRating(action, payload) {
    if (!memberRatings) return Promise.reject(new Error('로그인 후 별점을 남길 수 있어요.'));
    const requestId = 'rating-' + Date.now().toString(36) + '-' + (++ratingSequence);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { ratingRequests.delete(requestId); reject(new Error('연결이 지연되고 있어요. 다시 시도해 주세요.')); }, 20000);
      ratingRequests.set(requestId, { resolve, reject, timer });
      try { window.parent.postMessage({ type: 'ojjuda:restaurants:ratings', requestId, action, ...payload }, location.origin); }
      catch (error) { clearTimeout(timer); ratingRequests.delete(requestId); reject(error); }
    });
  }
  window.addEventListener('message', event => {
    if (!memberRatings || event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'ojjuda:restaurants:rating-result') return;
    const pending = ratingRequests.get(event.data.requestId);
    if (!pending) return;
    ratingRequests.delete(event.data.requestId); clearTimeout(pending.timer);
    if (event.data.error) pending.reject(new Error(String(event.data.error).slice(0, 160)));
    else pending.resolve(event.data.data);
  });
  function requestComment(action, payload) {
    if (!memberComments) return Promise.reject(new Error('댓글 연결을 사용할 수 없어요.'));
    const requestId = 'comment-' + (++commentSequence);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { commentRequests.delete(requestId); reject(new Error('댓글 연결이 지연되고 있어요.')); }, 55000);
      commentRequests.set(requestId, { resolve, reject, timer });
      try { window.parent.postMessage({ type: 'ojjuda:restaurants:comments', requestId, action, ...payload }, location.origin); }
      catch (error) { clearTimeout(timer); commentRequests.delete(requestId); reject(error); }
    });
  }
  window.addEventListener('message', event => {
    if (!memberComments || event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'ojjuda:restaurants:comment-result') return;
    const pending = commentRequests.get(event.data.requestId);
    if (!pending) return;
    commentRequests.delete(event.data.requestId); clearTimeout(pending.timer);
    if (event.data.error) pending.reject(new Error(String(event.data.error).slice(0, 160)));
    else pending.resolve(event.data.data);
  });
  function requestRecommendationPage(offset) {
    const requestId = 'recommendations-' + (++recommendationSequence);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { recommendationRequests.delete(requestId); reject(new Error('추천맛집 연결 지연')); }, 20000);
      recommendationRequests.set(requestId, { resolve, reject, timer });
      try { window.parent.postMessage({ type: 'ojjuda:restaurants:recommendation-data', action: 'page', requestId, offset, limit: 50 }, location.origin); }
      catch (error) { clearTimeout(timer); recommendationRequests.delete(requestId); reject(error); }
    });
  }
  function cancelRecommendationRequests() {
    recommendationRequests.forEach(pending => { clearTimeout(pending.timer); pending.reject(new Error('새 요청으로 변경')); });
    recommendationRequests.clear();
  }
  window.addEventListener('message', event => {
    if (!memberRecommendations || event.origin !== location.origin || event.source !== window.parent) return;
    if (event.data?.type === 'ojjuda:restaurants:recommendations-changed') { void loadRecommendations(); return; }
    if (event.data?.type !== 'ojjuda:restaurants:recommendation-data-result') return;
    const pending = recommendationRequests.get(event.data.requestId);
    if (!pending) return;
    recommendationRequests.delete(event.data.requestId); clearTimeout(pending.timer);
    if (event.data.error) pending.reject(new Error(String(event.data.error).slice(0, 160)));
    else pending.resolve(event.data.data);
  });
  function updateRating(summary) {
    if (!summary || !state.restaurants.some(item => item.id === summary.id) || !Number.isInteger(summary.count) || summary.count < 0 || (summary.count > 0 && (!Number.isFinite(summary.average) || summary.average < 1 || summary.average > 5)) || (summary.count === 0 && summary.average !== null)) return;
    ratingCache.set(summary.id, summary);
    document.querySelectorAll('[data-rating-id]').forEach(node => { if (node.dataset.ratingId === summary.id) ratingUI.renderSummary(node, summary); });
  }
  async function loadRatingSummaries(items, current = () => true) {
    if (!memberRatings) return false;
    const epoch = ratingEpoch, ids = [...new Set(items.map(item => item.id))];
    const byId = new Map(items.map(item => [item.id, item]));
    // Share card requests and fetch every eligible restaurant, including those beyond page 1.
    for (let start = 0; start < ids.length; start += 100) {
      if (epoch !== ratingEpoch || !current()) return false;
      const batch = ids.slice(start, start + 100), pending = new Set();
      batch.forEach(id => { if (ratingLoads.has(id)) pending.add(ratingLoads.get(id)); });
      for (const kind of ['certified', 'recommended']) {
        const missing = batch.filter(id => !ratingCache.has(id) && !ratingLoads.has(id) && (byId.get(id).ratingKind || 'certified') === kind);
        if (!missing.length) continue;
        const versions = new Map(missing.map(id => [id, ratingVersions.get(id) || 0]));
        const targets = new Map(missing.map(id => [byId.get(id).ratingId || id, id]));
        const request = requestRating('summary', { kind, ids: [...targets.keys()] }).then(rows => {
          if (epoch !== ratingEpoch || !Array.isArray(rows)) return;
          rows.forEach(row => {
            const id = row && targets.get(row.id);
            if (id && versions.get(id) === (ratingVersions.get(id) || 0)) updateRating({ ...row, id });
          });
        }).finally(() => { missing.forEach(id => { if (ratingLoads.get(id) === request) ratingLoads.delete(id); }); });
        missing.forEach(id => ratingLoads.set(id, request)); pending.add(request);
      }
      await Promise.allSettled([...pending]);
    }
    return epoch === ratingEpoch && ids.every(id => ratingCache.has(id));
  }
  async function loadCardRatings(items) {
    if (!memberRatings) return;
    const epoch = ratingEpoch;
    await loadRatingSummaries(items);
    if (epoch !== ratingEpoch) return;
    const missing = new Set(items.filter(item => !ratingCache.has(item.id)).map(item => item.id));
    document.querySelectorAll('[data-rating-id]').forEach(node => { if (missing.has(node.dataset.ratingId)) ratingUI.renderSummary(node, null); });
  }
  function disposeRatingEditor() { ratingEditor?.dispose(); ratingEditor = null; }
  function disposeCommentEditor() { commentEditor?.dispose(); commentEditor = null; }
  function safeHttps(value) {
    try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
  }
  function text(value, limit = 300) { return typeof value === 'string' ? value.trim().slice(0, limit) : ''; }
  // Common spelling variants should not hide the same place from map search.
  function searchKey(value) { return String(value || '').normalize('NFKC').toLocaleLowerCase('ko').replaceAll('부페', '뷔페'); }
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
  }
  function sourceDate(value) { return /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value || '') ? value : ''; }
  function dateLabel(value) { return validDate(value) ? value.replaceAll('-', '.') : '미표기'; }
  function hasCoordinates(item) { return window.OjjudaOutingPins.hasPoint(item); }
  function normalizeBroadcasts(value) {
    if (!Array.isArray(value)) return [];
    return value.filter(row => row && text(row.program) && safeHttps(row.sourceUrl)).map(row => ({
      program: text(row.program, 120), broadcaster: text(row.broadcaster, 80),
      episode: Number.isInteger(row.episode) && row.episode > 0 ? String(row.episode) + '회' : text(row.episode, 40),
      airedAt: validDate(row.airedAt), sourceUrl: safeHttps(row.sourceUrl),
      sourceName: text(row.sourceName, 160) || '방송 출연 출처', verifiedAt: validDate(row.verifiedAt)
    }));
  }
  function normalize(item) {
    if (!item || !text(item.id) || !text(item.name) || !Array.isArray(item.guides)) return null;
    const guides = item.guides.filter(g => g && Object.hasOwn(PROVIDERS, g.provider) && safeHttps(g.sourceUrl)).map(g => ({ provider: g.provider, label: text(g.label, 80) || (g.provider === 'post-office' ? '추천' : '선정 이력'), year: Number.isInteger(g.year) && g.year >= 1900 && g.year <= 2200 ? g.year : null, yearType: ['edition', 'selection', 'publication', 'source', 'listing'].includes(g.yearType) ? g.yearType : '', sourceUrl: safeHttps(g.sourceUrl), sourceName: text(g.sourceName, 120) || PROVIDERS[g.provider] + (g.provider === 'post-office' ? ' 추천 자료' : ' 선정 출처'), verifiedAt: validDate(g.verifiedAt), sourceAsOf: sourceDate(g.sourceAsOf || item.sourceAsOf), sourceRegisteredAt: safeHttps(g.sourceRegistrationUrl) ? validDate(g.sourceRegisteredAt) : SOURCE_REGISTRATIONS[g.sourceUrl] || '', sourceRegistrationUrl: safeHttps(g.sourceRegistrationUrl) || (SOURCE_REGISTRATIONS[g.sourceUrl] ? safeHttps(g.sourceUrl) : ''), sourceDateType: g.sourceDateType === 'official-page-last-modified' ? 'page-modified' : 'as-of', selectionCriteria: text(g.selectionCriteria, 300) }));
    const broadcasts = normalizeBroadcasts(item.broadcasts);
    if (!guides.length && !broadcasts.length) return null;
    const result = { id: text(item.id, 120), name: text(item.name, 160), category: CATEGORIES.includes(item.category) ? item.category : '기타', region: text(item.region, 40) || '지역 미표기', district: text(item.district, 80), address: text(item.address, 300), lat: item.lat, lng: item.lng, menu: Array.isArray(item.menu) ? item.menu.map(v => text(v, 80)).filter(Boolean).slice(0, 8) : [], guides, broadcasts };
    result.registrationTime = globalThis.OjjudaRegistrations?.time(result.id) || 0;
    result.ratingKind = 'certified'; result.ratingId = result.id;
    const coordinateSource = item.coordinateSource;
    if (coordinateSource && text(coordinateSource.name) && safeHttps(coordinateSource.url)) result.coordinateSource = { name: text(coordinateSource.name, 160), url: safeHttps(coordinateSource.url), method: text(coordinateSource.method, 120), checkedAt: validDate(coordinateSource.checkedAt) };
    result.searchText = searchKey([result.name, result.category, result.region, result.district, result.address, ...result.menu, ...broadcasts.flatMap(row => [row.program, row.broadcaster])].join(' '));
    return result;
  }
  function normalizeRecommendation(item) {
    if (!item || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id || '') || !text(item.name)) return null;
    const date = validDate(typeof item.created_at === 'string' ? item.created_at.slice(0, 10) : '');
    const timestamp = date && Number.isFinite(Date.parse(item.created_at)) ? Date.parse(item.created_at) : 0;
    const result = { id: 'recommended-' + item.id, recommendationId: item.id, ratingKind: 'recommended', ratingId: item.id, name: text(item.name, 160), category: CATEGORIES.includes(item.category) ? item.category : '기타', region: text(item.region, 40) || '지역 미표기', district: '', address: text(item.address), lat: item.latitude, lng: item.longitude, menu: (Array.isArray(item.menu) ? item.menu : [item.menu]).map(value => text(value, 80)).filter(Boolean).slice(0, 8), guides: [], broadcasts: [], registrationTime: timestamp };
    result.searchText = searchKey([result.name, result.category, result.region, result.address, ...result.menu].join(' '));
    return result;
  }
  function combineRestaurantSources() {
    state.restaurants = [...state.certified, ...state.recommended];
    $('region').replaceChildren(new Option('전국', ''));
    [...new Set(state.restaurants.map(item => item.region))].sort((a, b) => a.localeCompare(b, 'ko')).forEach(region => $('region').append(new Option(region, region)));
    if (![...$('region').options].some(option => option.value === state.region)) state.region = '';
    $('region').value = state.region;
  }
  async function loadRecommendations() {
    if (!memberRecommendations) return;
    const request = ++recommendationLoad;
    recommendationPending = true;
    if (!state.loading && !state.loadError && !state.visible.length) renderCards();
    cancelRecommendationRequests();
    try {
      const items = [], seen = new Set();
      let offset = 0;
      while (true) {
        const page = await requestRecommendationPage(offset);
        if (request !== recommendationLoad) return;
        if (!page || !Array.isArray(page.rows) || page.offset !== offset || typeof page.hasMore !== 'boolean' || page.rows.length > 50) throw new Error('추천맛집 응답 확인 필요');
        page.rows.forEach(row => { const item = normalizeRecommendation(row); if (item && !seen.has(item.id)) { seen.add(item.id); items.push(item); } });
        if (!page.hasMore) break;
        if (!page.rows.length || offset + page.rows.length > 10000) throw new Error('추천맛집 전체 목록 확인 필요');
        offset += page.rows.length;
      }
      new Set([...state.recommended, ...items].map(item => item.id)).forEach(id => { ratingVersions.set(id, (ratingVersions.get(id) || 0) + 1); ratingCache.delete(id); ratingLoads.delete(id); });
      recommendationPending = false;
      state.recommended = items; combineRestaurantSources();
      $('recommendations-error').hidden = true; render(false);
    } catch {
      if (request !== recommendationLoad) return;
      recommendationPending = false;
      state.recommended = []; combineRestaurantSources();
      $('recommendations-error').hidden = false; render(false);
    }
  }
  function distanceKm(item) {
    if (!state.position || !hasCoordinates(item)) return null;
    const rad = value => value * Math.PI / 180;
    const latDelta = rad(item.lat - state.position.lat), lngDelta = rad(item.lng - state.position.lng);
    const a = Math.sin(latDelta / 2) ** 2 + Math.cos(rad(state.position.lat)) * Math.cos(rad(item.lat)) * Math.sin(lngDelta / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  }
  function distanceLabel(km) { return km < 1 ? Math.round(km * 1000) + 'm' : (km < 10 ? km.toFixed(1) : Math.round(km)) + 'km'; }
  function announce(message, error = false) { $('status').textContent = message; $('status').classList.toggle('is-error', error); $('status').hidden = !message; }
  function readSaved() {
    try { const values = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); if (Array.isArray(values)) state.saved = new Set(values.filter(v => typeof v === 'string').slice(0, 2000)); } catch { state.saved = new Set(); }
  }
  function writeSaved() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...state.saved])); }
    catch { if (!storageWarned) { storageWarned = true; announce('저장 공간을 사용할 수 없어, 저장한 곳은 이 화면을 보는 동안만 유지돼요.'); } }
  }
  function readView() {
    try { const value = localStorage.getItem(VIEW_KEY); if (value === 'list' || value === 'map') return value; } catch {}
    return 'map';
  }
  function badge(guide, includeYear = true) {
    const year = includeYear && guide.year ? ' · ' + guide.year : '';
    return el('span', 'guide-badge ' + (guide.provider === 'michelin' ? 'is-michelin' : guide.provider === 'post-office' ? 'is-post-office' : guide.provider === 'local-guide' ? 'is-local-guide' : 'is-ribbon'), PROVIDERS[guide.provider] + ' ' + guide.label + year);
  }
  function appendBroadcastBadges(container, broadcasts) {
    [...new Set(broadcasts.map(row => row.program))].forEach(program => container.append(el('span', 'guide-badge is-broadcast', '방송 · ' + program)));
  }
  function saveButton(item, detail = false) {
    const button = el('button', 'save-button' + (detail ? ' detail-save' : ''));
    if (!detail) button.classList.add('outing-card-save');
    button.type = 'button'; button.innerHTML = bookmarkSvg; button.dataset.saveId = item.id;
    button.addEventListener('click', event => { event.stopPropagation(); toggleSaved(item.id); });
    updateSaveButton(button, item);
    return button;
  }
  function updateSaveButton(button, item) {
    const saved = state.saved.has(item.id);
    button.classList.toggle('is-saved', saved);
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', item.name + (saved ? ' 저장 취소' : ' 저장'));
    button.title = saved ? '저장 취소' : '저장';
  }
  function toggleSaved(id) {
    if (state.saved.has(id)) state.saved.delete(id); else state.saved.add(id);
    writeSaved();
    const item = state.restaurants.find(r => r.id === id);
    document.querySelectorAll('[data-save-id]').forEach(button => { if (button.dataset.saveId === id && item) updateSaveButton(button, item); });
    if (state.savedOnly) render(false);
  }
  function link(label, href, className = '') {
    const node = el('a', className, label); node.href = safeHttps(href); node.target = '_blank'; node.rel = 'noopener noreferrer'; return node;
  }
  const compareNames = new Intl.Collator('ko').compare;
  function filteredRestaurants() {
    const words = searchKey(state.query).trim().split(/\s+/).filter(Boolean);
    const items = state.restaurants.filter(item => {
      if (nearbyOnly && (!state.position || !hasCoordinates(item))) return false;
      if (state.category && item.category !== state.category) return false;
      if (state.region && item.region !== state.region) return false;
      if (state.savedOnly && !state.saved.has(item.id)) return false;
      if (state.guide === 'recommended' && !item.recommendationId) return false;
      if (state.guide === 'broadcast' && !item.broadcasts.length) return false;
      if (state.guide && !['recommended', 'broadcast'].includes(state.guide) && !item.guides.some(g => g.provider === state.guide)) return false;
      return words.every(word => item.searchText.includes(word));
    });
    const popularityReady = state.sort === 'popular' && memberRatings && items.every(item => ratingCache.has(item.id));
    const distances = state.sort === 'distance' && state.position ? new Map(items.map(item => [item.id, distanceKm(item) ?? Infinity])) : null;
    return items.sort((a, b) => {
      if (distances && distances.get(a.id) !== distances.get(b.id)) return distances.get(a.id) - distances.get(b.id);
      if (state.sort === 'recent') { const recent = b.registrationTime - a.registrationTime; if (recent) return recent; }
      if (popularityReady) {
        const left = ratingCache.get(a.id), right = ratingCache.get(b.id);
        const average = (right.average ?? 0) - (left.average ?? 0);
        if (average) return average;
        if (left.count !== right.count) return right.count - left.count;
      }
      return compareNames(a.name,b.name) || a.id.localeCompare(b.id);
    });
  }
  function syncSortControls() {
    $('sort-order').value = state.sort === 'distance' && !state.position ? 'pending' : state.sort;
    $('sort-popular').disabled = !memberRatings;
    $('sort-popular').textContent = memberRatings ? '인기순' : '인기순 · 회원 전용';
    const labels = { distance: state.position ? '내 위치에서 가까운 순' : '위치 확인 전 · 이름순', name: '가게 이름순', popular: state.sortBusy ? '인기순 준비 중' : state.sortError ? '인기순 연결 확인 중' : '평균 별점이 높은 순', recent: '오쭈다 최근 등록순' };
    $('list-label').textContent = labels[state.sort];
    let description = '';
    if (state.sort === 'distance' && !state.position) description = '위치 확인 전에는 이름순으로 표시해요. 위치를 허용하거나 지역을 선택해 주세요.';
    if (state.sort === 'popular') description = state.sortBusy ? '별점 확인 중 · 현재 이름순' : state.sortError ? '별점을 불러오지 못했어요 · 현재 이름순' : '';
    if (state.sort === 'recent' && state.visible.some(item => !item.registrationTime)) description = '등록일 미확인은 뒤에 표시해요.';
    $('sort-description').textContent = description;
    $('sort-description').hidden = !description;
    $('sort-description').classList.toggle('sr-only', !state.sortBusy && !state.sortError);
    $('sort-description').classList.toggle('is-error', state.sortError);
    $('retry-sort').hidden = !state.sortError;
    $('cards').setAttribute('aria-busy', String(state.sortBusy));
  }
  async function finishPopularitySort(request, items, fit) {
    const complete = await loadRatingSummaries(items, () => request === sortRequest && state.sort === 'popular');
    if (request !== sortRequest || state.sort !== 'popular') return;
    state.sortBusy = false; state.sortError = !complete;
    if (complete) render(fit);
    else syncSortControls();
  }
  function updateResultCount() {
    if (state.loading || state.loadError) return;
    const total = state.visible.length;
    const mapped = Number($('map').dataset.mappedTotal || 0);
    const shown = el('span', 'result-shown sr-only', '현재 ' + state.renderedCount + '곳 표시');
    $('result-count').dataset.total = String(total);
    $('result-count').replaceChildren(document.createTextNode((nearbyOnly ? '내 주변 맛집' : state.savedOnly ? '저장한 맛집' : (state.region || '전국') + ' 인증맛집') + ' '), el('strong', 'outing-result-total', total.toLocaleString('ko-KR')), shown);
    const coverage = $('result-coverage');
    coverage.hidden = state.view !== 'map';
    if (!coverage.hidden) window.OjjudaOutingPins.coverage(coverage, mapped, total, () => $('show-list').click());
  }
  function renderCards() {
    const container = $('cards');
    container.replaceChildren();
    state.renderedCount = 0;
    const pageCount = Math.ceil(state.visible.length / LIST_PAGE_SIZE);
    listPage = Math.min(listPage, Math.max(0, pageCount - 1));
    $('list-pages').hidden = pageCount <= 1;
    if (!state.visible.length) {
      const includeMemberResults = memberRecommendations && (!state.guide || state.guide === 'recommended');
      let title = nearbyOnly ? '거리를 확인할 수 있는 맛집이 없어요' : state.savedOnly ? '저장한 맛집이 없어요' : '조건에 맞는 맛집이 없어요';
      let message = nearbyOnly ? '다른 조건이나 전체 맛집 목록을 확인해 주세요.' : state.savedOnly ? '가게의 책갈피를 눌러 모아보세요.' : '다른 음식 종류나 지역으로 찾아보세요.';
      if (includeMemberResults && recommendationPending) {
        title = '회원 추천맛집을 확인하고 있어요.';
        message = '';
      } else if (includeMemberResults && !$('recommendations-error').hidden) {
        message = '추천맛집 연결을 확인해 주세요.';
      }
      const empty = el('div', 'empty-state');
      empty.append(el('h2', '', title));
      if (message) empty.append(el('p', '', message));
      const reset = el('button', '', '필터 초기화'); reset.type = 'button'; reset.addEventListener('click', resetFilters); empty.append(reset); container.append(empty); updateResultCount(); return;
    }
    const fragment = document.createDocumentFragment();
    const start = listPage * LIST_PAGE_SIZE, end = Math.min(start + LIST_PAGE_SIZE, state.visible.length);
    const firstUnknown = state.sort === 'distance' && state.position ? state.visible.findIndex(item => !hasCoordinates(item)) : -1;
    const firstUndated = state.sort === 'recent' ? state.visible.findIndex(item => !item.registrationTime) : -1;
    state.visible.slice(start, end).forEach((item, offset) => {
      if (start + offset === firstUnknown) fragment.append(el('h2', 'list-section-title', '거리 정보 없는 식당 · 전국 목록'));
      if (start + offset === firstUndated) fragment.append(el('h2', 'list-section-title', '오쭈다 등록일 미확인'));
      const card = el('article', 'restaurant-card outing-card'); card.dataset.restaurantId = item.id; card.dataset.cuisine = item.category; card.dataset.kind = item.ratingKind; card.classList.toggle('is-selected', state.selected === item.id);
      const main = el('button', 'card-main outing-card-main'); main.type = 'button'; main.setAttribute('aria-label', item.name + ' 상세 정보');
      const kicker = el('p', 'card-kicker outing-card-meta'); kicker.append(el('span', 'card-category', item.category), el('span', '', [item.region, item.district].filter(Boolean).join(' · ')));
      const distance = distanceKm(item); if (distance !== null) kicker.append(el('span', 'distance', (state.position.accuracy > 1000 ? '약 ' : '직선 ') + distanceLabel(distance)));
      else if (state.position) kicker.append(el('span', 'distance-unknown', '거리 미확인'));
      main.append(kicker, el('h2', 'card-name outing-card-name', item.name));
      if (item.menu.length) main.append(el('p', 'card-menu outing-card-info', item.menu.slice(0, 2).join(' · ')));
      if (state.sort === 'recent' && item.registrationTime) main.append(el('p', 'card-registered', (item.recommendationId ? '추천 등록 ' : '오쭈다 등록 ') + dateLabel(new Date(item.registrationTime + 9 * 3600000).toISOString().slice(0, 10))));
      const badges = el('div', 'guide-badges'); item.guides.forEach(g => badges.append(badge(g, false)));
      appendBroadcastBadges(badges, item.broadcasts);
      if (item.recommendationId) badges.append(el('span', 'guide-badge is-recommendation', '회원 추천'));
      main.append(badges);
      if (memberRatings) { const summary = el('span', 'card-rating'); summary.dataset.ratingId = item.id; ratingUI.renderSummary(summary, ratingCache.get(item.id)); main.append(summary); }
      main.addEventListener('click', () => selectRestaurant(item.id, true)); card.append(main, saveButton(item)); fragment.append(card);
    });
    container.append(fragment);
    state.renderedCount = end - start;
    $('list-previous').disabled = listPage === 0;
    $('load-more').disabled = listPage + 1 >= pageCount;
    $('list-page-number').textContent = (listPage + 1) + ' / ' + pageCount;
    updateResultCount();
    void loadCardRatings(state.visible.slice(start, end));
  }
  function syncPressed() {
    $('nearby').setAttribute('aria-pressed', String(nearbyOnly));
    if (!$('nearby').hasAttribute('aria-busy')) $('nearby-label').textContent = nearbyOnly ? '거리순' : '내 주변';
    $('category').value = state.category;
    $('guides').querySelectorAll('[data-guide]').forEach(button => { const active = button.dataset.guide === state.guide; button.classList.toggle('is-active', active); button.setAttribute('aria-pressed', String(active)); });
    $('saved-only').setAttribute('aria-pressed', String(state.savedOnly));
    const active = [state.region, state.guide === 'recommended' ? '회원 추천' : state.guide === 'broadcast' ? '방송' : state.guide === 'post-office' ? '우체국 추천' : PROVIDERS[state.guide], state.savedOnly ? '저장한 곳' : ''].filter(Boolean);
    $('filter-summary').textContent = active.join(' · '); $('filter-summary').hidden = !active.length;
    $('broadcast-note').hidden = state.guide !== 'broadcast';
    syncSortControls();
  }
  function renderCollections() {
    const section = $('collections'), sources = $('collection-sources');
    section.replaceChildren(); sources.replaceChildren();
    const relevant = state.collections.filter(collection => !state.guide || collection.provider === state.guide);
    section.hidden = !relevant.length;
    section.classList.toggle('is-featured', !!state.guide);
    relevant.forEach(collection => section.append(link(collection.title + ' ↗', collection.url, 'collection-title')));
    state.collections.forEach(collection => { if (collection.sourceUrl) sources.append(link((collection.sourceName || PROVIDERS[collection.provider] + ' 자료 출처') + ' ↗', collection.sourceUrl, 'collection-source')); });
  }
  function render(fit = true) {
    if (state.loading || state.loadError) return;
    const listFilters = JSON.stringify([state.region,state.category,state.guide,state.query,state.savedOnly,state.sort,nearbyOnly]);
    if (listFilters !== previousListFilters) {
      if (previousListFilters !== undefined) nearbyListPending = false;
      listPage = 0;
      previousListFilters = listFilters;
    }
    state.visible = filteredRestaurants();
    const first = state.visible[0];
    const km = first ? distanceKm(first) : null;
    window.OjjudaOutingPosition?.nearest?.(nearbyOnly && !!state.position,first?.name,Number.isFinite(km) ? '약 ' + distanceLabel(km) : '',state.position?.accuracy);
    const request = ++sortRequest;
    state.sortBusy = state.sort === 'popular' && memberRatings && state.visible.some(item => !ratingCache.has(item.id));
    state.sortError = false;
    if (state.selected && !state.visible.some(item => item.id === state.selected)) state.selected = '';
    if (state.position) {
      let message;
      if (!state.visible.some(hasCoordinates)) message = '이 조건의 식당은 위치가 확인되지 않았어요. 목록에서 주소를 확인해 주세요.';
      else if (nearbyOnly) message = '내 위치에서 가까운 맛집부터 표시해요.';
      else if (state.sort === 'distance') message = '가까운 순 · 거리 미확인 식당은 뒤에 표시';
      else message = '내 위치와의 직선거리를 함께 표시해요.';
      setLocationStatus(message, false, true);
    }
    syncPressed(); renderCollections(); renderCards(); syncMap(fit);
    if (state.sortBusy) void finishPopularitySort(request, [...state.visible], fit);
  }
  function mapIsVisible() { return state.view === 'map'; }
  function ensureMap() {
    if (map) return true;
    if (!mapIsVisible()) return false;
    if (!window.L) { $('map').replaceChildren(el('div', 'map-loading', '가게 정보에서 네이버·카카오맵을 열 수 있어요.')); mapControls.message('지도를 불러오지 못했어요.'); return false; }
    $('map').replaceChildren();
    map = window.OjjudaOutingMap.create(window.L, 'map');
    backgroundLayer = window.OjjudaOutingMap.background(window.L,map,mapControls.message);
    return true;
  }
  function syncMap(fit) {
    if (!mapIsVisible()) return;
    if (!ensureMap()) { updateResultCount(); return; }
    const located = state.visible.filter(hasCoordinates);
    if (!placePins) placePins = window.OjjudaOutingPins.create({
      map, container:$('map'),
      describe:item => ({id:item.id, title:item.name, lat:item.lat, lng:item.lng,
        detail:[item.region, item.district, item.category, item.recommendationId ? '회원 추천' : item.broadcasts.map(row => '방송 · ' + row.program).join(', ')].filter(Boolean).join(' · ')}),
      open:id => selectRestaurant(id, true)
    });
    placePins.update(located, state.selected);
    if (state.position) {
      if (!userMarker) userMarker = window.OjjudaOutingPins.locationMarker(map, state.position);
      else userMarker.setLatLng([state.position.lat, state.position.lng]);
    }
    updateResultCount();
    requestAnimationFrame(() => {
      if (!mapIsVisible()) return;
      map.invalidateSize({ animate: false });
      if (fit) {
        const filtered=state.region||state.query||state.savedOnly||state.category||state.guide;
        if (filtered) {
          const points=located.map(item=>[item.lat,item.lng]);
          if (!window.OjjudaOutingMap.fitResults(map,points)) window.OjjudaOutingMap.fitNational(map);
        } else if (state.position && state.sort==='distance') map.setView([state.position.lat,state.position.lng],10,{animate:false});
        else window.OjjudaOutingMap.fitNational(map);
      }
      backgroundLayer.show();
    });
  }
  function selectRestaurant(id, openDetail) {
    nearbyListPending = false;
    const item = state.restaurants.find(r => r.id === id); if (!item) return;
    state.selected = id;
    document.querySelectorAll('[data-restaurant-id]').forEach(card => card.classList.toggle('is-selected', card.dataset.restaurantId === id));
    if (mapIsVisible() && hasCoordinates(item)) syncMap(false);
    if (map && hasCoordinates(item) && mapIsVisible()) { map.setView([item.lat, item.lng], Math.max(map.getZoom(), 16), { animate: !reducedMotion.matches }); }
    if (openDetail) showDetail(item);
  }
  function showDetail(item) {
    if (item.recommendationId) {
      if (memberRecommendations) window.parent.postMessage({ type: 'ojjuda:restaurants:recommendations', id: item.recommendationId }, location.origin);
      return;
    }
    disposeRatingEditor();
    disposeCommentEditor();
    const content = $('detail-content'); content.replaceChildren();
    const cover = el('div', 'detail-cover'), body = el('div', 'detail-body');
    cover.append(el('p', 'detail-kicker', [item.region, item.district, item.category].filter(Boolean).join(' · ')));
    const titleRow = el('div', 'detail-title-row'), title = el('h2', '', item.name); title.id = 'detail-title'; titleRow.append(title, saveButton(item, true)); cover.append(titleRow);
    const facts = el('dl', 'detail-facts');
    facts.append(el('dt', '', '주소'), el('dd', 'detail-address', item.address || '출처에서 주소를 확인해 주세요.'));
    if (item.menu.length) facts.append(el('dt', '', '대표 메뉴'), el('dd', 'detail-menu', item.menu.join(' · ')));
    body.append(facts);
    const ratingSection = el('section', 'detail-ratings');
    if (!memberRatings) {
      ratingSection.append(el('h3', 'detail-section-label', '회원 별점'), el('p', 'rating-login-copy', '회원은 1점부터 5점까지, 0.5점 간격으로 별점을 남길 수 있어요.'));
      const login = el('a', 'rating-login-link', embedded ? '로그인하고 별점 남기기' : '회원 별점 남기기'); login.href = memberUrl(item.id, true); login.target = '_top'; ratingSection.append(login);
    }
    body.append(ratingSection);
    const commentsSection = el('section', 'detail-comments');
    body.append(commentsSection);
    if (!hasCoordinates(item)) body.append(el('p', 'coord-note', '네이버·카카오맵에서 위치 확인'));
    if (item.guides.length) body.append(el('h3', 'detail-section-label', '선정·추천 정보와 출처'));
    const sources = el('ul', 'source-list');
    item.guides.forEach(guide => {
      const yearType = guide.yearType || (guide.provider === 'post-office' ? 'publication' : guide.provider === 'blue-ribbon' ? 'edition' : 'selection');
      const yearSuffix = { edition: '년판', selection: '년 선정', publication: '년 발행', source: '년 자료', listing: '년 수록' }[yearType];
      const missingYear = { edition: '판본 연도 미확인', selection: '선정 연도 미확인', publication: '발행 연도 미확인', source: '자료 연도 미확인', listing: '수록 연도 미확인' }[yearType];
      const row = el('li', 'source-item'), heading = el('div', 'source-heading'); heading.append(badge(guide, false), el('span', 'source-year', guide.year ? guide.year + yearSuffix : missingYear));
      const checked = (guide.sourceRegisteredAt ? '자료 등록일 ' + dateLabel(guide.sourceRegisteredAt) + ' · ' : '') + (guide.sourceAsOf ? (guide.sourceDateType === 'page-modified' ? '페이지 수정 ' : '자료 기준 ') + guide.sourceAsOf.replaceAll('-', '.') + ' · ' : '') + '출처 확인일 ' + dateLabel(guide.verifiedAt);
      row.append(heading);
      if (guide.selectionCriteria) row.append(el('p', 'source-criteria', guide.selectionCriteria));
      row.append(el('p', 'source-verified', checked), link(guide.sourceName + ' ↗', guide.sourceUrl, 'source-link')); sources.append(row);
      if (guide.sourceRegisteredAt && guide.sourceRegistrationUrl !== guide.sourceUrl) row.append(link('자료 등록일 출처 ↗', guide.sourceRegistrationUrl, 'source-link'));
    });
    if (hasCoordinates(item) && item.coordinateSource) {
      const coordinateRow = el('li', 'coordinate-source');
      coordinateRow.append(link('위치 출처: ' + item.coordinateSource.name + ' ↗', item.coordinateSource.url, 'coordinate-source-link'));
      sources.append(coordinateRow);
    }
    if (sources.childElementCount) body.append(sources);
    if (item.broadcasts.length) {
      const section = el('section', 'broadcast-sources'), broadcastSources = el('ul', 'source-list');
      section.append(el('h3', 'detail-section-label', '방송 출연'));
      item.broadcasts.forEach(broadcast => {
        const row = el('li', 'source-item'), heading = el('div', 'source-heading');
        heading.append(el('span', 'guide-badge is-broadcast', broadcast.program));
        const airing = [broadcast.broadcaster, broadcast.episode, broadcast.airedAt ? dateLabel(broadcast.airedAt) + ' 방영' : '방영일 미확인'].filter(Boolean).join(' · ');
        row.append(heading, el('p', 'broadcast-airing', airing), el('p', 'source-verified', '출처 확인일 ' + dateLabel(broadcast.verifiedAt)), link(broadcast.sourceName + ' ↗', broadcast.sourceUrl, 'source-link'));
        broadcastSources.append(row);
      });
      section.append(broadcastSources); body.append(section);
    }
    body.append(el('p', 'detail-note', '선정·추천·방송 소개 당시와 현재 영업 상태는 다를 수 있어요. 메뉴·가격·영업시간은 방문 전 가게에서 확인해 주세요.'));
    const query = encodeURIComponent([item.name, item.address].filter(Boolean).join(' ')), links = el('div', 'detail-links');
    links.append(link('네이버지도 ↗', 'https://map.naver.com/p/search/' + query), link('카카오맵 ↗', 'https://map.kakao.com/link/search/' + query));
    const route = hasCoordinates(item) ? 'https://map.kakao.com/link/to/' + encodeURIComponent(item.name) + ',' + item.lat + ',' + item.lng : 'https://map.kakao.com/link/search/' + query;
    links.append(link(hasCoordinates(item) ? '길찾기 ↗' : '주소로 길찾기 검색 ↗', route, 'route-link')); body.append(links);
    content.append(cover, body);
    if (!$('detail').open) $('detail').showModal();
    if (memberRatings) ratingEditor = ratingUI.mountEditor(ratingSection, {
      name: item.name,
      load: async () => {
        const version = ratingVersions.get(item.id) || 0;
        const rows = await requestRating('summary', { ids: [item.id] });
        const summary = Array.isArray(rows) && rows.find(row => row.id === item.id);
        if (!summary) throw new Error('별점을 불러오지 못했어요.');
        if ($('detail').open && state.selected === item.id && ratingSection.isConnected && version === (ratingVersions.get(item.id) || 0)) updateRating(summary);
        return summary;
      },
      save: async score => requestRating('save', { id: item.id, score }),
      isCurrent: () => $('detail').open && state.selected === item.id && ratingSection.isConnected,
      onChange: summary => { ratingVersions.set(item.id, (ratingVersions.get(item.id) || 0) + 1); updateRating(summary); if (state.sort === 'popular') render(false); }
    });
    if (memberComments) commentEditor = commentsUI.mountEditor(commentsSection, {
      name: item.name, canPost: canComment, loginHref: memberUrl(item.id, true),
      load: offset => requestComment('list', { id: item.id, offset }),
      save: (comment, file) => requestComment('save', { id: item.id, body: comment, file }),
      remove: commentId => requestComment('delete', { id: item.id, commentId }),
      isCurrent: () => $('detail').open && state.selected === item.id && commentsSection.isConnected
    });
    else {
      commentsSection.append(el('h3', 'detail-section-label', '댓글 · 사진'));
      const open = el('button', 'orc-login', '오쭈다 라운지에서 이야기 보기');
      open.type = 'button'; open.addEventListener('click', () => window.top.location.assign(memberUrl(item.id)));
      commentsSection.append(open);
    }
    $('close-detail').focus({ preventScroll: true });
  }
  function setView(view, persist = false) {
    if (persist) nearbyListPending = false;
    state.view = view; $('workspace').dataset.view = view;
    $('location-list').hidden = $('choose-region').hidden || view === 'list';
    if (view === 'list') backgroundLayer?.hide();
    $('show-map').setAttribute('aria-pressed', String(view === 'map')); $('show-list').setAttribute('aria-pressed', String(view === 'list'));
    if (persist) { try { localStorage.setItem(VIEW_KEY, view); } catch {} }
    updateResultCount();
    if (view === 'map' && !state.loading && !state.loadError) syncMap(true);
  }
  function resetFilters() {
    nearbyListPending = false; nearbyOnly = false;
    clearTimeout(searchTimer); state.category = ''; state.guide = ''; state.region = ''; state.query = ''; state.savedOnly = false; state.selected = '';
    $('search').value = ''; $('region').value = '';
    announce(''); render(true);
  }
  async function loadPublicCatalog(fetch, requestOptions = {}, selectRow = (_source, normalized) => normalized) {
    const [response, supplementResponse, seoulResponse, northeastResponse, southwestResponse, southeastResponse, incheonResponse, incheonBResponse, gyeonggiResponse, seongnamResponse, goyangPajuResponse, bucheonGimpoResponse, gyeonggiSlot12Response, gyeonggiSlot13Response, guriSlot15Response, slot17Response, slot18Response, slot19Response, slot20Response, slot21Response, slot23Response, slot25Response, slot26Response, slot27Response, slot28Response, slot30Response, slot32Response, slot33Response, slot34Response, slot36Response, slot37Response, slot38Response, slot39Response, slot41MapResponse, slot44Response, slot45LocationResponse, slot47JejuResponse, slot48SeogwipoResponse, slot49GyeonggiResponse, slot50GangwonResponse, slot51ChungbukResponse, slot52ChungnamResponse, slot53JeonbukResponse, slot55GyeongbukResponse, slot56GyeongnamResponse, slot57JejuResponse, slot59Response, slot61Response, slot62Response, slot63Response, slot64Response, slot65Response, slot66Response, slot68Response, slot69Response, slot70Response, slot71Response, slot74Response, slot75Response, slot77Response, slot80Response, slot81Response, slot83Response, candidateUpdateResponse, slot58JungguResponse, slot58YeonsuResponse] = await Promise.all([
      fetch('./restaurants.json?v=20261229-c2s58', requestOptions),
      fetch('./official-ulsan-tourism.json?v=20261105-restaurants-seoul1', requestOptions),
      fetch('./official-seoul-blue-ribbon.json?v=20261108-restaurants-slot58-seoulblue-2', requestOptions),
      fetch('./official-seoul-visitseoul-northeast.json?v=20261109-restaurants-c2s02-seoulblue1-loc4', requestOptions),
      fetch('./official-seoul-visitseoul-southwest.json?v=20261109-restaurants-c2s04-seoul-locations3', requestOptions),
      fetch('./official-seoul-visitseoul-southeast.json?v=20261109-restaurants-c2s05-gwanak-location1', requestOptions),
       fetch('./official-incheon-itour-slot06.json?v=20261213-inc15', requestOptions),
      fetch('./official-incheon-itour-slot07.json?v=20261213-inc15', requestOptions),
      fetch('./official-gyeonggi-oldshops-slot08.json?v=20261109-restaurants-c2s08-suwon-hwaseong-loc5', requestOptions),
      fetch('./official-seongnam-hipstores-slot09.json?v=20261106-restaurants-seongnam-slot09-1', requestOptions),
      fetch('./official-goyang-paju-slot10.json?v=20261106-restaurants-goyang-paju-slot10-1', requestOptions),
      fetch('./official-bucheon-gimpo-slot11.json?v=20261106-restaurants-slot11-extra1', requestOptions),
      fetch('./official-gyeonggi-slot12.json?v=20261106-restaurants-slot12-1', requestOptions),
      fetch('./official-gyeonggi-slot13.json?v=20261106-restaurants-slot13-1', requestOptions),
      fetch('./official-guri-slot15.json?v=20261107-restaurants-slot49-guri26-7', requestOptions),
      fetch('./official-gyeonggi-slot17.json?v=20261106-restaurants-slot17-1', requestOptions),
      fetch('./official-gangwon-slot18.json?v=20261110-restaurants-c2s18-chuncheon4-wonju1-loc6', requestOptions),
      fetch('./official-gangwon-slot19.json?v=20261110-restaurants-c2s19-donghae-loc3', requestOptions),
       fetch('./official-gangwon-slot20.json?v=20261110-restaurants-c2s20-sokcho17-taebaek7-loc4', requestOptions),
      fetch('./official-daejeon-slot21.json?v=20261216-candidates69', requestOptions),
      fetch('./official-chungbuk-slot23.json?v=20261110-restaurants-c2s24-chungju-jecheon-loc9', requestOptions),
      fetch('./official-chungnam-slot25.json?v=20261215-candidates1', requestOptions),
      fetch('./official-chungnam-slot26.json?v=20261110-restaurants-c2s26-gyeryong-tourism3', requestOptions),
      fetch('./official-chungnam-slot27.json?v=20261110-restaurants-c2s27-chungnam6', requestOptions),
      fetch('./official-gwangju-slot28.json?v=20261215-candidates1', requestOptions),
      fetch('./official-jeonbuk-slot30.json?v=20261110-restaurants-c2s30-jeonbuk8', requestOptions),
      fetch('./official-mokpo-naju-slot32.json?v=20261215-candidates1', requestOptions),
      fetch('./official-daegu-slot33.json?v=20261110-restaurants-c2s33-daegu4', requestOptions),
      fetch('./official-daegu-slot34.json?v=20261107-restaurants-slot34-1', requestOptions),
      fetch('./official-gyeongbuk-slot36.json?v=20261110-restaurants-c2s36-pohang6', requestOptions),
      fetch('./official-gyeongbuk-slot37.json?v=20261110-restaurants-c2s37-location2', requestOptions),
      fetch('./official-gyeongbuk-slot38.json?v=20261110-restaurants-c2s38-sangju4-map2', requestOptions),
      fetch('./official-busan-slot39.json?v=20261213-geo63', requestOptions),
      fetch('./official-busan-slot41-michelin-map.json?v=20261107-restaurants-slot41-map1', requestOptions),
      fetch('./official-gyeongnam-slot44.json?v=20261216-candidates69', requestOptions),
      fetch('./official-gyeongnam-slot45-locations.json?v=20261107-restaurants-slot45-loc1', requestOptions),
      fetch('./official-jeju-slot47-locations.json?v=20261107-restaurants-slot47-jeju-loc4', requestOptions),
      fetch('./official-jeju-slot48-locations.json?v=20261107-restaurants-slot48-seogwipo-loc6', requestOptions),
      fetch('./official-gyeonggi-slot49.json?v=20261107-restaurants-slot49-guri26-7', requestOptions),
      fetch('./official-gangwon-slot50.json?v=20261107-restaurants-slot50-gangwon-5', requestOptions),
      fetch('./official-chungbuk-slot51.json?v=20261107-restaurants-slot51-chungbuk-6', requestOptions),
      fetch('./official-chungnam-slot52.json?v=20261125-restaurants-c2s52-chungnam-tv2-enrich1', requestOptions),
      fetch('./official-jeonbuk-slot53.json?v=20261208-restaurants-c2s53-gunsan2', requestOptions),
      fetch('./official-gyeongbuk-slot55.json?v=20261214-restaurants-c2s55-gumi-yeongju', requestOptions),
      fetch('./official-gyeongnam-slot56.json?v=20261216-c2s56', requestOptions),
      fetch('./official-jeju-slot57.json?v=20261217-restaurants-c2s57', requestOptions),
      fetch('./official-busan-daegu-ulsan-slot59.json?v=20261108-restaurants-slot59-bdu6', requestOptions),
       fetch('./official-incheon-islands-slot61.json?v=20261108-restaurants-slot61-islands4', requestOptions),
      fetch('./official-daegu-slot62.json?v=20261108-restaurants-slot62-dalseong5', requestOptions),
      fetch('./official-busan-ulsan-slot63.json?v=20261108-restaurants-slot63-gijang-ulju3', requestOptions),
      fetch('./official-gyeonggi-slot64.json?v=20261108-restaurants-slot64-gyeonggi10', requestOptions),
      fetch('./official-gangwon-slot65.json?v=20261108-restaurants-slot65-hongcheon7', requestOptions),
      fetch('./official-gangwon-slot66.json?v=20261108-restaurants-slot66-gangwon23', requestOptions),
      fetch('./official-chungbuk-slot68.json?v=20261108-restaurants-slot68-yeongdong5', requestOptions),
      fetch('./official-chungbuk-slot69.json?v=20261108-restaurants-slot69-chungbuk17', requestOptions),
      fetch('./official-chungnam-slot70.json?v=20261108-restaurants-slot70-geumsan19', requestOptions),
      fetch('./official-chungnam-slot71.json?v=20261108-restaurants-slot71-taean12-yesan12', requestOptions),
      fetch('./official-jeonnam-slot74.json?v=20261108-restaurants-slot74-gokseong10', requestOptions),
      fetch('./official-jeonnam-slot75.json?v=20261108-restaurants-slot75-address3', requestOptions),
      fetch('./official-jeonnam-slot77.json?v=20261108-restaurants-c1s77-muan22', requestOptions),
      fetch('./official-gyeongbuk-slot80.json?v=20261109-restaurants-c1s80-seongju29', requestOptions),
      fetch('./official-gyeongbuk-slot81.json?v=20261109-restaurants-c1s81-yecheon18', requestOptions),
      fetch('./official-gyeongnam-slot83.json?v=20261109-restaurants-c1s83-gyeongnam17', requestOptions),
      fetch('./official-candidate-updates-20261217.json?v=20261230-candidates113', requestOptions),
      fetch('./official-seoul-junggu-slot58.json?v=20261228-c2s58-junggu16', requestOptions),
      fetch('./official-incheon-daegu-slot58-59.json?v=20261229-c2s58', requestOptions)
    ]);
    if (!response.ok || !supplementResponse.ok || !seoulResponse.ok || !northeastResponse.ok || !southwestResponse.ok || !southeastResponse.ok || !incheonResponse.ok || !incheonBResponse.ok || !gyeonggiResponse.ok || !seongnamResponse.ok || !goyangPajuResponse.ok || !bucheonGimpoResponse.ok || !gyeonggiSlot12Response.ok || !gyeonggiSlot13Response.ok || !guriSlot15Response.ok || !slot17Response.ok || !slot18Response.ok || !slot19Response.ok || !slot20Response.ok || !slot21Response.ok || !slot23Response.ok || !slot25Response.ok || !slot26Response.ok || !slot27Response.ok || !slot28Response.ok || !slot30Response.ok || !slot32Response.ok || !slot33Response.ok || !slot34Response.ok || !slot36Response.ok || !slot37Response.ok || !slot38Response.ok || !slot39Response.ok) throw new Error('Catalog HTTP ' + response.status + '/' + supplementResponse.status + '/' + seoulResponse.status + '/' + northeastResponse.status + '/' + southwestResponse.status + '/' + southeastResponse.status + '/' + incheonResponse.status + '/' + incheonBResponse.status + '/' + gyeonggiResponse.status + '/' + seongnamResponse.status + '/' + goyangPajuResponse.status + '/' + bucheonGimpoResponse.status + '/' + gyeonggiSlot12Response.status + '/' + gyeonggiSlot13Response.status + '/' + guriSlot15Response.status + '/' + slot17Response.status + '/' + slot18Response.status + '/' + slot19Response.status + '/' + slot20Response.status + '/' + slot21Response.status + '/' + slot23Response.status + '/' + slot25Response.status + '/' + slot26Response.status + '/' + slot27Response.status + '/' + slot28Response.status + '/' + slot30Response.status + '/' + slot32Response.status + '/' + slot36Response.status + '/' + slot37Response.status + '/' + slot38Response.status + '/' + slot39Response.status);
    if (!slot41MapResponse.ok) throw new Error('Official Michelin map enrichment HTTP ' + slot41MapResponse.status);
    if (!slot44Response.ok) throw new Error('Official Gyeongnam listing HTTP ' + slot44Response.status);
     if (!slot45LocationResponse.ok) throw new Error('Verified Tongyeong location HTTP ' + slot45LocationResponse.status);
    if (!slot47JejuResponse.ok) throw new Error('Verified Jeju location HTTP ' + slot47JejuResponse.status);
    if (!slot48SeogwipoResponse.ok) throw new Error('Verified Seogwipo location HTTP ' + slot48SeogwipoResponse.status);
    if (!slot49GyeonggiResponse.ok) throw new Error('Official Gyeonggi guide HTTP ' + slot49GyeonggiResponse.status);
    if (!slot50GangwonResponse.ok) throw new Error('Official Gangwon guide HTTP ' + slot50GangwonResponse.status);
    if (!slot51ChungbukResponse.ok) throw new Error('Official Chungbuk guide HTTP ' + slot51ChungbukResponse.status);
    if (!slot52ChungnamResponse.ok) throw new Error('Official Chungnam selections HTTP ' + slot52ChungnamResponse.status);
    if (!slot53JeonbukResponse.ok) throw new Error('Official Gunsan selections HTTP ' + slot53JeonbukResponse.status);
     if (!slot55GyeongbukResponse.ok) throw new Error('Official Gyeongbuk HTTP ' + slot55GyeongbukResponse.status);
    if (!slot56GyeongnamResponse.ok) throw new Error('Official Gyeongnam slot56 HTTP ' + slot56GyeongnamResponse.status);
    if (!slot57JejuResponse.ok) throw new Error('Official Jeju slot57 HTTP ' + slot57JejuResponse.status);
     if (!slot59Response.ok) throw new Error('Official slot59 HTTP ' + slot59Response.status);
     if (!slot61Response.ok) throw new Error('Official Incheon islands slot61 HTTP ' + slot61Response.status);
    if (!slot62Response.ok) throw new Error('Official Daegu slot62 HTTP ' + slot62Response.status);
    if (!slot63Response.ok) throw new Error('Official Busan Ulsan slot63 HTTP ' + slot63Response.status);
    if (!slot64Response.ok) throw new Error('Official Gyeonggi slot64 HTTP ' + slot64Response.status);
     if (!slot65Response.ok) throw new Error('Official Gangwon slot65 HTTP ' + slot65Response.status);
    if (!slot66Response.ok) throw new Error('Official Gangwon slot66 HTTP ' + slot66Response.status);
    if (!slot68Response.ok) throw new Error('Official Chungbuk slot68 HTTP ' + slot68Response.status);
    if (!slot69Response.ok) throw new Error('Official Chungbuk slot69 HTTP ' + slot69Response.status);
    if (!slot70Response.ok) throw new Error('Official Chungnam slot70 HTTP ' + slot70Response.status);
    if (!slot71Response.ok) throw new Error('Official Chungnam slot71 HTTP ' + slot71Response.status);
    if (!slot74Response.ok) throw new Error('Official Jeonnam slot74 HTTP ' + slot74Response.status);
    if (!slot75Response.ok) throw new Error('Official Jeonnam slot75 HTTP ' + slot75Response.status);
    if (!slot77Response.ok) throw new Error('Official Jeonnam slot77 HTTP ' + slot77Response.status);
    if (!slot80Response.ok) throw new Error('Official Gyeongbuk slot80 HTTP ' + slot80Response.status);
     if (!slot81Response.ok) throw new Error('Official Gyeongbuk slot81 HTTP ' + slot81Response.status);
    if (!slot83Response.ok) throw new Error('Official Gyeongnam slot83 HTTP ' + slot83Response.status);
    const slot41Map = await slot41MapResponse.json();
    const slot44 = await slot44Response.json();
     const slot45Locations = await slot45LocationResponse.json();
    const slot47Jeju = await slot47JejuResponse.json();
    const slot48Seogwipo = await slot48SeogwipoResponse.json();
    const slot49Gyeonggi = await slot49GyeonggiResponse.json();
    const slot50Gangwon = await slot50GangwonResponse.json();
    const slot51Chungbuk = await slot51ChungbukResponse.json();
    const slot52Chungnam = await slot52ChungnamResponse.json();
    const slot53Jeonbuk = await slot53JeonbukResponse.json();
     const slot55Gyeongbuk = await slot55GyeongbukResponse.json();
    const slot56Gyeongnam = await slot56GyeongnamResponse.json();
    const slot57Jeju = await slot57JejuResponse.json();
     const slot59 = await slot59Response.json();
     const slot61 = await slot61Response.json();
    const slot62 = await slot62Response.json();
    const slot63 = await slot63Response.json();
    const slot64 = await slot64Response.json();
     const slot65 = await slot65Response.json();
    const slot66 = await slot66Response.json();
    const slot68 = await slot68Response.json();
    const slot69 = await slot69Response.json();
    const slot70 = await slot70Response.json();
    const slot71 = await slot71Response.json();
    const slot74 = await slot74Response.json();
    const slot75 = await slot75Response.json();
    const slot77 = await slot77Response.json();
    const slot80 = await slot80Response.json();
     const slot81 = await slot81Response.json();
    const slot83 = await slot83Response.json();
    if (!candidateUpdateResponse.ok) throw new Error('Official candidate update HTTP ' + candidateUpdateResponse.status);
    const candidateUpdate = await candidateUpdateResponse.json();
    if (!slot58JungguResponse.ok) throw new Error('Official Junggu slot58 HTTP ' + slot58JungguResponse.status);
    const slot58Junggu = await slot58JungguResponse.json();
    if (!slot58YeonsuResponse.ok) throw new Error('Official Yeonsu/Daegu HTTP ' + slot58YeonsuResponse.status);
    const slot58Yeonsu = await slot58YeonsuResponse.json();
    if (!slot58Yeonsu || !Array.isArray(slot58Yeonsu.restaurants) || !slot58Yeonsu.restaurants.every(row => row && row.id && row.name && ['인천','대구'].includes(row.region) && row.district && row.address && Array.isArray(row.guides) && row.guides.some(g => g.provider === 'local-guide' && safeHttps(g.sourceUrl)))) throw new Error('Invalid official Yeonsu/Daegu listings');
    if (!slot58Junggu || slot58Junggu.cycle !== 2 || slot58Junggu.slot !== 58 || !Array.isArray(slot58Junggu.restaurants) || !slot58Junggu.restaurants.every(row => row && row.id && row.name && row.region === '서울' && row.district === '중구' && row.address && Array.isArray(row.guides) && row.guides.some(g => g.provider === 'local-guide' && safeHttps(g.sourceUrl)))) throw new Error('Invalid official Junggu slot58 listings');
    if (!candidateUpdate || !Array.isArray(candidateUpdate.restaurants) || !candidateUpdate.restaurants.every(row => row && row.id && row.name && row.address && row.lat === null && row.lng === null && Array.isArray(row.guides) && row.guides.some(g => g.provider === 'local-guide' && safeHttps(g.sourceUrl)))) throw new Error('Invalid official candidate update');
    const [data, supplement, seoul, northeast, southwest, southeast, incheon, incheonB, gyeonggi, seongnam, goyangPaju, bucheonGimpo, gyeonggiSlot12, gyeonggiSlot13, guriSlot15, slot17, slot18, slot19, slot20, slot21, slot23, slot25, slot26, slot27, slot28, slot30, slot32, slot33, slot34, slot36, slot37, slot38, slot39] = await Promise.all([response.json(), supplementResponse.json(), seoulResponse.json(), northeastResponse.json(), southwestResponse.json(), southeastResponse.json(), incheonResponse.json(), incheonBResponse.json(), gyeonggiResponse.json(), seongnamResponse.json(), goyangPajuResponse.json(), bucheonGimpoResponse.json(), gyeonggiSlot12Response.json(), gyeonggiSlot13Response.json(), guriSlot15Response.json(), slot17Response.json(), slot18Response.json(), slot19Response.json(), slot20Response.json(), slot21Response.json(), slot23Response.json(), slot25Response.json(), slot26Response.json(), slot27Response.json(), slot28Response.json(), slot30Response.json(), slot32Response.json(), slot33Response.json(), slot34Response.json(), slot36Response.json(), slot37Response.json(), slot38Response.json(), slot39Response.json()]);
    if (!data || !Array.isArray(data.restaurants) || !supplement || !Array.isArray(supplement.restaurants) || !seoul || !Array.isArray(seoul.restaurants) || !northeast || !Array.isArray(northeast.restaurants) || !southwest || !Array.isArray(southwest.restaurants) || !southeast || !Array.isArray(southeast.restaurants) || !incheon || !Array.isArray(incheon.restaurants) || !incheonB || !Array.isArray(incheonB.restaurants) || !gyeonggi || !Array.isArray(gyeonggi.restaurants) || !seongnam || !Array.isArray(seongnam.restaurants) || !goyangPaju || !Array.isArray(goyangPaju.restaurants) || !bucheonGimpo || !Array.isArray(bucheonGimpo.restaurants) || !Array.isArray(bucheonGimpo.enrichments) || !gyeonggiSlot12 || !Array.isArray(gyeonggiSlot12.restaurants) || !gyeonggiSlot13 || !Array.isArray(gyeonggiSlot13.restaurants) || !guriSlot15 || !Array.isArray(guriSlot15.restaurants) || !slot17 || !Array.isArray(slot17.restaurants) || !slot18 || !Array.isArray(slot18.restaurants) || !slot19 || !Array.isArray(slot19.restaurants) || !slot20 || !Array.isArray(slot20.restaurants) || !slot21 || !Array.isArray(slot21.restaurants) || !Array.isArray(slot21.guideEnrichments) || !slot23 || !Array.isArray(slot23.restaurants) || !slot25 || !Array.isArray(slot25.restaurants) || !slot26 || !Array.isArray(slot26.restaurants) || !slot27 || !Array.isArray(slot27.restaurants) || !slot28 || !Array.isArray(slot28.restaurants) || !slot30 || !Array.isArray(slot30.restaurants) || !slot32 || !Array.isArray(slot32.restaurants) || !slot33 || !Array.isArray(slot33.restaurants) || !slot34 || !Array.isArray(slot34.restaurants) || !slot36 || !Array.isArray(slot36.restaurants) || !slot37 || !Array.isArray(slot37.restaurants) || !slot38 || !Array.isArray(slot38.restaurants) || !slot39 || !Array.isArray(slot39.restaurants)) throw new Error('Invalid dataset');
    if (!slot41Map || !Array.isArray(slot41Map.locationEnrichments) || slot41Map.locationEnrichments.length > 50) throw new Error('Invalid official Michelin map enrichments');
    if (!slot44 || !Array.isArray(slot44.restaurants) || !Array.isArray(slot44.locationEnrichments) || slot44.restaurants.length > 30 || slot44.locationEnrichments.length > 20) throw new Error('Invalid Gyeongnam source data');
     if (!slot45Locations || !Array.isArray(slot45Locations.restaurants) || slot45Locations.restaurants.length !== 0 || !Array.isArray(slot45Locations.locationEnrichments) || slot45Locations.locationEnrichments.length > 20) throw new Error('Invalid Gyeongnam position audit');
    if (!slot47Jeju || !Array.isArray(slot47Jeju.restaurants) || slot47Jeju.restaurants.length !== 0 || !Array.isArray(slot47Jeju.locationEnrichments) || slot47Jeju.locationEnrichments.length > 20) throw new Error('Invalid Jeju official location audit');
    if (!slot48Seogwipo || !Array.isArray(slot48Seogwipo.restaurants) || slot48Seogwipo.restaurants.length !== 0 || !Array.isArray(slot48Seogwipo.locationEnrichments) || slot48Seogwipo.locationEnrichments.length > 20) throw new Error('Invalid Seogwipo official location audit');
    if (!slot49Gyeonggi || !Array.isArray(slot49Gyeonggi.restaurants) || slot49Gyeonggi.restaurants.length > 20) throw new Error('Invalid official Gyeonggi restaurant list');
    if (!slot50Gangwon || !Array.isArray(slot50Gangwon.restaurants) || slot50Gangwon.restaurants.length > 20) throw new Error('Invalid official Gangwon restaurant list');
    if (!slot51Chungbuk || !Array.isArray(slot51Chungbuk.restaurants) || slot51Chungbuk.restaurants.length > 20) throw new Error('Invalid official Chungbuk restaurant list');
    if (!slot52Chungnam || !Array.isArray(slot52Chungnam.restaurants) || slot52Chungnam.restaurants.length > 20) throw new Error('Invalid official Chungnam selections');
    if (!slot53Jeonbuk || slot53Jeonbuk.cycle !== 2 || slot53Jeonbuk.slot !== 53 || !Array.isArray(slot53Jeonbuk.restaurants) || slot53Jeonbuk.restaurants.length !== 2 || !slot53Jeonbuk.restaurants.every(x => x.region === '전북' && x.district === '군산시' && x.lat === null && x.lng === null && x.guides?.some(g => g.provider === 'local-guide' && g.year === 2026 && g.sourceUrl === 'https://www.gunsan.go.kr/tour/m2554'))) throw new Error('Invalid Gunsan official listings');
     if (!slot55Gyeongbuk || !Array.isArray(slot55Gyeongbuk.restaurants) || slot55Gyeongbuk.restaurants.length > 20) throw new Error('Invalid official Gyeongbuk data');
    if (!slot56Gyeongnam || !Array.isArray(slot56Gyeongnam.restaurants) || slot56Gyeongnam.restaurants.length > 20) throw new Error('Invalid official Gyeongnam slot56 data');
    if (!slot57Jeju || !Array.isArray(slot57Jeju.restaurants) || slot57Jeju.restaurants.length > 20 || !Array.isArray(slot57Jeju.locationEnrichments) || slot57Jeju.locationEnrichments.length > 10) throw new Error('Invalid official Jeju slot57 data');
     if (!slot59 || !Array.isArray(slot59.restaurants) || slot59.restaurants.length > 20) throw new Error('Invalid official slot59 data');
     if (!slot61 || !Array.isArray(slot61.restaurants) || slot61.restaurants.length > 20 || (slot61.addressEnrichments !== undefined && !Array.isArray(slot61.addressEnrichments)) || (Array.isArray(slot61.addressEnrichments) && slot61.addressEnrichments.length > 5)) throw new Error('Invalid Incheon islands slot61 data');
    if (!slot62 || !Array.isArray(slot62.restaurants) || slot62.restaurants.length > 15) throw new Error('Invalid Daegu slot62 data');
    if (!slot63 || !Array.isArray(slot63.restaurants) || slot63.restaurants.length > 15 || !Array.isArray(slot63.addressEnrichments) || slot63.addressEnrichments.length > 5) throw new Error('Invalid official Busan Ulsan slot63 data');
    if (!slot64 || !Array.isArray(slot64.restaurants) || slot64.restaurants.length > 15) throw new Error('Invalid Gyeonggi slot64 data');
     if (!slot65 || !Array.isArray(slot65.restaurants) || slot65.restaurants.length > 15) throw new Error('Invalid Gangwon slot65 data');
    if (!slot66 || !Array.isArray(slot66.restaurants) || slot66.restaurants.length > 30) throw new Error('Invalid Gangwon slot66 data');
    if (!slot68 || !Array.isArray(slot68.restaurants) || slot68.restaurants.length > 30 || !Array.isArray(slot68.guideEnrichments) || slot68.guideEnrichments.length > 30) throw new Error('Invalid Chungbuk slot68 data');
    if (!slot69 || !Array.isArray(slot69.restaurants) || slot69.restaurants.length > 25) throw new Error('Invalid Chungbuk slot69 data');
    if (!slot70 || !Array.isArray(slot70.restaurants) || slot70.restaurants.length !== 19 || !Array.isArray(slot70.guideEnrichments) || slot70.guideEnrichments.length !== 1) throw new Error('Invalid Chungnam slot70 data');
    if (!slot71 || slot71.cycle !== 1 || slot71.slot !== 71 || !Array.isArray(slot71.restaurants) || slot71.restaurants.length !== 24 || !slot71.restaurants.every(row => row.lat === null && row.lng === null && Array.isArray(row.guides) && row.guides.some(g => g.provider === 'local-guide' && g.status === 'official_listing'))) throw new Error('Invalid Chungnam slot71 data');
    if (!slot74 || slot74.cycle !== 1 || slot74.slot !== 74 || !Array.isArray(slot74.restaurants) || slot74.restaurants.length !== 10 || !Array.isArray(slot74.guideEnrichments) || slot74.guideEnrichments.length !== 3 || !slot74.restaurants.every(row => row.lat === null && row.lng === null && row.region === '전남' && row.district === '곡성군')) throw new Error('Invalid Jeonnam slot74 official data');
    if (!slot75 || slot75.cycle !== 1 || slot75.slot !== 75 || !Array.isArray(slot75.restaurants) || slot75.restaurants.length !== 34 || !Array.isArray(slot75.guideEnrichments) || slot75.guideEnrichments.length !== 7 || !slot75.restaurants.every(x => x.region === '전남' && ['고흥군','보성군','화순군'].includes(x.district) && x.lat === null && x.lng === null && Array.isArray(x.guides) && x.guides.some(g => g.provider === 'local-guide' && g.status === 'official_listing'))) throw new Error('Invalid Jeonnam slot75 data');
    if (slot75.addressEnrichments !== undefined && (!Array.isArray(slot75.addressEnrichments) || slot75.addressEnrichments.length > 3)) throw new Error('Invalid Hwasun address corrections');
    if (!slot77 || slot77.cycle !== 1 || slot77.slot !== 77 || !Array.isArray(slot77.restaurants) || slot77.restaurants.length !== 22 || !Array.isArray(slot77.guideEnrichments) || slot77.guideEnrichments.length !== 4 || !slot77.restaurants.every(x => x.region === '전남' && x.district === '무안군' && x.lat === null && x.lng === null && Array.isArray(x.guides) && x.guides.some(g => g.provider === 'local-guide' && g.year === 2025 && g.status === 'historical_selection'))) throw new Error('Invalid Jeonnam slot77 data');
    if (!slot80 || slot80.cycle !== 1 || slot80.slot !== 80 || !Array.isArray(slot80.restaurants) || slot80.restaurants.length !== 29 || !Array.isArray(slot80.guideEnrichments) || slot80.guideEnrichments.length !== 2 || !slot80.restaurants.every(x => x.region === '경북' && x.district === '성주군' && x.lat === null && x.lng === null && x.guides?.some(g => g.provider === 'local-guide' && g.sourceUrl === 'https://sj.go.kr/tour/page.do?mnu_uid=3924'))) throw new Error('Invalid Seongju slot80 official data');
    if (!slot81 || slot81.cycle !== 1 || slot81.slot !== 81 || !Array.isArray(slot81.restaurants) || slot81.restaurants.length !== 18 || !Array.isArray(slot81.guideEnrichments) || slot81.guideEnrichments.length !== 6 || !slot81.restaurants.every(x => x.region === '경북' && x.district === '예천군' && x.lat === null && x.lng === null && x.guides?.some(g => g.provider === 'local-guide' && g.year === null && g.yearType === 'listing' && g.sourceUrl.startsWith('https://ycg.kr/open.content/tour/guide/food.lodging/food/fine.restaurant/')))) throw new Error('Invalid Yechon slot81 official listings');
    if (!slot83 || slot83.cycle !== 1 || slot83.slot !== 83 || !Array.isArray(slot83.restaurants) || slot83.restaurants.length !== 17 || !slot83.restaurants.every(x => x.region === '경남' && ['남해군', '하동군', '산청군'].includes(x.district) && x.lat === null && x.lng === null && x.guides?.some(g => g.provider === 'local-guide' && g.year === null && g.yearType === 'listing' && g.sourceUrl.startsWith('https://')))) throw new Error('Invalid Gyeongnam slot83 official data');
    // Combine independently sourced municipal lists without changing member recommendation records.
    const combined = [...data.restaurants];
    const knownIds = new Set(combined.map(item => item.id));
    const identity = item => [item.region, item.name, item.address].map(v => String(v || '').replace(/\s+/g, '').toLowerCase()).join('|');
    const knownPlaces = new Set(combined.map(identity));
    for (const item of [...supplement.restaurants, ...seoul.restaurants, ...northeast.restaurants, ...southwest.restaurants, ...southeast.restaurants, ...incheon.restaurants, ...incheonB.restaurants, ...gyeonggi.restaurants, ...seongnam.restaurants, ...goyangPaju.restaurants, ...bucheonGimpo.restaurants, ...gyeonggiSlot12.restaurants, ...gyeonggiSlot13.restaurants, ...guriSlot15.restaurants, ...slot17.restaurants, ...slot18.restaurants, ...slot19.restaurants, ...slot20.restaurants, ...slot21.restaurants, ...slot23.restaurants, ...slot25.restaurants, ...slot26.restaurants, ...slot27.restaurants, ...slot28.restaurants, ...slot30.restaurants, ...slot32.restaurants, ...slot33.restaurants, ...slot34.restaurants, ...slot36.restaurants, ...slot37.restaurants, ...slot38.restaurants, ...slot39.restaurants, ...slot44.restaurants, ...slot49Gyeonggi.restaurants, ...slot50Gangwon.restaurants, ...slot51Chungbuk.restaurants, ...slot52Chungnam.restaurants, ...slot53Jeonbuk.restaurants, ...slot55Gyeongbuk.restaurants, ...slot56Gyeongnam.restaurants, ...slot57Jeju.restaurants, ...slot59.restaurants, ...slot61.restaurants, ...slot62.restaurants, ...slot63.restaurants, ...slot64.restaurants, ...slot65.restaurants, ...slot66.restaurants, ...slot68.restaurants, ...slot69.restaurants, ...slot70.restaurants, ...slot71.restaurants, ...slot74.restaurants, ...slot75.restaurants, ...slot77.restaurants, ...slot80.restaurants, ...slot81.restaurants, ...slot83.restaurants, ...candidateUpdate.restaurants, ...slot58Junggu.restaurants, ...slot58Yeonsu.restaurants]) {
      const key = identity(item);
      if (knownIds.has(item.id) || knownPlaces.has(key)) continue;
      combined.push(item); knownIds.add(item.id); knownPlaces.add(key);
    }
     // Correct the exact saved-ID Ganghwa restaurant when the current official county address is verified.
     // Retain its guide history and do not infer coordinates from any address.
     for (const patch of (Array.isArray(slot61.addressEnrichments) ? slot61.addressEnrichments : [])) {
       if (!patch || patch.id !== 'local-north-1dec29df6f254886' || patch.expectedName !== '편가네된장') continue;
       const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
       if (!restaurant || patch.newAddress !== '인천광역시 강화군 화도면 가능포로89번길 11') continue;
       if (patch.officialSourceUrl !== 'https://www.ganghwa.go.kr/open_content/tour/locinfo/modelRestaurant.do') continue;
       restaurant.address = patch.newAddress;
       restaurant.addressSourceUrl = patch.officialSourceUrl;
       restaurant.addressSourceCheckedAt = patch.checkedAt;
     }
    // Preserve bookmark IDs and selection history when the official 2026 Busan listing proves only a district-name change.
    for (const patch of slot63.addressEnrichments) {
      if (!patch || patch.id !== 'local-busan-taste-fbd95ea18d3f287c' || patch.expectedName !== '일광바다횟집') continue;
      const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      if (!restaurant || patch.newAddress !== '부산광역시 기장군 일광읍 기장해안로 1312') continue;
      if (patch.officialSourceUrl !== 'https://www.visitbusan.net/index.do?menuCd=DOM_000000201002005000&pageNo=113') continue;
      restaurant.address = patch.newAddress;
      restaurant.addressSourceUrl = patch.officialSourceUrl;
      restaurant.addressSourceCheckedAt = patch.checkedAt;
    }
    // Year correction only for the four already-listed, explicitly matched 2026 Gimpo designations.
    // Preserve existing IDs, coordinates, bookmarks and any other guide entries.
    for (const update of bucheonGimpo.enrichments) {
      const item = combined.find(row => row.id === update.id && row.name === update.expectedName && row.region === '경기');
      const guide = item?.guides?.find(g => g.provider === 'local-guide' && g.label === update.matchGuideLabel);
      if (guide && update.replacementGuide?.provider === 'local-guide' && update.replacementGuide?.year === 2026) Object.assign(guide, update.replacementGuide);
    }
    // Preserve 2025 Chungnam province selection and the saved ID while adding the county's independently verified model-restaurant listing.
    // County list publication/verification date is not the restaurant's individual designation year or proof of current operation.
    for (const patch of slot70.guideEnrichments) {
      if (!patch || patch.id !== 'local-chungnam-slot52-geumsan-kimjeongi-samgyetang' || patch.expectedName !== '금산원조김정이삼계탕' || patch.expectedAddress !== '충청남도 금산군 금산읍 인삼약초로 33 대원상가 2층') continue;
      const item = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      const guide = patch.guide;
      if (!item || !guide || guide.provider !== 'local-guide' || guide.label !== '금산군 모범음식점' || guide.sourceUrl !== 'https://www.geumsan.go.kr/tour/html/sub05/050103.html?GotoPage=2') continue;
      if (!item.guides.some(g => g.provider === guide.provider && g.label === guide.label && g.sourceUrl === guide.sourceUrl)) item.guides.push(guide);
    }
    // Merge exact-match county model listing without replacing older selections or bookmark IDs.
    for (const patch of slot74.guideEnrichments) {
      if (!patch || !patch.id || !patch.expectedName || !patch.expectedAddress) continue;
      const item = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      const g = patch.guide;
      if (!item || !Array.isArray(item.guides) || !g || g.provider !== 'local-guide' || g.label !== '곡성군 모범음식점' || g.sourceUrl !== 'https://tour.gokseong.go.kr/tour/amusement/eatery/best') continue;
      if (!item.guides.some(row => row.provider === g.provider && row.label === g.label && row.sourceUrl === g.sourceUrl)) item.guides.push(g);
    }
    // Merge independently verified Boseong/Hwasun guides only with exact old ID, name and current address.
    for (const patch of slot75.guideEnrichments) {
      if (!patch || !patch.id || !patch.expectedName || !patch.expectedAddress) continue;
      const item = combined.find(x => x.id === patch.id && x.name === patch.expectedName && x.address === patch.expectedAddress);
      const g = patch.guide;
      if (!item || !Array.isArray(item.guides) || !g || g.provider !== 'local-guide' || !['보성군 모범음식점','화순군 모범음식점'].includes(g.label)) continue;
      if (!item.guides.some(x => x.provider === g.provider && x.label === g.label && x.sourceUrl === g.sourceUrl)) item.guides.push(g);
    }
    // Append the past Muan county designation only to exact saved IDs and names; never merge different branches by approximate names.
    for (const patch of slot77.guideEnrichments) {
      if (!patch?.id || !patch.expectedName || !patch.expectedAddress) continue;
      const item = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      const g = patch.guide;
      if (!item || !Array.isArray(item.guides) || !g || g.provider !== 'local-guide' || g.year !== 2025 || g.sourceUrl !== 'https://health.muan.go.kr/health/business/food_improve/model_list') continue;
      if (!item.guides.some(old => old.provider === g.provider && old.sourceUrl === g.sourceUrl && old.label === g.label)) item.guides.push(g);
    }
    // Same-name, same-address official Seongju listing: add provenance to the existing saved IDs.
    // The 2026-08-13 date is the official page's modification date, not the individual designation year.
    for (const patch of slot80.guideEnrichments) {
      if (!patch?.id || !patch.expectedName || !patch.expectedAddress) continue;
      const item = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress && row.district === '성주군');
      const g = patch.guide;
      if (!item || !Array.isArray(item.guides) || !g || g.provider !== 'local-guide' || g.sourceUrl !== 'https://sj.go.kr/tour/page.do?mnu_uid=3924') continue;
      if (!item.guides.some(old => old.provider === g.provider && old.sourceUrl === g.sourceUrl && old.label === g.label)) item.guides.push(g);
    }
    // Yechon 2024-page official model listing augments identical stored IDs, never overrides the former selection period.
    for (const patch of slot81.guideEnrichments) {
      if (!patch?.id || !patch.expectedName || !patch.expectedAddress) continue;
      const item = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress && row.district === '예천군');
      const g = patch.guide;
      if (!item || !Array.isArray(item.guides) || !g || g.provider !== 'local-guide' || !g.sourceUrl.startsWith('https://ycg.kr/open.content/tour/guide/food.lodging/food/fine.restaurant/')) continue;
      if (!item.guides.some(old => old.provider === g.provider && old.sourceUrl === g.sourceUrl && old.label === g.label)) item.guides.push(g);
    }
    // Apply only cross-checked Hwasun county address corrections to the exact original IDs.
    // The separate historical Namdo designation remains intact; unknown coordinates stay null.
    for (const patch of (Array.isArray(slot75.addressEnrichments) ? slot75.addressEnrichments : [])) {
      if (!patch || !patch.id || !patch.expectedName || !patch.expectedAddress || !patch.newAddress) continue;
      if (patch.officialSourceUrl !== 'https://www.hwasun.go.kr/mayor/contents.do?M=030200000000&S=S05' || patch.checkedAt !== '2026-11-08') continue;
      if (!Array.isArray(patch.evidenceUrls) || patch.evidenceUrls.length < 2) continue;
      const item = combined.find(x => x.id === patch.id && x.name === patch.expectedName && x.address === patch.expectedAddress && x.region === '전남' && x.district === '화순군' && x.lat === null && x.lng === null);
      const guide = patch.guide;
      if (!item || !Array.isArray(item.guides) || !guide || guide.provider !== 'local-guide' || guide.label !== '화순군 모범음식점') continue;
      item.address = patch.newAddress;
      item.addressSourceUrl = patch.officialSourceUrl;
      item.addressSourceCheckedAt = patch.checkedAt;
      item.addressAdditionalEvidenceUrls = patch.evidenceUrls.slice(1);
      if (!item.guides.some(g => g.provider === guide.provider && g.label === guide.label && g.sourceUrl === guide.sourceUrl)) item.guides.push(guide);
    }
    // Add the independently verified Okcheon county guide to existing saved IDs only on exact name and current address matches.
    // Keep previous selections, location information, member saves and separate restaurant identities untouched.
    for (const patch of slot68.guideEnrichments) {
      const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      const guide = patch.guide;
      if (!restaurant || !Array.isArray(restaurant.guides) || !guide || guide.provider !== 'local-guide' || guide.sourceUrl !== 'https://www.oc.go.kr/tour/contents.do?key=4087') continue;
      if (!restaurant.guides.some(row => row.provider === guide.provider && row.label === guide.label && row.sourceUrl === guide.sourceUrl)) restaurant.guides.push(guide);
    }
    // Merge verified new municipal certification into an existing saved-ID restaurant without overwriting other guides.
     for (const patch of slot21.guideEnrichments) {
       const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
       const guide = patch.guide;
       if (!restaurant || !guide || guide.provider !== 'local-guide' || !Array.isArray(restaurant.guides)) continue;
       if (restaurant.guides.some(g => g.provider === guide.provider && g.label === guide.label && g.sourceUrl === guide.sourceUrl)) continue;
       restaurant.guides.push(guide);
     }
     // Patch an existing Blue Ribbon entry only when the exact ID, name and current address agree.
    // Only official municipal map links are accepted; do not alter selection history.
    for (const patch of (Array.isArray(slot18.locationEnrichments) ? slot18.locationEnrichments : [])) {
      const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      if (!restaurant || restaurant.lat != null || restaurant.lng != null) continue;
      if (!Number.isFinite(patch.lat) || !Number.isFinite(patch.lng)) continue;
      if (!/^https:\/\/www\.chuncheon\.go\.kr\//.test(patch.coordinateSourceUrl || '')) continue;
      restaurant.lat = patch.lat; restaurant.lng = patch.lng;
      restaurant.coordinateSourceUrl = patch.coordinateSourceUrl;
      restaurant.coordinateSourceCheckedAt = patch.coordinateSourceCheckedAt;
    }
    // Official KTO restaurant coordinates, only for the unchanged saved ID, name and address.
    for (const patch of (Array.isArray(slot21.locationEnrichments) ? slot21.locationEnrichments : [])) {
      const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      if (!restaurant || restaurant.lat != null || restaurant.lng != null) continue;
      if (!Number.isFinite(patch.lat) || !Number.isFinite(patch.lng) || patch.lat < 36.1 || patch.lat > 36.6 || patch.lng < 127.1 || patch.lng > 127.6) continue;
      if (!/^https:\/\/english\.visitkorea\.or\.kr\//.test(patch.coordinateSource?.url || '')) continue;
      restaurant.lat = patch.lat; restaurant.lng = patch.lng;
      restaurant.coordinateSource = patch.coordinateSource;
    }
    // Official Michelin map-link coordinates apply only to matching saved-ID and unchanged-address restaurants.
    for (const patch of slot41Map.locationEnrichments) {
      const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      if (!restaurant || restaurant.lat != null || restaurant.lng != null) continue;
      if (!Number.isFinite(patch.lat) || !Number.isFinite(patch.lng) || patch.lat < 34.7 || patch.lat > 35.6 || patch.lng < 128.7 || patch.lng > 129.5) continue;
      const verifiedUrl = safeHttps(patch.coordinateSource?.url);
      if (!/^https:\/\/guide\.michelin\.com\/kr\/ko\/busan-region\/busan_1025838\/restaurant\/[a-z0-9-]+$/.test(verifiedUrl)) continue;
      if (!restaurant.guides?.some(guide => guide.provider === 'michelin' && guide.sourceUrl === verifiedUrl)) continue;
      restaurant.lat = patch.lat; restaurant.lng = patch.lng;
      restaurant.coordinateSource = { name: '미쉐린 가이드 공식 식당 지도', url: verifiedUrl, method: 'published-map-coordinate', checkedAt: '2026-11-07' };
    }
    // Exact published business coordinates only: match the original saved ID, name and complete address.
    for (const patch of slot44.locationEnrichments) {
      const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      if (!restaurant || restaurant.lat != null || restaurant.lng != null) continue;
      if (!Number.isFinite(patch.lat) || !Number.isFinite(patch.lng) || patch.lat < 34 || patch.lat > 36 || patch.lng < 127 || patch.lng > 130) continue;
      const coordinateUrl = safeHttps(patch.coordinateSource?.url);
      if (!/^https:\/\/smi\.purpleo\.kr\/article\/\d+$/.test(coordinateUrl)) continue;
      if (!restaurant.guides?.some(guide => guide.provider === 'post-office' && guide.sourceUrl.includes('kphi.koreapost.go.kr/'))) continue;
      restaurant.lat = patch.lat; restaurant.lng = patch.lng;
      restaurant.coordinateSource = { name: text(patch.coordinateSource?.name, 140), url: coordinateUrl, method: text(patch.coordinateSource?.method, 120), checkedAt: validDate(patch.coordinateSource?.checkedAt) };
    }
    // Slot 45: require an unchanged published business name, complete address and two crosschecked public positions.
     for (const patch of slot45Locations.locationEnrichments) {
       const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
       if (!restaurant || restaurant.lat != null || restaurant.lng != null || restaurant.region !== '경남' || restaurant.district !== '통영시') continue;
       if (!Number.isFinite(patch.lat) || !Number.isFinite(patch.lng) || patch.lat < 34.5 || patch.lat > 35.3 || patch.lng < 128 || patch.lng > 129) continue;
       const locationUrl = safeHttps(patch.coordinateSource?.url);
       const crosscheckUrl = safeHttps(patch.coordinateSource?.crosscheckUrl);
       if (!/^https:\/\/82rg\.com\/nearby\/restaurant\/\d+$/.test(locationUrl) || !/^https:\/\/xju\.purpleo\.kr\/article\/\d+$/.test(crosscheckUrl)) continue;
       if (!restaurant.guides?.some(guide => guide.provider === 'post-office' && guide.sourceUrl.includes('kphi.koreapost.go.kr/'))) continue;
       restaurant.lat = patch.lat; restaurant.lng = patch.lng;
       restaurant.coordinateSource = { name: text(patch.coordinateSource?.name, 140), url: locationUrl, crosscheckUrl, method: text(patch.coordinateSource?.method, 120), checkedAt: validDate(patch.coordinateSource?.checkedAt) };
     }
    // Slot 47: exact official VisitJeju restaurant name, address, published coordinates only.
    for (const patch of slot47Jeju.locationEnrichments) {
      const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      if (!restaurant || restaurant.region !== '제주' || restaurant.district !== '제주시' || restaurant.lat != null || restaurant.lng != null) continue;
      if (!Number.isFinite(patch.lat) || !Number.isFinite(patch.lng) || patch.lat < 33 || patch.lat > 34 || patch.lng < 126 || patch.lng > 127) continue;
      const officialUrl = safeHttps(patch.coordinateSource?.url);
      if (!/^https:\/\/www\.visitjeju\.net\/kr\/detail\/view\?contentsid=(?:CNTS_|CONT_)[A-Za-z0-9_]+(?:&.*)?$/.test(officialUrl)) continue;
      if (!restaurant.guides?.some(guide => guide.provider === 'blue-ribbon' || guide.provider === 'local-guide')) continue;
      restaurant.lat = patch.lat; restaurant.lng = patch.lng;
      restaurant.coordinateSource = { name: '제주관광공사 VisitJeju 공식 음식점 상세·지도', url: officialUrl, method: 'published-official-tourism-coordinate-exact-name-address', checkedAt: '2026-11-07' };
    }
    // Slot 48: published VisitJeju restaurant detail only; preserve saved ID, guides and original address.
    for (const patch of slot48Seogwipo.locationEnrichments) {
      const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      if (!restaurant || restaurant.region !== '제주' || restaurant.district !== '서귀포시' || restaurant.lat != null || restaurant.lng != null) continue;
      if (!Number.isFinite(patch.lat) || !Number.isFinite(patch.lng) || patch.lat < 33 || patch.lat > 34 || patch.lng < 126 || patch.lng > 127) continue;
      const officialUrl = safeHttps(patch.coordinateSource?.url);
      if (!/^https:\/\/www\.visitjeju\.net\/kr\/detail\/view\?contentsid=(?:CNTS_|CONT_)[A-Za-z0-9_]+(?:&.*)?$/.test(officialUrl)) continue;
      if (!restaurant.guides?.some(guide => guide.provider === 'blue-ribbon' || guide.provider === 'local-guide')) continue;
      restaurant.lat = patch.lat; restaurant.lng = patch.lng;
      restaurant.coordinateSource = { name: '제주관광공사 VisitJeju 공식 음식점 상세·지도', url: officialUrl, method: 'published-official-tourism-coordinate-exact-name-address', checkedAt: '2026-11-07' };
    }
    // Slot 57: preserve existing saved IDs and guide histories; add location only for an exact official match.
    for (const patch of slot57Jeju.locationEnrichments) {
      const restaurant = combined.find(row => row.id === patch.id && row.name === patch.expectedName && row.address === patch.expectedAddress);
      if (!restaurant || restaurant.region !== '제주' || restaurant.district !== '제주시' || restaurant.lat != null || restaurant.lng != null) continue;
      if (!Number.isFinite(patch.lat) || !Number.isFinite(patch.lng) || patch.lat < 33 || patch.lat > 34 || patch.lng < 126 || patch.lng > 127) continue;
      const officialUrl = safeHttps(patch.coordinateSource?.url);
      if (!officialUrl.startsWith('https://www.visitjeju.net/kr/detail/view?contentsid=CNTS_')) continue;
      if (!restaurant.guides?.some(g => g.provider === 'blue-ribbon' || g.provider === 'local-guide')) continue;
      restaurant.lat = patch.lat; restaurant.lng = patch.lng;
      restaurant.coordinateSource = { name: '제주관광공사 VisitJeju 공식 음식점 상세·지도', url: officialUrl, method: 'published-official-tourism-coordinate-exact-name-address', checkedAt: patch.coordinateSource.checkedAt || '2026-11-08' };
    }
    const busanById = new Map(combined.filter(row => row.region === '부산').map(row => [row.id, row]));
    for (const page of slot39.visitBusanMaps || []) {
      const url = safeHttps(page.url);
      if (!/^https:\/\/www\.visitbusan\.net\/index\.do\?/.test(url)) continue;
      for (const patch of page.locations) {
        const row = busanById.get(patch.id);
        if (!row || row.name !== patch.name || row.address !== patch.address || row.lat != null || row.lng != null) continue;
        if (!Number.isFinite(patch.lat) || !Number.isFinite(patch.lng) || patch.lat < 35 || patch.lat > 35.4 || patch.lng < 128.8 || patch.lng > 129.35) continue;
        row.lat = patch.lat;
        row.lng = patch.lng;
        row.coordinateSource = { name: '부산관광공사 비짓부산 식당 지도', url, method: 'published-official-tourism-coordinate-exact-name-address', checkedAt: '2026-12-13' };
      }
    }
    const restaurants = [];
    const ids = new Set();
    for (const source of combined) {
      const normalized = normalize(source);
      if (!normalized || ids.has(normalized.id)) continue;
      ids.add(normalized.id);
      restaurants.push(selectRow(source, normalized));
    }
    const newestDate = [data.updatedAt, supplement.updatedAt, seoul.updatedAt, northeast.updatedAt, southwest.updatedAt, southeast.updatedAt, incheon.updatedAt, incheonB.updatedAt, gyeonggi.updatedAt, seongnam.updatedAt, goyangPaju.updatedAt, bucheonGimpo.updatedAt, gyeonggiSlot12.updatedAt, gyeonggiSlot13.updatedAt, guriSlot15.updatedAt, slot17.updatedAt, slot18.updatedAt, slot19.updatedAt, slot20.updatedAt, slot21.updatedAt, slot23.updatedAt, slot25.updatedAt, slot26.updatedAt, slot27.updatedAt, slot28.updatedAt, slot30.updatedAt, slot32.updatedAt, slot33.updatedAt, slot34.updatedAt, slot36.updatedAt, slot37.updatedAt, slot38.updatedAt, slot39.updatedAt, slot41Map.updatedAt, slot44.updatedAt, slot45Locations.updatedAt, slot47Jeju.updatedAt, slot48Seogwipo.updatedAt, slot49Gyeonggi.updatedAt, slot50Gangwon.updatedAt, slot51Chungbuk.updatedAt, slot52Chungnam.updatedAt, slot53Jeonbuk.updatedAt, slot55Gyeongbuk.updatedAt, slot56Gyeongnam.updatedAt, slot57Jeju.updatedAt, slot69.updatedAt, slot80.updatedAt, candidateUpdate.updatedAt, slot58Junggu.updatedAt, slot58Yeonsu.updatedAt].filter(validDate).sort().at(-1);
    return { restaurants, collections: data.collections, coverageNote: data.coverageNote,
      inputCount: combined.length, updatedAt: newestDate };
  }
  async function loadDirectoryCatalog(fetch, requestOptions = {}) {
    try {
      const response = await fetch('./directory-catalog.json', { ...requestOptions, cache: 'no-cache' });
      if (!response.ok) throw Error('Directory catalog unavailable');
      const catalog = await response.json();
      if (catalog?.version !== 1 || !Array.isArray(catalog.restaurants) ||
          !Array.isArray(catalog.collections) || !Number.isInteger(catalog.inputCount) ||
          catalog.inputCount < catalog.restaurants.length) throw Error('Invalid directory catalog');
      const restaurants = catalog.restaurants.map(normalize);
      if (restaurants.some(item => !item)) throw Error('Invalid restaurant record');
      // Shape and fields match loadPublicCatalog. Ratings, recommendations and user saves stay separate.
      return { restaurants, collections: catalog.collections, updatedAt: catalog.updatedAt,
        inputCount: catalog.inputCount, coverageNote: catalog.coverageNote };
    } catch (error) {
      if (requestOptions.signal?.aborted) throw error;
      return loadPublicCatalog(fetch, requestOptions);
    }
  }
  async function loadData(revalidate = false) {
    if (loadController) loadController.abort(); loadController = new AbortController();
    const controller = loadController; state.loading = true; state.loadError = false;
    const requestOptions = { signal: controller.signal, cache: revalidate ? 'no-cache' : 'default' };
    $('list-pages').hidden = true;
    $('result-count').textContent = '맛집을 불러오는 중…';
    $('result-coverage').hidden = true;
    const loading = el('div', 'loading-state'); loading.append(el('span', 'loading-ring'), el('p', '', '확인된 맛집을 불러오고 있어요.')); $('cards').replaceChildren(loading);
    const timeout = setTimeout(() => controller.abort(), 18000);
    try {
      const catalog = await loadDirectoryCatalog(fetch, requestOptions);
      if (controller !== loadController) return;
      state.certified = catalog.restaurants;
      state.collections = Array.isArray(catalog.collections) ? catalog.collections.filter(collection => collection && Object.hasOwn(PROVIDERS, collection.provider) && text(collection.title) && safeHttps(collection.url)).map(collection => ({ provider: collection.provider, title: text(collection.title, 160), url: safeHttps(collection.url), sourceUrl: safeHttps(collection.sourceUrl), sourceName: text(collection.sourceName, 160), note: text(collection.note, 400) })) : [];
      combineRestaurantSources();
      const localCount = state.certified.filter(item => item.guides.some(g => g.provider === 'local-guide')).length;
      const blueCount = state.certified.filter(item => item.guides.some(g => g.provider === 'blue-ribbon')).length;
      const mappedCount = state.certified.filter(hasCoordinates).length;
      const coverageNote = (catalog.coverageNote || '').replace(/블루리본 선정·공동선정·수록 이력 \d+곳/, '블루리본 선정·공동선정·수록 이력 ' + blueCount + '곳').replace(/지자체 지정·선정·공식 소개 \d+곳/, '지자체 지정·선정·공식 소개 ' + localCount + '곳').replace(/중복 제외 \d+곳/, '중복 제외 ' + state.certified.length + '곳').replace(/\d+곳은 지도에 표시할 수 있고/, mappedCount + '곳은 지도에 표시할 수 있고');
      $('coverage').textContent = text(coverageNote, 400) || '공식 출처로 확인한 일부 식당부터 제공합니다.';
      $('updated').textContent = catalog.updatedAt ? '자료 갱신 ' + dateLabel(catalog.updatedAt) : '';
      state.loading = false; announce(''); render(true);
      if (catalog.inputCount !== state.certified.length) announce('출처를 확인할 수 있는 가게부터 표시했어요. 일부 자료는 확인 중이에요.');
      if (validPublicId(initialRestaurantId)) {
        const id = initialRestaurantId;
        initialRestaurantId = '';
        if (state.certified.some(item => item.id === id)) selectRestaurant(id, true);
        else announce('이 가게 정보를 찾지 못했어요. 다른 가게를 검색해 주세요.');
      }
      void loadRecommendations();
    } catch (error) {
      if (controller !== loadController) return;
      state.loading = false; state.loadError = true; $('result-count').textContent = '자료 연결 확인 중';
      const failure = el('div', 'data-error'); failure.append(el('h2', '', '맛집 정보를 불러오지 못했어요'), el('p', '', '인터넷 연결을 확인한 뒤 다시 눌러 주세요.'));
      const retry = el('button', '', '다시 불러오기'); retry.type = 'button'; retry.addEventListener('click', () => loadData(true)); failure.append(retry); $('cards').replaceChildren(failure);
      announce('맛집 정보 연결이 지연되고 있어요. 목록에서 다시 불러올 수 있어요.', true); setView('list');
    } finally { clearTimeout(timeout); }
  }
  function setLocationStatus(message, chooseRegion = true, quiet = false) {
    $('location-bar').querySelector('[data-phone-location]')?.remove();
    $('location-status').textContent = message;
    $('location-bar').hidden = !message;
    $('location-bar').classList.toggle('sr-only', quiet);
    $('choose-region').hidden = !chooseRegion;
    $('location-list').hidden = !chooseRegion || state.view === 'list';
  }
  function saveLocationChoice(value) {
    // Store only the prompt choice; never store the user's coordinates.
    for (const name of ['localStorage', 'sessionStorage']) { try { window[name].setItem(LOCATION_CHOICE_KEY, value); return; } catch {} }
  }
  let managedLocationController;
  function finishLocationRequest() {
    managedLocationController?.abort();
    managedLocationController = null;
    $('nearby').disabled = false; $('nearby').removeAttribute('aria-busy');
    $('nearby-label').textContent = nearbyOnly ? '거리순' : '내 주변';
    mapLocate?.removeAttribute('aria-busy');
    showMapFeedback('');
  }
  function closeLocationAccess() {
    const dialog = accessDialog;
    accessDialog = null; resumeAccess = null;
    if (dialog?.open) dialog.close();
    dialog?.remove();
  }
  function showLocationAccess({centerMap, openList}) {
    if (accessDialog || document.hidden) return;
    const dialog = document.createElement('dialog');
    if (typeof dialog.showModal !== 'function') return;
    accessDialog = dialog;
    dialog.className = 'restaurant-location-access';
    dialog.setAttribute('aria-labelledby', 'restaurant-location-title');
    const title = el('h2', '', '내 위치로 맛집 찾기');
    title.id = 'restaurant-location-title';
    const message = el('p', '', '');
    const close = el('button', '', '닫기');
    close.type = 'button';
    close.addEventListener('click', closeLocationAccess);
    dialog.addEventListener('close', () => { if (accessDialog === dialog) closeLocationAccess(); });
    dialog.append(title, message);
    const current = () => accessDialog === dialog && dialog.open && !document.hidden;
    const resume = () => {
      if (!current()) return;
      closeLocationAccess();
      requestLocation({centerMap, openList, recovering:true});
    };
    resumeAccess = resume;
    const bridge=window.OjjudaOutingPosition;
    const androidApp=bridge?.androidVersion?.();
    message.textContent=androidApp===1
      ? '오쭈다 라운지를 업데이트한 뒤 다시 눌러 주세요.'
      : androidApp>=2 ? '오쭈다 라운지의 위치 권한과 휴대폰 위치 설정을 확인해 주세요.'
      : '위치 권한을 확인한 뒤 다시 시도해 주세요.';
    if(androidApp>=2)bridge.settingsLink(dialog,{code:'denied'},resume);
    const retry=el('button','','다시 시도');
    retry.type='button';
    retry.addEventListener('click',resume);
    dialog.append(retry);
    dialog.append(close);
    document.body.append(dialog);
    dialog.showModal();
  }
  function hasRecentPosition(point) {
    const age = Date.now() - point?.checkedAt;
    return !!point && Number.isFinite(age) && age >= 0 && age < LOCATION_MAX_AGE_MS;
  }
  function clearPosition(message) {
    nearbyListPending = false; nearbyOnly = false;
    clearTimeout(locationExpiryTimer);
    state.position = null;
    if (userMarker) { userMarker.remove(); userMarker = null; }
    finishLocationRequest(); render(true);
    if (message) setLocationStatus(message);
  }
  let directLocationRequest = false, locationExpired = false;
  function watchLocationPermission(permission) {
    if (!permission || permission === locationPermission) return;
    locationPermission = permission;
    permission.addEventListener?.('change', () => {
      if (permission !== locationPermission || window.OjjudaOutingPosition?.nativeApp?.()) return;
      if (permission.state === 'granted') {
        resumeAccess?.();
        return;
      }
      locationRequest++;
      if (permission.state === 'denied') saveLocationChoice('denied');
      clearPosition();setLocationStatus(directLocationRequest ? '위치 권한이 꺼져 있어요.' : '');
      directLocationRequest = false;
    });
  }
  function showNearbyResults() {
    nearbyListPending = false;
    state.sort = 'distance';
    listPage = 0;
    nearbyOnly = true;
    render(true);
    $('nearby').focus({preventScroll:true});
  }
  function requestLocation({centerMap = false, interactive = true, openList = false, recovering = false} = {}) {
    if (document.hidden) return;
    if (centerMap && mapLocate?.hasAttribute('aria-busy')) return;
    if (openList && nearbyOnly && listPage === 0) {
      nearbyOnly = false;
      render(true);
      return;
    }
    nearbyListPending = openList;
    if (openList && !window.OjjudaOutingPosition?.hasContext() && hasRecentPosition(state.position) && (!locationPermission || locationPermission.state === 'granted')) {
      showNearbyResults();
      return;
    }
    if (openList && !managedLocationController && locationPermission?.state === 'granted' && $('nearby').hasAttribute('aria-busy')) {
      directLocationRequest = true;
      $('nearby').disabled = true;
      return;
    }
    directLocationRequest = interactive;
    const force = interactive && (locationExpired || Boolean(state.position));
    const shared = window.OjjudaOutingPosition;
    if (!navigator.geolocation && !shared?.hasContext()) { nearbyListPending = false; if (interactive) setLocationStatus('위치를 사용할 수 없어요.'); return; }
    if (!shared?.nativeApp?.() && !locationPermission && navigator.permissions?.query) {
      Promise.resolve().then(() => navigator.permissions.query({ name: 'geolocation' })).then(watchLocationPermission).catch(() => {});
    }
    const request = ++locationRequest;
    let settled = false;
    saveLocationChoice('asked');
    $('nearby').disabled = interactive; $('nearby').setAttribute('aria-busy', 'true'); $('nearby-label').textContent = interactive ? '확인 중' : '내 주변';
    setLocationStatus('내 위치를 확인하고 있어요.', false, !interactive);
    if (centerMap) {
      mapLocate?.setAttribute('aria-busy', 'true');
      showMapFeedback('내 위치를 확인하고 있어요.');
    }
    const failed = error => {
      if (settled || request !== locationRequest) return;
      const reportFailure = interactive || nearbyListPending;
      nearbyListPending = false;
      settled = true; directLocationRequest = false;
      if (error?.code === 1 || error?.code === 'denied') {
        saveLocationChoice('denied'); clearPosition();
      }
      else if (['disabled','account'].includes(error?.code) || (state.position && !hasRecentPosition(state.position))) clearPosition();
      finishLocationRequest(); render(true);
      if (!reportFailure) { setLocationStatus(''); return; }
      setLocationStatus(state.position ? '최근 위치 기준이에요.' : shared?.message(error) || (error?.code === 1 ? '위치 권한이 꺼져 있어요.' : '위치를 확인하지 못했어요. 다시 시도해 주세요.'));
      if (centerMap) showMapFeedback($('location-status').textContent, 5500);
      if (interactive && (centerMap || openList) && !recovering && (error?.canRequest ||
          (error?.code === 1 && !shared?.hasContext()))) showLocationAccess({centerMap, openList});
      if (!accessDialog) shared?.settingsLink?.($('location-bar'),error,()=>requestLocation({openList,centerMap}));
    };
    const applyPosition = position => {
        if (settled || request !== locationRequest) return;
        if (!shared?.nativeApp?.() && locationPermission?.state === 'denied') { failed({ code: 1 }); return; }
        const point = { lat: position.coords?.latitude, lng: position.coords?.longitude, accuracy: position.coords?.accuracy, checkedAt: Number.isFinite(position.timestamp) ? position.timestamp : Date.now() };
        if (!Number.isFinite(point.lat) || Math.abs(point.lat) > 90 || !Number.isFinite(point.lng) || Math.abs(point.lng) > 180 || !hasRecentPosition(point)) { failed({ code: 2 }); return; }
        settled = true; directLocationRequest = false;
        locationExpired = false;
        state.position = point; saveLocationChoice('enabled'); setLocationStatus(''); finishLocationRequest();
        clearTimeout(locationExpiryTimer);
        locationExpiryTimer = setTimeout(() => {
          locationExpired = true;
          clearPosition('위치를 확인한 지 5분이 지났어요. 내 위치를 눌러 다시 확인해 주세요.');
        }, Math.max(1, LOCATION_MAX_AGE_MS - (Date.now() - point.checkedAt)));
        if (nearbyListPending) { showNearbyResults(); return; }
        render(!centerMap);
        if (centerMap && map && mapIsVisible()) {
          showMapFeedback('내 위치를 찾았어요.', 2200);
          requestAnimationFrame(() => { if (request === locationRequest && mapIsVisible()) map.setView([point.lat, point.lng], 14, { animate: !reducedMotion.matches }); });
        }
    };
    const requestDevicePosition = () => {
      if (settled || request !== locationRequest) return;
      if (locationPermission?.state === 'denied') { failed({ code: 1 }); return; }
      try { (shared?.device?.(interactive, () => !settled && request === locationRequest) || navigator.geolocation).getCurrentPosition(applyPosition, failed, { enableHighAccuracy: false, timeout: 12000, maximumAge: force ? 0 : 60000 }); }
      catch { failed({ code: 2 }); }
    };
    if (shared?.hasContext()) {
      managedLocationController?.abort();
      managedLocationController = new AbortController();
      shared.read({interactive,force,signal:managedLocationController.signal,onProgress:message=>{
        if (!settled && request === locationRequest) {
          setLocationStatus(message,false);
          if (centerMap) showMapFeedback(message);
        }
      }}).then(position => {
        if (position) applyPosition(position);
        else if (interactive || locationPermission?.state === 'granted') requestDevicePosition();
        else failed({code:'prompt'});
      }, failed);
      return;
    }
    requestDevicePosition();
  }
  async function locateOnEntry() {
    if (window.OjjudaOutingPosition?.nativeApp?.()) return;
    if (state.sort !== 'distance') return;
    const requestBeforeCheck = locationRequest;
    let permission = '';
    try {
      if (locationPermission) permission = locationPermission.state;
      else if (navigator.permissions?.query) {
        const result = await navigator.permissions.query({ name: 'geolocation' });
        permission = result.state; watchLocationPermission(result);
      }
    } catch {}
    if (requestBeforeCheck !== locationRequest || state.sort !== 'distance') return;
    if (permission === 'denied') { saveLocationChoice('denied'); if (state.position) clearPosition(); setLocationStatus(''); return; }
    if (window.OjjudaOutingPosition?.hasContext() || permission === 'granted') requestLocation({interactive:false});
  }

  window.OjjudaOutingPosition?.subscribe((_, reason) => {
    if (reason === 'account' || reason === 'disabled') closeLocationAccess();
    const interrupted = reason === 'account' && directLocationRequest && $('nearby').hasAttribute('aria-busy');
    if (reason === 'account') { locationRequest++; finishLocationRequest(); }
    if (state.position) clearPosition();
    if (interrupted) setLocationStatus(window.OjjudaOutingPosition.message({code:reason}));
  });
  readSaved(); setView(readView()); syncSortControls(); finishLocationRequest();
  $('guide-recommended').hidden = !memberRecommendations;
  if (!embedded) { $('member-directory').href = memberUrl(); $('member-directory').hidden = false; }
  if (fromTogether) {
    const link = $('recommendations-link');
    const url = new URL(link.href);
    url.searchParams.set('from', 'together'); link.href = url.href;
  }
  $('detail').addEventListener('close', () => { disposeRatingEditor(); disposeCommentEditor(); });
  window.addEventListener('pagehide', () => {
    closeLocationAccess();
    locationRequest++; clearTimeout(locationExpiryTimer);
    if (state.position) clearPosition(); else finishLocationRequest();
    disposeRatingEditor();
    disposeCommentEditor();
    commentRequests.forEach(pending => { clearTimeout(pending.timer); pending.reject(new Error('화면을 닫았어요.')); });
    commentRequests.clear();
    ratingEpoch++; sortRequest++;
    recommendationLoad++; cancelRecommendationRequests();
    state.recommended = []; state.restaurants = state.certified;
    document.querySelectorAll('[data-kind="recommended"]').forEach(node => node.remove());
    if (memberRecommendations) placePins?.update(state.visible.filter(item => !item.recommendationId));
    ratingRequests.forEach(pending => { clearTimeout(pending.timer); pending.reject(new Error('화면을 닫았어요.')); });
    ratingRequests.clear(); ratingCache.clear(); ratingVersions.clear(); ratingLoads.clear();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    if (state.position && !hasRecentPosition(state.position)) clearPosition('위치 정보가 오래되었어요. 다시 확인하거나 지역을 선택해 주세요.');
    if (state.sort === 'distance') void locateOnEntry();
    if (memberRecommendations) { render(false); void loadRecommendations(); }
    if (!memberRatings) return;
    const shown = new Set([...document.querySelectorAll('[data-rating-id]')].map(node => {
      ratingUI.renderSummary(node, undefined); return node.dataset.ratingId;
    }));
    const items = state.restaurants.filter(item => shown.has(item.id));
    if (state.sort === 'popular') render(false);
    else void loadCardRatings(items);
    const selected = state.restaurants.find(item => item.id === state.selected);
    if ($('detail').open && selected) showDetail(selected);
  });
  if (embedded && entryParams.get('member-menu') === '1' && window.parent !== window) {
    $('recommendations-link')?.addEventListener('click', event => {
      if (event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      try {
        window.parent.postMessage({ type: 'ojjuda:restaurants:recommendations' }, location.origin);
        event.preventDefault();
      } catch { /* The canonical top-level link remains available if messaging fails. */ }
    });
  }
  $('search-form').addEventListener('submit', event => { event.preventDefault(); clearTimeout(searchTimer); state.query = $('search').value; render(true); });
  const search = $('search');
  const queueSearch = event => {
    clearTimeout(searchTimer);
    if (!event.isComposing) searchTimer = setTimeout(() => { state.query = search.value; render(true); }, 130);
  };
  search.addEventListener('input', queueSearch);
  search.addEventListener('compositionend', queueSearch);
  $('region').addEventListener('change', () => { state.region = $('region').value; render(true); });
  $('sort-order').addEventListener('change', () => {
    const sort = $('sort-order').value;
    if (!['distance', 'name', 'popular', 'recent'].includes(sort) || (sort === 'popular' && !memberRatings)) { syncSortControls(); return; }
    nearbyListPending = false; nearbyOnly = false;
    state.sort = sort; render(true);
    if (sort === 'distance' && !state.position) requestLocation();
  });
  $('retry-sort').addEventListener('click', () => render(true));
  $('retry-recommendations').addEventListener('click', () => { $('recommendations-error').hidden = true; void loadRecommendations(); });
  $('category').addEventListener('change', () => { state.category = CATEGORIES.includes($('category').value) ? $('category').value : ''; render(true); });
  $('guides').addEventListener('click', event => { const button = event.target.closest('[data-guide]'); if (!button) return; state.guide = button.dataset.guide; render(true); });
  $('saved-only').addEventListener('click', () => { state.savedOnly = !state.savedOnly; render(true); });
  $('location-list').addEventListener('click', () => { setView('list', true); $('show-list').focus(); });
  $('choose-region').addEventListener('click', () => $('region').focus({ preventScroll: false }));
  function changeListPage(step) {
    nearbyListPending = false;
    listPage = Math.max(0, listPage + step);
    renderCards();
    $('cards').querySelector('.card-main')?.focus();
  }
  $('list-previous').addEventListener('click', () => changeListPage(-1));
  $('load-more').addEventListener('click', () => changeListPage(1));
  $('reset').addEventListener('click', resetFilters);
  $('nearby').addEventListener('click', () => requestLocation({openList:true}));
  $('show-map').addEventListener('click', () => setView('map', true)); $('show-list').addEventListener('click', () => setView('list', true));
  $('close-detail').addEventListener('click', () => $('detail').close());
  $('detail').addEventListener('click', event => { if (event.target === $('detail')) { const rect = $('detail').getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $('detail').close(); } });
  const resize = () => { if (mapIsVisible()) syncMap(false); };
  if (mobile.addEventListener) mobile.addEventListener('change', resize); else mobile.addListener(resize);
  window.addEventListener('storage', event => { if (event.key === STORAGE_KEY) { readSaved(); render(false); if ($('detail').open && state.selected) { const item = state.restaurants.find(r => r.id === state.selected); if (item) document.querySelectorAll('[data-save-id]').forEach(button => { if (button.dataset.saveId === item.id) updateSaveButton(button, item); }); } } });
  document.addEventListener('visibilitychange', () => {
    if (window.OjjudaOutingPosition?.isMeasuring?.()) return;
    if (document.hidden) { locationRequest++; finishLocationRequest(); return; }
    if (accessDialog) {
      if (window.OjjudaOutingPosition?.nativeApp?.()) return;
      // A system prompt or the browser's site settings may background the frame.
      const resume = resumeAccess;
      if (navigator.permissions?.query) navigator.permissions.query({name:'geolocation'}).then(status => {
        if (resume !== resumeAccess || document.hidden) return;
        if (locationPermission?.state !== status.state) watchLocationPermission(status);
        if (status.state === 'granted') resume();
      }).catch(() => {});
      return;
    }
    if (!state.position && state.sort === 'distance' && !$('nearby').hasAttribute('aria-busy')) void locateOnEntry();
    if (state.position && !hasRecentPosition(state.position)) clearPosition('위치 정보가 오래되었어요. 내 위치를 눌러 다시 확인해 주세요.');
  });
  window.addEventListener('pagehide', () => { locationRequest++; clearTimeout(locationExpiryTimer); clearTimeout(searchTimer); backgroundLayer?.stop(); });
  loadData(); void locateOnEntry();
})();
