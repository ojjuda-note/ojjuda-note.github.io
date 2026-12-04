import {regions, stations} from './stations.mjs';

const KMA = 'https://www.weather.go.kr';
const AGENT = 'ojjuda.kr/date-forecast (+https://ojjuda.kr/features/guide/creator.html)';
const HOUR = 3600000;
const allowedOrigins = new Set(['https://ojjuda.kr', 'https://www.ojjuda.kr']);
const hazardNames = {C:'한파', H:'폭염', R:'호우', S:'대설', W:'강풍', T:'태풍', D:'건조', F:'안개', V:'풍랑', O:'폭풍해일', N:'지진해일', K:'열대야'};
const levels = {'2':'주의보', '3':'경보', '4':'중대경보'};
const koreanDate = t => new Date(t + 9*HOUR).toISOString().slice(0,10);

function utcFromKorean(stamp) {
  if (!/^\d{12}$/.test(stamp)) return NaN;
  const iso=stamp.replace(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/, '$1-$2-$3T$4:$5:00+09:00');
  const t=Date.parse(iso);
  return Number.isFinite(t) && new Date(t+9*HOUR).toISOString().replace(/\D/g,'').slice(0,12)===stamp ? t : NaN;
}
function numeric(value, min, max) {
  if (typeof value !== 'number' && !(typeof value==='string' && /^[+-]?\d+(?:\.\d+)?$/.test(value))) return null;
  const n=Number(value);
  return Number.isFinite(n) && n>=min && n<=max ? n : null;
}
function nearest(rows,lat,lon) {
  return rows.reduce((best, s) => {
    const dist=((s[4]-lon)*Math.cos(lat*Math.PI/180))**2+(s[3]-lat)**2;
    return dist<best.dist ? {station:s,dist} : best;
  }, {station:null,dist:Infinity}).station;
}
export function resolvePoint(url) {
  const p=url.searchParams;
  if ([...p.keys()].some(k=>!['region','city','x','y'].includes(k)||p.getAll(k).length!==1)) return null;
  const region=p.get('region')||'', city=(p.get('city')||'').replace(/\s+/g,'');
  if (region && region!=='전체' && !Object.hasOwn(regions,region) || city.length>32 || !/^[가-힣]*$/.test(city)) return null;
  const explicit=p.has('x')||p.has('y');
  if (explicit && (!/^\d{4}$/.test(p.get('x')||'') || !/^\d{3}$/.test(p.get('y')||''))) return null;
  const x=Number(p.get('x')), y=Number(p.get('y'));
  if (explicit && (x<2480||x>2640||y<656||y>778)) return null;
  const pool=stations.filter(s=>(!region||region==='전체'||s[0]===region) &&
    (!city||city==='전체'||s[1].replace(/\s+/g,'').startsWith(city)));
  if (!pool.length || !explicit && (!region||region==='전체') && (!city||city==='전체')) return null;
  const focus=explicit?[y/20,x/20]:regions[region];
  if (!focus) return null;
  const station=nearest(pool,...focus);
  const isCity=city && city!=='전체';
  const [lat,lon]=explicit?focus:isCity?station.slice(3,5):focus;
  // Refuse distant coordinates with a contradictory selected region instead of returning the wrong area.
  if (explicit && (Math.abs(lat-station[3])>.8 || Math.abs(lon-station[4])>1.1)) return null;
  return {code:station[2], lat, lon, label:explicit?station[0]+' '+station[1]+' 인근 예보':(isCity?station[0]+' '+station[1]:region)+' 대표 지점 예보'};
}

