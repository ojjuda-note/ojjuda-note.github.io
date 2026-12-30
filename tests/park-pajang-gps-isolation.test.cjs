const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const script=name=>fs.readFileSync(path.join(__dirname,'../shared/location',name+'.js'),'utf8');
const shared=script('location'),parkAdapter=script('park');
const settle=()=>new Promise(setImmediate);
const id='fixture-member',parkKey='ojjuda.park.last-fix-v2:'+id,radarKey='ojjuda:gps:v1:pajang:fix2:'+id;

// Two same-origin browser frames share one top window and storage. Each has its
// own JS realm, GPS callbacks and listeners. Only peers using the same channel
// name receive a message, and storage events never echo into the writing frame.
function fixture({broadcast=true,storageEvents=true}={}){
  const origin='https://fixture.test',top=Object.assign(new EventTarget(),{location:{origin},CustomEvent});
  const local=new Map(),session=new Map(),frames=[],channels=new Map(),weather=[];
  const now=Date.parse('2026-12-10T04:00:00Z');
  const radar={enabled:true,version:1};
  top.addEventListener('ojjuda:weather-location',event=>weather.push(event.detail));
  class Channel{
    constructor(name){
      this.name=name;
      if(!channels.has(name))channels.set(name,new Set());
      channels.get(name).add(this);
    }
    postMessage(value){
      for(const peer of channels.get(this.name))if(peer!==this){
        const data=structuredClone(value);
        queueMicrotask(()=>peer.onmessage?.({data}));
      }
    }
  }
  function page(park){
    const events=new EventTarget(),permission=Object.assign(new EventTarget(),{state:'granted'});
    frames.push(events);
    function store(map){
      function write(key,newValue){
        const oldValue=map.get(key)??null;
        if(newValue===oldValue)return;
        if(newValue===null)map.delete(key);else map.set(key,newValue);
        if(storageEvents)for(const peer of frames)if(peer!==events){
          queueMicrotask(()=>peer.dispatchEvent(Object.assign(new Event('storage'),{key,newValue,oldValue})));
        }
      }
      return {getItem:key=>map.get(key)??null,setItem:(key,value)=>write(key,String(value)),removeItem:key=>write(key,null)};
    }
    const state={user:{id},guardian:true,hold:false,pending:[],gps:0,guardianChecks:0,radarChecks:0};
    const db={auth:{getSession:async()=>({data:{session:{user:state.user}}})},rpc:async(name,args)=>{
      if(name==='park_guardian_location_allowed'){state.guardianChecks++;return {data:state.guardian};}
      assert.equal(name,'ojjuda_location_preference');assert.equal(args.p_account_id,id);
      state.radarChecks++;
      if(typeof args.p_enabled==='boolean'){
        assert.equal(args.p_expected_version,radar.version);
        radar.enabled=args.p_enabled;radar.version++;
      }
      return {data:{...radar}};
    }};
    if(!park)events.addEventListener('ojjuda:weather-location',event=>weather.push(event.detail));
    const frame=vm.createContext({Map,Set,Number,Promise,Error,DOMException,AbortController,CustomEvent,
      Date:class extends Date {static now(){return now;}},setTimeout,clearTimeout,top,
      location:{origin,pathname:park?'/park/':'/features/pajang/'},
      BroadcastChannel:broadcast?Channel:undefined,localStorage:store(local),sessionStorage:store(session),
      addEventListener:events.addEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events),
      navigator:{permissions:{query:async()=>permission},geolocation:{
        getCurrentPosition(ok){
          state.gps++;
          const fix={coords:{latitude:(park?36:37)+state.gps/1000,longitude:127,accuracy:20},timestamp:now};
          if(state.hold)state.pending.push(()=>ok(fix));else ok(fix);
        }
      }}
    });
    vm.runInContext(shared,frame);
    if(park)vm.runInContext(parkAdapter,frame);
    const api=frame.OjjudaLocation;
    return {api,state,db,
      read:options=>api.readPosition({db,accountId:id,...(park?{park:true,parkCard:true}:{coarseCache:true}),...options}),
      set:enabled=>park?api.setParkChoice(id,enabled,{parkCard:true}):api.setPreference(db,id,enabled,radar.version),
      finish:()=>state.pending.shift()()};
  }
  local.set(`ojjuda-note-composer-settings-v1:${id}`,JSON.stringify({locationEnabled:true}));
  const park=page(true),pajang=page(false);
  return {page,park,pajang,local,session,weather,now};
}

