// Tiny cut-paper actors shared by the optional ink board and rank ceremony.
import {stride,joint} from './motion-rig.mjs?v=20270101-film1';
import {ramp} from './scene-math.mjs?v=20270102-jg28';
const {PI,sin,abs}=Math,TAU=2*PI;
const ink='#201f23',brown='#66432d',paper='#fff5d8',gold='#f2bf5d',skin='#f2bc83';
const blue='#135695',red='#ac2b25';

function spot(c,x,y,w,h,color,r=0){
 c.beginPath();c.ellipse(x,y,abs(w),abs(h),r,0,TAU);c.fillStyle=color;c.fill();
}
function line(c,x,y,u,v,w,color=ink){
 c.beginPath();c.moveTo(x,y);c.lineTo(u,v);
 c.lineWidth=w;c.strokeStyle=color;c.stroke();
}
function brush(c,d,color,w=0,stroke=ink){
 const path=new Path2D(d);
 if(color){c.fillStyle=color;c.fill(path)}
 if(w){c.lineWidth=w;c.strokeStyle=stroke;c.stroke(path)}
}
function local(c,x,y,zoom=1,rot=0,dir=1){
 c.save();c.translate(x,y);c.rotate(rot);c.scale(zoom*dir,zoom);
}
function stamp(c,x,y,w,s,color){
 local(c,x,y,1,-.073);
 c.fillStyle=color;c.fillRect(-w*.5,-w*.5,w,w);
 c.strokeStyle=paper;c.lineWidth=.77;
 c.strokeRect(-w*.41,-w*.41,w*.82,w*.82);
 c.font='900 '+w*.628+'px "Batang","Noto Serif KR",serif';
 c.textAlign='center';c.textBaseline='middle';c.fillStyle=paper;c.fillText(s,0,1);
 c.restore();
}
function pennant(c,t,x,y,angle){
 local(c,x,y,1,angle);
 line(c,0,7,0,-64,2.21,brown);
 spot(c,0,-65,2.74,2.74,gold);
 c.beginPath();c.moveTo(0,-61);
 const d=x=>4*sin(.15*x+t*42)*x/45;
 for(let i=0;i<=45;i+=3)c.lineTo(i,-61+d(i));
 for(let i=45;i>=0;i-=3)c.lineTo(i,-29+d(i));
 c.closePath();c.fillStyle='#fffef6';c.fill();c.strokeStyle=ink;c.lineWidth=1.31;c.stroke();
 c.restore();
}
function human(c,t,color,o={}){
 const {royal=false,run=0,d=0,alarm=0,shy=0,flag=0,shout=0,blade=0,guard=0,loose=0,look=0}=o;
 const step=d/41*TAU,rock=sin(step)*run;
 const {kneel=0,grip=null,lift=0,smile=0}=o;
 const height=19.8-kneel*12.61;
 for(const s of [-1,1]){
  const foot=stride(d,41,s);
  const hip=[s*3,0,height],tip=[s*6.6+foot.x*run,0,2.28+foot.lift*7*run],knee=joint(hip,tip,12,11.83,1,3);
  line(c,hip[0],-hip[2],knee[0],-knee[2],8.91,brown);
  line(c,knee[0],-knee[2],tip[0],-tip[2],7.29);
  spot(c,tip[0]+2,-tip[2],6.24,2.67,ink);
 }
 const torso=-height-.2+3*sin(step*2)*run+shy*3;
 local(c,0,torso,1,.15*run-.108*alarm);
 brush(c,'M-12 -25 Q-33 -21 -42 -7 Q-30 -13 -39 -1 Q-23 -8 -6 -5Z',color,1.64);
 brush(c,'M-9 -29 Q-17 -21 -13 -9 L-18 2 Q0 9 16 2 L13 -11 Q19 -26 7 -29Z',color,1.89);
 line(c,-11,-7,12,-7,3.32);
 line(c,-13,1,14,1,1.12,gold);
 spot(c,2,-16,6.67,6.67,gold);spot(c,2,-16,4.61,4.61,color);
 for(const s of [-1,1]){
  const hand=s>0&&grip?grip[0]:s*(21+alarm*3)+rock*4;
  const h=s>0&&grip?grip[1]-torso:-12+rock*s*7-flag*(s>0?23:0)-shout*(s<0?22:8)-alarm*8-lift*22;
  line(c,s*12,-23,hand,h,8.91,ink);
  line(c,s*12,-23,hand,h,6.38,color);
  spot(c,hand,h,4.16,4.36,skin);
  if(s===1&&flag>.01){
   local(c,hand,h,ramp(flag,0,.54));
   pennant(c,t,0,0,.76-.68*flag+.148*sin(t*64));
   c.restore();
  }
  if(s<0&&royal&&!loose){
   local(c,hand,h,1,-.42+.18*shout);
   line(c,-5,0,5,0,4,gold);line(c,0,3,0,-32,3.15,ink);line(c,0,-3,0,-31,1.68,paper);c.restore();
  }
 }
 if(guard){
  spot(c,20,-16,16,19,ink);spot(c,20,-16,14,17,color);
  spot(c,20,-16,9,11,gold);spot(c,20,-16,6,8,brown);
 }
 if(blade){
  const end=-42+31*blade;
  line(c,-14,-7,54,end,3.41);
  line(c,-14,-7,54,end,1.46,gold);
  spot(c,51,end,8,2.61,ink,-.42+.37*blade);
 }
 local(c,1-3.66*look,-41+4*shy+1.27*look,1+Number(royal)*.22,.19*shy-.12*alarm-.06*rock-.28*look);
 spot(c,0,1,15.7,15.17,ink);
 spot(c,0,2,14.01,12.68,skin);
 spot(c,0,-7,17.09,10.46,ink);
 if(royal){
  for(const s of [-1,1])spot(c,18*s,-9,9.16,2.54,ink,-s*.31);
  line(c,-14,-6,14,-6,4,gold);
  stamp(c,-3.84*look,-8,8,'王',color);
 }else{
  spot(c,0,-9,15.8,8.91,color);line(c,-16,-4,16,-4,2.13,gold);
  spot(c,-5,-17,9.91,2.76,color,.34);
 }
 for(const s of [-1,1]){
  const eye=1-.54*shy+.69*alarm;
  const x=6*s-3.64*look;
  spot(c,x,1,3.81,4*eye,paper);
  spot(c,x+1.29-2.23*alarm-1.14*look,1,1.72,3.36*eye,ink);
  line(c,x-s*3,-2-alarm*1.97,x+s*3,-4+shy*3.1,1.61);
  if(royal)spot(c,s*3.39-4.22*look,6.11,5.24,1.53,ink,s*.41);
 }
 if(smile>.01){
  c.beginPath();c.moveTo(-4.71,8.51);c.quadraticCurveTo(0,9+4.1*smile,4.71,8.51);
  c.lineTo(3.24,8.93);c.strokeStyle=ink;c.lineWidth=1.61;c.stroke();
 }else spot(c,-4*look,9.16,3.47,1.06+3.46*shout+1.16*alarm+2.66*(o.talk||0),ink);
 if(royal)spot(c,-2.76*look,13.61,3.09,5.61,ink);
 if(alarm>.17)for(let j=0;j<3;j++){
  const u=(t*7.36+j*.32)%1;
  spot(c,(j%2?-1:1)*(14.28+u*4.66),-4+u*17,2.14*alarm,3.31*alarm,'#3d98c3');
 }
 c.restore();c.restore();
}

export {ink,brown,paper,gold,skin,blue,red,spot,line,brush,local,stamp,human};
