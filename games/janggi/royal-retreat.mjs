// Each army has its own way out. These props share the king's stage
// coordinate system, so the laggard can trip in front of them at any zoom.
import {half,brass,gold,iron,steel,black,ivory,sides,rod,standard,ramp,mix,rnd} from './miniatures.mjs?v=20270102-jg28';
import {interceptor,rotorcraft,crane,lightOf,hull,enamel,glass,alloy} from './expedition.mjs?v=20270102-jg28';

import {strays,hatch} from './strays.mjs?v=20270102-jg28';

const {PI,sin,cos,max,min}=Math;
const tau=2*PI;
export {lines} from './royal-dialogue.mjs?v=20270102-jg29';
// A short piece of acting between the double take and the surrender. Offsets
// go to zero before the hand changes props. Time follows the shot, not RAF.
export function reaction(t,finish,take){
 const hold=(a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));
 const arc=(start,end)=>sin(PI*ramp(t,start,end));
 let reach=0,wave=0,balance=0,listen=0,recoil=0,look=0,tilt=0,dip=0;
 let roll=0,drift=0,lift=0,turn=0,brace=0;
 const wait=hold(.422,.501,.551,.655);
 const scan=arc(.496,.638);
 const stretch=hold(.468,.541,.602,.672);
 switch(finish){
 case 'plastic': {
  // First he reaches for the ladder, then he tries the radio. The
  // antenna stays outside the helmet as his thumb keys the transmitter.
  reach=wait*(take===1?.43:1);
  wave=wait*sin((t-.448)*(take===2?99:62));
  listen=hold(.487,.55,.614,.651)*(take===1?1:take===2?.79:.56);
  tilt=.344*wait-.132*listen;
  turn=.296*wait-.28*listen;
  look=-.416*listen;
  roll=.109*wait-.09*listen;
  break;
 }
 case 'cyber': {
  // Lose the deck, coast sideways, then try to arrest the spin.
  const free=hold(.396,.522,.609,.743);
  const spin=sin((t-.397)*(take===1?34:25));
  lift=free*(.76+.24*spin);
  drift=(take===1?-1:1)*free*(.29+.16*spin);
  balance=free;
  reach=wait*(take===2?1:.56);
  wave=free*spin;
  tilt=.201*free-.21*scan;
  roll=.161*wave;
  turn=wait*(take===0?.36:-.34);
  look=.131*wave;
  break;
 }
 case 'classic': {
  // The slam catches the king mid-plea. A second latch makes him flinch.
  const start=.498+.005*take;
  recoil=arc(start,start+.059)+.4*arc(start+.061,start+.123);
  brace=hold(.509,.546,.571,.649);
  reach=.81*wait*(1-.71*brace);
  tilt=.157*wait-.253*recoil;
  roll=.089*wait+.141*recoil;
  wave=sin((t-.432)*68)*wait*(take===0?.88:.29);
  turn=.34*wait;
  look=.125*stretch;
  dip=.78*recoil;
  break;
 }
 case 'jade': {
  // Look down at the dissolving bridge and windmill on the last flower.
  const wobble=hold(.431,.514,.607,.722);
  wave=wobble*sin((t-.447)*(take===2?67:46));
  roll=.258*wave;
  reach=take===1?wait:0;
  turn=.27*wait;
  balance=wobble;
  tilt=(take===1?.294*wait:0)-.329*stretch;
  dip=.46*wave*wave;
  look=-.253*stretch;
  break;
 }
 default:
  // Signal the standard bearers, then look from flank to flank.
  reach=[.54,.83,.36][take]*wait;
  wave=wait*sin((t-.46)*(take===1?63:41));
  look=(.24+.09*take)*sin((t-.48)*44)*stretch;
  tilt=-.133*stretch;
  turn=.19*wait;
  roll=-.098*wave;
 }
 return {reach,wave,balance,listen,recoil,look,tilt,dip,roll,drift,lift,turn,brace};
}

export function reachOut(act,blade,elbow,hand){
 const {balance,wave,reach,brace,listen,recoil}=act;
 const target=(strength,x,y,z,ex,ey,ez)=>{
  hand[0]=mix(hand[0],x,strength);hand[1]=mix(hand[1],y,strength);hand[2]=mix(hand[2],z,strength);
  elbow[0]=mix(elbow[0],ex,strength);elbow[1]=mix(elbow[1],ey,strength);elbow[2]=mix(elbow[2],ez,strength);
 };
 if(blade){
  if(balance)target(balance,2.38,-11.9,6.76-2.77*wave,.39,-8.94,6.37-1.89*wave);
  if(listen)target(listen,4.91,-6.79,10.79,1.39,-8.03,6.21);
  if(recoil)target(recoil*.48,4.31,-8.16,7.19,.61,-7.62,4);
 }else{
  if(balance)target(balance,2.13,12.23,7.79+3.81*wave,.58,8.48,6.87+2.28*wave);
  if(reach)target(reach,3.41+wave,8.11+1.48*wave,13.24+wave,1.22,8.19+.56*wave,9.59);
  if(brace)target(brace,5.32,4.86,12.17,2.38,7.16,8.22);
 }
}

