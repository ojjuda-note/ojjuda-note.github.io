/* Date-course maps show visit order. Real navigation opens the chosen map service. */
(function (root) {
  'use strict';
  if (root.dooriDateMap) return;

  const doc = root.document;
  const ASSETS = '/games/festival-schedule/assets/vendor/';
  const COLORS = ['#bc586d', '#447f87', '#7b65a2', '#96652d', '#53764e', '#3e6898', '#97516f'];
  const DEFAULT_CENTER = [36.35, 127.85];
  const mounts = new WeakMap();
  let leafletLoading = null;

  function placeOf(value) { return value && typeof value === 'object' ? value.place || value : null; }
  function pointOf(value) {
    const place = placeOf(value);
    if (!place || typeof place.lat !== 'number' || typeof place.lng !== 'number' ||
        !Number.isFinite(place.lat) || !Number.isFinite(place.lng) ||
        Math.abs(place.lat) > 85 || Math.abs(place.lng) > 180) return null;
    return {lat: place.lat, lng: place.lng};
  }
  function text(value, limit) {
    return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit || 250) : '';
  }
  function nameOf(value) {
    const place = placeOf(value);
    return text(place && (place.name || place.title), 120) || '장소';
  }
  function searchUrl(placeOrQuery) {
    const place = placeOf(placeOrQuery);
    const query = typeof placeOrQuery === 'string' ? text(placeOrQuery, 300) :
      [text(place && (place.name || place.title), 120), text(place && place.address, 200)].filter(Boolean).join(' ');
    return query ? 'https://map.kakao.com/link/search/' + encodeURIComponent(query) : '';
  }
  function routeUrl(stops, transport) {
    // Kakao's official web URLs support five waypoints. Transit supports one leg only.
    // https://apis.map.kakao.com/web/guide/#routeurl
    if (!Array.isArray(stops) || !stops.length || stops.length > 7 || !stops.every(pointOf)) return '';
    const mode = ['car', 'traffic', 'walk'].includes(transport) ? transport : 'walk';
    if (mode === 'traffic' && stops.length > 2) return '';
    const points = stops.map(function (stop) {
      const point = pointOf(stop);
      return encodeURIComponent(nameOf(stop)) + ',' + point.lat + ',' + point.lng;
    });
    if (points.length === 1) return 'https://map.kakao.com/link/to/' + points[0];
    return 'https://map.kakao.com/link/by/' + mode + '/' + points.join('/');
  }

  function loadAsset(tag, id, path) {
    return new Promise(function (resolve, reject) {
      let node = doc.getElementById(id);
      if (node && (node.dataset.ready === '1' || tag === 'link' && node.sheet)) return resolve();
      const created = !node;
      if (!node) {
        node = doc.createElement(tag); node.id = id;
        if (tag === 'link') { node.rel = 'stylesheet'; node.href = path; }
        else { node.src = path; node.async = true; }
      }
      let finished = false;
      const timer = root.setTimeout(function () { finish(new Error('지도를 불러오지 못했어요. 잠시 후 다시 열어 주세요.')); }, 12000);
      function finish(error) {
        if (finished) return;
        finished = true; root.clearTimeout(timer);
        node.removeEventListener('load', loaded); node.removeEventListener('error', failed);
        if (error) { if (created) node.remove(); reject(error); }
        else { node.dataset.ready = '1'; resolve(); }
      }
      function loaded() { finish(); }
      function failed() { finish(new Error('지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')); }
      node.addEventListener('load', loaded); node.addEventListener('error', failed);
      if (created) doc.head.append(node);
    });
  }
  function loadLeaflet() {
    if (leafletLoading) return leafletLoading;
    leafletLoading = Promise.all([
      loadAsset('link', 'doori-date-leaflet-style', ASSETS + 'leaflet.css'),
      root.L && root.L.map ? Promise.resolve() : loadAsset('script', 'doori-date-leaflet-script', ASSETS + 'leaflet.js')
    ]).then(function () {
      if (!root.L || !root.L.map) throw new Error('지도를 불러오지 못했어요.');
      return root.L;
    }).catch(function (error) { leafletLoading = null; throw error; });
    return leafletLoading;
  }

  function pinIcon(L, label, color, endpoint = false) {
    const pin = doc.createElement('span');
    pin.className = endpoint ? 'doori-date-map-pin dc-endpoint-pin' : 'doori-date-map-pin'; pin.textContent = String(label);
    Object.assign(pin.style, {
      display: 'flex', alignItems: 'center', justifyContent: 'center', width: '34px', height: '34px',
      borderRadius: '50%', background: color, border: '3px solid white', color: 'white', fontWeight: '800',
      fontSize: endpoint ? '12px' : '15px', boxSizing: 'border-box', boxShadow: '0 2px 9px #332c3940'
    });
    return L.divIcon({className: 'doori-date-map-marker', html: pin, iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -18]});
  }
  function popupFor(stop, titleText, endpoint) {
    const wrap = doc.createElement('div'), title = doc.createElement('strong'), link = doc.createElement('a');
    title.textContent = titleText; wrap.append(title);
    const place = placeOf(stop), address = text(place && place.address, 200);
    if (address) { const line = doc.createElement('p'); line.textContent = address; wrap.append(line); }
    link.textContent = '카카오맵에서 보기'; link.href = endpoint ? routeUrl([stop]) : searchUrl(stop);
    link.target = '_blank'; link.rel = 'noopener noreferrer'; link.style.display = 'block';
    link.style.marginTop = '8px'; wrap.append(link);
    return wrap;
  }

  function begin(element) {
    if (!element || element.nodeType !== 1) throw new Error('지도를 표시할 영역이 없어요.');
    const previous = mounts.get(element);
    if (previous) previous.destroy();
    let map = null, observer = null, frame = null, disposed = false, tileErrors = 0;
    let notice = null, tileLayer = null;
    const operation = {
      valid: function () { return !disposed && element.isConnected && mounts.get(element) === operation; },
      destroy: function () {
        if (disposed) return;
        disposed = true; observer && observer.disconnect();
        if (frame !== null) root.cancelAnimationFrame(frame);
        root.removeEventListener('resize', resize);
        if (tileLayer) tileLayer.off();
        if (map) { map.off(); map.remove(); map = null; }
        if (notice) notice.remove();
        if (mounts.get(element) === operation) mounts.delete(element);
      },
      message: function (message) {
        if (!operation.valid()) return;
        if (!notice) {
          notice = doc.createElement('div'); notice.className = 'doori-date-map-notice';
          notice.setAttribute('role', 'status');
          Object.assign(notice.style, {
            position: 'absolute', top: '12px', left: '12px', right: '12px', zIndex: '500',
            background: '#fff', color: '#594e58', padding: '10px 12px', borderRadius: '10px',
            boxShadow: '0 2px 10px #0002', fontSize: '14px', pointerEvents: 'none'
          });
          element.append(notice);
        }
        notice.textContent = message; notice.hidden = !message;
      },
      initialize: function (L) {
        if (!operation.valid()) return null;
        map = L.map(element, {zoomControl: false, scrollWheelZoom: false, minZoom: 5, maxZoom: 19, attributionControl: true});
        L.control.zoom({position: 'bottomright', zoomInTitle: '지도 확대', zoomOutTitle: '지도 축소'}).addTo(map);
        tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin',
          attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>'
        });
        tileLayer.on('tileerror', function () {
          if (++tileErrors >= 4) operation.message('지도 배경을 불러오지 못했어요. 장소의 길찾기를 이용해 주세요.');
        });
        tileLayer.on('tileload', function () {
          if (tileErrors >= 4) operation.message('');
          tileErrors = 0;
        });
        tileLayer.addTo(map); map.setView(DEFAULT_CENTER, 7);
        if (typeof root.ResizeObserver === 'function') { observer = new root.ResizeObserver(resize); observer.observe(element); }
        root.addEventListener('resize', resize); resize();
        return map;
      }
    };
    function resize() {
      if (!operation.valid() || !map) return;
      if (frame !== null) root.cancelAnimationFrame(frame);
      frame = root.requestAnimationFrame(function () {
        frame = null;
        if (operation.valid() && map) map.invalidateSize({pan: false});
      });
    }
    mounts.set(element, operation);
    return operation;
  }

  async function mount(element, options) {
    options = options || {};
    const operation = begin(element), empty = {destroy: operation.destroy, focus: function () {}, showDay: function () {}, updateDays: function () {}};
    let L;
    try { L = await loadLeaflet(); }
    catch (error) { if (!operation.valid()) return empty; operation.destroy(); throw error; }
    if (!operation.valid()) { operation.destroy(); return empty; }
    let map;
    try { map = operation.initialize(L); }
    catch (error) { operation.destroy(); throw error; }
    const markers = new Map(), dayPoints = [], dayLines = [], dayGeometry = [];
    let days = [], active = 0;
    function styleMarker(entry) {
      entry.marker.setOpacity(entry.dayIndex === active ? 1 : 0.3);
      entry.marker.setZIndexOffset(entry.dayIndex === active ? 300 : 0);
    }
    function styleDays() {
      markers.forEach(function (entry) {
        styleMarker(entry);
      });
      dayLines.forEach(function (lines, lineIndex) { lines.forEach(function (line) { line.setStyle({opacity: lineIndex === active ? 0.9 : 0.2}); }); });
    }
    function updateDays(nextDays) {
      if (!operation.valid()) return;
      days = Array.isArray(nextDays) ? Array.from(nextDays.slice(0, 7)) : [];
      const previousActive = active, retained = new Set();
      active = Math.min(active, Math.max(0, days.length - 1));
      days.forEach(function (day, dayIndex) {
        const stops = day && Array.isArray(day.stops) ? Array.from(day.stops.slice(0, 24)) : [];
        const points = [], segments = [], geometry = []; let segment = [];
        function finishSegment() {
          if (segment.length > 1) segments.push(segment);
          segment = [];
        }
        const visits = stops.map((stop, index) => ({stop, index}));
        const start = stops.length && pointOf(day.origin), end = stops.length && pointOf(day.returnHub);
        const roundTrip = start && end && start.lat === end.lat && start.lng === end.lng;
        if (start) visits.unshift({stop: day.origin, endpoint: roundTrip ? '왕복' : '출발'});
        if (end) visits.push({stop: day.returnHub, endpoint: '귀환', pinAtStart: roundTrip});
        visits.forEach(function ({stop, index: stopIndex, endpoint, pinAtStart}) {
          const point = pointOf(stop);
          if (!point) { geometry.push(null); finishSegment(); return; }
          const latlng = [point.lat, point.lng], key = dayIndex + ':' + (endpoint || stopIndex);
          geometry.push(latlng); points.push(latlng); segment.push(latlng);
          if (pinAtStart) return;
          retained.add(key);
          const name = nameOf(stop);
          const title = endpoint ? (endpoint === '왕복' ? '출발·귀환' : endpoint) + ' · ' + name : (stopIndex + 1) + '. ' + name;
          const contentKey = JSON.stringify([title, text(placeOf(stop).address, 200), endpoint ? routeUrl([stop]) : searchUrl(stop)]);
          let entry = markers.get(key);
          if (entry) {
            const moved = entry.point[0] !== point.lat || entry.point[1] !== point.lng;
            if (moved || entry.contentKey !== contentKey) {
              // An open popup can auto-pan when its position or content changes.
              entry.marker.closePopup();
              if (moved) entry.marker.setLatLng(latlng);
              if (entry.contentKey !== contentKey) {
                entry.marker.setPopupContent(popupFor(stop, title, endpoint));
                entry.marker.options.title = title; entry.marker.options.alt = name;
                const icon = entry.marker.getElement();
                if (icon) { icon.title = title; icon.setAttribute('aria-label', title); }
              }
              entry.point = latlng; entry.contentKey = contentKey;
            }
          } else {
            const marker = L.marker(latlng, {
              icon: pinIcon(L, endpoint || stopIndex + 1, endpoint ? '#425e4f' : COLORS[dayIndex % COLORS.length], !!endpoint),
              title: title, alt: name, keyboard: true
            }).bindPopup(popupFor(stop, title, endpoint)).addTo(map);
            marker.on('click', function () {
              if (!operation.valid()) return;
              if (active !== dayIndex) showDay(dayIndex);
              if (!endpoint && typeof options.onStopClick === 'function') options.onStopClick(dayIndex, stopIndex);
            });
            entry = {marker: marker, dayIndex: dayIndex, point: latlng, contentKey: contentKey};
            markers.set(key, entry); styleMarker(entry);
          }
        });
        finishSegment(); dayPoints[dayIndex] = points;
        const geometryKey = JSON.stringify(geometry);
        if (dayGeometry[dayIndex] !== geometryKey) {
          (dayLines[dayIndex] || []).forEach(function (line) { line.remove(); });
          dayLines[dayIndex] = segments.map(function (part) {
            return L.polyline(part, {color: COLORS[dayIndex % COLORS.length], weight: 4, dashArray: '7 9', opacity: dayIndex === active ? 0.9 : 0.2, interactive: false}).addTo(map);
          });
          dayGeometry[dayIndex] = geometryKey;
        }
      });
      markers.forEach(function (entry, key) {
        if (!retained.has(key)) { entry.marker.remove(); entry.marker.off(); markers.delete(key); }
      });
      dayLines.slice(days.length).forEach(function (lines) { lines.forEach(function (line) { line.remove(); }); });
      dayPoints.length = dayLines.length = dayGeometry.length = days.length;
      if (active !== previousActive) styleDays();
      if (!days.length) operation.message('코스를 만들면 지도에서 방문 순서를 볼 수 있어요.');
      else operation.message(dayPoints[active].length ? '' : '이 날짜에는 위치가 확인된 장소가 없어요.');
      // Keep the user's viewport. Only explicit showDay/focus actions move the map.
    }
    function showDay(index) {
      if (!operation.valid() || !Number.isInteger(index) || index < 0 || index >= days.length) return;
      active = index; styleDays();
      const points = dayPoints[active];
      if (!points.length) { map.setView(DEFAULT_CENTER, 7); operation.message('이 날짜에는 위치가 확인된 장소가 없어요.'); }
      else {
        operation.message('');
        if (points.length === 1) map.setView(points[0], 14);
        else map.fitBounds(points, {padding: [34, 34], maxZoom: 15, animate: false});
      }
    }
    function focus(dayIndex, stopIndex) {
      if (!operation.valid()) return;
      const entry = markers.get(dayIndex + ':' + stopIndex);
      if (!entry) return;
      if (active !== dayIndex) showDay(dayIndex);
      map.setView(entry.point, Math.min(17, Math.max(15, map.getZoom())), {animate: false}); entry.marker.openPopup();
    }
    updateDays(options.days);
    if (days.length) showDay(Number.isInteger(options.activeDay) && days[options.activeDay] ? options.activeDay : 0);
    else operation.message('코스를 만들면 지도에서 방문 순서를 볼 수 있어요.');
    return {destroy: operation.destroy, focus: focus, showDay: showDay, updateDays: updateDays};
  }

  async function pick(element, options) {
    options = options || {};
    const operation = begin(element), empty = {destroy: operation.destroy, setPosition: function () {}, getPosition: function () { return null; }};
    let L;
    try { L = await loadLeaflet(); }
    catch (error) { if (!operation.valid()) return empty; operation.destroy(); throw error; }
    if (!operation.valid()) { operation.destroy(); return empty; }
    let map;
    try { map = operation.initialize(L); }
    catch (error) { operation.destroy(); throw error; }
    let position = pointOf(options.position), marker = null;
    const center = position || pointOf(options.center);
    if (center) map.setView([center.lat, center.lng], position ? 16 : 13);
    function change(value, notify) {
      if (!operation.valid()) return;
      const point = pointOf(value); if (!point) return;
      position = point;
      if (!marker) {
        marker = L.marker([point.lat, point.lng], {draggable: true, keyboard: true, title: '숙소 위치', alt: '숙소 위치', icon: pinIcon(L, '숙', COLORS[0])}).addTo(map);
        marker.on('dragend', function () { const value = marker.getLatLng(); change({lat: value.lat, lng: value.lng}, true); });
      } else marker.setLatLng([point.lat, point.lng]);
      if (notify && typeof options.onChange === 'function') options.onChange({lat: point.lat, lng: point.lng});
    }
    map.on('click', function (event) { change({lat: event.latlng.lat, lng: event.latlng.lng}, true); });
    if (position) change(position, false);
    return {
      destroy: operation.destroy,
      setPosition: function (value) { change(value, true); if (position && operation.valid()) map.setView([position.lat, position.lng], 16); },
      getPosition: function () { return position ? {lat: position.lat, lng: position.lng} : null; }
    };
  }

  root.dooriDateMap = Object.freeze({mount: mount, pick: pick, routeUrl: routeUrl, searchUrl: searchUrl});
})(window);
