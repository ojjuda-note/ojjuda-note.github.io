// Only resolved, player-controlled strokes can trigger a reaction.
export function shotResult(shot){
 const cue=shot.base.cue||0,number=shot.base.balls[cue].n;
 const hit=shot.events.some(e=>shot.world?e.t==='hit'&&(e.a===cue||e.b===cue):
  e.type==='hit'&&(e.from===number||e.n===number));
 const scratch=shot.events.some(e=>shot.world?(e.t==='off'||e.t==='pocket')&&e.b===cue:
  (e.type==='off'||e.type==='pot')&&e.n===number);
 return {hit,scratch}
}
export function audienceMood(data,t){
 const event=data.reel;
 if(!event||t<event.t||t>=event.t+68)return '';
 if(data.pots.some(p=>p.n===0))return 'sigh';
 if(data.scored===false)return '';
 if(data.pots.length>=2)return 'rise';
 if(event.title)return 'clap';
 return ''
}
export function scoringRun(prev,shot){
 const owner=shot.base.turn;
 const won=shot.world?shot.scored:shot.next?.winner===owner||
  (shot.next?.winner===null&&shot.next.turn===owner&&!shot.next.hand);
 const count=won?(prev?.owner===owner?prev.count+1:1):0;
 const tier=[10,7,5,3,2,1].find(n=>n<=count)||0;
 return {owner,count,tier}
}
// A tie preserves the last outright leader, including across a turn change.
// Never infer a lead from the number of balls potted in pool.
export function leadChange(lastLeader,shot,after){
 const {base,scored}=shot,owner=base.turn,other=1-owner;
 const before=base.points,points=after?.points;
 const valid=a=>Array.isArray(a)&&a.length===2&&a.every(n=>Number.isSafeInteger(n)&&n>=0);
 if(!base.carom||base.online||!valid(before)||!valid(points)||after.shots!==base.shots+1)
  return {leader:null,comeback:false};
 const previous=before[0]===before[1]?lastLeader:Number(before[1]>before[0]);
 const tie=points[0]===points[1];
 const leader=tie?previous:Number(points[1]>points[0]);
 const gained=scored&&points[owner]===before[owner]+1&&points[other]===before[other];
 return {leader,comeback:!!gained&&!tie&&previous===other&&leader===owner}
}
export function winningBall(shot){
 const {base}=shot;
 if(base.carom||base.online||shot.demo)return;
 if(shot.world?shot.won:shot.next?.winner===base.turn)return base.rule
}
export function birdCount(misses){return misses===2?2:1}
// No random timer: each missed turn is attributed to its shooter. Keep
// variations separate so the same gag cannot recur within five shots.
export function missSequence(){
 const streak=[0,0],last=new Map();
 let turn=0;
 return (owner,{hit,scratch})=>{
  turn++;
  if(hit||scratch){streak[owner]=0;return 0}
  const scene=Math.min(3,++streak[owner]);
  if(turn-(last.get(scene)??-6)<=5)return 0;
  last.set(scene,turn);
  return scene
 }
}
export function birdMotion(misses,t,w){
 const sit=misses>=3;
 const smooth=v=>{v=Math.min(1,Math.max(0,v));return v*v*(3-2*v)};
 const settle=sit?smooth((t-.55)/.45)*(1-smooth((t-1.83)/.44)):0;
 const perch=Math.max(74,w-86);
 const x=sit?-36+(perch+36)*smooth(t/1.05)+(w+36-perch)*smooth((t-1.96)/.77):
  -34+(w+155)*t/2.72;
 const y=40+3*Math.sin(t*5)*(1-settle)+settle*12;
 const look=sit?settle*(.66+.42*Math.sin(8*t)):Math.max(0,1-Math.abs(t-1.35)*3);
 return {x,y,look,settle}
}
function bird(g,x,y,t,look,settle=0){
 g.save();g.translate(x,y);
 if(settle>0){
  g.save();g.globalAlpha=settle;g.strokeStyle='#171d2c';g.lineWidth=2;
  for(const u of [-4,3]){
   g.beginPath();g.moveTo(u,4);g.lineTo(u,12);g.lineTo(u+5,12);g.stroke()
  }
  g.restore()
 }
 const flap=Math.sin(t*10),bend=Math.sin(t*10-.83);
 function shape(d,color){g.fillStyle=color;g.fill(new Path2D(d))}
 function wing(side){
  g.save();g.scale(side*(1-.42*settle),1-.7*settle);g.rotate(-.62*side*settle);
  const elbow=-7-12*flap,tip=elbow-5-13*bend;
  g.beginPath();g.moveTo(-4,2);
  g.quadraticCurveTo(0,elbow,9,elbow);
  g.quadraticCurveTo(4,elbow-3,-14,tip);
  for(let i=0;i<5;i++){
   g.lineTo(-19-i*1.2,tip+i*2.1);
   g.lineTo(-9-i*1.4,tip+3+i*2)
  }
  g.lineTo(-12,1);g.closePath();g.fillStyle=side===1?'#252c46':'#384461';g.fill();
  g.strokeStyle='#7787ac';g.lineWidth=.65;g.stroke();g.restore()
 }
 wing(-1);
 shape('M-10 -3 L-32 2 L-29 4 L-32 6 L-12 6 Z','#101626');
 shape('M-19 1 Q-4 -10 12 -5 L15 2 Q6 14 -19 1','#141b2c');
 g.save();g.translate(12,-5);g.rotate(look*.55);
 shape('M-7 4 Q-10 -9 1 -9 Q11 -9 10 2 Q8 9 -5 8 Z','#151b2a');
 shape('M7 -3 Q19 -3 21 2 L8 3 Z','#30394b');
 g.fillStyle='#fff8d5';g.beginPath();g.arc(4,-2,2.5,0,7);g.fill();
 g.fillStyle='#121728';g.beginPath();g.arc(5,-2+look,1.25,0,7);g.fill();
 g.restore();wing(1);g.restore()
}
export function flyBy(misses,view,call){
 if(!view?.CanvasRenderingContext2D)return ()=>{};
 const {document,innerWidth,devicePixelRatio,performance}=view;
 const el=document.createElement('canvas');
 el.setAttribute('aria-hidden','true');el.dataset.billiard='miss';
 el.style.cssText='position:fixed;inset:5px 0 auto;margin:0;padding:0;border:none;pointer-events:none;width:100vw;height:80px;background:transparent;z-index:9999';
 const w=innerWidth,d=Math.min(devicePixelRatio||1,2);
 el.width=Math.ceil(w*d);el.height=80*d;
 const g=el.getContext('2d');
 if(!g)return ()=>{};
 g.scale(d,d);
 if(el.showPopover)el.popover='manual';
 document.body.append(el);
 try{el.showPopover?.()}catch{el.removeAttribute('popover')}
 let raf,start=performance.now(),called=false;
 const stop=()=>{view.cancelAnimationFrame(raf);el.remove()};
 function tick(now){
  const t=(now-start)/1000-.3;
  if(document.hidden||t>=2.7)return stop();
  g.clearRect(0,0,w,80);
  if(t>=0){
   const {x,y,look,settle}=birdMotion(misses,t,w);
   if(!called&&t>=1.26&&t<1.66){called=true;call?.(misses)}
   if(settle>0){
    g.save();g.globalAlpha=.78*settle;g.fillStyle='#c89e63';
    g.beginPath();g.roundRect(x-22,64,42,3,1);g.fill();g.restore()
   }
   for(let i=0;i<3;i++){
    g.fillStyle='#fff4ce';g.shadowColor='#0e1929';g.shadowBlur=3;
    g.globalAlpha=Math.max(0,Math.min(1,(t-.28-i*.2)*6,(2.54-i*.13-t)*5));
    g.beginPath();g.arc(x-45-13*i,y+5+Math.sin(t*5-i)*2,3,0,7);g.fill()
   }
   g.globalAlpha=1;g.shadowBlur=0;bird(g,x,y,t,look,settle);
   if(birdCount(misses)===2)bird(g,x-96,y+6,t+.17,look)
  }
  raf=view.requestAnimationFrame(tick)
 }
 raf=view.requestAnimationFrame(tick);
 return stop
}

export function validRecord(raw,count){
 try{
  const v=JSON.parse(raw);
  if(!Array.isArray(v)||(v.length!==6&&!(v.length===7&&v[6]===2))||!v.every(Number.isFinite))return null;
  const [n,a,p,x,y,h]=v;
  return n===count&&n>0&&Number.isSafeInteger(n)&&p>0&&p<=1&&Math.abs(x)<=1&&Math.abs(y)<=1&&h>=0&&h<=90?v:null
 }catch{return null}
}
