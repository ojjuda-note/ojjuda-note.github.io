// The stance phase advances by distance, not time. While the foot bears
// weight, its local x cancels travel exactly. During recovery it describes
// an arc with a leading knee, trailing toe and a soft heel strike.
const {abs,cos,hypot,max,min,PI,sin,sqrt}=Math;
const limit=x=>min(1,max(0,x));
const smooth=t=>t*t*(3-2*t);
const ramp=(t,a,b)=>smooth(limit((t-a)/(b-a)));
export const mix=(a,b,t)=>a+(b-a)*t;

export function stride(distance,period,side,duty=.38){
 const u=((distance/period+(side<0?.5:0))%1+1)%1;
 const recovery=limit((u-duty)/(1-duty));
 const swing=sin(recovery*PI);
 return {
  x:period*(duty*.5-u+smooth(recovery)),
  lift:swing*(1.08+.49*cos(PI*recovery)),
  pitch:(.29-1.03*sin(PI*recovery+.74))*swing,
  load:u<duty?sin(PI*u/duty):0,
  swing:sin(PI*2*(u+.062))
 };
}

// Solve the intersection of the two limb lengths in the sagittal plane.
// Preserve the foot target for brief hyperextension and constrained kneels.
export function joint(hip,toe,thigh,shin,sign=1,floor=.9){
 const x=toe[0]-hip[0],z=toe[2]-hip[2],d=max(.001,hypot(x,z));
 const a=min(d,max(0,(thigh*thigh-shin*shin+d*d)/(2*d)));
 const h=sign*sqrt(max(0,thigh*thigh-a*a));
 return [hip[0]+(x*a-z*h)/d,(hip[1]+toe[1])*.5,max(floor,hip[2]+(z*a+x*h)/d)];
}

// Contact and camera share this path. Keep the crouch and the recoil
// separate from forward travel, which is measured in board units.
export function chargePath(t){
 const wind=ramp(t,.207,.253)*(1-ramp(t,.253,.292));
 const drive=ramp(t,.25,.455),distance=53.2*drive;
 const running=ramp(t,.249,.30)*(1-ramp(t,.393,.457));
 const brake=ramp(t,.403,.443)*(1-ramp(t,.443,.509));
 const rock=sin(PI*ramp(t,.443,.53));
 const surprise=ramp(t,.421,.536);
 const shy=ramp(t,.665,.778);
 const expression=ramp(t,.566,.716);
 const glance=sin(PI*ramp(t,.511,.61))-.64*sin(PI*ramp(t,.593,.70));
 const turn=ramp(t,.411,.528);
 const pivot=ramp(t,.441,.594);
 const heading=.99-.966*ramp(t,.146,.264)+1.94*pivot-.376*expression;
 const x=distance-1.23*wind+1.12*brake-.66*rock;
 return {x,distance,heading,running,wind,brake,rock,turn,pivot,glance,expression,shy,surprise};
}

export function straggler(t){
 const follow=7.5*ramp(t,.238,.309);
 const run=11*ramp(t,.306,.399);
 const fall=ramp(t,.363,.424);
 const scramble=ramp(t,.47,.557);
 const push=sin(PI*ramp(t,.457,.551));
 const down=fall*(1-scramble);
 const skid=11.6*ramp(t,.383,.456);
 const exit=91*ramp(t,.542,.722);
 const panic=ramp(t,.277,.37);
 const turn=ramp(t,.275,.334);
 const heading=.57+2.76*turn-.45*ramp(t,.451,.572);
 const x=-17+follow-run-skid+1.65*push-exit;
 const flight=sin(PI*ramp(t,.367,.414));
 const bounce=sin(PI*ramp(t,.421,.454));
 return {x,heading,follow,run,down,push,skid,exit,panic,turn,flight,bounce};
}
