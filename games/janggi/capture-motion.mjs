import {flight,shardPath,impactDetail,contactMaterial,cartPose,wheelTrail} from './effects.mjs?v=20270102-jg29';
import {landing,encircle} from './cinema-time.mjs?v=20270102-jg29';
import {Pose} from './capture-3d.mjs?v=20270102-jg28';
import {colors,half,brass,gold,rust,bronze,steel,iron,black,ivory,oak,smooth,ramp,mix,rnd,sides,
 runner,gunner,rod,wheel,standard,cannon,horse,chariot,soldier,spear,shield,elephant,royal} from './miniatures.mjs?v=20270102-jg28';
const {PI,sin,cos,atan2,hypot,max,min}=Math;
import {siege} from './palace.mjs?v=20270102-jg29';
import {parry,confrontation} from './duels.mjs?v=20270102-jg29';

import {signalUnit,patrol} from './palace-units.mjs?v=20270102-jg29';
import {encounter} from './encounter.mjs?v=20270102-jg29';
import {campaigns,captionFor} from './battle-scripts.mjs?v=20270102-jg29';

export {sequence,story,variants,takeNext} from './battle-plan.mjs?v=20270102-jg29';

function ground(scene){
 scene.put('ground',new Pose([178,197,-14]).scale(1400,1400,1),0x150b0a);
}
function focus(point,t,weight,azimuth,zoom,kick=0){
 const bend=azimuth>half?azimuth-PI:azimuth< -half?azimuth+PI:azimuth;
 return {
  x:mix(178,point[0],weight)+kick*sin(t*108),y:mix(197,point[1],weight)+kick*cos(t*137),
  z:point[2]*weight,zoom:mix(1,zoom,weight),depth:.0029*weight,
  yaw:(bend*.78-.19+.35*t)*weight,
  pitch:mix(.29670597,1.086+.068*sin(t*PI),weight),mix:weight
 };
}
function ambience(scene,p,weight,t){
 for(let j=0;j<21;j++){
  const x=rnd(j)*150-75,y=rnd(j+44)*140-70,h=rnd(j+87)*52+9*t;
  const pos=p.at(x+t*9,y+4*sin(t*3+j),h);
  scene.puff(pos,.52+rnd(j+15)*1.4,.65+rnd(j+17)*1.34,gold,weight*(.28+.26*sin(j+t*7)));
 }
}
function smoke(scene,p,t,power,amber){
 if(t<0||t>1)return;
 for(let i=0;i<23;i++){
  const size=(4+16*t)*(.72+.57*rnd(i+11))*power;
  const pt=p.at((5+30*t)*rnd(i+201)*power,(rnd(i+1)-.5)*(9+32*t)*power,(rnd(i+84)-.5)*14+(6+16*rnd(i+9))*t);
  scene.puff(pt,size,size*.88,i%4===0?0x736352:amber?0xf5e0c1:0xb1ab9f,.66*(1-t)**1.3,1,i*.426+t*.47);
 }
}
function sparks(scene,p,t,color=0xffac34,size=1){
 if(t<0||t>1)return;
 for(let i=0;i<42;i++){
  const vx=(rnd(i+37)-.34)*100*size,vy=(rnd(i+6)-.5)*105*size;
  const vz=(10+rnd(i+17)*84)*size;
  const x=vx*t,y=vy*t,z=max(-5,vz*t-86*t*t);
  const pos=p.at(x,y,z);
  const angle=atan2(vz-172*t,vx);
  const radius=(1.4+rnd(i+55)*3.5)*(1-.38*t);
  scene.puff(pos,radius,1.02,i%3?color:ivory,(1-t)**.68,0,angle);
 }
}
function blast(scene,p,t,light,color){
 const spot=p.p;
 scene.puff(spot,light*1.9,light*1.9,color,1-t,3);
 scene.puff(spot,light*1.84,light*.16,ivory,1-t);
 scene.puff(spot,light*.7,light*.78,ivory,1-t);
}
function strike(scene,p,t,hue,finish='oak',heavy=false){
 if(t<0||t>=1)return;
 const cyber=finish==='cyber',jade=finish==='jade';
 const tone=jade?0xbafbe5:cyber?0x40dcff:finish==='plastic'?0xffe6bf:hue;
 if(t<.16)blast(scene,p,t/.16,heavy?23:17,tone);
 if(finish!=='plastic')sparks(scene,p,t*1.34,tone,jade?.59:.86);
 if(!cyber&&!jade&&finish!=='plastic')smoke(scene,p.pitch(.19),t*1.47,.59,true);
 if(!cyber&&t<.4){
  const ring=p.move(0,0,-6.75).pitch(half);
  scene.put('hoop',ring.scale(3.24,11+t*54,11+t*54),tone,.45,.49,.68*(1-smooth(t*2.5)));
 }
}
function splinter(scene,p,victim,t,finish,direction){
 const r=victim[3],h=.49*r+1.2;
 const material=contactMaterial(finish);
 for(const [i,v] of scene.breaks.entries()){
  const u=t*(.8+.43*rnd(i+251)),scale=1-ramp(t,.54+.09*rnd(i),.92);
  if(scale<.016)continue;
  const {dx,dy,h:air,turn,rest}=shardPath(i,v.x,v.y,u,direction,material.bounce);
  const z=h*.5*scale+air;
  const spin=(1-rest)*(.22+rnd(i+31))*turn;
  const part=p.move(v.x*r+dx,v.y*r+dy,z).yaw(turn*.56)
   .pitch(spin*1.02).roll(spin*.77).scale(r*scale,r*scale,h*scale).move(-v.x,-v.y,-.5);
  scene.put(v.id,part,finish==='jade'?ivory:oak,0,0,1,victim[4]);
 }
}
function dust(scene,p,time,tail){
 for(let i=0;i<21;i++){
  const t=(time*4.1+rnd(i+9))%1;
  const point=p.at(-6-t*(11+24*rnd(i+7)),(i%2?1:-1)*(4+6*rnd(i+3)),1+t*4);
  scene.puff(point,4+t*7,3+t*4,0xd49757,tail*(1-t)*.54,1,3*rnd(i));
 }
}
function shrunk(items,camera,weight){
 if(!weight)return items.slice();
 const shots=[];
 for(const piece of items){
  const near=hypot(piece[0]-camera[0],piece[1]-camera[1]);
  const r=piece[3]*(1-weight*(.10+.68*(1-ramp(near,32,70))));
  if(r>1)shots.push([piece[0],piece[1],0,r,piece[4],0,1,0]);
 }
 return shots;
}


