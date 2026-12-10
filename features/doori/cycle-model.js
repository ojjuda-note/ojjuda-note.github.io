// Civil dates avoid timezone/DST changes in a calendar. Forecasts are estimates, not contraception.
// https://www.nhs.uk/conditions/periods/fertility-in-the-menstrual-cycle/
function dooriCycleDay(value) {
  if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const time=Date.parse(value+'T00:00:00Z');
  if(!Number.isFinite(time) || new Date(time).toISOString().slice(0,10)!==value)return null;
  return time/86400000;
}
function dooriCycleDate(day) {
  if(!Number.isSafeInteger(day))return null;
  const date=new Date(day*86400000);
  if(!Number.isFinite(date.getTime()))return null;
  const value=date.toISOString();
  return /^\d{4}-/.test(value)?value.slice(0,10):null;
}
function dooriCycleToday() {
  const date=new Date();
  return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
}
function dooriCycleForecast(settings, periods, asOf=dooriCycleToday()) {
  const result={next_period_start:null,next_period_end:null,ovulation_date:null,ovulation_from:null,ovulation_to:null,overdue:false,reason:null};
  if(!settings || settings.prediction_enabled!==true)return {...result,reason:'disabled'};
  const cycle=Number(settings.cycle_days),duration=Number(settings.period_days),todayDay=dooriCycleDay(asOf);
  if(!Number.isInteger(cycle)||cycle<15||cycle>90||!Number.isInteger(duration)||duration<1||duration>30||todayDay===null)return {...result,reason:'invalid_settings'};
  const starts=(Array.isArray(periods)?periods:[]).map(record=>dooriCycleDay(record?.start)).filter(day=>day!==null&&day<=todayDay);
  if(!starts.length)return {...result,reason:'no_records'};
  const latest=Math.max(...starts),next=latest+cycle;
  // Do not invent subsequent cycles when the next period has not been recorded.
  return {...result,next_period_start:dooriCycleDate(next),next_period_end:dooriCycleDate(next+duration-1),
    ovulation_date:dooriCycleDate(next-14),ovulation_from:dooriCycleDate(next-16),ovulation_to:dooriCycleDate(next-10),overdue:next<todayDay};
}
function dooriCycleCalendarMarks(person, month, asOf=dooriCycleToday()) {
  if(typeof month!=='string'||!/^\d{4}-\d{2}$/.test(month))return [];
  const from=dooriCycleDay(month+'-01'),todayDay=dooriCycleDay(asOf);
  if(from===null||todayDay===null)return [];
  const monthDate=new Date(from*86400000);
  monthDate.setUTCMonth(monthDate.getUTCMonth()+1,1);
  const to=monthDate.getTime()/86400000-1;
  const marks=new Map();
  function range(start,end,kind,actual=false) {
    const a=dooriCycleDay(start),b=dooriCycleDay(end);
    if(a===null||b===null||a>b||actual&&a>todayDay)return;
    for(let day=Math.max(a,from);day<=Math.min(b,to,actual?todayDay:Infinity);day++) {
      const date=dooriCycleDate(day);marks.set(date+'|'+kind,{date,kind});
    }
  }
  for(const period of Array.isArray(person?.periods)?person.periods:[])range(period?.start,period?.end||period?.start,'period',true);
  for(const record of Array.isArray(person?.intimacy)?person.intimacy:[])range(record?.date,record?.date,'intimacy',true);
  const estimate=dooriCycleForecast(person?.settings,person?.periods,asOf);
  if(!estimate.reason) {
    range(estimate.next_period_start,estimate.next_period_end,'period_expected');
    range(estimate.ovulation_date,estimate.ovulation_date,'ovulation_expected');
  }
  return Array.from(marks.values()).sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind));
}
