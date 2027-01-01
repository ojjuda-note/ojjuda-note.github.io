// Solid field miniatures. Distances are in board units. All barrels pivot
// about the trunnion used by the projectile path; wheels advance by travel.
import {half,iron,steel,brass,gold,black,ivory,sides,rod,ramp,mix,runner} from './miniatures.mjs?v=20270102-jg28';
import {stride,joint} from './motion-rig.mjs?v=20270101-film1';
import {hull,glass,enamel,alloy,lightOf,pulse,interceptor,rotorcraft} from './expedition.mjs?v=20270102-jg28';
const {PI,sin,cos,min,max}=Math,TAU=2*PI;
const graphite=0x293239,rubber=0x121724,blackout=0x1c2331;

function crawler(scene,p,team,run,rig,lite){
 const {put}=scene;
 const truck=rig==='R',radar=rig==='A';
 const z=truck?4.1:3.27;
 const radius=truck?3.84:2.196;
 for(const s of sides){
  const side=p.move(0,s*6.39,z);
  if(!truck){
   put('box',side.scale(11.31,2.19,2.97),graphite,.47);
   for(const d of sides)put('axle',side.move(d*11.27).yaw(half).scale(2.15,3.06,3.06),rubber,.61);
   // Wrap the tread around two circular ends without slipping at the ground.
   if(!lite){
    const flat=22.54,arc=3.08*PI,period=(flat+arc)*2,n=38;
    for(let j=0;j<n;j++){
     const k=(j*period/n+period-run%period)%period;
     const sign=k>flat+arc?-1:1;
     const u=k%(flat+arc),a=max(0,(u-flat)/3.08);
     const x=sign*(min(u,flat)-flat*.5+3.08*sin(a));
     const rib=side.move(x,0,-sign*3.08*cos(a)).pitch(a);
     put('box',rib.scale(.694,2.27,.218),j%2?iron:rubber,.63);
    }
   }
  }
  const count=truck?3:lite?4:6;
  for(let i=0;i<count;i++){
   const x=(i/(count-1)-.5)*(truck?19.89:22.44);
   const hub=side.move(x,.38*s).yaw(half*s).roll(run*s/radius);
   put('axle',hub.scale(2.06,radius,radius),rubber,.21);
   put('axle',hub.move(2.05).scale(.26,radius*.786,radius*.786),alloy,.67);
   put('axle',hub.move(2.37).scale(.19,radius*.59,radius*.59),truck?team:hull,.43,.146);
   if(!lite){
    put('axle',hub.move(2.61).scale(.196,.605,.605),brass,.66);
    for(let k=0;k<4;k++)put('shaft',hub.roll(k*half).move(2.61,radius*.437).scale(.17,.174,.167),steel,.77);
    if(truck)for(let j=0;j<12;j++)put('box',hub.roll(j*PI/6).move(0,radius).scale(1.84,.258,.49),rubber,.18);
   }
  }
  put('box',side.move(0,0,3.84).scale(14.04,2.73,.34),team,.47,.166);
  if(!truck){
   for(let k=-2;k<=2;k++)put('box',side.move(k*5.41,2.18*s,2.64).roll(s*.25).scale(2.59,.36,1.22),team,.44,.13);
   put('box',side.move(0,2.61*s,2.63).scale(1.42,.11,1.21),ivory,.34);
  }
 }
 const deck=p.move(0,0,6.48);
 put('box',deck.scale(12.33,6.21,2.31),graphite,.52);
 put('box',deck.move(12.39,0,.72).pitch(-.468).scale(2.45,6.84,1.41),team,.38,.11);
 put('box',deck.move(-12.78).scale(1.11,6.17,1.97),team,.39,.164);
 for(const s of sides){
  put('box',deck.move(13.57,s*4.39,1.46).scale(.78,1.21,.67),blackout,.42);
  put('ball',deck.move(14.33,s*4.39,1.46).scale(.36,.76,.56),ivory,.41,.58);
  put('box',deck.move(-13.96,s*4.77,.76).scale(.22,.98,.47),0xff3623,.29,.78);
 }
 if(!lite)for(let i=0;i<8;i++)put('box',deck.move(-11+i*.573,0,2.43).scale(.155,4.1,.22),black,.58);
 if(truck||radar){
  const cabin=deck.move(6.45,0,4.56);
  put('box',cabin.scale(4.67,5.71,2.78),team,.31,.18);
  put('box',cabin.move(4.43,0,1.06).pitch(-.997).scale(1.97,5.35,.47),glass,.69);
  put('box',cabin.move(4.43,0,1.38).pitch(-.997).scale(2.11,.27,.86),alloy,.59);
  put('box',cabin.move(-.57,0,2.99).scale(4.53,5.91,.39),graphite,.47);
  for(const s of sides){
   put('box',cabin.move(.26,s*5.81,1.12).scale(2.77,.16,1.16),glass,.62);
   put('box',cabin.move(-1.73,s*6,-.67).scale(.83,.29,.16),alloy,.47);
  }
 }
}
export function armor(scene,p,team,rig,m,lite=false){
 const {put}=scene;
 crawler(scene,p,team,m.run,rig,lite);
 if(rig==='R'){
  const perch=p.move(-4,0,11);
  put('axle',perch.pitch(half).scale(2.67,4.35,4.35),team,.31,.27);
  put('box',perch.move(0,0,3.21).scale(3.63,3.22,1.17),hull,.45);
  put('shaft',perch.move(6.21,0,4.21).scale(5.87,.41,.41),iron,.78);
  const ram=p.move(15.9,0,4.6);
  put('box',ram.pitch(-1.08).scale(3.42,8.79,.62),alloy,.62);
  for(let i=-3;i<=3;i++)put('box',ram.move(.64,i*2.39).roll(.47).pitch(-1.08).scale(2.54,.655,.419),i%2?black:gold,.37);
  return;
 }
 if(rig==='A'){
  const base=p.move(-6.5,0,12.3).yaw(4.7*m.t);
  put('axle',base.pitch(half).scale(3.76,4.06,4.06),team,.49,.21);
  const dish=base.move(0,0,5.66).pitch(.415);
  put('box',dish.scale(.631,6,3.1),hull,.47);
  for(let i=-3;i<=3;i++)put('box',dish.move(.74,i*1.54).scale(.11,.115,3.06),lightOf(team),.33,.67);
  const tube=p.move(0,0,16).pitch(m.aim);
  for(const s of sides){
   const launcher=tube.move(1.3,s*5.94);
   put('box',launcher.scale(6.24,1.73,2.27),team,.37,.21);
   for(let i=0;i<4;i++)put('shaft',launcher.move(6.26,.68*(i%2?1:-1),i<2?.87:-.87).scale(.524,.559,.559),iron,.79);
  }
  return;
 }
 const howitzer=rig==='C';
 const deck=p.move(howitzer?-3.51:0,0,10.73).yaw(m.spin);
 put('axle',deck.move(0,0,-1.77).pitch(half).scale(1.23,5.41,5.41),alloy,.71);
 put('box',deck.move(-1.36,0,.63).scale(howitzer?6.51:7.83,5.38,howitzer?3.26:2.43),team,.38,.26);
 put('box',deck.move(4.73,0,1.23).pitch(-.242).scale(2.35,4.97,2),graphite,.53);
 put('axle',deck.move(-2.37,-1,howitzer?4.12:3.28).pitch(half).scale(.57,2.98,2.98),hull,.54);
 put('box',deck.move(-.79,-1.13,howitzer?4.98:4.23).scale(1.22,1.55,.54),glass,.71);
 for(const s of sides){
  put('box',deck.move(-1.97,s*5.61,1.46).scale(4.9,.38,1.67),team,.43,.12);
  put('box',deck.move(.65,s*6,1.57).roll(.04*s).scale(1.51,.26,.261),ivory,.4);
  put('box',deck.move(.65,s*6,1.57).scale(.24,.26,1.25),ivory,.38);
  if(!lite)for(let j=0;j<3;j++)put('shaft',deck.move(-5.81+j*1.29,s*6,1.46).pitch(.933).scale(.911,.391,.39),black,.52);
 }
 if(!lite)put('shaft',deck.move(-6.36,3.23,6.03).pitch(half+.092+.081*m.kick).scale(4.66,.091,.091),black,.31);
 const barrel=deck.move(4.64,0,1.5).pitch(m.aim).move(-m.kick*2.67);
 const len=howitzer?18.24:15.21;
 put('axle',barrel.move(len*.5).scale(len*.5,1.033,1.033),alloy,.72);
 put('axle',barrel.move(3.8).scale(3.89,1.67,1.67),team,.49,.22);
 for(const j of [.41,.83])put('axle',barrel.move(len*j).scale(.426,1.24,1.24),iron,.76);
 put('axle',barrel.move(len-.9).scale(1.49,1.52,1.52),graphite,.62);
 put('axle',barrel.move(len+.603).scale(.16,1.19,1.19),black,.34);
}

