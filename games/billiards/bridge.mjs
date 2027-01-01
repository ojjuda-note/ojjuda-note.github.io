import {R} from './physics.mjs?v=3d31';
// The rendered cue and the collision volume share the tip, ferrule, maple,
// brass joint and grip. Distances and ball radii are in table coordinates.
export const shaftParts=[
 [0,.34,.24,.24],[.34,1.2,.24,.25],[1.2,29,.25,.5],
 [29,30,.5,.52],[30,55,.52,.64]
];
export function tipPoint(origin,angle,[side=0,top=0,lift=0]=[]){
 const sn=Math.sin(angle),cs=Math.cos(angle),e=lift?lift*Math.PI/180:Math.atan(.079);
 const dy=Math.sin(e),flat=Math.cos(e),dx=-sn*flat,dz=cs*flat;
 const offset=side*.7,rise=top*.7,depth=Math.sqrt(Math.max(0,R*R-offset*offset-rise*rise));
 const back=flat*depth-dy*rise;
 return {x:origin.x+cs*offset-sn*back,h:R+dy*depth+flat*rise,z:origin.z+sn*offset+cs*back,dx,dy,dz}
}
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
const margin=.012;
// In the (axis, radius) plane the closest point on a frustum is on the
// sloping wall or one of the end discs. Sweeping the cue backwards leaves
// the fattest cross section at each station and extends the end of the grip.
function clearance(axis,radial,a,b,r,end){
 const k=(end-r)/(b-a);
 const u=clamp(axis,a,b);
 if(radial<=r+(u-a)*k)return Math.abs(u-axis)-R;
 const point=clamp(a+(axis-a+(radial-r)*k)/(1+k*k),a,b);
 return Math.hypot(axis-point,Math.max(0,radial-r-k*(point-a)))-R
}
export function cueObstacle(state,angle,contact=[],power=1){
 const cue=state.cue||0,c=state.balls[cue];
 if(!c||c.out)return null;
 const tip=tipPoint(c,angle,contact);
 // Same maximum withdrawal as the preparation and two practice strokes.
 const back=Math.max(1.4,.77+9.5*clamp(power,0,1));
 let first=null,withdraw=0;
 for(let i=0;i<state.balls.length;i++){
  const b=state.balls[i];
  if(i===cue||b.out||b.potted||b.dead)continue;
  const x=b.x-tip.x,y=R+(b.height||0)-tip.h,z=b.z-tip.z;
  const axis=x*tip.dx+y*tip.dy+z*tip.dz;
  if(axis < -R-margin||axis>55+back+R+margin)continue;
  const square=Math.max(0,x*x+y*y+z*z-axis*axis);
  if(square>(R+.64+margin)**2)continue;
  const radial=Math.sqrt(square);
  let gap=Infinity;
  for(const [a,b,r,end] of shaftParts){
   if(axis<a-R-margin||axis>b+R+margin)continue;
   gap=Math.min(gap,clearance(axis,radial,a,b,r,end))
  }
  if(axis>=55-R-margin)gap=Math.min(gap,clearance(axis,radial,55,55+back,.64,.64));
  if(gap<margin){
   withdraw=Math.max(withdraw,axis+R+.79);
   if(!first||axis<first.axis)first={index:i,n:b.n,x:b.x,z:b.z,axis,gap}
  }
 }
 return first?{...first,withdraw}:null
}
// Affects input eligibility only. The player must choose the new elevation,
// then see the new guide and confirm. Never modify a saved or received shot.
export function checkBridge(state,angle,contact=[],canLift=true,power=1){
 const obstruction=cueObstacle(state,angle,contact,power);
 if(!obstruction)return null;
 const [side=0,top=0,lift=0]=contact;
 let minimum=null;
 if(canLift){
  // Near-frozen balls and deep draw can need a very steep stroke. Scan the
  // selectable degrees, checking every ball again at each possible elevation.
  for(let tilt=Math.max(1,Math.floor(lift)+1);tilt<=75;tilt++){
   if(cueObstacle(state,angle,[side,top,tilt],power))continue;
   minimum=tilt;break
  }
 }
 return {...obstruction,minimum}
}
// Side elevation, projected along the aim. It is a diagram only. Lateral
// clearance is always tested in three dimensions before enabling a stroke.
export function bridgeDiagram(state,angle,contact,block){
 const c=state.balls[state.cue||0];
 const sn=Math.sin(angle),cs=Math.cos(angle);
 const back=(x,z)=>(c.x-x)*sn+(z-c.z)*cs;
 const distance=back(block.x,block.z),scale=Math.min(14,145/Math.max(1,distance));
 const x=226,y=65-R*scale;
 function line(lift,gap){
  const tip=tipPoint(c,angle,[contact[0],contact[1],lift]);
  const dx=scale*Math.hypot(tip.dx,tip.dz),dy=scale*tip.dy;
  const px=x-back(tip.x,tip.z)*scale-gap*dx,py=65-tip.h*scale-gap*dy;
  return 'M'+px+','+py+'l'+(-55*dx)+','+(-55*dy)
 }
 return {ballX:x-distance*scale,ballY:y,r:R*scale,width:.49*scale,
  rest:line(contact[2],block.withdraw),lifted:line(block.minimum,0)}
}
// Computer players may select a raised cue. If their low contact point
// would still clip a frozen ball use a centre strike and test it again.
export function computerBridge(state,angle,contact,power){
 const result=checkBridge(state,angle,contact,true,power);
 if(!result)return contact;
 if(result.minimum)return [contact[0],contact[1],result.minimum];
 return [0,0,checkBridge(state,angle,[0,0,0],true,power)?.minimum||0]
}
