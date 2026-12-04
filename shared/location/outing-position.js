/* Reuse Agit's account-checked foreground location across nearby directories. */
(function(surface){
  'use strict';
  if(surface.OjjudaOutingPosition)return;
  let ready=null, bridgeUsed=null, disconnect=null;
  const listeners=new Set();
  const marker='ojjuda:outing-location-session';
  function host(){
    try{if(surface.parent!==surface&&surface.parent.location.origin===surface.location.origin)return surface.parent;}catch{}
    return surface;
  }
  function hasContext(){
    const parent=host();
    if(parent.OjjudaFestivalLocation?.readForOutings||parent.OjjudaOutingLocationReady||parent.OjjudaGetClient)return true;
    try{if(surface.sessionStorage.getItem(marker)==='1')return true;}catch{}
    // A link opened in a fresh tab may share an authenticated browser session
    // but not the previous tab's continuity flag. Inspect key names only.
    try {
      for(let i=0;i<surface.localStorage.length;i++)
        if(/^sb-[a-z0-9]+-auth-token$/.test(surface.localStorage.key(i)))return true;
    }catch{}
    return false;
  }
  function loadScript(target,url){
    return new Promise((resolve,reject)=>{
      const script=target.document.createElement('script');
      const finish=error=>{clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();reject(error);}else resolve();};
      const timer=setTimeout(()=>finish(Error('Location account unavailable')),8000);
      script.src=url;script.onload=()=>finish();script.onerror=()=>finish(Error('Location account unavailable'));
      target.document.head.append(script);
    });
  }
  function publish(fix,reason){
    const event=fix?{lat:fix.latitude,lng:fix.longitude,accuracy:fix.accuracy,checkedAt:fix.capturedAt}:null;
    for(const listener of listeners)listener(event,reason);
  }
  async function resolveBridge(){
    const parent=host();
    if(parent.OjjudaFestivalLocation?.readForOutings)return parent.OjjudaFestivalLocation;
    if(parent.OjjudaOutingLocationReady)return parent.OjjudaOutingLocationReady;
    if(!hasContext())return null;
    // A full navigation loses the exact fix. Restore the signed-in account before
    // touching its anonymous-by-default, rounded, two-minute session cache.
    if(!ready)ready=(async()=>{
      if(!parent.OjjudaGetClient){
        if(!parent.supabase?.createClient)await loadScript(parent,'/shared/vendor/supabase-js/2.117.2/supabase.js');
        await loadScript(parent,'/config.js?v=20261205-agit-junior1');
      }
      if(!parent.OjjudaLocation)await loadScript(parent,'/shared/location/location.js?v=20261205-agit-junior1');
      const api=await import('/features/home/location-warmup.mjs?v=20261205-agit-junior1');
      return api.startOutingLocation(parent);
    })().catch(error=>{ready=null;throw error;});
    return ready;
  }
  async function read({signal,interactive=false,force=false}={}){
    if(signal?.aborted)throw Object.assign(Error('cancelled'),{code:'cancelled'});
    if(!hasContext())return null;
    const controller=new AbortController();
    const request=(async()=>{
      const bridge=await resolveBridge();
      if(controller.signal.aborted)throw controller.signal.reason;
      if(!bridge?.readForOutings)throw Object.assign(Error('account'),{code:'disabled'});
      if(bridgeUsed!==bridge){
        disconnect?.();bridgeUsed=bridge;
        disconnect=bridge.subscribe?.(publish,reason=>publish(null,reason));
      }
      const value=await bridge.readForOutings({interactive,force,signal:controller.signal});
      return value?{coords:{latitude:value.latitude,longitude:value.longitude,accuracy:value.accuracy},timestamp:value.capturedAt}:null;
    })();
    return new Promise((resolve,reject)=>{
      const end=code=>{const error=Object.assign(Error(code),{code});controller.abort(error);reject(error);};
      const cancel=()=>end('cancelled');
      const timer=setTimeout(()=>end('timeout'),interactive?20000:10000);
      signal?.addEventListener?.('abort',cancel,{once:true});
      controller.signal.addEventListener('abort',cleanup,{once:true});
      function cleanup(){clearTimeout(timer);signal?.removeEventListener?.('abort',cancel);}
      request.then(resolve,reject).finally(cleanup);
    });
  }
  function subscribe(callback){listeners.add(callback);return()=>listeners.delete(callback);}
  surface.addEventListener?.('pagehide',()=>{disconnect?.();disconnect=null;bridgeUsed=null;ready=null;});
  function message(error){
    const code=error?.code;
    return code==='denied'||code===1?'위치 권한이 꺼져 있어요.':code==='disabled'||code==='guardian'?'계정의 위치 사용이 꺼져 있어요.':
      code==='prompt'?'내 주변을 눌러 위치를 허용해 주세요.':code==='timeout'||code===3?'위치 확인 시간이 초과됐어요. 다시 시도해 주세요.':
      '위치를 확인하지 못했어요. 다시 시도해 주세요.';
  }
  surface.OjjudaOutingPosition=Object.freeze({read,hasContext,subscribe,message});
})(typeof window==='undefined'?globalThis:window);
