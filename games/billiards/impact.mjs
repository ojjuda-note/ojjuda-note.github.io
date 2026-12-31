import {clips} from './foley.mjs?v=1';

// A short cue, cloth or leather transient must be ready on the first tap,
// even in an iframe where decodeAudioData may only run after user activation.
const decode=Float32Array.from({length:256},(_,i)=>
 Math.sign(i-128)*(256**(Math.abs(i-128)/127)-1)/255);
export function impactPCM(kind,rate){
 const src=atob(clips[kind]),step=32000/rate;
 const data=new Float32Array(Math.ceil(src.length/step));
 for(let i=0;i<data.length;i++){
  const p=i*step,k=Math.floor(p),f=p-k;
  const a=decode[src.charCodeAt(k)],b=decode[src.charCodeAt(Math.min(src.length-1,k+1))];
  data[i]=a+(b-a)*f
 }
 return data
}
export function impactBank(ctx){
 const buffers=new Map();
 return kind=>{
  if(!buffers.has(kind)){
   const pcm=impactPCM(kind,ctx.sampleRate);
   const buffer=ctx.createBuffer(1,pcm.length,ctx.sampleRate);
   buffer.getChannelData(0).set(pcm);buffers.set(kind,buffer)
  }
  return buffers.get(kind)
 }
}
