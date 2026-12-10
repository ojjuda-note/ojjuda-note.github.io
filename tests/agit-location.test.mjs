import test from 'node:test';
import assert from 'node:assert/strict';
import {warmLocationOnAgit} from '../features/home/location-warmup.mjs';

async function pendingLocationFixture(){
  const {readFileSync}=await import('node:fs'),vm=await import('node:vm');
  const surface=new EventTarget(),permission=new EventTarget(),requests=[];
  let session={user:{id:'member'}},coarseFailure,coarseSuccess;
  const fix={coords:{latitude:37.57312,longitude:126.98456,accuracy:12},timestamp:Date.now()};
  permission.state='granted';
  const db={auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc:async()=>({data:{enabled:true,version:1}})};
  Object.assign(surface,{document:new EventTarget(),location:{origin:'https://ojjuda.test'},
    sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},localStorage:{length:0,setItem(){}},
    Date,AbortController,DOMException,CustomEvent,setTimeout,clearTimeout,
    navigator:{permissions:{query:async()=>permission},geolocation:{
      getCurrentPosition(ok,fail,options){
        requests.push(options.enableHighAccuracy?'precise':'coarse');
        if(requests.length===1){coarseFailure=fail;coarseSuccess=ok;}
        else fail({code:3});
      },
      watchPosition(ok,_fail,options){requests.push(options.enableHighAccuracy?'precise':'coarse');ok(fix);return 1;},
      clearWatch(){}
    }}});
  surface.document.hidden=false;surface.window=surface;surface.parent=surface;surface.top=surface;
  vm.runInNewContext(readFileSync(new URL('../shared/location/location.js',import.meta.url),'utf8'),surface);
  vm.runInNewContext(readFileSync(new URL('../shared/location/outing-position.js',import.meta.url),'utf8'),surface);
  const dispose=warmLocationOnAgit(db,{surface,service:surface.OjjudaLocation});
  await new Promise(setImmediate);
  assert.deepEqual(requests,['coarse'],'automatic warm-up begins with one low-power request');
  return {surface,permission,requests,fix,
    fail:code=>code==='inaccurate'?coarseSuccess({...fix,coords:{...fix.coords,accuracy:5000}}):coarseFailure({code}),
    changeAccount:()=>{session={user:{id:'other'}};},
    close(){dispose();surface.dispatchEvent(new Event('pagehide'));}
  };
}

test('an explicit nearby search recovers from a failed automatic warm-up and can reach precise GPS',async t=>{
  for(const [name,code] of [['timeout',3],['unavailable',2],['inaccurate','inaccurate']])await t.test(name,async()=>{
    const fixture=await pendingLocationFixture();
    try{
      const search=fixture.surface.OjjudaOutingPosition.read({interactive:true});
      await new Promise(setImmediate);
      fixture.fail(code);
      const position=await search;
      assert.equal(position.coords.latitude,fixture.fix.coords.latitude);
      assert.deepEqual(fixture.requests,['coarse','coarse','precise'],
        'the user request retries GPS and can use the existing precise fallback');
    }finally{fixture.close();}
  });
});

test('nearby recovery never retries a passive read or bypasses permission, account, visibility or cancellation',async t=>{
  const scenarios=[
    ['passive',false,()=>{}],
    ['GPS permission refused',true,()=>{},1],
    ['denied',true,f=>{f.permission.state='denied';f.permission.dispatchEvent(new Event('change'));}],
    ['disabled',true,f=>f.surface.OjjudaLocation.acceptPreference('member',{enabled:false,version:2})],
    ['account changed',true,f=>f.changeAccount()],
    ['hidden',true,f=>{f.surface.document.hidden=true;f.surface.document.dispatchEvent(new Event('visibilitychange'));}],
    ['departed',true,f=>f.surface.dispatchEvent(new Event('pagehide'))],
    ['cancelled',true,(_f,controller)=>controller.abort()]
  ];
  for(const [name,interactive,invalidate,failureCode=3] of scenarios)await t.test(name,async()=>{
    const fixture=await pendingLocationFixture(),controller=new AbortController();
    try{
      const search=fixture.surface.OjjudaOutingPosition.read({interactive,signal:controller.signal});
      const rejected=assert.rejects(search);
      await new Promise(setImmediate);
      invalidate(fixture,controller);fixture.fail(failureCode);
      await rejected;await new Promise(setImmediate);
      assert.deepEqual(fixture.requests,['coarse'],'a blocked or passive request never starts another GPS read');
    }finally{fixture.close();}
  });
});

