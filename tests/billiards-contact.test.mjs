import test from 'node:test';
import assert from 'node:assert/strict';
import {D,rack,shoot} from '../games/billiards/physics.mjs';
import {timeline,decorate,visibleContacts,contactPoint} from '../games/billiards/flair.mjs';
import {paintContacts} from '../games/billiards/scene.mjs';

test('both audio and graphics sample the subframe midpoint, regardless of rack order',()=>{
 const base={balls:[{n:0},{n:14},{n:2}]};
 const frames=[[0,1,0,2,5,0,0,4,0],[0,3,0,4,5,0,0,4,0]];
 const embedded=frames.map(f=>f.map((x,i)=>i%3===2?1:(x+(i%3?50:25))*10));
 const p=contactPoint(base,frames,{type:'hit',from:0,n:14,t:.5/60,v:128});
 const q=contactPoint(base,embedded,{t:'hit',a:0,b:1,s:5,v:1280},true);
 assert.deepEqual(p,q);
 assert.equal(p.x,1.5);assert.equal(p.z,3.5);
 assert.equal(p.energy,.8);
 assert.equal(contactPoint(base,frames,{type:'hit',from:0,n:4,t:0,v:10}),undefined)
});

test('incoming cut follows physical offset on both sides and at different powers',()=>{
 for(const p of [.3,.55,1])for(const k of [-.92,-.75,-.5,-.25,0,.25,.5,.75,.92]){
  const base={...rack(9),shots:1,balls:[{n:0,x:0,z:10},{n:1,x:D*k,z:0}]};
  const shot={...shoot(base,0,p),base},data=timeline(shot),mark=data.marks[0];
  assert.equal(mark.kind,'hit');
  assert(Math.abs(mark.cut+k)<.002);
  const location=contactPoint(base,shot.frames,shot.events[0]);
  assert.equal(location.x,mark.x);assert.equal(location.z,mark.z);
  assert.deepEqual(visibleContacts(data.marks,mark.t-.05),[]);
  const draw=()=>decorate(structuredClone(base),data,mark.t+2,true,false).marks;
  assert.deepEqual(draw(),draw());
  assert.deepEqual(decorate(structuredClone(base),data,mark.t,true,true).marks,[]);
  assert.deepEqual(decorate(structuredClone(base),data,mark.t,false,false).marks,[])
 }
});

test('third cushion counts the second player’s cue only and does not change the clock',()=>{
 const base={cue:1,carom:true,balls:[{n:0},{n:1},{n:2}]};
 const frames=Array.from({length:80},()=>[11,700,1,489,250,1,180,400,1]);
 const events=[1,0,1,2,1,1].map((b,i)=>({t:'cush',b,s:i*50,v:880}));
 const data=timeline({base,frames,events,world:true});
 assert.equal(data.end,frames.length);
 assert.deepEqual(data.marks.filter(m=>m.third).map(m=>[m.x,m.z,m.t]),[[25,-25,20]]);
 assert.equal(visibleContacts(data.marks,44).length,0);
 assert.deepEqual(visibleContacts(data.marks,23).map(m=>m.t),[20,15,10]);
 const jaw=contactPoint({balls:[{n:3}]},[[24,1,0]],{type:'rail',wall:'right',n:3,t:0,v:36});
 assert.deepEqual([jaw.x,jaw.z],[25,2.6])
});

test('landing fades, chain reaction uses one bounded batch, no ghost event after seek',()=>{
 const mark={t:12,x:0,z:0,angle:1.4,cut:0,energy:1,life:9};
 for(const kind of ['land','rail','hit']){
  const marks=Array.from({length:28},()=>({...mark,kind}));
  for(const low of [true,false]){
   const render=t=>{
    const lines=[];paintContacts(visibleContacts(marks,t),(...args)=>lines.push(args),low);
    return lines
   };
   const lines=render(14);
   assert(lines.length>0&&lines.length<=(low?22:80));
   assert(lines.every(a=>a.every(Number.isFinite)&&a.at(-1)<=1&&a.at(-1)>=0));
   assert.deepEqual(render(32),[]);assert.deepEqual(render(9),[]);assert.deepEqual(lines,render(14))
  }
 }
});
