import {potential,chargeColor,chalkPoint} from './energy.mjs?v=5';
export {chargeColor};
export function envelope(force){
 const p=Math.min(1,Math.max(0,force||0));
 return {p,count:p?Math.ceil(2+34*p*p):0,speed:1.6+7.8*p,
  radius:.28+1.36*p,glow:.08+.74*p*p,dust:p?Math.ceil(5+48*p*p):0,max:p===1}
}
import {tipPoint} from './bridge.mjs?v=1';
export {tipPoint};
export function plume([side=0,top=0,lift=0],age,p){
 // The first grains leave after 15 ms. Rotate the fan toward the side
 // of the strike, more sharply as the cue is raised for a masse shot.
 const t=Math.min(1,Math.max(0,(age*17-.9)/16.1)),u=t*(2-t);
 const slip=lift>0&&lift<8&&top<-.90001;
 return {t,u,sweep:slip?(side<0?-1:1)*1.18:side*(.48+lift/65*u),
  rise:top*(.44+.89*p),width:slip?.23:1,span:(.4+3.2*p)*u}
}
// Accumulate motion only while charging. Multiplying page uptime by
// the latest speed made even a one-percent change teleport the spiral.
export function chargeMotion(){
 let last,spin=0,flow=0,grain=0;
 return s=>{
  if(!s.charge){last=undefined;spin=flow=grain=0;return}
  const level=potential(s.charge),t=s.pulse;
  const dt=t-last;
  last=t;
  if(dt>0&&dt<=.25){
   const step=dt*level.speed;
   spin+=step;flow+=step*(level.max?.145:.088);grain+=dt*(1.8+3*level.p)
  }
  return {level,spin,flow,grain}
 }
}
// Local shaft coordinates. Both the reflections and the current travel from
// the grip (+Y) to the striking end. Angles depend on time, never on the
// number of animation frames or any random source used by the game.
export function strands(level,time,lead,compression,emit,spin=time*level.speed){
 const {phase,p,light,winding,current,max,spark}=level;
 if(!winding&&!current&&!spark)return;
 const twopi=2*Math.PI,gate=1-.46*compression;
 if(winding){
  // Keep the leading spiral attached when the second strand appears.
  // Use the current pull directly so releasing it reverses the change.
  const turns=2+.65*Math.max(0,Math.min(1,(p-.4)/.4)),arms=phase===4?2:1;
  for(let j=0;j<arms;j++){
   const fade=Math.max(0,Math.min(1,j?(p-.6)/.10:(p-.4)/.05));
   const width=fade*fade*(3-2*fade);
   for(let i=0;i<=36;i++){
    const u=i/36,r=(.34+(.4+p*.66)*Math.sin(u*Math.PI))*gate;
    const a=spin+u*turns*twopi+j*Math.PI;
    emit(i===0,Math.sin(a)*r,.24+u*(7+11*p),Math.cos(a)*r,width*(.019+Math.sin(u*Math.PI)*.032),j?0xe1adff:light)
   }
  }
 }else if(spark){
  for(let j=0;j<14;j++){
   const age=(j*.61803+time*(1.8+.12*(j%5)))%1,a=j*2.4+spin*.31;
   const r=.45+age*(1.3+(j%3)*.46),y=(j*7.13)%16;
   for(let i=0;i<2;i++)emit(i===0,Math.sin(a)*(r+i*.22),y+(age+.12*i)*4,Math.cos(a)*(r+i*.22),.05*(1.1-age),j%3?0xff9430:0xffed9c)
  }
 }else{
  const clock=time*(max?1.85:1.32);
  const front=1-clock%1,span=max?51:28;
  for(let j=0;j<(max?3:2);j++){
   const sweep=(front+j*.37)%1;
   const start=!max?sweep*(span-11):j?Math.max(0,sweep*(span-10)-7):-lead;
   const length=!max?10:!j?span+lead:Math.min(span-start,13+j*3);
   const count=max?(j?25:52):18;
   for(let i=0;i<=count;i++){
    const u=i/count,y=start+u*length,a=j*2.09+y*.69+time*7+.46*Math.sin(i*431+time*29+j);
    const pulse=Math.max(0,1-Math.abs(sweep*span-y)/10);
    const r=(.39+.46*Math.sin(u*Math.PI)+.41*pulse+.46*Math.sin(i*63+time*35+j))*gate*Math.min(1,u*8);
    const x=r*Math.sin(a),z=r*Math.cos(a);
    const w=(max?.046:.032)+pulse*.044;
    const hue=j===0?max?0xbaffff:0x9aedff:j===1?0x41cfff:0x9c8eff;
    emit(i===0,x,y,z,w,hue);
    if(i>0&&i<count&&i%8===3){
     // Detach the branch then resume the old point, avoiding a long diagonal.
     const sign=i%3===0?-1:1;
     emit(false,x+sign*.6,y-.51,z+.5,w*.74,hue);
     emit(false,x+sign*.36,y-.87,z+.7,w*.54,hue);
     emit(false,x+sign*1.15,y-1.64,z+.45,w*.35,hue);
     emit(true,x,y,z,w,hue)
    }
   }
  }
 }
}

