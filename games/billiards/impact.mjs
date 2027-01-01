import {clips} from './foley.mjs?v=2';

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

// Map contact velocity to timbre as well as level. Keep pocket weight at low speeds.
export function contactMix(type,speed,index,cluster=0){
 const energy=Math.min(1,Math.max(0,speed/155)),strength=Math.sqrt(energy);
 // A cloth landing is a short, damped thud. Reuse the wood transient
 // with a lower band and cut its tail so successive bounces stay distinct.
 if(type==='land')return {
  key:index%2?'rail2':'rail',cutoff:540+1100*strength,rate:.78+.13*strength,
  level:.23*energy**.68,delay:0,decay:.036+.022*strength
 };
 const hit=type==='hit',rail=type==='rail',pot=type==='pot';
 const choice=hit?(energy<.23?['hit4','hit']:['hit2','hit3']):[type,type+'2'];
 const gain=pot?.24+.13*strength:(rail?.102:hit?.57:.62)*energy**(rail?.64:.48);
 return {
  key:choice[index%2],
  cutoff:rail?1250+1650*strength:pot?5200+3200*strength:
   hit?(3400+8700*strength)/(1+.095*cluster):2700+6200*strength,
  rate:(hit?1.015:rail?1.06:.97)+.038*strength+[0,.015,-.018,.006,-.007][index%5],
  level:gain/Math.sqrt(1+1.15*cluster),
  delay:hit?[0,.0015,.003,.0045,.006,.008,.010,.012][Math.min(cluster,7)]:0
 }
}

// Two short, filtered reflections per table. No feedback loop or extra samples.
export function roomBus(ctx,output){
 if(!ctx.createDelay||!ctx.createStereoPanner)return null;
 const send=ctx.createGain(),damp=ctx.createBiquadFilter();
 damp.type='lowpass';damp.Q.value=-3;
 send.connect(damp);
 const taps=[-.58,.52].map(side=>{
  const delay=ctx.createDelay(.08),pan=ctx.createStereoPanner(),gain=ctx.createGain();
  pan.pan.value=side;
  damp.connect(delay).connect(pan).connect(gain).connect(output);
  return {delay,pan,gain}
 });
 let active='',disposed=false;
 return {send,set(place){
  if(disposed||active===place)return;
  active=place;
  const [left,right,level,hz]=place==='grand'?[.023,.038,.104,3150]:
   place==='lake'?[.011,.027,.026,2450]:[.009,.016,.069,3600];
  damp.frequency.value=hz;
  taps.forEach(({delay,gain},i)=>{
   delay.delayTime.value=i?right:left;
   gain.gain.value=i?level*.68:level
  })
 },dispose(){
  if(disposed)return;
  disposed=true;
  // Retire delay nodes, including reflections queued before mute.
  for(const node of [send,damp,...taps.flatMap(t=>[t.delay,t.pan,t.gain])])node.disconnect();
 }}
}

// Keep a cue slot and three pocket slots free even at the break.
export function contactVoices(){
 const live=new Set();
 return {
  admits(type){
   return live.size<(type==='pot'?12:type==='cue'?9:8)
  },
  track(src,release){
   live.add(src);
   src.onended=()=>{if(live.delete(src))release()}
  },
  stop(){
   for(const src of [...live]){
    const done=src.onended;
    try{src.stop()}catch{}
    done();
   }
  }
 }
}

// Distance relative to the centre of the cloth, in table units. Preserve
// a clear attack on small speakers and avoid boosting near-field peaks.
export function distanceMix(depth){
 const far=Number.isFinite(depth)?Math.min(1,Math.max(0,(depth+50)/100)):.5;
 return {level:1-.36*far,cutoff:1-.27*far}
}
