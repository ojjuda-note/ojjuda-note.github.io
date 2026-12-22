import {
  CATEGORIES, SECTIONS, sectionOf, REGIONS, todayKST, parseDate, isoDate, addDays,
  monthRange, periodRange, overlaps, eventStatus, filterEvents,
  formatRange, createICS, hasEventDates, isDateUndecided, attendanceValue, attendanceBand
} from './core.js?v=20261202-festival-review1';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'ojjuda.festival.saved.v1';
const DATA_URL = new URL(globalThis.OjjudaOutingSources.festivals, import.meta.url);
const VIEW_MODES = ['map', 'calendar', 'list'];
const PERIODS = ['upcoming', 'weekend', 'month', 'undecided', 'all', 'custom'];
const OWN_QUERY_KEYS = ['q', 'region', 'category', 'period', 'from', 'to', 'date', 'view', 'month', 'saved', 'sort', 'scale', 'event'];
const STATUS_LABELS = { ongoing: '진행 중', upcoming: '예정', undecided: '일정 미정', ended: '종료', cancelled: '취소', postponed: '연기' };
const paths = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  pin: '<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18m-13 5h2m4 0h2"/>',
  reset: '<path d="M3 10a9 9 0 1 1 1 8M3 4v6h6"/>',
  sparkles: '<path d="m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6L12 3Zm7-1v4m-2-2h4M4 18v4m-2-2h4"/>',
  bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z"/>',
  map: '<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>',
  expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8l10-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  'chevron-left': '<path d="m15 5-7 7 7 7"/>',
  'chevron-right': '<path d="m9 5 7 7-7 7"/>',
  'shield-check': '<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4Z"/><path d="m8 12 3 3 5-6"/>',
  music: '<path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4m-4 8h4m10-8h4m-4 8h4M7 12h10"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  ticket: '<path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5Z"/><path d="M15 5v2m0 3v2m0 3v4"/>',
  people: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m1-17a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v3"/>',
  'external-link': '<path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.5 6.6-4m-6.6 7 6.6 4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v6c0 5-2 7-5 7s-5-2-5-7V4Zm0 2H4v3c0 2 1.5 3 3.5 3M17 6h3v3c0 2-1.5 3-3.5 3"/>'
};
function svg(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name] || paths.sparkles}</svg>`;
}
function icon(name) { return `<span class="icon">${svg(name)}</span>`; }
function fillIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((node) => { node.innerHTML = svg(node.dataset.icon); });
}
function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function safeURL(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; }
  catch { return ''; }
}
function validDate(value) {
  try { parseDate(value); return true; } catch { return false; }
}
function validMonth(value) { return /^\d{4}-\d{2}$/.test(value || '') && validDate(`${value}-01`); }
function readSaved() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVE_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string').slice(0, 2000) : []);
  } catch { return new Set(); }
}
function readRoute() {
  const p = new URLSearchParams(location.search);
  const selectedDate = validDate(p.get('date')) ? p.get('date') : '';
  const sort = ['distance', 'date', 'registered', 'name', 'region', 'scale_desc', 'scale_asc'].includes(p.get('sort')) ? p.get('sort') : 'distance';
  const scale = ['all', 'under10k', '10kto50k', '50kto200k', '200kto1m', 'over1m', 'unknown'].includes(p.get('scale')) ? p.get('scale') : 'all';
  return {
    query: (p.get('q') || '').slice(0, 300),
    category: scale !== 'all' || ['scale_desc','scale_asc'].includes(sort) ? 'festival' : (Object.hasOwn(SECTIONS, p.get('category')) || Object.hasOwn(CATEGORIES, p.get('category'))) ? p.get('category') : 'all',
    region: REGIONS.includes(p.get('region')) ? p.get('region') : 'all',
    period: PERIODS.includes(p.get('period')) ? p.get('period') : 'upcoming',
    from: validDate(p.get('from')) ? p.get('from') : '',
    to: validDate(p.get('to')) ? p.get('to') : '',
    selectedDate,
    view: p.get('period') === 'undecided' && p.get('view') !== 'map' ? 'list' : VIEW_MODES.includes(p.get('view')) ? p.get('view') : 'map',
    month: selectedDate ? selectedDate.slice(0, 7) : validMonth(p.get('month')) ? p.get('month') : today.slice(0, 7),
    savedOnly: p.get('saved') === '1',
    sort, scale, position: null
  };
}

let today = todayKST();
let state = readRoute();
let saved = readSaved();
let events = [];
let eventById = new Map();
let updatedAt = '';
let currentEventId = '';
let filteredEvents = [];
const eventsPerPage = 25;
let listPage = 0;
let nearbyListOnly = false;
let map;
let placePins;
let provinceLayer;
let background;
let locationMarker;
let locating = false;
let cancelLocationRequest = null;
let pendingLocationIntent = null;
let locationExpiryTimer, locationPermission, locationEntryRequest = 0;
const LOCATION_FEEDBACK_MS = 4000;
const LOCATION_TIMEOUT_MS = 12000;
const LOCATION_PERMISSION_LIMIT_MS = 60000;
const LOCATION_MAX_AGE_MS = 300000;
let loading = false;
let hasLoadedData = false;
let dataLoadError = false;
let lastLoadedAt = 0;
const DATA_REFRESH_MS = 300000;
let geoFeatures = [];
let toastTimer;
let previousFocus;
let restoringRoute = false;
let frameRequest = 0;
let searchComposing = false;
const dateLabelFormatter = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'short' });

function writeRoute({ push = false } = {}) {
  if (restoringRoute) return;
  const url = new URL(location.href);
  OWN_QUERY_KEYS.forEach(key => url.searchParams.delete(key));
  const values = {
    q: state.query || '', category: state.category === 'all' ? '' : state.category,
    region: state.region === 'all' ? '' : state.region,
    period: state.period === 'upcoming' ? '' : state.period,
    from: state.period === 'custom' ? state.from : '', to: state.period === 'custom' ? state.to : '',
    date: state.selectedDate, view: state.view === 'map' && state.period !== 'undecided' ? '' : state.view,
    month: state.month === today.slice(0, 7) ? '' : state.month,
    saved: state.savedOnly ? '1' : '', sort: state.sort === 'distance' ? '' : state.sort,
    scale: state.scale === 'all' ? '' : state.scale,
    event: currentEventId || (!hasLoadedData ? new URLSearchParams(location.search).get('event') || '' : '')
  };
  Object.entries(values).forEach(([key, value]) => { if (value) url.searchParams.set(key, value); });
  if (url.href !== location.href) {
    try {
      const method = push && window.top === window ? 'pushState' : 'replaceState';
      history[method]({ ...history.state, festivalEvent: currentEventId || null }, '', url);
    } catch { /* Navigation state is optional in restricted embedded browsers. */ }
  }
}
function updateState(changes, { fit = false } = {}) {
  const sameResults = Object.keys(changes).length === 1 && ['map','list'].includes(changes.view) && state.view !== 'calendar';
  if (!sameResults) listPage = 0;
  if ('sort' in changes || ('view' in changes && !sameResults)) nearbyListOnly = false;
  if (('view' in changes || 'sort' in changes) && pendingLocationIntent?.kind === 'nearby') cancelLocationRequest(false);
  state = { ...state, ...changes };
  if (state.category !== 'festival') {
    state.scale = 'all';
    if (state.sort === 'scale_desc' || state.sort === 'scale_asc') state.sort = 'distance';
  }
  if (state.selectedDate && state.view === 'calendar') state.month = state.selectedDate.slice(0, 7);
  syncControls();
  render();
  writeRoute();
  if (fit) requestMapFit();
}
function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').classList.add('show');
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3700);
}
function dateLabel(iso) {
  return dateLabelFormatter.format(parseDate(iso));
}
function displayStatus(event) {
  const key = eventStatus(event, today);
  if (key === 'upcoming') {
    const days = Math.round((parseDate(event.start) - parseDate(today)) / 86400000);
    return { key, label: days <= 30 ? `D-${days}` : STATUS_LABELS[key] };
  }
  return { key, label: STATUS_LABELS[key] || key };
}
function syncControls() {
  if (!searchComposing && $('search').value !== state.query) $('search').value = state.query;
  $('region').value = state.region;
  $('period').value = state.period;
  $('sort').value = state.sort === 'distance' && !state.position ? 'pending' : state.sort;
  $('scale').value = state.scale;
  $('scale-filter').hidden = state.category !== 'festival';
  $('date-from').value = state.from;
  $('date-to').value = state.to;
  $('custom-dates').hidden = state.period !== 'custom';
  const reversed = state.period === 'custom' && state.from && state.to && state.from > state.to;
  $('date-error').textContent = reversed ? '종료일을 시작일 이후로 선택해 주세요.' : '';
  $('date-from').setAttribute('aria-invalid', String(Boolean(reversed)));
  $('date-to').setAttribute('aria-invalid', String(Boolean(reversed)));
  document.querySelectorAll('[data-category]').forEach(button => {
    const active = button.dataset.category === state.category;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-view]').forEach(button => {
    if (button.tagName !== 'BUTTON') return;
    const active = button.dataset.view === state.view;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('saved-toggle').setAttribute('aria-pressed', String(state.savedOnly));
  $('nearby-search').setAttribute('aria-pressed', String(nearbyListOnly));
  $('nearby-search-label').textContent = locating ? '확인 중' : nearbyListOnly ? '거리순' : '내 주변';
  for (const id of ['nearby-search', 'map-locate-direct']) {
    const button = $(id);
    button.setAttribute('aria-busy', String(locating));
    if (id !== 'nearby-search') {
      const label = locating ? '위치 확인 취소' : '내 위치';
      button.setAttribute('aria-label', label);
      button.title = label;
      const caption = button.querySelector('span:last-child');
      if (caption) caption.textContent = locating ? '취소' : '내 위치';
    }
  }
  $('workspace').dataset.view = state.view;
  $('map-panel').hidden = state.view !== 'map';
  if (state.view === 'map') background?.show(); else background?.hide();
  $('calendar-panel').hidden = state.view !== 'calendar';
  $('selection-bar').hidden = !state.selectedDate;
  $('selected-date-label').textContent = state.selectedDate ? `${dateLabel(state.selectedDate)} 열리는 행사` : '';
  if (map && state.view === 'map') requestAnimationFrame(() => map.invalidateSize({ pan: false }));
}
function getBaseEvents() {
  return filterEvents(events, { ...state, selectedDate: '', saved }, today);
}
function distanceKm(event, position = state.position) {
  if (!position || !window.OjjudaOutingPins.hasPoint(event)) return Infinity;
  const radians = degrees => degrees * Math.PI / 180;
  const latitude = radians(event.lat - position.lat);
  const longitude = radians(event.lng - position.lng);
  const arc = Math.sin(latitude / 2) ** 2 + Math.cos(radians(position.lat)) * Math.cos(radians(event.lat)) * Math.sin(longitude / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(arc)));
}
function formatDistance(km) { return km < 10 ? `${km.toFixed(1)}km` : `${Math.round(km).toLocaleString('ko-KR')}km`; }
function getVisibleEvents(calendarBase) {
  let result = calendarBase && !state.selectedDate ? calendarBase.slice() : filterEvents(events, { ...state, saved }, today);
  if (nearbyListOnly) result = result.filter(window.OjjudaOutingPins.hasPoint);
  if (state.view === 'calendar') {
    const month = monthRange(state.month);
    result = result.filter(event => overlaps(event, month.start, month.end));
  }
  if (state.sort === 'registered' && window.OjjudaRegistrations) result.sort(window.OjjudaRegistrations.newest);
  if (state.sort === 'distance' && state.position) {
    const distances = new Map(result.map(event => [event.id, distanceKm(event)]));
    const region = state.position.region;
    result.sort((a, b) => {
      const da = distances.get(a.id), db = distances.get(b.id);
      if (Number.isFinite(da) && Number.isFinite(db)) return da - db;
      if (Number.isFinite(da)) return -1;
      if (Number.isFinite(db)) return 1;
      return Number(b.region === region) - Number(a.region === region);
    });
  }
  return result;
}
function render() {
  if (!hasLoadedData) {
    if (dataLoadError && !loading) renderDataError();
    return;
  }
  today = todayKST();
  const calendarBase = state.view === 'calendar' ? getBaseEvents() : null;
  filteredEvents = getVisibleEvents(calendarBase);
  const first = filteredEvents[0];
  const km = first ? distanceKm(first) : Infinity;
  window.OjjudaOutingPosition?.nearest?.(nearbyListOnly && !!state.position,first?.title,Number.isFinite(km) ? '약 ' + formatDistance(km) : '',state.position?.accuracy);
  const heading = nearbyListOnly ? '내 주변 축제일정' : state.period === 'undecided' ? '일정 미정' : state.savedOnly ? '저장한 행사' : (state.region === 'all' ? '전국' : state.region) + ' 축제일정';
  $('results-heading').firstChild.textContent = `${heading} `;
  $('result-count').textContent = filteredEvents.length.toLocaleString('ko-KR');
  const savedCount = events.filter(event => saved.has(event.id)).length;
  $('saved-count').textContent = savedCount;
  $('saved-count').hidden = savedCount === 0;
  const month = Number(state.month.slice(5, 7));
  $('list-label').textContent = state.sort === 'registered' ? '오쭈다 최근 등록순' : state.sort === 'distance' ? state.position ? '내 위치에서 가까운 순 · 직선거리' : '위치 확인 전 · 일정순' : state.period === 'undecided' ? '개최 예정 · 날짜 발표 전' : state.selectedDate ? `${dateLabel(state.selectedDate)}의 일정` : state.view === 'calendar' ? `${month}월의 일정` : state.sort === 'region' ? '지역별로 모아보기' : state.sort === 'name' ? '이름순으로 모아보기' : state.sort === 'scale_desc' ? '방문객 규모 큰 순 · 미확인 마지막' : state.sort === 'scale_asc' ? '방문객 규모 작은 순 · 미확인 마지막' : '가까운 일정부터';
  const undecidedCount = filterEvents(events, { ...state, period: 'undecided', selectedDate: '', from: '', to: '', saved }, today).length;
  $('planning-bar').hidden = undecidedCount === 0 && state.period !== 'undecided';
  $('planning-note').textContent = state.period === 'undecided' ? '날짜가 발표되면 캘린더에 표시해요.' : '날짜 발표를 기다리는 행사도 있어요.';
  $('undecided-toggle').textContent = state.period === 'undecided' ? '전체 일정 보기' : `일정 미정 ${undecidedCount}개 보기`;
  $('undecided-toggle').setAttribute('aria-pressed', String(state.period === 'undecided'));
  renderLocationNote();
  $('checked-at').textContent = (updatedAt || '').slice(0, 10).replaceAll('-', '.') || '확인 중';
  $('data-status').hidden = !dataLoadError;
  $('data-status').textContent = dataLoadError ? '최신 자료 연결 실패 · 이전에 불러온 자료를 표시 중' : '';
  renderList();
  if (state.view === 'calendar') renderCalendar(calendarBase);
  if (state.view === 'map') renderMapMarkers();
}
function renderLocationNote() {
  const missing = filteredEvents.filter(event => !window.OjjudaOutingPins.hasPoint(event));
  const mapped = map ? filteredEvents.length - missing.length : 0;
  const mapView = state.view === 'map';
  const distanceView = state.sort === 'distance' && !!state.position;
  $('map-coverage').hidden = !mapView;
  if (mapView) window.OjjudaOutingPins.coverage($('map-coverage'), mapped, filteredEvents.length, () => $('view-list').click(),
    mapped && filteredEvents.some(event => event.geoApprox && window.OjjudaOutingPins.hasPoint(event)) ? '점선은 대략적 위치' : '');
  const note = $('location-note');
  const localRegion = distanceView && REGIONS.includes(state.position.region) && state.position.region !== state.region ? state.position.region : '';
  note.hidden = mapView || !distanceView || (!missing.length && !localRegion);
  note.replaceChildren();
  if (note.hidden) return;
  if (missing.length) note.append(document.createTextNode(`거리 미확인 ${missing.length}개도 함께 표시해요.`));
  if (localRegion) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.regionList = localRegion;
    button.textContent = `내 지역 ${localRegion} 전체 보기`;
    const shortcuts = document.createElement('div');
    shortcuts.className = 'location-shortcuts';
    shortcuts.append(button);
    note.append(shortcuts);
  }
}
function compactDateRange(event) {
  if (isDateUndecided(event)) return event.dateNote;
  const start = parseDate(event.start), end = parseDate(event.end);
  const year = start.getUTCFullYear(), endYear = end.getUTCFullYear();
  const datePart = date => `${date.getUTCMonth() + 1}.${date.getUTCDate()}`;
  const showYear = year !== Number(today.slice(0, 4)) || year !== endYear;
  const first = `${showYear ? year + '.' : ''}${datePart(start)}`;
  if (event.start === event.end) return first;
  return `${first} – ${year !== endYear ? endYear + '.' : ''}${datePart(end)}`;
}
function categoryLabel(event) {
  if (event.category === 'sport') return event.sportType ? `${event.sportType} · 스포츠` : '스포츠';
  if (sectionOf(event) === 'performance' && event.category === 'local') return '공연·연주회';
  return CATEGORIES[event.category]?.label || '행사';
}
function attendanceText(event) {
  const count = attendanceValue(event);
  if (count === null) return '방문객 규모 미확인';
  const a = event.attendance;
  const quantity = count >= 10000 ? `${(count / 10000).toLocaleString('ko-KR', {maximumFractionDigits: 1})}만 명` : `${count.toLocaleString('ko-KR')}명`;
  if (a.kind === 'forecast') return `${a.year}년 공식 예상 · 약 ${quantity}`;
  if (a.kind === 'previous') return `${a.year}년 방문객 · 약 ${quantity} (참고)`;
  return `${a.year}년 실제 방문객 · 약 ${quantity}`;
}
function cardMarkup(event) {
  const category = CATEGORIES[event.category];
  const status = displayStatus(event);
  const isSaved = saved.has(event.id);
  const distance = state.sort === 'distance' ? distanceKm(event) : Infinity;
  return `<article class="event-card outing-card ${status.key === 'ended' ? 'is-ended' : ''} ${isDateUndecided(event) ? 'is-undecided' : ''}" data-event-card="${escapeHTML(event.id)}" style="--category-color:${category.ink}">
    <button class="card-main outing-card-main" data-open-event="${escapeHTML(event.id)}" aria-label="${escapeHTML(event.title)} 상세 정보">
      <span class="card-topline outing-card-meta"><span class="card-category">${escapeHTML(categoryLabel(event))}</span><span class="card-status ${status.key}">${status.label}</span></span>
      ${state.sort === 'registered' && window.OjjudaRegistrations?.time(event.id) ? `<span class="card-date">오쭈다 등록 ${window.OjjudaRegistrations.day(window.OjjudaRegistrations.time(event.id))}</span>` : ''}
      <strong class="card-title outing-card-name">${escapeHTML(event.title)}</strong>
      <span class="card-meta outing-card-info"><span class="card-date" title="${escapeHTML(formatRange(event))}">${escapeHTML(compactDateRange(event))}</span><span class="card-location">${escapeHTML([...new Set([event.region, event.city].filter(Boolean))].join(' '))}</span>${Number.isFinite(distance) ? `<span class="card-distance">내 위치에서 ${event.geoApprox || state.position?.accuracy > 100 ? '약 ' : ''}${formatDistance(distance)}</span>` : state.sort === 'distance' && state.position ? '<span class="card-distance is-unknown">거리 미확인</span>' : ''}</span>
      ${sectionOf(event) === 'festival' ? `<span class="card-attendance ${attendanceValue(event) === null ? 'is-unknown' : ''}">${escapeHTML(attendanceText(event))}</span>` : ''}
    </button>
    <button class="card-save outing-card-save ${isSaved ? 'saved' : ''}" data-save-event="${escapeHTML(event.id)}" aria-pressed="${isSaved}" aria-label="${escapeHTML(event.title)} ${isSaved ? '관심 행사에서 해제' : '관심 행사로 저장'}">${icon('bookmark')}</button>
  </article>`;
}
function renderList() {
  const list = $('event-list');
  const pageCount = Math.ceil(filteredEvents.length / eventsPerPage);
  listPage = Math.max(0, Math.min(listPage, pageCount - 1));
  $('list-pages').hidden = pageCount <= 1;
  if (filteredEvents.length) {
    const start = listPage * eventsPerPage;
    list.innerHTML = filteredEvents.slice(start, start + eventsPerPage).map(cardMarkup).join('');
    $('prev-page').disabled = listPage === 0;
    $('next-page').disabled = listPage + 1 >= pageCount;
    $('list-page-number').textContent = `${listPage + 1} / ${pageCount}`;
    return;
  }
  if (nearbyListOnly) {
    list.innerHTML = '<div class="empty-state"><h3>조건에 맞는 주변 행사가 없어요</h3><button data-action="ordinary-results">일반 목록 보기</button></div>';
    return;
  }
  const archive = state.period !== 'undecided' && state.region === 'all' && (state.category === 'campus' || /대학|캠퍼스|학교/.test(state.query)) && events.some(event => event.category === 'campus' && hasEventDates(event) && event.end < today);
  const reversed = state.period === 'custom' && state.from && state.to && state.from > state.to;
  const title = reversed ? '선택한 날짜를 확인해 주세요' : state.savedOnly ? '저장한 행사가 보이지 않아요' : '조건에 맞는 행사가 없어요';
  const description = state.scale !== 'all' ? '해당 규모의 공식 방문객 자료가 아직 없어요. 규모 미확인 또는 다른 구간도 확인해 보세요.' : reversed ? '종료일이 시작일보다 앞서 있어요.' : state.savedOnly ? '행사의 책갈피를 눌러 저장하거나, 선택한 검색 조건을 바꿔보세요.' : state.period === 'undecided' ? '이 조건에서 공식 개최 예고가 확인된 일정 미정 행사는 아직 없어요.' : archive ? '대학축제는 주로 학기 중에 열려요. 확인된 지난 축제도 볼 수 있어요.' : '지역·날짜·종류를 바꾸면 다른 즐거움을 찾을 수 있어요.';
  $('event-list').innerHTML = `<div class="empty-state"><span class="empty-symbol">${icon('calendar')}</span><h3>${title}</h3><p>${description}</p><button data-action="${archive ? 'campus-archive' : 'reset-filters'}">${archive ? '지난 대학축제 보기' : '전체 행사 다시 보기'}</button></div>`;
}
function renderCalendar(calendarBase) {
  const range = monthRange(state.month);
  const first = parseDate(range.start);
  const firstCell = addDays(range.start, -first.getUTCDay());
  const numDays = parseDate(range.end).getUTCDate();
  const rows = Math.ceil((first.getUTCDay() + numDays) / 7);
  const total = rows * 7;
  // Only visit the displayed portion of each event. Keep the source ordering.
  const cells = Array.from({length:total}, (_,i) => addDays(firstCell,i));
  const indices = new Map(cells.map((date,i) => [date,i]));
  const buckets = cells.map(() => []);
  for (const event of calendarBase) {
    if (!hasEventDates(event) || event.end < firstCell || event.start > cells[total-1]) continue;
    const start = event.start < firstCell ? 0 : indices.get(event.start);
    const end = event.end > cells[total-1] ? total-1 : indices.get(event.end);
    for (let i = start; i <= end; i++) buckets[i].push(event);
  }
  const period = periodRange(state.period, today, state.from, state.to);
  $('calendar-month').textContent = `${first.getUTCFullYear()}년 ${first.getUTCMonth() + 1}월`;
  $('calendar-grid').style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  const days = [];
  for (let offset = 0; offset < total; offset++) {
    const date = cells[offset];
    const insidePeriod = !period || (date >= period.start && date <= period.end);
    const dayEvents = insidePeriod ? buckets[offset] : [];
    const classes = ['calendar-day', date.slice(0, 7) !== state.month ? 'outside' : '', date === today ? 'today' : '', date === state.selectedDate ? 'selected' : ''].filter(Boolean).join(' ');
    const previews = dayEvents.slice(0, 2).map(event => {
      const cat = CATEGORIES[event.category];
      const status = eventStatus(event, today);
      const title = ['cancelled', 'postponed'].includes(status) ? `${STATUS_LABELS[status]} · ${event.title}` : event.title;
      return `<span class="calendar-event" style="--event-bg:${cat.bg};--event-color:${cat.ink}" title="${escapeHTML(title)}">${escapeHTML(title)}</span>`;
    }).join('');
    const dots = [...new Set(dayEvents.map(event => event.category))].map(category => `<i style="background:${CATEGORIES[category].color}"></i>`).join('');
    days.push(`<button class="${classes}" data-calendar-date="${date}" aria-label="${escapeHTML(dateLabel(date))}, 행사 ${dayEvents.length}개" aria-pressed="${date === state.selectedDate}"${date === today ? ' aria-current="date"' : ''}${insidePeriod ? '' : ' disabled title="선택한 검색 기간 밖"'}><span class="day-number">${parseDate(date).getUTCDate()}</span>${previews}${dayEvents.length > 2 ? `<span class="calendar-more">+${dayEvents.length - 2}개 더</span>` : ''}<span class="day-dots">${dots}${dayEvents.length ? `<span>${dayEvents.length}</span>` : ''}</span></button>`);
  }
  $('calendar-grid').innerHTML = days.join('');
}
function toggleSaved(id) {
  if (!eventById.has(id)) return;
  if (saved.has(id)) saved.delete(id); else saved.add(id);
  let persistent = true;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify([...saved])); } catch { persistent = false; }
  render();
  if (currentEventId) renderDetail(eventById.get(currentEventId));
  toast(persistent ? (saved.has(id) ? '관심 행사에 저장했어요.' : '관심 행사에서 해제했어요.') : '현재 화면에만 저장했어요. 이 브라우저에서는 영구 저장을 사용할 수 없어요.');
}
function renderDetail(event) {
  if (!event) return;
  const cat = CATEGORIES[event.category];
  const status = displayStatus(event);
  const isSaved = saved.has(event.id);
  const officialURL = safeURL(event.officialUrl) || safeURL(event.sourceUrl);
  const sourceURL = safeURL(event.sourceUrl);
  const mapQuery = [event.region, event.city, event.venue].filter(Boolean).join(' ');
  const mapURL = `https://map.naver.com/p/search/${encodeURIComponent(event.address || mapQuery)}`;
  const undecided = isDateUndecided(event);
  const hasLocation = window.OjjudaOutingPins.hasPoint(event);
  const namedVenue = typeof event.venue === 'string' && event.venue.trim() && !/장소\s*(미정|발표\s*전|추후|미확인)|미정$/.test(event.venue);
  const canSearchVenue = hasLocation || (event.locationStatus !== 'undecided' && event.locationStatus !== 'planned' && (event.address || namedVenue));
  const unavailable = undecided || ['cancelled', 'postponed'].includes(status.key);
  const access = Array.isArray(event.accessNote) ? event.accessNote.join(' · ') : event.accessNote || (event.category === 'campus' ? '외부인 출입·공연 관람 조건은 학교 공식 안내를 확인해 주세요.' : '세부 입장 조건은 공식 안내를 확인해 주세요.');
  const statusNote = status.key === 'cancelled' ? `취소된 행사입니다.${hasEventDates(event) ? ' 아래 날짜는 기존에 공지된 일정입니다.' : ''}` : status.key === 'postponed' ? `연기된 행사입니다. 새 일정은 공식 공지를 확인해 주세요.${hasEventDates(event) ? ' 아래 날짜는 기존 일정입니다.' : ''}` : undecided ? '공식 개최 계획이 발표됐어요. 정확한 날짜는 아직 발표 전이며 예정 시기는 바뀔 수 있어요.' : event.statusNote || '';
  $('event-detail').innerHTML = `<div class="detail-cover" style="--tile-bg:${cat.bg};--tile-ink:${cat.ink}">
    <button class="dialog-close" data-action="close-event" aria-label="행사 상세 닫기">${icon('close')}</button>
    <span class="detail-kind">${icon(cat.icon)}${escapeHTML(categoryLabel(event))}<span>· ${status.label}</span></span>
    <h2 id="detail-title">${escapeHTML(event.title)}</h2>
    <div class="detail-subtitle">${escapeHTML([event.region, event.city].filter(Boolean).join(' · '))}</div>
  </div><div class="detail-body">
    <p class="detail-summary">${escapeHTML(event.summary || '자세한 프로그램은 공식 안내에서 확인해 주세요.')}</p>
    ${statusNote ? `<p class="detail-notice" role="status">${escapeHTML(statusNote)}</p>` : ''}
    <dl class="detail-facts">
      <dt>${icon('calendar')}일정</dt><dd>${escapeHTML(formatRange(event))}</dd>
      <dt>${icon('clock')}시간</dt><dd>${escapeHTML(event.scheduleNote || '공식 안내 확인')}</dd>
      <dt>${icon('pin')}장소</dt><dd>${escapeHTML(event.venue || '장소 미정')}${event.address ? `<small>${escapeHTML(event.address)}</small>` : ''}${canSearchVenue ? `<a class="venue-link" href="${escapeHTML(mapURL)}" target="_blank" rel="noopener noreferrer">${hasLocation ? '네이버 지도에서 보기' : '네이버 지도에서 장소 검색'} ${icon('external-link')}</a>` : ''}${hasLocation ? '' : '<small>행사 지도 좌표는 아직 확인되지 않았어요.</small>'}</dd>
      <dt>${icon('ticket')}요금</dt><dd>${escapeHTML(event.priceNote || '공식 안내 확인')}</dd>
      ${sectionOf(event) === 'festival' ? `<dt>${icon('people')}방문객 규모</dt><dd>${escapeHTML(attendanceText(event))}${attendanceValue(event) !== null ? `<small>행사 전체 방문객 수 기준 · 이전 회차는 올해 예상치가 아니에요.</small><a class="venue-link" href="${escapeHTML(safeURL(event.attendance.sourceUrl))}" target="_blank" rel="noopener noreferrer">규모 근거: ${escapeHTML(event.attendance.sourceName)} ${icon('external-link')}</a>` : '<small>방문객 수가 공식 발표되면 갱신해요.</small>'}</dd>` : ''}
      <dt>${icon('people')}입장 안내</dt><dd>${escapeHTML(access)}</dd>
    </dl>
    <div class="detail-notice">${event.geoApprox ? '지도는 대표 행사장 부근을 표시해요. ' : ''}방문 전 공식 페이지에서 최신 시간·장소·입장 조건을 확인해 주세요.</div>
    <div class="detail-actions">
      ${officialURL ? `<a class="primary-button" href="${escapeHTML(officialURL)}" target="_blank" rel="noopener noreferrer">공식 안내 보기 ${icon('external-link')}</a>` : ''}
      <button class="secondary-button" data-download-event="${escapeHTML(event.id)}"${unavailable ? ` disabled title="${undecided ? '날짜가 발표되면 캘린더에 추가할 수 있어요.' : '취소·연기된 행사는 새 일정 확인 후 추가해 주세요.'}"` : ''}>${icon('calendar')}${undecided ? '날짜 발표 후 추가' : '캘린더에 추가'}</button>
      <button class="secondary-button detail-save ${isSaved ? 'saved' : ''}" data-save-event="${escapeHTML(event.id)}" aria-pressed="${isSaved}" aria-label="${isSaved ? '관심 행사에서 해제' : '관심 행사로 저장'}">${icon('bookmark')}</button>
      <button class="secondary-button share-button" data-share-event="${escapeHTML(event.id)}" aria-label="이 행사 공유">${icon('share')}</button>
    </div>
    <p class="source-line">출처: ${sourceURL ? `<a href="${escapeHTML(sourceURL)}" target="_blank" rel="noopener noreferrer">${escapeHTML(event.sourceName || '행사 공식 안내')}</a>` : escapeHTML(event.sourceName || '공식 안내')}<br>정보 확인일 ${escapeHTML(event.sourceCheckedAt || '미기록')} · 내려받은 캘린더 일정은 자동 갱신되지 않아요.</p>
  </div>`;
  $('event-dialog').setAttribute('aria-labelledby', 'detail-title');
}
function openEvent(id, { fromRoute = false } = {}) {
  const event = eventById.get(id);
  if (!event) { if (id) toast('이 행사 정보는 현재 목록에 없어요.'); return; }
  const wasOpen = $('event-dialog').open;
  if (!wasOpen) previousFocus = document.activeElement;
  currentEventId = id;
  renderDetail(event);
  if (!wasOpen) {
    $('event-dialog').showModal();
    document.documentElement.style.overflow = 'hidden';
    $('event-dialog').querySelector('.dialog-close')?.focus();
  }
  if (!fromRoute) writeRoute({ push: !wasOpen });
}
function closeEvent({ fromRoute = false } = {}) {
  if (!$('event-dialog').open && !currentEventId) return;
  currentEventId = '';
  if ($('event-dialog').open) $('event-dialog').close();
  if (!$('about-dialog').open) document.documentElement.style.overflow = '';
  if (!fromRoute) writeRoute();
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
}
function showAbout() {
  $('about-dialog').showModal();
  document.documentElement.style.overflow = 'hidden';
}
function closeAbout() {
  $('about-dialog').close();
  if (!$('event-dialog').open) document.documentElement.style.overflow = '';
}
function downloadEvent(id) {
  const event = eventById.get(id);
  if (!event || !hasEventDates(event) || ['cancelled', 'postponed'].includes(eventStatus(event, today))) return;
  const url = URL.createObjectURL(new Blob([createICS(event)], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `festival-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast('내려받은 일정 파일을 캘린더 앱에서 열어주세요.');
}
async function shareEvent(id) {
  const event = eventById.get(id);
  if (!event) return;
  const url = new URL('./index.html', location.href);
  url.searchParams.set('event', id);
  const payload = { title: event.title, text: `${event.title} · ${formatRange(event)}`, url: url.href };
  if (navigator.share) {
    try { await navigator.share(payload); return; }
    catch (error) { if (error?.name === 'AbortError') return; }
  }
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(url.href);
    toast('행사 주소를 복사했어요.');
  } catch {
    const field = document.createElement('textarea');
    field.value = url.href;
    field.style.cssText = 'position:fixed;left:0;top:0;opacity:0;';
    const container = $('event-dialog').open ? $('event-detail') : document.body;
    container.append(field);
    field.focus();
    field.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch { /* Manual-copy fallback below. */ }
    field.remove();
    if (copied) toast('행사 주소를 복사했어요.');
    else window.prompt('아래 행사 주소를 복사해 주세요.', url.href);
  }
}
function resetFilters() {
  if (cancelLocationRequest) cancelLocationRequest(false);
  setLocationFeedback('');
  updateState({ query: '', category: 'all', region: 'all', period: 'upcoming', from: '', to: '', selectedDate: '', savedOnly: false, sort: 'distance', scale: 'all', month: today.slice(0, 7) }, { fit: true });
  if (!state.position) void locateOnEntry();
}
function showCampusArchive() {
  const campus = events.filter(event => event.category === 'campus' && hasEventDates(event)).sort((a, b) => b.end.localeCompare(a.end));
  const mostRecent = campus.find(event => event.end < today) || campus[0];
  updateState({ category: 'campus', period: 'all', query: '', region: 'all', savedOnly: false, selectedDate: '', from: '', to: '', view: 'calendar', month: (mostRecent?.end || today).slice(0, 7) });
}
function shiftMonth(direction) {
  const date = parseDate(`${state.month}-01`);
  date.setUTCMonth(date.getUTCMonth() + direction);
  const month = isoDate(date).slice(0, 7);
  const range = monthRange(month);
  updateState({ month, selectedDate: '', period: 'custom', from: range.start, to: range.end });
}
function selectPeriod(period) {
  const changes = { period, selectedDate: '' };
  if (period === 'undecided') changes.view = 'list';
  if (period === 'weekend') changes.month = periodRange(period, today).start.slice(0, 7);
  else if (period === 'month' || (period === 'upcoming' && state.month < today.slice(0, 7))) changes.month = today.slice(0, 7);
  else if (period === 'custom' && state.from) changes.month = state.from.slice(0, 7);
  updateState(changes, { fit: true });
}
function bindInteractions() {
  $('region').innerHTML = '<option value="all">전국</option>' + REGIONS.map(region => `<option value="${region}">${region}</option>`).join('');
  const search = $('search');
  const applySearch = () => { if (search.value !== state.query) updateState({ query: search.value, selectedDate: '' }, { fit: true }); };
  search.addEventListener('compositionstart', () => { searchComposing = true; });
  search.addEventListener('compositionend', () => { searchComposing = false; applySearch(); });
  search.addEventListener('input', event => { if (!searchComposing && !event.isComposing) applySearch(); });
  $('region').addEventListener('change', () => {
    const region = $('region').value;
    if (cancelLocationRequest) cancelLocationRequest(false);
    setLocationFeedback('');
    updateState({ region, selectedDate: '' }, { fit: true });
    if (state.sort === 'distance' && !state.position) void locateOnEntry();
  });
  $('period').addEventListener('change', () => selectPeriod($('period').value));
  $('sort').addEventListener('change', () => {
    const sort = $('sort').value;
    if (sort === 'distance') {
      if (pendingLocationIntent?.kind === 'passive') cancelLocationRequest(false);
      updateState({ sort });
      locateUser('sort');
      return;
    }
    if (cancelLocationRequest) cancelLocationRequest(false);
    setLocationFeedback('');
    updateState({ sort, ...(sort.startsWith('scale_') ? { category: 'festival' } : {}) }, { fit: sort.startsWith('scale_') });
  });
  $('scale').addEventListener('change', () => updateState({ category: 'festival', scale: $('scale').value, selectedDate: '' }, { fit: true }));
  if (window.top !== window) {
    document.querySelector('.brand').addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      resetFilters();
    });
  }
  $('reset').addEventListener('click', resetFilters);
  $('saved-toggle').addEventListener('click', () => {
    if (state.savedOnly) { resetFilters(); return; }
    updateState({ view: 'list', savedOnly: true, query: '', category: 'all', region: 'all', period: 'all', selectedDate: '', from: '', to: '' });
  });
  ['date-from', 'date-to'].forEach(id => $(id).addEventListener('change', () => {
    const from = $('date-from').value, to = $('date-to').value;
    updateState({ from, to, selectedDate: '', month: (from || to || today).slice(0, 7) }, { fit: true });
  }));
  $('month-prev').addEventListener('click', () => shiftMonth(-1));
  $('month-next').addEventListener('click', () => shiftMonth(1));
  $('calendar-today').addEventListener('click', () => updateState({ month: today.slice(0, 7), selectedDate: '', period: 'month', from: '', to: '' }));
  $('nearby-search').addEventListener('click', () => {
    if (!locating && nearbyListOnly && listPage === 0) {
      setLocationFeedback('');
      updateState({ sort: 'date' });
    } else locateUser('nearby');
  });
  $('location-region').addEventListener('click', () => {
    if (cancelLocationRequest) cancelLocationRequest(false);
    setLocationFeedback('');
    const region = $('region');
    region.focus({ preventScroll: true });
    region.scrollIntoView?.({ block: 'nearest' });
    try { region.showPicker?.(); } catch { /* Native select remains usable. */ }
  });
  $('location-results').addEventListener('click', () => {
    updateState({ view: 'list' });
    setLocationFeedback('');
    $('results-heading').scrollIntoView?.({ block: 'start' });
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.openEvent) { openEvent(button.dataset.openEvent); return; }
    if (button.dataset.saveEvent) { toggleSaved(button.dataset.saveEvent); return; }
    if (button.dataset.downloadEvent) { downloadEvent(button.dataset.downloadEvent); return; }
    if (button.dataset.shareEvent) { void shareEvent(button.dataset.shareEvent); return; }
    if (button.dataset.category) { updateState({ category: button.dataset.category, selectedDate: '', ...(button.dataset.category === 'festival' ? {} : { scale: 'all' }) }, { fit: true }); return; }
    if (button.dataset.regionList && REGIONS.includes(button.dataset.regionList)) { updateState({ region: button.dataset.regionList, view: 'list' }); return; }
    if (button.dataset.view) {
      const changes = { view: button.dataset.view };
      if (changes.view === 'calendar' && state.period === 'undecided') Object.assign(changes, { period: 'upcoming', selectedDate: '' });
      if (changes.view === 'calendar' && !$('filter-options').hidden) {
        $('filter-toggle').click();
        $('calendar-month').setAttribute('tabindex', '-1');
      }
      updateState(changes, { fit: changes.view === 'map' });
      if (changes.view === 'calendar') $('calendar-month').focus();
      return;
    }
    if (button.dataset.calendarDate) { updateState({ selectedDate: button.dataset.calendarDate, month: button.dataset.calendarDate.slice(0, 7) }); return; }
    switch (button.dataset.action) {
      case 'about': showAbout(); break;
      case 'close-about': closeAbout(); break;
      case 'close-event': closeEvent(); break;
      case 'ordinary-results': updateState({ sort:'date' }); break;
      case 'clear-date': updateState({ selectedDate: '' }); break;
      case 'campus-archive': showCampusArchive(); break;
      case 'reset-filters': resetFilters(); break;
      case 'undecided-events': selectPeriod(state.period === 'undecided' ? 'upcoming' : 'undecided'); break;
      case 'retry-load': void loadEvents(); break;
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && !$('event-dialog').open && !$('about-dialog').open) {
      event.preventDefault(); $('search').focus();
    }
  });
  $('event-dialog').addEventListener('cancel', event => { event.preventDefault(); closeEvent(); });
  $('event-dialog').addEventListener('click', event => { if (event.target === $('event-dialog')) closeEvent(); });
  $('about-dialog').addEventListener('cancel', event => { event.preventDefault(); closeAbout(); });
  $('about-dialog').addEventListener('click', event => { if (event.target === $('about-dialog')) closeAbout(); });
  function changePage(step) {
    listPage += step;
    renderList();
    $('event-list').scrollTop = 0;
    $('event-list').querySelector('[data-open-event]')?.focus();
  }
  $('prev-page').addEventListener('click', () => changePage(-1));
  $('next-page').addEventListener('click', () => changePage(1));
  window.addEventListener('storage', event => {
    if (event.key === SAVE_KEY) { saved = readSaved(); render(); if (currentEventId) renderDetail(eventById.get(currentEventId)); }
  });
  window.addEventListener('popstate', () => {
    if (cancelLocationRequest) cancelLocationRequest(false);
    setLocationFeedback('');
    restoringRoute = true;
    const route = readRoute();
    // Returning from a detail keeps the current page, keyboard focus target and map camera.
    const sameResults = (!state.position || hasRecentPosition(state.position)) &&
      Object.keys(route).every(key => key === 'position' || route[key] === state[key]);
    if (!sameResults) {
      state = route;
      nearbyListOnly = false;
      listPage = 0;
      syncControls(); render();
    }
    const id = new URLSearchParams(location.search).get('event');
    if (id && eventById.has(id)) openEvent(id, { fromRoute: true }); else closeEvent({ fromRoute: true });
    restoringRoute = false;
    if (!sameResults) {
      requestMapFit();
      if (state.sort === 'distance') void locateOnEntry();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (window.OjjudaOutingPosition?.isMeasuring?.()) return;
    if (document.hidden) { locationEntryRequest++; cancelLocationRequest?.(false); return; }
    if (state.position && !hasRecentPosition(state.position)) clearPosition('위치 정보가 오래되었어요. 가까운 순으로 보려면 내 주변 찾기를 눌러 주세요.');
    if (!state.position && state.sort === 'distance' && !locating) void locateOnEntry();
    if (today !== todayKST()) { today = todayKST(); render(); }
    if (!loading && (!hasLoadedData || Date.now() - lastLoadedAt >= DATA_REFRESH_MS)) void loadEvents();
  });
  window.OjjudaOutingPosition?.subscribe((_, reason) => {
    const interrupted = reason === 'account' && pendingLocationIntent && pendingLocationIntent.kind !== 'passive';
    if (reason === 'account') { locationEntryRequest++; cancelLocationRequest?.(false); }
    if (state.position) clearPosition();
    if (interrupted) setLocationFeedback(window.OjjudaOutingPosition.message({code:reason}),{fallback:true});
  });
  window.addEventListener('pagehide', () => { locationEntryRequest++; if (cancelLocationRequest) cancelLocationRequest(false); if (state.position) clearPosition(); clearTimeout(locationExpiryTimer); });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    if (state.position && !hasRecentPosition(state.position)) clearPosition('위치 정보가 오래되었어요. 다시 위치를 확인해 주세요.');
    if (state.sort === 'distance') void locateOnEntry();
  });
}

const REGION_BY_CODE = { '11': '서울', '21': '부산', '22': '대구', '23': '인천', '24': '광주', '25': '대전', '26': '울산', '29': '세종', '31': '경기', '32': '강원', '33': '충북', '34': '충남', '35': '전북', '36': '전남', '37': '경북', '38': '경남', '39': '제주' };
function featureRegion(feature) {
  return feature.properties?.region || REGION_BY_CODE[String(feature.properties?.code)] || REGIONS.find(region => String(feature.properties?.name || '').startsWith(region)) || '';
}
// The existing simplified official province boundaries are used only to offer a regional list, never to invent an event location.
function regionAtPosition(lat, lng) {
  const inRing = ring => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const inPolygon = rings => rings.length > 0 && inRing(rings[0]) && !rings.slice(1).some(inRing);
  for (const feature of geoFeatures) {
    const g = feature.geometry;
    if ((g?.type === 'Polygon' && inPolygon(g.coordinates)) || (g?.type === 'MultiPolygon' && g.coordinates.some(inPolygon))) return featureRegion(feature);
  }
  return '';
}
async function setupMap() {
  const L = window.L;
  if (!L) { mapControls.message('지도를 불러오지 못했어요.',false); return; }
  map = window.OjjudaOutingMap.create(L,'festival-map');
  background = window.OjjudaOutingMap.background(L,map,mapControls.message);
  if (state.view === 'map') background.show();
  renderMapMarkers();
  try {
    const geo = await window.OjjudaOutingMap.provinces();
    geoFeatures = geo.features;
    if (state.position) state.position.region = regionAtPosition(state.position.lat,state.position.lng);
    // Selected region bounds are independent of the common street-map background.
    provinceLayer = L.geoJSON(geo);
    if (state.position) render();
    if (state.region !== 'all') requestMapFit();
  } catch { /* Event coordinates and markers work without the optional province filter geometry. */ }
}
function requestMapFit() {
  cancelAnimationFrame(frameRequest);
  frameRequest = requestAnimationFrame(() => {
    if (!map || state.view !== 'map') return;
    map.invalidateSize({ pan: false });
    const filtered=state.region!=='all'||state.query||state.category!=='all'||state.savedOnly||state.selectedDate||state.period!=='upcoming'||state.scale!=='all';
    if (filtered) {
      const points=filteredEvents.filter(window.OjjudaOutingPins.hasPoint).map(event=>[event.lat,event.lng]);
      if (window.OjjudaOutingMap.fitResults(map,points)) return;
      if (state.region!=='all' && provinceLayer) {
        let bounds;
        provinceLayer.eachLayer(layer=>{if(featureRegion(layer.feature)===state.region)bounds=layer.getBounds();});
        if(bounds?.isValid()){map.fitBounds(bounds,{padding:[28,28],maxZoom:10,animate:false});return;}
      }
    } else if (state.sort==='distance' && state.position) {
      map.setView([state.position.lat,state.position.lng],10,{animate:false});return;
    }
    window.OjjudaOutingMap.fitNational(map);
  });
}
function renderMapMarkers() {
  if (!map) return;
  if (!placePins) placePins = window.OjjudaOutingPins.create({
    map, container:$('festival-map'),
    describe:event => ({id:event.id, title:event.title, lat:event.lat, lng:event.lng,
      detail:[event.venue || event.city, formatRange(event)].filter(Boolean).join(' · '),
      approximate:event.geoApprox === true}),
    open:id => openEvent(id)
  });
  placePins.update(filteredEvents);
}

function setLocationFeedback(message, { fallback = false, results = false } = {}) {
  $('location-feedback').querySelector('[data-phone-location]')?.remove();
  $('location-feedback').hidden = !message;
  $('location-feedback-text').textContent = message;
  $('location-region').hidden = !fallback;
  $('location-results').hidden = !results;
  $('location-open-browser').hidden = !fallback || window.top === window;
  if (fallback && window.top !== window) {
    const url = new URL(location.href);
    url.searchParams.delete('embedded');
    $('location-open-browser').href = url.href;
  }
}
function hasRecentPosition(position) {
  const age = Date.now() - position?.checkedAt;
  return !!position && Number.isFinite(age) && age >= 0 && age < LOCATION_MAX_AGE_MS;
}
function clearPosition(message) {
  nearbyListOnly = false;
  clearTimeout(locationExpiryTimer);
  state.position = null;
  if (map && locationMarker) { map.removeLayer(locationMarker); locationMarker = undefined; }
  syncControls(); render();
  if (message) setLocationFeedback(message, { fallback: true });
}
async function readLocationPermission() {
  if (window.OjjudaOutingPosition?.nativeApp?.()) return '';
  if (locationPermission) return locationPermission.state;
  if (!navigator.permissions?.query) return '';
  try {
    const permission = await navigator.permissions.query({ name: 'geolocation' });
    if (permission !== locationPermission) {
      locationPermission = permission;
      permission.addEventListener?.('change', () => {
        if (permission.state === 'granted') return;
        const show = pendingLocationIntent && pendingLocationIntent.kind !== 'passive';
        if (cancelLocationRequest) cancelLocationRequest(false);
        clearPosition();setLocationFeedback(show ? '위치 권한이 꺼져 있어요.' : '', {fallback:show});
      });
    }
    return permission.state;
  } catch { return ''; }
}
async function locateOnEntry() {
  if (window.OjjudaOutingPosition?.nativeApp?.()) return;
  if (document.hidden || state.sort !== 'distance' || locating) return;
  const request = ++locationEntryRequest;
  const permission = await readLocationPermission();
  if (request !== locationEntryRequest || state.sort !== 'distance' || locating) return;
  if (permission !== 'granted' && (!window.OjjudaOutingPosition?.hasContext() || permission === 'denied')) {
    if (state.position) clearPosition();
    setLocationFeedback(''); return;
  }
  locateUser('passive');
}
let locationExpired = false;
function locateUser(kind = 'map') {
  if (document.hidden) return;
  if (pendingLocationIntent?.kind === 'passive' && kind !== 'passive' && window.OjjudaOutingPosition?.hasContext()) {
    cancelLocationRequest(false);
  }
  if (pendingLocationIntent) {
    if (pendingLocationIntent.kind === kind) cancelLocationRequest();
    else pendingLocationIntent.kind = kind;
    return;
  }
  const intent = {kind};
  const force = kind !== 'passive' && (locationExpired || Boolean(state.position));
  void readLocationPermission();
  function fail(message) {
    // Do not present an expired or unconfirmed location as the current one.
    if (state.position && !hasRecentPosition(state.position)) clearPosition();
    syncControls();
    render();
    writeRoute();
    setLocationFeedback(intent.kind === 'passive' ? '' : message, { fallback: intent.kind !== 'passive' });
  }
  function applyPosition({ lat, lng, checkedAt, accuracy }) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 30.5 || lat > 41 || lng < 121 || lng > 135.5 || !hasRecentPosition({ checkedAt })) {
      fail('대한민국 내 위치를 확인하지 못했어요. 위치를 다시 확인하거나 지역을 선택해 주세요.');
      return;
    }
    let region = '';
    try { region = regionAtPosition(lat, lng); } catch { /* Region lookup is optional for distance sorting. */ }
    state.position = { lat, lng, checkedAt, region, accuracy };
    clearTimeout(locationExpiryTimer);
    locationExpired = false;
    locationExpiryTimer = setTimeout(() => {
      locationExpired = true;
      clearPosition('위치 정보를 확인한 지 5분이 지났어요. 내 주변 찾기로 다시 확인해 주세요.');
    }, Math.max(1, LOCATION_MAX_AGE_MS - (Date.now() - checkedAt)));
    if (intent.kind !== 'map') state.sort = 'distance';
    if (intent.kind === 'nearby') {
      nearbyListOnly = true;
      if (state.view === 'calendar') state.view = 'list';
      listPage = 0;
    }
    syncControls(); render(); writeRoute();
    if (map) {
      try {
        if (locationMarker) map.removeLayer(locationMarker);
        locationMarker = window.OjjudaOutingPins.locationMarker(map, {lat,lng});
        if (state.view === 'map') {
          map.closePopup();
          if (intent.kind !== 'map' && state.region !== 'all') requestMapFit();
          else map.setView([lat,lng],intent.kind === 'map' ? 14 : 10,{animate:false});
        }
      } catch { /* A map rendering error must not prevent the results list from being usable. */ }
    }
    setLocationFeedback('');
  }
  // Only reuse a recent position from this open page; do not store or send it.
  const shared = window.OjjudaOutingPosition;
  const managed = shared?.hasContext();
  if (locationPermission?.state === 'denied') {
    if (state.position) clearPosition();
    const error={code:'denied'};
    fail(shared?.message(error)||'위치 권한이 꺼져 있어요.');
    if(kind!=='passive')shared?.settingsLink?.($('location-feedback'),error,()=>locateUser(kind));
    return;
  }
  if (!managed && hasRecentPosition(state.position) && locationPermission?.state !== 'denied') {
    applyPosition(state.position);
    return;
  }
  if (!managed && !navigator.geolocation) { fail('이 앱에서는 위치를 사용할 수 없어요. 지역을 직접 선택해 주세요.'); return; }
  const controller = new AbortController();
  locating = true; pendingLocationIntent = intent;
  setLocationFeedback(kind === 'passive' ? '' : '내 위치를 확인하고 있어요.');
  syncControls();
  let settled = false;
  let feedbackTimer, permissionTimer;
  function finish(position, message, cancelled = false, announce = true) {
    if (settled) return;
    settled = true;
    controller.abort();
    clearTimeout(feedbackTimer);
    clearTimeout(permissionTimer);
    cancelLocationRequest = null;
    locating = false; pendingLocationIntent = null;
    syncControls();
    if (cancelled) {
      if (announce) {
        setLocationFeedback('위치 확인을 취소했어요.');
      }
      return;
    }
    if (!position?.coords) { fail(message || '위치를 확인하지 못했어요. 다시 시도해 주세요.'); return; }
    const { latitude: lat, longitude: lng, accuracy } = position.coords;
    const checkedAt = Number.isFinite(position.timestamp) ? position.timestamp : Date.now();
    applyPosition({ lat, lng, checkedAt, accuracy });
  }
  // 4 seconds is a progress hint, not a deadline: the browser may still be asking for permission.
  cancelLocationRequest = (announce = true) => finish(null, '', true, announce);
  feedbackTimer = setTimeout(() => {
    if (!settled && intent.kind !== 'passive') setLocationFeedback('위치 확인 중이에요.');
  }, LOCATION_FEEDBACK_MS);
  permissionTimer = setTimeout(() => finish(null, '위치 확인 시간이 초과됐어요. 다시 시도해 주세요.'), LOCATION_PERMISSION_LIMIT_MS);
  function requestDevicePosition() {
    if (settled) return;
    try {
      (shared?.device?.(intent.kind !== 'passive', () => !settled) || navigator.geolocation).getCurrentPosition(
        position => finish(position),
        error => {
          if (settled) return;
          if (error?.code === 1) clearPosition();
          finish(null, error?.code === 1 ? '위치 권한이 꺼져 있어요.' : error?.code === 3 ? '위치 확인 시간이 초과됐어요. 다시 시도해 주세요.' : '현재 위치를 받지 못했어요. 다시 시도해 주세요.');
        },
        { enableHighAccuracy: false, timeout: LOCATION_TIMEOUT_MS, maximumAge: force ? 0 : 60000 }
      );
    } catch {
      finish(null, '현재 위치를 사용할 수 없어요. 지역을 직접 선택해 주세요.');
    }
  }
  if (managed) {
    shared.read({interactive: intent.kind !== 'passive', signal: controller.signal, force, onProgress:message=>{if(!settled)setLocationFeedback(message);}}).then(position => {
      if (settled) return;
      if (position) finish(position);
      else if (intent.kind !== 'passive' || locationPermission?.state === 'granted') requestDevicePosition();
      else finish(null, shared.message({code:'prompt'}));
    }, error => {
      if (settled) return;
      if (state.position && ['disabled','denied','account'].includes(error?.code)) clearPosition();
      finish(null, shared.message(error));
      if(intent.kind!=='passive')shared.settingsLink?.($('location-feedback'),error,()=>locateUser(intent.kind));
    });
  } else requestDevicePosition();
}
function renderDataError() {
  $('list-pages').hidden = true;
  $('event-list').innerHTML = '<div class="empty-state"><span class="empty-symbol">' + icon('info') + '</span><h3>일정을 불러오지 못했어요</h3><p>인터넷 연결을 확인하고 다시 시도해 주세요.</p><button data-action="retry-load">다시 불러오기</button></div>';
  $('result-count').textContent = '—';
  $('map-coverage').hidden = true;
}
async function loadEvents() {
  if (loading) return;
  loading = true;
  const firstLoad = !hasLoadedData;
  if (firstLoad) {
    $('event-list').innerHTML = '<div class="loading-state"><div class="loading-ring"></div><p>행사를 불러오고 있어요.</p></div>';
  }
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), 12000) : null;
  try {
    const response = await fetch(DATA_URL, { cache: 'no-cache', ...(controller ? { signal: controller.signal } : {}) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!payload || !Array.isArray(payload.events)) throw new Error('Invalid event data');
    const seen = new Set();
    const nextEvents = payload.events.filter(event => {
      if (!event || typeof event.id !== 'string' || !event.title || !Object.hasOwn(CATEGORIES, event.category) || (!hasEventDates(event) && !isDateUndecided(event)) || seen.has(event.id)) return false;
      seen.add(event.id);
      return true;
    }).map(event => ({ ...(window.OjjudaOutingVenue?.(event) || event), end: event.end || event.start }));
    if (payload.events.length && !nextEvents.length) throw new Error('No valid event data');
    events = nextEvents;
    eventById = new Map(events.map(event => [event.id, event]));
    updatedAt = typeof payload.updatedAt === 'string' ? payload.updatedAt : '';
    hasLoadedData = true;
    dataLoadError = false;
    lastLoadedAt = Date.now();
    loading = false;
    syncControls();
    render();
    if (state.view==='map' && (state.query || state.region!=='all' || state.category!=='all' || state.savedOnly || state.selectedDate || state.period!=='upcoming' || state.scale!=='all')) requestMapFit();
    if (firstLoad) {
      const requestedEvent = new URLSearchParams(location.search).get('event');
      if (requestedEvent) {
        if (eventById.has(requestedEvent)) openEvent(requestedEvent, { fromRoute: true });
        else { toast('이 행사 정보는 현재 목록에 없어요.'); writeRoute(); }
      }
    } else if (currentEventId && eventById.has(currentEventId)) renderDetail(eventById.get(currentEventId));
  } catch (error) {
    loading = false;
    dataLoadError = true;
    if (hasLoadedData) render();
    else renderDataError();
  } finally {
    if (timeout !== null) clearTimeout(timeout);
  }
}

const mapControls = window.OjjudaOutingMap.controls({
  canvas:$('festival-map'), getMap:()=>map, locate:()=>locateUser(),
  onExpand:()=>{if(hasLoadedData)renderList();}, retry:()=>background ? background.show(true) : setupMap()
});
fillIcons();
bindInteractions();
syncControls();
void locateOnEntry();
await Promise.allSettled([loadEvents(), setupMap()]);
