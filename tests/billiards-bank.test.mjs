import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {replayCursor} from '../games/billiards/sound/studio.mjs';
import {rollMix} from '../games/billiards/impact.mjs';
import {rack,shoot,prepareShot} from '../games/billiards/physics.mjs';
import {snapshot,rebuild,notebook} from '../games/billiards/notebook.mjs';

const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
const {sim,init}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {sim:ta,init:nn}')();
const power=v=>(Math.sqrt(6400+560*(v-4))-80)/280;
const rad=180/Math.PI,D=12.5,d=4.25/D,w=48.25/D;
// Alciatore TP B.28, 9' Olhaussen through-diamond observations, and TP B.27
// groove geometry. Speeds below are independent simulated inputs, not measured.
const data=[1.38,2.72,3.89,5.07,6.38,7.74];
function setup(host,i,v){
 const x=(i+1)/2,s=(data[i]-x)/(w+2*d),a=x+d*s;
 const ref=Math.atan(a/w)*rad,theta=Math.atan(s),dx=Math.cos(theta),dy=Math.sin(theta);
 const cx=25-(host?1.1:1.12),cz=-50+D*a;
 // Keep the cue clear of the returning ball during the sampling interval.
 const state=host?init('pool8'):rack(9);
 Object.assign(state,{breakShot:false,shots:1,hand:false,inHand:false,bankV:1});
 state.balls.slice(2).forEach(b=>{if(host)b.on=false;else b.out=true});
 for(const [j,offset] of [12,8].entries()){
  const x=cx-offset*dx,z=cz-offset*dy;
  Object.assign(state.balls[j],host?{x:250+10*x,y:500+10*z}:{x,z})
 }
 const angle=Math.PI/2+theta,p=power(v);
 const play=(b,legacy=false)=>host?sim(b,{v:10*v,dx,dy,top:0,side:0},true,legacy):shoot(b,angle,p);
 return {state,play,angle,p,ref}
}
function angleAfterRail(q,host){
 const [first,rail,next]=q.events;
 assert.equal(first.type??first.t,'hit');
 assert.equal(rail.t==='cush'?rail.b:rail.type==='rail'?rail.n:null,1);
 const k=Math.ceil(host?rail.s/10:rail.t*60)+2;
 if(next)assert.ok((host?next.s/10:next.t*60)>k+3,'second contact in sampling window');
 const [,,,x1,z1]=q.frames[k],[,,,x2,z2]=q.frames[k+3];
 return Math.atan2(z2-z1,x1-x2)*rad
}
for(const host of [false,true])test((host?'embedded 8':'standalone 9')+' ball: sliding banks and unchanged break',()=>{
 let sum=0,old=0;
 for(let i=0;i<6;i++)for(const v of [80,120,160]){
  const {state,play,ref}=setup(host,i,v);
  const before=angleAfterRail(play({...state,bankV:0}),host);
  const after=angleAfterRail(play(state),host);
  assert.ok(Math.abs(after-ref)<1.5);
  sum+=Math.abs(after-ref);old+=Math.abs(before-ref)
 }
 assert.ok(sum/18<.7&&old/18>8);
 const {state,play}=setup(host,3,120);
 const unchanged=(base,legacy)=>{
  const fresh=play(base,legacy),prior=play({...base,bankV:0},legacy);
  if(!host)prior.next.bankV=fresh.next.bankV;
  assert.deepEqual(fresh,prior)
 };
 unchanged({...state,shots:0,breakShot:true});
 if(host)unchanged(state,true);
 else{unchanged({...state,missionPocket:1});unchanged({...state,online:true})}
});
test('new banks, untagged shots and sliced preparation keep their own trajectories',()=>{
 const {state,play,angle,p}=setup(false,3,120);
 const row=snapshot(state,'nine',angle,p,[0,0,0]),old={...row};delete old.bankV;
 const read=r=>play(rebuild(JSON.parse(JSON.stringify(r)),'nine'));
 const fresh=play(state),prior=play({...state,bankV:0});
 assert.notDeepEqual(fresh.frames.at(-1),prior.frames.at(-1));
 assert.deepEqual(read(row).frames,fresh.frames);
 assert.deepEqual(read(old).frames,prior.frames);
 const book=notebook('nine',null);book.pin(old);book.pin(row);
 assert.equal(book.read('pinned').length,2);
 const job=prepareShot(state,angle,p,0,0,0);let step;
 do{step=job.next()}while(!step.done);
 assert.deepEqual(step.value,fresh)
});

