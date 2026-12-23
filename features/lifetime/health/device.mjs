import {shift,today} from './data.mjs?v=20261216-active1';
import {dateInKorea,valid} from './route.mjs';

// Data from the private Android store is held in memory, never in the web journal.
// The phone calendar is read only when the person turns it on, and it is never stored.
export function deviceSnapshot(bridge,change,focused,wantCalendar=()=>false){
 const state={sleep:[],sleepState:'',enabled:!!bridge,connected:false,unavailable:false,gps:false,walking:false,linked:false,steps:{},date:'',points:[],status:'',
  calendar:{supported:!!(bridge&&typeof bridge.calendar==='function'),granted:false,events:[],at:0}};
 if(!bridge)return state;
 let offset=0,revision=-1,stamp='',requested='',calendarAsked=0,lastReceived=Date.now();
 function refresh(){
  if(document.hidden)return;
  if(!state.unavailable&&Date.now()-lastReceived>5000){
   state.connected=false;state.unavailable=true;stamp='';change();
  }
  const dt=focused()||today();
  const selection=dt<=today()?dt:today();
  if(selection!==requested){requested=selection;offset=0;revision=-1}
  // The native channel accepts one request at a time. Alternate a due calendar
  // read with the next activity refresh instead of dropping the second request.
  if(state.connected&&state.calendar.supported&&wantCalendar()&&Date.now()-calendarAsked>60000){
   calendarAsked=Date.now();
   try{bridge.calendar(124,shift(today(),-31));return}catch{}
  }
  try{bridge.read(requested,offset,revision)}catch{offset=0;revision=-1}
 }
 state.refresh=refresh;
 state.refreshCalendar=()=>{calendarAsked=0;refresh()};
 function acceptCalendar(data){
  if(typeof data.granted!=='boolean'||!Array.isArray(data.events)||data.events.length>300)return;
  const events=[];
  for(const item of data.events){
   if(!item||!/^\d{4}-\d{2}-\d{2}$/.test(item.d))return;
   if(typeof item.t!=='string'||item.t.length>80)return;
   if(!item.all&&!/^\d{2}:\d{2}$/.test(item.tm||''))return;
   events.push({
    date:item.d,
    time:item.all?'':item.tm,
    endTime:!/^\d{2}:\d{2}$/.test(item.end||'')?'':item.end,
    allDay:!!item.all,
    title:item.t.slice(0,70),
    calendar:typeof item.cal==='string'?item.cal.slice(0,24):'',
   });
  }
  state.calendar={...state.calendar,granted:data.granted,events,at:Date.now()};
  change();
  // Continue the activity read as soon as the shared channel releases the calendar.
  setTimeout(refresh,0);
 }
 bridge.onReady(()=>{
  // A replacement port may belong to a new process with the same path revision.
  offset=0;revision=-1;stamp='';refresh();
 },raw=>{
  let data;
  try{data=JSON.parse(raw)}catch{return}
  if(data?.kind==='lifetime.calendar.1'){acceptCalendar(data);return}
  const {kind,d,rev,points,steps}=data||{};
  if(kind!=='lifetime.activity.1'||d!==requested||!Number.isInteger(rev)||
    !Array.isArray(points)||points.length>240||!steps||typeof steps!=='object'||Object.keys(steps).length>91)return;
  const received={};
  for(const [day,record] of Object.entries(steps)){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!record||!Number.isInteger(record.v)||record.v<0||record.v>200000)return;
    received[day]={v:record.v,phone:record.phone===true};
  }
  if(data.offset!==0 && (rev!==revision||data.offset!==offset||state.date!==d))return;
  if(!points.every(p=>valid(p)&&dateInKorea(p.t)===d))return;
  if(data.offset===0){state.points=[];offset=0}
  state.points.push(...points);
  offset+=points.length;revision=rev;
  state.strideCm=Number.isInteger(data.strideCm)&&data.strideCm>=40&&data.strideCm<=105?data.strideCm:70;
  state.sleep=combinedSleep(data.sleep,data.sharedSleep);
  state.sleepState=['on','pending','permission','error','off'].includes(data.sleepState)?data.sleepState:'';
  lastReceived=Date.now();
  Object.assign(state,{connected:true,unavailable:false,date:d,steps:received,walking:data.walking===true,gps:data.gps===true,
    status:typeof data.status==='string'?data.status.slice(0,70):'',linked:data.linked===true});
  const updated=JSON.stringify([d,offset,rev,state.gps,state.walking,state.linked,state.status,received,state.strideCm,state.sleepState,state.sleep]);
  if(stamp!==updated){stamp=updated;change()}
  if(data.more===true&&points.length===240&&offset<86400)setTimeout(refresh,10);
 });
 let resumeTimer;
 function resume(){
  clearTimeout(resumeTimer);
  if(!document.hidden)resumeTimer=setTimeout(refresh,0);
 }
 document.addEventListener('visibilitychange',resume);
 window.addEventListener('pageshow',resume);
 window.addEventListener('focus',resume);
 setInterval(refresh,1000);
 return state;
}

