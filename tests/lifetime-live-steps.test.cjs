const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const {JSDOM}=require('jsdom');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const native='ops/android-apps/app/src/lifetime/java/kr/ojjuda/lifetime/recording/';

test('daily total credits live steps immediately without adding overlapping Health Connect totals',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'live-steps-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'StepTotalsCheck.java');
 fs.writeFileSync(file,`class StepTotalsCheck {
 public static void main(String[] args){
  int offset=StepTotals.offset(0,100,500);
  if(StepTotals.selected(100,500,offset)!=500)throw new AssertionError();
  if(StepTotals.selected(101,500,offset)!=501)throw new AssertionError();
  offset=StepTotals.offset(offset,101,501);
  if(StepTotals.selected(102,501,offset)!=502)throw new AssertionError();
  offset=StepTotals.offset(offset,102,650);
  if(StepTotals.selected(103,650,offset)!=651)throw new AssertionError();
  if(StepTotals.selected(0,0,0)!=0)throw new AssertionError();
  if(StepTotals.selected(199999,200000,10)!=200000)throw new AssertionError();
  System.out.println("ok");
 }
}
`+read(native+'StepTotals.java').replace(/^package[^;]+;/,''));
 assert.equal(execFileSync('java',[file],{encoding:'utf8'}).trim(),'ok');
 assert.match(read(native+'Recording.java'),/Steps.summary\(c\)/);
 assert.match(read(native+'WalkService.java'),/Steps.credit\(this,day,diff\)/);
 assert.match(read(native+'WalkBootReceiver.java'),/WalkAccess.ensure\(c,false\)/);
});

test('verified device ticket survives reload only in its own history entry',()=>{
 const w=new JSDOM('<!doctype html>',{url:'https://ojjuda.kr/lifetime/#lt-device-c60ac521-e844-4c78-a91f-712d2bac24db',runScripts:'outside-only'}).window;
 try{
  const source=read('features/lifetime/health/device-entry.js');
  w.eval(source);
  assert.equal(w.location.hash,'');
  assert.equal(w.sessionStorage.length,1);
  assert.equal(w.localStorage.length,0);
  // Simulate the entry script executing again on a reload.
  delete w.lifetimeDevice;w.eval(source);
  const sent=[];const port={postMessage:x=>sent.push(x)};
  w.lifetimeDevice.onReady(()=>{},()=>{});
  w.dispatchEvent(new w.MessageEvent('message',{origin:w.location.origin,data:'ojjuda-lifetime-device-v1',ports:[port]}));
  w.lifetimeDevice.read('2026-12-17',0,-1);
  assert.deepEqual(sent,['c60ac521-e844-4c78-a91f-712d2bac24db|2026-12-17|0|-1']);
 }finally{w.close()}
});

test('the same live value updates home, activity, records, calendar, and assistant',async t=>{
 const ticket='c60ac521-e844-4c78-a91f-712d2bac24db';
 const w=new JSDOM(read('lifetime/index.html'),{url:'https://ojjuda.kr/lifetime/#lt-device-'+ticket,runScripts:'outside-only',pretendToBeVisual:true}).window;
 t.after(()=>w.close());
 // All external calls are mocked: no real location, weather, or health request.
 const blocked=async()=>({ok:false});
 w.fetch=blocked;w.matchMedia=()=>({matches:true});w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
 for(const [id,url] of [['healthStyle','style.css'],['faceStyle','clock.css']]){
  const style=w.document.createElement('style');style.textContent=read('features/lifetime/health/'+url);w.document.head.append(style);
  Object.defineProperty(w.document.getElementById(id),'sheet',{value:style.sheet});
 }
 w.eval(['population','research','estimate','conditions','survival','clock-scenery','clock-display','clock'].map(f=>read('features/lifetime/'+f+'.js')).join('\n'));
 const today=new Date(Date.now()+32400000).toISOString().slice(0,10);
 const previous={};
 for(const k of ['window','document','localStorage','FormData','StorageEvent','setInterval','fetch']){
  previous[k]=Object.getOwnPropertyDescriptor(globalThis,k);
  Object.defineProperty(globalThis,k,{value:k==='window'?w:k==='setInterval'?w.setInterval.bind(w):k==='fetch'?blocked:w[k],configurable:true,writable:true});
 }
 previous.navigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{value:{},configurable:true});
 t.after(()=>{for(const [k,v] of Object.entries(previous)){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]}});
 let requested=today;
 w.eval(read('features/lifetime/health/device-entry.js'));
 const port={postMessage(raw){const [nonce,day]=raw.split('|');assert.equal(nonce,ticket);requested=day}};
 w.localStorage.setItem('ojjuda:lifetime:fitness:v1:my',JSON.stringify({entries:[{id:'manual',k:'steps',v:123,d:today,tm:'08:00'}],events:[],goals:{steps:8000,sleep:480,water:2000,workout:45}}));
 await import('../features/lifetime/health/app.mjs?test=live-steps');
 await new Promise(r=>setImmediate(r));
 const doc=w.document, q=s=>doc.querySelector(s);
 // Reproduce Chrome's real two-stage handshake, then use this port for readings.
 w.dispatchEvent(new w.MessageEvent('message',{origin:'android-app://kr.ojjuda.lifetime',data:'',ports:[port]}));
 assert.equal(typeof port.onmessage,'function');
 port.onmessage({data:'ojjuda-lifetime-device-v1'});
 const send=n=>port.onmessage({data:JSON.stringify({kind:'lifetime.activity.1',d:requested,rev:1,offset:0,points:[],steps:{[today]:{v:n,phone:true}},walking:true,gps:false})});
 const click=a=>{const node=(q('#sheet[open]')||doc).querySelector('[data-do="'+a+'"]');assert(node,a);node.click()};
 const wake=Date.parse(today+'T00:00:00+09:00');
 port.onmessage({data:JSON.stringify({kind:'lifetime.activity.1',d:requested,rev:1,offset:0,points:[],steps:{},sleepState:'on',sleep:[[wake-27000000,wake]]})});
 click('metric:sleep');
 assert.match(q('#sheet .bigvalue').textContent,/7시간.*30분/);
 assert.match(q('#sheet').textContent,/추정/);
 assert.match(q('#sheet a[href*="do=sleep"]').textContent,/자동 수면 측정 중/);
 click('close');
 send(4321);assert.match(q('.heroV').textContent,/4,321/);
 click('metric:steps');assert.match(q('#sheet .bigvalue').textContent,/4,321/);
 send(4322);assert.match(q('#sheet .bigvalue').textContent,/4,322/);
 click('close');click('nav1');assert.match(q('.stepStat').textContent,/4,322/);
 assert.match(q('.history strong').textContent,/4,322/);
 click('nav2');assert.match(q('.history strong').textContent,/4,322/);
 click('nav3');assert.match(q('.history strong').textContent,/4,322/);
 click('coach');click('ask:몇 걸음 걸었어?');assert.match(q('.reply p').textContent,/4,322/);
 send(4323);assert.match(q('.reply p').textContent,/4,323/);
 click('close');click('settings');assert.match(q('[data-auto-status]').textContent,/자동 측정 중/);
 assert.equal(q('#sheet [data-do="toggleSteps"]'),null);
 assert.equal(JSON.parse(w.localStorage.getItem('ojjuda:lifetime:fitness:v1:my')).entries[0].v,123);
});
