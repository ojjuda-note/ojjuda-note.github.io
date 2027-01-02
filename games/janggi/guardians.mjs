import {half,iron,black,steel,brass,gold,bronze,ivory,oak,sides,rod,standard,
 horse,soldier,spear,shield,ramp,mix,rnd} from './miniatures.mjs?v=20270102-jg28';
import {petal} from './royal-retreat.mjs?v=20270102-jg29';
import {lightOf,crane} from './expedition.mjs?v=20270102-jg28';

const {sin,cos,PI,max,min,hypot,atan2}=Math,tau=2*PI;
const jade=0x48b3a4,deep=0x194353,opal=0xb6f9da,scale=0x347974;
const cedar=0x863716,plank=0xcb863b,leather=0x481f17;

function serpent(scene,p,team,m,lite){
 const {put}=scene,glow=lightOf(team),a=m.t*16.46;
 // Linked centres, with the tangent of each segment derived from the
 // next centre. The wave arrives at the tail after leaving the jaw.
 const center=u=>[9-42*u,7.1*u*sin(a-7.23*u),2+5.6*u*cos(a-8.1*u)+7.2*u*u];
 const count=lite?9:18;
 let prev=center(0);
 for(let i=1;i<=count;i++){
  const u=i/count,q=center(u),v=q.map((n,k)=>n-prev[k]);
  const part=p.move(...prev).yaw(atan2(-v[1],-v[0])).pitch(-atan2(v[2],hypot(v[0],v[1])));
  const r=4.71-3.81*u;
  put('ball',part.move(-1.1).scale((lite?4.23:2.64)+r*.5,r,r),i%3?team:jade,.43,.21);
  put('hoop',part.move(-1.65).scale(5.3,1.03*r,1.03*r),i%3?gold:opal,.72,.19);
  put('spike',part.move(-1,0,r+.59).pitch(2.42).scale(.86*r,.42*r,.27*r),i%2?brass:opal,.58,.28);
  if(!lite){
   for(const side of sides)put('prism',part.move(-.34,r*side*.71,-.41*r).yaw(.32*side).scale(2.3,.94*r,.32*r),scale,.5,.16);
   put('ball',part.move(-.64,0,-.69*r).scale(2.49,.77*r,.43*r),ivory,.48,.11);
  }
  prev=q;
 }
 const head=p.move(8.64,0,2.45).pitch(m.aim-.27*m.kick);
 put('ball',head.scale(6.22,5.46,5.21),team,.34,.19);
 put('ball',head.move(5.21,0,-.38).scale(5.47,3.29,2.26),jade,.42,.23);
 const jaw=head.move(1.37,0,-2.26).pitch(-.19-.53*m.charge);
 put('ball',jaw.move(4.11).scale(5.27,3.32,1.28),opal,.44,.24);
 put('ball',jaw.move(4.63,0,1.02).scale(4.41,2.42,.46),leather,.24);
 for(const s of sides){
  const eye=head.move(3.94,s*3.73,1.71).yaw(.55*s);
  put('ball',eye.scale(1.46,1.24,1.24),gold,.36,.58);
  put('ball',eye.move(1.15).scale(.48,.55,1.08),black);
  put('prism',eye.move(-1.22,.49*s,1.13).pitch(-.31).scale(3.14,1.19,.82),opal,.44,.29);
  put('spike',head.move(7.24,2.37*s,-2.31).pitch(-half).scale(1.94,.71,.71),ivory,.49);
  const horn=head.move(-1.13,2.47*s,3.64);
  rod(scene,horn,[0,0,0],[-4.6,1.21*s,4.35],1.03,brass,.81);
  rod(scene,horn,[-4.6,1.21*s,4.35],[-9.6,2.21*s,6.72],.867,gold,.71);
  put('spike',horn.move(-4.71,s*1.71,6.61).pitch(1.75).scale(3.33,.67,.71),gold,.61);
  let last=[8.24,2.61*s,0];
  for(let j=1;j<=7;j++){
   const u=j/7;
   const end=[8+5*sin(u*4.23)-5*u,(3+11*u)*s,-2*u+3*sin(4*u+tide(m.t)*2)];
   rod(scene,head,last,end,.4-.21*u,gold,.62);last=end;
  }
 }
 if(m.charge>.009){
  const pearl=head.move(12,0,-2);
  put('ball',pearl.scale(.32+m.charge*2.7),opal,.54,.59);
  scene.puff(pearl.p,11,11,glow,.83*m.charge);
 }
}
const tide=t=>sin(t*13.1);
function terrapin(scene,p,team,m){
 const {put}=scene,beat=m.run*.22;
 const body=p.move(0,0,7.14+.47*sin(beat*2));
 put('ball',body.scale(13.4,9.82,7.02),deep,.46);
 put('ball',body.move(0,0,-1.37).scale(13.72,9.61,4.76),jade,.44,.18);
 const shell=body.yaw(m.take===1?tau*ramp(m.t,.153,.517):0);
 put('ball',shell.move(0,0,2.34).scale(14.1,10.71,7.87),team,.51,.24);
 for(let k=0;k<3;k++){
  const size=1-k*.223;
  put('hoop',shell.move(0,0,2.51+k*3.22).pitch(half).scale(11.76,11.7*size,15.49*size),gold,.67);
 }
 for(let i=0;i<10;i++){
  const a=tau*i/10;
  put('prism',shell.move(9*cos(a),7.49*sin(a),6.61).yaw(a).pitch(2.49).scale(3.48,2.44,1.13),i%2?opal:jade,.47,.19);
 }
 const face=body.move(12.24,0,.55).pitch(m.aim);
 put('ball',face.move(2).scale(6.32,4.03,4.27),jade,.41,.19);
 put('ball',face.move(4.63,0,-1).scale(4.07,3.67,1.54),opal,.39,.11);
 for(const s of sides){
  put('ball',face.move(5.43,2.53*s,1.66).scale(1.26),gold,.44,.43);
  put('ball',face.move(6.47,2.69*s,1.66).scale(.64),black);
  for(const j of sides){
   const paw=p.move(j*8.7+2.23*sin(beat)*s*j,s*7.31,3.76+max(0,2.2*cos(beat)*s*j));
   put('ball',paw.scale(4.77,3.78,3.74),scale,.36,.19);
   for(let k=-1;k<=1;k++)put('spike',paw.move(4,1.64*k,-1.67).scale(2.68,1.11,1.14),ivory,.4);
  }
 }
}
export function blossom(scene,p,team,t,lite=false){
 const n=lite?9:14;
 for(let i=0;i<n;i++){
  const a=tau*i/n+t*4.13;
  petal(scene,p,team,a,.24+.18*sin(15*t+i),1.57);
  if(!lite)petal(scene,p,ivory,a+.23,.72+.15*sin(18*t+i),1.19);
 }
 scene.put('ball',p.move(0,0,4.42).scale(4),gold,.68,.36);
 scene.puff(p.at(0,0,5),15,15,opal,.79);
}
export function guardian(scene,p,team,m,lite){
 const {type,t,charge}=m;
 if(type==='R'||type==='C')return serpent(scene,p,team,m,lite);
 if(type==='H')return crane(scene,p,team,26*t,lite);
 if(type==='E')return terrapin(scene,p,team,m);
 if(type==='P'){
  const body=soldier(scene,p,team,m.run*.386,charge,true);
  const h=body.move(3.22,2.16,4.68).yaw(m.take===1?3.8*(1-charge):0).pitch(1.64-1.57*charge);
  scene.put('axle',h.scale(3.01,.72,.72),brass,.68);
  scene.put('axle',h.move(2.8).scale(.47,.87,2.68),gold,.73);
  scene.put('prism',h.move(10.43).scale(9.46,.56,1.26),opal,.56,.42);
  return;
 }
 blossom(scene,p,team,t,lite);
 if(type==='K'){
  const top=p.move(0,0,9.96+1.46*sin(11*t));
  scene.put('ball',top.scale(5.81),jade,.53,.46);
  for(let j=0;j<3;j++)scene.put('hoop',top.yaw(10*t+2.08*j).pitch(.51).scale(8,8.71,8.71),j?gold:opal,.75,.34);
  scene.puff(top.p,21,21,lightOf(team),charge*.72);
 }
}

