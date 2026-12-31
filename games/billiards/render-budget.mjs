// Only consecutive moving frames count. Preserve full resolution for aiming.
export function motionBudget(){
 let last=null,scale=1,slow=0,fast=0;
 return (time,playing)=>{
  const interval=last===null?0:time-last;
  last=playing?time:null;
  if(!playing)scale=1;
  if(!playing||interval<=0||interval>250){slow=fast=0;return scale}
  slow=interval>22?slow+1:0;
  fast=interval<18?fast+1:0;
  if(slow>=12){scale=Math.max(.7,scale-.15);slow=0}
  if(fast>=90){scale=Math.min(1,scale+.15);fast=0}
  return scale
 }
}
