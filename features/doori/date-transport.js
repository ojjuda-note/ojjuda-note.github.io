/* Official station locations describe nearby access, not a calculated transit route. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.dooriDateTransport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const text = (value, max=160) => typeof value === 'string' ? value.trim().slice(0,max) : '';
  const unique = values => [...new Set(values.filter(Boolean))];
  // Passenger-facing names confirmed by Korail; raw facility names remain in `lines`.
  // https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=22491
  // Gyeongwon is deliberately unmapped: its records span different passenger services.
  const passengerNames={'분당선':'수인분당선','수인선':'수인분당선','일산선':'수도권 3호선','안산과천선':'수도권 4호선'};
  function mergeLines(...lists) {
    const lines=new Map();
    for(const name of lists.flat()){
      const key=name.replace(/\s+/g,'').replace(/도시철도|지하철/g,'').replace(/^(?:서울|부산|대구|인천|대전|광주)(?=\d+호선$)/,'');
      const prior=lines.get(key);
      if(!prior||name.length>prior.length)lines.set(key,name);
    }
    return [...lines.values()];
  }
  function safeUrl(value) {
    try { const url=new URL(value); return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password ? url.href : ''; }
    catch { return ''; }
  }
  function validPoint(point) {
    return point && typeof point.lat==='number' && typeof point.lng==='number' &&
      Number.isFinite(point.lat) && Number.isFinite(point.lng) && point.lat>=32 && point.lat<=40 && point.lng>=124 && point.lng<=132;
  }
  function distanceKm(from,to) {
    if(!validPoint(from)||!validPoint(to))return Infinity;
    const rad=Math.PI/180,dLat=(to.lat-from.lat)*rad,dLng=(to.lng-from.lng)*rad;
    const h=Math.sin(dLat/2)**2+Math.cos(from.lat*rad)*Math.cos(to.lat*rad)*Math.sin(dLng/2)**2;
    return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
  }
  const stationKey = name => text(name).replace(/\([^)]*\)/g,'').replace(/역$/,'').trim();
  const stationLabel = name => name.replace(/\([^)]*\)/g,'').trim().endsWith('역') ? name : name+'역';
  function prepareStations(data={}) {
    const rows=Array.isArray(data)?data:data.stations;
    return (Array.isArray(rows)?rows:[]).flatMap(row=>{
      if(!validPoint(row)||!text(row.name)||row.status==='planned'||row.status==='closed')return [];
      const sourceUrl=safeUrl(row.sourceUrl||data.sourceUrl);
      const lines=unique((Array.isArray(row.lines)?row.lines:[row.line]).map(value=>text(value,80)));
      if(!sourceUrl||!lines.length)return [];
      return [{id:text(row.id),name:text(row.name),lat:row.lat,lng:row.lng,lines,sourceUrl,
        sourceCheckedAt:text(row.sourceCheckedAt||data.sourceCheckedAt,20),dataDate:text(Object.hasOwn(row,'dataDate')?row.dataDate:data.dataDate,20)}];
    });
  }
  function nearbyStations(place,stations,limit=2) {
    if(!validPoint(place)||place.geoApprox)return [];
    const near=stations.filter(station=>Math.abs(station.lat-place.lat)<0.008&&Math.abs(station.lng-place.lng)<0.011)
      .map(station=>({...station,distanceKm:distanceKm(place,station)}))
      .filter(station=>station.distanceKm<=0.8).sort((a,b)=>a.distanceKm-b.distanceKm);
    const groups=[];
    for(const station of near){
      const existing=groups.find(item=>stationKey(item.station)===stationKey(station.name)&&distanceKm(item,station)<=0.25);
      if(existing){existing.lines=mergeLines(existing.lines,station.lines);continue;}
      groups.push({...station,type:'subway',station:station.name,name:stationLabel(station.name)});
    }
    return groups.slice(0,limit);
  }
  function documentedAccess(place) {
    return (Array.isArray(place.transitAccess)?place.transitAccess:[]).filter(access=>
      access && ['subway','bus'].includes(access.type) && safeUrl(access.sourceUrl) &&
      Array.isArray(access.lines) && access.lines.some(line=>text(line,80)))
      .map(access=>({...access,sourceUrl:safeUrl(access.sourceUrl),lines:unique(access.lines.map(line=>text(line,80))),
        station:text(access.station||access.name),name:text(access.name||access.station),note:text(access.note,240)}));
  }
  function enrichPlaces(places,data) {
    const stations=prepareStations(data);
    return places.map(place=>{
      const documented=documentedAccess(place),near=nearbyStations(place,stations);
      const access=[...documented];
      for(const station of near){
        const existing=access.find(item=>item.type==='subway'&&stationKey(item.station)===stationKey(station.station));
        if(existing){
          existing.lines=mergeLines(existing.lines,station.lines);
          existing.distanceKm=station.distanceKm;
        }else access.push(station);
      }
      return {...place,transitAccess:access.slice(0,3).map(item=>({...item,displayLines:mergeLines(item.lines.map(line=>passengerNames[line]||line))}))};
    });
  }
  return {prepareStations,nearbyStations,enrichPlaces,distanceKm};
});
