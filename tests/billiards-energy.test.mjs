import test from 'node:test';
import assert from 'node:assert/strict';
import {dragPower,powerPercent,band,cssTint,potential,contactFrame,strokeMS,strokeGap,followThrough,recoil} from '../games/billiards/energy.mjs';
import {strikeCloud,strands,tipPoint,flatStrike} from '../games/billiards/cue-fx.mjs';
import {tipPose,leather,chalkPoint} from '../games/billiards/energy.mjs';
import {leatherMesh} from '../games/billiards/scene.mjs';
test('the leather cap and chalk touch the cue ball at the same point on both tables',()=>{
 const shape=leatherMesh(),pos=shape.getAttribute('position');
 const origin={x:4.2,z:-16},axis=new T.Vector3(),up=new T.Vector3(0,1,0),q=new T.Quaternion();
 const v=new T.Vector3(),offset=new T.Vector3(),center=new T.Vector3();
 for(const embedded of [false,true])for(const angle of [.33,-1.77])for(const lift of [0,30,75])
 for(const [x,y] of [[0,0],[0,-1],[1,0],[-.6,.8],[.2,-.4]]){
  const contact=[x,y,lift],r=embedded?1.1:1.12;
  const tip=tipPose(origin,angle,contact,embedded);
  const dot=chalkPoint(origin,angle,contact,embedded);
  center.set(origin.x,r,origin.z);
  axis.set(tip.dx,tip.dy,tip.dz);q.setFromUnitVectors(up,axis);
  offset.set(tip.x,tip.h,tip.z);
  const point=new T.Vector3(dot.x,dot.h,dot.z);
  assert(Math.abs(point.distanceTo(center)-r)<1e-10);
  assert(Math.abs(point.distanceTo(offset.clone().addScaledVector(axis,leather))-leather)<1e-10);
  assert.deepEqual(strikeCloud({origin,angle,contact,embedded,power:.8,age:.2}).tip,dot);
  let nearest=1;
  for(let j=0;j<pos.count;j++){
   v.fromBufferAttribute(pos,j).applyQuaternion(q).add(offset);
   assert(v.y>=0);
   nearest=Math.min(nearest,v.distanceTo(center)-r)
  }
  assert(nearest>=-1e-7&&nearest<.006)
 }
 shape.dispose()
});
import {pullVoice} from '../games/billiards/impact.mjs';

