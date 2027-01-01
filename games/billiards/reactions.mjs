import {holes,targets} from './physics.mjs?v=3d31';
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
 if((event.count??data.pots.length)>=2)return 'rise';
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
// Match a sound to a resolved stroke. These tests never affect the ruling.
// Coordinates in the embedded tape are ten times the standalone table units.
function throughGap(shot,ci){
 const {frames,world,base}=shot,k=ci*3,scale=world?.1:1;
 const diameter=world?2.2:2.24;
 for(let i=1;i<frames.length;i++){
  const a=frames[i-1],b=frames[i];
  if(a.height||b.height||(world?!a[k+2]||!b[k+2]:a[k+2]||b[k+2]))continue;
  const dx=(b[k]-a[k])*scale,dz=(b[k+1]-a[k+1])*scale;
  const len=Math.hypot(dx,dz);
  if(len<.01)continue;
  let left=false,right=false;
  for(let n=0;n<base.balls.length;n++){
   if(n===ci||base.balls[n].out)continue;
   const j=n*3;
   if(world?!a[j+2]||!b[j+2]:a[j+2]||b[j+2])continue;
   const x=(a[j]-a[k])*scale,z=(a[j+1]-a[k+1])*scale;
   const along=(dx*x+dz*z)/len,across=(dx*z-dz*x)/len;
   if(along<-.35||along>len+.35||Math.abs(across)<diameter||Math.abs(across)>diameter+.65)continue;
   if(across<0)left=true;else right=true;
   if(left&&right)return true
  }
 }
 return false
}
function nearFinish(base,valid){
 if(base.carom||base.missionPocket||valid.length!==1||valid[0]!==base.rule)return false;
 const ball=base.balls.find(b=>b.n===base.rule&&!b.out),cue=base.balls[0];
 if(!ball)return false;
 const x=ball.x-cue.x,z=ball.z-cue.z,d=Math.hypot(x,z);
 if(d>14||d<2)return false;
 return [[25,50],[-25,50],[25,-50],[-25,-50],[25.6,0],[-25.6,0]].some(([px,pz])=>{
  const u=px-ball.x,v=pz-ball.z,r=Math.hypot(u,v);
  return r>0&&r<10&&x*u+z*v>.95*d*r
 })
}
// A gift requires a legal change of turn and a clear short shot for
// the incoming player. Never infer one from a score or a ball in hand.
export function giftShot(shot,after=shot.next){
 if(!after||shot.base.carom||shot.base.online||shot.foul||shot.demo||shot.scored||
   after.turn!==1-shot.base.turn||after.hand||after.winner!==null||!after.balls?.length||
   after.shots!==shot.base.shots+1||![8,9].includes(after.rule))return false;
 const cue=after.balls[0],valid=targets(after),diameter=after.embedded?2.2:2.24;
 if(cue.out)return false;
 const clear=(x,z,X,Z,target)=>{
  const dx=X-x,dz=Z-z,d2=dx*dx+dz*dz;
  if(d2<.0001)return false;
  for(const b of after.balls){
   if(b.out||b===target||b===cue)continue;
   const t=Math.min(1,Math.max(0,((b.x-x)*dx+(b.z-z)*dz)/d2));
   if(Math.hypot(b.x-x-t*dx,b.z-z-t*dz)<diameter+.12)return false
  }
  return true
 };
 return after.balls.some(b=>{
  if(b.out||!valid.includes(b.n))return false;
  const dx=b.x-cue.x,dz=b.z-cue.z,d=Math.hypot(dx,dz);
  if(d<diameter+.4||d>17)return false;
  return holes.some(([x,z])=>{
   const vx=x-b.x,vz=z-b.z,r=Math.hypot(vx,vz);
   return r>1.2&&r<13&&dx*vx+dz*vz>.973*r*d&&clear(b.x,b.z,x,z,b)&&
    clear(cue.x,cue.z,b.x-diameter*vx/r,b.z-diameter*vz/r,b)
  })
 })
}
function comicKind(shot,result,valid,repeat,context){

 const {base,frames,events,world,power}=shot,ci=base.cue||0,k=ci*3;
 const pots=events.filter(e=>world?e.t==='pocket':e.type==='pot').map(e=>world?base.balls[e.b].n:e.n);
 if(!base.carom&&base.rule===8&&pots.includes(8)&&!valid.includes(8)&&
   (world?shot.lost:shot.next?.winner===1-base.turn))return 'cat';
 if(result.scratch)return pots.length===1&&pots[0]===0?'ghost':'';
 if(repeat&&result.hit)return 'polish';
 if(shot.thinking>=25000)return 'seat';
 if(nearFinish(base,valid))return 'fizzle';
 if(context?.reject)return 'boo';
 if(!result.hit){
  const rails=events.filter(e=>world?e.t==='cush'&&e.b===ci:e.type==='rail'&&e.n===0);
  const a=frames[0],b=frames.at(-1);
  if(rails.length>=3&&Math.hypot(a[k]-b[k],a[k+1]-b[k+1])*(world?.1:1)<2.2){
   // Exclude rebounds straight back and forth along one axis.
   const scale=world?.1:1;
   if(frames.some(f=>Math.abs(f[k]-a[k])*scale>12)&&
      frames.some(f=>Math.abs(f[k+1]-a[k+1])*scale>22))return 'whirl'
  }
  if(throughGap(shot,ci))return 'net';
  if(power<=.12&&!rails.length)return 'turtle';
  const cue=base.balls[ci];
  if(base.balls.some((b,i)=>i!==ci&&!b.out&&(base.carom||valid.includes(b.n))&&
    Math.hypot(cue.x-b.x,cue.z-b.z)<5))return 'snail';
  if(power>=.94&&rails.length>=2)return 'paper';
  return 'crow'
 }
 if(!shot.foul&&giftShot(shot,context?.after))return 'bow';
 return power>=.94&&events.filter(e=>world?e.t==='cush':e.type==='rail').length>=3?'paper':''
}

