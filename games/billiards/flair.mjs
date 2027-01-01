import {impulsePlan,readImpulse} from './impulse.mjs?v=1';
export {readImpulse};
import {holes} from './physics.mjs?v=3d31';
const clamp=x=>Math.max(0,Math.min(1,x));
const cache=new WeakMap();
// Evaluate the recorded exit from the mouth. A ball that sinks, hangs or
// passes over a pocket in the air did not rebound from the leather.
export function jawExit(frames,idx,t,world,x,z){
 const hole=holes.find(([a,b])=>Math.hypot(x-a,z-b)<(b?3.55:3.42));
 if(!hole)return;
 const [cx,cz]=hole,k=idx*3;
 let closest=Math.hypot(x-cx,z-cz);
 for(let i=Math.max(0,Math.floor(t));i<frames.length&&i<=t+36;i++){
  const f=frames[i];
  if(world?!f[k+2]:f[k+2])return;
  const px=world?f[k]/10-25:f[k],pz=world?f[k+1]/10-50:f[k+1];
  const d=Math.hypot(px-cx,pz-cz);
  closest=Math.min(closest,d);
  if(i>t&&d>=4.12&&d>closest+1.14)return {cx,cz,exit:i}
 }
}
// World frames contain the initial rack, then positions after ticks
// 0, 10, 20, ... . Reconstruct the inbound centre from the last intact
// segment. Interpolating across the turn cuts the corner on fast shots.
function worldRail(frames,b,e,x,z){
 const end=Math.ceil(e.s/10),f=frames[end],prev=frames[end-1],j=3*b;
 if(!f||!prev||!f[j+2]||!prev[j+2])return [x,z];
 const u=(e.s-(end-1)*10)/(end===1?1:10);
 const px=(f[j]+u*(f[j]-prev[j]))/10-25;
 const pz=(f[j+1]+u*(f[j+1]-prev[j+1]))/10-50;
 if(!Number.isFinite(px+pz))return [x,z];
 // Only accept a projection that reached a cushion near this event.
 const dx=Math.abs(23.9-Math.abs(px)),dz=Math.abs(48.9-Math.abs(pz));
 if(Math.min(dx,dz)>.65)return [x,z];
 return dx<=dz?[Math.sign(px)*23.9,pz]:[px,Math.sign(pz)*48.9]
}
// Interpolate adjacent frames and use the pre-impact velocity. Embedded events address slots
// and 600 Hz ticks. Standalone events address painted numbers and seconds.
export function contactPoint(base,frames,e,world=false){
 const t=world?e.s/10:e.t*60,raw=world?e.t:e.type;
 const kind=raw==='cush'?'rail':raw==='pocket'?'pot':raw;
 const slot=n=>world?n:base.balls.findIndex(b=>b.n===n);
 const b=slot(world?e.b:e.n),a=kind==='hit'?slot(world?e.a:e.from):b;
 if(!Number.isFinite(t)||t<0||!(a>=0&&b>=0)||!frames.length)return;
 const i=Math.min(frames.length-1,Math.floor(t)),f=frames[i],g=frames[i+1]||f;
 const sample=j=>(f[j]+(g[j]-f[j])*(t-i))*(world?.1:1);
 const ax=sample(3*a),az=sample(3*a+1),bx=sample(3*b),bz=sample(3*b+1);
 if(!Number.isFinite(ax+az+bx+bz))return;
 let x=(ax+bx)*.5-(world?25:0),z=(az+bz)*.5-(world?50:0);
 const speed=e.v/(world?10:1),energy=clamp((speed||0)/160);
 let angle=0,cut=0,reject;
 if(kind==='hit'){
  angle=Math.atan2(bz-az,bx-ax);
  // Measure approach before the bounce, never across the impact frame.
  const end=Math.max(0,Math.ceil(t)-1),prev=frames[Math.max(0,end-1)],last=frames[end];
  const dx=last?prev[3*b]-prev[3*a]-last[3*b]+last[3*a]:0;
  const dz=last?prev[3*b+1]-prev[3*a+1]-last[3*b+1]+last[3*a+1]:0;
  cut=(dz*Math.cos(angle)-dx*Math.sin(angle))/(Math.hypot(dx,dz)||1)
 }else if(kind==='rail'){
  if(world&&!base.carom)[x,z]=worldRail(frames,b,e,x,z);
  const vertical=e.wall?e.wall==='left'||e.wall==='right':25-Math.abs(x)<=50-Math.abs(z);
  const mouth=vertical?Math.abs(z)<2.6||Math.abs(z)>47.4:Math.abs(x)>22.3;
  if(mouth&&!base.carom&&(b!==(base.cue||0)||!(f.height||g.height)))reject=jawExit(frames,b,t,world,x,z);
  // Project onto the actual rubber, including the short jaws of pool pockets.
  if(vertical){
   x=Math.sign(x)*25;angle=x>0?Math.PI:0;
   if(!base.carom)z=Math.sign(z||1)*Math.max(2.6,Math.min(47.4,Math.abs(z)))
  }else{
   z=Math.sign(z)*50;angle=z>0?-Math.PI/2:Math.PI/2;
   if(!base.carom)x=Math.max(-22.3,Math.min(22.3,x))
  }
 }
 return {kind,t,x,z,angle,cut,energy,...reject&&{reject}}
}

