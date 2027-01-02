import {playFoley,eventTrack} from './grade-foley.mjs?v=20270102-jg28';
import {paper,courtyard,glow,illuminate,glint} from './festival-sky.mjs?v=20270102-jg28';
import {mix,ramp,sides} from './scene-math.mjs?v=20270102-jg28';
import {paceOf} from './cinema-time.mjs?v=20270102-jg29';

const {PI,sin,cos,min,max}=Math;
const sans='"Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
const serif='"Batang","Noto Serif KR","Nanum Myeongjo",serif';
const span=(t,a,b)=>sin(PI*ramp(t,a,b));
export function duration(up,pace){
 return (up?7800:9400)/paceOf(pace);
}

function inscription(c,text,x,y,size,color,outline=true,classic=false){
 c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
 c.font='900 '+size+'px '+(classic?serif:sans);
 if(outline){
  c.strokeStyle='#23132ad6';c.lineWidth=max(2.27,size*.143);c.strokeText(text,x,y);
 }
 c.fillStyle=color;c.fillText(text,x,y);
}

function gold(c,r){
 const g=c.createLinearGradient(-r,-r,r,r);
 for(const [x,hue] of [[0,'#ffde87'],[.124,'#aa5918'],[.33,'#fff9d2'],[.48,'#ffd070'],
  [.596,'#b8671a'],[.69,'#ffe780'],[.85,'#fffcc9'],[1,'#cb7221']])g.addColorStop(x,hue);
 return g;
}

function octagon(c,r,fill){
 c.beginPath();
 for(let i=0;i<8;i++){
  const a=(i+.5)*PI*.25;
  c.lineTo(r*cos(a),r*sin(a));
 }
 c.closePath();c.fillStyle=fill;c.fill();
}

function leaves(c,t){
 const k=ramp(t,.329,.613);
 for(const s of sides){
  c.save();c.scale(s,1);
  c.lineWidth=1.14;c.strokeStyle='#ffca56';
  const path=(a,d=0)=>[(66+d)*sin(a),(54+d)*cos(a)-2];
  c.beginPath();
  for(let i=0;i<=46;i++)c.lineTo(...path((.264+1.66*i/46)*k));
  c.stroke();
  for(let i=0;i<11;i++){
   const a=.3+i*.155,size=ramp(k*12,i,i+2.22);
   if(!size)continue;
   for(const edge of sides){
    c.save();c.translate(...path(a));c.rotate(-a+.47*edge);
    c.scale(size,size*edge);
    c.fillStyle=gold(c,8);
    c.beginPath();c.moveTo(0,0);c.bezierCurveTo(2.1,-4.32,9.1,-3.1,13.3,-1.24);
    c.quadraticCurveTo(6.5,3.5,0,0);c.fill();
    c.restore();
   }
  }
  c.restore();
 }
}

function medallion(c,t,side,from,to,up){
 const stamp=span(t,.344,.497),pop=span(t,.398,.614);
 const rise=ramp(t,.258,.439);
 const top=up?mix(92,75,rise)-4.5*pop:82;
 const radius=up?.713+.287*rise+.111*stamp:1;
 c.save();c.translate(178,top);c.scale(radius,radius);
 const blue=side==='c';
 c.save();c.globalCompositeOperation='screen';
 c.globalAlpha=(.34+.414*rise+.203*stamp)*(up?1:.56);
 glow(c,0,0,84+24*stamp,up?'#ffa536':'#ffcf73');
 if(up){
  c.rotate(t*.62);
  for(let i=0;i<47;i++){
   c.rotate(PI*2/47);
   const n=(73+22*sin(i*148.76))*(.93+stamp*.74);
   const g=c.createLinearGradient(0,34,0,n);
   g.addColorStop(0,'#ffb74481');g.addColorStop(1,'#ffcd6200');
   c.fillStyle=g;c.beginPath();c.moveTo(-2.3,33);c.lineTo(-5.8,n);
   c.lineTo(3.52,n);c.lineTo(.67,33);c.fill();
  }
 }
 c.restore();
 if(up)leaves(c,t);
 c.scale(up?max(.044,Math.abs(cos(PI*rise))):1,1);
 c.save();c.translate(0,3.82);octagon(c,44.3,'#672d15');c.restore();
 octagon(c,45.3,gold(c,46));octagon(c,41.9,'#853f16');octagon(c,40.8,gold(c,30));
 const field=c.createRadialGradient(-8,-26,0,0,21,56);
 field.addColorStop(0,blue?'#2378a7':'#cc4134');field.addColorStop(1,blue?'#092047':'#5e1425');
 octagon(c,38.17,field);octagon(c,35.16,gold(c,43));octagon(c,34.25,field);
 for(const s of sides){
  for(let j=-1;j<=1;j++){
   c.save();c.translate(j*8,24*s);c.rotate(PI*.25);
   c.fillStyle='#ffdc7c';const b=j?1:1.8;c.fillRect(-b,-b,b*2,b*2);c.restore();
  }
 }
 const name=up&&rise<.5?from:to;
 const size=name.length>2?23.8:27.6;
 inscription(c,name,0,2.2,size,'#371621',false,true);
 inscription(c,name,0,.29,size,'#fff0b9',false,true);
 const shine=ramp(t,.469,.646);
 if(shine>0&&shine<1){
  c.save();c.globalCompositeOperation='screen';c.clip();c.rotate(.38);
  const x=shine*132-66;
  const g=c.createLinearGradient(x-22,0,x+22,0);
  g.addColorStop(0,'#fff9cb00');g.addColorStop(.56,'#fff9cb88');g.addColorStop(1,'#fff9cb00');
  c.fillStyle=g;c.fillRect(x-22,-64,44,126);c.restore();
 }
 c.restore();
 if(up){
  glint(c,147,48,8.5*span(t,.442,.642));
  glint(c,215,89,6*span(t,.624,.84));
 }
}

