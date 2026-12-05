/* Only measured positions are rendered. This module never requests or stores a device location. */
(function (root) {
  'use strict';
  if (root.dooriLocationMap) return;

  const doc = root.document;
  const ASSETS = '/games/festival-schedule/assets/vendor/';
  const COLORS = ['#aa536a', '#397ca7'];
  const KOREA = [36.35, 127.85];
  const mounts = new WeakMap();
  const timeFormat = new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
  let leafletLoading = null;

  function text(value, limit) {
    return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit || 80) : '';
  }
  function timestamp(value) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      const millis = value < 100000000000 ? value * 1000 : value;
      return Number.isFinite(new Date(millis).getTime()) ? millis : null;
    }
    if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/i.test(value)) {
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }
  function pointOf(value, requireTime) {
    if (!value || typeof value.lat !== 'number' || typeof value.lng !== 'number' ||
        !Number.isFinite(value.lat) || !Number.isFinite(value.lng) || Math.abs(value.lat) > 85 || Math.abs(value.lng) > 180) return null;
    const updated = timestamp(value.updated);
    if (requireTime && updated === null) return null;
    return {lat: value.lat, lng: value.lng, updated: updated,
      accuracy: typeof value.accuracy === 'number' && Number.isFinite(value.accuracy) && value.accuracy >= 0 && value.accuracy <= 1000000 ? value.accuracy : null,
      segment: value.segment === undefined || value.segment === null ? '' : String(value.segment).slice(0, 120)};
  }
  function distance(a, b) {
    const radians = Math.PI / 180, lat = (b.lat - a.lat) * radians, lng = (b.lng - a.lng) * radians;
    const square = Math.sin(lat / 2) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(lng / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, square))));
  }
  function splitTrail(values) {
    const result = []; let section = [];
    function finish() { if (section.length) result.push(section); section = []; }
    (Array.isArray(values) ? values.slice(-5000) : []).forEach(function (value) {
      const point = pointOf(value, true);
      if (!point) { finish(); return; }
      const previous = section[section.length - 1];
      if (previous) {
        const seconds = (point.updated - previous.updated) / 1000;
        if (point.segment === previous.segment && seconds === 0 && point.lat === previous.lat && point.lng === previous.lng) return;
        if (point.segment !== previous.segment || seconds <= 0 || seconds > 1500 || distance(previous, point) / seconds > 100) finish();
      }
      section.push(point);
    });
    finish(); return result;
  }
  function normalize(options) {
    const used = new Set(), colors = new Set();
    const people = (Array.isArray(options && options.people) ? options.people.slice(0, 2) : []).flatMap(function (person, index) {
      const id = text(person && person.id, 128);
      if (!id || used.has(id)) return [];
      used.add(id);
      let color = /^#[0-9a-f]{6}$/i.test(person.color || '') ? person.color : COLORS[index];
      if (colors.has(color.toLowerCase())) color = COLORS.find(function (value) { return !colors.has(value); }) || COLORS[index];
      colors.add(color.toLowerCase());
      return [{id: id, name: text(person.name, 80) || (index ? '상대' : '나'), color: color,
        current: pointOf(person.current, false), sections: splitTrail(person.trail)}];
    });
    return {people: people, mode: options && options.mode === 'today' ? 'today' : 'live'};
  }
  function clock(point) { return point.updated === null ? '확인 시각 없음' : timeFormat.format(point.updated); }
  function popupFor(person, point, label) {
    const wrap = doc.createElement('div'), heading = doc.createElement('strong'), when = doc.createElement('p');
    wrap.className = 'doori-location-map-popup';
    heading.textContent = person.name + ' · ' + label;
    when.textContent = clock(point) + (point.updated === null ? '' : ' 확인 · 한국시간');
    wrap.append(heading, when);
    if (point.accuracy !== null) {
      const accuracy = doc.createElement('small');
      accuracy.textContent = '위치 오차 약 ' + Math.round(point.accuracy).toLocaleString('ko-KR') + 'm';
      wrap.append(accuracy);
    }
    return wrap;
  }
  function pinIcon(L, person, label, current) {
    const wrap = doc.createElement('div'), badge = doc.createElement('span');
    wrap.className = current ? 'doori-location-map-current' : 'doori-location-map-endpoint';
    badge.className = 'doori-location-map-pin'; badge.style.backgroundColor = person.color;
    badge.textContent = current ? Array.from(person.name).slice(0, 1).join('') : label;
    wrap.append(badge);
    if (current) {
      const name = doc.createElement('span'); name.className = 'doori-location-map-name';
      name.textContent = person.name; wrap.append(name);
    }
    return L.divIcon({className: 'doori-location-map-marker', html: wrap,
      iconSize: current ? [40, 40] : [28, 28], iconAnchor: current ? [20, 20] : [14, 14], popupAnchor: [0, -18]});
  }

  function loadAsset(tag, id, path) {
    return new Promise(function (resolve, reject) {
      let node = doc.getElementById(id);
      if (node && (node.dataset.ready === '1' || tag === 'link' && node.sheet)) return resolve();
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
        if (error) { node.remove(); reject(error); }
        else { node.dataset.ready = '1'; resolve(); }
      }
      function loaded() { finish(); }
      function failed() { finish(new Error('지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')); }
      node.addEventListener('load', loaded); node.addEventListener('error', failed);
      if (!node.isConnected) doc.head.append(node);
    });
  }
  function loadLeaflet() {
    if (leafletLoading) return leafletLoading;
    // Share the pinned Leaflet assets with the existing date-course map.
    leafletLoading = Promise.all([
      loadAsset('link', 'doori-date-leaflet-style', ASSETS + 'leaflet.css'),
      root.L && root.L.map ? Promise.resolve() : loadAsset('script', 'doori-date-leaflet-script', ASSETS + 'leaflet.js')
    ]).then(function () {
      if (!root.L || !root.L.map) throw new Error('지도를 불러오지 못했어요.');
      return root.L;
    }).catch(function (error) { leafletLoading = null; throw error; });
    return leafletLoading;
  }

  async function mount(element, options) {
    if (!element || element.nodeType !== 1) throw new Error('지도를 표시할 영역이 없어요.');
    const previous = mounts.get(element);
    if (previous) previous.destroy();
    let disposed = false, map = null, tiles = null, observer = null, frame = null, notice = null;
    let tileErrors = 0, data = normalize(options);
    let viewportMoved = false, fittingArrivals = false;
    const framedPeople = new Set();
    const markers = new Map(), circles = new Map(), lines = new Map();
    function valid() { return !disposed && element.isConnected && mounts.get(element) === controller; }
    function message(value) {
      if (!valid()) return;
      if (!notice) {
        notice = doc.createElement('div'); notice.className = 'doori-location-map-notice';
        notice.setAttribute('role', 'status'); element.append(notice);
      }
      notice.textContent = value; notice.hidden = !value;
    }
    function refreshMessage() {
      if (tileErrors >= 4) return message('지도 배경을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.');
      const located = data.people.some(function (person) { return person.current || data.mode === 'today' && person.sections.length; });
      message(located ? '' : data.mode === 'today' ? '오늘 기록된 동선이 없어요.' : '공유된 위치가 도착하면 여기에 표시돼요.');
    }
    function resize() {
      if (!valid() || !map) return;
      if (frame !== null) root.cancelAnimationFrame(frame);
      frame = root.requestAnimationFrame(function () {
        frame = null;
        if (valid() && map) map.invalidateSize({pan: false});
      });
    }
    function destroy() {
      if (disposed) return;
      disposed = true; observer && observer.disconnect();
      if (frame !== null) root.cancelAnimationFrame(frame);
      root.removeEventListener('resize', resize);
      markers.forEach(function (entry) { entry.layer.off(); entry.layer.remove(); });
      circles.forEach(function (entry) { entry.layer.off(); entry.layer.remove(); });
      lines.forEach(function (entry) { entry.layer.off(); entry.layer.remove(); });
      markers.clear(); circles.clear(); lines.clear(); data = {people: [], mode: 'live'};
      if (tiles) { tiles.off(); tiles = null; }
      if (map) { map.off(); map.remove(); map = null; }
      if (notice) { notice.remove(); notice = null; }
      if (mounts.get(element) === controller) mounts.delete(element);
    }
    const controller = {update: function () {}, fit: function () {}, focus: function () {}, destroy: destroy};
    mounts.set(element, controller);
    element.classList.add('doori-location-map'); element.setAttribute('role', 'region');
    element.setAttribute('aria-label', '두 사람의 위치 지도'); element.setAttribute('tabindex', '0');
    message('지도를 불러오고 있어요.');
    let L;
    try { L = await loadLeaflet(); }
    catch (error) {
      if (!valid()) { destroy(); return controller; }
      destroy();
      const errorNotice = doc.createElement('p'); errorNotice.className = 'doori-location-map-error';
      errorNotice.setAttribute('role', 'status'); errorNotice.textContent = error.message; element.append(errorNotice);
      throw error;
    }
    if (!valid()) { destroy(); return controller; }
    element.querySelectorAll('.doori-location-map-error').forEach(function (node) { node.remove(); });
    try {
      map = L.map(element, {zoomControl: false, scrollWheelZoom: false, minZoom: 3, maxZoom: 19, attributionControl: true});
      L.control.zoom({position: 'bottomright', zoomInTitle: '지도 확대', zoomOutTitle: '지도 축소'}).addTo(map);
      tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin',
        attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>'
      });
      tiles.on('tileerror', function () { tileErrors++; refreshMessage(); });
      tiles.on('tileload', function () { if (tileErrors) { tileErrors = 0; refreshMessage(); } });
      tiles.addTo(map); map.setView(KOREA, 7);
      map.on('movestart', function () { if (!fittingArrivals) viewportMoved = true; });
      if (typeof root.ResizeObserver === 'function') { observer = new root.ResizeObserver(resize); observer.observe(element); }
      root.addEventListener('resize', resize);
    } catch (error) { destroy(); throw new Error('지도를 열지 못했어요. 잠시 후 다시 열어 주세요.'); }

    function marker(key, person, point, label, current, retained) {
      retained.add(key);
      const coords = [point.lat, point.lng], title = person.name + ' · ' + label;
      const contentKey = JSON.stringify([title, person.color, point.updated, point.accuracy]);
      let entry = markers.get(key);
      if (!entry) {
        const layer = L.marker(coords, {icon: pinIcon(L, person, current ? '' : label.includes('시작') ? '시작' : '끝', current),
          title: title, alt: title, keyboard: true, zIndexOffset: current ? 500 : 100})
          .bindPopup(popupFor(person, point, label), {autoPan: false}).addTo(map);
        entry = {layer: layer, coords: coords, contentKey: contentKey, personId: person.id, current: current};
        markers.set(key, entry);
      } else {
        const moved = entry.coords[0] !== point.lat || entry.coords[1] !== point.lng;
        if (moved || entry.contentKey !== contentKey) {
          entry.layer.closePopup();
          if (moved) entry.layer.setLatLng(coords);
          if (entry.contentKey !== contentKey) {
            entry.layer.setPopupContent(popupFor(person, point, label));
            entry.layer.setIcon(pinIcon(L, person, current ? '' : label.includes('시작') ? '시작' : '끝', current));
            entry.layer.options.title = title; entry.layer.options.alt = title;
            const icon = entry.layer.getElement();
            if (icon) { icon.title = title; icon.setAttribute('aria-label', title); }
          }
          entry.coords = coords; entry.contentKey = contentKey;
        }
      }
    }
    function removeMissing(collection, retained) {
      collection.forEach(function (entry, key) {
        if (retained.has(key)) return;
        entry.layer.off(); entry.layer.remove(); collection.delete(key);
      });
    }
    function update(next) {
      if (!valid()) { destroy(); return; }
      data = normalize(next);
      const keepMarkers = new Set(), keepCircles = new Set(), keepLines = new Set();
      data.people.forEach(function (person) {
        if (person.current) {
          const lastSection = person.sections[person.sections.length - 1];
          const last = lastSection && lastSection[lastSection.length - 1];
          const isEnd = data.mode === 'today' && last && last.lat === person.current.lat && last.lng === person.current.lng && last.updated === person.current.updated;
          marker('current:' + person.id, person, person.current, isEnd ? '오늘 동선 끝 · 최근 위치' : '최근 위치', true, keepMarkers);
          if (person.current.accuracy > 0) {
            const key = person.id, point = person.current;
            keepCircles.add(key);
            const signature = JSON.stringify([point.lat, point.lng, point.accuracy, person.color]);
            let entry = circles.get(key);
            if (!entry) {
              entry = {layer: L.circle([point.lat, point.lng], {radius: point.accuracy, color: person.color,
                weight: 1, opacity: 0.45, fillColor: person.color, fillOpacity: 0.1, interactive: false}).addTo(map), signature: signature};
              circles.set(key, entry);
            } else if (entry.signature !== signature) {
              entry.layer.setLatLng([point.lat, point.lng]); entry.layer.setRadius(point.accuracy);
              entry.layer.setStyle({color: person.color, fillColor: person.color}); entry.signature = signature;
            }
          }
        }
        if (data.mode !== 'today') return;
        person.sections.forEach(function (section, index) {
          const key = person.id + ':' + index, first = section[0], last = section[section.length - 1];
          if (section.length > 1) {
            keepLines.add(key);
            const coords = section.map(function (point) { return [point.lat, point.lng]; });
            const signature = JSON.stringify([coords, person.color]);
            let entry = lines.get(key);
            if (!entry) {
              entry = {layer: L.polyline(coords, {color: person.color, weight: 4, opacity: 0.85,
                lineCap: 'round', lineJoin: 'round', interactive: false}).addTo(map), signature: signature};
              lines.set(key, entry);
            } else if (entry.signature !== signature) {
              entry.layer.setLatLngs(coords); entry.layer.setStyle({color: person.color}); entry.signature = signature;
            }
          }
          marker('start:' + key, person, first, index === 0 ? '오늘 동선 시작' : '기록 다시 시작', false, keepMarkers);
          // A current marker at this exact sample also serves as the trail endpoint.
          const atCurrent = person.current && last.lat === person.current.lat && last.lng === person.current.lng && last.updated === person.current.updated;
          if (!atCurrent && last !== first) marker('end:' + key, person, last, index === person.sections.length - 1 ? '오늘 동선 끝' : '기록 끝', false, keepMarkers);
        });
      });
      removeMissing(markers, keepMarkers); removeMissing(circles, keepCircles); removeMissing(lines, keepLines);
      refreshMessage(); resize();
      const located = data.people.filter(person => person.current || data.mode === 'today' && person.sections.length);
      if (!located.length) framedPeople.clear();
      if (!viewportMoved && located.some(person => !framedPeople.has(person.id))) {
        fittingArrivals = true;
        try { fit(); } finally { fittingArrivals = false; }
        located.forEach(person => framedPeople.add(person.id));
      }
    }
    function visiblePoints(person) {
      const points = person.current ? [[person.current.lat, person.current.lng]] : [];
      if (data.mode === 'today') person.sections.forEach(function (section) {
        section.forEach(function (point) { points.push([point.lat, point.lng]); });
      });
      return points;
    }
    function fit() {
      if (!valid()) { destroy(); return; }
      const points = data.people.flatMap(visiblePoints);
      if (!points.length) return;
      if (points.every(function (point) { return point[0] === points[0][0] && point[1] === points[0][1]; })) map.setView(points[0], 16, {animate: false});
      else map.fitBounds(points, {padding: [35, 45], maxZoom: 17, animate: false});
    }
    function focus(userId) {
      if (!valid()) { destroy(); return; }
      const person = data.people.find(function (item) { return item.id === userId; });
      if (!person) return;
      const points = visiblePoints(person), point = person.current ? [person.current.lat, person.current.lng] : points[points.length - 1];
      if (!point) return;
      map.setView(point, Math.max(16, map.getZoom()), {animate: false});
      const entry = markers.get('current:' + person.id) || Array.from(markers.values()).filter(function (item) { return item.personId === person.id; }).pop();
      if (entry) entry.layer.openPopup();
    }
    Object.assign(controller, {update: update, fit: fit, focus: focus});
    update(options);
    return controller;
  }
  root.dooriLocationMap = Object.freeze({mount: mount});
})(window);