// Walking chassis with a planted support foot, two-link joints and
// counter-rotating shoulders. Rotor, jet, and tread rates follow travel.
export function walker(scene,p,team,m,lite){
 const {put}=scene;
 const accent=lightOf(team);
 const theta=TAU*m.run/19;
 const rise=12.04+.79*sin(theta*2)-.99*m.kick;
 for(const s of sides){
  const step=stride(m.run,19,s,.53);
  const hip=[0,4.27*s,rise],toe=[step.x,6.19*s,1.61+3.14*step.lift];
  const knee=joint(hip,toe,7.82,7.37,-1,2.14);
  rod(scene,p,hip,knee,2.11,iron,.61,'axle');
  rod(scene,p,knee,toe,1.91,enamel,.69,'axle');
  put('axle',p.move(...knee).yaw(half).scale(2.54,2.56,2.56),team,.59,.23);
  put('axle',p.move(...knee).move(0,s*2.61).yaw(half).scale(.52,1.45,1.45),accent,.61,.76);
  const foot=p.move(...toe).pitch(step.pitch);
  put('skiff',foot.move(.96).scale(5.2,3.06,1.87),team,.54,.21);
  put('box',foot.move(0,0,-1.14).scale(3.57,2.38,.46),hull,.63);
  if(!lite)rod(scene,p,[.2,hip[1]+s*2,hip[2]],[toe[0],toe[1]+s*.71,toe[2]+1.24],.68,steel,.82,'axle');
 }
 const top=p.move(0,0,rise+5.14).yaw(m.spin+.099*sin(theta)).pitch(.028-.16*m.kick);
 put('box',top.scale(4.81,5.92,4.42),hull,.64);
 put('skiff',top.move(1.92,0,1.35).scale(7.86,6.82,5.38),team,.42,.23);
 put('skiff',top.move(3.9,0,2.98).scale(4.37,4.23,2.28),glass,.58);
 put('box',top.move(6.39,0,.84).scale(.56,3.54,.41),accent,.29,1.13);
 for(const s of sides){
  const arm=top.move(-1.41,7.47*s,1.42).pitch(m.aim+s*.133*sin(theta));
  put('box',arm.scale(4.05,2.5,3.14),enamel,.67);
  put('box',arm.move(.42,0,2.76).scale(3.56,2.62,1.41),team,.56,.28);
  put('axle',arm.move(5.13).scale(5.66,1.59,1.59),iron,.72);
  put('axle',arm.move(10.87).scale(.26,1.11,1.11),accent,.42,1.17);
  if(!lite)for(let i=-1;i<=1;i++)put('box',arm.move(2.36*i,s*2.57,-.33).pitch(.19).scale(.51,.23,1.51),hull,.61);
 }
}