// A captured miniature always wears the victim's own colours, independent of
// the local player's seat and camera. Its short reaction is purely visual.

// Flight, contact dust and the inset camera use the same ballistic clock.
// A second, shorter hop follows the first ground contact.
export function throwPath(after,chariot,take){
 const end=landing(chariot);
 const u=min(1,max(0,after/end));
 const rebound=min(1,max(0,(after-end)/.19));
 const weight=chariot?1:.64;
 return {
  u,rebound,
  x:(u*(1.16-.16*u)*65+11*rebound)*weight,
  y:(take===1?-20:9)*u,
  z:4*u*(1-u)*(take===2?45:36)*weight+16*rebound*(1-rebound),
  spin:PI*(u*1.94+rebound*.32)
 };
}

function defender(scene,path,dist,victim,motion,t,after){
 const {reaction}=motion.film;
 const code=motion.cap.p;
 const team=code===code.toUpperCase()?colors.c:colors.h;
 const type=code.toUpperCase();
 const last=reaction===3;
 const ram=motion.film.type==='R'&&!last;
 const scale=ramp(t,.155,.262)*(1-ramp(t,last?.745:ram?.812:.629,last?.846:ram?.887:.732));
 if(scale<.008)return;
 const danger=ramp(t,.295,.452);
 const flee=ramp(t,.37,ram?.592:.644)*(ram?.38:1);
 const facing=PI*(1-ramp(t,.316,.46));
 const drop=.49*victim[3]+1.2;
 const defend=ramp(t,.33,.485);
 const scatter=ramp(after,0,.39);
 const falling=ramp(t,.529,.648);
 const ySign=path.x[0]<-1e-5?-1:1;
 let base,look=0;
 if(last){
  // Plant the banner outside the contact point. Raise the blade, then
  // take a knee before the standard folds into a shower of team colours.
  const flag=path.move(dist+7,15*ySign,0).yaw(PI).scale(scale);
  standard(scene,flag.move(-4,0,1).pitch(.68*ramp(t,.682,.793)),team,1.08);
  const parry=sin(PI*ramp(t,.328,.571));
  const lunge=ramp(t,.478,.567)*(1-ramp(t,.57,.653));
  const stagger=sin(PI*ramp(t,.569,.664));
  base=flag.move(-.63+6.22*lunge-3.66*stagger,-2*parry,1.92*lunge+.63*stagger)
   .yaw(-.61*parry+.27*lunge).pitch(.22*stagger-.18*lunge);
 }else if(reaction===0){
  const jump=max(0,sin(PI*ramp(t,.391,.518)));
  const offset=type==='C'?ySign*(9.17+9*flee):8*ySign*flee;
  const z=drop*(1-ramp(flee,.05,.61))+4.94*jump;
  base=path.move(dist+24*flee,offset,z).yaw(facing).pitch(.093-.18*flee).scale(scale);
  look=ySign*(1.93*ramp(t,.357,.454)*(1-ramp(t,.506,.595))-.37*danger);
  dust(scene,path.move(dist+24*flee,8*ySign*flee),t,scale*flee);
 }else if(reaction===1){
  base=path.move(dist+9*scatter,0,drop+16*scatter).yaw(PI).pitch(.19*defend+1.37*scatter).scale(scale);
 }else{
  const side=ramp(t,.367,.585),dive=sin(side*PI);
  base=path.move(dist+5*side,27*ySign*side,drop*(1-side)+10*dive)
   .yaw(PI-half*ySign*side).pitch(-.97*side).roll(-side*PI*1.32).scale(scale);
  look=-ySign*.75*danger;
 }
 base=parry(base,motion.film.type+type,t);
 if(ram&&after>0){
  const thrown=throwPath(after,true,motion.film.take);
  // Throw the figure toward the lens and away from the spinning token.
  // This also works for a charge viewed from the opposite seat.
  const near=ySign;
  const spread=ramp(after,0,.315);
  const delta=path.at(.69*thrown.x+11*spread,thrown.y*.47+near*25*spread,thrown.z*.76+4*spread);
  const center=base.p.map((value,i)=>value+delta[i]-path.p[i]);
  base=new Pose(center,base.x,base.y,base.z).move(0,0,7)
   .pitch(thrown.spin*.79).roll(thrown.u*ySign*.97).move(0,0,-7);
 }
 const beat=25.3*flee*.279+(t-.315)*5.62;
 if(last){
  const kneel=ramp(t,.573,.707);
  const counter=ramp(t,.321,.558);
  soldier(scene,base,team,.51,counter*.33,true,false,0,kneel);
  const swipe=ramp(t,.484,.58);
  const blade=base.move(4+3.1*swipe,2,9+3*counter-5*kneel)
   .yaw(.69*counter-1.11*swipe+.48*kneel).pitch(.52+.96*counter-1.86*swipe-1.012*kneel);
  scene.put('axle',blade.scale(1.98,.52,.49),gold,.85);
  scene.put('spike',blade.move(7.46).scale(6.74,.56,1.37),steel,.89);
  if(t>.635){
   const dust=ramp(t,.635,.845);
   for(let i=0;i<42;i++){
    const pos=path.at(dist+7+(rnd(i)-.5)*27*dust,15*ySign+(rnd(i+27)-.5)*23*dust,
     rnd(i+54)*14+dust*(12+26*rnd(i+11)));
    scene.puff(pos,2.11,2.25,i%3?team:gold,sin(PI*dust));
   }
  }
  return;
 }
 if(reaction===0&&['P','A','C'].includes(type)){
  // The rear gunner glances back before breaking into a sprint.
  const d=type==='C'?.83:1;
  const shift=type==='C'?base.scale(d):base;
  const gait=ramp(t,.355,.421)*(1-ramp(after,.10,.33));
  const hands=runner(scene,shift,team,t,{distance:25.3*flee/d,gait,look,
    reach:sin(PI*ramp(t,.361,.578)),lead:type==='A',alarm:danger*(1-ramp(t,.512,.64))});
  const hand=hands.palms[0];
  if(type==='P'){
   const pole=hand.pitch(1.06+.65*flee+.36*sin(beat)).yaw(.15*flee);
   scene.put('shaft',pole.scale(9,.39,.39),team,.17,.25);
   scene.put('spike',pole.move(10.43).scale(2.24,.8,.78),steel,.89);
  }else if(type==='A')shield(scene,hand.move(-2).scale(.72),team,defend);
  return;
 }
 if(reaction===1&&type!=='A'){
  shield(scene,base.move(6.8,0,7.62).pitch(-.21).scale(.91),team,.39);
 }
 if(type==='A'){
  soldier(scene,base,team,beat,defend*.19,true,false,look);
  shield(scene,base.move(4.4+defend*2.6,0,8.1).pitch(.42-defend*.49),team,defend);
 }else if(type==='H'){
  const foal=base.scale(.67);
  horse(scene,foal,beat,team,true);
  soldier(scene,foal.move(-1.1,0,16.26).scale(.8),team,beat*.31,.18,true,true,look);
 }else if(type==='E'){
  elephant(scene,base.scale(.57),beat,team,(1-flee)*danger);
 }else if(type==='R'){
  const cart=base.scale(.71);
  scene.put('box',cart.move(0,0,5).scale(7,6.8,2.6),team,.21,.28);
  if(t<.561)for(const s of sides)wheel(scene,cart.move(-1.8,s*7.02,5.44),5.4,flee*4);
  soldier(scene,cart.move(0,0,7),team,beat*.2,.17,true,false,look);
  standard(scene,cart.move(-5.3,-4.2,6),team,.65);
 }else if(type==='C'){
  soldier(scene,base.move(4.2,5).scale(.76),team,beat,.29,false,false,look);
 }else{
  soldier(scene,base,team,beat,.23*flee,false,false,look);
  const spear=base.move(3,-2,7).pitch(.94+.37*danger+.48*falling);
  scene.put('shaft',spear.scale(9,.39,.39),team,.17,.25);
  scene.put('spike',spear.move(10.43).scale(2.24,.8,.78),steel,.89);
 }
}

