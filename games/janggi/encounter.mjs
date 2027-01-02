import {ramp,mix,sides,colors,half,gold,brass,iron,steel,ivory,rod,runner,shield,rnd} from './miniatures.mjs?v=20270102-jg28';
import {guardContact,cartPose} from './cinema-time.mjs?v=20270102-jg29';
import {armor,walker,carrier,guardDrone,trooper} from './armor-column.mjs?v=20270102-jg28';
import {guardian,bulwark,blossom} from './guardians.mjs?v=20270102-jg29';
import {interceptor,rotorcraft,lightOf,pulse,crane,hull,enamel} from './expedition.mjs?v=20270102-jg28';
import {wheelTrail} from './effects.mjs?v=20270102-jg29';
const {PI,sin,cos,sqrt,hypot,min,max,atan2}=Math;
const tau=2*PI;
const sat=v=>min(1,max(0,v));
const wave=(t,a,b)=>sin(PI*ramp(t,a,b));
const color=(finish,team)=>finish==='cyber'?lightOf(team):finish==='jade'?0x80ffec:finish==='classic'?0xff9024:0xffcf77;
const flight={cyber:{C:14,R:10,H:22,A:14,K:24},jade:{C:13,R:9,H:19,A:6,K:9},plastic:{H:25,K:34},classic:{}};
const height=(finish,type)=>flight[finish][type]||0;
const momentum={cyber:16,plastic:17.92,jade:19,classic:24.11};
function body(scene,pose,finish,team,m,lite=false){
 const {type,t}=m;
 if(finish==='classic')return bulwark(scene,pose,team,m,lite);
 if(finish==='jade')return guardian(scene,pose,team,m,lite);
 if(type==='P')return trooper(scene,pose,team,m,finish);
 if(finish==='plastic'){
  if(type==='H'||type==='K'){
   rotorcraft(scene,pose,team,t,m.bank,lite);
   if(type==='K'){
    scene.put('axle',pose.move(-6,0,6).pitch(half).scale(.65,3.08,3.08),brass,.71);
    for(const s of sides)scene.put('box',pose.move(-4,5*s,-.89).scale(3.62,.14,.32),gold,.47,.13);
   }
   return;
  }
  return armor(scene,pose,team,type,m,lite);
 }
 if(type==='H'||type==='R')return interceptor(scene,pose,team,t,1+1.31*m.gait,lite,m.fold);
 if(type==='A')return guardDrone(scene,pose,team,m,lite);
 if(type==='E')return walker(scene,pose,team,m,lite);
 carrier(scene,pose,team,m,lite);
}

function impulse(scene,place,hue,u,power=1){
 if(u<0||u>=1)return;
 const r=power*(5.76+7.1*u);
 scene.puff(place,r*1.26,r*1.26,hue,1-u,3);
 scene.puff(place,r*2.24,r*.22,ivory,.84*(1-u));
 scene.puff(place,r*.53,r*.53,ivory,1-u);
}

// Barrel pivot and bore length in the local rig. All shots use a common
// direction at launch and a common mark at impact, at any board distance.
const pivots={
 plastic:{C:[1.13,0,12.23,19],E:[4.64,0,12.23,15.98],A:[0,5.94,16,8],H:[5.62,7.67,-2.74,1],K:[5.62,7.67,-2.74,1],P:[6,2,11,10]},
 cyber:{C:[3.77,0,1.36,19.05],K:[3.77,0,1.36,19.05],E:[-1.41,7.47,18.6,10.87],H:[9.2,3.41,0,1],A:[0,0,0,7.6]},
 classic:{C:[0,0,9.87,11.29],E:[0,0,19.68,12.81],K:[6,0,11,6.51],H:[6,0,27,6.51]},
 jade:{C:[8.64,0,2.45,12],H:[14,0,5,.5],E:[12.24,0,7.69,7.61],K:[0,0,10,5.81]}
};
const charges=(finish,type)=>type==='R'||(type==='P'&&finish!=='plastic')||type==='A'&&(finish==='classic'||finish==='jade');
const trigger=type=>type==='P'?.482:.312;
const fire=(type,j)=>trigger(type)-.027*j;
const land=j=>.57-.027*j;
function nozzle(finish,type,take,j){
 const [x,y,z,l]=pivots[finish][type];
 return [x,y?(j%2?-y:y):take===2&&j?2.1*(j===1?-1:1):0,z,l];
}

