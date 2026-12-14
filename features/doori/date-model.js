(function (root, factory) {
  'use strict';
  const common=typeof module==='object'&&module.exports;
  const api=factory(common?require('../date-guide/model.js'):root.OjjudaDateGuide);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.dooriDateModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (guide) {
  'use strict';
  const REGIONS = {
    '서울특별시':'서울', '서울시':'서울', '부산광역시':'부산', '대구광역시':'대구',
    '인천광역시':'인천', '광주광역시':'광주', '대전광역시':'대전', '울산광역시':'울산',
    '세종특별자치시':'세종', '세종시':'세종', '경기도':'경기', '강원도':'강원',
    '강원특별자치도':'강원', '충청북도':'충북', '충청남도':'충남', '전라북도':'전북',
    '전북특별자치도':'전북', '전라남도':'전남', '경상북도':'경북', '경상남도':'경남',
    '제주도':'제주', '제주특별자치도':'제주'
  };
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
    if (!from || !to) return null;
    const a=coordinates(from), b=coordinates(to), rad=Math.PI/180;
    if (a.lat===null || b.lat===null) return null;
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
      suggestedStayMinutes:positiveNumber(value.suggestedStayMinutes,720),
      walkMinutes:positiveNumber(value.walkMinutes,720),pathDistanceKm:positiveNumber(value.pathDistanceKm,50),
      durationNote:text(value.durationNote,300)};
  }
  function currentStars(value) {
    if (Number.isInteger(value.michelinStars)&&value.michelinStars>=1&&value.michelinStars<=3) return value.michelinStars;
    const entry=Array.isArray(value.guides)&&value.guides.find(guide=>guide?.provider==='michelin'&&guide.status==='current_listing'&&
      /^https:\/\/guide\.michelin\.com\//i.test(guide.sourceUrl||'')&&/^[1-3]스타$/.test(guide.label));
    return entry?Number(entry.label[0]):0;
  }
  // Drive pictures belong to the drive. Only use a confirmed waypoint as its cover.
  function waypointPhotos(photos,pointUrl,name,names){
    const compact=s=>s.replace(/\s+/g,'').replace(/메타세콰이어/g,'메타세쿼이아');
    const here=compact(name);
    const related=photos.filter(photo=>{
      if(photo.sourceUrl===pointUrl)return true;
      const note=compact(photo.alt+' '+photo.title);
      return note.includes(here)&&!names.some(other=>{
        const longer=compact(other);
        return longer!==here&&longer.includes(here)&&note.includes(longer);
      });
    });
    return related.length?[...related,...photos.filter(p=>!related.includes(p))]:[];
  }
  function normalizePlace(value,kind) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const name=text(value.name||value.title,160);
    if (!name) return null;
    const address=text(value.address,250), region=regionName(value.region);
    const city=normalizeCity(value.city||value.district,region);
    const rawId=text(String(value.id||''),160) || String(hash([name,address,region,city].join('|')));
    const menu=Array.isArray(value.menu)?value.menu.map(item=>text(item,60)).filter(Boolean).slice(0,12):[];
    const photos=Array.isArray(value.photos)&&guide?guide.normalizePhotos(value.photos):[];
    return {
      ...(photos.length?{photo:photos[0],photos}:{}),
      id:kind+':'+rawId, sourceId:rawId, name, kind, region, city, address, ...coordinates(value),
      sourceCollection:kind==='food'||kind==='cafe'?'restaurants':kind==='event'?'events':'walks',
      category:text(value.category,60), venue:text(value.venue,250), menu, sourceUrl:sourceUrl(value),
      michelinStars:currentStars(value),
      summary:text(value.summary || [text(value.category),...menu].filter(Boolean).join(' · '),600),
      priceNote:text(value.priceNote,300), scheduleNote:text(value.scheduleNote,400),
      geoApprox:value.geoApprox===true,
      start:validDate(value.start)?value.start:null, end:validDate(value.end)?value.end:null,
      closedDates:unique((Array.isArray(value.closedDates)?value.closedDates:[]).filter(validDate)),
      closedWeekdays:(Array.isArray(value.closedWeekdays)?value.closedWeekdays:[]).filter(rule=>
        Number.isInteger(rule?.day)&&rule.day>=0&&rule.day<=6&&Array.isArray(rule.weeks))
        .map(rule=>({...rule,weeks:unique(rule.weeks.filter(week=>week==='last'||Number.isInteger(week)&&week>=1&&week<=5))}))
        .filter(rule=>rule.weeks.length),
      seasonal:value.seasonal===true,
      operatingPeriods:(Array.isArray(value.operatingPeriods)?value.operatingPeriods:[]).filter(period=>
        validDate(period?.start)&&validDate(period.end)&&period.start<=period.end&&safeUrl(period.sourceUrl)),
      operatingMonths:safeUrl(value.seasonSourceUrl)&&Array.isArray(value.operatingMonths)?
        value.operatingMonths.filter(month=>Number.isInteger(month)&&month>=1&&month<=12):[],
      status:text(value.status,40).toLowerCase(), dateStatus:text(value.dateStatus,40).toLowerCase(),
      locationStatus:text(value.locationStatus,40).toLowerCase(),
      sourceCheckedAt:text(value.sourceCheckedAt||value.addressSourceCheckedAt,20),
      accessNote:text(value.accessNote,400), section:text(value.section,40),
      bookingNote:text(value.bookingNote,400),reservation:typeof value.reservation==='boolean'?value.reservation:text(value.reservation,80),
      indoor:typeof value.indoor==='boolean'?value.indoor:null,
      website:safeUrl(value.website), photoPageUrl:safeUrl(value.photoPageUrl),
      tags:Array.isArray(value.tags)?value.tags.map(item=>text(item,40)).filter(Boolean).slice(0,20):[],
      ...mobilityFields(value)
    };
  }
  function normalizeData(restaurantJSON,eventJSON,walkJSON={walks:[]},guideJSON={places:[]}) {
    const restaurants=Array.isArray(restaurantJSON)?restaurantJSON:restaurantJSON?.restaurants;
    const events=Array.isArray(eventJSON)?eventJSON:eventJSON?.events;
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
      const drivePhotos=guide?.normalizePhotos(drive.photos)||[];
      drive.route.forEach((point,index)=>{
        const position=coordinates(point),pointUrl=safeUrl(point?.sourceUrl),pointName=text(point?.name,160);
        if (!pointName||!pointUrl||position.lat===null||position.lat<32||position.lat>40||position.lng<124||position.lng>132) return;
        const address=text(point.address,250),addressParts=address.split(/\s+/),region=regionName(point.region||drive.region);
        const city=normalizeCity(point.city,region)||normalizeCity(addressParts.slice(1,3).join(' '),region)||
          normalizeCity(addressParts[1],region)||normalizeCity(drive.city,region);
        // A course-level note can describe only one attraction. Never apply it to every waypoint.
        const courseSchedule=text(drive.scheduleNote,400);
        const schedule=text(point.scheduleNote,400)||(courseSchedule.startsWith(pointName+' 공식 안내:')?courseSchedule:'');
        const photos=waypointPhotos(drivePhotos,pointUrl,pointName,routeNames);
        const place=normalizePlace({...point,id:id+':'+index,name:pointName,address,region,city,...position,photos,
          category:'drive',status:point.status||drive.status,sourceUrl:pointUrl,
          sourceCheckedAt:point.sourceCheckedAt||drive.sourceCheckedAt,scheduleNote:schedule,
          summary:text(point.summary,600)||name+'에 소개된 방문지예요.',
          bookingNote:point.bookingNote||drive.bookingNote,priceNote:point.priceNote||drive.priceNote},'drive');
        if (place) result.push({...place,id:'drive:guide:'+id+':'+index,sourceCollection:'date-guide',
          driveId:id,driveName:name,drivePhotos,driveSourceUrl:url,driveRouteNames:routeNames.slice(),driveRouteIndex:index,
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
    if (place.closedDates?.includes(date)) return false;
    if (place.seasonal) {
      const periods=place.operatingPeriods||[];
      if (periods.length) {
        if (!periods.some(period=>date>=period.start&&date<=period.end)) return false;
      } else if (!place.operatingMonths?.includes(Number(date.slice(5,7)))) return false;
    }
    if (place.kind==='event') {
      if (/tentative|undecided|unconfirmed|미정|잠정/.test(place.dateStatus||'')) return false;
      if (!(validDate(place.start)&&validDate(place.end)&&place.start<=place.end&&place.start<=date&&date<=place.end)) return false;
    }
    const calendarDate=new Date(date+'T12:00:00Z'),day=calendarDate.getUTCDay(),week=Math.ceil(calendarDate.getUTCDate()/7);
    const lastWeekday=new Date(calendarDate.getTime()+7*86400000).getUTCMonth()!==calendarDate.getUTCMonth();
    if (place.closedWeekdays?.some(rule=>rule.day===day&&(rule.weeks.includes(week)||lastWeekday&&rule.weeks.includes('last')))) return false;
    const weekday='일월화수목금토'[day];
    return !weeklyClosedDays(place.scheduleNote).has(weekday);
  }
  function weeklyClosedDays(value) {
    let note=text(value,1000);
    const closed=new Set(),week='일월화수목금토';
    // Operator listings also use “쉬는 날 매주 월요일” and “휴무: 월요일, 화요일”.
    for (const match of note.matchAll(/(?:쉬는\s*날|(?:정기\s*)?휴(?:무|관)(?:일)?\s*[:：])\s*(?:매주\s*)?((?:[일월화수목금토]요일)(?:\s*(?:[,·ㆍ/~～–-]|및|과|와)\s*[일월화수목금토]요일)*)/g)) {
      note+='.'+match[1]+' 휴무.';
    }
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
  return Object.freeze({normalizeData,availableOn,distanceKm,addDays,validDate,safeUrl,hasCoordinates,regionName,normalizeCity});
});
