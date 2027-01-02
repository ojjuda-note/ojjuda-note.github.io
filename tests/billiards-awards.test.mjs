import test from 'node:test';
import assert from 'node:assert/strict';
import {shoot,rack} from '../games/billiards/physics.mjs';
import {scoringRun,winningBall} from '../games/billiards/reactions.mjs';
import {timeline,cinema,decorate} from '../games/billiards/flair.mjs';
import {vault,awardSequence,shotSkill,awardReel} from '../games/billiards/awards.mjs';
import {playAward} from '../games/billiards/ribbons.mjs';

function shotAt(angle,power,balls,contact=[0,0,0],shots=3){
 const base=rack(9);
 if(balls)Object.assign(base,{shots,hand:false,balls:balls.map(([n,x,z])=>({n,x,z}))});
 const shot={...shoot(base,angle,power,...contact),power,contact,base,direction:angle,byPlayer:true,lottery:.96};
 shot.scored=!!scoringRun(null,shot).count;shot.winning=winningBall(shot);
 return shot
}
function award(shot,pick=awardSequence()){
 return pick(shot,shot.next,timeline(shot),scoringRun(null,shot))
}
const obstacle=[[0,-18,0],[1,14,0],[4,-4,0],[9,10,34]];
const straight=[[0,0,25],[1,2,0],[2,-21,24],[9,17,37]];