test('Agit warms only the signed-in account and stops on off, logout, hiding or departure',async()=>{
  const surface=new EventTarget();surface.document=new EventTarget();surface.document.hidden=false;
  let session={user:{id:'guest',is_anonymous:true}},changed,choice;
  const reads=[],forgotten=[];let unsubscribed=false;
  const db={auth:{getSession:async()=>({data:{session}}),onAuthStateChange:callback=>{
    changed=callback;return {data:{subscription:{unsubscribe(){unsubscribed=true;}}}};
  }}};
  const service={
    readPosition:options=>{reads.push(options);return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason)));},
    subscribe:(_account,callback)=>{choice=callback;return()=>{choice=null;};},
    forget:account=>forgotten.push(account)
  };
  const settle=()=>new Promise(resolve=>setTimeout(resolve,5));
  const login=async user=>{session=user?{user}:null;changed('SIGNED_IN',session);await settle();};
  const dispose=warmLocationOnAgit(db,{surface,service});
  try{
    await settle();assert.equal(reads.length,0,'anonymous sessions never request GPS');
    await login({id:'member'});assert.equal(reads.length,1);assert.equal(reads[0].accountId,'member');
    await login({id:'member'});assert.equal(reads.length,1,'token refresh does not start another request');
    choice({enabled:false,version:1});assert.ok(reads[0].signal.aborted);
    choice({enabled:true,version:2});assert.equal(reads.length,2);
    await login({id:'other'});assert.ok(reads[1].signal.aborted);assert.deepEqual(forgotten,['member']);assert.equal(reads[2].accountId,'other');
    surface.document.hidden=true;surface.document.dispatchEvent(new Event('visibilitychange'));
    assert.ok(reads[2].signal.aborted);
    await login(null);assert.deepEqual(forgotten,['member','other']);
    surface.document.hidden=false;await login({id:'member'});assert.equal(reads.length,4);
    surface.dispatchEvent(new Event('pagehide'));assert.ok(reads[3].signal.aborted);assert.ok(unsubscribed);
    await login({id:'later'});assert.equal(reads.length,4);
  }finally{dispose();}
});


test('opening Park does not warm GPS before cards are available', async()=>{
  const surface=new EventTarget();
  surface.document=new EventTarget();surface.document.hidden=false;
  surface.location={search:'?place=park'};
  const reads=[];
  const db={auth:{
    getSession:async()=>({data:{session:{user:{id:'member'}}}}),
    onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})
  }};
  const service={readPosition:options=>{reads.push(options);return new Promise(()=>{});},
    subscribe:()=>()=>{},forget(){}};
  const dispose=warmLocationOnAgit(db,{surface,service});
  const settle=()=>new Promise(resolve=>setTimeout(resolve,5));
  try{
    await settle();
    assert.equal(reads.length,0,'direct Park entry leaves the browser free for its first cards');
    surface.location.search='?tab=hub';
    surface.document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    assert.equal(reads.length,1,'normal Agit location warm-up resumes after leaving Park');
  }finally{dispose();}
});