export function formation(finish,type,dist,radius,t,take=0){
 const ram=type==='R',rush=charges(finish,type),lift=height(finish,type);
 const waveIn=wave(t,.129,.57);
 const launch=trigger(type);
 const recovery=ramp(t,.57,.762);
 const kick=rush?wave(t,.564,.64):ramp(t,launch,launch+.018)*(1-ramp(t,launch+.018,launch+.124));
 const charge=rush?ramp(t,.334,.57)*(1-recovery):ramp(t,.138,launch)*(1-ramp(t,launch,launch+.069));
 const drift=ramp(t,.385,.775);
 let x=0,y=0,z=lift,run=0,yaw=0,bank=0,tilt=0,aim=0;
 if(ram){
  const slide=cartPose(t,dist,take,radius);
  x=slide.x+32.2-momentum[finish];y=slide.y;yaw=slide.yaw;run=slide.distance;
  bank=-1.35*slide.yaw;
  if(lift){
   z+=waveIn*(take===2?14:6.91)+1.2*sin(31*t);
   tilt=-.133*waveIn;
  }
 }else if(rush){
  const reach=type==='P'?(finish==='cyber'?23:29):19;
  const length=max(59,dist-.66*radius-reach);
  const travel=sat((t-.145)/.425);
  run=length*(take===2?travel**2:travel**2*(2-travel));
  x=dist-.66*radius-reach-length+run+3.14*recovery;
  y=take===1?waveIn*9.13:0;
  yaw=-.37*waveIn*(take===1?1:0);
  z+=waveIn*(take===2?17:finish==='cyber'?10:0);
  tilt=take===2?.46*cos(PI*travel)*waveIn:0;
 }else{
  const [pivot,,high]=pivots[finish][type];
  const offset=type==='K'?88:type==='P'?51:79;
  const late=ramp(t,launch,.704);
  const runup=type==='P'?29:type==='H'?32:type==='E'?19:11;
  const enter=ramp(t,.098,launch-.054);
  run=runup*enter+(type==='H'?43:10)*late;
  x=dist-max(offset,dist*.931)-runup+run;
  if(lift){
   z+=(take===1?17:8)*(1-enter)+late*(type==='K'?-10:16);
   const flank=take===1?1:take===2?-1:0;
   y=flank*(17*(1-enter)-20*late);
   bank=flank*(.622*(1-enter)+.71*late);
   if(type==='H')bank+=take===1&&finish==='cyber'?tau*ramp(t,.344,.71):wave(t,.331,.672)*(take===1?1.14:.44);
   if(finish==='plastic')bank*=.173;
   yaw=-.43*flank*(1-enter)+.53*late;
  }
  const up=take===1?.686:take===2?.185:.054;
  aim=atan2(8.86-(z+high),max(26,dist-x-pivot))+up;
  // Avoid a muzzle poking through a low board at short range.
  aim=max(-.241,min(.92,aim));
  if(take===1&&type==='E')yaw+=2.19*(1-enter);
 }
 return {x,y,z,run,yaw,bank,tilt,aim,kick,charge,t,take,type,
  spin:(take===1?.514:-.254)*(1-ramp(t,.14,.244)),
  gait:ramp(t,.136,.198)*(1-ramp(t,.53,.622)),fold:waveIn*(take===1?.47:.11)};
}

