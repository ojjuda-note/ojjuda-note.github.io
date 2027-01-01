import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../games/billiards/three.module.min.js';
import {polish,flatMarkers} from '../games/billiards/lacquer.mjs';
import {tapeRoll,previewPaint} from '../games/billiards/tape-roll.mjs';
const radius=1.12;
const roll=(f,t,spin)=>tapeRoll(f,0,t,false,radius,spin);
const almost=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<2e-6);
test('cue paint follows signed English, draw, follow and the actual stop',()=>{
 const f=[[0,0,0],[0,-.3,0],[0,-.45,0],[0,-.3,0],[0,-.3,0]];
 const shot=JSON.stringify(f);
 const centre=roll(f,1);
 assert(centre[0]<0);
 assert(roll(f,1,{top:1})[0]<centre[0]);
 assert(roll(f,1,{top:-1})[0]>0);
 assert(roll(f,1,{side:1})[1]>0&&roll(f,1,{side:-1})[1]<0);
 assert(almost(roll(f,1,{top:-1,hit:0}),centre));
 for(const spin of [{top:-1,hit:2},{side:.89,top:.33,hit:2.4},{side:-.79}]){
  const first=roll(f,2.5,spin);
  assert(almost(roll(f,4,spin),roll(f,3,spin)));
  assert(almost(first,roll(f.map(v=>v.slice()),2.5,spin)));
  assert(Math.abs(Math.hypot(...first)-1)<2e-6)
 }
 assert.equal(JSON.stringify(f),shot);
 assert(almost(centre,roll(f,1)))
});
test('side and back spin stay aligned through world playback, seek, lift and pocket removal',()=>{
 const f=Array.from({length:170},(_,k)=>[Math.cos(k/12)*4,Math.sin(k/12)*6,0]);
 f[29].height=2.1;
 const g=f.map(([x,z])=>[10*(x+25),10*(z+50),1]);
 const spin={side:-.64,top:-.72,hit:21.6};
 for(const t of [161.8,1.22,12.7,37,36.55,94.3,0,115.87]){
  const a=roll(f,t,spin);
  assert(almost(a,tapeRoll(g,0,t,true,radius,spin)));
  assert(almost(a,roll(f.map(v=>v.slice()),t,spin)))
 }
 const end=roll(f,169,spin);
 f.push([999,999,1],[24,50,1]);
 assert(almost(end,roll(f,171,spin)))
});
test('the lacquer uses a shared venue and physical shaft, with individual neighbours and lifts',()=>{
 for(const carom of [false,true]){
  const l=polish(T,carom),stick=new T.Object3D(),d=new T.Vector3(.6,0,.8);
  const colors=[0xfffff0,0xffbc00,0x2222ff];
  const surfaces=[0,1,2].map(n=>{
   const material=new T.MeshStandardMaterial();
   l.coatBall(material,n);
   const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
   material.onBeforeCompile(shader);
   assert(shader.vertexShader.includes('surfacePoint='));
   assert(shader.fragmentShader.includes('texture2D(hallMap'));
   return shader.uniforms
  });
  assert.equal(surfaces[0].spotted.value,1);
  assert.equal(surfaces[1].spotted.value,Number(carom));
  assert.equal(surfaces[2].spotted.value,0);
  stick.position.set(-3,3,1);const sky={};
  const strip={overlay:{},band:{value:.36}};l.sync(sky,stick,d,.71,0,1,strip);
  for(const o of surfaces){
   assert.equal(o.hallMap.value,sky);
   assert.equal(o.horizonMap.value,strip.overlay);assert.equal(o.horizonBand.value,.36);
   assert.deepEqual(o.cueStart.value.toArray(),[-3,3,1,.71]);
   assert.deepEqual(o.cueAxis.value.toArray(),d.toArray())
  }
  stick.visible=false;l.sync(sky,stick,d,1,1,.8);
  assert.equal(surfaces[0].cueStart.value.w,0);
  const a={n:0,x:0,z:0,height:2.5},b={n:1,x:-3,z:0},c={n:2,x:4,z:0};
  const rack=Object.freeze([a,b,c].map(Object.freeze));
  l.nearby(surfaces[0],rack,0,1.1,colors);
  l.nearby(surfaces[2],rack,2,1.1,colors);
  assert.deepEqual(surfaces[0].neighbour.value.toArray(),[-3,1.1,0,1.1]);
  assert.deepEqual(surfaces[2].neighbour.value.toArray(),[0,3.6,0,1.1]);
  assert.equal(surfaces[0].ballLift.value,2.5);
  for(const skip of [{out:true},{drop:.1},{x:16},{height:14}]){
   l.nearby(surfaces[0],[a,{...b,...skip}],0,1.1,colors);
   assert.equal(surfaces[0].neighbour.value.w,0)
  }
 }
});
test('leaving a replay restores pose before placement or the next shot, once',()=>{
 const paint=previewPaint(),models=[0,4,9].map(n=>({n,m:new T.Object3D()}));
 const live=models.map(({n,m})=>{
  m.position.set(n+1,1.12,17);m.rotateX(.44+n);return m.clone()
 });
 for(let i=0;i<4;i++){
  paint(models,true);
  for(const {m} of models){m.rotateZ(.5);m.position.x+=2}
 }
 models[2].n=7;
 paint(models,false);
 for(let i=0;i<2;i++){
  assert.ok(models[i].m.quaternion.equals(live[i].quaternion));
  assert.ok(models[i].m.position.equals(live[i].position))
 }
 assert.notEqual(models[2].m.position.x,live[2].position.x);
 models[0].m.position.x=22;paint(models,false);
 assert.equal(models[0].m.position.x,22)
});
test('low-power white and yellow cue spots keep the live pose across replay and demo',()=>{
 const markers=flatMarkers(T),frames=[[0,0,0],[2,1,0],[3,0,0]],demo=frames.slice();
 function draw(n,f,t,preview){
  const dots=[],g={save(){},restore(){},rotate(){},beginPath(){},ellipse(...v){dots.push(v)},fill(){}};
  markers(g,n,f,f&&roll(f,t),radius,0,preview);
  return dots
 }
 for(const n of [0,1]){
  const live=draw(n,frames,2,false);
  const rewind=draw(n,frames,0,true);
  assert.notDeepEqual(rewind,live);
  assert.deepEqual(draw(n),live);
  draw(n,demo,1.5,true);
  assert.deepEqual(draw(n),live);
  assert.deepEqual(draw(n,demo.slice(),0,false),live)
 }
});
test('sub-frame impact releases draw at the hit, maintaining side spin through the turn',()=>{
 const frames=[[0,0,0],[0,-radius,0],[0,-2*radius,0]];
 const side=.65,top=-.85,hit=.25;
 for(const t of [.1,.25,.5,.999,1]){
  const before=new T.Quaternion().fromArray(roll(frames,Math.min(t,hit),{side,top}));
  const after=new T.Quaternion().fromArray(roll(frames,Math.max(0,t-hit),{side}));
  const q=after.multiply(before).toArray();
  assert.ok(almost(roll(frames,t,{side,top,hit}),q));
  const world=frames.map(([x,z])=>[250+x*10,500+z*10,1]);
  assert.ok(almost(tapeRoll(world,0,t,true,radius,{side,top,hit}),q))
 }
});
