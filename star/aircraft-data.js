import {angles,rad,wrap} from './astro.js';

export const radiusKm=140;
export const maxAge=30000;
const earth=6378137,e2=0.00669437999014;
const valid=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const airlines={KAL:'대한항공',AAR:'아시아나항공',JNA:'진에어',JJA:'제주항공',ESR:'이스타항공',APZ:'에어프레미아',ABL:'에어부산',ASV:'에어서울'};
const airports={CGK:'자카르타',DPS:'발리',KUL:'쿠알라룸푸르',DAD:'다낭',ICN:'인천',GMP:'김포',CJU:'제주',PUS:'김해',CJJ:'청주',TAE:'대구',KWJ:'광주',MWX:'무안',USN:'울산',RSU:'여수',HND:'도쿄 하네다',NRT:'도쿄 나리타',KIX:'오사카 간사이',FUK:'후쿠오카',PEK:'베이징 서우두',PVG:'상하이 푸둥',TPE:'타이베이 타오위안',HKG:'홍콩',SIN:'싱가포르',BKK:'방콕 수완나품',MNL:'마닐라',HAN:'하노이',SGN:'호찌민',LAX:'로스앤젤레스',SFO:'샌프란시스코',JFK:'뉴욕 JFK',LHR:'런던 히스로',CDG:'파리 샤를 드골'};

// The API gets only a regional centre. The observer stays on this device.
export function region({lat,lon}){
 if(lat>=33&&lat<=39&&lon>=124.5&&lon<=132)return '36/128';
 const y=Math.max(-90,Math.min(90,4*Math.round(lat/4)));
 return y+'/'+4*Math.round(lon/4);
}

// ECEF metres and the east, north, up basis at a WGS84 geodetic position.
function frame(lat,lon,height){
 const p=lat*rad,l=lon*rad,sp=Math.sin(p),cp=Math.cos(p),sl=Math.sin(l),cl=Math.cos(l);
 const n=earth/Math.sqrt(1-e2*sp*sp);
 return {
  origin:[(n+height)*cp*cl,(n+height)*cp*sl,(n*(1-e2)+height)*sp],
  east:[-sl,cl,0],north:[-sp*cl,-sp*sl,cp],up:[cp*cl,cp*sl,sp]
 };
}
function localVector(site,v){
 return [site.east,site.north,site.up].map(a=>a[0]*v[0]+a[1]*v[1]+a[2]*v[2]);
}
export function readFlights(data,now){
 const stamp=data?.now,ms=stamp<1e12?stamp*1000:stamp;
 const rows=data?.ac??data?.aircraft;
 if(!Number.isFinite(stamp)||!Array.isArray(rows))throw Error('format');
 if(ms>now+10000||now-ms>maxAge)throw Error('stale');
 const flights=new Map();
 for(const a of rows){
  if(!a||!valid(a.lat,-90,90)||!valid(a.lon,-180,180)||!valid(a.seen_pos,0,maxAge/1000))continue;
  const observed=Math.min(ms,now)-1000*a.seen_pos;
  if(now-observed>maxAge||a.alt_baro==='ground'||a.on_ground===true)continue;
  if((a.dbFlags&13)||a.mil===true||a.mil===1||/^[BCD]|^A[67]/.test(a.category))continue;
  const callsign=String(a.flight??'').trim().toUpperCase();
  if(!/^[A-Z]{3}\d[A-Z0-9]{0,4}$/.test(callsign)||!/^[0-9a-f]{6}$/i.test(a.hex))continue;
  const feet=Number.isFinite(a.alt_geom)?a.alt_geom:a.alt_baro;
  if(!valid(feet,1,65000))continue;
  const height=feet*.3048,origin=frame(a.lat,a.lon,height);
  const speed=valid(a.gs,0,800)?a.gs*1.852:null;
  const track=valid(a.track,0,360)?a.track*rad:null;
  const rate=Number.isFinite(a.geom_rate)?a.geom_rate:a.baro_rate;
  const up=valid(rate,-9000,9000)?rate*.3048/60:0;
  const velocity=speed!==null&&track!==null?origin.east.map((x,i)=>
   speed/3.6*(x*Math.sin(track)+origin.north[i]*Math.cos(track))+up*origin.up[i]):null;
  const id='flight-'+a.hex.toLowerCase();
  if(flights.get(id)?.observed>=observed)continue;
  const airline=airlines[callsign.slice(0,3)]||'';
  const model=/^[A-Z0-9]{2,5}$/.test(a.t??'')?a.t:'';
  flights.set(id,{id,callsign,airline,model,observed,lat:a.lat,lon:a.lon,height,speed,velocity,origin:origin.origin});
 }
 return [...flights.values()];
}

export function skyFlights(rows,place,now){
 const site=frame(place.lat,place.lon,valid(place.height,-500,9000)?place.height:0);
 const visible=[];
 for(const row of rows){
  const seconds=(now-row.observed)/1000;
  if(seconds<0||seconds>maxAge/1000||(!row.velocity&&seconds>15))continue;
  const dt=Math.min(seconds,20);
  const delta=row.origin.map((x,i)=>x-site.origin[i]+(row.velocity?.[i]??0)*dt);
  const vector=localVector(site,delta),distance=Math.hypot(...vector);
  if(distance<1||distance>radiusKm*1000||vector[2]<=0)continue;
  const local=vector.map(n=>n/distance),{az,alt}=angles(local);
  const drift=row.velocity&&localVector(site,row.velocity);
  const next=drift&&vector.map((x,i)=>x+drift[i]);
  const ahead=next&&next.map(n=>n/Math.hypot(...next));
  visible.push({...row,aircraft:true,name:row.callsign,az:wrap(az),alt,local,ahead,range:distance/1000,age:Math.floor(seconds)});
 }
 return visible.sort((a,b)=>b.alt-a.alt||a.range-b.range);
}

function separation(a,b){
 const d=Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lon-b.lon)*rad/2)**2;
 return 12742*Math.asin(Math.sqrt(Math.min(1,d)));
}

// A callsign can be reassigned. Suppress routes far from the received position.
export function routeLabel(data,callsign,plane){
 if(data?.callsign!==callsign||data.plausible===false)return '';
 const codes=String(data._airport_codes_iata||data.airport_codes||'').split('-');
 const stops=data._airports;
 if(codes.length<2||!codes.every(c=>/^[A-Z]{3,4}$/.test(c)))return '';
 if(!Array.isArray(stops)||stops.length!==codes.length||
    ![...stops,plane].every(p=>valid(p?.lat,-90,90)&&valid(p?.lon,-180,180)))return '';
 const nearby=stops.slice(1).some((b,i)=>{
  const a=stops[i],direct=separation(a,b);
  return separation(a,plane)+separation(plane,b)<=direct+Math.max(150,direct*.05);
 });
 if(!nearby)return '';
 const label=c=>airports[c]?airports[c]+' ('+c+')':c;
 return codes.map(label).join(' → ');
}
