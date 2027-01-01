import {stride,joint} from './motion-rig.mjs?v=20270101-film1';
// Miniatures share an oiled bronze, lacquer and silk palette. All motion
// below uses articulated solid parts, with +X pointing along the attack.
import {smooth,ramp,mix,rnd,sides} from './scene-math.mjs?v=20270102-jg28';
import {Pose} from './capture-3d.mjs?v=20270102-jg28';
const {PI,sin,cos,atan2,hypot,max,min}=Math,half=PI*.5;
const brass=0xe5a34c,gold=0xffd47b,rust=0x76321e,bronze=0x755333,steel=0xa9c5c8;
const iron=0x343843,black=0x161520,ivory=0xffedd0,oak=0xa65e32;
// Same sRGB pigments as the board's position and player indicators.
export const colors={c:0x1c63c7,h:0xd22f36};

function rod(scene,p,a,b,r,color,metal=.12,key='shaft'){
 const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],d=hypot(dx,dy,dz);
 const basis=p.move(...a).yaw(atan2(dy,dx)).pitch(atan2(dz,hypot(dx,dy)));
 scene.put(key,basis.move(d*.5).scale(d*.5,r,r),color,metal);
}
function wheel({put},p,r,turn){
 const w=p.yaw(half).roll(-turn);
 put('hoop',w.scale(r*3,r,r),iron,.84);
 put('hoop',w.scale(r*2.7,r*.9,r*.9),brass,.85);
 put('axle',w.scale(2.65,r*.32,r*.32),bronze,.7);
 put('axle',w.scale(3,r*.22,r*.22),gold,.88);
 for(let i=0;i<10;i++){
  const spoke=w.roll(i*PI*.2);
  put('box',spoke.move(0,.54*r).scale(.66,r*.36,.45),i%2?oak:rust,.26);
  put('ball',spoke.move(0,.85*r).scale(1.31,.48,.47),gold,.85);
 }
}
function standard(scene,p,flag,scale=1){
 const {put}=scene,f=p.scale(scale);
 put('shaft',f.move(0,0,9).pitch(half).scale(12,.39,.39),bronze,.52);
 put('spike',f.move(0,0,22).pitch(half).scale(2,1.14,1.14),gold,.86);
 put('flag',f.move(-7.2,0,15.5).scale(7.24,9,4.55),flag,.14,.26,1,flag===colors.c?0:7);
 for(const side of sides)put('flag',f.move(-7.2,0,15.5+side*4.36).scale(7.25,9.1,.28),gold,.38);
 for(let i=0;i<3;i++)put('flag',f.move(-10.2-i,0,8.4-i*1.4).scale(5-i*.64,7,.45),i%2===0?flag:gold);
}
function cannon(scene,p,t,team,take=0,elevation=take===1?.69:take===2?.32:.21){
 const {put}=scene;
 const fire=take===2?max(...[.258,.285,.312].map(start=>ramp(t,start,start+.012)*(1-ramp(t,start+.012,start+.034)))):
  ramp(t,.312,.354)*(1-ramp(t,.354,.47));
 const base=p.move(-3*fire,0,0);
 put('box',base.move(-2,0,5.6).scale(15,7.4,2.25),team,.17,.14);
 put('axle',base.move(-5,0,7.75).yaw(half).scale(12,1.52,1.52),iron,.8);
 for(const s of sides){
  const side=base.move(0,6.6*s,0);
  put('box',side.move(-2,0,9.8).pitch(.14).scale(10,1.28,3.66),team,.24,.21);
  put('box',side.move(-2,0,13.4).pitch(.14).scale(10.18,1.33,.43),brass,.78);
  for(let j=-1;j<=1;j++)put('ball',side.move(j*7-1,s,9.2+j).scale(.8,.91,.8),gold,.9);
  wheel(scene,base.move(-5,s*10.8,7.7),7.6,-fire*.48);
 }
 const pivot=base.move(0,0,14);
 put('axle',pivot.yaw(half).scale(9,1.5,1.5),brass,.92);
 const tube=pivot.pitch(mix(.08,elevation,ramp(t,.093,take===2?.241:.301))+fire*.09).move(4.1-3.5*fire);
 put('barrel',tube.scale(18.2,6.45,6.45),0x475258,.86);
 put('axle',tube.move(-8.26).scale(2.1,6.55,6.55),team,.17,.24);
 put('axle',tube.move(.12).scale(1.53,5.94,5.94),team,.17,.24);
 put('ball',tube.move(-18.5).scale(2.82,3.5,3.5),brass,.76);
 put('axle',tube.move(5).scale(.5,3.63,3.63),black,0);
 for(const [x,r,width] of [[-14.1,6.93,.65],[-10.8,6.88,.31],[-5,6.5,.81],
  [2,5.92,.34],[4.1,5.74,.32],[13.8,5.17,.56],[16.72,5.78,.67],[18.11,5.48,.32]]){
  put('hoop',tube.move(x).scale(width/.062,r,r),x===-5?bronze:brass,.93);
 }
 for(let j=0;j<12;j++){
  const side=tube.roll(j*PI/6);
  put('ball',side.move(-8.32,6.4).scale(1.36,.42,.46),gold,.88);
  put('box',side.move(8.26,5).pitch(.1).scale(3.83,.35,.132),brass,.83);
 }
 standard(scene,base.move(-13,-5,7).pitch(.26),team,.82);
}
function horse(scene,p,beat,team,armour=false){
 const {put}=scene;
 const step=sin(beat);
 const coat=armour?0x92543e:0xad6a50,mane=0x241a1b;
 const period=armour?35.2:31.6;
 const distance=beat*period/(2*PI),bounce=.75*sin(2*beat-.94);
 const body=p.move(0,0,11.7+bounce).pitch(.058*step).roll(.019*cos(beat));
 put('ball',body.scale(9.33,3.57,3.66),coat);
 put('ball',body.move(-5.7).scale(4.13,3.52,3.84),coat);
 put('ball',body.move(6,0,.18).scale(3.81,3.61,4.58),coat);
 put('ball',body.move(0,0,1.5).scale(5.81,3.92,3.44),team,.2,.28);
 put('ball',body.move(-.8,0,3.38).scale(4.61,3.43,1.96),rust,.18);
 for(const x of [-4.3,3.45]){
  put('hoop',body.move(x,0,.85).scale(3.6,4.1,4.4),brass,.65);
 }
 const neck=body.move(6.71,0,1.4).pitch(1+.123*sin(beat-.28));
 put('ball',neck.move(3.5).scale(6.21,2.58,2.94),coat);
 for(let j=0;j<7;j++)put('ball',neck.move(j+1.25,0,2.12).pitch(-.52-.22*sin(beat-j*.081)).scale(2.74,.82,1.15),mane);
 const head=neck.move(8.53,0,.13).pitch(-1.49+.094*sin(beat-.68));
 put('ball',head.move(1.89).scale(4.42,2.08,2.58),coat);
 put('ball',head.move(4.84,0,-.22).scale(2.25,1.72,1.89),0x342021);
 put('hoop',head.move(4.04).scale(4,2.02,2.18),brass,.74);
 put('hoop',head.move(1.2).scale(4.3,2.33,2.68),iron,.67);
 put('hoop',head.move(2.58).scale(10,2.35,2.69),team,.24,.18);
 put('ball',head.move(1.64,0,2.3).pitch(-.21).scale(2.85,1,.42),armour?brass:team,.26,.21);
 for(const s of sides){
  put('spike',head.move(-.93,s*1.24,2.14).pitch(2.38).scale(1.8,.62,.77),coat);
  put('ball',head.move(1.6,s*1.96,.72).scale(.61,.41,.53),black);
  put('ball',head.move(1.8,s*2.28,.83).scale(.23),ivory,.25,.68);
  put('ball',head.move(5.55,s*1.42,.16).scale(.46,.39,.28),black);
  const slack=.49+.32*cos(beat-.43);
  rod(scene,body,[11.1,1.92*s,7.2],[6.61,2.57*s,5.61-slack],.17,gold,.33);
  rod(scene,body,[6.61,2.57*s,5.61-slack],[2.3,2.8*s,4.39],.17,gold,.33);
  if(armour){
   for(let i=0;i<4;i++)put('box',body.move(-4.8+i*2.38,s*3.65,.27).pitch(-.24).scale(1.28,.31,2.16),i%2?team:brass,i%2?.17:.72,.16);
  }
  for(const f of sides){
   // The leading hind hoof, diagonal pair and trailing fore hoof land at
   // different phases. Solve knee and hock in the plane of each leg.
   const offset=(f===1?.42:0)+(s>0?.131:0);
   const foot=stride(distance+period*offset,period,1,.284);
   const hip=[f*5.92,s*2.16,11.34+bounce+f*.343*step];
   const fetlock=[f*6.21+foot.x,s*2.33,1.41+foot.lift*3.59];
   const knee=joint(hip,fetlock,5.76,5.41,f,1.86);
   rod(scene,p,hip,knee,1.53,coat,.06);
   rod(scene,p,knee,fetlock,.79,coat,.05);
   put('ball',p.move(...knee).scale(1.08,.93,1.14),coat);
   const ankle=p.move(...fetlock);
   put('axle',ankle.pitch(half).scale(.63,.84,.92),ivory);
   put('axle',ankle.move(.17,0,-.73).pitch(half+foot.pitch*.51)
    .scale(.67,.98,1.12),iron,.27);
  }
 }
 for(let j=0;j<5;j++){
  put('ball',body.move(-11-j*.62,j*.19*sin(beat-.34*j),-1.62-j*.43).pitch(.43+.26*sin(beat-.17*j)-j*.13).scale(4.65,.8,.9),mane);
 }
}
function chariot(scene,p,progress,team,pair=false,impact=0){
 const {put}=scene;
 const box=p.move(-6,0,7.34+.21*sin(progress*.51)+.83*impact).pitch(-.094*impact).roll(.027*sin(progress*.14));
 put('box',box.scale(9.7,8.45,1.1),rust,.14);
 put('box',box.move(0,0,1.26).scale(9.95,8.62,.35),brass,.74);
 put('box',box.move(0,0,-1.33).scale(9,8.45,.87),team,.15,.27);
 put('shaft',box.yaw(half).scale(12.2,1.2,1.2),bronze,.7);
 for(const side of sides){
  wheel(scene,p.move(-6,side*10.77,7.5),7.37,progress/7.35);
  const wall=box.move(.48,side*7.74,5.39);
  put('box',wall.scale(9.31,.96,3.65),team,.17,.29);
  for(const h of [-3.48,3.6])put('box',wall.move(0,0,h).scale(9.59,1.08,.58),brass,.81);
  for(let j=0;j<5;j++){
   put('box',wall.move((j-2)*4.25,side*.91,0).scale(.32,.42,3.57),gold,.79);
   put('ball',wall.move((j-2)*4.25,side*1.38,0).scale(.64),brass,.72);
  }
  rod(scene,box,[8,side*7.4,1.2],[30,side*4.5,3.6],.73,brass,.7);
  rod(scene,box,[1,side*6.14,9],[39,side*2.,9.97],.22,iron,.26);
 }
 const front=box.move(9.15,0,6.2).pitch(.3);
 put('box',front.scale(1.07,8.44,5.48),team,.14,.28);
 put('axle',front.move(1).scale(.56,5.35,5.35),brass,.78);
 put('ball',front.move(1.1).scale(2.8,4.49,4.49),bronze,.92);
 standard(scene,box.move(-7.53,-5.3,7).pitch(.19),team,1.17);
 soldier(scene,box.move(-.86,0,1.4).scale(.87),team,progress*.043,.22+.59*impact,true);
 if(pair){
  for(const s of sides){
   horse(scene,p.move(20,5*s,0),progress*PI/17.6+s*.72,team,true);
   rod(scene,box,[9,4*s,1.42],[28,8*s,3.84],.42,gold,.8);
  }
 }else horse(scene,p.move(20,0,0),progress*PI/17.6,team,true);
}