// Keep the newest contacts on screen without extending the shot clock.
export function visibleContacts(marks,t){
 const out=[];
 for(let i=marks.length-1;i>=0&&out.length<4;i--){
  const mark=marks[i],age=t-mark.t;
  if(age<0)continue;
  if(age>=24)break;
  const q=age/mark.life;
  if(q<1)out.push({...mark,q})
 }
 return out
}

// All time values here are 60 Hz playback frames. Never modify the solver tape.
export function timeline(shot){
 const {frames,base,events=[],world}=shot;
 if(cache.has(frames))return cache.get(frames);
 // The embedded engine reports rack indices, not the painted ball numbers.
 const number=i=>base.balls[i]?.n;
 const contacts=[],pots=[],sparks=[],rails=new Set(),struck=new Set();
 const at=(n,i)=>{
  const j=base.balls.findIndex(b=>b.n===n)*3;
  const f=frames[Math.max(0,Math.min(frames.length-1,i))];
  return world?[f[j]/10-25,f[j+1]/10-50]:[f[j],f[j+1]]
 };
 const marks=[];
 let cushions=0;
 let end=frames.length,previous=-10;
 for(const e of events){
  const t=world?e.s/10:e.t*60,kind=world?e.t:e.type,n=world?number(e.b):e.n;
  if(!Number.isFinite(t))continue;
  if(kind==='rail'||kind==='cush')rails.add(n);
  let mark;
  if(kind==='rail'||kind==='cush'||kind==='hit'||kind==='land'){
   mark=contactPoint(base,frames,e,world);
   if(mark){
    const rail=mark.kind==='rail';
    if(rail&&base.carom&&e.b===(base.cue||0))cushions++;
    const third=rail&&base.carom&&base.balls.length===3&&e.b===(base.cue||0)&&cushions===3;
    if(mark.energy>.04||kind==='hit'&&mark.energy>0||third)marks.push({...mark,third,life:third?24:rail?16:kind==='land'?13:9})
   }
  }
  if(kind==='hit'){
   const a=world?number(e.a):e.from,v=world?e.v/10:e.v;
   contacts.push({a,n,t,v,rails:rails.size,mark});
   if(a===0||n===0)struck.add(a||n);
   if(v>=85&&t-previous>=5){
    if(mark)sparks.push(mark);
    previous=t
   }
  }
  if(kind!=='pot'&&kind!=='pocket')continue;
  const i=Math.ceil(t),[x,z]=at(n,i),[u,w]=at(n,i-2);
  const hole=holes.find(([a,b])=>Math.hypot(x-a,z-b)<5);
  if(!hole)continue;
  const [cx,cz]=hole,dx=x-cx,dz=z-cz,r=Math.hypot(dx,dz);
  const len=Math.hypot(x-u,z-w),speed=clamp((world?len*40:e.v)/130);
  const tangent=(dx*(z-w)-dz*(x-u))/Math.max(.0001,r*len);
  const bend=Math.abs(tangent)*(1-.45*speed);
  // Shallow grazing entries linger at the lip before falling inward.
  const duration=15+13*bend+8*bend*bend-5*speed;
  const direct=struck.has(n)&&!rails.has(n);
  const clean=direct&&contacts.length===1;
  pots.push({clean,length:0,n,t:i,cx,cz,r,angle:Math.atan2(dz,dx),bank:rails.has(n),turn:Math.sign(tangent)*bend*4.6,duration});
  end=Math.max(end,Math.ceil(i+duration))
 }
 const cue=base.cue||0,targets=new Set();
 const scoreHit=base.carom&&shot.scored&&contacts.find(h=>{
  if(h.a!==cue&&h.n!==cue)return false;
  targets.add(h.a===cue?h.n:h.a);
  return targets.size===2
 });
 // The replay, audience and live close-up must agree on the deciding pot.
 // Keep later drops on the full tape and always give a scratch priority.
 const pot=pots.find(p=>!p.n)??pots.find(p=>p.n===shot.winning)??pots.findLast(p=>p.n);
 const hit=scoreHit||contacts.findLast(h=>!pot||h.t<=pot.t&&(h.a===pot.n||h.n===pot.n));
 // Select at most one accent, once per live shot. Replays use this same decision.
 let reel=null,accent='';
 const roll=shot.lottery??1;
 if(hit||pot){
  const t=pot?.t??hit.t,n=scoreHit?cue:pot?.n??hit.n;
  const begin=Math.max(0,Math.floor(t)-62);
  const [x,z]=at(n,Math.floor(t)),[u,w]=at(n,Math.max(0,Math.floor(t)-10));
  const start=hit&&at(n,Math.floor(hit.t));
  const long=pot&&start&&Math.hypot(x-start[0],z-start[1])>35;
  const combo=pot&&hit&&hit.a!==0&&hit.n!==0;
  const lucky=pot&&(pots.length>1||contacts.filter(h=>h.t<t).length>=3);
  const title=pots.some(p=>!p.n)?'':lucky?'와, 저게 들어가?!':combo?'두 공을 이어서!':pot?.bank?'쿠션 타고 쏙!':long?'저 거리에서?!':base.carom&&contacts.length>1?'한 번 더 맞았어!':hit?.v>150?'와, 저 파워!':'';
  if(base.carom){
   if(scoreHit&&roll<.38){
    accent=roll<.12?'fire':roll<.22?'spark':roll<.32?(base.balls.length===3?'lightning':'rings'):'crowd';
    end=Math.max(end,Math.ceil(t+26));
    if(accent==='spark'){
     sparks.length=0;
     if(hit.mark)sparks.push({...hit.mark,energy:1})
    }
   }
  }else if(shot.winning){
   // Leave the deciding ball unobstructed even if a second ball drops later.
   accent=''
  }else if(pot&&!n){
   if(roll<.28)accent='void'
  }else if(shot.scored===false){
   // Keep the replay camera and pocket motion on a turnover or foul.
   // Never present a potted ball as a success solely because it sank.
   accent=''
  }else if(pot){
   if((combo||lucky||long||pot.bank)&&roll<.13)accent='ufo';
   else if(pot.clean&&roll<.09)accent='chick';
   else if(title&&roll<.21)accent='meteor';
   else if(title&&roll<.38)accent='crowd';
   else if(pot.clean&&roll<.155)accent='ripple';
   else if(pot.clean&&roll<.22)accent='burst'
  }else if(title&&roll<.24)accent='crowd';
  else if(sparks.length&&roll<.25)accent='spark';
  if(pot){
   if(['void','ufo','chick'].includes(accent)){
    pot.trick=accent;pot.length=accent==='void'?114:144
   }
   if(accent==='ripple'||accent==='meteor'){pot.length=36}
   if(accent==='burst'){pot.burst=true;pot.length=pot.duration+17}
   end=Math.max(end,Math.ceil(t+pot.length))
  }
  const finish=Math.min(end,Math.ceil(t)+(pot?.length|| (pot?44:36)));
  reel={begin,finish,n,t,x,z,bearing:Math.atan2(x-u,z-w),title:accent==='crowd'?title:''}
 }
 if(accent==='spark')sparks.splice(1);else sparks.length=0;
 // The winning ball can be hit through a combination. Use its first
 // actual impact, never the cue wind-up or an unrelated earlier pot.
 let finish;
 if(shot.winning&&shot.scored&&!base.online&&pot?.n===shot.winning){
  const contact=contacts.find(h=>h.t<pot.t&&(h.a===pot.n||h.n===pot.n));
  if(contact){
   const start=Math.max(contact.t,pot.t-10);
   finish={n:pot.n,at:pot.t,track:Math.max(contact.t,pot.t-28),start,span:pot.t+4-start}
  }
 }
 const data={finish,impulse:impulsePlan(shot,marks),marks,pots,sparks,end,reel,accent,frames,world,cue,scored:shot.scored,targets:[...targets]};cache.set(frames,data);return data
}
export function decorate(state,data,t,arcade,reduced){
 const particles=[],flares=[];
 state.marks=arcade&&!reduced&&data.marks?.length?visibleContacts(data.marks,t):[];
 for(const p of data.pots){
  const age=t-p.t;
  if(age<0||age>Math.max(p.duration+18,p.length))continue;
  const b=state.balls.find(b=>b.n===p.n);
  if(!b)continue;
  const u=clamp(age/(reduced?8:p.duration));
  const rim=reduced?0:Math.min(1,Math.abs(p.turn)/4.6);
  const r=p.r*(1-u)*(1-.48*u+rim*u*(1.25+.2*Math.sin(2*Math.PI*u))),angle=p.angle+(reduced?0:p.turn*u*(1.6-.6*u));
  b.x=p.cx+r*Math.cos(angle);b.z=p.cz+r*Math.sin(angle);
  b.drop=u*u;b.out=u>=1;b.roll=angle-p.angle;
  if(arcade&&!reduced&&p.trick){
   if(age>=p.length)continue;
   const q=age/p.length;
   if(p.trick==='void'||p.trick==='ufo'){
    const spin=p.trick==='void'?q*(4+6*q):0;
    const radius=p.r*(1-clamp(q*(p.trick==='void'?1.12:3)));
    b.x=p.cx+Math.cos(p.angle+spin)*radius;b.z=p.cz+Math.sin(p.angle+spin)*radius;
    b.drop=0;b.out=true
   }else if(q<.17){
    b.drop=q;b.out=false
   }else{
    b.out=true;
    if(q<.45)spray(particles,p.cx,p.cz,(q-.17)/.28,p.n,1)
   }
   (state.tricks??=[]).push({q,n:p.n,kind:p.trick,x:p.cx,z:p.cz,bx:b.x,bz:b.z});
  }else if(arcade&&!reduced&&p.burst){
   const q=(age-p.duration*.68)/22;
   if(q>=0&&q<1){
    b.out=true;
    if(q<.65)flares.push({x:p.cx,z:p.cz,q:q/.65});
    spray(particles,p.cx,p.cz,q,p.n,1)
   }
  }
 }
 if(arcade&&!reduced)for(const e of data.sparks){
  const q=(t-e.t)/14;
  if(q>=0&&q<1){
   if(q<.55)flares.push({x:e.x,z:e.z,q:q/.55,energy:e.energy});
   spray(particles,e.x,e.z,q,0,e.energy)
  }
 }
 state.flares=flares.slice(0,4);state.particles=particles;
 if(arcade&&!reduced&&data.reel){
  const {accent,reel,targets,cue}=data,age=t-reel.t;
  if((accent==='fire'||accent==='lightning')&&age>=-36&&age<8){
   const ball=state.balls[cue];
   trail(state,data,t,ball,cue,accent==='lightning',Math.min(1,(age+36)/7,(8-age)/8))
  }
  if(accent==='rings'&&age>=0&&age<26){
   for(const n of targets)wave(particles,state.balls[n],age/26,3)
  }
  if(accent==='ripple'&&age>=0&&age<36){
   const p=data.pots.find(b=>b.n===reel.n),center={x:p.cx,z:p.cz};
   wave(particles,center,age/36,4);
   if(age>8)wave(particles,center,(age-8)/28,3)
  }
  if(accent==='meteor'&&age>=0&&age<36){
   const q=age/36;
   for(let i=0;i<5;i++)for(let j=0;j<7;j++){
    const k=Math.max(0,q-.022*j),a=i*2.4+k;
    particles.push({x:reel.x+Math.sin(a)*k*8,z:reel.z+Math.cos(a)*k*8,
     y:1+24*k*(1-k),angle:a,size:(1-q)*(1.4-j*.18),light:j?4:0,n:0})
   }
  }
 }
 return state
}
function wave(out,ball,q,light){
 for(let i=0;i<30;i++){
  const a=i*Math.PI/15,d=1.25+5*q;
  out.push({x:ball.x+Math.sin(a)*d,z:ball.z+Math.cos(a)*d,y:.65+q*.8,angle:-a,size:.72*(1-q*q),n:0,light})
 }

}
// Reproducible on pause, rewind and low frame rates. Cap even on a busy break.
function spray(out,x,z,q,n,energy){
 for(let i=0;i<(n?26:16)&&out.length<80;i++){
  const a=i*2.399963+n*.74,phase=(i*13%23)/23;
  const d=(.35+q*(2-q)*(3+phase*5))*energy;
  const shard=n&&i%3!==0;
  out.push({x:x+Math.cos(a)*d,z:z+Math.sin(a)*d,
   y:.8+q*(1-q)*(7+phase*12),angle:a+(shard?q*9:0),
   size:(1-q)*1.42*energy*(.7+.65*phase),n:shard?n:0,light:i%3})
 }
}

