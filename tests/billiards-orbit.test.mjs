import {test} from 'node:test';
import assert from 'node:assert/strict';
import {framing,elevation,nearest} from '../games/billiards/orbit.mjs';
test('01 full orbit and pitch limits',()=>{
 for(let i=-72;i<=72;i++){
  const a=i*Math.PI/18;
  assert(Math.abs(nearest(a,0)-a)<=Math.PI+.00001);
  assert(elevation(a)>0&&elevation(a)<Math.PI/2);
 }
});
test('02 every corner stays clear of controls through a full turn',()=>{
 for(const [w,h] of [[320,568],[360,636],[412,915],[844,390],[768,1024],[1200,810],[540,540]]){
  const side=w>h&&h<=540,fw=side?(w-208)/w:.96,fh=side?.94:(h-194)/h;
  for(let i=0;i<72;i++)for(const pitch of [.315,.58,1,1.569]){
   const a=i*Math.PI/36,cam=framing(a,pitch,w/h,fw,fh);
   for(const x of [-30,30])for(const y of [-6.25,1.85])for(const z of [-55,55]){
    const along=x*Math.sin(a)+z*Math.cos(a);
    const d=Math.hypot(cam.x,cam.y,cam.z)-along*Math.cos(pitch)-y*Math.sin(pitch);
    const unit=1/(d*Math.tan(16*Math.PI/180));
    assert(Math.abs((x*Math.cos(a)-z*Math.sin(a))*unit*h/w)<=fw+.001);
    assert(Math.abs((y*Math.cos(pitch)-along*Math.sin(pitch))*unit-cam.mid)<=fh+.001)
   }
  }
 }
});
import {rack,shoot,resolve,ray,targets,legal} from '../games/billiards/physics.mjs';
function setup(x){
 const s=rack(9);s.balls=s.balls.slice(0,2);s.shots=1;
 Object.assign(s.balls[1],{x,z:19});return s;
}
test('05 thin cuts cannot accelerate the cue ball with full follow',()=>{
 const f=shoot(setup(2.18),0,.55,0,1).frames;
 const peak=Math.max(...f.slice(1,9).map((a,i)=>Math.hypot(f[i][0]-a[0],f[i][1]-a[1])*60));
 assert(peak<170,peak+' speed after grazing');
 const follow=shoot(setup(0),0,.55,0,1).frames,draw=shoot(setup(0),0,.55,0,-1).frames;
 assert(follow[8][1]<follow[4][1]&&draw[8][1]>draw[4][1])
});
test('06 first contact and rail ordering, scratches and legal re-spotting',()=>{
 const s=rack(9);s.shots=2;
 assert.deepEqual(targets(s),[1]);assert.equal(ray(s,0).hit.n,1);
 const collision={type:'hit',t:.22,n:1};
 const before=resolve(s,structuredClone(s.balls),[{type:'rail',t:.22,n:0},collision]);
 assert(before.next.hand);
 const after=resolve(s,structuredClone(s.balls),[collision,{type:'rail',t:.22,n:1}]);
 assert(!after.next.hand);
 const scratch=resolve(s,structuredClone(s.balls),[collision,{type:'pot',n:0,t:.31},{type:'pot',n:9,t:.36}]).next;
 assert(scratch.hand&&scratch.winner===null);
 assert(legal(scratch,scratch.balls[0].x,scratch.balls[0].z));
 assert(!scratch.balls.find(b=>b.n===9).out);
});
test('07 replay retains original rack and precise shot data',()=>{
 for(const mode of [8,9]){
  const s=rack(mode),copy=structuredClone(s),a=shoot(s,.04,.93,.3,-.45);
  assert.deepEqual(s,copy);assert.deepEqual(a,shoot(s,.04,.93,.3,-.45));
  assert(a.frames.every(row=>row.every(Number.isFinite)));
 }
});
import {behindCue} from '../games/billiards/orbit.mjs';
test('03 eye follows cue even at the ends and long rails',()=>{
 for(const ball of [{x:-22,z:45},{x:21,z:-46},{x:0,z:27}]){
  for(const aspect of [.46,1,2.16])for(let i=0;i<36;i++){
   const a=i*Math.PI/18,phi=behindCue(a,ball,.39,aspect,.74,.84);
   const p=framing(phi,.39,aspect,.74,.84);
   assert(Math.abs((p.x-ball.x)*Math.cos(a)+(p.z-ball.z)*Math.sin(a))<.01)
  }
 }
});

import {cueEye} from '../games/billiards/orbit.mjs';
test('shot camera is close to the cue, aligned for all directions',()=>{
 for(const ball of [{x:-23,z:-48},{x:0,z:27},{x:23,z:48}])for(let i=0;i<360;i+=5){
  const a=i*Math.PI/180,p=cueEye(ball,a);
  assert(Math.abs(Math.hypot(p.x-ball.x,p.z-ball.z)-14.8)<1e-9);
  assert(Math.abs((p.x-ball.x)*Math.cos(a)+(p.z-ball.z)*Math.sin(a))<1e-9);
  const tilt=Math.atan2(p.y-p.ty,Math.hypot(p.x-p.tx,p.z-p.tz))*180/Math.PI;
  assert(tilt>3&&tilt<8)
 }
});

