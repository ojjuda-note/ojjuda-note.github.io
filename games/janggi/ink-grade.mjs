// A CPU-only procession for the ink board. The runners, streamers and
// player are drawn at different depths in front of the festival screen.
import {ramp,mix,sides} from './scene-math.mjs?v=20270102-jg28';
import {paper,glint} from './festival-sky.mjs?v=20270102-jg28';
import {ink,gold,blue,red,human,line,spot,brush,stamp,local} from './ink-actors.mjs?v=20270102-jg28';
const {sin,cos,PI}=Math;
const pulse=(t,a,b)=>sin(PI*ramp(t,a,b));

function banner(c,x,base,side,team,t,motion,word){
 local(c,x,base,.9,.143*side+.066*motion);
 line(c,0,0,0,-139,4.98,ink);line(c,0,0,0,-139,2.26,gold);
 spot(c,0,-144,4,7.68,gold);
 local(c,0,-134,1,0,side);
 const y=sin(t*27+side)*4;
 brush(c,'M0 1Q16 '+(-8+y)+' 37 3L29 21L39 43Q11 37 1 48Z',team,2.11,gold);
 c.restore();
 stamp(c,side*16,-113,21,word,team);
 c.restore();
}

function actor(c,t,team,x,base,z,dir,angle,bob,pose){
 spot(c,x,base,24*z,4*z,'#27193057');
 local(c,x,base-bob,z,angle,dir);
 human(c,t,team,pose);
 c.restore();
}

function parade(c,t,team){
 for(const s of sides){
  const step=ramp(t,.024,.354),cheer=pulse(t,.322,.496)+.79*pulse(t,.621,.78);
  const x=178+s*(128-29*step);
  banner(c,x+s*27,277,s,team,t,cheer,s>0?'하':'축');
  for(let k=0;k<3;k++){
   const speed=pulse(t,.005,.337),phase=s*1.41+k*1.53;
   const leap=cheer*(.86+.135*cos(44*t+phase));
   const y=240+24*k;
   actor(c,t,team,x+s*20*(k-1),y,.78+.18*k,-s,.13*sin(21*t+phase)*cheer,
    16*leap,{run:speed,d:step*47,lift:.76*leap,smile:step});
  }
 }
 const advance=ramp(t,.008,.293);
 const bow=pulse(t,.202,.353),jump=pulse(t,.334,.496);
 const second=pulse(t,.658,.853);
 actor(c,t,team,178,259+52*advance,1.32+.32*advance,1,.12*bow-.082*second,20*jump,
  {royal:true,loose:true,kneel:.64*bow,run:pulse(t,.009,.279),d:52*advance,
   smile:ramp(t,.283,.45),lift:jump+.27*second+.64*ramp(t,.464,.636)});
}

function offer(c,t,team){
 // Synchronize both hands on one contact point while a friend pulls the
 // kneeling officer up. The hands part before the walking cycle begins.
 const enter=ramp(t,.013,.248);
 const rise=ramp(t,.293,.491);
 const release=ramp(t,.49,.668),walk=ramp(t,.68,1);
 const grip=ramp(t,.178,.25)*(1-release);
 const stride=pulse(t,.669,1.132);
 const left=131+9*rise-6*release,right=341-126*enter+6*release;
 const floor=276+32*walk;
 const point=[173+5*rise,242-26*rise+7*release];
 const angle=.158*(1-rise)-.057*pulse(t,.438,.52);
 const bend=-.24*pulse(t,.123,.417);
 const scale=1.46+.274*walk;
 function reach(x,a,dir){
  if(!grip)return null;
  const dx=point[0]-x,dy=point[1]-floor;
  return [mix(21,dir*(dx*cos(a)+dy*sin(a))/scale,grip),
   mix(-32,(dy*cos(a)-dx*sin(a))/scale,grip)];
 }
 for(const s of sides)banner(c,178+s*129,floor-9,s,team,t,walk,s===1?'원':'응');
 actor(c,t,team,left,floor,scale,1,angle,0,
  {kneel:1-rise,shy:1-rise,d:64*walk,run:stride,smile:rise,grip:reach(left,angle,1)});
 actor(c,t,team,right,floor,scale,-1,bend,0,
  {kneel:.18*pulse(t,.15,.423),d:126*enter+64*walk,run:pulse(t,.006,.203)+stride,
   smile:.77,grip:reach(right,bend,-1)});
 const light=pulse(t,.24,.396);
 if(light>.01)glint(c,point[0],point[1]-5,light*8);
}

export function procession(canvas,up,side){
 const c=paper(canvas);
 c.lineCap='round';c.lineJoin='round';
 function draw(t){
  c.clearRect(0,0,356,394);
  c.save();c.globalAlpha=ramp(t,0,.122);
  (up?parade:offer)(c,t,side==='h'?red:blue);
  c.restore();
 }
 return {draw,ready:()=>draw(.465),dispose:()=>{canvas.width=0}};
}
