import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
