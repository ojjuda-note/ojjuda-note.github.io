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

import {envelope} from '../games/billiards/cue-fx.mjs';
import {closePass,passTime} from '../games/billiards/flair.mjs';
import {nearestPass} from '../games/billiards/broadcast.mjs';
test('cue buildup increases continuously with power and lightning needs full charge',()=>{
 let last=envelope(0);
 for(let i=1;i<=100;i++){
  const next=envelope(i/100);
  for(const k of ['count','speed','radius','glow','dust'])assert(next[k]>=last[k]);
  assert.equal(next.max,i===100);last=next
 }
 assert.equal(envelope(.999).max,false)
});
test('close pass detects subframe clearance, ignores contacts, jumping and distant shots',()=>{
 const base={balls:[{n:0},{n:1}]};
 const frames=Array.from({length:24},(_,i)=>[i-9.5,2.41,0,0,0,0]);
 const pass=nearestPass({base,frames});
 assert.equal(pass.t,9.5);assert(Math.abs(pass.gap-.17)<.0001);
 assert.equal(nearestPass({base,frames,events:[{type:'hit',from:0,n:1,t:9/60}]}),null);
 assert.equal(nearestPass({base,frames:frames.map(f=>Object.assign([...f],{height:3}))}),null);
 assert.equal(nearestPass({base,frames:frames.map(f=>[f[0],3,0,0,0,0])}),null);
 const host=frames.map(f=>[250+f[0]*10,524,1,250,500,1]);
 assert.equal(nearestPass({base,frames:host,world:true}).t,pass.t);
 for(let i=1;i<=200;i++)assert(passTime(i,pass)>passTime(i-1,pass));
 assert.equal(passTime(100,pass),76);
 assert.equal(passTime(10,pass)-passTime(9,pass),.25)
});

import {distanceMix} from '../games/billiards/impact.mjs';
test('sound becomes softer and darker with distance, bounded even outside the table',()=>{
 let previous=distanceMix(-100);
 for(let i=-50;i<=50;i++){
  const next=distanceMix(i);
  assert(next.level<=previous.level&&next.cutoff<=previous.cutoff);
  assert(next.level>=.64&&next.level<=1&&next.cutoff>=.73&&next.cutoff<=1);
  previous=next
 }
 assert(distanceMix(50).level<distanceMix(0).level);
 assert.deepEqual(distanceMix(NaN),distanceMix(0));
 assert.deepEqual(distanceMix(-200),distanceMix(-50))
});

import {readFileSync} from 'node:fs';
test('near-pass scene displays seconds and returns to its interpolated frame',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const list=src.slice(src.indexOf('function listMoments()'),src.indexOf('function showAchievements()'));
 const base={carom:true,cue:0,balls:[{n:0},{n:1},{n:2}]};
 const frames=Array.from({length:40},(_,i)=>[250+10*(i-18.1),524,1,40,90,1,250,500,1]);
 const last={world:true,frames,events:[],base};last.pass=closePass(last);
 const moment={options:[],replaceChildren(){},add(option){this.options.push(option)}};
 const show=Function('last','moment','Option','ready','frame','panel','now',`
  let clip=null,dirty=false,hudKey='';
  ${list}
  listMoments();moment.selectedIndex=1;moment.value=moment.options[1].value;moment.onchange();return clip`);
 const clip=show(last,moment,function(label,value){Object.assign(this,{label,value})},()=>true,()=>base,{close(){}},()=>10000);
 assert(clip.focus.label.startsWith('0.30초'));
 assert(Math.abs((clip.paused-clip.start)*.03-last.pass.t)<1e-8)
});

test('muting retires every old reflection node before sound is restored',()=>{
 const nodes=[];
 function node(type){
  const n={type,pan:{},delayTime:{},gain:{},frequency:{},Q:{},links:new Set(),
   connect(target){this.links.add(target);return target},
   disconnect(){this.links.clear()}};
  nodes.push(n);return n
 }
 const ctx={createDelay:()=>node('delay'),createStereoPanner:()=>node('pan'),createGain:()=>node('gain'),createBiquadFilter:()=>node('filter')};
 const output=node('out'),old=roomBus(ctx,output);
 old.set('grand');
 assert.equal(nodes.filter(n=>n.links.has(output)).length,2);
 old.dispose();old.dispose();
 assert(nodes.every(n=>!n.links.size));
 const fresh=roomBus(ctx,output);fresh.set('night');
 assert.equal(nodes.filter(n=>n.links.has(output)).length,2);
 assert.notEqual(fresh.send,old.send);
});

import {matchPools} from '../games/billiards/cue-light.mjs';
import {holes,guideSegments} from '../games/billiards/physics.mjs';
test('only a clear straight contact lights an aligned mouth, including both side pockets and all corners',()=>{
 for(const [x,z] of holes){
  const a=Math.atan2(x,-z),cue={n:0,x:-6*Math.sin(a),z:6*Math.cos(a)},ball={n:9,x:0,z:0};
  const s={matchLight:true,rule:9,balls:[cue,ball]};
  const guide=guideSegments(s,a,[0,0],.8);
  assert.deepEqual(matchPools(s,guide,holes),[0,0,x,z]);
  for(const patch of [{matchLight:false},{online:true},{block:{}}])assert(!matchPools({...s,...patch},guide,holes));
  for(const g of [{...guide,short:true},{...guide,object:null},guideSegments(s,a+.13,[0,0],.8)])
   assert.deepEqual(matchPools(s,g,holes),[0,0,0,0]);
  s.balls.push({n:10,x:x*.7,z:z*.7});assert.deepEqual(matchPools(s,guide,holes),[0,0,0,0]);
  s.balls.at(-1).out=true;assert.deepEqual(matchPools(s,guide,holes),[0,0,x,z])
 }
});
test('four-ball isolates both reds, three-cushion excludes the current white or yellow cue',()=>{
 const balls=[0,1,2,3].map(n=>({n,x:n,z:-n}));
 for(const cue of [0,1]){
  const s={cue,carom:true,matchLight:true,balls};
  assert.deepEqual(matchPools(s,null,holes),[2,-2,3,-3]);
  assert.deepEqual(matchPools({...s,balls:balls.slice(0,3)},null,holes),[1-cue,-(1-cue),2,-2])
 }
});