export function parseForecast(html, now) {
  const daily=/\bconst\s+rawDailyItems\s*=\s*(\[[^\n]*\]);/.exec(html);
  const updated=/(?:^|>)\s*단기예보\(현재부터[\s\S]{0,130}?<b[^>]*>\s*(\d{2})\.(\d{2})\.\([일월화수목금토]\)\s+(\d{2}):(\d{2})/.exec(html);
  if (!daily||!updated) throw Error('KMA hourly forecast unavailable');
  const year=Number(koreanDate(now).slice(0,4));
  const issuedAt=[year-1,year,year+1].map(y=>utcFromKorean(y+updated.slice(1).join('')))
    .find(t=>Number.isFinite(t)&&t<=now+10*60000&&now-t<12*HOUR);
  if (issuedAt===undefined) throw Error('Outdated KMA hourly forecast');
  const mid=/중기예보\(단기예보 이후[\s\S]{0,130}?<b[^>]*>\s*(\d{2})\.(\d{2})\.\([일월화수목금토]\)\s+(\d{2}):(\d{2})/.exec(html);
  const midTime=mid && [year-1,year,year+1].map(y=>utcFromKorean(y+mid.slice(1).join('')))
    .find(t=>Number.isFinite(t)&&t<=now+10*60000&&now-t<24*HOUR);
  const hours=[], periods=[];
  for (const day of JSON.parse(daily[1])) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day.date) || !Array.isArray(day.items)) continue;
    if (day.midtermForecast===true && Number.isFinite(midTime)) {
      const degrees=value=>numeric(String(value??'').replace('℃',''),-65,65);
      const min=degrees(day.tmnText),max=degrees(day.tmxText);
      for (const item of day.items) {
        if(!['오전','오후','종일'].includes(item.time) || typeof item.weatherText!=='string' ||
          !/^(?=.{1,32}$)[가-힣\s/·]+$/.test(item.weatherText)) continue;
        periods.push({date:day.date,part:item.time,weather:item.weatherText,pop:numeric(item.pop,0,100),min,max});
      }
      continue;
    }
    if(day.midtermForecast!==false) continue;
    // KMA labels each point by its local hour; a midnight label of 24 belongs to the next date.
    for (const item of day.items) {
      const h=/^(\d{1,2})시$/.exec(item?.time||'');
      const temp=numeric(item?.temp,-65,65), pty=numeric(item?.pty,0,7), pop=numeric(item?.pop,0,100);
      if (!h||Number(h[1])>24||temp===null||pty===null||!Number.isInteger(pty)) continue;
      const at=Date.parse(day.date+'T00:00:00+09:00')+Number(h[1])*HOUR;
      hours.push({at,temp,pty,pop,feels:numeric(item.chillTemp,-80,70),wind:numeric(item.wsValue,0,100),thunder:item.lgtExists===true});
    }
  }
  if (!hours.length) throw Error('Missing hourly values');
  return {issuedAt:new Date(issuedAt).toISOString(), hours:hours.sort((a,b)=>a.at-b.at),periods,mediumIssuedAt:Number.isFinite(midTime)?new Date(midTime).toISOString():null};
}

function insideRing(x,y,ring) {
  let inside=false;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i],[c,d]=ring[j];
    if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}
function insideGeometry(point, geometry) {
  const polys=geometry?.type==='MultiPolygon'?geometry.coordinates:geometry?.type==='Polygon'?[geometry.coordinates]:[];
  return polys.some(rings=>rings.length && insideRing(...point,rings[0])&&!rings.slice(1).some(ring=>insideRing(...point,ring)));
}
export function localAlerts(list,boundaries,point,now) {
  if (!Array.isArray(list)) throw Error('KMA warnings unavailable');
  if (!list.length) return [];
  if (!boundaries?.features?.length) throw Error('Missing warning areas');
  // Include the adjacent area if it overlaps this coarse point's footprint. Label every notice with the area's official name.
  const offsets=[[0,0],[-.025,-.025],[.025,-.025],[-.025,.025],[.025,.025],[-.025,0],[.025,0],[0,-.025],[0,.025]];
  const zones=new Map();
  for (const f of boundaries.features) {
    if (f.properties?.code!=='L1') continue;
    if (offsets.some(([x,y])=>insideGeometry([point.lon+x,point.lat+y],f.geometry))) zones.set(f.properties.regId,f.properties.regKo);
  }
  if (!zones.size) throw Error('Unknown land warning zone');
  const matched=[];
  for (const r of list) {
    if (!r || typeof r.regId!=='string') throw Error('Unrecognized warning feed');
    if (!zones.has(r.regId)) continue;
    const code=r.wrn, level=String(r.lvl);
    if (level==='1') continue; // Preliminary notices are not effective alerts.
    const effective=utcFromKorean(String(r.tmEf)), issued=utcFromKorean(String(r.tmFc));
    if (!Object.hasOwn(hazardNames,code)||!Object.hasOwn(levels,level)||!Number.isFinite(effective)||!Number.isFinite(issued)||issued>now+600000) throw Error('Unrecognized local warning');
    if (r.cmd==='해제' && effective<=now) continue;
    if (r.cmd!=='해제' && !['발표','연장','변경','대치','대체','발령'].includes(r.cmd)) throw Error('Unrecognized warning action');
    if (r.effect===false && effective<=now) continue;
    matched.push({code,label:hazardNames[code]+levels[level]+' · '+zones.get(r.regId),start:r.cmd==='해제'?issued:effective,end:r.cmd==='해제'?effective:null});
  }
  return matched;
}

