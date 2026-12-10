const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=['location','park'].map(name=>fs.readFileSync(path.join(__dirname,'../shared/location/'+name+'.js'),'utf8')).join('\n');
const storage=map=>({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)});
const settle=()=>new Promise(setImmediate);

function fixture(){
  const local=new Map(),peers=new Set();
  let now=Date.parse('2026-12-10T00:00:00Z');
  class Channel {
    constructor(){peers.add(this);}
    postMessage(data){for(const peer of peers)if(peer!==this)queueMicrotask(()=>peer.onmessage({data:structuredClone(data)}));}
  }
  function page(){
    const session=new Map(),weather=[],gps=[],pending=[];
    const status=Object.assign(new EventTarget(),{state:'granted'});
    const state={owner:'member',guardian:true,hold:false,junior:false};
    const db={auth:{getSession:async()=>({data:{session:{user:{id:state.owner,role:state.junior?'park_junior':'authenticated'}}}})},
      rpc:async name=>{
        if(name==='park_guardian_location_allowed')return {data:state.guardian};
        assert.equal(name,'ojjuda_location_preference');return {data:{enabled:true,version:1}};
      }};
    const context=vm.createContext({AbortController,Error,DOMException,Map,Set,Promise,Number,JSON,
      Date:class extends Date {static now(){return now;}},setTimeout,clearTimeout,
      location:{origin:'https://park.test',pathname:'/park/'},BroadcastChannel:Channel,
      sessionStorage:storage(session),localStorage:storage(local),CustomEvent,
      dispatchEvent:event=>weather.push(event.detail),navigator:{permissions:{query:async()=>status},geolocation:{
        getCurrentPosition(ok,fail,options){
          gps.push(options);
          const value={coords:{latitude:37+gps.length/100,longitude:127,accuracy:20},timestamp:now};
          if(state.hold)pending.push(()=>ok(value));else ok(value);
        }
      }}});
    vm.runInContext(source,context);
    const api=context.OjjudaLocation;
    const read=options=>api.readPosition({accountId:'member',db,...options});
    return {state,api,db,weather,session,gps,pending,status,
      card:options=>read({parkCard:true,...options}),
      glasses:options=>read({parkGlasses:true,...options}),
      shared:()=>read({park:false,coarseCache:true}),
      off:()=>api.setParkChoice('member',false,{parkCard:true}),
      running:()=>context.__ojjudaLocationReads.size};
  }
  return {page,tick:ms=>{now+=ms;}};
}

test('cards, glasses and other features never reuse each other’s fixes or weather events',async()=>{
  const {page,tick}=fixture(),p=page();
  const common=await p.shared(),cell=[...p.session.values()];
  const card=await p.card({coarseCache:true});
  assert.notEqual(card.latitude,common.latitude);
  assert.equal((await p.card()).latitude,card.latitude);
  assert.equal(p.gps.length,2);
  const glasses=await p.glasses({cache:true,coarseCache:true});
  assert.notEqual(glasses.latitude,card.latitude);
  assert.notEqual((await p.glasses()).latitude,glasses.latitude);
  assert.equal(p.api.lastParkFix('member').latitude,card.latitude);
  assert.equal(p.weather.length,1,'only the initial shared feature emitted a grid');
  assert.equal((await p.shared()).latitude,common.latitude);
  assert.deepEqual([...p.session.values()],cell);
  assert.equal(p.weather.length,2,'the shared feature is still working');
  assert.ok(p.gps.slice(1).every(options=>options.maximumAge===0));
  tick(120000);
  assert.notEqual((await p.card()).latitude,card.latitude,'the short card cache expires at two minutes');
  assert.ok(page().api.lastParkFix('member'),'the saved Park area survives reopening');
  tick(86400000);
  assert.equal(p.api.lastParkFix('member'),null);
});

test('another tab turning cards off cancels only the card request, including late GPS responses',async()=>{
  const {page}=fixture(),a=page(),b=page();
  const common=await b.shared();
  await b.card();
  b.state.hold=true;
  const card=assert.rejects(b.card({fresh:true}),{code:'disabled'});
  await settle();
  const glasses=b.glasses({cache:false});
  await settle();
  assert.equal(b.pending.length,2);assert.equal(b.running(),0);
  a.off();await card;
  b.pending[0]();b.pending[1]();
  assert.ok(await glasses);
  assert.equal(b.api.lastParkFix('member'),null);
  await assert.rejects(b.card(),{code:'disabled'});
  b.state.hold=false;
  assert.equal((await b.shared()).latitude,common.latitude);
  assert.equal(b.weather.length,2,'only the two unrelated reads notify weather');
  assert.ok(await b.glasses(),'card OFF must not block glasses');
});

test('stopping glasses leaves a concurrent card read alive and no glasses cache survives',async()=>{
  const p=fixture().page(),controller=new AbortController();
  p.state.hold=true;
  const glasses=assert.rejects(p.glasses({signal:controller.signal}),{name:'AbortError'});
  await settle();
  const card=p.card();await settle();
  controller.abort();await glasses;
  p.pending.forEach(done=>done());
  const position=await card;
  assert.equal(p.api.lastParkFix('member').latitude,position.latitude);
  assert.equal(p.session.size,0);assert.deepEqual(p.weather,[]);
});

test('guardian checks apply independently before GPS and after a late answer',async()=>{
  const p=fixture().page();p.state.junior=true;
  const saved=await p.card();
  p.state.hold=true;
  const glasses=assert.rejects(p.glasses(),{code:'guardian'});
  await settle();p.state.guardian=false;p.pending[0]();await glasses;
  assert.equal(p.api.lastParkFix('member').latitude,saved.latitude,'a glasses read does not mutate card storage');
  await assert.rejects(p.glasses(),{code:'guardian'});
  await assert.rejects(p.card(),{code:'guardian'});
  assert.equal(p.api.lastParkFix('member'),null);
  assert.equal(p.gps.length,2);
  p.state.guardian=true;
  await assert.rejects(p.api.authorizePosition(p.db,'member',{parkGlasses:true,weather:true}),{code:'disabled'});
  p.state.owner='another';
  await assert.rejects(p.card(),/회원 정보/);
  await assert.rejects(p.glasses(),/회원 정보/);
  assert.equal(p.gps.length,2);
});

test('logout and browser revocation remove both card caches and cannot be undone by late fixes',async()=>{
  for(const action of ['logout','revoked']){
    const p=fixture().page();
    await p.card();p.state.hold=true;
    const pending=assert.rejects(p.card({fresh:true}));
    await settle();
    if(action==='logout')p.api.forget('member');
    else{
      p.status.state='denied';p.status.dispatchEvent(new Event('change'));
      await assert.rejects(p.glasses(),{code:'denied'});
    }
    await pending;p.pending[0]();await settle();
    assert.equal(p.api.lastParkFix('member'),null);
    p.state.hold=false;p.status.state='granted';await p.card();
    assert.equal(p.gps.length,3,'a new measurement is required');
  }
});

test('turning off an older shared Park fix retires its weather cell but preserves newer unrelated fixes',async()=>{
  const {page,tick}=fixture();
  const a=page();await a.card({parkCard:false,park:true});
  assert.equal(a.session.size,1);a.off();
  assert.equal(a.session.size,0);assert.equal(a.weather.at(-1),null);
  a.api.setParkChoice('member',true,{parkCard:true});await settle();
  // Reopen as a previous release would, with its own initial choice cache.
  const b=page();
  await b.card({parkCard:false,park:true});
  tick(120001);await b.shared();b.off();
  assert.equal(b.session.size,1);assert.ok(b.weather.at(-1));
});
