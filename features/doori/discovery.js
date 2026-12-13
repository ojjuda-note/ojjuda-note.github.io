/* The public map and the itinerary consume the same verified catalog. */
(function(root,factory){
  'use strict';
  const common=typeof module==='object'&&module.exports;
  const api=factory(common?require('./date-model.js'):root.dooriDateModel,
    common?require('./date-transport.js'):root.dooriDateTransport);
  if(common)module.exports=api;
  else root.OutingDiscovery=api;
})(globalThis,function(model,transport){
  'use strict';
  const label={food:'맛집',event:'축제',date:'데이트'};
  const category=p=>p.sourceCollection==='restaurants'?'food':p.kind==='event'?'event':'date';
  const clean=s=>s.toLowerCase().replace(/\s/g,'');
  const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  async function load(sources,venue,read){
    const urls={restaurants:sources.certifiedRestaurants,events:sources.festivals,...sources.dateGuide,
      stations:'/features/doori/transit-stations.json',stays:'/features/doori/stays.json'};
    const names={restaurants:'맛집',events:'축제',places:'카페·체험',walks:'산책',drives:'드라이브',
      exclusions:'데이트 제외 목록',stations:'교통',stays:'숙소'};
    const data={},failed=[];
    await Promise.all(Object.entries(urls).map(async ([key,path])=>{
      try{
        const body=await read(path);
        const rows=Array.isArray(body)?body:body[key];
        if(!Array.isArray(rows))throw Error(key);
        data[key]=key==='stations'?body:rows;
      }catch{failed.push(names[key]);}
    }));
    const guide=data.exclusions?data:{};
    const places=model.normalizeData(data.restaurants||[],(data.events||[]).map(venue),data.stays||[],guide.walks||[],guide);
    const all=transport.enrichPlaces(places,data.stations||{});
    const index=all.filter(p=>p.kind!=='stay'&&(model.hasCoordinates(p)||p.address)).map(p=>({
      p,kind:category(p),match:clean([p.name,p.region,p.city,p.address,p.venue,p.driveName,p.category,p.summary,...p.menu].join(' '))
    }));
    return {all,index,failed};
  }
  function search(index,{kind='all',date='',now=today(),region='',q='',point=null,bounds=null}={}){
    const words=q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const results=[];
    for(const {p,kind:group,match} of index){
      if((kind!=='all'&&kind!==group)||(region&&p.region!==region)||!words.every(w=>match.includes(w)))continue;
      if(bounds&&(!model.hasCoordinates(p)||!bounds.contains([p.lat,p.lng])))continue;
      if(date&&date<now)continue;
      const first=date||((group==='event'&&p.start>now)?p.start:now);
      const scheduled=p.kind==='event'&&p.locationStatus==='unmapped'&&!model.hasCoordinates(p)?{...p,locationStatus:''}:p;
      if(!model.availableOn(scheduled,first)){
        if(date||group!=='event'||!p.end||p.end<=first)continue;
        if(!Array.from({length:7},(_,i)=>model.addDays(first,i+1)).some(d=>model.availableOn(scheduled,d)))continue;
      }
      results.push({p,kind:group,km:point?model.distanceKm(point,p):null});
    }
    return results.sort((a,b)=>Number(model.hasCoordinates(b.p))-Number(model.hasCoordinates(a.p))||(point?(a.km??Infinity)-(b.km??Infinity):0)||
      (kind==='event'?a.p.start.localeCompare(b.p.start):0)||a.p.name.localeCompare(b.p.name,'ko'));
  }
  const stops=course=>course.days.flatMap(d=>d.stops).filter(p=>p.kind!=='stay');
  // Score complete, varied days higher than long transfers or recently shown venues.
  function choose(courses,previous,fixed){
    const ranked=[];
    for(const course of courses){
      const points=stops(course);
      if(!points.length||course.days.some(d=>!d.stops.some(p=>p.kind!=='stay')))continue;
      if(fixed&&!points.some(p=>p.id===fixed))continue;
      const novelty=model.novelty(points.map(p=>p.id),previous,fixed);
      if(previous.size&&!novelty.majority)continue;
      const variety=course.days.reduce((n,d)=>n+new Set(d.stops.filter(p=>p.kind!=='stay').map(category)).size,0);
      const travel=points.reduce((n,p)=>n+(p.travelEstimateMinutes||0),0);
      ranked.push({course,score:variety*45+novelty.fresh*12-22*(novelty.total-novelty.fresh)-travel*.35});
    }
    return ranked.sort((a,b)=>b.score-a.score)[0]?.course;
  }
  async function itinerary(all,request,seen,weather,signal){
    const {date,days,startTime,endTime,region,city}=request;
    const forecast={date,days,startTime,endTime,region,city};
    const check=()=>{if(signal.aborted)throw signal.reason;};
    const previous=model.expandPrevious(all,seen);
    const seed=Math.floor(Math.random()*0x7fffffff);
    const options={...request,theme:'auto',range:'auto',seed,diversitySeed:seed,previousStopIds:[...previous]};
    try{options.forecastDays=(await weather.getForecast(forecast,{signal})).days;}catch{options.forecastDays=[];}
    check();
    let courses=model.createCourses(all,options);
    let incomplete=false;
    try{
      const verified=await weather.verifyRouteAreas(courses,forecast,{signal});
      incomplete=Boolean(verified?.uncheckedKeys?.length);
      options.areaForecasts=verified?.areas;
    }catch{incomplete=true;}
    check();
    if(Object.keys(options.areaForecasts||{}).length)courses=model.createCourses(all,options);
    const course=choose(courses,previous,request.requiredPlaceId);
    if(!course)throw Error(seen.size?'새 장소가 부족해요. 이동 범위를 넓히거나 날짜를 바꿔 보세요.':'일정에 맞는 장소가 부족해요. 시간이나 이동 방법을 바꿔 보세요.');
    return {course,incomplete:incomplete||!options.forecastDays?.length,ids:stops(course).map(p=>p.id)};
  }
  return Object.freeze({load,label,search,today,choose,itinerary});
});