// Replay uses a separate camera. Never replace the player's aim, zoom or orbit.
export function cinema(state,shot,t,cut,fire){
 const r=timeline(shot).reel;
 const ball=state.balls.find(b=>b.n===r.n);
 if(!ball)return;
 const phase=clamp((t-r.begin)/Math.max(1,r.finish-r.begin));
 const ease=phase*phase*(3-2*phase);
 const j=shot.base.balls.findIndex(b=>b.n===r.n)*3;
 // Symmetric tracking samples make scrubbing and rewinding deterministic.
 let x=0,z=0,total=0;
 for(let k=-5;k<=6;k++){
  const frame=shot.frames[Math.min(shot.frames.length-1,Math.max(0,Math.floor(t)+k))];
  if(!frame||(shot.world?!frame[j+2]:frame[j+2])||!Number.isFinite(frame[j]+frame[j+1]))continue;
  const weight=6-Math.abs(k-(t-Math.floor(t)));
  x+=weight*(shot.world?frame[j]/10-25:frame[j]);
  z+=weight*(shot.world?frame[j+1]/10-50:frame[j+1]);total+=weight
 }
 x=total?x/total:ball.x;z=total?z/total:ball.z;
 const lock=clamp((t-r.t+9)/9);
 if(timeline(shot).pots.some(p=>p.n===r.n)){
  x+=(r.x-x)*lock;z+=(r.z-z)*lock
 }
 const follow=cut===1?.55*(1-lock):1;
 state.shotView={x:r.x+(x-r.x)*follow,z:r.z+(z-r.z)*follow,bearing:r.bearing+(ease-.5)*(cut===1?-.48:cut===2?.64:.25),cut,phase:ease};
 if(!fire||cut!==0||ball.out||ball.drop||timeline(shot).accent||shot.base.carom&&!shot.scored)return;
 trail(state,shot,t,ball,j/3,false,1)
}
function trail(state,shot,t,ball,index,bolt,scale){
 const j=index*3;
 let x=ball.x,z=ball.z;
 const recent=shot.frames[Math.max(0,Math.min(shot.frames.length-1,Math.floor(t)-4))];
 if(recent&&scale>0){
  const bx=shot.world?recent[j]/10-25:recent[j],bz=shot.world?recent[j+1]/10-50:recent[j+1];
  if(Math.hypot(x-bx,z-bz)>.09)state.wake={kind:bolt?'lightning':'fire',x,z,bx,bz,q:t/60,scale}
 }
 for(let i=0;i<11;i++){
  const f=shot.frames[Math.max(0,Math.floor(t)-i)];
  if(!f)continue;
  const a=shot.world?f[j]/10-25:f[j],b=shot.world?f[j+1]/10-50:f[j+1];
  const d=Math.hypot(a-x,b-z);
  if(d>.04){
   const size=(1-i/12)*scale,angle=Math.atan2(b-z,a-x);
   for(let k=0;k<3&&state.particles.length<80;k++){
    const q=k/3,swirl=Math.sin(i*3+k+t*.7)*.42*size;
    state.particles.push({x:x+(a-x)*q+swirl*Math.sin(angle),z:z+(b-z)*q-swirl*Math.cos(angle),
     y:1.1+(1-size)*1.45+swirl,angle,size:size*1.38,n:0,light:bolt?3+k%2:i<3?k%2:2})
   }
   if(i%2===0&&size>.01)state.flares.push({x:a,z:b,q:1-size,ember:size,cold:bolt});
   if(!bolt&&state.particles.length<79){
    const wind=Math.sin(i*4+t*.67),rise=.42+.34*Math.sin(i*3-t*.5);
    state.particles.push({x:a+wind*.18,z:b-wind*.16,y:1.16+rise,angle:angle+wind*.33,
     size:size*(1.2+rise),flame:true,n:0,light:i%3},
     {x:a+wind,z:b+rise,y:1.45+rise*2.7,angle:angle+wind,size:.33*size,n:0,light:1})
   }
  }
  x=a;z=b
 }
}

