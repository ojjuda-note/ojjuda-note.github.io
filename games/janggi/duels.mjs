import {flight} from './effects.mjs?v=20270102-fx2';
// The first letter is the attacking piece, the second is its target.
// CC, AA and KA are explicitly fictional gallery-only matchups. This
// module receives poses, never applies a move and never awards a result.
import {colors,ramp,half,sides,gold,brass,steel,bronze,iron,ivory,
 rod,wheel,standard,cannon,shield} from './miniatures.mjs?v=20270102-fx2';
const {sin,cos,PI,max,min}=Math;

export const duels=Object.freeze({
 CC:'두 포탄의 정면승부',CR:'차축을 꿰뚫은 포탄',CH:'포화 속의 도약',
 CE:'포탄을 걷어 올린 코',CA:'갈라지는 방패',CP:'포탄보다 빠르게',
 RC:'포대를 들이받다',RR:'두 전차의 결투',RH:'마지막 추월',
 RE:'상아와 수레바퀴',RA:'성문을 부순 전차',RP:'창벽을 돌파하다',
 HC:'포신을 뛰어넘다',HR:'끊어진 고삐',HH:'엇갈린 두 검',
 HE:'등 위로 날아오른 기수',HA:'방패를 넘는 일격',HP:'말발굽 앞의 창',
 EC:'발밑에 깔린 포대',ER:'전차를 들어 던지다',EH:'놀라서 일어선 군마',
 EE:'상아가 맞물리는 순간',EA:'방패를 낚아채다',EP:'흔들리는 대지',
 AC:'포구를 봉쇄하다',AR:'바퀴에 꽂힌 방패',AH:'말머리를 돌리다',
 AE:'상아를 흘려내다',AA:'쌍방패 대결',AP:'창끝을 되받다',
 PC:'도화선을 끊다',PR:'바퀴 틈으로',PH:'창대에 막힌 기병',
 PE:'상아 사이를 찌르다',PA:'방패의 빈틈',PP:'마지막 창싸움',
 KC:'왕명이 멎게 한 포성',KR:'왕의 검문',KH:'왕 앞에 멈춘 말',
 KE:'무릎 꿇은 거상',KA:'임금과 호위무사',KP:'내려놓은 창'
});
const names={C:'포',R:'차',H:'마',E:'상',A:'사',K:'궁',P:'졸',p:'병'};
export function matchup(attacker,victim){
 const a=attacker.toUpperCase(),b=victim.toUpperCase();
 return (names[attacker]||names[a])+' × '+(names[victim]||names[b])+'  ·  '+duels[a+b];
}

// Change the defender's actual body mechanics, even when the same random
// reaction (flee, brace, dive or stand) is drawn for two different opponents.
export function parry(p,key,t){
 const wind=sin(PI*ramp(t,.347,.598));
 const impact=ramp(t,.564,.70);
 const heave=sin(PI*ramp(t,.535,.735));
 switch(key){
  case 'CR':return p.pitch(.39*wind-.98*impact).roll(2.61*impact);
  case 'CH':return p.move(-1,0,12*wind).pitch(.78*wind);
  case 'CE':return p.pitch(.52*wind).roll(-.36*impact);
  case 'CA':return p.move(-3*impact,0,0).pitch(.35*wind);
  case 'CP':return p.pitch(-.16*wind);
  case 'RR':return p.yaw(.29*wind).pitch(.82*heave).roll(-2*impact);
  case 'RH':return p.move(0,-8*wind,0).yaw(.58*wind);
  case 'RE':return p.pitch(.44*wind).yaw(-1.2*impact);
  case 'RA':return p.move(0,0,14*heave).pitch(2.61*impact);
  case 'RP':return p.move(0,8*heave,14*heave).roll(-PI*impact);
  case 'HR':return p.yaw(1.17*wind).roll(1.12*impact);
  case 'HH':return p.move(0,6*wind,5*wind).yaw(.24*wind).pitch(.3*wind);
  case 'HE':return p.yaw(-.65*wind).pitch(-.21*wind);
  case 'HA':return p.pitch(.68*wind).move(-4*impact);
  case 'HP':return p.pitch(.72*wind-.19*impact);
  case 'ER':return p.move(0,0,26*heave).pitch(3.6*impact);
  case 'EH':return p.pitch(.99*wind).move(0,0,6*wind);
  case 'EE':return p.move(4*wind,0,0).yaw(.27*wind).pitch(.39*heave);
  case 'EA':return p.yaw(1.97*impact);
  case 'EP':return p.move(0,0,11*max(0,sin(PI*ramp(t,.458,.63))));
  case 'AR':return p.roll(.64*heave).yaw(-1.76*impact);
  case 'AH':return p.yaw(-1.27*wind).pitch(.45*wind);
  case 'AE':return p.move(0,-8*wind,0).roll(.56*wind);
  case 'AA':return p.pitch(.23*wind).roll(.39*wind);
  case 'AP':return p.pitch(.83*heave);
  case 'PR':return p.pitch(-.74*heave).yaw(.56*impact);
  case 'PH':return p.pitch(.69*wind).move(1.1*wind);
  case 'PE':return p.yaw(.37*wind).pitch(.53*heave);
  case 'PA':return p.yaw(.87*wind).pitch(-.28*wind);
  case 'PP':return p.pitch(-.38*wind).move(-1,0,3.4*wind);
  case 'KR':return p.pitch(.24*wind).roll(.16*wind);
  case 'KH':return p.pitch(-.47*wind).move(0,0,-3.4*wind);
  case 'KE':return p.move(0,0,-5.1*wind).scale(1,1,1-.4*wind);
  case 'KA':return p.pitch(-.42*wind);
  case 'KP':return p.pitch(-.69*wind).move(0,0,-2*wind);
  default:return p;
 }
}

