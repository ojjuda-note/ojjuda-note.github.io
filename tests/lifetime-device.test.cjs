const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const read=f=>readFileSync(path.resolve(__dirname,'..',f),'utf8');
const ticket='c60ac521-e844-4c78-a91f-712d2bac24db';
function page(url){
 const w=new JSDOM('<!doctype html>',{runScripts:'outside-only',url}).window;
 w.eval(read('features/lifetime/health/device-entry.js'));
 return w;
}
test('native entry is restricted to the original lifetime screen, no IDs or measurements saved',()=>{
 for(const origin of ['https://ojjuda.kr/park/','https://example.org/lifetime/','https://ojjuda.kr/lifetime/']){
  const w=page(origin);assert.equal(w.lifetimeDevice,undefined);w.close();
 }
 const w=page('https://ojjuda.kr/lifetime/#lt-device-'+ticket);
 assert.equal(w.location.hash,'');
 let ready=0;
 w.lifetimeDevice.onReady(()=>ready++,()=>{});
 const events=[],port={postMessage:v=>events.push(v)};
 function open(origin){w.dispatchEvent(new w.MessageEvent('message',{origin,data:'ojjuda-lifetime-device-v1',ports:[port]}))}
 open('https://other.example');assert.equal(ready,0);
 open('https://ojjuda.kr');assert.equal(ready,1);
 w.lifetimeDevice.read('delete',0,0);
 w.lifetimeDevice.read('2026-12-16',0,-1);
 assert.deepEqual(events,[ticket+'|2026-12-16|0|-1']);
 assert.equal(w.localStorage.length,0);
 assert.equal(w.sessionStorage.length,1);assert.equal(w.sessionStorage.getItem('lt-device-host'),'1');
 w.close();
});
test('Chrome TWA transfers an empty window message, then authenticates on its port',()=>{
 const w=page('https://ojjuda.kr/lifetime/#lt-device-'+ticket);
 try{
  let ready=0;const received=[],sent=[];
  w.lifetimeDevice.onReady(()=>{ready++;w.lifetimeDevice.read('2026-12-17',0,-1)},raw=>received.push(raw));
  function candidate(){return {postMessage:v=>sent.push(v),close(){this.closed=true}}}
  function transfer(p,origin=w.location.origin,source=null){w.dispatchEvent(new w.MessageEvent('message',{origin,source,data:'',ports:[p]}))}
  const invalid=candidate();transfer(invalid,'https://other.example');assert.equal(invalid.onmessage,undefined);
  const windowPort=candidate();transfer(windowPort,w.location.origin,w);assert.equal(windowPort.onmessage,undefined);
  const bad=candidate();transfer(bad);assert.equal(typeof bad.onmessage,'function');bad.onmessage({data:'unexpected'});assert.equal(ready,0);assert.equal(bad.closed,true);
  const p=candidate();transfer(p);assert.equal(ready,0);assert.deepEqual(sent,[]);
  p.onmessage({data:'ojjuda-lifetime-device-v1'});assert.equal(ready,1);
  assert.deepEqual(sent,[ticket+'|2026-12-17|0|-1']);
  const snapshot=JSON.stringify({kind:'lifetime.activity.1',d:'2026-12-17',rev:0,offset:0,points:[],walking:true,steps:{'2026-12-17':{v:214,phone:true}}});
  p.onmessage({data:snapshot});assert.deepEqual(received,[snapshot]);
  // A fresh Chrome channel can replace a stale one only after its own handshake.
  const p2=candidate();transfer(p2);assert.equal(p.closed,undefined);
  p2.onmessage({data:'ojjuda-lifetime-device-v1'});assert.equal(ready,2);assert.equal(p.closed,true);
  p2.onmessage({data:snapshot});assert.deepEqual(received,[snapshot,snapshot]);
  assert.equal(w.localStorage.length,0);
 }finally{w.close()}
});
test('overlay prefers the selected total without altering manual health entries',async()=>{
 const {amount,initial,setDeviceDays}=await import('../features/lifetime/health/data.mjs?v=20261216-life201');
 const d='2026-12-16',journal=initial();
 journal.entries.push({k:'steps',v:1234,d});
 const before=JSON.stringify(journal);
 setDeviceDays(journal,{[d]:{v:5011,phone:true}});
 assert.equal(amount(journal,'steps',d),5011);
 assert.equal(JSON.stringify(journal),before);
 setDeviceDays(journal,{});assert.equal(amount(journal,'steps',d),1234);
});
test('device route reads are scoped to the selected day and recover from page suspension and deletion',async t=>{
 const w=page('https://ojjuda.kr/lifetime/#lt-device-'+ticket);
 const previous={document:global.document,window:global.window,setInterval:global.setInterval};
 Object.assign(global,{document:w.document,window:w,setInterval:()=>0});
 Object.defineProperty(w.document,'hidden',{value:false,configurable:true});
 t.after(()=>{Object.assign(global,previous);w.close()});
 const {deviceSnapshot}=await import('../features/lifetime/health/device.mjs');
 const d='2021-02-12';let updates=0;
 const reads=[],bridge={onReady(start,receive){this.deliver=receive;start()},read(...args){reads.push(args)}};
 const state=deviceSnapshot(bridge,()=>updates++,()=>d);
 const p={t:Date.parse(d+'T08:00:00+09:00'),lat:36.321,lng:127.411};
 const data={kind:'lifetime.activity.1',d,rev:0,offset:0,points:[p],gps:true,steps:{[d]:{v:400,phone:true}}};
 const send=more=>bridge.deliver(JSON.stringify({...data,...more}));
 send({points:[{...p,lat:-99}]});send({d:'2021-02-11'});send({steps:{[d]:{v:2e6}}});assert.equal(updates,0);
 send({});assert.equal(state.points.length,1);assert.equal(state.steps[d].v,400);
 Object.defineProperty(w.document,'hidden',{value:true});
 w.document.dispatchEvent(new w.Event('visibilitychange'));assert.equal(reads.length,1);
 Object.defineProperty(w.document,'hidden',{value:false});
 w.document.dispatchEvent(new w.Event('visibilitychange'));assert.deepEqual(reads.at(-1),[d,1,0]);
 send({offset:1,points:[{...p,t:p.t+6100}]});assert.equal(state.points.length,2);
 send({offset:1,points:[{...p,t:p.t+6100}]});assert.equal(state.points.length,2);
 send({rev:1,gps:false,points:[],steps:{}});assert.equal(state.gps,false);assert.equal(state.points.length,0);
 assert.equal(w.localStorage.length,0);
});

