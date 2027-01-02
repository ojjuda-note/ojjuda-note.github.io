import {rollPath} from './tape-roll.mjs?v=15';
import {clips as tableClips} from './foley.mjs?v=3';
import {cueClips} from './cue-clips.mjs?v=1';
import {ballClips} from './ball-clips.mjs?v=1';
import {railClips} from './rail-clips.mjs?v=1';
import {rollClips} from './roll-clips.mjs?v=1';
const clips={...tableClips,...cueClips,...ballClips,...railClips,...rollClips};
const rateFor=key=>Object.hasOwn(rollClips,key)?8000:32000;

// A short cue, cloth or leather transient must be ready on the first tap,
// even in an iframe where decodeAudioData may only run after user activation.
const decode=Float32Array.from({length:256},(_,i)=>
 Math.sign(i-128)*(256**(Math.abs(i-128)/127)-1)/255);
// Calibrated on the rendered attack, including the distance and room paths.
// Keep the transition from a medium stroke to a break audible on small speakers.
const attackTrim={
 hit19:1.08,hit20:1.08,hit24:1.055,
 cue3:.89,cue5:.912,cue9:.942,
 cue4:.86,cue8:.811,cue10:.851,cue11:.817,cue12:.844,
 cue6:1.038,cue7:1.035,cue13:1.02,cue14:1.079
};
export function impactPCM(kind,rate){
 const src=atob(clips[kind]),step=rateFor(kind)/rate;
 const data=new Float32Array(Math.ceil(src.length/step));
 for(let i=0;i<data.length;i++){
  const p=i*step,k=Math.floor(p),f=p-k;
  const a=decode[src.charCodeAt(k)],b=decode[src.charCodeAt(Math.min(src.length-1,k+1))];
  data[i]=a+(b-a)*f
 }
 const trim=attackTrim[kind]??1;
 if(kind==='cue15'){
  // Tame the unusually sharp leading peak while retaining the body of this strike.
  for(let i=0;i<data.length;i++)data[i]=Math.tanh(data[i]*1.49)
 }else if(trim!==1)for(let i=0;i<data.length;i++)data[i]*=trim;
 return data
}
// A single brass clapper strike. Inharmonic modes, each with independent
// damping, plus the small click of metal on the rim. No sustained loop.
export function windBellPCM(rate,edge=false){
 const buf=new Float32Array(Math.round(rate*1.54));
 const modes=edge?[[1165,.3,3.1],[1649,.17,4.1],[3120,.16,6.2],[4294,.17,9.2],[6044,.08,13]]:
  [[1165,.33,3.8],[1568,.22,4.2],[3164,.11,7.4],[4625,.13,8.1],[5843,.07,16]];
 let seed=23;
 for(let i=0;i<buf.length;i++){
  const t=i/rate;
  seed=seed*16807%2147483647;
  let y=(seed/2147483647-.5)*.19*Math.exp(-245*t);
  for(const [f,level,k] of modes)if(f<rate*.48)y+=Math.sin(Math.PI*2*f*t)*level*Math.exp(-k*t);
  buf[i]=y*Math.min(t*850,(buf.length-1-i)*42/rate,1)
 }
 return buf
}
export function impactBank(ctx){
 const buffers=new Map();
 return kind=>{
  if(!buffers.has(kind)){
   // Keep the band-limited felt loops compact in memory. Web Audio handles
   // rate conversion during playback, including fractional pitch changes.
   const bell=kind==='bell'||kind==='chime';
   const rate=bell?16000:Object.hasOwn(rollClips,kind)?8000:ctx.sampleRate;
   const pcm=kind==='tick'?detent(rate):bell?windBellPCM(rate,kind==='chime'):kind==='windBell'?bellPCM(rate):kind==='heartbeat'?heartbeatPCM(rate):Object.hasOwn(clips,kind)?impactPCM(kind,rate):frictionPCM(kind,rate);
   const buffer=ctx.createBuffer(1,pcm.length,rate);
   buffer.getChannelData(0).set(pcm);buffers.set(kind,buffer)
  }
  return buffers.get(kind)
 }
}

