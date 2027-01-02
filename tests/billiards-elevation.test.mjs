import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shoot,rack,guideSegments} from '../games/billiards/physics.mjs';
import {missionRack,missionCleared} from '../games/billiards/mission.mjs';
const height=r=>Math.max(...r.frames.map(f=>f.height||0));
test('flat stroke remains unchanged, low miscue lifts and settles',()=>{
 const s=rack(9);
 assert.deepEqual(shoot(s,0,.7,0,-.8),shoot(s,0,.7,0,-.8,0));
 assert.equal(height(shoot(s,0,.7,0,-.8)),0);
 assert.equal(height(shoot(s,0,.7,0,-1)),0);
 const shot=shoot(s,0,.7,0,-1,1);
 assert(height(shot)>0&&shot.events.some(e=>e.type==='land'));
 assert.equal(shot.frames.at(-1).height,0)
});
test('jump clears a blocking ball that a level stroke hits',()=>{
 const s=rack(9);s.balls=s.balls.slice(0,3);
 Object.assign(s.balls[1],{x:0,z:5});Object.assign(s.balls[2],{x:0,z:-35});
 const first=r=>r.events.find(e=>e.type==='hit')?.n;
 assert.equal(first(shoot(s,0,1)),1);
 const shot=shoot(s,0,1,0,0,45);
 assert.equal(first(shot),s.balls[2].n);
 assert.equal(guideSegments(s,0,[0,0,45],1).q.hit.n,first(shot))
});
test('opposite spin mirrors the airborne and curved approach in a mission',()=>{
 const s=missionRack(0);
 const a=shoot(s,0,.52,.8,0,55),b=shoot(s,0,.52,-.8,0,55);
 assert(a.frames[30][0]>s.balls[0].x+.2);
 for(let i=0;i<=30;i++){
  assert(Math.abs(a.frames[i][0]+b.frames[i][0]-2*s.balls[0].x)<1e-6);
  assert.equal(a.frames[i].height,b.frames[i].height)
 }
});
test('flying beyond rails is a foul, never a mission clear',()=>{
 const s=rack(9);s.balls[0].x=18;
 const r=shoot(s,Math.PI/2,1,0,0,45);
 assert(r.events.some(e=>e.type==='off'));assert(r.next.hand);assert(!r.next.balls[0].out);
 assert(!missionCleared({events:[{type:'hit',n:1},{type:'pot',n:1},{type:'off'}]},0))
});
test('preview follows the shot until contact across power, elevation and spin',()=>{
 const s=rack(9),snapshot=JSON.stringify(s);
 for(const angle of [5,15,30,45,60,75])for(const p of [.05,.3,.65,.85,1])for(const side of [-1,-.5,0,.5,1]){
  const preview=guideSegments(s,.18,[side,0,angle],p),r=shoot(s,.18,p,side,0,angle);
  assert.equal(preview.kind,r.events.find(e=>e.type!=='land')?.type);
  assert(r.frames.length<1442);
  assert(r.frames.every(f=>f.every(Number.isFinite)&&Number.isFinite(f.height)&&f.height>=0));
  for(const [i,pt] of preview.path.slice(0,-1).entries()){
   assert.equal(pt.x,r.frames[i][0]);assert.equal(pt.z,r.frames[i][1]);assert.equal(pt.h,r.frames[i].height)
  }
 }
 assert.equal(JSON.stringify(s),snapshot)
});