test('an actual jump gets a side-on shot at obstacle clearance, not just because the cue was raised',()=>{
 const shot=shotAt(Math.PI/2,.8,obstacle,[0,0,45]),data=timeline(shot);
 const before=JSON.stringify(shot),result=award(shot);
 assert.equal(result.kind,'jump');
 const reel=awardReel(shot,data.reel,result);
 assert(reel.flight.t>6&&reel.flight.t<9&&reel.flight.height>2.24);
 assert.equal(reel.flight.slot,2);assert(Math.abs(reel.flight.x+4)<1e-10);
 assert(!data.reel.flight);
 for(const cut of [0,1,2]){
  const state=structuredClone(shot.base);
  cinema(state,{...shot,reel},reel.flight.t,cut,true);
  assert.equal(state.shotView.cut,cut);assert(state.flightReplay);
  assert(Number.isFinite(state.shotView.bearing))
 }
 assert.equal(JSON.stringify(shot),before);
 const noBlock=shotAt(Math.PI/2,.8,obstacle.filter(([n])=>n!==4),[0,0,45]);
 assert(noBlock.scored);assert(!vault(noBlock,100));assert.notEqual(award(noBlock)?.kind,'jump');
 assert(!vault(shot,3));
 const low=shot.frames.map(f=>Object.assign(f.slice(),{height:1}));
 assert(!vault({...shot,frames:low},100))
});
test('a massé needs measured curvature, and a jaw brush cannot earn a bank',()=>{
 const bend=shotAt(Math.PI/2-.208,.45,obstacle,[.8,0,45]);
 const arc=award(bend);
 assert.equal(arc.kind,'curve');
 assert(arc.skill.path.some(p=>p.z<-2.2));
 const flat=shotAt(Math.PI/2,.45,[[0,-8,0],[1,9,0],[2,-21,24],[9,17,37]]);
 assert(!shotSkill(flat,{...timeline(flat),impulse:{curve:true}}));
 const bank=shotAt(-2.13621956,.65,[[0,2,-34],[1,-13,-25],[9,17,37],[2,6,40]]);
 const prize=award(bank);
 assert.equal(prize.kind,'bank');
 assert.equal(prize.skill.rails.length,1);
 assert.equal(prize.skill.rails[0].x,-25);
 assert.deepEqual(prize.skill.path,timeline(bank).path.dots);
 assert.deepEqual(prize.skill.rails,timeline(bank).path.turns);
 const lip=shotAt(-.009336680954429355,1,straight);
 assert(lip.scored&&!timeline(lip).pots[0].bank);assert.equal(award(lip),undefined);
 assert.equal(award(shotAt(.046496652378903984,.45,straight)).kind,'stars')
});
test('distinct credited pots earn one live award and still replay in 3D, without changing the shot',()=>{
 for(const [shot,kind,count] of [[shotAt(.16316331904557063,1,straight),'twin',2],[shotAt(-.0169,1),'salvo',3]]){
  const snap=structuredClone(shot),data=timeline(shot),a=award(shot),t=data.reel.t+6;
  assert.equal(a.kind,kind);assert.equal(a.skill.mouths.length,count);
  const live=decorate(structuredClone(shot.base),data,t,true,false,true);
  const replay=decorate(structuredClone(shot.base),data,t,true,false);
  assert.equal(live.particles.length,0);assert(replay.particles.length>0);
  assert.deepEqual(shot,snap)
 }
 const kiss=shotAt(.000845,1);
 assert.equal(award(kiss).kind,'bank'); // two recorded rebounds outrank a kiss on the break
 assert(!shotSkill({...kiss,foul:true},timeline(kiss)))
});
test('an opponent pot is excluded even when two object balls enter a pocket',()=>{
 const base={...rack(8),shots:5,hand:false,team:[1,2],
  balls:[{n:0,x:-10,z:.25},{n:1,x:5,z:0},{n:9,x:21,z:-.5},{n:8,x:0,z:-30}]};
 const shot={base,...shoot(base,Math.PI/2,.784),scored:true};
 assert.equal(timeline(shot).pots.length,2);
 assert.notEqual(award(shot)?.kind,'twin')
});
test('a legal nine on the opening break earns a perfect finish exactly once',()=>{
 const shot=shotAt(.039,.95),pick=awardSequence();
 assert.deepEqual(timeline(shot).pots.map(p=>p.n),[5,9]);assert.equal(shot.next.winner,0);
 for(const patch of [{replay:true},{demo:true},{advised:true},{base:{...shot.base,online:true}},
    {base:{...shot.base,missionPocket:[25,50]}}])assert(!award({...shot,...patch},pick));
 assert(!pick(shot,shot.base,timeline(shot),null));
 const a=award(shot,pick);
 assert.equal(a.kind,'perfect');assert(a.final&&a.perfect);
 assert(!award({...shot},pick));
 const midway=shotAt(Math.PI/2,.48,[[0,-8,0],[9,9,0]]);
 assert.equal(award(midway).kind,'win');assert(!award(midway).perfect)
});
test('ten legal points, chasing the lead and the cold end of a run are separate from a perfect match',()=>{
 const emit=awardSequence();
 let prior,points=[0,2],i=0;
 const turn=(scored,owner,won=false)=>{
  const base={shots:i++,points,turn:owner,carom:true,balls:[]};
  points=points.slice();if(scored)points[owner]++;
  const shot={base,frames:[[]],world:true,scored,won};
  prior=scoringRun(prior,shot);
  return emit(shot,{shots:i,points,winner:won?'p1':null},{},prior)
 };
 assert.equal(turn(true,0).gap,1);
 assert.equal(turn(true,0).kind,'blue');
 assert.equal(turn(false,0).kind,'cool');
 turn(false,1);
 const results=Array.from({length:10},(_,n)=>turn(true,0,n===9));
 assert.deepEqual(results.map(a=>a?.kind),[undefined,'blue','gold',undefined,'perimeter',undefined,'spotlight',undefined,undefined,'ovation']);
 assert(results[9].ovation&&results[9].final&&!results[9].perfect)
});
test('skipping, hiding or reducing motion never leaves a full-screen award behind',()=>{
 for(const view of [{},{document:{hidden:true}},{document:{hidden:false},matchMedia:()=>({matches:true})}]){
  playAward({CanvasRenderingContext2D:class{},document:{hidden:true},...view},{kind:'gold'})()
 }
 const listeners=new Map(),canvas={style:{},dataset:{},setAttribute(){},getContext:(kind,options)=>{
  assert.equal(kind,'2d');
  assert.equal(options?.willReadFrequently,true);
  return {scale(){}}
 },remove(){this.isConnected=false}};
 const view={CanvasRenderingContext2D:class{},innerWidth:411,innerHeight:726,performance:{now:()=>0},
  document:{getElementById:()=>null,createElement:()=>canvas,body:{append(){canvas.isConnected=true}}},
  addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:k=>listeners.delete(k),
  requestAnimationFrame:()=>12,cancelAnimationFrame:k=>assert.equal(k,12)};
 for(const type of ['keydown','pointerdown','pagehide']){
  const stop=playAward(view,{kind:'first'});
  assert(canvas.isConnected);assert(canvas.style.cssText.includes('pointer-events:none'));
  listeners.get(type)();stop();assert(!canvas.isConnected);assert.equal(listeners.size,0)
 }
});
test('clover needs an actual deflection towards the pocket in both tape formats',()=>{
 for(const side of [1,-1]){
  const shot=shotAt(side*Math.PI/2,.49,[[0,-14*side,7],[1,-2*side,7],[2,6*side,9.12],[9,0,-29]]);
  assert(shot.scored&&shot.next.balls[1].out);
  const original=structuredClone(shot);
  const packed={...shot,world:true,frames:shot.frames.map(f=>f.map((n,i)=>i%3===2?+!n:(n+(i%3?50:25))*10)),
   events:shot.events.map(e=>({a:e.from,b:e.n,s:e.t*600,t:e.type==='pot'?'pocket':e.type,v:e.v*10}))};
  for(const example of [shot,packed]){
   const data=timeline(example),prize=shotSkill(example,data);
   assert.equal(prize.kind,'clover');
   assert.equal(prize.point.x,side*25.6);assert.equal(prize.point.z,0);
   const marks=data.marks.filter(m=>m.kind!=='hit'||m.from===0);
   assert(!shotSkill(example,{...data,marks}));
   const noTurn=example.frames.map(f=>{const g=f.slice();g[4]=example.world?500:0;return g});
   assert(!shotSkill({...example,frames:noTurn},data));
   assert(!shotSkill({...example,frames:example.frames.slice(0,15)},data))
  }
  assert.deepEqual(shot,original)
 }
});
test('perfect needs continuous turns, even when shot numbers are consecutive',()=>{
 for(const owner of [0,1]){
  const first={world:true,base:{turn:0,shots:0},frames:[[]]};
  const final={world:true,base:{turn:owner,shots:1},frames:[[]],won:true,scored:true};
  for(const scored of [false,true]){
   const track=awardSequence();
   track({...first,scored},{shots:1,turn:scored?0:1},{},{count:+scored});
   const prize=track(final,{shots:2,winner:owner?'p2':'p1'},{},{count:1});
   assert.equal(prize.perfect,scored?owner===0:owner===1)
  }
 }
});