export function createHandler({keys=[],request=fetch,now=Date.now}={}) {
  const cache=new Map(),pending=new Map();
  async function cached(key,ttl,load) {
    const prev=cache.get(key);
    if (prev?.expires>now()) return prev.value;
    if (pending.has(key)) return pending.get(key);
    if (pending.size>=20) throw Error('Busy');
    const job=Promise.resolve().then(load).then(value=>{
      if(cache.size>=180&&!cache.has(key))cache.delete(cache.keys().next().value);
      cache.set(key,{value,expires:now()+ttl});
      return value;
    }).finally(()=>pending.delete(key));
    pending.set(key,job);
    return job;
  }
  async function upstream(path,format,maxBytes) {
    const response=await request(KMA+path,{headers:{'User-Agent':AGENT,Accept:format==='json'?'application/json':'text/html'},signal:AbortSignal.timeout(6500),redirect:'error'});
    if(!response.ok||Number(response.headers.get('Content-Length'))>maxBytes) throw Error('Upstream unavailable');
    const bytes=await response.arrayBuffer();
    if (bytes.byteLength>maxBytes) throw Error('Response too large');
    const raw=new TextDecoder().decode(bytes);
    return format==='json'?JSON.parse(raw):raw;
  }
  async function warnings(point) {
    const data=await cached('alerts',5*60000,async()=>({list:await upstream('/wnuri-map/api/wrn?date=','json',512000),at:now()}));
    const boundaries=data.list?.length?await cached('areas',86400000,()=>upstream('/wnuri-map/data/boundary/wrnArea.geojson','json',4500000)):null;
    return {alerts:localAlerts(data.list,boundaries,point,now()),alertStatus:'checked',alertCheckedAt:new Date(data.at).toISOString()};
  }
  return async req=>{
    const origin=req.headers.get('origin')||'';
    const headers={'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Headers':'apikey, accept, authorization','Access-Control-Allow-Methods':'GET, OPTIONS','Cache-Control':'no-store',Vary:'Origin, apikey'};
    if(origin && !allowedOrigins.has(origin))return Response.json({error:'Origin not allowed'},{status:403,headers});
    if(origin)headers['Access-Control-Allow-Origin']=origin;
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(req.method!=='GET')return Response.json({error:'GET required'},{status:405,headers});
    if(!keys.length||!keys.includes(req.headers.get('apikey')))return Response.json({error:'Public key required'},{status:401,headers});
    const url=new URL(req.url);
    const point=url.search.length<=220?resolvePoint(url):null;
    if(!point)return Response.json({error:'Unknown forecast area'},{status:400,headers});
    const query=new URLSearchParams({code:point.code,unit:'m/s',hr1:'Y',lat:point.lat.toFixed(3),lon:point.lon.toFixed(3)});
    const [forecast,alerts]=await Promise.allSettled([
      cached('f:'+query,15*60000,async()=>parseForecast(await upstream('/w/wnuri-fct2021/main/digital-forecast.do?'+query,'text',600000),now())),
      cached('w:'+point.lat+','+point.lon,3*60000,()=>warnings(point))
    ]);
    if(forecast.status==='rejected'&&alerts.status==='rejected')return Response.json({error:'Weather temporarily unavailable'},{status:503,headers});
    return Response.json({locationLabel:point.label,...(forecast.status==='fulfilled'?forecast.value:{hours:[],issuedAt:null}),
      ...(alerts.status==='fulfilled'?alerts.value:{alerts:[],alertStatus:'unknown',alertCheckedAt:null})},{headers});
  };
}
