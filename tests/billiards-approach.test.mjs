import {test} from 'node:test';
import assert from 'node:assert/strict';
import {approach,touchesBall} from '../games/billiards/approach.mjs';
import {R} from '../games/billiards/physics.mjs';
const run=(angle,side=0,top=0,power=.7)=>approach({power,angle,side,top});
test('flat low hit stays down, extreme bottom can scoop',()=>{
 assert(run(0,0,-.8).samples.every(p=>p.h===0));
 const shot=run(0,0,-1);
 assert(shot.scoop&&shot.landings.length>0);
 assert(shot.samples.some(p=>p.h>0));
 assert(!run(45,0,-1).scoop)
});
test('centered elevated strike rebounds and lands without sideways drift',()=>{
 const a=run(35);
 assert(a.samples.every(p=>p.z===0&&p.h>=0));
 assert(a.landings.length>1);
 assert.equal(a.samples.at(-1).h,0);
 for(let i=1;i<a.landings.length;i++)assert(a.landings[i].speed<a.landings[i-1].speed)
});
test('masse mirrors left/right and changes heading after touchdown',()=>{
 assert(run(0,.8).samples.every(p=>!p.z));
 const a=run(60,.8),b=run(60,-.8);
 assert(a.samples.at(-1).z>1);
 a.samples.forEach(({x,z,h,t},i)=>{
  assert.equal(x,b.samples[i].x);assert.equal(h,b.samples[i].h);
  assert(Math.abs(z+b.samples[i].z)<1e-9);
  if(t<a.landings[0].t)assert.equal(z,0)
 })
});
test('clearance uses both radii and height',()=>{
 const a=run(45,0,0,1),p=a.samples.find(p=>p.h>2*R);
 assert(p&&!touchesBall(p,p));assert(touchesBall({...p,h:R},p))
});
test('repeatable finite flight across angles and powers',()=>{
 for(const angle of [0,5,15,35,55,75,85])for(const power of [0,.05,.4,.7,1])
 for(const side of [-1,-.5,0,.5,1]){
  const a=run(angle,side,0,power);
  assert.deepEqual(a,run(angle,side,0,power));
  assert(a.samples.every(p=>Number.isFinite(p.x+p.h+p.z)&&p.h>=0))
 }
});