test('verified Android source uses a real MessageChannel, never a lookalike origin',async t=>{
 const w=page('https://ojjuda.kr/lifetime/#lt-device-'+ticket);
 const {port1,port2}=new MessageChannel();
 t.after(()=>{port1.close();port2.close();w.close()});
 const transfer=origin=>w.dispatchEvent(new w.MessageEvent('message',{origin,data:'',ports:[port1]}));
 for(const bad of ['null','https://other.example','android-app://com.other.app','android-app://ojjuda.kr.evil.test','android-app://ojjuda.kr/kr.ojjuda.park','android-app://other.test','http://ojjuda.kr']){
  transfer(bad);assert.equal(port1.onmessage,null);
 }
 const {once}=require('node:events');
 const reply=once(port2,'message',{signal:AbortSignal.timeout(2000)});
 w.lifetimeDevice.onReady(()=>w.lifetimeDevice.read('2026-12-18',0,-1),()=>{});
 transfer('android-app://ojjuda.kr/kr.ojjuda.lifetime');
 port2.postMessage('ojjuda-lifetime-device-v1');
 assert.deepEqual(await reply,[ticket+'|2026-12-18|0|-1']);
});

test('package-name Android app origin connects after an empty port frame',async t=>{
 const w=page('https://ojjuda.kr/lifetime/#lt-device-'+ticket);
 const {port1,port2}=new MessageChannel();
 t.after(()=>{port1.close();port2.close();w.close()});
 let ready=0;const received=[];
 w.lifetimeDevice.onReady(()=>{ready++;w.lifetimeDevice.read('2026-12-19',0,-1)},raw=>received.push(raw));
 for(const bad of ['https://other.example','android-app://com.other.app','null','android-app://kr.ojjuda.lifetime.evil.test','android-app://kr.ojjuda.other']){
  w.dispatchEvent(new w.MessageEvent('message',{origin:bad,data:'',ports:[port1]}));
  assert.equal(port1.onmessage,null);
 }
 w.dispatchEvent(new w.MessageEvent('message',{origin:'android-app://kr.ojjuda.lifetime',data:'',ports:[port1]}));
 assert.equal(typeof port1.onmessage,'function');assert.equal(ready,0);
 // A native client may flush an empty frame on the port before hello.
 port2.postMessage('');
 await new Promise(r=>setTimeout(r,20));
 const {once}=require('node:events');
 const reply=once(port2,'message',{signal:AbortSignal.timeout(2000)});
 port2.postMessage('ojjuda-lifetime-device-v1');
 assert.deepEqual(await reply,[ticket+'|2026-12-19|0|-1']);
 assert.equal(ready,1);
 const snapshot=JSON.stringify({kind:'lifetime.activity.1',d:'2026-12-19',rev:0,offset:0,points:[],steps:{}});
 port2.postMessage(snapshot);
 await new Promise(r=>setTimeout(r,20));
 assert.deepEqual(received,[snapshot]);
});

