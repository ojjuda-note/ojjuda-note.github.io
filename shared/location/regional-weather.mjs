export const cities=[
 ["seoul","서울",37.57,126.98],
 ["incheon","인천",37.46,126.71],
 ["suwon","수원",37.26,127.03],
 ["paju","파주",37.76,126.78],
 ["yangpyeong","양평",37.49,127.49],
 ["chuncheon","춘천",37.88,127.73],
 ["wonju","원주",37.34,127.92],
 ["sokcho","속초",38.21,128.59],
 ["gangneung","강릉",37.75,128.9],
 ["pyeongchang","평창",37.37,128.39],
 ["yeongwol","영월",37.18,128.46],
 ["cheongju","청주",36.64,127.49],
 ["chungju","충주",36.99,127.93],
 ["sejong","세종",36.48,127.29],
 ["daejeon","대전",36.3504,127.3845],
 ["cheonan","천안",36.82,127.11],
 ["taean","태안",36.75,126.3],
 ["jeonju","전주",35.82,127.15],
 ["muju","무주",36.01,127.66],
 ["gwangju","광주광역시",35.16,126.85],
 ["mokpo","목포",34.81,126.39],
 ["yeosu","여수",34.76,127.66],
 ["andong","안동",36.57,128.73],
 ["yeongyang","영양",36.67,129.11],
 ["pohang","포항",36.02,129.34],
 ["ulleung","울릉",37.48,130.9],
 ["daegu","대구",35.87,128.6],
 ["ulsan","울산",35.54,129.31],
 ["busan","부산",35.18,129.08],
 ["changwon","창원",35.23,128.68],
 ["jinju","진주",35.18,128.11],
 ["jeju","제주",33.5,126.53],
 ["seogwipo","서귀포",33.25,126.56],
];

export const defaultCity=cities.find(city=>city[0]==='daejeon');
export function nearest(loc){
 if(!loc.live&&!loc.approx)return defaultCity;
 const distance=([,,lat,lon])=>Math.hypot(lat-loc.lat,(lon-loc.lon)*Math.cos(loc.lat*Math.PI/180));
 const near=cities.reduce((a,b)=>distance(a)<distance(b)?a:b);
 return distance(near)<(loc.approx?2.5:1)?near:null;
}

export function locationLabel(loc,point=nearest(loc)){
 if(loc.pending&&!loc.live&&!loc.approx)return '위치 확인 중';
 if(!point)return loc.live?'내 위치 · 가까운 예보 없음':'주변 지역 · 가까운 예보 없음';
 return point[1]+' 기준 · '+(loc.live?'GPS 사용':loc.approx?'위치 추정':'GPS 미사용');
}
const cache=new Map(),pending=new Map();
const maxAge=10*60*1000,publicKey='ojjuda:weather:daejeon:v1';
const usable=(row,now)=>row && Number.isFinite(row.temp) && ['맑음','흐림','비','눈','안개'].includes(row.label) &&
 Number.isFinite(row.at)&&row.at<=now&&now-row.at<maxAge;
export async function currentWeather(city=defaultCity,{force=false}={}){
 if(!cities.includes(city))throw Error('Unknown public weather region');
 const [id,,lat,lon]=city,now=Date.now();
 let cached=cache.get(id);
 if(id==='daejeon'&&!cached)try{cached=JSON.parse(localStorage.getItem(publicKey))}catch{}
 if(!force&&usable(cached,now)){cache.set(id,cached);return cached}
 if(pending.has(id))return pending.get(id);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
 const task=(async()=>{
  try{
   const u=new URL('https://api.open-meteo.com/v1/forecast');
   u.search=new URLSearchParams({latitude:String(lat),longitude:String(lon),current:'temperature_2m,weather_code,is_day',timezone:'Asia/Seoul'});
   const r=await fetch(u,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
   if(!r.ok)throw Error('Weather unavailable');
   const {current:c}=await r.json();
   if(!Number.isFinite(c?.temperature_2m)||!Number.isFinite(c?.weather_code))throw Error('Weather unavailable');
   const code=c.weather_code,kind=(code>=71&&code<=77)||code===85||code===86?'snow':(code>=51&&code<=67)||(code>=80&&code<=82)||code>=95?'rain':code===45||code===48?'fog':code>=2?'cloudy':'clear';
   const row={temp:Math.round(c.temperature_2m),kind,label:{snow:'눈',rain:'비',fog:'안개',cloudy:'흐림',clear:'맑음'}[kind],day:c.is_day===1,at:Date.now()};
   cache.set(id,row);
   // Only the fixed, public default city's readings are shared between pages.
   if(id==='daejeon')try{localStorage.setItem(publicKey,JSON.stringify(row))}catch{}
   return row;
  }finally{clearTimeout(timer);pending.delete(id)}
 })();
 pending.set(id,task);return task;
}
