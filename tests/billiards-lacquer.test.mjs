import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../games/billiards/three.module.min.js';
import {polish} from '../games/billiards/lacquer.mjs';
import {tapeRoll} from '../games/billiards/tape-roll.mjs';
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
  l.sync(sky,stick,d,.71,0,1);
  for(const o of surfaces){
   assert.equal(o.hallMap.value,sky);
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
