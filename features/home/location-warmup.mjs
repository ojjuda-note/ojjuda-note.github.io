import '../../shared/location/location.js?v=20261210-park-nearby1';

const MAX_AGE = 120000, REFRESH = 60000, CONTINUITY = 'ojjuda:outing-location-session';
function valid(fix) {
  return fix && Number.isFinite(fix.latitude) && Math.abs(fix.latitude) <= 90 &&
    Number.isFinite(fix.longitude) && Math.abs(fix.longitude) <= 180 &&
    Number.isFinite(fix.accuracy) && fix.accuracy >= 0 && fix.accuracy <= 2000 &&
    Number.isFinite(fix.capturedAt) && Date.now() >= fix.capturedAt && Date.now() - fix.capturedAt < MAX_AGE;
}
function blocked() { return Object.assign(new Error('위치 설정을 확인해 주세요.'), {code:'disabled'}); }

export function warmLocationOnAgit(db,{surface=window,service=globalThis.OjjudaLocation}={}) {
  let account='', identityKnown=false, junior=false, epoch=0, authRevision=0, disposed=false, away=false;
  let read=null, pending=null, prepared=null, timer=null, refreshAt=0, unsubscribe=()=>{}, permission=null;
  const clearListeners=new Set(),updates=new Set();
  const later=surface.setTimeout?.bind(surface)||setTimeout;
  const cancelTimer=surface.clearTimeout?.bind(surface)||clearTimeout;
  const visible=()=>!disposed&&!away&&!surface.document.hidden&&
    !surface.document.documentElement?.classList?.contains?.('world-park-active')&&
    !/(?:^|[?&])(?:place|tab)=park(?:&|$)/.test(surface.location?.search||'');
  function invalidate(notify=true,reason='reset') {
    epoch++; cancelTimer(timer); timer=null;
    read?.abort(); read=null; pending=null; prepared=null; refreshAt=0;
    if(notify)for(const callback of clearListeners)callback(reason);
  }
  function schedule() {
    cancelTimer(timer);
    if(!account||junior||!visible()||service.current?.(account)?.enabled===false||permission&&permission.state!=='granted')return;
    timer=later(()=>{timer=null;void warm({refresh:true});},REFRESH);
    timer?.unref?.();
  }
  function warm({refresh=false,interactive=false}={}) {
    if(!account||junior||!visible()||service.current?.(account)?.enabled===false)return null;
    if(!interactive&&permission&&permission.state!=='granted')return null;
    if(pending)return pending;
    const now=Date.now();
    if(!refresh&&valid(prepared)&&now<refreshAt)return Promise.resolve(prepared);
    const controller=new AbortController(), owner=account, version=epoch;
    read=controller;
    const options={db,accountId:owner,coarseCache:true,signal:controller.signal,preciseTimeout:12000,
      fresh:refresh,automatic:!interactive,lowPowerOnly:!interactive,notifyWeatherOnRead:false};
    pending=service.readPosition(options).then(fix=>{
      if(read!==controller||epoch!==version||owner!==account||!visible()||!valid(fix))return null;
      prepared=fix; refreshAt=Date.now()+REFRESH;
      for(const callback of updates)callback({...fix});
      return fix;
    }).finally(()=>{if(read===controller){read=null;pending=null;schedule();}});
    // A foreground warm-up can legitimately fail when consent or signal is unavailable.
    pending.catch(()=>{});
    return pending;
  }
  function permissionChanged() {
    if(permission?.state!=='granted'){invalidate();if(account)service.forget(account);}
    else if(visible())checkSession();
  }
  async function observePermission(){
    try {
      const result=await surface.navigator?.permissions?.query({name:'geolocation'});
      if(disposed||!result||permission===result)return;
      permission?.removeEventListener?.('change',permissionChanged);
      permission=result;
      permission.addEventListener?.('change',permissionChanged);
      if(permission.state!=='granted' && (read||prepared))permissionChanged();
    }catch{}
  }
  function sessionChanged(session) {
    if(disposed)return;
    const user=session?.user;
    const next=user&&!user.is_anonymous?user.id:'';
    const restricted=user?.app_metadata?.park_guardian_account===true||user?.role==='park_junior'
      ||user?.app_metadata?.agit_guardian_account===true||user?.role==='agit_junior';
    // A restored tab must drop the continuity flag as soon as it sees a logout.
    try{if(next)surface.sessionStorage.setItem(CONTINUITY,'1');else surface.sessionStorage.removeItem(CONTINUITY);}catch{}
    const wasKnown=identityKnown;identityKnown=true;
    if(next===account&&restricted===junior)return;
    invalidate(wasKnown,'account');unsubscribe();unsubscribe=()=>{};
    if(account)service.forget(account);
    account=next;junior=restricted;
    if(!account||junior)return;
    unsubscribe=service.subscribe(account,choice=>{
      if(!choice.enabled)invalidate();
      else if(!read&&visible())void warm();
    });
    if(visible())void warm();
  }
  async function checkSession() {
    const revision=authRevision;
    try {
      const {data,error}=await db.auth.getSession();
      if(error)throw error;
      if(revision!==authRevision||disposed)return;
      sessionChanged(data.session);
      if(visible()&&(!permission||permission.state==='granted'))void warm();
    }catch{if(revision===authRevision&&!disposed)invalidate();}
  }
  async function readForOutings({interactive=false,force=false,signal}={}) {
    const revision=authRevision;
    const {data,error}=await db.auth.getSession();
    if(error||revision!==authRevision||signal?.aborted)throw blocked();
    if(disposed||!visible())throw blocked();
    sessionChanged(data.session);
    if(!account)return null;
    if(junior)throw blocked();
    const owner=account, version=epoch;
    const validate=async()=>{
      const session=await db.auth.getSession();
      if(signal?.aborted||session.error||session.data?.session?.user?.id!==owner||account!==owner||epoch!==version||
        !visible()||service.current?.(owner)?.enabled===false)throw blocked();
    };
    let granted=permission;
    try{if(!granted)granted=await surface.navigator?.permissions?.query?.({name:'geolocation'});}catch{}
    if(granted?.state==='denied')throw Object.assign(blocked(),{code:'denied'});
    if(!interactive&&granted?.state!=='granted')throw Object.assign(blocked(),{code:'prompt'});
    // Join the account-checked foreground read first. An explicit tap may retry
    // a failed low-power fix or continue after the browser was awaiting consent.
    if(pending&&(force||!valid(prepared)||granted?.state!=='granted')){
      try{await pending;}catch(error){
        const retryable=['timeout','unavailable','inaccurate'].includes(error?.code);
        const awaitingConsent=error?.code==='prompt'&&granted?.state!=='granted';
        if(!interactive||(!retryable&&!awaitingConsent))throw error;
      }
    }
    await validate();
    const choice=await service.preference(db,owner);
    if(!choice.enabled)throw blocked();
    await validate();
    const usePrepared=!force&&valid(prepared)&&granted?.state==='granted';
    const fix=usePrepared?prepared:await warm({refresh:force,interactive});
    await validate();
    if(granted&&granted.state!=='granted')throw Object.assign(blocked(),{code:granted.state==='denied'?'denied':'prompt'});
    if(!valid(fix))throw Object.assign(blocked(),{code:'unavailable'});
    return {latitude:fix.latitude,longitude:fix.longitude,accuracy:fix.accuracy,capturedAt:fix.capturedAt};
  }
  const bridge=Object.freeze({prepare:()=>warm(),readForOutings,
    readPreparedPosition:()=>readForOutings().catch(()=>null),
    subscribe(onPosition,onClear){updates.add(onPosition);clearListeners.add(onClear);return()=>{updates.delete(onPosition);clearListeners.delete(onClear);};}
  });
  surface.OjjudaFestivalLocation=bridge;
  const {data:{subscription}}=db.auth.onAuthStateChange((_event,session)=>{
    const revision=++authRevision;
    setTimeout(()=>{if(revision===authRevision)sessionChanged(session);},0);
  });
  const onVisible=()=>{if(surface.document.hidden)invalidate();else void checkSession();};
  const onHide=event=>{away=true;invalidate();if(!event.persisted)dispose();};
  const onShow=()=>{away=false;void checkSession();};
  function dispose() {
    if(disposed)return;
    disposed=true;invalidate();unsubscribe();subscription.unsubscribe();
    permission?.removeEventListener?.('change',permissionChanged);updates.clear();clearListeners.clear();
    if(surface.OjjudaFestivalLocation===bridge)delete surface.OjjudaFestivalLocation;
    surface.document.removeEventListener('visibilitychange',onVisible);
    surface.removeEventListener('pagehide',onHide);surface.removeEventListener('pageshow',onShow);
  }
  surface.document.addEventListener('visibilitychange',onVisible);
  surface.addEventListener('pagehide',onHide);surface.addEventListener('pageshow',onShow);
  void observePermission();void checkSession();
  return dispose;
}

export function startOutingLocation(surface=window){
  if(surface.OjjudaFestivalLocation)return Promise.resolve(surface.OjjudaFestivalLocation);
  if(!surface.OjjudaOutingLocationReady){
    surface.OjjudaOutingLocationReady=surface.OjjudaGetClient().then(db=>{
      if(!surface.OjjudaFestivalLocation)warmLocationOnAgit(db,{surface,service:surface.OjjudaLocation});
      return surface.OjjudaFestivalLocation;
    }).catch(error=>{delete surface.OjjudaOutingLocationReady;throw error;});
  }
  return surface.OjjudaOutingLocationReady;
}
if(typeof window!=='undefined'&&window.top===window){
  const start=()=>{if(window.OjjudaGetClient)void startOutingLocation().catch(()=>{});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
}
