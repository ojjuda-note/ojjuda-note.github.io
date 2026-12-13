/* A date plan belongs to the currently selected two-person space. */
(() => {
  'use strict';
  const model = window.dooriDateModel;
  const transport = window.dooriDateTransport;
  const maps = window.dooriDateMap;
  const storage = window.dooriDateStorage;
  const provinces = ['서울','부산','대구','인천','광주','대전','울산','세종','경기','강원','충북','충남','전북','전남','경북','경남','제주'];
  const kindLabels = {food:'맛집',cafe:'카페',event:'축제·행사',walk:'산책',unique:'이색 체험',drive:'드라이브 방문지',stay:'숙소'};
  const slotLabels = {lunch:'점심',dinner:'저녁',visit:'함께 둘러보기',walk:'함께 걷기',cafe:'쉬어가기',stay:'숙소'};
  const stayTypes = {hotel:'호텔',motel:'모텔',guest_house:'게스트하우스',chalet:'펜션',hostel:'호스텔',camp_site:'캠핑장'};
  const transportLabels = {walk:'도보',traffic:'대중교통',car:'자가용'};
  const transportHints = {
    walk:'한 동네의 가까운 장소와 공원·산책길을 묶어요.',
    traffic:'역·정류장 접근 정보를 우선하고, 구간별 버스·지하철 길찾기를 연결해요.',
    car:'드라이브 방문지까지 살펴보고, 주차 안내가 있는 곳을 우선해요.'
  };
  const h = value => esc(String(value ?? ''));
  function koreaToday() {
    const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    return ['year','month','day'].map(type => parts.find(p => p.type === type).value).join('-');
  }
  const defaults = () => ({region:'서울',city:'',date:koreaToday(),days:1,startTime:'',endTime:'20:00',theme:'auto',pace:'normal',range:'auto',likes:[],avoids:[],arrivalHubId:'',transport:'walk',budget:'any',origin:null,stay:null,seed:0,requiredPlaceId:''});
  let options = defaults(), courses = [], chosen = 0, activeDay = 0, scope = null;
  let places = [], sourceWarnings = [], stayCoverage = '', transitCoverage = '', dataPromise = null, loaded = false;
  let dataResults = [], dataCheckedAt = 0, outingsCheckedAt = 0, catalogRevision = 0, guideRevision = -1;
  const publicResponses = new Map();
  const outingIndices = [0, 1, 3, 5, 6, 7];
  let coursePlaces = [], courseOptions = null;
  let drives = [], guideSelection = null, guideError = '', guideStamp = '';
  const entryParams = new URLSearchParams(location.search);
  let guideRequest = entryParams.has('dateSpot') ? {kind:'spot',id:entryParams.get('dateSpot')} :
    entryParams.has('dateDrive') ? {kind:'drive',id:entryParams.get('dateDrive')} : null;
  let busy = false, saving = false, outdated = false, epoch = 0, mapController = null, pickerController = null;
  let returnPage = 'home', savedMessage = '', lastError = '', screenStamp = '';
  let spaceSave = null, planningRequest = null;
  const stayReplacements = new WeakMap();
  const replacementHistory = new WeakMap();
  let shownPlaces = new Set(), shownConditions = '';
  names.date = '자동추천';
  paths.date = '<path d="M7 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm10 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM7 10v4a3 3 0 0 0 3 3h4M14 5h4m-2-2v4"/>';

  function buttonMarkup(action,label,extra='',cls='dc-secondary') {
    return '<button type="button" class="'+cls+'" data-date-action="'+action+'" '+extra+'>'+label+'</button>';
  }
  function link(href,label,cls='dc-text-link') {
    const url = model.safeUrl(href);
    return url ? '<a class="'+cls+'" href="'+h(url)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>' : '';
  }
  function validPoint(p) { return p && typeof p.lat === 'number' && typeof p.lng === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat >= 32 && p.lat <= 40 && p.lng >= 124 && p.lng <= 132; }
  function disposeMap() { mapController?.destroy(); mapController = null; }
  function disposePicker() { pickerController?.destroy(); pickerController = null; }
  function resetContext() {
    planningRequest?.abort();
    epoch++; busy = false; saving = false; outdated = false; options = defaults(); courses = []; chosen = 0; activeDay = 0;
    coursePlaces = []; courseOptions = null;
    shownPlaces = new Set(); shownConditions = '';
    guideSelection = null; guideError = ''; guideStamp = ''; guideRevision = -1;
    lastError = ''; savedMessage = ''; screenStamp = ''; disposeMap(); disposePicker();
    if (body.querySelector('[data-date-sheet]')) close();
    scope = storage.captureContext();
  }
  function syncContext() {
    if (!scope || !storage.isCurrent(scope)) resetContext();
    return scope;
  }
  function currentContext(ctx,ticket) { return current === 'date' && storage.isCurrent(ctx) && ticket === epoch; }
  function cityList() {
    return [...new Set(places.filter(p=>p.region===options.region).map(p=>p.city).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
  }
  function regionOptions() { return provinces.map(r=>'<option value="'+r+'"'+(r===options.region?' selected':'')+'>'+r+'</option>').join(''); }
  function citiesMarkup() { return '<option value="">지역 안에서 추천</option>'+cityList().map(c=>'<option value="'+h(c)+'"'+(c===options.city?' selected':'')+'>'+h(c)+'</option>').join(''); }
  function chosenCourse() { return courses[chosen] || null; }
  function applyGuideRequest() {
    if (!loaded || !guideRequest || !storage.isCurrent(scope)) return;
    const stamp = JSON.stringify(scope);
    const initial=guideStamp!==stamp;
    if (!initial&&guideRevision===catalogRevision) return;
    guideRevision=catalogRevision;guideError='';guideSelection=null;
    if (!guideRequest.id || guideRequest.id.length>160) {guideError='선택한 장소 링크를 확인하지 못했어요. 데이트에서 다시 골라 주세요.';return;}
    if (guideRequest.kind==='spot') {
      const place=places.find(p=>p.publicId===guideRequest.id)||places.find(p=>p.kind==='walk'&&p.sourceId===guideRequest.id);
      if (!place) {guideError='선택한 장소를 찾지 못했어요. 데이트에서 다시 골라 주세요.';return;}
      guideSelection={kind:'spot',name:place.name,place};
      if(initial)options={...options,region:place.region||options.region,city:'',requiredPlaceId:place.id};
      if (!validPoint(place)) guideError='선택한 장소의 위치가 아직 확인되지 않아 코스에 넣을 수 없어요.';
    } else {
      const drive=drives.find(item=>item?.id===guideRequest.id),origin=drive?.route?.[0];
      if (!drive || drive.status && drive.status!=='active' || !validPoint(origin)) {
        guideError='드라이브 출발지의 위치를 확인하지 못했어요. 데이트에서 다시 골라 주세요.';return;
      }
      guideSelection={kind:'drive',name:drive.name,origin};
      options={...options,...(initial?{region:drive.region||options.region,city:'',transport:'car',requiredPlaceId:''}:{}),
        origin:{name:origin.name,address:origin.address,lat:origin.lat,lng:origin.lng},originLabel:origin.name||'드라이브 출발지'};
    }
    if(!guideError)guideStamp=stamp;
  }
  function clearGuideRequest(clearOrigin=true) {
    if (clearOrigin&&guideSelection?.kind==='drive') {options.origin=null;delete options.originLabel;}
    options.requiredPlaceId='';guideRequest=null;guideSelection=null;guideError='';guideStamp='';guideRevision=-1;
    const url=new URL(location.href);url.searchParams.delete('dateSpot');url.searchParams.delete('dateDrive');
    history.replaceState(history.state,'',url.pathname+url.search+url.hash);
  }
  function guideMarkup() {
    if (!guideRequest) return '';
    if (!guideSelection&&!guideError) return '<p id="dooriDateGuideSelection" class="dc-note" role="status">고른 장소를 불러오고 있어요.</p>';
    const label=guideSelection?.kind==='drive'?'드라이브 출발지':'꼭 넣을 장소';
    const description=guideError || (guideSelection?.kind==='drive'?
      (guideSelection.origin.name||'첫 지점')+'에서 출발해 시간·거리에 맞는 장소를 새로 골라요.':
      '첫날 코스에 이 장소를 포함해요. 예약·이용 가능 여부는 별도로 확인해 주세요.');
    return '<section id="dooriDateGuideSelection" class="dc-stay-field" aria-label="선택한 데이트 장소"><div class="dc-label-row"><strong>'+label+'</strong>'+buttonMarkup('clear-guide','선택 해제','','dc-text-button')+'</div>'+
      (guideSelection?'<strong>'+h(guideSelection.name)+'</strong>':'')+'<p'+(guideError?' role="alert"':'')+'>'+h(description)+'</p></section>';
  }
  function centerPoint() {
    if (validPoint(options.stay)) return options.stay;
    if (validPoint(options.origin)) return options.origin;
    const stops = chosenCourse()?.days?.[activeDay]?.stops || [];
    if (stops.some(validPoint)) return stops.find(validPoint);
    const candidates = places.filter(p=>validPoint(p) && p.region===options.region && (!options.city || p.city===options.city));
    const points = candidates.filter(p=>p.kind==='food');
    const list = points.length ? points : candidates;
    if (list.length) {
      const lat = list.map(p=>p.lat).sort((a,b)=>a-b)[Math.floor(list.length/2)];
      const lng = list.map(p=>p.lng).sort((a,b)=>a-b)[Math.floor(list.length/2)];
      return {lat,lng};
    }
    return {lat:37.5665,lng:126.978};
  }
  async function readPublicCatalog(path, index) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(path, {credentials:'omit', cache:'no-cache', signal:controller.signal});
      if (!response.ok) throw Error('자료를 불러오지 못했어요.');
      const tag = response.headers?.get('ETag');
      const previous = publicResponses.get(path);
      if (tag && previous?.tag === tag) return previous.value;
      const value = await response.json();
      const key = ['restaurants','events','stays','walks','stations','places','drives','exclusions'][index];
      if (!Array.isArray(value?.[key]) && !(index < 2 && Array.isArray(value)) && !(index === 3 && Array.isArray(value?.places))) {
        throw Error('장소 자료의 형식을 확인하지 못했어요.');
      }
      if (index === 7 && (value.version !== 1 || !value.exclusions.every(item => item && typeof item.id === 'string' && item.id.trim()))) {
        throw Error('데이트 제외 목록을 확인하지 못했어요.');
      }
      if (index === 1 && Array.isArray(value.events) && window.OjjudaOutingVenue) {
        value.events = value.events.map(window.OjjudaOutingVenue);
      }
      if (tag) publicResponses.set(path, {tag, value});
      else publicResponses.delete(path);
      return value;
    } finally {
      clearTimeout(timer);
    }
  }
  async function loadData({forCourse=false}={}) {
    const now = Date.now(), refreshAll = !loaded || now - dataCheckedAt >= 30*60*1000;
    if (loaded && !refreshAll && !forCourse && now - outingsCheckedAt < 5*60*1000) return places;
    if (dataPromise) return dataPromise;
    dataPromise = (async()=>{
      const sources = window.OjjudaOutingSources, guide = sources.dateGuide;
      const paths = [sources.certifiedRestaurants, sources.festivals, '/features/doori/stays.json', guide.walks,
        '/features/doori/transit-stations.json', guide.places, guide.drives, guide.exclusions];
      const indices = refreshAll ? paths.map((_,index)=>index) : outingIndices;
      const refreshed = await Promise.allSettled(indices.map(index=>readPublicCatalog(paths[index],index)));
      const results=dataResults.slice();indices.forEach((index,offset)=>{results[index]=refreshed[offset];});
      if ([0,1,3,5,6].every(index=>results[index].status==='rejected')) throw Error('데이트 장소 자료를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
      if (guideRequest&&results[7].status==='rejected') throw Error('데이트 장소의 제외 목록을 불러오지 못했어요. 잠시 후 다시 눌러 주세요.');
      if (guideRequest?.kind==='drive'&&results[6].status==='rejected') {
        throw Error('고른 장소의 자료를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
      }
      const values = results.map(r=>r.status==='fulfilled'?r.value:{});
      const selectedFound=guideRequest?.kind==='spot'&&[...(Array.isArray(values[5].places)?values[5].places:[]),...(Array.isArray(values[3].walks)?values[3].walks:[])].some(place=>place?.id===guideRequest.id);
      if (guideRequest?.kind==='spot'&&!selectedFound&&(results[5].status==='rejected'||results[3].status==='rejected')) {
        throw Error('고른 장소의 자료를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
      }
      if (refreshAll) dataCheckedAt = Date.now();
      outingsCheckedAt = outingIndices.every(index=>results[index].status==='fulfilled') ? Date.now() : 0;
      const unchanged = loaded && results.every((item,index)=>item.status==='fulfilled' && dataResults[index]?.value===item.value);
      if (unchanged) return places;
      stayCoverage = typeof values[2].coverageNote === 'string' ? values[2].coverageNote : '';
      transitCoverage = typeof values[4].coverageNote === 'string' ? values[4].coverageNote : '';
      sourceWarnings = results.map((r,i)=>r.status==='rejected'?['맛집 자료를 불러오지 못했어요.','축제 자료를 불러오지 못했어요.','숙소 목록을 불러오지 못했어요. 이름과 위치로 직접 추가할 수 있어요.','산책 장소 자료를 불러오지 못했어요. 가까운 장소를 중심으로 추천해요.','가까운 역 정보를 불러오지 못했어요. 구간별 버스·지하철 길찾기는 이용할 수 있어요.','카페·체험 자료를 불러오지 못했어요.','드라이브 자료를 불러오지 못했어요.','데이트 제외 목록을 확인하지 못해 새 데이트 장소는 이번 추천에서 뺐어요.'][i]:'').filter(Boolean);
      const discoveryReady=results[7].status==='fulfilled';
      const exclusions=discoveryReady?values[7].exclusions:[],excluded=new Set(exclusions.map(item=>typeof item==='string'?item:item?.id));
      drives=discoveryReady&&Array.isArray(values[6].drives)?values[6].drives.filter(drive=>drive&&!excluded.has(drive.id)):[];
      const guideData=discoveryReady?{...values[5],drives,exclusions}:{places:[],drives:[]};
      places = transport.enrichPlaces(model.normalizeData(values[0],values[1],values[2],discoveryReady?values[3]:{walks:[]},guideData),values[4]);
      dataResults=results;
      loaded = true;catalogRevision++;
      return places;
    })();
    try { return await dataPromise; } finally { dataPromise = null; }
  }

  function transportHint() {
    if(options.range!=='long')return transportHints[options.transport];
    return options.transport==='car'?'시간이 맞으면 드라이브 코스의 경유지를 함께 넣어요.':'도보·대중교통은 가까운 방문지끼리 묶어요.';
  }
  function arrivalHubs() {
    if(options.range!=='long'||options.transport==='car'||validPoint(options.origin)||options.requiredPlaceId)return [];
    return model.arrivalHubs(options.region,options.city,options.transport,options.range);
  }
  function arrivalFieldMarkup() {
    if(options.range!=='long'||options.transport==='car')return '';
    if(validPoint(options.origin))return '<p class="dc-note">직접 고른 출발지에서 만나요.</p>';
    if(options.requiredPlaceId)return '<p class="dc-note">꼭 넣을 장소와 가까운 역·터미널을 찾아요.</p>';
    const hubs=arrivalHubs();
    if(!hubs.length)return '<p class="dc-note">이 지역은 등록된 기차역·터미널이 없어 방문지에서 만나는 코스로 찾아요.</p>';
    return '<label>도착역·터미널<select name="arrivalHubId"><option value="">코스에 맞는 곳으로</option>'+hubs.map(hub=>'<option value="'+h(hub.id)+'"'+(options.arrivalHubId===hub.id?' selected':'')+'>'+h(hub.name)+'</option>').join('')+'</select></label>';
  }
  function activitySummary() {
    const counts=[];
    if(options.likes.length)counts.push('좋아요 '+options.likes.length);
    if(options.avoids.length)counts.push('피하고 싶어요 '+options.avoids.length);
    return counts.join(' · ')||'선택 사항';
  }
  function activityKey() {
    return scope?.userId && scope.pairId ? 'doori:activities:'+JSON.stringify([scope.userId,scope.pairId]) : '';
  }
  function activityHint(settings) {
    const possible=model.ACTIVITY_OPTIONS.filter(a=>!settings.avoids.includes(a.id));
    const liked=possible.filter(a=>settings.likes.includes(a.id));
    if(!liked.length)return '';
    const day=Math.floor(Date.parse(koreaToday())/86400000);
    return '오늘의 취향 제안 · '+liked[day%liked.length].title;
  }
  function activitiesMarkup() {
    const fields=model.ACTIVITY_OPTIONS.map(({id,title})=>'<label>'+h(title)+'<select name="activity-'+h(id)+'"><option value="any">상관없어요</option><option value="like"'+(options.likes.includes(id)?' selected':'')+'>좋아요</option><option value="avoid"'+(options.avoids.includes(id)?' selected':'')+'>피하고 싶어요</option></select></label>');
    return '<details class="dc-details dc-activities" id="date-activities"><summary>좋아하거나 피하고 싶은 활동 <small id="dooriDateActivitySummary">'+h(activitySummary())+'</small></summary><div class="dc-form-grid">'+fields.join('')+'</div>'+
      (activityKey()?'<p>이 기기에 이 공간의 활동 취향만 저장해요.</p><button type="button" class="dc-secondary" data-pref-save>취향 저장</button> <button type="button" class="dc-secondary" data-pref-load>불러오기</button> <button type="button" class="dc-secondary" data-pref-clear>삭제</button><p role="status" data-pref-status></p>':'')+'</details>';
  }
  function readForm() {
    const form = page.querySelector('#dooriDateForm');
    if (!form) return {...options};
    const values = Object.fromEntries(new FormData(form));
    const activityIds=model.ACTIVITY_OPTIONS.map(item=>item.id);
    const likes=activityIds.filter(id=>values['activity-'+id]==='like'),avoids=activityIds.filter(id=>values['activity-'+id]==='avoid');
    return {...options,likes,avoids,region:values.region || options.region,city:values.city || '',date:values.date,
      days:Number(values.days),transport:values.transport,startTime:values.startTime || '',
      endTime:values.endTime || '',theme:values.theme || 'auto',pace:values.pace || 'normal',range:values.range || 'auto',arrivalHubId:values.arrivalHubId || '',budget:values.budget || 'any'};
  }
  function renderForm() {
    return '<form id="dooriDateForm" class="dc-form">'+
      guideMarkup()+
      '<div class="dc-form-grid"><label>어디에서<select name="region" aria-label="지역">'+regionOptions()+'</select></label>'+
      '<label>동네<select name="city" aria-label="동네">'+citiesMarkup()+'</select></label>'+
      '<label>언제<input name="date" aria-label="데이트 날짜" type="date" required value="'+h(options.date)+'"></label>'+
      '<label>얼마나<select name="days" aria-label="여행 기간">'+Array.from({length:model.MAX_TRIP_DAYS},(_,i)=>i+1).map(n=>'<option value="'+n+'"'+(n===options.days?' selected':'')+'>'+(n===1?'당일':(n-1)+'박 '+n+'일')+'</option>').join('')+'</select></label>'+
      '<label>만나는 시간<input type="time" name="startTime" value="'+h(options.startTime)+'" required aria-describedby="dooriDateStatus"></label>'+
      '<label>데이트 테마<select name="theme"><option value="auto">추천에 맡기기</option>'+model.THEMES.map(theme=>'<option value="'+h(theme.id)+'"'+(options.theme===theme.id?' selected':'')+'>'+h(theme.title)+'</option>').join('')+'</select></label></div>'+
      '<div class="dc-transport" role="group" aria-label="이동수단">'+Object.entries(transportLabels).map(([id,t])=>'<label><input type="radio" name="transport" value="'+id+'"'+(options.transport===id?' checked':'')+'><span>'+t+'</span></label>').join('')+'</div>'+
      '<p id="dooriDateTransportHint" class="dc-transport-hint" aria-live="polite">'+h(transportHint())+'</p>'+
      '<div class="dc-form-grid dc-range-row"><label>이동 범위<select name="range">'+[['auto','추천에 맡기기'],['short','단거리 · 가까운 곳'],['long','장거리 · 여행지로']].map(([value,label])=>'<option value="'+value+'"'+(options.range===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label><div class="dc-location-row">'+buttonMarkup('nearby',icon('location')+' 내 주변에서','', 'dc-text-button')+(options.origin?'<span>'+h(options.originLabel?options.originLabel+' 출발':'현재 위치 기준')+'</span>':'<span>위치 없이도 지역으로 만들 수 있어요.</span>')+'</div></div>'+
      '<div id="dooriDateArrivalField">'+arrivalFieldMarkup()+'</div>'+
      '<details class="dc-details"><summary>마치는 시간 · 일정 여유</summary><div class="dc-form-grid"><label>마치는 시간<input type="time" name="endTime" value="'+h(options.endTime)+'" required></label><label>일정 여유<select name="pace"><option value="normal">골고루 둘러보기</option><option value="slow"'+(options.pace==='slow'?' selected':'')+'>여유롭게 머물기</option></select></label></div>'+
      '</details>'+activitiesMarkup()+'<small data-activity-hint>'+h(activityHint(options))+'</small>'+
      '<div id="dooriDateStayField"'+(options.days<2?' hidden':'')+'>'+stayFieldMarkup()+'</div>'+
      '<button class="dc-primary dc-create" type="submit"'+(busy?' disabled':'')+'>'+icon('date')+' '+(busy?'코스를 만들고 있어요…':courses.length?'조건에 맞춰 다시 만들기':'데이트 코스 만들기')+'</button>'+
      '<p class="dc-form-status" id="dooriDateStatus" role="status">'+h(lastError||(outdated?'조건이 바뀌었어요. 다시 만들기를 눌러 코스에 반영해 주세요.':''))+'</p></form>';
  }
  function stayFieldMarkup() {
    return '<section class="dc-stay-field"><div class="dc-label-row"><strong>함께 머물 곳</strong><span>숙박 선택</span></div>'+
      (options.stay?'<div class="dc-chosen-stay"><div>'+icon('home')+'<strong>'+h(options.stay.name)+'</strong><small>'+h(options.stay.address||'지도에서 선택한 위치')+'</small></div>'+buttonMarkup('remove-stay','변경')+'</div>':'<p>근처 숙소를 고르거나 예약한 숙소를 넣어 주세요.</p>')+
      '<div class="dc-two-buttons">'+buttonMarkup('find-stay','주변 숙소 찾기')+buttonMarkup('manual-stay','예약한 숙소 넣기')+'</div></section>';
  }
  function dayLabel(day,i) {
    const d = new Date(day.date+'T12:00:00+09:00');
    return (i+1)+'일차 · '+new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric'}).format(d);
  }
  function previousStop(index,day) {
    return index>0 ? day.stops[index-1] : validPoint(day.origin) ? day.origin : null;
  }
  function stopRoute(stop,index,day) {
    const previous=previousStop(index,day);
    return previous ? maps.routeUrl([{...previous,name:previous.name||'출발지'},stop],chosenCourse()?.transport||options.transport) : maps.searchUrl(stop);
  }
  function dayRoute(day,mode) {
    if(mode==='traffic')return '';
    const stops=validPoint(day?.origin)?[{...day.origin,name:day.origin.name||'출발지'},...day.stops]:[...(day?.stops||[])];
    if(validPoint(day?.returnHub))stops.push(day.returnHub);
    return maps.routeUrl(stops,mode);
  }
  function distanceText(distance) {
    return distance<1 ? Math.round(distance*1000)+'m' : distance.toFixed(1)+'km';
  }
  function travelText(stop,index,day) {
    const previous=previousStop(index,day),mode=chosenCourse()?.transport||options.transport;
    const distance = validPoint(stop) && validPoint(previous) ? model.distanceKm(stop,previous) : null;
    const travel = typeof stop.travelEstimateMinutes==='number' && stop.travelEstimateMinutes>0 ? ' · 이동 여유 약 '+Math.round(stop.travelEstimateMinutes)+'분' : '';
    const label=mode==='traffic'&&stop.travelMode==='walk'?'가까운 구간 · 도보':transportLabels[mode];
    return label+' · '+(distance!==null?'직선 '+distanceText(distance):'위치 확인 필요')+travel;
  }
  function travelMarkup(stop,index,day) {
    const previous=previousStop(index,day),mode=chosenCourse()?.transport||options.transport;
    const walk=mode==='traffic'&&stop.travelMode==='walk'&&previous?
      link(maps.routeUrl([{...previous,name:previous.name||'출발지'},stop],'walk'),'도보 길찾기','dc-short-walk'):'';
    return h(travelText(stop,index,day))+walk;
  }
  function accessMarkup(stop) {
    const access=(stop.transitAccess||[]).slice(0,2);
    if(!access.length)return '<p class="dc-access-empty">가까운 역·정류장은 길찾기에서 확인해 주세요.</p>';
    return '<div class="dc-access" aria-label="대중교통 접근 정보">'+access.map(item=>{
      const label=(item.type==='bus'?'버스 ':'전철 ')+(item.displayLines||item.lines||[]).join(' · ');
      const station=item.name||item.station||'';
      const distance=typeof item.distanceKm==='number'&&Number.isFinite(item.distanceKm)?' · 직선 '+distanceText(item.distanceKm):'';
      return '<p><strong>'+h(label)+'</strong><span>'+h(station+distance)+'</span>'+(item.note?'<small>'+h(item.note)+'</small>':'')+'</p>';
    }).join('')+'</div>';
  }
  function parkingMarkup(stop) {
    const note=stop.parkingNote||'주차 가능 여부와 요금을 확인해 주세요.';
    const source=stop.parkingNote||stop.parkingStatus&&stop.parkingStatus!=='unknown'?stop.parkingSourceUrl:'';
    return '<div class="dc-parking"><p>'+h(note)+'</p><div>'+link(maps.searchUrl([stop.address||stop.region,stop.name,'주차장'].filter(Boolean).join(' ')),'주변 주차장 찾기')+link(source,'주차 안내')+'</div></div>';
  }
  function driveContextMarkup(stop) {
    if(stop.kind!=='drive')return '';
    const names=(Array.isArray(stop.driveRouteNames)?stop.driveRouteNames:[]).filter(name=>typeof name==='string'&&name);
    return '<p class="dc-facts">'+h(stop.driveName||'드라이브 코스')+'에서 고른 방문지 · 머무는 시간 '+h(stop.duration||45)+'분 계획</p>'+
      '<details class="dc-details dc-drive-context"><summary>원래 드라이브 코스 안내</summary>'+
      (names.length?'<p>원래 방문 순서: '+names.map(h).join(' → ')+'</p>':'')+
      '<p>'+h(stop.driveRouteNote||'방문지 순서이며 실제 도로 형상이 아니에요. 정확한 주행 경로는 길찾기에서 확인해 주세요.')+'</p>'+
      [stop.driveAccessNote,stop.driveParkingNote,stop.driveScheduleNote].filter(Boolean).map(note=>'<p>'+h(note)+'</p>').join('')+
      link(stop.driveSourceUrl,'공식 드라이브 코스 보기')+'</details>';
  }
  function modeSummaryMarkup(course,day) {
    const mode=course.transport||options.transport;
    const title={walk:'가까운 곳을 걸어서',traffic:'역·정류장을 살펴 편하게',car:'주차를 확인하고 여유롭게'}[mode];
    let detail='';
    if(mode==='walk'&&Number.isFinite(day?.walkingDistanceEstimateKm))detail='<p class="dc-mode-detail">보행 약 '+day.walkingDistanceEstimateKm.toFixed(1)+'km 예상'+(day.walkingDistanceIsPartial?' + 거리 미확인 산책 구간':'')+'</p>';
    if(mode==='traffic')detail='<p class="dc-mode-detail">버스 번호·승하차·환승·운행시간은 각 구간의 카카오맵 길찾기에서 확인해요.</p>';
    return '<section class="dc-mode-summary" data-transport="'+mode+'" aria-label="이동수단별 추천 기준"><strong>'+title+'</strong><p>'+h(course.transportSummary||transportHints[mode])+'</p>'+detail+'</section>';
  }
  function forecastMarkup(forecast) {
    if (!forecast) return '<p class="dc-forecast">이날 만나는 시간대의 예보를 확인하지 못했어요.</p>';
    const area=forecast.locationLabel, alerts=Array.isArray(forecast.alerts)?forecast.alerts.filter(Boolean):[];
    const summary=forecast.summary||'이 시간대 예보 미확인';
    const issued=new Date(forecast.issuedAt || '');
    const published=Number.isFinite(issued.getTime())?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(issued):'';
    const source=link(forecast.sourceUrl,h(forecast.sourceName||'예보 출처'));
    const additionalAlerts=alerts.filter(alert=>!summary.includes(alert));
    const warning=alerts.length?link(forecast.alertSourceUrl,'특보 보기'):forecast.alertStatus==='unknown'?'특보 미확인':'';
    return '<div class="dc-forecast"><p>'+(area?h(area)+' · ':'')+h(summary)+'</p>'+
      (additionalAlerts.length?'<p class="dc-alert">'+h(additionalAlerts.join(' · '))+'</p>':'')+
      '<small>'+[source,published?h(published)+' 발표':'',warning].filter(Boolean).join(' · ')+'</small></div>';
  }
  function courseAdviceMarkup(course,day) {
    if (!day) return '';
    const advice=model.styleAdvice(course,activeDay), first=day.stops[0], next=day.stops[1];
    const origin=day.origin?.name;
    const hub=activeDay===0?course.arrivalHub:null;
    const meetingName=origin||hub?.name||(validPoint(day.origin)?'지정한 출발지':first?.name);
    const meeting=activeDay===0 && first && course.meetingTime ? '<dt>만남</dt><dd>'+h(course.meetingTime)+(meetingName?' · '+h(meetingName):'')+(hub?.sourceUrl?' '+link(hub.sourceUrl,'역·터미널 안내'):'')+'</dd>' : '';
    const order=first?'<dt>첫 동선</dt><dd>'+[first,next].filter(Boolean).map(s=>h([s.time,s.name].filter(Boolean).join(' '))).join(' → ')+'</dd>':'';
    const distance=(validPoint(day.origin)||day.stops.length>1)&&day.stops.length&&Number.isFinite(day.travelDistanceKm)
      ? '<dt>이동 거리</dt><dd>장소 사이 직선 합계 약 '+h(distanceText(day.travelDistanceKm))+'</dd>' : '';
    let longest=-1;
    day.stops.forEach((stop,i)=>{
      if(previousStop(i,day)&&stop.travelEstimateMinutes>0&&
        (longest<0||stop.travelEstimateMinutes>day.stops[longest].travelEstimateMinutes))longest=i;
    });
    const leg=day.stops[longest];
    const checkRoute=leg?'<dt>가장 긴 이동</dt><dd>'+h(previousStop(longest,day).name||'출발지')+' → '+h(leg.name)+
      ' · 예상 '+h(leg.travelEstimateMinutes)+'분 '+link(stopRoute(leg,longest,day),'실제 경로 확인')+'</dd>':'';
    const parking=course.transport==='car'?day.stops.filter(s=>s.parkingStatus!=='available'):[];
    const checkParking=parking.length?'<dt>주차 확인</dt><dd>'+parking.map(s=>link(maps.searchUrl([s.address||s.region,s.name,'주차장'].filter(Boolean).join(' ')),s.name)).join(' · ')+'</dd>':'';
    const segment=day.driveSegment;
    const drive=segment?.stops?.length>=2?'<dt>드라이브</dt><dd>'+h(segment.name)+' · '+segment.stops.map(h).join(' → ')+(segment.sourceUrl?' '+link(segment.sourceUrl,'코스 안내'):'')+'</dd>':'';
    const back=day.returnHub,last=day.stops.at(-1);
    const returnRoute=back && last ? maps.routeUrl([last,back],course.transport):'';
    const end=back?'<dt>돌아오는 길</dt><dd>'+h([back.time,back.name].filter(Boolean).join(' · '))+(back.travelEstimateMinutes>0?' 도착 예정 · 약 '+h(back.travelEstimateMinutes)+'분 이동':' 도착 예정')+(returnRoute?' '+link(returnRoute,'귀환 길찾기'):'')+'</dd>':'';
    return '<section class="dc-course-advice" aria-label="데이트 추천 안내"><dl>'+meeting+order+drive+distance+checkRoute+checkParking+end+
      (first&&advice.reason?'<dt>추천 이유</dt><dd>'+h(advice.reason)+'</dd>':'')+
      '<dt>날씨</dt><dd>'+forecastMarkup(day.forecast)+'</dd>'+
      (first&&advice.outfit?'<dt>드레스코드</dt><dd>'+h(advice.outfit)+'</dd>':'')+'</dl></section>';
  }
  function themeFallbackMarkup(course) {
    const preferred=model.THEMES.find(theme=>theme.id===course.requestedTheme);
    return preferred && !courses.some(c=>c.theme===preferred.id)
      ? '<p class="dc-theme-fallback">'+h(preferred.title)+' 테마에 맞는 경로를 찾기 어려워, 이 조건에서 갈 수 있는 코스를 골랐어요.</p>' : '';
  }
  function placePhotoMarkup(stop) {
    const photo=stop.photo;
    if(!photo?.credit||!photo.license)return '';
    const original=model.safeUrl(photo.url),thumb=model.safeUrl(photo.thumbnailUrl);
    if(!original.startsWith('https://')||!model.safeUrl(photo.sourceUrl)||!model.safeUrl(photo.licenseUrl))return '';
    const title=photo.title?'<details><summary>원제목</summary>'+h(photo.title)+'</details>':'';
    return '<figure class="dc-place-photo"><a href="'+h(original)+'" target="_blank" rel="noopener noreferrer" aria-label="'+h(stop.name)+' 사진 크게 보기"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="'+h(thumb.startsWith('https://')?thumb:original)+'" alt="'+h(photo.alt||stop.name+' 사진')+'"></a>'+
      '<figcaption>'+link(photo.sourceUrl,'사진 제공 '+h(photo.credit))+' · '+link(photo.licenseUrl,h(photo.license))+title+'</figcaption></figure>';
  }
  function guideDetailLink(stop) {
    const id=stop.publicId||(stop.kind==='walk'?stop.sourceId:stop.kind==='drive'?stop.driveId:'');
    if(!id)return '';
    const query=new URLSearchParams({from:'together',spot:id});
    return '<a class="dc-text-link" href="/date/?'+h(query.toString())+'" target="_blank" rel="noopener noreferrer">'+(stop.kind==='drive'?'드라이브 코스 더보기':'장소 더보기')+'</a>';
  }
  function stopMarkup(stop,index,day) {
    const kind = stop.sourceCollection === 'member-restaurants' ? '회원 추천 '+(kindLabels[stop.kind] || '장소') : kindLabels[stop.kind] || '장소';
    const route = stopRoute(stop,index,day);
    const mode=chosenCourse()?.transport||options.transport,hasPrevious=!!previousStop(index,day);
    const routeLabel=hasPrevious?{walk:'도보 길찾기',traffic:'버스·지하철 노선',car:'자동차 길찾기'}[mode]:'지도에서 보기';
    return '<li class="dc-stop" id="dc-stop-'+activeDay+'-'+index+'">'+
      (hasPrevious?'<div class="dc-between" data-transport="'+mode+'">'+travelMarkup(stop,index,day)+'</div>':'')+
      '<article><div class="dc-stop-rail"><span class="dc-stop-number"'+(stop.kind==='stay'?' data-stay="true"':'')+'>'+(index+1)+'</span><time>'+h(stop.time||'')+'</time></div>'+
      '<div class="dc-stop-copy"><div class="dc-stop-kind">'+h(slotLabels[stop.slot]||kind)+'<span>'+h(kind)+'</span></div>'+
      '<button type="button" class="dc-place-name" data-date-action="focus-stop" data-index="'+index+'">'+h(stop.name)+'</button>'+
      '<p class="dc-address">'+h(stop.address || [stop.region,stop.city].filter(Boolean).join(' '))+'</p>'+
      placePhotoMarkup(stop)+
      (stop.summary?'<p class="dc-summary">'+h(stop.summary.slice(0,150))+'</p>':'')+
      (stop.id===options.requiredPlaceId?'<p class="dc-facts">데이트에서 직접 고른 장소</p>':'')+
      (stop.transportReason?'<p class="dc-transport-reason">'+h(stop.transportReason)+'</p>':'')+
      (stop.kind==='walk'?'<p class="dc-facts">산책 '+h(stop.duration||stop.suggestedStayMinutes||45)+'분 계획 · 개방 여부는 안내에서 확인해 주세요.</p>':'')+
      (stop.kind==='event'?'<p class="dc-facts">'+h(stop.start)+' ~ '+h(stop.end)+(stop.priceNote?' · '+h(stop.priceNote):'')+'</p>':'')+
      (stop.kind==='unique'?'<p class="dc-facts">체험 '+h(stop.duration)+'분 계획'+(stop.priceNote?' · '+h(stop.priceNote):'')+'</p>':'')+
      driveContextMarkup(stop)+
      (stop.kind==='cafe'&&stop.priceNote?'<p class="dc-facts">'+h(stop.priceNote)+'</p>':'')+
      (stop.bookingNote?'<p class="dc-facts">예약 안내: '+h(stop.bookingNote)+'</p>':stop.reservation===true||['required','필수'].includes(stop.reservation)?'<p class="dc-facts">예약이 필요한 장소예요. 예약 가능 여부를 확인해 주세요.</p>':'')+
      (stop.kind==='stay'?'<p class="dc-facts">숙박 후보 · 요금과 빈방은 예약처에서 확인해 주세요.</p>':'')+
      (stop.geoApprox?'<p class="dc-facts">대략적인 위치예요. 길찾기에서 입구를 확인해 주세요.</p>':'')+
      (mode==='traffic'?accessMarkup(stop):mode==='car'?parkingMarkup(stop):'')+
      '<div class="dc-stop-links">'+link(route,routeLabel)+link(stop.website||stop.sourceUrl,stop.kind==='stay'?'숙소 정보':'안내 보기')+(stop.photoPageUrl&&!stop.photo?link(stop.photoPageUrl,'공식 사진 보기'):'')+guideDetailLink(stop)+
      buttonMarkup('replace-stop','다른 곳으로','data-index="'+index+'"','dc-text-button')+'</div></div></article></li>';
  }
  const exhaustedMessage='같은 조건에서 새로 추천할 코스를 찾지 못했어요. 고정 장소와 숙소를 제외하고 절반 넘게 바뀌는 코스만 보여드려요.';
  function widerProposal(settings) {
    if (settings.city) return {label:settings.region+' 전체에서 찾기',changes:{city:'',arrivalHubId:''}};
    if (settings.range==='short'||settings.range==='long'&&settings.transport!=='car') return {label:'이동 범위를 넓혀 찾기',changes:{range:'auto',arrivalHubId:''}};
    if (settings.transport==='car'&&settings.range!=='long') return {label:'자가용 이동 범위를 넓혀 찾기',changes:{range:'long'}};
    if (settings.transport==='walk') return {label:'대중교통으로 더 넓게 찾기',changes:{transport:'traffic',arrivalHubId:''}};
    return null;
  }
  function alternativeMarkup() {
    const wider=widerProposal(options);
    const remaining=coursePlaces.filter(place=>!shownPlaces.has(place.id));
    const available=model.suggestedThemes(remaining,{...courseOptions,...options,theme:'auto'});
    const nextTheme=available.map(id=>model.THEMES.find(theme=>theme.id===id)).find(theme=>theme&&theme.id!==options.theme);
    const alternative=nextTheme?buttonMarkup('other-theme',h(nextTheme.title)+' 코스 찾아보기','data-theme="'+h(nextTheme.id)+'"'):
      buttonMarkup('adjust-date','날짜나 만나는 시간 바꾸기');
    return '<section id="dooriDateAlternatives" class="dc-stay-nudge" aria-label="다른 추천 조건">'+
      '<strong>조건을 조금 바꿔 다른 코스를 찾아볼까요?</strong><div class="dc-two-buttons">'+
      (wider?buttonMarkup('wider-course',h(wider.label)):'')+alternative+'</div></section>';
  }
  function durationLabel(minutes) {
    const hours=Math.floor(minutes/60),rest=minutes%60;
    return hours?hours+'시간'+(rest?' '+rest+'분':''):rest+'분';
  }
  function coursePreview(course) {
    const visits=course.days.flatMap(day=>day.stops.filter(stop=>stop.kind!=='stay'));
    const day=course.days.find(day=>day.stops.some(stop=>stop.kind!=='stay'));
    const names=day?.stops.filter(stop=>stop.kind!=='stay').slice(0,3).map(stop=>stop.name)||[];
    const legs=course.days.flatMap(day=>[...day.stops,...(day.returnHub?[day.returnHub]:[])]);
    const travel=legs.reduce((sum,stop)=>sum+(stop.travelEstimateMinutes||0),0);
    const partial=legs.some(stop=>stop.travelEstimateMinutes===null);
    const stay=visits.reduce((sum,stop)=>sum+stop.duration,0);
    const prior=new Set(courseOptions?.previousStopIds||[]);
    const changed=model.novelty(coursePlaceIds(course),prior,course.requiredPlaceId);
    const metrics=(prior.size?'새 장소 '+changed.fresh+'곳 · ':'')+visits.length+'곳 · 체류 '+durationLabel(stay)+' · 이동 약 '+durationLabel(travel)+(partial?' + 미확인 구간':'');
    return '<small class="dc-preview-theme">'+h(course.title)+'</small><strong>'+
      h(names.length?names.join(' → '):'방문 가능한 장소를 찾지 못했어요')+'</strong>'+
      '<small>'+h((course.days.length>1?'전체 '+course.days.length+'일 · ':'')+metrics)+'</small>';
  }
  function resultMarkup() {
    const course = chosenCourse();
    if (!course) return '';
    activeDay = Math.min(activeDay,Math.max(0,course.days.length-1));
    const day = course.days[activeDay], stops = day?.stops || [];
    const total = course.days.reduce((n,d)=>n+d.stops.length,0);
    const notes = [...new Set([...sourceWarnings,...(course.warnings||[]),...(day?.warnings||[])])];
    const route = dayRoute(day,course.transport||options.transport);
    return '<section id="dooriDateResults" class="dc-results'+(outdated?' dc-outdated':'')+'" aria-label="추천 데이트 코스"><div class="dc-section-heading"><h3>추천 코스</h3><span>'+total+'곳</span></div>'+
      buttonMarkup('new-course','다른 코스 추천받기',busy?'disabled':'','dc-secondary dc-new-course')+
      '<div class="dc-course-tabs dc-comparison" role="tablist" aria-label="추천 코스">'+courses.map((c,i)=>
        '<button type="button" role="tab" aria-selected="'+(chosen===i)+'" data-date-action="course" data-index="'+i+'" class="'+(chosen===i?'is-active':'')+'">'+coursePreview(c)+'</button>').join('')+'</div>'+
      '<div id="dooriDateThemeNote">'+themeFallbackMarkup(course)+'</div>'+
      ((lastError===exhaustedMessage||!total)&&!busy?alternativeMarkup():'')+
      (course.days.length>1?'<div class="dc-day-tabs" role="group" aria-label="날짜별 동선">'+course.days.map((d,i)=>'<button type="button" data-date-action="day" data-index="'+i+'" aria-pressed="'+(i===activeDay)+'">'+dayLabel(d,i)+'</button>').join('')+'</div>':'')+

      (stops.length?'<div class="dc-map-card"><div id="dooriDateMap" class="dc-map" aria-label="데이트 장소 지도"><p class="dc-map-loading" role="status">지도를 불러오고 있어요.</p></div><div class="dc-map-caption"><span><i></i> 점선은 방문 순서예요.</span>'+link(route,'전체 길찾기')+'</div></div>':'')+
      '<div class="dc-timeline-heading"><strong>'+h(day?.date||options.date)+' · '+h(transportLabels[course.transport||options.transport])+'</strong><span>방문 시간은 계획 기준</span></div>'+
      (stops.length?'<ol class="dc-timeline">'+stops.map((s,i)=>stopMarkup(s,i,day)).join('')+'</ol>':'<div class="dc-empty dc-no-results"><h3>이 조건의 장소가 아직 부족해요.</h3><p>동네 범위를 넓히거나 다른 지역을 골라 주세요.</p></div>')+
      courseAdviceMarkup(course,day)+modeSummaryMarkup(course,day)+
      (course.days.length>1 && !course.days.some(d=>d.stops.some(s=>s.kind==='stay'))?'<section class="dc-stay-nudge"><strong>숙소를 넣으면 여행 동선이 완성돼요.</strong><div class="dc-two-buttons">'+buttonMarkup('find-stay','주변 숙소 찾기')+buttonMarkup('manual-stay','예약한 숙소 넣기')+'</div></section>':'')+
      '<details class="dc-details dc-result-notes"><summary>방문 전에 확인해 주세요</summary><p>영업시간·휴무·입장 시간과 요금은 각 장소의 안내를 확인해 주세요. 이동 시간과 보행 거리는 직선 거리를 보정한 계획값이에요. 실제 도로·보행길, 버스·지하철 노선과 운행시간은 길찾기에서 확인해 주세요.</p>'+
      (course.transport==='traffic'?'<p>'+h(transitCoverage||'가까운 역은 공개된 역 위치 자료 기준이며, 실제 출입구와 보행 접근은 다를 수 있어요.')+'</p>':'')+
      (notes.length?'<ul>'+notes.map(note=>'<li>'+h(note)+'</li>').join('')+'</ul>':'')+'</details>'+
      (total?'<div class="dc-save-panel"><p>'+h(remote.pair?remote.pair.partner.name+'님과의 일정에 저장해요.':remote.user?'함께 쓸 공간을 선택하면 일정에 저장할 수 있어요.':'체험 일정은 이 기기에 저장돼요.')+'</p><div class="dc-two-buttons">'+
      buttonMarkup('save',saving?'저장 중…':remote.user&&!remote.pair?'공간 선택하고 저장':'오쭈다 같이 일정에 저장',saving?'disabled':'','dc-primary')+
      buttonMarkup('calendar-file','캘린더 파일')+'</div><p id="dooriDateSaved" class="dc-saved-status" role="status">'+h(savedMessage)+'</p></div>':'')+
      '<p class="dc-data-credit">맛집·축제: 오쭈다 수록 자료 · 카페·체험·산책·드라이브: 데이트 수록 자료와 공식 안내<br>지하철역: '+link('https://data.kric.go.kr/rips/M_01_01/detail.do?id=32','국가철도공단 공개 자료')+' · 지도: OpenStreetMap<br>숙소 요금과 빈방은 예약처에서 확인해 주세요.</p></section>';
  }

  function paintHeader() {
    $('#heading').textContent='자동추천';
    const header=$('#heading').parentElement; header.classList.remove('doori-space-header','doori-launcher-header');
    document.body.dataset.page='date'; document.body.classList.remove('doori-dial-mode');
    $('#left').hidden=false; $('#nav').hidden=false;
    const left=$('#left'),right=$('#right');
    left.innerHTML=icon('back'); left.setAttribute('aria-label','오쭈다 같이로 돌아가기');
    left.onclick=()=>{
      if(!canDismissSheet())return;
      close();
      const previous=history.state?.dooriPlannerFrom;
      if(previous && Object.hasOwn(names,previous) && history.length>1){
        setPage(previous,false);
        history.back();
      }else setPage(returnPage,'replace');
    };
    right.hidden=false; right.innerHTML=icon('calendar'); right.setAttribute('aria-label','일정 보기');
    right.onclick=()=>{if(remote.user&&!remote.pair)return void showSpaces();close();setPage('calendar');};
    $('#nav').classList.remove('doori-global-nav');
    $('#nav').innerHTML=[['home','홈'],['diary','일기'],['album','앨범'],['calendar','일정'],['more','설정']].map(([id,label])=>'<button '+'data-page="'+id+'"'+'>'+icon(id==='more'?'settings':id)+label+'</button>').join('');
  }
  function paintPlanner(force=false) {
    syncContext(); applyGuideRequest(); paintHeader();
    if(spaceSave){
      page.className='page dc-page';
      page.innerHTML='<p class="dc-note" role="status">선택한 공간을 여는 중이에요.</p>';
      return;
    }
    const stamp = JSON.stringify(scope);
    if (!force && screenStamp===stamp && page.querySelector('#dooriDateForm')) return;
    screenStamp=stamp;
    const checklist=page.querySelector('#date-activities');
    const openFromLink=location.hash==='#date-activities' && entryParams.get('view')==='date';
    const keepOpen=openFromLink || checklist?.open;
    const previousFocus=checklist?.contains(document.activeElement) ? document.activeElement : null;
    disposeMap(); page.className='page dc-page';
    const openConditions=outdated||openFromLink||lastError||page.querySelector('.dc-search-conditions')?.open;
    const form=courses.length?'<details class="dc-search-conditions"'+(openConditions?' open':'')+'>'+
      '<summary>추천 조건 <small>'+h([options.city||options.region,transportLabels[options.transport],options.startTime].join(' · '))+'</small></summary>'+renderForm()+'</details>':renderForm();
    page.innerHTML='<ojjuda-outings current="auto" in-doori></ojjuda-outings>'+form+resultMarkup();
    if(keepOpen){
      const activities=page.querySelector('#date-activities');
      activities.open=true;
      const control=page.querySelector('#dooriDateForm').elements.namedItem(previousFocus?.name||'');
      if(openFromLink){
        history.replaceState(history.state,'',location.pathname+location.search);
        activities.querySelector('summary').focus();
        activities.scrollIntoView({block:'start'});
      } else if(previousFocus) (control||activities.querySelector('summary')).focus({preventScroll:true});
    }
    bindForm(); void mountMap();
  }
  async function mountMap() {
    const container=page.querySelector('#dooriDateMap'),course=chosenCourse(),ctx=scope,ticket=epoch;
    if (!container||!course) return;
    try {
      const controller=await maps.mount(container,{days:course.days,activeDay,transport:course.transport||options.transport,onStopClick:(di,si)=>{
        if(di!==activeDay){activeDay=di;paintPlanner(true);}
        page.querySelector('#dc-stop-'+di+'-'+si)?.scrollIntoView({behavior:'smooth',block:'center'});
      }});
      if(!currentContext(ctx,ticket)||!container.isConnected){controller?.destroy();return;}
      container.querySelector('.dc-map-loading')?.remove();
      mapController=controller;
      if(chosenCourse()!==course)mapController?.updateDays(chosenCourse()?.days||[]);
    } catch {
      if(container.isConnected)container.innerHTML='<div class="dc-map-error"><strong>지도를 불러오지 못했어요.</strong><p>아래 장소의 길찾기는 계속 이용할 수 있어요.</p>'+buttonMarkup('retry-map','지도 다시 보기')+'</div>';
    }
  }
  function bindForm() {
    const form=page.querySelector('#dooriDateForm');
    const savedKey=activityKey();
    if(savedKey){
      const status=form.querySelector('[data-pref-status]');
      function usePrefs(action){
        if(savedKey!==activityKey()||!storage.isCurrent(scope))return;
        try{
          if(action==='save'){
            const {likes,avoids}=readForm();
            localStorage.setItem(savedKey,JSON.stringify({likes,avoids}));
            status.textContent='취향을 저장했어요.';
          }else if(action==='clear'){
            localStorage.removeItem(savedKey);
            status.textContent='저장한 취향을 삭제했어요.';
          }else{
            const saved=JSON.parse(localStorage.getItem(savedKey));
            if(!Array.isArray(saved?.likes)||!Array.isArray(saved?.avoids)){status.textContent='저장된 취향이 없어요.';return;}
            let field;
            for(const {id} of model.ACTIVITY_OPTIONS){
              field=form.elements.namedItem('activity-'+id);
              field.value=saved.avoids.includes(id)?'avoid':saved.likes.includes(id)?'like':'any';
            }
            field?.dispatchEvent(new Event('change',{bubbles:true}));
            status.textContent='저장한 취향을 불러왔어요.';
          }
        }catch{status.textContent='이 기기의 저장 공간을 확인해 주세요.';}
      }
      for(const action of ['save','load','clear'])form.querySelector('[data-pref-'+action+']').onclick=()=>usePrefs(action);
    }
    form.elements.startTime.oninvalid=()=>setStatus('몇 시에 만날지 골라 주세요.');
    form.elements.endTime.oninvalid=()=>{form.elements.endTime.closest('details').open=true;setStatus('마치는 시간을 골라 주세요.');};
    form.onsubmit=event=>{event.preventDefault();void generate();};
    form.oninput=form.onchange=event=>{
      const previous=options; options=readForm();
      if(event.target.name?.startsWith('activity-')){
        page.querySelector('#dooriDateActivitySummary').textContent=activitySummary();
        form.querySelector('[data-activity-hint]').textContent=activityHint(options);
      }
      if(['transport','range'].includes(event.target.name))page.querySelector('#dooriDateTransportHint').textContent=transportHint();
      if(event.target.name==='region') {
        options.city=''; options.origin=null; options.stay=null;
        delete options.originLabel;
        form.elements.city.innerHTML=citiesMarkup();
      } else if(event.target.name==='city') {options.origin=null; options.stay=null;delete options.originLabel;}
      if(['region','city'].includes(event.target.name)&&guideSelection?.kind==='drive') {
        clearGuideRequest(false);page.querySelector('#dooriDateGuideSelection')?.remove();
      }
      if(['region','city'].includes(event.target.name)) {
        const locationLabel=page.querySelector('.dc-location-row>span');
        if(locationLabel)locationLabel.textContent='위치 없이도 지역으로 만들 수 있어요.';
      }
      if(['region','city','days'].includes(event.target.name)) {
        const field=page.querySelector('#dooriDateStayField');
        field.hidden=options.days<2;field.innerHTML=stayFieldMarkup();
      }
      if(['range','transport','region','city'].includes(event.target.name)){
        const hubs=arrivalHubs();
        if(!hubs.some(hub=>hub.id===options.arrivalHubId))options.arrivalHubId='';
        page.querySelector('#dooriDateArrivalField').innerHTML=arrivalFieldMarkup();
      }
      if (JSON.stringify(previous) === JSON.stringify(options)) return;
      lastError='';
      if (!courses.length) setStatus('');
      if (busy) {
        planningRequest?.abort();
        epoch++;
        busy = false;
        const submit = form.querySelector('.dc-create');
        submit.disabled = false;
        submit.textContent = courses.length ? '조건에 맞춰 다시 만들기' : '데이트 코스 만들기';
        setStatus('조건이 바뀌었어요. 새 조건으로 코스를 만들어 주세요.');
      }
      if(courses.length) {
        outdated=true;
        const status=page.querySelector('#dooriDateStatus');
        status.textContent='조건이 바뀌었어요. 다시 만들기를 눌러 코스에 반영해 주세요.';
        page.querySelector('#dooriDateResults')?.classList.add('dc-outdated');
      }
    };
  }
  async function forecastForMeeting(signal) {
    const {date,days,startTime,endTime,region,city}=options;
    const hub=options.arrivalHubId && arrivalHubs().find(hub=>hub.id===options.arrivalHubId);
    const point=[options.origin,guideSelection?.place,hub].find(validPoint);
    try {
      const result=await window.dooriDateWeather.getForecast({date,days,startTime,endTime,region,city,
        ...(point?{point:{lat:point.lat,lng:point.lng}}:{})},{signal});
      return Array.isArray(result?.days)?result.days:[];
    } catch { return []; }
  }
  async function rankForMeeting(candidates,settings,signal) {
    const ranker=window.dooriDateRanker;
    if(!ranker?.RANKED_THEMES)return null;
    const availableThemes=model.suggestedThemes(candidates,settings).filter(id=>ranker.RANKED_THEMES.includes(id));
    if(availableThemes.length<2)return null;
    const {transport,pace,budget,startTime,endTime}=settings;
    const theme=ranker.RANKED_THEMES.includes(settings.theme)?settings.theme:'auto';
    const conditions=[...new Set(settings.forecastDays.map(day=>day.condition).filter(Boolean))];
    try {
      const ranking=await ranker.rank({theme,transport,pace,budget,startTime,endTime,...(settings.likes?.length?{likedActivities:settings.likes}:{}),
        conditions:conditions.length?conditions:['unknown'],availableThemes},{signal});
      return ranking?.scores||null;
    } catch {return null;}
  }
  function coursePlaceIds(course) {
    return new Set(course.days.flatMap(day=>day.stops.filter(stop=>stop.kind!=='stay').map(stop=>stop.id)));
  }
  async function generate(useStored=false,changes=null) {
    if(busy||saving)return;
    syncContext();
    if(!useStored)options=readForm();
    const originalOptions=options;
    if(changes)options={...options,...changes};
    if(!model.validDate(options.date)||!Number.isInteger(options.days)||options.days<1||options.days>model.MAX_TRIP_DAYS)return setStatus('날짜와 여행 기간을 확인해 주세요.');
    if(!/^\d{2}:\d{2}$/.test(options.startTime)){
      setStatus('몇 시에 만날지 골라 주세요.');page.querySelector('[name="startTime"]')?.focus();return;
    }
    if(!/^\d{2}:\d{2}$/.test(options.endTime)||options.startTime>=options.endTime){
      setStatus('마치는 시간을 만나는 시간보다 늦게 골라 주세요.');
      const end=page.querySelector('[name="endTime"]');if(end){end.closest('details').open=true;end.focus();}return;
    }
    const reroll=courses.length>0&&!useStored;

    if(reroll)options={...options,seed:(Number(options.seed)||0)+1};
    const ctx=scope,ticket=++epoch,request=new AbortController();planningRequest=request;busy=true;lastError='';savedMessage='';
    const submit=page.querySelector('.dc-create');if(submit){submit.disabled=true;submit.textContent='코스를 만들고 있어요…';}
    setStatus('이동수단에 맞는 장소와 동선을 찾고 있어요.');
    try {
      await loadData({forCourse:true});
      if(!currentContext(ctx,ticket))return;
      applyGuideRequest();
      if(guideError)throw Error(guideError);
      let memberPlaces = [], memberWarning = '';
      if (ctx.userId) {
        try {
          const rows = await window.dooriDateMemberRestaurants.load({context:ctx, isCurrent:storage.isCurrent, region:options.region});
          if (!currentContext(ctx,ticket)) return;
          if (rows.length) {
            const members = model.normalizeData(rows, []).map(place=>({...place, sourceCollection:'member-restaurants'}));
            memberPlaces = transport.enrichPlaces(members, dataResults[4]?.value);
          }
        } catch {
          memberWarning = '회원 추천 맛집을 불러오지 못해 이번 코스에서 제외했어요.';
        }
      }
      if (!currentContext(ctx,ticket)) return;
      const candidates = memberPlaces.length ? places.concat(memberPlaces) : places;
      setStatus('날짜별 날씨와 이동 순서를 확인하고 있어요.');
      const forecastDays=await forecastForMeeting(request.signal);
      if(!currentContext(ctx,ticket))return;
      const conditions=JSON.stringify({...options,seed:0});
      const previousPlaces=(changes||conditions===shownConditions)?model.expandPrevious(candidates,shownPlaces):new Set();
      // A withdrawn venue invalidates the current plan. Repair it even in small towns
      // where there are not enough new venues for a normal reroll.
      const catalog=new Map(candidates.map(place=>[place.id,place]));
      const repair=previousPlaces.size>0&&chosenCourse()?.days.some(day=>day.stops.some(stop=>{
        if(stop.kind==='stay'||!stop.publicId)return false;
        const current=catalog.get(stop.id);
        return !current||!model.availableOn(current,day.date);
      }));
      const planningOptions={...options,forecastDays,previousStopIds:repair?[]:[...previousPlaces],diversitySeed:Math.trunc(Math.random()*0x100000000)};
      planningOptions.themeScores=await rankForMeeting(candidates,planningOptions,request.signal);
      if(!currentContext(ctx,ticket))return;
      let nextCourses=model.createCourses(candidates,planningOptions);
      if(window.dooriDateWeather?.verifyRouteAreas){
        setStatus('경유지의 날씨를 확인하고 있어요.');
        const {date,days,startTime,endTime,region,city}=planningOptions;
        const verified=await window.dooriDateWeather.verifyRouteAreas(nextCourses,{date,days,startTime,endTime,region,city},{signal:request.signal});
        if(!currentContext(ctx,ticket))return;
        if(verified && (Object.keys(verified.areas || {}).length || verified.uncheckedKeys?.length)){
          planningOptions.areaForecasts=verified.areas || {};
          nextCourses=model.createCourses(candidates,planningOptions);
        }
      }
      if (previousPlaces.size&&!repair) {
        nextCourses=nextCourses.filter(course=>model.novelty(coursePlaceIds(course),previousPlaces,options.requiredPlaceId).majority);
        if (!nextCourses.length) throw Error(exhaustedMessage);
      }
      for(const course of nextCourses){
        if(repair)course.warnings.push('이전 장소가 목록에서 빠졌거나 영업 조건이 달라져 해당 장소를 제외하고 다시 짰어요. 다른 장소는 일부 겹칠 수 있어요.');
        course.requestedTheme=options.theme;course.meetingTime=options.startTime;
        for(const day of course.days) day.forecast ||= forecastDays.find(f=>f.date===day.date)||null;
      }
      if (memberWarning) nextCourses.forEach(course=>course.warnings.push(memberWarning));
      coursePlaces = candidates;courseOptions=planningOptions;
      shownConditions=conditions;
      shownPlaces=new Set(previousPlaces);
      for (const course of nextCourses) for (const id of coursePlaceIds(course)) shownPlaces.add(id);
      courses=nextCourses; chosen=Math.max(0,courses.findIndex(course=>course.theme===options.theme));activeDay=0;outdated=false;
      busy=false;lastError='';paintPlanner(true);
      page.querySelector('#dooriDateResults')?.scrollIntoView({behavior:'smooth',block:'start'});
    } catch(error) {
      if(currentContext(ctx,ticket)){
        if(changes)options=originalOptions;
        busy=false;lastError=error.message;paintPlanner(true);
        if(lastError===exhaustedMessage) page.querySelector('#dooriDateAlternatives')?.scrollIntoView({block:'nearest'});
      }
    } finally {if(planningRequest===request)planningRequest=null;if(ticket===epoch)busy=false;}
  }
  function setStatus(message) {
    const target=page.querySelector('#dooriDateStatus');if(target)target.textContent=message;
  }
  let locating=null;
  async function nearby() {
    if(busy||document.hidden)return;
    options=readForm();const ctx=syncContext(),ticket=epoch,requestedOptions=JSON.stringify(options);
    setStatus('현재 위치를 확인하고 있어요.');
    if(!window.OjjudaOutingPosition?.nativeApp?.()&&!navigator.geolocation)return setStatus('위치를 확인할 수 없어요. 지역을 직접 선택해 주세요.');
    locating?.abort();
    const request=locating=new AbortController();
    try {
      const shared=window.OjjudaOutingPosition;
      const measured=shared?.hasContext()?await shared.read({interactive:true,force:true,signal:request.signal,feature:'planner'}):null;
      const result=measured||await new Promise((resolve,reject)=>(shared?.device?.(true,()=>currentContext(ctx,ticket))||navigator.geolocation).getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:8000,maximumAge:0}));
      if(request.signal.aborted)return;
      await loadData();if(request.signal.aborted||document.hidden||!currentContext(ctx,ticket)||JSON.stringify(readForm())!==requestedOptions)return;
      const origin={lat:result.coords.latitude,lng:result.coords.longitude};
      if(!validPoint(origin))return setStatus('국내 지역을 선택해 주세요.');
      const candidate=places.filter(validPoint).sort((a,b)=>model.distanceKm(origin,a)-model.distanceKm(origin,b))[0];
      if(!candidate||model.distanceKm(origin,candidate)>80)return setStatus('현재 위치 근처 자료가 부족해요. 지역을 직접 골라 주세요.');
      options={...options,origin,arrivalHubId:'',region:candidate.region||options.region,city:candidate.city||'',stay:null};
      delete options.originLabel;
      if(guideSelection?.kind==='drive')clearGuideRequest(false);
      courses=[];outdated=false;lastError='현재 위치를 기준으로 코스를 만들 수 있어요.';paintPlanner(true);
    } catch(error) {
      if(request.signal.aborted||!currentContext(ctx,ticket)||document.hidden)return;
      const location=window.OjjudaOutingPosition;
      setStatus(location?.message(error)||'위치를 확인하지 못했어요. 다시 시도해 주세요.');
      location?.settingsLink?.(page.querySelector('#dooriDateStatus'),error,()=>{if(currentContext(ctx,ticket))void nearby();});
    } finally {if(locating===request)locating=null;}
  }
  async function staySearch(replacement=null) {
    if(busy||replacement&&!replacementCurrent(replacement))return;
    if(!replacement)options=readForm();
    const ctx=syncContext();
    if(!canDismissSheet())return;
    openSheet(replacement?'이 숙소만 바꾸기':'함께 머물 곳','<div class="dc-stay-sheet" data-date-sheet="stays"><p role="status">주변 숙소 후보를 찾고 있어요.</p></div>');
    const panel=body.querySelector('[data-date-sheet="stays"]');
    if(replacement)stayReplacements.set(panel,replacement);
    try {
      await loadData();if(!storage.isCurrent(ctx)||!panel.isConnected||replacement&&!replacementCurrent(replacement))return;
      const center=validPoint(replacement?.stop)?replacement.stop:centerPoint();
      const candidates=places.filter(p=>p.kind==='stay'&&validPoint(p)&&model.distanceKm(center,p)<=35&&p.id!==replacement?.stop.id)
        .filter(p=>!replacement||model.replaceStop(coursePlaces,replacement.course,{dayIndex:replacement.dayIndex,stopIndex:replacement.stopIndex,options:courseOptions||options,
          replacement:{...p,checkin:replacement.stop.checkin||replacement.stop.checkIn||'15:00',checkout:replacement.stop.checkout||replacement.stop.checkOut||'11:00'}}).changed)
        .sort((a,b)=>model.distanceKm(center,a)-model.distanceKm(center,b)).slice(0,20);
      const query=[options.region,options.city,'숙소'].filter(Boolean).join(' ');
      panel.innerHTML='<p class="dc-note">'+h(stayCoverage||'위치가 확인된 일부 숙박 후보예요. 요금·빈방·체크인 시간은 예약처에서 확인해 주세요.')+'</p>'+
        '<div class="dc-two-buttons">'+link(maps.searchUrl(query),'지도에서 더 찾기','dc-secondary')+buttonMarkup('manual-stay','예약한 숙소 넣기')+'</div>'+
        (candidates.length?'<div class="dc-stay-list">'+candidates.map((p,i)=>'<article><div><span class="dc-stay-kind">'+h(stayTypes[p.stayType]||'숙소')+' · 직선 '+model.distanceKm(center,p).toFixed(1)+'km</span><h3>'+h(p.name)+'</h3><p>'+h(p.address||[p.region,p.city].filter(Boolean).join(' '))+'</p><div class="dc-stop-links">'+link(maps.searchUrl(p),'지도·예약 정보')+link(p.website||p.sourceUrl,'출처 보기')+'</div></div><button type="button" class="dc-secondary" data-stay-choice="'+i+'">선택</button></article>').join('')+'</div>':'<div class="dc-empty"><h3>'+h(replacement?'기존 시간과 동선에 맞는 다른 숙소가 없어요.':'이 주변은 숙소 자료를 준비 중이에요.')+'</h3><p>지도에서 숙소를 찾은 뒤 이름과 위치를 넣어 주세요.</p></div>');
      for(const button of panel.querySelectorAll('[data-stay-choice]'))button.onclick=()=>{
        if(!storage.isCurrent(ctx)||!panel.isConnected)return;
        const stay={...candidates[Number(button.dataset.stayChoice)],
          checkin:replacement?.stop.checkin||replacement?.stop.checkIn||'15:00',
          checkout:replacement?.stop.checkout||replacement?.stop.checkOut||'11:00'};
        if(replacement){applyReplacement(replacement,stay,true);return;}
        options.stay=stay;
        if(options.days===1)options.days=2;
        close();if(!options.startTime)paintPlanner(true);void generate(true);
      };
    } catch(error) {if(panel.isConnected)panel.innerHTML='<p>'+h(error.message)+'</p>'+buttonMarkup('manual-stay','숙소 직접 넣기');}
  }
  async function manualStay(replacement=null) {
    if(busy||replacement&&!replacementCurrent(replacement))return;
    if(!replacement)options=readForm();
    const ctx=syncContext();
    if(!canDismissSheet())return;
    disposePicker();
    const initial=replacement?.stop||options.stay;let point=validPoint(initial)?{lat:initial.lat,lng:initial.lng}:null;
    openSheet(replacement?'이 숙소만 바꾸기':'예약한 숙소 넣기','<form id="dooriDateStayForm" class="dc-stay-sheet" data-date-sheet="manual"><label for="dcStayName">숙소 이름</label><input id="dcStayName" name="name" maxlength="100" required value="'+h(initial?.name||'')+'" placeholder="예약한 숙소 이름">'+
      '<label for="dcStayAddress">주소 (선택)</label><input id="dcStayAddress" name="address" maxlength="160" value="'+h(initial?.address||'')+'" placeholder="숙소 주소">'+
      '<div class="dc-form-grid"><label>입실 가능 시간<input type="time" name="checkin" required value="'+h(initial?.checkin||initial?.checkIn||'15:00')+'"></label><label>퇴실 예정 시간<input type="time" name="checkout" required value="'+h(initial?.checkout||initial?.checkOut||'11:00')+'"></label></div>'+
      '<p class="dc-note">예약한 숙소의 입실 시간과 퇴실 계획에 맞춰 바꿔 주세요.</p>'+
      '<p class="dc-note">지도에서 숙소 위치를 눌러 주세요. 핀을 끌어 옮길 수 있어요.</p><div class="dc-map dc-picker" id="dooriDateStayMap"></div><p id="dcStayPoint" class="dc-note" role="status">'+(point?'숙소 위치를 선택했어요.':'아직 위치를 선택하지 않았어요.')+'</p><button type="submit" class="dc-primary">'+(replacement?'이 숙소만 바꾸기':'이 숙소로 코스 만들기')+'</button></form>');
    const form=body.querySelector('#dooriDateStayForm'),container=body.querySelector('#dooriDateStayMap');
    form.onsubmit=event=>{
      event.preventDefault();if(!storage.isCurrent(ctx)||!form.isConnected||replacement&&!replacementCurrent(replacement))return;
      if(!point)return body.querySelector('#dcStayPoint').textContent='지도에서 숙소 위치를 먼저 눌러 주세요.';
      const values=Object.fromEntries(new FormData(form));
      const samePlace=initial&&initial.name===values.name.trim()&&initial.lat===point.lat&&initial.lng===point.lng;
      const stay={id:samePlace?initial.id:'manual:'+crypto.randomUUID(),kind:'stay',name:values.name.trim(),address:values.address.trim(),...point,
        checkin:values.checkin,checkout:values.checkout,region:options.region,city:options.city,geoApprox:false,sourceUrl:samePlace?initial.sourceUrl||'':'',summary:'직접 지정한 숙소',priceNote:'요금·빈방은 예약처 확인'};
      if(!stay.name)return;
      if(replacement){applyReplacement(replacement,stay,true);return;}
      options.stay=stay;
      if(options.days===1)options.days=2;
      disposePicker();close();if(!options.startTime)paintPlanner(true);void generate(true);
    };
    try {
      const controller=await maps.pick(container,{center:validPoint(initial)?initial:centerPoint(),position:point,onChange:p=>{
        if(!form.isConnected||!storage.isCurrent(ctx))return;
        point=p;body.querySelector('#dcStayPoint').textContent='숙소 위치를 선택했어요. 예약 주소와 맞는지 확인해 주세요.';
      }});
      if(!form.isConnected||!storage.isCurrent(ctx))controller?.destroy();else pickerController=controller;
    } catch {if(container.isConnected)container.innerHTML='<p class="dc-map-error">지도를 불러오지 못했어요. 닫은 뒤 다시 시도해 주세요.</p>';}
  }
  function replacementCurrent(replacement) {
    return !busy&&!saving&&!outdated&&currentContext(replacement.context,replacement.ticket)&&
      chosen===replacement.courseIndex&&activeDay===replacement.dayIndex&&chosenCourse()===replacement.course;
  }
  function refreshChangedStop(index,previousTop=null) {
    const course=chosenCourse(),day=course.days[activeDay],node=page.querySelector('#dc-stop-'+activeDay+'-'+index);
    if(!node)return;
    const top=Number.isFinite(previousTop)?previousTop:node.getBoundingClientRect().top,hadFocus=node.contains(document.activeElement);
    const template=document.createElement('template');template.innerHTML=stopMarkup(day.stops[index],index,day);
    const replacement=template.content.firstElementChild;node.replaceWith(replacement);
    const following=day.stops[index+1],followingNode=page.querySelector('#dc-stop-'+activeDay+'-'+(index+1));
    if(following&&followingNode){
      const travel=followingNode.querySelector('.dc-between');if(travel)travel.innerHTML=travelMarkup(following,index+1,day);
      const route=followingNode.querySelector('.dc-stop-links a');if(route)route.href=stopRoute(following,index+1,day);
    }
    const route=page.querySelector('.dc-map-caption a');
    if(route)route.href=dayRoute(day,course.transport||options.transport);
    const summary=page.querySelector('.dc-mode-summary');
    if(summary){const template=document.createElement('template');template.innerHTML=modeSummaryMarkup(course,day);summary.replaceWith(template.content.firstElementChild);}
    const advice=page.querySelector('.dc-course-advice');if(advice)advice.outerHTML=courseAdviceMarkup(course,day);
    const tab=page.querySelector('.dc-course-tabs [aria-selected="true"]');
    if(tab)tab.innerHTML=coursePreview(course);
    const themeNote=page.querySelector('#dooriDateThemeNote');if(themeNote)themeNote.innerHTML=themeFallbackMarkup(course);
    const details=page.querySelector('.dc-result-notes');
    if(details){
      const notes=[...new Set([...sourceWarnings,...(course.warnings||[]),...(day.warnings||[])])];
      let list=details.querySelector('ul');
      if(notes.length){if(!list){list=document.createElement('ul');details.append(list);}list.innerHTML=notes.map(note=>'<li>'+h(note)+'</li>').join('');}
      else list?.remove();
    }
    const saved=page.querySelector('#dooriDateSaved');if(saved)saved.textContent='';
    mapController?.updateDays(course.days);
    if(hadFocus)replacement.querySelector('[data-date-action="replace-stop"]')?.focus({preventScroll:true});
    const delta=replacement.getBoundingClientRect().top-top;
    if(Math.abs(delta)>1)window.scrollTo({top:window.scrollY+delta,left:window.scrollX,behavior:'auto'});
  }
  function applyReplacement(replacement,place=null,closeSheet=false) {
    if(!replacementCurrent(replacement)){toast('코스가 바뀌었어요. 바꿀 장소를 다시 골라 주세요.');return false;}
    const history=replacementHistory.get(replacement.course)||new Map();
    const slot=replacement.dayIndex+':'+replacement.stopIndex;
    const seen=history.get(slot)||new Set();
    const result=model.replaceStop(coursePlaces,replacement.course,{dayIndex:replacement.dayIndex,stopIndex:replacement.stopIndex,options:courseOptions||options,
      excludeReplacementIds:[...seen],...(place?{replacement:place}:{})});
    if(!result.changed){
      toast(result.reason||'이 동선에 맞는 다른 장소가 아직 없어요.');
      if(!place&&!page.querySelector('#dooriDateAlternatives')){
        page.querySelector('#dc-stop-'+replacement.dayIndex+'-'+replacement.stopIndex)?.insertAdjacentHTML('beforeend',alternativeMarkup());
      }
      return false;
    }
    if(closeSheet)close();
    const originalTop=page.querySelector('#dc-stop-'+activeDay+'-'+replacement.stopIndex)?.getBoundingClientRect().top;
    if(replacement.stop.id===options.requiredPlaceId) {
      clearGuideRequest(false);page.querySelector('#dooriDateGuideSelection')?.remove();
    }
    const nextStop=result.course.days[replacement.dayIndex].stops[replacement.stopIndex];
    seen.add(replacement.stop.id);
    history.set(slot,seen);
    replacementHistory.set(result.course,history);
    if (nextStop.kind!=='stay') shownPlaces.add(nextStop.id);
    courses[chosen]=result.course;savedMessage='';refreshChangedStop(replacement.stopIndex,originalTop);
    toast('이 장소만 바꿨어요.');return true;
  }
  function replaceStop(index) {
    if(busy||saving||outdated)return toast('먼저 바뀐 조건으로 코스를 다시 만들어 주세요.');
    const course=chosenCourse(),stop=course?.days?.[activeDay]?.stops?.[index];if(!stop)return;
    const replacement={context:scope,ticket:epoch,course,courseIndex:chosen,dayIndex:activeDay,stopIndex:index,stop};
    if(stop.kind==='stay'){void staySearch(replacement);return;}
    applyReplacement(replacement);
  }
  async function saveToSelectedSpace(id) {
    if (current !== 'date' || spaceSave || !storage.isCurrent(scope) || !scope.userId || scope.pairId ||
        !chosenCourse() || !dooriDialSpaces().some(space=>space.id===id && !space.archived_at)) return;
    // This is the only room change which may carry a draft, and only within the same login.
    const operation=spaceSave={owner:scope,id};
    const draft={options,courses,chosen,activeDay,coursePlaces,courseOptions};
    try {
      const opened=await selectSpace(id);
      if (spaceSave!==operation) return;
      if (remote.pair?.id===id && remote.pair.archived_at) await selectSpace(null);
      const next=storage.captureContext();
      if (spaceSave!==operation || current!=='date' || next.userId!==operation.owner.userId ||
          next.instance!==operation.owner.instance || (next.pairId && next.pairId!==id)) return;
      scope=next;
      ({options,courses,chosen,activeDay,coursePlaces,courseOptions}=draft);
      spaceSave=null;
      if (!opened || next.pairId!==id || remote.pair?.id!==id || remote.pair.archived_at) {
        savedMessage='이 공간에 저장하지 못했어요. 코스를 유지했으니 다른 공간을 고르거나 다시 시도해 주세요.';
        paintPlanner(true);return;
      }
      // Use the same account guard, stable event IDs and retry logic as an in-room save.
      return savePlan();
    } finally { if(spaceSave===operation)spaceSave=null; }
  }
  async function savePlan() {
    if(busy||saving||spaceSave||!chosenCourse())return;
    if(page.querySelector('.dc-outdated'))return toast('바뀐 조건으로 다시 만든 뒤 저장해 주세요.');
    if(remote.user&&!remote.pair){
      if(!dooriDialSpaces().some(space=>!space.archived_at)){
        openSheet('코스를 저장할 공간','<p>연결된 사람이 있어야 공동 일정에 저장할 수 있어요. 지금 만든 코스는 캘린더 파일로 받을 수 있어요.</p>');
        return;
      }
      dooriOpenDialDirectory({saveToSpace:saveToSelectedSpace});
      return;
    }
    const ctx=syncContext(),course=chosenCourse();saving=true;savedMessage='';paintPlanner(true);
    try {
      const result=await storage.saveCourse(course,ctx);
      if(!storage.isCurrent(ctx)||current!=='date')return;
      savedMessage=result.ok?(result.count?result.count+'개 장소를 일정에 저장했어요.':'이미 저장한 코스예요.'):result.reason||'저장하지 못했어요. 다시 시도해 주세요.';
    } catch(error) {if(storage.isCurrent(ctx))savedMessage=error.message||'저장하지 못했어요.';}
    finally {if(storage.isCurrent(ctx)){saving=false;if(current==='date')paintPlanner(true);}}
  }
  let lastExportedCourse = null, lastExportAt = -Infinity;
  function downloadCalendar() {
    const course=chosenCourse();if(!course)return;
    if(page.querySelector('.dc-outdated'))return toast('바뀐 조건으로 다시 만든 뒤 내려받아 주세요.');
    const timestamp = performance.now();
    if (course === lastExportedCourse && timestamp - lastExportAt < 900) return;
    try {
      const blob=new Blob([storage.exportCalendar(course)],{type:'text/calendar;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='doori-date-'+options.date+'.ics';a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      lastExportedCourse=course;lastExportAt=timestamp;
    } catch(error) {toast(error.message||'캘린더 파일을 만들지 못했어요.');}
  }
  function entryMarkup() {
    return '<button class="dc-entry" type="button" data-action="datePlanner"><span class="dc-entry-icon">'+icon('date')+'</span><span><strong>자동추천</strong></span><span class="dc-entry-plus" aria-hidden="true">›</span></button>';
  }
  const baseRender=render;
  render=function(){
    if(spaceSave){
      const next=storage.captureContext();
      if(current!=='date' || next.userId!==spaceSave.owner.userId || next.instance!==spaceSave.owner.instance ||
          (next.pairId && next.pairId!==spaceSave.id)) spaceSave=null;
    }
    syncContext();
    if(current==='date'){paintPlanner();return;}
    if(planningRequest && busy){planningRequest.abort();epoch++;busy=false;}
    disposeMap();screenStamp='';baseRender();
    if(current==='calendar'&&!dooriArchiveOpen())page.insertAdjacentHTML('beforeend',entryMarkup());
  };
  const baseReset=dooriResetSpaceView;
  dooriResetSpaceView=function(...args){const result=baseReset(...args);resetContext();return result;};
  const baseClose=close;
  close=function(...args){disposePicker();return baseClose(...args);};
  actions.datePlanner=()=>{
    if(!canDismissSheet())return;
    close();syncContext();returnPage=current==='date'?'home':current;setPage('date');
    const ctx=scope,ticket=epoch;
    void loadData().then(()=>{
      if(!currentContext(ctx,ticket))return;
      if(guideRequest){options=readForm();paintPlanner(true);return;}
      const select=page.querySelector('[name="city"]');if(select)select.innerHTML=citiesMarkup();
    }).catch(error=>{if(currentContext(ctx,ticket))setStatus(error.message);});
  };
  page.addEventListener('error',event=>{
    const image=event.target,figure=image.closest?.('.dc-place-photo');
    if(!figure||image.tagName!=='IMG')return;
    const original=image.parentElement.href;
    if(image.src!==original)image.src=original;
    else figure.hidden=true;
  },true);
  document.addEventListener('click',event=>{
    const target=event.target.closest('[data-date-action]');if(!target||target.disabled)return;
    const action=target.dataset.dateAction,index=Number(target.dataset.index);
    if(busy && ['clear-guide','remove-stay'].includes(action)){planningRequest?.abort();epoch++;busy=false;}
    if(action==='new-course')void generate();
    else if(action==='wider-course'){
      const proposal=widerProposal(readForm());
      if(proposal)void generate(false,proposal.changes);
    }
    else if(action==='other-theme')void generate(false,{theme:target.dataset.theme});
    else if(action==='adjust-date'){
      const conditions=page.querySelector('.dc-search-conditions');
      if(conditions)conditions.open=true;
      page.querySelector('#dooriDateForm [name="date"]')?.focus();
    }
    else if(action==='nearby')void nearby();
    else if(action==='clear-guide'){options=readForm();clearGuideRequest();lastError='';outdated=!!courses.length;paintPlanner(true);}
    else if(action==='course'){chosen=index;activeDay=0;savedMessage='';paintPlanner(true);}
    else if(action==='day'){activeDay=index;paintPlanner(true);}
    else if(action==='replace-stop')replaceStop(index);
    else if(action==='focus-stop'){mapController?.focus(activeDay,index);page.querySelector('#dooriDateMap')?.scrollIntoView({behavior:'smooth',block:'center'});}
    else if(action==='retry-map'){disposeMap();void mountMap();}
    else if(action==='find-stay')void staySearch();
    else if(action==='manual-stay')void manualStay(stayReplacements.get(target.closest('[data-date-sheet]'))||null);
    else if(action==='remove-stay'){options=readForm();options.stay=null;courses=[];outdated=false;paintPlanner(true);}
    else if(action==='save')void savePlan();
    else if(action==='calendar-file')downloadCalendar();
  });
  if(guideRequest||new URLSearchParams(location.search).get('view')==='date'||location.hash==='#date'||history.state?.dooriPage==='date') {
    current='date';history.replaceState({...history.state,dooriPage:'date'},'');
    void loadData().then(()=>{if(current==='date'){options=readForm();paintPlanner(true);}}).catch(error=>{if(current==='date')setStatus(error.message);});
  }
})();
