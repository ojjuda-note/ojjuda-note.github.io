import '../../shared/location/location.js?v=20261210-app-gps1';

const MAX_AGE = 120000, REFRESH = 60000;
function valid(fix) {
  return fix && Number.isFinite(fix.latitude) && Math.abs(fix.latitude) <= 90 &&
    Number.isFinite(fix.longitude) && Math.abs(fix.longitude) <= 180 &&
    Number.isFinite(fix.accuracy) && fix.accuracy >= 0 && fix.accuracy <= 2000 &&
    Number.isFinite(fix.capturedAt) && Date.now() >= fix.capturedAt && Date.now() - fix.capturedAt < MAX_AGE;
}
export function warmLocationOnAgit(db,{surface=window,service=globalThis.OjjudaLocation}={}) {
  let account='', junior=false, epoch=0, authRevision=0, disposed=false, away=false;
  let read=null, pending=null, prepared=null, timer=null, refreshAt=0, unsubscribe=()=>{}, permission=null;
  let saving=false;
  const later=surface.setTimeout?.bind(surface)||setTimeout;
  const cancelTimer=surface.clearTimeout?.bind(surface)||clearTimeout;
  const visible=()=>!disposed&&!away&&!surface.document.hidden&&
    !surface.document.documentElement?.classList?.contains?.('world-park-active')&&
    !/(?:^|[?&])(?:place|tab)=park(?:&|$)/.test(surface.location?.search||'');
  function invalidate() {
    epoch++; cancelTimer(timer); timer=null;
    read?.abort(); read=null; pending=null; prepared=null; refreshAt=0;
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
    if(next===account&&restricted===junior)return;
    invalidate();unsubscribe();unsubscribe=()=>{};
    if(account)service.forget(account);
    account=next;junior=restricted;
    if(!account||junior)return;
    unsubscribe=service.subscribe(account,choice=>{
      paintChoice(choice);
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
  function paintChoice(choice) {
    const button=surface.document.querySelector?.('[data-agit-gps]');
    if(!button||button.dataset.agitGps!==account)return;
    button.setAttribute('aria-checked',String(choice.enabled));
  }
  async function toggle(event) {
    const button=event.target.closest?.('[data-agit-gps]');
    if(!button||!account||button.dataset.agitGps!==account||junior||saving)return;
    const owner=account,next=button.getAttribute('aria-checked')!=='true';
    saving=button.disabled=true;
    try{
      const choice=await service.preference(db,owner,{refresh:true});
      if(owner!==account||disposed||!button.isConnected)return;
      const updated=choice.enabled===next?choice:await service.setPreference(db,owner,next,choice.version);
      if(owner===account)paintChoice(updated);
    }catch{
      if(owner===account)surface.alert?.('아지트 위치 설정을 저장하지 못했어요. 다시 시도해 주세요.');
    }finally{button.disabled=false;saving=false;}
  }
  surface.document.addEventListener('click',toggle);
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
    permission?.removeEventListener?.('change',permissionChanged);
    surface.document.removeEventListener('click',toggle);
    surface.document.removeEventListener('visibilitychange',onVisible);
    surface.removeEventListener('pagehide',onHide);surface.removeEventListener('pageshow',onShow);
  }
  surface.document.addEventListener('visibilitychange',onVisible);
  surface.addEventListener('pagehide',onHide);surface.addEventListener('pageshow',onShow);
  void observePermission();void checkSession();
  return dispose;
}

if(typeof window!=='undefined'&&window.top===window){
  const start=()=>{if(window.OjjudaGetClient)void window.OjjudaGetClient().then(db=>warmLocationOnAgit(db)).catch(()=>{});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
}
