import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../games/billiards/three.module.min.js';
import {cushionLoad,railShape,railSegments,cushionMesh} from '../games/billiards/cushion.mjs';
import {paintImpulse,impulsePlan,readImpulse} from '../games/billiards/impulse.mjs';
import {timeline} from '../games/billiards/flair.mjs';
import {shoot} from '../games/billiards/physics.mjs';
import {missionRack} from '../games/billiards/mission.mjs';

function trace(p,contact=[0,0,0],a=Math.PI/2){
 const base=missionRack(0);
 const shot={...shoot(base,a,p,...contact),power:p,base,contact,direction:a};
 const plan=timeline(shot).impulse;
 const read=t=>{
  const index=Math.min(shot.frames.length-1,Math.floor(t)),f=shot.frames[index];
  const output={balls:[{n:0,x:f[0],z:f[1],out:f[2]}]};
  readImpulse(output,shot,plan,t);
  const lines=[];
  paintImpulse(output.streak,output.turnback,(...args)=>lines.push(args));
  return {output,lines}
 };
 return {shot,plan,read}
}
test('speed marks taper on the actual path and exact MAX has a separate electric core',()=>{
 for(const p of [.05,.32,.7,.99,1]){
  const {shot,plan,read}=trace(p);
  const initial=structuredClone(shot.frames);
  const sample=read(3.7);
  assert.equal(plan.max,p===1);
  assert.equal(sample.lines.length>0,p>=.7);
  assert.equal(sample.lines.some(a=>a[6]===0xbdfaff),p===1);
  assert(sample.lines.every(a=>a.every(Number.isFinite)&&a.at(-1)>=0&&a.at(-1)<=1));
  assert.deepEqual(read(shot.frames.length+10).lines,[]);
  assert.deepEqual(read(3.7),sample);
  assert.deepEqual(shot.frames,initial)
 }
});
test('draw must reverse in the recorded shot, follow and miscue never borrow the accent',()=>{
 const pull=trace(.25,[0,-1,0]),push=trace(.25,[0,1,0]);
 assert(pull.plan.turn&&pull.plan.turn>34&&pull.plan.turn<38);
 assert(!pull.read(pull.plan.turn-.12).output.turnback);
 assert(pull.read(pull.plan.turn+.25).output.turnback);
 assert(!pull.read(pull.plan.turn+12).output.turnback);
 assert.equal(push.plan.turn,undefined);
 const skip=trace(.8,[0,-1,1]);assert(skip.plan.slip);
 assert(!skip.read(2).output.streak);
 const soft=trace(.05,[0,-1,0]);assert.equal(soft.plan.turn,undefined)
});
test('opposite sides reverse the raised spiral while a spent ball produces no new marks',()=>{
 const a=trace(.45,[.8,0,45]),b=trace(.45,[-.8,0,45]);
 assert(a.plan.curve&&b.plan.curve);
 assert.equal(a.read(4).output.streak.sign,1);
 assert.equal(b.read(4).output.streak.sign,-1);
 assert(a.read(4).lines.length<=36);
 assert(!a.read(a.shot.frames.length).lines.length)
});
test('the first hard contact can kick once, including a second-player carom tape',()=>{
 const plan=impulsePlan({events:[],base:{cue:1}},[{kind:'hit',t:24,energy:.9},{kind:'hit',t:25,energy:1}]);
 const shot={base:{cue:1},frames:Array.from({length:90},(_,i)=>[140,300,1,240,500+i,1]),world:true};
 for(const t of [12,24.5,26,31,80]){
  const state={balls:[{},{}]};readImpulse(state,shot,plan,t);
  assert.equal(!!state.kick,t>24&&t<30)
 }
});
test('rubber nose and jaws coincide with the solver, deflect by strength and return to rest on seek',()=>{
 for(const carom of [false,true])for(const compact of [false,true]){
  const geometry=railShape(T,carom,compact),layout=railSegments(carom);
  assert.equal(layout.length,carom?4:6);
  const position=geometry.getAttribute('position'),yielding=geometry.getAttribute('yieldDirection');
  assert.equal(position.count,yielding.count);
  assert(position.count<(compact?5000:10000));
  for(const attribute of ['position','normal','color','yieldDirection'])assert(geometry.getAttribute(attribute).array.every(Number.isFinite));
  const ends=layout.map(p=>({x:p.side?p.sign*25:p.end,z:p.side?p.end:p.sign*50}));
  for(const {x,z} of ends){
   let nearest=1e6;
   for(let i=0;i<position.count;i++)nearest=Math.min(nearest,Math.hypot(position.getX(i)-x,position.getZ(i)-z,position.getY(i)-1.12));
   assert(nearest<1e-5)
  }
  geometry.dispose()
 }
 const event={kind:'rail',energy:1,x:25,z:7,q:.13},nudge={...event,energy:.12};
 assert(cushionLoad(event)>cushionLoad(nudge)&&cushionLoad(nudge)>0);
 assert.equal(cushionLoad({...event,q:0}),0);assert.equal(cushionLoad({...event,q:.99}),0);
 const scene=new T.Scene(),touch=cushionMesh(T,scene,false,false),shader={uniforms:{},vertexShader:'#include <begin_vertex>'};
 scene.children[0].material.onBeforeCompile(shader);
 touch([event,nudge]);const data=shader.uniforms.compression.value;
 assert.equal(data.length,4);assert(data[0].w>data[1].w);
 touch([]);assert(data.every(x=>x.w===0));
 touch([event]);assert.equal(data[0].w,cushionLoad(event));
 assert.equal(cushionLoad({...event,kind:'hit'}),0)
});
