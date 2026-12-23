import test from 'node:test';
import assert from 'node:assert/strict';
import {bindAgitLocationChoice} from '../features/home/location-warmup.mjs';

async function pendingLocationFixture({hold=true}={}){
  const {readFileSync}=await import('node:fs'),vm=await import('node:vm');
  const surface=new EventTarget(),permission=new EventTarget(),requests=[];
  let session={user:{id:'member'}},coarseFailure,coarseSuccess,authChanged;
  const optionsSeen=[],stored=new Map(),calls={session:0,permission:0,preference:0};
  const fix={coords:{latitude:37.57312,longitude:126.98456,accuracy:12},timestamp:Date.now()};
  permission.state='granted';
  const db={auth:{getSession:async()=>{calls.session++;return {data:{session}};},onAuthStateChange:callback=>{
    authChanged=callback;return {data:{subscription:{unsubscribe(){}}}};
  }},rpc:async()=>{calls.preference++;return {data:{enabled:true,version:1}};}};
  Object.assign(surface,{document:new EventTarget(),location:{origin:'https://ojjuda.test',pathname:'/date/'},OjjudaGetClient:async()=>db,
    sessionStorage:{getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)},localStorage:{length:0,setItem(){}},
    Date,AbortController,DOMException,CustomEvent,setTimeout,clearTimeout,
    navigator:{permissions:{query:async()=>{calls.permission++;return permission;}},geolocation:{
      getCurrentPosition(ok,fail,options){
        requests.push(options.enableHighAccuracy?'precise':'coarse');
        optionsSeen.push(options);
        if(!hold)ok(fix);
        else if(requests.length===1){coarseFailure=fail;coarseSuccess=ok;}
        else fail({code:3});
      },
      watchPosition(ok,_fail,options){requests.push(options.enableHighAccuracy?'precise':'coarse');ok(fix);return 1;},
      clearWatch(){}
    }}});
  surface.document.hidden=false;surface.window=surface;surface.parent=surface;surface.top=surface;
  vm.runInNewContext(readFileSync(new URL('../shared/location/location.js',import.meta.url),'utf8'),surface);
  vm.runInNewContext(readFileSync(new URL('../shared/location/outing-position.js',import.meta.url),'utf8'),surface);
  assert.deepEqual(requests,[],'opening the directory does not warm another app');
  return {surface,permission,requests,fix,stored,optionsSeen,calls,
    fail:code=>code==='inaccurate'?coarseSuccess({...fix,coords:{...fix.coords,accuracy:5000}}):coarseFailure({code}),
    changeAccount:(notify=false)=>{session={user:{id:'other'}};if(notify)authChanged('SIGNED_IN',session);},
    close(){surface.dispatchEvent(new Event('pagehide'));}
  };
}

test('a recent outing fix avoids GPS and explicit refresh requests a new native fix',async()=>{
  const fixture=await pendingLocationFixture({hold:false});
  const {surface,requests,optionsSeen,calls,stored}=fixture;
  const service=surface.OjjudaOutingPosition;
  try{
    const first=await service.read();
    assert.equal(requests.length,1);
    assert.equal(optionsSeen[0].timeout,1800);
    assert.equal(optionsSeen[0].maximumAge,0);
    assert.equal(calls.permission,1,'the automatic read reuses the permission query');
    assert.equal(calls.preference,1,'the post-GPS lookup uses the recent choice');
    assert.equal(calls.session,2,'one session check before GPS and one after');
    assert.deepEqual(await service.read(),first);
    assert.equal(requests.length,1,'the in-memory fix avoids GPS');
    surface.__ojjudaLocationMemory.clear();
    const cell=await service.read();
    assert.equal(cell.coords.latitude,37.57);
    assert.equal(requests.length,1,'the coarse session fix also avoids GPS');
    await service.read({interactive:true,force:true});
    assert.equal(requests.length,2,'explicit refresh uses one new GPS read on success');
    assert.equal(optionsSeen[1].maximumAge,0);
    const [key]=stored.keys(),expired={...JSON.parse(stored.get(key)),capturedAt:Date.now()-120001};
    surface.__ojjudaLocationMemory.set('member',expired);
    stored.set(key,JSON.stringify(expired));
    await service.read();
    assert.equal(requests.length,3,'a fix older than 120 seconds is measured again');
  }finally{fixture.close();}
});