export function vapor(finish){
 return finish==='cyber'?[0x417ac6,0x6cccf7]:finish==='jade'?[0xd8fffc,0xfffce4]:
  finish==='plastic'?[0xa3aba8,0xe9d7af]:finish==='classic'?[0xb58454,0xf4b458]:[0xe3b37b,0xf5d59c];
}
export function adrift(t,finish){
 const u=ramp(t,.394,.571)*(1-ramp(t,.878,.966));
 if(finish==='cyber')return u*(5.24+1.93*sin(t*31.2));
 if(finish==='jade')return u*(1.96+.91*sin(t*39.8));
 return 0;
}
export function timeWarp(scene,port,team,t,open,turn){
 if(open<.024)return;
 const {put}=scene;
 const base=port.scale(open);
 put('axle',base.scale(.28,22,22),glass,.11,.21);
 put('hoop',base.scale(32,25,25),hull,.8);
 put('hoop',base.move(1.56).scale(12,23,23),lightOf(team),.33,1.17);
 put('hoop',base.move(1.51).scale(12,26,26),team,.61,.35);
 for(let i=0;i<11;i++){
  const strip=base.roll(i*tau/11+turn);
  put('box',strip.move(0,24.27).scale(2.8,2.74,3.31),enamel,.79);
  put('box',strip.move(2.96,24.28).scale(.218,1.56,2.44),lightOf(team),.19,.87);
 }
 for(let j=0;j<7;j++){
  const f=(t*12+j/7)%1;
  const size=2+20*f;
  put('hoop',base.move(.37+f*.61).scale(3.14,size,size),j%2?team:lightOf(team),.11,.51,.73*sin(f*PI));
 }
 for(let i=0;i<44;i++){
  const v=(t*9+rnd(i))%1;
  const pt=base.roll(i*3.232+turn+v).at(1.73,v*21);
  scene.puff(pt,3+2*v,3+2*v,lightOf(team),open*sin(v*PI));
 }
 scene.puff(base.at(1.17),36*open,36*open,lightOf(team),.75);
}
function fleet(scene,base,t,take,team){
 const arrive=ramp(t,.207,.297),close=ramp(t,.473,.544);
 const gate=base.move(-29,-94,49.5).yaw(half-.096);
 timeWarp(scene,gate,team,t,arrive*(1-close),t*(take===1?-5:6));
 // Squadrons fan in from the flank and shrink as they cross the gate.
 for(let i=0;i<6;i++){
  const j=i%2?-1:1,f=ramp(t,.244+.018*i,.373+.019*i);
  if(f>.993)continue;
  const side=(take===1?-j:j);
  const bend=sin(f*PI);
  const travel=side*((68+13*i)*(1-f)+24*bend);
  const here=base.move(-29+travel,-39-55*f,33+3*i+f*(16.5-3*i)+bend*(take===2?26:9));
  const cruise=here.yaw(side>0?PI+.61:-.61).roll(side*bend*.65).pitch(.11+bend*.34);
  interceptor(scene,cruise.scale((.87-.063*i)*(1-ramp(f,.84,1))),team,t,1.14+1.83*bend,true,bend*.46);
 }
 const spark=sin(PI*ramp(t,.492,.579));
 if(spark>.005){
  scene.puff(gate.at(1),88*spark,4.3*spark,0xe0f5ff,spark);
  scene.puff(gate.at(1),28*spark,28*spark,lightOf(team),spark);
 }
}
// One last passenger is winched up just before the commander turns.
function passenger(scene,ship,t,side,team){
 const {put}=scene;
 const climb=ramp(t,.281,.437);
 if(climb>.996||t<.18)return;
 const hold=ramp(t,.18,.215)*(1-ramp(t,.413,.437));
 if(hold<.02)return;
 const gait=sin(27*climb),turn=.12*sin(t*47);
 const p=ship.move(-3,side*(6.88-2.89*climb**5),-20.22+20.22*climb).yaw(-side*half+turn).roll(.169*gait).scale(hold);
 put('box',p.scale(1.55,1.96,2.55),team,.24,.21);
 put('box',p.move(-1.63,0,.07).scale(.486,1.49,1.96),hull,.31);
 put('ball',p.move(.12,0,3.14).scale(1.91,1.93,1.74),hull,.29);
 put('helm',p.move(.12,0,3.29).pitch(half).scale(1.76,2.05,2.06),team,.27,.27);
 for(const s of sides){
  const reach=[2.28,1.65*s,3.17+1.72*s*gait];
  const hip=[.19,1.04*s,-2.08];
  const knee=[1.52,1.22*s,-3.16+1.26*s*gait];
  const boot=[1.22,1.32*s,-4.91+s*gait];
  rod(scene,p,[0,1.9*s,1.21],reach,.64,team);
  put('ball',p.move(...reach).scale(.689),ivory);
  rod(scene,p,hip,knee,.76,hull);rod(scene,p,knee,boot,.71,hull);
  put('box',p.move(...boot).scale(1.08,.67,.53),black);
 }
}
function extraction(scene,base,t,take,team){
 const {put}=scene;
 for(let i=0;i<(take===2?3:2);i++){
  const lag=.027*i;
  const leave=i?ramp(t,.244+lag,.559+lag):ramp(t,.406,.629);
  const lift=ramp(t,.246+lag,.447+lag);
  const dir=take===1?1:-1;
  const x=i?18+dir*(249*leave*leave-53*i):(dir===1?-16:1)+dir*202*leave*leave;
  const h=(i?20+19*i+12*lift:26+13*lift)+32*leave+1.26*sin(t*32+i);
  const bird=base.move(x,-39-27*i-13*leave,h).yaw(dir<0?PI+.39:-.27).pitch(.035-.306*sin(PI*leave)).roll(.14*sin(leave*PI));
  rotorcraft(scene,bird.scale(i===0?1.24:.938),team,t,.49*lift,true,2.5);
  if(!i){
   // The last ladder rolls up just as the king turns around.
   const reach=1-ramp(t,.431,.511);
   passenger(scene,bird,t,dir,team);
   if(reach>.04){
    const gate=bird.move(-3,dir*5.48,-1).pitch(-.057-.52*leave).scale(1,1,reach);
    for(const s of sides)put('shaft',gate.move(2.61*s,0,-13.6).pitch(half).scale(13.6,.337,.336),0xffd892,.29,.17);
    for(let j=1;j<=10;j++)put('shaft',gate.move(0,0,-2.7*j).scale(2.68,.39,.39),ivory,.24,.14);
   }
  }
  for(let j=0;j<21;j++){
   const a=j*3.179;
   const u=(t*5.56+rnd(j+8))%1;
   const r=13+u*35;
   const c=base.at(x+r*sin(a),-36-26*i+r*cos(a),1.8+u*11);
   scene.puff(c,8+u*16,4+u*12,0xd7ccaf,.53*(1-u)*(1-leave),1,j+t);
  }
 }
}
function fortress(scene,base,t,take,team){
 const {put}=scene;
 const gate=base.move(-29,-54,0);
 const shut=ramp(t,.338+.013*take,.506);
 const slam=sin(PI*ramp(t,.504,.541));
 const timber=0x8f3521,brick=0x745747,tiles=0x2b3041;
 for(const s of sides){
  const pier=gate.move(s*58);
  put('box',pier.move(s*27,0,21).scale(51,12,21),brick,.11);
  for(let i=0;i<7;i++){
   put('box',pier.move(s*(9.8*i-14),0,45).scale(3.24,12,3.45),brick,.1);
   put('box',pier.move(s*(9.8*i-14),0,48.84).scale(3.69,12.33,.52),tiles,.3);
  }
  for(let i=0;i<6;i++)put('box',pier.move(s*9,12.18,i*6.76).scale(29,.22,.284),0x503e32);
  const tower=pier.move(-s*21,0,0);
  standard(scene,tower.move(0,6,49).scale(1.48),team,1.07);
  const lantern=tower.move(-5*s,14,30);
  put('shaft',lantern.move(0,0,6).pitch(half).scale(7,.26,.26),black);
  put('ball',lantern.scale(2.41,2.46,3.57),0xff8a39,.24,.68);
  scene.puff(lantern.at(0,3),18,18,0xff8924,.63);
  const door=gate.move(s*(33.72+1.21*slam),0,0).yaw(s*(1.51*(1-shut)+.033*slam));
  // One pair of leaves swings inwards. On the last take the portcullis
  // instead drops, rattles against the sill, and catches on the crossbar.
  const panel=take===2?gate.move(s*16.99,4,20+45*(1-shut)+2.64*slam):door.move(-s*16.98,4,20);
  put('box',panel.scale(17,2.44,20),timber,.29);
  for(let i=-3;i<=3;i++)put('box',panel.move(4.59*i,2.52).scale(.23,.14,19.39),0x511f16);
  for(const y of [-15,0,15]){
   put('box',panel.move(0,2.92,y).scale(16.71,.56,1.29),iron,.64);
   for(let j=-2;j<=2;j++)put('ball',panel.move(j*6,3.61,y).scale(.87),brass,.79);
  }
  if(!take&&s===1)hatch(scene,panel,t,team);
  put('hoop',panel.move(-9*s,4,-1.26).yaw(half).scale(19,4,4.6),gold,.83);
 }
 for(const i of [-2,-1,0,1,2])put('shaft',gate.move(15*i,3,49).pitch(half).scale(10,1.81,1.81),timber);
 put('box',gate.move(0,0,41).scale(48,14,2.4),timber);
 for(let i=0;i<2;i++){
  const roof=gate.move(0,0,57+6*i);
  put('box',roof.scale(54-10*i,18-4*i,2),tiles,.33);
  for(const s of sides)put('box',roof.move(s*(52-10*i),0,1.7).pitch(s*.41).scale(7.42,18-4*i,1.71),tiles,.38);
  put('box',roof.move(0,18-4*i,-1.6).scale(51-10*i,.61,.48),gold,.6);
 }
 const lock=ramp(t,.507,.565);
 if(lock>.002)put('box',gate.move(0,12,27-10*lock).scale(29*lock,2.71,2.36),brass,.67);
 for(let i=0;i<25;i++){
  const v=(t*1.22+rnd(i+4))%1;
  scene.puff(gate.at(136*rnd(i+34)-68,32+10*sin(i*13),2+56*v),1.41,2.03,0xffa032,.94*sin(PI*v));
 }
}
export function petal(scene,p,team,angle,raise,scale){
 const a=p.yaw(angle).pitch(raise);
 scene.put('prism',a.move(3.38*scale).scale(4.54*scale,1.84*scale,.68*scale),team,.28,.32);
 scene.put('shaft',a.move(2.7*scale,0,.59*scale).scale(2.84*scale,.117*scale,.13*scale),gold,.56,.13);
}
function cloudBridge(scene,base,t,take,team){
 for(let i=0;i<14;i++){
  const f=ramp(t,.302+.012*i,.394+.013*i);
  if(f>.987)continue;
  const x=-65+i*8.78;
  const size=1-f;
  const pad=base.move(x,-10-1.41*sin(i*.46),3+f*(11+2*i)+sin(t*21+i)*.51);
  scene.put('axle',pad.pitch(half).scale(1.03,6*size,10*size),0x5fcbc3,.41,.24);
  scene.put('hoop',pad.move(0,0,1.15).pitch(half).scale(4,6*size,10*size),gold,.83);
  for(let n=0;n<5;n++){
   const r=6.45+f*9+4*rnd(n);
   scene.puff(pad.at(3*sin(7*n),-3-12*rnd(n+5),f*6),r*1.8,r,0xe7fff7,size*.83,1,n*.7);
  }
 }
 for(let i=0;i<4;i++){
  const f=ramp(t,.236+i*.035,.558+i*.033);
  const dir=take===1?1:-1;
  const fly=base.move(42+dir*(237*f-18*i),-45-22*i,18+11*i+42*f+14*sin(PI*f));
  crane(scene,fly.yaw(dir===1?-.34:PI+.38).pitch(.285-.32*f).scale(1.15-.094*i),team,t*31+i,true);
 }
 for(let i=0;i<18;i++){
  const u=(t*1.45+rnd(i+11))%1;
  const p=base.move(111*rnd(i)-54+u*57,-14-rnd(i+41)*52,68*(1-u));
  scene.put('prism',p.yaw(t*6+i).roll(t*26+i).scale(2.36,1.05,.466),i%3===0?gold:ivory,.36,.39);
 }
}
export function retreat(scene,base,t,take,team,finish,path){
 strays(scene,base,t,take,team,finish);
 if(finish==='oak')return;
 if(finish==='classic')fortress(scene,base,t,take,team);
 if(finish==='jade'){
  if(t<.742)cloudBridge(scene,base,t,take,team);
  const spot=base.move(path.x,0,adrift(t,finish));
  for(let i=0;i<12;i++)petal(scene,spot,team,t*1.72+i*PI/6,.218+sin(t*27+i)*.106,1.34);
  scene.put('axle',spot.pitch(half).scale(.34,6.68,6.68),0x6ed1ac,.37,.31);
 }
 if(finish==='cyber'&&t<.616)fleet(scene,base,t,take,team);
 if(finish==='plastic'&&t<.706)extraction(scene,base,t,take,team);
}
