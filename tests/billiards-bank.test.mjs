import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
