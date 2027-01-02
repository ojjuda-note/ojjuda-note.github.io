// Board-local props for check and escape. The two armies share the same
// materials as the other miniatures. The king and its glyph stay visible.
import {gold,brass,steel,iron,half,shield,soldier,standard,ramp,mix,rnd} from './miniatures.mjs?v=20270102-jg28';
import {guardContact} from './cinema-time.mjs?v=20270102-jg29';
const {sin,cos,max,PI}=Math;

function deflection(scene,p,t,hue,n=9){
 if(t<0||t>=1)return;
 for(let i=0;i<n;i++){
  const angle=i*2.4,v=5+14*rnd(i);
  const end=p.at(.4+t*v*.45,t*v*cos(angle),t*(v*sin(angle)+9)-9*t*t);
  scene.puff(end,2.82-t*1.88,1.32-.7*t,i%2?hue:0xfff9ca,(1-t)*.9,3,angle);
 }
 scene.puff(p.p,10*(1-t),9*(1-t),hue,.88*(1-t)**3,3);
}

// Direction is from nock to point. The tail feathers, binding and shaft
// rotate together when an arrow glances off the bronze shield boss.
function arrow({put},p,color,alpha){
 const a=p.scale(alpha);
 put('spike',a.move(-1.53).scale(1.86,.69,.72),steel,.93);
 put('shaft',a.move(-10).scale(7.74,.31,.31),0x5f3823,.24);
 for(const phi of [0,half]){
  put('box',a.move(-15.7).roll(phi).pitch(.09).scale(2.44,.18,1.06),color,.32,.28);
 }
 put('axle',a.move(-3.1).scale(.48,.46,.46),gold,.71);
}

function volley(scene,origin,angle,t,strength,enemy){
 for(let i=0;i<12;i++){
  const due=guardContact('check',2,i);
  const dt=t-due;
  if(dt<-.245)continue;
  const height=max(0,-dt)*323;
  const release=1-ramp(t,.68+.07*rnd(i),.9);
  const size=strength*release;
  if(size<.005)continue;
  const radial=origin.yaw(angle+2*PI*i/12);
  const r=23.5+3.5*rnd(i+91);
  const bounce=dt>0?.17*sin(78*dt)*Math.exp(-dt*21):0;
  const tip=radial.move(r+.49*height,0,1+height).pitch(1.115+bounce).yaw(PI);
  arrow(scene,tip,enemy,size);
  deflection(scene,tip,dt/.178,0xffa63e,6);
  if(dt<=0)scene.puff(tip.at(-15),2,10,0xffc451,.31*size,3);
 }
}

function encircle(scene,origin,angle,t,strength,enemy,take){
 const count=take?4:3;
 for(let i=0;i<count;i++){
  const wait=i*.019;
  const arrive=ramp(t,.078+wait,.374+wait);
  const contact=guardContact('check',take,i);
  const strike=ramp(t,.351+wait,contact);
  const withdraw=ramp(t,.621+wait,.87+wait);
  const guard=origin.yaw(angle+2*PI*i/count+(take?.39:0));
  const grip=guard.move(61-23*arrive-2*strike+13*withdraw,0,0).yaw(PI);
  const ready=strike*(1-withdraw);
  const size=.93*strength;
  const body=soldier(scene,grip.scale(size),enemy,10.3*arrive-5.82*withdraw,ready*.84,true);
  const direction=take?(1-ready)*1.4-.14:.37-.47*ready;
  const blade=body.move(5.5+2*ready,1.4,3.99).pitch(direction+.29*ready);
  if(take){
   scene.put('axle',blade.scale(2.46,.71,.71),iron,.55);
   scene.put('axle',blade.move(2).scale(.48,.9,2.68),gold,.87);
   scene.put('spike',blade.move(6.78).scale(5.48,.49,1.35),steel,.92,.16);
  }else{
   scene.put('shaft',blade.scale(7.74,.47,.47),enemy,.23);
   scene.put('spike',blade.move(8.2).scale(3.21,1.3,1.11),steel,.92);
   scene.put('flag',blade.move(4.65,0,1).scale(2.24,2.6,.93),enemy,.21,.26);
  }
  deflection(scene,blade.move(11),(t-contact)/.2,0xffab37);
  if(!i)standard(scene,grip.move(-3,-6,0).pitch(-.20+.13*arrive),enemy,.91*strength);
 }
}

function shieldWall(scene,origin,angle,t,strength,team,enemy,take){
 const count=[1,3,6][take];
 const settle=ramp(t,.39,.72);
 for(let j=0;j<count;j++){
  const wait=j*.011;
  const advance=ramp(t,.03+wait,.351+wait);
  const whirl=take===1?1.32*(1-advance):0;
  const due=guardContact('escape',take,j);
  const brace=ramp(t,.235+wait,.39+wait);
  const recoil=sin(PI*ramp(t,due,due+.124));
  const radial=origin.yaw(angle+2*PI*j/count-whirl);
  const r=mix(37,26.1,advance)-1.85*recoil;
  const foot=radial.move(r,0,0);
  const size=(take===0?1.31:.96)*strength;
  const guard=foot.scale(size).yaw(-.18*(1-brace));
  const beat=1.48-5.3*advance-1.6*settle;
  soldier(scene,guard,team,beat,.43*brace,true,false,.29*(1-brace),.37*brace);
  const boss=guard.move(5.4+brace*.74,0,8.4-recoil*.78)
    .pitch(.81-.68*brace+.17*recoil+.43*settle);
  shield(scene,boss,team,brace);
  if(take===0)standard(scene,guard.move(1.8,-5.8,0).yaw(half).pitch(.07),team,.98);
  const dt=t-due;
  if(dt<-.192||dt>.28)continue;
  const impact=boss.move(4.65,0,1.55);
  const end=impact.move(max(0,-dt)*211+max(0,dt)*128,1.63*max(0,dt),
   max(0,-dt)*93+max(0,dt)*(125-dt*289));
  const tilt=.42+max(0,dt)*21;
  arrow(scene,end.pitch(tilt).yaw(PI),enemy,strength*(1-ramp(dt,.12,.28)));
  deflection(scene,impact,dt/.192,0xbbf8ff,12);
 }
}

export function siege(scene,origin,angle,t,strength,team,enemy,take,escape){
 if(strength<.002)return;
 const hue=escape?0x72e7c9:0xe53e26;
 // A single wave accompanies the actual clash. Keep the lower plane
 // translucent so the palace markings keep their perspective and contrast.
 for(let j=0;j<2;j++){
  const u=(t-.398-j*.106)/.368;
  if(u<=0||u>=1)continue;
  const r=escape?18+31*u:51-30*u;
  scene.put('hoop',origin.move(0,0,1.22).pitch(half).scale(2.44,r,r),hue,.58,.58,
   strength*.44*sin(PI*u));
 }
 if(escape)shieldWall(scene,origin,angle,t,strength,team,enemy,take);
 else if(take===2)volley(scene,origin,angle,t,strength,enemy);
 else encircle(scene,origin,angle,t,strength,enemy,take);
}
