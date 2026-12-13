const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../shared/location/location.js'),'utf8');
const settle=()=>new Promise(setImmediate);
const storage=map=>({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)});

test('Two Pajang views reuse their own app’s recent fix and off/on choice without reusing revoked or stale locations',async()=>{
  const sessions=new Map(),settings=new Map(),channels=new Set(),host={location:{origin:'https://ojjuda.test'},OjjudaLocation:{app:'pajang'}};
  class Channel{
    constructor(){channels.add(this);}unref(){}
    postMessage(data){for(const peer of channels)if(peer!==this)queueMicrotask(()=>peer.onmessage?.({data:structuredClone(data)}));}
  }
  function page(owner='member',top=host){
    const state={calls:0,mode:'ok',permission:'granted'};
    const document=new EventTarget();document.hidden=false;
    const db={auth:{getSession:async()=>({data:{session:{user:{id:owner}}}})},rpc:async(name,args)=>{
      assert.equal(name,'ojjuda_location_preference');assert.equal(args.p_account_id,owner);
      let choice=settings.get(owner)||{enabled:true,version:0};
      if(typeof args.p_enabled==='boolean'){
        if(args.p_expected_version!==choice.version)return {error:{code:'PT412',message:'stale'}};
        choice={enabled:args.p_enabled,version:choice.version+1};settings.set(owner,choice);
      }
      return {data:choice};
    }};
    const context=vm.createContext({console,Map,Set,Error,DOMException,AbortController,Date,Number,JSON,Promise,
      setTimeout,clearTimeout,setInterval,clearInterval,queueMicrotask,BroadcastChannel:Channel,document,
      location:{origin:'https://ojjuda.test',pathname:'/features/pajang/'},top,sessionStorage:storage(sessions),localStorage:storage(new Map()),addEventListener(){},
      navigator:{permissions:{query:async()=>({state:state.permission})},geolocation:{
        getCurrentPosition(ok,fail){state.calls++;if(state.mode==='hold'){state.late=ok;return;}
          if(state.mode==='deny'){fail({code:1});return;}ok({coords:{latitude:37.5665,longitude:126.978,accuracy:30},timestamp:Date.now()});},
        watchPosition(){throw Error('a good fix must not retry');},clearWatch(){}
      }}});
    vm.runInContext(source,context);
    return {state,api:context.OjjudaLocation,read:options=>context.OjjudaLocation.readPosition({db,accountId:owner,...options}),
      pref:()=>context.OjjudaLocation.preference(db,owner,{refresh:true}),
      set:async enabled=>{const p=await context.OjjudaLocation.preference(db,owner,{refresh:true});return context.OjjudaLocation.setPreference(db,owner,enabled,p.version);}};
  }
  const otherView=page(),pajang=page();
  const first=await otherView.read();assert.equal(otherView.state.calls,1);
  assert.equal((await pajang.read()).latitude,first.latitude);assert.equal(pajang.state.calls,0,'a sibling frame shares the in-memory fix');
  const persisted=JSON.parse(sessions.get('ojjuda:gps:v1:pajang:fix2:member'));
  assert.equal(persisted.latitude,37.57);assert.equal(persisted.longitude,126.98);
  assert.equal(persisted.accuracy,830,'the rounded point includes its added uncertainty');
  const afterNavigation=page('member',{location:{origin:'https://ojjuda.test'}});
  assert.equal((await afterNavigation.read({coarseCache:true})).latitude,37.57);assert.equal(afterNavigation.state.calls,0);
  await otherView.set(false);await settle();
  assert.equal(pajang.api.current('member').enabled,false);assert.equal(sessions.size,0);
  await assert.rejects(pajang.read(),{code:'disabled'});assert.equal(pajang.state.calls,0);
  const reentry=page();assert.equal((await reentry.pref()).enabled,false,'saved off survives a new page');
  await pajang.set(true);await settle();assert.equal(otherView.api.current('member').enabled,true);
  assert.ok(await otherView.read());assert.equal(otherView.state.calls,2,'off clears the previous fix');
  otherView.state.mode='hold';const pending=otherView.read({fresh:true});const cancelled=assert.rejects(pending,{code:'disabled'});
  await settle();await pajang.set(false);await cancelled;
  otherView.state.late({coords:{latitude:38,longitude:128,accuracy:30},timestamp:Date.now()});await settle();
  assert.equal(sessions.size,0,'a late fix cannot restore coordinates after off');
  pajang.api.acceptPreference('member',{enabled:true,version:0});assert.equal(pajang.api.current('member').enabled,false);
  const other=page('another-member');assert.equal((await other.pref()).enabled,true);await other.read();assert.equal(other.state.calls,1);
  await pajang.set(true);pajang.state.mode='ok';await pajang.read({fresh:true});
  pajang.state.permission='denied';pajang.state.mode='deny';
  await assert.rejects(pajang.read(),{code:'denied'});assert.equal(sessions.has('ojjuda:gps:v1:pajang:fix2:member'),false,'revoking browser permission clears the cache');
  pajang.state.permission='granted';pajang.state.mode='ok';await pajang.read({fresh:true});
  host.__ojjudaLocationMemory.clear();
  const old=JSON.parse(sessions.get('ojjuda:gps:v1:pajang:fix2:member'));old.capturedAt=Date.now()-120001;sessions.set('ojjuda:gps:v1:pajang:fix2:member',JSON.stringify(old));
  const expired=page('member',{location:{origin:'https://ojjuda.test'}});await expired.read({coarseCache:true});assert.equal(expired.state.calls,1,'expired cells require a fresh fix');
});

