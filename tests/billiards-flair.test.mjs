import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {timeline,decorate,cinema} from '../games/billiards/flair.mjs';
import {shoot} from '../games/billiards/physics.mjs';
import {missionRack,missionCleared,examples} from '../games/billiards/mission.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const club=read('games/billiards/club.mjs');
const advice=Function('examples',club.slice(club.indexOf('function adviceFor('),club.indexOf('function invite('))+';return adviceFor')(examples);
test('both sides of the 50% suggestion for every mission use the real shot solver',()=>{
 for(let i=0;i<10;i++)for(const roll of [.49999,.5]){
  const base=missionRack(i),{aim,power,top}=advice(i,roll);
  const shot=shoot(base,aim,power/100,0,top);
  assert(shot.events.some(e=>e.type==='hit'));
  assert.equal(missionCleared(shot,i),roll<.5);
  assert.deepEqual(base,missionRack(i))
 }
});
const shotAt=i=>{
 const [a,p,y]=examples[i],base=missionRack(i);
 return {base,lottery:.18,...shoot(base,a,p/100,0,y)}
};
test('frame diagnostics count active drag updates once and discard skipped draws',()=>{
 const canvas={},power={},points=new Map([[4,{}]]),drag={pointerId:5},disc={id:'disc',hasPointerCapture:id=>id===6};
 let time=0;
 const run=Function('points','drag','canvas','power','now',
  "const panel={},document={},addEventListener=()=>{};"+
  club.slice(club.indexOf('const samples=[],timings=[];'),club.indexOf('function displayStats('))+
  ';return {trackInput,finishInputFrame,timings,percentile}')(points,drag,canvas,power,()=>time);
 const move=(target,id,buttons=1,isTrusted=true)=>run.trackInput({type:'pointermove',target,pointerId:id,buttons,isTrusted});
 move(canvas,3);move(power,4);move(disc,6,0);move(disc,3);move(canvas,4,1,false);
 run.finishInputFrame(true);assert.deepEqual(run.timings,[]);
 move(canvas,4);time=10;move(canvas,4);time=15;run.finishInputFrame(true);
 move(power,5);time=21;run.finishInputFrame(true);
 move(disc,6);time=24;run.finishInputFrame(true);
 move(power,5);time=60;run.finishInputFrame(false);time=90;run.finishInputFrame(true);
 assert.deepEqual(run.timings,[15,6,3]);
 for(let i=1;i<=100;i++){move(canvas,4);time+=i;run.finishInputFrame(true)}
 assert.equal(run.timings.length,100);assert.equal(run.percentile(run.timings),95)
});
test('pocket feedback follows the drop once without camera, replay or score side effects',()=>{
 const host={},document={},calls=[];
 const pulse=Function('host','document','feedback','haptics',
  club.slice(club.indexOf('function pocketFeedback('),club.indexOf('function sceneSound('))+';return pocketFeedback');
 const play=pulse(host,document,p=>calls.push(p),true);
 const shot={...shotAt(0),byPlayer:true},data=timeline(shot),pot=data.pots[0];
 const drop=pot.t+pot.duration*.68;
 const before=JSON.stringify([shot.base,shot.events,shot.frames]);
 play(shot,data.pots,drop-.01);assert.deepEqual(calls,[]);
 for(const t of [drop,drop+.1,drop+3,drop+6,drop])play(shot,data.pots,t);
 assert.deepEqual(calls,[.18]);
 assert.equal(JSON.stringify([shot.base,shot.events,shot.frames]),before);
 const pair=[{...pot,t:pot.t+3},{...pot,t:pot.t+15}];
 play(shot,pair,drop+3);play(shot,pair,drop+15);assert.deepEqual(calls,[.18,.18]);
 const fresh=()=>({base:{},byPlayer:true});
 for(const flags of [{replay:true},{byPlayer:false},{demo:true},{practice:true},{paused:0},{dismissed:true},{base:{online:true}}]){
  play({...fresh(),...flags},data.pots,drop)
 }
 for(const flag of ['online','watching']){
  host[flag]=true;play(fresh(),data.pots,drop);host[flag]=false
 }
 document.hidden=true;play(fresh(),data.pots,drop);document.hidden=false;
 pulse(host,document,p=>calls.push(p),false)(fresh(),data.pots,drop);
 play(fresh(),data.pots,drop+6);
 for(const trick of ['void','ufo'])play(fresh(),[{...pot,trick,length:100}],pot.t+17);
 assert.deepEqual(calls,[.18,.18]);
 for(const kind of ['curl','winner']){
  const scene={...fresh(),scene:{kind}};
  play(scene,data.pots,drop+1);play(scene,data.pots,drop+2)
 }
 assert.deepEqual(calls,[.18,.18,.18,.18]);
 assert.doesNotMatch(club.slice(club.indexOf('function sceneSound('),club.indexOf("const fx=$('flair')")),/feedback\(/)
});
test('the last ball finishes sinking before the result and rewind reproduces debris',()=>{
 const shot=shotAt(0),data=timeline(shot),p=data.pots[0];
 assert(data.end>shot.frames.length&&p.burst&&Math.abs(p.turn)<.01);
 const sample=(q,on=true,reduce=false)=>decorate(structuredClone(shot.base),data,p.t+p.duration*q,on,reduce);
 const a=sample(.8);assert(a.balls[1].out&&a.particles.length===26&&a.flares.length);
 assert.equal(sample(.8,false).particles.length,0);
 assert.equal(sample(.8,true,true).particles.length,0);
 assert(!sample(.4).balls[1].out);
 assert.deepEqual(sample(.8),a);
 assert(sample(1,false).balls[1].out);
 assert.equal(sample(4).particles.length,0);
 assert.equal(shot.base.balls[1].out,undefined)
});
test('oblique bank curls, one meteor shower only',()=>{
 const shot=shotAt(4),data=timeline(shot),p=data.pots[0];
 assert(Math.abs(p.turn)>1&&!p.burst);
 const sample=t=>decorate(structuredClone(shot.base),data,t,true,false);
 const b=sample(p.t+p.duration*.5).balls[1];
 assert(Math.abs(b.roll)>.5&&b.drop>.2&&!b.out);
 assert.equal(data.accent,"meteor");assert.equal(data.sparks.length,0);
 assert.equal(timeline(shotAt(0)).sparks.length,0)
});
test('embedded 8-ball resolves the painted number and the matching pocket on the mixed rack',()=>{
 const html=read('world.html');
 const {init,sim}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {init:nn,sim:ta}')();
 const st=init('pool8',5),base={balls:st.balls.map(b=>({n:b.id}))};
 const r=sim(st,{v:2600,dx:0,dy:-1,top:0,side:0},true,true);
 const data=timeline({base,world:true,...r}),e=r.events.find(e=>e.t==='pocket');
 assert.notEqual(st.balls[e.b].id,e.b);assert.equal(data.pots[0].n,st.balls[e.b].id);
 assert.equal(data.sparks.length,0);
 const s=decorate(structuredClone(base),data,data.pots[0].t+1,true,false);
 assert(s.balls[e.b].drop>0)
});
test('rare gags, blackout on reduced motion, final frames and scoring independent of effects',()=>{
 for(const [stage,lottery,expected] of [[0,.03,'chick'],[0,.13,'ripple'],[4,.02,'ufo'],[4,.3,'crowd'],[4,.8,''],[-1,.01,'void']]){
  const shot=stage<0?{base:missionRack(0),...shoot(missionRack(0),5*Math.PI/180,.9)}:shotAt(stage);
  const before=JSON.stringify([shot.next,shot.events]);
  const d=timeline({...shot,lottery}),p=d.pots[0];
  assert.equal(d.accent,expected);assert.equal(d.sparks.length,0);
  const time=p.t+p.length*.45;
  for(const [enabled,reduce] of [[true,false],[false,false],[true,true]]){
   const at=()=>decorate(structuredClone(shot.base),d,time,enabled,reduce);
   const v=at();assert.deepEqual(v,at());
   assert.equal(v.tricks?.[0]?.kind,enabled&&!reduce?p.trick:undefined);
   if(!enabled||reduce)assert.equal(v.particles.length,0);
   assert(v.particles.length<=80)
  }
  assert(d.end>=p.t+p.length);
  assert.equal(JSON.stringify([shot.next,shot.events]),before)
 }
});
test('rare pocket scenes share a four-percent slot and reuse the decision on replay',()=>{
 for(const [stage,name] of [[0,'chick'],[4,'ufo'],[-1,'void']]){
  const base=missionRack(0),raw=stage<0?{base,...shoot(base,5*Math.PI/180,.9)}:shotAt(stage);
  const before=JSON.stringify([raw.events,raw.next]);
  let hits=0;
  for(let i=0;i<100;i++){
   const shot={...raw,frames:raw.frames.slice(),lottery:i/100},data=timeline(shot);
   const rare=['chick','ufo','void'].includes(data.accent);
   assert.equal(rare,i<4);
   if(rare){hits++;assert.equal(data.accent,name)}
   assert.equal(timeline({...shot,replay:true,lottery:1}).accent,data.accent);
   assert.equal(data.pots.filter(p=>p.trick).length,rare?1:0)
  }
  assert.equal(hits,4);
  assert.equal(JSON.stringify([raw.events,raw.next]),before)
 }
});
test('five full intervening shots before another live draw, with replays excluded',()=>{
 const arrange=Function('timeline','missionCleared',
  "const $=()=>({}),arcade=true,followed=false,reducedFX=null,table={flat:true},mission=true,missionIndex=0,Math={random:()=>.01,max:globalThis.Math.max};let quiet=0;"+
  club.slice(club.indexOf('function arrange('),club.indexOf('function hit('))+';return arrange')(timeline,missionCleared);
 const accents=[];
 for(let i=0;i<7;i++){
  const shot=arrange(shotAt(0));
  accents.push(timeline(shot).accent);
  assert.equal(timeline({...shot,replay:true}).accent,accents[i]);
  assert.equal(shot.scored,true)
 }
 assert.deepEqual(accents,['chick','','','','','','chick'])
});
for(const kind of ['carom3','carom4'])test(kind+' legal score gates all four variations, no decoration on a miss or foul',()=>{
 const html=read('world.html');
 const {init,sim,judge}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {init:nn,sim:ta,judge:ea}')();
 const st=init(kind,5),base={carom:true,cue:0,balls:st.balls.map(b=>({n:b.id}))};
 const three=kind==='carom3',a=three?153*Math.PI/180:26*2.399963;
 const r=sim(st,{v:three?2180:2600,dx:Math.sin(a),dy:-Math.cos(a),top:three?0:.6,side:three?0:.6},true,true);
 const verdict=judge(st,r);assert.equal(verdict.st.score.p1,1);
 for(const [lottery,name] of [[.02,'fire'],[.15,'spark'],[.26,three?'lightning':'rings'],[.35,'crowd'],[.55,'']]){
  for(const scored of [true,false]){
   const d=timeline({...r,frames:r.frames.slice(),base,lottery,scored,world:true});
   assert.equal(d.accent,scored?name:'');
   const t=d.reel.t+(['fire','lightning'].includes(name)?-6:4);
   const f=r.frames[Math.floor(t)];
   const s={balls:base.balls.map(({n},j)=>({n,x:f[j*3]/10-25,z:f[j*3+1]/10-50}))};
   const v=decorate(s,d,t,true,false);
   assert.equal(v.particles.some(p=>p.flame),scored&&name==="fire");
   assert.equal(v.flares.some(p=>p.ember),scored&&["fire","lightning"].includes(name));
   assert(v.particles.every(p=>Number.isFinite(p.x+p.y+p.z+p.angle+p.size)));
   assert.equal(v.particles.length>0,scored&&!!name&&name!=='crowd');
   assert(v.particles.length<=80)
  }
 }
 assert.deepEqual(judge(st,r),verdict)
});
test('camera follows the same path after seeking, in either frame encoding',()=>{
 for(let i=0;i<10;i++){
  const shot=shotAt(i),data=timeline(shot),r=data.reel;
  assert(r);
  const other={...shot,world:true,frames:shot.frames.map(f=>Array.from(f,(v,j)=>j%3===2?+!v:(v+(j%3?50:25))*10))};
  Object.assign(timeline(other),{reel:r,pots:data.pots});
  for(let cut=0;cut<3;cut++){
   let prev;
   for(let t=r.begin;t<r.finish;t+=.5){
    const view=source=>{
     const state=structuredClone(shot.base);
     cinema(state,source,t,cut,false);
     return state.shotView
    };
    const a=view(shot),b=view(other);
    assert(Number.isFinite(a.x+a.z+a.bearing));
    assert(Math.hypot(a.x-b.x,a.z-b.z)<1e-5);
    assert.deepEqual(view(shot),a);
    if(prev){
     assert(a.phase>=prev.phase);
     assert(Math.abs(a.bearing-prev.bearing)<.1);
     assert(Math.hypot(a.x-prev.x,a.z-prev.z)<4)
    }
    prev=a
   }
  }
 }
});
import {winningBall} from '../games/billiards/reactions.mjs';
import {rack} from '../games/billiards/physics.mjs';
for(const [power,archived,minFrames] of [[.8,true,300],[.784,false,300],[.8,false,240]])
test('three cuts follow 9 before the late 1 at '+power+' archived='+archived,()=>{
 const base={...rack(9),shots:7,hand:false,balls:[{n:0,x:-10,z:.25},{n:1,x:5,z:0},{n:9,x:21,z:-.5}]};
 const shot={...shoot(base,Math.PI/2,power,0,0,0,archived),base,lottery:0};
 const before=structuredClone(shot.next);
 shot.winning=winningBall(shot);
 assert.equal(shot.winning,9);
 const {pots,reel,accent,end}=timeline(shot);
 assert.deepEqual(pots.map(p=>p.n),[9,1]);
 assert(pots[1].t-pots[0].t>minFrames);
 assert.equal(reel.n,9);assert.equal(reel.t,pots[0].t);
 assert.equal(accent,'');assert(end>=pots[1].t+pots[1].duration);
 for(let cut=0;cut<3;cut++){
  const state=structuredClone(base);
  cinema(state,shot,reel.t,cut,false);
  assert.equal(state.shotView.cut,cut);assert(state.shotView.x>20)
 }
 assert.deepEqual(shot.next,before)
});

import {scoringRun,audienceMood} from '../games/billiards/reactions.mjs';
test('an early eight or wrong first ball can sink without earning the success effects',()=>{
 const arrange=Function('timeline','winningBall','missionCleared','scoringRun','mission','missionIndex',
  "const $=()=>({}),arcade=true,followed=false,reducedFX=null,table={flat:true},Math={random:()=>.01,max:globalThis.Math.max};let quiet=0;"+
  club.slice(club.indexOf('function arrange('),club.indexOf('function hit('))+';return arrange');
 for(const [rule,n,valid] of [[8,8,false],[9,9,false],[9,2,false],[8,1,true],[9,1,true]]){
  const base={...rack(rule),shots:7,hand:false,balls:[{n:0,x:-1,z:0},{n,x:5,z:0},{n:n===1?rule:1,x:0,z:37}]};
  const shot={...shoot(base,Math.PI/2,.4),base},before=structuredClone(shot.next);
  const result=arrange(timeline,winningBall,missionCleared,scoringRun,false,0)(shot);
  const data=timeline(result);
  assert.equal(data.scored,valid);
  assert.equal(data.accent,valid?'chick':'');
  assert.equal(data.reel.n,n);
  assert.deepEqual(result.next,before)
 }
 for(const [stage,expected] of [[0,true],[1,false]]){
  const trial=arrange(timeline,winningBall,missionCleared,scoringRun,true,stage)(shotAt(0));
  assert.equal(trial.scored,expected);
  assert.equal(timeline(trial).accent,expected?'chick':'')
 }
 const data={reel:{t:12,title:'combo'},pots:[{n:7},{n:9}],scored:false};
 assert.equal(audienceMood(data,12),'');
 data.pots.push({n:0});assert.equal(audienceMood(data,12),'sigh')
});

import {finishTime,pocketView} from '../games/billiards/flair.mjs';
test('the winning ball gets one smooth approach after contact, never before or during wind-up',()=>{
 for(const power of [.4,.65,1]){
  const base={...rack(9),shots:7,hand:false,balls:[{n:0,x:-1,z:0},{n:9,x:5,z:0}]};
  const shot={...shoot(base,Math.PI/2,power),base,scored:true,winning:9};
  const before=JSON.stringify(shot),data=timeline(shot),{finish,pots,end}=data;
  const first=shot.events[0].t*60;
  assert.equal(shot.next.winner,0);assert.equal(pots[0].t,finish.at);
  assert(finish.track>=first&&finish.start>=finish.track&&finish.span<=14);
  assert.equal(pocketView(data,0,9,base.balls),undefined);
  assert.equal(pocketView(data,first,9,base.balls),undefined);
  const following=pocketView(data,finish.at-3,9,[{n:9,x:17,z:0}]);
  assert(following.x<25.6*.94&&following.x>17&&following.blend>0);
  assert.equal(pocketView(data,end,9,base.balls),undefined);
  assert.equal(finishTime(first,finish),first);
  let last=0,min=1,entries=0;
  for(let i=1;i<=16*(end+16);i++){
   const t=finishTime(i/16,finish),rate=(t-last)*16;
   if(t>=finish.at&&last<finish.at)entries++;
   assert(rate>=.2499&&rate<=1.0001);min=Math.min(min,rate);last=t
  }
  assert(min<.251);assert.equal(entries,1);
  assert.equal(finishTime(end+finish.span,finish),end);
  assert.equal(JSON.stringify(shot),before);
  for(const patch of [{scored:false},{winning:undefined},{base:{...base,online:true}},{events:shot.events.slice(1)}]){
   const clean=timeline({...shot,...patch,frames:shot.frames.slice()});
   assert(!clean.finish);assert.equal(finishTime(14,clean.finish),14)
  }
 }
});
test('winning combination follows the nine before a later incidental one',()=>{
 const base={...rack(9),shots:7,hand:false,balls:[{n:0,x:-10,z:.25},{n:1,x:5,z:0},{n:9,x:21,z:-.5}]};
 const shot={...shoot(base,Math.PI/2,.8),base,scored:true,winning:9};
 const {finish,pots}=timeline(shot);
 assert.equal(finish.at,pots[0].t);
 assert.equal(finish.track,shot.events.find(e=>e.type==='hit'&&e.n===9).t*60);
 assert.equal(finishTime(pots[1].t+finish.span,finish),pots[1].t)
});

test('the final credited ball triggers two merging trails or three ordered bursts, even on a seek',()=>{
 for(const [count,dir,power,side,top,x,expected] of [
  [2,.0072,.76,0,0,0,[3,2]],
  [3,.007638508072122931,.9188954314915464,.44971133954823017,.41437565139494836,-.7967631043866277,[6,8,4]]
 ]){
  const base=rack(9);base.balls[0].x=x;
  const raw=shoot(base,dir,power,side,top);
  const copy=structuredClone(raw);
  assert(scoringRun(null,{base,...raw}).count);
  for(const relaxed of [false,true]){
   const data=timeline({base,...raw,frames:raw.frames.slice(),relaxed,scored:true,lottery:.01});
   const at=data.reel.t,span=Math.min(38*data.pace,data.end-at);
   const frame=(q,on=true,reduced=false)=>decorate(structuredClone(base),data,at+span*q,on,reduced);
   assert.deepEqual(data.multi.map(p=>p.n),expected);
   assert.equal(data.reel.count,count);
   assert.equal(data.reel.title,count===2?'한 번에 두 공!':'한 번에 세 공!');
   assert.equal(audienceMood(data,at-.01),'');assert.equal(audienceMood(data,at),'rise');
   assert.equal(data.accent,count===2?'twin':'salvo');
   assert.equal(frame(-.01).particles.length,0);assert.equal(frame(1.01).particles.length,0);
   const mid=frame(.43);
   assert.deepEqual(frame(.43),mid);
   assert.equal(frame(.43,false).particles.length,0);assert.equal(frame(.43,true,true).particles.length,0);
   if(count===2){
    assert(mid.particles.some(p=>p.light===1)&&mid.particles.some(p=>p.light===3));
    assert.equal(mid.flares.length,0);assert.equal(frame(.6).flares.length,1)
   }else{
    assert.equal(mid.particles.length,48);assert.equal(frame(.05).particles.length,16);
    assert.equal(frame(.22).particles.length,32)
   }
   for(let i=0;i<100;i++){
    const f=frame(i/100);
    assert(f.particles.length<=48&&f.flares.length<=2);
    assert(f.particles.every(p=>Number.isFinite(p.x+p.y+p.z+p.angle+p.size)&&p.size>=0))
   }
   for(const patch of [{scored:false},{foul:true},{lost:true},{base:{...base,online:true}},{demo:true}]){
    const d=timeline({base,...raw,scored:true,frames:raw.frames.slice(),...patch});
    assert(!['twin','salvo'].includes(d.accent));
    assert.equal(d.end,data.end)
   }
  }
  assert.deepEqual(raw,copy)
 }
});
test('in eight ball, a rival ball cannot earn a second cheer or take the scoring highlight',()=>{
 for(const [own,other] of [[1,9],[9,1]])for(const turn of [0,1])for(const reverse of [true,false]){
  const group=own<8?1:2;
  const base={...rack(8),shots:5,hand:false,turn,team:turn?[3-group,group]:[group,3-group],
   balls:[{n:0,x:-10,z:.25},{n:reverse?other:own,x:5,z:0},{n:reverse?own:other,x:21,z:-.5},{n:8,x:0,z:-30}]};
  const raw=shoot(base,Math.PI/2,.784);
  const scored=scoringRun(null,{base,...raw}).count>0;
  const d=timeline({base,...raw,scored,lottery:.77});
  assert.equal(scored,!reverse);
  assert.equal(d.pots.length,2);
  assert.equal(d.reel.count,reverse?0:1);
  assert.equal(audienceMood(d,d.reel.t),'');
  assert.equal(d.multi,null);
  if(scored)assert.equal(d.reel.n,own);
  const open=timeline({base:{...base,team:[0,0]},...raw,frames:raw.frames.slice(),scored:true});
  assert.equal(open.reel.count,1);assert.equal(open.reel.n,open.pots[0].n)
 }
});
test('embedded breaks count painted numbers and preserve the original verdict',()=>{
 const html=read('world.html');
 const {init,sim,judge}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {init:nn,sim:ta,judge:ea}')();
 const st=init('pool8',5),a=35*.0012;
 const raw=sim(st,{dx:Math.sin(a),dy:-Math.cos(a),v:2240,side:0,top:0},true,true);
 const verdict=judge(st,raw);
 const base={rule:8,shots:0,team:[0,0],turn:0,balls:st.balls.map(b=>({n:b.id}))};
 const d=timeline({world:true,base,...raw,scored:verdict.keep});
 assert.deepEqual(d.multi.map(p=>p.n),[13,6]);
 assert.equal(d.accent,'twin');assert.equal(d.reel.count,2);
 assert.deepEqual(judge(st,raw),verdict)
});

test('a long cue approach, object bank and cue-first kick trace the correct leg only after success',()=>{
 for(const [i,kind] of [[1,null],[3,'long'],[4,'bank'],[8,'bank']]){
  const shot={...shotAt(i),scored:true,lottery:.01};
  assert(missionCleared(shot,i));
  const before=JSON.stringify(shot),d=timeline(shot);
  assert.equal(d.pots[0].bank,i===4);
  assert.equal(d.path?.kind??null,kind);
  if(kind){
   const {dots,turns}=d.path,t=d.reel.t,span=Math.min(d.end-t,44);
   assert.deepEqual([...new Set(dots.map(p=>p.n))],[0,1]);
   assert.equal(turns.length,i===3?0:1);
   if(i===4)assert.equal(turns[0].x,-25);
   if(i===8)assert.equal(turns[0].z,50);
   for(const p of dots){
    const f=shot.frames[p.t],k=3*p.n;
    assert.equal(p.x,f[k]);assert.equal(p.z,f[k+1])
   }
   const draw=(q,on=true,reduce=false)=>decorate(structuredClone(shot.base),d,t+span*q,on,reduce);
   const sample=draw(.74);
   assert(sample.pathLight&&sample.particles.length>4);
   assert.deepEqual(draw(.74),sample);
   assert.equal(draw(-.01).particles.length,0);
   assert.equal(draw(1).particles.length,0);
   assert.equal(draw(.74,false).particles.length,0);
   assert.equal(draw(.74,true,true).particles.length,0);
   assert.deepEqual(draw(.74),sample);
   for(const patch of [{scored:false},{lost:true},{foul:true},{winning:1},{base:{...shot.base,online:true}},{demo:true}]){
    const other=timeline({...shot,...patch,frames:shot.frames.slice()});
    assert(!other.path)
   }
  }
  assert.equal(JSON.stringify(shot),before)
 }
});

test('a real two-rail eight-ball pot lights the painted five in order, including its soft bounce',()=>{
 const html=read('world.html');
 const {init,sim,judge}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {init:nn,sim:ta,judge:ea}')();
 const st=init('pool8'),a=.0012*39;
 const raw=sim(st,{dx:Math.sin(a),dy:-Math.cos(a),v:2600,side:0,top:0},true,false),verdict=judge(st,raw);
 const base={rule:8,shots:0,turn:0,team:[0,0],balls:st.balls.map(b=>({n:b.id}))};
 const d=timeline({world:true,base,...raw,scored:verdict.keep});
 assert.equal(d.path.kind,'bank');assert.equal(d.reel.n,5);
 const slot=st.balls.findIndex(b=>b.id===5);
 assert.notEqual(slot,5);
 assert.deepEqual(d.path.turns.map(m=>m.t),raw.events.filter(e=>e.b===slot&&e.t==='cush').map(e=>e.railTurn?.t??e.s/10));
 assert.equal(d.path.turns.length,2);
 assert(d.path.turns[0].distance<d.path.turns[1].distance);
 for(const p of d.path.dots){
  assert.equal(p.n,5);assert.equal(p.x,raw.frames[p.t][slot*3]/10-25);
  assert.equal(p.z,raw.frames[p.t][slot*3+1]/10-50)
 }
 const seen=new Set();
 for(let i=0;i<100;i++){
  const t=d.reel.t+i*.44;
  const state=decorate(structuredClone(base),d,t,true,false);
  for(const flare of state.flares)seen.add(flare.z);
  assert(state.particles.length<=64&&state.flares.length<=4)
 }
 assert.deepEqual([...seen],d.path.turns.map(m=>m.z));
 assert.deepEqual(judge(st,raw),verdict)
});

test('a massé paints only the curved cue path, never a straight approach with the same spin label',()=>{
 const base={...missionRack(0),balls:[{n:0,x:-18,z:0},{n:1,x:14,z:0},{n:4,x:-4,z:0}]};
 const raw=shoot(base,Math.PI/2-.208,.45,.8,0,45);
 assert(raw.events.some(e=>e.n===1&&e.type==='pot'));
 const d=timeline({base,...raw,contact:[.8,0,45],scored:true});
 assert.equal(d.path.kind,'curve');
 assert(d.path.dots.every(p=>p.n===0&&p.t<=Math.ceil(d.impulse.hit)));
 assert(d.path.dots.some(p=>p.z<-2.2));
 const f=decorate(structuredClone(base),d,d.reel.t+16,true,false);
 assert(f.particles.length>=12&&f.particles.every(p=>p.light===1));
 assert(!timeline({...shotAt(0),contact:[.8,0,45],scored:true}).path);
 assert(!timeline({...raw,base,frames:raw.frames.slice(),contact:[.8,0,45],scored:false}).path)
});