test('Park and Pajang obtain independent simultaneous fixes and only reuse their own coordinates',async()=>{
  const {park,pajang,local,session,weather}=fixture();
  park.state.hold=pajang.state.hold=true;
  const a=park.read(),b=pajang.read();
  await settle();
  assert.equal(park.state.gps,1);assert.equal(pajang.state.gps,1);
  const forecast=pajang.api.readWeatherPosition({db:pajang.db,accountId:id});await settle();
  pajang.finish();const radarFix=await b;
  assert.equal(local.has(parkKey),false);
  const radarCell=session.get(radarKey);
  assert.ok(radarCell);assert.equal(weather.length,1);
  assert.deepEqual(await forecast,weather[0],'weather must resolve from Pajang while Park is still waiting');
  park.finish();const cardFix=await a;
  assert.notEqual(cardFix.latitude,radarFix.latitude);
  assert.equal(JSON.parse(local.get(parkKey)).latitude,cardFix.latitude);
  assert.equal(session.get(radarKey),radarCell);assert.equal(weather.length,1);
  park.state.hold=pajang.state.hold=false;
  assert.equal((await park.read()).latitude,cardFix.latitude);
  assert.equal((await pajang.read()).latitude,radarFix.latitude);
  assert.equal(park.state.gps,1);assert.equal(pajang.state.gps,1);
  assert.equal(park.state.radarChecks,0);assert.equal(pajang.state.guardianChecks,0);
});

for(const [transport,options] of [['named channels',{storageEvents:false}],['storage events',{broadcast:false}]]){
  test('another Park frame switching OFF cancels only Park via '+transport,async()=>{
    const {park,pajang,page,weather,session,local}=fixture(options),peer=page(true);
    const radar=await pajang.read(),cell=session.get(radarKey);
    await park.read();
    park.state.hold=pajang.state.hold=true;
    const cancelled=assert.rejects(park.read({fresh:true}),{code:'disabled'});
    const pending=pajang.read({fresh:true});await settle();
    peer.set(false);await settle();
    assert.equal(park.api.parkChoice(id).enabled,false);await cancelled;
    assert.equal(session.get(radarKey),cell);assert.equal(weather.length,1);
    assert.equal(pajang.api.current(id).enabled,true);
    park.finish();pajang.finish();assert.notEqual((await pending).latitude,radar.latitude);
    assert.equal(local.has(parkKey),false);
    await assert.rejects(park.read(),{code:'disabled'});
    peer.set(true);await settle();park.state.hold=false;
    assert.ok(await park.read());assert.equal(park.state.gps,3);
  });

  test('another Pajang frame switching OFF preserves the Park choice and active GPS via '+transport,async()=>{
    const {park,pajang,page,local}=fixture(options),peer=page(false);
    await park.read();await pajang.read();
    const stored=local.get(parkKey);
    park.state.hold=pajang.state.hold=true;
    const pending=park.read({fresh:true});
    const cancelled=assert.rejects(pajang.read({fresh:true}),{code:'disabled'});await settle();
    await peer.set(false);await settle();
    assert.equal(pajang.api.current(id).enabled,false);await cancelled;
    assert.equal(park.api.parkChoice(id).enabled,true);assert.equal(local.get(parkKey),stored);
    pajang.finish();park.finish();const fix=await pending;
    assert.equal(park.api.lastParkFix(id).latitude,fix.latitude);
    await assert.rejects(pajang.read(),{code:'disabled'});
    await peer.set(true);await settle();park.state.hold=false;
    assert.equal((await park.read()).latitude,fix.latitude);assert.equal(park.state.gps,2);
  });
}

