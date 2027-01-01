import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTour,rivals,makeMatchup} from '../games/billiards/tour.mjs';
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

const finish=(winner,rule=9)=>({base:{rule,shots:14,winner:null},next:{rule,shots:15,winner}});
function memory(){
 const rows=new Map();
 return {rows,getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)}
}
test('adaptive results apply once to the next rack, separately for 8 and 9 ball',()=>{
 const storage=memory(),ladder=makeMatchup(storage),rack=ladder.begin(9);
 assert.equal(rack.level,2);assert.equal(rack.name,rivals[2]);assert.equal(storage.rows.size,0);
 rack.finish(finish(0));rack.finish(finish(0));assert.equal(ladder.preview(9).form,1);
 assert.equal(ladder.preview(9).level,2);
 const newSession=makeMatchup(storage),match=newSession.begin(9);
 match.finish(finish(0));
 assert.equal(match.level,2);assert.equal(match.name,rivals[2]);
 assert.equal(newSession.preview(9).level,3);assert.equal(newSession.preview(9).form,0);
 assert.equal(ladder.begin(9).name,rivals[3]);assert.equal(ladder.begin(8).level,2);
 for(const w of [0,1,1,1])ladder.begin(8).finish(finish(w,8));
 assert.equal(ladder.preview(9).level,3);assert.equal(ladder.preview(8).level,1);
 assert.equal(storage.rows.size,2)
});
test('only the live result of an opted-in game affects the rival',()=>{
 const storage=memory(),ladder=makeMatchup(storage);
 const game=ladder.begin(9),q=finish(0);
 for(const invalid of [null,{},finish(null),finish('p1'),finish(0,8),{...q,demo:true},{...q,replay:true},
  {...q,base:{...q.base,online:true}},{...q,next:{...q.next,online:true}},
  {...q,base:{...q.base,winner:1}},{...q,next:{...q.next,shots:14}}])game.finish(invalid);
 assert.equal(storage.rows.size,0);
 assert.equal(ladder.begin(4),undefined);assert.equal(ladder.preview('9'),undefined);
 game.finish(q);assert.equal(ladder.preview(9).form,1);
 const other=ladder.begin(9);
 ladder.begin(9).finish(q);assert.equal(ladder.preview(9).level,3);
 other.finish(finish(1));assert.equal(ladder.preview(9).form,0)
});
test('blocked storage keeps local progress, clamps both ends and ignores damaged results',()=>{
 for(const store of [null,{getItem:()=>'{',setItem(){throw Error('blocked')}},{getItem:()=>'[-1, 10]'}]){
  const ladder=makeMatchup(store);
  assert.equal(ladder.preview(9).level,2);
  for(let i=0;i<12;i++)ladder.begin(9).finish(finish(1));
  assert.equal(ladder.preview(9).level,0);assert.equal(ladder.preview(9).saved,false);
  for(let i=0;i<14;i++)ladder.begin(9).finish(finish(0));
  assert.equal(ladder.preview(9).level,4);assert.equal(ladder.preview(8).level,2);
 }
})