// Five different attacks per force range. Independent of frame rate, with
// disjoint sets so a change of power cannot repeat the preceding sound.
const touch=['cue8','cue4','cue12','cue11','cue10'];
const driveCues=['cue','cue9','cue5','cue2','cue3'];
const breakShot=['cue15','cue6','cue7','cue13','cue14'];
const tipRates=[0,.012,-.014,.005,-.007],tipBrightness=[1,.97,1.025,.99,1.015];
function cueMix(p,index){
 const n=index%5,key=(p<.32?touch:p<.74?driveCues:breakShot)[n];
 const drive=Math.min(1,p*2),hard=Math.max(0,p*2-1);
 return {
  key,
  cutoff:(1850+3600*drive+5800*hard)*tipBrightness[n],
  rate:.963+.032*drive+.041*hard+tipRates[n],
  level:.62*p**.5,
  decay:(.050+.059*drive+.050*hard)*tipBrightness[n],
  delay:0
 }
}
// Use discrete ball contacts so hits in the same rack have different attacks.
const thin=['hit5','hit9','hit8','hit4','hit7','hit11','hit6','hit10','hit13','hit','hit12','hit14'];
const solid=['hit17','hit20','hit2','hit15','hit23','hit18','hit24','hit3','hit21','hit16','hit22','hit19'];
const softRail=['rail3','rail7','rail2','rail9','rail5','rail6'];
const firmRail=['rail11','rail4','rail8','rail','rail12','rail10'];
// Read only the initial rise. The first World sample is much earlier than
// the standalone one. Later bounces must not make a flat strike sound airborne.
export function jumpStrength(frames,speed){
 let peak=0;
 for(let i=1;i<(frames?.length??0);i++){
  const h=frames[i].height;
  if(!(h>peak))break;
  peak=h
 }
 // Ignore a skim at cloth level. Reach full emphasis at one ball diameter.
 return speed*Math.max(0,Math.min(1,(peak-.12)/(2.24-.12)))
}
// Map contact velocity to timbre as well as level. Keep pocket weight at low speeds.
export function contactMix(type,speed,index,cluster=0,studio=false){
 const energy=Math.min(1,Math.max(0,speed/155)),strength=Math.sqrt(energy);
 if(type==='cue'){
  const mix=cueMix(energy,index);
  // The 15 studio strikes have quieter attacks than the fallback bank.
  // Keep tip noise, room sends and collision levels independently scaled.
  if(studio)mix.level*=1.35;
  return mix
 }
 // If the landing reel fails, the short filtered wood transient remains available.
 if(type==='land')return {
  key:index%2?'rail2':'rail',cutoff:540+1100*strength,rate:.78+.13*strength,
  level:.23*energy**.68,delay:0,decay:.036+.022*strength
 };
 if(type==='jump')return {
  key:index%2?'chalk3':'chalk0',cutoff:1700+1800*strength,rate:1,
  level:.135*strength,delay:.004
 };
 if(type==='reject')return {
  key:index%2?'rail5':'rail7',cutoff:1650+2350*strength,rate:.97+.06*strength,
  level:.08+.16*strength,delay:0
 };
 const hit=type==='hit',rail=type==='rail',pot=type==='pot';
 const choice=hit?(energy<.23?thin:solid):
  rail?(energy<.5?softRail:firmRail):[type,type+'2'];
 const key=choice[index%choice.length];
 const gain=pot?(studio?.19:.24)+.13*strength:(rail?.17:.57)*energy**(rail?.64:.48);
 return {
  key,
  cutoff:rail?1250+1650*strength:pot?5200+3200*strength:
   (3400+8700*strength)/(1+.095*cluster),
  rate:(hit?1.015:rail?1.06:.97)+.038*strength+[0,.015,-.018,.006,-.007][index%5],
  level:gain/Math.sqrt(1+1.15*cluster),
  delay:hit?[0,.0015,.003,.0045,.006,.008,.010,.012][Math.min(cluster,7)]:0
 }
}