test('only exact Android app origin forms for this site and package are trusted',()=>{
 for(const origin of ['https://ojjuda.kr','android-app://ojjuda.kr','android-app://ojjuda.kr/',
  'android-app://ojjuda.kr/kr.ojjuda.lifetime','android-app://ojjuda.kr/kr.ojjuda.lifetime/',
  'android-app://kr.ojjuda.lifetime','android-app://kr.ojjuda.lifetime/']){
  const w=page('https://ojjuda.kr/lifetime/#lt-device-'+ticket);
  try{
   let ready=0;const sent=[];
   w.lifetimeDevice.onReady(()=>ready++,()=>{});
   const port={postMessage:v=>sent.push(v)};
   w.dispatchEvent(new w.MessageEvent('message',{origin,data:'ojjuda-lifetime-device-v1',ports:[port]}));
   assert.equal(ready,1,origin);
   w.lifetimeDevice.read('2026-12-19',0,-1);
   assert.deepEqual(sent,[ticket+'|2026-12-19|0|-1'],origin);
  }finally{w.close()}
 }
});

test('a pending port is dropped after abnormal data or when hello never arrives',t=>{
 const w=new JSDOM('<!doctype html>',{runScripts:'outside-only',url:'https://ojjuda.kr/lifetime/#lt-device-'+ticket}).window;
 try{
  const timers=[];
  w.setTimeout=(fn,ms)=>{timers.push({fn,ms});return timers.length};
  w.clearTimeout=id=>{if(timers[id-1])timers[id-1].cleared=true};
  w.eval(read('features/lifetime/health/device-entry.js'));
  let ready=0;
  w.lifetimeDevice.onReady(()=>ready++,()=>{});
  const make=()=>({postMessage(){},close(){this.closed=true}});
  const bad=make();
  w.dispatchEvent(new w.MessageEvent('message',{origin:'android-app://kr.ojjuda.lifetime',data:'',ports:[bad]}));
  bad.onmessage({data:'{"unexpected":true}'});assert.equal(bad.closed,true);assert.equal(ready,0);
  assert.equal(timers.length,1);assert.equal(timers[0].cleared,true);
  assert.match(w.lifetimeDevice.diag(),/reason=port_closed$/);
  const silent=make();
  w.dispatchEvent(new w.MessageEvent('message',{origin:'android-app://kr.ojjuda.lifetime',data:'',ports:[silent]}));
  assert.equal(typeof silent.onmessage,'function');
  assert.match(w.lifetimeDevice.diag(),/reason=waiting_hello$/);
  assert.equal(timers.length,2);assert.equal(timers[1].ms,10000);
  timers[1].fn();
  assert.equal(silent.closed,true);assert.equal(ready,0);
  assert.match(w.lifetimeDevice.diag(),/reason=hello_timeout$/);
 }finally{w.close()}
});