function lettering(c,t,{up,from,to,side,instant},hasCast,overCharge=false){
 const appear=ramp(t,.014,.097);
 c.save();c.globalAlpha=appear;
 if(up){
  c.save();
  if(overCharge){c.translate(178,-2);c.scale(.706,.706);c.translate(-178,0)}
  medallion(c,t,side,from,to,true);
  c.restore();
  const lifted=ramp(t,.404,.52);
  c.save();c.translate(178,(overCharge?100:145)+(1-lifted)*7);
  c.globalAlpha=lifted;
  inscription(c,'승급을 축하해요!',0,0,overCharge?17.8:19.4,'#fff0b3',true,true);c.restore();
 }else{
  const onward=ramp(t,.501,.616);
  const offer=ramp(t,.111,.193)*(1-ramp(t,.399,.494));
  if(offer){
   c.save();c.globalAlpha=offer;inscription(c,'자, 내 손 잡아!',178,65+6*(1-offer),22.8,'#fff0d7',true,true);c.restore();
  }
  if(onward){
   c.save();c.globalAlpha=onward;c.translate(0,9*(1-onward));
   inscription(c,'다시 함께 가요!',178,63,23.1,'#fff2c6',true,true);
   inscription(c,'한 수씩, 다시 올라갈 수 있어요',178,90,13.3,'#fff9e0');
   c.restore();
  }
 }
 if(!hasCast){
  c.save();c.translate(0,155);
  medallion(c,t,side,from,to,false);c.restore();
 }
 c.globalAlpha=ramp(t,up?.439:.562,up?.555:.669);
 const lift=6*(1-c.globalAlpha);
 const fill=c.createLinearGradient(57,0,299,0);
 fill.addColorStop(0,'#190b2000');fill.addColorStop(.19,'#1d152cd7');
 fill.addColorStop(.81,'#1d152cd7');fill.addColorStop(1,'#190b2000');
 c.fillStyle=fill;c.fillRect(57,333+lift,242,33);
 const rank=up?(instant?'즉시 승급   ':'')+from+'  →  '+to:'내 급수  '+from+'  →  '+to;
 inscription(c,rank,178,350+lift,up?17:15.6,'#ffe8b5',false);
 for(const s of sides)glint(c,178+s*(up&&!instant?68:103),349+lift,3.2);
 c.restore();
}

export function tableau({sky,group,front},options){
 const {up,side}=options;
 courtyard(sky,up);
 let cast,closed=false;
 async function actors(alive){
  try{
   const flat=options.surface==='flat';
   const {procession}=flat?await import('./ink-grade.mjs?v=20270102-jg28'):
    await import('./honor-guard.mjs?v=20270102-jg28');
   if(closed||!alive())return;
   cast=procession(group,up,side);
   if(!cast&&!flat){
    const ink=await import('./ink-grade.mjs?v=20270102-jg28');
    if(closed||!alive())return;
    cast=ink.procession(group,up,side);
   }
   await cast?.ready(alive);
  }catch{group.hidden=true}
 }
 const c=paper(front);
 const lost=()=>{group.hidden=true};
 group.addEventListener('webglcontextlost',lost);
 function draw(t){
  if(cast&&!group.hidden)cast.draw(t);
  c.clearRect(0,0,356,394);
  illuminate(c,t,up,side);
  lettering(c,t,options,cast&&!group.hidden);
  c.fillStyle='#fff1bc';c.fillRect(0,391.8,356*t,2.2);
 }
 function dispose(){
  if(closed)return;
  closed=true;
  group.removeEventListener('webglcontextlost',lost);
  cast?.dispose();
 }
 async function ready(alive){
  const ready=actors(alive);
  // Prime the Korean glyphs, metal gradients and additive trails while the
  // GPU prepares the miniatures. No part of this is charged to playback.
  illuminate(c,.58,up,side);
  lettering(c,.58,options,true);
  await ready;
  if(!closed&&alive())draw(0);
 }
 return {draw,ready,dispose};
}

