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
 if(!loc.live&&!loc.approx)return cities[0];
 const distance=([,,lat,lon])=>Math.hypot(lat-loc.lat,(lon-loc.lon)*Math.cos(loc.lat*Math.PI/180));
 const near=cities.reduce((a,b)=>distance(a)<distance(b)?a:b);
 return distance(near)<(loc.approx?2.5:1)?near:null;
}
function bestTime(hours,observer,now){
 return hours.filter(r=>{
  const start=Date.parse(r.time);
  return start>=now&&start<=now+24*hour&&[r.temp,r.wind,r.rain,r.cloud,r.humidity].every(Number.isFinite);
 }).map(r=>({...r,start:Date.parse(r.time),sky:conditions(r,observer)}))
  .filter(r=>r.sky.good).sort((a,b)=>a.cloud-b.cloud)[0];
}

function heroContent({label,current,stateNow,best,now}){
 const art=weatherArt(stateNow);
 const place=el('span',label,'sky-place'),time=el('span',clock(current.start)+' 예보','sky-time');
 const head=el('span',undefined,'sky-hero-head');head.append(place,time);
 const temp=el('strong',Math.round(current.temp)+'°'),state=el('span',stateNow.label,'sky-state');
 const main=el('span',undefined,'sky-hero-main');main.append(temp,state);
 const conditions=el('span',undefined,'sky-conditions');
 conditions.append(el('span','구름 '+Math.round(current.cloud)+'% · 습도 '+Math.round(current.humidity)+'%','sky-cond'),
  el('span','바람 '+current.wind+' m/s · 강수 '+current.rain+' mm','sky-cond'));
 if(current.cloud>30||current.rain>0) conditions.append(el('span','별지도는 시뮬레이션 · 실제 관측이 어려울 수 있어요.','sky-cond'));
 const metric=el('span',current.rain>0?'강수 '+current.rain+' mm':'구름 '+Math.round(current.cloud)+'%','sky-metric');
 const body=el('span',undefined,'sky-body');body.append(head,main,conditions,metric);
 const hint=el('span',best?'별 보기 좋은 시간대 · '+(date(now)===date(best.start)?'오늘 ':'내일 ')+clock(best.start).slice(0,2)+'시 · 구름 '+Math.round(best.cloud)+'%, 어두운 밤·비 없음'
  :'앞으로 하루 맑은 밤 예보가 없어요','sky-hint');
 const more=el('span',undefined,'sky-detail'),arrow=el('i','›');
 arrow.setAttribute('aria-hidden','true');more.append('자세히 ',arrow);
 const foot=el('span',undefined,'sky-foot');foot.append(hint,more);
 const content=document.createDocumentFragment();content.append(art,body,foot);
 return content;
}

// These are static drawing commands. No server text is interpreted as SVG.
const artwork={
 sun:'<circle cx="24" cy="24" r="12" fill="#ffce56"/><path stroke="#ffe795" stroke-width="3.5" stroke-linecap="round" d="M24 3v4m0 34v4M3 24h4m34 0h4M9 9l3 3m24 24 3 3M9 39l3-3m24-24 3-3"/><path fill="#ffeb93" d="M14 25a10 10 0 0 1 14-10q-10 0-14 10"/>',
 moon:'<path fill="#ffe598" d="M23 6A18 18 0 1 0 42 29 16 16 0 0 1 23 6"/><path fill="#ffca62" d="M9 20a18 18 0 0 0 33 9Q20 45 9 20"/><path fill="#e1f7ff" d="m34 4 2 6 6 2-6 2-2 6-2-6-6-2 6-2zm-8 14 1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/>',
 cloud:'<path fill="#ebf8ff" d="M12 37a9 9 0 0 1-1-18 13 13 0 0 1 25 1 8.6 8.6 0 0 1 0 17Z"/><path fill="#accde9" d="M4 31q4 3 11 1 5-10 15-5 5-7 12-4a8.5 8.5 0 0 1-6 14H12Q6 37 4 31"/>',
 rain:'<path stroke="#62d6ff" stroke-width="3.6" stroke-linecap="round" d="m15 34-3 6m13-6-4 10m13-10-3 6"/>',
 snow:'<g fill="#ddfaff"><circle cx="11" cy="38" r="2.6"/><circle cx="37" cy="38" r="2.6"/></g><path stroke="#b0efff" stroke-linecap="round" stroke-width="2.6" d="M24 33v12m-5-9 10 6m-10 0 10-6"/>',
 mixed:'<path stroke="#64d9ff" stroke-width="3.5" stroke-linecap="round" d="m15 34-3 8"/><path stroke="#e1f8ff" stroke-width="2.8" stroke-linecap="round" d="M30 33v12m-5-9 10 6m-10 0 10-6"/>',
 storm:'<path fill="#ffdc70" stroke="#172c49" d="M23 23h11l-8 10h6L17 47l4-11h-6Z"/>',
 fog:'<path stroke="#ceeaff" stroke-linecap="round" stroke-width="3.5" d="M4 34h30M14 41h29"/>'
};

