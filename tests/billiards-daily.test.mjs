import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dailyChoice} from '../games/billiards/mission.mjs';
import {shoot} from '../games/billiards/physics.mjs';
const midnight=Date.parse('2027-01-01T00:00:00+09:00');
test('daily layout changes at Seoul midnight without using the browser time zone',()=>{
 for(let i=-24;i<=24;i++){
  const start=midnight+i*86400000,now=dailyChoice(start);
  assert.equal(dailyChoice(start-1).day+1,now.day);
  assert.deepEqual(dailyChoice(start+86399999),now);
  const prev=dailyChoice(start-1);assert(prev.air!==now.air||prev.index!==now.index);
 }
});
test('all twelve daily layouts have a successful solution and leave the two courses intact',async()=>{
 const location=globalThis.location,clock=Date.now,titles=new Set();
 try{
  globalThis.location={search:'?mission=1&course=daily'};
  for(let i=0;i<12;i++){
   Date.now=()=>midnight+i*86400000;
   const m=await import('../games/billiards/mission.mjs?day='+i);
   assert.equal(m.missionStages.length,1);assert.equal(m.examples.length,1);
   const [a,p,y=0,x=0,h=0]=m.examples[0];
   assert(m.missionCleared(shoot(m.missionRack(0),a,p/100,x,y,h),0));
   titles.add(m.missionStages[0].title)
  }
  assert.equal(titles.size,12);
  for(const [search,count] of [['?mission=1',10],['?mission=1&course=air',2]]){
   globalThis.location={search};
   const m=await import('../games/billiards/mission.mjs?original='+count);
   assert.equal(m.daily,null);
   assert.equal(m.missionStages.length,count)
  }
 }finally{Date.now=clock;if(location===undefined)delete globalThis.location;else globalThis.location=location}
});
test('precision course requires a clean gate, fixed strength and both assigned pockets',async()=>{
 const old=globalThis.location;
 try{
  globalThis.location={search:'?mission=1&course=precision'};
  const m=await import('../games/billiards/mission.mjs?precision-test');
  assert.equal(m.daily,null);assert.equal(m.trickCourse,false);
  assert.equal(m.examples.length,3);
  const [gate,fixed,pair]=m.examples.map(([a,p],i)=>{
   const shot={...shoot(m.missionRack(i),a,p/100),power:p/100};
   assert(m.missionCleared(shot,i),m.missionStages[i].title);
   assert.deepEqual(shoot(m.missionRack(i),a,p/100).events,shot.events);
   assert(!m.missionCleared({...shot,events:[...shot.events,{type:'pot',n:0}]},i));
   return shot
  });
  for(const e of [{type:'land'},{type:'hit',from:1,n:4},{type:'hit',from:5,n:1},{type:'rail',n:0,t:.001}]){
   assert(!m.missionCleared({...gate,events:[...gate.events,e]},0))
  }
  assert(!m.missionCleared({...gate,frames:gate.frames.map(f=>[f[0],f[1]+7])},0));
  for(const power of [.34,.36,undefined])assert(!m.missionCleared({...fixed,power},1));
  for(const n of [1,2]){
   assert(!m.missionCleared({...pair,events:pair.events.filter(e=>e.type!=='pot'||e.n!==n)},2))
  }
  const balls=pair.next.balls.map(b=>b.n?{...b,x:-b.x,z:-b.z}:b);
  assert(!m.missionCleared({...pair,next:{...pair.next,balls}},2));
  assert.deepEqual(m.practiceReport([1,null,3]).badges.map(b=>b.done),[1,0,1])
 }finally{if(old===undefined)delete globalThis.location;else globalThis.location=old}
});
test('five-mission record uses a single finished round including misses, even across tabs',async()=>{
 const old=globalThis.location;
 try{
  globalThis.location={search:'?mission=1&course=strokes'};
  const m=await import('../games/billiards/mission.mjs?strokes');
  const {validRecord}=await import('../games/billiards/reactions.mjs');
  let raw='[0,0,0,0,0]',writes=0;
  const storage={getItem:()=>raw,setItem(k,v){assert.equal(k,'ojjuda.billiards.strokes.v1');raw=v;writes++}};
  const play=()=>m.strokeRound(storage,validRecord);
  const round=play(),stale=play();
  assert.equal(round.best,null);
  const clips=m.examples.map(([direction,p],i)=>{
   const power=p/100,shot=shoot(m.missionRack(i),direction,power);
   assert(m.missionCleared(shot,i));
   return {...shot,power,direction,contact:[0,0,0]}
  });
  assert.equal(clips.length,5);
  round.finish(2,1,clips[2]);round.finish(0,1,{...clips[0],replay:true});
  round.finish(0,1,{...clips[0],demo:true});assert.equal(round.total,0);
  round.finish(0,3,clips[0]);round.finish(0,1,clips[0]);assert.equal(round.total,3);
  round.reset();assert.equal(round.total,0);assert.equal(writes,0);
  const finish=(r,counts)=>clips.forEach((shot,i)=>r.finish(i,counts[i],shot));
  finish(round,[3,1,1,1,1]);assert.equal(round.best,7);assert.equal(writes,1);
  finish(stale,[1,4,1,1,1]);assert.equal(writes,1);assert.equal(stale.best,7);
  assert.equal(stale.record(0)[0],3);
  round.reset();finish(round,[1,2,1,1,1]);
  assert.equal(round.best,6);assert.equal(round.gain,1);assert.equal(writes,2);
  assert.equal(play().record(1)[0],2);
  round.reset();finish(round,[2,1,1,1,1]);assert.equal(writes,2);
  const offline=m.strokeRound(null,validRecord);finish(offline,[1,1,1,1,1]);
  assert.equal(offline.saved,false);assert.equal(offline.best,5)
 }finally{if(old===undefined)delete globalThis.location;else globalThis.location=old}
});