import {missionRack,missionCleared,missionStages} from '../games/billiards/mission.mjs';
test('ten one-shot missions are physically achievable, including a bank',()=>{
 const solutions=[[Math.PI/2,.25],[.341566808,.35],[.8221411513490535,.45],[.138234466,.55],[-2.13621956,.65],[Math.PI/2,.25,-1],[Math.PI/2,.25,1],[Math.PI/2,.42],[2.99464696,.75],[.95957,.5]];
 assert.equal(missionStages.length,solutions.length);
 for(const [i,[a,p,top=0]] of solutions.entries()){
  const s=missionRack(i),shot=shoot(s,a,p,0,top);
  assert(missionCleared(shot,i),missionStages[i].title);
  assert(!missionCleared(shoot(s,a+Math.PI,p),i));
  assert(!missionCleared({...shot,events:[...shot.events,{type:'pot',n:0}]},i));
  assert(!missionCleared({...shot,next:{...shot.next,balls:shot.next.balls.map(b=>b.n?{...b,x:-25.6,z:0}:b)}},i));
  if(i===5||i===6)assert(!missionCleared(shoot(s,a,p),i));
  if(i===7||i===9)assert(!missionCleared({...shot,events:shot.events.map(e=>({...e,from:0}))},i));
  if(i===4||i===8)assert(!missionCleared({...shot,events:shot.events.filter(e=>e.type!=='rail')},i))
 }
});

import {clothDeceleration,shotSpeed} from '../games/billiards/physics.mjs';
test('slow rolling uses constant realistic resistance and weak shots are controllable',()=>{
 assert.equal(clothDeceleration(2),4.9);
 assert.equal(clothDeceleration(12),4.9);
 assert(Math.abs(clothDeceleration(40)-40.6)<.01);
 assert(shotSpeed(.05)<10&&shotSpeed(1)===224);
 const s={rule:9,turn:0,team:[0,0],shots:1,hand:false,winner:null,balls:[{n:0,x:0,z:10},{n:1,x:20,z:-40}]};
 const gentle=shoot(s,0,.05).frames;
 const vs=gentle.slice(1).map((b,i)=>(gentle[i][1]-b[1])*60);
 assert(vs.length>90&&vs.length<230,'weak shot slows progressively');
 assert(vs.every((v,i)=>v>=-1e-6&&(!i||v<=vs[i-1]+1e-6)));
 assert(vs.at(-1)<.2);
 assert(gentle[0][1]-gentle.at(-1)[1]<25);
 const full=shoot(rack(9),0,1);
 assert(full.frames.length<24*60+3);
 assert(full.frames.slice(-2).every((frame,i,a)=>!i||frame.every((x,j)=>Math.abs(x-a[0][j])<.02)));
});

test('local shots: short touch, half-table, one length and full break',()=>{
 const s={...rack(9),shots:1,balls:[{n:0,x:0,z:30},{n:1,x:20,z:-40}]};
 for(const [power,min,max] of [[.05,5,10],[.1,15,23],[.2,42,52],[.5,100,115],[1,310,345]]){
  const {frames}=shoot(s,0,power);
  const distance=frames.slice(1).reduce((d,f,i)=>d+Math.abs(f[1]-frames[i][1]),0);
  assert(distance>min&&distance<max,power+' travelled '+distance);
 }
 for(const rule of [8,9])assert(shoot(rack(rule),0,1).events.some(e=>e.type==='hit'));
});

test('aim guide remains finite and follows the correct cushion for parallel and inward shots',()=>{
 const s=rack(9);s.balls=[{n:0,x:25-1.12,z:0}];
 for(const a of [0,Math.PI,Math.PI*2,-Math.PI/2]){
  const q=ray(s,a);
  assert(Number.isFinite(q.x)&&Number.isFinite(q.z));
  assert(Math.hypot(q.x-s.balls[0].x,q.z-s.balls[0].z)>45);
 }
 const q=ray(s,Math.PI/2);
 assert(Math.abs(q.x-s.balls[0].x)<1e-7);
 const adjacent={...s,balls:[s.balls[0],{n:1,x:s.balls[0].x,z:-20}]};
 assert.equal(ray(adjacent,0).hit.n,1)
});
test('low-speed stop distance matches the constant deceleration reference and archived tape is preserved',()=>{
 const s={...rack(9),shots:1,hand:false,balls:[{n:0,x:10,z:40},{n:1,x:-18,z:29}]};
 for(let i=5;i<=12;i++){
  const v=shotSpeed(i/100)*.0255,ref=v*v/(2*.125),shot=shoot(s,0,i/100);
  const travel=(40-shot.frames.at(-1)[1])*.0255;
  assert.equal(shot.events.length,0);
  assert(Math.abs(travel-ref)/ref<.002)
 }
 const old=shoot(s,0,.05,0,0,0,true);
 assert(Math.abs((40-old.frames.at(-1)[1])*.0255-.1929569652777767)<1e-10)
});
