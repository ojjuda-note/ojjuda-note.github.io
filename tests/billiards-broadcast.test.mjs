import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chooseScene,closePass,sceneEnd,shotView,contactPose,timeline,contactPoint} from '../games/billiards/flair.mjs';
import {cameraTime,onTape,directorMix} from '../games/billiards/broadcast.mjs';
import {rack,shoot} from '../games/billiards/physics.mjs';
import {winningBall} from '../games/billiards/reactions.mjs';
import {cameraPan,jumpLens} from '../games/billiards/scene.mjs';
import {framing,cueEye} from '../games/billiards/orbit.mjs';
import {trackingLens} from '../games/billiards/lens.mjs';
import * as T from '../games/billiards/three.module.min.js';
const almost=(a,b,eps=1e-7)=>assert(Math.abs(a-b)<eps,`${a} vs ${b}`);
function crossing(cue=0,count=3){
 const base={carom:true,cue,balls:Array.from({length:count},(_,n)=>({n}))};
 const frames=Array.from({length:128},(_,t)=>base.balls.flatMap(({n})=>
  n===cue?[250,500+10*(t-42.2),1]:n===2?[272.7,500,1]:[44+n*51,200,1]));
 return {base,frames,events:[],world:true,relaxed:true}
}
const empty={marks:[],pockets:[]};
test('near misses belong to the moving cue in three- and four-ball carom only',()=>{
 for(const count of [3,4])for(const cue of [0,1]){
  const shot=crossing(cue,count),pass=closePass(shot);
  assert.equal(pass.ci,cue);assert.equal(pass.other,2);
  almost(pass.gap,.07);almost(pass.t,42.2);
  assert.equal(chooseScene(shot,empty,pass).kind,'gap');
  assert.equal(chooseScene(shot,empty,{...pass,ci:2}),undefined);
  for(const mode of ['pool8','pool9','mission']){
   const other={...shot,base:{...shot.base,carom:false,mode}};
   assert.equal(closePass(other),null);
   assert.equal(chooseScene(other,empty,pass),undefined)
  }
  assert.equal(closePass({...shot,events:[{t:'hit',s:421,a:2,b:cue}]}),null);
  for(const f of shot.frames)f.height=.002;
  assert.equal(closePass(shot),null)
 }
});
test('two reds or a moving object passing a resting striker never start the cut',()=>{
 const shot=crossing(0,4);
 shot.frames.forEach((f,k)=>f.splice(0,12,250,850,1,200,100,1,110,300+2*k,1,132.13,420,1));
 assert.equal(closePass(shot),null);
 shot.frames.forEach((f,k)=>{f[6]=272.4;f[7]=810+k;f[9]=40});
 assert.equal(closePass(shot),null);
 assert.equal(chooseScene(shot,{marks:[{kind:'hit',from:2,slot:3,cut:.999,t:20}]},null),undefined)
});
test('the closest of two near misses is deterministic, and disjoint from a real cut',()=>{
 const shot=crossing(0,4);
 shot.frames.forEach(f=>{f[9]=272.1;f[10]=800});
 const p=closePass(shot);assert.equal(p.other,3);almost(p.gap,.01);
 shot.events.push({t:'hit',a:0,b:3,s:723});
 assert.equal(closePass(shot).other,2);
 const cut={kind:'hit',from:0,slot:3,cut:.993,t:72.3,angle:.2};
 assert.equal(chooseScene(shot,{marks:[cut]},null).kind,'thin');
 assert.equal(chooseScene({...shot,base:{...shot.base,carom:false}},{marks:[cut]},null),undefined)
});
test('relaxed camera gives the moment room, without changing its quarter speed or seeking',()=>{
 const shot=crossing(),p=closePass(shot),scene=chooseScene(shot,empty,p);
 const fast=chooseScene({...shot,relaxed:false},empty,p);
 const span=s=>cameraTime(p.t+(s.leave||14),s,false,true)-cameraTime(p.t-(s.enter||14),s,false,true);
 assert(span(scene)>100&&span(fast)<55);
 almost(directorMix(scene,p.t),1);almost(directorMix(scene,p.t+12),0);
 for(const replay of [false,true]){
  const focus=cameraTime(p.t,scene,replay,true);
  almost(cameraTime(focus+1,scene,replay)-p.t,replay?.5:.25);
  for(let t=0;t<120;t+=.13){
   const raw=cameraTime(t,scene,replay,true);
   almost(cameraTime(raw,scene,replay),t);
   const clip={scene,replay,anchor:t};
   almost(onTape(clip,t),t);
   const paused=onTape(clip,t+1);
   almost(onTape(clip,t+1,false),paused);
   almost(onTape(clip,t+5,false),paused+4);
   assert.equal(onTape({scene,replay},t,false),t)
  }
 }
 for(const override of [{demo:true},{reel:{}}])assert.equal(onTape({scene,...override},100),100)
});
const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
const {init,sim}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {init:nn,sim:ta}')();
test('a thin carom cut uses the measured centres with no serialized or online fields',()=>{
 for(const name of ['carom3','carom4']){
  const st=init(name,5);
  Object.assign(st.balls[0],{x:250,y:640});
  Object.assign(st.balls[1],{x:77,y:65});
  Object.assign(st.balls[2],{x:271.86,y:470});
  if(name==='carom4')Object.assign(st.balls[3],{x:60,y:100});
  const stroke={v:229,dx:0,dy:-1,top:0,side:0};
  const base={carom:true,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const shot={...sim(st,stroke,true,false),base,world:true,relaxed:true};
  if(name==='carom3'){
   const sameShot=structuredClone(st);
   Object.assign(sameShot.balls[1],{x:250,y:250});
   const second={...shot,...sim(sameShot,stroke,true,false)};
   const miss=closePass(second);
   assert.equal(miss.other,1);
   assert(miss.t>second.events[0].s/10);
   assert.equal(chooseScene(second,timeline(second),miss).kind,'gap')
  }
  const e=shot.events[0],scene=chooseScene(shot,timeline(shot),closePass(shot));
  assert(e.centres);assert.equal(scene.kind,'thin');
  assert.deepEqual(Object.keys(e),['t','a','b','s','v']);
  assert(!JSON.stringify(e).includes('centres'));
  assert(sim(st,stroke,true,true).events.every(ev=>!ev.centres));
  const original=JSON.stringify(shot);
  const state={balls:base.balls.map(()=>({x:0,z:0}))};
  contactPose(scene,state,shot,scene.t);
  const a=state.balls[0],b=state.balls[2],m=contactPoint(base,shot.frames,e,true);
  almost(Math.hypot(a.x-b.x,a.z-b.z),2.2);
  almost((a.x+b.x)*.5,m.x);almost((a.z+b.z)*.5,m.z);
  const view=shotView(scene,state,scene.t);
  almost(view.x,m.x);almost(view.z,m.z);almost(view.blend,1);
  const previous=structuredClone(state);
  contactPose(scene,state,shot,scene.t+4);
  assert.deepEqual(state,previous);
  assert.equal(JSON.stringify(shot),original)
 }
});
test('stopping, turning in and bouncing out have separate physical evidence',()=>{
 for(const [power,z,kind] of [[.05,1.87,'hang'],[.1,1.87,'curl'],[.1,2.34,'reject']]){
  const base={...rack(9),shots:1,hand:false,balls:[{n:0,x:17,z},{n:1,x:0,z:12}]};
  const shot={...shoot(base,Math.PI/2,power),base,power,relaxed:true};
  const original=JSON.stringify(shot),data=timeline(shot),scene=chooseScene(shot,data);
  assert.equal(scene.kind,kind);assert.equal(data.pockets.length,1);
  assert.equal(shot.events.some(e=>e.type==='pot'),kind==='curl');
  if(kind==='hang')assert(!shot.events.length&&sceneEnd(data.end,scene)-scene.t>50);
  if(kind==='curl')assert(scene.leather<scene.t);
  if(kind==='reject')assert(scene.exit>scene.t);
  assert.equal(JSON.stringify(shot),original)
 }
 const base={...rack(9),shots:1,hand:false,balls:[{n:0,x:-8,z:0},{n:9,x:9,z:0}]};
 const shot={...shoot(base,Math.PI/2,.48),base,relaxed:true,scored:true};
 shot.winning=winningBall(shot);
 const data=timeline(shot);
 for(const relaxed of [false,true]){
  const scene=chooseScene({...shot,relaxed},data);
  assert.equal(scene.kind,'winner');
  assert.equal(scene.track,data.finish.track);
  assert.equal(shotView(scene,base,scene.track),undefined);
  assert(shotView(scene,base,scene.t).blend>.9);
  for(let t=0;t<scene.t+60;t+=.25){
   if(t<=scene.track)assert.equal(cameraTime(t,scene),t);
   almost(cameraTime(cameraTime(t,scene),scene,false,true),t)
  }
 }
 const miss={...shot,frames:shot.frames.slice(),scored:false};
 assert.notEqual(chooseScene(miss,timeline(miss))?.kind,'winner');
 const idle={base:{balls:[{n:0}]},frames:Array(20).fill([23.9,.7,0])};
 assert.deepEqual(timeline(idle).pockets,[])
});
test('dolly keeps the subject framed at every point, through changes of aspect and roll',()=>{
 const lens=new T.PerspectiveCamera(32,1,.15,800),track=trackingLens(T);
 for(const [w,h] of [[320,568],[390,844],[411,726],[568,320],[844,390],[1024,768]]){
  const side=w>h&&h<=540,yaw=w>h?Math.PI/2:0;
  const p=framing(yaw,.998,w/h,side?Math.max(.35,(w-208)/w):.96,side?.94:(h-212)/h);
  const cam=new T.PerspectiveCamera(32,w/h,.1,800);
  cam.position.set(p.x,p.y,p.z);cam.lookAt(0,0,0);cam.updateMatrixWorld();
  cam.projectionMatrix.elements[9]=p.mid+(side?0:-48/h);
  for(const x of [-19,0,19])for(const z of [-41,0,41])for(let k=0;k<8;k++)for(const kind of ['gap','thin','bank','winner','hang']){
   const pair=kind==='gap'||kind==='thin';
   for(let j=0;j<=40;j++){
    const view={x,z,kind,axis:pair?k*Math.PI/8:undefined,distance:pair?2.32:7.6,blend:j/40};
    track(cam,lens,view,1.12);
    const point=new T.Vector3(x,1.12,z).project(lens);
    assert(Math.abs(point.x)<(side?1-200/w:1));
    assert((1-point.y)*h>(side?0:118)&&(point.y+1)*h>(side?0:236));
    assert(Math.abs(point.z)<1);
    if(j===40){almost(point.x,0);almost(point.y,0)}
   }
  }
 }
})

test('an actual carom contact during slow motion takes priority over a near miss',()=>{
 for(const count of [3,4])for(const cue of [0,1]){
  const shot=crossing(cue,count);
  for(const [a,b] of [[1-cue,cue],[2,1-cue]])for(const delta of [-70,70]){
   const events=[{t:'hit',a,b,s:422+delta}];
   assert.equal(closePass({...shot,events}),null);
   assert(closePass({...shot,events,relaxed:false}))
  }
  if(count===4)assert(closePass({...shot,events:[{t:'hit',a:1-cue,b:3,s:423}]}));
  shot.frames[42].height=.0001;
  assert.equal(closePass(shot),null)
 }
 const st=init('carom3',5),a=168*Math.PI/180;
 const shot={world:true,relaxed:true,base:{carom:true,cue:0,balls:st.balls.map(b=>({n:b.id}))},
  ...sim(st,{dx:Math.sin(a),dy:-Math.cos(a),v:2400,side:0,top:0},true,false)};
 assert.equal(shot.events.filter(e=>e.t==='hit')[1].s,920);
 const pass=closePass(shot);
 assert(!pass||Math.abs(pass.t-92)>8)
});

test('the third cushion is highlighted only while it can count for this shot',()=>{
 for(const cue of [0,1])for(const relaxed of [false,true]){
  const shot=crossing(cue);
  const rail=s=>({t:'cush',b:cue,s,v:820});
  const first={t:'hit',a:cue,b:2,s:50,v:730};
  const repeat={...first,s:65},last={t:'hit',a:1-cue,b:cue,s:70,v:500};
  const check=(pair,expected)=>{
   const events=[rail(10),rail(20),first,repeat,...pair,rail(90)];
   const copy=JSON.stringify(events);
   const marks=timeline({...shot,frames:shot.frames.slice(),events,relaxed}).marks;
   const mark=marks.find(m=>m.kind==='rail'&&m.t===7);
   assert.equal(mark.third,expected);
   assert.equal(mark.life,expected?(relaxed?36:24):(relaxed?24:16));
   assert.equal(marks.filter(m=>m.third).length,+expected);
   assert.equal(JSON.stringify(events),copy)
  };
  check([rail(70),last],true);
  check([last,rail(70)],false)
 }
});


test('stereo follows the screen in front of the lens and keeps left and right behind it',()=>{
 const tmp=new T.Vector3(),p=new T.Vector3();
 for(const aspect of [390/844,844/390])for(let i=0;i<8;i++){
  const lens=new T.PerspectiveCamera(58,aspect,.12,800),a=i*Math.PI/4;
  const eye=cueEye({x:0,z:0},a);
  lens.position.set(eye.x,eye.y,eye.z);
  lens.lookAt(eye.tx,eye.ty,eye.tz);lens.updateMatrixWorld();
  for(const jump of [false,true]){
   if(jump)jumpLens(lens,aspect,{x:0,z:0,ux:Math.sin(a),uz:-Math.cos(a),height:4},{x:0,z:0});
   let back=0,front=0;
   for(const x of [-20,-10,0,10,20])for(let z=-48;z<=48;z+=4){
    const pan=cameraPan(lens,tmp,x,z);
    assert(Number.isFinite(pan)&&Math.abs(pan)<=.9);
    p.set(x,1.12,z).applyMatrix4(lens.matrixWorldInverse);
    if(p.z>0&&Math.abs(p.x)>.001){back++;assert.equal(Math.sign(pan),Math.sign(p.x))}
    if(p.z< -lens.near){
     front++;
     almost(pan,T.MathUtils.clamp(p.set(x,1.12,z).project(lens).x,-.9,.9))
    }
   }
   assert(front);if(!jump)assert(back);
  }
 }
});
test('zoom offsets stay audible in front and distant rear sources approach the centre',()=>{
 const lens=new T.PerspectiveCamera(58,1,.1,800),tmp=new T.Vector3();
 lens.position.set(0,1.12,0);lens.updateMatrixWorld();
 lens.zoom=2;lens.updateProjectionMatrix();lens.projectionMatrix.elements[8]=.4;
 const pan=(x,z)=>cameraPan(lens,tmp,x,z);
 almost(pan(0,-12),-.4);almost(pan(0,0),0);almost(pan(0,12),0);
 for(const sign of [-1,1]){
  for(const z of [-1,-.0001,0,.0001,1])almost(pan(sign*8,z),sign*.9);
  assert(Math.abs(pan(sign*8,40))<Math.abs(pan(sign*8,10)))
 }
});
test('a carom rebound cannot turn a wide pass into a near miss or hide a close one',()=>{
 const cases=[
  [5.979013427142722,.8799044449068607,39.486358406756,213.75053904218584],
  [5.713848322248899,.9820107816252859,42.909467205681935,501.1982633581092],
  [4.743046381731369,.7786102134082467,12.449388351116927,749.7675459237574]
 ];
 const dense=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';an=1;return ta')();
 for(const [angle,p,x,y] of cases){
  const st=init('carom4');
  Object.assign(st.balls[2],{x,y});
  const round=v=>Math.round(v*1e6)/1e6;
  const shot={dx:round(Math.sin(angle)),dy:round(-Math.cos(angle)),v:Math.round(40+800*p+1400*p*p)};
  const tape=sim(st,shot),ref=dense(st,shot);
  const base={carom:true,cue:0,balls:st.balls};
  const pass=closePass({...tape,base,world:true,relaxed:true});
  const first=tape.events[0];
  assert.equal(first.t,'cush');
  const i=Math.ceil(first.s/10),path=tape.frames[i].railPath;
  assert(path);assert(!JSON.stringify(tape).includes('railPath'));
  for(let step=0;step<10;step++){
   const frame=ref.frames[(i-1)*10+step+2];
   for(let j=0;j<4;j++)for(let a=0;a<2;a++)assert.equal(path[step*8+2*j+a],frame[3*j+a])
  }
  if(x>30)assert.equal(pass,null);
  else{
   assert.equal(pass.other,2);almost(pass.gap,.2676542);almost(pass.t,8.28748315);
   assert.equal(closePass({...tape,base:{...base,online:true},world:true}),null)
  }
  assert(!sim(st,shot,true,true).frames.some(f=>f.railPath));
  assert(!sim(st,shot,true,false,null,true).frames.some(f=>f.railPath))
 }
});
test('a rounded jaw exit and an adjacent flat rail stay distinct at full and replay speed',()=>{
 for(const [rule,x,z,a,p,jaw] of [
  [8,9.511494258185849,-4.50939008872956,2.0271262381793784,.5746591126732529,true],
  [9,-5.172249021707103,-1.310273177921772,-1.7765408395717617,.7026953835971653,false]
 ]){
  const base={...rack(rule),hand:false,shots:1,balls:[{n:0,x,z},{n:1,x:0,z:24}]};
  const shot={...shoot(base,a,p),base,power:p},e=shot.events[0];
  assert.equal(e.type,'rail');assert.equal(!!e.jaw,jaw);
  assert.deepEqual(Object.keys(e),['type','n','t','v','wall']);
  assert(!JSON.stringify(shot).includes('"jaw'));
  for(const replay of [false,true]){
   const state={...shot,replay},data=timeline(state);
   assert.equal(!!contactPoint(base,shot.frames,e).reject,jaw);
   assert.equal(chooseScene(state,data)?.kind==='reject',jaw)
  }
 }
});
test('the deciding eight stays visible at the pocket when the event falls on a recording tick',()=>{
 const judge=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return ea')();
 const st=init('pool8');st.inHand=false;st.breakShot=false;st.shots=2;
 st.groups={p1:'solid',p2:'stripe'};
 const x=.16770554054528475,z=-.24923895066604018,p=.9775001905392855;
 const a=Math.atan2(25.6-x,z),round=v=>Math.round(v*1e6)/1e6;
 st.balls=[st.balls[0],st.balls.find(b=>b.id===8)];
 Object.assign(st.balls[0],{x:250+10*x,y:500+10*z});
 Object.assign(st.balls[1],{x:250+10*(x+(25.6-x)*.48),y:500+10*z*.52});
 const q={dx:round(Math.sin(a)),dy:round(-Math.cos(a)),v:Math.round(40+800*p+1400*p*p)};
 const base={rule:8,turn:0,balls:st.balls.map(b=>({n:b.id}))};
 const tape=sim(st,q),before=JSON.stringify(tape),won=judge(st,tape).st.over?.winner==='p1';
 assert(won);
 const shot={...tape,base,world:true,scored:won,won};shot.winning=winningBall(shot);
 const e=tape.events.find(ev=>ev.t==='pocket'),data=timeline(shot),pot=data.pots[0];
 assert.equal(e.s,60);assert.equal(pot.n,8);assert.equal(pot.t,e.s/10);
 assert.equal(chooseScene(shot,data).kind,'winner');
 const point=contactPoint(base,tape.frames,e,true),f=tape.frames.find(f=>!f[5]);
 almost(point.x,f[3]/10-25,.00001);almost(point.z,f[4]/10-50,.00001);
 almost(data.reel.x,point.x);almost(data.reel.z,point.z);
 assert.equal(JSON.stringify(tape),before);assert(!before.includes('pocketEntries'));
 assert.equal(sim(st,q,true,true).frames.pocketEntries,undefined)
});
