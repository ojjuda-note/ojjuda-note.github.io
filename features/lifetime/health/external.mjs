// External schedules: Google Calendar / phone calendar / imported .ics files.
// Everything here is read-only for the health journal: nothing is written back to the
// source calendar, and the phone calendar stays in memory only.
import {shift,dateOf,dayDiff} from './data.mjs?v=20261216-active1';

export const CALENDAR_KEY = 'ojjuda:lifetime:calendar:v1';
export const SOURCE_LABEL = {google:'구글', phone:'휴대폰 달력', ics:'가져온 일정'};
const MAX_EVENTS = 3000;
const MAX_TITLE = 70;
const MAX_NAME = 24;
const KOREA = 32400000;

export const emptyState = () => ({v:1, calendars:[]});

export function loadState(storage=globalThis.localStorage){
 try{
  const saved = JSON.parse(storage?.getItem(CALENDAR_KEY) ?? 'null');
  const list = Array.isArray(saved?.calendars) ? saved.calendars : [];
  return {v:1, calendars:list.filter(c=>c&&typeof c.id==='string'&&SOURCE_LABEL[c.source]&&Array.isArray(c.events))};
 }catch{return emptyState()}
}
export function saveState(state, storage=globalThis.localStorage){
 try{storage?.setItem(CALENDAR_KEY,JSON.stringify({v:1,calendars:state.calendars}));return true}catch{return false}
}
export function addCalendar(state,{source,name,events}){
 if(!SOURCE_LABEL[source]||!Array.isArray(events))return null;
 const calendar = {
  id:source+'-'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
  source,
  name:String(name||SOURCE_LABEL[source]).slice(0,MAX_NAME),
  events:events.slice(0,MAX_EVENTS),
  addedAt:new Date().toISOString(),
 };
 // Importing the same calendar again replaces the previous copy instead of duplicating it.
 state.calendars = state.calendars.filter(c=>!(c.source===source&&c.name===calendar.name)).concat(calendar);
 return calendar;
}
export function removeCalendar(state,id){
 const before = state.calendars.length;
 state.calendars = state.calendars.filter(c=>c.id!==id);
 return state.calendars.length!==before;
}
export const sourceLabel = source=>SOURCE_LABEL[source]||'일정';
export function stateSummary(state, liveOn=false){
 const labels = [...new Set(state.calendars.map(c=>sourceLabel(c.source)))];
 if(liveOn&&!labels.includes(SOURCE_LABEL.phone))labels.push(SOURCE_LABEL.phone);
 return labels.length?labels.join(' · '):'꺼짐';
}

/* ---------- byte decoding: some Samsung exports are EUC-KR ---------- */
export function decodeCalendar(bytes){
 const buffer = bytes instanceof ArrayBuffer ? bytes : new ArrayBuffer(0);
 const utf8 = new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/,'');
 if(!utf8.includes('\uFFFD'))return utf8;
 try{
  const legacy = new TextDecoder('euc-kr').decode(buffer).replace(/^\uFEFF/,'');
  return legacy.includes('\uFFFD')?utf8:legacy;
 }catch{return utf8}
}

/* ---------- RFC 5545 line handling ---------- */
const unfold = text => String(text||'').replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'');
const unescape = value => value.replace(/\\n/gi,'\n').replace(/\\,/g,',').replace(/\\;/g,';').replace(/\\\\/g,'\\');

function splitLine(line){
 let quote=false, split=-1;
 for(let i=0;i<line.length;i++){
  const c = line[i];
  if(c==='"')quote=!quote;
  else if(c===':'&&!quote){split=i;break}
 }
 if(split<0)return null;
 const head = line.slice(0,split), value = line.slice(split+1);
 const parts = []; let current = '', quoted = false;
 for(const c of head){
  if(c==='"'){quoted=!quoted;current+=c}
  else if(c===';'&&!quoted){parts.push(current);current=''}
  else current+=c;
 }
 parts.push(current);
 const params = {};
 for(const part of parts.slice(1)){
  const at = part.indexOf('=');
  if(at>0)params[part.slice(0,at).toUpperCase()] = part.slice(at+1).replace(/^"|"$/g,'');
 }
 return {name:parts[0].toUpperCase(), params, value};
}