// The projectile inherits the tangent at the muzzle, including the muzzle
// height above the board. Its terminal point is the face of the actual counter.
export function shotPath(finish,type,take,dist,radius,t,j=0){
 const release=fire(type,j);
 const m=formation(finish,type,dist,radius,release,take);
 const u=sat((t-release)/(land(j)-release));
 const [pivot,dy,h,bore]=nozzle(finish,type,take,j);
 const start=m.x+pivot+cos(m.aim)*bore;
 const initial=m.z+h+sin(m.aim)*bore;
 const across=m.y+dy;
 const end=.49*radius+1.22;
 const dx=dist-start,dz=end-initial;
 const rise=dx*Math.tan(m.aim);
 const bend=take===2?j===1?11:j===2?-11:0:take===1?6:0;
 const x=start+dx*u,y=across*(1-u*u)+4*bend*u*u*(1-u);
 const z=initial+rise*u+(dz-rise)*u*u;
 const slope=-2*u*across+4*bend*u*(2-3*u);
 return {x,y,z,u,release,land:land(j),yaw:atan2(slope,dx),pitch:atan2(rise+2*(dz-rise)*u,hypot(dx,slope))};
}

function bolt(scene,p,team,finish,type,u,lite=false){
 const {put}=scene,hue=color(finish,team);
 if(finish==='plastic'){
  if(type==='C'||type==='E'){
   put('axle',p.move(-1.91).scale(2.7,1.32,1.32),olive,.41);
   put('prism',p.move(.72).scale(2.22,1.33,1.33),alloy,.64);
   put('axle',p.move(-3.68).scale(.446,1.42,1.42),gold,.63);
  }else{
   put('axle',p.move(-1.46).scale(4.37,.89,.89),enamel,.67);
   put('spike',p.move(3.57).scale(1.57,.876,.876),team,.31,.23);
   put('axle',p.move(-3.68).scale(.51,1,1),team,.36,.21);
   for(let i=0;i<4;i++){
    const wing=p.roll(i*half).move(-4.6,1.16).yaw(-.38);
    put('skiff',wing.scale(2.28,1.71,.24),alloy,.64);
   }
   put('spike',p.move(-8.61).pitch(PI).scale(4,1.13,1.13),0xff8426,.34,.93);
  }
  scene.puff(p.at(-5.46),5.67,5.67,hue,.76);
 }else if(finish==='classic'){
  if(type==='C'){
   put('ball',p.scale(3.148),iron,.83);
   put('hoop',p.roll(u*4).pitch(.7+u).scale(7.2,3.26,3.26),brass,.69);
   scene.puff(p.at(-4.67),12.31,10.38,hue,.82);
  }else{
   put('shaft',p.move(-4.11).scale(8.6,.34,.34),brass,.72);
   put('spike',p.move(4.03).scale(2.71,1.31,.73),steel,.77);
   put('prism',p.move(-11.01).scale(2.91,1.35,.53),team,.39,.26);
   scene.puff(p.at(-1.19),4.21,4.33,hue,.82);
  }
 }else{
  const water=finish==='jade';
  const size=water?3.46:2.87;
  put('ball',p.scale(size),hue,.58,.89);
  for(const s of sides){
   const ring=p.roll(tau*u*s).pitch(.72*s+u*3.41);
   put('hoop',ring.scale(4.51,size*1.59,size*1.59),water?gold:team,.53,.92);
  }
  put('spike',p.move(-7.33).pitch(PI).scale(8.79,1.87,1.87),hue,.14,1.27,.81);
  scene.puff(p.p,13.78,13.78,hue,.87);
  if(!lite)scene.puff(p.p,20,1.45,hue,.76);
 }
}
const olive=0x475035,alloy=0x74888c;
function ordnance(scene,path,finish,type,take,dist,radius,t,team,target){
 let track;
 const duel=type==='C'&&target==='C',n=take===2?3:1;
 const hue=color(finish,team);
 for(let j=0;j<n;j++){
  const sample=v=>shotPath(finish,type,take,dist,radius,v,j);
  const f=sample(t);
  if(!j)track=f;
  if(t<f.release||t>=f.land+.068)continue;
  const burst=(t-f.release)/.071;
  if(burst<1){
   const a=sample(f.release);
   impulse(scene,path.at(a.x,a.y,a.z),hue,burst,1.61);
   if(finish!=='cyber')for(let k=0;k<13;k++){
    const r=(3+7*burst)*(.72+rnd(k)*.62);
    const pt=path.at(a.x+burst*18*rnd(k),a.y+15*burst*(rnd(k+40)-.5),a.z+burst*(4+13*rnd(k+13)));
    scene.puff(pt,r,r,finish==='jade'?0xb5fff0:0xd7ba8f,.68*(1-burst),1,k+.31*burst);
   }
  }
  if(f.u<1){
   const tip=path.move(f.x,f.y,f.z).yaw(f.yaw).pitch(f.pitch);
   bolt(scene,j?tip.scale(.71):tip,team,finish,type,f.u);
  }
  const length=j?11:24;
  for(let k=1;k<=length;k++){
   const h=k/length,dt=h*.104;
   if(t-dt<f.release||t-dt>=f.land)continue;
   const o=sample(t-dt),cloud=finish==='plastic'||finish==='classic';
   const r=(1+3.71*h)*(.64+.53*rnd(k+j*44));
   const pt=path.at(o.x,o.y+2.87*(rnd(k+7)-.5)*h,o.z+3.61*h*rnd(k+64));
   scene.puff(pt,r*1.39,r,cloud&&k>6?0xe3d9c6:hue,.84*(1-h),cloud&&k>4?1:0,h);
  }
  if(j&&t>f.land)impulse(scene,path.at(dist,0,9),hue,(t-f.land)/.068,1.37);
 }
 if(duel&&t>.335&&t<.535){
  const mid=shotPath(finish,type,take,dist,radius,.451);
  const u=ramp(t,.335,.451),x=mix(dist-7,mid.x,u);
  const z=mix(14,mid.z,u)+3.99*sin(PI*u);
  if(t<.451)bolt(scene,path.move(x,u*mid.y,z).yaw(PI).scale(.82),team===colors.c?colors.h:colors.c,finish,type,u,true);
  impulse(scene,path.at(mid.x,mid.y,mid.z),hue,(t-.451)/.084,1.82);
 }
 return track;
}
function wall(scene,p,team,finish,t,amount){
 if(amount<.007)return;
 if(finish==='jade')blossom(scene,p.pitch(half).scale(.93*amount),team,t,true);
 else if(finish==='classic')shield(scene,p.scale(amount*1.22),team,amount);
 else if(finish==='plastic'){
  const plate=p.scale(amount);
  scene.put('box',plate.scale(.89,7.11,8.13),hull,.51);
  scene.put('box',plate.move(.96).scale(.26,6.23,7.61),team,.41,.15);
  scene.put('box',plate.move(1.29,0,3.85).scale(.13,4.82,1.02),blackout,.71);
  for(const s of sides)scene.put('box',plate.move(1.32,0,-2.11).roll(.78*s).scale(.18,2.62,.31),ivory,.51);
 }else{
  const plate=p.roll(t*3.86).scale(amount);
  scene.put('axle',plate.scale(.39,10.01,10.01),team,.31,.39,.45);
  scene.put('hoop',plate.scale(7.21,10.81,10.81),lightOf(team),.28,1.1);
  for(let j=0;j<6;j++)scene.put('box',plate.roll(j*PI/3).move(.392,7.97).scale(.39,.47,4.62),enamel,.23,.66);
 }
}
const blackout=0x10223a;
function rebuttal(scene,path,finish,motion,dist,radius,t,team){
 const {type,target,take,reaction}=motion.film;
 const counter=target||'P',hue=color(finish,team);
 const large=['C','E','R'].includes(type);
 const exit=ramp(t,.562,.735),inward=ramp(t,.21,.353);
 const alpha=inward*(1-ramp(t,.627,.786));
 if(alpha<.008)return;
 // The victim visibly anticipates the incoming piece: dodge distance,
 // take-off, turning radius and retreat depend on both silhouettes.
 const person=counter==='P';
 const veer=counter==='H'?1.34:counter==='R'?1.19:counter==='E'?.69:counter==='C'?.49:1;
 const panic=ramp(t,.295,.469);
 const escape=reaction===0,brace=reaction===1,dive=reaction===2;
 const react=wave(t,.305,.577);
 const run=ramp(t,.379,.661)*(escape?28.42:dive?14.36:0)*veer;
 const y=(take===1?-1:1)*(dive?18:escape?7:1)*ramp(t,.375,.581);
 const face=escape?PI*(1-panic):PI+(dive?-.89:.133)*react;
 const lift=height(finish,counter);
 const flight=wave(t,.562,.822);
 const dst=dist+run+(exit*(large?33.14:25));
 const adapt=height(finish,counter)>0?3.62:0;
 const base=.49*radius+1.48;
 const hop=dive?12.39*wave(t,.38,.594)*veer:0;
 const rise=base*(1-ramp(run,10,29.4))+lift*.66+hop+flight*(large?23.6:15.28);
 const foe=path.move(dst,y,rise).yaw(face).pitch((person?-.54:-.371)*react+exit*(large?4.41:2.43))
  .roll(dive?tau*ramp(t,.409,.644):.39*flight);
 const size=(person?.923:counter==='H'?.71:.704)*alpha;
 const rig=formation(finish,counter,122,16,t,take);
 rig.type=counter;rig.run=run;rig.gait=(dive||escape)?panic:0;rig.aim=.135;rig.kick=0;rig.charge=react;
 if(person){
  const lead=foe.scale(size);
  const {palms}=runner(scene,lead,team,t,{distance:run,gait:rig.gait,alarm:panic,cover:brace?panic:0,
   look:escape?-1.81*react:0,reach:escape?react:0,shut:wave(t,.536,.651),lead:true,era:finish});
  if(reaction===3)scene.put('shaft',palms[1].pitch(.18).scale(6.23,.34,.34),gold,.67,.11);
 }else body(scene,foe.scale(size),finish,team,rig,true);
 if(brace||counter==='A')wall(scene,path.move(dist-11,0,base+6.11+adapt).yaw(PI).pitch(.15-1.54*exit),team,finish,t,alpha*ramp(t,.296,.488));
 if(reaction===3&&!(counter==='C'&&type==='C')){
  const v=(t-.371)/.122;
  if(v>0&&v<1){
   const opposition=path.move(dist-7-32*v,y,base+7.55+adapt+5.7*sin(PI*v)).yaw(PI);
   bolt(scene,opposition.scale(.573),team,finish,counter,v,true);
  }
  impulse(scene,path.at(dist-39,0,base+7.55+adapt),hue,(t-.493)/.065,.93);
 }
 if(exit>.01){
  for(let j=0;j<11;j++){
   const f=sin(PI*exit),angle=j*tau/11+exit*1.6;
   const frag=path.move(dist+34*exit+18*f*cos(angle),19*f*sin(angle),base+f*(7+20*rnd(j+8)));
   const r=.64+1.22*rnd(j+23);
   scene.put('prism',frag.pitch(angle).roll(7*exit).scale(r*1.67,r,r*.56),j%2?team:enamel,.61,.14,alpha);
  }
 }
}

