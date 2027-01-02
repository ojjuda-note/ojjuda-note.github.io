import {clarity,focusArt,screenTime} from './event-fade.mjs?v=1';
// Short, input-transparent celebrations. Keep the table and its clocks
// completely independent of the lifetime of this two-dimensional layer.
import {pen,gold,cream,ink,ease,clamp,beat} from './ink.mjs?v=1';
import {awardNames} from './awards.mjs?v=2';
const {sin,cos,PI,hypot}=Math,turn=PI*2,sky='#76e6ff';
const mix=(a,b,t)=>a+(b-a)*t;
const between=(a,b,t)=>({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)});
function halo(p,x,y,r,c,alpha=1){
 if(r<=.04)return;
 const g=p.g,s=g.createRadialGradient(x,y,0,x,y,r);
 s.addColorStop(0,cream);s.addColorStop(.17,c+'d0');s.addColorStop(1,c+'00');
 g.save();g.globalAlpha*=clamp(alpha);p.oval(x,y,r,r,s,null);g.restore()
}
function streak(p,point,t,tail,color,w){
 const g=p.g,alpha=g.globalAlpha;
 g.save();let last;
 for(let j=0;j<=25;j++){
  const v=j/25,a=t-tail*(1-v);
  if(a<0||a>1)continue;
  const b=point(a);
  if(last){
   g.globalAlpha=alpha*v*.125;p.line(last.x,last.y,b.x,b.y,color,w*3);
   g.globalAlpha=alpha*v*.73;p.line(last.x,last.y,b.x,b.y,color,w*(.28+.72*v));
   g.globalAlpha=alpha*v*.85;p.line(last.x,last.y,b.x,b.y,cream,.85)
  }
  last=b
 }
 g.restore();
 if(t>0&&t<1){
  const a=point(t);
  halo(p,a.x,a.y,17,color,.84);p.glint(a.x,a.y,9,cream)
 }
}
function arcing(a,b,lift){
 return t=>({x:mix(a.x,b.x,t)+.44*lift*sin(PI*t),y:mix(a.y,b.y,t)-lift*sin(PI*t)})
}
function goldFlight(p,start,end,u){
 const t=ease((u-.03)/.68);
 const curve=arcing(start,end,Math.min(95,hypot(start.x-end.x,start.y-end.y)*.31));
 const g=p.g;
 g.save();g.globalAlpha*=beat(u,0,.07,.7,.91);
 streak(p,curve,t,.27,gold,3);
 for(let j=0;j<22;j++){
  const q=(j*.618+u*1.6)%1;
  if(q>t*3)continue;
  const a=curve(t-q*.33);
  p.glint(a.x+sin(24*u+j*8)*q*14,a.y+q*q*26,4*(1-q),j%3?gold:cream)
 }
 g.restore();
 const flare=beat(u,.58,.68,.7,.91);
 halo(p,end.x,end.y,47*flare,gold,.48);p.glint(end.x,end.y,14*flare)
}
// Four cubic lobes fold around a hot inner core. Animation is analytic
// so a slow device sees the same motion without advancing a particle loop.
function flame(p,x,y,u,cold,dying,side){
 const g=p.g,c=cold?sky:gold;
 const strength=dying?1-ease(u/.69):beat(u,0,.21,.68,1);
 g.save();g.translate(x,y);g.scale(side*(.9+.10*sin(u*25)),strength);
 halo(p,0,-10,28,c,.5);
 for(let j=0;j<4;j++){
  const t=u*turn*3.4+j*1.51;
  const x=4*sin(t)+3*cos(t*2),rise=28-j*4+4*cos(t);
  const w=11-j*1.95;
  g.beginPath();g.moveTo(0,0);
  g.bezierCurveTo(-w*1.7,-4,-w*.44,-13,-w*.9,-19);
  g.quadraticCurveTo(-w*.34,-16,-w*.39,-13);
  g.bezierCurveTo(-w*.45,-24,x+6,-rise+3,x,-rise-8);
  g.bezierCurveTo(w*.8,-rise+4,w*.28,-17,w*.68,-15);
  g.quadraticCurveTo(w,-16,w*1.06,-20);
  g.bezierCurveTo(w*.7,-13,w+4,-3,0,0);
  p.finish((cold?['#2050d487','#04a0fcad',sky,cream]:['#fc692278','#ff932bbb',gold,cream])[j],null);
  g.translate(0,.7);g.scale(.92,.88)
 }
 g.restore();
 for(let j=0;j<7;j++){
  const t=(j*.611+u*(1.6+.52*(j%3)))%1;
  p.glint(x+sin(31*j+9*u)*11*side,y-10-t*40,3.2*(1-t)*strength,j%3?c:cream)
 }
}
function loopPoints(points){
 let total=0;
 const path=[];
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  const len=hypot(a.x-b.x,a.y-b.y);
  if(len>.001){path.push({a,b,len,t:total});total+=len}
 }
 return t=>{
  const s=clamp(t)*total;
  const segment=path.find(item=>s<=item.t+item.len)||path.at(-1);
  return segment?between(segment.a,segment.b,clamp((s-segment.t)/segment.len)):points[0]
 }
}
function perimeter(p,points,u){
 const path=loopPoints(points),g=p.g;
 for(const k of [0,.5]){
  const sample=t=>path((t+k+.125)%1);
  g.save();g.globalAlpha*=beat(u,0,.13,.72,.99);
  streak(p,sample,u,.29,k?sky:gold,3.25);
  for(let j=0;j<17;j++){
   const t=j/16,pt=sample((u+.999-t*.21)%1);
   p.glint(pt.x+sin(j*13+u*7)*5,pt.y+cos(j*15+u*8)*5,4*(1-t),j%3?cream:k?sky:gold)
  }
  g.restore()
 }
}
function beam(p,top,u,w,h){
 const g=p.g,t=beat(u,0,.36,.7,1);
 g.save();g.globalAlpha*=t;
 for(const side of [-1,1]){
  const x=top.x+side*Math.min(212,w*(.55-.29*t)),r=43+(1-t)*32;
  const fill=g.createLinearGradient(0,0,0,top.y+75);
  fill.addColorStop(0,'#ffedba70');fill.addColorStop(.66,'#ffd67632');fill.addColorStop(1,'#ffcc6600');
  g.beginPath();g.moveTo(x-5,0);g.lineTo(x+5,0);g.lineTo(top.x+r,top.y+78);
  g.lineTo(top.x-r,top.y+78);g.closePath();p.finish(fill,null)
 }
 for(let j=0;j<22;j++){
  const t=(j*.71+u*.53)%1;
  p.glint(top.x+43*sin(j*5+.57*u),top.y+33-t*54,2.8*sin(PI*t),cream)
 }
 halo(p,top.x,top.y,63,gold,.34);g.restore()
}
function shield(p,label,w,y,u){
 const g=p.g;
 g.save();g.translate(w*.5,y+12*(1-ease(u/.25)));
 const width=Math.min(w-55,195),x=width*.5;
 for(const side of [-1,1]){
  g.save();g.scale(side,1);
  for(let j=0;j<4;j++){
   g.save();g.translate(x+6+j*4,13-j*5);g.rotate(-.6+j*.13);
   p.path('M0 0 Q-2 -8 6 -13 Q10 -5 0 0',j%2?gold:cream,ink,.83);g.restore()
  }
  g.restore()
 }
 p.box(-x,-18,width,36,16,p.grad(-18,18,'#705127','#342718','#101d2d'),gold,1.5);
 p.box(-x+3,-15,width-6,30,14,null,'#ffe6a349',1);
 g.textAlign='center';g.textBaseline='middle';g.fillStyle='#fff4cb';g.font='800 16px system-ui,sans-serif';
 g.fillText(label,0,.5,width-40);
 p.glint(-x+14,0,6,gold);p.glint(x-14,0,6,gold);
 const pos=-x+width*ease((u-.1)/.67);
 p.glint(pos,-17,9*beat(u,.08,.25,.69,.86));g.restore()
}
function burst(p,x,y,u,n=23,blue=false){
 if(u<0||u>1)return;
 const g=p.g,color=blue?sky:gold;
 g.save();g.globalAlpha*=1-ease((u-.35)/.65);
 halo(p,x,y,36*(1-u),color,.62*(1-u));
 for(let i=0;i<n;i++){
  const a=turn*i/n+.04*sin(15*i);
  const r=(1-(1-u)**3)*(31+22*sin(i*2.57)**2);
  const X=x+r*cos(a),Y=y+r*sin(a)+u*u*30,k=clamp(u*7);
  p.line(X,Y,X-cos(a)*k*6,Y-sin(a)*k*6-4*u,i%3?color:cream,1.6*(1-u)+.3);
  if(i%3===0)p.glint(X,Y,3.9*(1-u),cream)
 }
 g.restore()
}
function clover(p,center,u){
 const g=p.g,t=beat(u,0,.19,.72,.98);
 const x=center.x,y=center.y-18-29*t+9*(1-u)*sin(u*21);
 g.save();g.translate(x,y);g.scale(t,t);g.rotate(.24*sin(15*u));
 halo(p,0,0,49,'#88f8b0',.5);
 p.path('M-1 0 Q4 19 -10 27 Q8 22 2 -1','#76c956',ink,1.1);
 for(let i=0;i<4;i++){
  g.rotate(PI/2);
  p.path('M0 1 C-18 -10 -7 -22 0 -14 C8 -23 18 -8 0 1',p.grad(-18,1,'#ccff83','#2bb870','#106742'),ink,1.1);
  p.line(0,0,0,-11,'#f9ffb7',.97);p.oval(-4,-12,1.8,1.1,cream,null)
 }
 g.restore();p.glint(x+12,y-12,7*t);
 for(let j=0;j<6;j++)p.glint(x+cos(j+u)*28,y+sin(j+u)*26,(3+2*sin(u*26+j))*t,gold)
}
function constellations(p,shape,kind,u){
 if(!shape.track)return;
 const g=p.g,goldLine=kind!=='stars',c=goldLine?gold:sky;
 const head=clamp(u/.69);
 g.save();g.globalAlpha*=beat(u,0,.045,.7,.94);
 const n=shape.n;
 for(let j=0;j<=n;j++){
  const t=j/n;if(t>head)break;
  const a=shape.track(t);
  if(j&&goldLine){
   const b=shape.track((j-1)/n);
   p.line(a.x,a.y,b.x,b.y,c+'35',6);p.line(a.x,a.y,b.x,b.y,c+'b0',1.5)
  }
  if(!goldLine||j%3===0)p.glint(a.x,a.y,3.8+1.8*sin(32*u+j*2.54),j%2?cream:c)
 }
 for(const a of shape.rails){
  const t=(u-a.when*.69)*3;
  if(t<0)continue;
  const r=beat(t,0,.21,.44,1);
  halo(p,a.x,a.y,25,r>.5?cream:gold,.27+.6*r);
  p.oval(a.x,a.y,7+16*r,7+16*r,null,c,1.4);p.glint(a.x,a.y,7+6*r)
 }
 const a=shape.track(head);
 halo(p,a.x,a.y,14,c,.72);p.glint(a.x,a.y,7,cream);g.restore()
}
function plaque(p,a,u,s){
 const {w,h}=s;
 if(a.final){
  const head=a.perfect?(a.tier>=10?'퍼펙트 · '+a.tier+'연속':awardNames.perfect):a.tier>=10?a.tier+'연속 득점':awardNames.win;
  shield(p,head,w,Math.max(30,Math.min(59,h*.083)),u)
 }
 // A single soft, warm lift. The sides brighten without bleaching the
 // player, the score or the shot controls in the middle of the frame.
 const g=p.g;
 g.save();g.globalAlpha*=beat(u,0,.18,.42,.98);
 for(const side of [-1,1]){
  g.save();g.translate(side<0?0:w,0);g.scale(-side,1);
  const fill=g.createLinearGradient(0,0,Math.min(w*.22,116),0);
  fill.addColorStop(0,'#ffc56043');fill.addColorStop(1,'#ffc56000');g.fillStyle=fill;
  g.fillRect(0,0,Math.min(w*.22,116),h);
  for(let j=0;j<24;j++){
   const q=(u*(.33+.1*sin(j))+.619*j)%1;
   const x=w*(.015+.086*sin(64*j+side*7+u*2)**2),y=h*(1-q);
   g.save();g.translate(x,y);g.rotate(sin(u*9+j)*.7);
   if(j%3)p.glint(0,0,2.7+3*sin(PI*q),j%4?gold:cream);
   else p.box(-1.4,-4,2.8,8,1,j%2?cream:gold,null);
   g.restore()
  }
  g.restore()
 }
 g.restore()
}
function compose(p,a,u,s){
 const {kind,final,first}=a,{w,h,score,head,start,sides}=s;
 const {g}=p;
 g.save();g.globalAlpha*=beat(u,0,.08,.79,.99);
 if(!final&&(first||kind==='clutch'||kind==='first'))goldFlight(p,start,score,u);
 if(!final)switch(kind){
  case 'blue':case 'gold':case 'cool':
   for(const sign of [-1,1])flame(p,head.x+sign*head.half,head.y+14,u,
    kind==='blue'||kind==='cool'&&a.tier===2,kind==='cool',sign);
   break;
  case 'perimeter':perimeter(p,sides,u);break;
  case 'spotlight':beam(p,score,u,w,h);break;
  case 'salvo':
   s.mouths.forEach((m,i)=>burst(p,m.x,m.y,(u-.034-.129*i)*2.18,27,i%2));
   for(let j=0;j<4;j++){
    const b=beat(u,.2+j*.145,.225+j*.145,.235+j*.145,.29+j*.145);
    p.glint(w*(j%2?.89:.11),head.y+24+11*(j%3),12*b);halo(p,w*(j%2?.89:.11),head.y+24+11*(j%3),35,cream,b*.8)
   }
   break;
  case 'twin':{
   const end={x:w*.5,y:mix(head.y,h*.5,.55)};
   const t=1.22*ease(u/.79);
   s.mouths.forEach((a,j)=>streak(p,arcing(a,end,j?-69:69),t,.31,j?gold:sky,4));
   burst(p,end.x,end.y,(u-.57)*2.42);break
  }
  case 'curve':case 'bank':case 'stars':constellations(p,s,kind,u);break;
  case 'clover':clover(p,{x:mix(w/2,start.x,.77),y:mix(h/2,start.y,.74)},u);break;
  case 'jump':{
   const from=s.track(0),end=s.track(1);
   streak(p,arcing(from,end,37),u*1.35,.44,sky,2.5);
   burst(p,end.x,end.y,(u-.64)*2.9,13,true);break
  }
 }
 if(final||a.ovation)plaque(p,a,u,s);
 g.restore()
}
function locations(view,a,project){
 const {innerWidth:w,innerHeight:h,document}=view;
 const rect=k=>document.getElementById(k)?.getBoundingClientRect();
 const center=(m,f)=>m?.width?{x:m.left+m.width/2,y:m.top+m.height/2}:f;
 const score=center(rect(a.owner?'right':'left'),{x:w*(a.owner?.68:.32),y:37});
 const badge=rect('runBadge'),head=center(badge,{x:w*.5,y:Math.max(40,Math.min(h*.15,80))});
 head.half=Math.min(w*.43,(badge?.width||97)*.5+12);
 const point=b=>{
  if(b&&project){
   const [x,y]=project(b);
   if(Number.isFinite(x+y)&&Math.abs(x)<100&&Math.abs(y)<100)return {x:w*(.5+x*.01),y:h*(.5+y*.01)}
  }
  return {x:w*.5,y:h*.5}
 };
 const start=point(a.point);
 const corners=[[-26,-51],[26,-51],[26,51],[-26,51],[-26,-51]].map(([x,z])=>point({x,z}));
 const sides=corners.map(p=>({x:Math.min(w-7,Math.max(7,p.x)),y:Math.min(h-9,Math.max(9,p.y))}));
 const shape={w,h,score,head,start,sides,mouths:a.skill?.mouths?.map(point)||[],rails:[]};
 if(a.skill?.path?.length>1){
  const points=a.skill.path.map(point);
  shape.track=loopPoints(points);
  let len=0;
  const pts=points.map((p,j)=>{
   if(j)len+=hypot(p.x-points[j-1].x,p.y-points[j-1].y);
   return {at:a.skill.path[j].t,len}
  });
  shape.n=Math.min(130,Math.max(6,Math.ceil(len/8)));
  shape.rails=(a.skill.rails||[]).map(m=>({...point(m),when:(pts.find(p=>p.at>=m.t)?.len||0)/Math.max(len,.01)}))
 }
 return shape
}
export function playAward(view,a,project,slow=true,light=false){
 const noop=()=>{};
 if(!a||!view?.CanvasRenderingContext2D||view.document.hidden||
  view.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return noop;
 const {innerWidth:w,innerHeight:h,document:doc}=view;
 const scale=Math.min(view.devicePixelRatio||1,light?1:2,Math.sqrt((light?460000:1450000)/(w*h)));
 const canvas=doc.createElement('canvas');
 canvas.width=Math.floor(w*scale);canvas.height=Math.floor(h*scale);
 canvas.setAttribute('aria-hidden','true');
 canvas.style.cssText='position:fixed;top:0;left:0;inset:0;width:100%;height:100%;z-index:4;pointer-events:none;margin:0;padding:0;border:none;background:transparent;overflow:hidden';
 canvas.dataset.billiard='reward';canvas.dataset.action=a.kind;
 // Keep this short-lived illustration off the table's GPU queue.
 // Chromium can stall the next shot while preparing the first 2D paths.
 const g=canvas.getContext('2d',{willReadFrequently:true});if(!g)return noop;
 g.scale(scale,scale);
 if(a.final&&canvas.showPopover)canvas.popover='manual';
 doc.body.append(canvas);
 if(a.final)try{canvas.showPopover?.()}catch{canvas.removeAttribute('popover')}
 const p=pen(g),s=locations(view,a,project),start=view.performance.now();
 let done=false,raf,last=-100;
 const length=screenTime(a.final?'win':a.ovation?'applause':a.kind==='cool'?'cool':'award',slow);
 focusArt(canvas,0);
 function stop(){
  if(done)return;
  done=true;view.cancelAnimationFrame(raf);canvas.remove();
  view.removeEventListener('pointerdown',stop,true);view.removeEventListener('keydown',stop,true);
  view.removeEventListener('pagehide',stop)
 }
 function frame(stamp){
  const u=(stamp-start)/length;
  if(done||u>=1||doc.hidden||!canvas.isConnected||Math.abs(view.innerWidth-w)>40||
     Math.abs(view.innerHeight-h)>150)return stop();
  if(u>=0&&stamp-last>=(light?44:24)){
   focusArt(canvas,clarity(u),light?0:2.8);
   g.clearRect(0,0,w,h);compose(p,a,u,s);last=stamp
  }
  raf=view.requestAnimationFrame(frame)
 }
 view.addEventListener('pointerdown',stop,true);view.addEventListener('keydown',stop,true);
 view.addEventListener('pagehide',stop);
 raf=view.requestAnimationFrame(frame);
 return stop
}