test('all 100 power settings meet their exact seven charge bands in both directions',()=>{
 const cuts=[0,20,40,60,80,90,99,100];
 for(let i=0;i<=100;i++){
  const p=i/100,k=cuts.findIndex(x=>x>=i);
  assert.equal(band(p),k);
  const e=potential(p);
  assert.equal(e.max,i===100);
  assert.equal(e.particles>0,i>20);
  assert.equal(e.current,i>=91);
  assert.equal(e.spark,i>=81&&i<=90);
  assert.equal(e.winding,i>=41&&i<=80);
  assert.match(cssTint(p),/^#[a-f0-9]{6}$/);
  if(i)assert(e.speed>potential((i-1)/100).speed)
 }
 assert.deepEqual([1,.99,1,.999999,0].map(x=>potential(x).max),[true,false,true,false,false])
});
test('arcs return to their branch, recharge from the butt and collapse at 99%',()=>{
 for(const power of [.12,.31,.58,.7,.86,.91,1,.99,0]){
  const run=t=>{
   const segments=[];
   strands(potential(power),t,9,.17,(start,...point)=>segments.push({start,point}));
   assert(segments.filter(p=>!p.start).length<=152);
   assert(segments.every(p=>p.point.every(Number.isFinite)));
   return segments
  };
  const a=run(14.7);
  assert.deepEqual(a,run(14.7));
  if(power<=.4)assert.equal(a.length,0);
  else assert.notDeepEqual(a,run(14.82));
  if(power===1){
   assert(a.some(p=>p.point[1]<-8));assert(a.some(p=>p.point[1]>50));
   assert(a.filter(p=>p.start).length>10)
  }else assert(!a.some(p=>p.point[1]>30))
 }
});
test('contact samples the rack at zero and cannot delay a skipped shot',()=>{
 assert.equal(strokeMS,150);
 for(const hz of [30,60,90,120,144]){
  const dt=1000/hz;
  for(let phase=0;phase<dt;phase++){
   const at=Math.ceil((150-8-phase)/dt)*dt+phase;
   assert.equal(contactFrame(150,at),at)
  }
 }
 assert.equal(contactFrame(150,90),150);
 assert.equal(contactFrame(150,500),150);
 for(const p of [.05,.37,.81,1]){
  const pull=strokeGap(2/3,p);
  assert(pull>strokeGap(0,p));
  assert(strokeGap(.91,p)<pull);
  assert(Math.abs(strokeGap(1,p)-1.06)<1e-10);
  const origin={x:0,z:20},angle=.73,contact=[-.32,.71,37];
  const state=ms=>({age:ms*60/17000,power:p,origin,angle,contact});
  const position={x:12,z:7};
  assert.equal(followThrough(state(0),position).gap,1.06);
  assert(followThrough(state(120),position).gap<1.06);
  assert.equal(followThrough(state(120),origin).gap,1.06);
  assert(followThrough(state(200),position).opacity<.5);
  assert.equal(followThrough(state(237),position),undefined);
  assert.equal(strikeCloud(state(14)),null);
  assert(strikeCloud(state(16)).n>0);
  assert.equal(strikeCloud(state(29)).flash,0);
  assert(strikeCloud(state(31)).flash>0);
  assert.equal(strikeCloud(state(300)),null);
  assert.equal(recoil(59,p),0);assert.equal(recoil(210,p),0);
  if(p>.6)assert(recoil(81,p)>0);else assert.equal(recoil(81,p),0);
  const tip=tipPoint(origin,angle,contact);
  assert(Math.abs(Math.hypot(tip.x,tip.h-1.12,tip.z-20)-1.12)<1e-7)
 }
});
test('MAX audio is sustained, retired on a step down and silent at least 48ms before contact',()=>{
 const starts=[],gains=[];
 const param=()=>({setTargetAtTime(){},cancelScheduledValues(){}});
 const node=()=>({connect(x){return x},disconnect(){this.retired=true}});
 const audio={state:'running',currentTime:0,
  createBufferSource(){return {...node(),playbackRate:param(),start(){starts.push(this)},stop(t){this.stopAt=t}}},
  createBiquadFilter(){return {...node(),frequency:param(),Q:{}}},
  createGain(){const g={...node(),gain:param()};gains.push(g);return g}
 };
 const pull=pullVoice(),bank=()=>({duration:.76});
 for(const t of [0,.23,.46,.69,.92]){
  audio.currentTime=t;pull.update(audio,{},bank,1,true,7)
 }
 assert.equal(starts.length,1);assert(starts[0].stopAt>2.7);
 pull.update(audio,{},bank,.99,true,6);
 assert(gains[0].retired);assert.equal(starts.length,2);
 pull.update(audio,{},bank,1,true,7);
 pull.finish();
 assert(Math.abs((starts.at(-1).stopAt-audio.currentTime)-.102)<1e-6);
 pull.stop(true);assert(gains.every(g=>g.retired))
});

import {readFileSync} from 'node:fs';
import {variations} from '../games/billiards/sound/studio.mjs';
test('fractional drags switch the pull sample with the visible band and never round up to MAX',()=>{
 const club=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const pick=variations(()=>.3);
 const take=Function('pick','powerPercent',`
  const audio={},library={get:(_,id)=>id,choose:(draw,kind,p)=>draw(kind,p)};
  ${club.slice(club.indexOf('const takePull='),club.indexOf('const rolling='))}
  return takePull
 `)(pick,powerPercent);
 for(const direction of [1,-1]){
  let previous=-1,sample;
  for(let i=0;i<=10000;i++){
   const p=(direction===1?i:10000-i)/10000;
   const n=powerPercent(p),phase=band(p);
   assert.equal(n,p===0?0:p===1?100:Math.min(99,Math.max(1,Math.round(p*100))));
   assert.equal(phase,[0,20,40,60,80,90,99,100].findIndex(end=>n<=end));
   if(phase!==previous&&n)sample=take('pull0',p);
   if(n)assert.equal(Math.floor(+sample.split(':')[1]/2),Math.min(4,phase-1));
   assert.equal(potential(p).p,p);previous=phase
  }
 }
 assert.equal(powerPercent(.99999),99);
 assert.equal(powerPercent(.00001),1)
});

test('fractional CSS pixel endpoints reach exact MAX but a shorter pull never latches it',()=>{
 for(let width=280;width<=1024;width++)for(const start of [400,600,909.375]){
  const full=Math.min(170,width*.4);
  for(const d of [1,.999999,.995,.99,.21,.05,0]){
   const end=start-full*d;
   const power=dragPower(Math.hypot(0,end-start),width);
   assert.equal(power===1,d===1);
   assert.equal(potential(power).max,d===1);
   assert(Math.abs(power-d)<1e-12)
  }
 }
});

import * as T from '../games/billiards/three.module.min.js';
import {cueFX,chargeMotion} from '../games/billiards/cue-fx.mjs';
import {lightCue} from '../games/billiards/cue-light.mjs';
test('a one-percent adjustment cannot rewind the charging spiral, beads or wood reflection',()=>{
 const stick=new T.Group(),draw=cueFX(T,new T.Scene(),stick,()=>null);
 const [,beads,arc]=stick.children,maple={},cloth={},light=lightCue(T,cloth,maple);
 const shader={uniforms:{},fragmentShader:''};maple.onBeforeCompile(shader);
 const sample=(clock,t,p)=>{
  const s={charge:p,pulse:t,balls:[{x:0,z:0}]},motion=clock(s);
  light(stick,{x:1,z:0},s,null,0,motion);draw(s,null,motion);
  const m=arc.instanceMatrix.array;
  return [Math.atan2(m[12],m[14]),beads.instanceMatrix.array[13],shader.uniforms.fibre.value.w]
 };
 for(const hz of [30,60,120])for(const t of [0,30,300,3600])for(const d of [-.01,.01]){
  const clock=chargeMotion(),a=sample(clock,t,.5),b=sample(clock,t+1/hz,.5+d);
  const rotation=b[0]-a[0];
  assert(rotation>0&&rotation<.23);
  assert(Math.abs(b[1]-a[1])<.5);
  assert(Math.abs(b[2]-a[2])<.03);
  assert.deepEqual(sample(clock,t+1/hz,.5+d),b);
  clock({});assert.deepEqual(sample(clock,t+2,.5),a)
 }
});
test('charge motion integrates elapsed seconds, with no phase jump at MAX or after hiding',()=>{
 for(const hz of [30,60,120]){
  const clock=chargeMotion();
  let m;
  for(let i=0;i<=hz;i++)m=clock({charge:.99,pulse:i/hz});
  assert(Math.abs(m.spin-potential(.99).speed)<1e-9);
  const previous=m.flow;
  for(const p of [1,.99,1])assert.equal(clock({charge:p,pulse:1}).flow,previous);
  assert.equal(clock({charge:1,pulse:40}).flow,previous);
  assert.equal(clock({charge:0,pulse:41}),undefined);
  assert.equal(clock({charge:1,pulse:42}).spin,0)
 }
});

test('the next charge layer rises during the outgoing fade, even on a MAX step down',()=>{
 const gains=[],param=()=>({cancelScheduledValues(){},setTargetAtTime(value,t,tau){this.calls.push({value,t,tau})},calls:[]});
 const node=()=>({connect(x){return x},disconnect(){this.detached=true}});
 const ctx={state:'running',currentTime:0,
  createBufferSource:()=>({...node(),playbackRate:param(),start(){},stop(){}}),
  createBiquadFilter:()=>({...node(),frequency:param(),Q:{}}),
  createGain(){const g={...node(),gain:param()};gains.push(g);return g}
 };
 const voice=pullVoice(),update=p=>voice.update(ctx,{},()=>({}),p,false,band(p));
 for(const boundary of [.2,.4,.6,.8,.9,.99]){
  for(const [a,b] of [[boundary,boundary+.01],[boundary+.01,boundary]]){
   update(a);
   const old=gains.at(-1),attack=old.gain.calls[0].tau;
   ctx.currentTime+=.23;update(b);
   const next=gains.at(-1),rise=next.gain.calls[0];
   assert.notEqual(next,old);
   assert.equal(rise.t,ctx.currentTime);
   assert(attack>=.01&&rise.tau>0);
   if(a===1){
    assert(old.detached);assert(rise.tau<=.0015)
   }else{
    const tail=old.gain.calls.at(-1);
    assert.equal(tail.value,0);assert.equal(tail.t,rise.t);
    assert(rise.tau<=tail.tau*.6)
   }
   for(let j=0;j<2;j++){
    ctx.currentTime+=1/240;update(b);
    assert.equal(next.gain.calls.at(-2).tau,rise.tau)
   }
   ctx.currentTime+=.23;update(b);
   assert.equal(gains.at(-1),next);assert.equal(next.gain.calls.at(-2).tau,attack);
   voice.stop(true);ctx.currentTime+=.23
  }
 }
});

test('late first local cue frames cannot consume the flight to the rack or reset an online clock',async()=>{
 const {readFileSync}=await import('node:fs');
 const src=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const from=src.indexOf('let h=Math.max(0,m-l);const windup=');
 const to=src.indexOf(' // An online shot keeps advancing',from);
 assert.ok(from>0&&to>from);
 const step=Function('k','p','m','l','Jt','requestAnimationFrame','f',
  src.slice(from,to)+';return {start:l,position:k.anim.position}');
 for(const lag of [0,8,34,219,450,999]){
  const t=150+lag,game={mode:'local',anim:{}};
  const first=step(game,false,t,0);
  assert.equal(first.position,0);
  assert.equal(first.start,lag);
  assert.equal(contactFrame(150,t,true),t);
  for(const dt of [16,150,220,450]){
   const next=step(game,true,t+dt,first.start);
   assert.ok(Math.abs(next.position-dt*.06)<1e-8);
   assert.equal(next.start,lag)
  }
  const online=step({mode:'online',anim:{}},false,t,0);
  assert.equal(online.start,0);
  assert.ok(Math.abs(online.position-(t-140)*.06)<1e-8)
 }
 for(const t of [1150,20000]){
  const skipped=step({mode:'local',anim:{}},false,t,0);
  assert.equal(skipped.start,0);
  assert.equal(contactFrame(150,t,true),150)
 }
 assert.equal(contactFrame(150,141,true),150);
 assert.equal(contactFrame(150,142,true),142);
 const club=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 assert.match(club,/!clip\.replay&&!clip\.struck\)clip\.start=contactFrame\(clip\.start,time,true\)/)
});

