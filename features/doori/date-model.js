/* Date planning uses published places only. Times below are a plan, not live routing. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.dooriDateModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const REGIONS = {
    '서울특별시':'서울', '서울시':'서울', '부산광역시':'부산', '대구광역시':'대구',
    '인천광역시':'인천', '광주광역시':'광주', '대전광역시':'대전', '울산광역시':'울산',
    '세종특별자치시':'세종', '세종시':'세종', '경기도':'경기', '강원도':'강원',
    '강원특별자치도':'강원', '충청북도':'충북', '충청남도':'충남', '전라북도':'전북',
    '전북특별자치도':'전북', '전라남도':'전남', '경상북도':'경북', '경상남도':'경남',
    '제주도':'제주', '제주특별자치도':'제주'
  };
  const LIMITS = {
    // Walking's daily limit applies to the estimated walking distance, including known park/trail lengths.
    walk: {radius:1.5, leg:1.2, dayDistance:4.5, kmh:4, factor:1.35, overhead:0},
    traffic: {radius:14, leg:12, dayDistance:45, kmh:16, factor:1.45, overhead:12},
    car: {radius:35, leg:30, dayDistance:100, kmh:35, factor:1.4, overhead:8}
  };
  const VARIANTS = [
    {id:'food', title:'맛집 중심', subtitle:'맛있는 식사와 가까운 볼거리를 함께'},
    {id:'festival', title:'축제 중심', subtitle:'그날 열리는 축제·전시를 중심으로'},
    {id:'relax', title:'여유롭게', subtitle:'이동은 짧게, 함께하는 시간은 길게'}
  ];
  const text = (value, max=500) => typeof value === 'string' ? value.trim().slice(0,max) : '';
  const unique = values => [...new Set(values.filter(Boolean))];
  const regionName = value => REGIONS[text(value,40)] || text(value,40);
  function normalizeCity(value,region='') {
    let city=text(value,100).replace(/\s+/g,' ');
    const province=regionName(region);
    if (!city || /[·ㆍ/,;&+]|(?:및|일대|일원|전역|전국|미정|권역)|등\s*$/.test(city)) return '';
    const prefixes=unique([province,...Object.keys(REGIONS).filter(alias=>REGIONS[alias]===province)]).sort((a,b)=>b.length-a.length);
    for (const prefix of prefixes) {
      if (city===prefix) return '';
      if (city.startsWith(prefix+' ')) {city=city.slice(prefix.length).trim();break;}
    }
    if (province==='경기'&&city==='의정부') city='의정부시';
    // A city and its single district are one hierarchy; two districts are not one place.
    if (/^[가-힣]+시 [가-힣]+구$/.test(city)||/^[가-힣]+[시군구]$/.test(city)) return city;
    const local=city.match(/^([가-힣]+[시군](?: [가-힣]+구)?) [가-힣]+[읍면동]$/);
    if (local) return local[1];
    // Sejong has no county/district layer; its named towns are useful exact local choices.
    if (province==='세종'&&/^[가-힣]+[읍면동]$/.test(city)) return city;
    return '';
  }
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value+'T12:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
  }
  function addDays(value, count) {
    if (!validDate(value) || !Number.isInteger(count)) return null;
    const date = new Date(value+'T12:00:00Z');
    date.setUTCDate(date.getUTCDate()+count);
    return date.toISOString().slice(0,10);
  }
  function safeUrl(value) {
    if (typeof value !== 'string' || value.length > 2500) return '';
    try {
      const url = new URL(value);
      return ['https:','http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
    } catch { return ''; }
  }
  function coordinate(value, limit) {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
    const number = Number(value);
    return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
  }
  function coordinates(value) {
    const lat = coordinate(value?.lat,90), lng = coordinate(value?.lng,180);
    return lat !== null && lng !== null && (lat !== 0 || lng !== 0) ? {lat,lng} : {lat:null,lng:null};
  }
  function hasCoordinates(value) {
    const point = coordinates(value);
    return point.lat !== null && point.lng !== null;
  }
  function distanceKm(from,to) {
    if (!hasCoordinates(from) || !hasCoordinates(to)) return null;
    const a=coordinates(from), b=coordinates(to), rad=Math.PI/180;
    const dLat=(b.lat-a.lat)*rad, dLng=(b.lng-a.lng)*rad;
    const h=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLng/2)**2;
    return 6371*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
  }
  function hash(value) {
    let n=2166136261;
    for (const letter of String(value)) n=Math.imul(n^letter.charCodeAt(0),16777619);
    return n>>>0;
  }
  function sourceUrl(value) {
    return [value.officialUrl,value.sourceUrl,
      ...(Array.isArray(value.guides)?value.guides.map(item=>item?.sourceUrl):[]),
      ...(Array.isArray(value.broadcasts)?value.broadcasts.map(item=>item?.sourceUrl):[]),
      value.addressSourceUrl,value.coordinateSource?.url]
      .map(safeUrl).find(url=>{
        if (!url) return false;
        const parsed=new URL(url);
        return !['github.com','raw.githubusercontent.com','api.github.com'].includes(parsed.hostname.toLowerCase())&&
          !/\.(?:json|geojson|csv|tsv)$/i.test(parsed.pathname);
      })||'';
  }
  function positiveNumber(value,max=Infinity) {
    if (value===null||value===undefined||value===''||typeof value==='boolean') return null;
    const number=Number(value);
    return Number.isFinite(number)&&number>=0&&number<=max?number:null;
  }
  function normalizeTransit(value,fallbackUrl='') {
    return (Array.isArray(value)?value:[]).slice(0,8).map(access=>{
      if (!access||!['subway','bus'].includes(access.type)) return null;
      const name=text(access.name||access.station,100),url=access.sourceUrl?safeUrl(access.sourceUrl):fallbackUrl;
      if (!name||!url) return null;
      const distance=positiveNumber(access.distanceKm,100),meters=positiveNumber(access.distanceM,100000);
      return {type:access.type,name,station:text(access.station||access.name,100),
        lines:unique((Array.isArray(access.lines)?access.lines:[]).map(line=>text(line,60))),
        ...coordinates(access),distanceKm:distance===null&&meters!==null?meters/1000:distance,
        distanceIsStraightLine:access.distanceIsStraightLine!==false,
        walkMinutes:positiveNumber(access.walkMinutes,180),note:text(access.note,300),sourceUrl:url,
        sourceCheckedAt:text(access.sourceCheckedAt,20)};
    }).filter(Boolean);
  }
  function mobilityFields(value) {
    const url=sourceUrl(value),parkingUrl=value.parkingSourceUrl?safeUrl(value.parkingSourceUrl):url;
    return {transitAccess:normalizeTransit(value.transitAccess,url),
      parkingStatus:parkingUrl&&['available','limited','unavailable'].includes(value.parkingStatus)?value.parkingStatus:'unknown',
      parkingNote:text(value.parkingNote,400),parkingSourceUrl:parkingUrl,
      suggestedStayMinutes:positiveNumber(value.suggestedStayMinutes,180),
      walkMinutes:positiveNumber(value.walkMinutes,300),pathDistanceKm:positiveNumber(value.pathDistanceKm,50),
      durationNote:text(value.durationNote,300)};
  }
  function normalizePlace(value,kind) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const name=text(value.name||value.title,160);
    if (!name) return null;
    const address=text(value.address,250), region=regionName(value.region);
    const city=normalizeCity(value.city||value.district,region);
    const rawId=text(String(value.id||''),160) || String(hash([name,address,region,city].join('|')));
    const menu=Array.isArray(value.menu)?value.menu.map(item=>text(item,60)).filter(Boolean).slice(0,12):[];
    return {
      id:kind+':'+rawId, sourceId:rawId, name, kind, region, city, address, ...coordinates(value),
      sourceCollection:kind==='food'||kind==='cafe'?'restaurants':kind==='event'?'events':kind==='walk'?'walks':'stays',
      category:text(value.category,60), menu, sourceUrl:sourceUrl(value),
      summary:text(value.summary || [text(value.category),...menu].filter(Boolean).join(' · '),600),
      priceNote:text(value.priceNote,300), scheduleNote:text(value.scheduleNote,400),
      geoApprox:value.geoApprox===true,
      start:validDate(value.start)?value.start:null, end:validDate(value.end)?value.end:null,
      status:text(value.status,40).toLowerCase(), dateStatus:text(value.dateStatus,40).toLowerCase(),
      locationStatus:text(value.locationStatus,40).toLowerCase(),
      sourceCheckedAt:text(value.sourceCheckedAt||value.addressSourceCheckedAt,20),
      accessNote:text(value.accessNote,400), section:text(value.section,40),
      bookingNote:text(value.bookingNote,400),reservation:typeof value.reservation==='boolean'?value.reservation:text(value.reservation,80),
      indoor:typeof value.indoor==='boolean'?value.indoor:null,
      stayType:text(value.stayType,60), website:safeUrl(value.website),
      tags:Array.isArray(value.tags)?value.tags.map(item=>text(item,40)).filter(Boolean).slice(0,20):[],
      checkIn:text(value.checkIn||value.checkin,5), checkOut:text(value.checkOut||value.checkout,5),
      ...mobilityFields(value)
    };
  }
  function normalizeData(restaurantJSON,eventJSON,stayJSON={stays:[]},walkJSON={walks:[]},guideJSON={places:[]}) {
    const restaurants=Array.isArray(restaurantJSON)?restaurantJSON:restaurantJSON?.restaurants;
    const events=Array.isArray(eventJSON)?eventJSON:eventJSON?.events;
    const stays=Array.isArray(stayJSON)?stayJSON:stayJSON?.stays;
    const walks=Array.isArray(walkJSON)?walkJSON:walkJSON?.walks||walkJSON?.places;
    const guides=Array.isArray(guideJSON)?guideJSON:guideJSON?.places;
    const drives=Array.isArray(guideJSON?.drives)?guideJSON.drives:[];
    const excluded=new Set((Array.isArray(guideJSON?.exclusions)?guideJSON.exclusions:[])
      .map(item=>text(typeof item==='string'?item:item?.id,160)).filter(Boolean));
    const result=[];
    for (const row of Array.isArray(restaurants)?restaurants:[]) {
      const kind=/디저트|카페|커피|베이커리/.test(text(row?.category))?'cafe':'food';
      const place=normalizePlace(row,kind); if(place)result.push(place);
    }
    for (const row of Array.isArray(events)?events:[]) {
      const place=normalizePlace(row,'event'); if(place)result.push(place);
    }
    for (const row of Array.isArray(stays)?stays:[]) {
      const place=normalizePlace(row,'stay'); if(place)result.push(place);
    }
    for (const row of Array.isArray(walks)?walks:[]) {
      if (excluded.has(text(row?.id,160))) continue;
      const place=normalizePlace(row,'walk'); if(place)result.push(place);
    }
    for (const row of Array.isArray(guides)?guides:[]) {
      if (!row||!['cafe','unique'].includes(row.category)||!text(row.id,160)||excluded.has(text(row.id,160))) continue;
      const place=normalizePlace(row,row.category);
      if(place)result.push({...place,id:row.category+':guide:'+place.sourceId,publicId:place.sourceId,sourceCollection:'date-guide'});
    }
    for (const drive of drives) {
      const id=text(drive?.id,160),name=text(drive?.name,160),url=safeUrl(drive?.sourceUrl);
      if (!id||!name||!url||excluded.has(id)||drive.status!=='active'||
          !Array.isArray(drive.route)||drive.route.length<2||drive.route.length>7) continue;
      const routeNames=drive.route.map(point=>text(point?.name,160));
      drive.route.forEach((point,index)=>{
        const position=coordinates(point),pointUrl=safeUrl(point?.sourceUrl),pointName=text(point?.name,160);
        if (!pointName||!pointUrl||position.lat===null||position.lat<32||position.lat>40||position.lng<124||position.lng>132) return;
        const address=text(point.address,250),addressParts=address.split(/\s+/),region=regionName(point.region||drive.region);
        const city=normalizeCity(point.city,region)||normalizeCity(addressParts.slice(1,3).join(' '),region)||
          normalizeCity(addressParts[1],region)||normalizeCity(drive.city,region);
        // A course-level note can describe only one attraction. Never apply it to every waypoint.
        const courseSchedule=text(drive.scheduleNote,400);
        const schedule=text(point.scheduleNote,400)||(courseSchedule.startsWith(pointName+' 공식 안내:')?courseSchedule:'');
        const place=normalizePlace({...point,id:id+':'+index,name:pointName,address,region,city,...position,
          category:'drive',status:point.status||drive.status,sourceUrl:pointUrl,
          sourceCheckedAt:point.sourceCheckedAt||drive.sourceCheckedAt,scheduleNote:schedule,
          summary:text(point.summary,600)||name+'에 소개된 방문지예요.',
          bookingNote:point.bookingNote||drive.bookingNote,priceNote:point.priceNote||drive.priceNote},'drive');
        if (place) result.push({...place,id:'drive:guide:'+id+':'+index,sourceCollection:'date-guide',
          driveId:id,driveName:name,driveSourceUrl:url,driveRouteNames:routeNames.slice(),driveRouteIndex:index,
          driveRouteNote:text(drive.routeNote,500),driveAccessNote:text(drive.accessNote,400),
          driveParkingNote:text(drive.parkingNote,400),driveScheduleNote:courseSchedule});
      });
    }
    const seen=new Set();
    return result.filter(place=>!seen.has(place.id)&&seen.add(place.id));
  }
  function availableOn(place,date) {
    if (!place || !validDate(date)) return false;
    if (/cancel|tentative|postponed|undecided|unconfirmed|closed|inactive|취소|미정|연기/.test(place.status||'')) return false;
    if (/unmapped|undecided|planned|unconfirmed/.test(place.locationStatus||'')) return false;
    if ((place.kind==='walk'||place.kind==='unique'||place.kind==='drive'||place.publicId)&&!safeUrl(place.sourceUrl)) return false;
    if ((place.publicId||place.kind==='drive')&&place.status!=='active') return false;
    if (place.kind==='walk'&&place.status&&place.status!=='active') return false;
    if (place.kind==='event') {
      if (/tentative|undecided|unconfirmed|미정|잠정/.test(place.dateStatus||'')) return false;
      if (!(validDate(place.start)&&validDate(place.end)&&place.start<=place.end&&place.start<=date&&date<=place.end)) return false;
    }
    const weekday='일월화수목금토'[new Date(date+'T12:00:00Z').getUTCDay()];
    return !weeklyClosedDays(place.scheduleNote).has(weekday);
  }
  function weeklyClosedDays(value) {
    const note=text(value,1000),closed=new Set(),week='일월화수목금토';
    for (const match of note.matchAll(/([^.!?;\n]*?)(?:휴관|휴무)/g)) {
      if (/^\s*(?:하지\s*않|없|아님)/.test(note.slice(match.index+match[0].length))) continue;
      const clause=match[1];
      // Monthly patterns and lunar/public holidays need their own dated evidence.
      if (/매월|첫째|둘째|셋째|넷째|다섯째|마지막\s*주/.test(clause)) continue;
      const tokens=clause.replace(/\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?|\d{1,2}\s*일/g,' 휴일 ')
        .match(/[가-힣]+|[^가-힣\s]/g)||[];
      let days=[],rangeStart=null;
      for (let token of tokens) {
        if (/^[,·ㆍ/]+$/.test(token)||token==='매주') continue;
        if (/^[~～–-]$/.test(token)&&days.length) {rangeStart=days.pop();continue;}
        token=token.replace(/^매주/,'');
        const day=token.match(/^([일월화수목금토])(?:요일)?(?:은|는|마다|에는|에|만|과|와)?$/);
        if (day) {
          if (rangeStart!==null) {
            for(let index=week.indexOf(rangeStart),count=0;count<7;count++,index=(index+1)%7) {
              days.push(week[index]);if(week[index]===day[1])break;
            }
            rangeStart=null;
          } else days.push(day[1]);
          continue;
        }
        if (/^(?:(?:법정공휴일|공휴일|휴일|설날|설|추석|명절|당일|연휴|및|과|와|또는))+$/.test(token)) continue;
        // An unrelated phrase breaks the closure list (for example "월요일 정상 운영, 화요일 휴무").
        days=[];rangeStart=null;
      }
      for(const day of days)closed.add(day);
    }
    return closed;
  }
  function cityMatches(place,city) {
    if (!city || city==='전체') return true;
    return place.city===city || place.city.startsWith(city+' ') || place.city.split(' ')[0]===city;
  }
  function timeMinutes(value, fallback) {
    if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return fallback;
    return Number(value.slice(0,2))*60+Number(value.slice(3));
  }
  const timeText = minutes => String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  function normalizedOptions(options={}) {
    const date=text(options.date,10);
    if (!validDate(date)) throw Error('데이트 날짜를 다시 선택해 주세요.');
    const start=timeMinutes(options.startTime,720), end=timeMinutes(options.endTime,1200);
    if (end<=start || end-start<60) throw Error('데이트 시간은 같은 날 1시간 이상으로 선택해 주세요.');
    const days=Math.max(1,Math.min(3,Math.trunc(Number(options.days)||1)));
    const transport=Object.hasOwn(LIMITS,options.transport)?options.transport:'walk';
    let stay=null;
    if (days>1&&options.stay?.name) {
      stay={...options.stay,...coordinates(options.stay),kind:'stay',
        id:text(options.stay.id,180)||'stay:custom-'+hash(options.stay.name+'|'+(options.stay.address||'')),
        name:text(options.stay.name,160),address:text(options.stay.address,250),
        sourceUrl:safeUrl(options.stay.sourceUrl),geoApprox:options.stay.geoApprox===true};
    }
    const origin=hasCoordinates(options.origin)?{...coordinates(options.origin),
      ...(text(options.origin.name,160)?{name:text(options.origin.name,160)}:{}),
      ...(text(options.origin.address,250)?{address:text(options.origin.address,250)}:{})}:null;
    return {...options,date,days,transport,stay,origin,region:regionName(options.region),city:normalizeCity(options.city,options.region),
      requiredPlaceId:text(options.requiredPlaceId,220),
      startTime:timeText(start),endTime:timeText(end),start,end,
      budget:['low','mid','high'].includes(options.budget)?options.budget:'any',seed:Number(options.seed)||0,
      checkIn:timeMinutes(options.checkIn||options.checkin||stay?.checkIn||stay?.checkin,900),
      checkOut:timeMinutes(options.checkOut||options.checkout||stay?.checkOut||stay?.checkout,660)};
  }
  function filterCandidates(places,options={}) {
    const date=options.date, region=regionName(options.region), city=normalizeCity(options.city,region);
    const excluded=new Set(options.excludeIds||[]);
    const anchor=hasCoordinates(options.anchor)?options.anchor:null;
    const radius=Number.isFinite(options.radius)?options.radius:Infinity;
    return (Array.isArray(places)?places:[]).filter(place=>{
      if (!place || !hasCoordinates(place) || excluded.has(place.id)) return false;
      if (place.kind==='drive'&&options.transport!=='car') return false;
      if (region && region!=='전체' && regionName(place.region)!==region) return false;
      if (!cityMatches(place,city)&&!(place.kind==='walk'&&anchor&&Number.isFinite(radius)&&distanceKm(anchor,place)<=radius)) return false;
      if (options.kind && place.kind!==options.kind) return false;
      if (date && !availableOn(place,date)) return false;
      if (!date && place.kind==='event') return false;
      return !anchor || distanceKm(anchor,place)<=radius;
    });
  }
  function eventWindow(place) {
    if (place.kind==='stay') return null;
    // Only a simple, explicit common window is used. Conflicting sessions stay unverified.
    const matches=[...(place.scheduleNote||'').matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\s*[~～–-]\s*(?:(다음\s*날|익일)\s*)?(24:00|(?:[01]?\d|2[0-3]):[0-5]\d)(?!\d)/g)];
    if (!matches.length) return null;
    const ranges=matches.map(match=>{
      const open=Number(match[1])*60+Number(match[2]),parts=match[4].split(':').map(Number);
      let close=parts[0]*60+parts[1];
      // Keep the advertised opening time on this planning day; do not assume a prior day's overnight service.
      if(match[3]||close<open)close+=1440;
      return {open,close};
    }).filter(range=>range.close>range.open);
    if(!ranges.length)return null;
    const open=Math.max(...ranges.map(range=>range.open)),close=Math.min(...ranges.map(range=>range.close));
    return close>open?{open,close}:null;
  }
  function nightVisit(place) {
    return place?.kind==='event'&&/야간|점등|빛축제|불빛|빛 조형|달빛/.test([place.name,place.summary,place.scheduleNote,...(place.tags||[])].join(' '));
  }
  function transitAccess(place) {
    return (Array.isArray(place?.transitAccess)?place.transitAccess:[]).filter(access=>{
      if (!access||!['subway','bus'].includes(access.type)||!text(access.station||access.name)||!safeUrl(access.sourceUrl)) return false;
      const distance=positiveNumber(access.distanceKm),minutes=positiveNumber(access.walkMinutes);
      return (distance===null||distance<=.8)&&(minutes===null||minutes<=15);
    });
  }
  function parkingStatus(place) {
    return safeUrl(place?.parkingSourceUrl||place?.sourceUrl)&&['available','limited','unavailable'].includes(place?.parkingStatus)?place.parkingStatus:'unknown';
  }
  function vehicleRestriction(place) {
    return /(?:도로|차량|교통)\s*(?:일부\s*)?(?:차량)?\s*통제|차량\s*(?:진입|출입)\s*(?:금지|불가)/.test(place?.accessNote||'');
  }
  function transportPreference(place,transport) {
    if (transport==='walk') return place.geoApprox ? .5 : 0;
    if (transport==='car') {
      const status=parkingStatus(place);
      return (status==='available'?-4:status==='limited'?-1:status==='unavailable'?7:0)+(vehicleRestriction(place)?4:0);
    }
    const access=transitAccess(place);
    if (!access.length) return 3.5;
    const distances=access.map(item=>positiveNumber(item.distanceKm)).filter(value=>value!==null);
    // The source's railway facility name is not necessarily a passenger service or a through route.
    return distances.length?Math.min(...distances)*2:1;
  }
  function transportReason(place,transport) {
    if (transport==='walk') return place.kind==='walk'?'공식 안내가 있는 산책 장소를 가까운 동선에 담았어요.':'장소 사이 도보 이동을 줄이도록 가까운 위치로 묶었어요.';
    if (transport==='traffic') return transitAccess(place).length?'역·정류장 접근 정보가 있어 우선했어요. 실제 노선은 길찾기에서 확인해 주세요.':'역·정류장 접근 정보가 부족해요. 실제 버스·지하철 길찾기를 확인해 주세요.';
    if (vehicleRestriction(place)) return '차량 통제 안내가 있어요. 적용 구간·시간을 확인해 주세요.';
    const status=parkingStatus(place);
    return status==='available'?'주차 안내가 있는 장소를 우선했어요. 요금·만차 여부는 방문 전 확인해 주세요.':
      status==='limited'?'주차 공간 제한 안내가 있어요. 방문 전 확인해 주세요.':
      status==='unavailable'?'주차 불가 안내가 있어요. 주변 주차장 확인이 필요해요.':'주차 정보가 확인되지 않아 방문 전 확인이 필요해요.';
  }
  function transportSummary(transport) {
    return transport==='walk'?'가까운 맛집·산책 장소를 묶고, 거리 정보가 있는 산책길도 함께 고려해 걷는 부담을 줄여요.':
      transport==='traffic'?'역·정류장 접근 안내가 있거나, 확인된 역과 가까운 장소를 우선해요. 실제 승하차·환승은 구간별 길찾기에서 확인해 주세요.':
      '드라이브에 소개된 방문지도 살펴보고, 주차 안내와 이동 범위를 고려해 코스를 골라요.';
  }
  function travelEstimate(from,to,transport) {
    const distance=distanceKm(from,to), mode=transport==='traffic'&&distance!==null&&distance<=.8?'walk':transport;
    const limit=LIMITS[mode]||LIMITS.walk;
    if (distance===null) return {travelDistanceKm:null,travelEstimateMinutes:null,travelIsEstimate:true,travelDistanceBasis:'straight-line',travelMode:mode};
    const accessDistance=point=>{
      const values=transitAccess(point).map(access=>positiveNumber(access.distanceKm)).filter(value=>value!==null);
      return values.length?Math.min(...values):0;
    };
    const accessWalking=mode==='traffic'?(accessDistance(from)+accessDistance(to))*LIMITS.walk.factor:0;
    const minutes=distance<.04?0:Math.ceil((distance*limit.factor/limit.kmh*60+limit.overhead+accessWalking/LIMITS.walk.kmh*60)/5)*5;
    return {travelDistanceKm:Math.round(distance*100)/100,travelEstimateMinutes:minutes,travelIsEstimate:true,
      travelDistanceBasis:'straight-line',travelMode:mode};
  }
  function rank(place,seed) { return hash(place.id+'|'+seed)/4294967296; }
  function chooseAnchor(candidates,options,variant) {
    if (options.requiredPlace) return options.requiredPlace;
    if (options.stay && hasCoordinates(options.stay)) return options.stay;
    if (options.origin) return options.origin;
    if (!candidates.length) return null;
    const events=candidates.filter(place=>place.kind==='event');
    const foods=candidates.filter(place=>place.kind==='food');
    const walks=candidates.filter(place=>place.kind==='walk');
    let choices=variant.id==='festival'&&events.length?events:foods.length?foods:candidates;
    if (options.transport==='walk'&&variant.id!=='festival'&&walks.length) choices=walks;
    if (options.transport==='traffic') {
      const accessible=choices.filter(place=>transitAccess(place).length);
      const accessDestinations=candidates.filter(place=>transitAccess(place).length);
      if (accessible.length||accessDestinations.length) choices=accessible.length?accessible:accessDestinations;
    }
    if (options.transport==='car') {
      const parking=choices.filter(place=>parkingStatus(place)==='available'&&!vehicleRestriction(place));
      const parkingDestinations=candidates.filter(place=>parkingStatus(place)==='available'&&!vehicleRestriction(place));
      if (parking.length||parkingDestinations.length) choices=parking.length?parking:parkingDestinations;
    }
    const radius=LIMITS[options.transport].radius*(variant.id==='relax'?.7:1);
    if (variant.id==='relax') {
      const discoveries=candidates.filter(place=>place.sourceCollection==='date-guide'&&
        ['unique','drive'].includes(place.kind)&&candidates.some(other=>other.kind==='food'&&
          distanceKm(place,other)<=Math.min(radius,LIMITS[options.transport].leg)));
      const scenic=options.transport==='car'?discoveries.filter(place=>place.kind==='drive'):[];
      if (scenic.length||discoveries.length) choices=scenic.length?scenic:discoveries;
    }
    // Choose a useful local cluster, never a region's arithmetic centroid across a sea or mountain.
    return choices.map(place=>{
      let count=0;
      const near={food:0,cafe:0,event:0,walk:0,unique:0,drive:0},clusterRadius=options.transport==='walk'?Math.min(radius,LIMITS.walk.leg):radius;
      for (const candidate of candidates) {
        const distance=distanceKm(place,candidate);
        if (distance<=clusterRadius) {
          if (Object.hasOwn(near,candidate.kind)) near[candidate.kind]++;
          count+=(['walk','unique','drive'].includes(candidate.kind)?3:candidate.kind==='event'?5:candidate.kind==='cafe'?2:1)*(1-distance/(radius*2));
        }
      }
      // Many exhibitions at one venue must not outweigh a walkable meal/café/visit cluster.
      if (options.transport==='walk') count=(near.food?20:0)+(near.cafe?8:0)+(near.walk?6:0)+(near.event?3:0)+
        (near.unique?4:0)+Math.min(near.food,4)+Math.min(near.cafe,3)+Math.min(near.walk,2)+Math.min(near.event,2)+Math.min(near.unique,2);
      return {place,score:count+rank(place,options.seed+variant.id)*2};
    }).sort((a,b)=>b.score-a.score)[0].place;
  }
  function knownWalkDistance(stops) {
    return stops.reduce((sum,place)=>sum+(place.kind==='walk'?positiveNumber(place.pathDistanceKm,50)||0:0),0);
  }
  function distanceWithinLimit(distance,stops,transport) {
    if (distance===null) return true;
    const limit=LIMITS[transport];
    return (transport==='walk'?distance*limit.factor+knownWalkDistance(stops):distance)<=limit.dayDistance;
  }
  function routeFits(previous,place,anchor,limit,totalDistance,transport,stops) {
    const anchorDistance=distanceKm(anchor,place),leg=distanceKm(previous,place)||0;
    return (anchorDistance===null||anchorDistance<=limit.radius)&&leg<=limit.leg&&distanceWithinLimit(totalDistance+leg,[...stops,place],transport);
  }
  function makeStop(place,slot,time,duration,travel,transport) {
    return {...place,slot,time:timeText(time),duration,durationIsPlanned:true,timeIsPlanned:true,
      transportReason:transportReason(place,transport),...travel};
  }
  function visitPreference(place,variant,transport) {
    if (variant.id==='relax'&&place.sourceCollection==='date-guide'&&['unique','drive'].includes(place.kind)) return place.kind==='drive'&&transport==='car'?-6:-5;
    const firstKind=variant.id==='festival'||transport==='traffic'?'event':'walk';
    return place.kind===firstKind?0:variant.id==='festival'?5:transport==='walk'?3:1;
  }
  function identityKeys(place) {
    const compact=value=>text(value,500).normalize('NFKC').toLocaleLowerCase('ko').replace(/[\s\p{P}\p{S}]+/gu,'');
    const name=compact(place?.name),address=compact(place?.address),keys=[place?.id];
    if (name&&address) keys.push('venue:'+name+'|'+address);
    if (place?.sourceCollection&&place?.sourceId) keys.push('source:'+place.sourceCollection+'|'+place.sourceId);
    return keys.filter(Boolean);
  }
  function sameVenue(a,b) {
    const other=new Set(identityKeys(b));
    return identityKeys(a).some(key=>other.has(key));
  }
  function usedPlace(place,used) { return identityKeys(place).some(key=>used.has(key)); }
  function visitDuration(place,fallback) {
    return place.kind==='walk'?Math.min(90,Math.max(20,positiveNumber(place.suggestedStayMinutes,180)||45)):
      place.kind==='drive'?Math.min(90,Math.max(20,positiveNumber(place.suggestedStayMinutes,180)||45)):
      place.kind==='unique'?Math.max(30,positiveNumber(place.suggestedStayMinutes,180)||90):
      place.kind==='cafe'?Math.max(30,positiveNumber(place.suggestedStayMinutes,180)||fallback):fallback;
  }
  function dayMetrics(day,transport) {
    const distance=dayDistance(day),walking=transport==='walk';
    return {travelDistanceKm:distance,travelIsEstimate:true,travelDistanceBasis:'straight-line',
      walkingDistanceEstimateKm:walking&&distance!==null?Math.round((distance*LIMITS.walk.factor+knownWalkDistance(day.stops))*100)/100:null,
      walkingDistanceIsPartial:walking&&(distance===null||day.stops.some(stop=>stop.kind==='walk'&&positiveNumber(stop.pathDistanceKm)===null))};
  }
  function buildDay(places,options,variant,date,anchor,used,dayIndex) {
    const baseLimit=LIMITS[options.transport],limit={...baseLimit,radius:baseLimit.radius*(variant.id==='relax'?.7:1)};
    const warnings=[];
    const required=dayIndex===0?options.requiredPlace:null;
    const origin=dayIndex>0&&hasCoordinates(options.stay)?options.stay:options.origin;
    const dayStart=Math.max(options.start,dayIndex===options.days-1&&dayIndex>0&&options.stay?options.checkOut:options.start);
    const candidates=filterCandidates(places,{...options,date,anchor,radius:limit.radius,excludeIds:[...used]})
      .filter(place=>place.kind!=='stay'&&!(place.kind==='drive'&&origin&&sameVenue(place,origin)));
    let now=dayStart, previous=origin, totalDistance=0;
    const stops=[];
    const distanceWeight=options.transport==='walk'?1.8:options.transport==='traffic'?.35:.13;
    const preferredVisit=candidates.filter(place=>['event','walk','unique','drive'].includes(place.kind)).map(place=>({place,
      score:visitPreference(place,variant,options.transport)+transportPreference(place,options.transport)+
        (distanceKm(anchor,place)||0)*distanceWeight+rank(place,options.seed+dayIndex+variant.id)*.1
    })).sort((a,b)=>a.score-b.score)[0]?.place;
    const night=nightVisit(preferredVisit)||(eventWindow(preferredVisit||{})?.open||0)>=1020;
    const lunchSlot=dayStart>=1020?'dinner':'lunch';
    const cafeDuration=options.end-dayStart<180?45:60;
    const templates=[{kind:'food',slot:lunchSlot,duration:60,min:dayStart}];
    if (night) templates.push({kind:'cafe',slot:'cafe',duration:cafeDuration,min:dayStart+60},{kind:'visit',slot:'visit',duration:90,min:1020});
    else templates.push({kind:'visit',slot:'visit',duration:variant.id==='festival'?120:90,min:dayStart+75},{kind:'cafe',slot:'cafe',duration:cafeDuration,min:dayStart+60});
    if (variant.id==='food'&&lunchSlot!=='dinner'&&options.end>=1140) templates.push({kind:'food',slot:'dinner',duration:60,min:1050});
    const missing=new Set();
    for (let slotIndex=0;slotIndex<templates.length;slotIndex++) {
      const template=templates[slotIndex];
      const matchesSlot=place=>template.kind==='visit'?['event','walk','unique','drive'].includes(place.kind):place.kind===template.kind;
      const requiredSlot=required&&!usedPlace(required,used)&&matchesSlot(required);
      const eligible=candidates.filter(place=>matchesSlot(place)&&!usedPlace(place,used)&&
        (!requiredSlot||place.id===required.id)&&(!required||place.id===required.id||!sameVenue(place,required))&&
        routeFits(previous,place,anchor,limit,totalDistance,options.transport,stops));
      const ranked=eligible.map(place=>{
        const distance=distanceKm(previous||anchor,place)||0;
        const destinationBias=preferredVisit&&template.kind==='food'?(distanceKm(place,preferredVisit)||0)*(options.transport==='walk'?.7:.2):0;
        const diversification=rank(place,options.seed+'|'+variant.id+'|'+date+'|'+slotIndex)*(options.transport==='walk'?.15:variant.id==='relax'?.3:.6);
        return {place,score:distance*distanceWeight+destinationBias+diversification+transportPreference(place,options.transport)+
          (template.kind==='visit'?visitPreference(place,variant,options.transport):0)};
      }).sort((a,b)=>a.score-b.score);
      let chosen=null;
      for (const {place} of ranked) {
        const travel=previous?travelEstimate(previous,place,options.transport):{travelDistanceKm:0,travelEstimateMinutes:0,travelIsEstimate:true};
        const window=eventWindow(place);
        const duration=visitDuration(place,template.duration);
        const time=Math.max(now+(travel.travelEstimateMinutes||0),requiredSlot?dayStart:template.min,window?.open||0,!window&&nightVisit(place)?1020:0);
        const deadline=Math.min(options.end,window?.close||options.end);
        if (time+duration>deadline) continue;
        // Earlier optional stops must leave room for the specific place the visitor chose.
        if (required&&!usedPlace(required,used)&&place.id!==required.id) {
          const requiredTravel=travelEstimate(place,required,options.transport),requiredWindow=eventWindow(required);
          const requiredDuration=visitDuration(required,required.kind==='cafe'?cafeDuration:required.kind==='food'?60:variant.id==='festival'?120:90);
          const requiredTime=Math.max(time+duration+(requiredTravel.travelEstimateMinutes||0),requiredWindow?.open||0,
            !requiredWindow&&nightVisit(required)?1020:0);
          const requiredHome=dayIndex<options.days-1&&hasCoordinates(options.stay)?travelEstimate(required,options.stay,options.transport):null;
          if (requiredTravel.travelDistanceKm===null||requiredTravel.travelDistanceKm>limit.leg||
              requiredTime+requiredDuration>Math.min(options.end,requiredWindow?.close||options.end)||
              requiredHome&&(requiredHome.travelDistanceKm>limit.leg||requiredTime+requiredDuration+requiredHome.travelEstimateMinutes>options.end)||
              !distanceWithinLimit(totalDistance+(distanceKm(previous,place)||0)+(distanceKm(place,required)||0)+(requiredHome?.travelDistanceKm||0),[...stops,place,required],options.transport)) continue;
        }
        // Leave enough time to reach a selected overnight stay within the day's chosen end.
        const nightTravel=dayIndex<options.days-1&&hasCoordinates(options.stay)?travelEstimate(place,options.stay,options.transport).travelEstimateMinutes||0:0;
        if (time+duration+nightTravel>options.end) continue;
        if (dayIndex<options.days-1&&hasCoordinates(options.stay)) {
          const homeDistance=distanceKm(place,options.stay)||0;
          if (homeDistance>limit.leg||!distanceWithinLimit(totalDistance+(distanceKm(previous,place)||0)+homeDistance,[...stops,place],options.transport)) continue;
        }
        chosen={place,time,travel,duration};break;
      }
      if (!chosen) {missing.add(template.kind);continue;}
      stops.push(makeStop(chosen.place,template.slot,chosen.time,chosen.duration,chosen.travel,options.transport));
      for (const key of identityKeys(chosen.place)) used.add(key);
      now=chosen.time+chosen.duration;
      totalDistance+=distanceKm(previous,chosen.place)||0;previous=chosen.place;
    }
    if (missing.has('visit')) warnings.push('이 날짜·동선에 맞는 둘러볼 곳이 없어 다른 장소만 담았어요.');
    if (missing.has('food')) warnings.push('이 동선에서 추가로 확인된 식당이 부족해요.');
    if (missing.has('cafe')) warnings.push('이 동선에서 확인된 카페가 없어 비워 두었어요.');
    if (dayIndex<options.days-1) {
      if (options.stay) {
        const travel=previous&&hasCoordinates(options.stay)?travelEstimate(previous,options.stay,options.transport):{travelDistanceKm:null,travelEstimateMinutes:null,travelIsEstimate:true};
        const time=Math.max(options.checkIn,now+(travel.travelEstimateMinutes||0));
        const homeDistance=distanceKm(previous,options.stay);
        if (time<=options.end&&(homeDistance===null||homeDistance<=limit.leg)&&distanceWithinLimit(totalDistance+(homeDistance||0),stops,options.transport)) {
          stops.push(makeStop(options.stay,'stay',time,0,travel,options.transport));
        }
        else warnings.push(time>options.end?'선택한 숙소 입실 시간이 데이트 종료 시간보다 늦어요. 시간을 조정해 주세요.':'선택한 숙소까지 이동하면 하루 이동 범위를 넘어요. 숙소 위치나 이동수단을 조정해 주세요.');
        if (!hasCoordinates(options.stay)) warnings.push('숙소 위치가 지정되지 않아 숙소까지의 이동을 계산하지 못했어요.');
      } else warnings.push('숙소를 선택하면 입실 시간과 다음 날 출발지를 맞출 수 있어요.');
    }
    if (stops.some(stop=>stop.geoApprox)) warnings.push('일부 장소는 대표 위치예요. 입구와 주차 위치를 확인해 주세요.');
    const result={date,stops,warnings,origin:origin?{...origin}:null},metrics=dayMetrics(result,options.transport);
    if (metrics.walkingDistanceIsPartial) warnings.push('산책장 안의 길이가 확인되지 않은 곳은 보행거리 합계에서 빠져 있어요. 실제 보행거리는 더 길 수 있어요.');
    if (options.transport==='traffic'&&stops.some(stop=>!transitAccess(stop).length)) warnings.push('역·정류장 접근 정보가 없는 장소가 있어요. 구간별 실제 버스·지하철 길찾기를 확인해 주세요.');
    if (options.transport==='car'&&stops.some(stop=>parkingStatus(stop)==='unknown')) warnings.push('주차 정보가 없는 장소가 있어요. 방문 전 주차장 위치·요금·만차 여부를 확인해 주세요.');
    return {...result,warnings:unique(warnings),...metrics};
  }
  function createCourses(places,rawOptions={}) {
    const options=normalizedOptions(rawOptions);
    const all=Array.isArray(places)?places:[];
    if (options.requiredPlaceId) {
      const required=all.find(place=>place?.id===options.requiredPlaceId);
      if (!required||!['food','cafe','event','walk','unique'].includes(required.kind)) throw Error('선택한 장소를 찾지 못했어요. 오쭈다 데이트에서 다시 골라 주세요.');
      if (!hasCoordinates(required)) throw Error('선택한 장소의 위치가 아직 확인되지 않아 코스에 넣을 수 없어요.');
      if (!availableOn(required,options.date)) throw Error('선택한 장소는 첫날 날짜에 이용할 수 없어요. 날짜나 장소를 바꿔 주세요.');
      if (options.region&&options.region!=='전체'&&regionName(required.region)!==options.region||!cityMatches(required,options.city)) {
        throw Error('선택한 장소와 지역 조건이 달라요. 지역을 맞추거나 선택한 장소를 해제해 주세요.');
      }
      options.requiredPlace=required;
    }
    if ((!options.region||options.region==='전체')&&!options.origin&&!hasCoordinates(options.stay)&&!options.requiredPlace) throw Error('여행할 지역이나 지도 위치를 선택해 주세요.');
    return VARIANTS.map(variant=>{
      const allDates=Array.from({length:options.days},(_,index)=>addDays(options.date,index));
      const initial=all.filter(place=>place?.kind!=='stay'&&allDates.some(date=>filterCandidates([place],{...options,date}).length));
      const anchor=chooseAnchor(initial,options,variant);
      const used=new Set(),days=allDates.map((date,index)=>buildDay(all,options,variant,date,anchor,used,index));
      if (options.requiredPlace&&!days[0].stops.some(stop=>stop.id===options.requiredPlace.id)) {
        throw Error('선택한 장소를 기존 시간과 이동 범위에 넣기 어려워요. 시간·이동수단·숙소를 조정하거나 장소 선택을 해제해 주세요.');
      }
      const warnings=['방문 시간은 계획이에요. 영업시간·입장·예약 조건을 확인해 주세요.',
        '이동시간은 직선거리와 이동 여유를 반영한 계획값이에요. 실제 길찾기와 다를 수 있어요.'];
      if (options.budget!=='any') warnings.push('가격이 확인되지 않은 장소가 있어 예산 내 비용을 보장하지 않아요.');
      if (!days.some(day=>day.stops.some(stop=>stop.kind!=='stay'))) warnings.unshift('선택한 날짜·지역·이동 범위에서 코스를 만들 자료가 부족해요. 지역이나 이동수단을 바꿔 보세요.');
      const hasEvent=days.some(day=>day.stops.some(stop=>stop.kind==='event'));
      return {id:variant.id,title:variant.title,subtitle:variant.id==='festival'&&!hasEvent?'조건에 맞는 행사가 없어 가까운 맛집과 데이트 장소에서 골랐어요.':variant.subtitle,
        days,warnings:unique(warnings),anchor:anchor?{lat:anchor.lat,lng:anchor.lng}:null,
        budget:options.budget,budgetVerified:false,timeIsPlanned:true,transport:options.transport,transportSummary:transportSummary(options.transport),
        requiredPlaceId:options.requiredPlaceId};
    });
  }
  function samePlace(a,b) {
    if (!a||!b) return false;
    if (a.id&&b.id) return a.id===b.id;
    return a.name===b.name&&hasCoordinates(a)&&hasCoordinates(b)&&a.lat===b.lat&&a.lng===b.lng;
  }
  function dayDistance(day) {
    let previous=day.origin||null,total=0;
    for (const stop of day.stops) {
      if (previous) {
        const distance=distanceKm(previous,stop);
        if (distance===null) return null;
        total+=distance;
      }
      previous=stop;
    }
    return Math.round(total*100)/100;
  }
  function originDeparture(day,options) {
    const fixedDeparture=timeMinutes(day.origin?.departureTime,NaN);
    if (Number.isFinite(fixedDeparture)) return Math.max(options.start,fixedDeparture);
    if (day.origin?.kind!=='stay') return options.start;
    // A second night in the same hotel is not a checkout. A changed hotel is.
    const sameNight=day.stops.some(stop=>stop.kind==='stay'&&samePlace(stop,day.origin));
    return sameNight?options.start:Math.max(options.start,
      timeMinutes(day.origin.checkOut||day.origin.checkout,options.checkOut));
  }
  function replacementPlace(candidate,kind) {
    if (!candidate||typeof candidate!=='object'||Array.isArray(candidate)||candidate.kind!==kind) return null;
    const name=text(candidate.name,160);
    if (!name||!hasCoordinates(candidate)) return null;
    const id=text(candidate.id,180)||kind+':custom-'+hash([name,candidate.address,candidate.lat,candidate.lng].join('|'));
    return {...candidate,id,name,...coordinates(candidate),sourceUrl:safeUrl(candidate.sourceUrl),website:safeUrl(candidate.website),...mobilityFields(candidate)};
  }
  function fixedReplacement(course,dayIndex,stopIndex,candidate,options) {
    const day=course.days[dayIndex],original=day.stops[stopIndex],previous=day.stops[stopIndex-1]||day.origin,
      next=day.stops[stopIndex+1],limit=LIMITS[options.transport];
    const at=timeMinutes(original.time,NaN),duration=Number(original.duration);
    if(candidate.kind==='drive'&&options.transport!=='car')return {reason:'드라이브 방문지는 자가용 코스에서 고를 수 있어요.'};
    if (!Number.isFinite(at)||!Number.isFinite(duration)||duration<0) return {reason:'기존 방문 시간을 다시 확인해 주세요.'};
    const window=eventWindow(candidate);
    if (at<options.start||at+duration>options.end||window&&(at<window.open||at+duration>window.close)||
        !window&&nightVisit(candidate)&&at<1020) return {reason:'이 장소는 기존 방문 시간에 맞지 않아 바꾸지 않았어요.'};
    if (candidate.kind==='stay') {
      candidate={...candidate,
        checkIn:candidate.checkIn||candidate.checkin||original.checkIn||original.checkin||timeText(options.checkIn),
        checkOut:candidate.checkOut||candidate.checkout||original.checkOut||original.checkout||timeText(options.checkOut)};
      const checkIn=timeMinutes(candidate.checkIn||candidate.checkin,NaN);
      if (Number.isFinite(checkIn)&&at<checkIn) return {reason:'새 숙소의 입실 가능 시간이 기존 방문시간보다 늦어 바꾸지 않았어요.'};
    }
    let inbound={travelDistanceKm:0,travelEstimateMinutes:0,travelIsEstimate:true};
    if (previous) {
      inbound=travelEstimate(previous,candidate,options.transport);
      if (inbound.travelDistanceKm===null) return {reason:'앞 장소의 위치가 없어 기존 시간을 지킬 수 있는지 확인하지 못했어요.'};
      if (inbound.travelDistanceKm>limit.leg) return {reason:'기존 동선에서 너무 멀어 바꾸지 않았어요.'};
      const departure=stopIndex>0?timeMinutes(previous.time,NaN)+Number(previous.duration):originDeparture(day,options);
      if (!Number.isFinite(departure)||departure+inbound.travelEstimateMinutes>at) return {reason:'앞 장소에서 기존 방문시간까지 이동하기 어려워 바꾸지 않았어요.'};
    }
    let outbound=null;
    if (next) {
      outbound=travelEstimate(candidate,next,options.transport);
      if (outbound.travelDistanceKm===null) return {reason:'다음 장소의 위치가 없어 기존 시간을 지킬 수 있는지 확인하지 못했어요.'};
      if (outbound.travelDistanceKm>limit.leg) return {reason:'기존 동선에서 너무 멀어 바꾸지 않았어요.'};
      const nextTime=timeMinutes(next.time,NaN);
      if (!Number.isFinite(nextTime)||at+duration+outbound.travelEstimateMinutes>nextTime) return {reason:'다음 장소의 방문시간을 지키기 어려워 바꾸지 않았어요.'};
    }
    const stops=day.stops.slice();
    stops[stopIndex]={...candidate,slot:original.slot,time:original.time,duration:original.duration,
      durationIsPlanned:original.durationIsPlanned,timeIsPlanned:original.timeIsPlanned,transportReason:transportReason(candidate,options.transport),...inbound};
    if (next) stops[stopIndex+1]={...next,...outbound};
    const nextDay={...day,stops};
    Object.assign(nextDay,dayMetrics(nextDay,options.transport));
    if (!distanceWithinLimit(nextDay.travelDistanceKm,stops,options.transport)) return {reason:'하루 이동 범위를 넘어서 바꾸지 않았어요.'};
    let followingDay=null;
    const following=course.days[dayIndex+1];
    if (candidate.kind==='stay'&&following&&samePlace(following.origin,original)) {
      // Changing one overnight stop changes only the linked departure point the next morning.
      const checkOut=timeMinutes(candidate.checkOut||candidate.checkout,
        timeMinutes(original.checkOut||original.checkout,options.checkOut));
      const departure=Math.max(options.start,checkOut);
      const origin={...candidate,departureTime:timeText(departure)},first=following.stops[0],followingStops=following.stops.slice();
      if (first) {
        const travel=travelEstimate(origin,first,options.transport);
        if (travel.travelDistanceKm===null||travel.travelDistanceKm>limit.leg) return {reason:'새 숙소에서 다음 날 첫 장소로 이동하기 어려워 바꾸지 않았어요.'};
        const firstTime=timeMinutes(first.time,NaN);
        if (!Number.isFinite(firstTime)||departure+travel.travelEstimateMinutes>firstTime) return {reason:'새 숙소의 퇴실 계획과 이동시간이 다음 날 첫 일정에 맞지 않아 바꾸지 않았어요.'};
        followingStops[0]={...first,...travel};
      }
      followingDay={...following,origin,stops:followingStops};
      Object.assign(followingDay,dayMetrics(followingDay,options.transport));
      if (!distanceWithinLimit(followingDay.travelDistanceKm,followingStops,options.transport)) return {reason:'새 숙소에서 출발하면 다음 날 이동 범위를 넘어서 바꾸지 않았어요.'};
    }
    return {course:{...course,
      ...(course.requiredPlaceId===original.id?{requiredPlaceId:''}:{}),
      days:course.days.map((item,index)=>index===dayIndex?nextDay:index===dayIndex+1&&followingDay?followingDay:item)}};
  }
  function replaceStop(places,course,{dayIndex,stopIndex,options:rawOptions={},replacement:explicit}={}) {
    const original=course?.days?.[dayIndex]?.stops?.[stopIndex];
    if (!original||!Number.isInteger(dayIndex)||!Number.isInteger(stopIndex)) return {course,changed:false,reason:'바꿀 장소를 다시 선택해 주세요.'};
    let options;
    try {
      options=normalizedOptions({...rawOptions,date:course.days[0].date,days:course.days.length,transport:course.transport||rawOptions.transport});
    } catch(error) { return {course,changed:false,reason:error.message}; }
    const day=course.days[dayIndex],previous=day.stops[stopIndex-1]||day.origin,next=day.stops[stopIndex+1],limit=LIMITS[options.transport];
    const visited=course.days.flatMap(item=>item.stops),used=new Set(visited.flatMap(identityKeys));
    const excluded=original.kind==='stay'?[original.id]:visited.map(stop=>stop.id);
    const anchor=hasCoordinates(course.anchor)?course.anchor:original;
    const explicitRequest=explicit!==undefined;
    let candidates;
    if (explicitRequest) {
      const place=replacementPlace(explicit,original.kind);
      if (!place) return {course,changed:false,reason:'같은 종류의 장소와 정확한 위치를 선택해 주세요.'};
      if (samePlace(place,original)||original.kind!=='stay'&&sameVenue(place,original)) return {course,changed:false,reason:'이미 선택된 장소예요.'};
      if (original.kind!=='stay'&&usedPlace(place,used)) return {course,changed:false,reason:'이미 코스에 담긴 장소라 바꾸지 않았어요.'};
      if (!availableOn(place,day.date)) return {course,changed:false,reason:'이 날짜에 이용할 수 있는 장소가 아니라 바꾸지 않았어요.'};
      candidates=[place];
    } else {
      const weight=options.transport==='walk'?1.8:options.transport==='traffic'?.35:.13;
      const score=place=>((distanceKm(previous||original,place)||0)+(distanceKm(place,next||original)||0))*weight+
        transportPreference(place,options.transport);
      candidates=filterCandidates(places,{...options,date:day.date,kind:original.kind,anchor,radius:limit.radius,excludeIds:excluded})
        .filter(place=>original.kind==='stay'||!usedPlace(place,used))
        .sort((a,b)=>score(a)-score(b));
    }
    for (const candidate of candidates) {
      const result=fixedReplacement(course,dayIndex,stopIndex,candidate,options);
      if (result.course) return {course:result.course,changed:true,reason:''};
      if (explicitRequest) return {course,changed:false,reason:result.reason};
    }
    return {course,changed:false,reason:'기존 방문시간과 동선에 맞는 다른 장소가 아직 없어요. 기존 코스를 유지했어요.'};
  }
  return Object.freeze({normalizeData,createCourses,replaceStop,filterCandidates,availableOn,
    distanceKm,addDays,validDate,safeUrl,hasCoordinates,regionName,normalizeCity,timeMinutes,timeText,travelEstimate,transitAccess,parkingStatus,LIMITS});
});
