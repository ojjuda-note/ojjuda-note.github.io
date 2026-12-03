// Display-only occasions. Civil dates use UTC day numbers, never elapsed local hours.
function dooriOccasionDay(value) {
  if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const time=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===value ? time/86400000 : null;
}
function dooriOccasionDate(day) {
  if(!Number.isSafeInteger(day))return null;
  const date=new Date(day*86400000);
  if(!Number.isFinite(date.getTime()))return null;
  const value=date.toISOString();
  return /^\d{4}-/.test(value)?value.slice(0,10):null;
}
function dooriOccasionMonth(year,monthIndex) {
  if(!Number.isInteger(year)||year<0||year>9999||!Number.isInteger(monthIndex)||monthIndex<0||monthIndex>11)return null;
  const from=String(year).padStart(4,'0')+'-'+String(monthIndex+1).padStart(2,'0')+'-01';
  const day=dooriOccasionDay(from);
  if(day===null)return null;
  const end=new Date(day*86400000);end.setUTCMonth(end.getUTCMonth()+1,0);
  return {from,to:dooriOccasionDate(end.getTime()/86400000)};
}
function dooriOccasionSavedStart({user,pair,snapshot,profile}={}) {
  let start;
  if(user) {
    if(!pair?.id || snapshot?.user?.id!==user.id || snapshot?.pair?.id!==pair.id ||
       snapshot.pair_id!==undefined && snapshot.pair_id!==pair.id)return null;
    start=(Array.isArray(snapshot.records)?snapshot.records:[]).find(row=>row.kind==='settings')?.data?.start;
  } else start=profile?.start;
  return dooriOccasionDay(start)!==null?start:null;
}
function dooriOccasionOrder(a,b) {
  const kinds={anniversary:0,milestone:1,holiday:2,annual:2};
  return a.date.localeCompare(b.date) || Number(!!a.automatic)-Number(!!b.automatic) ||
    (a.time||'').localeCompare(b.time||'') || (kinds[a.occasionKind]??0)-(kinds[b.occasionKind]??0) ||
    String(a.title||'').localeCompare(String(b.title||''),'ko');
}
function dooriOccasions({start,from,to,datedEvents=[]}={}) {
  const first=dooriOccasionDay(from),last=dooriOccasionDay(to),origin=dooriOccasionDay(start);
  if(first===null||last===null||first>last)return [];
  const result=[],seen=new Set();
  const add=(kind,id,title,date,extra={})=>{
    if(dooriOccasionDay(date)===null||date<from||date>to)return;
    const key='auto:'+kind+':'+id+':'+date;
    if(seen.has(key))return;seen.add(key);
    result.push({id:key,title,date,category:'기념일',automatic:true,readOnly:true,remind:'off',occasionKind:kind,...extra});
  };
  if(origin!==null) {
    add('milestone','50','우리 50일',dooriOccasionDate(origin+49));
    const firstHundred=Math.max(100,Math.ceil((first-origin+1)/100)*100);
    for(let count=firstHundred;count<=last-origin+1;count+=100) {
      add('milestone',String(count),'우리 '+count+'일',dooriOccasionDate(origin+count-1));
    }
    const startYear=Number(start.slice(0,4)),monthDay=start.slice(5);
    for(let year=Math.max(startYear+1,Number(from.slice(0,4)));year<=Number(to.slice(0,4));year++) {
      let date=String(year).padStart(4,'0')+'-'+monthDay;
      if(monthDay==='02-29' && dooriOccasionDay(date)===null)date=String(year).padStart(4,'0')+'-02-28';
      add('anniversary',String(year-startYear),'우리 '+(year-startYear)+'주년',date);
    }
  }
  const annual=[['01-01','신정'],['02-14','발렌타인데이'],['03-14','화이트데이'],['05-05','어린이날'],['05-08','어버이날'],['11-11','빼빼로데이'],['12-25','크리스마스']];
  for(let year=Number(from.slice(0,4));year<=Number(to.slice(0,4));year++) {
    for(const [monthDay,title] of annual)add('annual',monthDay,title,String(year).padStart(4,'0')+'-'+monthDay);
  }
  for(const item of Array.isArray(datedEvents)?datedEvents:[]) {
    const title={seollal:'설날',chuseok:'추석'}[item?.theme];
    // start/end describe seasonal icon exposure, not the holiday itself.
    if(title && item.sourceId==='kasi-lunar')add('holiday',item.theme,title,item.eventDate,{sourceUrl:item.sourceUrl||''});
  }
  return result.sort(dooriOccasionOrder);
}
function dooriMergeOccasions(authored,automatic) {
  const sameEvent=event=>event.date+'|'+String(event.title||'').trim().replace(/\s+/g,' ');
  const written=new Set(authored.map(sameEvent));
  return [...authored,...automatic.filter(event=>!written.has(sameEvent(event)))].sort(dooriOccasionOrder);
}