/* ---------- date and time zone conversion ---------- */
function zoneOffset(timeZone, ms){
 const parts = new Intl.DateTimeFormat('en-US',{timeZone,hour12:false,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})
  .formatToParts(new Date(ms));
 const get = type => +parts.find(p=>p.type===type)?.value;
 return Date.UTC(get('year'),get('month')-1,get('day'),get('hour')%24,get('minute'),get('second'))-ms;
}
function zonedEpoch(naive, timeZone){
 const offset = zoneOffset(timeZone,naive);
 return naive-zoneOffset(timeZone,naive-offset);
}
function stampFields(value){
 const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/.exec(String(value).trim());
 if(!m)return null;
 return {y:+m[1],mo:+m[2],d:+m[3],h:+(m[4]??0),mi:+(m[5]??0),s:+(m[6]??0),utc:!!m[7],timed:!!m[4]};
}
export function parseStamp(value, params={}){
 const f = stampFields(value);
 if(!f)return null;
 if(!f.timed)return {date:`${f.y}-${String(f.mo).padStart(2,'0')}-${String(f.d).padStart(2,'0')}`,time:'',allDay:true,epoch:Date.UTC(f.y,f.mo-1,f.d)};
 const naive = Date.UTC(f.y,f.mo-1,f.d,f.h,f.mi,f.s);
 let epoch;
 if(f.utc)epoch = naive;
 else if(params.TZID){
  try{epoch = zonedEpoch(naive,params.TZID)}catch{epoch = naive-KOREA}
 }else epoch = naive-KOREA;
 const kst = new Date(epoch+KOREA).toISOString();
 return {date:kst.slice(0,10),time:kst.slice(11,16),allDay:false,epoch};
}
function durationMinutes(value){
 const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(String(value||'').trim().toUpperCase());
 if(!m)return 0;
 return (+m[1]||0)*1440+(+m[2]||0)*60+(+m[3]||0);
}

/* ---------- RRULE (daily, weekly, monthly, yearly; BYMONTHDAY/BYSETPOS are not expanded) ---------- */
const WEEKDAY = {SU:0,MO:1,TU:2,WE:3,TH:4,FR:5,SA:6};
const weekIndex = d => Math.floor((Math.floor(+dateOf(d)/86400000)-dateOf(d).getUTCDay())/7);

export function parseRule(value){
 const fields = {};
 for(const part of String(value||'').split(';')){
  const at = part.indexOf('=');
  if(at>0)fields[part.slice(0,at).toUpperCase()] = part.slice(at+1);
 }
 const freq = {DAILY:'daily',WEEKLY:'weekly',MONTHLY:'monthly',YEARLY:'yearly'}[String(fields.FREQ||'').toUpperCase()];
 if(!freq)return null;
 const days = fields.BYDAY ? String(fields.BYDAY).split(',').map(t=>WEEKDAY[t.trim().slice(-2)]).filter(n=>n!=null) : [];
 return {
  freq,
  interval:Math.max(1,parseInt(fields.INTERVAL,10)||1),
  count:Math.max(0,parseInt(fields.COUNT,10)||0),
  until:fields.UNTIL ? (parseStamp(fields.UNTIL)?.date||'') : '',
  byday:days.length?days:null,
 };
}
function occursRaw(event,d,rule){
 if(d<event.date)return false;
 if(rule.until&&d>rule.until)return false;
 const start = dateOf(event.date), current = dateOf(d);
 const interval = rule.interval||1;
 if(rule.freq==='daily')return dayDiff(d,event.date)%interval===0;
 if(rule.freq==='weekly'){
  if(!(rule.byday||[start.getUTCDay()]).includes(current.getUTCDay()))return false;
  return (weekIndex(d)-weekIndex(event.date))%interval===0;
 }
 if(rule.freq==='monthly'){
  if(current.getUTCDate()!==start.getUTCDate())return false;
  return ((current.getUTCFullYear()-start.getUTCFullYear())*12+current.getUTCMonth()-start.getUTCMonth())%interval===0;
 }
 if(rule.freq==='yearly'){
  if(current.getUTCMonth()!==start.getUTCMonth()||current.getUTCDate()!==start.getUTCDate())return false;
  return (current.getUTCFullYear()-start.getUTCFullYear())%interval===0;
 }
 return false;
}
// A COUNT rule is stored as the date of its last occurrence, so queries stay cheap.
function lastOfCount(event,rule){
 if(!rule.count)return rule.until||'';
 let seen = 0;
 for(let d=event.date,steps=0;steps<4000;d=shift(d,1),steps++){
  if(occursRaw(event,d,rule)&&++seen>=rule.count)return d;
 }
 return rule.until||'';
}
export function occursOn(event,d){
 if(!event.recur)return event.date===d;
 if((event.skip||[]).includes(d))return false;
 return occursRaw(event,d,event.recur);
}