function salvo(scene,path,dist,t,take,team,build){
 const high=take===1;
 const triple=take===2;
 const {x,z,angle,point,at:curve}=flight(dist,take);
 const muzzle=path.move(x,0,z).pitch(angle);
 const position=(u,side)=>path.at(...point(u,side));
 let flash;
 if(build>.005){
  const gun=path.scale(build);
  cannon(scene,gun,t,team,take,angle);
  // The gunner steps away from the breech, protects his ears, then checks
  // where the projectile landed. Keep him on the near side for either seat.
  const near=cos(atan2(path.x[1],path.x[0]))<0?-1:1;
  const operator=gun.move(-15.5,near*13.5,0).yaw(-near*.29).scale(.91);
  gunner(scene,operator,t,team,take,near);
 }
 for(let j=triple?2:0;j>=0;j--){
  const side=j===1?-1:j===2?1:0;
  const local=t+j*.027;
  if(local<.312)continue;
  const dt=(local-.312)/.351;
  if(!j)smoke(scene,muzzle,dt,1.15,false);
  if(!j)sparks(scene,muzzle,(local-.312)/.196,0xffb542,.54);
  if(dt<.30){
   blast(scene,muzzle,dt/.30,triple?15:27,0xff8a31);
   flash=[...muzzle.p,(triple?.85:1.91)*(1-dt/.3)];
  }
  if(local<.57){
   const u=curve(local);
   scene.put('ball',new Pose(position(u,side)).scale(triple?2.82:3.71),iron,.92);
   for(let i=1;i<16;i++){
    const q=u-i*.01;
    if(q<0)continue;
    scene.puff(position(q,side),5.75,4.62,i<6?0xffcb52:0xff6011,(1-i/16)*.87);
   }
  }else if(j&&local<.619){
   const hit=path.move(dist,side*6,8.2);
   blast(scene,hit,(local-.57)/.049,12,brass);
  }
 }
 const q=curve(t);
 const track=position(q,0);
 const start=ramp(t,.267,.343),transition=ramp(t,.424,.556);
 const leadPoint=mix(x,dist,q)+min(11,dist*.05)*sin(PI*q);
 const tracking=path.at(mix(mix(3,leadPoint,start),dist-3,transition),
  0,mix(mix(13.71,track[2],start),14.8,transition));
 const intro=1-ramp(t,.206,.32);
 tracking[0]-=path.x[0]*6*intro;
 tracking[1]-=path.x[1]*6*intro;
 return {tracking,flash,zoom:4.46-(high?1.55:.81)*sin(q*PI)+.39*transition};
}

