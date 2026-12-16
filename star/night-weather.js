import {Equator,Horizon,Observer} from './vendor/astronomy-2.1.19.js';
import {el,sourceLink} from './reading-ui.js';

const cities=[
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
 ["daejeon","대전",36.35,127.38],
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
const endpoint='https://ziezbdjofcugznowiuda.supabase.co/functions/v1/star-weather';
const cache=new Map();
const hour=3600000;
const kst=t=>new Date(t+9*hour).toISOString();
const clock=t=>kst(t).slice(11,16);
const date=t=>kst(t).slice(5,10).replace('-','.');
let manual;

function nearest(loc){
 if(!loc.live)return cities[0];
 const distance=([,,lat,lon])=>Math.hypot(lat-loc.lat,(lon-loc.lon)*Math.cos(loc.lat*Math.PI/180));
 const near=cities.reduce((a,b)=>distance(a)<distance(b)?a:b);
 return distance(near)<1?near:null;
}

function condition(row,observer){
 const time=new Date(row.time);
 const sun=Equator('Sun',time,observer,true,true);
 const dark=Horizon(time,observer,sun.ra,sun.dec).altitude<=-12;
 if(!dark)return '낮·박명';
 if(row.rain>0)return '비·눈';
 if(row.cloud>70)return '흐림';
 if(row.cloud>30)return '구름';
 return '맑음';
}

function draw(root,city,{issued,hours}){
 const now=Date.now(),observer=new Observer(city[2],city[3],0);
 if(!Number.isFinite(issued)||issued<now-24*hour||issued>now+hour)throw Error('stale');
 const rows=hours.filter(r=>Date.parse(r.time)>now-hour && Date.parse(r.time)<=now+24*hour &&
  [r.temp,r.wind,r.rain,r.cloud,r.humidity].every(Number.isFinite))
  .map(r=>({...r,start:Date.parse(r.time),sky:condition(r,observer)}));
 const current=rows[0];
 if(!current||current.start>now+hour)throw Error('missing');
 const best=rows.filter(r=>r.start>=now&&r.sky==='맑음').sort((a,b)=>a.cloud-b.cloud)[0];
 const top=el('div',undefined,'night-overview');
 top.append(el('small',city[1]+' · '+clock(current.start)+' 예보'),
   el('strong',Math.round(current.temp)+'°C'),
   el('span','구름 '+Math.round(current.cloud)+'% · 습도 '+Math.round(current.humidity)+'%'),
   el('span','바람 '+current.wind+' m/s · 강수량 '+current.rain+' mm'));
 const summary=el('p',best?'별 보기 좋은 시간대 · '+(date(now)===date(best.start)?'오늘 ':'내일 ')+clock(best.start)
   +' 무렵, 구름 '+Math.round(best.cloud)+'%':'앞으로 하루 동안 맑은 밤 예보가 없어요.','night-hint');
 const table=el('table'),head=el('thead'),tr=el('tr'),body=el('tbody');
 for(const label of ['시각','기온','구름','강수량','바람','하늘'])tr.append(el('th',label));
 head.append(tr);table.append(head,body);
 let day='';
 for(const r of rows){
  if(day!==date(r.start)){
   day=date(r.start);
   const divider=el('tr'),th=el('th',day+' · 한국 시간','night-day');
   th.colSpan=6;divider.append(th);body.append(divider);
  }
  const line=el('tr',undefined,'night-hour');
  for(const value of [clock(r.start).slice(0,2)+'시',Math.round(r.temp)+'°',Math.round(r.cloud)+'%',
   r.rain+'',r.wind+'',r.sky])line.append(el('td',value));
  if(r.sky==='맑음')line.classList.add('clear-night');
  body.append(line);
 }
 root.replaceChildren(top,summary,
   el('p','태양 고도가 −12° 이하이고 구름이 30% 이하인 시간 중 강수량이 0인 때를 골라요. 달빛과 주변 조명도 확인해 주세요.','night-note'),
   el('h3','시간별 예보'),el('p','강수량은 한 시간 동안의 양(mm), 바람은 풍속(m/s)이에요.','night-note'),
   table,el('p',date(issued)+' '+clock(issued)+' 발표 · 한국 시간','night-note'));
}

export function showWeather(dialog,content,loc){
 const near=nearest(loc),city=manual||near||cities[0];
 const select=el('select'),label=el('label','예보 지역'),result=el('div'),source=el('p',undefined,'night-note');
 for(const [code,name] of cities)select.add(new Option(name,code));
 select.value=city[0];label.append(select);
 source.append(sourceLink('MET Norway','https://api.met.no/weatherapi/locationforecast/2.0/documentation'),
  ' · ',sourceLink('CC BY 4.0','https://creativecommons.org/licenses/by/4.0/'),
  ' · 일부 수치는 반올림했어요. 관측 조건은 오쭈다 기준이에요.');
 result.setAttribute('role','region');result.setAttribute('aria-label','예보');
 content.replaceChildren(label,el('p',(!near&&!manual?'가까운 지역이 없어 서울을 표시해요. ':'')+
  '국내 주요 지역의 예보예요. 지역을 바꿔도 별지도 위치는 그대로예요.','night-note'),result,source);
 let request;
 async function update(point){
  request?.abort();
  request=new AbortController();
  const {signal}=request;
  const timeout=setTimeout(()=>request.abort(),10000);
  result.replaceChildren(el('p','예보를 불러오고 있어요.'));
  try{
   let entry=cache.get(point[0]);
   if(!entry||Date.now()-entry.at>900000){
    const response=await fetch(endpoint+'?city='+point[0],{signal,headers:{apikey:'sb_publishable_iUpPUBr2HlJr9LhDRVtB0Q_toJUMazo'},credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('forecast unavailable');
    entry={data:await response.json(),at:Date.now()};
   }
   if(!signal.aborted&&dialog.open){
    draw(result,point,entry.data);
    cache.set(point[0],entry);
   }
  }catch{
   if(!dialog.open||request.signal!==signal)return;
   cache.delete(point[0]);
   const retry=el('button','다시 시도','night-retry');
   retry.onclick=()=>update(point);
   result.replaceChildren(el('p','지금은 예보를 가져올 수 없어요. 잠시 후 다시 시도해 주세요.'),retry);
  }finally{clearTimeout(timeout);}
 }
 select.onchange=()=>{
  manual=cities.find(c=>c[0]===select.value);
  update(manual);
 };
 dialog.addEventListener('close',()=>request?.abort(),{once:true});
 update(city);
}