// Only public holiday data is cached. Every personal date is derived from the current room.
let dooriOccasionHolidayRequest=null,dooriOccasionHolidays=[];
function dooriOccasionRoomOpen() {
  return typeof dooriRoomIsOpen==='function' && dooriRoomIsOpen();
}
function dooriOccasionStart() {
  return dooriOccasionSavedStart({user:remote.user,pair:remote.pair,snapshot:remote.snap,profile:state.profile});
}
function dooriLoadOccasionHolidays() {
  if(!dooriOccasionRoomOpen())return null;
  if(dooriOccasionHolidayRequest)return dooriOccasionHolidayRequest;
  dooriOccasionHolidayRequest=(async()=>{
    try {
      const response=await fetch('/shared/app-icons/calendar.json',{
        credentials:'omit',referrerPolicy:'no-referrer',cache:'force-cache',signal:AbortSignal.timeout(7000)
      });
      if(!response.ok)return false;
      const calendar=await response.json();
      dooriOccasionHolidays=(Array.isArray(calendar.datedEvents)?calendar.datedEvents:[]).filter(event=>
        ['seollal','chuseok'].includes(event?.theme) && event.sourceId==='kasi-lunar' && dooriOccasionDay(event.eventDate)!==null);
      if(dooriOccasionHolidays.length && dooriOccasionRoomOpen()) {
        const focused=document.activeElement,owner=page.contains(focused)?page:document.getElementById('dooriUpcomingEvents');
        const restore=owner?.contains(focused) && focused.dataset.action?{action:focused.dataset.action,id:focused.dataset.id}:null;
        if(['home','calendar'].includes(current))render();
        const list=document.getElementById('dooriUpcomingEvents');
        if(list && !sheet.hidden)list.innerHTML=upcoming().map(event=>eventRow(event,true)).join('')||'<p>예정된 일정이 없어요.</p>';
        if(restore)Array.from((owner===page?page:list)?.querySelectorAll('[data-action]')||[])
          .find(control=>control.dataset.action===restore.action && control.dataset.id===restore.id)?.focus({preventScroll:true});
      }
      return true;
    } catch {
      // Fixed-date occasions and relationship milestones also work offline.
      return false;
    }
  })();
  return dooriOccasionHolidayRequest;
}
function dooriAutomaticOccasions(from,to) {
  if(!dooriOccasionRoomOpen())return [];
  void dooriLoadOccasionHolidays();
  return dooriOccasions({start:dooriOccasionStart(),from,to,datedEvents:dooriOccasionHolidays});
}
function dooriUpcomingOccasions(authored) {
  if(authored.length)return authored;
  const to=String(Math.min(9999,Number(today.slice(0,4))+1)).padStart(4,'0')+'-12-31';
  return dooriAutomaticOccasions(today,to).slice(0,3);
}
function dooriCalendarOccasions(authored,year,monthIndex) {
  const range=dooriOccasionMonth(year,monthIndex);
  return range?dooriMergeOccasions(authored,dooriAutomaticOccasions(range.from,range.to)):authored;
}
function dooriOccasionLabel(event) {
  return ['milestone','anniversary'].includes(event.occasionKind)?'자동 기념일':'공통 행사';
}
function dooriOccasionRow(event) {
  return '<button type="button" class="entry doori-auto-event" data-action="occasionDate" data-id="'+esc(event.date)+'" data-occasion="'+esc(event.occasionKind)+'">'+
    '<span class="entry-symbol" aria-hidden="true">'+icon('spark')+'</span><span class="grow"><b>'+esc(event.title)+'</b><span class="small">'+esc(event.date)+' · '+dooriOccasionLabel(event)+'</span></span><span class="dday">'+esc(dday(event.date))+'</span></button>';
}
if(typeof actions!=='undefined') {
  actions.occasionDate=date=>{
    if(!dooriOccasionRoomOpen()||dooriOccasionDay(date)===null||!canDismissSheet())return;
    close();selected=date;calDate=parse(date.slice(0,7)+'-01');selectedOnly=true;eventFilter='전체';setPage('calendar');
  };
  if(typeof dooriArchiveReadActions!=='undefined')dooriArchiveReadActions.add('occasionDate');
}