function lance(scene,base,team,len=12){
 scene.put('shaft',base.scale(len,.48,.48),team,.22,.24);
 scene.put('spike',base.move(len+2.41).scale(2.87,.93,1.28),steel,.78);
 scene.put('axle',base.move(len-.9).scale(.46,.78,.79),brass,.7);
}
function clash(scene,base,t){
 if(t<=0||t>=1)return;
 for(let j=0;j<15;j++){
  const a=j*PI*2/15;
  const q=base.at(t*cos(a)*13,sin(j)*t*6,t*sin(a)*13);
  scene.puff(q,4.72*(1-t),1.5,j%2?ivory:gold,1-t,0,a);
 }
 scene.puff(base.p,13,13,ivory,1-t,3);
}
function artillery(scene,anchor,ctx){
 const {t,key,team,enemy,after,build}=ctx;
 const delay=ramp(t,.335,.451);
 const meet=key==='CC'?flight(ctx.dist,ctx.take):null;
 const impact=meet&&meet.point(meet.at(.451));
 const dx=impact?ctx.dist-impact[0]:0,dz=impact?impact[2]-anchor.p[2]:0;
 const elevation=meet?Math.atan2(dz-14*.61+5,dx):.21;
 const turn=ramp(t,.475,.63);
 const smashed=ramp(after,.03,.52);
 const fly=sin(PI*smashed);
 const intact=1-ramp(t,.568,.73);
 const gun=anchor.yaw(PI);
 const size=.61*build*intact;
 if(size>.006){
  const knocked=gun.move(-smashed*15,0,(key==='RC'?17:7)*fly)
   .pitch((key==='RC'?2.9:1.27)*smashed).roll(key==='EC'?.87*turn:0);
  const fire=meet?.29+(t-.315)*1.1:.12+.245*delay;
  cannon(scene,knocked.scale(size,size,size*(key==='EC'?1-.88*turn:1)),meet?max(.085,fire):fire,enemy,0,elevation);
 }
 if(key==='CC'||key==='HC'){
  // A return shot either collides in mid-air or sails under a jumping horse.
  const u=meet?min(1,max(0,(t-.335)/.116)):delay;
  const launch=meet?22.3*.61*cos(elevation):13,height=meet?.61*(14+22.3*sin(elevation)):11;
  const counter=meet?gun.move(launch+(dx-launch)*u,0,height+(dz-height)*u+5*u*(1-u)):
   gun.move(13+delay*48,0,11+4*sin(delay*PI));
  if(t>=.335&&t<.451){
   scene.put('ball',counter.scale(3.21),iron,.94);
   scene.puff(counter.at(-3),7,5,0xff872a,.91);
   scene.puff(gun.at(launch,0,height),19,14,0xffd270,max(0,1-delay*2.1),3);
  }
  if(meet)clash(scene,counter,(t-.451)/.091);
 }else if(key==='AC'&&turn>0){
  shield(scene,gun.move(21-turn*8,0,11).yaw(PI).pitch(-.26).scale(.92*build),team,turn);
 }else if(key==='PC'){
  const fuse=gun.move(-9,0,11);
  if(t<.508){
   rod(scene,fuse,[0,0,0],[-5,0,6],.46,bronze);
   scene.puff(fuse.at(-5,0,6),4.1,4.1,0xff8b29,.9);
  }else clash(scene,fuse.move(-5,0,6),(t-.508)/.088);
 }else if(key==='KC'){
  for(const s of sides)standard(scene,gun.move(1,s*8,1).pitch(turn*.76).scale(.88*build),team);
 }
 if(t>.57&&t<.781){
  const part=anchor.move(smashed*16,13*smashed,23*fly+4).pitch(1.6*PI*smashed);
  if(key!=='EC')scene.put('barrel',part.scale(9*intact,3.4*intact,3.4*intact),iron,.81);
  wheel(scene,anchor.move(-27*smashed,-7,4+11*fly).scale(max(.02,intact)),4.72,smashed*7);
 }
}

