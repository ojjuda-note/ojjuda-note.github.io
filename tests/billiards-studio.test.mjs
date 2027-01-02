import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {reels,slot,variations,readReel,soundLibrary} from '../games/billiards/sound/studio.mjs';
const dir=new URL('../games/billiards/sound/',import.meta.url);
const credits=readFileSync(new URL('CREDITS.md',dir),'utf8');
const bytes=name=>Uint8Array.from(readFileSync(new URL(name+'.wav',dir))).buffer;
for(const [name,reel] of Object.entries(reels))test('distinct, bounded, documented sounds decode from '+name,()=>{
 const raw=bytes(name),data=readReel(name,raw);
 assert(credits.includes(createHash('sha256').update(new Uint8Array(raw)).digest('hex')));
 const signatures=new Set();
 let start=0;
 for(const [kind,n,ms] of reel.rows){
  for(let i=0;i<n;i++){
   const s=slot(kind+':'+i);
   assert.equal(s.start,start);
   assert.equal(s.size,Math.round(ms*reel.rate/1000));
   const off=44+2*s.start;
   const pcm=Float32Array.from({length:s.size},(_,j)=>data.getInt16(off+2*j,true)/32768);
   assert.equal(pcm[0],0);assert.equal(pcm.at(-1),0);
   assert(pcm.some(v=>Math.abs(v)>.012)&&pcm.every(v=>Math.abs(v)<.988));
   if(name==='strike'){
    const attack=pcm.findIndex(v=>Math.abs(v)>.05);
    assert(attack>=0&&attack<s.rate*.004,kind+i+' late '+attack)
   }
   const sum=Math.hypot(...pcm.subarray(0,4000));
   const signature=createHash('sha256').update(pcm.slice(0,4000).map(v=>Math.round(v/sum*10000))).digest('hex');
   assert(!signatures.has(signature));signatures.add(signature);
   assert(credits.includes('|'+kind+i+'|'+start+'|'+s.size+'|'));
   start+=s.size
  }
 }
 assert.equal(raw.byteLength,44+start*2);
 assert.throws(()=>readReel(name,raw.slice(0,-2)));
 new DataView(raw).setUint32(24,1234,true);
 assert.throws(()=>readReel(name,raw))
});
test('five cue and eight ball takes per intensity, exhaustion before reuse',()=>{
 for(const random of [()=>0,()=>.9999,()=>.143]){
  for(const [kind,n] of [['cue',5],['hit',8]]){
   const take=variations(random);
   const groups=[.12,.41,.95],keys=new Set();
   let last;
   for(const e of groups)for(let cycle=0;cycle<12;cycle++){
    const group=new Set();
    for(let i=0;i<n;i++){
     const key=take(kind,e);assert.notEqual(key,last);last=key;
     keys.add(key);group.add(key);assert.equal(slot(key).name,'strike')
    }
    assert.equal(group.size,n)
   }
   assert.equal(keys.size,3*n)
  }
 }
});
test('reshuffling preserves half a band of separation across live shots and replay',()=>{
 let seed=293435;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(const rng of [random,()=>0,()=>.99999]){
  const pick=variations(rng),remember=shotSounds();
  for(const [kind,n] of [['cue',5],['hit',8],['rail',6],['pot',4],['roll',4],['chalk',5],['slip',5],
    ['applause',4],['sigh',6],['surprise',6],['crow',4],['pull',2],['reject',3]]){
   const recent=[];
   for(let cycle=0;cycle<40;cycle++){
    const seen=new Set();
    for(let i=0;i<n;i++){
     const event={},take=remember(event,kind,()=>pick(kind,.8));
     assert.equal(remember(event,kind,()=>assert.fail('replay drew again')),take);
     assert(!recent.includes(take),kind+' repeated '+take+' too early');
     recent.push(take);if(recent.length>Math.floor(n/2))recent.shift();
     seen.add(take)
    }
    assert.equal(seen.size,n,kind)
   }
  }
 }
});

test('missing texture, crowd and comic reels spend no unheard takes',async()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const lib=soundLibrary(async url=>({ok:true,arrayBuffer:async()=>bytes(url.pathname.split('/').pop().slice(0,-4))}));
 const calls=[],audio={state:'running',createBuffer:(_,size)=>({getChannelData:()=>new Float32Array(size)}),
  createBufferSource:()=>({}),createGain:()=>({gain:{}})};
 const play=Function('library','pick','audio',`
  const enabled=true,arcade=true,crowdSound=true,reducedFX=null,document={},output={};
  const birdPlayer={play(){}},crowdPlayer=birdPlayer,powerPercent=p=>p*100,bufferFor=k=>k;
  ${src.slice(src.indexOf('const takePull='),src.indexOf('const rolling='))}
  ${src.slice(src.indexOf('function reactionSound('),src.indexOf('const crowdToggle='))}
  ${src.slice(src.indexOf('function cheer('),src.indexOf('const listen='))}
  return ()=>{cheer('sigh');reactionSound('crow',.2);return takePull('pull0',.2)}
 `)(lib,(name,p)=>{calls.push(name);return name+':0'},audio);
 assert.equal(play(),'pull0');assert.deepEqual(calls,[]);
 await Promise.all(['texture','stands','comic'].map(lib.warm));
 assert.notEqual(play(),'pull0');assert.deepEqual(calls,['sigh','crow','pull'])
});

test('150 independent core takes, plus four returns outside the target',()=>{
 const take=variations(()=>.421),unique=new Set();
 for(const reel of Object.values(reels))for(const [kind,n] of reel.rows){
  const seen=new Set();
  let prior;
  for(let i=0;i<=100;i++)for(let k=0;k<n*2;k++){
   const id=take(kind,i/100);
   assert.notEqual(id,prior);prior=id;
   assert(slot(id));seen.add(id);
   if(kind!=='return')unique.add(id)
  }
  assert.equal(seen.size,n,kind)
 }
 assert.equal(unique.size,150);
 assert.equal(slot('return:4'),undefined);
 assert(credits.includes('|합계|기획 목표 150종|75|75|0|'))
});
test('delayed, missing and malformed files never become silent cached buffers',async()=>{
 let time=0,loads=0;
 const lib=soundLibrary(async()=>{
  loads++;
  return {ok:loads!==1,arrayBuffer:async()=>loads===2?new ArrayBuffer(8):bytes('strike')}
 },()=>time);
 const ctx={createBuffer:(n,s,rate)=>({rate,getChannelData:()=>new Float32Array(s)})};
 for(let i=0;i<2;i++){
  assert.equal(lib.get(ctx,'cue:1'),undefined);
  await Promise.all([lib.warm('strike'),lib.warm('strike')]);
  await lib.warm('strike');
  assert.equal(loads,i+1);assert.equal(lib.loaded('strike'),false);
  time+=10001
 }
 await lib.warm('strike');
 assert(lib.loaded('strike'));assert.equal(loads,3);
 const first=lib.get(ctx,'cue:1');
 assert.equal(first.rate,32000);assert.equal(first,lib.get(ctx,'cue:1'));assert.notEqual(first,lib.get(ctx,'cue:2'))
});

test('optional reactions start on time without clipping their attack or changing table sounds',async()=>{
 const lib=soundLibrary(async url=>({ok:true,arrayBuffer:async()=>bytes(url.pathname.split('/').pop().slice(0,-4))}));
 const ctx={createBuffer(n,size,rate){
  const pcm=new Float32Array(size);
  return {rate,getChannelData:()=>pcm}
 }};
 const cuts=[];
 for(const [name,reel] of Object.entries(reels)){
  await lib.warm(name);
  const original=readReel(name,bytes(name));
  for(const [kind,n] of reel.rows)for(let i=0;i<n;i++){
   const id=kind+':'+i,s=slot(id),pcm=lib.get(ctx,id).getChannelData(0);
   const skip=s.size-pcm.length;
   assert.equal(pcm[0],0);assert.equal(pcm.at(-1),0);
   if(skip){
    cuts.push(id);
    assert.equal(pcm.findIndex(x=>Math.abs(x)>=.01),Math.round(s.rate*.016));
    let loss=0,energy=0;
    for(let j=0;j<s.size;j++){
     const x=original.getInt16(44+2*(s.start+j),true)/32768;
     energy+=x*x;loss+=(x-(pcm[j-skip]??0))**2;
     if(j>=skip+64)assert.equal(pcm[j-skip],x)
    }
    assert(loss<.0001*energy,id)
   }else assert.equal(pcm.length,s.size)
  }
 }
 assert.deepEqual(cuts,['sigh:4','sigh:5','crow:0','crow:1','crow:2','crow:3','cat:0','paper:1'])
});

import {shotSounds} from '../games/billiards/sound/studio.mjs';
test('late recordings cannot replace a played fallback or consume an unheard variation',async()=>{
 const lib=soundLibrary(async url=>({ok:true,arrayBuffer:async()=>bytes(url.pathname.split('/').pop().slice(0,-4))}));
 const remember=shotSounds(),event=Object.freeze({}),calls=[];
 const pick=(kind,energy)=>{calls.push([kind,energy]);return kind+':0'};
 const kinds=['cue','hit','pot','rail','chalk','slip','jump','land','reject','roll'];
 const play=(key,kind)=>remember(key,kind,()=>lib.choose(pick,kind,.2));
 for(const kind of kinds)assert.equal(play(event,kind),null);
 for(const bank of ['surface','texture','strike']){
  await lib.warm(bank);
  for(const kind of kinds)assert.equal(play(event,kind),null)
 }
 assert.deepEqual(calls,[]);
 const fresh=Object.freeze({});
 for(const kind of kinds){
  assert.equal(play(fresh,kind),kind+':0');
  assert.equal(play(fresh,kind),kind+':0')
 }
 assert.deepEqual(calls,kinds.map(kind=>[kind,.2]))
});

import {contactMix} from '../games/billiards/impact.mjs';
import {rack,shoot} from '../games/billiards/physics.mjs';
test('a slow replay keeps the same attenuation, delay and tone on successive hits',()=>{
 const club=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const start=club.indexOf('function sound(type,v,ball,event,events,batch){');
 const mix=Function('remember','contactMix','contacts','hitOrder',`
  const hits={hit:0},audio={state:'running'},document={hidden:false};
  const library={choose:()=>null},pick=null,enabled=true,output=true;
  let burstAt=-1,burst=0;
  ${club.slice(start,club.indexOf('  const src=audio.createBufferSource()',start))}
   return mix
  }catch(e){throw e}
  }
  return (e,t,list)=>{audio.currentTime=t;return sound('hit',e.v,null,e,list)}
 `)(shotSounds(),contactMix,{admits:()=>available},hitOrder);
 let available=true;
 const events=shoot(rack(9),.03,.85).events.filter(e=>e.type==='hit'&&e.t>1&&e.t<1.115);
 assert(events.length>=3&&events.length<=8);
 const render=(offset,scale)=>events.map(e=>mix(e,offset+Math.ceil(e.t*60*scale)/60));
 const live=render(0,1);
 assert.deepEqual(render(5,2),live);
 assert.deepEqual(render(10,1.5),live);
 assert.deepEqual(mix(events.at(-2),20),live.at(-2));
 assert.equal(mix({v:155},21).delay,0);
 assert(mix({v:155},21.01).delay>0);
 const overflow=Object.freeze({v:10});
 available=false;
 assert.equal(mix(overflow,22),true);
 available=true;
 assert.equal(mix(overflow,23),true);
 assert.equal(mix({v:10},24).delay,0);
 // Each run has fresh event identities: memoization cannot hide timing drift.
 for(const world of [false,true])for(const hz of [30,60,120])for(const rate of [1,2]){
  const list=[5,29,31,34,54].map(step=>Object.freeze(world?
   {t:'hit',s:step,v:70}:{type:'hit',t:step/600,v:70}));
  const values=list.map(e=>mix(e,Math.ceil((world?e.s/600:e.t)*hz*rate)/hz,list));
  assert.deepEqual(values.map(v=>v.delay),[0,.0015,0,.0015,.003]);
  assert.equal(values[0].level,values[2].level);
  assert.equal(values[1].level,values[3].level);
  assert(values[4].level<values[3].level)
 }
});

