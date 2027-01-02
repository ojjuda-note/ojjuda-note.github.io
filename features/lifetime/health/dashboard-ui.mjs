import {sleepPattern} from './fitness-stats.mjs?v=20261231-day1';
import {currentWeather,defaultCity,nearest} from '../../../shared/location/regional-weather.mjs?v=20261224-evening1';
import {healthTools} from './tools.mjs?v=20261231-day1';
import {deviceSnapshot,withSleep} from './device.mjs?v=20261225-nowatch1';
import {briefing,report,travel} from './daily-report.mjs?v=20261231-day1';
import {loadState,saveState,addCalendar,removeCalendar,eventsOn,daysWithExternal,stateSummary,decodeCalendar,parseIcs,timeLabel} from './external.mjs?v=20261217-cal1';
import {configured as googleReady,connected as googleConnected,accessToken as googleToken,fetchEvents as googleEvents,disconnect as googleDisconnect,errorMessage as googleError} from './google-calendar.mjs?v=20261217-cal1';
import {mount,showExtras} from './dashboard.mjs?v=20261216-homecard1';
import {motionSession} from './steps.mjs?v=20261217-walk1';
import {advice} from './assistant.mjs?v=20261231-day1';
import {routeKey,acceptPosition,readRoute,putRoute,eraseRoutes,sampleRoute,routePreview,dateInKorea,timeInKorea,summarize,lengthLabel,duration,parseGPX} from './route.mjs';
import {setDeviceDays,insights,M as activities,E as plans,tracked,pad,dayname,weekday,shift,today,keyOf,dayLabel,shortDate,dateOf,dayDiff,fmt,id,initial,demo,rows,amount,numbers,avg,items,saveEntry,mark,cycleDate,tips} from './data.mjs?v=20261216-active1';
import {ic} from './icon.mjs';
import {activityProfile} from './activity-profile.mjs?v=20261217-walk1';
import {dailyTipIndex,dailyTipHeadline} from './time-tip.mjs?v=20261229-evening1';
export function start(journal=null){
const M={...activities,...journal?.records},E={...plans,...journal?.events};
const $=s=>document.querySelector(s), main=$('#app'), header=$('#header'), nav=$('#nav'), modal=$('#sheet'), toast=$('#toast');
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nowTime=()=>new Date(Date.now()+32400000).toISOString().slice(11,16);
const tabs=[['home','오늘'],['activity','활동'],['record','기록'],['calendar','달력'],['book','건강정보']];
const legacyKey='ojjuda:lifetime:health:v2:';
const storeKey=journal?legacyKey:'ojjuda:lifetime:fitness:v1:';
function profile(){
 const saved=read('my',null);
 if(journal)return saved??initial();
 // Import only supported daily records on the first launch after separation.
 // Never write into the web journal. An empty saved profile is authoritative.
 let legacy;
 if(!saved)try{legacy=JSON.parse(localStorage.getItem(legacyKey+'my'))}catch{}
 const next=activityProfile(saved??legacy);
 if(Array.isArray(saved?.hiddenSleep))next.hiddenSleep=saved.hiddenSleep.filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).slice(-90);
 if(!saved&&legacy)write('my',next);
 return next;
}

