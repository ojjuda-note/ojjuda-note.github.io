// 공원 위치 설정은 공원만의 것이다. 파장 레이더 설정(ojjuda_location_preference)과
// 주고받지 않으면서, 보호자 동의 같은 계정 권한 확인은 그대로 남는다.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../shared/location/location.js'),'utf8');
const settle=()=>new Promise(setImmediate);
const fix=()=>({coords:{latitude:37.5665,longitude:126.978,accuracy:20},timestamp:Date.now()});

function runtime(){
  const store=new Map(),channels=new Set();
  class Channel{
    constructor(){channels.add(this);}unref(){}
    postMessage(data){for(const peer of channels)if(peer!==this)queueMicrotask(()=>peer.onmessage?.({data:structuredClone(data)}));}
  }
  const localStorage={getItem:key=>store.has(key)?store.get(key):null,
    setItem:(key,value)=>store.set(key,String(value)),removeItem:key=>store.delete(key)};
  function page({owner='member',enabled=true,guardian=true,hold=false}={}){
    const state={calls:0,prefReads:0,waiting:null};
    const db={
      auth:{getSession:async()=>({data:{session:state.user===null?null:{user:{id:owner}}}})},
      rpc:async name=>{
        if(name==='ojjuda_location_preference'){state.prefReads++;return {data:{enabled,version:1}};}
        assert.equal(name,'park_guardian_location_allowed');
        return {data:guardian};
      }
    };
    const document=Object.assign(new EventTarget(),{hidden:false});
    const context=vm.createContext({console,Map,Set,Error,DOMException,AbortController,Date,Number,JSON,Promise,
      setTimeout,clearTimeout,setInterval,clearInterval,queueMicrotask,BroadcastChannel:Channel,document,
      location:{origin:'https://ojjuda.test',pathname:'/park/'},localStorage,
      sessionStorage:{getItem(){return null;},setItem(){},removeItem(){}},
      addEventListener(){},
      navigator:{permissions:{query:async()=>({state:'granted'})},geolocation:{
        getCurrentPosition(ok){state.calls++;if(hold){state.waiting=ok;return;}ok(fix());},
        watchPosition(){throw Error('a good fix must not retry');},clearWatch(){}
      }}});
    vm.runInContext(source,context);
    return {state,api:context.OjjudaLocation,db,
      read:(options={})=>context.OjjudaLocation.readPosition({db,accountId:owner,park:true,...options}),
      answer(){state.waiting?.(fix());}};
  }
  return {store,page};
}

test('a Park read and switch never ask or change the Pajang preference',async()=>{
  const {store,page}=runtime();
  const p=page({enabled:false});            // 파장 레이더는 꺼져 있는 계정
  assert.equal(p.api.parkChoice('member').enabled,false,'new Park choices are off');
  await assert.rejects(p.read(),{code:'disabled'});
  p.api.setParkChoice('member',true);
  const position=await p.read();
  assert.equal(position.latitude,37.5665,'Park still gets its fix');
  assert.equal(p.state.prefReads,0,'a Park read never asks the Pajang preference');
  assert.equal(p.api.parkChoice('member').enabled,true,'Park retains explicit opt-in');
  assert.deepEqual({...p.api.setParkChoice('member',false)},{enabled:false,version:2});
  assert.equal(store.get('ojjuda.park.location-enabled:member'),'{"enabled":false,"version":2}');
  assert.equal(p.state.prefReads,0,'the Park switch never writes the Pajang preference');
  await assert.rejects(p.read(),{code:'disabled'});
});

test('a Pajang turn-off neither turns Park off nor cancels a Park fix',async()=>{
  const {page}=runtime();
  const p=page({enabled:true,hold:true});
  p.api.setParkChoice('member',true);
  const pending=p.read({fresh:true});
  await settle();
  assert.equal(p.state.calls,1);
  p.api.acceptPreference('member',{enabled:false,version:9});   // 파장에서 레이더 끔
  assert.equal(p.api.current('member').enabled,false,'the Pajang choice is off');
  assert.equal(p.api.parkChoice('member').enabled,true,'the Park switch stays on');
  p.answer();
  assert.equal((await pending).latitude,37.5665,'an in-flight Park fix is not cancelled');
  assert.ok(await p.read());
});

test('another Park tab turning location off reaches this page',async()=>{
  const {page}=runtime();
  const first=page(),second=page();
  first.api.setParkChoice('member',true);await settle();
  const seen=[];
  second.api.observePark('member',choice=>seen.push(choice.enabled));
  first.api.setParkChoice('member',false);
  await settle();
  assert.deepEqual(seen,[false]);
  assert.equal(second.api.parkChoice('member').enabled,false);
  await assert.rejects(second.read(),{code:'disabled'});
});

test('Park still needs the guardian decision before a fix',async()=>{
  const {page}=runtime();
  const p=page({guardian:false});
  p.api.setParkChoice('member',true);
  await assert.rejects(p.read(),{code:'guardian'});
  assert.equal(p.state.calls,0);
});

test('a Park turn-off saved before this switch is kept',async()=>{
  const {store,page}=runtime();
  store.set('ojjuda-note-composer-settings-v1:member',JSON.stringify({locationEnabled:false}));
  const p=page();
  assert.equal(p.api.parkChoice('member').enabled,false);
  await assert.rejects(p.read(),{code:'disabled'});
  assert.equal(p.state.prefReads,0);
});

test('forget keeps the saved Park choice and never lends it to another account',async()=>{
  const {store,page}=runtime();
  store.set('ojjuda.park.location-enabled:member',JSON.stringify({enabled:false,version:2}));
  const p=page();
  assert.equal(p.api.parkChoice('member').enabled,false);
  p.api.forget('member');
  assert.equal(p.api.parkChoice('member').enabled,false,'a saved off choice survives a reload');
  assert.equal(p.api.parkChoice('other-account').enabled,false,'another account starts off');
});