import {audibleHit,hitOrder,replayCursor,pocketSpeed} from '../games/billiards/sound/studio.mjs';
test('a crowded break keeps the first and strongest hits in tape order across hosts and replay speeds',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const start=html.indexOf('var uh=500'),end=html.indexOf('var H0={}',start);
 const {init,sim}=Function(html.slice(start,end)+';return {init:nn,sim:ta}')();
 let crowded=0;
 for(const rule of [8,9,'pool8'])for(const p of [1,.92,.85,.75,.55])for(const a of [0,.012,.02,.03,.04]){
  const world=rule==='pool8';
  const shot=world?sim(init(rule),{dx:Math.sin(a),dy:-Math.cos(a),side:0,top:0,v:2500*p},true,false):shoot(rack(rule),a,p);
  const {events,frames}=shot;
  const when=e=>world?e.s/600:e.t;
  const hits=events.filter(e=>(world?e.t:e.type)==='hit'&&e.v>0);
  assert(hits.length);
  const first=hits.filter(e=>when(e)<=when(hits[0])+.042);
  if(first.length>8)crowded++;
  const before=structuredClone(events);
  const keep=first.filter(e=>audibleHit(events,e));
  assert.equal(keep[0],first[0]);
  assert.deepEqual(keep.slice(1).map(e=>e.v).sort((a,b)=>b-a),
   first.slice(1).map(e=>e.v).sort((a,b)=>b-a).slice(0,7));
  const expected=hits.filter(e=>audibleHit(events,e));
  for(const step of [.5,2]){
   const next=replayCursor(),out=[];
   for(let t=0;t<=frames.length+2;t+=step)next({world,events,frames},t,(type,v,e)=>{if(type==='hit')out.push(e)});
   assert.deepEqual(out,expected)
  }
  assert.deepEqual(events,before)
 }
 assert(crowded>30)
});
test('the attack survives equal-speed ties, zero-speed contacts and a new group after 42 ms',()=>{
 const events=Object.freeze([0,1,2,3,4,5,6,7,8,9,10].map(i=>Object.freeze({
  t:i===10?.043:i*.001,type:'hit',v:i===1?0:i===0?1:80
 })));
 assert.deepEqual(events.filter(e=>audibleHit(events,e)),[events[0],...events.slice(2,9),events[10]]);
 assert.deepEqual(events.map(e=>hitOrder(events,e)),[0,-1,1,2,3,4,5,6,7,-1,0]);
 assert.equal(hitOrder(undefined,events[0]),undefined);
 assert(audibleHit(undefined,events[0]))
});

test('the return channel follows the actual drop and never outlives its tape',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const u=Function('timeline',`
  const contacts={admits:()=>!contacts.full},document={},audio={state:'running',currentTime:4};
  const output={},reducedFX={matches:false},arcade=true;
  let enabled=true;
  ${src.slice(src.indexOf('const pocketReturns='),src.indexOf('let pendingCue,'))}
  return {queueReturn,playReturns,pocketReturns,contacts,document,audio,reducedFX}
 `)(q=>q.data);
 const played=[],fire=t=>played.push(t);
 const pot={n:5,t:61,duration:31.27},shot={frames:[],base:{balls:[{n:0},{n:5}]},data:{pots:[pot]}};
 const event={n:5,b:1};
 assert.equal(u.queueReturn(shot,{n:9},fire),false);
 for(const [props,span] of [[{},31.27],[{burst:true},31.27*.68],[{trick:'chick',length:192},192*.17],
   [{trick:'void',length:168},168],[{trick:'ufo',length:192},192],[{reduced:true},8]]){
  shot.data.pots=[{...pot,...props}];u.reducedFX.matches=!!props.reduced;
  for(const world of [false,true]){
   shot.world=world;
   assert(u.queueReturn(shot,event,fire));
   for(const t of [61,62,61+span-.01])u.playReturns(shot,t);
   assert.equal(played.length,0);
   u.playReturns(shot,61+span+.01);u.playReturns(shot,61+span+.02);
   assert.deepEqual(played.splice(0),[4]);assert.equal(u.pocketReturns.size,0)
  }
 }
 shot.data.pots=[pot];u.reducedFX.matches=false;
 for(const change of [{frames:[]},{cut:1},{dismissed:true},{paused:0},{late:true},{hidden:true},{busy:true},{suspended:true}]){
  u.queueReturn(shot,event,fire);
  u.document.hidden=!!change.hidden;u.contacts.full=!!change.busy;u.audio.state=change.suspended?'suspended':'running';
  u.playReturns({...shot,...change},change.late?100:93);
  u.document.hidden=false;u.contacts.full=false;u.audio.state='running';u.playReturns(shot,93);
  assert.equal(played.length,0);assert.equal(u.pocketReturns.size,0)
 }
});
test('pause keeps an unplayed pocket return until the same replay reaches the drop',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const setup=Function('timeline',`
  let output={},enabled=true,bankAttack,queuedRail,breakCue,replayRack,pendingCue,room,burstAt,burst,maxLatched,volume;
  const audio={state:'running',currentTime:1},document={},reducedFX={matches:false},arcade=true;
  const breakVoices=new Set(),bell={stop(){}},clicker=bell,pull=bell,birdPlayer=bell,crowdPlayer=bell;
  const contacts={...bell,admits:()=>true},pressure=()=>{},endRoll=()=>{};
  ${src.slice(src.indexOf('const pocketReturns='),src.indexOf('let pendingCue,'))}
  ${src.slice(src.indexOf('function silence('),src.indexOf('function syncVolume()'))}
  return {queueReturn,playReturns,pocketReturns,silence,document,audio,
   pause(){silence(true);output=null},resume(){output={};audio.currentTime=3}}
 `);
 for(const action of ['resume','mute','leave','cut','hidden','repeat']){
  const u=setup(()=>({pots:[{n:5,t:61,duration:31},{n:9,t:63,duration:35}]}));
  const shot={frames:[],cut:0,replay:true},calls=[];
  for(const n of [5,9])u.queueReturn(shot,{n},now=>calls.push([n,now]));
  shot.paused=0;u.pause();u.playReturns(shot,70);u.playReturns(shot,70);
  assert.deepEqual(calls,[]);assert.equal(u.pocketReturns.size,2);
  if(action==='mute')u.silence();
  if(action==='leave')u.playReturns(null,70);
  if(action==='cut'){shot.cut++;u.playReturns(shot,70);shot.cut--}
  if(action==='hidden'){u.document.hidden=true;u.playReturns(shot,70);u.document.hidden=false}
  u.resume();delete shot.paused;u.playReturns(shot,91.99);
  assert.deepEqual(calls,[]);u.playReturns(shot,92);
  if(action==='repeat'){shot.paused=2;u.pause();u.playReturns(shot,92);u.resume();delete shot.paused}
  u.playReturns(shot,93);u.playReturns(shot,98);u.playReturns(shot,99);
  assert.deepEqual(calls,['resume','repeat'].includes(action)?[[5,3],[9,3]]:[],action);
  assert.equal(u.pocketReturns.size,0)
 }
});
test('a slow break replay cannot add muted cushions, landings or return channels',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const start=src.indexOf('function sound(type,v,ball,event,events,batch){');
 const blocked=new Set(),played=[];
 const node=()=>({gain:{},frequency:{},playbackRate:{},Q:{},connect:()=>node(),start(){}});
 const play=Function('remember','contacts','node','played','hitOrder',`
  const audio={state:'running',currentTime:0,createBufferSource:node,createGain:node,createBiquadFilter:node};
  const document={hidden:false},enabled=true,output={},room=null,arcade=false,table={};
  const hits={hit:0,rail:0,reject:0,land:0,pot:0},library={choose:(_,k)=>k,get:(_,k)=>k};
  const pick=k=>k,contactMix=()=>({level:1,cutoff:1,rate:1,delay:0}),distanceMix=()=>({level:1,cutoff:1});
  let burstAt=-1,burst=0;
  ${src.slice(start,src.indexOf('// Use the impact frame',start))}
  return (type,event,reject=false)=>{sound(type,80,{x:0,z:0,reject},event);return played.splice(0)}
 `)(shotSounds(),{admits:k=>!blocked.has(k),track:s=>played.push(s.buffer)},node,played,hitOrder);
 const shot=shoot(rack(8),-.027,1);
 const rail=shot.events.find(e=>e.type==='rail');
 assert(rail);
 for(const kind of ['rail','reject','land','hit']){
  const event=Object.freeze(kind==='rail'?rail:{type:kind}),type=kind==='reject'?'rail':kind;
  blocked.add(kind);
  assert.deepEqual(play(type,event,kind==='reject'),[]);
  blocked.clear();
  assert.deepEqual(play(type,event,kind==='reject'),[]);
  const next=Object.freeze({...event});
  assert.deepEqual(play(type,next,kind==='reject'),[kind]);
  blocked.add(kind);assert.deepEqual(play(type,next,kind==='reject'),[]);
  blocked.clear();assert.deepEqual(play(type,next,kind==='reject'),[kind])
 }
 const pot=Object.freeze({type:'pot'});
 blocked.add('return');assert.deepEqual(play('pot',pot),['pot']);
 blocked.clear();assert.deepEqual(play('pot',pot),['pot']);
 assert.deepEqual(play('pot',{...pot}),['pot','return'])
});

test('resuming at a world contact skips that whole tick and keeps the next contact on time',()=>{
 const frames=Array(601);
 for(let tick=1;tick<6000;tick++){
  const events=[{t:'hit',s:tick,v:800},{t:'cush',s:tick,v:400},{t:'hit',s:tick+1,v:500}];
  const shot={world:true,frames,events};
  const after=replayCursor(true),out=[];
  const emit=(_type,_speed,e)=>out.push(e);
  // The moment menu stores seconds. The visual frame uses 600 Hz ticks.
  after(shot,tick/600*60,emit);
  after(shot,tick/10,emit);
  assert.equal(out.length,0,'stale contact on tick '+tick);
  after(shot,(tick+1)/10-.00001,emit);
  assert.equal(out.length,0,'premature contact on tick '+tick);
  after(shot,(tick+1)/600*60,emit);
  after(shot,(tick+1)/10,emit);
  assert.deepEqual(out,[events[2]],'missing or repeated contact on tick '+tick)
 }
});

test('round-off after pausing does not rewind an active replay or revive muted impacts',()=>{
 const shot={world:true,frames:Array(32),events:[{t:'hit',v:870,s:27},{t:'cush',v:490,s:28}]};
 const run=replayCursor(),out=[];
 const emit=kind=>out.push(kind);
 run(shot,2.7,()=>{});
 run(shot,27/600*60,emit);
 run(shot,2.85,emit);
 assert.deepEqual(out,['rail']);
 run(shot,0,emit);
 run(shot,2.7,emit);
 assert.deepEqual(out,['rail','cue','hit'])
});

test('a late audio unlock can recover one local cue only before the next contact',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const setup=Function('host','clip','audio',`
  let pendingCue,t=0,timer;
  const now=()=>t,setTimeout=fn=>timer=fn,clearTimeout=()=>timer=null;
  const output={},enabled=true,document={hidden:false},played=[];
  const contacts={admits:()=>true},remember=(event,key,select)=>select();
  ${src.slice(src.indexOf('function sound(type,'),src.indexOf('  const t=audio.currentTime;',src.indexOf('function sound(type,')))}
   played.push(event)
  }catch(e){throw e}
  }
  ${src.slice(src.indexOf('function cueOnResume('),src.indexOf('host?.registerImpact?.(('))}
  ${src.slice(src.indexOf('function liveContacts('),src.indexOf('function playback('))}
  const roll=()=>{};
  return {strike:e=>sound('cue',90,null,e),played,stop:()=>pendingCue?.(),
   hit:()=>liveContacts({events:[{type:'off',t:0}],frames:[{}],event:0},0),
   replace:()=>clip={},expire:()=>timer(),resume(ms){
    t=ms;audio.state='running';audio.dispatchEvent(new Event('statechange'))
   }}
 `);
 for(const mode of ['9-ball','mission','embedded','instant','expired','late','contact','mute','new clip','new animation','online','replay','demo']){
  let anim=mode==='instant'?null:{};
  const host=['instant','embedded','new animation','online'].includes(mode)?
   {online:mode==='online',sound:()=>true,anim:()=>anim}:null;
  const shot=setup(host,host?null:{replay:mode==='replay',demo:mode==='demo'},Object.assign(new EventTarget(),{state:'suspended'}));
  shot.strike('first');shot.strike('latest');
  if(mode==='contact')shot.hit();
  if(mode==='expired')shot.expire();
  if(mode==='mute')shot.stop();
  if(mode==='new clip')shot.replace();
  if(mode==='new animation')anim={};
  shot.resume(mode==='late'?76:75);shot.resume(80);
  assert.deepEqual(shot.played,['9-ball','mission','embedded','instant'].includes(mode)?['latest']:[],mode)
 }
});

