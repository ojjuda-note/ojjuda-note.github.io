import test from 'node:test';
import assert from 'node:assert/strict';
import {contactVoices} from '../games/billiards/impact.mjs';
test('rack chatter, reserved cue, pocket headroom and immediate mute',()=>{
 const pool=contactVoices(),sources=[];let closed=0;
 for(const type of [...Array(8).fill('hit'),'cue','pot','pot','pot']){
  assert(pool.admits(type));const src={stop(){if(sources.indexOf(src)%2)this.onended();else throw Error()}};
  pool.track(src,()=>closed++);sources.push(src);
  if(sources.length>=8)assert(!pool.admits('hit'))
 }
 assert(!pool.admits('pot'));pool.stop();pool.stop();
 for(const s of sources)s.onended();
 assert.equal(closed,12);assert(pool.admits('hit'))
});
import {chargeColor,envelope} from '../games/billiards/cue-fx.mjs';
test('smooth charge color, exclusive MAX and release',()=>{
 let prev=chargeColor(0);
 for(let i=1;i<=1000;i++){
  const rgb=chargeColor(i/1000);
  for(const s of [0,8,16])assert(Math.abs(((rgb>>s)&255)-((prev>>s)&255))<=10);
  prev=rgb
 }
 assert.equal(envelope(.9999).max,false);assert(envelope(1).max);assert.equal(envelope(0).dust,0)
});
import {pocketView} from '../games/billiards/flair.mjs';
test('pocket zoom on glancing or winning pot, fade before control returns',()=>{
 const p={t:40,turn:0,cx:25,cz:50,duration:25},data={pots:[p]};
 assert(!pocketView(data,43));assert(pocketView(data,43,true));
 p.turn=3;assert.equal(pocketView(data,44).blend,1);
 assert(!pocketView(data,25));assert(!pocketView(data,65));
 p.trick=true;assert(!pocketView(data,43,true))
});
import {readFileSync} from 'node:fs';
const scene=readFileSync(new URL('../games/billiards/scene.mjs',import.meta.url),'utf8');
const shadow=Function(scene.match(/export function ballShadow[^]*?\n}/)[0].slice(7)+';return ballShadow')();
test('airborne shadow spreads and fades without crossing the pocket floor',()=>{
 for(let h=0;h<8;h+=.25){
  assert(shadow(h).opacity>shadow(h+.25).opacity);
  assert(shadow(h).scale<shadow(h+.25).scale)
 }
 assert.equal(shadow(0,.3).visible,false);
 assert(scene.indexOf('ballOrigin(b);g.translate(cast.x')<scene.indexOf('g.rotate(b.roll||0)'))
});
import {shotResult,birdCount} from '../games/billiards/reactions.mjs';
test('no-hit, scratch and actual second-player contact are distinct',()=>{
 const shot={base:{cue:1,balls:[{n:0},{n:1}]},world:true,events:[{t:'cush',b:1}]};
 assert.deepEqual(shotResult(shot),{hit:false,scratch:false});
 shot.events.push({t:'hit',a:2,b:1});assert(shotResult(shot).hit);
 assert(shotResult({...shot,events:[{t:'pocket',b:1}]}).scratch);
 assert.equal(birdCount(2),2)
});
import {audienceMood} from '../games/billiards/reactions.mjs';
test('crowd only reacts at a real event and prioritizes scratches',()=>{
 const data={pots:[{n:1},{n:2}],reel:{t:20}};
 assert.equal(audienceMood(data,19),'');assert.equal(audienceMood(data,20),'rise');
 data.pots.push({n:0});assert.equal(audienceMood(data,25),'sigh');
 assert.equal(audienceMood(data,88),'')
});
import {scoringRun} from '../games/billiards/reactions.mjs';
test('confirmed run uses turn ownership, resets on turnover and foul',()=>{
 const shot={base:{turn:0},next:{turn:0,winner:null,hand:false}};
 let r=null;for(let i=1;i<=10;i++){r=scoringRun(r,shot);assert.equal(r.count,i)}
 assert.equal(r.tier,10);shot.next.hand=true;assert.equal(scoringRun(r,shot).count,0);
 assert.equal(scoringRun(r,{base:{turn:1},scored:true,world:true}).count,1);
 assert.equal(scoringRun(r,{base:{turn:0},scored:false,world:true}).count,0)
});
import {validRecord} from '../games/billiards/reactions.mjs';
test('replay requires matching personal best, valid power and safe spin',()=>{
 const v=[1,0,.82,.2,-.4,35];
 assert.deepEqual(validRecord(JSON.stringify(v),1),v);
 assert.deepEqual(validRecord(JSON.stringify([...v,2]),1),[...v,2]);
 assert.equal(validRecord(JSON.stringify([...v,3]),1),null);
 for(const raw of ['[1,0,2,0,0,0]','[1,0,.9,0,0,0]','[1,0,1,0,0,92]','{}','[1,1e800,1,0,0,0]',JSON.stringify([2,...v.slice(1)])])assert.equal(validRecord(raw,1),null)
})
test('unchanged elevated preview reuses physics, movement and online invalidate',()=>{
 let calls=0;
 const preview=Function('guideSegments',scene.match(/let guideCache;[^]*?\n}/)[0]+';return previewGuide')(()=>++calls);
 const s={balls:[{x:0,z:1}]},read=(p=.5)=>preview(s,0,[0,0,32],p);
 assert.equal(read(),1);assert.equal(read(),1);s.balls[0].x++;
 assert.equal(read(),2);assert.equal(read(.7),3);s.online=true;
 assert.equal(read(.7),4);assert.equal(read(.7),5)
})

