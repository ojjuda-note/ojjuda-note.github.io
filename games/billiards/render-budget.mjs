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

// Switching shadowMap.enabled mid-shot compiles new shader variants. Skip
// the pass instead, and hide the cached shadows until the map updates again.
export function motionShadows(map,objects){
 if(!map.enabled)return ()=>{};
 const receivers=objects.filter(o=>o.receiveShadow);
 return scale=>{
  const active=scale>.85;
  map.autoUpdate=active;
  for(const object of receivers)object.receiveShadow=active
 }
}

// MSAA is fixed when the visible context is created. Probe once on a private
// 1px surface, release it immediately and retain only the local yes/no result.
export function softwareRasterizer(create=()=>new OffscreenCanvas(1,1)){
 let gl;
 try{
  gl=create().getContext('webgl2',{antialias:false});
  const info=gl?.getExtension('WEBGL_debug_renderer_info');
  return !!info&&/SwiftShader|llvmpipe|softpipe|lavapipe|Software Rasterizer|Microsoft Basic Render Driver|\bWARP\b/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
 }catch{return false}
 finally{try{gl?.getExtension('WEBGL_lose_context')?.loseContext()}catch{}}
}
