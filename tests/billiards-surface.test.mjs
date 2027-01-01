import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rack,shoot} from '../games/billiards/physics.mjs';
import {contactPoint} from '../games/billiards/flair.mjs';
import {replayCursor,variations,slot} from '../games/billiards/sound/studio.mjs';
import {pullVoice} from '../games/billiards/impact.mjs';

test('leather rejection requires a real exit, not an approach, a pot, carom or a ball at rest',()=>{
 for(const sx of [-1,1])for(const sz of [-1,1])
 for(const [z,p,exits] of [[1.87,.1,false],[2.34,.05,false],[2.34,.1,true],[47.45,.1,true],[13,.1,false]]){
  const base={...rack(9),shots:1,balls:[{n:0,x:sx*17,z:sz*z},{n:1,x:0,z:12}]};
  const {events,frames}=shoot(base,sx*Math.PI/2,p);
  const e=events[0];
  assert.equal(e.type,'rail');
  const mark=contactPoint(base,frames,e);
  assert.equal(!!mark.reject,exits);
  if(exits)assert(mark.reject.exit>mark.t);
  assert.equal(contactPoint({...base,carom:true},frames,e).reject,undefined);
  const embedded=frames.map(f=>f.map((v,i)=>i%3===2?+!v:10*(v+(i%3===0?25:50))));
  const hosted=contactPoint(base,embedded,{t:'cush',b:0,s:e.t*600,v:e.v*10},true);
  assert.equal(!!hosted.reject,exits);
  for(const f of frames)f.height=1;
  assert.equal(contactPoint(base,frames,e).reject,undefined)
 }
});

test('bounded replay cursor does not repeat contacts on hold or catch up after a seek',()=>{
 const shot={frames:Array(70),events:[{type:'land',t:.05,v:32},{type:'hit',t:.07,v:100},{type:'pot',t:.1,v:73}]};
 const calls=[],record=(k,v)=>calls.push([k,v]);
 const run=replayCursor();
 for(const t of [0,1,2,3,3,3,4.5,5,6,6,6])run(shot,t,record);
 assert.deepEqual(calls,[['cue',.55*155],['land',32],['hit',100],['pot',73]]);
 calls.length=0;
 const after=replayCursor(true);
 after(shot,5,record);assert.equal(calls.length,0);
 after(shot,6,record);assert.deepEqual(calls,[['pot',73]]);
 const other={world:true,frames:Array(50),reel:{begin:30},events:[{s:120,t:'land',v:200},{s:310,t:'cush',v:230},{s:320,t:'pocket',v:300}]};
 calls.length=0;
 for(let cut=0;cut<3;cut++)for(const t of [30,31,32,33])run({...other,cut},t,record);
 assert.deepEqual(calls,Array(3).fill([['rail',23],['pot',30]]).flat());
});

test('every surface take reachable, no repeated sample within each velocity band',()=>{
 for(const [kind,n,forces] of [['pot',4,[.08,.3,.7]],['rail',6,[.1,.6]],['reject',3,[.1,.5]],
   ['jump',2,[.3,.8]],['land',2,[.1,.3]],['slip',5,[1]],['chalk',5,[.1]],
   ['return',4,[0]],['roll',4,[.2,.66]],['pull',2,[.1,.25,.45,.7,.95]]]){
  const pick=variations(()=>0),all=new Set();
  let prev;
  for(const energy of forces)for(let lap=0;lap<8;lap++){
   const keys=new Set();
   for(let j=0;j<n;j++){
    const k=pick(kind,energy);
    assert(slot(k));assert.notEqual(k,prev);prev=k;
    keys.add(k);all.add(k)
   }
   assert.equal(keys.size,n)
  }
  assert.equal(all.size,n*forces.length)
 }
});

test('mute also retires charge sources in the middle of a release ramp',()=>{
 let disconnects=0;
 const param={setTargetAtTime(){},cancelScheduledValues(){}};
 const node=()=>({Q:{},frequency:param,gain:param,playbackRate:param,connect:x=>x,disconnect(){disconnects++},start(){},stop(){}});
 const ctx={state:'running',currentTime:.1,createBufferSource:node,createGain:node,createBiquadFilter:node};
 const voice=pullVoice();
 voice.update(ctx,node(),()=>({}),.55);
 voice.stop();
 assert.equal(disconnects,0);
 voice.stop(true);
 assert.equal(disconnects,1)
});