import {readFileSync} from 'node:fs';
import {tableStroke} from '../games/billiards/physics.mjs';
const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
const start=html.indexOf('var uh=500');
const {init,sim,judge}=Function(html.slice(start,html.indexOf('var H0={}',start))+';return {init:nn,sim:ta,judge:ea}')();
for(const mode of ['pool8','carom3','carom4'])test(mode+' local lift, mirrored cue selection and online isolation',()=>{
 for(const turn of ['p1','p2']){
  const state=init(mode);state.turn=turn;
  const shot={dx:0,dy:-1,v:1080,side:.6,top:0};
  const flight=()=>tableStroke(.6,.6,0,50);
  const r=sim(state,shot,true,false,flight());
  assert(height(r)>0);assert(r.events.some(e=>e.t==='land'));
  assert(r.frames.every(f=>f.every(Number.isFinite)&&f.height>=0));
  assert.deepEqual(sim(state,shot,true,true,flight()),sim(state,shot,true,true));
  assert.deepEqual(sim(state,shot,true,false,tableStroke(.6,0,-1,0)),sim(state,shot));
  const escape=sim(state,{...shot,dx:1,dy:0,v:2240},true,false,tableStroke(1,0,0,45));
  assert(escape.events.some(e=>e.t==='off'));
  const result=judge(state,escape);assert(result.foul);assert.notEqual(result.st.turn,turn);
  if(mode!=='pool8')assert(result.st.balls.every(b=>b.on))
 }
});

import {contactMix,impactPCM} from '../games/billiards/impact.mjs';
test('landings use a short filtered transient with weaker subsequent bounces',()=>{
 const a=contactMix('land',84,0),b=contactMix('land',35,1);
 assert(a.level>b.level&&a.cutoff>b.cutoff&&a.cutoff<contactMix('rail',84,0).cutoff);
 for(const m of [a,b]){
  assert(m.decay<.06&&m.delay===0);
  assert(impactPCM(m.key,48000).length>m.decay*m.rate*48000)
 }
});

test('slow glancing shot cannot settle behind the side cushion',()=>{
 const s=init('pool8'),j=7,p=.1+.9*j/22,side=Math.sin(j*.9),top=Math.cos(j*.9);
 const shot={dx:Math.sin(j*.174),dy:-Math.cos(j*.174),side,top,v:Math.round(40+800*p+1400*p*p)};
 const result=sim(s,shot,true,false,tableStroke(p,side,top,8));
 assert(result.balls.every(b=>!b.on||b.x>=0&&b.x<=500&&b.y>=0&&b.y<=1000));
 assert.deepEqual(sim(s,shot,true,true,tableStroke(p,side,top,8)),sim(s,shot,true,true))
});

import {jumpStrength} from '../games/billiards/impact.mjs';
test('takeoff sound follows the first rise across both tape rates and stops at one diameter',()=>{
 const base=rack(9),pool=init('pool8');
 const stroke={dx:0,dy:-1,v:2240,side:0,top:0};
 let previous=0;
 for(const angle of [0,1,2,4,8,10,15,20,30,45,60,75]){
  const a=shoot(base,0,1,0,0,angle);
  const b=sim(pool,stroke,true,false,tableStroke(1,0,0,angle));
  const normal=jumpStrength(a.frames,155),embedded=jumpStrength(b.frames,155);
  assert(Math.abs(normal-embedded)<1);
  assert(normal>=previous&&normal<=155);
  if(angle<=4)assert.equal(normal+embedded,0);
  if(angle>=8&&angle<=30)assert(normal>previous);
  if(angle>=30)assert.equal(normal,155);
  previous=normal
 }
 const tape=heights=>Object.freeze(heights.map(height=>Object.freeze({height})));
 assert.equal(jumpStrength(tape([0,0,4]),155),0);
 assert.equal(jumpStrength(tape([0,.08,.02,5]),155),0);
 assert.equal(jumpStrength(tape([0,1,3]),43),43);
 assert.equal(jumpStrength(undefined,155),0)
});

