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
// The visible centres can turn or start between saved 60 Hz poses.
// Reuse those local contact samples for both the paint and cloth sound.
// Ordinary intervals and online tapes keep the fast chord.
export function rollPath(a,b,j,k,first,bank){
 const slot=j/3,knots=first?.paths?.[slot];
 const rack=knots?.length&&k<=knots.at(-1).t;
 const hit=!rack&&first&&(slot===0||slot===first.slot)&&first.t>=k&&first.t<k+1;
 const rail=bank?.slot===slot&&bank.t>k&&bank.t<k+1;
 if(!rack&&!hit&&!rail&&!a.turns)return;
 const points=[];
 if(rack){
  for(const knot of knots)if(knot.t>=k&&knot.t<=k+1)points.push(knot)
 }else{
  if(hit&&first.t>k)points.push({t:first.t,x:j?a[j]:first.ax,z:j?a[j+1]:first.az});
  if(rail)points.push(bank);
  if(a.turns)for(const turn of a.turns)if(turn.slot===slot&&turn.t>k&&turn.t<k+1)points.push(turn);
  if(rail&&a.turns)points.sort((x,y)=>x.t-y.t)
 }
 if(!points.length)return;
 if(points.at(-1).t<k+1)points.push({t:k+1,x:b[j],z:b[j+1]});
 return points
}
function interval(q,frames,j,world,radius,spin,k,fraction=1){
 const a=frames[k],b=frames[k+1];
 if(!b||fraction<=0)return q;
 // Split a two-frame pocket return at the same instant as the rail
 // sound and the visible reflection, even when seeking backwards.
 const pass=world&&a.jawPass;
 if(pass?.slot===j/3){
  // A bank and a jaw can share a frame. Integrate the leading
  // approach before switching to the two legs of the jaw pass.
  if(pass.left>k){
   const dt=pass.left-k;
   q=turn(q,(pass.ax-a[j])*.1,(pass.az-a[j+1])*.1,radius,spin,k,Math.min(dt,fraction),dt)
  }
  const move=(start,end,before)=>{
   if(end<=start)return;
   const span=(before?pass.left:pass.right??pass.left+2)-pass.t;
   const dx=((before?pass.ax:pass.bx)-pass.x)/span;
   const dz=((before?pass.az:pass.bz)-pass.z)/span;
   let scale=1;
   if(!before&&pass.fraction){
    const a=pass.fraction((start-pass.t)/span),b=pass.fraction((end-pass.t)/span);
    scale=(b-a)*span/(end-start)
   }
   q=turn(q,dx*.1*scale,dz*.1*scale,radius,spin,start,end-start)
  };
  move(Math.max(k,pass.left),Math.min(k+fraction,pass.t),true);
  move(Math.max(k,pass.t),Math.min(k+fraction,pass.right??k+1),false);
  return q
 }
 // In local carom the cloth position bends inside a rail frame.
 // Integrate the same ten steps in order. One tick is .1 frame and
 // the solver stores ten coordinates per table unit.
 const bend=world&&(a.railBySlot?a.railBySlot[j/3]:a.railTurn);
 if(bend?.slot===j/3&&a[j+2]&&b[j+2]){
  const path=!bend.sharedTime&&a.railPath,steps=path?10:1,stride=a.length/3*2;
  let x=a[j],z=a[j+1],t=0;
  const move=(px,pz,end)=>{
   if(end>t&&fraction>t)q=turn(q,(px-x)*.1,(pz-z)*.1,radius,spin,k+t,Math.min(end,fraction)-t,end-t);
   x=px;z=pz;t=end
  };
  for(let n=1;n<=steps&&t<fraction;n++){
   const idx=(n-1)*stride+j/3*2,end=n/steps;
   if(bend.t-k>t&&bend.t-k<end)move(bend.x,bend.z,bend.t-k);
   for(let next=bend.second;next;next=next.second){
    if(next.t-k>t&&next.t-k<end)move(next.x,next.z,next.t-k)
   }
   move(path?path[idx]:b[j],path?path[idx+1]:b[j+1],end)
  }
  return q
 }
 if(world&&a.railPath&&a[j+2]&&b[j+2]){
  const path=a.railPath,stride=a.length/3*2;
  let x=a[j],z=a[j+1];
  for(let n=0;n<10&&n<fraction*10;n++){
   const idx=n*stride+j/3*2,px=path[idx],pz=path[idx+1];
   q=turn(q,(px-x)*.1,(pz-z)*.1,radius,spin,k+n/10,Math.min(.1,fraction-n/10),.1);
   x=px;z=pz
  }
  return q
 }
 if(world||a[j+2]||b[j+2])return segment(q,a,b,j,world,radius,spin,k,fraction);
 const start=j&&frames.firstHit?.paths?.[j/3]?.[0];
 if(start&&k+fraction<=start.t)return q;
 const points=rollPath(a,b,j,k,frames.firstHit,frames.bank);
 if(!points)return segment(q,a,b,j,false,radius,spin,k,fraction);
 // Compose each change of direction in time order, including when a
 // draw shot reverses and the net displacement is almost zero.
 let x=a[j],z=a[j+1],t=k;
 const end=k+fraction;
 for(const p of points){
  if(p.t>t){
   const elapsed=Math.min(end,p.t)-t;
   q=turn(q,p.x-x,p.z-z,radius,spin,t,elapsed,p.t-t)
  }
  if(end<=p.t)break;
  x=p.x;z=p.z;t=p.t
 }
 return q
}
function segment(q,a,b,j,world,radius,spin,k,fraction=1){
 const active=f=>world?!!f[j+2]:!f[j+2];
 if(!a||!b||!active(a)||!active(b)||fraction<=0)return q;
 const unit=world?.1:1,dx=(b[j]-a[j])*unit,dz=(b[j+1]-a[j+1])*unit;
 return turn(q,dx,dz,radius,spin,k,fraction)
}
function turn(q,dx,dz,radius,spin,k,fraction,span=1){
 const d=Math.hypot(dx,dz);
 if(!Number.isFinite(d)||d<1e-9)return q;
 // English decays with the recorded stroke. At the first object contact,
 // follow the actual motion, including a stalled or reversing draw shot.
 // A sub-frame hit splits the turn into two rotations in temporal order.
 // Preserve side spin across contact, changing only the follow/draw factor.
 if(spin&&spin.top&&k<spin.hit&&spin.hit<k+fraction){
  const before=spin.hit-k;
  const start=turn(q,dx,dz,radius,spin,k,before,span);
  return turn(start,dx,dz,radius,{...spin,top:0},k,fraction-before,span)
 }
 let ax=dz,az=-dx,ay=0;
 if(spin){
  const roll=k>=spin.hit?1:1+spin.top*(spin.top<0?2.05:1.08)*Math.pow(.9978,6*k);
  ax*=roll;az*=roll;ay=d*spin.side*1.46*Math.pow(.999,6*k)
 }
 const arc=spin?Math.hypot(ax,ay,az):d;
 if(arc<1e-9)return q;
 const h=arc*(fraction/span)/(2*radius),s=Math.sin(h)/arc,aw=Math.cos(h);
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
  data.set(interval(data.subarray(offset,offset+4),frames,j,world,radius,spin,k),(k+1)*4);
  track.built++
 }
 return interval(Array.from(data.subarray(i*4,i*4+4)),frames,j,world,radius,spin,i,t-i)
}