function ambientTrail(scene,path,rig,finish,team,build){
 const {run,t,x,y,z}=rig;
 if(finish==='cyber'){
  for(let i=0;i<22;i++){
   const u=(t*2.68+rnd(5*i))%1;
   const at=path.at(x+51-u*124,(rnd(7*i)-.5)*113,42*rnd(i+9)+z*.27);
   scene.puff(at,2+4*rnd(i+3),.59,lightOf(team),build*sin(PI*u)*.82);
  }
 }else if(finish==='jade'){
  for(let j=0;j<25;j++){
   const u=(t*4.1+rnd(j+73))%1;
   const pos=path.move(x-32*u,(j%2?1:-1)*(6+8*u)+y,z*.41+14*u*(1-u));
   const r=2.61+u*6.91;
   scene.puff(pos.p,r*1.61,r,0xb7ffea,build*(1-u)*.83,1,j/7);
   if(j%3===1)scene.put('ball',pos.move(0,0,11.42*sin(PI*u)).scale(.28+.76*rnd(j)),0x8aeadd,.49,.37,1-u);
  }
 }else wheelTrail(scene,path.move(x,y),run,build,finish);
}

export function encounter(scene,path,dist,victim,motion,t,finish,team,build){
 const {type,take,target}=motion.film;
 const radius=victim[3];
 const m=formation(finish,type,dist,radius,t,take);
 const charge=charges(finish,type);
 const push=charge?ramp(t,.334,.594):ramp(t,trigger(type)-.039,.59);
 const after=ramp(t,.57,.775);
 const base=path.move(m.x,m.y,m.z).yaw(m.yaw).roll(m.bank).pitch(m.tilt);
 let tracking=path.at(m.x+3.03,m.y,m.z+(height(finish,type)?1.6:type==='H'?16:12.51));
 const heavy=type==='H'||type==='K'||finish==='jade'&&type==='R';
 let zoom=type==='P'?5.86:heavy?4.39:4.92;
 if(build>.009){
  const drive=base.scale(build);
  body(scene,drive,finish,team,m);
  if(take===2&&(type==='R'||type==='K')){
   for(const s of sides){
    const v=drive.move(-19,s*22,finish==='classic'?0:3).yaw(-s*.21).scale(.62);
    if(finish==='plastic'){
     if(type==='K')rotorcraft(scene,v,team,t,0,true);
     else armor(scene,v,team,'R',m,true);
    }else if(finish==='cyber')interceptor(scene,v,team,t,1.34,true);
    else if(finish==='jade'){
     if(type==='K')crane(scene,v,team,28*t+s,true);
     else guardian(scene,v,team,m,true);
    }else bulwark(scene,v,team,{...m,type:type==='K'?'H':'R'},true);
   }
   zoom-=.71*wave(t,.11,.597);
  }
  ambientTrail(scene,path,m,finish,team,build);
 }
 let flash;
 if(!charge){
  const f=ordnance(scene,path,finish,type,take,dist,radius,t,team,target);
  const chase=ramp(t,f.release-.044,f.release+.122)*(1-ramp(t,.5,.621));
  const reticle=path.at(f.x+3,f.y,f.z+.7);
  tracking=tracking.map((x,i)=>mix(x,reticle[i],chase));
  if(t>f.release&&t<f.release+.061)flash=[...reticle,.69*(1-ramp(t,f.release,f.release+.061))];
  zoom+=chase*(take===1?-.45:.29);
 }
 const attack=charge?ramp(t,.303,.585):ramp(t,.407,.578);
 const aim=path.at(dist-(charge?11:6)*(1-after),0,14.76);
 tracking=tracking.map((x,i)=>mix(x,aim[i],attack));
 zoom=mix(zoom,charge?3.36:3.94,push);
 const enemy=team===colors.c?colors.h:colors.c;
 rebuttal(scene,path,finish,motion,dist,radius,t,enemy);
 if(t>=.57){
  const f=(t-.57)/.43;
  const hue=color(finish,team);
  if(finish==='plastic'||finish==='classic'){
   for(let j=0;j<23;j++){
    const a=tau*j/23;
    const lift=22*rnd(j+9)+20;
    const pos=path.at(dist+33*f*cos(a),31*f*sin(a),9+lift*f);
    const size=3.81+28*f;
    scene.puff(pos,size,size,finish==='classic'||j%3?0xd8a158:0x464452,.563*(1-f)**2,1,a+f*.69);
    if(f<.52)scene.puff(pos,size*.74,size*.87,j%3?0xff6519:hue,.92*(1-1.88*f),0);
   }
  }else{
   for(let j=0;j<14;j++){
    const w=f*(1+rnd(j)*.54);
    if(w>=1)continue;
    const z=9+57*sin(PI*w)*rnd(j+17);
    const pos=path.move(dist+42*w*cos(j*7),36*w*sin(j*7),z);
    if(finish==='jade')scene.put('prism',pos.pitch(5.1*w+j).scale(3.31,1.24,.616),j%3?ivory:team,.37,.36,1-w);
    else scene.put('box',pos.pitch(j+5.23*w).scale(1.64,1.51,.337),hue,.32,1.16,1-w);
   }
  }
 }
 return {tracking,zoom,flash};
}