/* ---------- ICS parsing ---------- */
function normalise(props){
 const start = props.DTSTART;
 if(!start?.date)return null;
 if(String(props.STATUS||'').toUpperCase()==='CANCELLED')return null;
 let endTime = '';
 if(props.DTEND&&!props.DTEND.allDay&&props.DTEND.date===start.date)endTime = props.DTEND.time;
 else if(props.DURATION&&!start.allDay){
  const end = new Date(start.epoch+(durationMinutes(props.DURATION)||0)*60000+KOREA).toISOString();
  if(end.slice(0,10)===start.date)endTime = end.slice(11,16);
 }
 const base = {uid:String(props.UID||'').slice(0,120)||undefined,date:start.date};
 const rule = props.RRULE ? parseRule(props.RRULE) : null;
 if(rule)rule.until = rule.count ? lastOfCount(base,rule) : (rule.until||'');
 return {
  uid:base.uid,
  title:unescape(String(props.SUMMARY||'')).replace(/\s+/g,' ').trim().slice(0,MAX_TITLE)||'제목 없는 일정',
  date:start.date,
  time:start.allDay?'':start.time,
  endTime,
  allDay:!!start.allDay,
  recur:rule?{freq:rule.freq,interval:rule.interval,until:rule.until,byday:rule.byday}:null,
  skip:Array.isArray(props.EXDATE)?props.EXDATE.slice(0,200):[],
  rider:props.RECURRENCE_ID?.date||'',
 };
}
function collectCalendar(lines,index){
 const events = [];
 let name = '';
 let inEvent = false, event = null;
 for(let i=index;i<lines.length;i++){
  const line = lines[i];
  if(line==='BEGIN:VEVENT'){event={};inEvent=true;continue}
  if(line==='END:VEVENT'){
   inEvent=false;
   if(event){
    const item = normalise(event);
    if(item)events.push(item);
   }
   event = null; continue;
  }
  if(line==='END:VCALENDAR')return {events,name,next:i};
  if(!inEvent&&line.startsWith('X-WR-CALNAME')){name = unescape(line.slice(line.indexOf(':')+1)).trim();continue}
  if(!event)continue;
  const parsed = splitLine(line);
  if(!parsed)continue;
  if(parsed.name==='EXDATE'){
   const dates = parsed.value.split(',').map(v=>parseStamp(v,parsed.params)?.date).filter(Boolean);
   (event.EXDATE??=[]).push(...dates);
   continue;
  }
  if(parsed.name==='DTSTART'||parsed.name==='DTEND'){event[parsed.name]=parseStamp(parsed.value,parsed.params);continue}
  if(parsed.name==='RECURRENCE-ID'){event.RECURRENCE_ID=parseStamp(parsed.value,parsed.params);continue}
  if(['SUMMARY','STATUS','DURATION','RRULE','UID'].includes(parsed.name))event[parsed.name]=parsed.value;
 }
 return {events,name,next:lines.length};
}
// A modified instance arrives with the same UID and a RECURRENCE-ID: keep it, and
// hide the original occurrence it replaces.
function applyExceptions(events){
 const series = new Map();
 for(const event of events)if(event.uid&&event.recur)series.set(event.uid,event);
 const out = [];
 for(const event of events){
  if(event.rider){
   series.get(event.uid)?.skip.push(event.rider);
   out.push({...event,recur:null,rider:''});
   continue;
  }
  out.push(event);
 }
 return out;
}
export function parseIcs(text){
 const lines = unfold(text).split('\n').map(l=>l.trimEnd()).filter(Boolean);
 const calendars = [];
 for(let i=0;i<lines.length;i++){
  if(lines[i]!=='BEGIN:VCALENDAR')continue;
  const result = collectCalendar(lines,i);
  i = result.next;
  calendars.push({name:(result.name||'가져온 일정').slice(0,MAX_NAME), events:applyExceptions(result.events).slice(0,MAX_EVENTS)});
 }
 if(!calendars.length)throw new Error('캘린더 파일(.ics)이 아니에요.');
 return calendars;
}

/* ---------- queries ---------- */
const shape = (event,day,source,calendar) => ({
 title:event.title,
 day,
 time:event.time||'',
 endTime:event.endTime||'',
 allDay:!!event.allDay,
 source,
 label:sourceLabel(source),
 calendar:calendar||'',
});
export function eventsBetween(state, from, to, live=null){
 if(!from||!to||from>to)return [];
 const out = [];
 for(const calendar of state.calendars){
  for(const event of calendar.events){
   if(event.recur){
    if(event.recur.until&&event.recur.until<from)continue;
    for(let d=from;d<=to;d=shift(d,1))if(occursOn(event,d))out.push(shape(event,d,calendar.source,calendar.name));
    continue;
   }
   if(event.date<from||event.date>to)continue;
   out.push(shape(event,event.date,calendar.source,calendar.name));
  }
 }
 if(Array.isArray(live))for(const event of live){
  if(!event?.date||event.date<from||event.date>to)continue;
  out.push(shape({...event,title:String(event.title||'').slice(0,MAX_TITLE)||'제목 없는 일정'},event.date,'phone','휴대폰 달력'));
 }
 return out.sort((a,b)=>(a.day+(a.allDay?'0':'1')+a.time+a.title).localeCompare(b.day+(b.allDay?'0':'1')+b.time+b.title));
}
export const eventsOn = (state,day,live=null) => eventsBetween(state,day,day,live);
export function daysWithExternal(state,from,to,live=null){
 return new Set(eventsBetween(state,from,to,live).map(e=>e.day));
}
export function timeLabel(event){
 return event.allDay?'종일':(event.time||'')+(event.endTime?'–'+event.endTime:'');
}
