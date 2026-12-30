/* Same GPS driver, isolated app state. Only the active app reads its own preference. */
(function(root){
'use strict';
if(root.OjjudaLocation)return;
const path=root.location?.pathname||'';
const app=/^\/(?:park|note)\/glasses(?:\.html|\/|$)/.test(path)?'glasses':
  /^\/(?:park|note)(?:\/|$)/.test(path)?'park':
  /^\/(?:features\/)?pajang(?:\/|$)/.test(path)||!path?'pajang':
  /^\/(?:features\/)?doori(?:\/|$)/.test(path)?'doori':
  /^\/(?:date|features\/date-guide)(?:\/|$)/.test(path)?'date':
  /^\/games\/festival-schedule(?:\/|$)/.test(path)?'festival':
  /^\/games\/certified-restaurants(?:\/|$)/.test(path)?'restaurants':'agit';
const isPark=app==='park';
const isOuting=['restaurants','date','festival'].includes(app);
const scope='ojjuda:gps:v1:'+app+':';
// Retire only this app's former fixes. Leave its choice, consent and other apps intact.
function discardFixes(storage,prefix){
  for(let i=storage.length-1;i>=0;i--){
    const key=storage.key(i);
    if(key?.startsWith(prefix))storage.removeItem(key);
  }
}
try{discardFixes(sessionStorage,scope+'cell:');}catch{}
if(isPark)try{discardFixes(localStorage,'ojjuda.park.last-fix:');}catch{}
const pendingFixes=new Set();
let acquired=false;
root.addEventListener?.('pagehide',()=>{
  acquired=false;
  for(const cancel of [...pendingFixes])cancel();
});
const notices = {
  disabled:'이 앱에서 위치 사용을 켜 주세요.',
  guardian:'위치를 이용하려면 보호자의 위치 동의가 필요해요.',
  account:'로그인 상태를 확인한 뒤 위치를 이용해 주세요.',
  prompt:'현재 위치를 사용하려면 위치 확인을 눌러 주세요.',
  denied:'위치 권한이 막혀 있어요. 휴대폰 설정에서 브라우저의 위치 권한과 오쭈다 사이트의 위치 허용을 확인해 주세요.',
  unavailable:'위치 신호를 받지 못했어요. 휴대폰의 위치 기능과 인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
  timeout:'위치 확인 시간이 초과됐어요. 창가나 실외에서 다시 확인해 주세요.',
  inaccurate:'위치 오차가 커요. 정밀 위치를 허용하거나 창가·실외에서 다시 확인해 주세요.',
  unsupported:'이 화면에서는 위치를 사용할 수 없어요. Chrome이나 Safari에서 오쭈다를 직접 열어 주세요.'
};
function failure(code) { return Object.assign(Error(notices[code]),{code}); }
function locationError(error) {
  return failure(error?.code===1||error?.name==='SecurityError'?'denied':error?.code===3?'timeout':'unavailable');
}
function positionFrom(position,maxAccuracy=2000) {
  const {latitude,longitude,accuracy}=position.coords||{};
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!Number.isFinite(accuracy)||
      Math.abs(latitude)>90||Math.abs(longitude)>180||accuracy<0||accuracy>maxAccuracy)return null;
  return {latitude,longitude,accuracy,capturedAt:Number.isFinite(position.timestamp)?position.timestamp:Date.now(),
    ...(Number.isFinite(position.coords.speed)&&position.coords.speed>=0?{speed:position.coords.speed}:{})};
}
function locate(geo,{signal,precise,timeout,maximumAge,automatic}) {
  return new Promise((resolve,reject)=>{
    let done=false,watchId=null,timer;
    let lastError=failure('timeout');
    function finish(error,cell) {
      if(done)return;
      done=true;clearTimeout(timer);pendingFixes.delete(cancel);
      if(cell&&!error)acquired=true;
      if(watchId!==null)geo.clearWatch(watchId);
      signal?.removeEventListener('abort',cancel);
      error?reject(error):resolve(cell);
    }
    function cancel(){finish(signal?.reason instanceof Error?signal.reason:new DOMException('위치 확인을 취소했어요.','AbortError'));}
    if(signal?.aborted){cancel();return;}
    pendingFixes.add(cancel);
    signal?.addEventListener('abort',cancel,{once:true});
    function success(position) {
      const cell=positionFrom(position);
      if(cell){finish(null,cell);return;}
      lastError=failure('inaccurate');
      if(!precise)finish(lastError);
    }
    function error(reason) {
      lastError=locationError(reason);
      if(!precise||lastError.code==='denied')finish(lastError);
    }
    const options={enableHighAccuracy:precise,timeout,maximumAge};
    try {
      // A stalled manual permission callback must also release the UI.
      timer=setTimeout(()=>finish(lastError),precise||automatic?timeout:Math.max(12000,timeout));
      if(precise) {
        // A first coarse fix can improve. Stop as soon as one usable fix arrives.
        watchId=geo.watchPosition(success,error,options);
        if(done)geo.clearWatch(watchId);
      }else geo.getCurrentPosition(success,error,options);
    }catch(reason){finish(locationError(reason));}
  });
}

async function measurePosition({signal,onProgress,fresh=false,cache=true,preciseTimeout=20000,automatic=false,lowPowerOnly=false,permissionStatus},authorize) {
  if(!navigator.geolocation||globalThis.isSecureContext===false)throw failure('unsupported');
  const maximumAge=isOuting&&acquired&&cache&&!fresh?60000:0;
  async function beforeGPS(retry=false){
    await authorize(retry);
    if(automatic){
      let permission=permissionStatus;
      if(permissionStatus===undefined){
        try { permission=await navigator.permissions?.query({name:'geolocation'}); } catch {}
      }
      if(permission?.state!=='granted')throw failure(permission?.state==='denied'?'denied':'prompt');
    }
    if(signal?.aborted)throw signal.reason;
  }
  await beforeGPS();
  onProgress?.('위치를 확인하고 있어요.');
  try {
    return await locate(navigator.geolocation,{signal,precise:false,automatic,timeout:isOuting?1800:4000,maximumAge});
  }catch(error){
    if(lowPowerOnly||error.name==='AbortError'||error.code==='denied'||error.code==='disabled'||error.code==='account'||signal?.aborted)throw error;
  }
  await beforeGPS(true);
  onProgress?.('더 정확한 위치를 확인하고 있어요.');
  return locate(navigator.geolocation,{signal,precise:true,timeout:preciseTimeout,maximumAge});
}

const preferences=new Map(),listeners=new Map(),active=new Map();
// Park keeps its own switch. The account preference above is Pajang's radar
// choice, so one service turning location off could stop the other.
const parkChoices=new Map(),parkListeners=new Map(),parkActive=new Map();
let host=root;
try{if(root.top&&root.location?.origin&&root.top.location.origin===root.location.origin&&root.top.OjjudaLocation?.app===app)host=root.top;}catch{}
// KMA's official DFS Lambert projection, 5 km grid. Raw weather coordinates
// never leave this service or enter storage.
// https://www.weather.go.kr/w/resources/js/app-2021/app-index.js (convertDfsGrid)
function weatherCell(position){
  if(!freshPosition(position,5000))return null;
  return weatherGrid(position);
}
function weatherGrid(position){
  if(!Number.isFinite(position?.latitude)||Math.abs(position.latitude)>=90||
     !Number.isFinite(position.longitude)||Math.abs(position.longitude)>180)return null;
  const rad=Math.PI/180,re=6371.00877/5,lat1=30*rad,lat2=60*rad;
  const sn=Math.log(Math.cos(lat1)/Math.cos(lat2))/Math.log(Math.tan(Math.PI/4+lat2/2)/Math.tan(Math.PI/4+lat1/2));
  const sf=Math.pow(Math.tan(Math.PI/4+lat1/2),sn)*Math.cos(lat1)/sn;
  const ro=re*sf/Math.pow(Math.tan(Math.PI/4+38*rad/2),sn);
  const ra=re*sf/Math.pow(Math.tan(Math.PI/4+position.latitude*rad/2),sn);
  let theta=(position.longitude-126)*rad;
  if(theta>Math.PI)theta-=2*Math.PI;if(theta< -Math.PI)theta+=2*Math.PI;
  theta*=sn;
  const nx=Math.floor(ra*Math.sin(theta)+43.5),ny=Math.floor(ro-ra*Math.cos(theta)+136.5);
  return nx>=1&&nx<=149&&ny>=1&&ny<=253?{nx,ny,capturedAt:position.capturedAt}:null;
}
// Existing feature reads also supply the current grid, without account details.
function notifyWeather(position,accountId){
  const target=typeof host.dispatchEvent==='function'?host:root;
  if(typeof target.dispatchEvent!=='function'||typeof target.CustomEvent!=='function')return;
  // A late settings/teardown callback from another account cannot cancel the
  // current member's weather. The account identifier never enters the event.
  if(!position&&accountId&&target.__ojjudaThemeWeather?.isAccount&&!target.__ojjudaThemeWeather.isAccount(accountId))return;
  const detail=weatherCell(position);
  target.dispatchEvent(new target.CustomEvent('ojjuda:weather-location',{detail}));
}
const memory=host.__ojjudaLocationMemory||(host.__ojjudaLocationMemory=new Map());
const featureReads=host.__ojjudaLocationReads||(host.__ojjudaLocationReads=new Map());
const signalKey=scope+'choice',cachePrefix=scope+'fix2:';
let channel;
try{channel=typeof BroadcastChannel==='function'?new BroadcastChannel(signalKey):null;}catch{}
channel?.unref?.();
function clearPosition(accountId){
  memory.delete(accountId);
  try{sessionStorage.removeItem(cachePrefix+accountId);}catch{}
}
function acceptPreference(accountId,value,broadcast=false){
  if(!accountId||typeof value?.enabled!=='boolean'||!Number.isSafeInteger(value.version)||value.version<0)return;
  const previous=preferences.get(accountId);
  if(previous&&previous.version>value.version)return previous;
  const next={enabled:value.enabled,version:value.version,checkedAt:Date.now()};
  preferences.set(accountId,next);
  const changed=!previous||previous.version!==next.version||previous.enabled!==next.enabled;
  if(!next.enabled)notifyWeather(null,accountId);
  if(changed&&!next.enabled){
    clearPosition(accountId);
    for(const controller of active.get(accountId)||[])controller.abort(failure('disabled'));
  }
  if(changed)for(const listener of listeners.get(accountId)||[])listener(next);
  if(broadcast&&changed){
    const message={app,accountId,enabled:next.enabled,version:next.version};
    channel?.postMessage(message);
    try{localStorage.setItem(signalKey,JSON.stringify(message));}catch{}
  }
  return next;
}
// Park's choice is this browser's, so it never round-trips through the Pajang
// preference RPC. The composer settings key keeps a turn-off saved before this
// switch existed.
const parkPrefix='ojjuda.park.location-enabled:',composerPrefix='ojjuda-note-composer-settings-v1:';
// The last fix a member confirmed for Park stays on this device under their own
// account key, so re-opening 근처 does not ask again. A day is long enough for a
// return visit and short enough that another city's cards never stand in for the
// current area; card-level range checks still require a fix under two minutes.
const parkFixPrefix='ojjuda.park.last-fix-v2:',parkFixMaxAge=24*60*60*1000;
function validParkFix(value){
  return !!value&&Number.isFinite(value.latitude)&&Math.abs(value.latitude)<=90&&
    Number.isFinite(value.longitude)&&Math.abs(value.longitude)<=180&&
    Number.isFinite(value.accuracy)&&value.accuracy>=0&&value.accuracy<=2000&&
    Number.isFinite(value.capturedAt)&&value.capturedAt<=Date.now()+60000&&
    Date.now()-value.capturedAt<parkFixMaxAge;
}
function storeParkFix(accountId,position){
  if(!accountId||!validParkFix(position))return;
  try{localStorage.setItem(parkFixPrefix+accountId,JSON.stringify({latitude:position.latitude,
    longitude:position.longitude,accuracy:position.accuracy,capturedAt:position.capturedAt,savedAt:Date.now()}));}catch{}
}
function clearParkFix(accountId){
  if(!accountId)return;
  try{localStorage.removeItem(parkFixPrefix+accountId);}catch{}
}
function storedParkFix(accountId){
  if(!accountId)return null;
  let value=null;
  try{value=JSON.parse(localStorage.getItem(parkFixPrefix+accountId)||'null');}catch{}
  if(!validParkFix(value)){if(value)clearParkFix(accountId);return null;}
  return {latitude:value.latitude,longitude:value.longitude,accuracy:value.accuracy,capturedAt:value.capturedAt};
}
function storedParkChoice(accountId){
  let raw=null;
  try{raw=localStorage.getItem(parkPrefix+accountId);}catch{}
  if(raw!==null){
    if(raw==='true'||raw==='false')return {enabled:raw==='true',version:1};
    try{
      const value=JSON.parse(raw);
      if(typeof value==='boolean')return {enabled:value,version:1};
      if(typeof value?.enabled==='boolean')return {enabled:value.enabled,
        version:Number.isSafeInteger(value.version)&&value.version>0?value.version:1};
    }catch{}
  }
  try{
    const settings=JSON.parse(localStorage.getItem(composerPrefix+accountId)||'null');
    if(typeof settings?.locationEnabled==='boolean')return {enabled:settings.locationEnabled,version:0};
  }catch{}
  return null;
}
function parkChoice(accountId){
  if(!accountId)return {enabled:false,version:0};
  const cached=parkChoices.get(accountId);
  if(cached)return cached;
  const choice=storedParkChoice(accountId)||{enabled:false,version:0};
  parkChoices.set(accountId,choice);
  return choice;
}
function acceptParkChoice(accountId,value){
  if(!accountId||typeof value?.enabled!=='boolean')return;
  const previous=parkChoices.get(accountId);
  const next={enabled:value.enabled,version:Number.isSafeInteger(value.version)?value.version:0};
  if(previous&&previous.version>next.version)return previous;
  parkChoices.set(accountId,next);
  const changed=!previous||previous.enabled!==next.enabled;
  if(!next.enabled){
    clearPosition(accountId);clearParkFix(accountId);notifyWeather(null,accountId);
    for(const controller of parkActive.get(accountId)||[])controller.abort(failure('disabled'));
  }
  if(changed)for(const listener of parkListeners.get(accountId)||[])listener(next);
  return next;
}
function setParkChoice(accountId,enabled){
  const previous=parkChoice(accountId);
  const next={enabled:enabled===true,version:(previous.version||0)+1};
  try{localStorage.setItem(parkPrefix+accountId,JSON.stringify(next));}catch{}
  acceptParkChoice(accountId,next);
  const message={app,park:true,accountId,enabled:next.enabled,version:next.version};
  channel?.postMessage(message);
  try{localStorage.setItem(signalKey,JSON.stringify(message));}catch{}
  return next;
}
function observePark(accountId,callback){
  if(!parkListeners.has(accountId))parkListeners.set(accountId,new Set());
  parkListeners.get(accountId).add(callback);
  return()=>{parkListeners.get(accountId)?.delete(callback);};
}
function locationOff(accountId,park){
  return park?parkChoice(accountId).enabled===false:preferences.get(accountId)?.enabled===false;
}
function received(value){
  if(!value?.accountId||value.app!==app)return;
  if(value.park)acceptParkChoice(value.accountId,value);else acceptPreference(value.accountId,value);
}
if(channel)channel.onmessage=event=>received(event.data);
root.addEventListener?.('storage',event=>{if(event.key===signalKey){try{received(JSON.parse(event.newValue));}catch{}}});
// Reuse the session for one outing read, bound to its own client and account.
const outingSessions=new WeakMap();
async function readOutingSession(db,previous){
  const checked=outingSessions.get(previous);
  if(checked?.db===db&&checked)return checked.recheck??=readOutingSession(db);
  const result=await db.auth.getSession();
  if(isOuting)outingSessions.set(result,{db});
  return result;
}
async function verifyAccount(db,accountId,sessionCheck){
  const {data,error}=outingSessions.get(sessionCheck)?.db===db&&sessionCheck
    ?sessionCheck:await db.auth.getSession();
  if(error||data.session?.user?.id!==accountId||data.session?.user?.is_anonymous){
    if(isOuting)throw failure('account');
    throw Error('회원 정보를 다시 확인해 주세요.');
  }
  return data.session.user;
}
const parkSurface=()=>isPark;
async function authorizePosition(db,accountId,{park=parkSurface(),weather=false,signal,sessionCheck}={}){
  if(signal?.aborted)throw signal.reason;
  if(!db||!accountId){
    if(park)throw failure('account');
    return;
  }
  const user=await verifyAccount(db,accountId,!park&&!weather?sessionCheck:undefined);
  if(user.app_metadata?.agit_guardian_account===true||user.role==='agit_junior')throw failure('disabled');
  const junior=user.app_metadata?.park_guardian_account===true||user.role==='park_junior';
  if(junior&&(weather||!park))throw failure('disabled');
  if(park||junior){
    const request=db.rpc('park_guardian_location_allowed');
    const {data,error}=await (signal&&request.abortSignal?request.abortSignal(signal):request);
    if(error||data!==true){
      clearPosition(accountId);if(park)clearParkFix(accountId);notifyWeather(null,accountId);
      throw error?Error('위치 동의를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.'):failure('guardian');
    }
    await verifyAccount(db,accountId);
  }
  if(signal?.aborted)throw signal.reason;
  return {junior};
}
async function preference(db,accountId,{refresh=false,legacyDisabled=false,signal,sessionCheck}={}){
  if(!accountId)return {enabled:true,version:0};
  await verifyAccount(db,accountId,sessionCheck);
  if(sessionCheck&&signal?.aborted)throw signal.reason;
  if(isPark)return root.OjjudaLocation.parkChoice(accountId);
  const cached=preferences.get(accountId);
  if(!refresh&&!legacyDisabled&&cached&&Date.now()-cached.checkedAt<5000)return cached;
  const query=app==='pajang'
    ? db.rpc('ojjuda_location_preference',{p_account_id:accountId,p_legacy_disabled:false})
    : db.rpc('ojjuda_app_location_preference',{p_app:app,p_account_id:accountId});
  const {data,error}=await (signal&&query.abortSignal?query.abortSignal(signal):query);
  if(signal?.aborted)throw signal.reason;
  if(error)throw Object.assign(Error(error.message||'위치 설정을 확인하지 못했어요.'),{code:error.code});
  await verifyAccount(db,accountId,sessionCheck);
  if(sessionCheck&&signal?.aborted)throw signal.reason;
  const next=acceptPreference(accountId,data,true);
  if(!next)throw Error('위치 설정을 확인하지 못했어요. 다시 시도해 주세요.');
  return next;
}
async function setPreference(db,accountId,enabled,version){
  await verifyAccount(db,accountId);
  if(isPark)return root.OjjudaLocation.setParkChoice(accountId,enabled);
  const args={p_account_id:accountId,p_enabled:enabled,p_expected_version:version};
  const {data,error}=await (app==='pajang'?db.rpc('ojjuda_location_preference',args):
    db.rpc('ojjuda_app_location_preference',{...args,p_app:app}));
  if(error){if(error.code==='PT412')await preference(db,accountId,{refresh:true});throw Object.assign(Error(error.message),{code:error.code});}
  await verifyAccount(db,accountId);
  return acceptPreference(accountId,data,true);
}
function subscribe(accountId,callback){
  if(!listeners.has(accountId))listeners.set(accountId,new Set());
  listeners.get(accountId).add(callback);
  if(preferences.has(accountId))callback(preferences.get(accountId));
  return()=>{listeners.get(accountId)?.delete(callback);};
}
function observe(db,accountId,callback,{legacyDisabled=false,isVisible=()=>true}={}){
  const unsubscribe=subscribe(accountId,callback);
  let closed=false,checking=false,away=false,timer=null;
  const visible=()=>!closed&&!away&&!root.document?.hidden&&isVisible();
  const refresh=async()=>{
    if(checking||!visible())return;
    checking=true;
    try{
      await preference(db,accountId,{refresh:true,legacyDisabled});
      legacyDisabled=false;
    }catch{}finally{checking=false;}
  };
  function sync(){
    if(!visible()){clearInterval(timer);timer=null;return;}
    if(timer===null){timer=setInterval(refresh,12000);void refresh();}
  }
  const hide=()=>{away=true;sync();},show=()=>{away=false;sync();};
  root.document?.addEventListener('visibilitychange',sync);
  root.document?.addEventListener('ojjuda:park-view',sync);
  root.addEventListener?.('pagehide',hide);root.addEventListener?.('pageshow',show);
  sync();
  return()=>{
    closed=true;sync();unsubscribe();
    root.document?.removeEventListener('visibilitychange',sync);
    root.document?.removeEventListener('ojjuda:park-view',sync);
    root.removeEventListener?.('pagehide',hide);root.removeEventListener?.('pageshow',show);
  };
}
function freshPosition(value,maxAccuracy=2000){
  return value&&Number.isFinite(value.capturedAt)&&Date.now()>=value.capturedAt&&Date.now()-value.capturedAt<120000&&
    Number.isFinite(value.latitude)&&Math.abs(value.latitude)<=90&&Number.isFinite(value.longitude)&&Math.abs(value.longitude)<=180&&
    Number.isFinite(value.accuracy)&&value.accuracy>=0&&value.accuracy<=maxAccuracy;
}
function rememberPosition(accountId,position){
  if(!accountId||!freshPosition(position))return;
  memory.set(accountId,position);
  // Only a coarse cell survives navigation; exact coordinates stay in page memory.
  try{sessionStorage.setItem(cachePrefix+accountId,JSON.stringify({
    latitude:Math.round(position.latitude*100)/100,longitude:Math.round(position.longitude*100)/100,
    accuracy:position.accuracy+800,capturedAt:position.capturedAt
  }));}catch{}
}
async function cachedPosition(accountId,coarseCache,permissionStatus){
  if(!accountId)return null;
  try{
    const permission=permissionStatus===undefined?await navigator.permissions?.query({name:'geolocation'}):permissionStatus;
    if(permission?.state!=='granted'){clearPosition(accountId);notifyWeather(null,accountId);return null;}
  }catch{return null;}
  let value=memory.get(accountId);
  if(!freshPosition(value)&&coarseCache){try{value=JSON.parse(sessionStorage.getItem(cachePrefix+accountId));}catch{}}
  if(freshPosition(value))return {...value};
  clearPosition(accountId);return null;
}
async function readPosition({db,accountId,allowDisabled=false,coarseCache=false,cache=true,notifyWeatherOnRead=true,park=parkSurface(),sessionCheck,...options}={}){
  const authorize=(signal,checkedSession)=>authorizePosition(db,accountId,{park,signal,sessionCheck:checkedSession});
  if(park&&!accountId)throw failure('account');
  if(accountId){
    if(park){
      // Park's own switch decides; the Pajang radar choice must not stop it.
      if(!allowDisabled&&parkChoice(accountId).enabled===false)throw failure('disabled');
    }else if(db){
      const choice=await preference(db,accountId,{sessionCheck,signal:options.signal});
      if(!choice.enabled&&!allowDisabled)throw failure('disabled');
    }
  }
  if(options.signal?.aborted)throw options.signal.reason;
  if(cache&&!options.fresh){
    const cached=await cachedPosition(accountId,coarseCache,options.permissionStatus);
    if(cached){
      const permission=await authorize(options.signal,sessionCheck);
      if(options.signal?.aborted)throw options.signal.reason;
      if(!allowDisabled&&locationOff(accountId,park))throw failure('disabled');
      if(notifyWeatherOnRead&&!permission?.junior&&!locationOff(accountId,park))notifyWeather(cached);
      return cached;
    }
  }
  const controller=new AbortController();
  const cancel=()=>controller.abort(options.signal.reason);
  options.signal?.addEventListener('abort',cancel,{once:true});
  const inbox=park?parkActive:active;
  if(!inbox.has(accountId))inbox.set(accountId,new Set());
  inbox.get(accountId).add(controller);
  let measured;
  try{
    if(options.signal?.aborted)cancel();
    measured=measurePosition({...options,cache,signal:controller.signal},retry=>authorize(controller.signal,retry?undefined:sessionCheck));
    if(accountId)featureReads.set(accountId,measured);
    const position=await measured;
    const confirmed=!park&&outingSessions.get(sessionCheck)?.db===db&&sessionCheck
      ?await readOutingSession(db,sessionCheck):undefined;
    const permission=await authorize(controller.signal,confirmed);
    if(controller.signal.aborted)throw controller.signal.reason;
    if(cache){
      rememberPosition(accountId,position);
      if(park)storeParkFix(accountId,position);
    }
    if(notifyWeatherOnRead&&!permission?.junior&&!locationOff(accountId,park))notifyWeather(position);
    return position;
  }catch(error){
    if(notifyWeatherOnRead&&(error?.code==='denied'||error?.code==='disabled'))notifyWeather(null,accountId);
    throw error;
  }finally{
    if(featureReads.get(accountId)===measured)featureReads.delete(accountId);
    controller.abort();inbox.get(accountId).delete(controller);options.signal?.removeEventListener('abort',cancel);
  }
}
function weatherPosition(signal,existing){
  return new Promise((resolve,reject)=>{
    let done=false,watchId=null;
    const finish=(error,position)=>{
      if(done)return;done=true;clearTimeout(timer);
      if(watchId!==null)navigator.geolocation.clearWatch(watchId);
      signal.removeEventListener('abort',cancel);
      error?reject(error):resolve(position);
    };
    const cancel=()=>finish(signal.reason||new DOMException('Location cancelled','AbortError'));
    const timer=setTimeout(()=>finish(failure('timeout')),8000);
    if(signal.aborted){cancel();return;}
    signal.addEventListener('abort',cancel,{once:true});
    if(existing){existing.then(position=>finish(null,position),error=>finish(error));return;}
    if(!navigator.geolocation?.watchPosition||root.isSecureContext===false){finish(failure('unsupported'));return;}
    try{
      // A cancellable one-shot, without a high-accuracy fallback or saved fix.
      watchId=navigator.geolocation.watchPosition(position=>{
        const value=positionFrom(position,5000);
        finish(value?null:failure('inaccurate'),value);
      },error=>finish(locationError(error)),{enableHighAccuracy:false,maximumAge:0,timeout:8000});
      if(done)navigator.geolocation.clearWatch(watchId);
    }catch(error){finish(locationError(error));}
  });
}
async function readWeatherPosition({db,accountId,signal,cell,allowPrompt=false}={}){
  if(!db||!accountId)throw failure('disabled');
  const controller=new AbortController(),cancel=()=>controller.abort(signal?.reason);
  let permission;
  const revoked=()=>{if(permission.state!=='granted')controller.abort(failure('denied'));};
  const check=()=>{if(controller.signal.aborted)throw controller.signal.reason;};
  signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
  if(!active.has(accountId))active.set(accountId,new Set());active.get(accountId).add(controller);
  try{
    check();
    const choice=await preference(db,accountId,{refresh:true,signal:controller.signal});check();
    if(!choice.enabled)throw failure('disabled');
    try{permission=await navigator.permissions?.query({name:'geolocation'});}catch{/* Permission cannot be queried here. */}
    check();
    if(permission?.state==='denied')throw failure('denied');
    const needsPrompt=permission?.state!=='granted';
    if(needsPrompt&&(!allowPrompt||(permission&&permission.state!=='prompt')))throw failure('prompt');
    permission?.addEventListener?.('change',revoked);
    // A manual permission request needs a fresh browser fix, even with a recent grid.
    let grid=!needsPrompt&&cell&&Number.isInteger(cell.nx)&&cell.nx>=1&&cell.nx<=149&&Number.isInteger(cell.ny)&&cell.ny>=1&&cell.ny<=253&&
      Number.isFinite(cell.capturedAt)&&cell.capturedAt<=Date.now()&&Date.now()-cell.capturedAt<120000?
      {nx:cell.nx,ny:cell.ny,capturedAt:cell.capturedAt}:null;
    if(!grid){
      await authorizePosition(db,accountId,{weather:true,signal:controller.signal});check();
      const cached=memory.get(accountId);
      const position=needsPrompt?await weatherPosition(controller.signal):
        freshPosition(cached)?cached:await weatherPosition(controller.signal,featureReads.get(accountId));
      check();grid=weatherCell(position);
      if(!grid)throw failure('unavailable');
    }
    // A settings change while GPS was pending must invalidate its result.
    const latest=await preference(db,accountId,{refresh:true,signal:controller.signal});check();
    if(!latest.enabled||(permission&&permission.state!=='granted'))throw failure(latest.enabled?'denied':'disabled');
    await authorizePosition(db,accountId,{weather:true,signal:controller.signal});check();
    return grid;
  }finally{
    permission?.removeEventListener?.('change',revoked);controller.abort();
    active.get(accountId).delete(controller);signal?.removeEventListener('abort',cancel);
  }
}
function forget(accountId){
  acquired=false;
  if(!accountId)return;
  notifyWeather(null,accountId);
  clearPosition(accountId);preferences.delete(accountId);parkChoices.delete(accountId);
  for(const controller of active.get(accountId)||[])controller.abort();
  for(const controller of parkActive.get(accountId)||[])controller.abort();
}
root.OjjudaLocation={app,readPosition,readWeatherPosition,weatherCell,weatherGrid,
  measurePosition,readOutingSession,clearPosition,
  readGuestPosition:options=>measurePosition(options,()=>{}),
  authorizePosition,preference,setPreference,acceptPreference,subscribe,observe,forget,
  parkChoice,setParkChoice,observePark,lastParkFix:storedParkFix,clearParkFix,
  current:accountId=>preferences.get(accountId),errorText:error=>error?.message||notices.unavailable};
})(globalThis);