// Select one shallow pocket entry or the game ball. Keep the original
// event timestamp and fade to the player's camera before control returns.
// Ease into and out of slow motion once. The derivative stays between
// .25 and 1. Both the picture and audio events consume the same tape time.
export function finishTime(t,finish){
 if(!finish||t<=finish.start)return t;
 const u=clamp((t-finish.start)/(2*finish.span));
 return t-finish.span*u*u*(3-2*u)
}
export function pocketView(data,t,winning=false,balls){
 const p=typeof winning==='number'?data.pots.find(p=>p.n===winning):data.pots.at(-1);
 if(!p||p.trick||(!winning&&Math.abs(p.turn)<2.25))return;
 const age=t-p.t,span=p.duration;
 const track=winning&&data.finish?.n===p.n&&data.finish;
 const rise=track?(t-track.track)/(p.t+1-track.track):(age+14)/16;
 const q=clamp(Math.min(rise,(span-age)/Math.max(6,span*.36)));
 if(q<=0)return;
 let x=p.cx*.94,z=p.cz*.97;
 if(track&&age<0){
  // Follow the actual object until it reaches the mouth. Do not pull
  // the camera away from the pocket on a very fast approach.
  const b=balls?.find(b=>b.n===p.n&&!b.out);
  if(b){
   const u=clamp(-age/7),d=Math.hypot(b.x-x,b.z-z);
   const follow=u*u*(3-2*u)*Math.min(1,10/Math.max(d,.01));
   x+=(b.x-x)*follow;z+=(b.z-z)*follow
  }
 }
 return {x,z,blend:q*q*(3-2*q),distance:winning?8:10,pocket:true}
}

