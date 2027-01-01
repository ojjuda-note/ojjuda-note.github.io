const test=require('node:test'),assert=require('node:assert/strict');
const table=()=>import('../games/janggi/impacts.mjs');

test('every material has a distinct recorded contact profile and preserves the size ordering',async()=>{
 const {contacts}=await table();
 const {finishId}=await import('../games/janggi/table-finishes.mjs');
 const keys=['oak','jade','cyber','classic','plastic'];
 const tones=new Set();
 for(const [i,key] of keys.entries()){
  const tone=stone=>contacts({material:key,stone},()=>.5)[0][2];
  assert.ok(tone('K')<tone('R')&&tone('R')<tone('P'));
  assert.equal(finishId(key),i);
  assert.equal(tone('K'),tone('k'));
  tones.add(tone('R'));
 }
 assert.equal(tones.size,5);
 assert.equal(finishId('__proto__'),0);
});

test('each call belongs to the right army, fits the cue and never spills into the next turn',async()=>{
 const {orders}=await table(),{timing}=await import('../games/janggi/cinema-time.mjs');
 for(const stone of ['r','R'])for(const cues of [['mate'],['escape','check'],['check'],['escape']]){
  for(const pace of ['quick','normal','slow'])for(let take=0;take<3;take++){
   const f={...timing('R',465,true,cues,pace),calls:cues.map(()=>take),cues};
   const events=orders(f,stone);
   let previous=0;
   for(const e of events){
    const end=e.delay+e.length/e.rate;
    assert.ok(e.delay>previous&&end<=f.total/1000);
    assert.ok(e.start>=0&&e.start+e.length<=16);
    const blue=(stone==='R')!==(e.cue==='mate');
    assert.equal(e.voice,blue?'c':'h');
    previous=end;
   }
  }
 }
});

test('pending voice decode does not resurrect an old move or a muted sound',async t=>{
 const {createTableSound}=await table();
 const {timing}=await import('../games/janggi/cinema-time.mjs');
 const events=[];
 let onFetch,requests=0;
 t.mock.method(globalThis,'fetch',url=>{
  requests++;
  assert.ok(String(url).includes('/games/janggi/calls.mp3'));
  return new Promise(resolve=>{onFetch=()=>resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)})});
 });
 const param={setValueAtTime(){},exponentialRampToValueAtTime(){}};
 const node={connect(){},disconnect(){},frequency:{},gain:param,playbackRate:{}};
 const context={currentTime:100,state:'running',
  createBufferSource(){return {...node,start(...args){events.push(args)},stop(){}}},
  createBiquadFilter(){return {...node}},
  createGain(){return {...node}},
  createBuffer(){return {copyToChannel(){}}},
  decodeAudioData:async()=>({duration:16})};
 const sound=createTableSound();
 const film={type:'R',shot:false,cues:['check'],calls:[0],...timing('R',369,false,['check'],'normal')};
 const play=()=>sound.play(context,{}, {duration:.24},{event:'place',stone:'R',material:'classic',film});
 const loading=sound.prepare(context);
 assert.equal(sound.prepare(context),loading);
 play();
 sound.stop();assert.equal(sound.size,0);
 const earlier=events.length;
 onFetch();await loading;
 assert.ok(sound.ready);assert.equal(requests,1);
 assert.equal(events.length,earlier);assert.equal(sound.size,0);
 play();assert.equal(events.filter(x=>x.length===3).length,1);
 for(let i=0;i<13;i++)sound.play(context,{}, {duration:.3},{event:'place',stone:'P'});
 assert.ok(sound.size<=10);sound.stop();assert.equal(sound.size,0);
 assert.equal(sound.play(context,{},{duration:.2},{event:'place'}),true);
 sound.stop();assert.equal(sound.play(context,{},null,{event:'place'}),false);
});

test('weight bearing feet stay planted, a fallen guard gets up, and the thrown piece rebounds',async()=>{
 const {stride,chargePath,straggler}=await import('../games/janggi/motion-rig.mjs');
 const {throwPath}=await import('../games/janggi/capture-motion.mjs');
 const {landing}=await import('../games/janggi/cinema-time.mjs');
 for(const period of [13.8,18.74,35.2,31.6,23.7]){
  const planted=stride(0,period,1).x;
  for(let i=0;i<38;i++){
   const d=period*i/100;
   assert.ok(Math.abs(stride(d,period,1).x+d-planted)<1e-8);
   assert.equal(stride(d,period,1).lift,0);
  }
 }
 assert.ok(chargePath(.435).brake>.8&&chargePath(.52).running===0);
 assert.equal(straggler(.45).down,1);assert.equal(straggler(.63).down,0);
 assert.ok(straggler(.699).x<straggler(.526).x);
 for(const ram of [false,true]){
  const end=landing(ram);
  assert.equal(throwPath(end,ram,1).z,0);
  assert.ok(throwPath(end*.5,ram,1).z>20);
  assert.ok(throwPath(end+.095,ram,1).z>3.9);
  let x=0;
  for(let i=0;i<=100;i++){
   const p=throwPath(i/100,ram,1);
   assert.ok(p.x>=x&&p.z>=0);x=p.x;
  }
 }
});
