// Sight gags in the pause between the turn and the white flag. Use the
// existing world camera, shadow pass and mesh batches, no per-shot timers.
import {half,brass,gold,black,ivory,iron,steel,rod,ramp,rnd,sides} from './miniatures.mjs?v=20270102-jg28';
import {stride} from './motion-rig.mjs?v=20270101-film1';
import {lightOf,enamel,hull,glass,alloy,crane} from './expedition.mjs?v=20270102-jg28';

const {PI,sin,cos,abs,max,min}=Math,tau=PI*2;
const arc=(t,a,b)=>sin(PI*ramp(t,a,b));
const parabola=(t,a,b)=>{
 const u=min(1,max(0,(t-a)/(b-a)));
 return 4*u*(1-u);
};

function trail(scene,p,t,opacity,color=0xffd496){
 if(opacity<.003)return;
 for(let i=0;i<9;i++){
  const f=(rnd(i+8)+t*13)%1;
  scene.puff(p.at(-3-14*f,(rnd(i+17)-.5)*7,1+5*f),3+8*f,2+4*f,color,opacity*.52*sin(f*PI),1,.71*i+f);
 }
}

function eyes({put},p,w,r,blink=0){
 for(const s of sides){
  const eye=p.move(0,w*s,0).yaw(.36*s).scale(r,r,r*(1-blink*.91));
  put('ball',eye.scale(.81,1,1.23),black,.28);
  put('ball',eye.move(.62,-.19,.41).scale(.32),ivory,.21,.38);
 }
}

function drums(scene,base,t,team){
 // The only answer is a dropped war drum, still playing itself.
 const {put}=scene,visible=ramp(t,.446,.496);
 if(visible<.01)return;
 const roll=(t-.446)*369;
 const rise=10*parabola(t,.446,.537)+4.7*parabola(t,.537,.585)+1.52*parabola(t,.585,.618);
 const floor=base.move(82-roll,-7-98*(1-ramp(t,.446,.585)),0).yaw(PI-.34);
 const rim=floor.move(0,0,6.68+rise).roll(.13*sin(roll*.4)).yaw(-half).roll(-roll/6.56).scale(visible);
 put('axle',rim.scale(6.3,6.16,6.16),team,.41,.27);
 for(const s of sides){
  put('axle',rim.move(6.15*s).scale(.52,6.38,6.38),iron,.53);
  put('axle',rim.move(6.62*s).scale(.25,5.93,5.93),ivory,.16);
  put('hoop',rim.move(6.77*s).scale(5,6.27,6.27),brass,.74);
  put('hoop',rim.move(6.94*s).scale(1.13,4.18,4.18),team,.45,.26);
 }
 for(let i=0;i<12;i++){
  const loop=rim.roll(i*PI/6),s=i%2?1:-1;
  put('ball',loop.move(6.94,5.25).scale(.38),brass,.6,.3);
  rod(scene,loop,[-5.66*s,6.51,-1.71],[5.66*s,6.51,1.71],.165,gold);
 }
 // A loose mallet with a second, smaller rebound.
 const hit=7*parabola(t,.467,.568)+3*parabola(t,.568,.601)+1.3*parabola(t,.601,.632);
 const stick=floor.move(-9+2*sin(t*21),-3.61,hit+1.06).yaw(-.74+2.1*rise).pitch(-.042+.255*hit);
 put('shaft',stick.scale(5,.48,.48),0x733e20,.31);
 put('ball',stick.move(4.77).scale(1.68,1.24,1.24),team,.23,.21);
 put('axle',stick.move(3.52).scale(.35,.92,.92),gold,.7);
 trail(scene,floor,t,visible*max(.08,1-rise*.32));
}