test('a quick side-pocket combination uses the entry velocity without changing the move',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const source=html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'));
 const {init,sim,judge}=Function(source+';return {init:nn,sim:ta,judge:ea}')();
 for(const legacy of [false,true])for(const dx of [-1,1]){
  const st=init('pool8');st.balls.splice(2);st.inHand=st.breakShot=false;
  Object.assign(st.balls[0],{x:250+dx*210.9,y:500});
  Object.assign(st.balls[1],{x:250+dx*234.9,y:500});
  for(const [v,min,max] of [[200,19,20],[570,55,56],[1350,132,133]]){
   const input={dx,dy:0,side:0,top:0,v};
   const live=sim(st,input,true,legacy),bare=sim(st,input,false,legacy);
   assert.deepEqual(live.events,bare.events);
   assert.deepEqual(judge(st,live),judge(st,bare));
   const [hit,pot]=live.events;
   assert.equal(hit.t,'hit');assert.equal(pot.t,'pocket');assert(pot.s<10);
   assert.deepEqual(Object.keys(pot),['t','b','s']);
   const speed=pocketSpeed(live.frames,pot);
   assert(speed>min&&speed<max);
   const emit=replayCursor(),trace=[];
   for(const t of [0,.5,1,1,2])emit({...live,world:true},t,(kind,n)=>trace.push([kind,n]));
   assert.deepEqual(trace.slice(1,3),[['hit',hit.v/10],['pot',speed]]);
   assert.equal(trace.filter(([k])=>k==='pot').length,1);
   if(v===200)assert.equal(pocketSpeed(live.frames,{...pot}),48)
  }
 }
});

test('tight bank sounds retain residual spacing across frames, replay and cancellation',async()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const {cameraTime}=await import('../games/billiards/broadcast.mjs');
 const mixer=Function('cameraTime',`
  let bankAttack,clip,last;
  const audio={},showDirector=shot=>!shot.dismissed;
  ${src.slice(src.indexOf('function replayRate('),src.indexOf('function replayPosition('))}
  ${src.slice(src.indexOf('function bankStart('),src.indexOf('function sound(type,'))}
  return (now,e,events,shot)=>{audio.currentTime=now;clip=last=shot;return bankStart(e,events)}
 `)(cameraTime);
 const hit={t:'hit',bankTime:1.25},rail={t:'cush',bankTime:1.4},events=[hit,rail];
 for(const replay of [false,true])for(const dismissed of [false,true]){
  const shot={replay,dismissed,scene:{rate:.25,from:1,to:3}};
  const gap=.15/(replay?30:60)/(dismissed?1:replay?.5:.25);
  for(const elapsed of [0,.001,.045]){
   assert.equal(mixer(2,hit,events,shot),2);
   assert.ok(Math.abs(mixer(2+elapsed,rail,events,shot)-2-Math.max(elapsed,gap))<1e-9)
  }
  assert.equal(mixer(2,rail,events,shot),2);
  mixer(2,hit,events,shot);
  assert.equal(mixer(2,rail,[hit,rail],shot),2)
 }
 const stop=src.slice(src.indexOf('function silence('),src.indexOf('function syncVolume()'));
 assert.match(stop,/bankAttack=null/);
 assert.match(src,/src\.start\(when\+mix\.delay\)/)
});

test('desktop audio can prepare before a press without output, and first input still owns resume',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const code=src.slice(src.indexOf('let standbyAudio;'),src.indexOf('// Let the button handle'));
 const setup=Function('host','enabled','fine','state','fail',`
  let audio,bufferFor,clip,drag,curtain;
  const document={hidden:false},calls=[],queue=[],handlers={};
  const addEventListener=(name,fn)=>handlers[name]=fn,requestAnimationFrame=fn=>queue.push(fn);
  const prepareSound=()=>{},impactBank=()=>({}),loadCrowd=()=>{},syncVolume=()=>calls.push('connect');
  const window={matchMedia:()=>({matches:fine}),requestIdleCallback:requestAnimationFrame,
   AudioContext:class{
    constructor(){calls.push('create');if(fail){fail=false;throw Error('device busy')}this.state=state}
    async suspend(){calls.push('suspend')}
    async resume(){calls.push('resume')}
    async close(){calls.push('close')}
   }};
  ${code}
  prepareDesktopAudio();
  return {calls,unlock,document,handlers,idle:()=>{while(queue.length)queue.shift()()},
   mute:()=>enabled=false,block:()=>drag=true};
 `);
 for(const [host,enabled,fine] of [[null,false,true],[null,true,false],[{online:true},true,true],[{watching:true},true,true]]){
  const r=setup(host,enabled,fine);r.idle();assert.deepEqual(r.calls,[])
 }
 for(const action of ['mute','block','hide']){
  const r=setup(null,true,true);
  if(action==='hide')r.document.hidden=true;else r[action]();
  r.idle();assert.deepEqual(r.calls,[])
 }
 for(const state of ['running','suspended']){
  const r=setup(null,true,true,state),warm=state==='running'?['create','suspend']:['create'];
  r.idle();assert.deepEqual(r.calls,warm);
  r.unlock();r.handlers.pagehide();assert.deepEqual(r.calls,[...warm,'connect','resume'])
 }
 const early=setup(null,true,true,'running');early.unlock();early.idle();
 assert.deepEqual(early.calls,['create','connect']);
 const closed=setup(null,true,true,'suspended');closed.idle();closed.handlers.pagehide();
 assert.deepEqual(closed.calls,['create','close']);
 const retry=setup(null,true,true,'running',true);retry.idle();retry.unlock();
 assert.deepEqual(retry.calls,['create','create','connect'])
});

test('a tight replay bank schedules the cushion once across refreshes, respecting pause, seek and trims',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const setup=Function(`
  let queuedRail,bankAttack,now;
  const clip={replay:true},audio={sampleRate:48000},calls=[],contactPoint=(b,f,e)=>e.bankTime;
  function sound(type,v,point,e,events,batch){
   if(e.bankTime==null)return;
   if(batch&&type==='rail')audio.currentTime+=.011;
   const start=clock=>calls.push([type,v,point,bankStart(e,events,clock)]);
   if(batch)batch.push(start);else start()
  }
  ${src.slice(src.indexOf('function replayRate('),src.indexOf('function replayPosition('))}
  ${src.slice(src.indexOf('function bankStart('),src.indexOf('function sound(type,'))}
  ${src.slice(src.indexOf('function tableContact('),src.indexOf('function replaySound('))}
  return {calls,tick(shot,t,sec){
   audio.currentTime=sec;
   shot.cursor(shot,t,(...args)=>tableContact(shot,...args))
  },cancel(){queuedRail=bankAttack=null}}
 `);
 const hit={t:'hit',s:12,v:100,b:1,bankTime:1.25},rail={t:'cush',s:14,v:80,b:1,bankTime:1.4};
 for(const mode of ['split','same','seek','trim','pause','online']){
  const shot={cursor:replayCursor(mode==='seek'),base:{balls:[{}],online:mode==='online'},
   events:[hit,rail],frames:Array(6),world:true};
  if(mode==='trim')shot.reel={begin:0,finish:1.35};
  const {calls,tick,cancel}=setup();
  tick(shot,mode==='same'?1.5:1.3,2);
  if(mode==='seek')assert.deepEqual(calls,[]);
  else if(mode==='trim'||mode==='online')assert.deepEqual(calls,[['hit',10,1.25,2]]);
  else {
   assert.equal(calls.length,2);
   assert.deepEqual(calls[0],['hit',10,1.25,2.011+512/48000]);
   assert.ok(Math.abs(calls[1][3]-calls[0][3]-.005)<1e-9)
  }
  if(mode==='trim')continue;
  if(mode==='pause'){cancel();calls.length=0}
  tick(shot,1.8,2.018);
  assert.equal(calls.filter(c=>c[0]==='rail').length,1);
  assert.ok(Math.abs(calls.at(-1)[3]-(['same','split'].includes(mode)?2.016+512/48000:2.018))<1e-9)
 }
 assert.match(src,/function silence\(keepReturns=false\)\{\s*bankAttack=null;queuedRail=null;/)
});

test('the local host schedules both bank voices from one clock without moving online or observer events',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const setup=Function('host','audibleHit',`
  const audio={currentTime:2,sampleRate:48000},s={},document={},calls=[],contactPoint=(b,f,e)=>e.bankTime;
  let bankAttack,queuedRail,clip,last,pendingCue;
  const hostShot=anim=>({...anim,base:s,world:true});
  function sound(type,v,p,e,events,batch){
   if(batch&&host.skipRail&&type==='rail')return true;
   if(batch&&type==='rail')audio.currentTime+=.011;
   const start=clock=>calls.push([type,v,bankStart(e,events,clock)]);
   if(batch)batch.push(start);else start();
   return true
  }
  ${src.slice(src.indexOf('function bankStart('),src.indexOf('function sound(type,'))}
  ${src.slice(src.indexOf('function tableContact('),src.indexOf('function replaySound('))}
  ${src.slice(src.indexOf('host?.registerImpact?.(('),src.indexOf('let lift=0;'))}
  return {calls,audio,document,cancel(){queuedRail=bankAttack=null}}
 `);
 const hit={t:'hit',s:12,v:100,b:1,bankTime:1.25},rail={t:'cush',s:14,v:80,b:1,bankTime:1.4};
 const anim={events:[hit,rail],frames:Array(5)},pos=[0,0,0,1,1,0];
 for(const mode of ['local','online','observer','mute','hidden','cancel','low-rate','single']){
  const host={online:mode==='online',watching:mode==='observer',sound:()=>mode!=='mute',
   anim:()=>anim,skipRail:mode==='single',registerImpact(fn){this.play=fn}};
  const {calls,audio,document,cancel}=setup(host,audibleHit);
  document.hidden=mode==='hidden';
  if(mode==='low-rate')audio.sampleRate=16000;
  assert.equal(host.play('hit',100,pos,1,hit,anim.frames),true);
  const silent=mode==='mute'||mode==='hidden';
  const paired=mode==='local'||mode==='cancel'||mode==='low-rate';
  assert.equal(calls.length,silent?0:paired?2:1);
  if(paired){
   assert.equal(calls[0][2],2.011+(mode==='low-rate'?.012:512/48000));
   assert.ok(Math.abs(calls[1][2]-calls[0][2]-.0025)<1e-9)
  }else if(!silent)assert.equal(calls[0][2],2);
  if(mode==='cancel'){cancel();calls.pop()}
  audio.currentTime=2.04;
  assert.equal(host.play('rail',80,pos,1,rail,anim.frames),true);
  assert.deepEqual(calls.map(c=>c.slice(0,2)),silent?[]:[['hit',10],['rail',8]]);
  if(!silent&&(!paired||mode==='cancel'))assert.equal(calls[1][2],2.04)
 }
});

