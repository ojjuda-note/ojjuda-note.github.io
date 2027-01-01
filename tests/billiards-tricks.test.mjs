import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shoot} from '../games/billiards/physics.mjs';
import {roomBus} from '../games/billiards/impact.mjs';
globalThis.location={search:'?mission=1&course=air'};
const {missionStages,missionRack,missionCleared,examples,practiceReport}=await import('../games/billiards/mission.mjs?test-air');
delete globalThis.location;
test('two optional skill shots clear the same blocker in different ways',()=>{
 assert.equal(missionStages.length,2);
 examples.forEach(([angle,power,top,side,lift],index)=>{
  const base=missionRack(index);
  const shot=shoot(base,angle,power/100,side,top,lift);
  assert(missionCleared(shot,index));
  assert(!missionCleared(shot,1-index));
  assert(!missionCleared(shoot(base,Math.PI/2,.75),index));
  assert(!missionCleared({...shot,events:[{type:'rail',n:0},...shot.events]},index));
  assert.equal(base.balls[2].n,4)
 });
 assert.equal(practiceReport([1,2]).badges.length,2)
});
test('room sends use bounded unequal delays and fall back on mono engines',()=>{
 assert.equal(roomBus({},{}),null);
 const nodes=[];
 function node(type){
  const n={type,pan:{},delayTime:{},gain:{},frequency:{},Q:{},connect(target){return target}};
  nodes.push(n);return n
 }
 const bus=roomBus({createDelay:()=>node('delay'),createStereoPanner:()=>node('pan'),createGain:()=>node('gain'),createBiquadFilter:()=>node('filter')},node('out'));
 const signatures=new Set();
 for(const place of ['night','lake','grand']){
  bus.set(place);
  const taps=nodes.filter(n=>n.type==='delay').map(n=>n.delayTime.value);
  assert(taps[0]>0&&taps[1]>taps[0]&&taps[1]<.04);
  signatures.add(taps.join(','))
 }
 assert.equal(signatures.size,3);
 assert.equal(nodes.length,9)
});
