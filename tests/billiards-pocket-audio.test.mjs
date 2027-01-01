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
   assert.equal(point.t,e.s/10);
   assert.deepEqual(e,before)
  }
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