test('isolated local cushions, landings and ball contacts share a clock across live, mission and replay refreshes',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const mix=Function(`
  const host={},document={},enabled=true,output={},audio={state:'running',currentTime:1,sampleRate:48000},calls=[],breakVoices=new Set();
  const roll=()=>{},contactPoint=(b,f,e)=>e.n,showDirector=shot=>!shot.dismissed,cameraTime=(t,s)=>t/s.rate;
  const contacts={admits:()=>!host.busy},audibleHit=()=>true,hitOrder=(events,e)=>e.rank??0;
  let queuedRail,pendingCue,bankAttack;
  function sound(kind,v,p,e,events,batch){
   if(host.busy&&batch?.length)return true;
   const start=(at=audio.currentTime)=>calls.push([p,at,v,kind]);
   if(batch){audio.currentTime+=.003;batch.push(start)}else start();
   return true
  }
  ${src.slice(src.indexOf('function replayRate('),src.indexOf('function replayPosition('))}
  ${src.slice(src.indexOf('function tableContact('),src.indexOf('function replaySound('))}
  ${src.slice(src.indexOf('function liveContacts('),src.indexOf('function playback('))}
  return {calls,audio,host,liveContacts,tableContact,prepareBank,stop(){queuedRail=null}}
 `);
 for(const replay of [false,true])for(const first of ['rail','hit'])for(const mode of ['normal','skip','late','pause','busy','stop','stalled','crossed']){
  const a={type:first,n:1,t:.1,v:20},b={type:first==='rail'?'hit':'rail',n:2,t:.112,v:15};
  (first==='rail'?a:b).railCentre={};
  const shot={base:{bankV:2,shots:1},frames:Array(18),events:[a,b],event:0,replay,scene:{rate:replay ? .5 : .25}};
  const u=mix(),send=e=>replay?u.tableContact(shot,e.type,e.v,e):u.liveContacts(shot,e.t*60+1e-8);
  send(a);
  const start=u.calls[0][1];
  u.prepareBank(shot,6);
  assert.equal(u.calls.length,1);
  if(mode==='skip')shot.dismissed=true;
  if(mode==='stop')u.stop();
  if(mode==='busy')u.host.busy=true;
  if(mode==='pause')shot.paused=0;
  u.audio.currentTime=start+(mode==='late' ? .05 : .02);
  if(mode!=='stalled'&&mode!=='crossed')u.prepareBank(shot,6.3);
  assert.equal(u.calls.length,mode==='normal'?2:1,mode);
  delete shot.paused;
  u.audio.currentTime=start+(mode==='crossed' ? 1/30 : .06);
  send(b);
  assert.deepEqual(u.calls.map(c=>c[0]),[1,2],mode);
  assert.ok(Math.abs(u.calls[1][1]-start-(mode==='normal'||mode==='crossed' ? .048 : .06))<1e-9,mode)
 }
 for(const other of ['rail','hit'])for(const first of ['land',other])for(const replay of [false,true])for(const mode of ['local','mission','busy','skip','online','legacy','slow','stop']){
  const a={type:first,n:0,t:.1,v:30},b={type:first==='land'?other:'land',n:0,t:.113,v:12};
  const shot={base:{shots:1,bankV:2},frames:Array(18),events:[a,b],event:0,replay};
  if(mode==='mission')shot.base={shots:1,missionPocket:[25,50]};
  if(mode==='online')shot.base.online=true;
  if(mode==='slow')shot.scene={rate:replay ? .5 : .25};
  if(mode==='legacy')delete shot.base.bankV;
  else if(other==='rail')(first==='land'?b:a).railCentre={};
  const u=mix(),send=e=>replay?u.tableContact(shot,e.type,e.v,e):u.liveContacts(shot,e.t*60+1e-8);
  u.host.busy=mode==='busy';
  if(mode==='skip')shot.reel={};
  send(a);
  const split=['local','mission','stop'].includes(mode);
  assert.equal(u.calls.length,split?2:1,mode);
  if(mode==='slow'){
   u.audio.currentTime=u.calls[0][1]+.02;
   u.prepareBank(shot,6.3);
   assert.equal(u.calls.length,2)
  }
  if(mode==='stop'){u.stop();u.calls.pop()}
  u.audio.currentTime=2;send(b);
  assert.deepEqual(u.calls.map(c=>c[3]),[a.type,b.type],mode);
  if(mode==='local'||mode==='mission'||mode==='slow'){
   const gap=mode==='slow' ? .052 : replay ? .026 : .013;
   assert.ok(Math.abs(u.calls[1][1]-u.calls[0][1]-gap)<1e-9,mode)
  }else assert.equal(u.calls[1][1],2)
 }
 for(const first of ['rail','hit'])for(const replay of [false,true])for(const mode of ['local','mission','ranked','watch','cancel','busy','trim','clustered','legacy']){
  const a={type:first,t:.1,v:12,n:4},b={type:first==='rail'?'hit':'rail',t:.108,v:18,n:7};
  const [rail,hit]=first==='rail'?[a,b]:[b,a];
  const shot={events:[a,b],event:0,frames:Array(20),struck:true,base:{shots:1,bankV:2},replay};
  const u=mix();
  if(mode==='mission')shot.base={shots:1,missionPocket:[25,-50]};
  if(mode!=='legacy')rail.railCentre={};
  if(mode==='ranked')hit.rank=1;
  if(mode==='watch')u.host.watching=true;
  if(mode==='busy')u.host.busy=true;
  if(mode==='trim')shot.reel={};
  if(mode==='clustered')shot.events.push({type:'rail',t:.11,v:1});
  const send=e=>replay?u.tableContact(shot,e.type,e.v,e):u.liveContacts(shot,e.t*60+1e-8);
  send(a);
  const reserve=mode==='local'||mode==='mission'||mode==='cancel';
  assert.equal(u.calls.length,reserve?2:1,mode);
  if(reserve)assert.ok(u.calls[0][1]-u.audio.currentTime<=128/48000+1e-9);
  if(reserve)assert.ok(Math.abs(u.calls[1][1]-u.calls[0][1]-(replay ? .016 : .008))<1e-9);
  if(mode==='cancel'){u.stop();u.calls.pop()}
  u.audio.currentTime=2;send(b);
  if(mode!=='local'&&mode!=='mission')assert.equal(u.calls[1][1],2,mode);
  assert.deepEqual(u.calls.map(([n,,v])=>[n,v]),[[4,12],[7,18]],mode)
 }
 for(const mode of ['live','mission','replay','camera','skip','cancel','busy','online','watching','cut','paused','cluster','legacy','end','long']){
  const a={type:'rail',t:.1,v:4,n:6,jaw:true},b={type:'rail',t:.111,v:3,n:13,railCentre:{}};
  const shot={events:[a,b],event:0,frames:Array(30),struck:true,base:mode==='mission'?{}:{bankV:2}};
  const u=mix();
  if(mode==='replay')shot.replay=true;
  if(mode==='camera')shot.scene={rate:.5};
  if(mode==='busy')u.host.busy=true;
  if(mode==='online')shot.base.online=true;
  if(mode==='watching')u.host.watching=true;
  if(mode==='cut')shot.reel={};
  if(mode==='paused')shot.paused=0;
  if(mode==='cluster')shot.events.push({type:'hit',t:.125});
  if(mode==='legacy')delete b.railCentre;
  if(mode==='end')shot.frames.length=6;
  if(mode==='long')b.t=.12;
  const send=e=>shot.replay?u.tableContact(shot,e.type,e.v,e):u.liveContacts(shot,e.t*60+1e-8);
  if(mode==='skip')send(b);else send(a);
  if(['busy','online','watching','cut','paused','cluster','legacy','long'].includes(mode)){
   assert.equal(u.calls.length,1,mode);
   u.audio.currentTime=2;send(b);
   assert.equal(u.calls[1][1],2,mode);
  }else if(mode==='end'){
   assert.equal(u.calls[1][1],1);
  }else{
   assert.equal(u.calls.length,2,mode);
   const dt=(mode==='replay'||mode==='camera') ? .022 : .011;
   assert.ok(Math.abs(u.calls[1][1]-u.calls[0][1]-dt)<1e-9,mode);
   assert.ok(u.calls[0][1]>u.audio.currentTime);
   if(mode==='cancel'){u.stop();u.calls.pop()}
   u.audio.currentTime=2;send(b);
   if(mode==='cancel')assert.equal(u.calls[1][1],2)
  }
  assert.deepEqual(u.calls.map(([n,,v])=>[n,v]),[[6,4],[13,3]],mode)
 }
});

test('embedded jump sounds keep the recorded order, velocity and gap through the host and replay',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const bind=Function('shot','host',`
  const audibleHit=()=>true,hitOrder=(events,e)=>e.rank??0,breakVoices=new Set();
  const calls=[],s=shot.base,document={},enabled=true,output={},audio={currentTime:1,sampleRate:48000,state:'running'};
  const contactPoint=(base,frames,e,world)=>world?e.b:-1,contacts={admits:()=>!host.busy};
  const showDirector=()=>true,cameraTime=(t,scene)=>t/scene.rate,hostShot=()=>shot;
  let queuedRail,pendingCue,bankAttack,last=shot;
  function sound(kind,v,p,e,events,batch){
   const start=(time=audio.currentTime)=>calls.push([kind,v,p,time]);
   if(batch)batch.push(start);else start();
   return true
  }
  ${src.slice(src.indexOf('function replayRate('),src.indexOf('function replayPosition('))}
  ${src.slice(src.indexOf('function tableContact('),src.indexOf('function replaySound('))}
  ${src.slice(src.indexOf('host?.registerImpact?.(('),src.indexOf('let lift=0;'))}
  return {audio,calls,prepareBank,send:e=>tableContact(shot,e.t==='cush'?'rail':e.t,e.v/10,e),stop(){queuedRail=null}}
 `);
 for(const carom of [true,false])for(const replay of [false,true])for(const other of ['cush','hit'])for(const first of [other,'land'])
 for(const mode of ['ranked','normal','busy','legacy','online','watch','cancel','stalled','near','wide','slow']){
  const a={t:first,b:1,s:100,v:370},b={t:first===other?'land':other,b:1,s:106,v:130};
  const contact=first===other?a:b;
  if(other==='cush')contact.railTurn={t:contact.s/10+.1,normalSpeed:240};
  if(mode==='ranked')contact.rank=1;
  const events=[a,b],frames=Array(30),base={carom,online:mode==='online',shots:1};
  if(mode==='near')events.push({t:'hit',s:115});
  if(mode==='wide')b.s=118;
  if(mode==='wide'&&b.railTurn)b.railTurn.t=11.9;
  const shot={base,frames,events,world:true,replay,contact:[0,0,mode==='legacy'?0:32]};
  if(mode==='slow')shot.scene={rate:replay ? .4 : .2};
  const host={anim:()=>shot,sound:()=>true,registerImpact(fn){this.play=fn},online:base.online,watching:mode==='watch',busy:mode==='busy'};
  const u=bind(shot,host);
  const play=e=>replay?u.send(e):host.play(e.t==='cush'?'rail':e.t,e.v,[10,10,1,130,150,1],1,e,frames);
  play(a);
  if(mode==='slow'){
   assert.equal(u.calls.length,1);
   u.audio.currentTime=1.03;u.prepareBank(shot,10.3)
  }
  const group=mode==='ranked'&&other==='cush'||['normal','cancel','stalled','slow'].includes(mode);
  assert.equal(u.calls.length,group?2:1,mode);
  if(mode==='cancel'){u.stop();u.calls.pop()}
  if(mode!=='stalled')u.audio.currentTime=1.1;
  play(b);
  assert.equal(u.calls.length,2,mode);
  assert.deepEqual(u.calls.map(c=>[c[0],c[2]]),events.slice(0,2).map(e=>[e.t==='cush'?'rail':e.t,1]));
  if(group&&mode!=='cancel'){
   const duration=(other==='hit' ? .6 : first==='cush' ? .5 : .7)/(replay?30:60)/(shot.scene?.rate||1);
   assert.ok(Math.abs(u.calls[1][3]-u.calls[0][3]-duration)<1e-8,mode);
   assert.deepEqual(u.calls.map(c=>c[1]),other==='hit'?[37,13]:first==='cush'?[24,13]:[37,24])
  }else assert.equal(u.calls[1][3],1.1,mode)
 }
});