const club=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
const frame=Function(club.slice(club.indexOf('function frame('),club.indexOf('// Frame intervals'))+';return frame')();
const flair=readFileSync(new URL('../games/billiards/flair.mjs',import.meta.url),'utf8');
const mark=Function('const clamp=x=>x;'+flair.slice(flair.indexOf('function worldRail'),flair.indexOf('// Keep the newest contacts')).replace('export function','function')+';return contactPoint')();
for(const host of [false,true])test('bank drawing and impact share the rubber contact in '+(host?'embedded':'standalone')+' pool',()=>{
 for(let i=0;i<6;i++)for(const v of [80,120,160]){
  const {state,play}=setup(host,i,v),q=play(state),e=q.events[1],t=host?e.s/10:e.t*60;
  const base=host?{balls:state.balls.map(b=>({n:b.id}))}:state;
  const at=k=>frame(base,q.frames,k,host).balls[1];
  const original=JSON.stringify(q.frames);
  const impact=mark(base,q.frames,e,host);
  assert.equal(impact.t,t);
  assert.ok(Math.abs(at(t).x+(host?1.1:1.12)-25)<1e-6);
  assert.equal(impact.x,25);
  assert.ok(Math.abs(impact.z-at(t).z)<1e-6);
  assert.ok(at(t-.02).x<at(t).x&&at(t+.02).x<at(t).x);
  assert.ok(Math.abs(at(t/60*60).x-at(t).x)<1e-9);
  assert.equal(JSON.stringify(q.frames),original);
  assert.equal(play({...state,bankV:0}).frames.bank,undefined);
  if(host)assert.equal(play(state,true).frames.bank,undefined)
 }
});
test('standalone sliding banks follow the inbound line all the way to the rubber',()=>{
 // Recover the measured groove line from the same through-diamond data.
 for(const v of [80,120,160,220])for(let i=0;i<6;i++){
  const {state,play,angle,ref}=setup(false,i,v);
  state.bankV=2;
  const q=play(state),{frames,events}=q,bank=frames.bank;
  const at=t=>frame(state,frames,t,false).balls[1];
  const hit=at(bank.t),from=at(bank.t-.08),to=at(bank.t+.08);
  const impact=mark(state,frames,events[1],false);
  const theta=angle-Math.PI/2;
  const expectedZ=-50+D*((i+1)/2+d*Math.tan(theta));
  assert.ok(Math.abs(Math.atan2(hit.z-from.z,hit.x-from.x)-theta)<1e-8);
  assert.ok(Math.abs(hit.z-expectedZ)<1e-8);
  assert.ok(Math.abs(hit.x-23.88)<1e-9);
  assert.equal(impact.t,bank.t);
  assert.ok(Math.abs(impact.z-expectedZ)<1e-8);
  assert.ok(Math.abs(Math.atan2(to.z-hit.z,hit.x-to.x)*rad-ref)<1.5);
  assert.ok(Math.abs(angleAfterRail(q,false)-ref)<1.5)
 }
});

test('a ball near any straight cushion can rebound during the same step as the hit',()=>{
 for(const axis of ['x','z'])for(const sign of [-1,1])for(const gap of [.02,.4,3]){
  const other=axis==='x'?'z':'x',wall=sign*((axis==='x'?25:50)-1.12);
  const theta=.67,u=Math.cos(theta)*sign,v=Math.sin(theta);
  const s=rack(9);Object.assign(s,{shots:1,hand:false,bankV:2});
  s.balls.slice(2).forEach(b=>b.out=true);
  for(let j=0;j<2;j++){
   const p=gap+4*(1-j);
   s.balls[j][axis]=wall-p*u;s.balls[j][other]=-10-p*v
  }
  const a=axis==='x'?Math.atan2(u,-v):Math.atan2(v,-u);
  const {frames,events}=shoot(s,a,.82),bank=frames.bank;
  assert.ok(events[0].t<events[1].t&&events[1].type==='rail');
  if(gap===.02)assert.equal(Math.ceil(events[0].t*360),Math.ceil(events[1].t*360));
  assert.ok(Math.abs(bank[axis]-wall)<1e-9&&Math.abs(bank[other]+10)<1e-9);
  const at=t=>frame(s,frames,t,false).balls[1];
  assert.ok(Math.abs(at(bank.t)[other]+10)<1e-8);
  assert.ok(at(bank.t-.002)[axis]*sign<wall*sign);
  assert.ok(at(bank.t+.002)[axis]*sign<wall*sign);
  assert.ok(events.every((e,j)=>!j||e.t>=events[j-1].t))
 }
});

