import {clarity,focusArt,screenTime} from './event-fade.mjs?v=1';
import {player} from './cast.mjs?v=2';
import {pen,ink,cream,gold,teal,ease,beat,clamp} from './ink.mjs?v=1';
import {freeLane} from './cameos.mjs?v=5';
import {matchPoint} from './reactions.mjs?v=11';
const sin=Math.sin;
const fanActions={
 tease:[],focus:['lean','talk'],nod:['rise','film','clap'],smile:[],scratch:['talk'],
 board:['rise','film','lean'],chalk:['lean','film'],applaud:['rise','clap','film'],
 lift:['clap','film','rise'],wait:['drink','talk'],watch:['drink'],yawn:[],
 relief:['lean','talk'],cheer:['clap','rise','film'],quiet:['lean','film','lean']
};
// One sideline reaction per committed turn. Failure counts belong to the
// individual player and survive the intervening opponent's turn.
export function sidelineSequence(){
 const misses=[0,0];
 const settled=new WeakSet();
 return (shot,after,{target,comeback=false,run=0,hard=false,rejected=false}={})=>{
  const base=shot?.base,owner=base?.turn;
  if(!base||![0,1].includes(owner)||base.online||after?.online||shot.replay||shot.demo||
    base.missionPocket!=null||settled.has(shot)||after?.shots!==base.shots+1)return;
  settled.add(shot);
  const other=1-owner,turn=shot.byPlayer?owner:other;
  const winner=shot.world?after.winner==='p1'?0:after.winner==='p2'?1:null:after.winner;
  const score=shot.scored&&!shot.foul&&!shot.lost;
  misses[owner]=score?0:misses[owner]+1;
  if(winner===0||winner===1)return winner===turn?'applaud':'lift';
  if(score&&comeback)return 'board';
  if(matchPoint(after,target))return 'chalk';
  if(!shot.byPlayer)return misses[owner]>=2?'scratch':undefined;
  if(score&&hard)return 'nod';
  if(score&&run>=2)return 'focus';
  if(!score&&rejected)return 'relief';
  if(!score)return 'smile'
 }
}
// A jump off the cloth is a foul too, but it is not a pocket scratch.
// The host reports ball indices. The standalone table reports numbers.
export function pocketedWhite(shot){
 const {base,world,events}=shot;
 const cue=base.cue??0;
 if(base.carom||base.missionPocket!=null||![8,9].includes(base.rule)||base.balls?.[cue]?.n!==0)return false;
 return !!events?.some(e=>world?e.t==='pocket'&&e.b===cue:e.type==='pot'&&e.n===0)
}
// A reaction is a match highlight, not a turn indicator. Classifying the
// score separately keeps the physical record untouched. Leave two clear
// strokes between cutaways and five before repeating the same gesture.
export function highlightReactions(){
 const decide=sidelineSequence(),last=new Map();
 let latest=-Infinity,announced=false;
 return (shot,after,context={})=>{
  let role=decide(shot,after,context);
  if(!role)return;
  if(role==='applaud'||role==='lift')return role;
  if(shot.lost||shot.advised||shot.dismissed)return;
  if(shot.byPlayer&&pocketedWhite(shot)){
   if(context.featured)return;
   role='tease'
  }
  else if(!shot.scored||shot.foul)return;
  else if(role==='chalk'){
   if(announced||matchPoint(shot.base,context.target))return;
   announced=true
  }else if(role==='focus'){
   if(context.run!==3)return
  }else if(role!=='board'&&role!=='nod')return;
  const index=after.shots;
  if(index-latest<=2||index-(last.get(role)??-Infinity)<=5)return;
  last.set(role,index);latest=index;
  return role
 }
}
// Ignore micro-adjustments, pauses in modal sheets and angle wrap at ±π.
// Wait until a hand has left the controls before reacting to a reversal.
export function observeAim(){
 let since,anchor,sign=0,turns=0,changed=0,watched=false,yawned=false,folded=false;
 return (start,time,angle,idle)=>{
  if(start!==since){
   since=start;anchor=angle;turns=sign=0;changed=time;watched=yawned=folded=false
  }
  if(start==null)return;
  const delta=Math.atan2(Math.sin(angle-anchor),Math.cos(angle-anchor));
  if(Math.abs(delta)>.092){
   if(sign&&Math.sign(delta)!==sign)turns++;
   sign=Math.sign(delta);anchor=angle;changed=time
  }
  if(!idle||time-changed<820)return;
  if(turns>=5&&!folded){folded=true;changed=time+3200;return 'wait'}
  if(time-start>=18000&&!watched){watched=true;changed=time+3200;return 'watch'}
  if(time-start>=36000&&!yawned){yawned=true;return 'yawn'}
 }
}
function cue(p,x,y,angle,length=58){
 const {g,line}=p;
 g.save();g.translate(x,y);g.rotate(angle);
 line(0,10,0,10-length,ink,4.6);line(0,10,0,10-length,'#f8c57a',2.3);
 line(0,10,0,-5,'#9d553e',2.5);line(0,10-length,0,12-length,teal,2.6);
 g.restore()
}
function star(p,x,y,n,u){
 for(let j=0;j<n;j++){
  const a=2*Math.PI*j/n,b=u*13;
  p.glint(x+Math.cos(a)*b,y+sin(a)*b,6*sin(Math.PI*clamp(u)),j%2?cream:gold)
 }
}
function clapping(q,u,rate=5){
 const gap=4+11*Math.abs(sin(rate*Math.PI*u));
 q.left=[-gap,10];q.right=[gap,10]
}
export function characterPose(kind,u){
 const t=beat(u,0,.24,.73,.99),nod=sin(u*5*Math.PI);
 const q={look:-.5,tilt:-.055,smile:.1,blink:beat(u,.11,.15,.165,.20),height:0,lean:0,nod:0};
 switch(kind){
  case 'focus':
   q.height=7-11*t;q.nod=.28*t;q.lean=-.22*(1-t);q.smile=-.28;q.right=[17,11];break;
  case 'smile':
   q.smile=1.1*t;q.height=10-14*t;q.tilt=-.18*t;q.blink=beat(u,.38,.44,.55,.62);
   q.left=[-18,8+10*t];q.right=[18,8+10*t];break;
  case 'nod':
   q.startled=beat(u,.05,.21,.33,.43);q.smile=.82*t;
   q.nod=.85*beat(u,.3,.36,.72,.86)*(.5+.5*Math.cos(u*27));
   q.height=-4*q.startled;q.blink=q.nod;break;
  case 'tease':{
   // Look at the pocket, cover a grin, chuckle twice and settle back.
   const cover=beat(u,.14,.32,.66,.84),laugh=beat(u,.28,.34,.62,.73);
   const bounce=sin((u-.28)*10*Math.PI)**2*laugh;
   q.look=-.8*t;q.height=4-4*t-3*bounce;q.lean=-.12*cover;
   q.tilt=-.12*t+.12*bounce;q.blink=laugh;q.smile=t+1.1*bounce;
   q.left=[-18+3*t,16-6*t];q.right=[18-14*cover,17-21*cover];
   q.handProp=({g,path},skin)=>{
    if(cover<.01)return;
    g.save();g.translate(...q.right);g.scale(cover,cover);g.rotate(-.27);
    path('M-4 2 Q-9 0 -6 -2 Q-7 -5 -4 -5 Q-3 -7 1 -5 Q6 -4 5 1 Q5 5 1 5 Q-2 5 -4 2',skin,ink,1.3);
    path('M-6 -2 L-2 -1 M-4 -4.8 L0 -3.6',null,'#8c483c',.84);g.restore()
   };break
  }
  case 'scratch':
   q.height=6*t;q.smile=-1;q.tilt=-.22*t;q.blink=beat(u,.31,.4,.6,.75);
   q.right=[17+t*(1+2*sin(u*59)),19-40*t];q.nod=.52*t;break;
  case 'board':
   q.smile=-1;q.startled=t;q.tilt=-.2*t;q.look=-1+2*beat(u,.16,.31,.6,.78);
   q.height=-3*t;q.left=[-17,18-9*t];q.right=[20,18-16*t];break;
  case 'chalk':
   q.height=3*sin(u*8);q.nod=.56*t;q.smile=-.14;q.right=[18,15];
   q.left=[-17+31*t,18-19*t+2*sin(37*u)*t];break;
  case 'applaud':
   q.smile=.7;q.nod=.3*t*(1+nod);q.height=-.9*t;clapping(q,u,6);break;
  case 'lift':
   q.right=[17+5*t,13-30*t];q.left=[-17-4*t,13-32*t];
   q.height=-t*(2+4*Math.abs(nod));q.smile=1.3*t;q.tilt=.16*t;break;
  case 'wait':
   q.height=4*t;q.lean=.17*t;q.tilt=.11;q.smile=-.6;
   q.left=[-17+26*t,18-10*t];q.right=[17-27*t,18-3*t];break;
  case 'watch':
   q.nod=.93*t;q.left=[-16+10*t,18-12*t];q.tilt=.23*t;q.look=-t;break;
  case 'yawn':
   q.blink=t;q.tilt=-.2*t;q.startled=t;q.right=[17-15*t,18-19*t];q.height=-3*t;break;
  case 'relief':
   q.blink=t;q.height=-5+10*ease(u/.51);q.smile=.55*t;q.left=[-19,14-12*t];break;
  case 'cheer':case 'clap':
   q.smile=1.2;clapping(q,u,6);q.height=-2*Math.abs(nod);break;
  case 'drink':
   q.right=[15-9*t,17-19*t];q.tilt=.24*t;q.nod=-.32*t;break;
  case 'talk':
   q.tilt=.21*t;q.look=1;q.smile=.5+.6*sin(24*u);q.right=[18,16-t*(11+6*sin(28*u))];break;
  case 'film':
   q.left=[-17+10*t,18-15*t];q.right=[17-10*t,18-15*t];q.smile=.64;break;
  case 'rise':
   q.height=10-14*t;q.startled=t;q.left=[-17-3*t,16-22*t];q.right=[17+3*t,16-22*t];break;
  case 'quiet':case 'lean':
   q.lean=-.25*t;q.height=3*t;q.nod=.37*t;q.left=[-20,20];q.right=[11,18];break
 }
 return q
}
export function perform(p,role,u,k=0,score){
 const {g,path,line,box,oval,glint}=p;
 const q=characterPose(role,u);
 const t=beat(u,0,.24,.73,.99);
 g.save();g.translate(0,q.height);
 if(role==='focus'||role==='smile')cue(p,18,11,.16,52);
 if(role==='lift')cue(p,...q.right,.96*t+.25,49);
 if(role==='chalk')cue(p,18,15,-.07,27);
 player(p,k,q);
 if(role==='chalk'){
  g.save();g.translate(...q.left);g.rotate(sin(37*u)*.5);
  box(-4,-4,8,8,1,'#46d3e0',ink,1.2);line(-2,1,2,1,cream,1.3);g.restore();
  if(t>.8)for(let j=0;j<4;j++){
   const drop=(u*4+j/4)%1;oval(21+5*sin(u*32+j)+j,-4+drop*18,1.14,1.14,'#a8ebff',null)
  }
 }
 if(role==='watch'){
  g.save();g.translate(...q.left);line(1,-3,1,5,'#43302c',5);oval(1,1,4.1,4.1,cream,ink,1.4);
  line(1,1,3,1);line(1,1,0,-1);g.restore();glint(-4,0,5*beat(u,.32,.4,.5,.61))
 }
 if(role==='tease'){
  const size=beat(u,.14,.27,.74,.87);
  if(size){
   g.save();g.translate(39,-22);g.scale(size,size);g.rotate(-.09);
   path('M-16 5 L-22 11 L-10 8 Q4 13 16 7 Q24 1 18 -8 Q10 -15 -12 -11 Q-23 -8 -16 5',cream,ink,1.55);
   // Vector laughter stays readable when the device has no Korean font.
   for(const side of [-1,1]){
    g.save();g.translate(7*side,-2+1.2*sin(30*u+side));
    line(-1.7,-5,1.7,-5,ink,1.85);line(-4.5,-2,4.5,-2,ink,1.85);
    oval(0,2.9,3.45,2.65,null,ink,1.85);
    g.restore()
   }
   g.restore()
  }
  glint(-27,-17,6*beat(u,.29,.35,.38,.48),gold);
  glint(-25,-26,4*beat(u,.42,.48,.51,.61),cream)
 }
 if(role==='scratch'||role==='board'){
  g.save();g.translate(-23,-18);g.scale(t,t);path('M0 -5 Q-9 4 0 6 Q7 7 0 -5','#a9efff',ink,1.15);g.restore()
 }
 if(role==='board'&&score){
  g.save();g.translate(39,-7);g.scale(t,t);
  box(-16,-10,32,20,4,'#102a34',gold,1.3);
  g.fillStyle=cream;g.textAlign='center';g.font='bold 11px sans-serif';g.fillText(score.join('–'),0,4,29);
  g.restore()
 }
 if(role==='lift'||role==='nod')star(p,-27,-14,3,clamp((u-.06)*2.34));
 if(role==='drink'){
  g.save();g.translate(...q.right);g.rotate(-.55*t);
  path('M-5 -5 H5 L4 6 H-4 Z','#d94b40',ink,1.3);line(-5,-5,5,-5,cream,2.3);line(0,-6,-3,-10,cream,1.45);g.restore()
 }
 if(role==='talk'){
  const a=beat(u,.16,.26,.65,.73);
  for(let j=0;j<3;j++)oval(23+j*5,-10+1.5*sin(24*u-j),2*a,2*a,cream,ink,a)
 }
 if(role==='film'){
  g.save();g.translate(0,18-16*t);
  box(-9,-5,18,10,2,'#172c42',ink,1.5);oval(4,-1,2,2,'#70d4f1',cream,.8);oval(-5,-1,1.2,1.2,'#ff796b',null);
  glint(5,-3,5*beat(u,.42,.46,.53,.65));g.restore()
 }
 if(role==='relief'||role==='yawn'){
  g.save();g.globalAlpha*=beat(u,.29,.5,.68,.84);
  for(let j=0;j<3;j++)oval(-20-j*4,-2-u*5+j*3,2.5+j,2+j,'#e2f9facc',null);g.restore()
 }
 g.restore()
}
export function paintSeats(g,scene,u,width){
 const {role,level,score,ovation}=scene,p=pen(g);
 const list=scene.actions||fanActions[role]||[],count=list.length;
 const full=84+count*40+(role==='board'?31:role==='tease'?22:0);
 const scale=Math.min(1,width/full);
 g.save();g.translate(width/2,50);g.scale(scale,scale);g.translate(-full*.5+38,0);
 g.globalAlpha*=beat(u,0,.1,.82,1);
 const show=beat(u,0,.19,.77,1);
 g.translate(0,12*(1-show));
 if(count){
  const center=role==='board'?94:65;
  for(let j=0;j<count;j++){
   const t=clamp((u-.062*j)/(.94-.045*j)),x=center+j*40;
   const stand=ovation?beat(t,.06,.34,.76,.98):0;
   p.box(x-19,2,38,25,7,j%2?'#642e46':'#32435d',ink,1.55);
   g.save();g.translate(x,2+4*(j%2)-10*stand);g.scale(.77,.77);
   perform(p,list[j],t,(level+1+j)%5);g.restore()
  }
  p.box(center-22,22,count*40+3,6,3,'#15303d',ink,1.5);
  p.line(center-20,22.5,center+count*40-20,22.5,gold,1.25)
 }
 p.base(0,31,30,.7);
 p.box(-19,5,38,23,8,'#52344a',ink,1.55);
 perform(p,role,u,level,score);
 // The raised rail covers the base of the moving figure.
 p.path('M-29 21 Q0 18 29 21 L27 28 Q0 34 -27 28 Z',p.grad(20,30,'#ba6e39','#522739','#1a2439'),ink,1.45);
 p.path('M-27 21.3 Q0 18.7 27 21.3',null,gold,1.4);
 p.path('M-4 25 L0 22.4 L4 25 L0 27.6 Z',gold,null);
 g.restore()
}

