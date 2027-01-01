import {holes} from './physics.mjs?v=3d31';
const clamp=v=>Math.min(1,Math.max(0,v));
const ease=q=>{q=clamp(q);return q*q*(3-2*q)};
const live=(f,j,world)=>world?!!f[j+2]:!f[j+2];
const unit=world=>world?.1:1;
const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const indexOf=(base,n)=>base.balls.findIndex(b=>b.n===n);
function sample(shot,slot,at){
 const {world,frames}=shot;
 const t=Math.max(0,Math.min(frames.length-1,at));
 const i=Math.floor(t),a=frames[i],b=frames[i+1]||a,k=slot*3;
 if(!a||slot<0||k>=a.length)return;
 const s=unit(world);
 return {x:(a[k]+(b[k]-a[k])*(t-i))*s-(world?25:0),
  z:(a[k+1]+(b[k+1]-a[k+1])*(t-i))*s-(world?50:0),
  out:!live(a,k,world)}
}
// Only a moving striker in a three- or four-ball carom game can
// earn a near-pass replay. A rolling red passing a resting cue, a rack
// breaking apart, and crossings in the pocket games aren't candidates.
export function caromCue(shot){
 const {base}=shot;
 return !!base?.carom&&[3,4].includes(base.balls.length)&&
  ((base.cue??0)===0||base.cue===1)
}
const longGap=8;
export function nearestPass({base,frames,events=[],world=false,relaxed=false}){
 const guard=relaxed?longGap:5;
 const cue=base.cue||0,scale=unit(world),diameter=world?2.2:2.24,k=cue*3;
 const count=base.balls.length;
 if(count<2||frames.length<10)return null;
 let best=null;
 for(let f=4;f<frames.length-4;f++){
  const a=frames[f-1],b=frames[f];
  if(!live(a,k,world)||!live(b,k,world)||a.height||b.height)continue;
  const path=world&&!base.online&&a.railPath;
  const steps=path?10:1;
  // The straight chord cuts across the inside of a bounce. Use the
  // same 600 Hz samples as playback, keeping the speed gate in 60 Hz units.
  for(let step=0;step<steps;step++){
   const pos=(j,n)=>!n?a[j]:path?path[(n-1)*count*2+j-Math.floor(j/3)]:b[j];
   const ax=pos(k,step),az=pos(k+1,step);
   const vx=(pos(k,step+1)-ax)*scale,vz=(pos(k+1,step+1)-az)*scale;
   if((vx*vx+vz*vz)*steps*steps<.01)continue;
   for(let other=0;other<count;other++){
    const l=other*3;
    if(other===cue||!live(a,l,world)||!live(b,l,world))continue;
    const bx=pos(l,step),bz=pos(l+1,step);
    const x=(ax-bx)*scale,z=(az-bz)*scale;
    if(Math.abs(x)>12||Math.abs(z)>12)continue;
    const dx=vx-(pos(l,step+1)-bx)*scale,dz=vz-(pos(l+1,step+1)-bz)*scale;
    const speed=dx*dx+dz*dz;
    if(speed*steps*steps<.01)continue;
    const u=-(x*dx+z*dz)/speed;
    if(!(u>=0&&u<1))continue;
    const rx=x+u*dx,rz=z+u*dz,t=f-1+(step+u)/steps;
    const gap=Math.hypot(rx,rz)-diameter;
    if(gap<.00001||gap>.38||gap>=(best?.gap??Infinity)||t<4||t>frames.length-5)continue;
    // During the slow section either featured ball can strike a third
    // ball. Keep that real contact visible instead of calling it a miss.
    const first=world?cue:base.balls[cue].n,second=world?other:base.balls[other].n;
    if(events.some(e=>{
     if((world?e.t:e.type)!=='hit'||Math.abs((world?e.s/10:e.t*60)-t)>guard)return false;
     const from=world?e.a:e.from,to=world?e.b:e.n;
     return from===first||to===first||from===second||to===second
    }))continue;
    if(![frames[f-3],frames[f+2]].every(v=>live(v,k,world)&&live(v,l,world)&&
     Math.hypot(v[k]-v[l],v[k+1]-v[l+1])*scale>diameter+gap+.006))continue;
    best={t,gap,ci:cue,other,axis:Math.atan2(rz,rx)}
   }
  }
 }
 return best
}
export function closePass(shot){return caromCue(shot)?nearestPass(shot):null}
// A peak is not necessarily over a ball. Resolve the closest horizontal
// approach between recorded frames, before the first collision or landing.
export function jumpPass(shot){
 const {base,frames,world,events=[]}=shot;
 if(!shot.scored||base.online||shot.demo||shot.foul||shot.lost)return;
 const ci=base.cue||0,k=3*ci,scale=unit(world),radius=world?1.1:1.12;
 // Match the existing jump lesson's plane and threshold. A near-tangent
 // pass accepted by the lesson must not disappear at the replay boundary.
 const lesson=!world&&base.missionPocket&&base.balls.findIndex(b=>b.n===4&&b.x===-4&&b.z===0);
 const first=events.find(e=>['hit','cush','rail','land','off','pocket','pot'].includes(world?e.t:e.type));
 const stop=first?(world?first.s/10:first.t*60):frames.length-1;
 if(!(stop>0)||!(frames[1]?.height>0))return;
 for(let i=1;i<frames.length&&i-1<stop;i++){
  const a=frames[i-1],b=frames[i];
  if(!live(a,k,world)||!live(b,k,world))break;
  if(Math.max(a.height,b.height)<=2.2)continue;
  const dx=(b[k]-a[k])*scale,dz=(b[k+1]-a[k+1])*scale;
  const speed=Math.hypot(dx,dz);
  if(speed<.01)continue;
  for(let other=0;other<base.balls.length;other++){
   const j=3*other;
   if(other===ci||!live(a,j,world)||!live(b,j,world))continue;
   const x=(a[j]-a[k])*scale,z=(a[j+1]-a[k+1])*scale;
   const u=other===lesson&&dx>0?x/dx:(x*dx+z*dz)/(speed*speed);
   if(!(u>=0&&u<1)||Math.hypot(x-dx*u,z-dz*u)>=radius)continue;
   const t=i-1+u,height=a.height+(b.height-a.height)*u;
   if(t>=stop||!(height>(other===lesson?2.2:2*radius)))continue;
   const at=sample(shot,other,t),begin=Math.max(0,Math.floor(t)-8);
   const finish=Math.min(frames.length-1,Math.ceil(t)+9);
   if(finish<=t)continue;
   // Choose the less obstructed of the two perpendicular sight lines.
   const sides=[0,0];
   for(let n=0;n<base.balls.length;n++){
    if(n===ci||n===other)continue;
    const ball=sample(shot,n,t);
    if(!ball||ball.out)continue;
    const vx=ball.x-at.x,vz=ball.z-at.z;
    const across=Math.abs(vx*dx+vz*dz)/speed;
    if(across<3*radius)sides[+(vz*dx-vx*dz>0)]+=3*radius-across
   }
   const sign=sides[1]>sides[0]?-1:1;
   return {kind:'jump',ci,other,t,height,begin,finish,x:at.x,z:at.z,
    ux:sign*dx/speed,uz:sign*dz/speed}
  }
 }
}
function nearHole(point,radius){
 return holes.find(([x,z])=>Math.hypot(point.x-x,point.z-z)<radius)
}
function stoppedAtLip(shot){
 const {base,frames,world}=shot,n=frames.length-1;
 if(base.carom||n<5)return;
 let best;
 for(let i=0;i<base.balls.length;i++){
  const final=sample(shot,i,n);
  if(!final||final.out)continue;
  const hole=nearHole(final,2.88);
  if(!hole)continue;
  const [cx,cz]=hole,k=3*i,s=unit(world);
  if(cz&&Math.abs(final.x)<22.25||!cz&&Math.abs(final.z)>2.52)continue;
  let last=n;
  for(;last>0;last--){
   const a=frames[last],b=frames[last-1];
   if(Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])>.0001/s)break
  }
  if(last<4||i===(base.cue||0)&&frames[last].height>.01)continue;
  const gap=Math.hypot(final.x-cx,final.z-cz);
  let approach=0;
  for(let j=last-1;j>=Math.max(0,last-100);j-=3){
   const point=sample(shot,i,j);
   approach=Math.max(approach,Math.hypot(point.x-cx,point.z-cz)-gap)
  }
  if(approach<.35||best&&best.gap<=gap)continue;
  best={kind:'hang',t:last,slot:i,cx,cz,gap}
 }
 return best
}
// A pocket scene must be a consequence of a real event or final resting
// place. Never turn a jaw bounce into a successful pot in the camera path.
export function pocketOutcomes(shot,data){
 if(shot.base.carom)return [];
 const out=[],hang=stoppedAtLip(shot);
 if(hang)out.push(hang);
 for(const mark of data.marks){
  if(mark.reject)out.push({kind:'reject',slot:mark.slot,t:mark.t,...mark.reject})
 }
 for(const p of data.pots){
  const slot=indexOf(shot.base,p.n);
  const rail=data.marks.find(m=>m.kind==='rail'&&m.slot===slot&&
   p.t>=m.t&&p.t-m.t<14&&Math.hypot(m.x-p.cx,m.z-p.cz)<4.05);
  const curl=Math.abs(p.turn)>1.42||!!rail;
  out.push({kind:curl?'curl':'pot',slot,t:p.t,n:p.n,cx:p.cx,cz:p.cz,duration:p.duration,
   trick:!!p.trick,leather:rail?.t})
 }
 return out.sort((a,b)=>a.t-b.t)
}
function bankRoute(shot,data){
 const cue=shot.base.cue||0;
 for(const m of data.marks){
  if(m.kind!=='rail'||m.slot!==cue||m.reject)continue;
  const stop=data.marks.find(v=>v.t>m.t&&
    (v.kind==='rail'&&v.slot===cue||v.kind==='hit'&&(v.slot===cue||v.from===cue)));
  if(!stop||stop.kind!=='hit'||stop.t-m.t<12||distance(m,stop)<28)continue;
  return {kind:'bank',slot:cue,start:m.t,end:stop.t,t:stop.t}
 }
}
function candidate(shot,data,pass){
 const cue=shot.base.cue||0;
 const pockets=data.pockets||[];
 const winning=shot.winning&&pockets.find(p=>p.n===shot.winning);
 if(winning&&data.finish)return {...winning,kind:'winner',track:data.finish.track,finish:data.finish,
  rate:.32,from:Math.max(data.finish.start,winning.t-7),to:winning.t+2};
 if(shot.won&&shot.base.carom&&data.reel){
  const t=data.reel.t;
  return {kind:'carom',slot:cue,t,rate:.34,from:Math.max(0,t-6),to:t+2}
 }
 if(caromCue(shot)&&pass?.ci===cue)return {kind:'gap',...pass,from:pass.t-4,to:pass.t+4,rate:.25};
 const key=pockets.find(p=>p.kind==='hang')||pockets.find(p=>p.kind==='reject')||
  pockets.find(p=>p.kind==='curl'&&!p.trick);
 const fine=caromCue(shot)&&data.marks.find(m=>m.kind==='hit'&&(m.slot===cue||m.from===cue)&&Math.abs(m.cut)>.986&&m.t>=4);
 if(fine)return {kind:'thin',ci:fine.from,other:fine.slot,t:fine.t,axis:fine.angle,centres:fine.centres,
  from:fine.t-3.5,to:fine.t+2.5,rate:.28};
 if(key){
  if(key.kind==='hang')return key;
  return {...key,from:Math.max(0,key.t-4),to:key.t+3,rate:key.kind==='curl'?.47:.51}
 }
 if(data.impulse?.curve){
  const end=Math.min(shot.frames.length-1,data.impulse.hit??74);
  if(end>12)return {kind:'curve',slot:cue,start:1,t:end,end}
 }
 return bankRoute(shot,data)
}
// The relaxed cut lasts long enough to read before control returns.
// The actual clearance still plays at one quarter speed. Longer entrances
// and exits are entirely independent of the distance to the other ball.
export function chooseScene(shot,data,pass){
 const scene=candidate(shot,data,pass);
 if(!scene||!shot.relaxed)return scene;
 const {kind,t}=scene;
 const shape={
  gap:[longGap,longGap,.25,29,29],thin:[7,7,.27,27,27],
  hang:[0,0,1,44,57],reject:[11,9,.39,32,38],
  curl:[8,Math.min(scene.duration||15,16),.39,32,Math.max(32,scene.duration||0)],
  winner:[13,10,.31,39,Math.max(31,scene.duration||0)],
  carom:[12,9,.31,34,36]
 }[kind];
 if(!shape)return scene;
 const [before,after,rate,enter,leave]=shape;
 return {...scene,enter,leave,...rate<1&&{rate,from:Math.max(scene.track??0,t-before),to:t+after}}
}
export function sceneEnd(end,scene){
 if(!scene)return end;
 const tail=scene.leave??(scene.kind==='hang'?20:0);
 return tail?Math.max(end,Math.ceil(scene.t+tail+1)):end
}
// Ease into and out of slow motion once. The derivative stays between
// .25 and 1. Both the picture and audio events consume the same tape time.
export function finishTime(t,finish){
 if(!finish||t<=finish.start)return t;
 const u=clamp((t-finish.start)/(2*finish.span));
 return t-finish.span*u*u*(3-2*u)
}
// Piecewise-linear, invertible clock. A replay already runs at half speed,
// so the fourfold slow section only doubles its wall time. Seek still maps
// directly to tape indices. Disabling the view never jumps over an event.
export function cameraTime(t,scene,replay=false,inverse=false){
 if(!replay&&scene?.finish&&!scene.enter){
  if(!inverse)return finishTime(t,scene.finish);
  if(t<=scene.finish.start)return t;
  let lo=t,hi=t+scene.finish.span;
  for(let i=0;i<32;i++){
   const mid=(lo+hi)/2;
   if(finishTime(mid,scene.finish)<t)lo=mid;else hi=mid
  }
  return (lo+hi)/2
 }
 if(!scene?.rate||t<=scene.from)return t;
 const rate=Math.min(1,scene.rate*(replay?2:1));
 const span=scene.to-scene.from,delta=t-scene.from;
 if(inverse)return scene.from+Math.min(span,delta)/rate+Math.max(0,delta-span);
 return scene.from+Math.min(span,delta*rate)+Math.max(0,delta-span/rate)
}
export function onTape(shot,raw,active=true){
 const scene=shot.scene;
 if(!scene?.rate||shot.reel||shot.demo)return raw;
 const replay=!!shot.replay,anchor=shot.anchor??0;
 if(!active&&!shot.clockOff){
  const shown=cameraTime(raw+cameraTime(anchor,scene,replay,true)-anchor,scene,replay);
  shot.clockOff={shift:shot.clockStarted?raw-shown:0}
 }
 if(shot.clockOff)return raw-shot.clockOff.shift;
 shot.clockStarted=true;
 return cameraTime(raw+cameraTime(anchor,scene,replay,true)-anchor,scene,replay)
}
// Audio ducking follows the recorded interval. No independent wall timers
// can fire after cancelling a replay, muting, or leaving the game.
export function directorMix(scene,t){
 if(!scene)return 0;
 const age=t-scene.t;
 if(scene.kind==='gap'||scene.kind==='thin')return ease((10-Math.abs(age))/7);
 if(['hang','winner','curl','reject'].includes(scene.kind))return ease(Math.min((age+18)/14,(4-age)/5));
 return 0
}
// The embedded tape begins with a separate initial position, then records
// ticks 0, 10, ... . During an extreme cut interpolate through the two real
// centres from the solver. Never invent a touch from a near miss.
export function contactPose(scene,state,shot,t){
 if(scene?.kind!=='thin'||!scene.centres||!shot.world||shot.base.online)return;
 const age=t-scene.t;
 if(Math.abs(age)>=4)return;
 const [ax,az,bx,bz,shift]=scene.centres;
 const anchor=scene.t+shift,at=t+shift*ease(1-Math.abs(age)/4);
 const low=Math.floor(anchor),high=Math.ceil(anchor);
 for(const [slot,x,z] of [[scene.ci,ax/10-25,az/10-50],[scene.other,bx/10-25,bz/10-50]]){
  const ball=state.balls[slot];
  if(!ball||ball.out)continue;
  const clipped=at>=low&&at<=high;
  const edge=at>anchor?high:low;
  const weight=clipped?1-Math.abs(at-anchor)/(Math.abs(edge-anchor)||1):0;
  const p=sample(shot,slot,clipped?edge:at);
  if(!p||p.out)continue;
  ball.x=p.x+(x-p.x)*weight;ball.z=p.z+(z-p.z)*weight
 }
}
export function shotView(scene,state,t){
 if(!scene)return;
 const {kind,slot,cx,cz}=scene,age=t-scene.t;
 let blend,x,z,distance,axis;
 if(kind==='gap'||kind==='thin'){
  const a=state.balls[scene.ci],b=state.balls[scene.other];
  if(!a||!b||a.out||b.out)return;
  const span=scene.enter??14;
  blend=ease(Math.min((span-Math.abs(age))/(span-(scene.enter?6:3)),t/Math.max(1,Math.min(span-4,scene.t-2))));
  x=(a.x+b.x)/2;z=(a.z+b.z)/2;
  distance=Math.hypot(a.x-b.x,a.z-b.z);
  axis=scene.axis
 }else if(kind==='curve'||kind==='bank'){
  const ball=state.balls[slot];
  if(!ball||ball.out)return;
  blend=.97*ease(Math.min((t-scene.start+4)/12,(scene.end+7-t)/12));
  x=ball.x;z=ball.z;distance=17
 }else if(kind==='carom'){
  const ball=state.balls[slot];if(!ball||ball.out)return;
  blend=ease(Math.min((age+(scene.enter??17))/(scene.enter?26:14),((scene.leave??14)-age)/(scene.leave?27:10),t/Math.max(1,Math.min(23,scene.t-2))));
  x=ball.x;z=ball.z;distance=7.4
 }else{
  const end=scene.leave??(kind==='hang'?20:kind==='reject'?16:Math.min(28,scene.duration||22));
  const enter=scene.enter??(kind==='winner'?32:20);
  blend=ease(Math.min((age+enter)/(enter-(scene.enter?10:kind==='winner'?10:4)),(end-age)/Math.min(scene.leave?24:13,end*.64),t/Math.max(1,Math.min(23,scene.t-3))));
  if(kind==='winner'&&scene.track)blend*=ease((t-scene.track)/Math.min(15,Math.max(1,scene.t-scene.track)));
  const ball=state.balls[slot],mix=ball&&!ball.out?ease((-age+1)/(kind==='winner'?11:18)):0;
  const ratio=kind==='winner'?mix*.86:mix*.36;
  x=cx*.962;z=cz*.98;
  if(ball){x+=(ball.x-x)*ratio;z+=(ball.z-z)*ratio}
  distance=(kind==='winner'?5.8:kind==='curl'?6.7:7.2)+mix*5.8
 }
 if(blend>0&&Number.isFinite(x+z+distance))return {kind,x,z,axis,blend,distance,pocket:cx!=null}
}
