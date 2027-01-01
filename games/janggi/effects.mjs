// Mathematics shared by launch, flight, aiming and the counter-shot.
// At u=0 the first derivative of the parabola has the same slope as the
// bore. Its two ends coincide with the moving muzzle and the impact point.
const {min,max,sin,cos,atan2,hypot,PI}=Math;
const k=i=>{const v=sin(i*183.7+17.53)*7217.13;return v-Math.floor(v)};
const smooth=t=>{t=min(1,max(0,t));return t*t*(3-2*t)};
export function flight(dist,take){
 const peak=[10,48,18][take],length=22.3,end=7.7,pivot=14;
 const angle=atan2(4*peak+end-pivot,dist);
 const x=length*cos(angle),z=pivot+length*sin(angle);
 const lead=min(.58,38/dist);
 const at=time=>{
  const t=min(1,max(0,(time-.312)/.258));
  return t*(1+(.58-lead)*1.36*(1-t));
 };
 const point=(u,side=0)=>{
  const arc=4*u*(1-u);
  return [x+(dist-x)*u,side*(5.4*smooth(u)+4*arc*arc),z+(end-z)*u+peak*arc+side*3.2*arc*arc];
 };
 return {x,z,angle,point,at};
}

// Airborne pieces preserve their original orientation until the instant of
// contact. Project the kick in the attacker's travel direction, in world
// coordinates, so the surviving ink still joins up at the start of a break.
export function shardPath(i,x,y,t,direction,restitution){
 const speed=52+54*k(i+23),gravity=141;
 const impact=speed/gravity;
 const hang=impact*restitution;
 const b=max(0,t-impact),u=min(hang,b);
 const h=t<=impact?t*(speed-gravity*t):u*(speed*restitution-gravity*u);
 const drag=min(t,impact)+.46*u+.09*min(.12,max(0,b-hang));
 const radial=28+k(i+171)*28,d=max(.01,hypot(x,y)),force=27+14*k(i+243);
 const dx=(x/d*radial+force*cos(direction))*drag;
 const dy=(y/d*radial+force*sin(direction))*drag;
 const turn=(min(impact,t)+.31*u)*(k(i+89)-.5)*18;
 const rest=smooth((t-impact+.08)/.17);
 return {dx,dy,h,turn,rest};
}

const palettes={
 oak:{smoke:0xd7a067,fragments:[0xc88144,0x884627,0xf4be7a],bounce:.22,dust:.62},
 jade:{smoke:0xc4e9da,fragments:[0xa6e9d5,0x398d79,0xe7fff3],bounce:.31,dust:.28},
 classic:{smoke:0xd4915b,fragments:[0xefb14d,0x933123,0xffdd8b],bounce:.18,dust:.49},
 plastic:{smoke:0xe1eef0,fragments:[0xe6e7dd,0xfaf7df,0xc1d5db],bounce:.53,dust:.18},
 cyber:{smoke:0x2687ee,fragments:[0x25ddff,0x6684ff,0xccecff],bounce:.14,dust:0}
};
export function contactMaterial(finish){
 return Object.hasOwn(palettes,finish)?palettes[finish]:palettes.oak;
}

