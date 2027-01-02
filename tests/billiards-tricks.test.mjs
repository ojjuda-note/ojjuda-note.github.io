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
 for(const place of ['night','lake','grand','roof','rain','orbit','abyss','lodge','hotel','hanok']){
  bus.set(place);
  const taps=nodes.filter(n=>n.type==='delay').map(n=>n.delayTime.value);
  assert(taps[0]>0&&taps[1]>taps[0]&&taps[1]<.04);
  signatures.add(taps.join(','))
 }
 assert.equal(signatures.size,10);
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
 const begin=src.slice(src.indexOf('function beginReplay()'),src.indexOf('function startReel('));
 const retired=[];
 const show=Function('last','moment','Option','ready','frame','panel','now','clearReaction','clearLight',`
  ${begin}
  let clip=null,dirty=false,hudKey='';
  ${list}
  listMoments();moment.selectedIndex=1;moment.value=moment.options[1].value;moment.onchange();return clip`);
 const clip=show(last,moment,function(label,value){Object.assign(this,{label,value})},()=>true,()=>base,
  {close:()=>retired.push('menu')},()=>10000,()=>retired.push('reaction'),()=>retired.push('light'));
 assert.deepEqual(retired,['reaction','light','menu']);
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

import {jumpPass} from '../games/billiards/broadcast.mjs';
import {jumpLens} from '../games/billiards/scene.mjs';
import * as T from '../games/billiards/three.module.min.js';
import {tableStroke} from '../games/billiards/physics.mjs';
test('a side replay needs a real airborne crossing before landing, not a peak or a massé',()=>{
 const shots=examples.map(([a,p,y,x,h],i)=>{
  const base=missionRack(i),raw=shoot(base,a,p/100,x,y,h);
  return {base,...raw,scored:missionCleared(raw,i)}
 });
 const [shot,curve]=shots,copy=structuredClone(shot),view=jumpPass(shot);
 assert(shot.scored&&curve.scored);
 assert.equal(jumpPass(curve),undefined);
 assert.equal(view.other,2);assert.equal(view.ci,0);
 assert(view.t>7.5&&view.t<7.6&&view.height>2.8);
 const f=shot.frames;
 assert(Math.abs(f[7][0]+(f[8][0]-f[7][0])*(view.t-7)-view.x)<1e-6);
 assert.equal(view.begin,0);assert.equal(view.finish,17);
 for(const patch of [{scored:false},{demo:true},{lost:true},{foul:true},{base:{...shot.base,online:true}},
  {events:[{type:'hit',t:.1,n:4,from:0},...shot.events]}])assert(!jumpPass({...shot,...patch}));
 for(const change of ['side','height','out']){
  const bad=structuredClone(shot);
  for(const row of bad.frames){
   if(change==='side')row[7]+=1.2;
   if(change==='out')row[8]=1;
   if(change==='height')row.height=2.2
  }
  assert(!jumpPass(bad));
  if(change==='height'){
   delete bad.base.missionPocket;
   for(const row of bad.frames)row.height=2.23;
   assert(!jumpPass(bad))
  }
 }
 const lens=new T.PerspectiveCamera(39,1,.15,800);
 for(const aspect of [320/568,390/844,411/726,844/390,1024/768]){
  const cue={x:view.x,z:view.z,height:view.height};
  jumpLens(lens,aspect,view,cue);
  const project=y=>new T.Vector3(cue.x,y,cue.z).project(lens);
  const top=project(1.12+view.height),bottom=project(1.12);
  assert(Math.abs(top.x)<.001&&Math.abs(bottom.x)<.001);
  assert(top.y>bottom.y&&top.y<.6&&bottom.y>-.6);
  assert(project(view.height).y>project(2.24).y);
  assert(Math.abs(lens.position.x-cue.x)<1e-6);
  assert(lens.position.z>cue.z)
 }
 assert.deepEqual(shot,copy)
});

test('the embedded eight-ball jump uses original heights and a rack slot independent of painted number',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {init,sim,judge}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {init:nn,sim:ta,judge:ea}')();
 const st=init('pool8');
 Object.assign(st,{breakShot:false,inHand:false,shots:1,groups:{p1:'solid',p2:'stripe'}});
 for(const b of st.balls)b.on=[0,1,8,9].includes(b.id);
 for(const [n,x,y] of [[0,70,500],[9,210,500],[1,390,500],[8,100,800]])Object.assign(st.balls.find(b=>b.id===n),{x,y});
 const raw=sim(st,{dx:1,dy:0,v:1576,side:0,top:0},true,false,tableStroke(.8,0,0,45));
 const verdict=judge(st,raw);
 const view=jumpPass({world:true,base:{balls:st.balls},...raw,scored:verdict.keep});
 assert.equal(st.balls[view.other].id,9);
 assert.equal(view.x,-4);assert.equal(view.z,0);
 assert(view.t>8&&view.t<9&&view.height>2.8&&view.height<2.9);
 assert.deepEqual(judge(st,raw),verdict)
});

test('35-degree jump at 85 percent keeps the lesson clearance, including near-tangent scores',()=>{
 for(let i=-6;i<=6;i++){
  const base=missionRack(0),raw=shoot(base,Math.PI/2+i*.004,.85,0,0,35);
  const scored=missionCleared(raw,0);
  const view=jumpPass({base,...raw,scored});
  assert.equal(!!view,scored);
  if(!i)assert(view.height>2.2&&view.height<2.24)
 }
});
