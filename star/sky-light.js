import {clamp,dot,eq,rad,transform} from './astro.js';
import {Equator,Observer,RotationAxis} from './vendor/astronomy-2.1.19.js';

export function smooth(a,b,x){
 const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);
}
const unit=v=>{const length=Math.hypot(...v);return v.map(x=>x/length);};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

export function nightLighting(date,loc,basis){
 const observer=new Observer(loc.lat,loc.lon,0);
 function body(name){
  const e=Equator(name,date,observer,false,true);
  return {local:transform(basis,eq(e.ra*15,e.dec)),distance:e.dist};
 }
 const sun=body('Sun'),moon=body('Moon');
 const sunlight=unit(sun.local.map((x,i)=>x*sun.distance-moon.local[i]*moon.distance));
 const front=moon.local.map(x=>-x);
 const fraction=clamp((1+dot(front,sunlight))/2,0,1);
 const moonlight=smooth(0,.55,moon.local[2])*fraction**1.6;
 // IAU lunar prime meridian rotates east from the ascending node on the J2000 equator.
 const axis=RotationAxis('Moon',date),spin=axis.spin*rad;
 const north=transform(basis,eq(axis.ra*15,axis.dec));
 const node=transform(basis,eq(axis.ra*15+90,0)),across=cross(north,node);
 const meridian=node.map((x,i)=>x*Math.cos(spin)+across[i]*Math.sin(spin));
 const axes=[meridian,cross(north,meridian),north];
 const eastOnDisk=unit(cross(north,front)),northOnDisk=cross(front,eastOnDisk);
 Object.assign(moon,{northOnDisk,surface:[eastOnDisk,northOnDisk,front].map(v=>transform(axes,v)),
  sunOnDisk:transform([eastOnDisk,northOnDisk,front],sunlight),sunOnSurface:transform(axes,sunlight),
  angularRadius:Math.asin(1737.4/(moon.distance*149597870.7))});
 return {sun,moon,fraction,moonlight,dust:1-.72*moonlight,limit:6.8-1.65*moonlight};
}
export function pointVisibility(light,mag,up){
 const extinction=.18*(1/Math.max(.12,up)-1);
 return smooth(-.45,.75,light.limit-mag-extinction);
}
