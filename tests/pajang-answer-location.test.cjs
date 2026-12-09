const assert=require('node:assert/strict'),test=require('node:test'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {createRequire}=require('node:module');
const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
let program;
function bundle(){return program??=build({stdin:{resolveDir:feature,loader:'js',contents:
  `import {openAnswerSubmission} from './answer-location.mjs';window.openAnswerSubmission=openAnswerSubmission;`},
  bundle:true,write:false,platform:'browser',format:'iife'}).then(result=>result.outputFiles[0].text);}
async function fixture(t,{geo,preference={enabled:true,version:4}}={}){
  const dom=new JSDOM('<!doctype html>',{url:'https://pajang.test/features/pajang/station.html',runScripts:'outside-only'});
  const w=dom.window,calls=[],gps=[],listeners=new Set();
  const state={preference,account:'member-a',watches:0};
  const fix=(latitude=37.5665,longitude=126.978)=>({timestamp:Date.now(),coords:{latitude,longitude,accuracy:25}});
  Object.defineProperty(w.navigator,'permissions',{value:{query:async()=>({state:'granted'})}});
  Object.defineProperty(w.navigator,'geolocation',{value:{getCurrentPosition(success,error,options){
    gps.push(options);if(geo)geo(success,error,options,fix);else success(fix());
  },watchPosition(){state.watches++;throw Error('A submission must not start a precise watch');},clearWatch(){}}});
  const session=()=>({access_token:state.account+'-token',user:{id:state.account,is_anonymous:false}});
  const db={auth:{getSession:async()=>({data:{session:session()},error:null}),onAuthStateChange(listener){
    listeners.add(listener);return {data:{subscription:{unsubscribe:()=>listeners.delete(listener)}}};
  }},rpc(name,args={}){
    const headers={};let signal,pending;
    const query={setHeader(key,value){headers[key]=value;return query;},abortSignal(value){signal=value;return query;},
      then(resolve,reject){pending??=Promise.resolve().then(()=>{
        if(signal?.aborted)throw signal.reason;
        calls.push({name,args:JSON.parse(JSON.stringify(args)),headers:{...headers}});
        return {data:name==='ojjuda_location_preference'?{...state.preference}:{saved:true},error:null};
      });return pending.then(resolve,reject);}};return query;
  }};
  w.OjjudaGetClient=async()=>db;w.eval(await bundle());t.after(()=>w.close());
  const changeAccount=(account,notify=true)=>{state.account=account;if(notify)for(const listener of listeners)listener('SIGNED_IN',session());};
  const open=options=>w.openAnswerSubmission(options);
  return {w,state,db,calls,gps,fix,open,changeAccount};
}

test('a new answer bypasses a warm coordinate cache and pins its fresh coarse capture to the owner token',async t=>{
  let number=0;
  const f=await fixture(t,{geo(ok,fail,options,fix){const position=++number===1?fix(35,128):fix();position.timestamp+=.75;ok(position);}});
  await f.w.OjjudaLocation.readPosition({db:f.db,accountId:'member-a'});
  const submission=await f.open();const location=await submission.capture({enabled:true});
  assert.equal(f.gps.length,2);assert.equal(f.gps[1].maximumAge,0);assert.equal(f.gps[1].enableHighAccuracy,false);
  assert.equal(f.state.watches,0);assert.equal(location.latCell,3757);assert.equal(location.lonCell,12698);
  assert.equal(location.accountId,'member-a');assert.equal(location.locationVersion,4);
  assert.ok(Math.abs(location.capturedAt-Date.now())<1000);
  assert.equal(Number.isInteger(location.capturedAt),true,'submillisecond browser timestamps become integer milliseconds');
  await submission.request('save_answer',{answerLocation:location});submission.dispose();
  const saved=f.calls.find(call=>call.name==='save_answer');assert.equal(saved.headers.Authorization,'Bearer member-a-token');
  assert.deepEqual(Object.keys(saved.args.answerLocation).sort(),['accountId','capturedAt','latCell','locationVersion','lonCell']);
  assert.equal(f.calls.some(call=>call.name==='pajang_member'),false,'answer capture never updates the current radar location');
});

test('a failed fresh GPS lookup saves without a location and never reuses a warm cache',async t=>{
  let number=0;
  const f=await fixture(t,{geo(ok,fail,options,fix){++number===1?ok(fix(35,128)):fail({code:3});}});
  await f.w.OjjudaLocation.readPosition({db:f.db,accountId:'member-a'});
  const submission=await f.open();const location=await submission.capture({enabled:true});
  assert.equal(location,null);assert.equal(f.gps.length,2);assert.equal(f.state.watches,0);
  await submission.request('save_answer',{answerLocation:location});submission.dispose();
  assert.equal(f.calls.find(call=>call.name==='save_answer').args.answerLocation,null);
});

test('off at submission or during GPS removes only the location and preserves the answer write',async t=>{
  const off=await fixture(t,{preference:{enabled:false,version:5}});
  const first=await off.open();assert.equal(await first.capture({enabled:true}),null);assert.equal(off.gps.length,0);
  await first.request('save_answer',{answerLocation:null});first.dispose();
  let complete;
  const f=await fixture(t,{geo(ok,fail,options,fix){complete=()=>ok(fix());}});
  const submission=await f.open(),capture=submission.capture({enabled:true});
  while(!complete)await tick();
  f.state.preference={enabled:false,version:5};f.w.OjjudaLocation.acceptPreference('member-a',f.state.preference);
  assert.equal(await capture,null);complete();
  await submission.request('save_answer',{answerLocation:null});submission.dispose();
  assert.equal(f.calls.filter(call=>call.name==='save_answer').length,1);
});

for(const notify of [true,false])test('an account switch during GPS stops the write: auth notification '+notify,async t=>{
  let complete;const f=await fixture(t,{geo(ok,fail,options,fix){complete=()=>ok(fix());}});
  const submission=await f.open(),capture=submission.capture({enabled:true});
  while(!complete)await tick();
  f.changeAccount('member-b',notify);complete();
  await assert.rejects(capture,{message:'account_changed'});
  await assert.rejects(submission.request('save_answer',{}),{message:'account_changed'});submission.dispose();
  assert.equal(f.calls.some(call=>call.name==='save_answer'),false);
});

test('pagehide or an invalidated question scope cancels submission instead of falling back to an unlocated write',async t=>{
  let complete;const f=await fixture(t,{geo(ok,fail,options,fix){complete=()=>ok(fix());}});
  const submission=await f.open(),capture=submission.capture({enabled:true});
  while(!complete)await tick();f.w.dispatchEvent(new f.w.Event('pagehide'));complete();
  await assert.rejects(capture,{name:'AbortError'});await assert.rejects(submission.request('save_answer',{}),{name:'AbortError'});
  submission.dispose();
  let current=true;const second=await f.open({isCurrent:()=>current});current=false;
  await assert.rejects(second.request('save_answer',{}),{name:'AbortError'});second.dispose();
  assert.equal(f.calls.some(call=>call.name==='save_answer'),false);
});
