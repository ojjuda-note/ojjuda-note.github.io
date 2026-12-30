// 공원 '근처'는 한 번 확인한 위치를 기기(계정별 localStorage)에 하루 동안 남겨,
// 앱을 다시 열거나 2분이 지나도 '위치 확인'을 다시 묻지 않는다. 카드 단위 거리
// 확인은 여전히 2분 이내 측위를 쓰고, 공원 위치를 끄거나 로그아웃하면 즉시 지운다.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../shared/location/location.js'),'utf8');
const settle=()=>new Promise(setImmediate);
const storage=map=>({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)});
const fixKey=owner=>`ojjuda.park.last-fix-v2:${owner}`;

function page(local,{owner='member',pathname='/park/'}={}){
  if(pathname==='/park/' && !local.has('ojjuda.park.location-enabled:'+owner)) local.set('ojjuda.park.location-enabled:'+owner,'true');
  const state={calls:0,lat:36.3501,lon:127.4311};
  const document=new EventTarget();document.hidden=false;
  const db={auth:{getSession:async()=>({data:{session:{user:{id:owner}}}})},rpc:async(name,args)=>{
    if(name==='park_guardian_location_allowed')return {data:true};
    assert.equal(name,'ojjuda_location_preference');assert.equal(args.p_account_id,owner);
    return {data:{enabled:true,version:1}};
  }};
  const context=vm.createContext({console,Map,Set,Error,DOMException,AbortController,Date,Number,JSON,Promise,
    setTimeout,clearTimeout,setInterval,clearInterval,queueMicrotask,document,
    location:{origin:'https://ojjuda.test',pathname},top:{location:{origin:'https://ojjuda.test'}},
    sessionStorage:storage(new Map()),localStorage:storage(local),addEventListener(){},
    navigator:{permissions:{query:async()=>({state:'granted'})},geolocation:{
      getCurrentPosition(ok){state.calls++;ok({coords:{latitude:state.lat,longitude:state.lon,accuracy:30},timestamp:Date.now()});},
      watchPosition(){throw Error('a good fix must not retry');},clearWatch(){}}
    }});
  vm.runInContext(source,context);
  const api=context.OjjudaLocation;
  return {state,api,read:options=>api.readPosition({db,accountId:owner,...options})};
}

test('a confirmed Park fix is kept for the account on this device and reopened without another fix',async()=>{
  const local=new Map();
  const first=page(local);
  const fix=await first.read();
  assert.equal(first.state.calls,1);
  const saved=JSON.parse(local.get(fixKey('member')));
  assert.equal(saved.latitude,fix.latitude);assert.equal(saved.longitude,fix.longitude);
  assert.equal(saved.accuracy,fix.accuracy);assert.equal(saved.capturedAt,fix.capturedAt);
  assert.ok(Number.isFinite(saved.savedAt));

  const reopened=page(local);
  const restored=reopened.api.lastParkFix('member');
  assert.equal(restored.latitude,fix.latitude);assert.equal(restored.longitude,fix.longitude);
  assert.equal(restored.capturedAt,fix.capturedAt);
  assert.equal(reopened.state.calls,0,'the stored fix alone answers 근처');
  assert.equal(reopened.api.lastParkFix('another-member'),null,'another account never reads it');
});

test('an expired, malformed or future fix is not used, and turning Park location off erases it',async()=>{
  const local=new Map();
  const first=page(local);await first.read();
  const saved=JSON.parse(local.get(fixKey('member')));
  saved.capturedAt=Date.now()-24*60*60*1000-1000;local.set(fixKey('member'),JSON.stringify(saved));
  const stale=page(local);
  assert.equal(stale.api.lastParkFix('member'),null);
  assert.equal(local.has(fixKey('member')),false,'an expired fix is removed, not left to rot');

  local.set(fixKey('member'),JSON.stringify({...saved,capturedAt:Date.now()+120000}));
  assert.equal(page(local).api.lastParkFix('member'),null,'a future timestamp is not trusted');
  local.set(fixKey('member'),'not json');
  assert.equal(page(local).api.lastParkFix('member'),null);

  const owner=page(local,{owner:'nothing'});await owner.read();
  assert.ok(local.has(fixKey('nothing')));
  owner.api.setParkChoice('nothing',false);await settle();
  assert.equal(local.has(fixKey('nothing')),false,'turning the Park switch off forgets the fix');
  await assert.rejects(owner.read(),{code:'disabled'});
});

test('a Pajang turn-off and a Pajang read leave the Park fix alone',async()=>{
  const local=new Map();
  const pajang=page(local,{pathname:'/features/pajang/'});
  await pajang.read();
  assert.equal(local.has(fixKey('member')),false,'only a Park fix is kept');

  const park=page(local);await park.read();
  assert.ok(local.has(fixKey('member')));
  await pajang.api.setPreference({auth:{getSession:async()=>({data:{session:{user:{id:'member'}}}})},
    rpc:async()=>({data:{enabled:false,version:2}})},'member',false,1);
  await settle();
  assert.ok(local.has(fixKey('member')),'the Pajang radar switch does not own the Park fix');
  park.api.clearParkFix('member');
  assert.equal(local.has(fixKey('member')),false);
});
