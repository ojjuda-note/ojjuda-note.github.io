// The DOM stays on the UI thread. Only pixels, the camera and the frame
// clock live here. A view can detach or skip a move while a shader compiles.
import { createProjection,paint } from './board-3d.mjs?v=20270102-jg28';

let canvas,gl,renderer,frame=0,version,pose,depth,previous,finish,error=0,closed=false;
function end(error){
 if(closed)return;
 closed=true;
 cancelAnimationFrame(frame);
 try{renderer?.dispose()}catch{}
 try{if(gl&&!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext()}catch{}
 postMessage({type:error?'unavailable':'closed'});
 self.close();
}
function caption(shot){
 const data=shot?{title:shot.title,label:shot.label,story:shot.story,speech:shot.speech,
  fade:shot.fade,alpha:shot.alpha}:null;
 const signature=JSON.stringify(data);
 if(previous===signature)return;
 previous=signature;
 postMessage({type:'caption',version,data});
}
function draw(){
 if(closed)return;
 try{
  if(paint(renderer,pose,performance.now(),caption))frame=requestAnimationFrame(draw);
 }catch{end(true)}
}
self.onmessage=({data})=>{
 if(closed)return;
 try{
  if(data.type==='close'){end(false);return}
  if(data.type==='prime'){
   renderer.prime().then(ok=>{if(!closed)postMessage({type:'primed',ok})});
   return;
  }
  if(data.type==='canvas'){
   canvas=data.canvas;
   canvas.addEventListener('webglcontextlost',()=>end(true));
   ({gl,renderer}=createProjection(canvas));
   depth=gl.getParameter(gl.DEPTH_BITS);
   return;
  }
  cancelAnimationFrame(frame);
  version=data.version;
  pose=data.pose;
  previous=undefined;
  if(pose.motion)pose.motion.endsAt+=data.origin-performance.timeOrigin;
  if(canvas.width!==data.width||canvas.height!==data.height){
   canvas.width=data.width;canvas.height=data.height;
  }
  renderer.theme(data.finish);
  draw();
  if(!closed){
   if(data.finish!==finish){
    finish=data.finish;error=gl.getError();
   }
   if(error||gl.isContextLost())end(true);
   else postMessage({type:'ready',version,depth,error});
  }
 }catch{end(true)}
};
