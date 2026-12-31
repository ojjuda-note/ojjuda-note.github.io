import {test} from 'node:test';
import assert from 'node:assert/strict';
import {impactBank,impactPCM} from '../games/billiards/impact.mjs';

for(const rate of [22050,44100,48000,96000])test('distinct bounded contact transients at '+rate,()=>{
 const signatures=new Set();
 for(const type of ['cue','hit','rail','pot']){
  const pcm=impactPCM(type,rate);
  assert.equal(pcm[0],0);assert(Math.abs(pcm.at(-1))<.001);
  assert(pcm.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
  const rms=a=>Math.sqrt(a.reduce((sum,v)=>sum+v*v,0)/a.length);
  assert(rms(pcm.subarray(0,rate*.008))>.08);
  assert(rms(pcm.subarray(-Math.round(rate*.005)))<.01);
  signatures.add(pcm.length);
  if(type==='pot')assert(rms(pcm.subarray(rate*.065,rate*.080))>rms(pcm.subarray(rate*.05,rate*.06)));
 }
 assert.equal(signatures.size,4)
});
test('cache one mono sample per material per audio context',()=>{
 let count=0;
 const bank=impactBank({sampleRate:48000,createBuffer(n,length,rate){
  assert.equal(n,1);assert.equal(rate,48000);count++;
  return {getChannelData:()=>new Float32Array(length)}
 }});
 for(let i=0;i<1000;i++)for(const type of ['cue','hit','rail','pot'])assert.equal(bank(type),bank(type));
 assert.equal(count,4)
});
