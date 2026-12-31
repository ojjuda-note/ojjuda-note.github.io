import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTour,rivals} from '../games/billiards/tour.mjs';
test('five wins award the championship and unlock three cosmetic cues across reloads',()=>{
 let data;
 const store={getItem:()=>data,setItem:(_,s)=>data=s};
 for(let i=0;i<5;i++){
  const t=makeTour(store);
  assert.equal(t.begin(),i);assert.equal(t.name,rivals[i]);
  t.finish(true,10+i);t.finish(false,1);
  assert.equal(t.record.cue,[1,1,2,2,3][i]);
 }
 const t=makeTour(store);assert.equal(t.begin(),0);
 assert.deepEqual(t.record,{stage:0,titles:1,streak:5,best:5,scores:[10,11,12,13,14],cue:3});
 t.finish(false,8);assert.equal(t.begin(),0);assert.equal(t.record.streak,0);
 t.finish(true,14);assert.equal(t.record.scores[0],10);assert.equal(t.record.best,5)
});
test('blocked or damaged storage allows local play and loss retries',()=>{
 for(const store of [undefined,{getItem:()=>'{'},{getItem:()=>'{"stage":-1,"cue":8}'}]){
  const t=makeTour(store);assert.equal(t.begin(),0);assert.equal(t.record.cue,0);
  t.finish(true,4);assert.equal(t.begin(),1);t.finish(false,7);assert.equal(t.begin(),1)
 }
});