test('carom rail pairs follow the physical gap through live play and replay, including same-tick contacts',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const mixer=Function('host','s',`
  const audio={currentTime:1,sampleRate:48000},document={},calls=[];
  let queuedRail,last,pendingCue,bankAttack;
  const hostShot=anim=>({...anim,base:s,world:true}),contactPoint=(b,f,e)=>e.s;
  const audibleHit=()=>!host.silent,breakVoices=new Set();
  const showDirector=()=>true,cameraTime=(t,scene)=>t/scene.rate;
  function sound(type,v,p,e,events,batch){
   if(host.busy&&batch?.length)return true;
   const start=(at=audio.currentTime)=>calls.push([p,at,v]);
   if(batch){audio.currentTime+=.006;batch.push(start)}else start();
   return true
  }
  ${src.slice(src.indexOf('function replayRate('),src.indexOf('function replayPosition('))}
  ${src.slice(src.indexOf('function tableContact('),src.indexOf('function replaySound('))}
  ${src.slice(src.indexOf('host?.registerImpact?.(('),src.indexOf('let lift=0;'))}
  return {calls,audio,send:(shot,e)=>tableContact(shot,e.t==='hit'?'hit':'rail',e.v/10,e),stop(){queuedRail=null}}
 `);

 for(const mode of ['live','replay','busy','short','trim','cancel']){
  const hit={t:'hit',a:0,b:1,s:871,v:164,hitTime:88.09};
  const rail={t:'cush',b:1,s:879,v:223,railTurn:{t:88.85,betweenHits:true,followHit:true}};
  const back={t:'hit',a:0,b:1,s:mode==='short'?885:893,v:70,hitTime:mode==='short'?89.44:90.27};
  const events=[hit,rail,back],frames=Array(100),anim={events,frames},base={carom:false,shots:1};
  const host={anim:()=>anim,sound:()=>true,busy:mode==='busy',registerImpact(fn){this.play=fn}};
  const {calls,audio,send,stop}=mixer(host,base),shot={...anim,base,world:true,replay:mode==='replay'};
  if(mode==='trim')shot.reel={finish:88.4};
  const play=e=>shot.replay||shot.reel?send(shot,e):host.play(e.t==='hit'?'hit':'rail',e.v,[10,10,1,11,20,1],1,e,frames);
  play(hit);
  assert.equal(calls.length,mode==='short'?3:host.busy||shot.reel?1:2,mode);
  if(shot.reel)continue;
  if(!host.busy)assert.ok(Math.abs(calls[1][1]-calls[0][1]-.76/(shot.replay?30:60))<1e-9);
  if(mode==='short')assert.ok(Math.abs(calls[2][1]-calls[0][1]-1.35/60)<1e-9);
  if(mode==='cancel'){stop();calls.length=1}
  audio.currentTime+=.1;play(rail);play(back);
  assert.deepEqual(calls.map(c=>c[2]),[16.4,22.3,7])
 }
 for(const mode of ['live','replay','busy','trim','cancel','silent','online']){
  for(const times of [[76.71,77.55,77.55,78.045],[69.05,69.82,70.12],[116.896,117.071,117.209]]){
   const count=times.length,firstHit=count===4?4:times[0]>100?1:2;
   const events=times.map((t,i)=>i>=firstHit?
    {t:'hit',a:0,b:1,s:Math.floor(10*t)-9,v:400+i*10,hitTime:t}:
    {t:'cush',b:i,s:Math.floor(10*t)-9,v:400+i*10,railTurn:i?{t,inRun:true}:{t,run:count}});
   const anim={events,frames:Array(140)},base={carom:false,shots:1};
   const host={anim:()=>anim,sound:()=>true,busy:mode==='busy',silent:mode==='silent',online:mode==='online',registerImpact(fn){this.play=fn}};
   const {calls,audio,send,stop}=mixer(host,base),shot={...anim,base,world:true,replay:mode==='replay'};
   if(mode==='trim')shot.reel={finish:times[0]+.01};
   const play=e=>shot.replay||shot.reel||host.online?send(shot,e):host.play(e.t==='hit'?'hit':'rail',e.v,[10,10,1,11,20,1,50,11,1,40,11,1],e.b,e,anim.frames);
   play(events[0]);
   const batch=!host.online&&!host.busy&&!shot.reel&&(!host.silent||count===4)&&
    (times.at(-1)-times[0])/(shot.replay?30:60)<=.034;
   assert.equal(calls.length,batch?count:1,mode);
   if(batch)for(let j=1;j<count;j++)assert.ok(Math.abs(calls[j][1]-calls[0][1]-(times[j]-times[0])/(shot.replay?30:60))<1e-9);
   if(shot.reel||host.online||host.silent)continue;
   if(mode==='cancel'){stop();calls.length=1}
   audio.currentTime+=.1;
   for(const e of events.slice(1))play(e);
   assert.deepEqual(calls.map(c=>c[2]),times.map((_,i)=>40+i))
  }
 }
 for(const mode of ['live','replay','busy','trim','cancel']){
  const events=[820,829,829].map((s,i)=>({t:'cush',s,b:i,v:700+10*i,railTurn:{triple:i+1,t:i?83.83:82.966}}));
  const anim={events,frames:Array(100)},base={carom:false,shots:1};
  const host={anim:()=>anim,sound:()=>true,busy:mode==='busy',registerImpact(fn){this.play=fn}};
  const {calls,audio,send,stop}=mixer(host,base),shot={...anim,base,world:true,replay:mode==='replay'};
  if(mode==='trim')shot.reel={finish:83.5};
  const play=e=>shot.replay||shot.reel?send(shot,e):host.play('rail',e.v,[10,10,1,11,20,1,50,11,1],e.b,e,anim.frames);
  play(events[0]);
  const triple=!host.busy&&!shot.reel;
  assert.equal(calls.length,triple?3:1,mode);
  if(shot.reel)continue;
  if(triple){
   assert.equal(calls[1][1],calls[2][1]);
   assert.ok(Math.abs(calls[1][1]-calls[0][1]-.864/(shot.replay?30:60))<1e-9)
  }
  if(mode==='cancel'){stop();calls.length=1}
  audio.currentTime+=.1;play(events[1]);play(events[2]);
  assert.deepEqual(calls.map(r=>r[2]),[70,71,72])
 }
 for(const mode of ['live','replay','busy','long','crowded','cancel']){
  const rail={t:'cush',b:1,s:594,v:720,railTurn:{t:60.35,followHit:true}};
  const hit={t:'hit',a:0,b:1,s:597,v:400,hitTime:60.68};
  const back={t:'cush',b:1,s:601,v:430,railTurn:{t:mode==='long'?61.51:61.08,returnRail:true}};
  const events=[rail,hit,back],frames=Array(100),base={carom:false,shots:1};
  if(mode==='crowded')events.push({t:'hit',s:608});
  const anim={events,frames},host={anim:()=>anim,sound:()=>true,busy:mode==='busy',registerImpact(fn){this.play=fn}};
  const {calls,audio,send,stop}=mixer(host,base),shot={...anim,base,world:true,replay:['long','replay'].includes(mode)};
  const play=e=>shot.replay?send(shot,e):host.play(e.t==='hit'?'hit':'rail',e.v,[10,10,1,11,20,1],e.b,e,frames);
  play(rail);
  const group=['live','replay','cancel'].includes(mode);
  assert.equal(calls.length,group?3:1,mode);
  if(group)for(const [n,dt] of [[1,.33],[2,.73]])assert.ok(Math.abs(calls[n][1]-calls[0][1]-dt/(shot.replay?30:60))<1e-9);
  if(mode==='cancel'){stop();calls.length=1}
  audio.currentTime+=.1;play(hit);play(back);
  assert.deepEqual(calls.map(c=>c[2]),[72,40,43])
 }
 for(const mode of ['live','replay','crowded','hidden','clip','silent','busy']){
  const rail={t:'cush',b:2,s:245,v:700,railTurn:{t:25.45,followHit:true}};
  const hit={t:'hit',a:0,b:1,s:253,v:420,hitTime:26.24};
  const events=[rail,hit],frames=Array(60),base={carom:false,shots:1};
  if(mode==='crowded')events.push({t:'cush',s:266});
  const anim={events,frames},host={anim:()=>anim,sound:()=>true,busy:mode==='busy',
   watching:mode==='hidden',silent:mode==='silent',registerImpact(fn){this.play=fn}};
  const {calls,audio,send}=mixer(host,base),shot={...anim,base,world:true,replay:mode==='replay'};
  if(mode==='clip')shot.reel={finish:26};
  const play=e=>shot.replay||shot.reel?send(shot,e):host.play(e.t==='hit'?'hit':'rail',e.v,[11,2,1,19,2,1,11,40,1],e.b,e,frames);
  play(rail);
  const pair=mode==='live'||mode==='replay';
  assert.equal(calls.length,pair?2:1,mode);
  if(['clip','hidden','silent'].includes(mode))continue;
  audio.currentTime+=.1;play(hit);
  assert.deepEqual(calls.map(c=>c[2]),[70,42]);
  if(pair)assert.ok(Math.abs(calls[1][1]-calls[0][1]-.79/(shot.replay?30:60))<1e-9)
 }
 for(const mode of ['normal','tie','replay','slow','slower','cancel','online','observer','pool','wide','trim','busy','skip']){
  const first={t:'cush',b:0,s:227,v:463};
  const next={t:'cush',b:mode==='tie'?1:0,s:mode==='tie'?227:mode==='wide'?238:230,v:1483};
  const events=[first,next],frames=Array(99),s={carom:mode!=='pool',online:mode==='online'};
  const anim={events,frames},pos=[11,20,1,489,20,1];
  const host={anim:()=>anim,sound:()=>true,online:s.online,watching:mode==='observer',
    busy:mode==='busy',registerImpact(fn){this.play=fn}};
  const {calls,audio,send,stop}=mixer(host,s);
  const shot={...anim,base:s,world:true,replay:true};
  if(mode==='trim')shot.reel={finish:22.8};
  if(mode==='slow'||mode==='slower')shot.scene={rate:mode==='slow'?.5:.25};
  const replay=['replay','slow','slower','trim','skip'].includes(mode);
  const play=e=>replay?send(shot,e):host.play('rail',e.v,pos,e.b,e,frames);
  if(mode==='skip'){play(next);assert.deepEqual(calls,[[230,1,148.3]]);continue}
  play(first);
  const pair=['normal','tie','replay','slow','cancel'].includes(mode);
  assert.equal(calls.length,pair?2:1,mode);
  if(pair){
   const gap=mode==='slow'?.02:mode==='replay'?.01:mode==='tie'?0:.005;
   assert.ok(Math.abs(calls[1][1]-calls[0][1]-gap)<1e-9,mode)
  }
  if(mode==='cancel'){stop();calls.pop()}
  if(mode==='trim')continue;
  audio.currentTime=1.06;play(next);
  assert.deepEqual(calls.map(c=>[c[0],c[2]]),[[227,46.3],[next.s,148.3]],mode);
  if(!pair||mode==='cancel')assert.equal(calls[1][1],1.06)
 }
 {
  for(const replay of [false,true]){
   const events=[99.70959,99.74889].map((t,i)=>({t:'cush',s:988,v:400+250*i,b:i,railTurn:{slot:i,t}}));
   const frames=Array(150),base={carom:false};
   frames[99]={railBySlot:events.map(e=>e.railTurn)};
   const anim={events,frames},host={anim:()=>anim,sound:()=>true,registerImpact(fn){this.play=fn}};
   const {calls,audio,send}=mixer(host,base),shot={...anim,base,world:true,replay};
   const play=e=>replay?send(shot,e):host.play('rail',e.v,[11,120,1,450,11,1],e.b,e,frames);
   play(events[0]);assert.equal(calls.length,2);
   audio.currentTime+=.1;play(events[1]);
   assert.deepEqual(calls.map(c=>c[2]),[40,65]);
   assert.ok(Math.abs(calls[1][1]-calls[0][1]-.0393/(replay?30:60))<1e-9)
  }
 }
 {
  for(const mode of ['live','replay','crowded','online','observer','cancel','skip','trim','otherFrame','slow']){
   const [a,b]=[107.14526,107.56653].map((t,i)=>({t:'cush',s:1062+4*i,v:500+300*i,b:i,railTurn:{t,slot:i}}));
   const events=[a,b,{t:'hit',s:mode==='crowded'?1073:1167,b:4,a:5}];
   const frames=Array(150),base={carom:false,online:mode==='online'};
   frames[107]={railBySlot:[a.railTurn,mode==='otherFrame'?null:b.railTurn]};
   const anim={events,frames};
   const host={anim:()=>anim,sound:()=>true,online:base.online,watching:mode==='observer',registerImpact(fn){this.play=fn}};
   const {send,calls,audio,stop}=mixer(host,base);
   const replay=['replay','skip','trim','slow'].includes(mode);
   const shot={...anim,base,world:true,replay};
   if(mode==='trim')shot.reel={finish:107.3};
   if(mode==='slow')shot.scene={rate:.5};
   const play=e=>replay?send(shot,e):host.play('rail',e.v,[11,10,1,489,30,1],e.b,e,frames);
   if(mode==='skip'){play(b);assert.deepEqual(calls,[[1066,1,80]]);continue}
   play(a);
   const pair=['live','replay','cancel','slow'].includes(mode);
   assert.equal(calls.length,pair?2:1,mode);
   if(pair){
    const gap=(b.railTurn.t-a.railTurn.t)/(mode==='slow'?15:replay?30:60);
    assert(Math.abs(calls[1][1]-calls[0][1]-gap)<1e-9)
   }
   if(mode==='trim')continue;
   if(mode==='cancel'){calls.pop();stop()}
   audio.currentTime=1.1;play(b);
   assert.deepEqual(calls.map(([s,t,v])=>[s,v]),[[1062,50],[1066,80]],mode);
   if(!pair||mode==='cancel')assert.equal(calls[1][1],1.1)
  }
 }
 {
  for(const replay of [false,true])for(const linked of [false,true]){
   const ticks=linked?[251,262]:[91,99],times=linked?[26.09942,26.88289]:[10.05335,10.83631];
   const events=times.map((t,i)=>({t:'cush',b:0,s:ticks[i],v:900,railTurn:{t,paired:true}}));
   if(linked)events[1].railTurn.left=times[0];
   const anim={events,frames:Array(40)},base={carom:false};
   const host={anim:()=>anim,sound:()=>true,registerImpact(fn){this.play=fn}};
   const {calls,send,audio}=mixer(host,base),shot={...anim,base,world:true,replay};
   const play=e=>replay?send(shot,e):host.play('rail',e.v,[11,20,1],0,e,anim.frames);
   play(events[0]);assert.equal(calls.length,2);
   audio.currentTime+=.1;play(events[1]);
   assert.deepEqual(calls.map(c=>c[0]),ticks);
   assert.ok(Math.abs(calls[1][1]-calls[0][1]-(times[1]-times[0])/(replay?30:60))<1e-9)
  }
 }
 {
  for(const replay of [false,true]){
   const events=[11.243623,11.262009].map((t,i)=>({t:'cush',b:0,s:103,v:i?1146:1687,
    railTurn:{t,normalSpeed:i?1687:1181}}));
   const anim={events,frames:Array(40)},base={carom:true};
   const host={anim:()=>anim,sound:()=>true,registerImpact(fn){this.play=fn}};
   const {calls,send,audio}=mixer(host,base),shot={...anim,base,world:true,replay};
   const play=e=>replay?send(shot,e):host.play('rail',e.v,[11,20,1],0,e,anim.frames);
   play(events[0]);audio.currentTime+=.1;play(events[1]);
   assert.deepEqual(calls.map(c=>c[2]),[118.1,168.7]);
   assert.ok(Math.abs(calls[1][1]-calls[0][1]-.018386/(replay?30:60))<1e-9)
  }
 }
 {
  for(const mode of ['corner','cancel','slow','far','crowded','trim','online','observer']){
   const [a,b]=[10.66157632413,mode==='far'?11.76:11.69038338126].map((t,i)=>({
    t:'cush',b:0,s:97+10*i,v:850,railTurn:{t,paired:true}
   }));
   const events=[a,b,{t:'hit',s:mode==='crowded'?115:155,b:0,a:5}],base={carom:false,online:mode==='online'};
   const anim={events,frames:Array(40)};
   const host={anim:()=>anim,online:base.online,watching:mode==='observer',sound:()=>true,registerImpact(fn){this.play=fn}};
   const {calls,send,audio,stop}=mixer(host,base),shot={...anim,base,world:true,replay:true};
   if(mode==='trim')shot.reel={finish:11};
   if(mode==='slow')shot.scene={rate:.5};
   send(shot,a);
   const pair=mode==='corner'||mode==='cancel';
   assert.equal(calls.length,pair?2:1,mode);
   if(pair)assert.ok(Math.abs(calls[1][1]-calls[0][1]-(b.railTurn.t-a.railTurn.t)/30)<1e-9);
   if(mode==='trim')continue;
   if(mode==='cancel'){calls.pop();stop()}
   audio.currentTime=1.08;send(shot,b);
   assert.deepEqual(calls.map(row=>row[0]),[97,107],mode);
   if(mode!=='corner')assert.equal(calls[1][1],1.08)
  }
 }
 {
  const events=[754,762,780].map((s,i)=>({t:'cush',b:i%2,s,v:700}));
  const anim={events,frames:Array(140)},base={carom:true};
  const host={anim:()=>anim,sound:()=>true,registerImpact(fn){this.play=fn}};
  const {calls,audio}=mixer(host,base);
  for(const [i,e] of events.entries()){
   audio.currentTime=[1,1+1/60,1+2/60][i];
   host.play('rail',e.v,[10,10,1,20,20,1],e.b,e,anim.frames)
  }
  assert.equal(calls.length,3);
  assert(calls[2][1]>=calls[1][1])
 }
 for(const replay of [false,true]){
  const times=[13.620613,14.467483,14.691812];
  const events=[127,135,137].map((s,i)=>({t:'cush',b:i%2,s,v:710,railTurn:{t:times[i]}}));
  const anim={events,frames:Array(60)},base={carom:true};
  const host={anim:()=>anim,sound:()=>true,registerImpact(fn){this.play=fn}};
  const {send,calls,audio}=mixer(host,base),shot={...anim,base,world:true,replay};
  const play=e=>replay?send(shot,e):host.play('rail',e.v,[10,10,1,20,20,1],e.b,e,anim.frames);
  play(events[0]);assert.equal(calls.length,3);
  audio.currentTime+=.2;play(events[1]);play(events[2]);
  assert.equal(calls.length,3);
  for(const [i,row] of calls.entries())assert(Math.abs(row[1]-calls[0][1]-(times[i]-times[0])/(replay?30:60))<1e-9)
 }
 for(const replay of [false,true]){
  const events=[125,133,135].map((s,i)=>({t:'cush',b:i%2,s,v:700+i*10}));
  const anim={events,frames:Array(60)},base={carom:true};
  const host={anim:()=>anim,sound:()=>true,registerImpact(fn){this.play=fn}};
  const {send,calls,audio}=mixer(host,base),shot={...anim,base,world:true,replay};
  const play=e=>replay?send(shot,e):host.play('rail',e.v,[10,10,1,20,20,1],e.b,e,anim.frames);
  play(events[0]);
  assert.equal(calls.length,3);
  audio.currentTime+=.2;
  play(events[1]);play(events[2]);
  assert.deepEqual(calls.map(c=>c[0]),[125,133,135]);
  for(const [tick,t] of calls)assert(Math.abs(t-calls[0][1]-(tick-125)/(replay?300:600))<1e-9)
 }
});