function duck(scene,p,t,team,gait,spin){
 const {put}=scene;
 const amber=0xf58928,yellow=0xffce51;
 const q=p.move(0,0,4.73+.45*abs(gait)).pitch(-.11+.16*spin).roll(.123*gait);
 put('ball',q.scale(5.31,3.72,3.37),yellow,.21,.18);
 put('prism',q.move(-4.41,0,1.74).pitch(-.55).scale(2.77,2.16,1.33),ivory,.16,.16);
 for(const s of sides){
  put('ball',q.move(-1.09,3.12*s,.44).pitch(-.28-s*.12*gait).scale(3.31,.99,1.61),ivory,.21);
  const leg=p.move(2.24*gait*s,1.69*s,.48+1.29*max(0,s*gait));
  put('shaft',leg.move(0,0,1.3).pitch(half).scale(1.54,.49,.53),amber,.22);
  put('ball',leg.move(.71).pitch(.21*s*gait).scale(1.83,1.1,.49),amber,.21,.22);
 }
 const head=q.move(2.08,0,4.46+.71*spin).yaw(.42*spin).pitch(.27*spin+.095*gait);
 put('ball',head.scale(3.74,3.63,3.7),yellow,.15,.21);
 put('ball',head.move(3.65,0,-.83).scale(2.52,1.86,.64),amber,.21,.24);
 eyes(scene,head.move(2.72,0,.39),2.21,.66,arc(t,.584,.598));
 put('prism',head.move(-1.11,0,3.82).pitch(-.56).scale(1.71,.84,.56),yellow,.27,.18);
 put('axle',q.move(1.86,0,2.1).pitch(half+.21).scale(.83,3.92,3.91),team,.28,.34);
 put('prism',q.move(-2.93,1.67,2.44).pitch(.15+.12*gait).scale(3.63,1.4,.57),team,.28,.3);
 put('ball',q.move(4.84,1.61,1.82).scale(.95),gold,.61,.17);
}

function deserter(scene,base,t,team,duckling){
 const {put}=scene,show=ramp(t,.458,.512);
 if(show<.01)return;
 const arrive=ramp(t,.458,.566),turn=ramp(t,.587,.626),run=ramp(t,.606,.704);
 const speed=arc(t,.454,.565)+ramp(t,.604,.624);
 const travel=37*arrive+67*run;
 const p=base.move(-11+37*arrive-67*run,-5-44*(1-arrive),3.5*arc(t,.588,.62)).yaw(.57+(duckling?0:.59*arc(t,.533,.624))+2.54*turn+.079*sin(travel)).scale(show);
 const gait=sin(travel*.73)*speed;
 if(duckling)duck(scene,p,t,team,gait,arc(t,.55,.605));
 else{
  // Nothing under the helmet except two panic-stricken eyes and boots.
  const peer=arc(t,.546,.604),q=p.move(0,0,5.7+.48*abs(gait)+1.66*peer).pitch(.07*peer-.21*turn).roll(.11*gait);
  put('ball',q.move(0,0,-.38).scale(4.77,4.85,3.06),black,.14);
  put('helm',q.move(0,0,4.18+peer).pitch(half).scale(4.47,6.24,6.24),team,.46,.26);
  put('axle',q.move(0,0,1.34+peer).pitch(half).scale(.49,6.94,6.94),brass,.67);
  put('ball',q.move(0,0,8.78+peer).scale(1.06),gold,.88);
  put('prism',q.move(-1.46,0,10.28+peer).pitch(-.58+.19*gait).scale(3.86,1.53,1.13),team,.46,.29);
  for(const s of sides){
   const foot=stride(travel,10.4,s);
   const boot=p.move(foot.x*speed,2.19*s,1.03+foot.lift*speed*1.58);
   rod(scene,p,[0,2.16*s,5+2*peer],[foot.x*speed,2.19*s,1.21+foot.lift*speed],1.06,iron);
   put('ball',boot.move(.51).pitch(foot.pitch*speed).scale(2.42,1.41,1.08),black,.36);
   put('ball',q.move(4.34,1.54*s,-.42).scale(.94,1.29,1.48),ivory,.12,.38);
  }
  eyes(scene,q.move(5.14,0,-.41),1.46,.71);
 }
 trail(scene,p,t,speed*show);
}