function parade(front,cast,options){
 const c=paper(front);
 function draw(t){
  const {speech,fade,pose}=cast.draw(t);
  c.clearRect(0,0,356,394);
  if(speech&&fade){
   c.save();c.globalAlpha=fade;
   inscription(c,speech,178,66,18.8,'#fff3bd',true,true);c.restore();
  }
  // Continue over the same scene after the white flag rises. The audience
  // gets one skip button and the score is never covered by a second clip.
  const end=ramp(pose,.797,.949);
  if(end){
   illuminate(c,end,true,options.side);
   lettering(c,end,options,true,true);
  }
  c.fillStyle='#fff1bc';c.fillRect(0,391.8,356*t,2.2);
 }
 return {draw,dispose:cast.dispose};
}

let active=null;
export async function present(origin,options){
 const {up,from,to,current,preview,pace,sound}=options;
 if(active||!origin.isConnected||!current()||document.hidden)return;
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 if(!preview&&motion.matches)return;
 const dialog=document.createElement('dialog');
 const title=up?(options.instant?'즉시 승급':'승급')+'을 축하해요!':'다시 함께 가요!';
 dialog.setAttribute('aria-label',(preview?'미리보기 · ':'')+title+' '+from+' → '+to);
 dialog.className='jg-ceremony';dialog.dataset.change=up?'up':'down';
 const size=min(1068,max(530,Math.ceil(min(innerWidth,innerHeight*.904,656)*devicePixelRatio)));
 const layer=()=>{
  const canvas=document.createElement('canvas');
  canvas.width=size;canvas.height=Math.round(size*394/356);
  canvas.setAttribute('aria-hidden','true');dialog.append(canvas);return canvas;
 };
 const sky=layer(),group=layer(),front=layer();
 const close=document.createElement('button');
 close.type='button';close.className='jg-ceremony-skip';
 close.textContent=motion.matches?'닫기':'건너뛰기';dialog.append(close);
 if(preview){
  const example=document.createElement('small');
  example.textContent='미리보기';dialog.append(example);
 }
 let length=duration(up,pace);
 let film,raf,started,silence,clip,cast,release,preparing;
 const closed=new Promise(resolve=>release=resolve);
 const finish=()=>{
  if(active!==dialog)return;
  active=null;cancelAnimationFrame(raf);clearTimeout(preparing);
  document.removeEventListener('visibilitychange',check);
  window.removeEventListener('pagehide',finish);
  motion.removeEventListener?.('change',finish);
  if(dialog.open)dialog.close();
  dialog.remove();
  try{silence?.()}catch{}
  try{film?.dispose()}finally{release()}
 };
 const check=()=>{if(document.hidden||!current())finish()};
 function frame(ms){
  if(!current()||document.hidden||!dialog.open||!origin.isConnected)return finish();
  if(started==null){
   started=ms;
   try{
    silence=cast?sound?.charge?.(cast.film,options.side,cast.surface):playFoley(sound,up,length,clip);
   }catch{}
  }
  const t=min(1,(ms-started)/length);
  try{film.draw(t)}catch{return finish()}
  if(t===1)finish();
  else raf=requestAnimationFrame(frame);
 }
 async function prepare(){
  active=dialog;
  document.body.append(dialog);
  group.addEventListener('webglcontextlost',()=>{if(group.isConnected)finish()});
  // A stalled import or GL driver must not hold the result indefinitely.
  preparing=setTimeout(finish,6500);
  close.onclick=finish;dialog.onclose=finish;
  dialog.oncancel=event=>{event.preventDefault();finish()};
  // Escape belongs to the ceremony, not the game's outer modal.
  dialog.onkeydown=event=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish()}
  };
  document.addEventListener('visibilitychange',check);
  window.addEventListener('pagehide',finish);
  motion.addEventListener?.('change',finish);
  const alive=()=>active===dialog&&origin.isConnected&&current()&&!document.hidden;
  if(up&&!motion.matches){
   try{
    const {promotion}=await import('./grade-charge.mjs?v=20270102-jg29');
    if(alive())cast=await promotion(group,options,alive);
   }catch{} // Retain the original medal if the actor assets are unavailable.
  }
  if(!alive()){cast?.dispose();return finish()}
  if(cast){
   dialog.dataset.scene='charge';dialog.dataset.take=String(cast.film.calls[0]);
   length=cast.film.total;film=parade(front,cast,options);
  }else{
   film=tableau({sky,group,front},options);
   if(!motion.matches&&sound)clip=eventTrack(up,length/1000);
   await film.ready(alive);
  }
  if(!alive())return finish();
  if(motion.matches)film.draw(.84);
  clearTimeout(preparing);
  dialog.showModal();
  if(!motion.matches)raf=requestAnimationFrame(frame);
 }
 // Resolve the caller even when cancellation precedes module download.
 void prepare().catch(finish);
 return closed;
}