test('delayed ended notifications cannot mute the last collision of an eight-hit break',async()=>{
 const {contactVoices}=await import('../games/billiards/impact.mjs');
 for(const rule of [8,9]){
  const {events}=shoot(rack(rule),0,1);
  const group=events.filter(e=>e.type==='hit'&&e.t-events[0].t<=.042&&audibleHit(events,e));
  assert.equal(group.length,8);
  const voices=contactVoices(),ctx={currentTime:1,sampleRate:48000};
  const cue={context:ctx,buffer:{duration:.16},playbackRate:{value:.98}};
  let freed=0;
  voices.track(cue,()=>freed++,1);
  const late=cue.onended;
  ctx.currentTime=1.16;
  assert(!voices.admits('hit',7));assert.equal(freed,0);
  ctx.currentTime=1+events[0].t;
  for(const e of group){
   assert(voices.admits('hit'));
   voices.track({context:ctx,buffer:{duration:.108},playbackRate:{value:1}},()=>freed++,1+e.t)
  }
  assert.equal(freed,1);late();assert.equal(freed,1);
  assert(!voices.admits('hit'));assert(voices.admits('cue'));assert(voices.admits('pot'));
  voices.stop();late();assert.equal(freed,9)
 }
});
test('fixed-rate audio expiry respects future starts, late starts and the final render blocks',async()=>{
 const {contactVoices}=await import('../games/billiards/impact.mjs');
 for(const at of [0,2]){
  const voices=contactVoices(),context={currentTime:1,sampleRate:32000};
  let stopped=0,freed=0;
  const make=()=>({context,buffer:{duration:.12},playbackRate:{value:.5},stop(){stopped++}});
  for(let i=0;i<7;i++)voices.track(make(),()=>freed++);
  const src=make();voices.track(src,()=>freed++,at);
  context.currentTime=Math.max(1,at)+.247;
  assert(!voices.admits('rail'));assert(!voices.admits('hit',7));
  context.currentTime+=.002;
  assert(voices.admits('hit'));assert.equal(freed,1);assert(!voices.admits('rail',1));
  voices.stop();src.onended();assert.equal(stopped,7);assert.equal(freed,8)
 }
});

test('a prepared bank hit reserves the final voice before scheduling the rail',async()=>{
 const {contactVoices}=await import('../games/billiards/impact.mjs');
 const voices=contactVoices();
 for(let i=0;i<7;i++)voices.track({stop(){}},()=>{});
 assert.equal(voices.admits('hit'),true);
 assert.equal(voices.admits('rail',1),false);
 assert.equal(voices.admits('pot',1),true);
 voices.stop();
 assert.equal(voices.admits('rail',1),true)
});

test('a full simultaneous break preserves the eight offsets even as the audio clock advances',async()=>{
 const {contactVoices}=await import('../games/billiards/impact.mjs');
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const setup=Function('host','s','contacts','remember','hitOrder','audibleHit','contactMix',`
  const calls=[],audio={state:'running',currentTime:2,sampleRate:48000,createBufferSource:node,createGain:node,createBiquadFilter:node};
  function node(){
   return {gain:{},frequency:{},playbackRate:{},Q:{},connect:()=>node(),start(t){calls.push(t);audio.currentTime+=.003},stop(){},disconnect(){}}
  }
  const document={},enabled=true,output={},room=null,arcade=false,table={};
  const hits={hit:0},library={choose:()=>1,get:()=>{audio.currentTime+=.01;return 1}};
  const pick=null,distanceMix=()=>({level:1,cutoff:1}),breakVoices=new Set();
  const hostShot=anim=>({...anim,base:s,world:true}),contactPoint=(b,f,e)=>({x:e.b,z:0});
  let queuedRail,pendingCue,last;
  ${src.slice(src.indexOf('function sound(type,'),src.indexOf('let lift=0;'))}
  ${src.slice(src.indexOf('function tableContact('),src.indexOf('function replaySound('))}
  return {calls,breakVoices,replay:e=>tableContact(hostShot(host.anim()),'hit',e.v/10,e)}
 `);
 for(const mode of ['local','online','observer','replay','busy','split','carom','later','mute']){
  const events=Array.from({length:12},(_,i)=>Object.freeze({s:mode==='split'&&i>=8?133:132,t:'hit',b:1,v:100+i}));
  const anim={events,frames:Array(200)},host={anim:()=>anim,sound:()=>mode!=='mute',
   online:mode==='online',watching:mode==='observer',registerImpact(fn){this.play=fn}};
  const s={online:host.online,carom:mode==='carom',shots:mode==='later'?1:0};
  const voices=contactVoices();
  if(mode==='busy')for(let i=0;i<3;i++)voices.track({stop(){}},()=>{});
  const {calls,breakVoices,replay}=setup(host,s,voices,shotSounds(),hitOrder,audibleHit,contactMix);
  const grouped=['local','replay','busy'].includes(mode);
  const count=mode==='busy'?5:mode==='mute'?0:8;
  for(const e of events){
   if(mode==='replay'){if(audibleHit(events,e))replay(e)}
   else host.play('hit',e.v,[0,0,0,1,1,0],1,e,anim.frames);
   if(e===events[0])assert.equal(calls.length,grouped?count:Math.min(count,1),mode)
  }
  assert.equal(breakVoices.size,0);
  assert.equal(calls.length,count,mode);
  if(grouped)assert.ok(Math.abs(calls[0]-(2+count*.01+512/48000))<1e-9);
  if(grouped)assert.deepEqual(calls.map(t=>Math.round((t-calls[0])*1e6)),[0,1500,3000,4500,6000,8000,10000,12000].slice(0,count));
  voices.stop()
 }
});