function escapePod(scene,base,t,team){
 // An empty, one-seat pod shuts its lid in the king's face.
 const {put}=scene,glow=lightOf(team);
 const open=ramp(t,.403,.544);
 const close=ramp(t,.54,.584);
 const launch=ramp(t,.587,.668);
 if(open<.004||launch>.96)return;
 const bay=base.move(20,-11,0);
 const p=bay.move(-12*(1-open)-17*launch*launch,-39*(1-open),10.65+122*(1-open)+112*launch*launch+.31*sin(t*48)).yaw(.78).pitch(launch*.59-.26*(1-open));
 if(t<.597){
  const ring=bay.pitch(half);
  put('hoop',ring.move(.36).scale(8,10,10),alloy,.63,0,arc(t,.431,.597));
  put('hoop',ring.move(.32).scale(4,8.84,8.84),glow,.4,.84,arc(t,.431,.597));
 }
 put('axle',p.pitch(half).scale(4.82,5.68,5.68),enamel,.64);
 put('helm',p.move(0,0,5.96).pitch(half).scale(5.57,5.34,5.34),team,.62,.29);
 put('axle',p.move(0,0,1.66).pitch(half).scale(.39,5.82,5.82),gold,.58);
 put('helm',p.move(0,0,-5.13).pitch(-half).scale(3.34,5.12,5.12),hull,.74);
 put('axle',p.move(0,0,-6.31).pitch(half).scale(.52,4.91,4.91),glow,.32,.66);
 for(const s of sides){
  const fin=p.move(-.78,5.74*s,-3.51).roll(-s*.46);
  put('prism',fin.pitch(half-.22).scale(6.79,2.79,1.55),team,.53,.42);
  put('ball',fin.move(-.81,1.24*s,-3.9).scale(1.43,1.42,.58),hull,.69);
 }
 const hatch=p.move(4.36,0,2.53);
 put('axle',hatch.scale(1.48,4.2,4.2),glass,.28);
 put('hoop',hatch.move(1.45).scale(7.39,4.26,4.26),brass,.72);
 const lid=hatch.move(1.31,0,4).pitch(1.41*(1-close)).move(0,0,-4);
 put('axle',lid.scale(.68,3.85,3.85),team,.72,.29);
 put('ball',lid.move(.44).scale(1.38,2.88,2.88),glass,.84,.31);
 put('hoop',lid.move(.98).scale(4,2.99,2.99),glow,.34,1.27);
 put('ball',lid.move(1.46,.69,1.56).scale(.34,.81,.42),ivory,.39,1.06);
 const thrust=ramp(t,.586,.62)*(1+.083*sin(411*t));
 if(thrust>.012){
  const flame=p.move(0,0,-7.61).pitch(-half);
  const extent=min(12*thrust,flame.p[2]*.495);
  put('spike',flame.move(extent).scale(extent,3.91,3.91),glow,.21,1.39);
  put('spike',flame.move(extent*.59).scale(extent*.59,2.49,2.49),ivory,.1,1.85);
  scene.puff(flame.at(extent*.83),18,12+extent,glow,.92*thrust);
  for(let i=0;i<18;i++){
   const u=(t*9+rnd(i))%1;
   scene.puff(bay.at(33*u*cos(i*7),31*u*sin(i*7),2+3*u),6+9*u,4+7*u,0x7f97d6,.52*thrust*sin(PI*u),1);
  }
 }
}

function misjump(scene,base,t,team){
 const {put}=scene;
 // A second gate gets smaller every time the coordinates recalibrate.
 const turn=(t-.479)*58,go=ramp(t,.479,.548);
 const seek=ramp(t,.548,.581),reset=ramp(t,.594,.617);
 const size=go*(1-.28*seek-.33*reset)*(1-ramp(t,.628,.649));
 const strike=arc(t,.627,.661);
 if(strike>.01)scene.puff(base.at(31,-9,13),44*strike,3*strike,ivory,strike);
 if(size<.012)return;
 const glow=lightOf(team);
 const port=base.move(13+14*seek+4*reset,-14+5*seek,21-4*seek-5*reset+sin(t*41))
  .yaw(1.12+.36*sin(PI*seek)-.94*sin(PI*reset)).roll(turn).scale(size);
 put('axle',port.scale(.62,12.82,12.82),glass,.22,.31);
 for(const s of sides)put('hoop',port.move(.91).scale(9,13+s,13+s),s===1?alloy:glow,.64,s===1?.18:1.24);
 for(let i=0;i<10;i++){
  const edge=port.roll(i*tau/10);
  put('box',edge.move(.32,13.28).scale(1.18,1.52,1.74),enamel,.66);
  put('box',edge.move(1.68,13.18).scale(.21,.84,1.28),team,.19,.75);
 }
 for(let i=0;i<4;i++){
  const u=(t*13+i/4)%1;
  put('hoop',port.move(1+u).scale(4,12-11*u,12-11*u),glow,.21,.84,.68*sin(PI*u));
 }
 const aim=port.roll(-turn);
 for(let i=0;i<4;i++)put('prism',aim.roll(i*half).move(2.25,-8).yaw(half).scale(2.56,1.2,.44),ivory,.27,.96);
 scene.puff(port.at(1.24),23*size,23*size,glow,.55);
}

