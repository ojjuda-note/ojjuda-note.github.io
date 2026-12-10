const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const row=(id,body,band)=>({id,body,distance_band:band,kind:'memo',tags:[]});
const cards=[row('a','첫 카드','근처'),row('b','둘째 카드','2km')];
const recent=[row('pub','공개 원글',null)];
const weak='신호 약함 · 위치 다시 찾는 중';
const failure=(message,code)=>Object.assign(Error(message),code?{code}:undefined);
const timeout=()=>{throw failure('위치 확인 시간이 초과됐어요.','timeout');};
const denied=()=>{throw failure('위치 권한이 막혀 있어요.','denied');};
// Reads the scenario's clock so a retried fix is never stale.
let clock=()=>Date.now();
const locate=()=>({latitude:35.7995,longitude:129.1439,accuracy:8,capturedAt:clock()});

function scheduler(base) {
  let now=0, seq=0;
  const timers=new Map();
  return {
    now:()=>base+now,
    setTimeout(fn,ms=0){const id=++seq;timers.set(id,{fn,at:now+ms});return id;},
    clearTimeout(id){timers.delete(id);},
    async advance(ms) {
      const target=now+ms;
      for (;;) {
        await flush();
        const due=[...timers.entries()].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); now=due[1].at;
        due[1].fn();
      }
      now=target; await flush();
    }
  };
}

async function setup({user='guest',steps=[locate],installed=false,bridge=true,recentRows=recent,nearbyRows=cards,weather,cell}={}) {
  const elements=new Map(), window=new EventTarget();
  const get=id=>{
    if(!elements.has(id))elements.set(id,Object.assign(new EventTarget(),{parentElement:{},textContent:'',focus(){},hidden:false}));
    return elements.get(id);
  };
  const document=Object.assign(new EventTarget(),{getElementById:get,hidden:false,
    documentElement:{dataset:installed?{evenApp:'1'}:{}}});
  const perm=Object.assign(new EventTarget(),{state:'granted'});
  const sched=scheduler(Date.UTC(2026,11,8,6,0,0));
  clock=sched.now;
  class Clock extends Date {static now(){return sched.now();}}
  const calls=[], stats={reads:0};
  const queue=[...steps];
  const nextFix=async()=>{
    stats.reads++;
    return (queue.length>1 ? queue.shift() : queue[0])();
  };
  const db={auth:{onAuthStateChange(cb){
    cb('INITIAL_SESSION',user==='guest'?null:{user:{id:user}});return {data:{subscription:{unsubscribe(){}}}};
  }},schema(){return {from(){
    const query={select(){return query;},eq(){return query;},not(){return query;},lte(){return query;},
      order(){return query;},limit(){return query;},abortSignal(){return Promise.resolve({data:[],count:0});}};
    return query;
  },rpc(name,params){calls.push({name,params});return {abortSignal(){
    if(name==='list_cards')return Promise.resolve({data:params.p_sort==='recent' ? recentRows : nearbyRows});
    if(name==='get_card')return Promise.resolve({data:{kind:'memo',tags:[]}});
    return Promise.resolve({data:{items:[],total:0,next:null}});
  }};}};}};
  window.localStorage={getItem:key=>key==='ojjuda.glasses.location.v1:'+user?'on':null};
  window.OjjudaGetClient=async()=>db;
  window.OJJUDA_CONFIG={supabaseUrl:'https://example.test',supabaseKey:'test'};
  window.OjjudaLocation={parkLocations:true,preference:async()=>({enabled:true}),authorizePosition:async()=>({}),
    readGuestPosition:nextFix,readPosition:nextFix,observe(){return ()=>{};},
    parkChoice:()=>({enabled:true,version:0}),observePark(){return ()=>{};},
    weatherGrid:cell||(()=>({nx:92,ny:131})),weatherCell:cell||(()=>({nx:92,ny:131}))};
  window.OjjudaEvenG2=bridge?{readPhonePosition:nextFix}:undefined;
  const ctx={window,document,location:{href:'https://ojjuda.kr/park/glasses.html'},URL,URLSearchParams,Date:Clock,
    navigator:{permissions:{query:async()=>perm}},Intl,AbortController,CustomEvent,
    setInterval:()=>1,clearInterval(){},setTimeout:sched.setTimeout,clearTimeout:sched.clearTimeout,
    fetch:weather||(async()=>({ok:true,json:async()=>({source:'kma',temperature:-2,label:'눈',expiresAt:Clock.now()+40000})}))};
  ctx.createSpeedMeter=(await import('../note/rokid-agent/lib/speed.js')).createSpeedMeter;
  ctx.cityAt=(await import('../note/glasses-city.mjs')).cityAt;
  ctx.districtAt=async()=>'';
  vm.runInNewContext(readFileSync(path.join(root,'note/glasses.js'),'utf8').replace(/^import .*?;\r?\n/gm,''),ctx);
  await flush(); await sched.advance(0);
  return {get,hud:window.OJJUDA_GLASS_PREVIEW,calls,stats,advance:sched.advance};
}

