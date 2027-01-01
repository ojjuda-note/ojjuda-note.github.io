// The match is already settled. Only the display camera and a dismissible
// lower third move. No table, clock, settings or score changes on this path.
import {clarity,focusArt} from './event-fade.mjs?v=1';
import {framing,nearest} from './orbit.mjs?v=3d10';

const ease=t=>t*t*t*(10+t*(6*t-15));
const clamp=t=>Math.min(1,Math.max(0,t));
export function finalCard({winner,mission,names,points,shots,rule,hall}){
 const player=winner==='p2'?1:winner==='p1'?0:winner;
 if(player!==0&&player!==1)return;
 const pointsOK=points?.length===2&&points.every(Number.isFinite);
 const detail=pointsOK?points.join('  ∶  '):Number.isInteger(shots)&&shots>0?shots===1?'첫 샷':shots+'번째 샷':'';
 return {title:mission?'미션 완주':(names?.[player]||player+1+'P')+' 승리',
  sub:[hall,rule,mission?'':detail].filter(Boolean).join('　·　')}
}
export function closingBeat(elapsed,slow){
 const duration=slow?7700:5500,t=clamp(elapsed/duration);
 return {done:t===1,title:clarity((t-.08)/.855),blend:ease(clamp(t/.39))*(1-ease(clamp((t-.72)/.28))),sweep:ease(t)}
}
// Meet the original projection exactly at both ends. Framing the full rails
// from the same side avoids crossing through the room on a wide screen.
export function closingView(camera,focus,beat){
 const {x,y,z}=camera.position,a=camera.aspect,{blend:b,sweep}=beat;
 const mix=(v,w)=>v+(w-v)*b,wide=a>1;
 const start=Math.atan2(x-focus.x,z-focus.z);
 const end=(wide?Math.PI*.5:0)+(wide?-.19:.10)+(wide?-.27:.19)*sweep;
 const bearing=mix(start,nearest(start,end));
 const p=framing(bearing,wide?.49-.13*sweep:.60-.16*sweep,a,.93,wide?.53:.56,32);
 const r=mix(Math.hypot(x-focus.x,z-focus.z),Math.hypot(p.x,p.z));
 const tx=focus.x*(1-b),ty=focus.y*(1-b),tz=focus.z*(1-b);
 const m=camera.projectionMatrix.elements;
 return {tx,ty,tz,x:tx+r*Math.sin(bearing),z:tz+r*Math.cos(bearing),y:mix(y,p.y),
  fov:mix(camera.fov,32),zoom:mix(camera.zoom,1),dx:m[8]*(1-b),dy:mix(m[9],p.mid-(wide?.07:.12))}
}
export function finalLayer(parent,card,slow,canMove,onDone){
 const doc=parent.ownerDocument,win=doc.defaultView;
 const prior=doc.activeElement;
 const part=(host,style,text)=>{
  const span=doc.createElement('span');
  span.style.cssText=style;span.textContent=text||'';host.append(span);return span
 };
 const layer=doc.createElement('button');
 layer.type='button';layer.dataset.finish='';layer.setAttribute('aria-label','연출 건너뛰기');
 layer.setAttribute('aria-description',card.title+' · '+card.sub);
 layer.style.cssText='position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;z-index:9999;display:block;border:0;margin:0;padding:0;box-shadow:none;border-radius:0;overflow:hidden;touch-action:manipulation;background:none;color:white;text-align:center;cursor:pointer;font-family:system-ui,sans-serif;transform:none';
 const shade=part(layer,'position:absolute;inset:0;background:linear-gradient(#03081154,transparent 25%,transparent 51%,#04111a45 66%,#020910db 92%);pointer-events:none');
 const title=part(layer,'position:absolute;left:0;right:0;bottom:clamp(54px,17dvh,180px);pointer-events:none;opacity:0;text-shadow:0 2px 10px #020509,0 1px 3px #030810;line-height:1.25;word-break:keep-all');
 const line='height:1px;width:min(22vw,130px);background:linear-gradient(90deg,transparent,#efce87)';
 const icon=part(title,'display:flex;align-items:center;justify-content:center;gap:9px;margin-bottom:clamp(4px,1vh,10px)');
 part(icon,line);part(icon,'width:7px;height:7px;transform:rotate(45deg);background:#ffe9bc;box-shadow:0 0 10px #edc581aa');part(icon,line+';transform:scaleX(-1)');
 part(title,'display:block;margin:auto;max-width:90vw;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;font-size:clamp(20px,min(9.2vw,6.7dvh),52px);font-weight:850;letter-spacing:-.04em;color:#fff7dc',card.title);
 part(title,'display:block;margin:clamp(5px,1dvh,12px) auto 0;padding:0 10px;font-size:clamp(11px,min(3.5vw,3dvh),16px);font-weight:700;color:#ffe4a8',card.sub);
 part(layer,'position:absolute;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));color:#fff;font:600 13px system-ui;border:1px solid #fff5;border-radius:30px;padding:10px 14px;background:#06161cc7','건너뛰기  ›');
 // The result may be a modal in this document or the host's overlay.
 let closed=false,first,timeout;
 const end=(skipped=false)=>{
  if(closed)return;
  closed=true;win.clearTimeout(timeout);
  doc.removeEventListener('keydown',key,true);
  doc.removeEventListener('visibilitychange',visibility);
  win.removeEventListener('pagehide',hide);
  const restore=doc.activeElement===layer;
  parent.classList.remove('player-finale');layer.remove();
  if(restore&&prior?.isConnected&&parent.contains(prior))prior.focus({preventScroll:true});
  onDone(skipped)
 };
 const hide=()=>end(),visibility=()=>{if(doc.hidden)end()};
 const key=e=>{e.preventDefault();e.stopImmediatePropagation();end(true)};
 doc.addEventListener('keydown',key,true);
 doc.addEventListener('visibilitychange',visibility);
 win.addEventListener('pagehide',hide);
 layer.onclick=e=>{e.stopPropagation();end(true)};
 parent.classList.add('player-finale');parent.append(layer);
 layer.focus({preventScroll:true});
 timeout=win.setTimeout(hide,slow?9200:7200);
 function frame(t){
  if(closed)return;
  if(!layer.isConnected||parent.open===false||doc.hidden||win.matchMedia?.('(prefers-reduced-motion: reduce)').matches){end();return}
  first??=t;
  const beat=closingBeat(t-first,slow);
  if(beat.done){end();return}
  focusArt(title,beat.title,5);shade.style.opacity=String(beat.title);
  title.style.transform='translate3d(0,'+((1-beat.title)*12)+'px,0)';
  if(canMove)return beat
 }
 return {frame,stop:hide}
}
