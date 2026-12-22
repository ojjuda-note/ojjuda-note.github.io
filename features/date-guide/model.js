/* Public date discovery: normalized records, filters and verified place links. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OjjudaDateGuide = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const CATEGORIES = { cafe: '카페', walk: '산책', drive: '드라이브', unique: '이색 데이트' };
  const REGIONS = ['서울','부산','대구','인천','광주','대전','울산','세종','경기','강원','충북','충남','전북','전남','경북','경남','제주'];
  const text = (value, limit = 500) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit) : '';
  function safeUrl(value) {
    try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; }
    catch (_) { return ''; }
  }
  function normalizePhotos(value, limit = 8) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    return value.filter(photo => photo && typeof photo === 'object').map(photo => {
      const url = safeUrl(photo.url), thumbnailUrl = safeUrl(photo.thumbnailUrl);
      return {url:url.startsWith('https://') ? url : '', thumbnailUrl:thumbnailUrl.startsWith('https://') ? thumbnailUrl : '',
        alt:text(photo.alt,200), title:text(photo.title,500), credit:text(photo.credit,250), license:text(photo.license,80),
        licenseUrl:safeUrl(photo.licenseUrl), sourceUrl:safeUrl(photo.sourceUrl),
        sourceName:text(photo.sourceName,120), sourceCheckedAt:date(photo.sourceCheckedAt)};
    }).filter(photo => {
      if (!photo.url || !photo.credit || !photo.license || !photo.licenseUrl || !photo.sourceUrl || !photo.sourceCheckedAt || seen.has(photo.url)) return false;
      seen.add(photo.url); return true;
    }).slice(0,limit);
  }
  function point(value) {
    return value && typeof value.lat === 'number' && typeof value.lng === 'number' && Number.isFinite(value.lat) && Number.isFinite(value.lng) && value.lat >= 32 && value.lat <= 40 && value.lng >= 123 && value.lng <= 133 ? {lat:value.lat,lng:value.lng} : null;
  }
  function positionPoint(value) {
    return value && !Array.isArray(value) && typeof value.lat === 'number' && typeof value.lng === 'number' && Number.isFinite(value.lat) && Number.isFinite(value.lng) && value.lat >= -90 && value.lat <= 90 && value.lng >= -180 && value.lng <= 180 ? {lat:value.lat,lng:value.lng} : null;
  }
  function distanceKm(place, position) {
    const origin = positionPoint(position);
    const destination = point(place?.category === 'drive' ? Array.isArray(place.route) && place.route[0] : place);
    if (!origin || !destination) return Infinity;
    const radians = value => value * Math.PI / 180;
    const lat = radians(destination.lat - origin.lat), lng = radians(destination.lng - origin.lng);
    const haversine = Math.sin(lat / 2) ** 2 + Math.cos(radians(origin.lat)) * Math.cos(radians(destination.lat)) * Math.sin(lng / 2) ** 2;
    const bounded = Math.min(1,Math.max(0,haversine));
    return 6371.0088 * 2 * Math.atan2(Math.sqrt(bounded),Math.sqrt(1 - bounded));
  }
  function formatDistance(km) {
    if (typeof km !== 'number' || !Number.isFinite(km) || km < 0) return '';
    const meters = Math.round(km * 1000);
    return meters < 1000 ? meters + 'm' : km.toFixed(1).replace(/\.0$/,'') + 'km';
  }
  function date(value) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''; }
  function normalizeRecord(raw, category, checkedAt) {
    if (!raw || typeof raw !== 'object' || !Object.hasOwn(CATEGORIES, category)) return null;
    const id = text(raw.id, 120), name = text(raw.name, 120), sourceUrl = safeUrl(raw.sourceUrl);
    if (!id || !name || !sourceUrl || (raw.status && raw.status !== 'active') || raw.excludeFromDateGuide === true) return null;
    const coordinate = point(raw);
    const route = category === 'drive' && Array.isArray(raw.route) ? raw.route.filter(stop => stop && typeof stop === 'object').slice(0, 7).map(stop => ({name:text(stop.name,120),address:text(stop.address,250),...point(stop),...(stop.geoApprox === true ? {geoApprox:true} : {}),sourceUrl:safeUrl(stop.sourceUrl)})).filter(stop => stop.name) : [];
    return {
      id, name, category, region:REGIONS.includes(raw.region) ? raw.region : '', city:text(raw.city || raw.district, 80), address:text(raw.address, 250),
      lat:coordinate ? coordinate.lat : null, lng:coordinate ? coordinate.lng : null, ...(raw.geoApprox === true ? {geoApprox:true} : {}),
      summary:text(raw.summary, 700), tags:Array.isArray(raw.tags) ? [...new Set(raw.tags.map(tag => text(tag,30)).filter(Boolean))].slice(0,8) : [],
      indoor:category === 'walk' || category === 'drive' ? false : typeof raw.indoor === 'boolean' ? raw.indoor : null,
      reservation:['required','recommended','walk-in','unknown'].includes(raw.reservation) ? raw.reservation : 'unknown',
      bookingNote:text(raw.bookingNote), scheduleNote:text(raw.scheduleNote), priceNote:text(raw.priceNote), accessNote:text(raw.accessNote), parkingNote:text(raw.parkingNote),
      website:safeUrl(raw.website), photoPageUrl:safeUrl(raw.photoPageUrl), sourceUrl, sourceName:text(raw.sourceName,120), sourceCheckedAt:date(raw.sourceCheckedAt) || date(checkedAt),
      photos:normalizePhotos(raw.photos),
      verificationSources:Array.isArray(raw.verificationSources) ? [...new Set(raw.verificationSources.map(safeUrl).filter(Boolean))].slice(0,6) : [],
      route, routeNote:text(raw.routeNote), coordinateNote:text(raw.coordinateNote || (raw.coordinateSource && raw.coordinateSource.note)),
      pathDistanceKm:typeof raw.pathDistanceKm === 'number' ? raw.pathDistanceKm : null,
      suggestedStayMinutes:typeof raw.suggestedStayMinutes === 'number' ? raw.suggestedStayMinutes : null
    };
  }
  function normalizeCatalog(placesData, drivesData, walksData, exclusionsData) {
    const list = (data, key) => data && Array.isArray(data[key]) ? data[key] : [];
    const excluded = new Set(list(exclusionsData,'exclusions').filter(Boolean).map(item => typeof item === 'string' ? item : item.id));
    const rows = [
      ...list(placesData,'places').map(row => normalizeRecord(row, row && row.category, placesData.updatedAt)),
      ...list(drivesData,'drives').map(row => normalizeRecord(row, 'drive', drivesData.updatedAt)),
      ...list(walksData,'walks').map(row => normalizeRecord(row, 'walk', walksData.sourceCheckedAt))
    ];
    const ids = new Set();
    const places = rows.filter(row => {
      if (!row || excluded.has(row.id) || ids.has(row.id)) return false;
      ids.add(row.id); return true;
    });
    return {places, lastUpdated:places.map(p => p.sourceCheckedAt).filter(Boolean).sort().at(-1) || '', hiddenCount:rows.filter(row => row && excluded.has(row.id)).length};
  }
  function key(value) { return text(value,1500).normalize('NFKC').toLocaleLowerCase('ko').replace(/[\s\p{P}\p{S}]/gu,''); }
  function nameKey(value) { return key(text(value).replace(/^(?:19|20)\d{2}\s*년?\s*/, '').replace(/\s*(?:일원|일대|주변)$/, '')); }
  function addressKey(value) {
    const address = text(value).replace(/서울특별시/g,'서울').replace(/(?:부산|대구|인천|광주|대전|울산)광역시/g, s => s.slice(0,2)).replace(/세종특별자치시/g,'세종').replace(/경기도/g,'경기').replace(/강원(?:특별자치)?도/g,'강원').replace(/충청북도/g,'충북').replace(/충청남도/g,'충남').replace(/전북특별자치도|전라북도/g,'전북').replace(/전라남도/g,'전남').replace(/경상북도/g,'경북').replace(/경상남도/g,'경남').replace(/제주특별자치도/g,'제주').split(/[,(（]/)[0].replace(/\s+\d+\s*층.*$/, '');
    const road = address.match(/^(.+(?:대로|로|길))\s+(\d+(?:-\d+)?)(?:\s|$)/);
    return key(road ? road[1] + ' ' + road[2] : address);
  }
  function closeCoordinates(a, b) {
    if (!point(a) || !point(b)) return false;
    const dx = (a.lng - b.lng) * Math.cos(a.lat * Math.PI / 180) * 111, dy = (a.lat - b.lat) * 111;
    return Math.hypot(dx,dy) < 0.2;
  }
  function sameLocation(a, b) {
    if (a.region && b.region && a.region !== b.region) return false;
    const aa = addressKey(a.address), ba = addressKey(b.address);
    // Nearby branches and house numbers 10/100 are different venues. Coordinates
    // are only a fallback when an address is absent, never an override of it.
    return aa && ba ? aa === ba : closeCoordinates(a,b);
  }
  function crossCatalogMatches(places, restaurantsData, eventsData) {
    const index = new Map();
    const add = (name, row, catalog) => {
      const k = nameKey(name); if (!k) return;
      if (!index.has(k)) index.set(k,[]);
      index.get(k).push({row,catalog});
    };
    (restaurantsData && restaurantsData.restaurants || []).forEach(row => { add(row.name,row,'restaurants'); (row.aliases || []).forEach(alias => add(alias,row,'restaurants')); });
    (eventsData && eventsData.events || []).forEach(row => {
      add(row.title,row,'festivals'); add(row.venue,row,'festivals');
      text(row.venue).split(/[·ㆍ/]/).forEach(name => add(name,row,'festivals'));
    });
    const matches = [];
    places.forEach(place => {
      const names = [place.name];
      if (place.category === 'walk') names.push(place.name.replace(/\s*(?:해변\s*산책|해안\s*산책|산책\s*코스|산책길|산책로|테마거리|산책)$/, ''));
      const candidates = [...new Set(names.map(nameKey))].flatMap(name => index.get(name) || []);
      const match = candidates.find(item => sameLocation(place,item.row));
      if (match) matches.push({id:place.id,catalog:match.catalog,matchedId:match.row.id,matchedName:match.row.name || match.row.title,reason:'같은 이름과 주소 또는 지도 위치'});
    });
    return matches.sort((a,b) => a.id.localeCompare(b.id));
  }
  function interleave(groups) {
    const result = [];
    for (let i=0; groups.some(group => i < group.length); i++) for (const group of groups) if (group[i]) result.push(group[i]);
    return result;
  }
  function balanced(places) {
    const categories = Object.keys(CATEGORIES).map(category => {
      const regions = new Map();
      for (const place of places) {
        if (place.category !== category) continue;
        const region = place.region || '', city = place.city || '';
        if (!regions.has(region)) regions.set(region,new Map());
        const cities = regions.get(region);
        if (!cities.has(city)) cities.set(city,[]);
        cities.get(city).push(place);
      }
      // Photos can lead within a district, but cannot hide an entire region or
      // district behind the photographed places in a larger one.
      return interleave([...REGIONS,''].filter(region => regions.has(region)).map(region =>
        interleave([...regions.get(region).values()].map(city =>
          city.sort((a,b) => Number(!!b.photos?.length) - Number(!!a.photos?.length))))));
    });
    return interleave(categories);
  }
  const searchIndex = new WeakMap();
  function matches(place,terms) {
    if (!terms.length) return true;
    const raw = [place.name,CATEGORIES[place.category],place.region,place.city,place.address,place.summary,...place.tags].join(' ');
    let entry = searchIndex.get(place);
    if (entry?.raw !== raw) {
      entry = {raw, normalized:key(raw)};
      searchIndex.set(place,entry);
    }
    return terms.every(term => entry.normalized.includes(term));
  }
  function filterPlaces(places, filters = {}, saved = new Set(), counts = null) {
    const terms = text(filters.query,200).split(/\s+/).map(key).filter(Boolean);
    let result = places.filter(place =>
      (!filters.region || filters.region === 'all' || filters.region === place.region) &&
      (filters.environment !== 'indoor' || place.indoor === true) &&
      (filters.environment !== 'outdoor' || place.indoor === false) &&
      (!filters.savedOnly || saved.has(place.id)) &&
      matches(place,terms)
    );
    if (counts) {
      counts.all = result.length;
      for (const id of Object.keys(CATEGORIES)) counts[id] = 0;
      for (const place of result) counts[place.category]++;
    }
    if ((filters.category && filters.category !== 'all') || filters.photosOnly) {
      result = result.filter(place =>
        (!filters.category || filters.category === 'all' || filters.category === place.category) &&
        (!filters.photosOnly || place.photos?.length > 0));
    }
    if (filters.sort === 'name') result.sort((a,b) => a.name.localeCompare(b.name,'ko'));
    else if (filters.sort === 'recent') result.sort((a,b) => b.sourceCheckedAt.localeCompare(a.sourceCheckedAt) || a.name.localeCompare(b.name,'ko'));
    else if (filters.sort === 'distance' && positionPoint(filters.position)) {
      result = result.map(place => ({place,distance:distanceKm(place,filters.position)}))
        .sort((a,b) => (a.distance === b.distance ? 0 : a.distance - b.distance) || a.place.name.localeCompare(b.place.name,'ko') || a.place.id.localeCompare(b.place.id,'ko'))
        .map(item => item.place);
    }
    else result = balanced(result);
    return result;
  }
  function mapSearchUrl(place) { return 'https://map.kakao.com/link/search/' + encodeURIComponent([place.name,place.address].filter(Boolean).join(' ')); }
  function routeUrl(points, mode = 'car') {
    if (!Array.isArray(points) || !points.length || points.length > 7 || !points.every(point)) return '';
    const stops = points.map(p => encodeURIComponent(text(p.name,120)) + ',' + p.lat + ',' + p.lng);
    if (stops.length === 1) return 'https://map.kakao.com/link/to/' + stops[0];
    if (!['car','traffic','walk'].includes(mode) || mode === 'traffic' && stops.length > 2) return '';
    return 'https://map.kakao.com/link/by/' + mode + '/' + stops.join('/');
  }
  return {CATEGORIES,REGIONS,safeUrl,normalizePhotos,point,distanceKm,formatDistance,normalizeRecord,normalizeCatalog,filterPlaces,crossCatalogMatches,nameKey,addressKey,mapSearchUrl,routeUrl};
});