test('a raised cue that settled before a direct hit keeps its exact local time',()=>{
 const aimAtOne=s=>{const c=s.balls[0],b=s.balls.find(v=>v.n===1);return Math.atan2(b.x-c.x,c.z-b.z)};
 const start={...rack(9),bankV:1},mid=shoot(start,0,1).next,base=shoot(mid,aimAtOne(mid),.54).next,aim=aimAtOne(base);
 for(const lift of [5,10,18]){
  const q=shoot(base,aim,.36,0,0,lift),hit=q.events[0],first=q.frames.firstHit;
  assert.equal(hit.type,'hit');assert.equal(hit.n,1);
  assert.equal(first.t,hit.t*60);assert.equal(q.frames[Math.floor(first.t)].height,0);
  assert.ok(Math.abs(Math.hypot(first.ax-first.bx,first.az-first.bz)-2.24)<1e-9);
  const online=shoot({...base,online:true},aim,.36,0,0,lift);
  assert.equal(online.frames.firstHit,undefined);
  assert.deepEqual(online.events,q.events);
  assert(!JSON.stringify(q).includes('firstHit'));
  assert.equal(shoot(base,aim,.36,0,0,lift,true).frames.firstHit,undefined);
  assert.equal(shoot({...base,missionPocket:1},aim,.36,0,0,lift).frames.firstHit,undefined)
 }
 const bounce=shoot(base,aim,.36,0,0,25);
 assert.equal(bounce.events[0].type,'land');assert.equal(bounce.frames.firstHit,undefined);
 const near={...base,balls:base.balls.map(b=>b.n===1?{...b,x:base.balls[0].x,z:base.balls[0].z-2.5}:b)};
 const air=shoot(near,0,.36,0,0,18);
 assert.equal(air.events[0].type,'hit');assert(air.events[0].t<1/60);assert.equal(air.frames.firstHit,undefined)
});
test('local break lookahead respects solver times, cutoffs and cancellation',async()=>{
 const {contactVoices}=await import('../games/billiards/impact.mjs');
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const setup=Function('contacts','remember','hitOrder','audibleHit','contactMix','mission',`
  const calls=[],audio={state:'running',currentTime:1,sampleRate:48000,createBufferSource:node,createGain:node,createBiquadFilter:node};
  function node(){
   return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},frequency:{},playbackRate:{},Q:{},connect:()=>node(),
    start(t){this.row={t,stop:false};calls.push(this.row);audio.currentTime+=audio.stall||0},stop(){this.row.stop=true},disconnect(){}}
  }
  const document={},host={sound:()=>!host.muted,registerImpact(){}},arcade=false,table={audioPan:()=>audio.side??0};
  audio.pans=[];
  audio.createStereoPanner=()=>({...node(),pan:{setValueAtTime:x=>audio.pans.push(x)}});
  const hits={hit:0,cue:0,rail:0},library={choose:()=>1,get:()=>1},replayRate=()=>.03;
  const pick=null,distanceMix=()=>({level:1,cutoff:1}),breakVoices=new Set();
  const contactPoint=()=>({}),showDirector=()=>true,cameraTime=(t,scene)=>t>(scene.from??0)?t+scene.offset:t;
  const bell={stop(){}},clicker=bell,pull=bell,birdPlayer=bell,crowdPlayer=bell,endRoll=()=>{},pressure=()=>{};
  let enabled=true,output={},volume,room,queuedRail,pendingCue,bankAttack,breakCue,replayRack,burstAt,burst,maxLatched;
  const pocketReturns=new Set();
  ${src.slice(src.indexOf('function silence('),src.indexOf('function syncVolume()'))}
  ${src.slice(src.indexOf('function sound(type,'),src.indexOf('// Use the impact frame'))}
  ${src.slice(src.indexOf('function tableContact('),src.indexOf('function replaySound('))}
  const roll=()=>{};
  ${src.slice(src.indexOf('function liveContacts('),src.indexOf('function playback('))}
  return {calls,document,host,audio,breakVoices,prepareBreak,silence,liveContacts,prepareBank,resumeRack,
   cross:(shot,e,t)=>tableContact(shot,e.type,e.v,e,undefined,t),
   contact:(shot,e)=>{output={};tableContact(shot,e.type,e.v,e)},
   cue:shot=>sound('cue',155,null,shot.frames,shot.events),
   deliver:(shot,from=0,end)=>{output={};for(const e of shot.events.slice(from,end))tableContact(shot,'hit',e.v/10,e)}}
 `);
 for(const rule of [8,9])for(const power of [.25,.55,.85,1])for(const mode of ['live','replay','drift','mission','later','cancel','pause','observer','online']){
  const base=rack(rule),shot={...shoot(base,0,power),base,event:0,replay:mode==='replay'||mode==='drift'};
  const {events}=shot;
  const group=events.filter(e=>e.type==='hit'&&e.t-events[0].t<=.042&&audibleHit(events,e));
  assert.equal(group.length,8);
  if(mode==='later')base.shots=1;
  if(mode==='online')base.online=true;
  if(mode==='pause')shot.paused=0;
  const voices=contactVoices(),u=setup(voices,shotSounds(),hitOrder,audibleHit,contactMix,mode==='mission');
  u.host.watching=mode==='observer';
  u.cue(shot);voices.stop();u.calls.length=0;
  const scale=shot.replay?2:1,target=1+events[0].t*scale;
  const drift=mode==='drift' ? .032 : 0;
  u.audio.currentTime=target-.035-drift;
  u.prepareBreak(shot,60*(events[0].t-.035/scale));
  if(['mission','later','pause','online','observer'].includes(mode)){
   assert.equal(u.calls.length,0);assert.equal(u.breakVoices.size,0);continue
  }
  assert.equal(u.calls.length,8);
  for(const [i,hit] of group.entries()){
   const offset=[0,72,144,216,288,384,480,576][i]/48000;
   assert.ok(Math.abs(u.calls[i].t-(1+hit.t*scale+offset-drift))<1e-9)
  }
  if(mode==='cancel'){
   u.silence();assert.equal(u.breakVoices.size,0);assert(u.calls.every(c=>c.stop));continue
  }
  if(shot.replay)u.deliver(shot,0,events.indexOf(group[7])+1);
  else u.liveContacts(shot,group[7].t*60+1e-7);
  assert.equal(u.calls.length,8);assert.equal(u.breakVoices.size,0);voices.stop()
 }
 // Local direct banks must stay ordered even while the device's audio
 // clock is stuck on the first block. Replays must not schedule twice.
 for(const replay of [false,true])for(const mode of ['normal','cold','held','cancel','seek','hidden','late','busy','drift']){
  const hit={type:'hit',n:1,from:0,t:.020,v:120},rail={type:'rail',n:1,t:.096,v:81};
  const events=[hit,rail],frames=Array(60);
  frames.firstHit={t:hit.t*60};frames.bank={t:rail.t*60};
  const shot={events,frames,replay,base:{bankV:2,shots:1,rule:9},event:0};
  const voices=contactVoices(),u=setup(voices,shotSounds(),hitOrder,audibleHit,contactMix,false);
  const scale=replay?2:1,origin=mode==='cold' ? .008 : 1;
  u.audio.currentTime=origin;
  u.cue(shot);u.calls.length=0;
  u.prepareBreak(shot,0);
  if(mode==='cold')assert.equal(u.calls.length,0);
  else assert.equal(u.calls.length,1);
  if(replay)u.contact(shot,hit);else u.liveContacts(shot,hit.t*60+.001);
  assert.equal(u.calls.length,1);
  const at=rail.t*60-.03*60/scale;
  if(mode!=='cold')u.audio.currentTime=origin+rail.t*scale-.03;
  if(mode==='drift')u.audio.currentTime+=.06;
  if(mode==='held')shot.paused=0;
  if(mode==='hidden')u.document.hidden=true;
  if(mode==='busy')for(let i=0;i<7;i++)voices.track({stop(){}},()=>{});
  u.prepareBank(shot,mode==='late'?rail.t*60+.01:at);
  if(['held','cold','hidden','late','busy','drift'].includes(mode))assert.equal(u.calls.length,1,mode);
  else assert.equal(u.calls.length,2,mode);
  if(mode==='cancel'||mode==='seek'){
   u.silence();assert.ok(u.calls.every(v=>v.stop));
   if(mode==='seek'){
    u.calls.length=0;u.contact(shot,rail);
    assert.equal(u.calls.length,1);
    assert.equal(u.calls[0].t,u.audio.currentTime)
   }
   continue
  }
  if(mode==='busy'){voices.stop();continue}
  u.document.hidden=false;shot.paused=null;
  if(mode!=='cold')u.audio.currentTime+=.033;
  if(replay)u.contact(shot,rail);else u.liveContacts(shot,rail.t*60+.001);
  assert.equal(u.calls.length,2,mode);
  const gap=u.calls[1].t-u.calls[0].t;
  assert.ok(gap>0,mode);
  if(mode==='normal')assert.ok(Math.abs(gap-(rail.t-hit.t)*scale)<1e-9);
  voices.stop()
 }
 // The first flat bank can send the object back into the cue before
 // the device emits a second audio block. Use solver events, including
 // returns closer than 30 ms and both sides of the 42 ms voice group.
 for(const rule of [8,9])for(const replay of [false,true])for(const [gap,v] of [[1.8,80],[2,80],[2,120],[5,120],[1.8,40]]){
  const base={...rack(rule),bankV:2,shots:1,hand:false};
  for(const b of base.balls.slice(2))b.out=true;
  for(const [i,d] of [gap+4,gap].entries())Object.assign(base.balls[i],{x:23.88-d,z:-12});
  const shot={...shoot(base,Math.PI/2,(Math.sqrt(6400+560*(v-4))-80)/280),base,event:0,replay};
  const triple=shot.events.slice(0,3);
  assert.deepEqual(triple.map(e=>e.type),['hit','rail','hit']);
  const u=setup(contactVoices(),shotSounds(),hitOrder,audibleHit,contactMix,false);
  u.audio.currentTime=.008;
  u.cue(shot);u.calls.length=0;u.prepareBreak(shot,0);
  for(const e of triple){
   if(replay)u.contact(shot,e);
   else u.liveContacts(shot,e.t*60+1e-8)
  }
  assert.equal(u.calls.length,3);
  const [first,rail,back]=u.calls.map(c=>c.t);
  const interval=(triple[1].t-triple[0].t)*(replay?2:1);
  assert.ok(Math.abs(rail-first-Math.min(interval,.025))<1e-9);
  assert.ok(back>=rail+.004-1e-9);
  u.silence();assert.ok(u.calls.every(c=>c.stop))
 }
 // A third contact must never pass the paired rail on a frozen clock.
 for(const gap of [.012,.06]){
  const hit={type:'hit',n:1,from:0,t:.02,v:120},rail={type:'rail',n:1,t:.02+gap,v:81};
  const next={...rail,t:.7};
  const frames=Array(60);frames.bank={t:rail.t*60};
  const shot={events:[hit,rail,next],frames,base:{bankV:2,shots:1,rule:9},event:0};
  const u=setup(contactVoices(),shotSounds(),hitOrder,audibleHit,contactMix,false);
  u.audio.currentTime=.008;
  u.liveContacts(shot,49);
  assert.equal(u.calls.length,3);
  assert.ok(u.calls[0].t<u.calls[1].t&&u.calls[1].t<u.calls[2].t)
 }
 // Use the second shot of an actual rack with a separated first hit.
 for(const rule of [8,9])for(const lift of [0,5])for(const mode of ['live','replay','cancel','crowded','missing','scene','practice','mission','online','busy','hidden','observer','pause']){
  const start={...rack(rule),bankV:1},base=shoot(start,0,1).next;
  const shot={...shoot(base,(rule===8?-3:1)*Math.PI/24,.54,0,0,lift),base,event:0,replay:mode==='replay'};
  const first=shot.events[0];
  assert.equal(base.shots,1);
  assert.equal(first.type,'hit');assert.equal(shot.frames.firstHit.t,first.t*60);
  assert.ok(shot.events[1].t-first.t>.042);
  if(mode==='crowded')shot.events=[first,{...first,t:first.t+.025}];
  if(mode==='missing')shot.frames=shot.frames.slice();
  if(mode==='scene')shot.scene={kind:'thin',rate:.4};
  if(mode==='practice')shot.practice=true;
  if(mode==='online')base.online=true;
  if(mode==='pause')shot.paused=0;
  const voices=contactVoices(),u=setup(voices,shotSounds(),hitOrder,audibleHit,contactMix,mode==='mission');
  u.host.watching=mode==='observer';
  u.cue(shot);u.calls.length=0;
  u.document.hidden=mode==='hidden';
  if(mode==='busy')for(let i=0;i<7;i++)voices.track({stop(){}},()=>{});
  const scale=shot.replay?2:1,lead=shot.replay ? .035 : .065;
  const target=1+first.t*scale;
  u.audio.currentTime=target-lead;
  u.prepareBreak(shot,60*(first.t-lead/scale));
  if(!['live','replay','cancel'].includes(mode)){
   assert.equal(u.calls.length,0,mode);assert.equal(u.breakVoices.size,0);voices.stop();continue
  }
  assert.equal(u.calls.length,1);
  assert.ok(Math.abs(u.calls[0].t-target)<1e-9);
  assert(u.breakVoices.has(first));
  assert.equal(u.audio.pans.at(-1),0);
  u.audio.currentTime=target-.01;u.audio.side=.42;
  u.prepareBreak(shot,60*(first.t-.01/scale));
  assert.equal(u.audio.pans.at(-1),.42);
  if(mode==='cancel'){
   u.silence();assert.equal(u.breakVoices.size,0);assert(u.calls[0].stop);continue
  }
  u.audio.currentTime=target+.02;u.audio.side=.45;
  u.prepareBreak(shot,60*(first.t+.02/scale));
  assert.equal(u.audio.pans.at(-1),.45);
  u.audio.side=-.22;
  u.prepareBreak(shot,60*(first.t+.04/scale));
  assert.equal(u.audio.pans.at(-1),.45);
  if(shot.replay)u.deliver(shot,0,1);
  else u.liveContacts(shot,(first.t+.02)*60);
  assert.equal(u.calls.length,1);
  assert.equal(u.breakVoices.size,0);
  voices.stop()
 }
 // Miss the entire lookahead window. A fully crossed local break
 // shares one clock even if each source costs a millisecond to start.
 for(const rule of [8,9])for(const mode of ['live','replay','partial','observer','online','old','mission','camera','reset']){
  const base=rack(rule);base.bankV=mode==='old'?1:2;
  const shot={...shoot(base,0,mode==='partial' ? .20 : .55),base,event:0,replay:mode==='replay'};
  const group=shot.events.filter(e=>e.type==='hit'&&audibleHit(shot.events,e)).slice(0,8);
  assert.equal(group.length,8);
  const voices=contactVoices(),u=setup(voices,shotSounds(),hitOrder,audibleHit,contactMix,mode==='mission');
  u.audio.stall=.001;
  if(mode==='camera')shot.scene={rate:.4,from:0,offset:2};
  if(mode==='online')base.online=true;
  u.host.watching=mode==='observer';
  const end=group[mode==='partial'?0:7].t*60+1e-7;
  if(shot.replay)for(const e of group)u.cross(shot,e,end);
  else u.liveContacts(shot,end);
  assert.equal(u.calls.length,mode==='partial'?1:8,mode);
  assert.equal(u.breakVoices.size,0,mode);
  if(['live','replay','reset'].includes(mode)){
   const start=1+512/48000;
   for(const [i,hit] of group.entries()){
    const offset=[0,72,144,216,288,384,480,576][i]/48000;
    assert.ok(Math.abs(u.calls[i].t-start-(hit.t-group[0].t)*(shot.replay?2:1)-offset)<1e-9,mode)
   }
   if(mode==='reset'){u.silence();assert(u.calls.every(c=>c.stop))}
  }else assert.equal(u.calls[0].t,1,mode);
  voices.stop()
 }
 // Simulate a draw between the cue contact and the next solver tick.
 for(const rule of [8,9])for(const replay of [false,true])for(const mode of ['split','stop','slow','held','busy','camera']){
  const base=rack(rule);base.bankV=2;
  const shot={...shoot(base,0,mode==='slow' ? .20 : .55),base,event:0,replay};
  const group=shot.events.filter(e=>e.type==='hit'&&audibleHit(shot.events,e)).slice(0,8);
  assert.equal(group.length,8);
  const voices=contactVoices(),u=setup(voices,shotSounds(),hitOrder,audibleHit,contactMix,false);
  if(mode==='held')shot.paused=0;
  if(mode==='busy')voices.track({stop(){}},()=>{});
  if(mode==='camera')shot.scene={from:group[0].t*60,rate:.4,offset:2};
  const end=group[0].t*60+1e-7;
  if(replay)u.cross(shot,group[0],end);
  else u.liveContacts(shot,end);
  if(mode!=='split'&&mode!=='stop'){
   assert.equal(u.calls.length,1,mode);assert.equal(u.breakVoices.size,0);
   voices.stop();continue
  }
  assert.equal(u.breakVoices.size,7);assert.equal(u.calls.length,8);
  if(mode==='stop'){
   u.silence();assert.equal(u.breakVoices.size,0);assert(u.calls.every(c=>c.stop));continue
  }
  u.audio.currentTime+=.017;
  if(replay)for(const e of group.slice(1))u.cross(shot,e,group[7].t*60+1e-7);
  else u.liveContacts(shot,group[7].t*60+1e-7);
  assert.equal(u.calls.length,8);assert.equal(u.breakVoices.size,0);
  for(const [i,hit] of group.entries()){
   const offset=[0,72,144,216,288,384,480,576][i]/48000;
   assert.ok(Math.abs(u.calls[i].t-u.calls[0].t-(hit.t-group[0].t)*(replay?2:1)-offset)<1e-9)
  }
  voices.stop()
 }
 // Stop between two draws. The audio clock can be on either side
 // of the visual cursor. Resume each attack exactly once.
 for(const rule of [8,9])for(const mode of ['early','middle','elapsed','again','seek','other','mute','hidden','suspended','quantum']){
  const base=rack(rule);base.bankV=2;
  const shot={...shoot(base,0,.55),base,event:0,replay:true};
  const group=shot.events.filter(e=>e.type==='hit'&&audibleHit(shot.events,e)).slice(0,8);
  const voices=contactVoices(),u=setup(voices,shotSounds(),hitOrder,audibleHit,contactMix,false);
  if(mode==='quantum'){
   let count=0;
   u.audio.createAnalyser=()=>{
    const index=count++;
    return {getFloatTimeDomainData(data){data.fill(0);if(index<3)data[0]=.01}}
   }
  }
  const first=group[0].t*60+1e-7,end=group[7].t*60+1e-7;
  u.cross(shot,group[0],first);
  assert.equal(u.calls.length,8);
  const initial=u.calls.slice();
  u.audio.currentTime=mode==='quantum'?initial[1].t:mode==='elapsed'?1.05:mode==='middle'?initial[3].t+.0001:1.002;
  const played=mode==='quantum'?3:initial.filter(c=>c.t<u.audio.currentTime).length;
  u.silence(true);u.silence(true);assert.ok(initial.every(c=>c.stop));
  u.calls.length=0;u.audio.currentTime=3;
  if(mode==='seek'||mode==='mute'||mode==='hidden')u.silence();
  if(mode==='suspended')u.audio.state='suspended';
  u.resumeRack(mode==='other'?{...shot}:shot,end);
  if(['seek','other','mute','hidden','suspended'].includes(mode)){
   assert.equal(u.calls.length,0);assert.equal(u.breakVoices.size,0);continue
  }
  if(mode==='again'){
   u.silence(true);u.audio.currentTime=5;u.calls.length=0;u.resumeRack(shot,end)
  }
  for(const e of group.slice(1))u.cross(shot,e,end);
  assert.equal(u.calls.length,8-played,mode);
  for(let i=1;i<u.calls.length;i++)
   assert(Math.abs(u.calls[i].t-u.calls[0].t-(initial[i+played].t-initial[played].t))<1e-9,mode);
  assert.equal(u.breakVoices.size,0);voices.stop()
 }
 // A frame can jump from 65 ms before the first collision to 20 ms after it.
 for(const rule of [8,9])for(const mode of ['gap','busy','reset','drift','replay','camera']){
  const base=rack(rule),shot={...shoot(base,0,1),base,event:0,replay:mode==='replay'};
  if(mode==='camera')shot.scene={rate:.4,from:0,offset:2};
  const voices=contactVoices(),u=setup(voices,shotSounds(),hitOrder,audibleHit,contactMix,false);
  const first=shot.events[0].t,scale=shot.replay?2:1;
  const advance=(lead,drift=0)=>{
   u.audio.currentTime=1+first*scale-lead+drift;
   u.prepareBreak(shot,60*(first-lead/scale))
  };
  u.cue(shot);u.calls.length=0;
  if(mode!=='busy')voices.stop();
  advance(.086);assert.equal(u.calls.length,0);
  advance(.065,mode==='drift'?-.04:0);
  if(mode==='replay'||mode==='camera'){
   assert.equal(u.calls.length,0);voices.stop();continue
  }
  if(mode==='busy'||mode==='drift'){
   assert.equal(u.calls.length,0);voices.stop();advance(.035)
  }
  assert.equal(u.calls.length,8);
  assert.ok(Math.abs(u.calls[0].t-(1+first))<1e-9);
  assert.equal(u.breakVoices.size,8);
  if(mode==='reset'){
   u.silence();assert.equal(u.breakVoices.size,0);assert(u.calls.every(c=>c.stop));continue
  }
  u.audio.currentTime=1+first+.02;
  u.liveContacts(shot,(first+.02)*60);
  assert.equal(u.calls.length,8);assert.equal(u.breakVoices.size,0);voices.stop()
 }
 for(const mode of ['live','slow','stall','mute','pause','observer','online','hidden','late','busy','carom','camera','split','splitSlow','limit','outside','rail','lateCamera','seek','abort','midPause','replaced','reel','suspended']){
  const spans=['split','splitSlow','limit','outside','lateCamera','midPause'].includes(mode);
  const ticks=spans?[0,2,2,4,6,6,8,mode==='limit'?25:mode==='outside'?26:10]:Array(8).fill(0);
  const events=ticks.map((tick,i)=>Object.freeze({s:132+tick,t:mode==='rail'&&i===5?'cush':'hit',b:1,v:110+i}));
  const shot={events,frames:[],world:true,base:{shots:0,carom:mode==='carom',online:mode==='online'},replay:mode==='slow'||mode==='splitSlow'};
  const voices=contactVoices(),u=setup(voices,shotSounds(),hitOrder,audibleHit,contactMix);
  u.host.online=shot.base.online;u.host.watching=mode==='observer';
  if(mode==='stall')u.audio.stall=.016;
  u.cue(shot);voices.stop();u.calls.length=0;u.audio.stall=0;
  if(mode==='busy')voices.track({stop(){}},()=>{});
  if(mode==='pause')shot.paused=10;
  if(mode==='camera'||mode==='lateCamera')shot.scene={rate:.4,offset:2,from:mode==='lateCamera'?13.7:0};
  if(mode==='reel')shot.reel={begin:0,finish:30};
  if(mode==='seek')u.silence();
  if(mode==='replaced')shot.frames=[];
  if(mode==='suspended')u.audio.state='suspended';
  u.document.hidden=mode==='hidden';u.host.muted=mode==='mute';
  u.prepareBreak(shot,1);
  assert.equal(u.calls.length,0);
  const target=shot.replay?1.44:mode==='stall'?1.236:1.22;
  u.audio.currentTime=mode==='late'?1.219:target-.035;
  for(const delta of [.035,.022,.017])u.prepareBreak(shot,13.2-delta*(shot.replay?30:60));
  if(!['live','slow','stall','abort','split','splitSlow','limit','midPause'].includes(mode)){
   assert.equal(u.calls.length,0,mode);assert.equal(u.breakVoices.size,0);continue
  }
  assert.equal(u.calls.length,8);
  assert.ok(Math.abs(u.calls[0].t-target)<1e-9);
  assert.equal(u.breakVoices.size,8);
  assert.deepEqual(u.calls.map(c=>Math.round((c.t-target)*48000)),
   ticks.map((tick,i)=>tick*(shot.replay?160:80)+[0,72,144,216,288,384,480,576][i]),mode);
  if(mode==='midPause'){
   u.deliver(shot,0,3);
   assert.equal(u.breakVoices.size,5);assert.equal(u.calls.length,8);
   u.silence();u.calls.length=0;
   u.deliver(shot,3);
   assert.equal(u.calls.length,5);voices.stop();continue
  }
  if(mode==='abort'){
   u.silence();assert.equal(u.breakVoices.size,0);assert(u.calls.every(c=>c.stop));
   u.calls.length=0
  }
  u.audio.currentTime=target+.01;u.deliver(shot);
  assert.equal(u.calls.length,8);assert.equal(u.breakVoices.size,0);
  assert(u.calls.every(c=>!c.stop));voices.stop()
 }
});
test('a missed local rack frame preserves the first rail without replaying an early audio batch',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const make=Function('breakVoices','host','mission',`
  const onTape=(_,t)=>t,showDirector=()=>false;
  ${src.slice(src.indexOf('function liveTime('),src.indexOf('function tick(time)'))}
  return liveTime
 `);
 for(const rule of [8,9]){
  const base=rack(rule),raw=shoot(base,0,1),first=raw.events[0],at=first.t*60;
  const rail=raw.events.find(e=>e.type==='rail');
  const read=make(new Set(),null,false),now=at+5;
  const makeShot=()=>({...raw,base,event:0,struck:true,position:at-3,start:1000});
  const shot=makeShot();
  assert.equal(read(now,shot),at);
  assert.equal(shot.start,1000+5/.06);
  shot.event=1;shot.position=at;
  const next=read(rail.t*60,shot);
  assert.equal(next,rail.t*60);
  assert.equal(shot.start,1000+5/.06);
  for(const options of [{struck:false},{replay:true},{world:true},{practice:true},{demo:true},
    {base:{...base,shots:1}},{base:{...base,online:true}},{scene:{rate:.4,from:at-1}}]){
   const skip={...makeShot(),...options};
   assert.equal(read(now,skip),now);assert.equal(skip.start,1000)
  }
  for(const passthrough of [make(new Set([first]),null,false),make(new Set(),{},false),make(new Set(),null,true)]){
   assert.equal(passthrough(now,makeShot()),now)
  }
  for(const t of [at-.5,at+.7,at+65])assert.equal(read(t,makeShot()),t)
 }
});

