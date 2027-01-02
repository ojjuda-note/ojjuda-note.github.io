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

test('the opening contact and strongest transfers survive a full rack on both renderers',()=>{
 for(const rule of [8,9])for(const power of [.25,.55,1])for(const angle of [-.02,0,.02]){
  const base=rack(rule),raw=shoot(base,angle,power),shot={base,...raw};
  const before=JSON.stringify([raw.events,raw.next]),data=timeline(shot),first=data.marks[0];
  const at=first.t+.042*60;
  const hits=raw.events.filter(e=>e.type==='hit'&&e.t-raw.events[0].t<=.042);
  const expected=[hits[0],...hits.slice(1).sort((a,b)=>b.v-a.v).slice(0,3)];
  const visible=visibleContacts(data.marks,at);
  assert.deepEqual(visible.map(m=>[m.t,m.from,m.slot]),expected.map(e=>
   [e.t*60,base.balls.findIndex(b=>b.n===e.from),base.balls.findIndex(b=>b.n===e.n)]));
  for(const low of [true,false]){
   const centers=[];
   paintContacts(visible,(x,z,y,a,l,w,color)=>{if(color===0xfff9de)centers.push([x,z])},low);
   assert.deepEqual(centers,visible.slice(0,low?2:4).map(m=>[m.x,m.z]))
  }
  assert.deepEqual(visibleContacts(data.marks,first.t-.001),[]);
  for(const t of [first.t,first.t+.01,first.t+.5,at,first.t+.2]){
   const drawn=visibleContacts(data.marks,t);
   assert.equal(drawn[0].t,first.t);assert(drawn.every(m=>m.t<=t+1e-9&&m.q>=0&&m.q<1))
  }
  assert.deepEqual(visibleContacts(data.marks,at),visible);
  // A later impact belongs to a new group. It gets the first light,
  // while the original cue is still inside the low-power two-light budget.
  const next=data.marks.find(m=>m.t>at+1e-9);
  if(next&&next.t<=first.t+3){
   const later=visibleContacts(data.marks,next.t);
   assert.equal(later[0].t,next.t);assert.equal(later[1].t,first.t)
  }
  assert.deepEqual(decorate(structuredClone(base),data,at,true,true).marks,[]);
  assert.equal(JSON.stringify([raw.events,raw.next]),before)
 }
});
test('the first break flash clears both balls and settles without extra strokes',()=>{
 for(const low of [true,false])for(const energy of [.06,.38,1])for(const cut of [0,-.8,.8]){
  const draw=(q,lead)=>{
   const lines=[];
   paintContacts([{kind:'hit',energy,q,cut,angle:0,x:0,z:0,
    rackPriority:lead?Number.MAX_VALUE:100}],(...args)=>lines.push(args),low);
   return lines
  };
  const start=draw(0,true),mid=draw(.5,true),end=draw(1,true),original=draw(0,false);
  assert.equal(start.length,original.length);
  if(energy<.13)assert.equal(start.length,1);
  start.forEach((line,i)=>{
   assert(line[2]>D&&line[2]<D+.25);
   assert(line[2]>mid[i][2]&&mid[i][2]>end[i][2]);
   assert.deepEqual(line.filter((_,k)=>k!==2),original[i].filter((_,k)=>k!==2))
  });
  assert.deepEqual(end,draw(1,false))
 }
});

test('a new rail leads a fading break and an embedded simultaneous tie keeps solver order',()=>{
 const base={rule:8,shots:0,balls:[0,1,2,3,4,5].map(n=>({n}))};
 const frames=Array.from({length:50},()=>base.balls.flatMap(b=>[100+22*b.n,300,1]));
 const events=[400,1400,2200,2200,900].map((v,a)=>({t:'hit',s:40,a,b:a+1,v}));
 events.push({t:'cush',s:63,b:1,v:800});
 const data=timeline({world:true,base,frames,events});
 const slots=t=>visibleContacts(data.marks,t).map(m=>m.slot);
 assert.deepEqual(slots(4),[1,3,4,2]);
 assert.deepEqual(slots(6.3),[1,1,3,4]);
 assert.equal(visibleContacts(data.marks,6.3)[0].kind,'rail');
 assert.deepEqual(slots(13),[1]);assert.deepEqual(slots(24),[]);
 assert.deepEqual(slots(4),[1,3,4,2])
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

test('a third cushion stays lit behind fresh impacts until it fades on both budgets',()=>{
 for(const cue of [0,1])for(const relaxed of [false,true]){
  const base={cue,carom:true,balls:[{n:0},{n:1},{n:2}]};
  const frames=Array.from({length:100},()=>[11,700,1,489,250,1,180,400,1]);
  const events=[cue,cue,cue,2,2,cue,2].map((b,i)=>({t:'cush',b,s:[10,60,200,234,248,275,285][i],v:880}));
  const tape=JSON.stringify(events);
  const data=timeline({base,frames,events,world:true,relaxed}),life=relaxed?36:24;
  for(const t of [19.9,20,24,25,28,29,20+life-.01,20+life,29,20]){
   const active=t>=20&&t<20+life,visible=visibleContacts(data.marks,t);
   assert(visible.length<=4);
   if(t===29)assert.deepEqual(visible.map(m=>m.t),[28.5,20,27.5,24.8]);
   for(const low of [true,false]){
    const gold=[];
    paintContacts(visible,(x,z,y,a,len,width,tint,alpha)=>{
     if(tint===0xffdf98&&y===1.51)gold.push(alpha)
    },low);
    assert.deepEqual(gold,active?[1-(t-20)/life]:[])
   }
  }
  assert.equal(JSON.stringify(events),tape);
  assert.equal(data.end,frames.length)
 }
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