function read(k,alt){try{return JSON.parse(localStorage.getItem(storeKey+k))??alt}catch{return alt}}
function write(k,v){try{localStorage.setItem(storeKey+k,JSON.stringify(v));return true}catch{return false}}
let current=today(),day=current,active=0,range=7,measure='steps',onlySaved=false;
let waterUndo=null;
let personal=profile(),example=false,x=personal,dark=read('dark',false),failed=false;
let calendars=loadState(),phoneCal=read('calendarPhone',true),pendingCalendars=null;
if(!x||!Array.isArray(x.entries)||!Array.isArray(x.events)||!x.goals)throw new Error('Invalid lifetime profile');
const instrument=window.lifetimePanel;
const lifeCardDial=(sec=0)=>`<span class="lifeDial" data-life="dial" aria-hidden="true" style="--h:${(sec/120)%360}deg;--m:${(sec/10)%360}deg;--s:${(sec*6)%360}deg"><i class="lifeHand lifeHour"></i><i class="lifeHand lifeMinute"></i><i class="lifeHand lifeSecond"></i><i class="lifePin"></i></span>`;
let skyState={day:true,weather:'clear',label:'날씨 확인 중'};
const skyHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',hour12:false});
function updateSkyByClock(){
 const h=+skyHour.format(new Date())%24;
 skyState.day=h>=6&&h<18;
}
updateSkyByClock();
(function loadSkyWeather(){
 const apply=city=>currentWeather(city).then(c=>{
   skyState={day:skyState.day,weather:c.kind==='fog'?'cloudy':c.kind,label:city[1]+' 기준 '+c.temp+'°C · '+c.label};
   updateSkyByClock();
   if(active===0)updateLifeCard(instrument?.card);
 }).catch(()=>{skyState={...skyState,label:'날씨 확인 불가'};if(active===0)updateLifeCard(instrument?.card);});
 if(navigator.geolocation){
  navigator.geolocation.getCurrentPosition(p=>apply(nearest({lat:p.coords.latitude,lon:p.coords.longitude,live:true})||defaultCity),()=>apply(defaultCity),{timeout:3500,maximumAge:600000});
 }else apply(defaultCity);
})();
const koreaClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
function realClockInfo(){
 const now=new Date();
 const p=koreaClock.formatToParts(now);
 const g=t=>+p.find(i=>i.type===t).value;
 const h24=g('hour')%24,m=g('minute'),s=g('second');
 const h12=h24%12||12;
 const meridiem=h24<12?'오전':'오후';
 const daypart=h24<6?'새벽':h24<12?'오전':h24<14?'점심':h24<18?'오후':h24<21?'저녁':'밤';
 const pad2=n=>String(n).padStart(2,'0');
 return {meridiem,daypart,time:`${meridiem} ${pad2(h12)}:${pad2(m)}:${pad2(s)}`,sec:(h24%12)*3600+m*60+s+now.getMilliseconds()/1000};
}
function lifeCard(info=instrument?.card){
 const real=realClockInfo();
 const weatherIcon=skyState.weather==='snow'?'❄️':skyState.weather==='rain'?'🌧️':skyState.weather==='cloudy'?'☁️':skyState.day?'☀️':'🌙';
 const skyAttr=`data-sky="${skyState.day?'day':'night'}" data-weather="${skyState.weather}"`;
 if(!info||info.state!=='ready'){
  const off=info?.state==='unavailable',checking=!info||info.state==='checking';
  return `<button type="button" class="night lifeCard" data-do="clock" data-state="${checking?'checking':off?'unavailable':'empty'}" ${skyAttr}><span class="lifeHorizon" aria-hidden="true"></span><span class="lifeCopy"><span class="eyebrow">현재 시각<span class="lifePhase" data-life="realPhase">${real.daypart} · ${weatherIcon} ${skyState.label}</span></span><strong class="lifevalue num" data-life="realTime">${real.time}</strong><span class="lifehint"><span>${checking?'계정 생일 확인 중…':off?'수명시계를 확인해 보세요':'생일 입력하고 내 수명시계 보기'}</span><span>${checking?'생일을 확인한 뒤 표시할게요.':off?'생일과 생활 정보를 다시 확인해 주세요':'탭하면 수명시계 설정으로 이동해요'}</span></span></span>${lifeCardDial(real.sec)}</button>`;
 }
 return `<button type="button" class="night lifeCard" data-do="clock" data-state="ready" data-phase="${safe(info.phase)}" ${skyAttr}><span class="lifeHorizon" aria-hidden="true"></span><span class="lifeCopy"><span class="eyebrow">현재 시각<span class="lifePhase" data-life="realPhase">${real.daypart} · ${weatherIcon} ${skyState.label}</span></span><strong class="lifevalue num" data-life="realTime">${real.time}</strong><span class="lifehint"><span class="lifeLabel">내 생의 24시간 · <b class="num" data-life="lifeSub">${safe(info.daypart)} ${safe(info.time)}</b></span><span class="lifeRemain"><span data-life="label">${safe(info.label)}</span> · <b class="num" data-life="date">${safe(info.remainingDays)}</b> <time class="num" data-life="clock">${safe(info.remainingClock)}</time></span></span></span>${lifeCardDial(real.sec)}</button>`;
}
function updateLifeCard(info=instrument?.card){
 const card=$('#app .lifeCard');
 if(!card)return;
 updateSkyByClock();
 const real=realClockInfo();
 const weatherIcon=skyState.weather==='snow'?'❄️':skyState.weather==='rain'?'🌧️':skyState.weather==='cloudy'?'☁️':skyState.day?'☀️':'🌙';
 const sky=skyState.day?'day':'night';
 if(card.dataset.sky!==sky)card.dataset.sky=sky;
 if(card.dataset.weather!==skyState.weather)card.dataset.weather=skyState.weather;
 const set=(key,value)=>{const el=card.querySelector('[data-life="'+key+'"]');if(el&&el.textContent!==value)el.textContent=value};
 if(info&&card.dataset.state!==info.state){card.outerHTML=lifeCard(info);updateLifeCard(info);return}
 set('realPhase',real.daypart+' · '+weatherIcon+' '+skyState.label);
 set('realTime',real.time);
 const dial=card.querySelector('.lifeDial');
 if(dial){
  dial.style.setProperty('--h',((real.sec/120)%360).toFixed(4)+'deg');
  dial.style.setProperty('--m',((real.sec/10)%360).toFixed(4)+'deg');
  dial.style.setProperty('--s',((real.sec*6)%360).toFixed(4)+'deg');
 }
 if(!info||info.state!=='ready')return;
 if(card.dataset.phase!==(info.phase||''))card.dataset.phase=info.phase||'';
 set('lifeSub',info.daypart+' '+info.time);
 set('label',info.label);set('date',info.remainingDays);set('clock',info.remainingClock);
}
const motion=motionSession((count,d)=>{
 const old=rows(x,'steps',d).at(-1);
 const n=Math.min(M.steps.max,(old?.v||0)+count);
 saveEntry(x,{id:old?.id||id(),k:'steps',tm:nowTime(),v:n,d,note:old?.note||'',source:'motion'});
 persist();
 if(failed){motion.stop();flash('저장 공간을 확인해 주세요. 걸음 측정을 멈췄어요.')}
 if(appReady){render();refreshStepSheet();}
},msg=>{flash(msg);if(appReady)render()});
let timer,anchor;
function flash(msg){clearTimeout(timer);toast.textContent=msg;toast.classList.add('show');timer=setTimeout(()=>toast.classList.remove('show'),2600)}
function persist(){const {birth,birthTime,lifeSettings,projection,target,...journal}=personal;journal.entries=journal.entries.filter(i=>!i.estimate);failed=!write('my',journal)}
function action(a,body,cl='',attr=''){return `<button type="button" data-do="${a}" class="${cl}" ${attr}>${body}</button>`}
function ib(a,k,label,cl=''){return action(a,ic(k),'ib '+cl,'aria-label="'+safe(label)+'" title="'+safe(label)+'"')}
function lineIcon(o){return `<span class="bubble" style="--color:${o.color}">${ic(o.icon,21)}</span>`}
function blank(msg,cta='',label=''){return `<div class="blank"><p>${msg}</p>${cta?action(cta,ic('plus',17)+label,'soft'):''}</div>`}
function show(title,html,cl=''){
 if(!modal.open)anchor=document.activeElement;
 modal.className=cl;
 delete modal.dataset.liveView;
 modal.innerHTML=`<div class="sheetTop"><h2 id="sheetTitle">${title}</h2>${ib('close','close','닫기')}</div><div class="inside">${html}</div>`;
 if(!modal.open)modal.showModal();modal.scrollTop=0;document.documentElement.classList.add('locked');
}
modal.addEventListener('close',()=>{document.documentElement.classList.remove('locked');if(anchor?.isConnected)anchor.focus({preventScroll:true})});
modal.addEventListener('click',e=>{const r=modal.getBoundingClientRect();if(e.target===modal&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))modal.close()});
function done(msg){if(modal.open)modal.close();persist();render();flash(failed?'브라우저에 저장할 수 없어요. 이 탭을 닫으면 기록이 사라져요.':msg)}
function move(i){active=i;if(active!==3&&day>current)day=current;if(modal.open)modal.close();render();window.scrollTo(0,0);main.focus({preventScroll:true})}
function val(k,v,s=false){
 if(v==null)return '—';
 if(k==='sleep')return (v>=60?`${Math.floor(v/60)}<small>시간</small> `:'')+((v%60||v===0)?`${v%60}<small>분</small>`:'');
 if(k==='water'&&s&&v>=1000)return `${Number((v/1000).toFixed(3))}<small>L</small>`;
 if(M[k].items)return safe(v);
 return `${k==='bp'?safe(v):fmt(v)}<small>${M[k].unit}</small>`;
}
function top(){
 const theme=dark?'dark':'light';
 if(document.documentElement.dataset.theme!==theme)document.documentElement.dataset.theme=theme;
 const due=items(x,current).some(i=>!i.done.includes(current))||externalAt(current).length>0;
 if(!header.firstElementChild)header.innerHTML=`<div class="topwrap">${action('nav0','<img src="/features/lifetime/health/mark.svg" alt="" width="34" height="34">'+(journal?'웹 건강 일지':'오쭈다 건강노트'),'brand')}
 <div class="controls">${ib('coach','smile','건강비서')}${ib('agenda','bell','다가오는 일정',due?'has':'')}${ib('settings','sliders','설정')}</div></div>`;
 else header.querySelector('[data-do="agenda"]')?.classList.toggle('has',due);
 if(nav.children.length===tabs.length){
  for(let i=0;i<tabs.length;i++){
   const button=nav.children[i];
   if(button.classList.contains('on')===(i===active))continue;
   button.classList.toggle('on',i===active);
   if(i===active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  return;
 }
 nav.innerHTML=tabs.map(([k,t],i)=>action('nav'+i,ic(k,22)+`<span>${t}</span>`,(i===active?'on':''),i===active?'aria-current="page"':'')).join('');
}
const atDay=()=>action('pickday',`<b>${day.slice(0,4)!==current.slice(0,4)?day.slice(0,4)+'년 ':''}${dayLabel(day)}</b> <span>${weekday(day)}요일</span>${ic('calendar',20)}`,'pickday'+(day.slice(0,4)!==current.slice(0,4)?' long':''));
const backNow=()=>day!==current?action('today','오늘','soft tiny'):'';
function title(text,button='add',name='기록하기'){return `<div class="pagetitle"><h1>${text}</h1>${button?action(button,ic(button==='route'?'map':'plus',19)+name,'solid'):''}</div>`}
function dateRow(){return `<div class="inlineDate">${atDay()}${backNow()}</div>`}
function mini(k){
 const v=amount(x,k,day),o=M[k],series=numbers(x,k,day,14),max=Math.max(...series.map(t=>t.v||0),1);
 let chart='';
 if(k==='water'){
 const pct=v===null?0:Math.min(100,100*v/x.goals[k]);
 chart=`<div class="cups" aria-hidden="true">${Array.from({length:10},(_,i)=>`<i><b style="height:${Math.max(0,Math.min(100,(pct-i*10)*10))}%"></b></i>`).join('')}</div>`;
 }else if(k==='sleep'){
 chart=`<div class="minibar" aria-hidden="true">${series.map((t,i)=>`<i class="${i===13?'latest':''}" style="height:${t.v?Math.round(t.v/max*100):8}%"></i>`).join('')}</div>`;
 }else{
 let points=series.map((t,i)=>t.v==null?null:[i*10,33-(t.v/max)*30]);
 let path=points.map((p,i)=>{if(!p)return '';const b=points[i-1];return b?'C'+(p[0]-5)+' '+b[1]+' '+(p[0]-5)+' '+p[1]+' '+p.join(' '):'M'+p.join(' ')}).join('');
 chart=`<svg class="spark" aria-hidden="true" viewBox="-3 0 136 37" preserveAspectRatio="none">${series.every(z=>z.v!=null)?`<path d="${path}L130 37H0Z" fill="currentColor" opacity=".10"/>`:''}<path d="${path}" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${points.filter(Boolean).map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="1.4" fill="currentColor"/>`).join('')}</svg>`;
 }
 return action('metric:'+k,`<span class="metricLabel">${ic(o.icon,20)}${o.name}${k==="sleep"&&rows(x,k,day)[0]?.estimate?" · 추정":""}</span><strong class="num${(k==='sleep'&&v>=600||k==='water'&&v>=1000&&v%100)?' little':''}">${v==null?(k==='sleep'&&phone.enabled&&!phone.connected?(phone.unavailable?'연결 지연':'확인 중'):'기록하기'):val(k,v,true)}</strong>${v==null?'<div class="emptyline"></div>':chart}`,'panel mini'+(v==null?' vacant':''),'style="--color:'+o.color+'"');
}
function stepSource(d){
 if(phone.steps[d])return phone.unavailable?'마지막 수신':'자동 기록';
 if(rows(x,'steps',d).at(-1)?.source==='motion')return '동작 추정';
 return amount(x,'steps',d)!=null?'직접 입력':'';
}
function dailyMetrics(){
 const v=amount(x,'steps',day),g=x.goals.steps,pct=v==null?null:goalPercent(v,g);
 const stepHint=v==null?(phone.enabled&&day===current?(phone.unavailable?'연결 지연':phone.connected?'기록 없음':'확인 중'):'기록 없음'):pct+'%';
 const remaining=v==null?'':v>=g?'목표 달성':fmt(g-v)+'걸음 남음';
 return `<section class="overview" aria-label="오늘의 핵심 기록">
 ${action('metric:steps',`<img src="/features/lifetime/health/run.svg" class="runner" alt=""><span class="stats"><span class="heroCaption">${ic('steps',21)}${day===current?'오늘의 걸음':'걸음 수'}</span><span class="heroV num${v>=100000?' denser':v>=10000?' dense':''}">${v==null?'—':fmt(v)}<small>걸음</small></span><span class="goal"><span>목표 ${fmt(g)}</span><b class="num">${stepHint}</b></span><span class="track"><i style="width:${Math.min(pct,100)}%"></i></span>${remaining?'<span class="stepHint">'+(phone.unavailable&&phone.steps[day]?'마지막 수신 · ':'')+remaining+'</span>':''}</span>`,'hero')}
 ${['water','sleep'].some(k=>amount(x,k,day)!=null)?'<div class="metrics core-metrics">'+['water','sleep'].filter(k=>amount(x,k,day)!=null).map(mini).join('')+'</div>':''}
 ${['water','sleep'].some(k=>amount(x,k,day)==null)?'<div class="core-record-actions">'+['water','sleep'].filter(k=>amount(x,k,day)==null).map((k,i)=>action('log:'+k,ic(M[k].icon,20)+(k==='water'?(day===current?'오늘 물 한 잔 기록하기':'마신 물 기록하기'):'수면 기록하기'),i===0?'solid core-record-primary':'secondary')).join('')+'</div>':''}</section>`;
}
function eventRow(i,dt,withDate=false){
 const yes=i.done.includes(dt),e=E[i.k],extra=care?.scheduleText(i)||'';

 return `<div class="eventrow ${yes?'checked':''}">${action('event:'+i.id+':'+dt,`${lineIcon(e)}<span><b>${safe(i.title)}</b><small>${withDate?shortDate(dt)+' · ':''}${i.tm}${i.repeat?' · 매일':''}${extra}</small></span>`,'eventName')}${dt<=current?action('mark:'+i.id+':'+dt,`<span>${ic('check',17)}</span>`,'tick','aria-label="'+safe(i.title)+(yes?' 완료 취소':' 완료')+'" aria-pressed="'+yes+'"'):''}</div>`;
}
function tasks(dt,home=true){
 const list=items(x,dt),ext=externalAt(dt),n=list.filter(i=>i.done.includes(dt)).length,period=cycleDate(x)===dt;
 return `<section class="panel tasks"><div class="panelTitle"><h2>${home&&dt===current?'오늘 할 일':dayLabel(dt)+' 일정'} ${list.length?`<small class="count num">${n}/${list.length}</small>`:''}</h2>${ib('eventadd','plus','일정 추가','circleBtn')}</div>
 <div class="events">${list.map(i=>eventRow(i,dt)).join('')}${ext.map(e=>externalRow(e,dt)).join('')}${period?'<p class="note">생리 예상일 · '+tools.cycleBasis()+'</p>':''}${!list.length&&!ext.length?blank('등록한 일정이 없어요.','eventadd','일정 추가'):''}</div>${care?.medicationLink()||''}</section>`;
}
function waterProgress(values,goal){
 let days=0,run=0,longest=0;
 for(const {v} of values){
  if(v==null||v<goal){run=0;continue}
  days++;
  longest=Math.max(longest,++run);
 }
 return `<div class="waterProgress"><span>현재 목표 ${val('water',goal)}</span>
 <b>${values.length}일 중 ${days}일 달성${longest>1?' · 최장 '+longest+'일 연속':''}</b></div>`;
}
function barGraph(k,len=7,home=false){
 const values=numbers(x,k,day,len),mean=avg(values),prev=avg(numbers(x,k,shift(day,-len),len)),goal=x.goals[k],max=Math.max(...values.map(i=>i.v||0),goal,1);
 const water=k==='water'&&mean!==null;
 const basis=water?values.filter(i=>i.v!=null).length+'일 기록 기준':'기록한 날의 평균';
 const desc=mean==null?'':prev==null||values.some(i=>i.v==null)||numbers(x,k,shift(day,-len),len).some(i=>i.v==null)?basis:prev===mean?'이전 '+len+'일과 같아요':`이전 ${len}일보다 ${val(k,Math.abs(mean-prev))} ${prev>mean?'적어요':'많아요'}`;
 return `<section class="panel bars" style="--color:${M[k].color}"><div class="panelTitle"><h2>${home?'최근 7일 걸음 수':M[k].name+' 변화'}</h2>${home?action('stats:steps','자세히','textbtn'):`<div class="switch">${[7,30].map(n=>action('range:'+n,n+'일',range===n?'chosen':'')).join('')}</div>`}</div>
 <div class="barInfo"><span class="num">${mean==null?'—':val(k,mean,true)} <small>평균</small></span><span>${desc}</span></div>
 ${water?waterProgress(values,goal):''}
 ${mean===null?blank('이 기간에 입력한 기록이 없어요.','log:'+k,'기록하기'):`<div class="graph ${len>7?'monthbars':''}" ${water?`style="--water-level:${goal/max}"`:''} aria-label="날짜별 기록">${values.map((v,i)=>action('bar:'+k+':'+v.d,`<span><i style="height:${v.v?Math.max(3,100*v.v/max):1}%"></i></span><small>${len===7?(v.d===current?'오늘':weekday(v.d)):(i==0||i%7==0)? +v.d.slice(-2):''}</small>`,(v.d===day?'selected':'')+(v.v==null?' missing':''),'aria-label="'+dayLabel(v.d)+' '+(v.v==null?'기록 없음':val(k,v.v).replaceAll(/<[^>]+>/g,'')+(water&&v.v>=goal?' 목표 달성':''))+'"')).join('')}</div>`}
 ${home?action('week',ic('doc',18)+'일주일 건강 요약','reportLink'):''}</section>`;
}
function tipCard(i,hour){const t=tips[i];return action('article:'+i,`<span class="eyebrow">${ic('book',18)} 오늘의 건강 정보</span><b>${dailyTipHeadline(i,hour,t[2])}</b><span class="source">${t[4]}</span><span class="tipIcon">${ic(t[0],65)}</span>`,'panel tipCard','style="--color:'+t[6]+'"')}

let watch=null,session=0,splitRoute=true,gpsText='',mapObject=null,mapSerial=0,roadLayer=false,routeDate='',pendingTracks=null;
let appReady=false;
const phone=deviceSnapshot(window.lifetimeDevice,()=>{
 if(!appReady)return;
 render();
 refreshStepSheet();
 if(modal.open&&modal.dataset.liveView==='settings'){
  const s=modal.querySelector('[data-auto-status]');
  if(s)s.textContent=stepStatus();
  const g=modal.querySelector('[data-gps-state]');
  if(modal.dataset.stale!==String(phone.unavailable)||(g&&g.dataset.gpsState!==String(phone.gps))||modal.querySelector('[data-sleep-state]')?.dataset.sleepState!==phone.sleepState)refreshOpenSettings();
 }
 if(modal.open&&routeDate&&modal.querySelector('.routeBody')){
  if(replayTimer)return;
  const all=routeList(routeDate);
  if(mapObject&&all.length){mapObject.update(all);$('#trackReadings').innerHTML=routeStats(all)}
  else routeView(routeDate);
 }
},()=>routeDate||day,()=>phoneCal);
const phoneEvents=()=>phoneCal&&phone.calendar?.granted?phone.calendar.events:null;
const externalAt=dt=>eventsOn(calendars,dt,phoneEvents());
function externalRow(e,dt,withDate=false){
 const source=e.calendar&&e.calendar!==e.label?e.label+' · '+e.calendar:e.label;
 return `<div class="eventrow ext">${action('calendars',`<span class="bubble ext">${ic('calendar',21)}</span><span><b>${safe(e.title)}</b><small>${withDate?shortDate(dt)+' · ':''}${timeLabel(e)}</small></span>`,'eventName')}<span class="extTag" aria-label="${safe(source)}에서 불러온 일정">${safe(source)}</span></div>`;
}
function deviceButton(label,cl='soft wide',act=''){
 return '<a href="intent://lifetime/tracking'+(act?'?do='+act:'')+'#Intent;scheme=ojjuda;package=kr.ojjuda.lifetime;end" class="deviceLink '+cl+'">'+safe(label)+'</a>';
}
function phoneBar(){
 if(!phone.enabled)return '';
 const status=[stepStatus(),phone.gps?'경로 기록 중':'GPS 경로 기록'].join('  ·  ');
 return deviceButton(status+'  〉','activitySwitch');
}
const localTrack=dt=>phone.date===dt&&phone.points.length>0;
const routeList=dt=>example?sampleRoute(dt,current):localTrack(dt)?phone.points:readRoute(dt);
const routeActive=()=>watch!==null;
const hasRoute=d=>{try{return localTrack(d)|| (example?dayDiff(current,d)>=0&&dayDiff(current,d)<7:!!localStorage.getItem(routeKey+d))}catch{return false}};
function routeStats(pts){
 const {first,last,ms,m,sections}=summarize(pts);
 const times=travel(pts);
 const parts=[['walk','걷기','#2365e6'],['run','달리기','#008269'],['fast','빠른 이동','#ad4a00'],['still','정지','#687386']].filter(([k])=>times[k]).map(([k,label,color])=>'<span><i style="color:'+color+'">●</i> '+label+' '+duration(times[k])+'</span>');
 return `${parts.length?`<p class="note">속도 기준 추정 · ${parts.join(" · ")}</p>`: ""}<div class="routeStats">
 <div><small>이동 거리</small><strong class="num">${lengthLabel(m)}</strong></div>
 <div><small>기록 시간</small><strong class="num">${duration(ms)}</strong></div>
 <div><small>이동 구간</small><strong class="num">${sections.length}개</strong></div></div>
 <div class="mapTimes"><span><i></i>출발 ${timeInKorea(first.t)}</span>${last!==first?`<span><i></i>${routeActive()&&routeDate===today()?'최근':'도착'} ${timeInKorea(last.t)}</span>`:''}</div>${tools.routeAnalysis(sections,routeDate)}`;
}
function trackCard(){
 const pts=routeList(day),s=summarize(pts);
 const recording=day===current&&(routeActive()||phone.gps&&!phone.unavailable);
 const waiting=phone.enabled&&(phone.unavailable||phone.date!==day);
 const empty=waiting?(phone.unavailable?'휴대폰 재연결 중':'경로 확인 중'):recording?'첫 위치를 기다리고 있어요.':'이날 저장한 경로가 없어요.';
 const body=pts.length
  ? `<div class="mapSnippet">${routePreview(pts,example)}<small>${example?'대전 · 예시 약도':'경로 미리보기'}</small></div>
     <div class="mapTimes"><span><i></i>출발 ${timeInKorea(s.first.t)}</span>${pts.length>1?`<span><i></i>${recording?'최근':'마지막'} ${timeInKorea(s.last.t)}</span>`:''}<b>약 ${lengthLabel(s.m)}</b></div>`
  : `<div class="noTrack">${ic('map',34)}<span>${routeActive()&&day===today()?safe(gpsText):empty}</span></div>`;
 return `<section class="panel routeCard"><div class="panelTitle"><h2>${ic('map',21)}하루 이동 경로</h2>${action('route',pts.length?'지도 보기':recording||waiting?'경로 확인':day===current?'경로 기록':'경로 가져오기','soft tiny')}</div>${action('route',body,'openRoute','aria-label="'+dayLabel(day)+' 이동 경로 열기"')}</section>`;
}
function releaseMap(){
 stopReplay();
 mapSerial++;mapObject?.destroy();mapObject=null;
}
function cleanupRoute(){
 releaseMap();routeDate='';pendingTracks=null;
}
function routeStatus(){
 if(!routeActive())return '';
 return `<button type="button" data-do="routeLive" class="gpsStatus"><i></i><span id="gpsMessage">${safe(gpsText)}</span><b>경로 보기</b></button>`;
}
function syncTrackCard(){
 const card=main.querySelector('.routeCard');
 if(card)card.outerHTML=trackCard();
 const el=$('#gpsMessage');if(el)el.textContent=gpsText;
 const live=$('#liveGps');if(live)live.textContent=gpsText;
}
function positionError(msg){
 stopWatch();gpsText=msg;
 render();
 refreshOpenSettings();
 if(modal.open&&modal.querySelector('.routeBody'))routeView(routeDate||today(),msg);else flash(msg);
}
function stopWatch(){
 if(routeActive()){navigator.geolocation?.clearWatch(watch);watch=null}
 session++;splitRoute=true;
}
function watchStart(){
 if(!window.isSecureContext||!navigator.geolocation){positionError('이 브라우저는 위치 기록을 지원하지 않아요.');return}
 stopWatch();const token=++session;
 gpsText='현재 위치 확인 중';
 try{
  watch=navigator.geolocation.watchPosition(pos=>{
   if(session!==token||example||document.hidden)return;
   const dt=dateInKorea(pos.timestamp);if(dt!==today())return;
   const pts=readRoute(dt);
   const p=acceptPosition(pos,pts.at(-1),splitRoute);
   if(!p){
    if(pos.coords.accuracy>65)gpsText='정확한 위치를 기다리고 있어요.';
    else if(pts.length)gpsText='위치 기록 중 · '+timeInKorea(pts.at(-1).t);
    syncTrackCard();return;
   }
   pts.push(p);splitRoute=false;
   if(!putRoute(dt,pts)){positionError('이 브라우저에 저장할 수 없어 위치 기록을 멈췄어요.');return}
   gpsText='위치 기록 중 · '+timeInKorea(p.t);
   refreshDay();syncTrackCard();
   if(routeDate===dt&&modal.open&&modal.querySelector('.routeBody')){
    if(mapObject){if(!replayTimer)mapObject.update(pts);$('#trackReadings').innerHTML=routeStats(pts)}
    else routeView(dt);
   }
  },err=>{
   if(token!==session)return;
   if(err.code===1){positionError('위치 권한이 꺼져 있어요. 휴대폰 위치와 브라우저의 사이트 권한을 확인해 주세요.');return}
   gpsText=err.code===3?'위치 응답이 늦어 다시 확인 중이에요.':'위치 신호를 기다리고 있어요.';
   syncTrackCard();
  },{enableHighAccuracy:true,maximumAge:0,timeout:25000});
  day=today();current=day;render();routeView(day);
 }catch{positionError('위치 기록을 시작하지 못했어요. 위치 권한을 확인해 주세요.')}
}
function startPrompt(){
 releaseMap();
 show('이동 경로 기록',`<div class="routeBody"><p class="lead">${example?'내 기록으로 전환하고 ':''}지금부터 위치와 시각을 이 브라우저에 저장해요.</p>
 <ul class="routeNotes"><li>시작을 누르고 위치 권한을 허용해 주세요.</li><li>이 화면이 보일 때 기록해요. 화면이 꺼지거나 다른 앱으로 전환하면 경로가 빠질 수 있어요.</li><li>새로고침하거나 페이지를 닫으면 기록이 종료돼요. 날짜별로 지울 수 있어요.</li></ul>
 <p class="note">경로에는 집과 직장 등 민감한 위치가 포함될 수 있어요. 공용 기기에서는 기록을 피하세요.</p>
 <div class="formBtns">${action('close','취소','soft')}${action('startGPS','기록 시작','accent')}</div></div>`);
}
function routeView(dt=day,warning=''){
 releaseMap();routeDate=dt;
 const pts=routeList(dt),live=routeActive(),isNow=dt===today();
 const noPoints=phone.enabled&&(phone.unavailable||phone.date!==dt)?(phone.unavailable?'휴대폰 재연결 중':'휴대폰 경로 확인 중'):
  (live||phone.gps)&&isNow?'첫 위치를 확인하면 여기에 경로가 나타나요.':'저장된 이동 경로가 없어요.';
 const base=roadLayer?'일반 지도':example?'예시 약도':'경로만 표시';
 const actions=phone.enabled?deviceButton(phone.gps?'경로 중지 및 기록 관리':'휴대폰에서 경로 기록','accent'):live?action('stopGPS','기록 중지','danger'):isNow?action('gpsPrompt',example?'내 경로 기록하기':'위치 기록 시작','accent'):action('routeToday','오늘 보기','accent');
 const nav=`<div class="routeDay">${action('routePrev','전날','soft tiny')}<label><span class="a11y">이동 경로 날짜</span><input id="routePick" type="date" value="${dt}" max="${today()}" min="1900-01-01"></label>${action('routeNext','다음 날','soft tiny',isNow?'disabled':'')}</div>`;
 const view=pts.length?`<div id="routeMap" class="routeMap" aria-label="이동 경로 지도"></div>
 <div class="mapTools"><small id="baseType">${base}</small>${action('fitRoute','전체 경로','textbtn')+action('mapType',roadLayer?(example?'예시 약도':'경로만 보기'):'일반 지도','textbtn')}</div>
 ${pts.length>1?action('playRoute','경로 재생','soft wide','disabled'):''}<div id="trackReadings">${routeStats(pts)}</div>`:`<div class="noTrack">${ic('map',38)}<span>${noPoints}</span></div>`;
 show('하루 이동 경로',`<div class="routeBody">${nav}${warning?`<p class="noteBox" role="alert">${safe(warning)}</p>`:''}${live?`<p id="liveGps" role="status">${safe(gpsText)}</p>`:''}
 ${phone.enabled?`<p class="noteBox">${phone.unavailable?'다시 연결 중 · 마지막 수신 기준':phone.gps?safe(phone.status||'경로 기록 중'):'휴대폰에서 시작하면 화면을 꺼도 경로를 저장해요.'}${localTrack(dt)?' · 휴대폰 GPS':''}</p>`:''}
 ${view}
 <div class="formBtns">${actions}${!live?action('pickGpx','GPX 불러오기','soft'):''}</div>
 <input id="trackFile" type="file" hidden accept=".gpx,application/gpx+xml,application/xml,text/xml">
 <p class="note">${example?'대전 일대의 가상 산책 기록이에요. 실제 위치를 사용하지 않아요.':(pts.length?'기록한 지점을 이은 대략적인 거리예요. 신호가 끊긴 구간은 제외해요.':'하루 동안 기록한 GPX 파일도 불러올 수 있어요.')}</p>
 ${roadLayer?'<p class="note">OpenStreetMap에 지도 표시 영역을 요청해요. <a href="https://www.openstreetmap.org/fixthemap" rel="noreferrer noopener" target="_blank">지도 오류 신고</a></p>':''}
 ${!localTrack(dt)&&!example&&pts.length&&(!live||!isNow)?action('eraseTrack','이날 경로 삭제','danger wide'):''}
 </div>`,'mapSheet');
 if(pts.length)loadRoute(pts);
 if(phone.connected&&phone.date!==dt)phone.refresh();
}
async function loadRoute(pts){
 const serial=mapSerial,el=$('#routeMap');
 const fail=()=>{
  if(serial!==mapSerial||!el.isConnected)return;
  roadLayer=false;routeView(routeDate,'도로 지도를 불러오지 못했어요. 저장된 경로를 표시합니다.');
 };
 try{
  const {createMap}=await import('./map.mjs?v=20261224-care1');
  if(!el.isConnected||serial!==mapSerial)return;
  mapObject=createMap(el,pts,{demo:example,roads:roadLayer,fail});
  const play=modal.querySelector('[data-do=playRoute]');if(play)play.disabled=false;
 }catch{
  if(!el.isConnected||serial!==mapSerial)return;
  el.innerHTML=routePreview(pts,example);$('#baseType').textContent='경로 미리보기';
  modal.querySelector('.mapTools [data-do=fitRoute]')?.remove();
 }
}
function roadPrompt(){
 if(roadLayer){roadLayer=false;routeView(routeDate);return}
 releaseMap();
 show('일반 지도 보기',`<p class="lead">도로와 지명을 보려면 OpenStreetMap에서 현재 지도 영역에 해당하는 이미지를 불러옵니다.</p>
 <p class="note">지도 제공자는 조회한 지역과 IP 주소를 알 수 있어요. 경로 파일과 건강 기록은 전송하지 않아요. 지도 창을 닫으면 선택이 해제돼요.</p>
 <div class="formBtns">${action('routeBack','취소','soft')}${action('roads','지도 불러오기','accent')}</div>`);
}
async function readFile(file){
 if(!file)return;
 const serial=mapSerial;
 try{
  if(file.size>8*1024*1024)throw Error('8MB 이하 GPX 파일로 선택해 주세요.');
  const raw=await file.text();if(serial!==mapSerial||!modal.open)return;
  const groups=parseGPX(raw);
  releaseMap();pendingTracks=groups;const days=[...groups.keys()].sort();
  const start=days[0],end=days.at(-1);
  const existing=days.filter(d=>routeList(d).length);
  show('GPX 경로 가져오기',`<p class="lead">${start}${start!==end?' ~ '+end:''} · ${days.length}일</p>
  <p class="note">${example?'내 기록으로 전환해 ':''}한국 날짜 기준으로 경로를 나누고 이 브라우저에만 저장해요. 원본 파일은 전송하지 않아요.</p>
  ${existing.length?`<p class="noteBox">겹치는 ${existing.length}일은 기존 위치 기록을 보존하고 새 파일에서 제외해요.</p>`:''}
  <div class="formBtns">${action('routeCancelImport','돌아가기','soft')}${days.length>existing.length?action('importGpx','가져오기','accent'):''}</div>`);
 }catch(err){routeView(routeDate,err.message||'파일을 읽을 수 없어요.')}
}
function toPersonal(){
 example=false;x=personal;onlySaved=false;roadLayer=false;
}
function importRoutes(){
 if(!pendingTracks)return;
 const dates=[...pendingTracks.keys()].filter(d=>!routeList(d).length).sort();
 const written=[];
 for(const dt of dates){if(!putRoute(dt,pendingTracks.get(dt)))break;written.push(dt)}
 pendingTracks=null;
 if(!written.length){routeView(routeDate,'새 경로를 저장하지 못했어요. 중복 날짜와 브라우저 저장 공간을 확인해 주세요.');return}
 toPersonal();day=written.at(-1);render();
 routeView(day,written.length<dates.length?written.length+'일만 저장했어요. 남은 저장 공간을 확인해 주세요.':'');
}
function selectRoute(d){
 if(!/^\d{4}-\d\d-\d\d$/.test(d)||d<'1900-01-01'||d>today())return;
 day=d;render();routeView(d);
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&routeActive())splitRoute=true;
});
window.addEventListener('pagehide',()=>{if(routeActive()){stopWatch();gpsText='기록을 마쳤어요.'}});
window.addEventListener('pageshow',e=>{if(e.persisted){render();if(modal.open&&modal.querySelector('#liveGps'))routeView(routeDate)}});
modal.addEventListener('close',()=>{cleanupRoute();roadLayer=false});
modal.addEventListener('change',e=>{
 if(e.target.id==='routePick'&&e.target.value)selectRoute(e.target.value);
 if(e.target.id==='trackFile')readFile(e.target.files[0]);
 if(e.target.id==='calendarFile')readCalendarFile(e.target.files[0]);
});


function sleepDetail(){
 const i=rows(x,'sleep',day)[0];
 if(!i?.estimate)return '';
 const parts=[phone.unavailable?'휴대폰 추정 · 마지막 수신':'휴대폰 추정'];
 if(i.mainBed&&i.mainWake)parts.push((i.sessions>1?'주 수면 ':'')+i.mainBed+' ~ '+i.mainWake);
 if(i.sessions>1)parts.push('수면 '+i.sessions+'구간');
 if(i.nap)parts.push('낮잠 추정 '+i.nap+'분 포함');
 if(i.awake)parts.push('활동이 감지된 '+i.awake+'분 제외');
 const diff=x.goals.sleep-i.v;
 if(diff>0)parts.push('목표보다 '+diff+'분 짧아요');
 return '<p class="note">'+parts.join(' · ')+'</p>';
}
function reportRow(k,mean,detail,len){
 const body='<span>'+M[k].name+'<small style="display:block">'+detail+'</small></span><b>'+val(k,mean,true)+'</b>';
 return mean==null?'<div class="fact">'+body+'</div>':action('trend:'+k+':'+len,body+'<span aria-hidden="true">›</span>','fact trendLink');
}
function monthly(){
 const pattern=sleepPattern(x,day,30);
 const habit=pattern.nights.length>=3?'<p class="note">평소 취침 '+pattern.typical+' · '+pattern.nights.length+'일 중 '+pattern.regularity+'%는 이 시각에서 30분 이내에 잠들었어요.</p>':'';
 const facts=report(x,day).map(({k,count,mean,hits,change})=>{
  const delta=change==null?'':change===0?' · 변화 없음':' · '+val(k,Math.abs(change),true)+(change>0?' 증가':' 감소');
  return reportRow(k,mean,(count?'기록 '+count+'일 · 목표 달성 '+hits+'일':'기록 없음')+delta,30);
 }).join('');
 show('최근 30일 건강 기록','<p class="lead">'+dayLabel(shift(day,-29))+'부터 '+dayLabel(day)+'까지 기록한 날의 평균이에요.</p>'+facts+habit+'<p class="note">이전 30일과 이번 30일에 각각 15일 이상 기록했을 때만 변화를 표시해요. 목표 달성은 현재 설정을 기준으로 계산해요.</p>'+action('week','일주일 요약 보기','soft wide')+action('clock','수명시계 보기','soft wide'));
 modal.dataset.liveView='month';
}
let replayTimer=0;
function stopReplay(){
 clearInterval(replayTimer);replayTimer=0;
}
function playRoute(){
 const button=modal.querySelector('[data-do="playRoute"]');
 if(!mapObject||!button)return;
 const pts=routeList(routeDate);
 const finish=()=>{stopReplay();button.textContent='경로 재생';mapObject?.update(routeList(routeDate))};
 if(replayTimer||pts.length<2){finish();return}
 mapObject.fit();
 let index=1;
 replayTimer=setInterval(()=>{
  if(!mapObject||!button.isConnected||!modal.open){stopReplay();return}
  index+=Math.max(1,Math.ceil(pts.length/80));
  if(index>=pts.length){finish();return}
  mapObject.update(pts.slice(0,index),true);
  button.textContent=timeInKorea(pts[index-1].t)+' · 정지';
 },140);
}
function adviceNow(q){
 if(!journal&&/경로|어디|이동|지도/.test(q)){
  const pts=routeList(current),s=summarize(pts);
  const line=pts.length?(s.ms?'오늘 경로는 약 '+lengthLabel(s.m)+'예요.':'아직 이어진 이동 구간이 없어요.')+
    ' 마지막 위치 기록 '+timeInKorea(s.last.t):phone.enabled&&(phone.unavailable||phone.date!==current)?'오늘 경로를 지도에서 확인해 주세요.':
    (phone.gps||routeActive()?'첫 위치를 기다리고 있어요.':'오늘 저장한 경로가 없어요.');
  return {line,action:'route',button:'오늘 경로 보기'};
 }
 if(!q&&!example){
  const digest=briefing(x,current,nowTime(),externalAt(current));
  if(digest.parts.length)return {line:digest.parts.join(' · '),action:'monthReport',button:'최근 30일 비교'};
 }
 const reply=care?.answer(x,current,nowTime(),q)||advice(x,current,nowTime(),q);
 if(reply.action==='stats:sleep'&&rows(x,'sleep',current)[0]?.estimate)reply.line='휴대폰 추정 · '+reply.line;
 return reply;
}
function coachBar(){
 const todayHasRecord=tracked.some(k=>amount(x,k,current)!=null);

 const digest=briefing(x,current,nowTime(),externalAt(current));
 digest.parts=digest.parts.filter(part=>!/^오늘 [\d,]+걸음$/.test(part));
 if(digest.parts.length&&!example)return '<div class="advisor">'+action('coach',ic('heart',19)+'<span><b>'+digest.title+'</b><span>'+safe(digest.parts[0])+'</span></span>','talk')+action('monthReport','30일 요약','soft tiny')+'</div>';
 if(!todayHasRecord&&!example)return '<p class="note today-no-record">오늘 기록이 없어요. 물 한 잔이나 가벼운 활동부터 기록해 보세요.</p>';
 const next=care?.answer(x,current,nowTime())||advice(x,current,nowTime());
 if(next.action==='stats:steps'||next.action==='log:steps')return '<div class="advisor">'+action('coach',ic('heart',19)+'<span><b>건강비서</b><span>오늘 다른 건강 기록도 함께 살펴보세요.</span></span>','talk')+action('week','주간 요약','soft tiny')+'</div>';
 return `<div class="advisor">${action('coach',ic('heart',19)+'<span><b>건강비서</b><span>'+safe(next.line)+'</span></span>','talk')}${action(next.action,next.button,'soft tiny')}</div>`;
}
function coach(q=''){
 const next=adviceNow(q);
 show('나의 건강비서',`<div class="coachBody">
 ${q?'<p class="question">'+safe(q)+'</p>':''}
 <div class="reply"><span>${ic('heart',18)} ${example?'예시 기록':'오늘의 기록'} 기준</span><p>${safe(next.line)}</p>${action(next.action,next.button,'accent')}</div>
 <div class="askChips">${['다음 일정',...(journal?.questions||['오늘 운동']),'오늘 식사 열량','얼마나 잤어?','몇 걸음 걸었어?','이번 주 요약','오늘 경로'].map(s=>action('ask:'+s,s,'soft tiny')).join('')}</div>
 <form data-form="ask" class="askForm"><input name="q" aria-label="건강 기록 질문" placeholder="오늘 기록에 대해 물어보세요" required maxlength="90" autocomplete="off"><button class="accent">확인</button></form>
 <p class="note">이 브라우저에 있는 기록을 검색해 답해요. 질문은 저장하거나 전송하지 않아요.</p></div>`);
 modal.dataset.liveView='coach';
}
function home(){
 const offset=dayDiff(current,'2026-12-16')%tips.length;
 const hour=Number(nowTime().slice(0,2));
 const tip=dailyTipIndex(offset,hour);
 return (window.OjjudaDayContext?.copy()?'<p class="note">'+safe(window.OjjudaDayContext.copy())+'</p>':'')+title(`${atDay()}${backNow()}`)+dailyMetrics()+(day===current?coachBar():'')+
  (amount(x,'workout',day)!=null?'<div class="metrics additional-metrics">'+mini('workout')+'</div>':'')+lifeCard()+
  `<div class="homegrid">${trackCard()}${tasks(day)}${barGraph('steps',7,true)}${tipCard(tip,hour)}</div>`;
}
function metricSwitch(){return `<div class="measure">${tracked.map(k=>action('measure:'+k,ic(M[k].icon,20)+M[k].name,k===measure?'chosen':'')).join('')}</div>`}
function sleepLink(){
 if(!phone.sleepState||example)return '';
 if(phone.unavailable)return deviceButton('수면 기록 · 다시 연결 중','soft wide');
 const label={on:'자동 수면 측정 중',pending:'수면 측정 준비 중',off:'자동 수면 측정 켜기',permission:'수면 측정 권한 확인',error:'수면 측정 다시 설정'}[phone.sleepState];
 return deviceButton(label,'soft wide','sleep');
}
function goalPercent(v,g){
 const rounded=Math.round(100*v/g);
 return v<g?Math.min(99,rounded):rounded;
}
function summary(k){
 const p=amount(x,k,day),goal=x.goals[k],pct=goalPercent(p??0,goal);
 return `<section class="panel metricSummary" style="--color:${M[k].color}"><div class="panelTitle"><h2>${lineIcon(M[k])}${M[k].name}</h2>${action('goals','목표 수정','soft tiny')}</div>
 <div class="bigvalue num">${val(k,p)}</div><div class="goal"><span>목표 ${val(k,goal)}</span><b>${k==='steps'&&p==null&&phone.enabled&&day===current?(phone.unavailable?'연결 지연':phone.connected?'기록 없음':'확인 중'):p==null?'기록 없음':pct+'%'}</b></div><span class="track"><i style="width:${Math.min(100,pct)}%"></i></span>
 ${k==='sleep'?sleepDetail():''}
 ${k==='sleep'?sleepLink():''}
 <div class="inlineActions">${k==='water'?action('water',ic('plus',19)+'200 mL','accent')+(waterUndo?.day===day?action('undoWater','직전 +200 mL 취소','soft')+(!phone.enabled&&!document.documentElement.classList.contains('od-installed')?'<a class="soft tiny" href="/world.html?tab=hub" target="_top">오쭈다 라운지 오늘의 미션 보기</a>':''):''):''}${k==='steps'&&phone.steps[day]?'<span>'+stepSource(day)+'</span>':action('log:'+k,p==null?'기록하기':'기록 수정',k==='water'?'soft':'accent')}</div></section>`;
}
function stepHero(){
 const total=amount(x,'steps',day),steps=Math.max(0,total??0),goal=x.goals.steps;
 const km=total==null?'—':(Math.round(steps*(phone.strideCm||70)/1000)/100).toFixed(2),ratio=Math.min(1,steps/goal);
 const prev=amount(x,'steps',shift(day,-1));
 let streak=0;
 for(let i=0;i<30;i++){if((amount(x,'steps',shift(day,-i))??0)>0)streak++;else break;}
 const weekDots=Array.from({length:7},(_,i)=>{
  const d=shift(day,-(6-i)),ok=(amount(x,'steps',d)??0)>0;
  return `<i class="${ok?'on':''}" title="${shortDate(d)}"></i>`;
 }).join('');
 const previous=day===current?'어제':'전날';
 const compareText=total==null?'걸음 기록이 아직 없어요.':prev==null?previous+' 기록이 없어요.'
  :steps===prev?previous+(day===current?'와':'과')+' 같아요.'
  :previous+'보다 <b>'+fmt(Math.abs(steps-prev))+'걸음 '+(steps>prev?'더':'덜')+'</b> 걸었어요.';
 const pts=[[68,144],[130,104],[190,126],[248,74],[306,46]];
 const marks=pts.map(([cx,cy],idx)=>{
  const target=Math.round(goal*(idx+1)/5),doneMark=steps>=target;
  return `<g class="milestone ${doneMark?'done':''}">
   ${doneMark?`<circle cx="${cx}" cy="${cy}" r="16" fill="rgba(251,191,36,.22)"/>`:''}
   <circle cx="${cx}" cy="${cy}" r="${doneMark?11:9}" fill="${doneMark?'#f59e0b':'rgba(255,255,255,.16)'}" stroke="${doneMark?'#fde68a':'rgba(255,255,255,.45)'}" stroke-width="1.5"/>
   ${doneMark?`<path d="M${cx} ${cy-5.5}L${cx+1.5} ${cy-1.5}L${cx+5.5} ${cy}L${cx+1.5} ${cy+1.5}L${cx} ${cy+5.5}L${cx-1.5} ${cy+1.5}L${cx-5.5} ${cy}L${cx-1.5} ${cy-1.5}Z" fill="#fff"/>`:`<circle cx="${cx}" cy="${cy}" r="2.2" fill="rgba(255,255,255,.8)"/>`}
   <text x="${cx}" y="${cy+22}" text-anchor="middle">${target.toLocaleString()}</text>
  </g>`;
 }).join('');
 const posIdx=Math.min(4,Math.floor(ratio*5)),[px,py]=ratio<=0?[32,160]:pts[posIdx];
 return `<section class="stepHero">
  <div class="stepScene">
   <svg viewBox="0 0 360 220" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <defs>
     <linearGradient id="skyG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0b1526"/><stop offset="55%" stop-color="#152946"/><stop offset="100%" stop-color="#1f3a5f"/></linearGradient>
     <radialGradient id="glowG" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="rgba(251,191,36,.28)"/><stop offset="100%" stop-color="rgba(251,191,36,0)"/></radialGradient>
    </defs>
    <rect width="360" height="220" fill="url(#skyG)"/>
    <circle cx="295" cy="48" r="56" fill="url(#glowG)"/>
    <circle cx="48" cy="36" r="1.3" fill="#fff" opacity=".6"/><circle cx="98" cy="54" r="1" fill="#fff" opacity=".45"/><circle cx="152" cy="28" r="1.4" fill="#fde68a" opacity=".7"/><circle cx="212" cy="42" r="1" fill="#fff" opacity=".5"/><circle cx="268" cy="24" r="1.2" fill="#fff" opacity=".65"/><circle cx="328" cy="88" r="1.1" fill="#fff" opacity=".4"/><circle cx="28" cy="112" r="1.1" fill="#fff" opacity=".45"/><circle cx="318" cy="156" r="1.3" fill="#fde68a" opacity=".55"/>
    <path d="M0 220 Q90 188 185 202 T360 184 L360 220 Z" fill="#08101d"/>
    <path d="M32 160 L68 144 L130 104 L190 126 L248 74 L306 46" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4 6"/>
    <path d="M32 160 L68 144 L130 104 L190 126 L248 74 L306 46" fill="none" stroke="#fbbf24" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" pathLength="100" stroke-dasharray="${Math.round(ratio*100)} 100"/>
    ${marks}
    <circle cx="${px}" cy="${py}" r="7" fill="#fff" stroke="#f59e0b" stroke-width="3"/>
   </svg>
   <div class="stepOverlay">
    <div class="stepStat">
     <span class="km num">${km} km${total==null?"":" 추정"}</span>
     <strong class="num">${total==null?'—':fmt(steps)}<em>걸음</em></strong>
    </div>
    <div class="stepSceneBtns">${action('goals','목표 '+goal.toLocaleString(),'soft tiny')}${phone.steps[day]?'':action('log:steps',total==null?'입력':'수정','soft tiny')}</div>
   </div>
  </div>
  <div class="stepInsights">
   <div class="insightCard streakCard"><span>연속 기록 <b>${streak}일째</b></span><div class="streakDots">${weekDots}</div></div>
   <div class="insightCard compareCard"><span class="emoji" aria-hidden="true">${prev!=null&&steps>=prev?'🔥':'👟'}</span><p>${compareText}</p></div>
   <div class="insightCard burnCard"><span class="emoji" aria-hidden="true">👣</span><div><b>${total!=null&&steps>=goal?"목표 달성":"목표까지 남은 걸음"}</b><small class="num">${total==null?'—':fmt(Math.max(0,goal-steps))+' 걸음'}</small></div></div>
  </div>
 </section>`;
}
function activity(){return title('활동','route','이동 경로')+dateRow()+metricSwitch()+(measure==='steps'&&day===current?stepControl():'')+(measure==='steps'?stepHero():'')+`<div class="cols">${measure==='steps'?'':summary(measure)}${barGraph(measure,range)}</div>`+tools.panel(measure)+history(measure)}
function categoryGrid(){
 return `<div class="categories">${Object.entries(M).map(([k,o])=>action(k==='water'?'metric:water':k==='steps'&&phone.steps[day]?'metric:steps':k==='sleep'&&rows(x,k,day)[0]?.estimate?'metric:sleep':'log:'+k,lineIcon(o)+o.name)).join('')}</div>`;
}
function history(k){
 const nativeDays=phone.enabled?phone.steps:{};
 const automatic=Object.keys(nativeDays).filter(d=>k==='steps'?d<=day&&d>=shift(day,1-range):!k&&d===day)
   .map(d=>({k:'steps',d,tm:'',v:amount(x,'steps',d),automatic:true}));
 const from=shift(day,1-range);
 const list=[...x.entries.filter(i=>(k?i.k===k&&i.d<=day&&i.d>=from:i.d===day)&&!(i.k==='steps'&&nativeDays[i.d])),...automatic]
  .sort((a,b)=>(b.d+b.tm).localeCompare(a.d+a.tm)).slice(0,k?range:50);
 return `<section class="panel history"><div class="panelTitle"><h2>${k?'최근 기록':dayLabel(day)+' 기록'}</h2>${!k&&care?care.link():''}</div>
 ${list.length?list.map(i=>i.automatic?`<div class="entry">${lineIcon(M.steps)}<span class="rowInfo"><b>걸음 수</b><small>${k?shortDate(i.d)+' · ':''}${stepSource(i.d)}</small></span><strong class="num">${val('steps',i.v)}</strong></div>`:action('edit:'+i.id,`${lineIcon(M[i.k])}<span class="rowInfo"><b>${M[i.k].name}${i.estimate?" · 추정":""}</b><small>${k?shortDate(i.d)+' · ':''}${i.tm}${i.note?' · '+safe(i.note):''}</small>${tools.historyDetail(i)}</span><strong class="num">${val(i.k,i.v)}</strong>${ic('pencil',16)}`,'entry')).join(''):blank('기록을 추가하면 여기에 모여요.',k?'log:'+k:'add','첫 기록 남기기')}</section>`;
}
// Only describe data already available for the selected day. Never request GPS here.
function dayReview(){
 if(journal||day>current)return '';
 const cards=[];
 const steps=amount(x,'steps',day),sleep=rows(x,'sleep',day).at(-1);
 function item(cmd,icon,label,value,detail){
  cards.push(action(cmd,ic(icon,20)+'<span><b>'+label+'</b><small>'+detail+'</small></span><strong class="num">'+value+'</strong><span aria-hidden="true">›</span>','reviewRow'));
 }
 if(steps!=null)item('stats:steps','steps','걸음',val('steps',steps),stepSource(day));
 if(sleep){
  const bed=sleep.mainBed||sleep.bed,wake=sleep.mainWake||sleep.wake;
  const period=bed&&wake?' · '+(sleep.sessions>1?'주 수면 ':'')+safe(bed)+'–'+safe(wake):'';
  item('stats:sleep','moon','수면',val('sleep',sleep.v),(sleep.estimate?'추정':'직접 입력')+period);
 }
 const pts=routeList(day);
 if(pts.length){
  const info=summarize(pts);
  item('route','map','이동 경로',info.ms?'약 '+lengthLabel(info.m):'위치만 기록',
   (localTrack(day)?'휴대폰 GPS':'저장된 경로')+' · '+timeInKorea(info.first.t)+(timeInKorea(info.last.t)!==timeInKorea(info.first.t)?'–'+timeInKorea(info.last.t):''));
 }
 if(!cards.length)return '';
 return '<section class="panel dayReview"><div class="panelTitle"><h2>'+dayLabel(day)+' 한눈에</h2>'+action('week','7일 요약','soft tiny')+'</div>'+cards.join('')+'</section>';
}
function records(){return title('건강 기록','add')+dateRow()+dayReview()+`<div class="cols recordCols"><section class="panel"><h2>무엇을 기록할까요?</h2>${categoryGrid()}</section><div>${tools.meals()}${history()}${cycleDate(x)?cycleLine():''}</div></div>`}
function cycleLine(){
 const d=cycleDate(x);
 return action('cycleSettings',lineIcon(M.cycle)+`<span>생리 예상일 <b>${dayLabel(d)}</b><small>${tools.cycleBasis()} 기준 · 실제와 다를 수 있어요.</small></span>`,'panel cycleLine');
}
function calendar(){
 const first=day.slice(0,7)+'-01',start=shift(first,-dateOf(first).getUTCDay()),end=new Date(+dateOf(first));end.setUTCMonth(end.getUTCMonth()+1);
 const count=Math.ceil(dayDiff(keyOf(end),start)/7)*7,predicted=cycleDate(x);
 const externalDays=daysWithExternal(calendars,start,shift(start,count-1),phoneEvents());
 const recorded=new Set(),symptoms=new Set();
 for(const log of x.entries){
  recorded.add(log.d);
  if(log.k==='cycle'&&log.symptoms?.length)symptoms.add(log.d);
 }
 const grid=Array.from({length:count},(_,i)=>{
  const d=shift(start,i),hasRecords=recorded.has(d)||!!phone.steps[d]||hasRoute(d),scheduled=items(x,d).length,external=externalDays.has(d);
  const symptom=symptoms.has(d);
  return action('day:'+d,`<span>${+d.slice(8)}</span><i>${scheduled?'<em></em>':''}${external?'<em class="ext"></em>':''}${hasRecords?'<em class="rec"></em>' :''}${d===predicted?'<em class="period"></em>':''}${symptom?'<em class="symptomMark"></em>':''}</i>`,[d===day?'chosen':'',d===current?'now':'',d.slice(0,7)!==day.slice(0,7)?'dim':''].join(' '),'aria-label="'+dayLabel(d)+' '+weekday(d)+'요일 일정 '+scheduled+'건'+(external?' 연동 일정 있음':'')+(hasRecords?' 기록 있음':'')+(symptom?' 생리 증상 기록':'')+(d===predicted?' 생리 예상일':'')+'" aria-pressed="'+(d===day)+'"');
 }).join('');
 return title('건강 달력','eventadd','일정 추가')+`<div class="cols"><section class="panel calendar"><div class="panelTitle"><h2>${day.slice(0,4)}년 ${+day.slice(5,7)}월</h2><div class="inline">${action('month:-1','이전 달','textbtn')}${action('today','오늘','soft tiny')}${action('month:1','다음 달','textbtn')}</div></div>
 <div class="calGrid">${dayname.map(n=>'<small>'+n+'</small>').join('')}${grid}</div><div class="legend"><span><em></em>일정</span>${externalDays.size?'<span><em class="ext"></em>연동 일정</span>':''}<span><em class="rec"></em>기록</span>${predicted?'<span><em class="period"></em>생리 예상일</span>':''}${x.entries.some(i=>i.k==='cycle'&&i.symptoms?.length&&i.d.slice(0,7)===day.slice(0,7))?'<span><em class="symptomMark"></em>생리 증상</span>':''}</div></section>
 <div>${dayReview()}${tasks(day,false)}${action('calendars',ic('calendar',20)+(calendars.calendars.length||phoneCal?'일정 연동 관리':'구글·휴대폰 달력 연결'),'soft wide routeAccess')}${day<=current&&(journal||!hasRoute(day))?action('route',ic('map',20)+'하루 이동 경로','soft wide routeAccess'):''}${day<=current?history():''}</div></div>`;
}
function library(){
 return title('건강 정보','')+`<div class="switch librarySwitch">${action('alltips','전체',onlySaved?'':'chosen')+action('favorites','저장한 글 '+x.favorites.length,onlySaved?'chosen':'')}</div><div class="articles">${tips.map((t,i)=>onlySaved&&!x.favorites.includes(i)?'':`<article class="panel" style="--color:${t[6]}"><div class="panelTitle">${lineIcon({icon:t[0],color:t[6]})}${ib('save:'+i,'save',x.favorites.includes(i)?'저장 취소':'글 저장',x.favorites.includes(i)?'saved':'')}</div>${action('article:'+i,`<small>${t[1]}</small><h2>${t[2]}</h2><p>${t[3]}</p><span class="source">${t[4]}</span>`,'articleOpen')}</article>`).join('')}</div>${onlySaved&&!x.favorites.length?blank('책갈피를 누르면 여기에 모여요.'):''}<p class="note">일반적인 건강 정보입니다. 개인의 치료나 진단에 사용하지 마세요.</p>`;
}
function clockPage(){
 return title('시계 안내','')+'<section class="panel"><h2>계산 방법</h2><p class="note">생년월일과 태어난 시각을 0시로 두고, 전국·지역 생명표와 생활 정보를 반영한 추정 기간을 하루로 환산해요. 태어난 시각을 모르면 한국 시간 00시를 사용해요.</p><p class="note">기존 수명 증가 추세가 이어진다고 가정한 통계적 참고값이에요. 개인의 실제 수명을 예측할 수 없어요. 24시를 지나면 보너스 시간이 쌓여요.</p><p class="note">오늘의 건강 기록과 시계 입력값은 따로 관리해요. 생활 정보는 직접 저장한 항목만 적용해요.</p><h3>기존 수명시계의 참고 자료</h3><div class="clockSources"><a href="https://mods.go.kr/board.es?act=view&amp;bid=208&amp;list_no=439533&amp;mid=a10301040300" target="_blank" rel="noopener noreferrer">전국 생명표</a>      <a href="https://kostat.go.kr/boardDownload.es?bid=208&amp;list_no=434042&amp;seq=3" target="_blank" rel="noopener noreferrer">지역 생명표</a>      <a href="https://www.index.go.kr/unity/potal/eNara/sub/showStblGams3.do?freq=Y&amp;idx_cd=2758&amp;period=N&amp;stts_cd=275801" target="_blank" rel="noopener noreferrer">연도별 기대수명</a>      <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC7314763/" target="_blank" rel="noopener noreferrer">한국 생활습관 연구</a></div>'+
 (instrument.configured?action('unset','시계 설정 지우기','soft wide'):'')+'</section>';
}
const clockHost=$('#originalClock'),clockBar=$('#clockBar');
function render(){
 const now=today();if(now!==current){if(day===current&&!modal.querySelector('form[data-form=entry]'))day=now;current=now;}
 if(phone.enabled)setDeviceDays(x,phone.steps);
 if(!example&&phone.enabled)x.entries=withSleep(x.entries,phone.sleep,Array.isArray(x.hiddenSleep)?x.hiddenSleep:[]);
 top();
 clockHost.hidden=active!==5;
 if(clockBar)clockBar.hidden=active!==5;
 instrument.sync();
 showExtras(active);
 main.innerHTML=tools.watch()+(care?'<div id="medNow" role="status">'+care.banner()+'</div>':'')+routeStatus()+(motion.active && !(active===1 && measure==="steps" && day===current)?stepControl():"")+(failed?'<p class="warn">저장 공간이 부족하거나 차단되어 지금 이 탭에서만 기록을 볼 수 있어요.</p>':'')+[home,activity,records,calendar,library,clockPage][active]();
 tools.drawRest();
 updateLifeCard(instrument.card);
 document.title=(active===5?'수명시계':tabs[active][1])+' · 오쭈다 건강노트';
}

function form(type,inner,submit='저장',extra='',attrs=''){
 return `<form data-form="${type}" ${attrs}>${inner}<div class="formBtns">${extra}<button class="accent" type="submit">${submit}</button></div></form>`;
}
const field=(text,control)=>`<label>${text}${control}</label>`;
const numinput=(label,name,value,min,max,decimal=false)=>field(label,`<input required name="${name}" inputmode="${decimal?'decimal':'numeric'}" type="number" min="${min}" step="${decimal?'0.1':'1'}" max="${max}" value="${safe(value)}">`);
const dateinput=(text,name,v,max=current,min='1900-01-01')=>field(text,`<input type="date" name="${name}" required min="${min}" max="${max}" value="${v}">`);
const timeinput=tm=>field('시각',`<input type="time" name="tm" value="${tm}" required>`);
const choose=(name,opts,v)=>`<div class="optgroup">${opts.map(([k,t])=>`<label><input type="radio" name="${name}" value="${k}" required ${v===k?'checked':''}><span>${t}</span></label>`).join('')}</div>`;
const tools=healthTools({state:()=>({x,current,day,range}),action,field,choose,numinput,safe,show,done,flash,ic,modal,routeList,nowTime,goTo:d=>{day=d}});
const care=journal?.create({state:()=>({x,current,example}),action,show,safe,nowTime,ic,field,numinput,val,M});
function defaultMeal(tm){
 const hour=Number(String(tm).split(':')[0]);
 return hour>=5&&hour<11?'아침':hour>=11&&hour<15?'점심':hour>=17&&hour<22?'저녁':'간식';
}
// Compare the saved total, not the draft. Do not persist an edit snapshot.
const waterBase=new WeakMap();
function waterVersion(i){
 return i?JSON.stringify([i.id,i.d,i.v,i.tm,i.note]):null;
}
function waterConflict(f){
 if(!waterBase.has(f))return false;
 const base=waterBase.get(f);
 // An update can be in storage before its cross-tab event is dispatched.
 const saved=failed?null:read('my',null);
 if(Array.isArray(saved?.entries)&&waterVersion(rows(saved,'water',base.day).at(-1))!==waterVersion(rows(x,'water',base.day).at(-1))){
  x=personal=profile();
  render();
 }
 const latest=rows(x,'water',base.day).at(-1);
 if(base.version===waterVersion(latest))return false;
 const msg=f.querySelector('.waterConflict');
 msg.hidden=false;
 msg.querySelector('p').textContent=dayLabel(base.day)+' 수분 기록이 바뀌었어요. '+
  (latest?'현재 '+fmt(latest.v)+' mL예요.':'기존 기록이 없어졌어요.')+' 입력한 내용은 그대로 두었어요.';
 const review=msg.querySelector('button');
 review.hidden=!latest||latest.id!==f.dataset.id;
 if(review.hidden)msg.querySelector('p').textContent+=' 닫고 최신 기록을 다시 열어 주세요.';
 else review.onclick=()=>{
  base.version=waterVersion(latest);
  msg.hidden=true;
  f.elements.v.focus();
  flash('입력한 값과 메모를 확인한 뒤 저장해 주세요.');
 };
 msg.focus();
 return true;
}
function addLog(k,item=null,dt=day){
 if(!Object.hasOwn(M,k))return;
 const o=M[k],existing=item??(o.total?rows(x,k,dt).at(-1):null),v=existing?.v??'';
 const tm=existing?.tm??nowTime();
 let controls='';
 controls=care?.customField(k,v)||'';
 if(!controls&&k==='sleep')controls=`<div class="two">${numinput('수면 시간','h',v===''?'':Math.floor(v/60),0,24)}${numinput('분','min',v===''?0:v%60,0,59)}</div>`;
 else if(!controls&&o.items)controls=choose('v',o.items.map(q=>[q,q]),v||(k==='meal'?defaultMeal(tm):o.items[0]));
 else if(!controls)controls=numinput((o.total?'하루 총 ':'')+o.name+' ('+o.unit+')','v',v,o.total||['alcohol','smoking','caffeine'].includes(k)?0:o.decimal?0.1:1,o.max,o.decimal);
 if(k==='water'||k==='workout')controls+=`<div class="inline increments">${(k==='water'?[100,200,500]:[10,20,30]).map(n=>action('increase:'+n,'+'+n+' '+o.unit,'soft')).join('')}</div>`;
 if(k==='meal')controls+=tools.mealFields(existing);
 if(k==='sleep')controls=tools.sleepFields(existing,controls);
 if(k==='workout')controls+=tools.workoutFields(existing,dt);
 if(k==='steps'&&phone.steps[dt])controls+='<p class="note">직접 입력한 값은 일지에 남아요. 걸음 합계에는 휴대폰 기록이 우선 표시돼요.</p>';
 if(k==='cycle')controls+=tools.cycleFields(existing);
 const text=`<div class="two">${dateinput(k==='sleep'?'기상일':'날짜','d',existing?.d||dt)}${timeinput(tm)}</div>${controls}
 ${field('메모 (선택)',`<input type="text" name="note" maxlength="140" placeholder="짧은 메모" value="${safe(existing?.note)}">`)}
 ${o.total&&k!=='sleep'?'<p class="note">선택한 날짜의 하루 총량으로 저장해요.</p>':''}
 ${example?'<p class="note">체험 중에는 새로고침하면 예시 기록으로 돌아가요.</p>':''}`;
 show(o.name+(existing?' 수정':' 기록'),form('entry',text,'저장',existing?.estimate?action('hideSleep:'+existing.d,'추정 기록 숨기기','soft'):existing?action('deleteEntry:'+existing.id,'삭제','danger'):'',`data-k="${k}" data-id="${existing?.id||''}"`));
 const editor=modal.querySelector('form');
 if(k==='water'&&existing&&!journal){
  waterBase.set(editor,{day:existing.d,version:waterVersion(existing)});
  editor.querySelector('.formBtns').insertAdjacentHTML('beforebegin',
    '<div class="waterConflict noteBox" hidden tabindex="-1" role="alert"><p></p><button class="soft wide" type="button">내 입력으로 다시 수정하기</button></div>');
 }
 tools.refresh(editor);
}
function editEvent(i){
 const type=i?.k??journal?.defaultEvent??'walk',repeat=!!i?.repeat;
 const body=choose('k',Object.keys(E).map(k=>[k,E[k].name]),type)+
 field('일정 이름',`<input type="text" required name="title" maxlength="48" placeholder="${journal?.exampleTitle||'예) 저녁 산책'}" value="${safe(i?.title)}">`)+
 `<div class="two">${dateinput('시작일','d',i?.d||day,'2200-12-31')+timeinput(i?.tm||nowTime())}</div>
 <label class="checkrow"><input name="repeat" type="checkbox" ${repeat?'checked':''}>매일 반복</label>
 <div id="repeatUntil" ${repeat?'':'hidden'}>${field('종료일 (선택)',`<input type="date" name="until" max="2200-12-31" value="${i?.until||''}">`)}</div>
 ${care?.stockField(i,type)||''}
 <p class="note">${i?.repeat?'수정과 삭제는 반복 일정 전체에 적용돼요. ':''}저장한 일정은 오늘 화면과 건강 달력에서 확인할 수 있어요.</p>`;
 show(i?'일정 수정':'일정 추가',form('event',body,'저장',i?action('deleteEvent:'+i.id,'삭제','danger'):'','data-id="'+(i?.id||'')+'"'));
}
function goals(){
 show('하루 목표',form('goals',`<div class="two">${tracked.map(k=>numinput(M[k].name+' ('+M[k].unit+')',k,x.goals[k],1,M[k].max)).join('')}</div><p class="note">기본값은 예시입니다. 내 생활에 맞게 목표를 조정하세요.</p>`));
}
function stepStatus(){
 if(phone.unavailable)return phone.steps[day]?'지난 측정값 · 다시 연결 중':'다시 연결 중 · 휴대폰 기록 보기';
 if(phone.enabled)return !phone.connected?'휴대폰 연결 확인 중':phone.walking?'자동 측정 중':'권한 확인 필요';
 return motion.active?'화면에서 자동 측정 중':'동작 센서 권한 확인';
}
function refreshOpenSettings(){
 if(!modal.open||modal.dataset.liveView!=='settings')return;
 const scroll=modal.scrollTop;
 const advanced=modal.querySelector('.settingsAdvanced').open;
 const gpsFocused=document.activeElement?.matches('[data-do="toggleGps"]');
 settings();
 modal.querySelector('.settingsAdvanced').open=advanced;
 if(gpsFocused)modal.querySelector('[data-do="toggleGps"]')?.focus({preventScroll:true});
 modal.scrollTop=scroll;
}
function settings(){
 const opt=(a,k,title,right)=>action(a,ic(k)+`<b>${title}</b><span>${right}</span>`,'setting');
 const sw=(a,act,k,title,on,sub)=>phone.enabled
  ? `<a href="intent://lifetime/tracking?do=${act}#Intent;scheme=ojjuda;package=kr.ojjuda.lifetime;end" class="setting switchRow">${ic(k)}<b>${title}<small>${sub}</small></b><span class="pillSwitch ${on?'on':''}" aria-label="${title} ${on?'켜짐':'꺼짐'}"><i></i></span></a>`
  : action(a,ic(k)+`<b>${title}<small>${sub}</small></b><span class="pillSwitch ${on?'on':''}" aria-label="${title} ${on?'켜짐':'꺼짐'}"><i></i></span>`,'setting switchRow');
 const gpsOn=phone.enabled?phone.gps:routeActive();
 const walkRow=phone.enabled
  ? `<a href="intent://lifetime/tracking#Intent;scheme=ojjuda;package=kr.ojjuda.lifetime;end" class="setting">${ic('steps')}<b>만보기</b><span data-auto-status>${stepStatus()}</span></a>`
  : opt('stepsSetup','steps','만보기',`<span data-auto-status>${stepStatus()}</span>`);
 const gpsRow=`<div data-gps-state="${gpsOn}">${sw('toggleGps','gps','map','이동 경로',gpsOn,phone.unavailable?'다시 연결 중':gpsOn?'기록 중':'직접 시작')}</div>`;
 show('설정',
  walkRow+'<div data-sleep-state="'+phone.sleepState+'">'+sleepLink()+'</div>'+opt('goals','steps','하루 목표',fmt(x.goals.steps)+'걸음')+
  opt('calendars','calendar','일정 연동',stateSummary(calendars,phoneCal&&phone.calendar?.granted))+
  opt('theme',dark?'sun':'moon','다크 모드',dark?'켜짐':'꺼짐')+gpsRow+
  opt('clocksetup','clock','생일·수명 추정',instrument.hasBirth?'생일 설정':'생일 입력')+
  opt('cycleSettings','flower','생리 주기',tools.cycleBasis())+(care?.settings(opt)||'')+
  '<ojjuda-directory current="lifetime"></ojjuda-directory><details class="settingsAppLinks"><summary>다른 앱 열기</summary><nav aria-label="다른 앱 열기">'+
  [['/world.html?tab=hub','오쭈다 라운지'],['/park/','오쭈다 마음'],['/pajang/','오쭈다 소개팅'],['/star/','오쭈다 별밤'],['/focus/','오쭈다 카메라']].map(([href,label])=>`<a href="${href}" class="setting"><b>${label}</b><span>열기 ›</span></a>`).join('')+'<span>오쭈다 건강노트 · 현재 앱</span></nav></details>'+
  `<details class="settingsAdvanced"><summary>연동 및 데이터 관리</summary>${phone.enabled?deviceButton(phone.linked?'헬스 커넥트 연동 관리':'헬스 커넥트 연결','soft wide','connect')+deviceButton('휴대폰 활동 기록 삭제','soft wide','clear'):''}
  <p class="note">한국 시간 기준 · 건강 기록은 이 기기에 저장해요. <a href="${journal?'/lifetime-journal/privacy.html':'/lifetime/privacy.html'}">개인정보 안내</a> · <a href="/features/lifetime/health/vendor/NOTICES.txt" target="_blank" rel="noopener">공개 소스</a></p>${action('wipe',example?'예시 기록 초기화':'이 브라우저의 내 기록 삭제','danger wide')}</details>`);
 modal.dataset.liveView='settings';modal.dataset.stale=String(phone.unavailable);
}
function article(i){
 const t=tips[i],saved=x.favorites.includes(i);
 const k=({수면:'sleep',활동:'steps',수분:'water'})[t[1]];
 const related=!journal&&k&&amount(x,k,day)!=null?action('stats:'+k,dayLabel(day)+' '+M[k].name+' 추이 보기','soft wide'):'';
 show(t[1],`<article class="read"><h2>${t[2]}</h2><p>${t[3]}</p><a href="${t[5]}" target="_blank" rel="noreferrer noopener">${t[4]} 원문</a></article>${action('favorite:'+i,ic('save',19,saved)+(saved?'저장 취소':'글 저장하기'),'accent wide')}${related}`);
}
function weekly(){
 const last=insights(x,day);
 const sums=last.map(({mean,change,k,count})=>{
  const msg=change==null?count+'일 기록':change===0?'지난 7일과 같아요':val(k,Math.abs(change),true)+(change>0?' 증가':' 감소');
  return reportRow(k,mean,msg,7);
 }).join('');
 show('일주일 건강 요약',action('monthReport','최근 30일 비교','soft wide')+`<p class="lead">${dayLabel(shift(day,-6))}부터 ${dayLabel(day)}까지 기록한 날의 평균이에요.</p>${sums||blank('이 기간에 기록이 없어요.')}<p class="note">두 주 모두 빠짐없이 기록했을 때만 지난주와 비교해요.</p>${care?.summary()||''}`);
 modal.dataset.liveView='week';
}
function agenda(){
 let list='';
 for(let i=0;i<7;i++){const dt=shift(current,i);list+=items(x,dt).filter(e=>!e.done.includes(dt)).map(e=>eventRow(e,dt,true)).join('')+externalAt(dt).map(e=>externalRow(e,dt,true)).join('')}
 const low=care?.stockInfo(x,current)||'';
 const linked=calendars.calendars.length>0||phoneEvents();
 show('다가오는 일정',`<p class="note">오늘부터 7일 동안 남은 일정이에요.${linked?' 불러온 일정은 원래 달력에서 수정·삭제해요.':''}</p>${low}${list||blank('예정된 일정이 없어요.')}${care?.medicationLink()||''}${action('calendars',ic('calendar',19)+'일정 연동','soft wide')}${action('nav3','달력 보기','accent wide')}`);
}
function calendarSources(){
 const supported=typeof window.lifetimeDevice?.calendar==='function';
 const granted=phone.calendar?.granted===true;
 const googleCals=calendars.calendars.filter(c=>c.source==='google');
 const files=calendars.calendars.filter(c=>c.source==='ics');
 const row=c=>`<div class="calRow"><span><b>${safe(c.name)}</b><small>${c.events.length}개 일정</small></span>${action('calRemove:'+c.id,'지우기','soft tiny')}</div>`;
 const phoneBox=supported
  ? `<p class="note">${granted?'휴대폰에 동기화된 삼성·구글 달력 일정을 이 화면에서 읽어요.':'달력 읽기 권한을 허용하면 휴대폰 달력 일정을 함께 보여 드려요.'}</p>${granted?action('calPhone',phoneCal?'휴대폰 달력 끄기':'휴대폰 달력 켜기',phoneCal?'soft wide':'accent wide'):deviceButton('휴대폰 달력 권한 허용','accent wide')}`
  : `<p class="note">안드로이드 오쭈다 건강노트 앱에서 휴대폰 달력을 불러올 수 있어요. 웹에서는 아래 파일 가져오기를 이용해 주세요.</p>${deviceButton('휴대폰에서 달력 연결','soft wide')}`;
 const googleBox=googleReady()
  ? `${googleCals.length?googleCals.map(row).join(''):'<p class="note">연결한 구글 캘린더가 없어요.</p>'}
    <div class="inlineActions">${action('calGoogle',googleCals.length?'다른 구글 계정으로 연결':'구글 캘린더 연결','accent')}${googleCals.length?action('calGoogleSync','새로고침','soft'):''}</div>
    ${googleCals.length?action('calGoogleOff','구글 연결 해제','danger wide'):''}`
  : `<p class="note">구글 캘린더 직접 연결은 아직 준비 중이에요. 지금은 구글 캘린더에서 내보낸 .ics 파일을 아래에서 가져오면 같은 일정을 볼 수 있어요.</p>`;
 show('일정 연동',`<div class="calSources">
 <section><h3>${ic('calendar',18)}휴대폰 달력</h3>${phoneBox}</section>
 <section><h3>${ic('bell',18)}구글 캘린더</h3>${googleBox}</section>
 <section><h3>${ic('doc',18)}파일에서 가져오기</h3><p class="note">삼성 캘린더·구글 캘린더에서 내보낸 .ics 파일을 불러와요. 반복 일정과 종일 일정도 규칙에 맞춰 표시해요.</p>${files.map(row).join('')}${action('calPickIcs',ic('plus',18)+'캘린더 파일(.ics) 가져오기','soft wide')}<input id="calendarFile" type="file" hidden accept=".ics,text/calendar,text/x-vcalendar"></section>
 <p class="note">불러온 일정은 이 브라우저에서 읽기만 해요. 원래 달력을 바꾸지 않고, 일정 수정·삭제는 원래 달력에서 해요. 휴대폰 달력 일정은 이 화면에만 보이고 어디에도 저장하지 않아요.</p></div>`);
}
async function readCalendarFile(file){
 if(!file)return;
 try{
  if(file.size>4*1024*1024)throw Error('4MB 이하 .ics 파일로 선택해 주세요.');
  const parsed=parseIcs(decodeCalendar(await file.arrayBuffer()));
  pendingCalendars=parsed;
  const total=parsed.reduce((n,c)=>n+c.events.length,0);
  show('캘린더 가져오기',`<div class="calImport"><p class="lead">${parsed.length}개 달력 · 일정 ${total}개</p>
  <ul class="routeNotes">${parsed.map(c=>`<li>${safe(c.name)} · ${c.events.length}개</li>`).join('')}</ul>
  <p class="note">이 브라우저에만 저장하고 원본 파일은 전송하지 않아요. 같은 이름의 달력을 다시 가져오면 이전에 가져온 복사본과 바뀌어요.</p>
  <div class="formBtns">${action('calendars','돌아가기','soft')}${total?action('calImport','가져오기','accent'):''}</div></div>`);
 }catch(error){flash(error.message||'파일을 읽을 수 없어요.');calendarSources()}
}
function importCalendars(){
 if(!pendingCalendars)return;
 const names=[];
 for(const calendar of pendingCalendars)if(addCalendar(calendars,{source:'ics',name:calendar.name,events:calendar.events}))names.push(calendar.name);
 pendingCalendars=null;
 if(!names.length){flash('가져올 일정이 없어요.');calendarSources();return}
 if(!saveState(calendars)){calendars=loadState();flash('이 브라우저에 저장할 수 없어요. 저장 공간을 확인해 주세요.');calendarSources();return}
 done(names.length+'개 달력을 가져왔어요.');
}
let calendarSyncing=false,lastGoogleSync=0;
async function googleSync(){
 const access=await googleToken(true);
 const from=shift(today(),-31),to=shift(today(),92);
 const list=await googleEvents(access,new Date(from+'T00:00:00+09:00').toISOString(),new Date(to+'T00:00:00+09:00').toISOString());
 for(const calendar of list)addCalendar(calendars,{source:'google',name:calendar.name,events:calendar.events.map(e=>({title:e.title,date:e.date,time:e.time,endTime:e.endTime,allDay:e.allDay,recur:null,skip:[]}))});
 const names=new Set(list.map(c=>c.name));
 calendars.calendars=calendars.calendars.filter(c=>c.source!=='google'||names.has(c.name));
 if(!saveState(calendars)){calendars=loadState();throw Error('storage_full')}
 lastGoogleSync=Date.now();
 return list.length;
}
async function autoCalendar(){
 if(document.hidden||calendarSyncing||!googleConnected()||!calendars.calendars.some(c=>c.source==='google')||Date.now()-lastGoogleSync<300000)return;
 calendarSyncing=true;lastGoogleSync=Date.now();
 try{await googleSync();render()}catch{/* keep the previously imported read-only calendar */}
 finally{calendarSyncing=false;}
}
async function googleConnect(){
 flash('구글 계정 연결을 확인하고 있어요.');
 try{
  await googleToken(false);
  const count=await googleSync();
  calendarSources();
  flash(count?'구글 달력 '+count+'개를 불러왔어요.':'표시할 구글 일정이 없어요.');
 }catch(error){calendarSources();flash(googleError(error))}
}
async function googleRefresh(){
 try{
  const count=await googleSync();
  calendarSources();
  flash(count?'구글 달력 '+count+'개를 새로 고쳤어요.':'표시할 구글 일정이 없어요.');
 }catch(error){flash(googleError(error))}
}
async function googleOff(){
 await googleDisconnect();
 calendars.calendars=calendars.calendars.filter(c=>c.source!=='google');
 saveState(calendars);calendarSources();flash('구글 캘린더 연결을 해제했어요.');
}
function phoneCalendar(){
 phoneCal=!phoneCal;write('calendarPhone',phoneCal);calendarSources();render();
 if(phoneCal)phone.refreshCalendar?.();
 flash(phoneCal?'휴대폰 달력 일정을 함께 표시해요.':'휴대폰 달력 일정을 숨겼어요.');
}
function confirm(title,message,cta,act){
 show(title,`<p class="lead">${message}</p><div class="formBtns">${action('close','취소','soft')}${action(act,cta,'danger')}</div>`);
}
function clocksetup(){move(5);instrument.openBirth()}
function stepControl(){
 if(phone.enabled)return deviceButton(stepStatus(),'soft wide stepAction', phone.unavailable||phone.walking?'':'walk');
 return action('stepsSetup',ic('steps',19)+' '+stepStatus(),'soft wide stepAction');
}
function stepSetup(){
 if(phone.enabled){
  show('만보기','<p class="lead">권한을 허용하면 자동으로 걸음을 기록해요.</p><p class="note">헬스 커넥트에서 읽은 걸음은 센서와 한 합계로 표시해요. 화면을 꺼도 측정해요.</p>'+deviceButton('휴대폰 만보기 확인','accent wide','walk'));
  return;
 }

 show('만보기','<p class="lead">휴대폰의 움직임으로 걸음을 추정해요.</p><p class="note">브라우저는 화면이 보일 때만 측정할 수 있어요. 권한을 한 번 허용하면 지원되는 브라우저에서 자동으로 시작해요.</p>'+(motion.active?'<p class="note">자동 측정 중</p>'+(journal?action('stopSteps','측정 중지','soft wide'):''):action('startSteps','동작 센서 허용','accent wide'))+action('logSteps','오늘 걸음 수 직접 입력','soft wide stepAction'));
}
function metric(k){
 show(M[k].name+' · '+dayLabel(day),summary(k)+tools.panel(k)+(k==='steps'&&day===current?stepControl():'')+action('stats:'+k,'기간별 변화 보기','soft wide'));
 if(k==='steps'||k==='sleep')modal.dataset.liveView=k;
}
function refreshStepSheet(){
 if(!modal.open)return;
 if(modal.dataset.liveView==='sleep'){
  const panel=modal.querySelector('.metricSummary');
  if(panel)panel.outerHTML=summary('sleep');
  const pattern=modal.querySelector('.sleepPattern');
  if(pattern){
   const next=tools.panel('sleep');
   if(next!==pattern.outerHTML)pattern.outerHTML=next;
  }
 }
 if(modal.dataset.liveView==='steps'){
  const summaryNode=modal.querySelector('.metricSummary');
  if(summaryNode)summaryNode.outerHTML=summary('steps');
  const control=modal.querySelector('.stepAction');
  if(control)control.outerHTML=stepControl();
 }
 if(['week','month'].includes(modal.dataset.liveView)){
  const y=modal.scrollTop,focused=modal.querySelector(':focus')?.dataset.do;
  if(modal.dataset.liveView==='week')weekly();else monthly();
  if(focused)Array.from(modal.querySelectorAll('[data-do]')).find(el=>el.dataset.do===focused)?.focus({preventScroll:true});
  modal.scrollTop=y;
 }
 if(modal.dataset.liveView==='coach'){
  const q=modal.querySelector('.question')?.textContent||'';
  const next=adviceNow(q);
  const reply=modal.querySelector('.reply');
  if(reply){reply.querySelector('p').textContent=next.line;
   const b=reply.querySelector('button');if(b){b.dataset.do=next.action;b.textContent=next.button;}}
 }
}
function handle(a,btn){
 const [cmd,b,c]=a.split(':');
 if(btn?.closest('.reply')){
  const q=modal.querySelector('.question')?.textContent||'';
  const target=a==='stats:steps'&&q.includes('어제')?shift(current,-1):current;
  if(day!==target){day=target;render()}
 }
 if(tools.handle(cmd,b,c,btn)||care?.handle(cmd,b))return;
 if(/^nav\d$/.test(cmd)){const t=+cmd[3];if(t===0)day=current;move(t);return}
 switch(cmd){
 case 'clock':move(5);break;
 case 'coach':coach();break;
 case 'ask':coach(b);break;
 case 'route':routeView();break;
 case 'routeBack':routeView(routeDate);break;
 case 'routeLive':case 'routeToday':selectRoute(today());break;
 case 'routePrev':selectRoute(shift(routeDate,-1));break;
 case 'routeNext':selectRoute(shift(routeDate,1));break;
 case 'fitRoute':mapObject?.fit();break;
 case 'mapType':roadPrompt();break;
 case 'roads':roadLayer=true;routeView(routeDate);break;
 case 'gpsPrompt':startPrompt();break;
 case 'startGPS':toPersonal();watchStart();break;
 case 'stopGPS':stopWatch();render();routeView(routeDate,'위치 기록을 마쳤어요.');break;
 case 'pickGpx':$('#trackFile').click();break;
 case 'routeCancelImport':pendingTracks=null;routeView(routeDate);break;
 case 'importGpx':importRoutes();break;
 case 'eraseTrack':releaseMap();confirm('이동 경로 삭제',dayLabel(routeDate)+'에 저장한 위치와 시각을 모두 지울까요? 이 날짜의 건강 기록은 남아요.','삭제','eraseTrackOK');break;
 case 'eraseTrackOK':if(!example&&routeDate&&putRoute(routeDate,[])){render();modal.close();flash('이날 경로를 삭제했어요.')}else routeView(routeDate,'삭제하지 못했어요.');break;

 case 'close':modal.close();break;
 case 'agenda':agenda();break;
 case 'calendars':calendarSources();break;
 case 'calPickIcs':$('#calendarFile')?.click();break;
 case 'calImport':importCalendars();break;
 case 'calRemove':if(removeCalendar(calendars,b)&&saveState(calendars)){calendarSources();flash('달력을 지웠어요.')}else flash('지우지 못했어요.');break;
 case 'calGoogle':googleConnect();break;
 case 'calGoogleSync':googleRefresh();break;
 case 'calGoogleOff':googleOff();break;
 case 'calPhone':phoneCalendar();break;
 case 'monthReport':monthly();break;
 case 'playRoute':playRoute();break;
 case 'week':weekly();break;
 case 'today':day=current;render();break;
 case 'day':day=b;render();break;
 case 'pickday':show('기록 날짜 선택',form('date',dateinput('날짜','d',day),'보기',action('dateNow','오늘','soft')));break;
 case 'dateNow':day=current;modal.close();render();break;
 case 'month':{let m=dateOf(day.slice(0,7)+'-01');m.setUTCMonth(m.getUTCMonth()+Number(b));const d=keyOf(m);if(d>='1900-01-01'&&d<='2200-12-01')day=d;render();break}
 case 'metric':metric(b);break;
 case 'goals':goals();break;
 case 'measure':measure=b;render();break;
 case 'range':range=Number(b);render();break;
 case 'trend':range=Number(c);measure=b;move(1);break;
 case 'stats':measure=b;move(1);break;
 case 'bar':day=c;measure=b;move(1);break;
 case 'add':show('건강 기록 추가',categoryGrid());break;
 case 'log':addLog(b);break;
 case 'edit':{const item=x.entries.find(i=>i.id===b);if(item)addLog(item.k,item,item.d);break}
 case 'water':{
   const prev=rows(x,'water',day).at(-1),v=(prev?.v||0)+200;if(v>M.water.max){addLog('water');break}
   const added={id:prev?.id||id(),k:'water',d:day,v,tm:nowTime(),note:prev?.note||''};
   waterUndo={day,before:prev?{...prev}:null,after:{...added}};
   saveEntry(x,added);done('물 200 mL를 더했어요.');break}
 case 'undoWater':{
   const undo=waterUndo;waterUndo=null;
   const entry=undo&&x.entries.find(i=>i.id===undo.after.id);
   if(!undo||undo.day!==day||!entry||['k','d','v','tm','note'].some(k=>(entry[k]||'')!==(undo.after[k]||''))){render();flash('기록이 변경되어 취소하지 못했어요.');break;}
   if(undo.before)saveEntry(x,undo.before);else x.entries=x.entries.filter(i=>i.id!==entry.id);
   done('직전 물 기록을 취소했어요.');break}
 case 'increase':{const input=modal.querySelector('[name=v]');input.value=Number(input.value)+Number(b);break}
 case 'eventadd':editEvent();break;
 case 'event':editEvent(x.events.find(i=>i.id===b));break;
 case 'mark':{
   const checked=mark(x,b,c);
   if(modal.open){persist();render();care&&modal.querySelector(".medSheet")?care.meds():agenda()}else done(checked?'완료했어요. 한 번 더 누르면 취소돼요.':'완료 표시를 취소했어요.');break}
 case 'hideSleep':x.hiddenSleep=[...(x.hiddenSleep||[]),b].slice(-90);done('추정 기록을 숨겼어요.');break;
 case 'deleteEntry':confirm('기록 삭제','선택한 기록을 지울까요?','삭제','removeEntry:'+b);break;
 case 'deleteEvent':confirm('일정 삭제',x.events.find(i=>i.id===b)?.repeat?'이 반복 일정과 완료 기록이 모두 삭제돼요.':'선택한 일정을 지울까요?','삭제','removeEvent:'+b);break;
 case 'removeEntry':x.entries=x.entries.filter(i=>i.id!==b);done('기록을 삭제했어요.');break;
 case 'removeEvent':x.events=x.events.filter(i=>i.id!==b);done('일정을 삭제했어요.');break;
 case 'article':article(+b);break;
 case 'save':case 'favorite':{const i=+b;x.favorites=x.favorites.includes(i)?x.favorites.filter(j=>j!==i):[...x.favorites,i];persist();render();if(cmd==='favorite')article(i);break}
 case 'alltips':onlySaved=false;render();break;
 case 'favorites':onlySaved=true;render();break;
 case 'clocksetup':clocksetup();break;
 case 'unset':confirm('시계 지우기','생년월일, 태어난 시각, 시계에 입력한 생활 정보를 지울까요? 다른 건강 기록은 유지돼요.','지우기','removeBirth');break;
 case 'removeBirth':if(!instrument.reset()){flash('시계 설정을 지우지 못했어요.');return}done('시계 설정을 지웠어요.');break;
 case 'cycleSettings':show('생리 주기',form('cycle',tools.cycleFields(null,false)));break;
 case 'settings':settings();break;
 case 'toggleSteps':stepSetup();break;
 case 'toggleGps':if(routeActive()){stopWatch();flash('위치 경로 기록을 껐어요.');render();settings();}else{day=current;watchStart();settings();}break;
 case 'stepsSetup':stepSetup();break;
 case 'logSteps':day=current;addLog('steps');break;
 case 'startSteps':modal.close();if(!phone.enabled)motion.start().then(ok=>{if(ok)write('motionAllowed',true);render();});break;
 case 'stopSteps':motion.stop();write('motionAllowed',false);if(modal.open)modal.close();render();break;
 case 'theme':dark=!dark;write('dark',dark);render();settings();break;
 case 'wipe':confirm(example?'예시 초기화':'내 기록 삭제',example?'시작할 때의 예시 기록으로 되돌릴까요?':'이 화면의 일지와 일정, 일정 연동, 시계 설정, 공용 이동 경로를 삭제해요. 삭제한 내용은 복구할 수 없어요.',example?'초기화':'모두 삭제','wipeOK');break;
 case 'wipeOK':
  tools.stop();motion.stop();write('motionAllowed',false);stopWatch();
  if(!eraseRoutes()||!instrument.reset()){modal.close();flash('일부 기록을 지우지 못했어요. 저장 권한을 확인해 주세요.');return}
  try{if(journal)localStorage.removeItem(storeKey+'my');else localStorage.setItem(storeKey+'my',JSON.stringify(initial()))}
  catch{flash('저장 권한을 확인해 주세요.');return}
  calendars={v:1,calendars:[]};saveState(calendars);phoneCal=false;write('calendarPhone',false);
  personal=initial();x=personal;day=current;active=0;done('기록을 삭제했어요.');break;
 }
}
document.addEventListener('click',e=>{const btn=e.target.closest('[data-do]');if(btn)handle(btn.dataset.do,btn)});
modal.addEventListener('change',e=>{
 const f=e.target.form;if(!f)return;
 if(f.dataset.form==='event'){
  care?.change(f);$('#repeatUntil').hidden=!f.elements.repeat.checked;
  f.elements.until.disabled=$('#repeatUntil').hidden;
 }
});
modal.addEventListener('input',e=>{
 const f=e.target.form;
 f?.querySelectorAll('input').forEach(n=>n.setCustomValidity(''));
 tools.refresh(f,e.target);
});
modal.addEventListener('submit',e=>{
 e.preventDefault();const f=e.target,q=Object.fromEntries(new FormData(f)),code=f.dataset.id;
 function warn(name,msg){const input=f.elements[name];input.setCustomValidity(msg);input.reportValidity()}
 switch(f.dataset.form){
 case 'ask':coach(q.q.trim());return;
 case 'date':day=q.d;modal.close();render();return;
 case 'goals':for(const k of tracked)x.goals[k]=+q[k];break;
 case 'entry':{
  const k=f.dataset.k;if(!Object.hasOwn(M,k))return;const o=M[k];let v=o.items?q.v:+q.v;
  if(k==='water'&&waterConflict(f))return;
  const details=tools.collect(f,q,x.entries.find(i=>i.id===code),warn);if(!details)return;
  const value=care?.customValue(k,q,warn);if(value===null)return;if(value!==undefined)v=value;
  if(o.total&&rows(x,k,q.d).some(z=>z.id!==code))return warn('d','이 날짜에 이미 기록이 있어요. 기존 기록을 수정해 주세요.');
  if(k==='cycle'){x.cycle=+q.cycle;x.useCycles=!!q.useCycles}
  saveEntry(x,{id:code?.startsWith('estimate-')?id():code||id(),k,d:q.d,tm:q.tm,note:q.note.trim(),v,...details});day=q.d;break}
 case 'event':{
  if(!Object.hasOwn(E,q.k))return;
  if(!q.title.trim())return warn('title','일정 이름을 입력해 주세요.');
  const repeat=!!q.repeat,until=repeat?(q.until||''):'';
  if(until&&until<q.d)return warn('until','종료일은 시작일보다 빠를 수 없어요.');
  const old=x.events.find(i=>i.id===code),event={id:code||id(),k:q.k,title:q.title.trim(),tm:q.tm,d:q.d,repeat,until,done:old?.done.filter(d=>d===q.d||repeat&&d>=q.d&&(!until||d<=until))||[]};
  care?.decorate(event,q,old);
  x.events=x.events.filter(i=>i.id!==code);x.events.push(event);
  if(!code||q.d!==old?.d){day=q.d;if(day>current)active=3}break}
 case 'cycle':x.cycle=+q.cycle;x.useCycles=!!q.useCycles;break;
 }
 done(example?'예시 기록에 반영했어요.':'이 브라우저에 저장했어요.');
});
function refreshDay(){
 const d=today();
 if(current!==d){if(day===current&&!modal.querySelector('form[data-form=entry]'))day=d;current=d;render();refreshStepSheet()}
 care?.refreshBanner();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshDay();autoCalendar();if(active===0)updateLifeCard(instrument?.card)}});
setInterval(autoCalendar,60000);
setInterval(refreshDay,30000);
if(!instrument)throw new Error('Clock unavailable');
instrument.onCard?.(info=>{if(!document.hidden&&active===0)updateLifeCard(info)});
setInterval(()=>{if(!document.hidden&&active===0)updateLifeCard(instrument?.card)},1000);
mount(instrument,render).then(()=>{
 appReady=true;if(phone.connected)render();
 if(!phone.enabled&&read('motionAllowed',false))motion.start(false).then(()=>render());
});
window.addEventListener('storage',e=>{
 if(e.key!==null && e.key!==storeKey+'my')return;
 const fresh=profile();
 if(!fresh||!Array.isArray(fresh.entries)||!Array.isArray(fresh.events)||!fresh.goals)return;
 x=personal=fresh;
 render();refreshStepSheet();
});

}
