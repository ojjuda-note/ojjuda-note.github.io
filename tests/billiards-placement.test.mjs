import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plan,legal,rack,ray,shoot} from '../games/billiards/physics.mjs';
for(const rule of [8,9])test('AI uses legal ball in hand only after a foul '+rule,()=>{
 const s=rack(rule);
 assert(!plan(s,4).place);
 Object.assign(s,{shots:2,team:[1,2],balls:[{n:0,x:0,z:27},{n:1,x:15,z:0},{n:9,x:7.5,z:13.5}]});
 const before=structuredClone(s),move=plan(s,4);
 assert.deepEqual(s,before);
 assert(legal(s,move.place.x,move.place.z));
 s.hand=false;
 assert(!plan(s,4).place);
 Object.assign(s.balls[0],move.place);
 assert.equal(ray(s,move.angle).hit.n,1);
 assert(shoot(s,move.angle,move.power).events.some(e=>e.type==='pot'&&e.n===1));
});
test('AI can reach a distant target with both direct pocket lanes blocked',()=>{
 const s={...rack(9),shots:2,hand:false,balls:[{n:0,x:0,z:45},{n:1,x:0,z:-44},{n:3,x:9,z:-46},{n:4,x:-9,z:-46}]};
 const move=plan(s,4);
 assert.equal(shoot(s,move.angle,move.power).events[0].n,1);
});
for(const x of [-11,0,11])test('blocked legal target is reached via a cushion at x='+x,()=>{
 const s={...rack(9),shots:2,hand:false,balls:[{n:0,x,z:30},{n:1,x,z:-12},{n:2,x,z:9}]};
 const direct=plan(s,0);assert.equal(ray(s,direct.angle).hit.n,2);
 const move=plan(s,4);assert(move.kick);
 const q=shoot(s,move.angle,move.power);
 assert.equal(q.events[0].type,'rail');
 assert.equal(q.events.find(e=>e.type==='hit')?.n,1);
});
for(const sign of [-1,1])test('pro finds a two-cushion escape near a side pocket '+sign,()=>{
 const s={...rack(9),shots:2,hand:false,balls:[{n:0,x:19*sign,z:12},{n:1,x:20*sign,z:-10},{n:2,x:19.5*sign,z:1}]};
 const move=plan(s,4),result=shoot(s,move.angle,move.power);
 assert.equal(move.rails,2);
 assert.deepEqual(result.events.slice(0,3).map(e=>e.type),['rail','rail','hit']);
 assert.equal(result.events[2].n,1);
 assert(!result.next.hand);
});
test('pro avoids the correct-first-hit but no subsequent rail foul',()=>{
 const s={...rack(9),shots:2,hand:false,balls:[{n:0,x:15,z:13},{n:1,x:-2,z:-39},{n:2,x:6.5,z:-13}]};
 const move=plan(s,4);
 assert(!shoot(s,move.angle,move.power).next.hand)
});