export function captureFrame(scene,pose,t,finish='oak'){
 if(typeof finish==='boolean')finish=finish?'jade':'oak';
 const {from,to,moving,victim,motion}=pose;
 const {type,take,reaction}=motion.film;
 const team=motion.stone===type?colors.c:colors.h;
 const direction=atan2(to[1]-from[1],to[0]-from[0]);
 const path=new Pose([...from,0]).yaw(direction);
 const dist=hypot(to[0]-from[0],to[1]-from[1]);
 const start=ramp(t,0,.185),end=ramp(t,.766,1),power=start*(1-end);
 const build=ramp(t,.076,.197)*(1-ramp(t,.642,.816));
 const run=ramp(t,.155,.667);
 const fraction=ramp(t,.155,.667)/smooth((.57-.155)/(.667-.155));
 const after=max(0,(t-.57)/.43);
 const impact=path.move(dist,0,7.7);
 let zoom=3.84,tracking=path.at(dist*run,0,12.5),flash;
 const cannonShot=type==='C';
 const recoil=ramp(t,.305,.33)*(1-ramp(t,.33,.456));
 const shake=after>0?1.14*(1-ramp(after,0,.19)):recoil*.39;
 const scale=max(.001,build);
 ground(scene);
 const custom=Object.hasOwn(campaigns,finish);
 if(custom){
  ({tracking,zoom,flash}=encounter(scene,path,dist,victim,motion,t,finish,team,build));
 }else if(cannonShot){
  ({tracking,zoom,flash}=salvo(scene,path,dist,t,take,team,build));
 }else if(type==='K'){
  const fall=ramp(t,.372,.57);
  const high=(take===2?53:35)*ramp(t,.09,.31)*(1-fall);
  const spin=take===1?(1-ramp(t,.17,.57))*2*PI:(1-fall)*.68;
  const stamp=path.move(dist*ramp(t,.15,.46),take===1?16*sin(spin*.5):0,10.5+high+sin(after*PI)*7);
  if(build>.005){
   royal(scene,stamp.yaw(spin).scale(scale),team);
   if(take===2){
    for(let i=0;i<6;i++){
     const guard=path.move(dist,0,0).yaw(i*PI/3+t*1.6).move(-27);
     standard(scene,guard.scale(scale*.79),team);
     scene.puff(guard.at(0,0,11),2,24,gold,build*.74);
    }
   }
  }
  tracking=stamp.at(0,0,take===2?-high*.35:1);zoom=take===2?3.62:4.23;
 }else{
  const reach={R:46,H:24,E:31,A:27,P:39}[type]||17;
  const pull=max(0,reach+15-dist);
  const rush=take===2?fraction*fraction:fraction;
  const cart=type==='R'?cartPose(t,dist,take,victim[3]):null;
   const position=cart?cart.x:-pull+rush*(dist+pull-reach);
  const curve=sin(PI*ramp(t,.156,.57));
  const leap=type==='H'?[20,11,6][take]*curve:type==='P'&&take===2?16*curve:type==='E'&&take===2?4*curve:0;
  const arc=cart?cart.y:take===1?(type==='H'?12:5)*curve:0;
  const drive=path.move(position,arc,leap).yaw(cart?cart.yaw:take===1?-.45*curve:0);
  const distance=cart?cart.distance:position+pull;
  const period={H:31.6,E:23.7,A:19.1,P:17.3}[type]||35.2;
  const beat=2*PI*distance/period;
  const thrust=ramp(t,.384,.57)*(1-ramp(t,.622,.757));
  const impactView=ramp(t,.356,.612);
  tracking=path.at(mix(position+(type==='R'?8:3),dist,impactView),arc*(1-impactView),12+leap*.67);
  if(cart){
    const midpoint=position+(dist-position)*.53;
    const both=path.at(midpoint,arc*.52,13.5);
    tracking=tracking.map((v,i)=>mix(v,both[i],ramp(t,.344,.535)));
   }
   zoom=cart?3.21-.54*sin(PI*ramp(t,.36,.65)):type==='E'?3.65:4.22;
  if(build>.005){
   const model=drive.scale(scale);
   if(type==='R'){
    const recoil=sin(PI*ramp(t,.566,.656));
    chariot(scene,model.move(-1.7*recoil),distance,team,take===2,recoil);
     wheelTrail(scene,drive,distance,build,finish);
   }
   if(type==='H'){
    const horseman=model.pitch(.264*sin(t*10.86-1));
    horse(scene,horseman,beat,team);
    soldier(scene,horseman.move(-1.1,0,16.25+.75*sin(beat*2)).scale(.86),team,beat*.46,thrust,true,true);
    const weapon=i=>horseman.move(3,2,20.42).yaw(take===1?2*PI*thrust-i*.062:0)
     .pitch(take===2?-.24-.41*thrust:1.45-2.23*thrust+i*.044);
    const sabre=weapon(0);
    if(take===2)scene.put('shaft',sabre.move(3).scale(14.24,.46,.46),brass,.61);
    scene.put('axle',sabre.move(1).scale(2.33,.47,.47),brass,.78);
    scene.put('spike',sabre.move(take===2?17.1:9.1).scale(take===2?4.1:7.88,.52,1.22),steel,.96,.16);
    for(let i=1;i<13;i++){
     const tip=weapon(i).at(take===2?21:16);
     scene.puff(tip,2.5,2.6,0xd3f7ff,sin(PI*thrust)*(1-i/13));
    }
   }
   if(type==='E'){
    const lift=ramp(t,.21,.408)*(1-ramp(t,.425,.57));
    elephant(scene,model,beat,team,lift*(take===1?.35:take===2?1.42:1),take===1?sin(PI*2*thrust):0);
    if(take===2&&t>.43)strike(scene,path.move(position+9,0,6.4),ramp(t,.43,.77),gold,finish);
   }
   if(type==='P'){
    const guard=take===1?model.yaw((1-thrust)*1.92).pitch(-.34*curve):model.pitch(take===2?-.55*curve:0);
    spear(scene,guard.scale(1.24),team,beat,thrust);
   }
   if(type==='A'){
    soldier(scene,model.scale(1.36),team,beat,thrust,true);
    const arm=model.move(5.12+thrust*6.8,0,10.5);
    shield(scene,arm.pitch(.31-.4*thrust+(take===1?PI*2*thrust:0)).scale(1.31),team,thrust);
    if(take===2)for(const s of sides){
     const ally=model.move(-6*(1-thrust),s*15,0).yaw(-s*.21);
     soldier(scene,ally.scale(1.13),team,beat+s,thrust,true);
     shield(scene,ally.move(8,0,8.66),team,thrust);
    }
   }
   if(!cart)dust(scene,path.move(position),t,build);
  }
 }
 if(!custom){
  defender(scene,path,dist,victim,motion,t,after);
  confrontation(scene,path,dist,victim,motion,t,after);
 }
 const reveal=cannonShot?ramp(t,.431,.542):ramp(t,.38,.513);
 const closer=reaction===3?ramp(t,.558,.708):reveal*(1-ramp(t,.56,.695))*(type==='R'?.28:1);
 const lookAhead=reaction===0?11.4*ramp(t,.385,.582):0;
 const target=path.at(dist+(reaction===3?5:-3)+lookAhead,reaction===3?7:0,reaction===0?15:13);
 tracking=tracking.map((x,i)=>mix(x,target[i],closer*(reaction===3?.92:.42)));
 if(cannonShot&&motion.film.target==='C'){
  const cross=ramp(t,.171,.295)*(1-ramp(t,.454,.565));
  const middle=path.at(dist*.5,0,13);
  tracking=tracking.map((v,i)=>mix(v,middle[i],cross));
  zoom=mix(zoom,2.56,cross);
 }
 if(type==='R'&&(custom||reaction!==3)&&after>0){
  const arc=throwPath(after,true,take);
  const guide=path.at(dist+arc.x*.58-5,arc.y*.62,12+arc.z*.56);
  const track=.91*(1-ramp(after,.53,.795));
  tracking=tracking.map((v,i)=>mix(v,guide[i],track*ramp(after,0,.18)));
  zoom-=.46*sin(PI*arc.u);
 }
 const camera=focus(tracking,t,power,direction,zoom,shake);
 if(custom){
  const side=direction>half?direction-PI:direction< -half?direction+PI:direction;
  camera.yaw+=.18*side*power;
  camera.pitch+=(.106-.08*ramp(t,.32,.555))*power;
 }
 camera.yaw+=power*(take===1?.48*sin(t*PI*1.35):take===2?-.32:0);
 camera.pitch-=take===1?.18*power:0;
 if(t>=.57){
  const heavy=cannonShot||type==='K'||type==='R'||type==='E';
  strike(scene,impact,after,team===colors.c?0xffb84a:0xff922d,finish,heavy);
  impactDetail(scene,impact,after,finish,team===colors.c?colors.h:colors.c,heavy);
  flash=[...impact.p,(finish==='cyber'?.54:1.18)*(1-ramp(after,0,.15))];
 }
 camera.flash=flash;
 if(!custom||finish==='classic')ambience(scene,new Pose(tracking),power,t);
 const items=shrunk(pose.items,tracking,power);
 const returnToBoard=ramp(t,.644,.841);
 const travel=cannonShot?ramp(t,.334,.759):ramp(t,.145,.762);
 const size=1-.89*build;
 const attacker=moving.slice();
 attacker[0]=mix(from[0],to[0],travel);attacker[1]=mix(from[1],to[1],travel);
 attacker[2]=6.2*4*returnToBoard*(1-returnToBoard);
 attacker[3]*=size;
 if(size>.23)items.push(attacker);
 if(t<.57)items.push(victim);
 else if(cannonShot||type==='K'){
  splinter(scene,new Pose([...to,0]),victim,after,finish,direction);
 }else{
  const arc=throwPath(after,type==='R',take);
  const ejected=victim.slice();
  const pt=path.at(dist+arc.x,arc.y,arc.z);
  if(arc.rebound>0&&arc.rebound<1){
   const rebound=path.move(dist+arc.x-11*arc.rebound,arc.y,1.4);
   smoke(scene,rebound,arc.rebound,.59,true);
  }
  ejected[0]=pt[0];ejected[1]=pt[1];ejected[2]=pt[2];
  ejected[3]*=(1-ramp(after,.61,.837))*(type==='R'?1-.18*ramp(after,0,.25):1);ejected[5]=arc.spin;
  if(ejected[3]>.14)items.push(ejected);
 }
 return {camera,items,story:motion.film.title||captionFor(finish,motion.film,motion.stone,motion.cap?.p),fade:power};
}

