import {R,shotSpeed,clothDeceleration} from './physics.mjs?v=3d31';
import {launch,advance} from './stroke.mjs?v=1';

// First-flight practice solver. Local coordinates: along the aim, right, above felt.
// Inputs are fractional offsets in the cue-tip view. Extreme low offsets
// represent a tip slipping under the ball, not a reliable jump command.
// Uncalibrated restitution and slip estimates. Never substitute for online turns.
export function approach({power,angle,side,top},seconds=1){
 if(![power,angle,side,top,seconds].every(Number.isFinite)||power<0||power>1||
    angle<0||angle>85||Math.hypot(side,top)>1.000001||seconds<0||seconds>3)
  throw new RangeError('stroke outside practice envelope');
 const f=launch(power?shotSpeed(power):0,angle,side,top),dt=1/600,scoop=f.scoop;
 let x=0,z=0,t=0;
 const samples=[],landings=[];
 const record=()=>samples.push({t,x,z,h:f.h});
 record();
 for(let i=1;i<=Math.round(seconds/dt);i++){
  t=i*dt;
  const impact=advance(f,dt,clothDeceleration);
  if(impact)landings.push({t:t-impact.rest,speed:impact.speed});
  x+=f.forward*dt;z+=f.right*dt;
  if(i%5===0||i===Math.round(seconds/dt))record()
 }
 return {scoop,samples,landings}
}

// A projected overlap is not necessarily a collision during flight.
export function touchesBall({x,z,h},target){
 return (x-target.x)**2+(z-target.z)**2+h*h<=(2*R)**2
}
