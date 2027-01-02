// The cornered king's last charge. The vignette never owns a game state.
import {stride,joint,chargePath,straggler} from './motion-rig.mjs?v=20270101-film1';
import {Pose} from './capture-3d.mjs?v=20270102-jg28';
import {lightOf,enamel,glass,hull,alloy} from './expedition.mjs?v=20270102-jg28';
import {lines,jaw} from './royal-dialogue.mjs?v=20270102-jg29';
import {adrift,retreat,vapor,reaction,reachOut} from './royal-retreat.mjs?v=20270102-jg29';
import {colors,half,brass,gold,bronze,iron,steel,black,ivory,sides,rod,
 runner,standard,ramp,mix,rnd} from './miniatures.mjs?v=20270102-jg28';
const {sin,cos,PI,max,min}=Math;
const silk=0xfffaf2,skin=0xe8ab78,hair=0x312126;

function baton({put},p,team,finish,t){
 if(finish==='cyber'){
  put('axle',p.scale(3.33,.78,.78),iron,.64);
  put('axle',p.move(2.72).scale(.71,1.43,1.43),enamel,.77);
  const beam=1-ramp(t,.64,.712),hue=lightOf(team);
  if(beam>.02){
   put('axle',p.move(3.51+6.43*beam).scale(6.53*beam,.76,.76),hue,.19,1.4);
   put('axle',p.move(3.42+6.46*beam).scale(6.42*beam,1.08,1.08),hue,0,.86,.38);
  }
 }else if(finish==='plastic'){
  // The commander's radio slips out of his hand when the ladder retracts.
  put('box',p.move(.98).scale(3.02,1.02,1.46),hull,.17);
  put('shaft',p.move(6.74,.54,-.73).scale(3.18,.26,.26),black,.14);
  put('box',p.move(2.27,-1.02).scale(.83,.11,.831),0x8bffc2,.23,.53);
  for(let i=0;i<4;i++)put('box',p.move(.08+.31*i,-1.07).scale(.084,.123,.87),steel,.38);
  put('ball',p.move(4,.57,.65).scale(.42),team,.41,.24);
 }else if(finish==='jade'){
  put('shaft',p.scale(6.14,.49,.49),gold,.71);
  put('hoop',p.move(7).yaw(half).scale(9,3.36,3.36),brass,.74);
  put('ball',p.move(7).scale(2.61),0x61ecbe,.31,.19);
  put('ball',p.move(7,-1.88,1.04).scale(1.07),ivory,.38,.41);
 }else sword({put},p,1);
}
function sword({put},grip,len){
 const blade=grip.scale(len);
 put('axle',blade.scale(2.7,.5,.5),bronze,.7);
 put('axle',blade.move(2.68).scale(.48,2.91,1.09),gold,.9);
 put('box',blade.move(8.6).scale(5.91,.91,.29),steel,.86);
 put('spike',blade.move(15.4).scale(1.95,.91,.32),ivory,.89);
 put('box',blade.move(8.6,0,.34).scale(5.84,.11,.1),gold,.91);
}

function whiteFlag({put},p,t,growth){
 const hand=p.scale(growth);
 const wave=sin(4*PI*ramp(t,.784,.94))*ramp(t,.76,.79);
 // A slight stall halfway up, then two tentative waves.
 const high=.4*ramp(t,.727,.785)+.6*ramp(t,.8,.842);
 const mast=hand.roll(-.97+high*.75+wave*.21);
 put('shaft',mast.move(0,0,5).pitch(half).scale(10.7,.31,.31),0x85502e,.18);
 put('ball',mast.move(0,0,15.9).scale(.58),gold,.67);
 const cloth=mast.move(0,0,12.04).yaw(-half).roll(wave*.067);
 put('flag',cloth.move(-5.61).scale(5.76,8.3,3.34),silk,.025,.02,1,-2);
 for(const s of sides){
  put('shaft',cloth.move(-.19,0,2.91*s).pitch(half).scale(.22,.46,.46),ivory,.04);
 }
}

