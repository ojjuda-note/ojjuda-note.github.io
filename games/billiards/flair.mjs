import {impulsePlan,readImpulse} from './impulse.mjs?v=2';
import {pocketOutcomes,jumpPass} from './broadcast.mjs?v=4';
export {finishTime,closePass,chooseScene,sceneEnd,contactPose,shotView,onTape,directorMix} from './broadcast.mjs?v=4';
export {readImpulse};
import {holes} from './physics.mjs?v=3d31';
const clamp=x=>Math.max(0,Math.min(1,x));
const cache=new WeakMap();
// Share the renderer's cue path with both sound and landing dust.
// Keep raw tape queries separate so they cannot prime the render cache.
export function tableEffects(track){
 const drawn=new WeakMap();
 return {
  timeline:shot=>timeline(shot,track,drawn),
  contactPoint:(base,frames,e,world)=>contactPoint(base,frames,e,world,track)
 }
}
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
  let px=world?f[k]/10-25:f[k],pz=world?f[k+1]/10-50:f[k+1];
  // Check the visible exit, not a hidden sample behind the jaw.
  const pass=world&&f.jawPass;
  if(pass?.slot===idx&&pass.jaw){
   if(i<t)continue;
   const before=i<pass.t;
   const phase=(i-pass.t)/((before?pass.left:pass.right??pass.left+2)-pass.t);
   const u=!before&&pass.fraction?pass.fraction(phase):phase;
   px=(pass.x+((before?pass.ax:pass.bx)-pass.x)*u)/10-25;
   pz=(pass.z+((before?pass.az:pass.bz)-pass.z)*u)/10-50
  }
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
export function contactPoint(base,frames,e,world=false,track){
 const t=world?(e.bankTime??e.railTurn?.t??e.pocketTime??e.hitTime??e.s/10):e.t*60,raw=world?e.t:e.type;
 const kind=raw==='cush'?'rail':raw==='pocket'?'pot':raw;
 const slot=n=>world?n:base.balls.findIndex(b=>b.n===n);
 const b=slot(world?e.b:e.n),a=kind==='hit'?slot(world?e.a:e.from):b;
 if(!Number.isFinite(t)||t<0||!(a>=0&&b>=0)||!frames.length)return;
 const i=Math.min(frames.length-1,Math.floor(t)),f=frames[i],g=frames[i+1]||f;
 const sample=j=>(f[j]+(g[j]-f[j])*(t-i))*(world?.1:1);
 const centers=world&&kind==='hit'&&(e.bankCentres??e.centres);
 const first=!world&&!base.online&&kind==='hit'&&a===0&&frames.firstHit;
 const pair=!world&&!base.online&&kind==='hit'&&e.contact;
 const direct=pair||(first&&first.slot===b&&first.t===t?first:null);
 const ax=direct?direct.ax:centers?centers[0]/10:sample(3*a),az=direct?direct.az:centers?centers[1]/10:sample(3*a+1);
 const bx=direct?direct.bx:centers?centers[2]/10:sample(3*b),bz=direct?direct.bz:centers?centers[3]/10:sample(3*b+1);
 if(!Number.isFinite(ax+az+bx+bz))return;
 let x=(ax+bx)*.5-(world?25:0),z=(az+bz)*.5-(world?50:0);
 if(kind==='land'&&track&&!base.online&&b===(base.cue||0)){
  // A rail can split the interval on either side of the landing.
  // Reading just the endpoint chord puts the impact inside the bend.
  const p=track({base,frames,world},t);
  if(p){x=p.x;z=p.z}
 }
 const entry=kind==='pot'&&world&&!base.online&&frames.pocketEntries?.[b];
 if(entry){x=entry.x/10-25;z=entry.z/10-50}
 const speed=world?(e.railTurn?.normalSpeed??e.v)/10:e.v,energy=clamp((speed||0)/160);
 let angle=0,cut=0,reject;
 if(kind==='hit'){
  angle=Math.atan2(bz-az,bx-ax);
  // Measure approach before the bounce, never across the impact frame.
  const end=Math.max(0,Math.ceil(t)-1),prev=frames[Math.max(0,end-1)],last=frames[end];
  const dx=last?prev[3*b]-prev[3*a]-last[3*b]+last[3*a]:0;
  const dz=last?prev[3*b+1]-prev[3*a+1]-last[3*b+1]+last[3*a+1]:0;
  cut=pair?pair.cut:(dz*Math.cos(angle)-dx*Math.sin(angle))/(Math.hypot(dx,dz)||1)
 }else if(kind==='rail'){
  const bank=frames.bank;
  const turn=!world&&(e.jaw||!base.online&&e.railCentre);
  const bend=world&&!base.online&&e.railTurn;
  if(bend){x=bend.x/10-25;z=bend.z/10-50}
  else if(turn){x=turn.x;z=turn.z}
  else if(bank?.slot===b&&bank.t===t&&!base.online){x=bank.x;z=bank.z}
  else if(world&&!base.carom)[x,z]=worldRail(frames,b,e,x,z);
  const vertical=bend?bend.vertical:e.wall?e.wall==='left'||e.wall==='right':25-Math.abs(x)<=50-Math.abs(z);
  // Use the recorded end of the actual cushion near a pocket.
  const mouth=bend?.jaw?true:!world&&e.jaw!==undefined?!!e.jaw:vertical?Math.abs(z)<2.6||Math.abs(z)>47.4:Math.abs(x)>22.3;
  if(mouth&&!base.carom&&(b!==(base.cue||0)||!(f.height||g.height)))reject=jawExit(frames,b,t,world,x,z);
  // Project onto the actual rubber, including the short jaws of pool pockets.
  if(bend?.jaw){
   const px=bend.jaw.x/10-25,pz=bend.jaw.z/10-50;
   angle=Math.atan2(z-pz,x-px);x=px;z=pz
  }else if(vertical){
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
 for(let i=marks.length-1;i>=0;i--){
  const mark=marks[i];
  // Seeking via seconds can round the exact contact one ulp earlier.
  if(t+1e-9<mark.t)continue;
  const age=Math.max(0,t-mark.t);
  if(age>=38)break;
  const q=age/mark.life;
  if(q>=1)continue;
  // Keep the newest contact first. Reserve the other low-power slot
  // until the cue's third cushion has finished fading, even on a seek.
  if(mark.third&&out.length>=2){
   out.splice(1,0,{...mark,q});
   if(out.length>4)out.pop();
   if(out.length===4)break;
   continue
  }
  if(out.length===4)continue;
  // At a break, several rows can be hit between two display frames.
  // Fill the remaining slots from the same opening burst as the sound.
  // Keep later rails and landings ahead of a fading burst.
  if(mark.rackPriority!=null){
   const start=out.length;
   for(;i>=0&&marks[i].rackPriority!=null;i--){
    const hit=marks[i],progress=Math.max(0,t-hit.t)/hit.life;
    if(progress>=1)break;
    let at=start;
    while(at<out.length&&out[at].rackPriority>hit.rackPriority)at++;
    if(at<4){
     out.splice(at,0,{...hit,q:progress});
     if(out.length>4)out.pop()
    }
   }
   break
  }
  out.push({...mark,q})
 }
 return out
}

// Count only balls contributing to a confirmed point. An open eight-ball
// table takes its group from the first object potted after the break.
function scoringPots(shot,pots){
 const {base}=shot;
 if(!shot.scored||!pots.length||shot.foul||shot.lost||base.carom||shot.winning||shot.won||
   pots.some(p=>!p.n))return [];
 if(base.rule!==8)return pots;
 const group=n=>n<8?1:2;
 const own=base.team?.[base.turn]||(!base.shots?0:group(pots[0].n));
 return pots.filter(p=>p.n!==8&&(!own||group(p.n)===own))
}
// The pocket jaws generate rail events too. A bank needs a separate
// rebound on the way to the scoring pocket, not a rattle on its lip.
function scoringRail(m,pot){
 return !m.reject&&Math.hypot(m.x-pot.cx,m.z-pot.cz)>4.05
}
// Build a sparse record of centres once, from the actual solver samples.
// Keep the cue path only when it struck this object directly. Never connect
// a combination with a straight line through an unrelated ball.
function scoringPath(shot,pot,contacts,rails,at,impulse){
 const {base,frames}=shot,ci=base.cue||0,cue=base.balls[ci].n,n=pot.n;
 const hit=contacts.find(h=>h.t<pot.t&&(h.a===n||h.n===n));
 if(!hit)return;
 const direct=(hit.a===cue||hit.n===cue)&&hit===contacts[0];
 const start=Math.floor(hit.t),end=Math.min(Math.ceil(pot.t),frames.length-1);
 if(start<0||end<=start)return;
 const [x,z]=at(cue,0),[a,b]=at(cue,start);
 const [u,v]=at(n,start),[r,s]=at(n,end);
 const long=direct&&Math.hypot(a-x,b-z)>50||Math.hypot(r-u,s-v)>35;
 const banks=rails.filter(m=>m.n===n&&m.t>=hit.t&&m.t<pot.t&&scoringRail(m,pot)||
   direct&&m.n===cue&&m.t<hit.t&&!m.reject&&Math.hypot(m.x-a,m.z-b)>8);
 // An elevated cue alone is not a massé. Require a curved approach,
 // with no rail rebound, and a deviation of at least half a ball radius.
 let curve=false;
 if(direct&&impulse.curve&&!rails.some(m=>m.n===cue&&m.t<hit.t)){
  const length=Math.hypot(a-x,b-z);
  for(let i=1;length>1&&i<start;i++){
   const [px,pz]=at(cue,i);
   if(Math.abs((px-x)*(b-z)-(pz-z)*(a-x))>.56*length){curve=true;break}
  }
 }
 const kind=curve?'curve':banks.length?'bank':long?'long':'';
 if(!kind)return;
 const dots=[],turns=[];
 let distance=0;
 function leg(ball,from,to){
  let [px,pz]=at(ball,from),last=-3;
  const impacts=curve?[]:banks.filter(m=>m.n===ball);
  let k=0;
  for(let i=from;i<=to;i++){
   const [x,z]=at(ball,i);
   const delta=Math.hypot(x-px,z-pz);
   // Place each flash by arc length even when no star lands on the rail.
   while(k<impacts.length&&impacts[k].t<=i){
    const m=impacts[k++];
    turns.push({x:m.x,z:m.z,t:m.t,distance:distance+delta*clamp(1+m.t-i)})
   }
   distance+=delta;px=x;pz=z;
   if(distance-last>=2.5){
    dots.push({x,z,t:i,distance,n:ball});last=distance
   }
  }
 }
 if(direct)leg(cue,0,Math.ceil(hit.t));
 if(!curve)leg(n,start,end);
 if(!Number.isFinite(distance)||distance<8||dots.length<3)return;
 return {kind,dots,turns,distance}
}
function lightPath(state,path,q){
 const {kind,dots,turns,distance}=path;
 const head=clamp(q/.72),fade=clamp((1-q)/.28);
 const step=Math.ceil(dots.length/32);
 for(let i=0;i<dots.length;i+=step){
  const d=dots[i],age=head-d.distance/distance;
  if(age<0)break;
  const angle=i*2.4+q*1.8;
  const size=fade*(.54+.16*Math.cos(i*2.7-q*14)+.46*clamp(1-age*8));
  for(let j=0;j<2;j++)state.particles.push({x:d.x,z:d.z,y:.46,
   angle:angle+j*Math.PI/2,size:size*(j?.68:1),n:0,light:kind==='curve'?1:j?3:0})
 }
 for(const turn of turns){
  const age=(q-.72*turn.distance/distance)/.27;
  if(age>=0&&age<1&&state.flares.length<4)state.flares.push({x:turn.x,z:turn.z,q:age,energy:1})
 }
}
// All time values here are 60 Hz playback frames. Never modify the solver tape.
export function timeline(shot,track,store=cache){
 const {frames,base,events=[],world}=shot;
 if(store.has(frames))return store.get(frames);
 // The embedded engine reports rack indices, not the painted ball numbers.
 const number=i=>base.balls[i]?.n;
 const contacts=[],pots=[],sparks=[],rails=new Set(),cushionsHit=[],struck=new Set();
 const at=(n,i)=>{
  const j=base.balls.findIndex(b=>b.n===n)*3;
  const f=frames[Math.max(0,Math.min(frames.length-1,i))];
  return world?[f[j]/10-25,f[j+1]/10-50]:[f[j],f[j+1]]
 };
 const marks=[];
 const cue=base.cue||0,three=base.carom&&base.balls.length===3;
 let cushions=0,firstObject,decided=false;
 const relaxed=!!shot.relaxed;
 const pace=relaxed?1.8:1;
 let end=frames.length,previous=-10;
 for(const e of events){
  const t=world?(e.bankTime??e.railTurn?.t??e.pocketTime??e.hitTime??e.s/10):e.t*60,kind=world?e.t:e.type,n=world?number(e.b):e.n;
  if(!Number.isFinite(t))continue;
  if(kind==='rail'||kind==='cush')rails.add(n);
  let mark;
  if(kind==='rail'||kind==='cush'||kind==='hit'||kind==='land'){
   mark=contactPoint(base,frames,e,world,track);
   if(mark){
    const rail=mark.kind==='rail';
    if(rail&&!base.carom)cushionsHit.push({...mark,n});
    const slot=world?e.b:base.balls.findIndex(ball=>ball.n===n);
    const from=kind==='hit'?(world?e.a:base.balls.findIndex(ball=>ball.n===e.from)):slot;
    // Match the judge’s event order even for a hit and rail on one tick.
    // A repeated contact with the first object does not end the attempt.
    if(three&&!decided&&kind==='hit'&&(slot===cue||from===cue)){
     const object=slot===cue?from:slot;
     if(firstObject==null)firstObject=object;
     else if(object!==firstObject)decided=true
    }
    const third=!!(three&&!decided&&rail&&slot===cue&&++cushions===3);
    if(mark.energy>.04||mark.reject||kind==='hit'&&mark.energy>0||third)marks.push({...mark,slot,from,third,...e.hitTime==null&&e.centres&&{centres:e.centres},life:third?(relaxed?36:24):rail?(relaxed?24:16):kind==='land'?(relaxed?19:13):(relaxed?15:9)})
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
  const entry=world&&!base.online&&frames.pocketEntries?.[e.b];
  const i=entry?t:Math.ceil(t),[u,w]=at(n,Math.ceil(t)-2);
  const [x,z]=entry?[entry.x/10-25,entry.z/10-50]:at(n,i);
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
  pots.push({clean,length:0,n,t:i,cx,cz,r,angle:Math.atan2(dz,dx),bank:cushionsHit.some(m=>m.n===n&&scoringRail(m,{cx,cz})),turn:Math.sign(tangent)*bend*4.6,duration});
  end=Math.max(end,Math.ceil(i+duration))
 }
 // Rank only a continuous opening chain. Never change the solver order.
 // Use unclamped speeds so two bright contacts can still be compared.
 if(!base.carom&&base.shots===0&&(base.rule===8||base.rule===9)&&
    marks[0]?.from===cue&&marks[0].kind==='hit'){
  const start=marks[0].t;
  let count=0;
  while(count<marks.length&&marks[count].kind==='hit'&&marks[count].t-start<=.042*60+1e-9)count++;
  if(count>2){
   marks[0].rackPriority=Number.MAX_VALUE;
   const hits=contacts.filter(hit=>hit.mark?.energy>0);
   for(let i=1;i<count;i++)marks[i].rackPriority=hits[i].v
  }
 }
 const targets=new Set();
 const scoreHit=base.carom&&shot.scored&&contacts.find(h=>{
  if(h.a!==cue&&h.n!==cue)return false;
  targets.add(h.a===cue?h.n:h.a);
  return targets.size===2
 });
 // The replay, audience and live close-up must agree on the deciding pot.
 // Keep later drops on the full tape and always give a scratch priority.
 const credited=scoringPots(shot,pots),count=credited.length;
 const multi=count>1?credited:null;
 const pot=pots.find(p=>!p.n)??pots.find(p=>p.n===shot.winning)??credited.at(-1)??pots.findLast(p=>p.n);
 const hit=scoreHit||contacts.findLast(h=>!pot||h.t<=pot.t&&(h.a===pot.n||h.n===pot.n));
 // Select at most one accent, once per live shot. Replays use this same decision.
 const impulse=impulsePlan(shot,marks);
 const path=count===1&&!base.online&&!shot.demo?scoringPath(shot,pot,contacts,cushionsHit,at,impulse):null;
 let reel=null,accent='';
 const roll=shot.lottery??1;
 // One rare slot per eligible shot, even on a clean long bank.
 const rare=roll<.04;
 if(hit||pot){
  const t=pot?.t??hit.t,n=scoreHit?cue:pot?.n??hit.n;
  const begin=Math.max(0,Math.floor(t)-62);
  const entry=pot&&world&&!base.online&&frames.pocketEntries?.[base.balls.findIndex(b=>b.n===n)];
  const [x,z]=entry?[entry.x/10-25,entry.z/10-50]:at(n,Math.floor(t));
  const [u,w]=at(n,Math.max(0,Math.floor(t)-10));
  const start=hit&&at(n,Math.floor(hit.t));
  const long=pot&&start&&Math.hypot(x-start[0],z-start[1])>35;
  const combo=pot&&hit&&hit.a!==0&&hit.n!==0;
  const bank=pot?.bank;
  const lucky=pot&&(count>1||contacts.filter(h=>h.t<t).length>=3);
  const title=pots.some(p=>!p.n)?'':lucky?'와, 저게 들어가?!':combo?'두 공을 이어서!':bank?'쿠션 타고 쏙!':long?'저 거리에서?!':base.carom&&contacts.length>1?'한 번 더 맞았어!':hit?.v>150?'와, 저 파워!':'';
  if(base.carom){
   if(scoreHit&&roll<.38){
    accent=roll<.12?'fire':roll<.22?'spark':roll<.32?(base.balls.length===3?'lightning':'rings'):'crowd';
    end=Math.max(end,Math.ceil(t+26*pace));
    if(accent==='spark'){
     sparks.length=0;
     if(hit.mark)sparks.push({...hit.mark,energy:1})
    }
   }
  }else if(shot.winning){
   // Leave the deciding ball unobstructed even if a second ball drops later.
   accent=''
  }else if(pot&&!n){
   if(rare)accent='void'
  }else if(shot.scored===false||shot.foul||shot.lost||pot&&shot.scored&&!count){
   // Keep the replay camera and pocket motion on a turnover or foul.
   // Never present a potted ball as a success solely because it sank.
   accent=''
  }else if(multi){
   // One celebration, once the last credited ball has reached the pocket.
   // Fit it inside the existing tape, including when the shot ends early.
   if(!base.online&&!shot.demo)accent=count===2?'twin':'salvo'
  }else if(path){
   accent=path.kind;
  }else if(pot){
   if(rare&&(combo||lucky||long||bank))accent='ufo';
   else if(rare&&pot.clean)accent='chick';
   else if(title&&roll<.21)accent='meteor';
   else if(title&&roll<.38)accent='crowd';
   else if(pot.clean&&roll<.155)accent='ripple';
   else if(pot.clean&&roll<.22)accent='burst'
  }else if(title&&roll<.24)accent='crowd';
  else if(sparks.length&&roll<.25)accent='spark';
  if(pot){
   if(['void','ufo','chick'].includes(accent)){
    pot.trick=accent;pot.length=relaxed?(accent==='void'?276:324):accent==='void'?168:192
   }
   if(accent==='ripple'||accent==='meteor'){pot.length=36*pace}
   if(accent==='burst'){pot.burst=true;pot.length=pot.duration+17*pace}
   end=Math.max(end,Math.ceil(t+pot.length))
  }
  const finish=Math.min(end,Math.ceil(t)+(pot?.length|| (pot?44:36)));
  const call=count===2?'한 번에 두 공!':count===3?'한 번에 세 공!':'한 번에 '+count+'개 성공!';
  reel={begin,finish,n,t,x,z,count,bearing:Math.atan2(x-u,z-w),title:multi?call:accent==='crowd'?title:''}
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
 const data={finish,pace,multi,credited,path,jump:jumpPass(shot),impulse,marks,pots,sparks,end,reel,accent,frames,world,cue,scored:shot.scored,targets:[...targets]};
 data.pockets=pocketOutcomes(shot,data);
 store.set(frames,data);return data
}
export function decorate(state,data,t,arcade,reduced,deferAward=false){
 const particles=[],flares=[],pace=data.pace||1;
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
   const q=(age-p.duration*.68)/(22*pace);
   if(q>=0&&q<1){
    b.out=true;
    if(q<.65)flares.push({x:p.cx,z:p.cz,q:q/.65});
    spray(particles,p.cx,p.cz,q,p.n,1)
   }
  }
 }
 if(arcade&&!reduced)for(const e of data.sparks){
  const q=(t-e.t)/(14*pace);
  if(q>=0&&q<1){
   if(q<.55)flares.push({x:e.x,z:e.z,q:q/.55,energy:e.energy});
   spray(particles,e.x,e.z,q,0,e.energy)
  }
 }
 state.flares=flares.slice(0,4);state.particles=particles;
 if(arcade&&!reduced&&data.reel){
  const {accent,reel,targets,cue}=data,age=(t-reel.t)/pace;
  if((accent==='fire'||accent==='lightning')&&age>=-36&&age<8){
   const ball=state.balls[cue];
   trail(state,data,t,ball,cue,accent==='lightning',Math.min(1,(age+36)/7,(8-age)/8))
  }
  if(!deferAward&&data.path&&t>=reel.t){
   const span=Math.min(44*pace,data.end-reel.t);
   if(t<reel.t+span){
    lightPath(state,data.path,(t-reel.t)/span);
    state.pathLight=true
   }
  }
  if(!deferAward&&(accent==='twin'||accent==='salvo')){
   const span=Math.min(38*pace,data.end-reel.t),q=(t-reel.t)/span;
   if(q>=0&&q<1)multiBurst(state,data.multi,q)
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
// Two comet trails converge just inside the scoring rail. On longer runs,
// launch three small bursts in sequence. One local glint, no screen flash.
function multiBurst({particles,flares},pots,q){
 const p=pots.at(-1),a=Math.atan2(-p.cz,-p.cx);
 const dx=Math.cos(a),dz=Math.sin(a);
 const x=p.cx+dx*4.5,z=p.cz+dz*4.5;
 function mote(u,v,h,size,angle,light){
  particles.push({x:x+dx*u-dz*v,z:z+dz*u+dx*v,y:h,size,angle:angle+a,n:0,light})
 }
 if(pots.length===2){
  for(const side of [-1,1])for(let i=0;i<14;i++){
   const t=(q-i*.018)/.57;
   if(t<0||t>1)continue;
   const v=side*(1-t)*Math.sin(2.4*t+.48)*3.6;
   mote(-3.8*(1-t),v,1+2.3*t+.9*Math.sin(t*Math.PI),
    (1-i/14)*.88,side*(.9-1.65*t),i===0?0:side===1?3:1)
  }
 }
 const twin=pots.length===2;
 for(let i=0;i<(twin?1:3);i++){
  const t=twin?(q-.55)/.45:(q-.16*i)/.68;
  if(t<0||t>=1)continue;
  const u=twin?0:i===1?1.8:0,v=twin?0:(i-1)*2.3;
  if(t<.45)flares.push({x:x+u*dx-v*dz,z:z+u*dz+v*dx,q:t/.45,energy:.76});
  for(let j=0;j<16;j++){
   const theta=j*Math.PI/8+i*1.3,r=(.3+3.3*t)*(j%2?.65:1);
   mote(u+r*Math.cos(theta),v+r*Math.sin(theta),1.3+(1-t)*2+6*t*(1-t),
    (1-t)*.94,theta,j%4===0?0:twin?1:[3,1,2][i])
  }
 }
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
export function cinema(state,shot,t,cut,fire,read=timeline){
 const r=shot.reel?.flight?shot.reel:read(shot).reel;
 if(r.flight){
  const u=clamp((t-r.begin)/Math.max(1,r.finish-r.begin));
  const p=r.flight,ball=state.balls[shot.base.cue||0];
  const follow=.62*clamp((t-p.t+8)/16);
  state.flightReplay=true;
  state.shotView={x:p.x+(ball.x-p.x)*follow,z:p.z+(ball.z-p.z)*follow,
   bearing:p.bearing,cut,phase:u*u*(3-2*u),flight:true};
  return
 }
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
 if(read(shot).pots.some(p=>p.n===r.n)){
  x+=(r.x-x)*lock;z+=(r.z-z)*lock
 }
 const follow=cut===1?.55*(1-lock):1;
 state.shotView={x:r.x+(x-r.x)*follow,z:r.z+(z-r.z)*follow,bearing:r.bearing+(ease-.5)*(cut===1?-.48:cut===2?.64:.25),cut,phase:ease};
 if(!fire||cut!==0||ball.out||ball.drop||read(shot).accent||shot.base.carom&&!shot.scored)return;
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

// One pass per stroke, 4x slow for 8 frames. Audio, animation and the
// event cursor all consume the same monotonic time. Never alter the tape.
export function passTime(t,pass){
 if(!pass)return t;
 const begin=pass.t-4;
 return t<=begin?t:t<begin+32?begin+(t-begin)/4:t-24
}
