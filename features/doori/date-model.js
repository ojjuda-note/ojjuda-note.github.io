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
    walk: {radius:3, leg:2.5, dayDistance:7, kmh:4, factor:1.35, overhead:0},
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
      category:text(value.category,60), menu, sourceUrl:sourceUrl(value),
      summary:text(value.summary || [text(value.category),...menu].filter(Boolean).join(' · '),600),
      priceNote:text(value.priceNote,300), scheduleNote:text(value.scheduleNote,400),
      geoApprox:value.geoApprox===true,
      start:validDate(value.start)?value.start:null, end:validDate(value.end)?value.end:null,
      status:text(value.status,40).toLowerCase(), dateStatus:text(value.dateStatus,40).toLowerCase(),
      locationStatus:text(value.locationStatus,40).toLowerCase(),
      sourceCheckedAt:text(value.sourceCheckedAt||value.addressSourceCheckedAt,20),
      accessNote:text(value.accessNote,400), section:text(value.section,40),
      stayType:text(value.stayType,60), website:safeUrl(value.website),
      tags:Array.isArray(value.tags)?value.tags.map(item=>text(item,40)).filter(Boolean).slice(0,20):[],
      checkIn:text(value.checkIn||value.checkin,5), checkOut:text(value.checkOut||value.checkout,5)
    };
  }
  function normalizeData(restaurantJSON,eventJSON,stayJSON={stays:[]}) {
    const restaurants=Array.isArray(restaurantJSON)?restaurantJSON:restaurantJSON?.restaurants;
    const events=Array.isArray(eventJSON)?eventJSON:eventJSON?.events;
    const stays=Array.isArray(stayJSON)?stayJSON:stayJSON?.stays;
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
    const seen=new Set();
    return result.filter(place=>!seen.has(place.id)&&seen.add(place.id));
  }
  function availableOn(place,date) {
    if (!place || !validDate(date)) return false;
    if (/cancel|tentative|postponed|undecided|unconfirmed|closed|취소|미정|연기/.test(place.status||'')) return false;
    if (/unmapped|undecided|planned|unconfirmed/.test(place.locationStatus||'')) return false;
    if (place.kind !== 'event') return true;
    if (/tentative|undecided|unconfirmed|미정|잠정/.test(place.dateStatus||'')) return false;
    if (!(validDate(place.start)&&validDate(place.end)&&place.start<=place.end&&place.start<=date&&date<=place.end)) return false;
    const weekday='일월화수목금토'[new Date(date+'T12:00:00Z').getUTCDay()];
    // Respect an explicit weekly closure. Other opening conditions remain in the source note.
    const closedDays=[...(place.scheduleNote||'').matchAll(/(?:매주\s*)?([일월화수목금토](?:요일)?(?:\s*[,·ㆍ/]\s*[일월화수목금토](?:요일)?)*)\s*(?:휴관|휴무)/g)];
    return !closedDays.some(match=>match[1].replaceAll('요일','').includes(weekday));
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
    const origin=hasCoordinates(options.origin)?coordinates(options.origin):null;
    return {...options,date,days,transport,stay,origin,region:regionName(options.region),city:normalizeCity(options.city,options.region),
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
      if (region && region!=='전체' && regionName(place.region)!==region) return false;
      if (!cityMatches(place,city)) return false;
      if (options.kind && place.kind!==options.kind) return false;
      if (date && !availableOn(place,date)) return false;
      if (!date && place.kind==='event') return false;
      return !anchor || distanceKm(anchor,place)<=radius;
    });
  }
  function eventWindow(place) {
    if (place.kind!=='event') return null;
    // Only a simple, explicit common window is used. Conflicting sessions stay unverified.
    const matches=[...(place.scheduleNote||'').matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\s*[~～–-]\s*([01]?\d|2[0-3]):([0-5]\d)/g)];
    if (!matches.length) return null;
    const ranges=matches.map(match=>({open:Number(match[1])*60+Number(match[2]),close:Number(match[3])*60+Number(match[4])}));
    const open=Math.max(...ranges.map(range=>range.open)),close=Math.min(...ranges.map(range=>range.close));
    return close>open?{open,close}:null;
  }
  function nightVisit(place) {
    return place?.kind==='event'&&/야간|점등|빛축제|불빛|빛 조형|달빛/.test([place.name,place.summary,place.scheduleNote,...(place.tags||[])].join(' '));
  }
  function travelEstimate(from,to,transport) {
    const distance=distanceKm(from,to), limit=LIMITS[transport]||LIMITS.walk;
    if (distance===null) return {travelDistanceKm:null,travelEstimateMinutes:null,travelIsEstimate:true};
    const minutes=distance<.04?0:Math.ceil((distance*limit.factor/limit.kmh*60+limit.overhead)/5)*5;
    return {travelDistanceKm:Math.round(distance*100)/100,travelEstimateMinutes:minutes,travelIsEstimate:true};
  }
  function rank(place,seed) { return hash(place.id+'|'+seed)/4294967296; }
  function chooseAnchor(candidates,options,variant) {
    if (options.stay && hasCoordinates(options.stay)) return options.stay;
    if (options.origin) return options.origin;
    if (!candidates.length) return null;
    const events=candidates.filter(place=>place.kind==='event');
    const foods=candidates.filter(place=>place.kind==='food');
    const choices=variant.id==='festival'&&events.length?events:foods.length?foods:candidates;
    const radius=LIMITS[options.transport].radius*(variant.id==='relax'?.7:1);
    // Choose a useful local cluster, never a region's arithmetic centroid across a sea or mountain.
    return choices.map(place=>{
      let count=0;
      for (const candidate of candidates) {
        const distance=distanceKm(place,candidate);
        if (distance<=radius) count+=(candidate.kind==='event'?5:candidate.kind==='cafe'?2:1)*(1-distance/(radius*2));
      }
      return {place,score:count+rank(place,options.seed+variant.id)*2};
    }).sort((a,b)=>b.score-a.score)[0].place;
  }
  function routeFits(previous,place,anchor,limit,totalDistance) {
    const anchorDistance=distanceKm(anchor,place),leg=distanceKm(previous,place)||0;
    return (anchorDistance===null||anchorDistance<=limit.radius)&&leg<=limit.leg&&totalDistance+leg<=limit.dayDistance;
  }
  function makeStop(place,slot,time,duration,travel) {
    return {...place,slot,time:timeText(time),duration,durationIsPlanned:true,timeIsPlanned:true,...travel};
  }
  function buildDay(places,options,variant,date,anchor,used,dayIndex) {
    const baseLimit=LIMITS[options.transport],limit={...baseLimit,radius:baseLimit.radius*(variant.id==='relax'?.7:1)};
    const warnings=[];
    const origin=dayIndex>0&&hasCoordinates(options.stay)?options.stay:options.origin;
    const dayStart=Math.max(options.start,dayIndex===options.days-1&&dayIndex>0&&options.stay?options.checkOut:options.start);
    const candidates=filterCandidates(places,{...options,date,anchor,radius:limit.radius,excludeIds:[...used]}).filter(place=>place.kind!=='stay');
    const activeEvents=candidates.filter(place=>place.kind==='event');
    let now=dayStart, previous=origin, totalDistance=0;
    const stops=[];
    const preferredEvent=activeEvents.sort((a,b)=>rank(a,options.seed+dayIndex+variant.id)-rank(b,options.seed+dayIndex+variant.id))[0];
    const night=nightVisit(preferredEvent)||(eventWindow(preferredEvent||{})?.open||0)>=1020;
    const lunchSlot=dayStart>=1020?'dinner':'lunch';
    const cafeDuration=options.end-dayStart<180?45:60;
    const templates=[{kind:'food',slot:lunchSlot,duration:60,min:dayStart}];
    if (night) templates.push({kind:'cafe',slot:'cafe',duration:cafeDuration,min:dayStart+60},{kind:'event',slot:'visit',duration:90,min:1020});
    else templates.push({kind:'event',slot:'visit',duration:variant.id==='festival'?120:90,min:dayStart+90},{kind:'cafe',slot:'cafe',duration:cafeDuration,min:dayStart+60});
    if (variant.id==='food'&&lunchSlot!=='dinner'&&options.end>=1140) templates.push({kind:'food',slot:'dinner',duration:60,min:1050});
    const missing=new Set();
    for (let slotIndex=0;slotIndex<templates.length;slotIndex++) {
      const template=templates[slotIndex];
      const eligible=candidates.filter(place=>place.kind===template.kind&&!used.has(place.id)&&routeFits(previous,place,anchor,limit,totalDistance));
      const ranked=eligible.map(place=>{
        const distance=distanceKm(previous||anchor,place)||0;
        const eventBias=variant.id==='festival'&&preferredEvent&&template.kind==='food'?(distanceKm(place,preferredEvent)||0)*.4:0;
        const diversification=rank(place,options.seed+'|'+variant.id+'|'+date+'|'+slotIndex)*(variant.id==='relax'?.3:1.2);
        return {place,score:distance+eventBias+diversification};
      }).sort((a,b)=>a.score-b.score);
      let chosen=null;
      for (const {place} of ranked) {
        const travel=previous?travelEstimate(previous,place,options.transport):{travelDistanceKm:0,travelEstimateMinutes:0,travelIsEstimate:true};
        const window=eventWindow(place);
        const time=Math.max(now+(travel.travelEstimateMinutes||0),template.min,window?.open||0);
        const deadline=Math.min(options.end,window?.close||options.end);
        if (time+template.duration>deadline) continue;
        // Leave enough time to reach a selected overnight stay within the day's chosen end.
        const nightTravel=dayIndex<options.days-1&&hasCoordinates(options.stay)?travelEstimate(place,options.stay,options.transport).travelEstimateMinutes||0:0;
        if (time+template.duration+nightTravel>options.end) continue;
        if (dayIndex<options.days-1&&hasCoordinates(options.stay)) {
          const homeDistance=distanceKm(place,options.stay)||0;
          if (homeDistance>limit.leg||totalDistance+(travel.travelDistanceKm||0)+homeDistance>limit.dayDistance) continue;
        }
        chosen={place,time,travel};break;
      }
      if (!chosen) {missing.add(template.kind);continue;}
      stops.push(makeStop(chosen.place,template.slot,chosen.time,template.duration,chosen.travel));
      used.add(chosen.place.id);now=chosen.time+template.duration;
      totalDistance+=chosen.travel.travelDistanceKm||0;previous=chosen.place;
    }
    if (missing.has('event')) warnings.push('이 날짜·동선에 맞는 축제·전시가 없어 다른 장소만 담았어요.');
    if (missing.has('food')) warnings.push('이 동선에서 추가로 확인된 식당이 부족해요.');
    if (missing.has('cafe')) warnings.push('이 동선에서 확인된 카페가 없어 비워 두었어요.');
    if (dayIndex<options.days-1) {
      if (options.stay) {
        const travel=previous&&hasCoordinates(options.stay)?travelEstimate(previous,options.stay,options.transport):{travelDistanceKm:null,travelEstimateMinutes:null,travelIsEstimate:true};
        const time=Math.max(options.checkIn,now+(travel.travelEstimateMinutes||0));
        if (time<=options.end) {
          stops.push(makeStop(options.stay,'stay',time,0,travel));
          totalDistance+=travel.travelDistanceKm||0;
        }
        else warnings.push('선택한 숙소 입실 시간이 데이트 종료 시간보다 늦어요. 시간을 조정해 주세요.');
        if (!hasCoordinates(options.stay)) warnings.push('숙소 위치가 지정되지 않아 숙소까지의 이동을 계산하지 못했어요.');
      } else warnings.push('숙소를 선택하면 입실 시간과 다음 날 출발지를 맞출 수 있어요.');
    }
    if (stops.some(stop=>stop.geoApprox)) warnings.push('일부 장소는 대표 위치예요. 입구와 주차 위치를 확인해 주세요.');
    return {date,stops,warnings:unique(warnings),origin:origin?{...origin}:null,
      travelDistanceKm:Math.round(totalDistance*100)/100,travelIsEstimate:true};
  }
  function createCourses(places,rawOptions={}) {
    const options=normalizedOptions(rawOptions);
    if ((!options.region||options.region==='전체')&&!options.origin&&!hasCoordinates(options.stay)) throw Error('여행할 지역이나 지도 위치를 선택해 주세요.');
    const all=Array.isArray(places)?places:[];
    return VARIANTS.map(variant=>{
      const allDates=Array.from({length:options.days},(_,index)=>addDays(options.date,index));
      const initial=all.filter(place=>place?.kind!=='stay'&&allDates.some(date=>filterCandidates([place],{...options,date}).length));
      const anchor=chooseAnchor(initial,options,variant);
      const used=new Set(),days=allDates.map((date,index)=>buildDay(all,options,variant,date,anchor,used,index));
      const warnings=['방문 시간은 계획이에요. 영업시간·입장·예약 조건을 확인해 주세요.',
        '이동시간은 직선거리로 계산한 추정값이에요. 실제 길찾기와 다를 수 있어요.'];
      if (options.budget!=='any') warnings.push('가격이 확인되지 않은 장소가 있어 예산 내 비용을 보장하지 않아요.');
      if (!days.some(day=>day.stops.some(stop=>stop.kind!=='stay'))) warnings.unshift('선택한 날짜·지역·이동 범위에서 코스를 만들 자료가 부족해요. 지역이나 이동수단을 바꿔 보세요.');
      const hasEvent=days.some(day=>day.stops.some(stop=>stop.kind==='event'));
      return {id:variant.id,title:variant.title,subtitle:variant.id==='festival'&&!hasEvent?'조건에 맞는 행사가 없어 가까운 맛집·카페를 담았어요.':variant.subtitle,
        days,warnings:unique(warnings),anchor:anchor?{lat:anchor.lat,lng:anchor.lng}:null,
        budget:options.budget,budgetVerified:false,timeIsPlanned:true,transport:options.transport};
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
    return {...candidate,id,name,...coordinates(candidate),sourceUrl:safeUrl(candidate.sourceUrl),website:safeUrl(candidate.website)};
  }
  function fixedReplacement(course,dayIndex,stopIndex,candidate,options) {
    const day=course.days[dayIndex],original=day.stops[stopIndex],previous=day.stops[stopIndex-1]||day.origin,
      next=day.stops[stopIndex+1],limit=LIMITS[options.transport];
    const at=timeMinutes(original.time,NaN),duration=Number(original.duration);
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
      durationIsPlanned:original.durationIsPlanned,timeIsPlanned:original.timeIsPlanned,...inbound};
    if (next) stops[stopIndex+1]={...next,...outbound};
    const nextDay={...day,stops};
    nextDay.travelDistanceKm=dayDistance(nextDay);
    if (nextDay.travelDistanceKm!==null&&nextDay.travelDistanceKm>limit.dayDistance) return {reason:'하루 이동 범위를 넘어서 바꾸지 않았어요.'};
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
      followingDay.travelDistanceKm=dayDistance(followingDay);
      if (followingDay.travelDistanceKm!==null&&followingDay.travelDistanceKm>limit.dayDistance) return {reason:'새 숙소에서 출발하면 다음 날 이동 범위를 넘어서 바꾸지 않았어요.'};
    }
    return {course:{...course,days:course.days.map((item,index)=>index===dayIndex?nextDay:index===dayIndex+1&&followingDay?followingDay:item)}};
  }
  function replaceStop(places,course,{dayIndex,stopIndex,options:rawOptions={},replacement:explicit}={}) {
    const original=course?.days?.[dayIndex]?.stops?.[stopIndex];
    if (!original||!Number.isInteger(dayIndex)||!Number.isInteger(stopIndex)) return {course,changed:false,reason:'바꿀 장소를 다시 선택해 주세요.'};
    let options;
    try {
      options=normalizedOptions({...rawOptions,date:course.days[0].date,days:course.days.length,transport:course.transport||rawOptions.transport});
    } catch(error) { return {course,changed:false,reason:error.message}; }
    const day=course.days[dayIndex],previous=day.stops[stopIndex-1]||day.origin,next=day.stops[stopIndex+1],limit=LIMITS[options.transport];
    const excluded=original.kind==='stay'?[original.id]:course.days.flatMap(item=>item.stops.map(stop=>stop.id));
    const anchor=hasCoordinates(course.anchor)?course.anchor:original;
    const explicitRequest=explicit!==undefined;
    let candidates;
    if (explicitRequest) {
      const place=replacementPlace(explicit,original.kind);
      if (!place) return {course,changed:false,reason:'같은 종류의 장소와 정확한 위치를 선택해 주세요.'};
      if (samePlace(place,original)) return {course,changed:false,reason:'이미 선택된 장소예요.'};
      if (original.kind!=='stay'&&excluded.includes(place.id)) return {course,changed:false,reason:'이미 코스에 담긴 장소라 바꾸지 않았어요.'};
      if (!availableOn(place,day.date)) return {course,changed:false,reason:'이 날짜에 이용할 수 있는 장소가 아니라 바꾸지 않았어요.'};
      candidates=[place];
    } else {
      candidates=filterCandidates(places,{...options,date:day.date,kind:original.kind,anchor,radius:limit.radius,excludeIds:excluded})
        .sort((a,b)=>((distanceKm(previous||original,a)||0)+(distanceKm(a,next||original)||0))-
          ((distanceKm(previous||original,b)||0)+(distanceKm(b,next||original)||0)));
    }
    for (const candidate of candidates) {
      const result=fixedReplacement(course,dayIndex,stopIndex,candidate,options);
      if (result.course) return {course:result.course,changed:true,reason:''};
      if (explicitRequest) return {course,changed:false,reason:result.reason};
    }
    return {course,changed:false,reason:'기존 방문시간과 동선에 맞는 다른 장소가 아직 없어요. 기존 코스를 유지했어요.'};
  }
  return Object.freeze({normalizeData,createCourses,replaceStop,filterCandidates,availableOn,
    distanceKm,addDays,validDate,safeUrl,hasCoordinates,regionName,normalizeCity,timeMinutes,timeText,travelEstimate,LIMITS});
});