// Small-scale debris complements the large counter fragments. No random
// calls during playback: skipping a frame must give the same trajectories.
export function impactDetail(scene,p,t,finish,hue,heavy){
 const mat=contactMaterial(finish);
 if(t<=0||t>=.91)return;
 const jade=finish==='jade',electric=finish==='cyber',plastic=finish==='plastic',leaf=finish==='classic';
 const strength=heavy?1:.69;
 const settle=smooth((t-.41)/.47);
 for(let i=0;i<(heavy?20:13);i++){
  const start=.054*k(i+13),u=t-start;
  if(u<=0)continue;
  const a=6.283185*k(i+37);
  const velocity=43+51*k(i+73);
  const spin=(k(17+i)-.5)*18;
  const life=1-smooth((u-.31-.15*k(i+35))/.39);
  if(life<.01)continue;
  const speed=strength*velocity;
  const arc=shardPath(i+55,cos(a),sin(a),u,0,mat.bounce);
  const d=6+min(u,.68)*speed;
  const h=electric?(4+u*(16+k(i+103)*41)):1.04+arc.h*strength+3.9*(1-smooth(u/.27));
  const origin=p.move(cos(a)*d+u*13,sin(a)*d,h-7.7);
  const scale=(.46+.62*k(i+130))*life*strength;
  const piece=origin.yaw(a+spin*u).pitch((spin*.71*u+.35)*(1-arc.rest)).roll(spin*u);
  const paint=plastic&&i%3===1?hue:mat.fragments[i%3];
  if(electric){
   const pixel=.8+1.7*k(i+30);
   scene.put('box',piece.scale(pixel*scale,.27*scale,.32*scale),paint,.62,.89);
   scene.puff(origin.p,4,3,paint,life*.42,3);
  }else if(jade){
   scene.put('prism',piece.scale(1.8*scale,.91*scale,1.14*scale),paint,.57,.13);
   const glow=max(0,sin(31*u+i*31.2))**8*life;
   if(glow>.07){
    scene.puff(origin.p,4.3,.54,0xeafffb,.88*glow);
    scene.puff(origin.p,.48,2.67,0xf2fff8,.82*glow);
   }
  }else if(plastic){
   scene.put('chiplet',piece.scale(1.38*scale,1.13*scale,.92*scale),paint,.29,.04);
  }else if(leaf){
   scene.put('box',piece.scale(1.75*scale,.96*scale,.077*scale),paint,.83,.11);
  }else{
   scene.put('prism',piece.scale(2.39*scale,.31*scale,.41*scale),paint,.07,.01);
  }
 }
 if(electric){
  for(let j=0;j<3;j++){
   const u=(t-j*.082)/.51;
   if(u<=0||u>=1)continue;
   const radius=6+44*Math.sqrt(u);
   scene.put('hoop',p.move(0,0,-6.91+2*j).pitch(PI*.5).scale(2.84,radius,radius),
    j===1?hue:0x43eaff,.44,.81,.9*(1-u));
  }
  return;
 }
 // Radial dust stays near the floor, away from faces and the team badge.
 for(let j=0;j<19;j++){
  const angle=2*PI*(j+k(j+71)*.59)/19;
  const u=min(1,t*(1.1+.35*k(j+46)));
  const radius=7+strength*(18+20*k(j+8))*(1-(1-u)**3);
  const size=(4+9*u)*(.63+k(j+66)*.51);
  const opacity=mat.dust*(1-settle)*sin(PI*Math.sqrt(u));
  if(opacity>.01)scene.puff(p.at(radius*cos(angle),radius*sin(angle),-6.4+u*5),size,size*.63,mat.smoke,opacity,1,angle*.5);
 }
}

export {cartPose} from './cinema-time.mjs?v=20270102-sfx3';

// Loose material leaves each wheel at its point of contact, then drifts
// outward. A fixed phase in travel distance prevents the trail boiling in place.
export function wheelTrail(scene,p,travel,weight,finish){
 const mat=contactMaterial(finish),neon=finish==='cyber';
 for(const side of [-1,1]){
  for(let j=0;j<12;j++){
   const d=(travel+3*j+.78*side+36)%36;
   if(d>travel)continue;
   const u=d/36,life=weight*(1-u)*smooth(d/2.3);
   const size=1.32+u*(5+2*k(j));
   const dir=side*(10.7+u*(3+3*k(j+8)));
   const source=p.at(-6.1-d,dir,.71+(neon?0:u*(1.19+k(j+21)*4.2)));
   if(neon)scene.puff(source,6.71,1.75,mat.smoke,life*.56,3);
   else scene.puff(source,1.45*size,.8*size,mat.smoke,life*mat.dust*.91,1,j+u*.7);
  }
 }
}
