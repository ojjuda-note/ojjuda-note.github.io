// Live Google Calendar reading for the lifetime calendar screen.
// The access token is kept in memory only; calendars are cached as read-only events.
export const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const API = 'https://www.googleapis.com/calendar/v3';
const GIS = 'https://accounts.google.com/gsi/client';
const KOREA = 32400000;
const MAX_EVENTS_PER_CALENDAR = 1500;
let token = '', expires = 0, client = null;

export const clientId = () => String(globalThis.OJJUDA_CONFIG?.googleCalendarClientId || '');
export const configured = () => !!clientId();

function loadScript(src){
 if(globalThis.document?.querySelector?.(`script[src="${src}"]`))return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const script = document.createElement('script');
  const timer = setTimeout(()=>{script.remove();reject(new Error('gis_unavailable'))},15000);
  script.src = src; script.async = true;
  script.onload = () => {clearTimeout(timer);resolve()};
  script.onerror = () => {clearTimeout(timer);script.remove();reject(new Error('gis_unavailable'))};
  document.head.append(script);
 });
}
async function ensureClient(){
 if(client)return client;
 if(!configured())throw new Error('not_configured');
 await loadScript(GIS);
 const oauth2 = globalThis.google?.accounts?.oauth2;
 if(!oauth2?.initTokenClient)throw new Error('gis_unavailable');
 client = oauth2.initTokenClient({client_id:clientId(),scope:SCOPE,callback(){},error_callback(){}});
 return client;
}
function requestToken(silent){
 return ensureClient().then(oauth=>new Promise((resolve,reject)=>{
  oauth.callback = response => {
   if(response?.error)return reject(new Error(response.error));
   if(!response?.access_token)return reject(new Error('no_token'));
   token = response.access_token;
   expires = Date.now()+(Number(response.expires_in)||3600)*1000-60000;
   resolve(token);
  };
  oauth.error_callback = response => reject(new Error(response?.type||'access_denied'));
  try{oauth.requestAccessToken(silent?{}:{prompt:'consent'})}catch{reject(new Error('gis_unavailable'))}
 }));
}
export async function accessToken(silent=false){
 if(token&&Date.now()<expires)return token;
 return requestToken(silent);
}
export function forgetToken(){token='';expires=0}
export const connected = ()=>!!token&&Date.now()<expires;
export async function disconnect(){
 const current = token;
 forgetToken();
 if(!current)return true;
 try{
  await fetch('https://oauth2.googleapis.com/revoke?token='+encodeURIComponent(current),{method:'POST',mode:'cors'});
  return true;
 }catch{return false}
}
async function json(response){
 if(!response.ok)throw new Error('google_'+response.status);
 return response.json();
}
export async function fetchCalendars(access){
 const data = await json(await fetch(API+'/users/me/calendarList?minAccessRole=reader&fields=items(id,summary,backgroundColor,selected)',{headers:{Authorization:'Bearer '+access}}));
 return (data.items||[]).filter(c=>c?.id&&c.selected!==false);
}
// timeMin/timeMax are ISO instants; the caller builds them from Korean dates.
export async function fetchEvents(access, timeMin, timeMax){
 const calendars = await fetchCalendars(access);
 const kst = ms => new Date(ms+KOREA).toISOString();
 const out = [];
 for(const calendar of calendars){
  const url = API+'/calendars/'+encodeURIComponent(calendar.id)+'/events?singleEvents=true&orderBy=startTime&maxResults=2500'
   +'&timeMin='+encodeURIComponent(timeMin)+'&timeMax='+encodeURIComponent(timeMax)
   +'&fields='+encodeURIComponent('items(status,summary,start,end)');
  let data;
  try{data = await json(await fetch(url,{headers:{Authorization:'Bearer '+access}}))}
  catch(error){if(/google_40[13]/.test(error.message))throw error;continue}
  const events = [];
  for(const item of data.items||[]){
   if(item.status==='cancelled')continue;
   const start = item.start?.date || item.start?.dateTime;
   if(!start)continue;
   const allDay = !!item.start.date;
   const at = allDay ? new Date(item.start.date+'T00:00:00Z') : new Date(item.start.dateTime);
   const date = kst(+at).slice(0,10);
   let endTime = '';
   if(!allDay&&item.end?.dateTime){
    const end = kst(+new Date(item.end.dateTime));
    if(end.slice(0,10)===date)endTime = end.slice(11,16);
   }
   events.push({
    title:String(item.summary||'제목 없는 일정').slice(0,70),
    date, time:allDay?'':kst(+at).slice(11,16), endTime, allDay,
   });
   if(events.length>=MAX_EVENTS_PER_CALENDAR)break;
  }
  if(events.length)out.push({id:calendar.id,name:String(calendar.summary||'구글 캘린더').slice(0,24),events});
 }
 return out;
}
export function errorMessage(error){
 const code = String(error?.message||error||'');
 if(code==='not_configured')return '구글 캘린더 연결 설정이 아직 없어요. 대신 구글 캘린더에서 내보낸 .ics 파일을 가져올 수 있어요.';
 if(code==='access_denied')return '구글 계정에서 허용하지 않아 연결하지 못했어요. 검수 전 앱은 테스트 사용자로 등록한 계정만 연결돼요.';
 if(code==='popup_closed'||code==='popup_failed_to_open')return '연결 창이 닫혔어요. 다시 시도해 주세요.';
 if(code==='gis_unavailable'||code==='no_token')return '구글 연결 도구를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.';
 if(code==='google_401')return '구글 연결 시간이 끝났어요. 다시 연결해 주세요.';
 if(code==='google_403')return '구글 캘린더 읽기 권한을 확인해 주세요. 프로젝트에서 Calendar API가 켜져 있어야 해요.';
 return '구글 캘린더를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.';
}
