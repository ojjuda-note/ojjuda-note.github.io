// Only rank celebrations import the large army, never a move or replay.
// The defeated king issues the command. The medal uses the player's colour.
import {timing,frameAt} from './cinema-time.mjs?v=20270102-jg29';
import {takeNext} from './battle-plan.mjs?v=20270102-jg29';
const takes={};
export function promotionFilm(pace,take=takeNext(takes,'charge')){
 const cues=['charge'],clock=timing('K',0,false,cues,pace);
 return {...clock,type:'K',shot:false,cues,calls:[take],cueAt:0,total:clock.span};
}

async function stage(canvas,film,surface,side,alive){
 if(surface==='flat'){
  const {inkCharge}=await import('./ink-battle.mjs?v=20270102-jg29');
  if(alive())return inkCharge(canvas,film,side);
  return;
 }
 const [{createProjection},{lastCharge}]=await Promise.all([
  import('./board-3d.mjs?v=20270102-jg29'),import('./last-charge.mjs?v=20270102-jg29')
 ]);
 if(!alive())return;
 const {gl,renderer}=createProjection(canvas);
 const king=[178,197,0,19,side==='c'?0:7,0,1,0];
 const draw=(pose,ms)=>renderer.stageFrame(scene=>
  lastCharge(scene,king,[king],pose,film.calls[0],surface),ms);
 const dispose=()=>{
  renderer.dispose();gl.getExtension('WEBGL_lose_context')?.loseContext();
 };
 try{
  renderer.theme(surface);
  if(!await renderer.prime(true))throw Error('Cannot prepare rank ceremony');
  if(!alive()){dispose();return}
  draw(.469,0);
  return {draw,dispose};
 }catch(error){dispose();throw error}
}

export async function promotion(canvas,options,alive){
 let surface=options.surface;
 const side=options.side==='h'?'c':'h';
 const film=promotionFilm(options.pace);
 let cast;
 try{cast=await stage(canvas,film,surface,side,alive)}
 catch(error){
  if(!alive())return;
  if(surface==='flat')throw error;
  // A canvas whose GL context failed cannot also become a 2D canvas.
  const paper=canvas.cloneNode(false);canvas.replaceWith(paper);
  surface='flat';
  cast=await stage(paper,film,surface,side,alive);
 }
 if(!cast)return;
 function draw(t){
  const ms=Math.min(film.total-.01,t*film.total);
  const {pose}=frameAt(film,ms);
  return {...cast.draw(pose,ms),pose};
 }
 return {film,draw,surface,dispose:cast.dispose};
}