export function cueFX(T,scene,stick,texture){
 const mist=texture(96,96,g=>{
  const f=g.createRadialGradient(48,48,0,48,48,48);
  for(const [p,v] of [[0,1],[.12,.86],[.32,.37],[.64,.085],[1,0]])f.addColorStop(p,'rgba(255,255,255,'+v+')');
  g.fillStyle=f;g.fillRect(0,0,96,96)
 });
 const halo=new T.Sprite(new T.SpriteMaterial({map:mist,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
 stick.add(halo);halo.position.y=.12;
 const contactGlow=halo.clone();contactGlow.material=halo.material.clone();scene.add(contactGlow);
 const wave=new T.Mesh(new T.RingGeometry(.93,1,64),new T.MeshBasicMaterial({
  color:0xa8f4ff,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide
 }));
 wave.rotation.x=-Math.PI/2;scene.add(wave);
 const beads=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending}),56);
 const arc=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,5),new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending}),152);
 const pose=new T.Object3D(),color=new T.Color(),up=new T.Vector3(0,1,0),prev=new T.Vector3(),next=new T.Vector3(),delta=new T.Vector3();
 for(const m of [beads,arc]){stick.add(m);m.frustumCulled=false}
 const dust=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:mist,transparent:true,depthWrite:false}),56);
 dust.frustumCulled=false;scene.add(dust);
 let warmed=false;
 const set=(m,i,c)=>{pose.updateMatrix();m.setMatrixAt(i,pose.matrix);m.setColorAt(i,color.setHex(c))};
 const finish=(m,n)=>{m.count=n;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true};
 return function draw(s,camera,motion){
  halo.visible=beads.visible=arc.visible=dust.visible=wave.visible=contactGlow.visible=false;
  if(!warmed&&stick.visible&&!s.charge&&!s.chalk){
   // Some mobile drivers link the instance-colour and sprite variants only
   // on a real draw. Submit transparent, sub-pixel primitives once at entry.
   warmed=true;
   if(!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
    pose.scale.setScalar(.00001);
    for(const m of [beads,dust,arc]){
     m.visible=true;m.material.opacity=0;set(m,0,0xffffff);finish(m,1)
    }
    halo.visible=wave.visible=true;
    halo.material.opacity=wave.material.opacity=0;
    halo.scale.setScalar(.00001)
   }
  }
  if(s.charge&&stick.visible){
   const {level,spin,flow}=motion,t=s.pulse;
   const {p,phase,light,particles,max,winding,current,spark}=level;
   const {radius,glow}=envelope(p);
   const tight=Math.min(1,(s.wind||0)*1.55);
   const surge=max?Math.max(0,1-(s.fullAge??1)/.29)**2:0;
   halo.visible=true;
   halo.material.color.setHex(light);
   const c=s.balls[s.cue||0];
   if(phase>=3){
    contactGlow.visible=true;contactGlow.position.set(c.x,1.08,c.z);
    contactGlow.material.color.setHex(max?0x39dfff:light);
    contactGlow.material.opacity=glow*(max?.47+surge*.26:.24);
    contactGlow.scale.setScalar(2.3+4.3*p+3*surge)
   }
   halo.material.opacity=(phase===1?.55:.37+glow*.73)*(.94+.06*Math.sin(spin));
   halo.scale.setScalar((1.43+5*p)*(max?1.39+surge*.87:1)*(1-.31*tight));
   beads.visible=particles>0;
   beads.material.opacity=.47+p*.49;
   for(let i=0;i<particles;i++){
    const u=1-((i*.618034+flow)%1);
    const a=i*2.4+spin+u*(winding?11:4);
    const r=(.24+radius*u*(phase===2?3.2:max?2.15:spark?1.38:1))*(1-.55*tight);
    pose.position.set(Math.sin(a)*r,.08+u*(phase===2?3.4:level.reach)*(1-.43*tight),Math.cos(a)*r);
    pose.rotation.set(a,0,.28*Math.sin(a));pose.scale.setScalar((.046+.067*p)*(1.26-u*.6));pose.scale.y*=max?3:spark?2.4:1.55;
    set(beads,i,max?(i%3?0x60dfff:0xf1ffff):(i%3?light:0xffefec))
   }
   if(particles)finish(beads,particles);
   if(winding||current||spark){
    arc.visible=true;arc.material.opacity=max?1:current?.84:spark?.97:.62;
    let n=0;
    const lead=max?Math.max(0,Math.min(10,stick.position.distanceTo(contactGlow.position)-1.1)):0;
    strands(level,t,lead,tight,(start,x,y,z,w,hue)=>{
     next.set(x,y,z);
     if(!start){
      delta.subVectors(next,prev);pose.position.lerpVectors(prev,next,.5);
      pose.scale.set(w,delta.length()+.025,w);pose.quaternion.setFromUnitVectors(up,delta.normalize());
      set(arc,n++,hue)
     }
     prev.copy(next)
    },spin);
    finish(arc,n)
   }
  }
  if(s.chalk){
   const cloud=strikeCloud(s.chalk);
   if(!cloud)return;
   const {origin,flash,tip,max,p,waveRadius,waveOpacity,opacity,n}=cloud;
   if(flash>0){
    contactGlow.visible=true;
    contactGlow.position.set(tip.x,tip.h,tip.z);
    contactGlow.material.color.setHex(max?0xd4ffff:0xfff3cb);
    contactGlow.material.opacity=flash;
    contactGlow.scale.setScalar(1.65+2.8*p)
   }
   if(waveOpacity){
    wave.visible=true;wave.position.set(origin.x,.065,origin.z);
    wave.material.color.setHex(max?0x71edff:chargeColor(p));
    wave.scale.setScalar(waveRadius);
    wave.material.opacity=waveOpacity
   }
   dust.visible=true;dust.material.opacity=opacity;
   pose.quaternion.copy(camera.quaternion);
   grains(cloud,n,(i,x,y,z,size)=>{
    pose.position.set(x,y,z);
    pose.scale.setScalar(size);
    set(dust,i,i%4===0?0x689cde:max?0xc6f6ff:0xb1daff)
   });
   finish(dust,n)
  }
 }
}