function face(scene,p,t,team,variant,finish){
 const {put}=scene;
 const surprise=ramp(t,.54,.61)*(1-ramp(t,.675,.755));
 const shy=ramp(t,.678,.781);
 // The jaw closes during the intake of breath between the two commands.
 const summon=ramp(t,.054,.069)*(1-ramp(t,.121,.134));
 const charge=ramp(t,.172,.186)*(1-ramp(t,.281,.296));
 const yell=summon+charge;
 const talk=jaw(finish,team===colors.c?'c':'h',variant,t);
 const mouth=.12+surprise*.35+.92*talk+summon*(.84+.24*cos((t-.076)*139))+
  charge*(.87+.24*cos((t-.19)*152)+.31*ramp(t,.224,.257));
 // The hat has a black wing on each side and a gilt crown band.
 put('ball',p.move(-.44,0,1.5).scale(5.21,5.96,5.66),hair);
 put('ball',p.move(1.2,0,-.26).scale(4.77,5.81,5.33),skin,.075);
 const fleet=finish==='cyber',modern=finish==='plastic';
 if(fleet||modern){
  const accent=fleet?lightOf(team):gold;
  put('ball',p.move(-1.58,0,1.18).scale(5.91,6.42,6.46),fleet?enamel:hull,.53);
  put('helm',p.move(-.49,0,4.32).pitch(half).scale(3.8,6.62,6.31),team,.43,.27);
  put('axle',p.move(.01,0,3.45).pitch(half).scale(.75,6.86,6.71),fleet?glass:iron,.52);
  if(fleet){
   put('hoop',p.move(.28,0,3.05).pitch(half).scale(3.14,6.82,6.79),accent,.39,.88);
   put('box',p.move(5.46,0,4.57).pitch(-.38).scale(1.92,2.41,.68),enamel,.66);
   for(const s of sides)put('box',p.move(5.4,s*3.55,3.62).roll(.34*s).scale(.876,1.78,.48),team,.42,.39);
  }else{
   put('ball',p.move(5.64,0,2.89).pitch(-.16).scale(3.68,5.53,.526),black,.22);
   rod(scene,p,[1.93,6.27,-.83],[5.52,3.97,-2.95],.28,iron);
   put('ball',p.move(5.61,3.53,-2.91).scale(.73,1.17,.55),0x191b20,.36);
  }
  put('box',p.move(6.63,0,4.27).roll(.785).scale(.46,1.03,1.03),gold,.62);
  for(const s of sides){
   const ear=p.move(-.43,s*6.12,.35).yaw(s*half);
   put('axle',ear.scale(1.42,2.48,2.48),hull,.53);
   put('axle',ear.move(1.51).scale(.38,1.91,1.91),team,.36,.28);
   put('hoop',ear.move(1.83).scale(4.12,1.75,1.75),accent,.38,.37);
   if(fleet)put('skiff',ear.move(1.26,-1.18,3.34).pitch(half).scale(4.08,1.16,.66),enamel,.76);
  }
 }else{
  put('helm',p.move(-.52,0,5.27).pitch(half).scale(3.54,6.31,5.91),black,.53);
  put('axle',p.move(0,0,3.1).pitch(half).scale(1.3,6.52,6.1),team,.31,.21);
  for(const s of sides)put('hoop',p.move(0,0,3.08+s).pitch(half).scale(3.71,6.68,6.3),gold,.88);
  put('box',p.move(6.26,0,3.35).roll(.785).scale(.51,1.25,1.25),gold,.79);
  put('ball',p.move(6.81,0,3.4).scale(.36,.59,.59),team,.24,.37);
  put('ball',p.move(-.33,0,8.69).scale(.96,.97,.74),brass,.87);
  if(finish==='jade')for(let j=-2;j<=2;j++){
   const crown=p.move(.54,2.37*j,6.16).roll(-.24*j).pitch(half);
   put('prism',crown.move(2.06).scale(3.31,1.61,.96),0x52ceaf,.53,.41);
   put('ball',crown.move(5.29).scale(.61),gold,.78);
  }
  if(finish==='classic'){
   put('helm',p.move(-.43,0,6.03).pitch(half).scale(4.47,6.48,6.23),iron,.71);
   put('ball',p.move(-1.33,0,11.31).pitch(-.32).scale(4.81,1.46,1.23),team,.27,.39);
   put('axle',p.move(-.41,0,9.97).pitch(half).scale(.89,1.07,1.07),gold,.74);
  }
 }
 const blinking=(t>.633&&t<.649)||(t>.717&&t<.745)||(t>.83&&t<.843);
 for(const s of sides){
  const wing=p.move(-1.49,s*7.86,4.4).roll(s*.44);
  if(!modern&&!fleet)put('ball',wing.scale(.77,3.53,1.14),iron,.53);
  if(!modern&&!fleet)put('ball',wing.move(0,s*2.92).scale(.73,.73,.78),gold,.88);
  put('ball',p.move(.66,s*5.38,-.62).scale(1.37,1.19,1.54),skin);
  const eye=p.move(5.61,2.05*s,.16);
  const size=blinking?.093:.81+surprise*.56-shy*.37;
  put('ball',eye.scale(.36,1.36,size),ivory,.06,.12);
  const glance=sin(PI*ramp(t,.457,.537))-.86*sin(PI*ramp(t,.529,.63));
  const pupil=eye.move(.25,shy*.59+s*.06+.496*glance,-.133*shy);
  put('ball',pupil.scale(.22,.53,size*.97),black);
  if(!blinking)put('ball',pupil.move(.17,-.12,.2).scale(.133),ivory,.11,.36);
  put('ball',eye.move(-.19,0,.93+surprise*.83+shy*.26)
   .roll(s*(.18+yell*.31-shy*.54)).scale(.47,1.78,.34),hair);
  const cheek=eye.move(-.42,.85*s,-1.19);
  put('ball',cheek.scale(.23,.91,.4),shy>.4?0xd96650:0xdb9164);
  const whisker=p.move(5.67,1.14*s,-1.69+.28*yell).roll(-s*(.41-.4*shy));
  put('ball',whisker.scale(.64,1.54,.45),hair);
 }
 put('ball',p.move(5.83,0,-.95).scale(.62,.67,.6),skin);
 put('ball',p.move(5.59,0,-2.53+shy*.24-yell*.13).scale(.51,1.23+shy*.23+.11*yell,mouth*1.09),0x55201e);
 if(yell>.3)put('ball',p.move(5.88,0,-2.96).scale(.31,.76,.31),0xdf7967);
 put('spike',p.move(3.71,0,-4.56).pitch(-half+.15).scale(2.63,1.36,1.79),hair);
 // Large, glassy drops with a bright specular highlight run down the temple.
 for(let k=0;k<3;k++){
  const u=(t-.542-k*.055)/.203;
  if(u<=0||u>=1)continue;
  const side=k===1?1:-1;
  const drop=p.move(3.67,side*(5.07+.51*variant),2-u*6.65);
  const zoom=sin(u*PI)**.64;
  put('ball',drop.scale(.82*zoom,.87*zoom,1.12*zoom),0x69dfff,.31,.28);
  put('spike',drop.move(0,0,.94*zoom).pitch(half).scale(1.25*zoom,.69*zoom,.71*zoom),0x8eeaff,.25,.24);
  put('ball',drop.move(.71*zoom,-.26*zoom,.32*zoom).scale(.24*zoom),silk,.25,.55);
 }
}