test('the second spiral grows without snapping the first on a rising or falling pull',()=>{
 const at=p=>{
  const points=[];
  strands(potential(p),0,0,0,(_,x,y,z,w)=>points.push({x,y,z,w}));
  return points
 };
 for(const direction of [1,-1]){
  let last;
  for(let i=0;i<=39;i++){
   const n=direction>0?41+i:80-i,now=at(n/100);
   assert.equal(now.length,n>60?74:37);
   if(last)for(let j=0;j<37;j++){
    const a=now[j],b=last[j];
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.16);
    assert.ok(Math.abs(a.y-b.y)<.12)
   }
   last=now
  }
 }
 assert.ok(at(.41)[18].w<at(.45)[18].w*.12);
 assert.ok(at(.61)[55].w<at(.7)[55].w*.04);
 assert.ok(at(.65)[55].w>at(.61)[55].w);
 assert.equal(at(.7)[55].w,at(.7)[18].w);
});
import {flatCharge} from '../games/billiards/cue-fx.mjs';
function overheadPull(clock,p,t=3,angle=0,lift=0){
 const paths=[],dots=[],turns=[];
 let depth=0,steps;
 const g={save(){depth++},restore(){depth--},translate(){},rotate(a){turns.push(a)},
  beginPath(){steps=[]},moveTo(){},lineTo(x,y){steps.push([x,y])},stroke(){
   paths.push({ink:this.strokeStyle,alpha:this.globalAlpha,steps})
  },arc(x,y,r){assert(Number.isFinite(x+y+r)&&r>0);dots.push([x,y,r,this.fillStyle])},fill(){}};
 const s={charge:p,pulse:t},tip=tipPoint({x:0,z:0},angle,[0,0,lift]);
 flatCharge(g,0,0,tip,s,clock(s));
 assert.equal(depth,0);
 return {paths,dots,turns}
}
test('overhead current follows the displayed band near 90% in both directions',()=>{
 const clock=chargeMotion();
 for(const p of [.9,.9000000000000002,.9049,.905,.91,.99,1,.99,.91,.9049,.9,0]){
  const {paths}=overheadPull(clock,p);
  assert.equal(paths.some(x=>x.ink==='#9c8eff'),p===1);
  assert.equal(paths.some(x=>x.ink==='#41cfff'),powerPercent(p)>=91)
 }
});
test('overhead pull reverses through all seven bands and drops all motion when cancelled',()=>{
 const clock=chargeMotion();
 const cases=[[.2,1,0],[.21,6,0],[.5,11,1],[.7,11,2],[.85,11,1],[.93,11,2],[1,11,3]];
 let t=700;
 for(const [p,n,lines] of cases.concat(cases.slice().reverse())){
  const {dots,paths}=overheadPull(clock,p,t+=.016);
  assert.equal(dots.length,n);assert.equal(paths.length,lines);
  for(const a of paths)assert.ok(a.steps.length&&a.steps.every(([x,y])=>Number.isFinite(x+y)&&y>=0))
 }
 assert.deepEqual(overheadPull(clock,0,t),{paths:[],dots:[],turns:[]});
 assert.deepEqual(overheadPull(clock,.36,t),overheadPull(chargeMotion(),.36,t));
 const last=overheadPull(clock,.36,t+.016);
 assert.notDeepEqual(last.dots,overheadPull(clock,.36,t+.032).dots)
});
test('MAX branches remain on the shorter overhead shaft, including elevated shots',()=>{
 for(const lift of [0,20,60])for(const time of [0,.23,.48,1,355.9]){
  const {dx,dz}=tipPoint({x:0,z:0},.2,[0,0,lift]);
  const limit=30*Math.hypot(dx,dz);
  const {paths}=overheadPull(chargeMotion(),1,time,.2,lift);
  const reach=Math.max(...paths.flatMap(p=>p.steps.map(([x,y])=>y)));
  assert(Math.abs(reach-limit)<1e-9)
 }
});
test('overhead spirals taper at thresholds and follow cue bearing and elevation',()=>{
 const at=(p,a=0,h=0)=>overheadPull(chargeMotion(),p,1,a,h);
 assert(at(.41).paths[0].alpha<at(.45).paths[0].alpha*.12);
 assert(at(.61).paths[1].alpha<at(.7).paths[1].alpha*.04);
 const raised=at(.7,-.92,60),level=at(.7);
 assert(Math.abs(raised.turns[0]+.92)<1e-9);
 const last=q=>q.paths[0].steps.at(-1);
 assert.equal(last(raised)[0],last(level)[0]);
 assert(Math.abs(last(raised)[1]/last(level)[1]-.5)<.003)
});