function soldier(scene,p,team,beat,lunge=0,rank=false,mounted=false,look=0,kneel=0){
 const {put}=scene;
 const period=14.03,distance=period*beat/(2*PI);
 const gait=mounted?0:(1-kneel)*(1-lunge*.67);
 const drop=6.68+.58*sin(beat*2)*gait-3.09*kneel-.61*lunge;
 const body=p.move(0,.22*gait*sin(beat),mounted?1.72:drop)
  .yaw(.109*sin(beat-.71)*gait+.18*lunge)
  .pitch(-.08-.32*lunge-.47*kneel).roll(.055*gait*cos(beat));
 for(const s of sides){
  const swing=stride(distance,period,s);
  if(mounted){
   const leg=body.move(0,2*s).roll(s*.92).pitch(-half+.41);
   put('shaft',leg.move(2.16).scale(2.43,1.33,1.55),0x533848);
   const shin=leg.move(3.64).roll(-s*.86).pitch(-.66);
   put('axle',shin.move(1.44).scale(1.88,1.23,1.21),iron,.36);
   put('ball',shin.move(3.1,0,1).scale(.87,1.28,1.83),black,.18);
  }else{
   const hip=[0,1.41*s,drop],boot=[swing.x*gait+s*(2.82*lunge+2.53*kneel),
    s*(1.57+.25*kneel),.89+swing.lift*2.3*gait];
   const knee=joint(hip,boot,3.49,3.31,1,1.04);
   if(s<0)knee[2]=mix(knee[2],1.01,kneel);
   rod(scene,p,hip,knee,1.32,0x533848);
   rod(scene,p,knee,boot,1.08,iron,.33,'axle');
   put('ball',p.move(...knee).scale(1.38,1.26,1.34),0x50353e);
   put('ball',p.move(...boot).pitch(swing.pitch*gait).move(.65).scale(1.82,1.33,.93),black,.17);
  }
  const shoulder=body.move(0,3.34*s,5.8);
  put('ball',shoulder.scale(2.71,1.4,1.45),rank?brass:iron,.65);
  const pump=mounted?.37*sin(beat):-.56*swing.x*gait;
  const elbow=[.25+pump+1.86*lunge,4.37*s,2.77+1.18*lunge+.31*pump];
  const hand=[(rank?3.7:2.2)+lunge*(s===1?4:1)+pump,s*2.82,3.35+(s===1?-1:1)+.52*pump];
  rod(scene,body,[0,3.36*s,5.3],elbow,1.14,team,.16);
  rod(scene,body,elbow,hand,.97,team,.18);
  put('ball',body.move(...elbow).scale(1.13),team,.24);
  put('ball',body.move(...hand).scale(1.22),0xeab17f,.1);
 }
 put('ball',body.move(0,0,3.47).scale(2.6,3.7,4.89),team,.16,.31);
 for(let i=0;i<5;i++)put('axle',body.move(0,0,i*1.03+.69).pitch(half)
  .scale(.51,3.52-i*.13,2.94-i*.1),i===1?brass:team,i===1?.73:.23,.21);
 put('box',body.move(2.68,0,3.4).roll(.79).scale(.47,1.22,1.22),gold,.72);
 const head=body.move(.49,0,9.51).yaw(look).pitch(.13+.16*lunge-kneel*.3);
 put('ball',head.scale(2.41,2.51,2.83),0xe8a87a);
 put('helm',head.move(-.17,0,1.82).pitch(half).scale(2.42,2.89,2.86),team,.45,.16);
 put('hoop',head.move(0,0,.55).pitch(half).scale(3,3.13,3.13),gold,.8);
 put('box',head.move(2.08,0,-1.29).scale(.47,1.88,.79),iron,.65);
 for(const s of sides){
  put('ball',head.move(2.31,.86*s,-.17).scale(.34,.53,.58),ivory,.03);
  put('ball',head.move(2.56,.81*s,-.18).scale(.19,.29,.456),black);
 }
 put('ball',head.move(-.68,0,4.02).pitch(-.68+.18*sin(beat-.46)).scale(2.66,.8,1),team,.11,.35);
 if(rank){
  for(const s of sides)put('spike',head.move(-.51,2*s,3.3).yaw(.66*s).pitch(2.09).scale(2.3,.65,.88),gold,.8);
 }
 put('flag',body.move(-5.72,0,5.63).pitch(.217+.12*sin(beat-.7)-.18*lunge+.24*kneel).scale(4.56,4.45,2.28),team,.08,.42);
 return body;
}
function spear(scene,p,team,beat,lunging){
 const {put}=scene;
 const man=soldier(scene,p,team,beat,lunging);
 const lance=man.move(2+lunging*5,1.3,4.2).pitch(.49-.13*lunging);
 put('shaft',lance.scale(13.89,.59,.59),team,.24,.2);
 put('shaft',lance.move(11).scale(.89,.74,.74),gold,.72);
 put('spike',lance.move(14.65).scale(3.25,1.22,1.11),steel,.91);
 put('flag',lance.move(8.7,0,-.78).scale(2.41,3.52,.87),team,.12,.35);
}
function shield(scene,p,team,power){
 const {put}=scene;
 put('axle',p.scale(1.5,7.6,7.6),team,.29,.27);
 put('hoop',p.move(1.3).scale(14,7.79,7.79),gold,.86);
 put('hoop',p.move(1.44).scale(6.5,4.56,4.56),brass,.88);
 put('ball',p.move(1.3).scale(2.27,3.7,3.7),bronze,.88);
 for(let j=0;j<12;j++){
  const area=p.roll(j*PI/6);
  put('ball',area.move(1.62,6.34).scale(.45,.57,.57),gold,.86);
  put('box',area.move(1.57,5.11).scale(.19,.8,.22),gold,.66);
 }
 put('spike',p.move(3.46).scale(2.21,1.73,1.73),steel,.89,power*.63);
}
function elephant(scene,p,beat,team,lift,swing=0){
 const {put}=scene;
 const height=14+.61*sin(beat*2-.55)+1.18*lift;
 const body=p.move(0,.31*sin(beat),height).pitch(lift*.28).roll(.036*sin(beat));
 const skin=0x657681;
 put('ball',body.scale(13.46,7.8,8.49),skin,.12);
 put('ball',body.move(-1,0,4.38).scale(9.04,8.1,6.04),team,.17,.26);
 put('box',body.move(-1,0,9.15).scale(6.2,5.9,1.15),rust,.21);
 for(const s of sides){
  put('box',body.move(-1,s*7.5,2.42).scale(7.03,.46,4.93),team,.2,.32);
  put('box',body.move(-1,s*7.9,-2.28).scale(7.15,.34,.56),gold,.8);
  for(let i=0;i<5;i++){
   const patch=body.move((i-2)*2.54-1,s*8,1).pitch(.78);
   put('box',patch.scale(.93,.33,.93),brass,.72);
  }
  for(const f of sides){
   const period=23.7;
   const foot=stride(beat*period/(2*PI)+(f<0?.32*period:0),period,s,.536);
   const liftFoot=f>0?lift*(3.21+.37*s):0;
   const hip=[f*7.06,s*4.57,height-2.4+lift*2.01*f];
   const toe=[f*7.06+foot.x+liftFoot*.47,s*4.69,1.35+foot.lift*1.98+liftFoot];
   const knee=joint(hip,toe,5.28,5.35,f,2);
   rod(scene,p,hip,knee,2.83,skin,.1,'axle');
   rod(scene,p,knee,toe,2.68,skin,.12,'axle');
   put('ball',p.move(...knee).scale(2.9,2.78,2.28),skin,.1);
   const sole=p.move(...toe).pitch(.17*foot.pitch);
   put('axle',sole.pitch(half).scale(1.38,2.84,3.13),skin,.14);
   put('axle',sole.move(0,0,1.41).pitch(half).scale(.57,2.87,3),brass,.58);
   for(let j=-1;j<=1;j++)put('ball',sole.move(2.39,j*1.44,-.61).scale(.93,.68,.67),ivory);
  }
 }
 const tail=[-15,1.46*sin(beat),-4.21];
 rod(scene,body,[-11,0,.24],tail,.41,skin);
 put('ball',body.move(...tail).pitch(.93).scale(1.93,.65,.79),iron);
 const head=body.move(10.81,0,2.04).yaw(.13*swing).pitch(.09+lift*.25+.073*sin(beat-.4));
 put('ball',head.scale(6.25,6.59,7.98),skin);
 put('ball',head.move(2.3,0,4.94).scale(4.74,5.99,3.85),team,.23,.27);
 put('box',head.move(6.15,0,3.11).roll(.79).scale(.44,2.69,2.69),brass,.84);
 for(const s of sides){
  put('ball',head.move(-.1,6.23*s,0).yaw(s*(.29+.18*sin(beat-.68)+.11*lift)).scale(2.26,4.72,6.61),0x52646d);
  put('ball',head.move(4.42,4.3*s,1.16).scale(.76,.78,.67),black);
  put('ball',head.move(4.84,4.69*s,1.28).scale(.26),gold,.23,.5);
  const tusk=head.move(5.51,3.47*s,-2.47).yaw(.21*s).pitch(-.44);
  put('axle',tusk.move(2.26).scale(2.42,1.36,1.39),ivory,.09);
  put('axle',tusk.move(1.09).scale(.52,1.61,1.61),brass,.73);
  put('spike',tusk.move(4.22).pitch(.86).move(2.66).scale(3.04,1.31,1.31),ivory,.1);
 }
 let trunk=head.move(4.1,0,.49).yaw(swing*.78).pitch(-1.12+lift*.87+Math.abs(swing)*.65);
 for(let i=0;i<10;i++){
  const r=2.53-i*.142;
  put('ball',trunk.scale(r*1.15,r,r),skin);
  if(i===5||i===8)put('hoop',trunk.scale(5,r*1.06,r*1.06),gold,.63);
  trunk=trunk.move(1.63).pitch(.038+.36*smooth(i/9)+lift*.081+.047*sin(beat-i*.4)).yaw(.047*sin(beat-.21*i)+.084*swing);
 }
 standard(scene,body.move(-4,0,10.63),team,.74);
}
function royal(scene,p,team){
 const {put}=scene;
 put('box',p.scale(11.55,11.55,3.81),team,.31,.28);
 put('box',p.move(0,0,-3.31).scale(11.78,11.78,1.11),team,.24,.1);
 put('box',p.move(0,0,3.42).scale(11.98,11.98,.68),brass,.84);
 put('box',p.move(0,0,4.61).scale(9.41,9.41,.86),team,.27,.29);
 for(let s=0;s<4;s++){
  const q=p.yaw(s*half);
  for(let i=-2;i<=2;i++)put('box',q.move(11.63,4.34*i,0).roll(.78).scale(.18,1.45,1.45),gold,.82);
  put('ball',q.move(6.45,6.45,6.17).scale(1.66),brass,.84);
  put('hoop',q.move(0,0,9.5).pitch(half*.22).scale(20,6.43,6.43),brass,.86);
 }
 put('ball',p.move(0,0,11.89).scale(4.26),team,.64,.33);
 put('hoop',p.move(0,0,16.3).yaw(half).scale(14,3.81,3.81),brass,.92);
}

