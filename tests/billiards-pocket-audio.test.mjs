import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contactPoint} from '../games/billiards/flair.mjs';
import {pocketSpeed,replayCursor} from '../games/billiards/sound/studio.mjs';

const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
const start=html.indexOf('var uh=500'),end=html.indexOf('var H0={}',start);
const {init,sim}=Function(html.slice(start,end)+';return {init:nn,sim:ta}')();

function shot(v,z,dir,sign,legacy=false){
 const base=init('pool8');
 base.balls=base.balls.slice(0,2);
 Object.assign(base.balls[0],{x:250+dir*165,y:500+sign*z*10});
 Object.assign(base.balls[1],{x:200,y:200});
 return {base,world:true,...sim(base,{dx:dir,dy:0,v,side:0,top:0},true,legacy)}
}

test('fast side and corner jaw returns remain distinct from adjacent cushion hits',()=>{
 for(const dir of [-1,1])for(const sign of [-1,1])for(const v of [200,570,1100,1450,2100,2500]){
  for(const z of [2.35,2.45,2.8,4,47.25,47.5,47.6]){
   const {base,frames,events}=shot(v,z,dir,sign);
   const e=events[0],before={...e};
   assert.equal(e.t,'cush');
   const point=contactPoint(base,frames,e,true);
   assert.equal(!!point.reject,z<2.6||z>47.4);
   assert.equal(Math.sign(point.x),dir);
   if(point.reject){
    if(v===200&&z===2.35){
     // A longer departure now fits the lip without speeding up.
     const r=e.railTurn;
     assert.equal(r.right-r.left,6);
     const incoming=Math.hypot(r.ax-r.x,r.az-r.z)*6/(r.t-r.left);
     const outgoing=Math.hypot(r.bx-r.x,r.bz-r.z)*6/(r.right-r.t);
     assert.ok(Math.abs(incoming-e.v/10)<1e-7);
     assert.ok(outgoing<=incoming&&outgoing>=.65*incoming);
     assert.ok(Math.abs(incoming-r.incoming)<1e-7&&Math.abs(outgoing-r.outgoing)<1e-7);
     for(let i=r.left;i<r.right;i++)assert.equal(frames[i].jawPass,r)
    }
    if(v===200&&z===47.6){
     // Three frames fit this slow corner without exceeding the
     // incoming speed by more than the same 3% as a short return.
     const r=e.railTurn;
     assert.equal(r.right-r.left,3);
     assert.ok(r.speed*10<=1.03*e.v&&r.speed*10>=.65*e.v);
     assert.ok(r.t>r.left&&r.t<r.right);
     const incoming=Math.hypot(r.ax-r.x,r.az-r.z)*6/(r.t-r.left);
     const outgoing=Math.hypot(r.bx-r.x,r.bz-r.z)*6/(r.right-r.t);
     assert.ok(Math.abs(incoming-r.speed)<1e-7&&Math.abs(outgoing-r.speed)<1e-7);
     for(let i=r.left;i<r.right;i++)assert.equal(frames[i].jawPass,r)
    }
    assert.ok(e.railTurn?.jaw);
    assert.equal(point.t,e.railTurn.t);
    const {x,z:along,jaw}=e.railTurn;
    assert.ok(Math.abs(Math.hypot(x-jaw.x,along-jaw.z)-11)<1e-8);
    assert.ok(Math.abs(point.z-sign*(z<2.6?2.6:47.4))<1e-8)
   }else{
    assert.equal(point.t,e.railTurn.t);
    assert.ok(point.t>=e.s/10+.9-1e-9&&point.t<=e.s/10+1+1e-9);
    assert.equal(e.railTurn.x,dir>0?489:11)
   }
   assert.deepEqual(e,before)
  }
 }
});

test('a local jaw return reaches the lip once and a clean pot has no return sound',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const frame=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const sign of [-1,1])for(const dir of [-1,1])for(const z of [2.35,47.6])for(const v of [200,1450]){
  const tape=shot(v,z,dir,sign),{base,frames,events}=tape,e=events[0];
  const p=contactPoint(base,frames,e,true),at=t=>frame(base,frames,t,true).balls[0];
  const gap=t=>Math.hypot(at(t).x-p.x,at(t).z-p.z);
  assert.ok(p.reject&&e.railTurn.jaw);
  assert.ok(Math.abs(gap(p.t)-1.1)<1e-7);
  for(const dt of [-.02,-.001,.001,.02])assert.ok(gap(p.t+dt)>1.1);
  const play=replayCursor(),heard=[];
  const step=t=>play(tape,t,(kind,v,hit)=>{if(hit===e)heard.push(kind)});
  step(p.t-.0001);assert.deepEqual(heard,[]);
  step(p.t);step(p.t);assert.deepEqual(heard,['rail']);
  assert.equal(shot(v,z,dir,sign,true).events.some(h=>h.railTurn),false);
  assert.ok(!JSON.stringify(tape).includes('railTurn'));
  const pot=shot(1450,0,dir,sign),first=pot.events[0];
  assert.equal(first.t,'pocket');
  assert.equal(contactPoint(pot.base,pot.frames,first,true).reject,undefined)
 }
});