function weatherArt({icon,night}){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 48 48');
 svg.setAttribute('aria-hidden','true');
 svg.classList.add('weather-art');
 svg.dataset.icon=icon;
 const sky=night?artwork.moon:artwork.sun;
 if(icon==='clear')svg.innerHTML=sky;
 else if(icon==='partial')svg.innerHTML='<g transform="translate(14 0) scale(.7)">'+sky+'</g><g transform="translate(0 10) scale(.85)">'+artwork.cloud+'</g>';
 else if(icon==='cloud')svg.innerHTML=artwork.cloud;
 else svg.innerHTML='<g transform="translate(1 -5) scale(.96)">'+artwork.cloud+'</g>'+artwork[icon];
 return svg;
}

function conditions(row,observer){
 const time=new Date(row.time);
 const sun=Equator('Sun',time,observer,true,true);
 const altitude=Horizon(time,observer,sun.ra,sun.dec).altitude;
 const code=typeof row.symbol==='string'?row.symbol:'';
 const [icon,label]=code.includes('thunder')?['storm','뇌우']:
   code.includes('sleet')?['mixed','진눈깨비']:
   code.includes('snow')?['snow','눈']:
   code.includes('rain')?['rain','비']:
   row.rain>0?['mixed','비·눈']:
   code.startsWith('fog')?['fog','안개']:
   row.cloud>70?['cloud','흐림']:row.cloud>30?['partial','구름 많음']:['clear','맑음'];
 return {icon,label,night:altitude<0,good:altitude<=-12&&icon==='clear'&&row.rain===0};
}

function draw(root,city,{issued,hours}){
 const now=Date.now(),observer=new Observer(city[2],city[3],0);
 if(!Number.isFinite(issued)||issued<now-24*hour||issued>now+hour)throw Error('stale');
 const rows=hours.filter(r=>Date.parse(r.time)>now-hour && Date.parse(r.time)<=now+24*hour &&
  [r.temp,r.wind,r.rain,r.cloud,r.humidity].every(Number.isFinite))
  .map(r=>({...r,start:Date.parse(r.time),sky:conditions(r,observer)}));
 const current=rows[0];
 if(!current||current.start>now+hour)throw Error('missing');
 const best=rows.filter(r=>r.start>=now&&r.sky.good).sort((a,b)=>a.cloud-b.cloud)[0];
 const top=el('div',undefined,'night-overview');
 top.append(weatherArt(current.sky),el('small',city[1]+' · '+clock(current.start)+' 예보'),
   el('strong',Math.round(current.temp)+'°C'),
   el('b',current.sky.label),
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
   r.rain+'',r.wind+''])line.append(el('td',value));
  const sky=el('td'),description=el('span',undefined,'hour-sky');
  description.append(weatherArt(r.sky),el('span',r.sky.label));
  sky.append(description);line.append(sky);
  if(r.sky.good)line.classList.add('clear-night');
  body.append(line);
 }
 root.replaceChildren(top,summary,
   el('p','태양 고도 −12° 이하, 구름 30% 이하, 비·눈·안개 없는 시간 중 구름이 가장 적은 때를 골라요. 별지도는 시뮬레이션이며 구름이나 달빛에 따라 실제 관측이 어려울 수 있어요.','night-note'),
   el('h3','시간별 예보'),el('p','강수량은 한 시간 동안의 양(mm), 바람은 풍속(m/s)이에요.','night-note'),
   table,el('p',date(issued)+' '+clock(issued)+' 발표 · 한국 시간','night-note'));
}

