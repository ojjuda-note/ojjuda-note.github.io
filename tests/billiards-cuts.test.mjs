import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shoot,rack,D} from '../games/billiards/physics.mjs';
for(const power of [.35,.65,.85,1])test('cut angle agrees with first contact geometry at power '+power,()=>{
 for(let i=1;i<=99;i++){
  const x=D*i/100,s={...rack(9),shots:1,balls:[{n:0,x:0,z:10},{n:1,x,z:0}]};
  const q=shoot(s,0,power),f=q.frames.find(a=>a[4]<-.0001);
  assert.equal(q.events[0]?.type,'hit','missed cut '+i);
  assert(f&&Math.abs(Math.atan2(f[3]-x,-f[4])-Math.asin(x/D))<1e-6);
  assert(q.events.every((e,j)=>!j||e.t>=q.events[j-1].t));
 }
});