function salvage(scene,base,t,team){
 const {put}=scene,glow=lightOf(team);
 const arrive=ramp(t,.416,.534),lock=ramp(t,.533,.557),rise=ramp(t,.564,.613),gone=ramp(t,.616,.689);
 const q=base.move(20-117*gone*gone,-7,28+59*(1-arrive)+38*gone+1.04*sin(t*35));
 const drone=q.yaw(.16+.19*sin(39*t)).pitch(-.33*(1-arrive)+.39*gone);
 put('ball',drone.scale(8.41,6.19,3.25),team,.59,.28);
 put('helm',drone.move(0,0,2.41).pitch(half).scale(2.61,5.7,5.7),enamel,.62);
 put('hoop',drone.pitch(half).scale(14,9.2,9.2),hull,.77);
 put('hoop',drone.pitch(half).scale(5,9.63,9.63),glow,.22,1.8);
 for(let i=0;i<8;i++)put('ball',drone.yaw(i*PI/4+t*34).move(7.54,0,1.66).scale(.79),ivory,.23,1.07);
 if(lock>.012){
  // A translucent lattice leaves the salvaged helmet visible.
  const beam=q.move(0,0,-2.63),reach=lock*(23-15.27*rise);
  for(let i=0;i<7;i++){
   const u=(i/7+1-(t*6)%1)%1;
   put('hoop',beam.move(0,0,-u*reach).pitch(half).scale(4,5+2*u,5+2*u),glow,.32,.91,.63*lock*sin(PI*u));
  }
  scene.puff(beam.at(0,0,-reach*.5),12,reach,glow,.74*lock);
 }
 const show=ramp(t,.438,.479);
 if(show<.01)return;
 const tumble=1-ramp(t,.441,.525);
 const head=base.move(20-117*gone*gone-16*tumble,-7-53*tumble,
  4.86+rise*(14.19+38*gone+sin(35*t))+11*parabola(t,.43,.491)+4*parabola(t,.491,.525))
  .yaw(.89+2*rise+8*tumble).roll(.43*(1-rise)+tumble*5).scale(show);
 put('ball',head.scale(5.23,5.54,5.24),enamel,.77);
 put('helm',head.move(0,0,1.91).pitch(half).scale(4.27,5.71,5.71),team,.52,.36);
 put('ball',head.move(2.44,0,.37).scale(4.54,5.08,3.08),glass,.74,.21);
 put('ball',head.move(2.74,0,1.19).scale(4.12,5.21,.44),glow,.29,1.34);
 for(const s of sides)put('axle',head.move(0,5.26*s).yaw(half).scale(1.07,2.43,2.43),alloy,.78);
}

function supplies({put},p,team){
 put('box',p.scale(5.4,4.54,4.34),0x777b54,.13);
 put('box',p.move(0,0,3.49).scale(5.58,4.67,.34),iron,.47);
 for(const s of sides){
  put('box',p.move(3.76*s).scale(.59,4.78,4.62),0xdeba76,.24);
  put('box',p.move(0,4.58*s,.46).scale(2.98,.23,2.03),team,.39,.34);
  for(const n of sides)put('box',p.move(n,4.88*s,.46).pitch(-.62*n).scale(.33,.15,1.34),ivory,.24,.27);
 }
}