function carriage(scene,at,{t,key,team,enemy,build,after}){
 const release=ramp(t,.42,.57),air=ramp(after,0,.61);
 const lift=sin(air*PI);
 const wheelSize=1-ramp(after,.36,.67);
 if(key==='HR'){
  for(const s of sides){
   const p=at.move(-7,0,6);
   const dy=release*s*6;
   rod(scene,p,[6,2*s,0],[-8,3*s+dy,-release*6],.34,enemy);
   if(release<.6)rod(scene,p,[-8,3*s,0],[-19,3*s,2],.26,bronze);
  }
  clash(scene,at.move(-13,0,6),(t-.452)/.1);
 }else if(key==='RR'){
  for(const s of sides){
   const spar=at.move(-9,s*4,7).yaw(s*(.55+air*.67)).pitch(.22+air*.79);
   lance(scene,spar.scale(build),s>0?team:enemy,10);
  }
  clash(scene,at.move(-10,1,8),(t-.513)/.088);
 }else if(key==='PR'){
  lance(scene,at.move(-6,8*release,4).yaw(release*.65).roll(.27).scale(build),team,11);
 }else if(key==='AR'){
  shield(scene,at.move(-11*(1-release),5,6).pitch(PI*release).scale(build*.62),team,release);
 }else if(key==='ER'){
  const sling=at.move(-7,0,3+19*lift);
  for(let j=0;j<8;j++)scene.put('ball',sling.move(-j*1.6,0,-j*.65).scale(1.62*build),0x758498);
 }else if(key==='KR'){
  for(const s of sides){
   standard(scene,at.move(-9,12*s).yaw(PI*.5*s).scale(build*.83),team);
   rod(scene,at,[-10,12*s,3],[-9,1*s,7],.63,brass,.76);
  }
 }
 // The wheels leave independently. A direct cannon hit also sheds the axle
 // and armoured side boards, while the other pieces deflect or lift the cart.
 if(t<.561||wheelSize<.004)return;
 for(const s of sides){
  const p=at.move((s>0?1:-1)*(key==='CR'?31:21)*air,s*(6+air*16),5+lift*(s>0?26:17));
  wheel(scene,p.yaw(s*air*3).pitch(air*2).scale(wheelSize),5.3,air*11);
  if(key==='CR'){
   scene.put('box',p.move(0,-5*s,8).roll(s*air*7).pitch(air*3).scale(6.2*wheelSize,.65,2.34),enemy,.22,.33);
   scene.put('axle',p.move(-4,0,3).yaw(air*6).scale(6*wheelSize,.62,.62),brass,.58);
  }
 }
}

function guards(scene,p,ctx){
 const {key,t,build,after,team,enemy}=ctx;
 const thrust=ramp(t,.329,.538);
 const broken=ramp(after,0,.5);
 if(key==='CA'&&after>0){
  for(let j=0;j<9;j++){
   const shard=p.move(0,0,8).roll(j*2*PI/9).move(17*broken,3+broken*18,0).yaw(j*broken);
   scene.put('box',shard.scale(build*.83,build*2.8,build*1.83),j%3?enemy:gold,.55);
  }
 }else if(key==='RA'){
  for(const s of sides)scene.put('box',p.move(0,6*s,6).yaw(s*broken*1.47)
   .scale(build*.62,build*6,build*8.7),0x843a21,.18);
 }else if(key==='HA'||key==='EA'){
  const snag=key==='EA'?sin(PI*ramp(t,.39,.697)):0;
  shield(scene,p.move(-6-9*snag,0,11+17*snag).pitch(thrust*1.34).scale(.87*build),enemy,.39);
 }else if(key==='AA'){
  shield(scene,p.move(-20+8*thrust,-3,8).roll(3*thrust).scale(build*.73),team,.41);
  clash(scene,p.move(-9,-1,9),(t-.487)/.082);
 }else if(key==='PA'){
  lance(scene,p.move(-22+thrust*11,-6,3).pitch(.31).scale(build),team,10);
 }else if(key==='KA'){
  standard(scene,p.move(6,7).yaw(PI).pitch(1.17*thrust).scale(build*.91),enemy);
 }
}