// The preview and the detail panel share a regional forecast, never a raw position.
const pending=new Map();
async function forecast(point){
 const code=point[0],entry=cache.get(code);
 if(entry&&Date.now()-entry.at<900000)return entry.data;
 if(pending.has(code))return pending.get(code);
 const controller=new AbortController(),{signal}=controller;
 const timeout=setTimeout(()=>controller.abort(),10000);
 const request=(async()=>{
    const response=await fetch(endpoint+'?city='+point[0],{signal,headers:{apikey:'sb_publishable_iUpPUBr2HlJr9LhDRVtB0Q_toJUMazo'},credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('forecast unavailable');
    const data=await response.json();
    if(!Array.isArray(data.hours)||!Number.isFinite(data.issued)||
       data.issued<Date.now()-24*hour||data.issued>Date.now()+hour)throw Error('stale');
    cache.set(code,{data,at:Date.now()});
    return data;
 })().finally(()=>{clearTimeout(timeout);pending.delete(code)});
 pending.set(code,request);
 return request;
}

export function mountForecast(button,loc,signal){
 let run=0,timer;
 const top=document.getElementById('weatherOpen');
 const wide=matchMedia('(min-width:600px)');
 async function refresh(){
  const id=++run;
  clearTimeout(timer);
  const point=nearest(loc);
  top.removeAttribute('data-brief');
  if(signal.aborted||document.hidden||(button.hidden&&!wide.matches)){
   button.replaceChildren();
   delete button.dataset.state;
   return;
  }
  if(loc.pending && !loc.live && !loc.approx){button.dataset.state='loading';button.textContent='위치 확인 중 · 날씨 확인 대기';return;}
  const label=!loc.live&&!loc.approx?'서울 기준':point?point[1]+' 인근':'';
  if(!point){
   button.dataset.state='error';
   button.textContent='가까운 예보 지점이 없어요 · 지역 선택 ›';
   return;
  }
  button.dataset.state='loading';
  button.textContent=label+' · 날씨 확인 중…';
  try{
   const {hours}=await forecast(point);
   if(id!==run||signal.aborted)return;
   const now=Date.now();
   const current=hours.find(r=>Date.parse(r.time)>now-hour&&Date.parse(r.time)<=now&&
     [r.temp,r.wind,r.cloud,r.rain].every(Number.isFinite));
   if(!current){cache.delete(point[0]);throw Error('stale')}
   const observer=new Observer(point[2],point[3],0);
   const stateNow=conditions(current,observer);
   const shown={...current,start:Date.parse(current.time)};
   const best=bestTime(hours,observer,now);
   if(button.hidden)top.dataset.brief=label+' '+Math.round(current.temp)+'° '+stateNow.label;
   button.replaceChildren(heroContent({label,current:shown,stateNow,best,now}));
   button.dataset.state='ready';
  }catch{
   if(id!==run||signal.aborted)return;
   button.dataset.state='error';
   button.textContent=label+' · 날씨 다시 보기 ›';
  }
  timer=setTimeout(refresh,Math.min(900000,hour-Date.now()%hour+500));
 }
 const observer=new MutationObserver(refresh);
 observer.observe(button,{attributes:true,attributeFilter:['hidden']});
 wide.addEventListener('change',refresh,{signal});
 document.addEventListener('visibilitychange',refresh,{signal});
 signal.addEventListener('abort',()=>{++run;clearTimeout(timer);observer.disconnect();top.removeAttribute('data-brief');button.replaceChildren()},{once:true});
 refresh();
 return refresh;
}

export function showWeather(dialog,content,loc,followMap=false){
 if(followMap)manual=undefined;
 const note=el('p',undefined,'night-note'),follow=el('button',undefined,'night-follow');
 follow.type='button';
 note.setAttribute('role','status');
 const select=el('select'),label=el('label','예보 지역'),result=el('div'),source=el('p',undefined,'night-note');
 for(const [code,name] of cities)select.add(new Option(name,code));
 label.append(select);
 source.append(sourceLink('MET Norway','https://api.met.no/weatherapi/locationforecast/2.0/documentation'),
  ' · ',sourceLink('CC BY 4.0','https://creativecommons.org/licenses/by/4.0/'),
  ' · 일부 수치는 반올림했어요. 관측 조건은 오쭈다 기준이에요.');
 result.setAttribute('role','region');result.setAttribute('aria-label','예보');
 content.replaceChildren(label,note,follow,result,source);
 let request,displayed;
 function sync(){
  if(!dialog.open)return;
  if(loc.pending&&!manual&&!loc.live&&!loc.approx){result.replaceChildren(el('p','위치를 확인하고 있어요.'));return;}
  const near=nearest(loc),city=manual||near||cities[0];
  select.value=city[0];
  follow.hidden=!manual;
  note.hidden=!!manual;
  if(manual)follow.textContent=near?'별지도 지역으로 돌아가기 · '+near[1]:'기본 예보로 돌아가기 · 서울';
  else note.textContent=!near?'가까운 예보 지점이 없어 서울을 표시해요.':
   loc.live?'내 위치에서 가장 가까운 예보 지점이에요.':
   loc.approx?'대략적인 위치를 기준으로 한 예보예요.':'위치를 사용하면 가까운 지역의 예보가 보여요.';
  if(displayed===city)return;
  displayed=city;
  update(city);
 }
 async function update(point){
  request?.abort();
  request=new AbortController();
  const {signal}=request;
  result.replaceChildren(el('p','예보를 불러오고 있어요.'));
  try{
   const data=await forecast(point);
   if(!signal.aborted&&dialog.open)draw(result,point,data);
  }catch{
   if(signal.aborted||!dialog.open||request.signal!==signal)return;
   cache.delete(point[0]);
   const retry=el('button','다시 시도','night-retry');
   retry.onclick=()=>update(point);
   result.replaceChildren(el('p','지금은 예보를 가져올 수 없어요. 잠시 후 다시 시도해 주세요.'),retry);
  }
 }
 select.onchange=()=>{
  manual=cities.find(c=>c[0]===select.value);
  sync();
 };
 follow.onclick=()=>{
  manual=undefined;
  sync();
  select.focus({preventScroll:true});
 };
 dialog.addEventListener('skyplacechange',sync);
 dialog.addEventListener('close',()=>{
  dialog.removeEventListener('skyplacechange',sync);
  request?.abort();
 },{once:true});
 sync();
}
