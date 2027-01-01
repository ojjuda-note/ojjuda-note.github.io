import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crowdVoice} from '../games/billiards/crowd.mjs';
const gain=()=>({disconnects:0,connect(){},disconnect(){this.disconnects++}});
function voice(){return {starts:0,stops:0,disconnects:0,connect(g){return g},start(){this.starts++},stop(){this.stops++},disconnect(){this.disconnects++}}}
test('new cheer interrupts previous cheer; late onended cannot clear new voice',()=>{
 const player=crowdVoice(),a=voice(),b=voice(),ga=gain(),gb=gain();
 player.play(a,ga,{});const late=a.onended;player.play(b,gb,{});assert.equal(a.stops,1);late();const last=b.onended;player.stop();assert.equal(b.stops,1);last();assert.equal(ga.disconnects,1);assert.equal(gb.disconnects,1)
});
test('stop is idempotent; natural end releases voice',()=>{
 const player=crowdVoice(),a=voice();player.play(a,gain(),{});player.stop();player.stop();assert.equal(a.stops,1);
 const b=voice();player.play(b,gain(),{});b.onended();player.stop();assert.equal(b.stops,0)
});
test('start failure cleans both nodes and permits another cheer',()=>{
 const player=crowdVoice(),a=voice(),ga=gain();a.start=()=>{throw Error('start failed')};assert.throws(()=>player.play(a,ga,{}));assert.equal(a.disconnects,1);assert.equal(ga.disconnects,1);player.stop();assert.equal(a.stops,0);const b=voice();player.play(b,gain(),{});assert.equal(b.starts,1)
});
test('stop failure does not block future play',()=>{
 const player=crowdVoice(),a=voice(),b=voice();a.stop=()=>{throw Error('ended')};player.play(a,gain(),{});player.play(b,gain(),{});assert.equal(b.starts,1)
});
test('stop disconnects both audio nodes even before ended is delivered',()=>{
 const player=crowdVoice(),a=voice(),ga=gain();player.play(a,ga,{});const late=a.onended;player.stop();assert.equal(a.disconnects,1);assert.equal(ga.disconnects,1);late();assert.equal(ga.disconnects,1)
});
test('stop failure still disconnects both nodes and removes the ended handler',()=>{
 const player=crowdVoice(),a=voice(),ga=gain();a.stop=()=>{throw Error('stop failed')};player.play(a,ga,{});player.stop();assert.equal(a.disconnects,1);assert.equal(ga.disconnects,1);assert.equal(a.onended,null)
});
test('one failed disconnect cannot leave the other node connected',()=>{
 const player=crowdVoice(),a=voice(),ga=gain();a.disconnect=()=>{throw Error('disconnect failed')};player.play(a,ga,{});player.stop();assert.equal(ga.disconnects,1)
});

test('precision lowers only the current crowd, protects the strike and cancels pending restores on re-entry',()=>{
 const player=crowdVoice(),calls=[];
 const volume=value=>({...gain(),context:{currentTime:2},gain:{
  value,cancelScheduledValues(t){calls.push(['cancel',t])},
  setTargetAtTime(...args){calls.push(args)}
 }});
 const first=voice(),a=volume(.1);
 player.play(first,a,{});
 player.focus(true);
 assert.deepEqual(calls.shift(),['cancel',2]);
 assert.deepEqual(calls.shift(),[.1*.2,2,.018]);
 player.focus(false,true);
 assert.deepEqual(calls.splice(0),[['cancel',2],[.1,2.21,.045]]);
 a.context.currentTime=2.1;
 player.focus(true);
 assert.deepEqual(calls.splice(0),[['cancel',2.1],[.1*.2,2.1,.018]]);
 player.stop();
 const second=voice(),b=volume(.08);
 player.play(second,b,{});
 assert.equal(b.gain.value,.08*.2);
 player.focus(false);
 assert.deepEqual(calls.splice(0),[['cancel',2],[.08,2,.045]]);
 assert.equal(first.starts,1);assert.equal(second.starts,1);
 second.onended();player.focus(true);player.focus(false);assert.equal(calls.length,0);
 const c=volume(.15);player.play(voice(),c,{});
 assert.equal(c.gain.value,.15)
});