test('leaving Park drops its own memory without clearing the active Pajang fix, weather or session cell',async()=>{
  const {park,pajang,local,session,weather}=fixture();
  const radar=await pajang.read(),cell=session.get(radarKey),events=weather.slice();
  await park.read();park.state.hold=true;
  const cancelled=assert.rejects(park.read({fresh:true}),{name:'AbortError'});await settle();
  park.api.forget(id);await cancelled;park.finish();await settle();
  assert.equal(local.has(parkKey),false);
  assert.deepEqual(weather,events);assert.equal(session.get(radarKey),cell);
  assert.equal((await pajang.read()).latitude,radar.latitude);
  assert.equal(pajang.state.gps,1,'Pajang kept the precise in-memory fix');
});

test('leaving and returning to Park cannot turn a saved OFF choice back on',async()=>{
  const {park,pajang}=fixture();
  await park.read();await pajang.read();
  const choice=park.set(false);await settle();
  park.api.forget(id);
  assert.equal(park.api.parkChoice(id).enabled,false);
  assert.equal(park.api.parkChoice(id).version,choice.version);
  await assert.rejects(park.read(),{code:'disabled'});
  assert.equal(park.state.gps,1);assert.equal(pajang.api.current(id).enabled,true);
});

test('a legacy Park timestamp collision cannot erase a different Pajang fix',async()=>{
  const {park,pajang,local,session,weather,now}=fixture();
  local.set(parkKey,JSON.stringify({latitude:36,longitude:127,accuracy:30,capturedAt:now,savedAt:now}));
  const radar=await pajang.read(),cell=session.get(radarKey),events=weather.slice();
  park.set(false);await settle();
  assert.equal(local.has(parkKey),false);
  assert.equal(session.get(radarKey),cell);assert.deepEqual(weather,events);
  assert.equal((await pajang.read()).latitude,radar.latitude);assert.equal(pajang.state.gps,1);
});

test('guardian withdrawal before and during Park GPS never alters another authorized surface',async()=>{
  const {park,pajang,local,session,weather}=fixture();
  const radar=await pajang.read(),cell=session.get(radarKey),events=weather.slice();
  park.state.user={id,role:'park_junior'};park.state.guardian=false;
  await assert.rejects(park.read(),{code:'guardian'});assert.equal(park.state.gps,0);
  park.state.guardian=true;park.state.hold=true;
  const blocked=assert.rejects(park.read(),{code:'guardian'});await settle();
  park.state.guardian=false;park.finish();await blocked;
  assert.ok(park.state.guardianChecks>=3);assert.equal(local.has(parkKey),false);
  assert.deepEqual(weather,events);assert.equal(session.get(radarKey),cell);
  assert.equal((await pajang.read()).latitude,radar.latitude);assert.equal(pajang.state.gps,1);
});

test('Park weather reads only the Park switch, even with Pajang disabled', async()=>{
  const {park,pajang,weather}=fixture();
  await pajang.set(false);
  await settle();
  const events=weather.slice();
  const point=await park.read();
  const options={db:park.db,accountId:id};
  const grid=await park.api.readWeatherPosition(options);
  assert.deepEqual(grid,park.api.weatherCell(point));
  assert.equal(park.state.radarChecks,0);
  assert.equal(park.state.gps,1);
  assert.deepEqual(weather,events);
  park.set(false);
  await assert.rejects(park.api.readWeatherPosition(options),{code:'disabled'});
  assert.equal(pajang.api.current(id).enabled,false);
  assert.equal(park.state.radarChecks,0);
});

test('each app selects its own GPS scope even when embedded in Agit',()=>{
  const origin='https://fixture.test',top={location:{origin},OjjudaLocation:{app:'agit'}};
  const cases={
    '/world.html':'agit','/park/':'park','/park/glasses.html':'glasses','/features/pajang/station.html':'pajang',
    '/doori/':'doori','/date/':'date','/games/festival-schedule/':'festival','/games/certified-restaurants/':'restaurants'
  };
  for(const [pathname,expected] of Object.entries(cases)){
    const frame=vm.createContext({top,location:{origin,pathname},addEventListener(){}});
    vm.runInContext(shared,frame);
    assert.equal(frame.OjjudaLocation.app,expected,pathname);
  }
});