test('a missing bridge times out, then recovers even for a measured zero',async t=>{
 const w=page('https://ojjuda.kr/lifetime/#lt-device-'+ticket);
 const prev={document:global.document,window:global.window,setInterval:global.setInterval};
 Object.assign(global,{document:w.document,window:w,setInterval:()=>0});
 Object.defineProperty(w.document,'hidden',{value:false});
 t.after(()=>{Object.assign(global,prev);w.close()});
 const {deviceSnapshot}=await import('../features/lifetime/health/device.mjs');
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-18T01:00Z')});
 const d='2026-12-18';
 let receive;
 const state=deviceSnapshot({onReady(start,fn){receive=fn;start()},read(){}},()=>{},()=>d);
 t.mock.timers.tick(6000);state.refresh();assert.equal(state.unavailable,true);
 const reply=()=>receive(JSON.stringify({kind:'lifetime.activity.1',d,rev:1,offset:0,points:[],steps:{[d]:{v:0}},walking:true}));
 reply();assert.equal(state.connected,true);assert.equal(state.unavailable,false);assert.equal(state.steps[d].v,0);
 t.mock.timers.tick(6000);state.refresh();assert.equal(state.unavailable,true);assert.equal(state.steps[d].v,0);
 reply();assert.equal(state.unavailable,false);
});

test('temporary diagnostic reports connection metadata only, never the ticket or health data',t=>{
 const w=page('https://ojjuda.kr/lifetime/#lt-device-'+ticket);
 try{
  let ready=0;w.lifetimeDevice.onReady(()=>ready++,()=>{});
  const diag=()=>w.lifetimeDevice.diag();
  assert.equal(diag(),'ver=diag1 ticket=1 wmsg=0 origin=- src=- ports=- data=- pmsg=0 hello=0 reason=waiting');
  assert.equal(w.__ltDiag,diag());
  const port={postMessage(){},close(){this.closed=true}};
  w.dispatchEvent(new w.MessageEvent('message',{origin:'android-app://com.other.app',data:'',ports:[port]}));
  assert.equal(diag(),'ver=diag1 ticket=1 wmsg=1 origin=android-app://com.other.app src=0 ports=1 data=empty pmsg=0 hello=0 reason=origin_blocked:android-app://com.other.app');
  assert.equal(port.onmessage,undefined);
  w.dispatchEvent(new w.MessageEvent('message',{origin:w.location.origin,source:w,data:'',ports:[port]}));
  assert.match(diag(),/wmsg=2 origin=https:\/\/ojjuda\.kr src=1 ports=1 data=empty pmsg=0 hello=0 reason=source_nonzero$/);
  w.dispatchEvent(new w.MessageEvent('message',{origin:w.location.origin,data:'',ports:[]}));
  assert.match(diag(),/wmsg=3 .* ports=0 data=empty pmsg=0 hello=0 reason=ports_ne_1$/);
  w.dispatchEvent(new w.MessageEvent('message',{origin:w.location.origin,data:'x'.repeat(40),ports:[port]}));
  assert.match(diag(),/wmsg=4 .* data=str:40 pmsg=0 hello=0 reason=bad_data$/);
  w.dispatchEvent(new w.MessageEvent('message',{origin:w.location.origin,data:{},ports:[port]}));
  assert.match(diag(),/wmsg=5 .* data=object pmsg=0 hello=0 reason=bad_data$/);
  assert.equal(port.onmessage,undefined);
  const live={postMessage(){},close(){}};
  w.dispatchEvent(new w.MessageEvent('message',{origin:'android-app://kr.ojjuda.lifetime',data:'',ports:[live]}));
  live.onmessage({data:''});
  assert.match(diag(),/wmsg=6 origin=android-app:\/\/kr\.ojjuda\.lifetime src=0 ports=1 data=empty pmsg=1 hello=0 reason=waiting_hello$/);
  live.onmessage({data:'ojjuda-lifetime-device-v1'});
  assert.match(diag(),/pmsg=2 hello=1 reason=ok$/);
  assert.equal(ready,1);
  assert.ok(!diag().includes(ticket));
 }finally{w.close()}
});

