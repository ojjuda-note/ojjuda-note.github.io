import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shoot,rack} from '../games/billiards/physics.mjs';
for(const sx of [-1,1])for(const sz of [-1,1]){
 const shot=z=>shoot({...rack(9),shots:1,balls:[{n:0,x:sx*17,z:sz*z},{n:1,x:0,z:12}]},sx*Math.PI/2,.05);
 test('side pocket jaw '+sx+' '+sz,()=>{
   const q=shot(2.34),[x,z,out]=q.frames.at(-1);
   assert.equal(q.events[0].type,'rail');
   assert(!out&&sx*x<23.88&&sz*z<2.34);
   assert.equal(shot(0).events[0].type,'pot');
 });
 test('corner pocket jaw '+sx+' '+sz,()=>{
   const q=shot(47.45);
   assert.equal(q.events[0].type,'rail');
   assert(Math.abs(q.frames.at(-1)[0])<23.88);
   assert.equal(shot(48.85).events[0].type,'pot');
 });
}
