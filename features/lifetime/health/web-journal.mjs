import {shortDate,shift,dayLabel,numbers,avg,items,tracked} from './data.mjs?v=20261216-active1';
import {timeInKorea} from './route.mjs';
import {alarmCalendar,medDays,medDue,stockNotes} from './journal.mjs?v=20261216-active1';
import {start} from './dashboard-ui.mjs?v=20270101-independent2';

// This entry point belongs to /lifetime-journal/ only. It is outside the
// Android app links and does not import the native channel bootstrap.
const records={
 bp:{name:'혈압',icon:'pulse',unit:'mmHg',color:'var(--red)',max:400},
 sugar:{name:'혈당',icon:'drop',unit:'mg/dL',color:'var(--orange)',max:1500},
 pulse:{name:'심박수',icon:'heart',unit:'bpm',color:'var(--red)',max:350},
 mood:{name:'기분',icon:'smile',color:'var(--purple)',items:['아주 좋아요','좋아요','보통이에요','지쳤어요','힘들어요']},
 symptom:{name:'증상',icon:'medical',color:'var(--red)',items:['두통','피로','복통','어지럼','기타']},
 checkup:{name:'검진 메모',icon:'doc',color:'var(--blue)',items:['일반검진','암검진','구강검진','기타']},
 alcohol:{name:'음주',icon:'cup',unit:'잔',color:'var(--gold)',decimal:true,max:200},
 smoking:{name:'흡연',icon:'wind',unit:'개비',color:'var(--green)',max:300},
 caffeine:{name:'카페인 음료',icon:'coffee',unit:'잔',color:'var(--orange)',decimal:true,max:100},
};
const events={
 checkup:{name:'건강검진',icon:'doc',color:'var(--green)'},
 med:{name:'복약',icon:'pill',color:'var(--purple)'},
 hospital:{name:'병원',icon:'medical',color:'var(--blue)'},
 vaccine:{name:'예방접종',icon:'shield',color:'var(--pink)'},
};
function create({state,action,show,safe,nowTime,ic,field,numinput,val,M}){
 function answer(x,d,tm,q=''){
  const text=q.trim().replace(/\s+/g,''),stock=stockNotes(x,d)[0];
  const info=(line,action,button)=>({line,action,button});
 if(/치료|진단|복용량|처방|먹어도|아파|질병|약추천/.test(text))
  return info('기록을 함께 살펴볼 수 있어요. 진단이나 약 복용 방법은 의사·약사에게 확인해 주세요.','report','진료용 요약');
 if(/약|복용/.test(text.replace(/예약|요약/g,''))||(!text&&stock)){
  const m=items(x,d).filter(o=>o.k==='med'),count=m.filter(o=>o.done.includes(d)).length;
  const str=stock?'기록상 '+stock.title+'이 '+stock.doses+'회분 남았어요. 실제 남은 양을 확인해 주세요.':
   m.length?'오늘 복약 일정 '+m.length+'건 중 '+count+'건을 완료로 표시했어요.':'오늘 등록한 복약 일정이 없어요.';
  return info(str,'agenda','복약 일정');
 }
 if(/병원|진료|검진|예약|접종/.test(text)){
  for(let i=0;i<=90;i++){
   const date=shift(d,i),found=items(x,date).find(o=>['hospital','checkup','vaccine'].includes(o.k)&&!o.done.includes(date)&&(i||o.tm>=tm));
   if(found)return info(dayLabel(date)+' '+found.tm+' · '+found.title,'event:'+found.id,'일정 확인');
  }
  return info('앞으로 90일간 등록된 병원 일정이 없어요.','eventadd','일정 추가');
 }

  if(text&&!/주기|생리|걸음|식사|열량|수면|잠|운동|경로|수분|물|일정|주간|이번주|요약|보고서|지도/.test(text))return info('오늘 일정, 병원, 복약, 수면, 물, 걸음 수, 생리와 경로를 물어보세요.','nav2','기록 보기');
 }
  function medicationLink() {
    return state().x.events.some((i) => i.k === 'med')
      ? action('meds', ic('pill', 18) + '복약 기록과 알림', 'soft wide medLink')
      : '';
  }
  function meds() {
    const { x, current } = state();
    const list = medDays(x, current),
      events = x.events.filter((i) => i.k === 'med');
    show(
      '복약 기록과 알림',
      `<div class="medSheet"><h3>지난 7일 · 오늘 포함</h3>
   <p class="note">총 ${list.length}건 중 ${list.filter((i) => i.checked).length}건 확인 · 표시 시각은 완료를 누른 때예요.</p>
   ${list
     .map(({ event: i, date, checked, time }) => {
       const late = date < current || i.tm <= nowTime();
       return `<div class="lifeLine"><span><b>${safe(i.title)}</b><small>${shortDate(date)} · ${i.tm}${time ? ' · ' + shortDate(new Date(time + 32400000).toISOString().slice(0, 10)) + ' ' + timeInKorea(time) + ' 확인' : ''}</small></span>
     ${action('mark:' + i.id + ':' + date, checked ? '확인 완료' : late ? '확인 전' : '예정', 'soft tiny', 'aria-pressed="' + checked + '"')}</div>`;
     })
     .join('')}
   <h3>휴대폰 달력에 알림 추가</h3>
   <p class="note">파일을 받아 달력에서 열고 저장하세요. 약 이름 없이 ‘복약 시간’과 일정만 담아요. 달력의 알림·동기화 설정이 적용되며, 이후 변경과 삭제는 달력에서도 따로 해야 해요.</p>
   ${events.map((i) => `<div class="lifeLine"><span><b>${safe(i.title)}</b><small>${shortDate(i.d)} · ${i.tm}${i.repeat ? '부터 매일' : ''}${i.until ? ' · ' + shortDate(i.until) + '까지' : ''}</small></span>${action('alarm:' + i.id, '알림 파일', 'soft tiny')}</div>`).join('')}
   </div>`,
    );
  }
  function exportAlarm(code) {
    const i = state().x.events.find((e) => e.id === code && e.k === 'med');
    if (!i) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([alarmCalendar(i)], { type: 'text/calendar;charset=utf-8' }));
    a.download = 'lifetime-reminder.ics';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function banner() {
    const { x, current } = state(),
      due = medDue(x, current, nowTime());
    return due.length
      ? action(
          'meds',
          ic('pill', 19) + '복약 일정 ' + due.length + '건 확인 전 · ' + due[0].tm + ' 〉',
          'medBanner soft wide',
        )
      : '';
  }
  function refreshBanner() {
    const root = document.getElementById('medNow');
    if (!root) return;
    const html = banner();
    if (root.dataset.last !== html) {
      root.innerHTML = html;
      root.dataset.last = html;
    }
  }
function report(){
 const {x,current,example}=state();
 const first=shift(current,-29);
 const es=x.entries.filter(i=>i.d>=first&&i.d<=current).sort((a,b)=>(b.d+b.tm).localeCompare(a.d+a.tm));
 const meds=x.events.filter(i=>i.k==='med'&&i.d<=current&&(!i.until||i.until>=first));
 show('진료용 요약',`<div class="report">${example?'<b>예시 기록</b>':''}<p>${first} ~ ${current}</p><h3>기록한 날의 평균</h3>
 ${tracked.map(k=>{const data=numbers(x,k,current,30);return `<div class="fact">${M[k].name} · ${data.filter(a=>a.v!=null).length}일<b>${val(k,avg(data))}</b></div>`}).join('')}
 <h3>복약 기록</h3>${meds.map(i=>`<div class="fact">${safe(i.title)}<b>확인 ${i.done.filter(d=>d>=first&&d<=current).length}회</b></div>`).join('')||'<p>등록된 복약 일정이 없어요.</p>'}
 <h3>측정값과 증상</h3>${es.filter(i=>['bp','sugar','pulse','weight','symptom','checkup'].includes(i.k)).map(i=>`<div class="fact"><span>${shortDate(i.d)} ${i.tm} · ${M[i.k].name} ${safe(i.note)}</span><b>${val(i.k,i.v)}</b></div>`).join('')||'<p>관련 기록이 없어요.</p>'}
 <p class="note">직접 입력한 내용이에요. 출력 전에 민감한 정보가 있는지 확인하세요.</p></div>${action('print','인쇄 또는 PDF 저장','accent wide')}`,'printSheet');
}

 function stockInfo(x,current){
 const low=stockNotes(x,current).map(i=>`<div class="noteBox"><b>${safe(i.title)} · ${i.doses}회분 남음</b><br>기록상 매일 한 번 복용하면 ${dayLabel(i.gap)}부터 약이 부족할 수 있어요. 실제 남은 양을 확인하세요.</div>`).join('');
  return low;
 }
 function stockField(i,type){return ` <div id="stock" ${type==='med'?'':'hidden'}>${field('처음 받은 약 (선택, 복용 횟수 기준)',`<input name="stock" type="number" inputmode="numeric" min="1" max="9999" step="1" placeholder="예) 30회분" value="${i?.stock||''}">`)}<p class="note">복용 완료를 누를 때마다 1회분씩 차감해요. 실제 남은 약과 함께 확인하세요. 저장 후 복약 기록에서 달력 알림 파일을 받을 수 있어요.</p></div>`}
 function change(f){
  const input=f.elements.stock;
  input.disabled=input.closest('#stock').hidden=f.elements.k.value!=='med';
 }
 function decorate(event,q,old){
  event.stock=q.k==='med'?Number(q.stock||0):0;
  if(q.k==='med'&&old?.k==='med'&&old.doneAt)event.doneAt=Object.fromEntries(Object.entries(old.doneAt).filter(([d])=>event.done.includes(d)));
 }
 function customField(k,v){
 if(k==='bp'){const parts=String(v).split('/');return `<div class="two">${numinput('수축기 (mmHg)','v',parts[0],1,400)}${numinput('이완기 (mmHg)','v2',parts[1]??'',1,400)}</div>`}
 }
 function customValue(k,q,warn){
  if(k!=='bp')return;
  if(+q.v<+q.v2){warn('v2','수축기와 이완기 값을 다시 확인해 주세요.');return null}
  return q.v+'/'+q.v2;
 }
 function handle(cmd,b){
  switch(cmd){
   case 'meds':meds();break;
   case 'alarm':exportAlarm(b);break;
   case 'report':report();break;
   case 'print':window.print();break;
   default:return false;
  }
  return true;
 }
 return {answer,medicationLink,meds,banner,refreshBanner,stockInfo,stockField,change,decorate,customField,customValue,handle,
  link:()=>action('report','진료용 요약','soft tiny'),
  settings:opt=>opt('report','doc','진료용 요약','최근 30일'),
  summary:()=>action('report','30일 진료용 요약','accent wide'),
  scheduleText:i=>!i.stock?'':i.stock<=i.done.length?' · 남은 횟수 확인':' · '+(i.stock-i.done.length)+'회분 남음'};
}
start({records,events,create,defaultEvent:'hospital',exampleTitle:'예) 치과 정기 검진',questions:['약 남았어?','다음 병원']});
