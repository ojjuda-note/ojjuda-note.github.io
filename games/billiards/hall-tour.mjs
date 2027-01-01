import {halls,hallKey,hallURL} from './halls.mjs?v=1';
import {environment,loadPlanet} from './scenery.mjs?v=1';

// Preview is separate from the live table. Only Apply dispatches a change.
export function browseHalls(dialog,select,motion,temporary){
 if(dialog.open||dialog.onclose)return;
 const q=s=>dialog.querySelector(s),prev=q('[data-prev]'),next=q('[data-next]'),close=q('[data-close]');
 const picture=q('figure'),canvas=document.createElement('canvas'),g=canvas.getContext('2d'),status=q('[role=status]'),apply=q('[data-apply]');
 canvas.width=960;canvas.height=540;canvas.setAttribute('aria-hidden','true');picture.prepend(canvas);
 const list=Object.keys(halls),reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
 let index=list.indexOf(hallKey(select.value)),frameID=0,loaded=false,rect,image,at=0,t=0,stamp=0,down;
 const animate=()=>!document.hidden&&motion()&&!reduce.matches;
 const draw=time=>{
  frameID=0;
  if(!loaded||!dialog.open||document.hidden)return;
  const play=animate();
  if(play)t+=Math.min(120,time-(at||time))*.001;
  at=time;
  if(!play||!stamp||time-stamp>=39){
   environment(g,list[index],t,rect);
   stamp=time
  }
  if(play)frameID=requestAnimationFrame(draw)
 };
 function redraw(){
  cancelAnimationFrame(frameID);at=stamp=0;
  if(dialog.open&&!document.hidden)frameID=requestAnimationFrame(draw)
 }
 function turn(i){
  index=(list.length+i)%list.length;
  cancelAnimationFrame(frameID);loaded=false;at=t=stamp=0;
  const key=list[index],entry=halls[key];
  q('[data-place]').textContent=entry.name;
  q('[data-story]').textContent=entry.detail;
  q('[data-index]').textContent=String(index+1).padStart(2,'0')+' / '+list.length;
  q('[data-position]').style.setProperty('--through',(index+1)/list.length*100+'%');
  apply.disabled=true;apply.textContent=key===select.value?'현재 경기장':temporary?'이번 경기에서 사용':'여기서 경기하기';
  status.textContent='불러오는 중';
  const img=new Image();img.alt='';img.decoding='async';
  image?.remove();image=img;
  g.clearRect(0,0,canvas.width,canvas.height);
  img.onload=()=>{
   if(image!==img||!dialog.open)return;
   const width=canvas.width,height=width*img.naturalHeight/img.naturalWidth,h=canvas.height;
   rect={x:0,y:key==='grand'?0:(h-height)/2,width,height,w:width,h};
   img.style.objectPosition=key==='grand'?'center top':'center center';
   picture.prepend(img);
   loaded=true;status.textContent='';apply.disabled=false;
   if(key==='orbit')loadPlanet(()=>{if(image===img)redraw()});
   redraw()
  };
  img.onerror=()=>{
   if(image===img&&dialog.open)status.textContent='풍경을 불러오지 못했어요'
  };
  img.src=hallURL(key)
 }
 prev.onclick=()=>turn(index-1);next.onclick=()=>turn(index+1);
 close.onclick=()=>dialog.close();
 apply.onclick=()=>{
  if(!loaded||!dialog.open)return;
  select.value=list[index];select.dispatchEvent(new Event('change',{bubbles:true}));
  dialog.close()
 };
 picture.onpointerdown=e=>{
  if(!e.isPrimary)return;
  down=e;picture.setPointerCapture(e.pointerId)
 };
 picture.onpointerup=e=>{
  if(!down||down.pointerId!==e.pointerId)return;
  const dx=e.clientX-down.clientX,dy=e.clientY-down.clientY;down=null;
  if(Math.abs(dx)>Math.max(29,Math.abs(dy)*1.4))turn(index-Math.sign(dx))
 };
 picture.onpointercancel=()=>{down=null};
 dialog.onkeydown=e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='Home'||e.key==='End'){
   e.preventDefault();e.stopPropagation();
   turn(e.key==='Home'?0:e.key==='End'?list.length-1:index+(e.key==='ArrowLeft'?-1:1))
  }
 };
 const hide=()=>{if(dialog.open)dialog.close()};
 document.addEventListener('visibilitychange',redraw);
 reduce.addEventListener('change',redraw);
 window.addEventListener('pagehide',hide);
 dialog.onclose=()=>{
  cancelAnimationFrame(frameID);loaded=false;image?.remove();image=null;
  canvas.remove();
  document.removeEventListener('visibilitychange',redraw);
  window.removeEventListener('pagehide',hide);reduce.removeEventListener('change',redraw);
  dialog.onkeydown=picture.onpointerdown=picture.onpointerup=picture.onpointercancel=null;
  prev.onclick=next.onclick=close.onclick=apply.onclick=dialog.onclose=null
 };
 dialog.showModal();turn(index)
}
