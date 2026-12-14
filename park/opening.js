/* Start the first card read while the rest of Park's tools download and initialize. */
(() => {
  'use strict';
  if(window.OjjudaParkFeedStarted)return;
  const opening={client:null};
  let active=true,claimed=false,startedRead=false,timedOut=false,owner,subscription,timer;
  const controller=new AbortController();
  const cancelled=new Promise(resolve=>controller.signal.addEventListener('abort',()=>resolve(undefined),{once:true}));
  const cleanup=()=>{
    active=false;controller.abort();clearTimeout(timer);subscription?.unsubscribe();
    window.removeEventListener('pagehide',cleanup);
    // Release the closure holding the response, while keeping the shared client.
    delete window.OjjudaParkOpening?.take;
  };
  window.addEventListener('pagehide',cleanup,{once:true});
  timer=setTimeout(cleanup,8500);
  const request=(async()=>{
    let client;
    try{
      const host=window.parent;
      if(host!==window && host.location.origin===location.origin && ['/world.html','/agit/app.html'].includes(host.location.pathname)){
        client=await host.OjjudaGetClient?.();
      }
    }catch{/* Standalone documents use their own authenticated client. */}
    if(!client){
      if((!window.supabase?.createClient || !window.OJJUDA_CONFIG) && document.readyState!=='complete'){
        // Both deferred files precede the feed. The last dependency may load
        // while the rest of the interface is still downloading.
        const dependency=document.getElementById(window.OJJUDA_CONFIG?'park-auth-sdk':'park-config');
        await new Promise(resolve=>{
          function ready(){
            dependency?.removeEventListener('load',ready);
            dependency?.removeEventListener('error',ready);
            document.removeEventListener('DOMContentLoaded',ready);
            controller.signal.removeEventListener('abort',ready);
            resolve();
          }
          dependency?.addEventListener('load',ready);
          dependency?.addEventListener('error',ready);
          document.addEventListener('DOMContentLoaded',ready,{once:true});
          controller.signal.addEventListener('abort',ready,{once:true});
        });
      }
      const config=window.OJJUDA_CONFIG;
      if(!active||!config?.supabaseUrl||!config?.supabaseKey||!window.supabase?.createClient)return;
      client=opening.client||(window.ojjudaSupabase ||= window.supabase.createClient(config.supabaseUrl,config.supabaseKey));
      opening.client=client;
    }
    // The host client is used only for this short read. The iframe's other tools
    // keep their own client so retired frames cannot leave host auth listeners behind.
    const {data,error}=await client.auth.getSession();
    if(error||!active)return;
    const memberId=value=>value?.user?.is_anonymous ? null : value?.user?.id || null;
    owner=memberId(data?.session);
    subscription=client.auth.onAuthStateChange((_event,current)=>{
      if(memberId(current)!==owner)cleanup();
    }).data?.subscription;
    // A deep link needs its card, not an unused page of the general feed.
    if(new URL(location.href).searchParams.has('card'))return;
    // If the full feed has already started, do not issue a redundant warm-up query.
    if(window.OjjudaParkFeedStarted)return;
    startedRead=true;
    clearTimeout(timer);
    // The first TLS connection and CORS preflight share this request's budget.
    timer=setTimeout(()=>{timedOut=true;cleanup();},18000);
    const page={p_sort:'recent',p_limit:20,p_cursor:{offset:0}};
    const requestedAt=new Date().toISOString(),name=owner?'list_cards':'guest_card_feed';
    const read=rpcName=>client.schema('ojjuda_note').rpc(rpcName,
      owner?{...page,p_lat:null,p_lon:null,p_radius_m:30000}:page).abortSignal(controller.signal);
    let result=await read(name+'_page');
    if(active&&['PGRST202','42883'].includes(result.error?.code))result=await read(name);
    if(!active||result.error)return;
    // Only public catalog pictures are warmed. Private uploads still use their normal access checks.
    for(const card of (result.data||[]).filter(card=>card.kind==='memo'&&!card.tags?.includes('19금')).slice(0,3)){
      const key=String(card.photo_key||card.background_key||'');
      if(!/^\d{2,3}$/.test(key)||Number(key)<10||Number(key)>297)continue;
      const image=new Image();image.decoding='async';
      if(document.documentElement.hasAttribute('data-park-webp')){
        image.sizes='min(100vw, 750px)';
        image.srcset=[480,800,1200].map(width=>`/note/assets/cards/${width}/${key}.webp ${width}w`).join(', ');
      }
      image.src=`/note/assets/${key}.jpg`;
    }
    return {...result,requestedAt};
  })().catch(()=>undefined);
  opening.take=function(userId){
    if(claimed||!active)return;
    claimed=true;
    // Do not hold the visible feed behind a warm-up that never reached the server.
    if(!startedRead || owner!==(userId||null)){cleanup();return Promise.resolve(undefined);}
    return Promise.race([request,cancelled]).then(result=>{
      if(timedOut){
        const error=new Error('Park feed timed out');
        error.name='TimeoutError';
        throw error;
      }
      return active?result:undefined;
    }).finally(cleanup);
  };
  window.OjjudaParkOpening=opening;
})();
