import {test} from 'node:test';
import assert from 'node:assert/strict';
import {motionBudget} from '../games/billiards/render-budget.mjs';
test('motion budget backs off on persistent stalls and restores detail for aim',()=>{
 const update=motionBudget();let t=0;
 const frames=(n,dt)=>{let s;while(n--)s=update(t+=dt,true);return s};
 assert.equal(frames(120,16.67),1);
 assert.equal(frames(11,33),1);
 assert.equal(frames(1,33),.85);
 assert.equal(frames(120,33),.7);
 assert.equal(frames(90,16),.85);
 assert.equal(update(t,false),1);
 assert.equal(frames(12,45),1);
 assert.equal(frames(1,2000),1);
 assert.equal(frames(11,30),1);
 assert.equal(frames(1,17),1);
});
