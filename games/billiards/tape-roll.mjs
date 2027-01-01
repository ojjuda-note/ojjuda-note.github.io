// Replayable paint orientation from the immutable 60 Hz position tape.
// Only the cue gets an angular offset from the recorded tip contact.
const tracks=new WeakMap();
// A replay can be interrupted by a live shot without an intervening idle draw.
// Keep the live position as well: free placement rolls by the displacement
// from the previous mesh position, which must never be a replay coordinate.
export function previewPaint(){
 let live;
 return (models,preview)=>{
  if(preview){
   live??=models.map(b=>b&&({n:b.n,q:b.m.quaternion.clone(),position:b.m.position.clone()}));
   return
  }
  if(!live)return;
  live.forEach((b,i)=>{
   if(!b||models[i]?.n!==b.n)return;
   const {m}=models[i];
   m.quaternion.copy(b.q);m.position.copy(b.position)
  });
  live=undefined
 }
}
function segment(q,a,b,j,world,radius,spin,k,fraction=1){
 const active=f=>world?!!f[j+2]:!f[j+2];
 if(!a||!b||!active(a)||!active(b)||fraction<=0)return q;
 const unit=world?.1:1,dx=(b[j]-a[j])*unit,dz=(b[j+1]-a[j+1])*unit,d=Math.hypot(dx,dz);
 if(!Number.isFinite(d)||d<1e-9)return q;
 // English decays with the recorded stroke. At the first object contact,
 // follow the actual motion, including a stalled or reversing draw shot.
 // A sub-frame hit splits the turn into two rotations in temporal order.
 // Preserve side spin across contact, changing only the follow/draw factor.
 if(spin&&spin.top&&k<spin.hit&&spin.hit<k+fraction){
  const before=spin.hit-k;
  const start=segment(q,a,b,j,world,radius,spin,k,before);
  return segment(start,a,b,j,world,radius,{...spin,top:0},k,fraction-before)
 }
 let ax=dz,az=-dx,ay=0;
 if(spin){
  const roll=k>=spin.hit?1:1+spin.top*(spin.top<0?2.05:1.08)*Math.pow(.9978,6*k);
  ax*=roll;az*=roll;ay=d*spin.side*1.46*Math.pow(.999,6*k)
 }
 const arc=spin?Math.hypot(ax,ay,az):d;
 if(arc<1e-9)return q;
 const h=arc*fraction/(2*radius),s=Math.sin(h)/arc,aw=Math.cos(h);
 ax*=s;ay*=s;az*=s;
 const [x,y,z,w]=q;
 const p=[aw*x+ax*w+ay*z-az*y,aw*y+ay*w+az*x-ax*z,aw*z+az*w+ax*y-ay*x,aw*w-ax*x-ay*y-az*z];
 const norm=Math.hypot(...p);
 return p.map(v=>v/norm)
}
export function tapeRoll(frames,index,time,world,radius,contact){
 if(!frames?.length||!Number.isFinite(time)||!Number.isFinite(radius)||radius<=0)return [0,0,0,1];
 let variants=tracks.get(frames);
 if(!variants){variants=new Map();tracks.set(frames,variants)}
 let key=(world?1:0)+':'+radius;
 let spin;
 if(contact&&(contact.side||contact.top)){
  const clean=v=>Number.isFinite(v)?Math.max(-1,Math.min(1,v)):0;
  spin={side:clean(contact.side),top:clean(contact.top),hit:contact.hit??Infinity};
  key+=':'+spin.side+':'+spin.top+':'+spin.hit
 }
 let balls=variants.get(key);
 if(!balls){balls=new Map();variants.set(key,balls)}
 let track=balls.get(index);
 if(!track){track={data:new Float32Array(frames.length*4),built:0};track.data[3]=1;balls.set(index,track)}
 const t=Math.max(0,Math.min(frames.length-1,time)),i=Math.floor(t),j=index*3;
 // A host can append the final pocket frames after the first sample.
 if(track.data.length<frames.length*4){
  const expanded=new Float32Array(Math.max(track.data.length*2,frames.length*4));
  expanded.set(track.data);track.data=expanded
 }
 const {data}=track;
 while(track.built<i){
  const k=track.built,offset=k*4;
  data.set(segment(data.subarray(offset,offset+4),frames[k],frames[k+1],j,world,radius,spin,k),(k+1)*4);
  track.built++
 }
 return segment(Array.from(data.subarray(i*4,i*4+4)),frames[i],frames[i+1],j,world,radius,spin,i,t-i)
}
