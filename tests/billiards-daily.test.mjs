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