function surround(scene,king,items,t,take,finish,team){
 const root=new Pose([king[0],king[1],0]),point=root.at(0,0,4);
 const strength=ramp(t,0,.26)*(1-ramp(t,.78,1));
 const size=ramp(t,.021,.179)*(1-ramp(t,.799,.977));
 const camera=focus(point,t,strength,0,2.17);
 camera.pitch=mix(.29670597,.485,strength);camera.yaw=0;
 ground(scene);
 const field=shrunk(items.filter(item=>item!==king),point,strength);
 field.push(king);
 if(size>.001){
  const hue=finish==='cyber'?0x64eaff:finish==='jade'?0xf9ffbf:gold;
  const flash=sin(PI*ramp(t,.459,.707));
  const orbit=root.move(0,0,.87).pitch(half);
  const radius=26+13*(1-ramp(t,.226,.515));
  scene.put('hoop',orbit.scale(3.2,radius,radius),hue,.72,.48+flash,.76*size);
  for(let j=0;j<4;j++){
   const {angle,radius,advance,brace,stride}=encircle(t,j,take);
   const axis=root.yaw(angle);
   const unit=axis.move(radius).yaw(PI);
   // Keep the four paths clear even at the very edge of the palace.
   if(finish==='oak'||finish==='classic'){
    const pedestal=unit.move(0,0,-.56).pitch(half);
    scene.put('axle',pedestal.scale(.76,9*size,9*size),iron,.63);
    scene.put('hoop',pedestal.move(.53).scale(1.93,9.16*size,9.16*size),gold,.81,.09);
   }
   if(finish==='oak')spear(scene,unit.scale(.94*size),team,stride,.49*advance+.4*brace);
   else patrol(scene,unit.move(0,0,finish==='classic'?9:14+sin(t*11+j)).scale(1.07*size),finish,team,t);
   const tip=axis.move(24.4+3.7*(1-advance),0,3.25).yaw(PI);
   scene.put('spike',tip.scale(3.83*size,2.54*size,1.82*size),hue,.76,.63+flash);
   if(flash>0)scene.puff(tip.p,12*flash,9*flash,hue,.61*flash,0,j);
  }
 }
 return {camera,items:field,title:'외통',label:'mate',alpha:ramp(t,.339,.525)*(1-ramp(t,.837,.99))};
}

