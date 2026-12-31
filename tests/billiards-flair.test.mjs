import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {timeline,decorate} from '../games/billiards/flair.mjs';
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
 for(const [stage,lottery,expected] of [[0,.04,'chick'],[0,.13,'ripple'],[4,.06,'ufo'],[4,.3,'crowd'],[4,.8,''],[-1,.1,'void']]){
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
