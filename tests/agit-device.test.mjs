import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=name=>readFileSync(new URL('../shared/location/'+name+'.js',import.meta.url),'utf8');
const origin='https://ojjuda.kr',one='00000000-0000-4000-8000-000000000001',two=one.slice(0,-1)+'2';
function app(path,embedded=false) {
  const host=new EventTarget(),frame=embedded?new EventTarget():host,requests=[];
  let enabled=true;
  const db={auth:{getSession:async()=>({data:{session:{user:{id:'member'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc:async(_,p)=>{requests.push(p.p_app);return {data:{enabled,version:1}}}};
  for(const w of new Set([host,frame])){
    Object.assign(w,{window:w,parent:host,top:host,document:new EventTarget(),
      location:{origin,pathname:embedded&&w===host?'/agit/app.html':path,href:''},
      OjjudaGetClient:async()=>db,localStorage:{length:0,setItem(){}},
      sessionStorage:{getItem:k=>({'ojjuda:agit:settings-link':'3','ojjuda:play-store:agit:v1':'1'}[k]),setItem(){}},
      navigator:{permissions:{query(){assert.fail('must not consult website permission');}},
        geolocation:{getCurrentPosition(){assert.fail('must not use website location');}}},
      AbortController,DOMException,CustomEvent,Date,setTimeout,clearTimeout,confirm:()=>false});
    w.document.hidden=false;
    vm.createContext(w);
  }
  if(embedded){
    frame.top=frame.parent=vm.runInContext('window',host);
    frame.frameElement={closest:()=>true,clientWidth:320};
  }
  vm.runInContext(script('agit-device'),host);
  vm.runInContext(script('location')+'\n'+script('outing-position'),frame);
  const send=(body={},at=origin,source=null)=>host.dispatchEvent(Object.assign(new Event('message'),{
    origin:at,source,data:JSON.stringify({type:'agit.gps.1',next:one,...body})}));
  return {host,frame,requests,send,api:frame.OjjudaOutingPosition,disable:()=>enabled=false};
}
const point=feature=>({feature,id:one,next:two,latitude:35,longitude:127,accuracy:21,capturedAt:Date.now()});
for(const [scope,path] of [['restaurants','/games/certified-restaurants/index.html'],['festival','/games/festival-schedule/index.html'],['date','/date/'],['planner','/doori/'],['doori','/doori/']]){
  test('Android device only, '+scope,async()=>{
    const {host,api,requests,send}=app(path,scope==='restaurants');
    assert.ok(host.OjjudaAgitDevice);
    send({},'https://example.net');send({},origin,{});
    assert.equal(host.OjjudaAgitDevice.ready(),false);
    send();
    await assert.rejects(api.read(),{code:'prompt'});
    assert.equal(host.location.href,'');
    const fix=api.read({interactive:true,force:true,feature:scope});
    await new Promise(setImmediate);
    assert.equal(host.location.href,'intent://agit-location/fix?id='+one+'&feature='+scope+'#Intent;scheme=ojjuda;package=kr.ojjuda.agit;end');
    send(point('other'));send({...point(scope),id:two});
    assert.equal(host.OjjudaAgitDevice.ready(),false);
    send(point(scope));
    assert.equal((await fix).coords.accuracy,21);
    assert.ok(requests.length>0&&requests.every(x=>x===(scope==='planner'?'doori':scope)));
    assert.equal(host.OjjudaAgitDevice.ready(),true);
  });
}
test('a first tap waits for the verified Android ticket without another tap',async()=>{
  const {api,send,host}=app('/date/');
  const result=api.read({interactive:true});
  await new Promise(setImmediate);
  send({},'https://example.net');
  assert.equal(host.location.href,'');
  await assert.rejects(api.read({interactive:true}),{code:'connection'});
  send();
  await new Promise(setImmediate);
  assert.match(host.location.href,/feature=date#/);
  send(point('date'));
  assert.equal((await result).coords.accuracy,21);
});
test('a hidden or closed screen must never launch a delayed Android request',async()=>{
  for(const event of ['visibilitychange','pagehide']){
    const {api,host,send}=app('/date/');
    const result=api.read({interactive:true});
    await new Promise(setImmediate);
    host.document.hidden=true;
    (event==='pagehide'?host:host.document).dispatchEvent(new Event(event));
    await assert.rejects(result,{code:'cancelled'});
    host.document.hidden=false;
    send();
    assert.equal(host.location.href,'');
  }
});
test('a disabled scope, cancellation and late results cannot expose a fix', async()=>{
  const {api,send,host,disable}=app('/date/');
  send();
  const ctrl=new AbortController();
  const cancelled=api.read({interactive:true,signal:ctrl.signal});
  await new Promise(setImmediate);
  ctrl.abort();await assert.rejects(cancelled);
  send(point('date'));
  assert.equal(host.OjjudaAgitDevice.ready(),true);
  const old=host.location.href;
  disable();
  await assert.rejects(api.read({interactive:true}),{code:'disabled'});
  assert.equal(host.location.href,old);
});
test('expired, revoked, inaccurate and hidden responses are not used',async()=>{
  for(const [patch,code] of [[{capturedAt:Date.now()-120000},'inaccurate'],[{error:'denied'},'denied'],[{accuracy:5001},'inaccurate'],[{},'cancelled']]){
    const {api,send,frame}=app('/date/');
    send();
    const result=api.read({interactive:true});
    await new Promise(setImmediate);
    if(code==='cancelled')frame.dispatchEvent(new Event('pagehide'));
    send({...point('date'),...patch});
    await assert.rejects(result,{code});
  }
});

function panel(){
  const a=app('/doori/',true);
  const {host,frame}=a;
  let open=true;
  frame.frameElement={closest:()=>null,clientWidth:360,clientHeight:480};
  host.document.documentElement={classList:{contains:n=>open&&n==='world-together-open'}};
  host.document.getElementById=id=>id==='world-together-tab'?frame.frameElement:null;
  a.close=()=>open=false;
  delete frame.OjjudaGetClient;
  return a;
}
test('active Agit tab can receive a native fix for a signed-in user',async()=>{
  const {api,host,send,requests}=panel();send();
  const result=api.read({interactive:true,feature:'doori'});await new Promise(setImmediate);
  assert.match(host.location.href,/feature=doori#/);
  send(point('doori'));
  assert.equal((await result).coords.accuracy,21);
  assert.ok(requests.length>0&&requests.every(x=>x==='doori'));
});
test('hidden map tab discards a native result',async()=>{
  const {api,send,close}=panel();send();
  const result=api.read({interactive:true,feature:'doori'});await new Promise(setImmediate);
  close();send(point('doori'));await assert.rejects(result,{code:'cancelled'});
});
for(const [state,code] of [['granted','connection'],['prompt','connection'],['denied','connection'],['granted','denied'],['granted','timeout']]){
  test('App map needs an existing grant to recover a missing channel, '+state+' '+code,async()=>{
    const {api,frame,host}=panel();
    let calls=0;
    host.OjjudaAgitDevice={read:async()=>{throw Object.assign(Error(),{code})}};
    frame.navigator.permissions.query=async()=>({state});
    frame.navigator.geolocation.getCurrentPosition=success=>{calls++;success({coords:point('doori'),timestamp:Date.now()})};
    const result=api.read({interactive:true,feature:'doori'});
    if(code==='connection'&&state==='granted'){
      assert.equal((await result).coords.accuracy,21);assert.equal(calls,1);
    }else{await assert.rejects(result,{code});assert.equal(calls,0);}
  });
}
test('Android permission dialog does not consume map time or start a second provider',async()=>{
  const {api,frame,host}=panel();
  frame.sessionStorage.getItem=()=>null;
  frame.navigator.userAgent='Android; wv)';
  frame.navigator.permissions.query=async()=>({state:'prompt'});
  const timers=new Map();
  let id=0,deliver;
  frame.setTimeout=(fn,ms)=>{timers.set(++id,{fn,ms});return id;};
  frame.clearTimeout=key=>timers.delete(key);
  frame.navigator.geolocation.getCurrentPosition=success=>{deliver=success;};
  const result=api.read({interactive:true,feature:'doori'});
  await new Promise(setImmediate);
  const active=()=>[...timers.values()].map(t=>t.ms);
  assert.ok(active().includes(1800));
  host.dispatchEvent(new Event('blur'));
  assert.ok(!active().includes(1800)&&!active().includes(20000));
  host.dispatchEvent(new Event('focus'));
  assert.ok(active().includes(1800)&&active().includes(20000));
  deliver({coords:point('doori'),timestamp:Date.now()});
  assert.equal((await result).coords.accuracy,21);
  assert.equal(timers.size,0);
});