// Covered ram, rolling siege tower, hwacha and mounted archers.
function siegeCart(scene,p,team,m,lite){
 const {type,t,run,kick,aim,take}=m;
 const {put}=scene,ram=type==='R',tower=type==='E';
 const height=tower?26:ram?15:7.4;
 const z=4.07;
 const deck=p.move(0,0,z);
 put('box',deck.scale(12.21,6.14,1.15),cedar,.11);
 for(let side of sides){
  const back=deck.move(0,side*5.92);
  put('box',back.move(0,0,1.18).scale(12.72,.63,.81),plank,.16);
  put('box',back.move(0,side*.69,0).scale(6.76,.41,1.86),team,.31,.24);
  for(let k=-1;k<=1;k++)put('ball',back.move(k*4.51,side*1.22,0).scale(.51),gold,.67);
  for(const dir of sides){
   const axle=back.move(dir*8.85,side*1.35).yaw(half).roll(run/z);
   put('hoop',axle.scale(19,z,z),iron,.69);
   put('hoop',axle.scale(21,z*.883,z*.883),oak,.27);
   put('axle',axle.scale(1.97,1.59,1.59),brass,.73);
   for(let j=0;j<(lite?3:6);j++)put('box',axle.roll(PI*j/(lite?3:6)).scale(.83,3.57,.376),j%2?cedar:plank,.21);
   if(ram||tower){
    put('shaft',back.move(dir*9.5,0,height*.49).pitch(half+.099*dir).scale(height*.51,.71,.71),oak,.28);
    rod(scene,back,[dir*9,0,3],[-dir*8.56,0,height-2],.557,plank,.32);
   }
  }
  if(ram||tower){
   const roof=back.move(0,-side*2.41,height+2.2).roll(-.52*side);
   put('box',roof.scale(13.26,5.08,.56),team,.27,.21);
   for(let j=-2;j<=2;j++)put('box',roof.move(j*6.12,0,.66).scale(.27,5.24,.41),brass,.72);
   if(tower){
    for(let k=0;k<6;k++)put('box',back.move(0,0,4.16+k*3.62).scale(10.31,.51,1.61),k%2?cedar:plank,.19);
    put('flag',back.move(0,side*1.45,15.57).roll(side*-.061).scale(6.91,3.5,4.43),team,.09,.21,1,team===0x1c63c7?0:7);
   }
  }
 }
 if(!lite)standard(scene,p.move(-8.54,0,height+3),team,.806);
 if(ram){
  const a=.61*sin(t*14)*ramp(t,.14,.35)*(1-ramp(t,.45,.57));
  const hammer=deck.move(4.54+6*sin(a)-3*kick,0,5.7-1.43*cos(a));
  for(const s of sides){
   rod(scene,deck,[7*s,0,14.36],[7*s+6*sin(a)-3*kick,0,4.84],.31,iron,.72);
   put('axle',hammer.move(s*10.7).scale(1.14,3.46,3.46),iron,.59);
   put('hoop',hammer.move(s*10.7).scale(15,3.67,3.67),gold,.81);
  }
  put('axle',hammer.scale(14.78,3.13,3.13),oak,.18);
  const head=hammer.move(15.11);
  put('helm',head.scale(4.56,4,4),brass,.75);
  for(const s of sides)put('hoop',head.move(.21,s*3.41,.26).yaw(half).scale(12,3.45,3.42),gold,.73);
 }else{
  const rack=deck.move(0,0,tower?15.61:5.8).pitch(aim).move(-2*kick);
  if(!tower&&take!==2){
   put('barrel',rack.scale(11.15,4.76,4.76),bronze,.8);
   put('axle',rack.move(-3.25).scale(2.87,4.84,4.84),team,.44,.26);
   for(let i=-3;i<=3;i++)put('hoop',rack.move(3.13*i).scale(5.91,4.51-.175*i,4.51-.175*i),i%2?gold:brass,.76);
  }else{
   put('box',rack.scale(7.63,5.99,3.59),team,.21,.33);
   put('box',rack.move(7.61).scale(1.47,6.21,3.87),cedar,.32);
   for(let j=-2;j<=2;j++)for(let k=-1;k<=1;k++){
    put('axle',rack.move(8.78,2.38*j,2.09*k).scale(1.11,.805,.805),iron,.74);
    put('spike',rack.move(11.27,2.38*j,2.09*k).scale(2.02,.68,.68),steel,.83);
   }
  }
 }
}
export function bulwark(scene,p,team,m,lite=false){
 const {put}=scene;
 const {type,t,run,charge,aim}=m;
 if(['C','R','E'].includes(type))return siegeCart(scene,p,team,m,lite);
 if(type==='P')return spear(scene,p,team,run*.32,charge);
 if(type==='A'){
  const unit=p.yaw(m.take===1?PI*(1-charge):0);
  soldier(scene,unit,team,run*.32,charge,true);
  shield(scene,unit.move(7+3*charge,0,9),team,charge);
  for(const s of sides){
   const wing=unit.move(4,s*9,8.26).yaw(s*.22);
   put('box',wing.scale(1.19,3.53,7.86),team,.22,.19);
   for(let j=-1;j<=1;j++)put('box',wing.move(1.18,0,5.39*j).scale(.43,3.71,.52),brass,.77);
   put('spike',wing.move(4.39).scale(3.69,1.26,1.26),steel,.83);
  }
  return;
 }
 const beat=run*.192;
 const riding=type==='H';
 if(riding)horse(scene,p,beat,team,true);
 const seat=p.move(0,0,riding?16+.72*sin(beat*2):0);
 const rider=soldier(scene,seat,team,beat,charge,true,riding);
 const bow=rider.move(6,1.34,5.81).pitch(aim);
 for(const s of sides){
  let a=[0,0,0];
  for(let i=1;i<5;i++){
   const u=i/4,q=[-3.72*u*u,0,s*7.86*u];
   rod(scene,bow,a,q,.42,brass,.71);a=q;
  }
  rod(scene,bow,a,[-3.31-5.13*charge,0,0],.128,ivory,.41);
 }
 if(!riding)standard(scene,seat.move(-3.56,0,1.41),team,1.18);
 if(t<.313){
  put('shaft',bow.move(3.35-5.1*charge).scale(8.21,.28,.28),cedar);
  put('spike',bow.move(11.91-5.1*charge).scale(1.92,.69,.69),steel,.72);
 }
}
