/* One geographic marker and selection model for the three Korean outing directories. */
(function (root) {
  'use strict';

  const radius = 44;
  const pageSize = 25;

  function hasPoint(point) {
    return !!point && Number.isFinite(point.lat) && Number.isFinite(point.lng) &&
      point.lat >= 32 && point.lat <= 40 && point.lng >= 123 && point.lng <= 133;
  }

  function groupsAtZoom(entries, zoom) {
    const scale = 256 * 2 ** zoom;
    const cells = new Map(), groups = [];
    const order = new Map(entries.map((entry, index) => [entry.id,index]));
    const geographic = [...entries].sort((a,b) => a.lat - b.lat || a.lng - b.lng || a.id.localeCompare(b.id));
    for (const entry of geographic) {
      const sin = Math.sin(entry.lat * Math.PI / 180);
      const x = scale * (entry.lng + 180) / 360;
      const y = scale * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI));
      const col = Math.floor(x / radius), row = Math.floor(y / radius);
      let nearest, distance = radius ** 2;
      for (let i = col - 1; i <= col + 1; i++) {
        for (let j = row - 1; j <= row + 1; j++) {
          for (const group of cells.get(i + ':' + j) || []) {
            const d = (group.x - x) ** 2 + (group.y - y) ** 2;
            if (d < distance) { nearest = group; distance = d; }
          }
        }
      }
      if (!nearest) {
        nearest = {anchor:entry, x, y, latTotal:0, lngTotal:0, items:[]};
        const key = col + ':' + row;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(nearest);
        groups.push(nearest);
      }
      nearest.items.push(entry);
      nearest.latTotal += entry.lat; nearest.lngTotal += entry.lng;
    }
    for (const group of groups) {
      if (group.items.length === 1) continue;
      const latitude = group.latTotal / group.items.length, longitude = group.lngTotal / group.items.length;
      const scaleX = Math.cos(latitude * Math.PI / 180);
      let best = Infinity;
      // Use the real member closest to the centre, so no group invents a point at sea.
      for (const item of group.items) {
        const distance = (item.lat - latitude) ** 2 + ((item.lng - longitude) * scaleX) ** 2;
        if (distance < best) { group.anchor = item; best = distance; }
      }
      group.items.sort((a,b) => order.get(a.id) - order.get(b.id));
    }
    return groups;
  }

  function choices(items, open) {
    const panel = document.createElement('section');
    panel.className = 'outing-pin-choices';
    panel.setAttribute('aria-label', '이 주변 장소 선택');
    const heading = document.createElement('strong');
    heading.textContent = '이 주변 ' + items.length + '곳';
    const list = document.createElement('div');
    list.className = 'outing-pin-options';
    panel.append(heading, list);
    let page = 0;
    const nav = document.createElement('div');
    nav.className = 'outing-pin-pages';
    function pageButton(label, step) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = label;
      button.addEventListener('click', () => {
        page += step; draw(); list.querySelector('button')?.focus({preventScroll:true});
      });
      return button;
    }
    const previous = pageButton('이전', -1), next = pageButton('다음', 1);
    const status = document.createElement('span');
    status.setAttribute('aria-live', 'polite');
    if (items.length > pageSize) { nav.append(previous, status, next); panel.append(nav); }
    function draw() {
      const start = page * pageSize;
      list.replaceChildren();
      for (const entry of items.slice(start, start + pageSize)) {
        const button = document.createElement('button'), name = document.createElement('span');
        button.type = 'button'; button.dataset.placeId = entry.id;
        name.textContent = entry.title; button.append(name);
        const detail = [entry.detail, entry.approximate ? '대략적 위치' : ''].filter(Boolean).join(' · ');
        if (detail) { const meta = document.createElement('small'); meta.textContent = detail; button.append(meta); }
        button.addEventListener('click', () => open(entry));
        list.append(button);
      }
      list.scrollTop = 0;
      previous.disabled = page === 0; next.disabled = start + pageSize >= items.length;
      status.textContent = (start + 1) + '–' + Math.min(start + pageSize, items.length) + ' / ' + items.length + '곳';
    }
    draw();
    return panel;
  }

  function create({map, container, describe, open}) {
    const L = root.L;
    let entries = [], groups = [], zoom = null, selection = '', markers = new Map();
    // Back-and-forth zooming uses the same clusters until the directory changes.
    // Only data is retained here, never map layers, popups or DOM nodes.
    const levels = new Map();
    function atLevel(level) {
      const value = levels.get(level) || groupsAtZoom(entries, level);
      levels.delete(level);
      levels.set(level, value);
      if (levels.size > 3) levels.delete(levels.keys().next().value);
      return value;
    }
    function clear() {
      for (const marker of markers.values()) map.removeLayer(marker);
      markers.clear();
    }
    function addMarker(group) {
      const entry = group.anchor, count = group.items.length;
      const approximate = group.items.some(item => item.approximate);
      const title = count > 1 ? '이 주변 ' + count + '곳' :
        entry.title + (approximate ? ' · 대략적 위치' : '');
      const selected = selection && group.items.some(item => item.id === selection);
      const icon = L.divIcon({
        className:'outing-place-pin' + (count > 1 ? ' is-group' : '') + (selected ? ' is-selected' : '') + (approximate ? ' is-approximate' : ''),
        html:'<span class="outing-pin-face" data-map-count="' + count + '">' + (count > 1 ? count : '<i></i>') + '</span>',
        iconSize:[44,44], iconAnchor:[22,22], popupAnchor:[0,-16], tooltipAnchor:[0,-15]
      });
      const marker = L.marker([entry.lat,entry.lng], {icon, title, alt:title, keyboard:true, riseOnHover:true});
      const element = () => marker.getElement();
      const choose = item => { map.closePopup?.(); element()?.focus({preventScroll:true}); open(item.id, element()); };
      if (count > 1) {
        marker.bindPopup(() => choices(group.items, choose), {
          className:'outing-pin-popup', minWidth:190, maxWidth:265,
          // Leave space for expand, zoom and the location buttons around the canvas.
          autoPanPaddingTopLeft:[8,62], autoPanPaddingBottomRight:[64,82]
        });
        marker.on('popupopen', event => {
          event.popup.getElement()?.querySelector('.outing-pin-options button')?.focus({preventScroll:true});
        });
      } else {
        const label = document.createElement('span'); label.textContent = [title, entry.detail].filter(Boolean).join(' · ');
        marker.bindTooltip(label,{direction:'top'});
        marker.on('click', () => choose(entry));
      }
      marker.addTo(map);
      const target = element();
      if (target) {
        target.tabIndex = 0;
        target.setAttribute('aria-label', title + (count > 1 ? ' 목록 열기' : ' 상세 보기'));
        target.addEventListener('keydown', event => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault(); event.stopPropagation();
          if (!event.repeat) { if (count > 1) marker.openPopup(); else choose(entry); }
        });
        target.addEventListener('keypress', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); }
        });
      }
      return marker;
    }
    function render() {
      const current = map.getZoom();
      if (current !== zoom) { clear(); groups = atLevel(current); zoom = current; }
      const bounds = map.getBounds().pad(0.18);
      const visible = new Set();
      for (const group of groups) {
        const anchor = group.anchor;
        if (!bounds.contains([anchor.lat,anchor.lng])) continue;
        visible.add(anchor.id);
        if (!markers.has(anchor.id)) markers.set(anchor.id, addMarker(group));
      }
      for (const [id, marker] of markers) {
        if (!visible.has(id)) { map.removeLayer(marker); markers.delete(id); }
      }
    }
    function update(items, selected = '') {
      const next = items.map(describe).filter(hasPoint);
      container.dataset.mappedTotal = String(next.length);
      const changed = next.length !== entries.length || next.some((entry,i) => {
        const old = entries[i];
        return entry.id !== old.id || entry.lat !== old.lat || entry.lng !== old.lng || entry.title !== old.title ||
          entry.detail !== old.detail || entry.approximate !== old.approximate;
      });
      if (changed) { entries = next; levels.clear(); zoom = null; }
      if (selection !== selected) {
        selection = selected;
        for (const group of groups) {
          const target = markers.get(group.anchor.id)?.getElement?.();
          target?.classList?.toggle('is-selected', !!selected && group.items.some(item => item.id === selected));
        }
      }
      render();
    }
    map.on('zoomend moveend', render);
    return {update};
  }

  function locationMarker(map, point) {
    return root.L.marker([point.lat, point.lng], {
      title:'내 위치', alt:'내 위치', zIndexOffset:1200, interactive:false, keyboard:false,
      icon:root.L.divIcon({className:'outing-user-location', html:'<span></span>', iconSize:[18,18], iconAnchor:[9,9]})
    }).addTo(map);
  }

  function coverage(node, mapped, total, openList, note = '') {
    const label = '지도 표시 ' + mapped + ' / 전체 ' + total + '곳';
    const parts = [label];
    if (note) parts.push(note);
    node.replaceChildren(document.createTextNode(parts.join(' · ')));
    if (mapped < total) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = '목록 보기';
      button.addEventListener('click', () => {
        const list = node.closest('.outing-workspace')?.querySelector('.outing-results:not([hidden])');
        if (!list) { openList(); return; }
        list.tabIndex = -1;
        list.focus({preventScroll:true});
        list.scrollIntoView?.({block:'start'});
      });
      node.append(button);
    }
  }

  const api = Object.freeze({hasPoint, groupsAtZoom, create, locationMarker, coverage});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OjjudaOutingPins = api;
})(typeof window === 'undefined' ? globalThis : window);