test('a tunnel timeout keeps the cards on screen and recovers on the next read',async()=>{
  const {get,hud,calls,stats,advance}=await setup({steps:[timeout,locate]});
  assert.equal(stats.reads,1);
  assert.equal(get('glass-first-body').textContent,'공개 원글');
  assert.equal(get('glass-status').textContent,weak);
  assert.equal(get('glass-weather').textContent,'신호 약함 · 위치 다시 찾는 중');
  assert.equal(get('glass-locate').textContent,'위치 끄기');
  assert.equal(get('glass-locate').disabled,false);
  assert.ok(!calls.some(c=>c.params.p_sort==='nearby'),'no nearby feed without a fix');
  await advance(5900);
  assert.equal(stats.reads,1,'the first retry waits about six seconds');
  await advance(200);
  assert.equal(stats.reads,2);
  assert.ok(calls.some(c=>c.params.p_sort==='nearby'));
  assert.equal(get('glass-first-body').textContent,'첫 카드');
  assert.match(get('glass-status').textContent,/가까운 순/);
  assert.match(get('glass-weather').textContent,/경주/);
  await advance(2000);
  assert.equal(stats.reads,3,'the normal two-second cadence resumes after recovery');
});

test('a member read without a usable fix is probed again with a rising delay',async()=>{
  const {get,stats,advance}=await setup({user:'member',steps:[
    ()=>{throw failure('현재 위치를 확인하지 못했어요.');},timeout,locate]});
  assert.equal(stats.reads,1);
  assert.equal(get('glass-status').textContent,weak);
  await advance(6000);
  assert.equal(stats.reads,2);
  assert.equal(get('glass-status').textContent,weak);
  await advance(12000);
  assert.equal(stats.reads,3,'the delay doubles after a second miss');
  assert.match(get('glass-status').textContent,/가까운 순/);
  assert.equal(get('glass-locate').textContent,'위치 끄기');
});

test('denied permission still stops location for good and offers the manual button',async()=>{
  const {get,hud,calls,stats,advance}=await setup({steps:[denied]});
  assert.equal(stats.reads,1);
  assert.match(get('glass-status').textContent,/위치 권한이 막혀/);
  assert.equal(get('glass-locate').textContent,'현재 위치 확인');
  assert.equal(get('glass-first-body').textContent,'공개 원글');
  await advance(120000);
  assert.equal(stats.reads,1,'a denial is not retried');
  assert.ok(!calls.some(c=>c.params.p_sort==='nearby'));
  assert.equal(hud.getView().card.body,'공개 원글');
});

test('a packaged app without a working glasses bridge stops instead of retrying forever',async()=>{
  const {get,stats,advance}=await setup({installed:true,bridge:false});
  assert.equal(stats.reads,0);
  assert.match(get('glass-status').textContent,/안경 연결을 확인/);
  assert.equal(get('glass-locate').textContent,'현재 위치 확인');
  await advance(60000);
  assert.equal(stats.reads,0);
});

test('the glasses bridge retries a transient phone GPS failure',async()=>{
  const {get,stats,advance}=await setup({installed:true,steps:[
    ()=>{throw failure('DEVICE');},()=>({latitude:35.7995,longitude:129.1439,timestamp:clock()})]});
  assert.equal(stats.reads,1);
  assert.equal(get('glass-status').textContent,weak);
  assert.equal(get('glass-locate').textContent,'위치 끄기');
  await advance(6000);
  assert.equal(stats.reads,2);
  assert.equal(get('glass-first-body').textContent,'첫 카드');
  assert.match(get('glass-weather').textContent,/경주/);
});

test('a slow KMA answer is asked again five seconds later instead of waiting a minute',async()=>{
  let asks=0;
  const weather=async()=>{
    if(++asks===1) throw Error('network');
    return {ok:true,json:async()=>({source:'kma',temperature:-1,label:'눈',expiresAt:clock()+3600000})};
  };
  const {get,advance}=await setup({installed:true,steps:[locate],weather});
  assert.match(get('glass-weather').textContent,/기상청 응답 대기/);
  assert.equal(asks,1);
  await advance(4000);
  assert.equal(asks,1,'the short retry window is respected');
  await advance(4000);
  assert.equal(asks,2,'the same 격자 is asked again after about five seconds');
  assert.match(get('glass-weather').textContent,/-1°C · 눈/);
  assert.equal(get('glass-weather').textContent.includes('기상청 응답 대기'),false);
});

test('a new KMA 격자 keeps the last observation until the new one answers',async()=>{
  let asks=0;
  const weather=async()=>{
    if(++asks===1) return {ok:true,json:async()=>({source:'kma',temperature:-2,label:'눈',expiresAt:clock()+3600000})};
    throw Error('network');
  };
  const cell=fix=>fix.latitude>35.5?{nx:92,ny:131}:{nx:93,ny:131};
  const {get,hud,advance}=await setup({steps:[locate],weather,cell});
  assert.match(get('glass-weather').textContent,/경주시 · -2°C · 눈/);
  hud.setLocation({latitude:35.1,longitude:129.1,accuracy:8});
  await advance(0);
  assert.equal(asks,2,'the new 격자 is fetched at once');
  assert.match(get('glass-weather').textContent,/-2°C · 눈/,'the previous observation stays on screen');
  assert.equal(get('glass-weather').textContent.includes('기상청 응답 대기')||
    get('glass-weather').textContent.includes('위치 확인 중'),false,'the screen does not fall back to a wait message');
});