export function confrontation(scene,path,dist,victim,motion,t,after){
 const {target,type}=motion.film;
 if(!target||t<.19||t>.86)return;
 const enemy=motion.cap.p===target?colors.c:colors.h;
 const team=enemy===colors.c?colors.h:colors.c;
 const build=ramp(t,.19,.301)*(1-ramp(t,.65,.81));
 if(build<.012)return;
 const key=type+target;
 const ctx={t,key,team,enemy,after,build,dist,take:motion.film.take};
 const drop=(.49*victim[3]+1.2)*(1-ramp(after,0,.32));
 const at=path.move(dist,0,drop);
 if(target==='C'){artillery(scene,at,ctx);return}
 if(target==='R'){carriage(scene,at,ctx);return}
 if(target==='A'){guards(scene,at,ctx);return}
 const wave=sin(PI*ramp(t,.32,.592));
 const progress=ramp(t,.345,.551);
 const snap=ramp(after,0,.56);
 const swept=sin(snap*PI);
 const glow=at.move(-8,0,9);
 switch(key){
  case 'CH':
   for(const s of sides)scene.puff(at.at(-4+8*progress,4*s,6+wave*11),7,2,brass,.9*wave);
   break;
  case 'RH':
   rod(scene,at,[-26,7,4],[-5+18*progress,5+9*wave,7],.48,team);
   clash(scene,glow,(t-.55)/.095);break;
  case 'HH':
   for(const s of sides)scene.put('spike',glow.move(2*s,0,3).pitch(half+s*(wave-.29))
    .scale(10*build,1,1.28),steel,.96);
   clash(scene,glow,(t-.422)/.13);break;
  case 'EH':
   for(const s of sides)scene.puff(at.at(4,s*5,1),15*progress+1,4,0xd1935e,wave,1,s);
   break;
  case 'AH':
   shield(scene,at.move(-17+progress*10,8,8).yaw(-.5).scale(build*.9),team,.5);break;
  case 'PH':
   lance(scene,at.move(-7,1,5).yaw(half).pitch(.28*progress).scale(build),team,12);break;
  case 'KH':
   standard(scene,at.move(-6,-7).pitch(.65*progress).scale(build*.71),team);break;
  case 'CE':
   if(t>.484)scene.put('ball',at.move(-4+snap*28,6,9+19*swept).scale(2.66*build),iron,.73);
   break;
  case 'RE':
   wheel(scene,at.move(-11+11*progress,4,4+10*wave).pitch(.63*progress).scale(build*.68),6.2,progress*5);break;
  case 'HE':
   scene.puff(at.at(-8+14*progress,0,11+12*wave),15,1.6,0xc3ecff,wave,.0,-wave);break;
  case 'EE':
   for(const s of sides)scene.put('spike',glow.move(0,4*s).pitch(s*(.17+.52*wave)).scale(build*10,1.53,1.67),ivory,.16);
   clash(scene,glow,(t-.48)/.118);break;
  case 'AE':
   shield(scene,glow.yaw(1.26*wave).scale(build*.9),team,.38);break;
  case 'PE':
   lance(scene,glow.move(-15+12*progress,0,0).pitch(.51).scale(build),team,9.1);break;
  case 'KE':
   scene.put('hoop',at.move(0,0,7*(1-progress)).pitch(half).scale(8,16,16),gold,.53,.54,build);break;
  case 'CP':
   for(let j=0;j<7;j++)scene.puff(at.at(16*progress-3*j,5,3+j*.43),3,1.04,ivory,wave*(1-j/7));break;
  case 'RP':
   for(const s of sides)lance(scene,at.move(2,7*s,6).pitch(.58+snap*s).yaw(PI+.76*s*snap).scale(build*.88),enemy,10);
   break;
  case 'HP':
   lance(scene,at.move(0,0,7).pitch(half+wave*.77).scale(build*.79),enemy,10);break;
  case 'EP':
   scene.put('hoop',at.move(0,0,.32).pitch(half).scale(7,6+14*progress,6+14*progress),brass,.33,.44,wave);break;
  case 'AP':
   lance(scene,at.move(-6,1,7+14*swept).pitch(PI*2*snap).scale(.74*build),enemy,10);break;
  case 'PP':
   for(const s of sides)lance(scene,glow.move(0,s*2,1).yaw(s<0?PI:0).pitch(wave-.26).scale(build*.74),s>0?team:enemy);
   clash(scene,glow,(t-.419)/.107);break;
  case 'KP':
   lance(scene,at.move(2,-7,9*(1-progress)+1).yaw(half).pitch(.92*(1-progress)).scale(.84*build),enemy,9.46);break;
 }
}