test('pool replay retains the live pocket speed even without a recorded velocity',()=>{
 for(const legacy of [false,true])for(const dir of [-1,1])for(const sign of [-1,1]){
  const bands=new Set();
  for(const v of [200,570,1100,2100]){
   const q=shot(v,0,dir,sign,legacy),e=q.events[0],before={...e};
   assert.equal(e.t,'pocket');
   const speed=pocketSpeed(q.frames,e);
   assert(speed>0&&speed<=v/10+.01);
   bands.add(speed<31?'soft':speed<77.5?'medium':'hard');
   const calls=[],run=replayCursor();
   for(const t of [0,e.s/10,e.s/10])run(q,t,(kind,n)=>{if(kind==='pot')calls.push(n)});
   assert.deepEqual(calls,[speed]);
   assert.deepEqual(e,before)
  }
  assert.equal(bands.size,3)
 }
 assert.equal(pocketSpeed([],{v:310}),31);
 assert.equal(pocketSpeed([],{s:0,b:0}),48)
});

import {rollMix} from '../games/billiards/impact.mjs';
import {shoot,rack,D,prepareShot} from '../games/billiards/physics.mjs';
const club=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
const frame=Function(club.slice(club.indexOf('function frame(base'),club.indexOf('// Frame intervals'))+';return frame')();
test('standalone breaks align cue, object, stereo impact and cloth sound before the rack moves',()=>{
 for(const rule of [8,9])for(const p of [.57,.8,1])for(const aim of [-.02,0,.02]){
  const base=rack(rule),shot=shoot(base,aim,p);
  const {frames,events}=shot,hit=events[0],first=frames.firstHit;
  assert.equal(hit.type,'hit');
  const t=hit.t*60,i=Math.floor(t),at=frame(base,frames,t,false),[c,b]=at.balls;
  const expected=52*Math.cos(aim)-Math.sqrt(D*D-(52*Math.sin(aim))**2);
  assert(Math.abs(c.x-expected*Math.sin(aim))<1e-8);
  assert(Math.abs(c.z-(27-expected*Math.cos(aim)))<1e-8);
  assert(Math.abs(Math.hypot(c.x-b.x,c.z-b.z)-D)<1e-8);
  for(const ball of at.balls.slice(1)){
   const start=base.balls.find(v=>v.n===ball.n);
   assert.deepEqual([ball.x,ball.z],[start.x,start.z])
  }
  const point=contactPoint(base,frames,hit);
  assert(Math.hypot(point.x-(c.x+b.x)/2,point.z-(c.z+b.z)/2)<1e-8);
  const mixes=rollMix(frames[i],frames[i+1],false,0,{audioPan:()=>0},i,(t-i)/2,null,null,first);
  assert.equal(mixes[1],null);
  assert.equal(mixes[0].speed,first.speed);
  const job=prepareShot(base,aim,p,0,0,0);
  let result=job.next();while(!result.done)result=job.next();
  assert.deepEqual(result.value.frames.firstHit,first);
  assert(!JSON.stringify(shot).includes('firstHit'));
  assert.equal(shoot({...base,online:true},aim,p).frames.firstHit,undefined)
 }
});
test('local break chains keep unstruck balls still, including on a backward seek',()=>{
 for(const rule of [8,9])for(const p of [.65,.84,1])for(const aim of [-.02,0,.02]){
  const base=rack(rule),{frames,events}=shoot(base,aim,p);
  const seen=new Set([0]),hits=events.filter(e=>e.type==='hit'&&e.t-events[0].t<=.042);
  assert(hits.length>3);
  for(const e of hits){
   const c=e.contact,t=e.t*60;
   assert(c&&Number.isFinite(c.cut)&&Math.abs(c.cut)<=1.000001);
   assert(!Object.keys(e).includes('contact'));
   const mark=contactPoint(base,frames,e);
   assert.deepEqual([mark.x,mark.z],[(c.ax+c.bx)/2,(c.az+c.bz)/2]);
   const at=frame(base,frames,t),[a,b]=[e.from,e.n].map(n=>at.balls.find(v=>v.n===n));
   assert(Math.abs(Math.hypot(a.x-b.x,a.z-b.z)-D)<.01);
   const before=t-.001,i=Math.floor(before),prior=frame(base,frames,before);
   const calls=new Set();
   rollMix(frames[i],frames[i+1],false,0,{audioPan(x,z){
    calls.add(prior.balls.find(v=>v.x===x&&v.z===z)?.n);return 0
   }},i,before-i,prior.balls,null,frames.firstHit);
   for(const n of [e.from,e.n])if(!seen.has(n)){
    const start=base.balls.find(v=>v.n===n),ball=prior.balls.find(v=>v.n===n);
    assert.deepEqual([ball.x,ball.z],[start.x,start.z]);
    assert(!calls.has(n));
    seen.add(n)
   }
  }
  assert(!JSON.stringify(events).includes('"contact"'));
  for(const state of [{...base,shots:1},{...base,online:true},{...base,missionPocket:true}]){
   const q=shoot(state,aim,p);
   assert(!q.frames.firstHit?.paths&&!q.events.some(e=>e.contact))
  }
 }
});
test('first World cloth voice uses one simulation step, subsequent segments use ten',()=>{
 const table={audioPan:()=>0};
 for(const kind of ['pool8','carom3','carom4'])for(const legacy of [false,true])
 for(const v of [120,200,480,650,760,900,1200,1550,2000,2500,3100])for(const dx of [-1,1]){
  const base=init(kind);
  base.balls.splice(1);
  Object.assign(base.balls[0],{x:250,y:500});
  const {frames}=sim(base,{dx,dy:0,v,side:0,top:0},true,legacy);
  const speed=i=>rollMix(frames[i],frames[i+1],true,0,table,i)[0].speed;
  const first=speed(0),next=speed(1);
  assert(Math.abs(first-v/10)<.2);
  assert.equal(first>=62,v>=620);
  assert(next<=first+.003&&first-next<1);
 }
 assert.equal(rollMix([0,0,0],[2,0,0],false,0,table,0)[0].speed,120)
});