// Both views use the shot clock, including paused and scrubbed replays.
// At 60 Hz the powder starts at 15 ms and the brief glint at 30 ms.
export function strikeCloud({origin,angle,power,contact,age,embedded}){
 const {dust:n,p,max}=envelope(power),fan=plume(contact,age,p);
 const {t,u}=fan;
 if(!n||!t||t>=1)return null;
 const phase=(age*17-1.8)/5.1;
 const flash=phase>0&&phase<1?(.12+.58*p)*Math.sin(Math.PI*phase)**2:0;
 const waveOpacity=p>.38&&phase>=0&&age<.72?p*p*(1-age/.72)**2:0;
 return {origin,angle,age,tip:chalkPoint(origin,angle,contact,embedded),p,max,n,fan,flash,
  waveRadius:1.14+(max?9:6)*p*u,waveOpacity,opacity:(.34+.65*p)*(1-t)**1.45}
}
function grains({age,angle,tip,p,fan},count,emit){
 const {x,h,z}=tip,{u,t,sweep,width,rise,span}=fan,sn=Math.sin(angle),cs=Math.cos(angle);
 for(let i=0;i<count;i++){
  const a=i*2.39996,r=span*(.25+(i*17%29)/34);
  const left=(Math.sin(a)*width+sweep)*r,back=(.25+Math.cos(a)*.68)*r;
  const height=h+u*((.4+p*2.6)*((i*37%53)/53)+rise)-t*t*1.3;
  const size=(i%4?.26:1.08)*(.55+p)*(1+age*.95);
  emit(i,x+cs*left-sn*back,Math.max(.1,height),z+sn*left+cs*back,size)
 }
}

