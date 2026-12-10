/* Use published arrival stations/terminals on the destination side of a date. */
(function (root, factory) {
  'use strict';
  const common = typeof module === 'object' && module.exports;
  const api = factory(common ? require('./date-arrival-hubs.js') : root.dooriDateArrivalHubs);
  if (common) module.exports = api;
  root.dooriDateArrivals = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rows) {
  'use strict';

  // Single-leg straight-line limits for the planner's long local itineraries.
  const reach = {walk:1.1, traffic:3.5};
  const visitKinds = new Set(['cafe','walk','event','unique']);
  const text = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  function regionKey(value) {
    return text(value).replace(/(?:특별자치[시도]|특별시|광역시|도|시)$/, '')
      .replace(/^(경상|충청|전라)([남북])$/, (_, name, side) => name[0] + side);
  }
  function cityMatches(city, address, query, region) {
    const parts = text(query).split(' ');
    if (regionKey(parts[0]) === region) parts.shift();
    const area = parts.join(' ');
    if (!area || area === '전체') return true;
    return (' ' + text(city) + ' ').includes(' ' + area + ' ') ||
      (' ' + text(address) + ' ').includes(' ' + area + ' ');
  }
  function hasPoint(p) {
    return !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 &&
      Math.abs(p.lng) <= 180 && (p.lat !== 0 || p.lng !== 0);
  }
  const catalog = [];
  const seen = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = text(row?.name), region = regionKey(row?.region), city = text(row?.city);
    if (!name || !region || !hasPoint(row) || row.lat < 32 || row.lat > 40 || row.lng < 124 || row.lng > 132 ||
        !['rail','bus-terminal'].includes(row.type) || !/^https?:\/\/[^/\s]+/i.test(text(row.sourceUrl))) continue;
    const id = row.type + ':' + region + ':' + name;
    if (seen.has(id)) continue;
    seen.add(id);
    const hub = Object.freeze({id, kind:'arrival', type:row.type, name, region, city,
      lat:row.lat, lng:row.lng, sourceUrl:row.sourceUrl});
    catalog.push({hub, address:row.address});
  }
  catalog.sort((a,b) => a.hub.name.localeCompare(b.hub.name,'ko') || a.hub.id.localeCompare(b.hub.id,'ko'));

  function arrivalHubs(region, city, transport, range) {
    const area = regionKey(region);
    if (range !== 'long' || !Object.hasOwn(reach, transport) || !area || area === '전체') return [];
    return catalog.filter(({hub,address}) => hub.region === area && cityMatches(hub.city,address,city,area))
      .map(entry => entry.hub);
  }
  function sameVenue(a,b) {
    return a === b || (!!a.id && a.id === b.id) ||
      (!!a.name && a.name === b.name && (a.address && a.address === b.address || a.lat === b.lat && a.lng === b.lng));
  }
  function validDistance(value) {
    return Number.isFinite(value) && value >= 0 ? value : Infinity;
  }
  function better(a,b) {
    if (!b) return true;
    for (let i=0; i<a.length; i++) {
      if (a[i] !== b[i]) return a[i] < b[i];
    }
    return false;
  }
  function chooseArrivalHub(options, candidates, matchTheme, distanceKm) {
    if (!options || hasPoint(options.origin)) return null;
    const places = Array.isArray(candidates) ? candidates : [];
    const required = options.requiredPlace || (options.requiredPlaceId ? places.find(p => p?.id === options.requiredPlaceId) : null);
    const area = regionKey(options.region);
    const region = area && area !== '전체' ? area : regionKey(required?.region || options.stay?.region);
    const hubs = arrivalHubs(region, options.city, options.transport, options.range);
    if (options.arrivalHubId) return hubs.find(hub => hub.id === options.arrivalHubId) || null;
    if (!hubs.length || typeof distanceKm !== 'function' ||
        ((required || options.requiredPlaceId) && !hasPoint(required))) return null;
    const radius = reach[options.transport], pins = [required, options.stay].filter(hasPoint);
    const themed = typeof matchTheme === 'function' && !!options.theme && options.theme !== 'auto';
    const local = places.filter(p => hasPoint(p) && (p.kind === 'food' || visitKinds.has(p.kind)) &&
      regionKey(p.region) === region && cityMatches(p.city, p.address, options.city, region))
      .map(p => ({p, themed:!!(themed && matchTheme(p,options.theme))}));
    let best = null, bestScore = null;
    for (const hub of hubs) {
      const pinDistances = pins.map(p => validDistance(distanceKm(hub,p)));
      if (pinDistances.some(km => km > radius)) continue;
      const nearby = local.map(item => ({...item, km:validDistance(distanceKm(hub,item.p))}))
        .filter(item => item.km <= radius);
      nearby.sort((a,b) => a.km - b.km);
      const meals = nearby.filter(item => item.p.kind === 'food');
      const mealGroups = themed ? [meals.filter(item => item.themed), meals.filter(item => !item.themed)] : [meals];
      const visits = nearby.filter(item => visitKinds.has(item.p.kind));
      // Check that the two visits connect to each other as well as to the station.
      // Score the most useful pair, never the raw number of listings in a large city.
      for (const visit of visits) {
        for (const group of mealGroups) {
          if (!group.length) continue;
          const priorities = [...pinDistances, Number(themed && !group[0].themed && !visit.themed), Number(visit.p.kind === 'cafe')];
          for (const meal of group) {
            // A round trip must cover at least twice the farther stop's straight-line distance.
            if (!better([...priorities, 2 * Math.max(visit.km,meal.km)],bestScore)) break;
            if (sameVenue(visit.p,meal.p)) continue;
            const between = validDistance(distanceKm(visit.p,meal.p));
            if (between > radius) continue;
            const score = [...priorities, meal.km + visit.km + between];
            if (better(score,bestScore)) {best = hub; bestScore = score;}
          }
        }
      }
    }
    return best;
  }
  return Object.freeze({arrivalHubs, chooseArrivalHub});
});