test('Automatic GPS settles even when the device never calls either callback',async()=>{
  let late,expire,delay,cleared=false;
  const context=vm.createContext({
    location:{pathname:'/park/'},addEventListener(){},document:new EventTarget(),
    navigator:{geolocation:{getCurrentPosition(ok){late=ok;}}},
    setTimeout(fn,ms){expire=fn;delay=ms;return 7;},
    clearTimeout(id){if(id===7)cleared=true;}
  });
  vm.runInContext(source,context);
  const pending=context.OjjudaLocation.readGuestPosition({
    automatic:true,permissionStatus:{state:'granted'},lowPowerOnly:true
  });
  await settle();
  assert.equal(typeof late,'function');
  assert.equal(delay,4000);
  expire();
  await assert.rejects(pending,{code:'timeout'});
  assert.equal(cleared,true);
  late({coords:{latitude:37.5,longitude:127,accuracy:20},timestamp:Date.now()});
});

test('reconnect drops only this app’s old fixes, keeps consent and cancels abandoned reads',async()=>{
  const previous=new Map([['ojjuda:gps:v1:park:cell:m','past'],['ojjuda:gps:v1:pajang:cell:m','other']]);
  const device=new Map([['ojjuda.park.last-fix:m','past'],['ojjuda.park.location-enabled:m','off']]);
  const store=map=>({...storage(map),get length(){return map.size;},key:i=>[...map.keys()][i]});
  const events=new EventTarget(),calls=[];
  const context=vm.createContext({location:{pathname:'/park/'},sessionStorage:store(previous),localStorage:store(device),
    addEventListener:events.addEventListener.bind(events),DOMException,document:new EventTarget(),setTimeout,clearTimeout,
    navigator:{geolocation:{getCurrentPosition(ok,fail,options){calls.push({ok,options});}}}});
  vm.runInContext(source,context);
  assert.deepEqual([...previous],[['ojjuda:gps:v1:pajang:cell:m','other']]);
  assert.deepEqual([...device],[['ojjuda.park.location-enabled:m','off']]);
  const read=()=>context.OjjudaLocation.readGuestPosition({lowPowerOnly:true});
  const pending=read();await settle();
  events.dispatchEvent(new Event('pagehide'));
  await assert.rejects(pending,{name:'AbortError'});
  const fresh=read();await settle();
  const fix=latitude=>({coords:{latitude,longitude:127,accuracy:12},timestamp:Date.now()});
  calls[0].ok(fix(37));calls[1].ok(fix(35));
  assert.equal((await fresh).latitude,35);
  assert.equal(calls[1].options.maximumAge,0);
});