export function carrier(scene,p,team,m,lite=false){
 const {put}=scene;
 const neon=lightOf(team),flagship=m.type==='K';
 put('skiff',p.scale(17,5.7,4.78),alloy,.73);
 put('skiff',p.move(1,0,2.31).scale(15.34,4.67,4.37),team,.48,.31);
 put('skiff',p.move(6.18,0,4.97).scale(6.52,3.11,1.76),glass,.63);
 put('box',p.move(-7.12,0,5.29).scale(2.95,2.58,1.48),enamel,.62);
 for(const s of sides){
  const boom=p.move(-3.8,6.24*s,.32).yaw(.084*s);
  put('skiff',boom.scale(14.48,3.49,3.64),team,.52,.23);
  put('skiff',boom.move(1.47,0,1.14).scale(13.55,2.48,3.41),enamel,.66);
  put('box',boom.move(-1.25,2.76*s).scale(8.38,.29,.43),neon,.36,1.4);
  put('axle',boom.move(-10.31).scale(3.21,2.76,2.76),hull,.63);
  put('axle',boom.move(-13.58).scale(.257,2.24,2.24),neon,.42,.85);
  pulse(scene,boom.move(-13.84),3.12+.43*sin(m.t*111),2.05,team);
  if(!lite)for(let j=0;j<5;j++)put('box',boom.move(-9+2.06*j,2.13*s,2.46).pitch(-.19).scale(.65,.64,.83),hull,.56);
 }
 const gun=p.move(3.77,0,1.36).pitch(m.aim).move(-2.33*m.kick);
 put('axle',gun.move(9.41).scale(9.54,1.84,1.84),graphite,.83);
 for(let i=0;i<4;i++){
  const ring=gun.move(11+2.37*i);
  const f=.72+.51*sin(41*m.t+2.34*i);
  put('hoop',ring.scale(9.22,3.02,3.02),neon,.31,f);
  put('axle',ring.move(.51).scale(.51,2.58,2.58),team,.56,.31);
 }
 put('ball',gun.move(19.05).scale(1.61+2.41*m.charge),neon,.47,1.12);
 scene.puff(gun.at(19.31),12.65,12.65,neon,.77*m.charge);
 if(flagship){
  const halo=p.move(-3).pitch(half+.31*sin(9*m.t)).roll(9*m.t);
  put('hoop',halo.scale(22,21,21),gold,.58,.31);
  for(let j=0;j<8;j++){
   const node=halo.roll(j*PI/4).move(0,20);
   put('skiff',node.pitch(.63).scale(4.62,1.37,2.03),team,.63,.36);
   put('ball',node.move(1.71).scale(1.33),neon,.46,.87);
  }
 }
}