// Per-player streaks, shared scene cooldown. Count skipped shots, but don't
// consume a scene when its probability check fails or effects are disabled.
export function comicSequence(random=Math.random){
 const last=new Map(),fouls=[false,false],streak=[0,0];
 let turn=0;
 return (shot,valid,allowed=true,context)=>{
  if(!shot?.byPlayer||shot.base.online||shot.demo||shot.replay)return;
  const result=shotResult(shot),owner=shot.base.turn;
  const foul=shot.world?!!shot.foul:!!shot.next?.hand;
  const repeat=foul&&fouls[owner];
  fouls[owner]=foul;
  turn++;
  const birds=streak[owner]=result.hit||result.scratch?0:Math.min(3,streak[owner]+1);
  if(!allowed||shot.scored||shot.winning||shot.won)return;
  const chance=random();
  if(chance>=.3)return;
  const name=comicKind(shot,result,valid,repeat,context);
  if(!name||((name==='net'||name==='whirl'||name==='boo')&&chance>=.04))return;
  const key=name==='crow'?name+birds:name;
  if(turn-(last.get(key)??-6)<=5)return;
  last.set(key,turn);
  return {name,birds:name==='crow'?birds:0}
 }
}
export function birdMotion(misses,t,w,corner){
 const sit=misses>=3;
 const smooth=v=>{v=Math.min(1,Math.max(0,v));return v*v*(3-2*v)};
 const settle=sit?smooth((t-.55)/.45)*(1-smooth((t-1.83)/.44)):0;
 const perch=corner??Math.max(74,w-86);
 const x=sit?-36+(perch+36)*smooth(t/1.05)+(w+36-perch)*smooth((t-1.96)/.77):
  -34+(w+(misses===2?166:79))*t/2.72;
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
export function paintBirds(g,misses,t,w,corner){
 const {x,y,look,settle}=birdMotion(misses,t,w,corner);
 if(settle>0){
  g.save();g.globalAlpha=.78*settle;g.fillStyle='#c89e63';
  g.beginPath();
  if(corner!=null){g.fillStyle='#1020377f';g.ellipse(x,64,17,2.4,0,0,7)}
  else g.roundRect(x-22,64,42,3,1);
  g.fill();g.restore()
 }
 for(let i=0;i<3;i++){
  g.fillStyle='#fff4ce';g.shadowColor='#0e1929';g.shadowBlur=3;
  g.globalAlpha=Math.max(0,Math.min(1,(t-.28-i*.2)*6,(2.54-i*.13-t)*5));
  g.beginPath();g.arc(Math.min(x-45,w-65)-13*i,y+5+Math.sin(t*5-i)*2,3,0,7);g.fill()
 }
 g.globalAlpha=1;g.shadowBlur=0;bird(g,x,y,t,look,settle);
 if(birdCount(misses)===2)bird(g,x-96,y+6,t+.17,look);
 return misses===2?x-48:x
}

export function validRecord(raw,count){
 try{
  const v=JSON.parse(raw);
  if(!Array.isArray(v)||(v.length!==6&&!(v.length===7&&v[6]===2))||!v.every(Number.isFinite))return null;
  const [n,a,p,x,y,h]=v;
  return n===count&&n>0&&Number.isSafeInteger(n)&&p>0&&p<=1&&Math.abs(x)<=1&&Math.abs(y)<=1&&h>=0&&h<=90?v:null
 }catch{return null}
}

// Presentation only. Never predict the outcome of combinations or a break.
export function matchPoint(s,target){
 if(!s||s.online||s.winner!==null||s.missionPocket!=null||![0,1].includes(s.turn))return false;
 if(s.carom)return Number.isSafeInteger(target)&&target>0&&s.points?.[s.turn]===target-1;
 if(!(s.shots>0))return false;
 const live=s.balls.filter(b=>b.n&&!b.out);
 if(s.rule===9)return live.length===1&&live[0].n===9;
 const group=s.team?.[s.turn];
 return s.rule===8&&(group===1||group===2)&&live.some(b=>b.n===8)&&
  !live.some(b=>b.n!==8&&(b.n<8?1:2)===group)
}

// Hold the reaction until the winning stroke has finished. In the embedded
// table the winner is a seat name, while standalone pool uses a player index.
export function winningStroke(shot){
 const {base}=shot;
 if(!shot.scored||shot.foul||shot.lost||shot.replay||shot.demo||base.online||
    base.missionPocket!=null||![0,1].includes(base.turn))return false;
 return shot.world?shot.won===true:shot.next?.winner===base.turn
}
export function victoryApplause(shot,after){
 if(!winningStroke(shot)||shot.cheered||after?.shots!==shot.base.shots+1)return false;
 const player=shot.base.turn;
 return after.winner===(shot.world?(player?'p2':'p1'):player)
}
