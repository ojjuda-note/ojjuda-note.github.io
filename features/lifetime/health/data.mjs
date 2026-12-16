import {getAverageLengthOfCycle} from './vendor/peri.mjs?v=1';
export const pad = n=>String(n).padStart(2,'0');
export const dayname=['일','월','화','수','목','금','토'];
export const dateOf=d=>new Date(d+'T00:00:00Z');
export const keyOf=t=>new Date(+t).toISOString().slice(0,10);
export const shift=(d,i)=>keyOf(+dateOf(d)+i*86400000);
export const dayDiff=(a,b)=>Math.round((dateOf(a)-dateOf(b))/86400000);
export const today=()=>keyOf(Date.now()+32400000);
export const weekday=d=>dayname[dateOf(d).getUTCDay()];
export const dayLabel=d=>+d.slice(5,7)+'월 '+ +d.slice(8)+'일';
export const shortDate=d=>+d.slice(5,7)+'.'+pad(+d.slice(8));
export const fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2});
export const id=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
export const M={
 steps:{name:'걸음 수',icon:'steps',unit:'걸음',color:'var(--gold)',total:true,max:200000},
 sleep:{name:'수면',icon:'moon',unit:'분',color:'var(--purple)',total:true,max:1440},
 workout:{name:'운동',icon:'fire',unit:'분',color:'var(--orange)',total:true,max:1440},
 water:{name:'수분',icon:'drop',unit:'mL',color:'var(--blue)',total:true,max:25000},
 weight:{name:'체중',icon:'scale',unit:'kg',color:'var(--green)',decimal:true,max:750},
 bp:{name:'혈압',icon:'pulse',unit:'mmHg',color:'var(--red)',max:400},
 sugar:{name:'혈당',icon:'drop',unit:'mg/dL',color:'var(--orange)',max:1500},
 pulse:{name:'심박수',icon:'heart',unit:'bpm',color:'var(--red)',max:350},
 cycle:{name:'생리',icon:'flower',color:'var(--pink)',items:['시작','종료','통증','기타']},
 meal:{name:'식사',icon:'fork',color:'var(--green)',items:['아침','점심','저녁','간식']},
 mood:{name:'기분',icon:'smile',color:'var(--purple)',items:['아주 좋아요','좋아요','보통이에요','지쳤어요','힘들어요']},
 symptom:{name:'증상',icon:'medical',color:'var(--red)',items:['두통','피로','복통','어지럼','기타']},
 alcohol:{name:'음주',icon:'cup',unit:'잔',color:'var(--gold)',decimal:true,max:200},
 smoking:{name:'흡연',icon:'wind',unit:'개비',color:'var(--green)',max:300},
 caffeine:{name:'카페인 음료',icon:'coffee',unit:'잔',color:'var(--orange)',decimal:true,max:100},
 checkup:{name:'검진 메모',icon:'doc',color:'var(--blue)',items:['일반검진','암검진','구강검진','기타']}
};
export const E={
 med:{name:'복약',icon:'pill',color:'var(--purple)'},
 hospital:{name:'병원',icon:'medical',color:'var(--blue)'},
 checkup:{name:'건강검진',icon:'doc',color:'var(--green)'},
 vaccine:{name:'예방접종',icon:'shield',color:'var(--pink)'},
 walk:{name:'운동',icon:'steps',color:'var(--orange)'},
 sleep:{name:'취침',icon:'moon',color:'var(--purple)'},
 task:{name:'기타',icon:'calendar',color:'var(--gold)'}
};
export const tracked=['steps','sleep','workout','water'];
export const initial=()=>({entries:[],events:[],goals:{steps:8000,sleep:480,workout:45,water:2000},favorites:[],birth:'',birthTime:'',cycle:28});
export function demo(d){
 const x=initial();
 x.birth=(+d.slice(0,4)-34)+'-05-12';
 const sets=[
 [6530,5074,8136,7812,4732,6493,4386,6314,8265,4990,5246,6087,4079,5733,7565,6896,4489,8104,6339,4691,7772,5918,6932,8351,4650,6230,9312,7491,8025,6842],
 [380,403,458,369,412,498,392,472,400,395,465,498,432,416,501,430,389,469,492,360,398,437,411,417,392,471,420,427,459,442],
 [23,35,47,39,24,35,33,45,27,26,54,48,24,11,35,27,29,48,52,36,44,26,39,22,34,19,29,48,25,38],
 [950,1250,1750,1800,900,970,1200,1050,950,1400,1500,1450,1600,1300,1100,1200,1300,1450,1700,1500,1150,1500,1800,950,1350,1450,1100,1650,1250,1400]];
 tracked.forEach((k,j)=>sets[j].forEach((v,i)=>x.entries.push({id:id(),k,v,d:shift(d,i-29),note:'',tm:['15:40','07:22','13:10','15:00'][j]})));
 const add=(k,title,tm,offset,repeat,done=[],stock=0)=>x.events.push({id:id(),k,title,tm,d:shift(d,offset),repeat,done:done.map(n=>shift(d,n)),stock});
 add('med','아침 약 복용','08:30',-2,true,[-2,-1,0],10);
 add('walk','가볍게 산책하기','17:30',0,false);
 add('hospital','치과 정기 검진','18:00',0,false);
 add('sleep','취침 준비','23:00',-1,true,[-1]);
 add('checkup','건강검진 예약','10:00',4,false);
 add('vaccine','예방접종 상담','14:00',9,false);
 add('hospital','정기 진료','16:30',-5,false,[-5]);
 return x;
}
export function rows(x,k,d){return x.entries.filter(i=>i.k===k&&i.d===d)}
const deviceDays=new WeakMap();
export function setDeviceDays(x,days){deviceDays.set(x,days)}
export function amount(x,k,d){
 if(k==='steps'&&deviceDays.get(x)?.[d])return deviceDays.get(x)[d].v;
 return rows(x,k,d).at(-1)?.v??null;
}
export function numbers(x,k,d,len){return Array.from({length:len},(_,i)=>{const dt=shift(d,i+1-len);return {d:dt,v:amount(x,k,dt)}})}
export function avg(arr){const s=arr.filter(i=>i.v!=null);return s.length?Math.round(s.reduce((a,b)=>a+b.v,0)/s.length):null}
export function saveEntry(x,item){
 x.entries=x.entries.filter(i=>i.id!==item.id&&!(M[item.k].total&&i.d===item.d&&i.k===item.k));
 x.entries.push(item);
}
export function items(x,d){return x.events.filter(i=>(i.d===d||i.repeat&&i.d<=d)&&(!i.until||d<=i.until)).sort((a,b)=>a.tm.localeCompare(b.tm))}
export function mark(x,eventID,d,stamp=Date.now()){
 const event=items(x,d).find(i=>i.id===eventID);if(!event)return;
 const done=event.done;const idx=done.indexOf(d);
 if(idx===-1)done.push(d);else done.splice(idx,1);
 if(event.k==='med'){
  event.doneAt??={};
  if(idx===-1)event.doneAt[d]=stamp;else delete event.doneAt[d];
 }
 return idx===-1;
}
export function cycleInfo(x){
 const starts=[...new Set(x.entries.filter(i=>i.k==='cycle'&&i.v==='시작').map(i=>i.d))].sort().reverse().slice(0,7);
 const complete=starts.slice(1).map((d,i)=>({cycleLength:dayDiff(starts[i],d)}));
 const use=!!x.useCycles&&complete.length>=2;
 const days=use?getAverageLengthOfCycle([{cycleLength:0},...complete],7):x.cycle;
 return {date:starts.length?shift(starts[0],days):'',days,use,count:complete.length};
}
export const cycleDate=x=>cycleInfo(x).date;
export const tips=[
 ['moon','수면','잠들기 30분 전, 화면 끄기','잠자리에 들기 30분 전에는 휴대폰과 TV를 꺼 보세요. 주말에도 일어나는 시간을 비슷하게 맞춰 보세요.','미국 질병통제예방센터 · 수면','https://www.cdc.gov/sleep/about/index.html','var(--purple)'],
 ['steps','활동','잠깐의 움직임도 운동이 돼요','오래 앉아 있었다면 편안한 만큼 몸을 움직여 보세요. 한 번에 길게 운동하기 어렵다면 짧게 나눠 걸어도 좋아요.','세계보건기구 · 신체 활동','https://www.who.int/news-room/fact-sheets/detail/physical-activity','var(--green)'],
 ['fork','식사','주스 대신 과일 한 조각','과일주스는 설탕을 따로 넣지 않아도 당분이 많을 수 있어요. 오늘 간식은 과일을 그대로 먹어 보는 건 어떨까요?','세계보건기구 · 건강한 식사','https://www.who.int/news-room/fact-sheets/detail/healthy-diet','var(--orange)'],
 ['drop','위생','손을 씻을 때는 20초 이상','비누 거품을 내고 손등과 손가락 사이, 손톱 밑까지 20초 이상 문지르세요. 깨끗한 흐르는 물로 헹군 뒤 잘 말려 주세요.','미국 질병통제예방센터 · 손 씻기','https://www.cdc.gov/clean-hands/about/index.html','var(--blue)'],
 ['coffee','수면','오후 커피 한 잔 바꿔 보기','밤에 잠들기 어렵다면 오후와 저녁에는 카페인이 없는 음료를 골라 보세요. 카페인 음료를 마신 시간과 취침 시간을 같이 기록해 보세요.','미국 질병통제예방센터 · 수면','https://www.cdc.gov/sleep/about/index.html','var(--purple)'],
 ['heart','식사','한 끼에 콩이나 현미 더하기','통곡물, 채소, 과일, 콩류는 식이섬유를 섭취하는 데 도움이 됩니다. 평소 먹는 밥에 콩이나 현미를 조금 더해 보세요.','세계보건기구 · 건강한 식사','https://www.who.int/news-room/fact-sheets/detail/healthy-diet','var(--red)']
];

export function stockNotes(x,dt){
 return x.events.filter(i=>i.k==='med'&&i.stock&&i.repeat&&i.d<=dt&&(!i.until||i.until>=dt)).flatMap(i=>{
  const doses=Math.max(0,i.stock-i.done.filter(d=>d<=dt).length);
  const gap=shift(dt,doses+Number(i.done.includes(dt)));
  if(doses>3||(i.until&&gap>i.until))return [];
  return [{title:i.title,doses,gap}];
 });
}
export function insights(x,end){
 return tracked.flatMap(k=>{
  const arr=numbers(x,k,end,7).filter(i=>i.v!=null),prev=numbers(x,k,shift(end,-7),7).filter(i=>i.v!=null);
  if(!arr.length)return [];
  const mean=avg(arr);
  return [{k,mean,count:arr.length,change:arr.length===7&&prev.length===7?mean-avg(prev):null}];
 });
}