// The overlay is bounded to a small empty area. The table remains
// interactive, and a resting table needs no new 3D frames to animate it.
export function playSeats(view,scene,avoid=[],relaxed=true,light=false){
 const stopNothing=()=>{};
 if(!view?.CanvasRenderingContext2D)return stopNothing;
 const {document,innerWidth:w,innerHeight:h}=view;
 if(document.hidden||view.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return stopNothing;
 const rect=selector=>document.querySelector(selector)?.getBoundingClientRect();
 const header=rect('header'),footer=rect('footer');
 const top=Math.max(header&&header.height<h*.4?header.bottom:0,rect('#crowd:not([hidden])')?.bottom||0,
  rect('#runBadge:not([hidden])')?.bottom||0)+6;
 const bottom=footer&&footer.height<h*.44?footer.top-3:h-4;
 if(bottom-top<62)return stopNothing;
 const lane=freeLane(w,h,top,bottom,avoid,rect('dialog[open]'),true);
 if(scene.final){
  // Leave the winning player's name, score and skip action unobstructed.
  lane.w=Math.min(lane.w,Math.max(0,w-144));
  if(lane.w<84)return stopNothing;
  lane.h=Math.min(lane.h,Math.round(h*.135),Math.round(lane.w/1.88));
  lane.x=10;lane.y=Math.round(h-lane.h-Math.max(9,h*.016))
 }
 const doc=view.document,el=doc.createElement('canvas');
 el.dataset.billiard='sideline';el.dataset.action=scene.role;el.setAttribute('aria-hidden','true');
 const d=Math.min(view.devicePixelRatio||1,light?1.25:2);
 el.width=Math.round(lane.w*d);el.height=Math.round(lane.h*d);
 el.style.cssText='position:fixed;inset:auto;left:'+lane.x+'px;top:'+lane.y+'px;margin:0;padding:0;border:none;width:'+lane.w+'px;height:'+lane.h+'px;pointer-events:none;background:transparent;z-index:5';
 // Keep this short-lived illustration off the table's GPU queue.
 // Chromium can stall the next shot while preparing the first 2D paths.
 const g=el.getContext('2d',{willReadFrequently:true});if(!g)return stopNothing;
 const scale=el.height/96,width=el.width/scale;
 g.scale(scale,scale);
 if(scene.final&&el.showPopover)el.popover='manual';
 doc.body.append(el);
 if(scene.final)try{el.showPopover?.()}catch{el.removeAttribute('popover')}
 const length=screenTime(scene.final?'win':scene.ovation?'applause':'seats',relaxed);
 focusArt(el,0);
 const start=view.performance.now();
 let stopped=false,raf=0,last=-100;
 function stop(){
  if(stopped)return;
  stopped=true;view.cancelAnimationFrame(raf);el.remove();
  view.removeEventListener('pointerdown',stop,true);view.removeEventListener('keydown',stop,true);
  view.removeEventListener('pagehide',stop)
 }
 function frame(now){
  const u=(now-start)/length;
  if(u>=1||stopped||doc.hidden||!el.isConnected||Math.abs(view.innerWidth-w)>40||Math.abs(view.innerHeight-h)>165)return stop();
  if(u>=0&&now-last>=(light?41:25)){
   focusArt(el,clarity(u),light?1.6:4);
   g.clearRect(0,0,width,96);paintSeats(g,scene,u,width);last=now
  }
  raf=view.requestAnimationFrame(frame)
 }
 view.addEventListener('pointerdown',stop,true);view.addEventListener('keydown',stop,true);
 view.addEventListener('pagehide',stop);
 raf=view.requestAnimationFrame(frame);
 return stop
}

// Keep only the active local run. The original frames stay immutable and
// no replay state or result is written to the match or to saved games.
export function scoringCuts(previous,shot,after,reel){
 const {base,world,frames,events,power,contact,direction}=shot;
 const owner=base.turn,other=1-owner;
 if(!world||base.online||after.online||!base.carom||shot.replay||shot.demo||
    !shot.scored||shot.foul||shot.lost||after.shots!==base.shots+1||
    !Number.isFinite(reel?.t)||!base.points||!after.points||
    after.points[owner]!==base.points[owner]+1||after.points[other]!==base.points[other]||
    (after.winner==null?after.turn!==owner:!shot.won||after.winner!==(owner?'p2':'p1')))return [];
 const prior=previous.at(-1)?.base;
 const cuts=prior?.turn===owner&&prior.shots+1===base.shots&&
  prior.points[owner]+1===base.points[owner]&&prior.points[other]===base.points[other]?previous:[];
 const begin=Math.max(reel.begin,Math.floor(reel.t)-20);
 const finish=Math.min(reel.finish,Math.ceil(reel.t)+13);
 if(!(begin<=reel.t&&reel.t<finish)||cuts.length>=10)return [];
 const end=(cuts.at(-1)?.end??0)+finish-begin;
 return [...cuts,{base,world,frames,events,power,contact,direction,scored:true,reel:{begin,finish},end}]
}

// A transparent layer follows the projected table. No frame reads or WebGL
// redraws are needed while the player is deciding on the next shot.
export function runLight(view,count,score,project,origin,slow){
 const doc=view.document,w=view.innerWidth,h=view.innerHeight;
 const stopNone=()=>{};
 if(![0,1,2,3,5,7].includes(count)||!score||!project||!view.Element?.prototype.animate||!w||!h||doc.hidden||
   view.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return stopNone;
 const rect=score.getBoundingClientRect(),cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
 const point=({x,z})=>{
  const [u,v]=project({x,z});
  return [w*(.5+u*.01),h*(.5+v*.01)]
 };
 const layer=doc.createElement('div'),ns='http://www.w3.org/2000/svg';
 layer.dataset.runLight=String(count);layer.setAttribute('aria-hidden','true');
 layer.style.cssText='position:fixed;inset:0;overflow:hidden;pointer-events:none';
 function node(tag,parent,attrs){
  const el=doc.createElementNS(ns,tag);
  for(const [name,value] of Object.entries(attrs))el.setAttribute(name,value);
  parent.append(el);return el
 }
 const svg=node('svg',layer,{width:w,height:h,fill:'none'});
 const duration=screenTime('run',slow);
 const blue=count===2,color=blue?'#43bcff':'#ffae32',hot=blue?'#cdffff':'#fff7bf';
 const track=(d,span)=>{
  const line=node('path',svg,{d,pathLength:100,stroke:color,'stroke-width':5,'stroke-linecap':'round','stroke-dasharray':span+' 100'});
  const core=node('path',svg,{d,pathLength:100,stroke:hot,'stroke-width':2,'stroke-linecap':'round','stroke-dasharray':span*.48+' 100'});
  for(const part of [line,core])part.animate([{strokeDashoffset:span},{strokeDashoffset:-100}],{duration:duration*.92,easing:count===1?'ease-in-out':'linear',fill:'both'})
 };
 if(count===1){
  const [x,y]=point(origin);
  if(!Number.isFinite(x+y))return stopNone;
  track('M'+x+','+y+' Q'+cx+','+(.64*y+.36*cy)+' '+cx+','+cy,14)
 }else if(count===5){
  const vertices=[[-26,-51],[26,-51],[26,51],[-26,51]].map(([x,z])=>point({x,z}));
  if(!vertices.flat().every(Number.isFinite))return stopNone;
  track('M'+vertices.join(' L')+' Z',24)
 }else if(count===7){
  const r=Math.min(110,rect.width*.9);
  const grad=node('radialGradient',svg,{id:'runHalo'});
  node('stop',grad,{offset:0,'stop-color':hot,'stop-opacity':.62});
  node('stop',grad,{offset:1,'stop-color':color,'stop-opacity':0});
  node('ellipse',svg,{cx,cy,rx:r,ry:72,fill:'url(#runHalo)'});
  for(const side of [-1,1]){
   const x=cx+side*r;
   node('path',svg,{d:'M'+x+' 0 L'+(cx-r*.48)+' '+(cy+28)+' h'+r*.96+' Z',fill:hot,opacity:.13})
  }
 }else if(count===2||count===3){
  const center=node('g',svg,{transform:'translate('+cx+' '+cy+')'});
  for(const side of [-1,1]){
   const flame=node('g',center,{transform:'translate('+side*Math.min(46,rect.width*.42)+' 12) scale('+side+' 1)'});
   const plume=node('path',flame,{d:'M0 3C-12 0-8-9-5-16Q-5-10-1-9C4-15-4-20 4-31C3-19 13-17 7-8L11-12Q13 0 0 3',fill:color});
   node('path',flame,{d:'M0 2Q-6-2 2-14Q3-9 5-6Q7 0 0 2',fill:hot});
   plume.animate([{transform:'scaleY(.68) skewX(-6deg)'},{transform:'scaleY(1) skewX(4deg)'}],{duration:duration/8,direction:'alternate',iterations:8,easing:'ease-in-out'})
  }
 };
 if(count!==5){
  for(let i=0;i<6;i++){
   const side=i%2?1:-1,x=cx+side*Math.min(rect.width*.42,24+i*3);
   const dot=node('circle',svg,{cx:x,cy:cy+9,r:i%3+.9,fill:i%3?hot:color});
   const rise=count===0?-13:-24-i*5;
   dot.animate([{opacity:0},{opacity:1,offset:.2},{opacity:0,transform:'translate('+side*(5+i)+'px,'+rise+'px)'}],
    {duration:duration*.46,delay:duration*((count===1?.52:.04)+i*(count===1?.003:.073)),fill:'both'})
  }
 }
 doc.body.append(layer);
 const envelope=layer.animate([{opacity:0},{opacity:1,offset:.24},{opacity:1,offset:.74},{opacity:0}],{duration:count?duration:duration*.76});
 const stop=()=>{layer.remove();view.removeEventListener('resize',stop)};
 view.addEventListener('resize',stop);envelope.onfinish=stop;
 return stop
}
