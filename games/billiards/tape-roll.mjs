// Visual no-slip roll derived from the existing immutable 60 Hz position tape.
// Not a spin solver: this does not alter movement, scoring or network messages.
const tracks=new WeakMap();
function segment(q,a,b,j,world,radius,fraction=1){
 const active=f=>world?!!f[j+2]:!f[j+2];
 if(!a||!b||!active(a)||!active(b)||fraction<=0)return q;
 const unit=world?.1:1,dx=(b[j]-a[j])*unit,dz=(b[j+1]-a[j+1])*unit,d=Math.hypot(dx,dz);
 if(!Number.isFinite(d)||d<1e-9)return q;
 const h=d*fraction/(2*radius),s=Math.sin(h)/d,ax=dz*s,az=-dx*s,aw=Math.cos(h);
 const [x,y,z,w]=q;
 const p=[aw*x+ax*w-az*y,aw*y+az*x-ax*z,aw*z+az*w+ax*y,aw*w-ax*x-az*z];
 const norm=Math.hypot(...p);
 return p.map(v=>v/norm)
}
export function tapeRoll(frames,index,time,world,radius){
 if(!frames?.length||!Number.isFinite(time)||!Number.isFinite(radius)||radius<=0)return [0,0,0,1];
 let variants=tracks.get(frames);
 if(!variants){variants=new Map();tracks.set(frames,variants)}
 const key=(world?1:0)+':'+radius;
 let balls=variants.get(key);
 if(!balls){balls=new Map();variants.set(key,balls)}
 let track=balls.get(index);
 if(!track){track={data:new Float32Array(frames.length*4),built:0};track.data[3]=1;balls.set(index,track)}
 const t=Math.max(0,Math.min(frames.length-1,time)),i=Math.floor(t),j=index*3;
 const {data}=track;
 while(track.built<i){
  const k=track.built,offset=k*4;
  data.set(segment(data.subarray(offset,offset+4),frames[k],frames[k+1],j,world,radius),(k+1)*4);
  track.built++
 }
 return segment(Array.from(data.subarray(i*4,i*4+4)),frames[i],frames[i+1],j,world,radius,t-i)
}
