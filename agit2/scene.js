// Articulated rooftop cast. Each texture island has its own joint and motion curve.
import {chime} from './ambience.js';
const frames={"nighttail":[1,1,67,93,224,602],"nightbody":[72,1,128,203,130,506],"nighthead":[204,1,89,79,154,448],"nightarm":[297,1,73,70,136,522],"cattail":[374,1,107,140,815,846],"catbody":[485,1,254,353,589,768],"catpaw":[743,1,110,189,726,696],"catsleeve":[857,1,157,140,568,824],"catface":[1018,1,206,215,566,640],"rabbitbody":[1,358,235,237,253,758],"bunnyhigh":[240,358,68,178,341,546],"bunnyleft":[312,358,153,182,212,599],"bunnyface":[469,358,181,173,317,685],"bunnyarm":[654,358,174,158,298,843],"duckbody":[832,358,255,213,27,943],"duckface":[1,599,234,184,63,809],"duckcup":[239,599,174,191,121,949],"duckfoot":[417,599,125,123,177,1080],"duckback":[546,599,114,95,216,1059]};
const particles=Array.from({length:62},(_,i)=>[(129*i+67)%941,(339*i+29)%1450,.47+(i%9)*.15]);
const texture=new Image(); texture.src='./cast.webp';
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const pref='ojjuda.roof.stage.v1';
let settings={motion:!reduce.matches,rain:false};
try{settings={...settings,...JSON.parse(localStorage.getItem(pref))}}catch{}
let frameId=0,last=0,elapsed=0,act='',since=0,scene=null,ctx=null,paused=true,transition,loader;
export const stagePrefs=()=>({...settings});
export function adjustStage(patch){
 settings={...settings,...patch};
 try{localStorage.setItem(pref,JSON.stringify(settings))}catch{}
 refresh();
}
function sprite(id){
 const [x,y,w,h,a,b]=frames[id];
 ctx.drawImage(texture,x,y,w,h,a,b,w,h);
}
function joint(x,y,angle,body){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.translate(-x,-y);
 if(typeof body==='string')sprite(body);else body();
 ctx.restore();
}
function point(x,y,r,color){
 ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
}
function glint(x,y,r,alpha,color='255,178,73'){
 const halo=ctx.createRadialGradient(x,y,0,x,y,r);
 halo.addColorStop(0,'rgba('+color+','+alpha+')');halo.addColorStop(1,'rgba('+color+',0)');
 ctx.fillStyle=halo;ctx.fillRect(x-r,y-r,r*2,r*2);
}
function blink(at,period,eyes){
 const f=at%period;if(f>.17)return;
 const close=Math.sin(f/.17*Math.PI);
 for(const [x,y,r,ang,tone] of eyes)joint(x,y,ang,()=>{
  ctx.beginPath();ctx.ellipse(x,y,r*1.14,r*.79,0,0,Math.PI*2);ctx.clip();
  const yy=y+r*(1.61*close-.8);
  ctx.fillStyle=tone;ctx.fillRect(x-1.2*r,y-r,2.4*r,yy-y+r);
  ctx.beginPath();ctx.moveTo(x-r,yy);ctx.quadraticCurveTo(x,yy-r*.5,x+r,yy);
  ctx.strokeStyle='#401f16';ctx.lineWidth=r*.15;ctx.stroke();
 });
}
const {sin,cos,PI}=Math;
function render(t){
 const c=ctx,dt=t-since;
 c.clearRect(0,0,941,1672);
 const pulse=k=>act===k&&dt<.7?sin(Math.max(dt,0)*PI/.7):0;
 // Rooftop bulbs, cabinet screens, tiny moving lights on the bridge.
 for(const [i,x,y] of [[0,223,199],[1,434,382],[2,531,411],[3,629,410],[4,770,353],[5,585,1007]])
  glint(x,y,53+i*4,.15+.075*cos(i+t*2));
 for(let i=0;i<6;i++){
  const u=(i/6+t*.042)%1;
  point(349+u*243,290+u*35,1.55,i%2?'#ffc78e':'white');
 }
 glint(123,500,76,.20+.1*cos(t*3),'60,167,255');
 glint(236,473,60,.17+.07*sin(t*3),'255,73,42');
 for(let i=0;i<4;i++)point(101+i*8,465+(t*46+i*16)%51,2+i%2,'#9ee4ff');
 for(const [x,y,r] of particles){
  if(y>315)continue;
  c.globalAlpha=.38+.3*sin(t*r*2.4+x);point(x,y,r*.91,'#ffecb3');
 }
 c.globalAlpha=1;
 if(settings.rain){
  c.strokeStyle='rgba(189,222,255,.4)';c.lineWidth=1.3;c.beginPath();
  for(const [x,y,r] of particles){
   const v=(y+t*390*r)%1550,u=(x-v*.12+941)%941;c.moveTo(u,v);c.lineTo(u-2,v+16);
  }c.stroke();
 }
 const play=pulse('arcade');
 joint(237,611,.14*sin(t*2)+.06*cos(t*3.9),'nighttail');
 sprite('nightbody');
 joint(196,517,.054*sin(t*3.1)-play*.14,'nighthead');
 joint(194,542,.08*sin(t*7)+.12*play,'nightarm');
 const wave=pulse('cat'),nod=pulse('bunny'),sip=pulse('duck');
 joint(844,953,.095*sin(t*2.6),'cattail');
 sprite('catbody');
 joint(747,837,.11*sin(t*3.1)+(.17+.16*cos(t*1.25))*sin(t*5.8)+.31*wave*sin(dt*16),'catpaw');
 joint(654,889,.028*sin(t*2.5),'catsleeve');
 joint(676,825,.048*sin(t*1.9)-wave*.11,()=>{
  sprite('catface');
  blink(t+.6,4.15,[[623,760,17,-.27,'#e6a04e'],[692,738,18,-.38,'#e7aa63']]);
 });
 sprite('rabbitbody');
 joint(400,826,.045*sin(t*2.3)+nod*.105,()=>{
  joint(384,711,.075*cos(t*2.6)+.13*nod,'bunnyhigh');
  joint(347,735,.06*sin(t*2.8)+.09*sin(t*4)*nod,'bunnyleft');
  sprite('bunnyface');
  blink(t+1.8,3.87,[[399,781,20,-.2,'#edd2b6'],[454,762,13,-.43,'#e3bcac']]);
 });
 joint(340,888,.043*sin(t*2.2)+.033*nod,'bunnyarm');
 joint(241,1096,.08*sin(3.6*t),'duckback');
 sprite('duckbody');
 joint(210,1127,.12*cos(3.6*t),'duckfoot');
 const drink=Math.pow(Math.max(0,sin(t*.97-1)),7);
 joint(173,952,.056*cos(t*2)+drink*.08+sip*.09,()=>{
  sprite('duckface');blink(t+1.2,3.51,[[214,887,17,-.28,'#f3b959']]);
 });
 joint(157,1034,-.025*sin(t*2)-drink*.32-sip*.24,'duckcup');
 for(const [x,y,r] of particles){
  if(x%4!==0||y<500)continue;
  const a=(1+sin(t*1.75+y))*.32,X=x+sin(t*.6+y)*15,Y=y+cos(t*.53+x)*27;
  if(a<.14)continue;
  glint(X,Y,11,a);point(X,Y,r,'rgba(255,235,143,'+a+')');
 }
 if(dt<.72&&act){
  const [x,y]=({cat:[786,699],duck:[225,840],bunny:[393,698],arcade:[128,463],go:[728,466],plan:[505,987]})[act]||[560,1022];
  c.globalAlpha=Math.max(0,1-dt/.72);
  for(let i=0;i<12;i++){const q=i*PI/6,d=dt*(145+i%3*50);point(x+cos(q)*d,y+sin(q)*d-60*dt,4,'#ffdc82')}
  c.globalAlpha=1;
 }
}
function tick(now){
 if(paused)return;
 if(!last||now-last>=1000/30-1){
  elapsed+=last?Math.min((now-last)/1000,.065):0;last=now;render(elapsed)
 }
 frameId=requestAnimationFrame(tick);
}
function refresh(){
 cancelAnimationFrame(frameId);last=0;paused=true;
 if(!scene?.isConnected||document.hidden||!ctx||!texture.naturalWidth)return;
 if(!settings.motion||document.querySelector('dialog[open]'))render(elapsed);
 else{paused=false;frameId=requestAnimationFrame(tick)}
}
document.addEventListener('visibilitychange',refresh);
window.addEventListener('pageshow',refresh);
window.addEventListener('pagehide',()=>{cancelAnimationFrame(frameId);last=0});
new MutationObserver(refresh).observe(document.querySelector('dialog'),{attributes:true,attributeFilter:['open']});
export function detach(){
 clearTimeout(transition);clearTimeout(loader);scene=null;ctx=null;refresh();
}
export function mount(el,select){
 detach();scene=el;
 const canvas=el.querySelector('canvas');
 ctx=canvas.getContext('2d');
 const ready=()=>{if(scene!==el)return;refresh();el.classList.add('ready')};
 if(texture.complete&&texture.naturalWidth)ready();
 else texture.addEventListener('load',ready,{once:true});
 loader=setTimeout(()=>{if(scene===el&&!el.classList.contains('ready')){el.classList.add('simple');el.querySelector('.say').textContent='모임 열기'}},6000);
 el.onclick=e=>{
  const hit=e.target.closest('[data-zone]');if(!hit||!el.contains(hit))return;
  clearTimeout(transition);
  act=hit.dataset.zone;since=elapsed;chime(act);
  if(settings.motion){
   hit.animate([{background:'rgba(255,191,99,.18)'},{background:'transparent'}],{duration:300});
  }
  transition=setTimeout(()=>{if(scene===el)select(hit.dataset.zone)},settings.motion?({cat:420,duck:380,bunny:370,arcade:270}[act]||160):0);
 };
}

