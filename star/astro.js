// J2000 star vectors → mean equator of date → local east, north, up.
export const rad=Math.PI/180;
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const wrap=n=>(n%360+360)%360;
const winds=['북','북북동','북동','동북동','동','동남동','남동','남남동','남','남남서','남서','서남서','서','서북서','북서','북북서'];
export const bearing=az=>winds[Math.round(wrap(az)/22.5)%16]+' '+Math.round(wrap(az))%360+'°';
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const eq=(ra,de)=>[Math.cos(de*rad)*Math.cos(ra*rad),Math.cos(de*rad)*Math.sin(ra*rad),Math.sin(de*rad)];
export const altaz=(az,alt)=>[Math.cos(alt*rad)*Math.sin(az*rad),Math.cos(alt*rad)*Math.cos(az*rad),Math.sin(alt*rad)];
export const angles=v=>({az:wrap(Math.atan2(v[0],v[1])/rad),alt:Math.asin(clamp(v[2],-1,1))/rad});
export const transform=(basis,v)=>basis.map(row=>dot(row,v));
export function observer(date,lat,lon){
 const jd=date.getTime()/86400000+2440587.5,d=jd-2451545,t=d/36525;
 const s=wrap(280.46061837+360.98564736629*d+.000387933*t*t-t*t*t/38710000+lon)*rad;
 const p=lat*rad, sec=rad/3600;
 const zeta=(2306.2181*t+.30188*t*t+.017998*t*t*t)*sec,z=(2306.2181*t+1.09468*t*t+.018203*t*t*t)*sec,th=(2004.3109*t-.42665*t*t-.041833*t*t*t)*sec;
 function toLocal(x,y,h){
  const a=Math.cos(zeta)*x-Math.sin(zeta)*y,b=Math.sin(zeta)*x+Math.cos(zeta)*y;
  const c=Math.cos(th)*a-Math.sin(th)*h,cz=Math.sin(th)*a+Math.cos(th)*h;
  const cx=Math.cos(z)*c-Math.sin(z)*b,cy=Math.sin(z)*c+Math.cos(z)*b;
  const meridian=Math.cos(s)*cx+Math.sin(s)*cy;
  return [-Math.sin(s)*cx+Math.cos(s)*cy,-Math.sin(p)*meridian+Math.cos(p)*cz,Math.cos(p)*meridian+Math.sin(p)*cz];
 }
 const cols=[toLocal(1,0,0),toLocal(0,1,0),toLocal(0,0,1)];
 return [0,1,2].map(i=>cols.map(c=>c[i]));
}
export function camera(az,alt,roll=0){
 const a=az*rad,h=alt*rad,c=Math.cos(roll*rad),s=Math.sin(roll*rad);
 const r=[Math.cos(a),-Math.sin(a),0],u=[-Math.sin(a)*Math.sin(h),-Math.cos(a)*Math.sin(h),Math.cos(h)];
 return [r.map((v,i)=>c*v+s*u[i]),u.map((v,i)=>c*v-s*r[i]),altaz(az,alt)];
}
export function project(v,basis,cx,cy,scale){
 const depth=1+dot(v,basis[2]);
 if(depth<.18)return null;
 const k=scale/depth;
 return [cx+k*dot(v,basis[0]),cy-k*dot(v,basis[1])];
}
// The rear camera points along the device's negative z axis; screen rotation
// changes the on-screen right vector without changing the pointing direction.
export function devicePose(event,screenAngle,lastAz){
 const {alpha,beta,gamma,webkitCompassHeading:compass}=event;
 if(!Number.isFinite(beta)||!Number.isFinite(gamma))return null;
 const apple=Number.isFinite(compass)&&compass>=0&&compass<360;
 if(!apple&&(!(event.absolute||event.type==='deviceorientationabsolute')||!Number.isFinite(alpha)))return null;
 const a=(apple?0:alpha)*rad,b=beta*rad,g=gamma*rad;
 const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),cg=Math.cos(g),sg=Math.sin(g);
 const v=[-ca*sg-sa*sb*cg,-sa*sg+ca*sb*cg,-cb*cg];
 const pose=angles(v),horiz=Math.hypot(v[0],v[1]);
 if(apple)pose.az=compass;
 if(horiz<.035)pose.az=lastAz;
 const ex=[ca*cg-sa*sb*sg,sa*cg+ca*sb*sg,-cb*sg], ey=[-sa*cb,ca*cb,sb];
 const sc=screenAngle*rad, right=ex.map((v,i)=>v*Math.cos(sc)-ey[i]*Math.sin(sc));
 const ref=camera(angles(v).az,pose.alt);
 pose.roll=Math.atan2(dot(right,ref[1]),dot(right,ref[0]))/rad;
 return pose;
}
