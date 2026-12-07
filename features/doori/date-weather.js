/* KMA forecast windows use Korean civil dates. Device coordinates, account data and date plans stay in the browser. */
(function(root,factory) {
  'use strict';
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.dooriDateWeather=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root) {
  'use strict';
  const HOUR=3600000, DAY=24*HOUR;
  const sourceName='기상청 날씨누리', sourceUrl='https://www.weather.go.kr/w/index.do';
  const alertSourceUrl='https://www.weather.go.kr/w/special-report/overall.do';
  const endpoint='https://ziezbdjofcugznowiuda.supabase.co/functions/v1/date-forecast';
  const ymd=ms=>new Date(ms+9*HOUR).toISOString().slice(0,10);
  const clock=ms=>new Date(ms+9*HOUR).toISOString().slice(11,16);
  function minutes(time) {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
    return +time.slice(0,2)*60 + +time.slice(3);
  }
  function keyForPlace(p) {
    return p && Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&p.lat>=32.8&&p.lat<=38.9&&p.lng>=124&&p.lng<=132?
      Math.round(p.lng*20)+','+Math.round(p.lat*20):'';
  }
  function queryFor(o) {
    const p=new URLSearchParams();
    if(typeof o.region==='string' && o.region!=='전체' && o.region) p.set('region',o.region);
    if(typeof o.city==='string' && o.city!=='전체' && o.city) p.set('city',o.city);
    const cell=keyForPlace(o.point);
    if(cell){const [x,y]=cell.split(',');p.set('x',x);p.set('y',y);}
    return p.toString();
  }
  function windowFor(options) {
    const n=Math.min(7,Math.max(1,Math.trunc(Number(options.days)||1)));
    if(!/^\d{4}-\d\d-\d\d$/.test(options.date))return [];
    const midnight=Date.parse(options.date+'T00:00:00+09:00'),start=minutes(options.startTime),end=minutes(options.endTime);
    if(!Number.isFinite(midnight)||ymd(midnight)!==options.date||!(end>start))return [];
    return Array.from({length:n},(_,i)=>({date:ymd(midnight+i*DAY),start:midnight+i*DAY+start*60000,end:midnight+i*DAY+end*60000}));
  }
  function describeDay(window, data, now) {
    const today=ymd(now);
    const issued=Date.parse(data?.issuedAt), alertAt=Date.parse(data?.alertCheckedAt);
    const hoursValid=Number.isFinite(issued)&&issued<=now+10*60000&&now-issued<12*HOUR;
    const source={sourceName,sourceUrl,alertSourceUrl,issuedAt:hoursValid?data.issuedAt:null,locationLabel:data?.locationLabel||''};
    const fresh=data?.alertStatus==='checked'&&Array.isArray(data?.alerts)&&window.end>now&&alertAt<=now+60000&&now-alertAt<15*60000;
    const notices=fresh?data.alerts.filter(a=>typeof a.label==='string'&&Number.isFinite(a.start)&&a.start<window.end&&
      (a.end===null || Number.isFinite(a.end)&&a.end>Math.max(window.start,now))&&
      (window.date===today || a.end!==null || ymd(a.start)===window.date)):[];
    // A published future effective time is actionable. An undated end of a current alert is not next week's forecast.
    const checked=fresh && (window.date===today || notices.length>0);
    const alerts=[...new Set(notices.map(a=>a.label))];
    const coldAlert=notices.some(a=>a.code==='C');
    const dangerousAlert=notices.some(a=>['C','H','W','T','R','S','V','N','O'].includes(a.code));
    let samples=[];
    if(window.date>=today && window.end>now && hoursValid && Array.isArray(data?.hours)) {
      // Include bracketing values within a one-hour interval (three on extended short-term forecasts).
      const onDay=data.hours.filter(h=>Number.isFinite(h.at)&&ymd(h.at)===window.date&&Number.isFinite(h.temp)&&Number.isInteger(h.pty));
      const lower=Math.max(window.start,now);
      const relevant=onDay.filter(h=>h.at>=lower && h.at<window.end);
      const near=onDay.filter(h=>h.at<lower && lower-h.at<HOUR);
      if(near.length)relevant.unshift(near[near.length-1]);
      samples=relevant;
      // No interpolation for gaps in publication or for a meeting after the short-term horizon.
      if (!samples.length||samples[0].at-lower>2*HOUR||window.end-samples.at(-1).at>3*HOUR||
        samples.some((s,i)=>i>0&&s.at-samples[i-1].at>3*HOUR)) samples=[];
    }
    const info={...source,date:window.date,alerts,alertStatus:checked?'checked':'unknown',alertCheckedAt:checked?data.alertCheckedAt:null,
      severeCold:coldAlert,outdoorRisk:dangerousAlert?'severe':'unknown',condition:'unknown',hourly:[]};
    if(!samples.length){
      const midIssued=Date.parse(data?.mediumIssuedAt);
      const noon=Date.parse(window.date+'T12:00:00+09:00');
      const needAm=window.start<noon,needPm=window.end>noon;
      const parts=(Array.isArray(data?.periods)?data.periods:[]).filter(p=>p.date===window.date &&
        (p.part==='종일'||p.part==='오전'&&needAm||p.part==='오후'&&needPm));
      const allDay=parts.some(p=>p.part==='종일');
      const entireWindow=allDay||(!needAm||parts.some(p=>p.part==='오전'))&&(!needPm||parts.some(p=>p.part==='오후'));
      if(window.end>now && Number.isFinite(midIssued)&&midIssued<=now+10*60000&&now-midIssued<24*HOUR&&parts.length&&entireWindow) {
        info.precision=allDay?'daily':'half-day';info.issuedAt=data.mediumIssuedAt;
        const descriptions=[...new Set(parts.map(p=>p.part+' '+p.weather))];
        const snow=parts.some(p=>/눈/.test(p.weather)),rain=parts.some(p=>/비|소나기/.test(p.weather)||Number.isFinite(p.pop)&&p.pop>=60);
        const min=parts[0].min,max=parts[0].max,known=Number.isFinite(min)&&Number.isFinite(max)&&min<=max;
        info.severeCold=info.severeCold || known&&max<=-12;
        info.condition=snow?'snow':rain?'rain':info.severeCold||known&&max<=3?'cold':known&&min>=30?'hot':'fair';
        info.outdoorRisk=dangerousAlert||info.severeCold||known&&min>=35?'severe':info.condition==='fair'?'normal':'caution';
        info.summary='중기예보 · '+descriptions.join(' / ')+(known?' · 하루 '+min+'~'+max+'℃':'');
        if(alerts.length)info.summary+=' · '+alerts.join(' · ');
        return info;
      }
      info.summary=window.end<=now?'지난 일정은 예보를 제공하지 않아요.':'이 시간대의 예보를 아직 확인할 수 없어요.';
      if(alerts.length)info.summary+=' '+alerts.join(' · ');
      return info;
    }
    const lows=samples.map(h=>Math.min(h.temp,Number.isFinite(h.feels)?h.feels:h.temp));
    const hot=samples.some(h=>h.temp>=30 || Number.isFinite(h.feels)&&h.feels>=33);
    const severeHeat=samples.some(h=>h.temp>=35 || Number.isFinite(h.feels)&&h.feels>=35);
    const severeWind=samples.some(h=>Number.isFinite(h.wind)&&h.wind>=14);
    const storm=samples.some(h=>h.thunder);
    const snow=samples.some(h=>[2,3,6,7].includes(h.pty));
    const rain=samples.some(h=>[1,4,5].includes(h.pty));
    const likelyRain=samples.some(h=>Number.isFinite(h.pop)&&h.pop>=60);
    info.severeCold=coldAlert||Math.min(...lows)<=-12;
    info.condition=snow?'snow':rain||likelyRain?'rain':info.severeCold||Math.min(...lows)<=3?'cold':hot?'hot':'fair';
    info.outdoorRisk=dangerousAlert||info.severeCold||severeHeat||severeWind||storm?'severe':info.condition==='fair'?'normal':'caution';
    info.precision='hourly';
    info.minTemp=Math.min(...samples.map(h=>h.temp));info.maxTemp=Math.max(...samples.map(h=>h.temp));
    info.summary=(snow?'눈 또는 진눈깨비 예보':rain?'비 예보':likelyRain?'강수 가능성 높음':info.severeCold?'강추위 예상':hot?'더위 예상':info.condition==='cold'?'쌀쌀할 전망':'강수 예보 없음')+
      ' · '+Math.round(info.minTemp)+(Math.round(info.minTemp)===Math.round(info.maxTemp)?'':'~'+Math.round(info.maxTemp))+'℃';
    if(severeWind)info.summary+=' · 강한 바람';
    if(storm)info.summary+=' · 낙뢰 가능성';
    if(alerts.length)info.summary+=' · '+alerts.join(' · ');
    info.hourly=samples.map(h=>({time:clock(h.at),temperature:h.temp,precipitation:h.pty,precipitationProbability:h.pop,wind:h.wind,thunder:h.thunder}));
    return info;
  }
  function createClient({request=(...args)=>root.fetch(...args),key=()=>root.OJJUDA_CONFIG?.supabaseKey||
      (typeof dooriPublicKey==='string'?dooriPublicKey:''),now=Date.now}={}) {
    const cache=new Map(),pending=new Map();
    async function get(query) {
      if(!query||!key())return null;
      const prev=cache.get(query);
      if(prev && prev.expires>now())return prev.value;
      if(pending.has(query))return pending.get(query);
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7200);
      const job=Promise.resolve().then(async()=>{
        const response=await request(endpoint+'?'+query,{headers:{apikey:key()},credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
        if(!response.ok)throw Error('Weather unavailable');
        const body=await response.json();
        if(!body||!Array.isArray(body.hours)||typeof body.locationLabel!=='string')throw Error('Invalid forecast');
        return body;
      }).catch(()=>null).then(value=>{
        if(cache.size>=50&&!cache.has(query))cache.delete(cache.keys().next().value);
        cache.set(query,{value,expires:now()+(value?3*60000:30000)});
        return value;
      }).finally(()=>{clearTimeout(timer);pending.delete(query);});
      pending.set(query,job);return job;
    }
    async function getForecast(options={}, {signal}={}) {
      const windows=windowFor(options), t=now();
      const possible=windows.some(d=>d.end>t && d.start<t+10*DAY);
      let data=null;
      if(possible&&!signal?.aborted){
        if(!signal)data=await get(queryFor(options));
        else {
          let onAbort;
          try {data=await Promise.race([get(queryFor(options)),new Promise(resolve=>{
            onAbort=()=>resolve(null);signal.addEventListener('abort',onAbort,{once:true});
            if(signal.aborted)onAbort();
          })]);}finally{signal.removeEventListener('abort',onAbort);}
        }
      }
      return {sourceName,sourceUrl,alertSourceUrl,locationLabel:data?.locationLabel||'',days:windows.map(d=>describeDay(d,data,now()))};
    }
    async function verifyRouteAreas(courses, options={}, {signal}={}) {
      const cells=new Map(),dailyPriority=new Map(),areas={},unchecked=new Set(), windows=windowFor(options), t=now();
      // Remote conditions matter most for outdoor attractions and activities. Keep one representative for each weather cell.
      for(const course of Array.isArray(courses)?courses:[])for(const [dayIndex,day] of (course?.days||[]).entries()) {
        const visits=(day.stops||[]).filter(p=>p.kind!=='stay'&&keyForPlace(p));
        for(let i=0;i<visits.length;i++){
          const p=visits[i], key=keyForPlace(p);
          const highRisk=/놀이기구|놀이공원|눈썰매|레일바이크|짚라인|패러글라이딩|서핑|스카이워크|출렁다리/.test([p.name,p.summary,...(p.tags||[])].join(' '));
          const priority=highRisk&&p.indoor!==true?0:['walk','drive'].includes(p.kind)||p.indoor===false?1:
            p.kind==='event'||p.kind==='unique'?2:i===0?3:4;
          if(!cells.has(key)||priority<cells.get(key).priority)cells.set(key,{point:p,priority});
          if(!dailyPriority.has(dayIndex)||priority<dailyPriority.get(dayIndex).priority)dailyPriority.set(dayIndex,{key,priority});
        }
      }
      const entries=[...cells].sort((a,b)=>a[1].priority-b[1].priority);
      if(signal?.aborted||!windows.some(w=>w.end>t&&w.start<t+10*DAY))return {areas,uncheckedKeys:entries.map(([k])=>k)};
      // Check one representative area per itinerary day before spending the remaining requests.
      const firstKeys=[...new Set([...dailyPriority.values()].map(item=>item.key))];
      const orderedKeys=[...new Set([...firstKeys,...entries.map(([key])=>key)])];
      const selected=orderedKeys.slice(0,12).map(key=>[key,cells.get(key)]);
      orderedKeys.slice(12).forEach(key=>unchecked.add(key));
      const timerSignal=new AbortController(), cancel=()=>timerSignal.abort();
      signal?.addEventListener('abort',cancel,{once:true});
      const limit=setTimeout(cancel,firstKeys.length>4?14800:7600);let index=0;
      async function worker(){
        while(index<selected.length){
          const [k,{point}]=selected[index++];
          if(timerSignal.signal.aborted){unchecked.add(k);continue;}
          const f=await getForecast({...options,point,region:point.region||options.region,city:point.city||''},{signal:timerSignal.signal});
          if(f.days.some(d=>d.condition!=='unknown'||d.alertStatus==='checked'))areas[k]=f.days;
          else unchecked.add(k);
        }
      }
      try{await Promise.all(Array.from({length:Math.min(4,selected.length)},worker));}
      finally{clearTimeout(limit);signal?.removeEventListener('abort',cancel);}
      return {areas,uncheckedKeys:[...unchecked]};
    }
    return {getForecast,verifyRouteAreas};
  }
  return Object.freeze({...createClient(),createClient,keyForPlace});
});