function sovereign(scene,p,t,team,take,path,finish,act){
 const {put}=scene;
 const {running:run,distance,wind,brake,rock,turn,pivot,glance,shy,surprise}=path;
 const cycle=distance*(PI*2/18.74);
 const liftSword=ramp(t,.03,.101)*(1-ramp(t,.179,.236));
 const point=ramp(t,.166,.229)*(1-ramp(t,.363,.433));
 const shout=sin(PI*ramp(t,.056,.139))+.88*sin(PI*ramp(t,.174,.278));
 const handUp=ramp(t,.721,.838);
 const salute=ramp(t,.754,.824)*(1-ramp(t,.858,.936));
 const exhale=ramp(t,.619,.683)*(1-ramp(t,.693,.784));
 const inhale=.15*sin(t*30)+.29*shout-.38*exhale;
 const sway=run*sin(cycle-.93);
 const load=run*(.5+.5*cos(2*cycle-2.37));
 const height=7.98+1.15*run-1.59*load-1.61*wind-1.82*brake-.69*shy+.37*rock-act.dip;
 for(const s of sides){
  const step=stride(distance,18.74,s);
  const hip=[-.12,s*1.84,height-.29];
  const x=mix(.48*s-.21,step.x,run)+s*(1.41*wind+3.17*brake+.64*surprise);
  const swivel=sin(PI*ramp(t,s>0?.46:.495,s>0?.532:.571));
  const float=act.lift*(s<0?1.18:.67);
  const ankle=[x-2.15*float,s*(2.13+.56*brake+1.36*float),1.03+step.lift*3.55*run+.83*swivel+2.41*float];
  const knee=joint(hip,ankle,4.25,4.1);
  rod(scene,p,hip,knee,1.55,0x492f3b);
  rod(scene,p,knee,ankle,1.33,iron,.44,'axle');
  put('ball',p.move(...knee).scale(1.57,1.49,1.48),0x452d37);
  const shoe=p.move(...ankle).yaw(s*(.09+.28*rock+.15*shy)).pitch(step.pitch*run);
  put('ball',shoe.move(.94).scale(2.24,1.54,1.04),black,.26);
  put('box',shoe.move(.76,0,-.65).scale(1.58,1.19,.19),iron,.43);
  put('axle',shoe.move(.12,0,.98).pitch(half).scale(.28,1.4,1.46),brass,.66);
 }
 const twist=act.turn+.19*sway+.52*(turn-pivot)+.15*glance-.15*liftSword;
 const lean=.163*act.recoil-.352*run-.254*wind+.32*brake-.126*rock-.216*shy+.13*exhale;
 const body=p.move(.12*run,.37*sway,height+inhale).yaw(twist).pitch(lean).roll(.084*sway-.047*glance+.058*salute+act.roll);
 put('ball',body.move(0,0,3.94).scale(4.09,5.2,6.75),team,.19,.25);
 put('helm',body.move(0,0,.87).pitch(half).scale(3.63,5.03,4.32),team,.11,.27);
 put('hoop',body.move(0,0,-1.12).pitch(half).scale(6.56,5.23,4.55),brass,.84);
 put('axle',body.move(0,0,2.16).pitch(half).scale(.66,5.2,4.14),black,.14);
 const cloak=body.move(-3.62,0,7.34).pitch(.96-.68*run-.62*brake+.17*rock-.21*liftSword)
   .yaw(.217*glance+.081*sin(38*t));
 const suit=finish==='cyber'||finish==='plastic';
 if(suit){
  put('box',body.move(-3.55,0,5.24).scale(1.55,3.47,4.64),hull,.51);
  put('box',body.move(2.02,0,4.61).scale(1.82,3.82,3.81),finish==='cyber'?enamel:hull,.32);
  for(const s of sides){
   put('box',body.move(3.98,s*2.92,5.24).scale(.21,.51,2.68),team,.3,.34);
   put('box',body.move(3.77,s*1.42,1.78).scale(.72,1.09,1.31),alloy,.63);
   if(finish==='cyber'){
    put('axle',body.move(-4.61,s*3.12,5.91).pitch(half).scale(4.92,1.54,1.54),enamel,.65);
    scene.puff(body.at(-4.61,s*3.12,-.36),3.87,6.11,lightOf(team),.8*(1-shy));
   }
  }
 }else put('flag',cloak.move(-5.47).scale(5.53,6.27,4.17),team,.17,.27);
 const brooch=body.move(4,0,5.52);
 put('axle',brooch.scale(.31,2.46,2.46),brass,.85);
 put('hoop',brooch.move(.37).scale(3.45,2.36,2.36),gold,.82);
 put('box',brooch.move(.52).roll(.785).scale(.18,1.19,1.19),team,.34,.24);
 const drop=ramp(t,.644,.705);
 const clink=sin(PI*ramp(t,.706,.741));
 const flagOut=ramp(t,.711,.784);
 for(const s of sides){
  const blade=s===-1;
  const pump=-stride(distance,18.74,s).x*run;
  const shoulder=[0,4.91*s,7.44-.6*shy];
  const up=blade?liftSword*1.14+point*.68+.24*rock:handUp;
  const swing=blade?pump*.36:pump;
  const stretch=blade?point*(1-.61*run):0;
  const startle=(brake+exhale*.71)*.85;
  const elbow=[.74+swing*.94+stretch*2.68-salute*1.8,s*(6.2+startle*1.44+up*.48),4.29+up*3.53+startle*.93+salute*.85];
  const hand=[4.47+swing+3.69*stretch-1.15*liftSword,
    s*(6.04+up*1.75+startle*2.49),4.28+up*6.14+startle*1.75+swing*.57];
  if(!blade){
   hand[0]-=sin(PI*handUp)*4.22;
   hand[2]-=sin(PI*handUp)*3.58;
   hand[1]+=salute*.95;
  }else{
   hand[0]-=shy*2.12;hand[2]-=shy*2.06;
   hand[2]+=3.24*salute;hand[0]+=2.26*salute;
  }
  reachOut(act,blade,elbow,hand);
  const jointPose=body.move(...elbow);
  put('ball',body.move(...shoulder).scale(2.89,2.31,1.86),brass,.86);
  rod(scene,body,shoulder,elbow,1.68,team,.19);
  rod(scene,body,elbow,hand,1.46,team,.21);
  put('ball',jointPose.scale(1.75),team,.24,.21);
  const palm=body.move(...hand);
  put('ball',palm.scale(1.37,1.38,1.47),skin);
  put('ball',palm.move(.47,-s*.91,.57).scale(.65,.71,.78),skin);
  if(blade){
   const spin=mix(.744+liftSword*.99-.47*point-.119*run-shy*.69-.35*surprise,1.35,act.listen);
   const h=palm.p,rest=p.at(2+drop*2.5,-8-drop*2.89,.62+clink*.71);
   const pos=h.map((v,i)=>mix(v,rest[i],i===2?drop*drop:drop));
   const handAngle=1-(1-drop)**2;
   // Let the wrist go slack. Otherwise the blade points straight
   // down the lens and disappears behind its guard.
   const slack=finish==='plastic'?0:(finish==='cyber'?.16:.54)*ramp(t,.534,.609)*(1-ramp(t,.662,.749));
   const projected=p.yaw(twist-.17*startle-.38*drop-slack).pitch(mix(spin,-.008,handAngle)-.32*sin(drop*PI)+.176*clink);
   const held=new Pose(pos,projected.x,projected.y,projected.z);
   if(finish==='cyber'){
    const drift=ramp(t,.647,.846);
    baton(scene,held.move(4*drift,-5*drift,8.77*drift).pitch(drift*PI*1.53),team,finish,t);
   }else baton(scene,held,team,finish,t);
  }else if(flagOut>.008){
   whiteFlag(scene,palm,t,flagOut);
  }
 }
 const searching=1.16*ramp(t,.396,.491)*(1-ramp(t,.543,.66));
 const look=act.look+searching+.36*glance-.081*sway-.157*point+.10*take*exhale;
 const tilt=act.tilt+.133*liftSword+.115*run-.15*brake+.096*exhale-.15*shy+.18*salute-.092*shout;
 const head=body.move(.38,0,13.81+.16*shout-.32*shy).yaw(look).pitch(tilt).roll(-.19*glance-.079*salute);
 face(scene,head,t,team,take,finish);
}
function rout(scene,base,team,t,take,size,laggard,finish){
 for(let i=0;i<5;i++){
  const front=i===0,lag=.023*i;
  const side=i%2?-1:1;
  const retreat=ramp(t,.273+lag,.541+lag);
  if((front?laggard.exit/91:retreat)>.998)continue;
  const {panic,follow,run,down,push,skid,exit,bounce,flight}=laggard;
  const gait=front?(ramp(t,.204,.257)*(1-ramp(t,.291,.329))+
   ramp(t,.329,.37)*(1-ramp(t,.385,.414))+ramp(t,.533,.581)):
   ramp(t,.254+lag,.351+lag);
  const reach=sin(PI*ramp(t,.345,.438));
  const facing=front?laggard.heading:.66+side*PI*ramp(t,.233+lag,.316+lag);
  const distance=front?follow+run+skid+exit:retreat*118+i*2.07;
  const x=front?laggard.x:-19-7*i-118*retreat;
  const y=front?9+.98*reach:side*(11+3*i+(take===1?14*retreat:0));
  const p=base.move(x,y);
  const loss=finish==='cyber'?ramp(t,.461,.637):0;
  const group=p.move(0,0,loss*(34+i*18)).yaw(facing).pitch(-loss*PI*(front?1.74:.75)).scale(size*(front?1.19:1.06-i*.049));
  const look=front?-.86*panic*(1-down)+.82*push-.25*reach:
   -side*1.04*sin(PI*retreat);
  const {body,palms}=runner(scene,group,team,t,front?
   {distance,gait,down,flight,push,bounce,reach,look,lead:true,era:finish}:{distance,gait,look,era:finish});
  if(finish==='cyber'||finish==='plastic'){
   const left=palms[0].pitch(.73+.134*sin(distance));
   scene.put('box',left.scale(2.27,.55,.84),hull,.56);
   scene.put('shaft',left.move(2.75).scale(2.33,.319,.31),steel,.6);
   scene.put('box',left.move(.11,0,.83).scale(1.41,.48,.37),team,.52,.33);
  }else if(i===1)standard(scene,body.move(-2,0,-1).pitch(.361*retreat),team,.96);
  else{
   // The last spear slips out of the hand, bounces and rolls; it remains on
   // the ground when its owner scrambles back to his feet.
   const drop=front?ramp(t,.361,.434):0;
   const clatter=front?sin(PI*ramp(t,.434,.482)):0;
   const tip=palms[0],end=base.at(-28-4*clatter,12.6,.79+1.35*clatter);
   const point=tip.p.map((v,k)=>mix(v,end[k],k===2?drop*drop:drop));
   point[2]+=sin(drop*PI)*5.65;
   const orientation=group.yaw(.38*drop+.04*clatter).pitch((1.32+.11*sin(distance*.5))*(1-drop)+.053*clatter);
   const spear=new Pose(point,orientation.x,orientation.y,orientation.z);
   scene.put('shaft',spear.move(2).scale(9.75,.34,.34),brass,.67);
   scene.put('spike',spear.move(12.41).scale(1.97,.81,.84),steel,.89);
  }
  if(front&&t>.388&&t<.545){
   const slip=ramp(t,.388,.545);
   const hit=p.move(-13,-1,6.7+sin(slip*PI)*8.6);
   putShock(scene,hit,slip);
   if(t>.42){
    const u=ramp(t,.42,.551);
    for(let j=0;j<3;j++){
     const a=9.1*u+2*PI*j/3;
     const mark=hit.move(5.3*cos(a),2.3*sin(a),.71*sin(3*a));
     const r=sin(u*PI)*.98;
     if(r>.005){
      scene.put('box',mark.roll(a).scale(r*.38,r,r),gold,.44,.66);
      scene.put('box',mark.roll(a+.785).scale(r*.41,r,r),gold,.41,.69);
     }
    }
   }
   for(let j=0;j<9;j++){
    const u=limitDust(t,.408+j*.0023,.094);
    if(u>0)scene.puff(p.at(-15+3*j,-2,1+u*3),5+u*8,2.9+.76*u,0xfddb9e,.54*(1-u),1,j*.37);
   }
  }
  for(let n=0;n<5;n++){
   const d=(t*8+rnd(n+i*10))%1;
   scene.puff(p.at(d*17,0,d*4),4+d*6,2+d*3,0xd0ae85,gait*(1-d)*.56,1,n/3);
  }
 }
}
function limitDust(t,at,len){
 return t<=at||t>=at+len?0:(t-at)/len;
}
function putShock(scene,p,t){
 const scale=.75*sin(t*PI);
 if(scale<.01)return;
 for(let i=0;i<3;i++){
  const q=p.move(i*4-4,0,0).pitch(.75+.71*i);
  scene.put('spike',q.move(3).pitch(PI).scale(2.8*scale,.75*scale,.8*scale),gold,.44,.82);
 }
}