import {contactVoices} from '../games/billiards/impact.mjs';
test('return chutes never consume reserved slots during a three-ball drop',()=>{
 for(let initial=0;initial<=9;initial++){
  const pool=contactVoices();
  let count=0;
  function play(type){
   if(!pool.admits(type))return false;
   pool.track({stop(){}},()=>count--);count++;return true
  }
  for(let i=0;i<initial;i++)assert(play(i===8?'cue':'hit'));
  for(let i=0;i<3;i++){
   assert(play('pot'));play('return')
  }
  assert(count<=12);
  pool.stop();assert.equal(count,0)
 }
});

import {shotSounds} from '../games/billiards/sound/studio.mjs';
test('replays and cuts reuse the original samples without modifying a shot or advancing the draw',()=>{
 const select=shotSounds(),frames=Object.freeze([]),event=Object.freeze({t:'pocket',s:10,b:2});
 let calls=0;
 const draw=()=>++calls;
 const play=(f,e)=>[select(f,'cue',draw),select(f,'tip',draw),select(f,'roll0',draw),
  select(f,'roll1',draw),select(e,'pot',draw),select(e,'return',draw)];
 const first=play(frames,event);
 assert.deepEqual(first,[1,2,3,4,5,6]);
 for(let i=0;i<10;i++)assert.deepEqual(play(frames,event),first);
 assert.deepEqual(play([],{...event}),[7,8,9,10,11,12]);
 assert.equal(calls,12);
 assert.notEqual(select(null,'cue',draw),select(null,'cue',draw))
});

import {readFileSync} from 'node:fs';
function replayHarness(trace=[]){
 const code=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 return Function('replayCursor','trace',`
  const document={hidden:false},audio={},log=[];
  let enabled=true,output=true;
  function silence(){trace.push('mute');output=false}
  function syncVolume(){output=enabled}
  function sound(type){if(enabled&&output)log.push(type)}
  function contactPoint(){}
  function roll(){if(ending)throw Error('loop restarted at replay end')}
  let ending=false;
  function endRoll(immediate){if(immediate){trace.push('roll');if(ending)log.push('roll stopped')}}
  function duration(shot){return shot.frames.length}
  ${code.slice(code.indexOf('function resetPlayback()'),code.indexOf('function playback('))}
  return (shot,t,on)=>{
   enabled=on;if(!on||shot.paused!=null)silence();
   ending=t===null;
   if(ending){finishReplay(shot);if(on&&!output)throw Error('abrupt master mute')}
   else replaySound(shot,t);
   return log.splice(0)
  }`)(replayCursor,trace);
}
test('seeking skips past contacts but plays a crossing on the first resumed frame',()=>{
 const play=replayHarness();
 for(const world of [false,true]){
  const events=world?[{s:300,t:'land',v:40},{s:303,t:'hit',v:300},{s:309,t:'pocket',v:80}]:
   [{t:30/60,type:'land',v:4},{t:30.3/60,type:'hit',v:30},{t:30.9/60,type:'pot',v:8}];
  const fresh=()=>({world,base:{balls:[{}]},frames:Array(90),events});
  for(const cut of [undefined,0,1,2]){
   const shot={...fresh(),cut,reel:cut==null?null:{begin:20,finish:60},seekAt:cut==null?30:cut*40+10};
   shot.paused=1;assert.deepEqual(play(shot,30,true),[]);
   delete shot.paused;
   assert.deepEqual(play(shot,30.5,true),['hit']);
   assert.deepEqual(play(shot,30.5,true),[]);
   assert.deepEqual(play(shot,31,true),['pot']);
   assert.deepEqual(play(shot,31.5,true),[])
  }
  const silent={...fresh(),seekAt:30.1};
  assert.deepEqual(play(silent,30.6,false),[]);
  assert.deepEqual(play(silent,31,true),['pot']);
  const restart={...fresh(),seekAt:0};
  assert.deepEqual(play(restart,.5,true),['cue']);
  assert.deepEqual(play(restart,1,true),[]);
  const boundary={...fresh(),reel:{begin:0,finish:40},cut:1,seekAt:39.95};
  assert.deepEqual(play(boundary,.2,true),['cue']);
  assert.deepEqual(play(boundary,.3,true),[])
 }
});
test('muted frames consume contacts and rebuilding audio on resume does not rewind a replay',()=>{
 const play=replayHarness();
 for(const world of [false,true]){
  const events=world?[{s:30,t:'hit',v:200},{s:50,t:'pocket',v:70}]:
   [{t:3/60,type:'hit',v:20},{t:5/60,type:'pot',v:7}];
  const fresh=()=>({world,base:{balls:[{}]},frames:Array(12),events});
  const a=fresh();
  assert.deepEqual(play(a,0,true),['cue']);
  assert.deepEqual(play(a,3,true),['hit']);
  a.paused=1;assert.deepEqual(play(a,3,true),[]);
  delete a.paused;
  assert.deepEqual(play(a,3.1,true),[]);
  assert.deepEqual(play(a,5,true),['pot']);
  const b=fresh();
  assert.deepEqual(play(b,0,false),[]);
  assert.deepEqual(play(b,1,true),[]);
  assert.deepEqual(play(b,3,false),[]);
  assert.deepEqual(play(b,4,true),[]);
  assert.deepEqual(play(b,5,true),['pot']);
  b.cut=1;
  assert.deepEqual(play(b,0,true),['cue']);
  assert.deepEqual(play(b,3,true),['hit']);
  assert.deepEqual(play(b,5,false),[]);
  assert.deepEqual(play(b,6,true),[])
 }
});

