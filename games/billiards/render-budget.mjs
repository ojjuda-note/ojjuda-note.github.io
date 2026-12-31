// Count sustained or recurring slow moving frames. Restore full detail for aiming.
export function motionBudget(){
 let last=null,scale=1,fast=0,slow=0;
 const recent=[];
 const reset=()=>{recent.length=0;slow=fast=0};
 return (time,playing)=>{
  const interval=last===null?0:time-last;
  last=playing?time:null;
  if(!playing)scale=1;
  if(!playing||interval<=0||interval>250){reset();return scale}
  const late=Number(interval>22);
  recent.push(late);slow+=late;
  if(recent.length>24)slow-=recent.shift();
  fast=interval<18?fast+1:0;
  if(slow>=12){scale=Math.max(.7,scale-.15);reset()}
  else if(fast>=90){scale=Math.min(1,scale+.15);reset()}
  return scale
 }
}