// One camera follows the order, charge, double take, and reluctant white flag.
export function lastCharge(scene,king,items,t,take,finish='oak'){
 const base=new Pose([king[0],king[1],0]);
 const team=king[4]===0?colors.c:colors.h;
 const weight=ramp(t,0,.105)*(1-ramp(t,.925,1));
 const size=ramp(t,.014,.084)*(1-ramp(t,.916,.965));
 const path=chargePath(t),laggard=straggler(t);
 const {x:walk,heading:yaw,expression:embarrassed}=path;
 const wide=ramp(t,.281,.405)*(1-ramp(t,.537,.641));
 // Keep the empty flank in frame for the reply. Stop tracking the soldier
 // once he reaches the far edge, then ease back into the flag close-up.
 const focus=ramp(t,.281,.405)*(1-ramp(t,.543,.672));
 const middle=(walk+max(-28,laggard.x)-4)*.5;
 const keepHand=(finish==='cyber'?6.36:finish==='oak'||finish==='classic'?3.56:1.34)*sin(PI*ramp(t,.524,.698));
 const pan=mix(walk,middle,focus)+keepHand+1.62*sin(PI*ramp(t,.14,.282))-2.19*path.rock;
 const height=adrift(t,finish),dust=vapor(finish),act=reaction(t,finish,take);
 const cast=base.move(walk,0,height).pitch(finish==='cyber'?.037*height*sin(t*26):0)
  .roll(act.drift);
 scene.put('ground',new Pose([178,197,-14]).scale(1400,1400,1),0x150b0a);
 if(size>.006){
  if(t>.041&&t<.965)retreat(scene,base,t,take,team,finish,path);
  rout(scene,base,team,t,take,size,laggard,finish);
  // Billows roll back through the ranks and hang for a moment once empty.
  if(t>.282&&t<.804){
   for(let i=0;i<95;i++){
    const u=(t-.282-rnd(i+54)*.128)/.394;
    if(u<0||u>1)continue;
    const x=(rnd(i+71)-.5)*(231+u*220);
    const y=-27-126*rnd(i+23)-87*u;
    const h=3+u*17;
    const radius=11+29*u+19*rnd(7+i);
    const strength=sin(u*PI)**.68;
    scene.puff(base.at(x,y,h),radius*1.4,radius*.84,i%3?dust[0]:dust[1],(finish==='oak'?.82:.38)*strength,1,i*.25+u*.88);
   }
  }
  sovereign(scene,cast.yaw(yaw).scale(size),t,team,take,path,finish,act);
  const shock=sin(PI*ramp(t,.48,.603));
  if(shock>.04)for(let i=0;i<3;i++){
   const ray=cast.move(1,-1,27).yaw(.47+i*.48).pitch(.32+i*.25);
   scene.put('spike',ray.move(10+5*shock).pitch(PI).scale(3*shock,.68,.81),gold,.61,.55);
  }
  if(t>.272&&t<.48)for(let n=0;n<12;n++){
   const u=(t*16+rnd(n*2))%1;
   scene.puff(cast.at(-u*14,(n%2?1:-1)*3,u*5),3+4*u,3+2*u,0xeece93,.38*(1-u),1,.3*n);
  }
 }
 const others=[];
 for(const stone of items){
  const s=stone.slice();
  if(stone===king)s[3]*=1-size;
  else s[3]*=1-weight*(1-ramp(Math.hypot(s[0]-king[0]-pan,s[1]-king[1]),52,98));
  if(s[3]>.45)others.push(s);
 }
 const close=embarrassed*(1-ramp(t,.728,.816));
 const view=4.95-.84*ramp(t,.167,.32)-(finish==='oak'?1.39:1.76)*wide+2.19*embarrassed+1.6*close;
 const camera={
  x:king[0]+(pan-4*ramp(t,.748,.844))*weight,y:king[1],z:(16+3.76*close+.58*path.rock+height+(finish==='oak'?0:6.51*wide))*weight,
  zoom:mix(1,view,weight),pitch:mix(.29670597,1.339+.053*close,weight),
  yaw:(-.173+.323*ramp(t,.144,.428)-.181*embarrassed)*weight,depth:view*.00212*weight,mix:weight,
  field:t>.041&&t<.965?[king[0],king[1],t,king[4]===0?0:1]:null
 };
 const speech=t<.295?'전군, 돌격하라!!':t<.711?(lines[finish]||lines.oak)[take]:'';
 const fade=t<.295?ramp(t,.056,.099)*(1-ramp(t,.254,.291)):
  ramp(t,.47,.503)*(1-ramp(t,.67,.711));
 return {items:others,camera,speech,fade,title:'승급',label:'charge',alpha:ramp(t,.865,.94)};
}