test('local replay stalls preserve the cue and first contacts without changing other clocks',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const read=Function('host','breakCue',`
  ${src.slice(src.indexOf('function replayRate('),src.indexOf('function replayPosition('))}
  return replayTime
 `);
 for(const world of [false,true])for(const at of [0,1,6,10]){
  const frames=Array(90),clock={at:2,frames};
  const events=world?[{s:138,t:'hit',v:80}]:[{t:.23,type:'hit',v:8}];
  const shot={base:{},start:1000,events,frames,world,replay:true};
  const elapsed=read(null,clock),cursor=replayCursor(),calls=[];
  for(let n=0;n<49;n++){
   const t=elapsed(shot,1000+16*n+(n>=at?900:0));
   cursor(shot,t,(type)=>calls.push(type));
   if(n===at)assert.ok(t<6);
  }
  assert.deepEqual(calls,['cue','hit']);
  assert.ok(Math.abs(clock.at-2-(shot.start-1000)/1000)<1e-9);
  assert.ok(shot.lastTape>22&&shot.lastTape<24)
 }
 for(const delay of [0,13,74,153,199,260]){
  const elapsed=read(null,null);
  const shot={base:{},replay:true,start:400,frames:[]};
  assert.equal(elapsed(shot,400+delay),0);
  assert.equal(shot.start,400+delay);
  assert.equal(elapsed(shot,450+delay),1.5);
  const seek={base:{},replay:true,seekAt:12,start:0,frames:[]};
  assert.ok(Math.abs(elapsed(seek,410)-12.3)<1e-9);
  assert.equal(seek.start,0)
 }
 // A queued frame can be older than the resume or the first render.
 const resumed={base:{},replay:true,start:1000,lastTape:15.4};
 const timer=read(null,null);
 assert.equal(timer(resumed,1500),15.4);
 assert.equal(timer(resumed,1520),15.6);
 resumed.seekAt=5;resumed.start=1500;
 assert.equal(timer(resumed,1530),5);
 const other={at:3,frames:[]},elapsed=read(null,other);
 const shot={base:{},start:0,frames:[]};
 assert.equal(elapsed(shot,100),3);
 shot.paused=150;
 assert.equal(elapsed(shot,1200),4.5);
 shot.start+=1050;delete shot.paused;
 assert.equal(elapsed(shot,1250),6);
 shot.start=200;shot.seekAt=36;
 assert.equal(elapsed(shot,1400),36);
 delete shot.seekAt;
 assert.equal(elapsed(shot,2400),37);
 assert.equal(other.at,3);
 for(const overrides of [{base:{online:true}},{demo:true},{reel:{}},{host:{watching:true}},{host:{online:true}}]){
  const row={start:0,...overrides};
  assert.equal(read(row.host,null)(row,1000),30);
  assert.equal(row.start,0)
 }
});