test('outing settings and account events cancel an in-flight refresh and clear the saved fix',async()=>{
  for(const code of ['disabled','account','denied','cancelled']){
    const fixture=await pendingLocationFixture();
    const {surface,requests,stored,permission}=fixture;
    const key='ojjuda:gps:v1:date:fix2:member';
    stored.set(key,JSON.stringify({latitude:37,longitude:127,accuracy:25,capturedAt:Date.now()}));
    try{
      const pending=surface.OjjudaOutingPosition.read({interactive:true,force:true});
      const result=assert.rejects(pending,{code});
      await new Promise(setImmediate);
      assert.deepEqual(requests,['coarse']);
      assert.equal(fixture.calls.session,1,'authorization reuses the checked session before GPS');
      if(code==='disabled')surface.OjjudaLocation.acceptPreference('member',{enabled:false,version:2});
      if(code==='account')fixture.changeAccount(true);
      if(code==='denied'){permission.state='denied';permission.dispatchEvent(new Event('change'));}
      if(code==='cancelled')surface.dispatchEvent(new Event('pagehide'));
      await result;
      assert.equal(stored.has(key),false);
      fixture.fail(3);
      await new Promise(setImmediate);
      assert.deepEqual(requests,['coarse']);
    }finally{fixture.close();}
  }
});

test('a directory can retry its own low-power GPS failure with a precise fix',async t=>{
  for(const [name,code] of [['timeout',3],['unavailable',2],['inaccurate','inaccurate']])await t.test(name,async()=>{
    const fixture=await pendingLocationFixture();
    try{
      const search=fixture.surface.OjjudaOutingPosition.read({interactive:true});
      await new Promise(setImmediate);
      fixture.fail(code);
      const position=await search;
      assert.equal(position.coords.latitude,fixture.fix.coords.latitude);
      assert.deepEqual(fixture.requests,['coarse','precise'],
        'the user request retries GPS and can use the existing precise fallback');
    }finally{fixture.close();}
  });
});