test('foreground GPS is shared across home, an iframe and a fresh page, and never crosses account consent',async()=>{
  const {readFileSync}=await import('node:fs'),vm=await import('node:vm');
  const serviceSource=readFileSync(new URL('../shared/location/location.js',import.meta.url),'utf8');
  const bridgeSource=readFileSync(new URL('../shared/location/outing-position.js',import.meta.url),'utf8');
  const storage=new Map(),permissions=new EventTarget(),timers=new Map(),reads=[],weather=[];
  const sessionStorage={setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)||null,removeItem:k=>storage.delete(k)};
  let session={user:{id:'a'}},setting={enabled:true,version:1},authCallback;
  const db={auth:{getSession:async()=>({data:{session}}),onAuthStateChange:fn=>{
    authCallback=fn;return {data:{subscription:{unsubscribe(){}}}};
  }},rpc:async(name)=>{assert.equal(name,'ojjuda_location_preference');return {data:setting};}};
  permissions.state='granted';
  const settle=()=>new Promise(setImmediate);
  function newSurface(parent){
    const surface=new EventTarget();
    Object.assign(surface,{sessionStorage,localStorage:{length:0,setItem(){}},document:new EventTarget(),
      location:{origin:'https://ojjuda.test'},Date,AbortController,DOMException,CustomEvent,
      navigator:{permissions:{query:async()=>permissions},geolocation:{
        getCurrentPosition(ok,_fail,settings){
          reads.push(settings);ok({coords:{latitude:37.57312,longitude:126.98456,accuracy:12},timestamp:Date.now()});
        },watchPosition(){throw Error('foreground updates must not request high precision');}
      }},
      setTimeout(fn,ms){if(ms!==60000)return setTimeout(fn,ms);const key={};timers.set(key,fn);return key;},
      clearTimeout(key){if(!timers.delete(key))clearTimeout(key);}
    });
    surface.document.hidden=false;surface.window=surface;surface.top=parent||surface;surface.parent=parent||surface;
    surface.addEventListener('ojjuda:weather-location',e=>weather.push(e.detail));
    vm.runInNewContext(serviceSource,surface);
    vm.runInNewContext(bridgeSource,surface);
    return surface;
  }
  const home=newSurface(),closeHome=warmLocationOnAgit(db,{surface:home,service:home.OjjudaLocation});
  let closeDirectory;
  try{
    await settle();
    assert.equal(reads.length,1);assert.equal(timers.size,1);
    assert.equal(storage.get('ojjuda:outing-location-session'),'1');
    assert.equal(JSON.parse(storage.get('ojjuda:location-cell:a')).latitude,37.57);
    const frame=newSurface(home);
    const first=await frame.OjjudaOutingPosition.read();
    assert.equal(first.coords.latitude,37.57312);assert.equal(reads.length,1,'iframe reuse starts no new GPS');
    const [timer,refresh]=timers.entries().next().value;timers.delete(timer);refresh();await settle();
    assert.equal(reads.length,2);assert.equal(reads[1].enableHighAccuracy,false);assert.equal(reads[1].maximumAge,0);
    assert.deepEqual(weather,[],'foreground refreshes do not publish weather grid updates');
    home.document.hidden=true;home.document.dispatchEvent(new Event('visibilitychange'));assert.equal(timers.size,0);
    closeHome();frame.dispatchEvent(new Event('pagehide'));
    const page=newSurface();closeDirectory=warmLocationOnAgit(db,{surface:page,service:page.OjjudaLocation});
    const restored=await page.OjjudaOutingPosition.read();assert.equal(restored.coords.latitude,37.57);
    assert.equal(reads.length,2,'a fresh JS realm restores only an authorized rounded cell');
    const cleared=[];page.OjjudaOutingPosition.subscribe(fix=>cleared.push(fix));
    setting={enabled:false,version:2};page.OjjudaLocation.acceptPreference('a',setting);
    assert.equal(cleared.at(-1),null);assert.equal(storage.has('ojjuda:location-cell:a'),false);
    await assert.rejects(page.OjjudaOutingPosition.read({interactive:true}),{code:'disabled'});
    session={user:{id:'other',app_metadata:{park_guardian_account:true}}};authCallback('SIGNED_IN',session);
    await settle();await assert.rejects(page.OjjudaOutingPosition.read({interactive:true}),{code:'disabled'});
    assert.equal(reads.length,2,'disabling location or switching to a restricted account cannot trigger a device request');
    session={user:{id:'agit-child',role:'agit_junior'}};authCallback('SIGNED_IN',session);
    await settle();await assert.rejects(page.OjjudaOutingPosition.read({interactive:true}),{code:'disabled'});
    assert.equal(reads.length,2,'Agit child accounts never request device location');

    session=null;authCallback('SIGNED_OUT',session);await new Promise(resolve=>setTimeout(resolve,5));
    assert.equal(storage.has('ojjuda:outing-location-session'),false);
  }finally{closeHome();closeDirectory?.();}
});
