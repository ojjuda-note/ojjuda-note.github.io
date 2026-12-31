// Keep full detail for aiming. A rolling window also detects alternating
// slow/fast frames, without reacting to isolated stalls or a tab switch.
export function motionBudget(){
 const windowSize=24,history=new Uint8Array(windowSize);
 let last=null,scale=1,slow=0,fast=0,count=0;
 function clear(){slow=fast=count=0}
 return (time,playing)=>{
  const interval=last===null?0:time-last;
  last=playing?time:null;
  if(!playing)scale=1;
  if(!playing||interval<=0||interval>250){clear();return scale}
  const slot=count%windowSize;
  if(count>=windowSize)slow-=history[slot];
  history[slot]=interval>22?1:0;
  slow+=history[slot];count++;
  fast=interval<18?fast+1:0;
  if(slow>=12){
   scale=Math.max(.7,scale-.15);clear()
  }else if(fast>=90){
   scale=Math.min(1,scale+.15);clear()
  }
  return scale
 }
}