import {leadChange,winningBall} from '../games/billiards/reactions.mjs';
import {frictionPCM,pullVoice,tipMix} from '../games/billiards/impact.mjs';
test('only a verified point after trailing triggers a comeback, on either side',()=>{
 for(const turn of [0,1]){
  const shot={scored:true,base:{turn,carom:true,points:turn?[2,1]:[1,2],shots:4}};
  const tie={shots:5,points:[2,2]},ahead={shots:6,points:turn?[2,3]:[3,2]};
  const first=leadChange(null,shot,tie);
  assert.deepEqual(first,{leader:1-turn,comeback:false});
  Object.assign(shot.base,tie);
  assert(leadChange(first.leader,shot,ahead).comeback);
  assert(!leadChange(null,shot,ahead).comeback);
  assert(!leadChange(first.leader,{...shot,scored:false},ahead).comeback);
  assert(!leadChange(first.leader,shot,{...ahead,shots:8}).comeback);
  for(const flags of [{online:true},{carom:false}])
   assert(!leadChange(first.leader,{...shot,base:{...shot.base,...flags}},ahead).comeback)
 }
});
test('a legal finishing ball wins camera priority over a later incidental pot',()=>{
 const base={turn:1,rule:9},shot={base,next:{winner:1}};
 const p={t:15,cx:25,cz:50,duration:21,turn:0},pots=[{...p,n:9},{...p,t:38,cx:-25,n:4}];
 assert.equal(winningBall(shot),9);
 assert(pocketView({pots},17,winningBall(shot)).x>0);
 assert(!pocketView({pots},39,winningBall(shot)));
 assert(!winningBall({...shot,next:{winner:0}}));
 base.rule=8;
 assert.equal(winningBall({base,world:true,won:true}),8);
 assert(!winningBall({base,world:true,won:false}));
 assert(!winningBall({...shot,base:{...base,online:true}}))
});
test('five dry tip variants, separate miscue, no slip on horizontal draw',()=>{
 assert.equal(tipMix([0,-1,0],1,0).key,'chalk0');
 assert.equal(tipMix([0,-1,8],1,0).key,'chalk0');
 for(const rate of [44100,48000]){
  const keys=new Set(['pull0']);
  for(let i=0;i<10;i++)for(const tilt of [0,1])keys.add(tipMix([0,-1,tilt],1,i).key);
  assert.equal(keys.size,11);
  const bodies=new Set();
  for(const key of keys){
   const pcm=frictionPCM(key,rate);
   assert(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
   assert(pcm[0]===0&&pcm.at(-1)===0);
   const rms=Math.sqrt(pcm.reduce((sum,x)=>sum+x*x,0)/pcm.length);
   assert(rms>.01&&rms<.25);bodies.add(rms)
  }
  assert.equal(bodies.size,11)
 }
});
test('pull reuses one source, silences on cancel, late cleanup ignores the next pull',()=>{
 const starts=[],stops=[],levels=[],detached=[];
 const param=()=>({cancelScheduledValues(){},setTargetAtTime(x){levels.push(x)}});
 const node=()=>({frequency:param(),gain:param(),playbackRate:param(),Q:{},
  start(){starts.push(this)},stop(t){stops.push(t)},connect(dest){return dest},disconnect(){detached.push(this)}});
 const ctx={currentTime:1,state:'running',createBufferSource:node,createBiquadFilter:node,createGain:node};
 const voice=pullVoice(),update=p=>voice.update(ctx,node(),()=>({}),p);
 update(.2);const soft=levels.at(-2);update(1);assert(levels.at(-2)>soft);
 update(.25);assert.equal(starts.length,1);
 update(0);assert.equal(stops.at(-1),1.025);
 update(.65);starts[0].onended();update(.85);assert.equal(starts.length,2);
 voice.stop(true);assert.equal(detached.length,4);
 starts[1].onended();assert.equal(stops.at(-1),1.025)
});
import {comicSequence,birdMotion} from '../games/billiards/reactions.mjs';
import {rack,shoot,targets} from '../games/billiards/physics.mjs';
const X=Math.PI/2;
const cases={
 cat:[8,[[0,-1,0],[8,5,0],[1,0,37]],X,.4],
 ghost:[9,[[0,15,0],[1,0,37]],X,.3],
 turtle:[9,[[0,-4,0],[1,14,0]],X,.05],
 snail:[9,[[0,-2,15],[1,1,15]],0,.21],
 paper:[9,[[0,-1,20],[1,-10,-38]],X,1],
 net:[9,[[0,-6,12],[1,0,14.6],[2,0,9.4]],X,.14],
 fizzle:[9,[[0,10,0],[9,20,0]],0,.2],
 polish:[9,[[0,-1,0],[2,5,0],[1,0,37]],X,.4],
 crow:[9,[[0,-1,10],[1,-10,-38]],X,.2],
 seat:[9,[[0,1,10],[1,-10,-38]],X,.22,26000],
 whirl:[9,[[0,0,0],[1,-22,-45]],.288,.975]
}
function run([rule,balls,a,power,thinking=0]){
 const base={...rack(rule),shots:7,hand:false,balls:balls.map(([n,x,z])=>({n,x,z}))};
 const shot={base,byPlayer:true,power,thinking,...shoot(base,a,power),lottery:1};
 shot.scored=!!scoringRun(null,shot).count;
 return shot
}

test('comic sounds require resolved events and match real local shots without modifying them',()=>{
 for(const [name,row] of Object.entries(cases)){
  const shot=run(row),valid=targets(shot.base),before=structuredClone(shot);
  const next=comicSequence(()=>.01);
  if(name==='polish')next(shot,valid,false);
  assert.equal(next(shot,valid)?.name,name);
  assert.deepEqual(shot,before);
  for(const flag of ['demo','replay','scored','winning'])assert.equal(comicSequence(()=>0)({...shot,[flag]:true},valid),undefined);
  assert.equal(comicSequence(()=>0)({...shot,byPlayer:false},valid),undefined);
  assert.equal(comicSequence(()=>0)({...shot,base:{...shot.base,online:true}},valid),undefined);
  assert.equal(comicSequence(()=>0)(shot,valid,false),undefined)
 }
});
test('comic probabilities, player streaks and the previous five shots are respected',()=>{
 const miss=run(cases.crow),scratch=run(cases.ghost);
 const other=shot=>({...shot,base:{...shot.base,turn:1}});
 const next=comicSequence(()=>0);
 assert.equal(next(miss,[1]).birds,1);
 assert.equal(next(other(miss),[1]),undefined);
 assert.equal(next(miss,[1]).birds,2);
 assert.equal(next(other(scratch),[1]).name,'ghost');
 assert.equal(next(miss,[1]).birds,3);
 assert.equal(next(miss,[1]),undefined);
 assert.equal(next(other(miss),[1]).birds,1);
 assert.equal(next({...miss,scored:true,events:[{type:'hit',from:0,n:1}]},[1]),undefined);
 assert.equal(next(miss,[1]),undefined);
 assert.equal(next(miss,[1]).birds,2);
 for(const [name,count] of [['net',4],['whirl',4],['crow',30],['ghost',30]]){
  const q=run(cases[name]),valid=targets(q.base);
  assert.equal(Array.from({length:100},(_,i)=>comicSequence(()=>i/100)(q,valid)).filter(Boolean).length,count)
 }
});
test('only actual consecutive fouls by the same shooter trigger polishing',()=>{
 const foul=run(cases.polish),next=comicSequence(()=>0);
 assert(!next(foul,[1]));
 assert(!next({...foul,base:{...foul.base,turn:1}},[1]));
 assert.equal(next(foul,[1]).name,'polish');
 const standing={...foul,world:true,base:{...foul.base,carom:true,cue:1},
  events:[{t:'hit',a:1,b:0}],foul:true},embedded=comicSequence(()=>0);
 assert(!embedded(standing,[]));assert.equal(embedded(standing,[]).name,'polish')
});
test('third miss lands on the rail, turns, lifts off, and clears narrow screens',()=>{
 for(const w of [320,390,768]){
  const pos=t=>birdMotion(3,t,w);
  assert(pos(0).x<0);assert(pos(2.69).x>w);
  assert.equal(pos(1.3).x,pos(1.7).x);assert.equal(pos(1.3).y,52);
  assert.notEqual(pos(1.3).look,pos(1.7).look);
  assert.equal(birdMotion(2,1.3,w).settle,0)
 }
});
import {tipPoint,plume} from '../games/billiards/cue-fx.mjs';
test('chalk and cue meet the ball at the chosen offset even for elevated shots',()=>{
 const origin={x:4.8,z:-19};
 for(const angle of [0,1,-2,Math.PI])for(const lift of [0,5,45,75])for(const [side,top] of [[0,0],[.6,-.8],[-1,0],[0,1]]){
  const {x,h,z,dx,dy,dz}=tipPoint(origin,angle,[side,top,lift]);
  const a=x-origin.x,b=h-1.12,c=z-origin.z;
  assert(Math.abs(Math.hypot(a,b,c)-1.12)<1e-12);
  assert(Math.abs(Math.cos(angle)*a+Math.sin(angle)*c-side*.7)<1e-12);
  assert(Math.abs(Math.hypot(dx,dy,dz)-1)<1e-12);
  assert(a*dx+b*dy+c*dz>0);
  assert(Math.abs(b*Math.hypot(dx,dz)+dy*(a*Math.sin(angle)-c*Math.cos(angle))-.7*top)<1e-12)
 }
});
test('delayed dust follows draw, follow, masse, glancing slip and strength',()=>{
 assert.equal(plume([], .8/17,1).span,0);
 assert(plume([],1/17,1).span>0);
 const fan=(side,top,lift,p=1)=>plume([side,top,lift],.5,p);
 assert(fan(0,-1,0).rise<0&&fan(0,1,0).rise>0);
 assert(fan(-1,0,60).sweep===-fan(1,0,60).sweep);
 assert(fan(1,0,60).sweep>fan(1,0,0).sweep);
 for(const elev of [0,1,7,8,35]){
  const dust=fan(0,-1,elev),slip=tipMix([0,-1,elev],1,0).key==='slip0';
  assert.equal(Math.abs(dust.sweep)>dust.width,slip)
 }
 assert(fan(0,0,0,.1).span<fan(0,0,0).span)
});

import {matchPoint} from '../games/billiards/reactions.mjs';
test('last point uses only the shooter’s score or legal group, never a predicted combination',()=>{
 for(const turn of [0,1]){
  const s={turn,winner:null,shots:5,team:[1,2],rule:8,balls:[{n:0},{n:8},{n:turn?1:9}]};
  assert(matchPoint(s));
  for(const patch of [{online:true},{winner:0},{missionPocket:0},{team:[0,0]},{shots:0},
   {balls:[{n:8,out:true}]},{balls:[...s.balls,{n:turn?10:7}]}])assert(!matchPoint({...s,...patch}));
  const nine={...s,rule:9,balls:[{n:0},{n:3,out:true},{n:9}]};
  assert(matchPoint(nine));assert(!matchPoint({...nine,balls:[{n:3},{n:9}]}));
  const carom={...s,carom:true,points:turn?[3,4]:[4,3]};
  assert(matchPoint(carom,5));
  for(const target of [null,0,4,6,5.5])assert(!matchPoint(carom,target));
  assert(!matchPoint({...carom,online:true},5))
 }
});

import {winningStroke,victoryApplause} from '../games/billiards/reactions.mjs';
test('one victory reaction after the committed result, on either table or side',()=>{
 for(const turn of [0,1])for(const world of [false,true]){
  const shot={base:{turn,shots:6},world,scored:true,...(world?{won:true}:{next:{winner:turn}})};
  const after={shots:7,winner:world?(turn?'p2':'p1'):turn};
  assert(winningStroke(shot));assert(victoryApplause(shot,after));
  for(const patch of [{shots:6},{shots:8},{winner:null},{winner:world?(turn?'p1':'p2'):1-turn}])
   assert(!victoryApplause(shot,{...after,...patch}));
  for(const patch of [{replay:true},{demo:true},{foul:true},{lost:true},{scored:false},
    {base:{...shot.base,online:true}},{base:{...shot.base,missionPocket:0}},
    world?{won:false}:{next:{winner:1-turn}}]){
   const invalid={...shot,...patch};
   assert(!winningStroke(invalid));assert(!victoryApplause(invalid,after))
  }
  shot.cheered=true;assert(!victoryApplause(shot,after))
 }
});
