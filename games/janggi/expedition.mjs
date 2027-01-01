// Small articulated vehicles shared by the battlefield and the king's
// escape. Local +X is forward. A retreating unit can use the same solid
// silhouette with fewer engines, windows, struts and spinning blades.
import {colors,half,sides,iron,steel,black,ivory,gold,brass,rod} from './miniatures.mjs?v=20270102-jg28';
const {PI,sin,cos,max,hypot}=Math;
export const lightOf=team=>team===colors.c?0x62eeff:0xff8757;
export const enamel=0xcad9e3,hull=0x263648,glass=0x10223b,alloy=0x667e91;
const goldLine=0xebaf57;
export function pulse(scene,p,len,r,team,amount=1){
 const hue=lightOf(team);
 scene.put('spike',p.move(-len).pitch(PI).scale(len,r,r),hue,.21,1.26,amount);
 scene.put('spike',p.move(-len*.72).pitch(PI).scale(.74*len,r*.55,r*.55),0xe6fdff,.19,2,amount);
 scene.puff(p.at(-.88*len),len*1.56,len*1.12,hue,.73*amount);
}
// Swept wings, raised cockpit, split spars and plasma drives.
export function interceptor(scene,p,team,t,load=1,simple=false,fold=0){
 const {put}=scene,glow=lightOf(team);
 put('skiff',p.scale(15,3.41,2.96),enamel,.74);
 put('skiff',p.move(-1.43,0,.71).scale(13,2.87,2.89),team,.4,.25);
 if(!simple){
  put('ball',p.move(1.48,0,2.26).pitch(-.18).scale(5.66,2.15,2.11),glass,.74);
  put('ball',p.move(1.64,0,2.37).pitch(-.18).scale(5.47,2.18,1.87),0x246d93,.83,.25);
  put('hoop',p.move(-.81,0,2.61).pitch(.16).scale(3.14,2.29,2.01),enamel,.73);
  put('box',p.move(8.56,0,.73).pitch(-.15).scale(4.38,.28,.15),glow,.37,.92);
 }
 for(const s of sides){
  const spar=p.move(-2,s*2,-.24).roll(s*(.043+fold*.93)).yaw(s*.595);
  put('skiff',spar.move(-.94,s*4.76).scale(9.48,6.1,.95),alloy,.65);
  put('skiff',spar.move(-1.09,s*5.41,.45).scale(8.78,5.52,.76),team,.47,.24);
  put('box',spar.move(-2,s*9.85,.16).scale(6.89,.39,.48),enamel,.63);
  put('box',spar.move(-2.38,s*10.23,.18).scale(5.89,.116,.31),glow,.05,1.4);
  const nacelle=p.move(-6,s*3.44,0);
  put('axle',nacelle.scale(5.47,1.62,1.62),hull,.71);
  put('axle',nacelle.move(-5.28).scale(.62,1.25,1.25),glow,.32,1.47);
  const len=3.57*load*(1+.1*sin(t*87+s));
  pulse(scene,nacelle.move(-6),len,1.17,team);
  if(!simple){
   put('skiff',nacelle.move(-1,0,2.47).roll(s*1.29).yaw(.65*s).scale(4.49,3.89,.48),team,.52,.16);
   put('shaft',nacelle.move(8).scale(5,.63,.63),alloy,.78);
   put('shaft',nacelle.move(12).scale(1.58,.71,.71),goldLine,.83);
   put('axle',nacelle.move(.18).scale(.71,1.71,1.71),enamel,.83);
  }
 }
}
export function rotorcraft(scene,p,team,t,wave=0,simple=false,cycles=1){
 const {put}=scene;
 // The fuselage is supported by skids, a tail boom and its own tail rotor.
 put('ball',p.scale(11.9,4.38,4.62),hull,.31);
 put('ball',p.move(-1.92,0,-.78).scale(10.43,4.58,3.52),team,.29,.19);
 put('ball',p.move(5.96,0,1.13).pitch(-.31).scale(6.56,4.16,3.98),glass,.69);
 put('hoop',p.move(4.74,0,1.05).pitch(.41).scale(5.57,4.28,4.04),alloy,.6);
 put('spike',p.move(-17.92,0,.42).pitch(PI-.115).scale(11.66,2.38,2.38),team,.36,.13);
 put('skiff',p.move(-25.45,0,3.77).pitch(1.82).scale(5.57,.56,2.28),hull,.37);
 put('box',p.move(-23,0,2.17).scale(1.4,4.87,.22),team,.56,.14);
 const top=p.move(-1.52,0,6.96).pitch(.044+wave*.08);
 put('axle',top.move(0,0,-1.69).pitch(half).scale(1.84,.69,.69),iron,.8);
 put('ball',top.scale(1.62,1.62,.83),alloy,.82);
 const rotor=t*91*cycles;
 const tail=p.move(-25.99,1.14,3.77).pitch(rotor*1.32);
 for(let i=0;i<2;i++){
  const blade=top.yaw(rotor+half*i);
  put('box',blade.scale(18.96,.558,.113),black,.39);
  put('box',tail.pitch(half*i).scale(3.45,.158,.267),iron,.62);
  for(const s of sides)put('box',blade.move(s*18.77).scale(.82,.558,.112),gold,.64);
  for(let k=1;k<(simple?3:5);k++)put('box',blade.yaw(-.089*k).move(0,0,-k*.007).scale(18.6,.47,.07),steel,.11,0,.148/k);
 }
 put('ball',tail.scale(.45),ivory);
 put('ball',p.move(-26.3,0,8.42).scale(.57),0xff463c,.25,1.29);
 if(sin(18*t)>.24)scene.puff(p.at(-26.3,0,8.42),4.47,4.47,0xff6132,.85);
 for(const s of sides){
  const skid=p.move(0,s*3.84,-6.81);
  put('shaft',skid.scale(8.77,.399,.399),iron,.75);
  for(const j of sides)rod(scene,skid,[4*j,0,0],[3*j,-s*.86,4.87],.325,steel,.72);
  put('shaft',skid.move(9.52,0,.5).pitch(.53).scale(1.21,.399,.399),iron,.72);
  put('box',p.move(-2.94,s*4.19,.45).scale(3.76,.27,2.13),alloy,.44);
  put('box',p.move(-2.94,s*4.48,1.19).scale(3.49,.17,1.09),glass,.61);
  put('box',p.move(-2.94,s*4.67,1.19).scale(.123,.14,1.26),steel,.7);
  put('box',p.move(-2.6,s*4.62,-1.17).scale(3.6,.13,.71),team,.34,.19);
  if(!simple){
   put('box',p.move(0,s*6.26,-1.94).roll(.055*s).scale(1.7,2.76,.39),hull,.37);
   put('axle',p.move(1.44,s*7.67,-2.75).scale(3.88,1.23,1.23),alloy,.6);
   put('axle',p.move(5.37,s*7.67,-2.75).scale(.31,1.06,1.06),black,.43);
   for(const j of sides)put('shaft',p.move(5.84,s*7.67+j*.43,-2.59).scale(.32,.293,.293),goldLine,.62);
   put('box',p.move(-3.57,1.65*s,4.08).scale(4.44,1.14,.78),hull,.54);
   put('axle',p.move(-7.69,1.76*s,4.14).pitch(-.09).scale(1.99,.93,.93),iron,.67);
  }
 }
 put('ball',p.move(9.67,0,-2.79).scale(1.76),iron,.5);
 put('ball',p.move(11.02,0,-2.95).scale(.67),lightOf(team),.3,.78);
}
// A crane flexes first at its shoulder and then at its wrist. Its long
// feathers trail the fold. Snow, gold and the army's colour remain distinct.
export function crane(scene,p,team,t,simple=false){
 const {put}=scene;
 put('ball',p.scale(7.6,2.61,2.49),ivory,.26,.13);
 put('ball',p.move(0,0,1.64).scale(5.19,2.47,1.45),team,.22,.27);
 let last=[4,0,1];
 for(let j=1;j<=6;j++){
  const u=j/6,q=[4+8*u-1.85*sin(2*PI*u),0,1+4.66*Math.sin(half*u)+sin(PI*u+t)*.71];
  rod(scene,p,last,q,1.46-.48*u,ivory,.23);last=q;
 }
 const head=p.move(...last).pitch(-.19);
 put('ball',head.scale(2.19,1.49,1.46),ivory,.25);
 put('ball',head.move(0,0,.95).scale(1.24,1.17,.74),team,.15,.29);
 put('spike',head.move(4).scale(3.08,.519,.56),gold,.79);
 for(const s of sides){
  const a=.85*sin(t);
  const wing=p.move(1,1.54*s,1).roll(s*a);
  put('ball',wing.move(-.78,4.7*s).scale(4.98,5.85,1.07),ivory,.29,.13);
  const wrist=wing.move(-.5,8.68*s).roll(.52*s*sin(t-1.294));
  put('ball',head.move(.72,1.27*s,.19).scale(.29),black);
  for(let i=0;i<(simple?4:8);i++){
   const u=i/(simple?3:7);
   const tip=wrist.yaw(s*(.46+u*1.31)).roll(.28*s*cos(t-1.8*u));
   put('prism',tip.move(-1.1,4.48*s).yaw(s*1.68).scale(8.8-u*2.29,simple?2.74:1.64,.53),i>3?team:0x497483,.43,.16);
   if(!simple)put('prism',tip.move(0,2.44*s,.56).yaw(s*1.68).scale(5.41,1.39,.411),ivory,.31,.11);
  }
  put('spike',p.move(-7,s,0).yaw(PI-.28*s).scale(6.78,1.48,.76),team,.37,.23);
  put('shaft',p.move(-8,s,-.93).pitch(.14).scale(5.41,.218,.23),brass,.69);
 }
}
