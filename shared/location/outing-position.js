/* Each feature owns its request, user preference and cleanup. No cross-feature position cache. */
(function(surface){
  'use strict';
  if(surface.OjjudaOutingPosition)return;
  let ready=null,subscription=null,unsubscribe=null,identity=null,away=false,permission=null;
  const listeners=new Set(),pending=new Set();
  function insideAgitTab(){
    try{
      const parent=surface.parent,frame=surface.frameElement;
      return !!frame&&parent===surface.top&&parent.location.origin===surface.location.origin&&
        surface.location.pathname==='/doori/'&&parent.document.getElementById('world-together-tab')===frame&&
        parent.document.documentElement.classList.contains('world-together-open')&&frame.clientWidth>0&&frame.clientHeight>0;
    }catch{return false;}
  }
  function authHost(){
    if(insideAgitTab()&&surface.parent.OjjudaGetClient)return surface.parent;
    if(surface.OjjudaGetClient)return surface;
    try{
      const parent=surface.parent;
      if(parent!==surface&&parent.location.origin===surface.location.origin&&parent.OjjudaGetClient)return parent;
    }catch{}
    return surface;
  }
  function hasContext(){
    if(nativeApp())return true;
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
    for(const controller of pending)controller.abort(failure(reason==='hidden'?'cancelled':reason));
    if(identity&&identity!=='restricted')surface.OjjudaLocation?.clearPosition?.(identity);
    for(const listener of listeners)listener(null,reason);
  }
  function permissionChanged(){
    if(permission?.state!=='granted')invalidate('denied');
  }
  async function watchPermission(deferDenial=false){
    let status;
    try{status=await surface.navigator.permissions?.query({name:'geolocation'});}catch{}
    if(status&&status!==permission&&!away){
      permission?.removeEventListener?.('change',permissionChanged);
      permission=status;
      status.addEventListener?.('change',permissionChanged);
    }
    if(status?.state==='denied'&&!deferDenial)throw failure('denied');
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
  function androidVersion(){
    try{
      const value=surface.sessionStorage.getItem('ojjuda:agit:settings-link');
      return value==='3'?3:value==='2'?2:value==='1'?1:0;
    }catch{return 0;}
  }
  function nativeApp(){return androidVersion()===3;}
  function isMeasuring(){
    try{return nativeApp()&&surface.top.OjjudaAgitDevice?.measuring(surface);}catch{return false;}
  }
  function sensor(){
    // Android resolves delegation against the requesting document URL.
    // The installed shell owns /agit/, not the public directory addresses.
    // Use only the OS API, never a parent feature's permission or stored fix.
    try{
      if(androidVersion()===2 && surface.top!==surface &&
         surface.top.location.origin===surface.location.origin &&
         surface.top.location.pathname==='/agit/app.html' &&
         surface.document.featurePolicy?.allowsFeature('geolocation')!==false)
        return surface.top.navigator.geolocation;
    }catch{}
    return surface.navigator.geolocation;
  }
  // Pause the GPS deadline while the Android permission sheet has focus.
  // A hard ceiling still releases abandoned requests, including a missed focus.
  function mapDeadline(callback,ms){
    let timer,ceiling,host,stopped=false;
    function clear(){
      stopped=true;clearTimeout(timer);clearTimeout(ceiling);
      host?.removeEventListener?.('blur',pause);
      host?.removeEventListener?.('focus',start);
    }
    function fire(){if(!stopped){clear();callback();}}
    function pause(){clearTimeout(timer);timer=null;}
    function start(){if(!stopped&&timer==null)timer=setTimeout(fire,ms);}
    start();
    if(surface.location?.pathname==='/doori/'&&/; wv\)/.test(surface.navigator?.userAgent||'')){
      try{
        if(surface.top.location.origin!==surface.location.origin)return clear;
        host=surface.top;
        host.addEventListener('blur',pause);
        host.addEventListener('focus',start);
        ceiling=setTimeout(fire,ms+90000);
        if(host.document.hasFocus?.()===false)pause();
      }catch{ /* Keep the original deadline for other hosts. */ }
    }
    return clear;
  }
  function directoryFix(signal,authorize,progress){
    const geo=sensor();
    if(!geo||surface.isSecureContext===false)throw failure('unsupported');
    return new Promise((resolve,reject)=>{
      let done=false,precise=false,best=null,watch=null,deadline,grace,slow;
      let reason='timeout';
      function finish(error){
        if(done)return;
        done=true;
        deadline?.();clearTimeout(grace);slow?.();
        if(watch!=null)geo.clearWatch(watch);
        signal.removeEventListener('abort',cancel);
        if(error)reject(error);
        else if(best)resolve(best);
        else reject(failure(reason));
      }
      function cancel(){finish(signal.reason||failure('cancelled'));}
      function receive(value){
        if(done)return;
        const {latitude,longitude,accuracy}=value?.coords||{};
        const capturedAt=value?.timestamp??Date.now();
        const age=Date.now()-capturedAt;
        if(Number.isFinite(latitude)&&Math.abs(latitude)<=90&&Number.isFinite(longitude)&&Math.abs(longitude)<=180&&
           Number.isFinite(capturedAt)&&age>=0&&age<=60000&&Number.isFinite(accuracy)&&accuracy>=0&&accuracy<=5000){
          if(!best||accuracy<best.accuracy)best={latitude,longitude,accuracy,capturedAt};
          if(accuracy<=2000){finish();return;}
          if(!grace)grace=setTimeout(()=>finish(),1800);
        }
        reason='inaccurate';
        if(!precise)improve();
      }
      function failed(error){
        if(done)return;
        if(error?.code===1||error?.name==='SecurityError'||error?.name==='NotAllowedError'){finish(failure('denied'));return;}
        if(reason!=='inaccurate')reason=error?.code===3?'timeout':'unavailable';
        if(!precise)improve();
      }
      async function improve(){
        if(done||precise)return;
        precise=true;
        slow?.();
        try{await authorize(true);}catch(error){finish(error);return;}
        if(done)return;
        progress?.(best?'대략적인 위치를 받았어요. 오차를 줄이고 있어요.':'정밀 위치를 확인하고 있어요.');
        deadline=mapDeadline(()=>finish(),12000);
        const options={enableHighAccuracy:true,timeout:12000,maximumAge:0};
        try{
          if(typeof geo.watchPosition==='function'&&typeof geo.clearWatch==='function'){
            watch=geo.watchPosition(receive,failed,options);
            if(done&&watch!=null)geo.clearWatch(watch);
          }else geo.getCurrentPosition(receive,failed,options);
        }catch(error){failed(error);finish();}
      }
      if(signal.aborted){cancel();return;}
      signal.addEventListener('abort',cancel,{once:true});
      progress?.('내 위치를 확인하고 있어요.');
      // Keep the network provider alive while GPS starts on slow devices.
      slow=mapDeadline(improve,1800);
      try{geo.getCurrentPosition(receive,failed,{enableHighAccuracy:false,timeout:10000,maximumAge:0});}
      catch(error){failed(error);}
    });
  }
  async function measure(controller,interactive,force,onProgress,feature){
    const signal=controller.signal;
    const native=nativeApp();
    if(native&&!interactive)throw failure('prompt');
    function check(){
      if(signal.aborted)throw signal.reason;
      if(away||surface.document.hidden)throw failure('cancelled');
    }
    check();
    const session=client().then(async db=>{
      check();
      if(!subscription)subscription=db.auth.onAuthStateChange((_event,session)=>changeAccount(account(session))).data.subscription;
      const service=surface.OjjudaLocation;
      const getSession=()=>service?.readOutingSession?service.readOutingSession(db):db.auth.getSession();
      let result=await getSession();
      if(result?.error && interactive && !result.data?.session){
        check();
        onProgress?.('로그인 상태를 다시 확인하고 있어요.');
        result=await getSession();
      }
      return {db,result};
    });
    // Only an explicit restaurant tap can offer browser permission recovery.
    // Resolve the member, guardian restrictions and app switch before offering it.
    const recoverable=interactive&&surface.OjjudaLocation?.app==='restaurants';
    const [{db,result},status]=await Promise.all([session,native?null:watchPermission(recoverable)]);
    const service=surface.OjjudaLocation;
    check();
    if(!service)throw failure('unavailable');
    const reuse=['restaurants','date','festival'].includes(service.app);
    const direct=interactive&&(reuse||service.app==='doori');
    function current({data,error}){
      check();
      if(error)throw failure('account');
      changeAccount(account(data.session));
      check();
      if(identity==='restricted')throw failure();
      return identity;
    }
    const owner=current(result);
    if(!interactive&&status?.state!=='granted')throw failure('prompt');
    const cache=reuse&&!force;
    const options={signal,onProgress,fresh:!cache,cache,coarseCache:cache,notifyWeatherOnRead:false,automatic:!interactive,
      lowPowerOnly:!interactive,preciseTimeout:12000,permissionStatus:reuse?status??null:undefined};
    let choice;
    if(owner){
      choice=await service.preference(db,owner,{refresh:true,signal,sessionCheck:result});
      check();
      if(!choice.enabled){
        if(!interactive||!surface.confirm('이 앱에서만 위치 사용을 켤까요?'))throw failure();
        current(await db.auth.getSession());
        choice=await service.setPreference(db,owner,true,choice.version);
        check();
        if(!choice.enabled)throw failure();
      }
      if(!unsubscribe)unsubscribe=service.subscribe(owner,next=>{if(!next.enabled)invalidate('disabled');});
    }
    check();
    const readFix=sessionCheck=>owner?service.readPosition({...options,db,accountId:owner,sessionCheck}):service.readGuestPosition(options);
    let fix,retried=false,usingTabPermission=false;
    async function localFix(){
      // Automatic retry remains low power and requires existing permission.
      check();
      const sessionNow=await db.auth.getSession();
      current(sessionNow);
      if(status?.state!=='granted')throw failure('prompt');
      if(owner){
        const allowed=await service.preference(db,owner,{refresh:true,signal,sessionCheck:sessionNow});
        if(!allowed.enabled||allowed.version!==choice.version)throw failure();
      }
      check();
      if(status.state!=='granted')throw failure('prompt');
      // The shared driver's short first attempt can miss a cold provider.
      // Keep the second fix local and recheck the account before returning it.
      return new Promise((resolve,reject)=>{
        surface.navigator.geolocation.getCurrentPosition(position=>{
          const {latitude,longitude,accuracy}=position.coords||{};
          if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||
             !Number.isFinite(accuracy)||accuracy<0||accuracy>2000){reject(failure('inaccurate'));return;}
          resolve({latitude,longitude,accuracy,capturedAt:Number.isFinite(position.timestamp)?position.timestamp:Date.now()});
        },error=>reject(failure(error?.code===1?'denied':error?.code===3?'timeout':'unavailable')),
        {enableHighAccuracy:false,timeout:6000,maximumAge:0});
      });
    }
    if(direct){
      // Preserve the first usable device fix while asking for a better one.
      // This directory-only read never publishes a coarse fix to shared storage.
      const authorize=async retry=>{
        check();
        if(owner)await service.authorizePosition(db,owner,{signal,sessionCheck:retry?undefined:result});
        check();
        if(status?.state==='denied')throw Object.assign(failure('denied'),{canRequest:recoverable});
      };
      await authorize(false);
      retried=true;
      try{
        if(native){
          const bridge=surface.top.OjjudaAgitDevice;
          const scope=service.app==='doori'&&feature==='planner'?'planner':service.app;
          try{
            if(!bridge)throw failure('connection');
            fix=await bridge.read(surface,scope,signal);
          }catch(error){
            // Some Play providers do not establish a messaging channel.
            // Never open a browser, prompt twice, or retry an Android refusal.
            if(error?.code!=='connection'||scope!=='doori'||!insideAgitTab())throw error;
            check();
            const permission=await watchPermission(true);
            if(permission?.state!=='granted')throw error;
            usingTabPermission=true;
            fix=await directoryFix(signal,async retry=>{
              await authorize(retry);
              if(!insideAgitTab()||permission.state!=='granted')throw failure('cancelled');
            },onProgress);
          }
        }else fix=await directoryFix(signal,authorize,onProgress);
      }
      catch(error){
        if(error?.code==='denied'&&recoverable&&!signal.aborted)error.canRequest=true;
        throw error;
      }
    }else{
      try{fix=await readFix(result);}
      catch(error){
        if(!reuse||!['timeout','unavailable'].includes(error?.code))throw error;
        retried=true;
        fix=await localFix();
      }
    }
    check();
    const latestSession=!retried&&service.readOutingSession?await service.readOutingSession(db,result):await db.auth.getSession();
    current(latestSession);
    if(owner){
      const latest=await service.preference(db,owner,{refresh:retried||!reuse,signal,sessionCheck:latestSession});
      check();
      if(!latest.enabled||latest.version!==choice.version)throw failure();
    }
    if(usingTabPermission&&!insideAgitTab())throw failure('cancelled');
    const latestPermission=usingTabPermission?await watchPermission():native||reuse?status:await watchPermission();
    check();
    if(latestPermission?.state==='denied')throw failure('denied');
    if(!interactive&&latestPermission?.state!=='granted')throw failure('prompt');
    return {coords:{latitude:fix.latitude,longitude:fix.longitude,accuracy:fix.accuracy},timestamp:fix.capturedAt};
  }
  async function read({signal,interactive=false,force=false,onProgress,feature}={}){
    if(signal?.aborted||away||surface.document.hidden)throw failure('cancelled');
    if(!hasContext())throw failure('account');
    const controller=new AbortController();
    pending.add(controller);
    const cancel=()=>controller.abort(failure('cancelled'));
    const stopTimer=mapDeadline(()=>controller.abort(failure('timeout')),interactive?20000:12000);
    signal?.addEventListener?.('abort',cancel,{once:true});
    try{
      return await Promise.race([measure(controller,interactive,force,interactive?onProgress:undefined,feature),new Promise((_,reject)=>{
        controller.signal.addEventListener('abort',()=>reject(controller.signal.reason),{once:true});
      })]);
    }catch(error){
      if(!controller.signal.aborted&&['account','disabled','denied'].includes(error?.code))invalidate(error.code);
      throw error;
    }finally{
      controller.abort();
      stopTimer();signal?.removeEventListener?.('abort',cancel);pending.delete(controller);
    }
  }
  function subscribe(callback){listeners.add(callback);return()=>listeners.delete(callback);}
  surface.document.addEventListener('visibilitychange',()=>{if(surface.document.hidden&&!isMeasuring())invalidate('hidden');});
  surface.addEventListener('pagehide',()=>{
    away=true;invalidate('hidden');unsubscribe?.();unsubscribe=null;
    permission?.removeEventListener?.('change',permissionChanged);permission=null;
    subscription?.unsubscribe();subscription=null;ready=null;identity=null;
  });
  surface.addEventListener('pageshow',()=>{away=false;});
  function message(error){
    const code=error?.code;
    if(code==='connection')return '아지트에 연결하지 못했어요. 앱을 다시 열어 주세요.';
    if(code==='denied'||code===1){
      if(androidVersion()===1)return '현재 아지트에서 위치 요청을 완료하지 못했어요. 앱을 업데이트해 주세요.';
      if(androidVersion()>=2)return '아지트의 위치 권한을 확인해 주세요.';
    }
    return code==='account'?'로그인 확인에 실패했어요. 아지트에서 로그인 상태를 확인한 뒤 다시 눌러 주세요.':code==='denied'||code===1?'위치 권한이 꺼져 있어요.':code==='disabled'||code==='guardian'?'이 앱의 위치 사용이 꺼져 있어요.':
      code==='prompt'?'내 주변을 눌러 위치를 허용해 주세요.':code==='timeout'||code===3?'위치 확인 시간이 초과됐어요. 다시 시도해 주세요.':
      code==='inaccurate'?'위치 오차가 커요. 휴대폰에서 정확한 위치를 허용한 뒤 다시 시도해 주세요.':
      code==='unavailable'||code===2?'위치 신호를 받지 못했어요. 휴대폰 위치 기능을 켜고 다시 시도해 주세요.':
      code==='cancelled'?'위치 확인을 취소했어요.':'위치를 확인하지 못했어요. 다시 시도해 주세요.';
  }
  // Direct guest requests only. Managed accounts use the authorized reader above.
  function device(interactive,active){
    const geo=sensor();
    if(!geo)return geo;
    return {getCurrentPosition(success,fail,options){
      let precise=false,done=false;
      const current=()=>!done&&!away&&!surface.document.hidden&&active();
      function attempt(){
        const high=precise;
        const timeout=interactive?(high?12000:4500):12000;
        // The provider may never call either callback, including while permission is pending.
        const timer=setTimeout(()=>failed({code:3}),timeout);
        function take(){
          clearTimeout(timer);
          return current()&&high===precise;
        }
        function failed(error){
          if(!take())return;
          if(interactive&&!high&&(error?.code===2||error?.code===3)&&!hasContext()){
            precise=true;attempt();return;
          }
          done=true;fail(error);
        }
        try{
          geo.getCurrentPosition(value=>{
            if(!take())return;
            done=true;success(value);
          },failed,{...options,enableHighAccuracy:high,maximumAge:0,timeout});
        }catch(error){failed(error);}
      }
      attempt();
    }};
  }
  function nearest(active,name,distance,accuracy){
    const line=surface.document.getElementById('nearby-distance');
    if(!line)return;
    line.hidden=!active;
    const origin=Number.isFinite(accuracy)&&accuracy>1000
      ? '대략적 위치(오차 약 '+(accuracy/1000).toFixed(1)+'km)에서 ' : '내 위치에서 ';
    line.textContent=!active?'':distance?origin+distance+' · '+name:'내 위치 확인 완료 · 이 조건에 거리 표시 가능한 곳이 없어요.';
  }
  // A user action opens Agit's own foreground permission activity.
  function settingsLink(container,error,retry){
    if(!container)return;
    container.querySelector('[data-phone-location]')?.remove();
    const version=androidVersion();
    const denied=error?.code==='denied'||error?.code===1;
    if(!version||(denied?version<2:!['timeout','unavailable',2,3].includes(error?.code)))return;
    const link=surface.document.createElement('a');
    link.dataset.phoneLocation='1';
    link.textContent=version>=2?'아지트 위치 설정':'휴대폰 위치 켜기';
    link.href='intent://agit-location/enable#Intent;scheme=ojjuda;package=kr.ojjuda.agit;end';
    link.addEventListener('click',()=>{
      let left=false;
      const cleanup=()=>{
        clearTimeout(expire);
        surface.document.removeEventListener('visibilitychange',resume,true);
        surface.removeEventListener('pagehide',cleanup);
      };
      const resume=()=>{
        if(surface.document.hidden){left=true;return;}
        if(!left)return;
        cleanup();
        if(link.isConnected&&!container.hidden)retry();
      };
      const expire=setTimeout(cleanup,120000);
      surface.addEventListener('pagehide',cleanup);
      surface.document.addEventListener('visibilitychange',resume,true);
    },{once:true});
    container.append(link);
  }
  surface.OjjudaOutingPosition=Object.freeze({androidVersion,nativeApp,isMeasuring,settingsLink,nearest,device,read,hasContext,subscribe,message});
})(typeof window==='undefined'?globalThis:window);
