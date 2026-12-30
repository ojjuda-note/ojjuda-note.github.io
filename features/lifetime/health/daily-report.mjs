import {amount,shift,items,rows} from './data.mjs?v=20261216-active1';
import {meters,gap} from './route.mjs';

export function report(x,day,len=30){
 return ['sleep','steps','water','workout'].map(k=>{
  function period(end){
   const days=Array.from({length:len},(_,i)=>amount(x,k,shift(end,-i))).filter(Number.isFinite);
   return {count:days.length,mean:days.length?Math.round(days.reduce((a,b)=>a+b,0)/days.length):null,
    hits:days.filter(n=>n>=x.goals[k]).length};
  }
  const a=period(day),b=period(shift(day,-len));
  return {k,...a,change:a.count>=len/2&&b.count>=len/2?a.mean-b.mean:null};
 });
}
export function briefing(x,day,tm,external=[]){
 const morning=tm<'12:00',late=tm>='18:00',parts=[];
 const steps=amount(x,'steps',morning?shift(day,-1):day),sleep=amount(x,'sleep',day);
 const water=amount(x,'water',day);
 const mins=n=>Math.floor(n/60)+'시간 '+n%60+'분';
 if(sleep!=null&&!late){
  const avg=report(x,shift(day,-1),7)[0];
  const delta=sleep-avg.mean;
  parts.push((rows(x,'sleep',day).at(-1)?.estimate?'수면 추정 ':'수면 ')+mins(sleep)+(avg.count>=3&&delta?' · 지난 7일 평균보다 '+Math.abs(delta)+'분 '+(delta>0?'더':'덜')+' 잤어요':''));
 }
 if(steps!=null)parts.push((morning?'어제 ':'오늘 ')+steps.toLocaleString('ko-KR')+'걸음');
 if(!morning&&water!=null)parts.push('물 '+water.toLocaleString('ko-KR')+' mL');
 const next=[...items(x,day).filter(i=>!i.done?.includes(day)),...external].filter(i=>i.tm&&i.tm>=tm&&!i.allDay).sort((a,b)=>a.tm.localeCompare(b.tm))[0];
 if(next)parts.push('다음 일정 '+next.tm);
 return {title:morning?'아침 요약':late?'저녁 요약':'오늘의 기록',parts};
}
export function pace(a,b){
 if(gap(a,b))return 'gap';
 const v=meters(a,b)*1000/(b.t-a.t);
 return v<0.45?'still':v<2.2?'walk':v<5.5?'run':'fast';
}
export function travel(points){
 const totals={still:0,walk:0,run:0,fast:0};
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],k=pace(a,b);
  if(k!=='gap')totals[k]+=b.t-a.t;
 }
 return totals;
}
