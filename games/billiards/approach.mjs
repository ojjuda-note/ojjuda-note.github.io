import {R,shotSpeed,clothDeceleration} from './physics.mjs?v=3d27';

// First-flight practice solver. Local coordinates: along the aim, right, above felt.
// Inputs are fractional offsets in the cue-tip view. Extreme low offsets
// represent a tip slipping under the ball, not a reliable jump command.
// Uncalibrated restitution and slip estimates. Never substitute for online turns.
export function approach({power,angle,side,top},seconds=1){
 if(![power,angle,side,top,seconds].every(Number.isFinite)||power<0||power>1||
    angle<0||angle>85||Math.hypot(side,top)>1.000001||seconds<0||seconds>3)
  throw new RangeError('stroke outside practice envelope');
 const g=9.81/.0255,dt=1/600,mu=.19,e=.42;
 const scoop=top<-.9&&angle<8;
 const a=angle*Math.PI/180,v=power===0?0:shotSpeed(power);
 let forward=v*Math.cos(a),right=0,up=v*Math.sin(a)*e;
 if(scoop){
  const slip=(-top-.9)*10;
  forward*=1-.6*slip;
  up+=v*.23*slip
 }
 // Solid sphere I=2mR²/5. Tangential contact slip decays at 7/2 μg.
 // Project the side-offset torque onto a horizontal axis for an elevated cue.
 let sx=forward-2.5*v*.5*top,sz=-2.5*v*.5*side*Math.sin(a);
 let x=0,z=0,h=0,t=0;
 const samples=[],landings=[];
 const record=()=>samples.push({t,x,z,h});
 record();
 for(let i=1;i<=Math.round(seconds/dt);i++){
  t=i*dt;
  if(h>0||up>0){
   h+=up*dt-.5*g*dt*dt;up-=g*dt;
   if(h<=0){
    const speed=Math.sqrt(Math.max(0,up*up+2*g*h));
    const rest=(-up-speed)/g;
    landings.push({t:t-rest,speed});
    up=speed*e;
    if(up<2){up=0;h=0}
    else {h=rest*(up-.5*g*rest);up-=g*rest}
   }
  }else{
   const slip=Math.hypot(sx,sz);
   if(slip>1e-7){
    const k=Math.min(mu*g*dt/slip,2/7);
    forward-=sx*k;right-=sz*k;
    sx*=1-3.5*k;sz*=1-3.5*k
   }else{
    const speed=Math.hypot(forward,right);
    if(!speed)break;
    const k=Math.max(0,1-clothDeceleration(speed)*dt/speed);
    forward*=k;right*=k
   }
  }
  x+=forward*dt;z+=right*dt;
  if(i%5===0||i===Math.round(seconds/dt))record()
 }
 return {scoop,samples,landings}
}

// A projected overlap is not necessarily a collision during flight.
export function touchesBall({x,z,h},target){
 return (x-target.x)**2+(z-target.z)**2+h*h<=(2*R)**2
}