export const roomResponse={
 night:[.009,.016,.069,3600],lake:[.011,.027,.026,2450],grand:[.023,.038,.104,3150],
 roof:[.017,.034,.019,3250],rain:[.008,.019,.06,2700],orbit:[.007,.022,.08,4100],
 abyss:[.018,.036,.052,1550],lodge:[.009,.023,.045,2300],hotel:[.021,.032,.092,3200],
 hanok:[.012,.025,.04,2900]
};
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
  const [left,right,level,hz]=Object.hasOwn(roomResponse,place)?roomResponse[place]:roomResponse.night;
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
 const live=new Map();
 return {
  admits(type,reserved=0){
   const limit=type==='pot'?12:type==='cue'?9:8;
   if(live.size+reserved<limit)return true;
   // A busy main thread can dispatch ended after the next contact.
   // Retire only completed, fixed-rate one-shots on their own audio clock.
   for(const [src,voice] of live){
    if(voice.end!=null&&src.context.currentTime>=voice.end)voice.done()
   }
   return live.size+reserved<limit
  },
  track(src,release,when){
   const done=()=>{if(live.delete(src))release()};
   const ctx=src.context,rate=src.playbackRate?.value,duration=src.buffer?.duration;
   let end=null;
   if(ctx&&Number.isFinite(when)&&!src.loop&&rate>0&&duration>0&&ctx.sampleRate>0){
    // Include a late start and leave two render quanta for the final samples.
    end=Math.max(when,ctx.currentTime)+duration/rate+256/ctx.sampleRate
   }
   live.set(src,{end,done});
   src.onended=done
  },
  stop(){
   for(const [src,{done}] of [...live]){
    try{src.stop()}catch{}
    done()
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

// Small dry friction layers. Keep the original cue transient intact. These
// are procedural effects, separate from the recorded contact samples.
export function frictionPCM(kind,rate){
 const [,name,variant]=/^(pull|chalk|slip)([0-4])$/.exec(kind);
 const pull=name==='pull',slip=name==='slip';
 const length=pull?.61:slip?.087:.037;
 const pcm=new Float32Array(Math.ceil(rate*length));
 let seed=9371+Number(variant)*751,low=0,mid=0;
 const alpha=hz=>1-Math.exp(-2*Math.PI*hz/rate);
 const a=alpha(pull?190:slip?1350:2300),b=alpha(pull?1560:slip?7800:6600);
 for(let i=0;i<pcm.length;i++){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  const n=seed/2147483648-1,t=i/rate,u=i/(pcm.length-1);
  low+=a*(n-low);mid+=b*(n-mid);
  const bed=pull?.78+.14*Math.sin(12*Math.PI*u)+.08*Math.sin(32*Math.PI*u):
   Math.exp(-4*u)*(slip?.64+.36*Math.cos(82*u+54*u*u):1);
  const fade=Math.min(1,t*1400,(1-u)*(pull?160:12));
  pcm[i]=(mid-low)*fade*bed*.72
 }
 return pcm
}
export function tipMix([side=0,top=0,lift=0],power,index){
 const slip=lift>0&&lift<8&&top<-.90001;
 const edge=Math.min(1,Math.hypot(side,top));
 return {key:(slip?'slip':'chalk')+index%5,level:(slip?.32:.045+.095*edge)*Math.sqrt(power),
  rate:1+.09*edge-.14*lift/75,delay:slip?.001:.009}
}

// One source per pull, with a bounded lifetime even if the pointer is lost.
// A held drag and exact MAX get a short watchdog renewal from the render
// loop. Preview other settings once. A lost pointer cannot leave an oscillator.
export function pullVoice(){
 let current;
 const fading=new Set();
 function stop(immediate=false,hold=0){
  if(immediate){for(const tail of fading)tail.disconnect();fading.clear()}
  if(!current)return;
  const {ctx,gain,src}=current,t=ctx.currentTime;
  current=null;
  // A final pointer sample and finish can share one audio quantum.
  // Keep its attack and level automation through the held part.
  gain.gain.cancelScheduledValues(t+hold);
  if(immediate)gain.disconnect();else{fading.add(gain);gain.gain.setTargetAtTime(0,t+hold,.004)}
  try{src.stop(t+hold+.025)}catch{}
 }
 return {stop,finish:()=>stop(false,.077),update(ctx,output,bank,p,brief=false,range=0){
  if(!(p>0)||!output||ctx?.state!=='running')return stop(current?.range===7);
  const t=ctx.currentTime;
  // A fresh pull has a soft onset. At a band change the previous
  // sample fades with a 4 ms time constant, or cuts immediately at MAX
  // release. Bring in its replacement before the two layers leave a gap.
  const changing=current&&range!==current.range;
  const fromMax=changing&&current.range===7;
  if(changing)stop(fromMax);
  if(!current){
   const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
   src.buffer=bank('pull0',p);src.loop=true;
   filter.type='bandpass';filter.Q.value=.75;gain.gain.value=0;
   src.connect(filter).connect(gain).connect(output);
   src.onended=()=>{
    fading.delete(gain);if(current?.src===src)current=null;
    src.disconnect();filter.disconnect();gain.disconnect()
   };
   const attack=changing?(fromMax?.001:.002):.015;
   src.start(t);current={src,filter,gain,ctx,range,attack,start:t}
  }
  const {src,filter,gain}=current;
  brief=brief&&p<1;
  const level=(.007+.068*p*p+(p===1?.017:0))*(brief?.7:1);
  filter.frequency.setTargetAtTime(330+2020*p*p+(p===1?770:0),t,.025);
  src.playbackRate.setTargetAtTime(.75+.55*p,t,.02);
  gain.gain.cancelScheduledValues(t);
  // Fast pointer events can arrive before the new sample has faded in.
  // Preserve the short attack across those updates, then smooth as usual.
  gain.gain.setTargetAtTime(level,t,t-current.start<.012?current.attack:.015);
  gain.gain.setTargetAtTime(0,t+(brief?.095:.48),brief?.032:.19);
  src.stop(t+(brief?.32:2))
 }}
}

// Use the shot count, never the frame number. A ball that lands again
// during the same shot should retain its cloth sound.
const cloth=['roll','roll2','roll6','roll4','roll7','roll3','roll5','roll8'];
export function rollKey(stroke,slot){
 return cloth[(stroke+3*slot)%cloth.length]
}

// Separate the cue from the object balls so they can roll away from each
// other. Share one energy budget and use only two voices even at the break.
export function rollMix(a,b,world,cue,table,frameIndex,phase=0,balls,bank,firstHit){
 const groups=[null,null];
 if(!a||!b)return groups;
 // World records the starting pose, one 1/600 s step, then every ten
 // steps. The independent table starts with a full 1/60 s interval.
 const speedScale=world&&frameIndex!==0?6:60;
 const approach=!world&&firstHit&&firstHit.t>=frameIndex&&firstHit.t<frameIndex+1&&frameIndex+phase<firstHit.t;
 let total=0;
 for(let j=0;j<a.length;j+=3){
  const slot=j===cue*3?0:1;
  if(!slot&&(a.height||b.height))continue;
  const pass=world&&a.jawPass?.slot===j/3?a.jawPass:null;
  if(world?(!a[j+2]||!b[j+2]&&!pass?.right):(a[j+2]||b[j+2]))continue;
  if(pass?.right&&frameIndex+phase>=pass.right)continue;
  if(approach&&slot)continue;
  const start=!world&&slot&&firstHit?.paths?.[j/3]?.[0];
  if(start&&frameIndex+phase<start.t)continue;
  let v=approach?firstHit.speed:Math.hypot(a[j]-b[j],a[j+1]-b[j+1])*speedScale;
  // The local carom renderer samples the ten solver steps in a rail
  // interval. A chord across the whole frame can mute a fast reversal.
  if(world&&a.railPath){
   const path=a.railPath,stride=a.length/3*2;
   const step=Math.min(9,Math.max(0,Math.floor(phase*10)));
   const idx=step*stride+j/3*2;
   const dx=path[idx]-(step?path[idx-stride]:a[j]);
   const dz=path[idx+1]-(step?path[idx+1-stride]:a[j+1]);
   v=Math.hypot(dx,dz)*60
  }
  let bend=world&&(a.railBySlot?a.railBySlot[j/3]:a.railTurn);
  if(bend?.slot===j/3){
   if(bend.second?.second&&frameIndex+phase>=bend.second.t)bend=bend.second;
   const path=!bend.sharedTime&&a.railPath,n=path?10:1,step=Math.min(n-1,Math.floor(phase*n));
   const second=bend.second,time=frameIndex+phase;
   if(second&&time>=bend.t&&time<second.t&&(!path||bend.normalSpeed)){
    v=Math.hypot(second.x-bend.x,second.z-bend.z)*6/(second.t-bend.t)
   }else{
    const face=second&&(path&&!bend.normalSpeed?(second.t-frameIndex)*n<=step+1:time>=second.t)?second:bend;
    const at=(face.t-frameIndex)*n;
    if(at>step&&at<step+1){
     const k=phase*n<at?step:step+1,idx=(k-1)*a.length/3*2+j/3*2;
     const x=!k?a[j]:path?path[idx]:b[j],z=!k?a[j+1]:path?path[idx+1]:b[j+1];
     v=Math.hypot(face.x-x,face.z-z)*6*n/Math.abs(at-k)
    }
   }
  }
  if(!world&&!approach&&Number.isFinite(frameIndex)){
   const path=rollPath(a,b,j,frameIndex,firstHit,bank);
   if(path){
    let t=frameIndex,x=a[j],z=a[j+1];
    for(const p of path){
     if(p.t>frameIndex+phase){
      // The solver clamps an overshoot to the rubber. In the final
      // tick the travelled chord can be arbitrarily short even at speed.
      v=p.incoming??Math.hypot(p.x-x,p.z-z)*60/(p.t-t);
      // Rack separation corrections can be concentrated in a tiny
      // fraction of a frame. They must not amplify the recorded shot.
      if(firstHit?.paths&&firstHit.speed>0)v=Math.min(v,firstHit.speed);
      break
     }
     t=p.t;x=p.x;z=p.z
    }
   }
  }
  // The recorded chord can be almost stationary while a fast ball turns.
  // Use the two solver speeds over the same span as the drawn bank.
  if(bank?.slot===j/3){
   const at=frameIndex+phase;
   if(world&&bank.launch&&at<bank.t){
    // The first recorded frame can still show a stationary ball after
    // the hit. Follow the two measured speeds on the event clock.
    const start=bank.launch;
    if(at<start.t)continue;
    v=start.speed+(bank.incoming-start.speed)*(at-start.t)/(bank.t-start.t)
   }else if(at>=Math.ceil(bank.t)-1&&at<Math.floor(bank.t)+1+(world?1:0)){
    v=(at<bank.t?bank.incoming:bank.outgoing)??v
   }
  }
  if(pass&&frameIndex+phase>=pass.left){
   const t=frameIndex+phase;
   v=pass.speed??(t<pass.t?pass.incoming:pass.speedAt?pass.speedAt((t-pass.t)/(pass.right-pass.t)):pass.outgoing)
  }
  if(!Number.isFinite(v)||v<1.2)continue;
  // Project each ball before combining. Perspective and screen-edge
  // clamping can place the world-space average on the wrong side.
  let x=a[j]+(b[j]-a[j])*phase,z=a[j+1]+(b[j+1]-a[j+1])*phase;
  if(world){x=x/10-25;z=z/10-50}
  // The renderer already resolved bank centres and subframe contacts.
  const ball=balls?.[j/3];
  if(ball){x=ball.x;z=ball.z}
  const distance=distanceMix(table.audioDepth?.(x,z));
  const w=v*v,energy=w*distance.level**2;
  const group=groups[slot]??={pan:0,cutoff:0,energy:0,peak:0};
  // Weight stereo position and brightness by audible power. Keep
  // pre-distance power for the shared limiter so distant balls fade.
  group.energy+=energy;
  const share=energy/group.energy;
  group.pan+=(table.audioPan(x,z)-group.pan)*share;
  group.cutoff+=(distance.cutoff-group.cutoff)*share;
  group.peak=Math.max(group.peak,v);total+=w
 }
 return groups.map((g,index)=>{
  if(!g)return null;
  // Follow the camera into a close pass. Spend only unused headroom
  // on the cue so other balls keep their level and the pitch stays true.
  const close=index?0:table.audioClose||0;
  const limit=Math.max(125,Math.sqrt(total));
  let level=Math.sqrt(g.energy)/limit;
  if(close){
   const room=Math.sqrt(Math.max(0,1-(groups[1]?.energy||0)/(limit*limit)));
   level+=close*Math.min(level*.4,Math.max(0,room-level))
  }
  return {speed:g.peak,pan:g.pan*.78,cutoff:(640+3400*Math.min(1,g.peak/105))*g.cutoff*(1+.22*close),
   rate:.82+.26*Math.min(1,g.peak/134),offset:index*.417,
   level:.021*level}
 })
}

export function clothVoice(audio,output,buffer,mix){
 const src=audio.createBufferSource(),gain=audio.createGain();
 src.buffer=buffer;src.loop=true;gain.gain.value=0;
 const pan=audio.createStereoPanner?.(),cloth=audio.createBiquadFilter();
 cloth.type='lowpass';cloth.Q.value=-3;cloth.frequency.value=mix.cutoff;
 if(pan)pan.pan.value=mix.pan;
 src.playbackRate.value=mix.rate;
 src.connect(cloth).connect(gain);
 if(pan)gain.connect(pan).connect(output);else gain.connect(output);
 src.onended=()=>{src.disconnect();cloth.disconnect();gain.disconnect();pan?.disconnect()};
 src.start(audio.currentTime,mix.offset);
 return {
  update(m,t){
   // A fast bank can cross the centre in a few frames. Smooth the pan
   // within a frame while retaining the softer pitch and gain envelopes.
   pan?.pan.setTargetAtTime(m.pan,t,.004);
   cloth.frequency.setTargetAtTime(m.cutoff,t,.055);
   src.playbackRate.setTargetAtTime(m.rate,t,.06);
   gain.gain.setTargetAtTime(m.level,t,.048)
  },
  stop(immediate=false){
   const t=audio.currentTime;
   // A quick unmute must not restore a previous shot's fading cloth noise.
   if(immediate){gain.disconnect();src.stop(t);return}
   gain.gain.cancelScheduledValues(t);gain.gain.setTargetAtTime(0,t,.012);
   src.stop(t+.09)
  }
 }
}

// A single bronze impact, synthesized in place. Inharmonic modes have
// independent decay times. No recording or music, and no repeating source.
function bellPCM(rate){
 const n=Math.round(rate*1.12),pcm=new Float32Array(n);
 for(let i=0;i<n;i++){
  const t=i/rate,a=2*Math.PI*t;
  const body=.32*Math.sin(a*1071)*Math.exp(-3.8*t)+.18*Math.sin(a*1074.8)*Math.exp(-4.9*t);
  const rim=.16*Math.sin(a*2497)*Math.exp(-7.5*t)+.09*Math.sin(a*4186)*Math.exp(-14*t);
  pcm[i]=(body+rim)*(1-Math.exp(-930*t))*Math.min(1,(n-1-i)/(rate*.08))
 }
 return pcm
}
export function windBell(){
 let live=null;
 function stop(){
  if(!live)return;
  const {src,release}=live;
  release();
  try{src.stop()}catch{}
 }
 function ring(ctx,output,bufferFor,x,voice='windBell'){
  if(live||!output||ctx?.state!=='running'||!Number.isFinite(x))return;
  let src,gain,pan;
  const release=()=>{
   if(live?.src===src)live=null;
   if(src)src.onended=null;
   src?.disconnect();gain?.disconnect();pan?.disconnect()
  };
  try{
   src=ctx.createBufferSource();src.buffer=bufferFor(voice);
   gain=ctx.createGain();gain.gain.value=.047;
   pan=ctx.createStereoPanner?.();
   if(pan){pan.pan.value=.76*Math.max(-1,Math.min(1,x));gain.connect(pan)}
   src.connect(gain);(pan||gain).connect(output);
   live={src,release};src.onended=release;src.start()
  }catch{release()}
 }
 return {ring,stop}
}

// Two damped chest transients with a faint, low-passed noise layer.
// The rest of the cycle is zero so the loop seam stays silent.
function heartbeatPCM(rate){
 const data=new Float32Array(Math.ceil(rate*.82));
 let seed=391,rumble=0;
 const alpha=1-Math.exp(-2*Math.PI*340/rate);
 for(const [delay,hz,level,span] of [[0,76,.54,.154],[.183,101,.35,.118]]){
  const start=Math.round(rate*delay);
  for(let i=0;i<rate*span;i++){
   seed=(Math.imul(1664525,seed)+1013904223)>>>0;
   rumble+=alpha*(seed/2147483648-1-rumble);
   const t=i/rate,u=t/span,phase=2*Math.PI*hz*t*(1.18-.22*u);
   const body=Math.sin(phase)+.29*Math.sin(phase*2.06)+.16*Math.sin(phase*3.14);
   const envelope=(1-Math.exp(-260*t))*Math.exp(-5*u)*Math.min(1,16*(1-u));
   data[start+i]=level*envelope*(body+.68*rumble)
  }
 }
 return data
}

export function matchVoice(){
 let current;
 const tails=new Set();
 function stop(immediate=false){
  if(immediate){for(const gain of tails)gain.disconnect();tails.clear()}
  if(!current)return;
  const {ctx,src,gain}=current,t=ctx.currentTime;
  current=null;
  gain.gain.cancelScheduledValues(t);
  if(immediate)gain.disconnect();
  else {tails.add(gain);gain.gain.setTargetAtTime(0,t,.003)}
  try{src.stop(t+(immediate?0:.02))}catch{}
 }
 return {stop,update(ctx,output,bank,p){
  if(!(p>.045&&p<=1)||!output||ctx?.state!=='running')return stop();
  const t=ctx.currentTime;
  if(!current){
   const src=ctx.createBufferSource(),gain=ctx.createGain();
   src.buffer=bank('heartbeat');src.loop=true;
   gain.gain.value=0;src.connect(gain).connect(output);
   src.onended=()=>{
    if(current?.src===src)current=null;
    tails.delete(gain);src.disconnect();gain.disconnect()
   };
   src.start(t);current={ctx,src,gain}
  }
  const {src,gain}=current;
  src.playbackRate.setTargetAtTime(.92+.6*p,t,.06);
  gain.gain.cancelScheduledValues(t);
  gain.gain.setTargetAtTime(.068+.039*p,t,.009);
  // Renewed by the held pull. A lost pointer or idle preview expires.
  gain.gain.setTargetAtTime(0,t+1.17,.043);
  src.stop(t+1.45)
 }}
}

// Contact clicks are intentionally much quieter and shorter than the
// cue itself. Use a dry, band-limited noise burst, never a sustained tone.
export function detent(rate){
 const n=Math.round(rate*.026),pcm=new Float32Array(n);
 let seed=59,low=0,band=0;
 for(let i=0;i<n;i++){
  const t=i/rate;
  seed=seed*16807%2147483647;
  low+=Math.min(1,22000/rate)*(seed/2147483647-.5-low);
  band+=Math.min(1,2800/rate)*(low-band);
  pcm[i]=1.5*(low-band)*Math.min(1,1000*t,400*(n-1-i)/rate)*Math.exp(-174*t)
 }
 return pcm
}
export function makeDetent(){
 let last=-Infinity,voice;
 function stop(){
  if(!voice)return;
  const {src,done}=voice;
  done();try{src.stop()}catch{}
 }
 function tap(audio,output,bufferFor,time){
  if(!output||audio?.state!=='running'||time-last<68)return;
  stop();last=time;
  let src,gain;
  function done(){
   if(voice?.src===src)voice=null;
   if(src)src.onended=null;
   src?.disconnect();gain?.disconnect()
  }
  try{
   src=audio.createBufferSource();gain=audio.createGain();
   src.buffer=bufferFor('tick');gain.gain.value=.085;
   src.connect(gain);gain.connect(output);
   voice={src,done};src.onended=done;src.start()
  }catch{done()}
 }
 return {tap,stop}
}