export function signalFrame(scene,pose,cue,t,finish='oak'){
 const take=pose.motion.film.calls[pose.motion.film.cues.indexOf(cue)]||0;
 const escape=cue==='escape',mate=cue==='mate';
 const side=pose.motion.stone.toUpperCase()===pose.motion.stone;
 const index=escape===side?0:7;
 const items=[...pose.items,pose.moving];
 const king=items.find(item=>item[4]===index);
 if(!king)return {camera:{},items};
 if(mate)return surround(scene,king,items,t,take,finish,side?colors.c:colors.h);
 const origin=new Pose([king[0],king[1],0]);
 const point=origin.at(0,0,4.25);
 const strength=ramp(t,0,.25)*(1-ramp(t,.74,1));
 const [x,y]=pose.moving;
 const twist=x===king[0]&&y===king[1]?atan2(197-king[1],178-king[0]):atan2(y-king[1],x-king[0]);
 const team=index===0?colors.c:colors.h;
 const enemy=index===0?colors.h:colors.c;
 const parade=Object.hasOwn(campaigns,finish)?signalUnit:siege;
 if(escape){
  // Keep every intersection and all pieces exactly where the player saw
  // them. Only the local shield wall, intercepted arrows and ripples move.
  const camera={x:178,y:197,z:0,zoom:1,pitch:17*PI/180,yaw:0,depth:0,mix:0};
  const brace=ramp(t,0,.158)*(1-ramp(t,.722,1));
  parade(scene,origin.move(0,0,3.9),twist,t,brace,team,enemy,take,true,finish);
  return {camera,items,title:'멍군',label:cue,alpha:brace};
 }
 const camera=focus(point,t,strength,0,take===2?3.04:2.83);
 camera.pitch=mix(.2967,take===2?.94:.68,strength);
 camera.yaw+=(take===1?.64*sin(t*PI):take===2?-.26:0)*strength;
 ground(scene);
 const field=shrunk(items.filter(piece=>piece!==king),point,strength);
 field.push(king);
 parade(scene,origin,twist,t,strength,team,enemy,take,false,finish);
 const clash=sin(PI*ramp(t,.406,.615));
 camera.flash=[...point,.38*clash];
 camera.zoom*=1+.032*clash;
 ambience(scene,origin,strength,t);
 return {camera,items:field,title:'장군',label:cue,alpha:strength};
}
