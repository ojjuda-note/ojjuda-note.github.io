// Project the eight table corners into camera space only once per angle.
export const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
export const elevation=a=>clamp(a,Math.PI/10,Math.PI/2-.001);
export const nearest=(from,to)=>from+Math.atan2(Math.sin(to-from),Math.cos(to-from));
export function framing(yaw,pitch,aspect,width,height,fov=32){
 const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
 const focal=1/Math.tan(fov*Math.PI/360);
 let distance=66;
 const corners=[];
 for(const x of [-30.4,30.4])for(const y of [-6.3,2])for(const z of [-55.5,55.5]){
  const along=x*sy+z*cy,depth=along*cp+y*sp;
  distance=Math.max(distance,depth+Math.abs(x*cy-z*sy)*focal/(aspect*width));
  corners.push([depth,(y*cp-along*sp)*focal]);
 }
 let mid=0,lo=distance,hi=Math.max(1200,lo);
 for(let i=0;i<15;i++){
  const d=(lo+hi)*.5;let top=-Infinity,bottom=Infinity;
  for(const [depth,v] of corners){
   const screen=v/(d-depth);top=Math.max(top,screen);bottom=Math.min(bottom,screen);
  }
  if(top-bottom>2*height)lo=d;else{hi=d;mid=(top+bottom)*.5}
 }
 return {x:sy*cp*hi,y:sp*hi,z:cy*cp*hi,mid};
}
// At an off-centre lie, align the eye with the cue itself, not the parallel
// line through the middle of the cloth. Distance changes as the table turns.
export function behindCue(angle,ball,pitch,aspect,fw,fh){
 const across=ball.x*Math.cos(angle)+ball.z*Math.sin(angle);
 let yaw=-angle;
 for(let i=0;i<10;i++){
  const p=framing(yaw,pitch,aspect,fw,fh);
  const next=-angle+Math.asin(clamp(across/Math.hypot(p.x,p.z),-.95,.95));
  if(Math.abs(next-yaw)<1e-6)return next;
  yaw=next;
 }
 return yaw
}


// Eye position is about 13 cm above the cloth and 38 cm behind the cue ball
// at the scale of a 57 mm pool ball. Look down the shaft, not at the table centre.
export function cueEye(ball,a){
 const dx=Math.sin(a),dz=-Math.cos(a);
 return {x:ball.x-dx*14.8,y:5.15,z:ball.z-dz*14.8,
         tx:ball.x+dx*32,ty:1.12,tz:ball.z+dz*32};
}
