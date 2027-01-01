import test from 'node:test';
import assert from 'node:assert/strict';
import {approach,sightLine} from '../games/billiards/sight.mjs';
import {detent,makeDetent} from '../games/billiards/impact.mjs';
const layout=(x=0,z=-36)=>({turn:0,rule:9,shots:4,balls:[{x:0,z:36,n:0},{x,z,n:1},{x:10,z:-22,n:9}]});
test('thin contact lighting follows the object ball only on a legal cut',()=>{
 const s=layout(1.84,7),a=approach(s,0);
 assert(a.thin&&!a.long);assert.equal(a.ball,s.balls[1]);
 assert(!approach(layout(),0).thin);
 for(const key of ['online','block','hand','winner'])assert(!approach({...s,[key]:true},0));
 assert(!approach(s,Math.PI));
 assert(!approach({...s,balls:[...s.balls,{x:0,z:14,n:2}]},0));
 const carom={...s,carom:true,balls:[...s.balls,{x:8,z:9,n:3}]};
 assert(!approach(carom,0));carom.balls[1].n=2;
 assert(approach(carom,0).thin)
});
test('after a settled long approach there is one camera move and a smooth return',()=>{
 const s=layout();
 for(const slow of [true,false]){
  const lens=sightLine(),before=structuredClone(s);
  const sample=t=>lens.read(s,0,t,true,true,slow)?.behind||0;
  assert.equal(sample(0),0);assert.equal(sample(2200),0);
  let last=0,apex=0,changes=0;
  for(let time=2210;time<=12000;time+=10){
   const x=sample(time);assert(x>=0&&x<=1&&Math.abs(x-last)<.018);
   if(x&&!last)changes++;
   last=x;apex=Math.max(x,apex)
  }
  assert.equal(changes,1);assert.equal(last,0);assert.equal(apex,1);
  assert(!lens.active);assert.deepEqual(s,before)
 }
});
test('touching, skipping or choosing a camera prevents a second surprise move on the same line',()=>{
 for(const mode of ['skip','manual','input']){
  const s=layout(),lens=sightLine(),go=(t,allowed=true,auto=true)=>lens.read(s,0,t,allowed,auto,true);
  go(0);assert.equal(go(4080).behind,1);
  if(mode==='skip')lens.pause();
  else go(4090,mode!=='input',mode!=='manual');
  assert(!lens.active);assert(!go(4150)?.behind&&!go(7960)?.behind);
  assert(!lens.read(s,.001,8100,true,false,true)?.behind);
  assert(!lens.read(s,.001,12900,true,false,true)?.behind)
 }
});
test('fine-control clicks have no tail, rate limit repeats and release all connections on cancellation',()=>{
 for(const r of [16000,44100,48000,96000]){
  const a=detent(r);
  assert.equal(Math.abs(a[0])+Math.abs(a.at(-1)),0);
  assert(a.every(v=>Math.abs(v)<1));assert.equal(a.length,Math.round(r*.026))
 }
 const nodes=[],buffer=[];
 const parts=()=>{const part={connect(){},disconnect(){this.dead=true},stop(){this.stopped=true},start(){},gain:{}};nodes.push(part);return part};
 const tool=makeDetent(),audio={state:'running',createBufferSource:parts,createGain:parts};
 const tap=t=>tool.tap(audio,{},k=>buffer.push(k),t);
 tap(0);tap(64);tap(85);audio.state='suspended';tap(200);tool.stop();
 assert.deepEqual(buffer,['tick','tick']);assert(nodes.every(n=>n.dead))
})