function tug(scene,base,t,team){
 const {put}=scene;
 const speed=ramp(t,.428,.644);
 // The last transport is full. The little driver waves, then steps on it.
 const distance=88*speed+49*ramp(t,.59,.69);
 const wave=arc(t,.539,.629);
 const p=base.move(95-distance+82*(1-ramp(t,.414,.51)),-13-25*(1-speed),.11+.109*sin(distance*1.29)).yaw(PI-.256);
 const q=p.move(0,0,3.38).pitch(.021*sin(distance*.82)+.083*arc(t,.589,.621));
 put('box',q.scale(11.62,5.14,.99),iron,.41);
 put('box',q.move(1,0,1.51).scale(10.89,4.76,1.29),team,.46,.26);
 put('box',q.move(9,0,2.88).scale(2.43,4.54,1.61),hull,.42);
 put('box',q.move(11.61,0,1.23).scale(.53,5.87,.53),steel,.71);
 for(const s of sides){
  for(const a of sides){
   const wheel=p.move(a*7.43,s*4.88,2.84).yaw(half).roll(-distance/2.84);
   put('axle',wheel.scale(1.63,2.84,2.84),black,.36);
   put('axle',wheel.move(1.64*s).scale(.24,1.68,1.68),alloy,.74);
   put('box',wheel.move(1.95*s).scale(.21,.27,1.51),steel,.66);
  }
  put('ball',q.move(11.48,3.29*s,3.11).scale(.58,.86,.86),ivory,.27,.99);
  put('box',q.move(-11.66,3.59*s,.43).scale(.49,.92,.51),0xff6035,.33,.7);
 }
 supplies(scene,q.move(-6.94,0,6.58).scale(.81),team);
 const cab=q.move(2,0,6.16);
 put('box',cab.move(-1.61,0,-.88).scale(1.31,4.09,2.71),hull,.27);
 put('ball',cab.scale(2.47,2.91,3.1),team,.39,.31);
 const face=cab.move(.62,0,3.76).yaw(-1.76*wave).pitch(.198*wave);
 put('ball',face.scale(2.71),0xf3b374,.24,.32);
 put('helm',face.move(0,0,2.22).pitch(half).scale(2.38,3.32,3.3),team,.56,.38);
 put('axle',face.move(0,0,.81).pitch(half).scale(.31,3.68,3.68),iron,.52);
 put('ball',face.move(1.02,0,-.12).scale(2.28,2.77,.81),glass,.66,.21);
 put('ball',face.move(2.84,0,-.16).scale(.56,1.72,.49),0x8edbff,.59,.33);
 put('ball',face.move(2.27,0,-1.32).scale(.31,.64,.35),black);
 put('shaft',cab.move(3.18,1.09,-1.65).pitch(.55).scale(2.02,.56,.56),iron,.48);
 put('hoop',cab.move(4.24,1.09,-.99).pitch(.69).scale(6,2.41,2.41),black,.38);
 rod(scene,cab,[0,2.16,.61],[4.34,2.33,.77],.83,team);
 put('ball',cab.move(4.34,2.33,.77).scale(.94),ivory,.31);
 const elbow=[2.88+2*wave,-3.22-1.48*wave,.29+2.94*wave];
 const wrist=cab.move(...elbow).pitch(.28+1.16*wave+.32*wave*sin(t*133));
 rod(scene,cab,[0,-2.24,.35],elbow,.85,team);
 put('ball',cab.move(...elbow).scale(.89),team,.28,.29);
 put('shaft',wrist.move(2).scale(2,.87,.87),team,.31,.26);
 put('ball',wrist.move(4.5).scale(1.21,.71,1.09),ivory,.12,.18);
 put('ball',wrist.move(4.01,0,1.08).scale(.55),ivory,.12,.18);
 trail(scene,p.move(-8),t,.73,0xc9c3b3);
}