test('flat chalk grows with the pull and keeps a stable subset across strength changes',()=>{
 const count=(power,contact,rotation)=>{
  const cloud={power,contact,age:.5,origin:{x:1,z:8},angle:-.17};
  let n=0;
  const g={save(){},restore(){},beginPath(){},stroke(){},fill(){n++},
   arc(x,y,r){assert.ok(Number.isFinite(x+y+r)&&r>0)}};
  flatStrike(g,cloud,rotation);
  return n
 };
 for(const contact of [[0,0],[0,-1,1],[.7,.2,37],[-.5,-.5,60]]){
  let last=0;
  for(let i=0;i<=1000;i++){
   const n=count(i/1000,contact,0);
   assert.ok(n>=last&&n<=14);
   assert.equal(n,count(i/1000,contact,Math.PI/2));
   last=n
  }
  assert.equal(last,14)
 }
});
test('overhead recoil is small, reversible and suppressed by manual views or reduced motion',()=>{
 const src=readFileSync(new URL('../games/billiards/scene.mjs',import.meta.url),'utf8');
 const offset=Function('return '+src.slice(src.indexOf('function overheadKick('),src.indexOf('export function overhead(')))();
 const strong={kick:recoil(83,1)};
 for(const height of [320,726,1024,2160]){
  const dy=offset(strong,height,false,false);
  assert.ok(dy>0&&dy<=2);
  assert.equal(offset({...strong,kick:-strong.kick},height,false,false),-dy);
  assert.equal(offset(strong,height,true,false),0);
  assert.equal(offset(strong,height,false,true),0);
  for(const t of [0,59,185,300])assert.equal(offset({kick:recoil(t,1)},height,false,false),0);
  for(const state of [{},{kick:0},{...strong,shotView:{}},{...strong,opening:{}},{...strong,arrivalProgress:.5}])
   assert.equal(offset(state,height,false,false),0)
 }
});