// Search the recorded cue path, including sub-frame minima at break speed.
// Ignore contacts, jumps over the object and balls already resting together.
export function closePass({base,frames,events=[],world=false}){
 const ci=base.cue||0,k=ci*3,scale=world?.1:1,D=world?2.2:2.24;
 let best=null;
 for(let i=1;i<frames.length;i++){
  const a=frames[i-1],b=frames[i];
  if(world?!b[k+2]:b[k+2])break;
  if((a.height||0)>.12||(b.height||0)>.12)continue;
  const vx=(b[k]-a[k])*scale,vz=(b[k+1]-a[k+1])*scale;
  if(vx*vx+vz*vz<.01)continue;
  for(let j=0;j<a.length;j+=3){
   if(j===k||(world?!a[j+2]||!b[j+2]:a[j+2]||b[j+2]))continue;
   const x=(a[k]-a[j])*scale,z=(a[k+1]-a[j+1])*scale;
   if(Math.abs(x)>11||Math.abs(z)>11)continue;
   const dx=vx-(b[j]-a[j])*scale,dz=vz-(b[j+1]-a[j+1])*scale;
   const u=-(x*dx+z*dz)/(dx*dx+dz*dz);
   if(!(u>=0&&u<1))continue;
   const gap=Math.hypot(x+u*dx,z+u*dz)-D,t=i-1+u;
   if(gap<.018||gap>.38||gap>=(best?.gap??Infinity)||t<4||t>frames.length-5)continue;
   const id=world?j/3:base.balls[j/3].n,cue=world?ci:base.balls[ci].n;
   if(events.some(e=>world?e.t==='hit'&&Math.abs(e.s/10-t)<5&&
    ((e.a===cue&&e.b===id)||(e.a===id&&e.b===cue)):
    e.type==='hit'&&Math.abs(e.t*60-t)<5&&
    ((e.from===cue&&e.n===id)||(e.from===id&&e.n===cue))))continue;
   best={t,gap,ci,other:j/3}
  }
 }
 return best
}
// One pass per stroke, 4x slow for 8 frames. Audio, animation and the
// event cursor all consume the same monotonic time. Never alter the tape.
export function passTime(t,pass){
 if(!pass)return t;
 const begin=pass.t-4;
 return t<=begin?t:t<begin+32?begin+(t-begin)/4:t-24
}