test('standalone direct banks preserve the two sound times and allow cancellation',()=>{
 const build=Function(`
  const audio={currentTime:1,sampleRate:48000},breakVoices=new Set(),calls=[];
  let queuedRail,bankAttack;
  const contactPoint=(base,frames,e,world)=>({world:!!world});
  const replayRate=()=>.03,showDirector=()=>true,cameraTime=(t,s,r,inverse)=>inverse?t*4:t/4;
  function sound(type,v,p,e,events,batch){
   const start=t=>calls.push([type,v,p.world,t]);
   if(batch)batch.push(start);else start(audio.currentTime);
   return true
  }
  ${club.slice(club.indexOf('function tableContact('),club.indexOf('function prepareBreak('))}
  return {calls,send:(shot,e)=>tableContact(shot,e.type,e.v,e),cancel(){queuedRail=null;calls.length=0}}
 `);
 for(const replay of [false,true]){
  const events=[{type:'hit',from:0,n:1,t:.01,v:155},{type:'rail',n:1,t:.0102,v:120},
   {type:'hit',from:0,n:1,t:.013,v:31}];
  const shot={events,base:{shots:1,bankV:2},frames:{bank:{t:events[1].t*60}},replay};
  const a=build();
  a.send(shot,events[0]);
  assert.equal(a.calls.length,3);
  for(const e of events.slice(1))a.send(shot,e);
  assert.deepEqual(a.calls.map(x=>x[0]),['hit','rail','hit']);
  for(let i=1;i<3;i++)
   assert.ok(Math.abs(a.calls[i][3]-a.calls[0][3]-(events[i].t-.01)*(replay?2:1))<1e-9)
 }
 for(const mode of ['normal','replay','cancel','old','cluster','slow','online','different']){
  const hit={type:'hit',t:.3,v:120,from:0,n:1},rail={type:'rail',t:.312,v:76,n:mode==='different'?2:1};
  const shot={base:{shots:1,bankV:mode==='old'?1:2,online:mode==='online'},frames:{bank:{t:rail.t*60}},
   events:[hit,rail],replay:mode==='replay',scene:mode==='slow'?{}:null};
  if(mode==='cluster')shot.events.push({type:'hit',t:.315});
  const a=build();
  a.send(shot,hit);
  const paired=['normal','replay','cancel'].includes(mode);
  assert.equal(a.calls.length,paired?2:1,mode);
  if(mode==='cancel')a.cancel();
  a.send(shot,rail);
  assert.equal(a.calls.length,mode==='cancel'?1:2);
  assert.deepEqual(a.calls.at(-1).slice(0,3),['rail',76,false]);
  if(paired&&mode!=='cancel')assert.ok(Math.abs(a.calls[1][3]-a.calls[0][3]-(shot.replay ? .024 : .012))<1e-9)
 }
});

test('saved pre-bank, first-generation and fractional banks stay distinct',()=>{
 const {state,play,angle,p}=setup(false,4,120);
 const book=notebook('nine',null);
 for(const bankV of [0,1,2]){
  const s={...state,bankV},q=play(s);
  if(bankV===1)assert.ok(Math.abs(q.frames.bank.z+14.970727135277606)<1e-8);
  const row=JSON.parse(JSON.stringify(snapshot(s,'nine',angle,p,[0,0,0])));
  book.pin(row);
  const base=rebuild(row,'nine');
  assert.equal(base.bankV,bankV);
  const job=prepareShot(base,angle,p,0,0,0);let part;
  do{part=job.next()}while(!part.done);
  assert.deepEqual(part.value.frames,q.frames);
  assert.deepEqual(part.value.events,q.events);
  assert.deepEqual(part.value.frames.bank,q.frames.bank)
 }
 assert.equal(book.read('pinned').length,3);
 for(const skip of [{online:true},{shots:0},{missionPocket:1}]){
  const q=play({...state,...skip,bankV:2}),old=play({...state,...skip,bankV:1});
  assert.deepEqual(q.frames,old.frames);assert.deepEqual(q.events,old.events);
  assert.equal(q.frames.bank,undefined)
 }
});