// Share the 3D pull clock and strand geometry. Batch each strand into a
// single canvas stroke and let the shaft and balls occlude it afterwards.
export function flatCharge(g,x,z,tip,s,motion){
 if(!motion)return;
 const {level,spin,flow}=motion;
 const {p,phase,light,max,particles}=level;
 const ink='#'+light.toString(16).padStart(6,'0');
 const tight=Math.min(1,(s.wind||0)*1.55);
 const surge=max?Math.max(0,1-(s.fullAge??1)/.29)**2:0;
 const flat=Math.hypot(tip.dx,tip.dz);
 if(!flat)return;
 g.save();g.translate(x,z);
 // +Y runs from the tip to the grip. Foreshorten length, not width.
 g.rotate(Math.atan2(-tip.dx,tip.dz));
 g.fillStyle=ink;g.globalAlpha=.58;
 g.beginPath();g.arc(0,0,.29+p*.68+.3*surge,0,2*Math.PI);g.fill();
 if(particles){
  const count=Math.min(10,particles);
  g.globalAlpha=.48+.48*p;g.beginPath();
  for(let i=0;i<count;i++){
   const u=1-((i*.618034+flow)%1);
   const a=i*2.4+spin+u*(level.winding?11:4);
   const dx=Math.sin(a)*(.25+u*(phase===2?1.7:1.25+p))*(1-.55*tight);
   const y=(.18+u*(phase===2?3.4:level.reach)*(1-.43*tight))*flat;
   const r=(.084+.064*p)*(1.26-u*.6);
   g.moveTo(dx+r,y);g.arc(dx,y,r,0,2*Math.PI)
  }
  g.fill()
 }
 if(level.winding||level.spark||level.current){
  let color=null,arm=0;
  g.globalAlpha=max?1:.94;
  strands(level,s.pulse,0,tight,(start,dx,along,_depth,_width,hue)=>{
   // MAX travels 51 units in 3D. The overhead cue ends at 30.
   const y=Math.max(0,along)*flat*(max?30/51:1);
   if(level.spark)hue=0xffcc64;
   if(color!==hue){
    if(color!==null)g.stroke();
    if(level.winding){
     const fade=Math.min(1,Math.max(0,arm++?(p-.6)/.10:(p-.4)/.05));
     g.globalAlpha=.74*fade*fade*(3-2*fade)
    }
    color=hue;g.strokeStyle='#'+hue.toString(16).padStart(6,'0');
    g.lineWidth=max?.16:level.spark?.18:.126;g.beginPath()
   }
   if(start)g.moveTo(dx,y);else g.lineTo(dx,y)
  },spin);
  if(color!==null)g.stroke()
 }
 g.restore()
}

// The flat table samples at most fourteen grains, with no extra canvas or timer.
export function flatStrike(g,chalk,rotation){
 const cloud=strikeCloud(chalk);
 if(!cloud)return;
 const {origin,tip,flash,waveOpacity,waveRadius,opacity,max,p,n}=cloud;
 g.save();
 if(waveOpacity){
  g.globalAlpha=waveOpacity*.7;
  g.lineWidth=.12;g.strokeStyle=max?'#91ecff':'#'+chargeColor(p).toString(16).padStart(6,'0');
  g.beginPath();g.arc(origin.x,origin.z,waveRadius,0,2*Math.PI);g.stroke()
 }
 if(flash){
  const r=.68+1.28*p;
  const f=g.createRadialGradient(tip.x,tip.z,0,tip.x,tip.z,r);
  // Bake the flash into the stops. A translucent gradient combined
  // with a second canvas alpha can stall the first accelerated shot.
  f.addColorStop(0,(max?'rgba(226,255,255,':'rgba(255,247,221,')+flash+')');
  f.addColorStop(1,'#fffbe700');
  g.globalAlpha=1;g.fillStyle=f;
  g.beginPath();g.arc(tip.x,tip.z,r,0,2*Math.PI);g.fill()
 }
 g.globalAlpha=opacity;
 const sn=Math.sin(rotation),cs=Math.cos(rotation);
 // Keep existing grains when the player adds power. Changing the stride
 // at 15, 29 and 43 grains used to drop nearly half the visible cloud.
 grains(cloud,Math.min(n,Math.ceil(4+10*p)),(i,x,y,z,size)=>{
  const height=(y-tip.h)*.26;
  g.fillStyle=i%3===0?'#88b6e9':max?'#d7ffff':'#cce4ff';
  g.beginPath();g.arc(x-sn*height,z-cs*height,.06+.09*size,0,2*Math.PI);g.fill()
 });
 g.restore()
}