function radio(scene,base,t,team){
 // Dropped field set: one reply from the indicator, then silence.
 const {put}=scene;
 const f=1-ramp(t,.434,.551);
 const blink=arc(t,.552,.576)+arc(t,.583,.606);
 const topple=ramp(t,.605,.644);
 const antenna=.46*sin((t-.541)*114)*arc(t,.523,.608);
 const landing=6*parabola(t,.45,.541)+2.42*parabola(t,.541,.56);
 const p=base.move(19-145*f,-6-25*f,7.32+landing+.86*blink+3.02*sin(topple*PI)+18.36*f)
   .yaw(-.33-3*f).pitch(half*topple+f*3*PI+.074*blink).roll(.091*blink);
 put('box',p.scale(6.46,3.6,6.85),0x545f4d,.4);
 put('box',p.move(0,3.71,.29).scale(5.73,.42,5.36),hull,.48);
 put('box',p.move(0,4.18,3.49).scale(4.76,.29,1.41),team,.55,.25);
 for(let i=0;i<4;i++)put('box',p.move(1+i*.73,4.55,2.98+.2*i).scale(.23,.18,.26+.19*i),ivory,.17,.44);
 for(let i=0;i<6;i++)put('box',p.move(.63,4.29,.37-.69*i).scale(3.81,.21,.181),alloy,.68);
 put('ball',p.move(-3.33,4.49,3.64).scale(.81,.51,.81),blink>.36?0xa5ff8f:0xff7138,.23,.48+blink);
 for(const s of sides)put('box',p.move(s*6.41).scale(.88,4.14,7.03),iron,.41);
 put('shaft',p.move(0,0,9).scale(3.51,.61,.62),black);
 for(const s of sides)rod(scene,p,[3.21*s,0,6],[3.21*s,0,9],.55,steel);
 const whip=p.move(-4.72,0,6.9).pitch(half+.112+antenna);
 put('axle',whip.move(1.21).scale(1.41,.79,.79),iron,.54);
 put('shaft',whip.move(6.27).scale(6.38,.26,.26),black);
 put('ball',whip.move(12.6).scale(.68),team,.38,.38);
 if(blink>.02){
  const mark=whip.move(12.6).yaw(half);
  for(let i=0;i<2;i++)put('hoop',mark.scale(2,2.4+2*i+2*blink,2.4+2*i+2*blink),0xa1ffd7,.31,.67,blink*.71);
  scene.puff(p.at(-3.33,4.71,3.64),7,7,0x97ffbd,.47*blink);
 }
}

function parachute(scene,base,t,team){
 // Parachute catches a gust just as the cargo reaches the runway.
 const {put}=scene;
 const approach=1-ramp(t,.402,.568),pull=ramp(t,.579,.69);
 const z=4.69+130*approach+2.68*parabola(t,.568,.596)+29*pull*pull;
 const box=base.move(24-29*approach-58*pull,-14,z).yaw(.31-.59*pull).pitch(.12*sin(t*49)*approach-.26*pull);
 supplies(scene,box,team);
 const billow=.19*sin(t*37)+.68*pull;
 const canopy=box.move(-3.52*sin(t*37)-8*pull,0,19+2*sin(t*52)-4*arc(t,.562,.595)).pitch(billow);
 for(const s of sides)for(const v of sides){
  rod(scene,base,box.at(4.46*s,3.88*v,3.4).map((x,i)=>x-base.p[i]),
   canopy.at(8.41*s,7.15*v,0).map((x,i)=>x-base.p[i]),.148,ivory);
 }
 put('helm',canopy.move(0,0,4.66).pitch(half).scale(5.71,11.51,11.51),ivory,.23,.16);
 for(let i=0;i<12;i++){
  const rib=canopy.yaw(i*PI/6);
  put('ball',rib.move(8.46,0,3.88).pitch(-.67).scale(6.32,3.11,2.81),i%2?team:ivory,.3,.24);
 }
 trail(scene,box.move(0,0,-4).yaw(PI),t,arc(t,.56,.622),0xd6c6ad);
}

// The little shutter travels with the right-hand leaf, even during the slam.
export function hatch(scene,panel,t,team){
 const {put}=scene,face=panel.move(1.41,3.61,7.64);
 const open=ramp(t,.508,.532)*(1-ramp(t,.575,.598));
 const scan=1.46*arc(t,.536,.571);
 put('box',face.scale(10.6,.71,5.26),iron,.62);
 put('box',face.move(0,.73).scale(9.68,.27,4.42),black,.16);
 for(const s of sides){
  put('box',face.move(0,1.32,s*4.87).scale(11,.64,.52),brass,.61);
  const eye=face.move(3.51*s+scan,1.15,-4.34*(1-open)).yaw(half);
  if(open>.11){
   put('ball',eye.scale(.66,2.81,2.74*open),ivory,.21,.63);
   put('ball',eye.move(.53,-.69,.16).scale(.56,1.38,1.72*open),black,.36);
   put('ball',eye.move(.99,-.36,.9).scale(.38),ivory,.21,.61);
  }
  const cover=face.move(s*(4.87+7.42*open),2.18,0);
  put('box',cover.scale(4.94,.41,4.41),team,.43,.31);
  put('box',cover.move(-3.91*s,.49).scale(.53,.39,4.46),gold,.77);
  put('ball',cover.move(-1.76*s,.83).scale(.71),brass,.84);
 }
}