test('local landing marks and sound follow the rendered cue through a rail on either side of touchdown',async()=>{
 const {contactPoint:impactPoint,timeline:shotTimeline,tableEffects}=await import('../games/billiards/flair.mjs');
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const {frame,cueTrack}=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return {frame,cueTrack}')();
 const {timeline,contactPoint}=tableEffects(cueTrack);
 for(const [mode,k] of [[8,49],[9,84],['mission',27],['pool8',27],['carom3',53],['carom4',52],['carom4',47]]){
  const world=typeof mode==='string'&&mode!=='mission',cue=world&&mode!=='pool8'?k%2:0;
  const a=k*Math.PI/180,p=.32+.68*(k%31)/30,side=Math.sin(k)*.6,top=Math.cos(k)*.6,lift=5+k%71;
  let base,tape;
  if(world){
   const st=init(mode,10);st.turn=cue?'p2':'p1';st.bankV=1;
   const {Ke,blLocalSpeed}=Function(html.slice(start,html.indexOf('var H0={}',start))+';return {Ke,blLocalSpeed}')();
   const shot=Ke(Math.sin(a),-Math.cos(a),blLocalSpeed(p),top,side,{},40);
   base={cue,carom:mode!=='pool8',balls:st.balls.map(b=>({n:b.id,x:b.x/10-25,z:b.y/10-50}))};
   tape=sim(st,shot,true,false,tableStroke(p,side,top,lift))
  }else{
   base=mode==='mission'?missionRack(7):rack(mode);
   if(mode!=='mission')base.bankV=2;
   tape=shoot(base,a,p,side,top,lift)
  }
  const {events,frames}=tape,saved=JSON.stringify(tape),shot={...tape,base,world,power:p,contact:[side,top,lift],direction:a};
  const raw=shotTimeline(shot),data=timeline(shot);
  assert.notEqual(raw,data);assert.equal(timeline(shot),data);
  let bent=0;
  for(const e of events.slice().reverse()){
   if((world?e.t:e.type)!=='land')continue;
   const t=world?e.s/10:e.t*60,ball=frame(base,frames,t,world,data.marks).balls[cue];
   const mark=data.marks.find(m=>m.kind==='land'&&m.t===t);
   const point=contactPoint(base,frames,e,world),chord=impactPoint(base,frames,e,world);
   assert.equal(ball.height,0);
   for(const dot of [mark,point])assert.ok(Math.hypot(dot.x-ball.x,dot.z-ball.z)<1e-8,mode);
   if(Math.hypot(chord.x-ball.x,chord.z-ball.z)>.00001)bent++;
   const online={...base,online:true};
   assert.deepEqual(contactPoint(online,frames,e,world),impactPoint(online,frames,e,world))
  }
  assert.ok(bent>0,String(mode)+' '+k);
  assert.equal(JSON.stringify(tape),saved)
 }
});

test('jump replay follows the six local solver ticks, silent bounces and a partial exit frame',async()=>{
 const {launch,advance}=await import('../games/billiards/stroke.mjs');
 const {shotSpeed,clothDeceleration}=await import('../games/billiards/physics.mjs');
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const {frame,cueTrack}=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return {frame,cueTrack}')();
 const base=rack(9);
 for(const [power,angle,lift] of [[.03,.1,35],[.75,.1,35],[.932,58*Math.PI/180,63]]){
  const tape=shoot(base,angle,power,0,0,lift),{frames,events}=tape;
  const shot={base,frames,world:false},before=JSON.stringify(tape);
  const air=launch(shotSpeed(power),lift,0,0);
  const at=t=>frame(base,frames,t,false,[]).balls[0].height;
  const end=events.find(e=>e.type==='off'||e.type==='hit')?.t??.4;
  for(let j=1;j/360<end;j++){
   const land=advance(air,1/360,clothDeceleration);
   const t=j/6,y=at(t);
   assert.ok(Math.abs(y-air.h)<1e-9);
   assert.ok(Math.abs(cueTrack(shot,t).y-1.12-y)<1e-9);
   if(land)assert.equal(at(t-60*land.rest),0);
   assert.equal(at(t),y)
  }
  if(power===.03){
   assert.ok(at(.2)>0);assert.equal(at(.8),0);
   assert.equal(events.some(e=>e.type==='land'),false)
  }
  if(lift===63)assert.ok(events.some(e=>e.type==='off'&&e.t*60%1!==0));
  assert.ok(frames[0].airPath);
  assert.equal(Object.keys(frames[0]).includes('airPath'),false);
  assert.equal(frame({...base,online:true},frames,.5,false,[]).balls[0].height,frames[1].height/2);
  assert.equal(JSON.stringify(tape),before)
 }
 for(const tape of [shoot(base,0,1),shoot(base,0,1,0,0,35,true),shoot({...base,online:true},0,1,0,0,35)])
  assert.ok(tape.frames.every(f=>!f.airPath))
});
