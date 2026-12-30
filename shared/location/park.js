// Web Park and the web HUD share the device driver, but no position or switch.
// Keep this adapter out of the member radar and its signed release bundle.
(function(root){
'use strict';
const base=root.OjjudaLocation;
if(!base||base.parkLocations)return;
const notices={
  disabled:'위치 사용이 꺼져 있어요.',
  guardian:'위치를 이용하려면 보호자의 위치 동의가 필요해요.',
  account:'로그인 상태를 확인한 뒤 위치를 이용해 주세요.',
  denied:'휴대폰과 브라우저의 위치 권한을 확인해 주세요.'
};
function failure(code){return Object.assign(Error(notices[code]),{code});}
const cardMemory=new Map(),cardPermissions=new Map(),cardActive=new Map();
const parkPrefix='ojjuda.park.location-enabled:',parkFixPrefix='ojjuda.park.last-fix-v2:';
const parkChoices=new Map(),parkListeners=new Map();
const channelName='ojjuda:park-card-choice';
let channel;
try{channel=new BroadcastChannel(channelName);channel.unref?.();}catch{}
// A missing choice is not permission. Only Park's saved choice or a
// legacy composer choice can opt the member in; the shared driver and
// introduction/radar defaults remain independent.
function parkChoice(id){
  if(!id)return {enabled:false,version:0};
  if(parkChoices.has(id))return parkChoices.get(id);
  try{
    const raw=localStorage.getItem(parkPrefix+id);
    if(raw!==null){
      const value=JSON.parse(raw);
      if(typeof value==='boolean')return {enabled:value,version:1};
      if(typeof value?.enabled==='boolean')return {enabled:value.enabled,version:Number.isSafeInteger(value.version)&&value.version>0?value.version:1};
    }
  }catch{}
  try{
    const saved=JSON.parse(localStorage.getItem('ojjuda-note-composer-settings-v1:'+id)||'null');
    if(typeof saved?.locationEnabled==='boolean')return {enabled:saved.locationEnabled,version:0};
  }catch{}
  return {enabled:false,version:0};
}
function receive(value){
  const {id,enabled,version}=value||{};
  if(!id||typeof enabled!=='boolean'||!Number.isSafeInteger(version))return;
  const previous=parkChoices.get(id);
  if(previous&&(previous.version>version||(previous.version===version&&previous.enabled===enabled)))return;
  const next={enabled,version};
  parkChoices.set(id,next);
  if(!enabled){
    clearParkFix(id,failure('disabled'));
  }
  if(previous?.enabled!==enabled)for(const listener of parkListeners.get(id)||[])listener(next);
}
if(channel)channel.onmessage=event=>receive(event.data);
root.addEventListener?.('storage',event=>{
  if(event.key===channelName)try{receive(JSON.parse(event.newValue));}catch{}
  // Older Park tabs also write the original choice key.
  if(event.key?.startsWith(parkPrefix)){
    const id=event.key.slice(parkPrefix.length);
    try{receive({...JSON.parse(event.newValue),id});}catch{}
  }
});
function setParkChoice(id,enabled){
  const next={enabled:enabled===true,version:(parkChoice(id).version||0)+1};
  const message={id,...next};
  try{localStorage.setItem(parkPrefix+id,JSON.stringify(next));}catch{}
  receive(message);
  channel?.postMessage(message);
  try{localStorage.setItem(channelName,JSON.stringify(message));}catch{}
  return next;
}
function observePark(accountId,callback){
  if(!parkListeners.has(accountId))parkListeners.set(accountId,new Set());
  parkListeners.get(accountId).add(callback);
  return()=>{parkListeners.get(accountId)?.delete(callback);};
}
function freshPosition(value,maxAccuracy=2000){
  return value&&Number.isFinite(value.capturedAt)&&Date.now()>=value.capturedAt&&Date.now()-value.capturedAt<120000&&
    Number.isFinite(value.latitude)&&Math.abs(value.latitude)<=90&&Number.isFinite(value.longitude)&&Math.abs(value.longitude)<=180&&
    Number.isFinite(value.accuracy)&&value.accuracy>=0&&value.accuracy<=maxAccuracy;
}
function storeParkFix(id,position){
  const {latitude,longitude,accuracy,capturedAt}=position;
  try{localStorage.setItem(parkFixPrefix+id,JSON.stringify({
    latitude,longitude,accuracy,capturedAt,savedAt:Date.now(),cardOnly:true
  }));}catch{}
}
function clearParkFix(accountId,reason){
  if(!accountId)return;
  cardMemory.delete(accountId);
  cardPermissions.get(accountId)?.stop();
  cardPermissions.delete(accountId);
  for(const controller of cardActive.get(accountId)||[])controller.abort(reason);
  try{localStorage.removeItem(parkFixPrefix+accountId);}catch{}
}
async function cardPermission(accountId,signal){
  let status;
  try{status=await navigator.permissions?.query({name:'geolocation'});}catch{}
  if(signal?.aborted)throw signal.reason;
  if(!status)return;
  const previous=cardPermissions.get(accountId);
  const revoked=()=>{
    if(status.state==='granted')return;
    clearParkFix(accountId,failure('denied'));
  };
  if(status.state==='denied'){revoked();throw failure('denied');}
  if(previous?.status!==status){
    previous?.stop();
    status.addEventListener?.('change',revoked);
    cardPermissions.set(accountId,{status,stop:()=>status.removeEventListener?.('change',revoked)});
  }
  return status;
}
async function verifyAccount(db,accountId){
  const {data,error}=await db.auth.getSession();
  if(error||data.session?.user?.id!==accountId||data.session?.user?.is_anonymous){
    throw Error('회원 정보를 다시 확인해 주세요.');
  }
  return data.session.user;
}
async function authorizePosition(db,accountId,options={}){
  const {parkCard,parkGlasses,weather,signal}=options;
  if(!parkCard&&!parkGlasses)return base.authorizePosition(db,accountId,options);
  if(parkCard&&parkGlasses)throw failure('disabled');
  if(!db||!accountId)throw failure('account');
  if(signal?.aborted)throw signal.reason;
  const user=await verifyAccount(db,accountId);
  if(user.app_metadata?.agit_guardian_account===true||user.role==='agit_junior')throw failure('disabled');
  const junior=user.app_metadata?.park_guardian_account===true||user.role==='park_junior';
  if(junior&&weather)throw failure('disabled');
  if(parkCard&&!parkChoice(accountId).enabled)throw failure('disabled');
  const request=db.rpc('park_guardian_location_allowed');
  const {data,error}=await (signal&&request.abortSignal?request.abortSignal(signal):request);
  if(signal?.aborted)throw signal.reason;
  if(error||data!==true){
    const reason=error?Error('위치 동의를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.'):failure('guardian');
    if(parkCard){
      clearParkFix(accountId,reason);
    }
    throw reason;
  }
  if(parkCard)await cardPermission(accountId,signal);
  await verifyAccount(db,accountId);
  if(parkCard&&!parkChoice(accountId).enabled)throw failure('disabled');
  if(signal?.aborted)throw signal.reason;
  return {junior};
}
// Recheck consent before each low- or high-accuracy attempt.
async function readParkCardPosition(db,accountId,cache,options){
  if(!db||!accountId)throw failure('account');
  if(options.signal?.aborted)throw options.signal.reason;
  const controller=new AbortController(),signal=controller.signal;
  const cancel=()=>controller.abort(options.signal.reason);
  options.signal?.addEventListener('abort',cancel,{once:true});
  if(!cardActive.has(accountId))cardActive.set(accountId,new Set());
  const requests=cardActive.get(accountId);
  requests.add(controller);
  const authorize=()=>authorizePosition(db,accountId,{parkCard:true,signal});
  try{
    if(cache&&!options.fresh&&freshPosition(cardMemory.get(accountId))){
      await authorize();
      const cached=cardMemory.get(accountId);
      if(cardPermissions.get(accountId)?.status.state==='granted'&&freshPosition(cached))return {...cached};
    }
    // Do not accept the browser's last measurement from another feature.
    const position=await base.measurePosition({...options,fresh:true,signal},authorize);
    await authorize();
    if(signal.aborted)throw signal.reason;
    if(cache&&freshPosition(position)){
      cardMemory.set(accountId,{...position});
      storeParkFix(accountId,position);
    }
    return position;
  }catch(error){
    if(error?.code==='denied')clearParkFix(accountId,error);
    throw error;
  }finally{
    requests.delete(controller);
    if(!requests.size)cardActive.delete(accountId);
    options.signal?.removeEventListener('abort',cancel);
  }
}
// The glasses controller owns start/stop and its own weather request. A fresh
// fix can only go back to that controller, never to a Park card or the shell.
async function readGlassesPosition(db,accountId,options){
  const authorize=async()=>{
    await authorizePosition(db,accountId,{parkGlasses:true,signal:options.signal});
    if(base.app==='glasses'&&!(await base.preference(db,accountId,{signal:options.signal})).enabled)
      throw failure('disabled');
    let permission;
    try{permission=await navigator.permissions?.query({name:'geolocation'});}catch{}
    if(options.signal?.aborted)throw options.signal.reason;
    if(permission?.state==='denied')throw failure('denied');
  };
  const position=await base.measurePosition({...options,fresh:true},authorize);
  await authorize();
  return position;
}
function readPosition(input={}){
  const {db,accountId,cache=true,parkCard,parkGlasses,...options}=input;
  if(parkCard&&parkGlasses)return Promise.reject(failure('disabled'));
  if(parkGlasses)return readGlassesPosition(db,accountId,options);
  if(parkCard)return readParkCardPosition(db,accountId,cache,options);
  return base.readPosition(input);
}
function forget(id){
  clearParkFix(id);
  // Keep the saved Park switch intact across sign-out. No radar teardown.
  if(base.app==='park')base.forget(id);
}
// Weather follows this screen's own switch, including while embedded in Agit.
const parkWeather=base.app==='park'?{
  current:parkChoice,subscribe:observePark,
  readWeatherPosition({accountId,db,signal}){
    const cell=base.weatherCell(cardMemory.get(accountId));
    return base.readWeatherPosition({accountId,db,signal,cell});
  }
}:{};
root.OjjudaLocation={...base,...parkWeather,parkLocations:true,parkChoice,setParkChoice,observePark,
  clearParkFix,forget,authorizePosition,readPosition};
})(globalThis);