function ladder(scene,base,t){
 const {put}=scene;
 const drop=ramp(t,.462,.551)*(1-ramp(t,.577,.643));
 if(drop<.009)return;
 const p=base.move(24,-35,45);
 const swing=.132*sin((t-.485)*47)*drop;
 const sway=2.39*arc(t,.558,.608);
 for(const s of sides){
  const hook=p.move(5.74*s);
  put('box',hook.move(0,-4.7).scale(.82,6.14,.86),iron,.57,0,min(1,drop*6));
  // Spool the rope in from above with a constant distance between rungs.
  let last=[0,0,0];
  for(let i=9;i>=0;i--){
   const f=drop-i*.1;
   if(f<=.0001)continue;
   const x=39*swing*f*f,y=1.91*f+sway*sin(f*PI),z=-39*f;
   const end=[x,y,z];
   rod(scene,hook,last,end,.41,0xf8c47e,.2);
   if(s===1)put('shaft',hook.move(x-5.74,y,z).scale(6.24,.79,.82),0xe1aa66,.31,.15,min(1,f*27));
   last=end;
  }
 }
}

function padlock(scene,base,t,team){
 const {put}=scene;
 const down=ramp(t,.501,.573);
 const bounce=arc(t,.571,.596);
 const swing=.69*sin((t-.542)*62)*(1-ramp(t,.553,.658));
 // Portcullis key drops over the crossbar; the shackle catches and swings.
 const p=base.move(-11,-36,22+143*(1-down)+2.4*bounce).pitch(swing);
 put('hoop',p.move(0,0,-5.34).yaw(half).scale(18,5.14,6.87),gold,.79,.23);
 const q=p.move(0,0,-10.72);
 put('box',q.scale(8.15,2.11,5.9),brass,.53,.36);
 put('box',q.move(0,2.14).scale(6.64,.44,5.79),team,.43,.31);
 put('ball',q.move(0,2.79,1.54).scale(1.95,.69,1.92),black,.42);
 put('spike',q.move(0,2.81,-1.52).pitch(half).scale(2.12,1.69,.59),black);
 for(const s of sides){
  put('shaft',q.move(0,2.77,5.14*s).scale(8.32,.61,.66),gold,.8,.19);
  put('ball',q.move(5.64*s,2.84).scale(.58),gold,.61);
 }
}

function splash(scene,point,f){
 if(f<=0||f>=1)return;
 const {put}=scene;
 for(let i=0;i<3;i++){
  const u=(f-.13*i)*1.35;
  if(u<=0||u>=1)continue;
  const r=4+14*u;
  put('hoop',point.move(0,0,.38).pitch(half).scale(3.79,r,r),0xd9ffff,.45,.73,.91*sin(PI*u));
 }
 for(let i=0;i<22;i++){
  const u=min(1,f*(1.58+rnd(i+8)));
  if(u>=1)continue;
  const drop=point.yaw(7.81*i);
  const z=(5+rnd(i+20)*8)*4*u*(1-u);
  const bead=drop.move(4+u*(4+11*rnd(i)),0,z);
  put('ball',bead.pitch(.88*(1-2*u)).scale(1.11,.42,.53),i%3?0xb5fcff:ivory,.21,.76,sin(u*PI));
 }
 scene.puff(point.at(0,0,2),23,7,0xe1ffff,.85*sin(PI*f));
}

