/* Each directory measures in its own window. Only authentication can come from a parent. */
(function(surface){
  'use strict';
  if(surface.OjjudaOutingPosition)return;
  let ready=null,subscription=null,unsubscribe=null,identity=null,away=false,permission=null;
  const listeners=new Set(),pending=new Set();
  function authHost(){
    if(surface.OjjudaGetClient)return surface;
    try{
      const parent=surface.parent;
      if(parent!==surface&&parent.location.origin===surface.location.origin&&parent.OjjudaGetClient)return parent;
    }catch{}
    return surface;
  }
  function hasContext(){
    if(authHost().OjjudaGetClient)return true;
    try{
      for(let i=0;i<surface.localStorage.length;i++)
        if(/^sb-[a-z0-9]+-auth-token$/.test(surface.localStorage.key(i)))return true;
    }catch{}
    return false;
  }
  function loadScript(url){
    return new Promise((resolve,reject)=>{
      const script=surface.document.createElement('script');
      const finish=error=>{clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();reject(error);}else resolve();};
      const timer=setTimeout(()=>finish(Error('Location account unavailable')),8000);
      script.src=url;script.onload=()=>finish();script.onerror=()=>finish(Error('Location account unavailable'));
      surface.document.head.append(script);
    });
  }
  function failure(code='disabled'){return Object.assign(Error(code),{code});}
  function invalidate(reason){
    for(const controller of pending)controller.abort(failure(reason==='hidden'?'cancelled':reason==='denied'?'denied':'disabled'));
    for(const listener of listeners)listener(null,reason);
  }
  function permissionChanged(){
    if(permission?.state!=='granted')invalidate('denied');
  }
  async function watchPermission(){
    let status;
    try{status=await surface.navigator.permissions?.query({name:'geolocation'});}catch{}
    if(status&&status!==permission&&!away){
      permission?.removeEventListener?.('change',permissionChanged);
      permission=status;
      status.addEventListener?.('change',permissionChanged);
    }
    if(status?.state==='denied')throw failure('denied');
    return status;
  }
  function account(session){
    const user=session?.user;
    const restricted=user?.app_metadata?.park_guardian_account===true||user?.role==='park_junior'||
      user?.app_metadata?.agit_guardian_account===true||user?.role==='agit_junior';
    return restricted?'restricted':user&&!user.is_anonymous?user.id:'';
  }
  function changeAccount(next){
    if(identity===next)return;
    unsubscribe?.();unsubscribe=null;
    if(identity!==null)invalidate('account');
    identity=next;
  }
  async function client(){
    if(!ready)ready=(async()=>{
      const target=authHost();
      if(!target.OjjudaGetClient){
        if(!surface.supabase?.createClient)await loadScript('/shared/vendor/supabase-js/2.117.2/supabase.js');
        await loadScript('/config.js?v=20261211-member-settings1');
      }
      return target.OjjudaGetClient();
    })().catch(error=>{ready=null;throw error;});
    return ready;
  }
  async function measure(controller,interactive){
    const signal=controller.signal;
    function check(){
      if(signal.aborted)throw signal.reason;
      if(away||surface.document.hidden)throw failure('cancelled');
    }
    check();
    const db=await client(),service=surface.OjjudaLocation;
    check();
    if(!service)throw failure('unavailable');
    if(!subscription)subscription=db.auth.onAuthStateChange((_event,session)=>changeAccount(account(session))).data.subscription;
    async function current(){
      const {data,error}=await db.auth.getSession();
      check();
      if(error)throw failure();
      changeAccount(account(data.session));
      check();
      if(identity==='restricted')throw failure();
      return identity;
    }
    const owner=await current();
    const status=await watchPermission();
    check();
    if(!interactive&&status?.state!=='granted')throw failure('prompt');
    const options={signal,fresh:true,cache:false,coarseCache:false,notifyWeatherOnRead:false,automatic:!interactive,
      lowPowerOnly:!interactive,preciseTimeout:12000};
    let choice;
    if(owner){
      choice=await service.preference(db,owner,{refresh:true,signal});
      check();
      if(!choice.enabled){
        if(!interactive||!surface.confirm('이 앱에서만 위치 사용을 켤까요?'))throw failure();
        await current();
        choice=await service.setPreference(db,owner,true,choice.version);
        check();
        if(!choice.enabled)throw failure();
      }
      if(!unsubscribe)unsubscribe=service.subscribe(owner,next=>{if(!next.enabled)invalidate('disabled');});
    }
    check();
    const fix=owner?await service.readPosition({...options,db,accountId:owner}):await service.readGuestPosition(options);
    await current();
    if(owner){
      const latest=await service.preference(db,owner,{refresh:true,signal});
      check();
      if(!latest.enabled||latest.version!==choice.version)throw failure();
    }
    const latestPermission=await watchPermission();
    check();
    if(!interactive&&latestPermission?.state!=='granted')throw failure('prompt');
    return {coords:{latitude:fix.latitude,longitude:fix.longitude,accuracy:fix.accuracy},timestamp:fix.capturedAt};
  }
  async function read({signal,interactive=false}={}){
    if(signal?.aborted||away||surface.document.hidden)throw failure('cancelled');
    if(!hasContext())throw failure('account');
    const controller=new AbortController();
    pending.add(controller);
    const cancel=()=>controller.abort(failure('cancelled'));
    const timer=setTimeout(()=>controller.abort(failure('timeout')),interactive?20000:10000);
    signal?.addEventListener?.('abort',cancel,{once:true});
    try{
      return await Promise.race([measure(controller,interactive),new Promise((_,reject)=>{
        controller.signal.addEventListener('abort',()=>reject(controller.signal.reason),{once:true});
      })]);
    }finally{
      clearTimeout(timer);signal?.removeEventListener?.('abort',cancel);pending.delete(controller);
    }
  }
  function subscribe(callback){listeners.add(callback);return()=>listeners.delete(callback);}
  surface.document.addEventListener('visibilitychange',()=>{if(surface.document.hidden)invalidate('hidden');});
  surface.addEventListener('pagehide',()=>{
    away=true;invalidate('hidden');unsubscribe?.();unsubscribe=null;
    permission?.removeEventListener?.('change',permissionChanged);permission=null;
    subscription?.unsubscribe();subscription=null;ready=null;identity=null;
  });
  surface.addEventListener('pageshow',()=>{away=false;});
  function message(error){
    const code=error?.code;
    return code==='denied'||code===1?'위치 권한이 꺼져 있어요.':code==='disabled'||code==='guardian'?'이 앱의 위치 사용이 꺼져 있어요.':
      code==='prompt'?'내 주변을 눌러 위치를 허용해 주세요.':code==='timeout'||code===3?'위치 확인 시간이 초과됐어요. 다시 시도해 주세요.':
      code==='cancelled'?'위치 확인을 취소했어요.':'위치를 확인하지 못했어요. 다시 시도해 주세요.';
  }
  surface.OjjudaOutingPosition=Object.freeze({read,hasContext,subscribe,message});
})(typeof window==='undefined'?globalThis:window);