// The runner leans from the pelvis. His knees point forward, his hands
// reach for the ground before impact, then support his weight as he rises.
function gunner(scene,p,t,team,take,near){
 const shot=take===2?.258:.312;
 const load=ramp(t,.113,shot-.057),pull=ramp(t,shot-.046,shot+.013);
 const brace=sin(PI*.5*ramp(t,shot-.052,shot))*(1-ramp(t,.354,.481));
 const recoil=sin(PI*ramp(t,shot,shot+.071));
 const body=p.move(-3.16*pull-.83*recoil,0,0);
 const gaze=near*(-.66*(1-pull)+.24*ramp(t,.362,.54));
 const stance=runner(scene,body,team,t,{distance:3.16*pull,gait:.61*sin(PI*pull),
  crouch:.25*load*(1-pull)+.83*brace+.14*recoil,look:gaze,cover:brace,
  alarm:.55*load*(1-pull),shut:recoil,reach:load*(1-pull)});
 // The match burns down as it approaches the vent, well away from the muzzle.
 const flame=load*(1-ramp(t,shot-.018,shot+.007));
 if(flame>.001){
  const hand=stance.palms[near===1?0:1];
  const stick=hand.yaw(-near*.79).pitch(.09+.32*load);
  scene.put('shaft',stick.move(3.44).scale(3.68,.24,.24),bronze,.2);
  scene.put('ball',stick.move(7.12).scale(.43,.39,.44),0xff9325,.21,.91);
  scene.puff(stick.at(7.42),2.61,3.4,0xff9427,flame*.91);
  for(let i=1;i<5;i++)scene.puff(stick.at(7.52-.24*i,0,i*(.93+.26*sin(t*68+i))),
   1.3,.87,0xffde6e,.89*flame*(1-i/5));
 }
}
function runner(scene,p,team,t,m){
 const {put}=scene;
 const {distance,gait,down=0,flight=0,push=0,bounce=0,look=0,reach=0,lead=false}=m;
 const {cover=0,crouch=0,alarm=0,shut=0,era='oak'}=m;
 const fleet=era==='cyber',modern=era==='plastic',suit=fleet||modern;
 const accent=fleet?(team===colors.c?0x63eaff:0xff9572):0xacbfc8;
 const period=13.8,cycle=distance*PI*2/period;
 const swing=sin(cycle+.7)*gait;
 const air=(1-cos(2*cycle-2.4))*.5*gait;
 const height=mix(6.48+.86*air,2.82,down)+1.72*flight+.64*bounce+.14*push-2.14*crouch;
 const lean=-.067-.273*gait-1.398*down-.34*flight-.41*push-.26*crouch+.12*alarm;
 const body=p.move(0,.23*swing,height).pitch(lean).yaw(.194*swing).roll(.055*swing+.12*bounce);
 const palms=[];
 for(const side of sides){
  const foot=stride(distance,period,side);
  const stumbleLeg=side<0?1:.48;
  const footX=mix(.21*side+gait*foot.x,-6.48+.49*side+1.86*push,down)-flight*2.72;
  const footZ=.97+foot.lift*2.33*gait+flight*3.74*stumbleLeg+
   down*(1.6+2.12*bounce)*stumbleLeg*(1-push);
  const hip=[0,1.49*side,height-.18];
  const boot=[footX,1.55*side,footZ];
  const knee=joint(hip,boot,3.46,3.22,1,1.12);
  rod(scene,p,hip,knee,1.36,0x593944);
  rod(scene,p,knee,boot,1.17,iron,.36,'axle');
  put('ball',p.move(...knee).scale(1.33,1.32,1.23),0x452c36);
  put('ball',p.move(...boot).pitch(foot.pitch*gait-.68*down-.42*flight).move(.75).scale(1.91,1.22,.96),black,.21);
  const shoulder=[0,3.32*side,5.79];
  const pump=-foot.x*.82*gait;
  const lifted=side>0?1:-1;
  const bracing=ramp(down+.63*flight,0,.82);
  const elbow=[mix(.51+pump,1.3,bracing),side*(4.39+1.56*reach),mix(3.11+Math.abs(pump)*.19,7.5-3.13*push,bracing)];
  const hand=[mix(2.92+pump,2.42,bracing),side*(3.9+.84*reach),
   mix(3.32+pump*.58+lifted*1.07+reach*(5.25+1.91*lifted),9.23-5.51*push,bracing)];
  if(cover>0){
   hand[0]=mix(hand[0],.64,cover);
   hand[1]=mix(hand[1],2.76*side,cover);
   hand[2]=mix(hand[2],8.74,cover);
   elbow[0]=mix(elbow[0],3.44,cover);
   elbow[1]=mix(elbow[1],4.67*side,cover);
   elbow[2]=mix(elbow[2],6.09,cover);
  }
  put('ball',body.move(...shoulder).scale(2.08,1.74,1.45),lead?brass:iron,.67);
  rod(scene,body,shoulder,elbow,1.11,team,.19);
  rod(scene,body,elbow,hand,.94,team,.16);
  put('ball',body.move(...elbow).scale(1.13),team,.28,.21);
  const palm=body.move(...hand);
  palms.push(palm);
  put('ball',palm.scale(1.02,1.14,1.17),0xe6ab79,.1);
 }
 put('ball',body.move(0,0,3.27).scale(2.61,3.75,4.92),team,.23,.19);
 put('helm',body.move(0,0,-.13).pitch(half).scale(2.04,3.82,3.24),team,.21,.27);
 for(let i=0;i<4;i++)put('axle',body.move(0,0,.73+i*1.08).pitch(half)
  .scale(.53,3.42-i*.11,2.86-i*.077),i===1?brass:team,i===1?.76:.16,.23);
 if(suit){
  put('box',body.move(1.57,0,3.88).scale(1.43,2.68,2.66),0x2b3b47,.32);
  put('box',body.move(3.04,0,4.49).scale(.21,2.38,.63),team,.43,.51);
  put('box',body.move(-2.72,0,3.35).scale(1.46,2.83,3.21),iron,.58);
  for(const s of sides){
   put('box',body.move(3.19,1.25*s,2.43).scale(.51,1.07,.72),accent,.63);
   if(fleet){
    put('axle',body.move(-3,2.16*s,3.52).pitch(half).scale(3.82,1.26,1.26),steel,.75);
    scene.puff(body.at(-3,2.16*s,-1.14),2.55,4.28,accent,gait*.87);
   }
  }
 }else put('box',body.move(2.61,0,3.35).roll(.79).scale(.41,1.26,1.24),gold,.76);
 const head=body.move(.38,0,9.1+.34*flight+1.15*bounce).yaw(look).pitch(.11+.16*gait+.15*down+.34*push+.25*alarm-.22*crouch);
 put('ball',head.scale(2.43,2.58,2.77),0xeab17f);
 put('helm',head.move(-.19,0,1.86).pitch(half).scale(2.41,2.94,2.91),team,.48,.23);
 put('hoop',head.move(0,0,.68).pitch(half).scale(3.02,3.17,3.17),gold,.81);
 put('box',head.move(2.44,0,-1.33).scale(.4,1.84,.77),iron,.43);
 if(suit){
  put('ball',head.move(-.93,0,-.14).scale(2.52,2.84,2.86),iron,.43);
  put('box',head.move(2.23,0,1.07).scale(1.42,2.3,.29),team,.38,.29);
  if(fleet)put('ball',head.move(2.47,0,.07).scale(.48,2.44,1.33),0x162634,.48,.16);
  for(const s of sides){
   const ear=head.move(-.17,2.81*s,.09).yaw(half);
   put('axle',ear.scale(.51,1.33,1.31),black,.43);
   put('axle',ear.move(s*.51).scale(.14,1.02,1.02),accent,.49,.48);
  }
 }else put('ball',head.move(-.74,0,4.06).pitch(-.71+.31*flight-.17*swing).scale(2.93,.71,.91),team,.15,.47);
 for(const s of sides){
  const blink=1-.9*shut,eye=(.57+.14*reach+.1*alarm)*blink;
  put('ball',head.move(2.49,s*.94,-.212).scale(.42,.59,eye),ivory,.08,.1);
  put('ball',head.move(2.82,s*.91+.13*sin(look),-.22+.12*alarm).scale(.24,.31,(.41+.11*flight-.11*alarm)*blink),black);
  put('ball',head.move(2.64,s*.99,.32+.23*alarm).roll(s*(.26-.65*alarm)).scale(.27,.69,.112),0x41251c);
  if(alarm>.15)put('ball',head.move(3.02,s*.83+.13*sin(look),-.09+.11*alarm).scale(.11),ivory,.5,.32);
  if(lead&&!suit)put('spike',head.move(-.41,2*s,3.18).yaw(.63*s).pitch(2.12).scale(2.17,.57,.82),gold,.78);
 }
 const cape=body.move(-2.96,0,6.37).pitch(.79-.52*gait+.81*down+.35*push+.12*swing);
 if(!suit)put('flag',cape.move(-3.94).scale(3.97,3.78,1.92),team,.23,.38);
 return {body,palms,head};
}

export {half,brass,gold,rust,bronze,steel,iron,black,ivory,oak,smooth,ramp,mix,rnd,sides,
 runner,gunner,rod,wheel,standard,cannon,horse,chariot,soldier,spear,shield,elephant,royal};
