import {ray,targets,R} from './physics.mjs?v=3d31';
const fade=x=>x<=0?0:x>=1?1:x*x*x*(10+x*(6*x-15));
// Ignore rails and illegal first contacts. A fine cut is measured at the
// actual ghost-ball contact, not between the centres of resting balls.
export function approach(s,angle){
 if(s.online||s.block||s.hand||s.winner!=null)return;
 const c=s.balls[s.cue||0];
 if(!c||c.out)return;
 const q=ray(s,angle,s.embedded?1.1:R),ball=q.hit;
 if(!ball||(!s.carom?!targets(s).includes(ball.n):s.balls.length===4&&ball.n<2))return;
 const distance=Math.hypot(q.x-c.x,q.z-c.z);
 if(distance<1e-4)return;
 const normal=Math.hypot(ball.x-q.x,ball.z-q.z);
 if(normal<1e-4)return;
 const cosine=((ball.x-q.x)*Math.sin(angle)-(ball.z-q.z)*Math.cos(angle))/normal;
 return {long:distance>=60,thin:cosine<.66&&cosine>.005,ball}
}

// One look per settled line. Releasing a shot, changing settings or
// touching the camera ends the shot preview without a timer to restore.
export function sightLine(){
 let owner,aim,at,look,seen=false,held=false;
 function pause(){
  if(held)seen=true;
  held=false;at=null
 }
 function read(s,a,t,on,auto,slow){
  if(owner!==s||aim!==a){
   owner=s;aim=a;at=null;look=null;seen=held=false
  }
  if(!on){pause();look=null;return}
  if(!look)look=approach(s,a)||{};
  if(!look.long||!auto||seen){pause();return look.thin?{target:look.ball}:undefined}
  at??=t;
  const t0=(t-at-2300)/(slow?1.25:1);
  if(t0>=4160){seen=true;held=false}
  const mix=t0>0&&t0<4160?fade(t0/1160)*(1-fade((t0-2880)/1280)):0;
  held=mix>.001;
  return look.thin||held?{target:look.thin?look.ball:null,behind:mix}:undefined
 }
 return {read,pause,get active(){return held}}
}