// Keep phone estimates in memory. A manual total always wins for its wake date.
export function sleepDays(raw,now=Date.now()){
 if(!Array.isArray(raw)||raw.length>270)return [];
 const spans=[];
 for(const pair of raw){
  if(!Array.isArray(pair)||![2,3].includes(pair.length)||!pair.every(Number.isSafeInteger))continue;
  const [a,b,awake=0]=pair;
  if(awake<0||awake>Math.round((b-a)/60000))continue;
  if(b>now||b<=now-90*86400000||b-a<60000||b-a>86400000)continue;
  spans.push([a,b,awake]);
 }
 spans.sort((a,b)=>a[0]-b[0]);
 const merged=[];
 for(const [a,b,awake] of spans){
  const prev=merged.at(-1);
  if(prev&&a<prev[1]){
   // Overlapping estimates can carry the same awake minutes; never deduct twice.
   prev[1]=Math.max(prev[1],b);prev[2]=Math.max(prev[2],awake);
  }else merged.push([a,b,awake]);
 }
 const groups=new Map();
 const clock=t=>new Date(t+32400000).toISOString().slice(11,16);
 for(const [a,b,awake] of merged){
  const minutes=Math.round((b-a)/60000)-awake;
  if(minutes<=0)continue;
  const d=dateInKorea(b);
  const item=groups.get(d)||{id:'estimate-'+d,k:'sleep',d,v:0,note:'',estimate:true,bed:clock(a)};
  if(item.tm||awake)delete item.bed;
  item.tm=clock(b);
  if(item.bed)item.wake=item.tm;else delete item.wake;
  if(!item.mainMinutes||minutes>item.mainMinutes){
   item.mainMinutes=minutes;item.mainBed=clock(a);item.mainWake=clock(b);
  }
  item.v+=minutes;
  const hour=Number(clock(a).slice(0,2));
  if(hour>=10&&hour<18&&minutes<=120)item.nap=(item.nap||0)+minutes;
  item.sessions=(item.sessions||0)+1;
  item.awake=(item.awake||0)+awake;
  groups.set(d,item);
 }
 return [...groups.values()].filter(i=>i.v>0&&i.v<1440);
}
export function combinedSleep(local,shared,now=Date.now()){
 const source=new Map(sleepDays(local,now).map(i=>[i.d,i]));
 for(const i of sleepDays(shared,now))source.set(i.d,{...i,shared:true});
 return [...source.values()];
}
export function withSleep(entries,estimates,hidden=[]){
 const manual=entries.filter(i=>!i.estimate);
 const saved=new Set(manual.filter(i=>i.k==='sleep').map(i=>i.d));
 return manual.concat(estimates.filter(i=>!saved.has(i.d)&&!hidden.includes(i.d)));
}