test('a missing ticket leaves a no_ticket diagnostic and the host stub exposes it',()=>{
 const w=new JSDOM('<!doctype html>',{runScripts:'outside-only',url:'https://ojjuda.kr/lifetime/'}).window;
 try{
  w.eval(read('features/lifetime/health/device-entry.js'));
  assert.equal(w.__ltDiag,'ver=diag1 ticket=0 wmsg=0 origin=- src=- ports=- data=- pmsg=0 hello=0 reason=no_ticket');
  assert.equal(w.lifetimeDevice,undefined);
  w.sessionStorage.setItem('lt-device-host','1');
  w.eval(read('features/lifetime/health/device-entry.js'));
  assert.equal(w.lifetimeDevice.diag(),w.__ltDiag);
  assert.match(w.lifetimeDevice.diag(),/ticket=0 .* reason=no_ticket$/);
 }finally{w.close()}
});

test('the steps sheet shows the connection diagnostic only while the phone link is delayed',async t=>{
 const w=new JSDOM(read('lifetime/index.html'),{url:'https://ojjuda.kr/lifetime/#lt-device-'+ticket,runScripts:'outside-only',pretendToBeVisual:true}).window;
 t.after(()=>w.close());
 const blocked=async()=>({ok:false});
 w.fetch=blocked;w.matchMedia=()=>({matches:true});w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
 for(const [id,url] of [['healthStyle','style.css'],['faceStyle','clock.css']]){
  const style=w.document.createElement('style');style.textContent=read('features/lifetime/health/'+url);w.document.head.append(style);
  Object.defineProperty(w.document.getElementById(id),'sheet',{value:style.sheet});
 }
 w.eval(['population','research','estimate','conditions','survival','clock-scenery','clock-display','clock'].map(f=>read('features/lifetime/'+f+'.js')).join('\n'));
 const previous={};
 for(const k of ['window','document','localStorage','FormData','StorageEvent','setInterval','fetch']){
  previous[k]=Object.getOwnPropertyDescriptor(globalThis,k);
  Object.defineProperty(globalThis,k,{value:k==='window'?w:k==='setInterval'?w.setInterval.bind(w):k==='fetch'?blocked:w[k],configurable:true,writable:true});
 }
 previous.navigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{value:{},configurable:true});
 t.after(()=>{for(const [k,v] of Object.entries(previous)){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]}});
 w.eval(read('features/lifetime/health/device-entry.js'));
 await import('../features/lifetime/health/app.mjs?test=diag-sheet');
 await new Promise(r=>setImmediate(r));
 const doc=w.document,q=s=>doc.querySelector(s);
 const click=a=>{const node=(q('#sheet[open]')||doc).querySelector('[data-do="'+a+'"]');assert(node,a);node.click()};
 // Nothing arrives from the native side: after five seconds the link is reported delayed.
 await new Promise(r=>setTimeout(r,5200));
 click('metric:steps');
 const line=q('#sheet .stepDiag');
 assert(line,'diagnostic line is shown while the phone link is delayed');
 assert.match(line.textContent,/^진단: ver=diag1 ticket=1 wmsg=0 .* reason=waiting$/);
 assert.ok(!line.textContent.includes(ticket));
 // Once the native port answers, the delayed line disappears.
 const port={postMessage(){},close(){}};
 w.dispatchEvent(new w.MessageEvent('message',{origin:'android-app://kr.ojjuda.lifetime',data:'',ports:[port]}));
 port.onmessage({data:'ojjuda-lifetime-device-v1'});
 const today=new Date(Date.now()+32400000).toISOString().slice(0,10);
 port.onmessage({data:JSON.stringify({kind:'lifetime.activity.1',d:today,rev:1,offset:0,points:[],steps:{[today]:{v:1200,phone:true}},walking:true,gps:false})});
 assert.equal(q('#sheet .stepDiag'),null);
 assert.equal(q('#sheet .stepAction').textContent,'자동 측정 중');
});
