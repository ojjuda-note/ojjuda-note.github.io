import {mealSummary} from './fitness-stats.mjs?v=20261216-active1';
import {fmt,amount,items,dayLabel,cycleDate,shift,numbers,avg} from './data.mjs?v=20261216-active1';
const sleepText=v=>(Math.floor(v/60)?Math.floor(v/60)+'시간 ':'')+((v%60||!v)?v%60+'분':'');
export function advice(x,d,tm,q=''){
 const text=q.trim().replace(/\s+/g,'');
 const todo=items(x,d).filter(o=>!o.done.includes(d));
 const upcoming=todo.find(o=>o.tm>=tm);
 const steps=amount(x,'steps',d),sleep=amount(x,'sleep',d),water=amount(x,'water',d);
 const missing=Math.max(0,x.goals.steps-(steps||0));
 const info=(line,action,button)=>({line,action,button});
 if(/어제/.test(text)&&/걸음|걸었|걸어|걷기/.test(text)){
  const before=amount(x,'steps',shift(d,-1));
  if(before==null)return info('어제 걸음 기록이 없어서 비교할 수 없어요.','stats:steps','활동 보기');
  return info('어제 '+fmt(before)+'걸음'+(steps==null?'':steps===before?' · 오늘과 같아요.':' · 오늘은 지금까지 '+fmt(Math.abs(steps-before))+'걸음 '+(steps>before?'더':'덜')+' 걸었어요.'),'stats:steps','활동 보기');
 }
 if(/식사|열량|칼로리|음식/.test(text)){
  const s=mealSummary(x,d);
  return s.kcal==null?info('오늘 기록된 열량이 없어요.','log:meal','식사 기록'):
   info('오늘 입력한 열량은 총 '+fmt(s.kcal)+' kcal예요.'+(s.missing?' 열량을 비워 둔 기록 '+s.missing+'건은 뺐어요.':''),'nav2','식사 보기');
 }
 if(/경로|어디|이동|지도/.test(text))return info('오늘 기록한 경로와 이동 거리를 지도에서 확인할 수 있어요.','route','지도 보기');
 if(/생리|월경|주기/.test(text)){
  const next=cycleDate(x);
  return next?info('기록에 따른 다음 생리 예상일은 '+dayLabel(next)+'이에요. 실제 날짜와 다를 수 있어요.','nav3','달력 보기'):
   info('마지막 생리 시작일과 평소 주기를 남겨 주세요.','log:cycle','시작일 기록');
 }
 if(/운동|세트|근력/.test(text)){
  const minutes=amount(x,'workout',d);
  return minutes==null?info('오늘 운동 시간을 기록해 보세요.','log:workout','운동 기록'):
   info('오늘 운동은 총 '+minutes+'분이에요.','stats:workout','운동 보기');
 }
 if(/일정|할일|^오늘$|^다음$/.test(text)||(!text&&todo.length)){
  const e=upcoming||todo[0];
  return e?info((upcoming?'다음 일정은 ':'확인이 필요한 일정 · ')+e.tm+' '+e.title,'agenda','일정 보기'):info('오늘 남아 있는 일정이 없어요.','nav3','달력 보기');
 }
 if(/수면|잠|잤/.test(text)){
  const avgTime=avg(numbers(x,'sleep',d,7));
  return sleep==null?info('오늘 수면 시간이 비어 있어요.','log:sleep','수면 기록'):
   info('오늘 '+sleepText(sleep).trim()+' · 최근 7일 중 기록한 날의 평균은 '+sleepText(avgTime).trim()+'이에요.','stats:sleep','수면 추이');
 }
 if(/수분|물(마|얼|을|몇|섭|$|\?)/.test(text))return info('오늘 마신 물 '+(water==null?'기록이 없어요.':fmt(water)+' mL · 내 목표 '+fmt(x.goals.water)+' mL'),'metric:water','수분 보기');
 if(/걸음|걸었|걸어|만보|걷기/.test(text)||(!text&&steps!=null)){
  return steps==null?info('오늘 걸음 수를 기록하면 목표까지 남은 걸음을 계산해 드려요.','log:steps','걸음 기록'):
   info('오늘 '+fmt(steps)+'걸음 · '+(missing?'목표까지 '+fmt(missing)+'걸음 남았어요.':'목표를 달성했어요.'),'stats:steps','활동 보기');
 }
 if(/주간|이번주|요약|보고서/.test(text)||(!text&&x.entries.length))
  return info('최근 7일의 수면과 활동을 기록한 날 기준으로 비교해 보세요.','week','주간 요약');
 return text?info('오늘 일정, 운동, 수면, 물, 걸음 수, 생리와 경로를 물어보세요.','nav2','기록 보기'):
  info('오늘 챙길 일정이나 건강 기록을 남겨 보세요.','add','기록하기');
}