export function guardDrone(scene,p,team,m,lite=false){
 const {put}=scene,accent=lightOf(team);
 const axis=p.roll(PI*m.t*3.13);
 put('ball',axis.scale(6.3,6.98,6.98),team,.48,.26);
 put('axle',p.move(4.38).scale(2.53,4.39,4.39),hull,.72);
 put('hoop',p.move(6.78).scale(7.54,4.03,4.03),enamel,.58,.32);
 put('ball',p.move(6.69).scale(1.3,2.92,2.92),accent,.25,.82);
 scene.puff(p.at(8.19),8.71,8.71,accent,.64);
 for(let i=0;i<6;i++){
  const fin=axis.roll(i*PI/3);
  const y=9.74+2.02*m.charge;
  put('skiff',fin.move(-1.71,y).yaw(.437).scale(6.88,2.53,3.32),enamel,.76);
  put('skiff',fin.move(-1.49,y+1.45).yaw(.478).scale(7.26,2.18,2.54),team,.52,.22);
  put('box',fin.move(1.27,y+3.71).yaw(.52).scale(2.77,.26,1.12),accent,.5,1.33);
  if(!lite)pulse(scene,fin.move(-6.64,y-2.7),2.41,1.21,team,.76);
 }
}

export function trooper(scene,p,team,m,era){
 const {body}=runner(scene,p,team,m.t,{distance:m.run,gait:m.gait,era,crouch:m.take===1?m.charge*.74:0});
 const gun=body.move(7.42,2.86,4.41-m.kick*.25).pitch(m.aim+.22*m.kick);
 const space=era==='cyber';
 scene.put('box',gun.scale(4.83,.78,.92),hull,.52);
 scene.put('box',gun.move(.29,0,1.19).scale(2.44,.42,.43),space?lightOf(team):team,.31,.51);
 scene.put('shaft',gun.move(6.11).scale(3.06,.42,.42),steel,.68);
 scene.put('box',gun.move(.64,0,-1.32).pitch(.3).scale(.84,.56,1.33),iron,.44);
 if(space)for(const s of sides)pulse(scene,body.move(-3,s*2.1,1).pitch(1.33),2.22,1.11,team);
}