import {rack,shoot} from '../games/billiards/physics.mjs';
import {timeline} from '../games/billiards/flair.mjs';
test('jump dust, cue and shadow meet at the recorded subframe without changing the tape',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const frame=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals are kept'))+';return frame')();
 let checked=0;
 for(const [p,lift] of [[.4,28],[.5,35],[.68,45],[.82,52],[.94,65],[1,74]]){
  const base=rack(9),shot={base,...shoot(base,0,p,0,0,lift)};
  const {frames,events}=shot,heights=frames.map(f=>f.height),before=JSON.stringify(events);
  const {marks}=timeline(shot);
  const at=t=>frame(base,frames,t,false,marks).balls[0];
  for(const mark of marks.filter(m=>m.kind==='land')){
   checked++;
   const t=mark.t,i=Math.floor(t),b=at(t);
   assert.equal(b.height,0);assert.equal(at(t-1e-12).height,0);
   assert.ok(Math.hypot(b.x-mark.x,b.z-mark.z)<1e-9);
   assert.equal(at(i).height,heights[i]);assert.equal(at(i+1).height,heights[i+1]);
   assert.ok(at(t-.1).height>0&&at(t+.1).height>0);
   assert.deepEqual(at(t),b)
  }
  assert.deepEqual(heights,frames.map(f=>f.height));assert.equal(JSON.stringify(events),before)
 }
 assert.ok(checked>=15)
});
test('upward jumps clear the tip and the leather stays above the cloth at fractional replay times',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const frame=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals are kept'))+';return frame')();
 for(const rule of [8,9])for(const lift of [0,7,30,45,55,65,75])for(const top of [-1,0,1]){
  const base=rack(rule),origin=base.balls[0],angle=rule===8 ? .37 : -.32;
  const power=lift===65 ? .5 : 1,contact=[0,top,lift];
  const shot={base,...shoot(base,angle,power,...contact)},marks=timeline(shot).marks;
  const tip=tipPose(origin,angle,contact),saved=JSON.stringify(shot.events);
  let prev=0;
  for(let i=0;i<=56;i++){
   const t=i/4,ball=frame(base,shot.frames,t,false,marks).balls[0];
   const chalk={age:t/17,power,contact,angle,origin};
   const f=followThrough(chalk,ball),d=f.gap-1.06;
   const y=tip.h+d*tip.dy;
   assert.ok(y-.24*Math.hypot(tip.dx,tip.dz)>=.012-1e-9);
   assert.ok(Math.hypot(tip.x+(d+leather)*tip.dx-ball.x,tip.z+(d+leather)*tip.dz-ball.z,
    y+leather*tip.dy-1.12-ball.height)>=1.12+leather-1e-8);
   assert.ok(Math.abs(d-prev)<.85);
   if(i===0)assert.equal(d,0);
   if(i%5===0)assert.deepEqual(f,followThrough(chalk,ball));
   prev=d
  }
  assert.equal(saved,JSON.stringify(shot.events))
 }
});
test('integer-tick landings apply to the active carom cue only, never to online playback',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const frame=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals are kept'))+';return frame')();
 const base={balls:[{n:0},{n:1}],cue:1},marks=[{kind:'hit',t:.75},{kind:'land',t:1}];
 const frames=[1,.37,.5].map(height=>Object.assign([10,10,1,100,100,1],{height}));
 const sample=(t,online=false)=>frame({...base,online},frames,t,true,marks).balls;
 assert.deepEqual([0,.5,1,1.5,2].map(t=>sample(t)[1].height),[1,.5,0,.25,.5]);
 assert.equal(sample(.5)[0].height,0);
 assert.equal(sample(1,true)[1].height,.37);
 assert.equal(frame(base,frames,.5,true,[]).balls[1].height,.685)
});