test('automatic camera cuts retain contact tails while seeking and restarting reset the mix',()=>{
 const trace=[],play=replayHarness(trace);
 const shot={reel:{begin:0,finish:24},cut:0,base:{balls:[{}]},frames:Array(32),events:[{type:'pot',t:12/60,v:40}]};
 for(let i=0;i<3;i++){
  shot.cut=i;
  assert.deepEqual(play(shot,0,true),['cue']);
  assert.deepEqual(play(shot,12,true),['pot']);
  assert.deepEqual(play(shot,23,true),[]);
  assert.deepEqual(trace.splice(0),[i?'roll':'mute'])
 }
 shot.cut=0;
 assert.deepEqual(play(shot,0,true),['cue']);
 assert.deepEqual(trace.splice(0),['mute']);
 shot.cut=1;shot.seekAt=24+11;
 assert.deepEqual(play(shot,12,true),['pot']);
 assert.deepEqual(trace.splice(0),['mute']);
 shot.cursor=null;shot.cut=2;
 assert.deepEqual(play(shot,0,true),['cue']);
 assert.deepEqual(trace.splice(0),['mute'])
});

test('natural replay end keeps the last transient, stops rolling and respects highlight bounds',()=>{
 const play=replayHarness();
 for(const world of [false,true])for(const highlight of [false,true]){
  const events=world?[{t:'hit',s:130,v:540},{t:'cush',s:196,v:360},{t:'pocket',s:199,v:240},{t:'hit',s:201,v:120}]:
   [{type:'hit',t:13/60,v:54},{type:'rail',t:19.6/60,v:36},{type:'pot',t:19.9/60,v:24},{type:'hit',t:20.1/60,v:12}];
  if(!highlight)events.pop();
  const fresh=()=>({world,frames:Array(highlight?32:20),events,base:{balls:[{}]},
   ...(highlight?{reel:{begin:10,finish:20},cut:2}:{})});
  const shot=fresh();
  assert.deepEqual(play(shot,19.5,true),[]);
  assert.deepEqual(play(shot,null,true),['rail','pot','roll stopped']);
  assert.deepEqual(play(shot,null,true),['roll stopped']);
  const heard=fresh();
  assert.deepEqual(play(heard,19.99,true),['rail','pot']);
  assert.deepEqual(play(heard,null,true),['roll stopped']);
  const muted=fresh();
  assert.deepEqual(play(muted,19.5,true),[]);
  assert.deepEqual(play(muted,null,false),['roll stopped']);
  const seek={...fresh(),seekAt:highlight?29.7:19.7};
  assert.deepEqual(play(seek,null,true),['pot','roll stopped'])
 }
});

test('a seek into any scoring cut skips old contacts and plays the last cut once',()=>{
 const play=replayHarness();
 let end=0;
 const series=Array.from({length:10},(_,i)=>{
  const begin=i*3,finish=begin+i+20;
  end+=finish-begin;
  return {reel:{begin,finish},end,world:true,base:{balls:[{}]},frames:Array(100),
   events:[{t:'cush',s:10*(begin+2),v:200},{t:'hit',s:10*(begin+3),v:300},{t:'cush',s:10*(finish-.1),v:250}]}
 });
 for(const cut of [0,9,5,2,8,1,4,3,6,7]){
  const part=series[cut],t=part.reel.begin+3;
  const shot={...part,cut,series,seekAt:(series[cut-1]?.end??0)+2};
  assert.deepEqual(play(shot,t,true),['hit']);
  assert.deepEqual(play(shot,t,true),[]);
  assert.deepEqual(play(shot,null,true),['rail','roll stopped']);
  assert.equal(shot.cut,9)
 }
});
