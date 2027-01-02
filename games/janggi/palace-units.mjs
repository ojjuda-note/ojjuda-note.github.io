// Palace signals use the same attack and reaction clock as a full shot.
// Escape only draws local props. It never adjusts the board camera.
import {guardContact} from './cinema-time.mjs?v=20270102-jg29';
import {half,iron,steel,gold,brass,ivory,mix,ramp,sides,rnd,rod} from './miniatures.mjs?v=20270102-jg28';
import {lightOf,interceptor,crane,hull,enamel} from './expedition.mjs?v=20270102-jg28';
import {petal} from './royal-retreat.mjs?v=20270102-jg29';
const {PI,sin,cos,max}=Math,TAU=PI*2;
export function patrol(scene,p,finish,team,t){
 const {put}=scene;
 if(finish==='cyber')return interceptor(scene,p,team,t,.94,true);
 if(finish==='jade')return crane(scene,p,team,21*t,true);
 if(finish==='classic'){
  put('box',p.move(0,0,-5.82).scale(6.32,4.16,1.04),0x77391a);
  for(const s of sides){
   put('axle',p.move(0,s*5.1,-5.58).yaw(half).scale(.83,3.5,3.5),team,.37,.22);
   put('hoop',p.move(0,s*5.1,-5.58).yaw(half).scale(9.8,3.61,3.61),gold,.76);
   put('box',p.move(0,s*3.23,-3.89).pitch(half).scale(3.54,.74,.62),brass,.71);
   const limb=p.yaw(.38*s);
   put('shaft',limb.move(1,s*5.4).yaw(half).scale(5.4,.75,.75),team,.27,.23);
   rod(scene,p,[0,0,0],[-5.24,0,0],.54,iron);
   rod(scene,p,[-5.24,0,0],[-3,10*s,0],.154,gold);
  }
  put('box',p.scale(7.4,.93,.73),0xab6723,.31);
  return;
 }
 put('box',p.scale(5.75,3.37,1.68),team,.44,.31);
 put('ball',p.move(4.41,0,-1.42).scale(2.29),hull,.73);
 put('ball',p.move(6.49,0,-1.42).scale(.82),lightOf(team),.43,1.27);
 for(const j of sides)for(const s of sides){
  const q=p.move(j*5.83,s*6.74);
  rod(scene,p,[0,0,0],[j*5.83,s*6.74,0],.62,iron,.53);
  put('axle',q.pitch(half).scale(1.31,1.33,1.33),enamel,.69);
  put('box',q.move(0,0,1.26).yaw(t*40+j*s).scale(4.69,.46,.12),iron,.51);
  put('hoop',q.move(0,0,1.26).pitch(half).scale(4.31,4.93,4.93),hull,.41);
 }
}
function shield(scene,p,finish,team,t){
 const {put}=scene;
 const color=lightOf(team);
 if(finish==='jade'){
  for(let i=0;i<7;i++)petal(scene,p.pitch(half),team,t*4+i*TAU/7,.38,1.26);
  put('ball',p.scale(3.4),gold,.56,.37);
 }else if(finish==='cyber'){
  put('axle',p.scale(.45,9.37,9.37),team,.31,.44,.49);
  put('hoop',p.scale(5.61,10.37,10.37),color,.51,1.17);
  for(let j=0;j<6;j++)put('box',p.roll(t*7+PI*j/3).move(.83,6.22).scale(.511,.537,3.84),team,.41,.71);
  put('ball',p.scale(2.86),color,.47,1.21);
 }else if(finish==='classic'){
  for(let j=-2;j<=2;j++){
   const log=p.move(-j*j*.436,j*3.27);
   put('shaft',log.pitch(half).scale(6.73,1.91,1.91),j%2?0x953918:team,.29,.19);
   put('spike',log.move(0,0,8.03).pitch(half).scale(2.13,1.91,1.91),gold,.64);
  }
  for(const s of sides)put('box',p.move(.71,0,s*3.65).scale(1.31,8.56,.82),brass,.81);
 }else{
  put('box',p.scale(1.29,8.4,7.68),hull,.51);
  put('box',p.move(1.21).scale(.637,7.88,6.93),team,.42,.34);
  put('box',p.move(1.72,0,2.86).scale(.47,5.57,.92),ivory,.51,.24);
  for(const s of sides)put('box',p.move(1.86,s*2.56,-2.25).roll(-s*.47).scale(.22,3.11,.72),ivory,.34);
 }
}
export function signalUnit(scene,origin,angle,t,strength,team,enemy,take,escape,finish){
 if(strength<.003)return;
 const {put}=scene,hue=finish==='jade'?0x86efde:finish==='cyber'?lightOf(escape?team:enemy):escape?0x9ddebf:0xff963d;
 const count=escape?[1,3,6][take]:[3,4,12][take];
 const spin=take===1?1.73*(1-ramp(t,.022,.423)):0;
 const flying=finish!=='classic';
 for(let j=0;j<count;j++){
  const due=guardContact(escape?'escape':'check',take,j);
  const dt=t-due,a=angle+TAU*j/count+spin;
  const radial=origin.yaw(a);
  const recoil=sin(PI*ramp(dt,0,.12));
  const climb=flying&&!escape?18.56+4.45*sin(t*8+j):9.37;
  if(escape){
   const guard=radial.move(31.82-3.51*ramp(t,.05,.34)-2.9*recoil,0,climb);
   shield(scene,guard.pitch(.253+.41*recoil).scale(strength*(take===2?.73:.967)),finish,team,t);
  }else if(take!==2||j%3===0){
   const position=radial.move(43.17+28*(1-ramp(t,.046,.396))+36*ramp(t,.618,.949),0,climb);
   const fighter=position.yaw(PI).pitch(flying?-.16+.56*ramp(t,.51,.92):0);
   patrol(scene,fighter.scale(strength*(take===0?.84:.72)),finish,enemy,t);
  }
  if(dt<-.223||dt>.22)continue;
  const away=max(0,dt),to=max(0,-dt);
  const contact=escape?31.51:20.82;
  const mark=radial.move(contact,0,9.23);
  const d=contact+to*(take===2?196:100)+(escape?166:23)*away;
  const z=9.23+to*(take===2?138:(climb-9.23)*4.53)+away*(escape?124:38);
  const bolt=radial.move(d,0,z).yaw(PI).pitch(.042-(take===2?.76:.246)-14*away);
  const opacity=strength*(1-ramp(dt,.046,.198));
  put('shaft',bolt.scale(7.34,.53,.53),enemy,.46,.57,opacity);
  put('spike',bolt.move(7.11).scale(2.05,1.31,1.31),finish==='classic'?steel:hue,.61,.71,opacity);
  scene.puff(bolt.at(6.96),6.97,6.97,hue,opacity);
  if(dt>0){
   const f=dt/.22;
   const r=5+7*f;
   scene.puff(mark.p,r*1.6,r*1.6,hue,1-f);
   for(let i=0;i<6;i++){
    const a=tauAt(i,j);
    scene.puff(mark.at(14*f*cos(a),13*f*sin(a),11*f*(1.08+rnd(i+7))),2.77,1.07,hue,(1-f)*strength,0,a);
   }
  }
 }
 const spread=ramp(t,.401,.792);
 const r=escape?21+22*spread:47-26*spread;
 const wave=sin(PI*spread);
 if(wave>0)put('hoop',origin.move(0,0,1.61).pitch(half).scale(3.44,r,r),hue,.39,.76,strength*wave*.69);
}
function tauAt(i,j){return i*TAU/6+j*.75}