test('a paused cushion marker survives a seconds-to-frame round trip without early flashes',()=>{
 const visible=Function(flair.slice(flair.indexOf('function visibleContacts'),flair.indexOf('// Count only balls'))+';return visibleContacts')();
 const marks=[{t:3.7,life:16,kind:'rail'}];
 assert.equal(visible(marks,3.7/60*60)[0].q,0);
 assert.equal(visible(marks,3.7-.00001).length,0)
});
for(const host of [false,true])test('rolling stereo follows the visible bank and changes pitch at contact in '+(host?'8':'9')+' ball',()=>{
 for(let i=0;i<6;i++)for(const v of [80,120,160,220]){
  const {state,play}=setup(host,i,v),{frames}=play(state),bank=frames.bank;
  const base=host?{balls:state.balls.map(b=>({n:b.id}))}:state;
  assert.ok(bank.incoming>bank.outgoing&&bank.outgoing>0&&bank.incoming<v);
  const low=Math.ceil(bank.t)-1,high=Math.floor(bank.t)+1+(host?1:0);
  for(const at of [(low+bank.t)/2,bank.t,(bank.t+high)/2]){
   const k=Math.floor(at),{balls}=frame(base,frames,at,host),ball=balls[bank.slot];
   const pan=(x,z)=>Math.tanh(x-bank.x+.4);
   let coords;
   const table={audioPan(x,z){coords=[x,z];return pan(x,z)}};
   const mix=rollMix(frames[k],frames[k+1],host,0,table,k,at-k,balls,bank)[1];
   assert.deepEqual(coords,[ball.x,ball.z]);
   assert.equal(mix.pan,pan(ball.x,ball.z)*.78);
   if(host&&at<bank.t)assert.ok(mix.speed>=bank.incoming&&mix.speed<=bank.launch.speed);
   else assert.equal(mix.speed,at<bank.t?bank.incoming:bank.outgoing);
   assert.ok(mix.level>0&&mix.level<=.021)
  }
 }
});
test('equal frame endpoints are silent unless the solver recorded a rebound',()=>{
 const sample=Object.freeze([0,0,0,23,0,0]),table={audioPan:()=>0};
 const bank={slot:1,t:.5,incoming:120,outgoing:93};
 const mix=(time,b)=>rollMix(sample,sample,false,0,table,0,time,null,b)[1];
 assert.equal(mix(.5),null);
 assert.equal(mix(.4,bank).speed,120);
 assert.equal(mix(.5,bank).speed,93)
});
test('8 ball rolls continuously from the hit to the cushion on the event clock',()=>{
 for(let i=0;i<6;i++)for(let v=80;v<=220;v+=20){
  const {state,play}=setup(true,i,v),{events,frames}=play(state),bank=frames.bank;
  const base={balls:state.balls.map(b=>({n:b.id}))},first=events[0].s/10;
  const draw=t=>frame(base,frames,t,true).balls;
  const volume=t=>{
   const k=Math.floor(t);
   return rollMix(frames[k],frames[k+1],true,0,{audioPan:()=>0},k,t-k,draw(t),bank)[1]
  };
  assert.equal(volume(first-.001),null);
  assert.ok(Math.abs(volume(first).speed-events[0].v*.098)<1e-8);
  const dt=(bank.t-first)/120;
  let previous=draw(first)[1],speed=volume(first).speed;
  for(let k=1;k<=120;k++){
   const t=k===120?bank.t:first+dt*k,b=draw(t)[1];
   const ratio=Math.hypot(b.x-previous.x,b.z-previous.z)*60/dt/v;
   assert.ok(ratio>.8&&ratio<1.1);
   const next=volume(t);
   assert.ok(next&&next.speed<=speed&&next.speed>0);
   previous=b;speed=next.speed
  }
 }
});
test('sub-frame 8-ball banks keep both solver contacts in live sound, seek and replay',()=>{
 const cases=[
  [3,207.17142638401128,422.2747292753224,569.8912598741548,484.5691094968362,596.6655540884407],
  [5,103.95731407101266,469.61275516742603,816.4459571381445,485.712141489567,840.3970845081657],
  [0,119.80727960821241,447.5569814227511,775.2568969781296,486.52126554025574,790.6569702900105]
 ];
 const due=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due');
 for(const [i,v,x,y,ox,oy] of cases){
  const {state,play}=setup(true,i,v);
  Object.assign(state.balls[0],{x,y});Object.assign(state.balls[1],{x:ox,y:oy});
  const shot=play(state),{frames,events}=shot,[hit,rail]=events;
  const base={balls:state.balls.map(b=>({n:b.id}))},draw=t=>frame(base,frames,t,true).balls;
  const first=hit.bankTime,last=rail.bankTime;
  assert.ok(0<first&&first<last&&last-first<1);
  assert.equal(frames.bank.t,last);
  assert.equal(frames.bank.launch.t,first);
  assert.ok(!JSON.stringify(shot).includes('bankTime'));
  assert.ok(!JSON.stringify(shot).includes('bankCentres'));
  const [cue,ball]=draw(first);
  assert.ok(Math.abs(Math.hypot(cue.x-ball.x,cue.z-ball.z)-2.2)<1e-6);
  assert.ok(Math.hypot(cue.x-draw(0)[0].x,cue.z-draw(0)[0].z)*60/first<=v*1.01);
  assert.equal(draw(last)[1].x,23.9);
  const point=mark(base,frames,hit,true);
  assert.ok(Math.abs(point.x-(cue.x+ball.x)/2)<1e-6);
  const dt=(last-first)/40;
  let prev=ball;
  for(let j=1;j<=40;j++){
   const t=j===40?last:first+dt*j,b=draw(t)[1];
   const speed=Math.hypot(b.x-prev.x,b.z-prev.z)*60/dt;
   assert.ok(Math.abs(speed-frames.bank.incoming)<1);
   prev=b
  }
  const out=[],emit=kind=>{if(kind!=='cue')out.push(kind)},run=replayCursor();
  const tape={...shot,world:true};
  for(const e of [hit,rail]){
   const t=e.bankTime,ready=position=>due(shot,{anim:{i:Math.floor(position),position}},10)(e);
   assert.equal(mark(base,frames,e,true).t,t);
   assert.equal(ready(t-.00001),false);
   assert.equal(ready(t/60*60),true);
   run(tape,t-.00001,emit);
   assert.equal(out.length,e===hit?0:1);
   run(tape,t/60*60,emit);
   run(tape,t,emit)
  }
  assert.deepEqual(out,['hit','rail']);
  out.length=0;
  const resume=replayCursor(true);
  resume(tape,first/60*60,emit);resume(tape,last,emit);
  assert.deepEqual(out,['rail']);
  assert.ok(play(state,true).events.every(e=>e.bankTime===undefined))
 }
});

test('local contact delivery shares fractional ticks with replay without moving online events',()=>{
 const due=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due');
 const ready=(mode,position,e)=>due({frames:[]},{mode,anim:{position,i:Math.floor(position)}},10)(e);
 for(const t of ['hit','cush','pocket','land'])for(let s=1;s<601;s++){
  const e={s,t,v:320,b:1},at=s/10;
  assert.equal(ready('local',at-1e-5,e),false);
  assert.equal(ready('local',at/60*60,e),true);
  assert.equal(ready('online',at,e),s%10===0);
  assert.equal(ready('online',Math.ceil(at),e),true)
 }
 for(const p of [.25,.55,.85,1]){
  const shot=sim(init('pool8'),{dx:0,dy:-1,top:0,side:0,v:Math.round(40+800*p+1400*p*p)},true,false);
  const first=shot.events.find(e=>e.t==='hit'),time=first.s/10;
  for(const hz of [30,60,90,120,144]){
   const dt=60/hz;
   for(let phase=0;phase<dt;phase+=.05){
    const at=phase+dt*Math.ceil((time-phase)/dt-1e-10);
    assert.equal(ready('local',at-dt,first),false);
    assert.equal(ready('local',at,first),true)
   }
  }
 }
});
