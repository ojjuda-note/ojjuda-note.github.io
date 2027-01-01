// Secondary motion is reconstructed from immutable positions. A seek, a
// late frame or a rewind uses the same short piece of tape with no timers.
const clamp=x=>Math.min(1,Math.max(0,x));
const tau=Math.PI*2;
function position(shot,t){
 const {frames,world,base}=shot;
 if(t<0||t>=frames.length)return;
 const k=Math.floor(t),a=frames[k],b=frames[k+1]||a,j=(base.cue||0)*3;
 if(world?!a[j+2]:a[j+2])return;
 const u=t-k,scale=world?.1:1;
 return {x:(a[j]+(b[j]-a[j])*u)*scale-(world?25:0),
  z:(a[j+1]+(b[j+1]-a[j+1])*u)*scale-(world?50:0),
  y:1.12+(a.height||0)+((b.height||0)-(a.height||0))*u}
}
function backward(shot,t){
 const a=position(shot,t-1),b=position(shot,t),c=position(shot,t+1);
 if(!a||!b||!c)return false;
 const x=b.x-a.x,z=b.z-a.z,v=c.x-b.x,w=c.z-b.z;
 const size=Math.hypot(x,z)*Math.hypot(v,w);
 return size>.00008&&x*v+z*w<-.53*size
}
export function impulsePlan(shot,marks){
 const {base,world,events=[],contact=[]}=shot,cue=base.cue||0;
 const [side=0,top=0,lift=0]=contact;
 const power=shot.power??0;
 const plan={power,lift,side,top,max:power===1,
  curve:lift>=12&&Math.abs(side)>.12,slip:lift>0&&lift<8&&top<-.90001};
 const hit=events.find(e=>world?e.t==='hit'&&(e.a===cue||e.b===cue):
   e.type==='hit'&&(e.from===base.balls[cue]?.n||e.n===base.balls[cue]?.n));
 if(hit){
  const t=world?hit.s/10:hit.t*60;
  plan.hit=t;
  if(top<-.25&&!plan.slip){
   // Only accent a measured reversal at a ball contact, never a rebound
   // off a rail or an unchanged trajectory on a failed draw shot.
   for(let i=Math.max(1,Math.floor(t)-1);i<=t+2;i++){
    if(backward(shot,i)){plan.turn=i;break}
   }
  }
 }
 const heavy=marks.find(m=>m.kind==='hit'&&m.energy>.76);
 if(heavy)plan.bump={at:heavy.t,energy:heavy.energy};
 return plan
}
export function readImpulse(state,shot,plan,t){
 if(!plan||t<0||t>=shot.frames.length)return;
 const {side,turn,power,curve,slip,max,bump}=plan;
 if(bump){
  const u=(t-bump.at)/5.7;
  if(u>=0&&u<1){
   const hit=.74*bump.energy*Math.sin(tau*u)*(1-u)**2;
   if(Math.abs(hit)>Math.abs(state.kick||0))state.kick=hit
  }
 }
 const ball=state.balls[shot.base.cue||0];
 if(!ball||ball.out||ball.drop)return;
 if(turn!=null&&t>=turn&&t<turn+12){
  const q=(t-turn)/12;
  state.turnback={x:ball.x,z:ball.z,q}
 }
 if(t<.2||slip||power<.6&&!curve)return;
 const tail=max?5.25:curve?6:3.35;
 const now=position(shot,t),prev=position(shot,Math.max(0,t-1));
 if(!now||!prev)return;
 const speed=Math.hypot(now.x-prev.x,now.z-prev.z)/Math.min(1,t);
 const intensity=curve?clamp((speed-.06)/.45)*Math.abs(side):clamp((speed-.95)/1.45);
 if(intensity<.035)return;
 const end=curve?Math.min(plan.hit??90,90):max?33:23;
 const fade=clamp((end-t)/6)*intensity;
 if(fade<.035)return;
 state.streak={shot,t,max,curve,tail,fade,sign:Math.sign(side)}
}
export function paintImpulse(streak,turn,stroke,low=false){
 if(turn){
  const {x,z,q}=turn,n=low?4:8,r=1.19+1.13*q;
  for(let i=0;i<n;i++){
   const a=tau*i/n+q*1.78;
   stroke(x+Math.cos(a)*r,z+Math.sin(a)*r,.18,a+Math.PI*.5,r*3.5/n,.16,0xffdda1,.75*(1-q))
  }
 }
 if(!streak)return;
 const {shot,t,max,curve,tail,fade,sign}=streak;
 const count=low?6:curve?18:12,step=tail/count;
 let a=position(shot,t),lastX=0,lastZ=0;
 if(!a)return;
 for(let i=1;i<=count;i++){
  const b=position(shot,t-i*step);
  if(!b)break;
  const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
  if(d<.0001)break;
  // Split the ribbon at a bounce. Never draw a line through a corner.
  if(dx*lastX+dz*lastZ<0)break;
  const u=i/count,alpha=(1-u)**1.22*fade,angle=Math.atan2(dz,dx);
  const x=(a.x+b.x)/2,z=(a.z+b.z)/2;
  const front=t-i*step;
  const twist=sign*(front*1.97+.56*t);
  const offset=curve?.76*Math.sin(twist):max?.25*Math.sin(front*19.1):0;
  const y=(a.y+b.y)*.5+(curve?.71*Math.cos(twist):0);
  const color=curve?0xdfadff:max?0x57eaff:0xffefca;
  stroke(x,z,y,angle,d+.035,(max?.79:.47)*(1-u*.72),color,alpha*(max?.24:.18));
  if(max||curve||!low){
   stroke(x-dz/d*offset,z+dx/d*offset,y,angle,d+.055,max?.128:curve?.16:.085,
    max?0xbdfaff:color,alpha*(max?.97:curve?.9:.44))
  }
  lastX=dx;lastZ=dz;a=b
 }
}
