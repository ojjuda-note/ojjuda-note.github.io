// Distances in table units. Elevation is measured up from the horizontal.
// Cloth friction and rebound coefficients are estimates for local play.
const g=9.81/.0255,mu=.19,e=.42;
export function launch(v,angle,side,top){
 const a=angle*Math.PI/180,scoop=top<-.90001&&angle<8;
 const slip=scoop?Math.min(1,(-top-.9)*10):0;
 const forward=v*Math.cos(a)*(1-.6*slip);
 return {scoop,h:0,up:v*(Math.sin(a)*e+.23*slip),forward,right:0,
  sx:forward-1.25*v*top,sz:-1.25*v*side*Math.sin(a)}
}
export function advance(f,dt,drag){
 if(f.h>0||f.up>0){
  f.h+=f.up*dt-.5*g*dt*dt;f.up-=g*dt;
  if(f.h>0)return;
  const speed=Math.sqrt(Math.max(0,f.up*f.up+2*g*f.h));
  const rest=Math.max(0,(-f.up-speed)/g);
  f.up=speed*e;
  if(f.up<2){f.up=0;f.h=0}
  else {f.h=rest*(f.up-.5*g*rest);f.up-=g*rest}
  return {speed,rest}
 }
 // Solid sphere I=2mR²/5. Slip speed decays at 7/2 times sliding friction.
 const slip=Math.hypot(f.sx,f.sz);
 if(slip>1e-7){
  const k=Math.min(mu*g*dt/slip,2/7);
  f.forward-=f.sx*k;f.right-=f.sz*k;
  f.sx*=1-3.5*k;f.sz*=1-3.5*k
 }else{
  const speed=Math.hypot(f.forward,f.right);
  const k=speed?Math.max(0,1-drag(speed)*dt/speed):0;
  f.forward*=k;f.right*=k
 }
}