test('nearby recovery never retries an inaccurate passive fix or bypasses permission, account, visibility or cancellation',async t=>{
  const scenarios=[
    ['passive',false,()=>{},'inaccurate'],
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

test('Agit home never starts GPS on login, settings change, visibility or Park entry', async()=>{
  const surface=new EventTarget();surface.document=new EventTarget();
  let notify, choice, closed=false, reads=0;
  const db={auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:fn=>{
    notify=fn;return {data:{subscription:{unsubscribe(){closed=true;}}}};
  }}};
  const service={readPosition:()=>{reads++},subscribe:(_,fn)=>{choice=fn;return()=>{choice=null}},
    preference:()=>({enabled:true}),forget:()=>{}};
  const dispose=bindAgitLocationChoice(db,{surface,service});
  const login=async user=>{notify('SIGNED_IN',user?{user}:null);await new Promise(r=>setTimeout(r,5));};
  await login({id:'guest',is_anonymous:true});assert.equal(choice,undefined);
  await login({id:'owner'});choice({enabled:false});choice({enabled:true});
  surface.document.hidden=true;surface.document.dispatchEvent(new Event('visibilitychange'));
  surface.document.hidden=false;surface.document.dispatchEvent(new Event('visibilitychange'));
  await login(null);assert.equal(choice,null);
  await login({id:'child',role:'agit_junior'});assert.equal(choice,null);
  dispose();assert.equal(closed,true);assert.equal(reads,0);
});

test('each outing measures locally and restores only its own consent',async()=>{
  const {readFileSync}=await import('node:fs'),vm=await import('node:vm');
  const source=['location','outing-position'].map(name=>readFileSync(new URL('../shared/location/'+name+'.js',import.meta.url),'utf8')).join('\n');
  const origin='https://ojjuda.test', reads=[], prefs=new Map(), prompts=[], updates=[];
  let session={user:{id:'a'}}, allow=false;
  const callbacks=new Set();
  const db={auth:{getSession:async()=>({data:{session}}),onAuthStateChange:fn=>{
    callbacks.add(fn);return {data:{subscription:{unsubscribe(){callbacks.delete(fn);}}}};
  }},rpc:async(name,args)=>{
    assert.equal(name,'ojjuda_app_location_preference');assert.equal(args.p_account_id,'a');
    const key=args.p_app,choice=prefs.get(key)??{enabled:true,version:1};
    if(typeof args.p_enabled==='boolean'){
      assert.equal(args.p_expected_version,choice.version);updates.push(key);
      prefs.set(key,{enabled:args.p_enabled,version:choice.version+1});
    }
    return {data:prefs.get(key)??choice};
  }};
  const home={location:{origin},OjjudaGetClient:async()=>db,OjjudaLocation:{app:'agit'},
    get OjjudaFestivalLocation(){throw Error('parent location accessed');},
    __ojjudaLocationMemory:new Map([['a',{latitude:38,longitude:128,accuracy:10,capturedAt:Date.now()}]])};
  const storage=new Map([['ojjuda:location-cell:a',JSON.stringify(home.__ojjudaLocationMemory.get('a'))]]);
  function page(pathname,latitude){
    const surface=new EventTarget();
    Object.assign(surface,{parent:home,top:home,location:{origin,pathname},document:new EventTarget(),
      sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
      localStorage:{length:0,setItem(){}},Date,AbortController,DOMException,CustomEvent,setTimeout,clearTimeout,
      confirm:message=>{prompts.push(message);return allow;},
      navigator:{permissions:{query:async()=>({state:'granted'})},geolocation:{
        getCurrentPosition(ok,_fail,options){
          assert.equal(options.maximumAge,0);reads.push(pathname);
          ok({coords:{latitude,longitude:126.98456,accuracy:12},timestamp:Date.now()});
        }
      }}});
    surface.document.hidden=false;surface.window=surface;
    vm.runInNewContext(source,surface);
    return surface;
  }
  const entries=[['date','/date/'],['doori','/doori/'],['festival','/games/festival-schedule/'],['restaurants','/games/certified-restaurants/']];
  const pages=entries.map(([,path],i)=>page(path,34+i));
  try{
    for(const [i,surface] of pages.entries()){
      const [app,pathname]=entries[i];assert.equal(surface.OjjudaLocation.app,app);
      const result=await surface.OjjudaOutingPosition.read();
      assert.equal(result.coords.latitude,34+i);assert.equal(reads.at(-1),pathname);
    }
    assert.equal(reads.length,4);
    assert.deepEqual([...storage.keys()].sort(),[
      'ojjuda:gps:v1:date:fix2:a',
      'ojjuda:gps:v1:doori:fix2:a',
      'ojjuda:gps:v1:festival:fix2:a',
      'ojjuda:gps:v1:restaurants:fix2:a',
      'ojjuda:location-cell:a'
    ]);
    assert.equal(home.__ojjudaLocationMemory.get('a').latitude,38);
    const date=pages[0].OjjudaOutingPosition,cleared=[];
    date.subscribe(point=>cleared.push(point));
    prefs.set('date',{enabled:false,version:2});
    pages[0].OjjudaLocation.acceptPreference('a',prefs.get('date'));
    assert.deepEqual(cleared,[null]);
    await assert.rejects(date.read(),{code:'disabled'});assert.equal(prompts.length,0);
    await assert.rejects(date.read({interactive:true}),{code:'disabled'});
    assert.equal(reads.length,4);assert.equal(prompts.length,1);assert.equal(updates.length,0);
    for(const i of [1,2,3]){
      const [app,path]=entries[i],other=page(path,0);
      try{
        const point=await other.OjjudaOutingPosition.read();
        assert.equal(point.coords.latitude,34+i,app+' only reads its own setting and cell');
      }finally{other.dispatchEvent(new Event('pagehide'));}
    }
    assert.equal(reads.length,4);
    allow=true;await date.read({interactive:true});
    assert.deepEqual(updates,['date']);assert.equal(reads.length,5);
    for(const user of [{id:'child',app_metadata:{park_guardian_account:true}},{id:'child',role:'agit_junior'}]){
      session={user};for(const notify of callbacks)notify('SIGNED_IN',session);
      await assert.rejects(date.read({interactive:true}),{code:'disabled'});
    }
    assert.equal(reads.length,5);
  }finally{for(const surface of pages)surface.dispatchEvent(new Event('pagehide'));}
  assert.equal(callbacks.size,0);
});

test('automatic timeout retries once at low power with the same permission',async()=>{
  const f=await pendingLocationFixture();
  try{
    const pending=f.surface.OjjudaOutingPosition.read();
    await new Promise(setImmediate);
    f.surface.navigator.geolocation.getCurrentPosition=(ok,fail,opts)=>{
      assert.equal(opts.timeout,6000);
      assert.equal(opts.maximumAge,0);
      f.requests.push(opts.enableHighAccuracy?'precise':'coarse');
      ok(f.fix);
    };
    f.fail(3);
    assert.equal((await pending).coords.latitude,f.fix.coords.latitude);
    assert.deepEqual(f.requests,['coarse','coarse']);
  }finally{f.close();}
});

test('manual nearby retries a transient session error and never reads GPS on a persistent error',async()=>{
  for(const persistent of [false,true]){
    const f=await pendingLocationFixture({hold:false});
    try{
      const db=await f.surface.OjjudaGetClient();
      const original=db.auth.getSession;
      let attempts=0;
      db.auth.getSession=async()=>++attempts===1||persistent?{data:{session:null},error:Error('offline')}:original();
      const progress=[];
      const read=f.surface.OjjudaOutingPosition.read({interactive:true,onProgress:message=>progress.push(message)});
      if(persistent){
        await assert.rejects(read,{code:'account'});
        assert.equal(attempts,2);
        assert.equal(f.requests.length,0);
      }else{
        assert.equal((await read).coords.latitude,f.fix.coords.latitude);
        assert.equal(f.requests.length,1);
      }
      assert.match(progress[0],/로그인/);
    }finally{f.close();}
  }
});

test('a coarse-only device returns a labelled local fix even if the precise watcher stays silent',async()=>{
  const f=await pendingLocationFixture();
  try{
    let cleared=0;
    const geo=f.surface.navigator.geolocation;
    geo.watchPosition=()=>17;
    geo.clearWatch=id=>{assert.equal(id,17);cleared++;};
    const read=f.surface.OjjudaOutingPosition.read({interactive:true});
    await new Promise(setImmediate);
    f.fail('inaccurate');
    const point=await read;
    assert.equal(point.coords.accuracy,5000);
    assert.equal(cleared,1);
    assert.equal(f.stored.size,0);
  }finally{f.close();}
});

test('a permission denial discards the pending approximate fix and stops the watcher',async()=>{
  const f=await pendingLocationFixture();
  try{
    let cleared=false;
    const geo=f.surface.navigator.geolocation;
    geo.watchPosition=(_ok,fail)=>{fail({code:1});return 19;};
    geo.clearWatch=()=>{cleared=true;};
    const read=f.surface.OjjudaOutingPosition.read({interactive:true});
    await new Promise(setImmediate);
    f.fail('inaccurate');
    await assert.rejects(read,{code:'denied'});
    assert.equal(cleared,true);
    assert.equal(f.stored.size,0);
  }finally{f.close();}
});

test('a slow network fix can still win while GPS is starting',async()=>{
  const f=await pendingLocationFixture();
  try{
    let cleared=false;
    const geo=f.surface.navigator.geolocation;
    let release;
    geo.getCurrentPosition=(ok,_fail,options)=>{assert.ok(options.timeout>1800);release=ok;};
    geo.watchPosition=(_ok,_fail,options)=>{
      assert.equal(options.maximumAge,0);
      release({...f.fix,timestamp:Date.now()});
      return 23;
    };
    geo.clearWatch=()=>{cleared=true;};
    const point=await f.surface.OjjudaOutingPosition.read({interactive:true});
    assert.equal(point.coords.accuracy,12);
    assert.equal(cleared,true);
  }finally{f.close();}
});

test('each installed Agit feature makes a fresh request on its own tap and stops on hide',async t=>{
  const {readFileSync}=await import('node:fs'),vm=await import('node:vm');
  const source=['location','outing-position'].map(name=>readFileSync(new URL('../shared/location/'+name+'.js',import.meta.url),'utf8')).join('\n');
  for(const [name,path] of [['restaurants','/games/certified-restaurants/'],['festival','/games/festival-schedule/'],['date','/date/'],['doori','/doori/']]){
    await t.test(name,async()=>{
      const requests=[],preferences=[],origin='https://ojjuda.kr';
      let allowed=true;
      const db={auth:{getSession:async()=>({data:{session:{user:{id:'member'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
        rpc:async(_,p)=>{preferences.push(p.p_app);return {data:{enabled:allowed,version:1}}}};
      const top={location:{origin,pathname:'/agit/app.html'},OjjudaGetClient:async()=>db,navigator:{
        geolocation:{getCurrentPosition(ok,fail,options){requests.push({ok,fail,options})}}
      }};
      const f=new EventTarget();
      Object.assign(f,{top,parent:top,window:f,document:new EventTarget(),location:{origin,pathname:path},
        localStorage:{length:0,setItem(){}},sessionStorage:{getItem:key=>key==='ojjuda:agit:settings-link'?'2':null,setItem(){}},
        navigator:{permissions:{query:async()=>({state:'prompt'})},geolocation:{getCurrentPosition:()=>assert.fail('wrong scope')}},
        AbortController,DOMException,CustomEvent,Date,setTimeout,clearTimeout,confirm:()=>false});
      f.document.hidden=false;
      vm.runInNewContext(source,f);
      const location=f.OjjudaOutingPosition;
      assert.equal(f.OjjudaLocation.app,name);
      assert.equal(requests.length,0);
      await assert.rejects(location.read(),{code:'prompt'});
      assert.equal(requests.length,0);
      const first=location.read({interactive:true,force:true});
      await new Promise(setImmediate);
      assert.equal(requests.length,1);
      assert.equal(requests[0].options.maximumAge,0);
      requests[0].ok({timestamp:Date.now(),coords:{latitude:35,longitude:127,accuracy:34}});
      assert.equal((await first).coords.accuracy,34);
      const second=location.read({interactive:true,force:true});
      await new Promise(setImmediate);assert.equal(requests.length,2);
      f.document.hidden=true;f.document.dispatchEvent(new Event('visibilitychange'));
      await assert.rejects(second,{code:'cancelled'});
      requests[1].ok({timestamp:Date.now(),coords:{latitude:35,longitude:127,accuracy:5}});
      assert.ok(preferences.length>0&&preferences.every(k=>k===name));
      f.dispatchEvent(new Event('pagehide'));
    });
  }
});