function carp(scene,base,t,team){
 // A koi traces the arc of the missing bridge, then vanishes under it.
 const {put}=scene;
 const u=min(1,max(0,(t-.501)/.129));
 splash(scene,base.move(3,-7), (t-.496)/.088);
 splash(scene,base.move(29,-7),(t-.612)/.078);
 if(u<=0||u>=1)return;
 const bend=.54*sin(t*78);
 const p=base.move(3+26*u,-7,2.4+23*4*u*(1-u)).yaw(.23+.1*bend)
  .pitch(Math.atan(2.81*(1-2*u))).scale(.99*min(1,u*8,(1-u)*8));
 put('ball',p.scale(7.41,3.96,4.16),ivory,.32,.24);
 put('ball',p.move(.67,0,2.17).scale(3.91,3.36,2.57),team,.39,.46);
 put('ball',p.move(4.54).scale(3.62,3.27,3.23),0xffbf62,.39,.31);
 put('hoop',p.move(7.94,0,-.69).scale(3.82,1.3,1.47),0xf78943,.34,.19);
 put('prism',p.move(-1,0,4.37).pitch(-.52).scale(4.17,.47,1.33),brass,.39,.49);
 const tail=p.move(-5.86).yaw(bend).pitch(.41*sin(t*68));
 for(const s of sides){
  const eye=p.move(5.66,2.71*s,.58);
  put('ball',eye.scale(1.16),black,.31);
  put('ball',eye.move(.53,.76*s,.52).scale(.39),ivory,.24,.8);
  put('prism',p.move(-.36,3.67*s,-.47).yaw(-.76*s).pitch(.36+bend).scale(4.57,1.21,.67),gold,.37,.32);
  put('prism',tail.move(-3.88,0,s*2.18).pitch(-.62*s).scale(5.61,.63,2.56),team,.24,.4);
 }
}

function comeback(scene,base,t,team){
 const turn=ramp(t,.552,.605),settle=ramp(t,.412,.564),away=ramp(t,.59,.712);
 // Just close enough to offer a lift. A banking turn carries it away.
 const p=base.move(16-182*(1-settle)-128*away,-16+9*turn,
  16+31*(1-settle)+56*away+1.41*sin(128*t))
  .yaw(.23+2.66*turn).roll(.83*sin(PI*turn)).pitch(.05-.22*(1-settle)+.52*away);
 crane(scene,p.scale(.99),team,t*128);
}

function turtle(scene,base,t,team){
 const {put}=scene;
 const up=ramp(t,.481,.548),duck=ramp(t,.577,.612),dive=ramp(t,.598,.637);
 const lift=up*(1-dive);
 const pool=base.move(22-6*dive,-6);
 splash(scene,pool,(t-.477)/.088);
 splash(scene,pool,(t-.591)/.097);
 if(lift<.01)return;
 const p=pool.move(0,0,lift*(2.49+.34*sin(45*t))).yaw(.66+1.57*duck).scale(1,1,lift);
 const moss=0x6bb787;
 put('helm',p.move(0,0,1.39).pitch(half).scale(4.71,6.83,7.62),team,.5,.34,lift);
 put('hoop',p.pitch(half).scale(9,7.21,8.15),gold,.69,.17,lift);
 put('ball',p.move(0,0,-.08).scale(8.02,6.57,1.83),0xeecc86,.29,.19,lift);
 for(let i=0;i<7;i++){
  const leaf=p.yaw(i*tau/7).move(2.02,0,5.41).pitch(.7);
  put('prism',leaf.scale(3.54,1.69,.73),0x85ffe3,.24,.34,lift);
 }
 put('ball',p.move(0,0,6.14).scale(1.49),gold,.51,.3,lift);
 const head=p.move(6.36-5*duck).pitch(.71*arc(t,.51,.595)).move(3.31,0,1.41);
 put('ball',head.scale(3.39,3.19,3.12),moss,.26,.23,lift);
 if(lift>.42)eyes(scene,head.move(1.84,0,.63),2.25,.83,arc(t,.558,.574));
 for(const side of sides)for(const dir of sides){
  const fin=p.move(4.81*dir,5.32*side).yaw(-side*(.94+.47*sin(83*t+dir)));
  put('ball',fin.scale(3.27,1.64,1.18),moss,.28,.23,lift);
 }
}

// A missing entry for classic is intentional. The sliding hatch travels
// with the castle door, which owns its transform before and after the turn.
const replies={
 oak:[drums],classic:[null,ladder,padlock],cyber:[escapePod,misjump,salvage],
 plastic:[tug,radio,parachute],jade:[carp,comeback,turtle]
};
export function strays(scene,base,t,take,team,finish){
 if(t<.412||t>.714)return;
 if(finish==='oak'&&take)deserter(scene,base,t,team,take===1);
 else replies[finish]?.[take]?.(scene,base,t,team);
}
