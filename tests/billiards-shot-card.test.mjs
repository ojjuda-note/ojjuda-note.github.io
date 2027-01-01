import test from 'node:test';
import assert from 'node:assert/strict';
import {mapShot,caption,paintStroke} from '../games/billiards/shot-card.mjs';
import {shoot,rack} from '../games/billiards/physics.mjs';

test('saved pool thumbnail maps the same path and first touch as its shot tape',()=>{
 const base=rack(9),shot=shoot(base,.039,.95,0,0,0);
 const snap=JSON.stringify(shot),chart=mapShot({...shot,base});
 assert.equal(chart.first,1);assert.deepEqual(chart.path[0],{x:23,y:25,i:0});
 const last=shot.frames.at(-1);
 assert.equal(chart.path.at(-1).x,50-last[1]);assert.equal(chart.path.at(-1).y,25+last[0]);
 assert.ok(chart.contacts.length>=1&&chart.length>40);assert.equal(chart.stopped,false);
 const calls=[];
 const ctx=new Proxy({createRadialGradient(){return {addColorStop(){}}},createLinearGradient(){return {addColorStop(){}}}},
  {get:(target,name)=>target[name]??((...args)=>calls.push({name,args}))});
 paintStroke({getContext:()=>ctx},base,chart);
 assert.ok(calls.every(({args})=>args.every(Number.isFinite)));
 assert.equal(calls.filter(c=>c.name==='lineTo').length,chart.path.length);
 assert.equal(JSON.stringify(shot),snap);
 assert.equal(caption(base,chart).includes('1번 공'),true)
});
test('the second carom player uses the yellow ball, ordered rack indices and subframe impact',()=>{
 const base={carom:true,cue:1,balls:[{n:0},{n:1},{n:2},{n:3}]};
 const frames=Array.from({length:4},(_,i)=>new Float32Array([75,650,1,100+i*15,900-i*20,1,130,600,1,400,110,1]));
 const events=[{t:'hit',s:1,a:2,b:3},{t:'cush',s:3,b:2},{t:'hit',s:15,a:3,b:1},{t:'cush',s:22,b:1}];
 const chart=mapShot({base,world:true,frames,events});
 assert.equal(chart.first,3);assert.equal(chart.rails,1);
 assert.equal(chart.length,7.5);
 assert.deepEqual(chart.contacts,[{x:13,y:12.25,other:3}]);
 assert.match(caption(base,chart),/빨간 공 2/);
 assert.deepEqual(chart.path[0],{x:10,y:10,i:0})
});
test('a scratch ends the line without drawing a teleport to a respotted cue',()=>{
 const frames=[[2,30,0],[8,42,0],[23,49,1],[0,20,0]];
 const chart=mapShot({base:{balls:[{n:0}]},frames});
 assert.equal(chart.stopped,true);assert.equal(chart.path.length,2);assert.equal(chart.path.at(-1).x,8);
 assert.equal(chart.contacts.length,0);
 assert.equal(mapShot({base:{balls:[{n:0}]},frames:[[NaN,3,0]]}),undefined);
 assert.doesNotThrow(()=>paintStroke({},null,null))
})

test('a host rewind uses the shooting ball centre on either side of the pair',()=>{
 const base={carom:true,cue:1,balls:[{n:0},{n:1},{n:2}]},frames=Array.from({length:6},()=>[100,590,1,400,170,1,300,440,1]);
 for(const a of [1,2]){
  const centres=a===1?[310,385,332,385,.8]:[332,385,310,385,.8];
  const chart=mapShot({base,frames,world:true,events:[{s:39,t:'hit',a,b:3-a,centres}]});
  assert.deepEqual(chart.contacts,[{x:61.5,y:31,other:2}]);
  assert.match(caption(base,chart),/빨간 공\n/)
 }
})
