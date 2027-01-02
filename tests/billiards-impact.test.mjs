import {test} from 'node:test';
import assert from 'node:assert/strict';
import {impactBank,impactPCM,pullVoice} from '../games/billiards/impact.mjs';

for(const rate of [22050,44100,48000,96000])test('distinct bounded contact transients at '+rate,()=>{
 const signatures=new Set();
 for(const type of ['cue','hit','rail','pot']){
  const pcm=impactPCM(type,rate);
  assert.equal(pcm[0],0);assert(Math.abs(pcm.at(-1))<.001);
  assert(pcm.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
  const rms=a=>Math.sqrt(a.reduce((sum,v)=>sum+v*v,0)/a.length);
  assert(rms(pcm.subarray(0,rate*.008))>.08);
  assert(rms(pcm.subarray(-Math.round(rate*.005)))<.01);
  signatures.add(pcm.length);
  if(type==='pot')assert(rms(pcm.subarray(rate*.065,rate*.080))>rms(pcm.subarray(rate*.05,rate*.06)));
 }
 assert.equal(signatures.size,4)
});
test('cache one mono sample per material per audio context',()=>{
 let count=0;
 const bank=impactBank({sampleRate:48000,createBuffer(n,length,rate){
  assert.equal(n,1);assert.equal(rate,48000);count++;
  return {getChannelData:()=>new Float32Array(length)}
 }});
 for(let i=0;i<1000;i++)for(const type of ['cue','hit','rail','pot'])assert.equal(bank(type),bank(type));
 assert.equal(count,4)
});

test('both samples for each surface are distinct and the rolling loop is bounded',()=>{
 for(const kind of ['cue','hit','rail','pot']){
  const a=impactPCM(kind,32000),b=impactPCM(kind+'2',32000);
  assert(b.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
  assert(!a.slice(0,512).every((v,i)=>v===b[i]));
  assert.equal(b.at(-1),0)
 }
 const roll=impactPCM('roll',48000);
 assert(roll.length>32000);assert.equal(roll[0],0);assert.equal(roll.at(-1),0);
 assert(roll.every(v=>Number.isFinite(v)&&Math.abs(v)<1))
});

import {contactMix} from '../games/billiards/impact.mjs';
test('soft and hard ball impacts use 24 distinct attacks across consecutive racks',()=>{
 const soft=new Set(),hard=new Set(),attacks=new Set();
 for(let i=0;i<12;i++){
  const a=contactMix('hit',16,i),b=contactMix('hit',150,i);
  assert(a.level<b.level&&a.cutoff<b.cutoff);
  assert(Math.abs(a.rate-b.rate)<.05);
  soft.add(a.key);hard.add(b.key);
  for(const k of [a.key,b.key]){
   const pcm=impactPCM(k,48000);
   attacks.add(pcm.subarray(0,384).join(','));
   assert(pcm[0]===0&&pcm.at(-1)===0&&pcm.every(v=>Math.abs(v)<1))
  }
 }
 assert.equal(new Set([...soft,...hard]).size,24);
 assert.equal(attacks.size,24)
});
test('rack hits spread out and decay, while quiet drops remain audible',()=>{
 let delay=-1,level=1;
 for(let i=0;i<8;i++){
  const mix=contactMix('hit',155,i,i);
  assert(mix.delay>delay&&mix.delay<.04&&mix.level<level);
  delay=mix.delay;level=mix.level
 }
 assert(contactMix('pot',2,0).level>contactMix('rail',155,0).level)
});

test('first contact stays immediate and rack chatter softens within 12 ms',()=>{
 const first=contactMix('hit',140,0);
 assert.equal(first.delay,0);
 for(let n=1;n<8;n++){
  const next=contactMix('hit',140,n,n);
  assert(next.cutoff<first.cutoff&&next.level<first.level&&next.delay<=.012)
 }
});
import {rollMix} from '../games/billiards/impact.mjs';
test('cue and target diverge in stereo with bounded energy, including the second carom player',()=>{
 const table={audioPan:x=>x/25,audioDepth:(x,z)=>z};
 const a=[-20,5,0,20,-20,0],b=[-22,5,0,22,-20,0];
 const pair=rollMix(a,b,false,0,table),[left,right]=pair;
 assert(left.pan<-.6&&right.pan>.6);assert.notEqual(left.offset,right.offset);
 assert(right.level>left.level&&right.cutoff>left.cutoff);
 assert(Math.hypot(left.level,right.level)<=.021);
 const world=f=>f.map((x,i)=>i%3===2?+!x:(x+(i%3?50:25))*10);
 assert.deepEqual(rollMix(world(a),world(b),true,0,table),pair);
 assert.equal(rollMix(a,b,false,1,table)[0].pan,right.pan);
 assert.deepEqual(rollMix(a,a,false,0,table),[null,null]);
 assert.deepEqual(rollMix(a,null,false,0,table),[null,null]);
 b.height=.3;assert.equal(rollMix(a,b,false,0,table)[0],null);
 assert(rollMix(a,b,false,0,table)[1]);
 b[5]=1;assert.deepEqual(rollMix(a,b,false,0,table),[null,null])
});

test('cue force shapes attack and decay without clipping or shifting onset',()=>{
 const keys=new Set(),profiles=new Set();
 for(let i=0;i<10;i++){
  let last={cutoff:0,level:0,decay:0,rate:0};
  for(let p=5;p<=100;p++){
   const m=contactMix('cue',155*p/100,i);
   assert.equal(m.delay,0);
   assert(m.cutoff>last.cutoff&&m.level>last.level&&m.rate>last.rate&&m.decay>last.decay);
   assert(m.level<=.62&&m.decay<=.165&&m.rate<1.06);
   keys.add(m.key);
   if([12,55,100].includes(p))profiles.add([m.cutoff,m.rate,m.decay].join('/'));
   last=m
  }
  assert.deepEqual(last,contactMix('cue',310,i));
  assert.notEqual(last.key,contactMix('cue',155,i+1).key)
 }
 assert.equal(keys.size,15);
 assert.equal(profiles.size,15)
});

test('three cue ranges play fifteen separate waveforms with no immediate repeats',()=>{
 const groups=[.12,.55,1].map(p=>Array.from({length:5},(_,i)=>contactMix('cue',155*p,i).key));
 assert.equal(new Set(groups.flat()).size,15);
 for(const p of [.12,.55,1])for(const next of [.12,.55,1])for(let i=0;i<30;i++)
  assert.notEqual(contactMix('cue',155*p,i).key,contactMix('cue',155*next,i+1).key);
 for(const hz of [22050,44100,48000,96000]){
  const signatures=new Set();
  for(const key of groups.flat()){
   const pcm=impactPCM(key,hz);
   assert(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
   assert.equal(pcm[0],0);assert.equal(pcm.at(-1),0);
   assert(pcm.findIndex(x=>Math.abs(x)>.08)<hz*.003);
   const head=pcm.slice(0,Math.round(hz*.008));
   const rms=Math.sqrt(head.reduce((n,x)=>n+x*x,0)/head.length);
   assert(rms>.10&&rms<.20,key+' '+hz+' '+rms);
   signatures.add([...head].map(x=>Math.round(200*x/rms)).join(','))
  }
  assert.equal(signatures.size,15)
 }
});

test('each ball contact steps up in energy across the 23% boundary',()=>{
 for(const hz of [22050,44100,48000,96000]){
  const band=power=>Array.from({length:12},(_,i)=>{
   const {key,level}=contactMix('hit',155*power,i);
   const pcm=impactPCM(key,hz);
   assert(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
   return pcm.reduce((sum,x)=>sum+x*x,0)*level**2
  });
  const soft=band(.229),hard=band(.231);
  assert(Math.min(...hard)>Math.max(...soft));
  for(const group of [soft,hard])
   assert(10*Math.log10(Math.max(...group)/Math.min(...group))<1)
 }
});

test('twelve cushion transients stay balanced without changing jump sounds',()=>{
 for(const hz of [22050,44100,48000,96000]){
  const waveforms=new Set();
  const band=p=>Array.from({length:6},(_,i)=>{
   const mix=contactMix('rail',155*p,i);
   const pcm=impactPCM(mix.key,hz);
   assert(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
   assert.equal(pcm[0],0);assert(Math.abs(pcm.at(-1))<.001);
   waveforms.add(pcm.subarray(0,Math.round(.012*hz)).join(','));
   return pcm.reduce((sum,x)=>sum+x*x,0)*mix.level**2
  });
  const soft=band(.499),hard=band(.501);
  assert.equal(waveforms.size,12);
  assert(Math.min(...hard)>Math.max(...soft));
  for(const group of [soft,hard])assert(10*Math.log10(Math.max(...group)/Math.min(...group))<1)
 }
 assert.equal(contactMix('land',155,0).level,.23);
 assert.equal(contactMix('land',155,1).level,.23)
});

import {rollKey} from '../games/billiards/impact.mjs';
test('eight rolling loops rotate once per shot, with separate cue and object tracks',()=>{
 const keys=new Set(),heads=new Set();
 for(let n=0;n<8;n++){
  const key=rollKey(n,0);
  assert.notEqual(key,rollKey(n,1));
  for(const slot of [0,1]){
   assert.equal(rollKey(n,slot),rollKey(n+8,slot));
   assert.notEqual(rollKey(n,slot),rollKey(n+1,slot))
  }
  keys.add(key);
  for(const hz of [8000,44100,48000]){
   const pcm=impactPCM(key,hz);
   assert(pcm.length>hz&&pcm.length<1.2*hz);
   assert.equal(pcm[0],0);assert.equal(pcm.at(-1),0);
   assert(pcm.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
   const rms=Math.sqrt(pcm.reduce((s,x)=>s+x*x,0)/pcm.length);
   assert(rms>.2&&rms<.3);
   if(hz===8000)heads.add(pcm.subarray(0,512).join(','))
  }
 }
 assert.equal(keys.size,8);assert.equal(heads.size,8)
});

import {clothVoice} from '../games/billiards/impact.mjs';
test('slow motion and World rolling use the displayed position without changing speed',()=>{
 const a=Object.freeze([-2,7,0,2,6,0]),b=Object.freeze([2,6,0,-2,7,0]);
 const world=f=>f.map((v,i)=>i%3===2?1:(v+(i%3?50:25))*10);
 const table={audioPan:x=>x/25,audioDepth:(x,z)=>z};
 const start=rollMix(a,b,false,0,table,1);
 for(const phase of [.25,.5,.75]){
  const pair=rollMix(a,b,false,0,table,1,phase);
  const embedded=rollMix(world(a),world(b),true,0,table,1,phase);
  pair.forEach((mix,i)=>{for(const k in mix)assert(Math.abs(mix[k]-embedded[i][k])<1e-10,k)});
  assert.equal(pair[0].speed,start[0].speed);
  assert.equal(pair[0].pan,(-2+4*phase)/25*.78);
  assert.equal(pair[1].pan,(2-4*phase)/25*.78);
  assert(pair[0].level>start[0].level&&pair[1].level<start[1].level)
 }
});

test('rolling audio crosses centre within one frame while volume fades smoothly',()=>{
 const calls={};
 const param=name=>({setTargetAtTime(value,time,tau){calls[name]={value,time,tau}}});
 const node=()=>({frequency:param('cutoff'),Q:{},playbackRate:param('rate'),gain:param('level'),
  pan:param('pan'),connect(next){return next},start(){}});
 const ctx={currentTime:1,createBufferSource:node,createBiquadFilter:node,createGain:node,createStereoPanner:node};
 const mix={pan:-.65,level:.015,cutoff:1300,rate:1,offset:0};
 const voice=clothVoice(ctx,node(),{},mix);
 voice.update({...mix,pan:.65},1.02);
 const {value,time,tau}=calls.pan;
 assert.equal(value,.65);assert.equal(time,1.02);
 assert(tau>0&&value+(mix.pan-value)*Math.exp(-1/60/tau)>.6);
 assert(calls.level.tau>tau&&calls.rate.tau>tau)
});

test('muting cuts the rolling path immediately, normal stops release gently',()=>{
 for(const immediate of [true,false]){
  const stops=[],removed=[];
  const node=()=>({frequency:{},Q:{},playbackRate:{},gain:{cancelScheduledValues(){},setTargetAtTime(){}},
   connect(next){return next},disconnect(){removed.push(this)},start(){},stop(t){stops.push(t)}});
  const gain=node();
  const ctx={currentTime:3,createBufferSource:node,createBiquadFilter:node,createGain:()=>gain};
  const voice=clothVoice(ctx,node(),{},{cutoff:1300,rate:1,offset:0});
  voice.stop(immediate);
  assert.deepEqual(stops,[immediate?3:3.09]);
  assert.equal(removed.includes(gain),immediate)
 }
});

import {matchVoice} from '../games/billiards/impact.mjs';
test('match point uses a cached double pulse with a silent seam',()=>{
 for(const sampleRate of [22050,44100,48000,96000]){
  const bank=impactBank({sampleRate,createBuffer(n,len,rate){
   assert.equal(n,1);assert.equal(rate,sampleRate);
   const pcm=new Float32Array(len);return {getChannelData:()=>pcm}
  }});
  const a=bank('heartbeat').getChannelData(0);
  assert.equal(a,bank('heartbeat').getChannelData(0));
  const part=(from,to)=>a.subarray(Math.round(from*sampleRate),Math.round(to*sampleRate));
  assert(a.every(v=>Math.abs(v)<.8));assert(a[0]===0);
  assert(part(0,.12).some(v=>Math.abs(v)>.22));
  assert(!part(.16,.18).some(Boolean));assert(part(.19,.25).some(v=>Math.abs(v)>.14));
  assert(!part(.31,.82).some(Boolean))
 }
});
test('pull accelerates one pulse, then releases before contact and disconnects on mute',()=>{
 const sources=[],rates=[];
 const ctx={state:'running',currentTime:0,createBufferSource(){
  const src={playbackRate:{setTargetAtTime:r=>rates.push(r)},connect:g=>src.g=g,start(){sources.push(src)},
   stop(t){src.end=t},disconnect(){src.done=true}};return src
 },createGain(){return {gain:{setTargetAtTime(){},cancelScheduledValues(){}},connect(){},disconnect(){this.off=true}}}};
 const pulse=matchVoice(),update=p=>pulse.update(ctx,{},key=>{assert.equal(key,'heartbeat');return {}},p);
 update(0);update(.045);assert.equal(sources.length,0);
 update(.1);ctx.currentTime=.4;update(.5);update(1);
 assert.equal(sources.length,1);assert(rates[0]<rates[1]&&rates[1]<rates[2]);
 const [first]=sources;assert(first.loop&&first.end>1&&first.end<2);
 pulse.stop();assert(first.end<.43);
 update(.8);pulse.stop(true);assert(first.g.off&&sources[1].g.off);
 update(.2);first.onended();sources[1].onended();update(.4);assert.equal(sources.length,3);
 ctx.state='suspended';update(1);assert(sources[2].end<.43)
});

test('multiple rolling targets use audible energy after projection, zoom and rotation',()=>{
 const a=[0,0,0,-21,0,0,9,0,0],b=[0,0,0,-22,0,0,10,0,0];
 const world=f=>f.map((v,i)=>i%3===2?1:(v+(i%3?50:25))*10);
 for(const zoom of [1,3,6])for(const sign of [-1,1]){
  const table={audioPan:x=>sign*Math.max(-.9,Math.min(.9,x*zoom/25)),audioDepth:()=>0};
  const expected=(table.audioPan(-21.5)+table.audioPan(9.5))*.39;
  for(const embedded of [true,false]){
   const [cue,m]=rollMix(embedded?world(a):a,embedded?world(b):b,embedded,0,table,1,.5);
   assert.equal(cue,null);assert(Math.abs(m.pan-expected)<1e-10);
   assert(Math.abs(m.level-.021*.82*Math.hypot(60,60)/125)<1e-10)
  }
 }
 const table={audioPan:x=>Math.sign(x)*.9,audioDepth:x=>Math.sign(x)*50};
 const near=60**2,far=(60*.64)**2;
 const [,m]=rollMix(a,b,false,0,table,1,.5);
 assert(Math.abs(m.pan-.78*.9*(far-near)/(near+far))<1e-10);
 assert(Math.abs(m.level-.021*Math.sqrt(near+far)/125)<1e-10);
 assert(Math.abs(m.cutoff-(640+3400*60/105)*(near+.73*far)/(near+far))<1e-8);
 const [,fast]=rollMix(a,[0,0,0,-22,0,0,11,0,0],false,0,table,1,.5);
 assert(fast.pan>0&&fast.level<=.021)
});

test('only the displayed near pass brings the cue cloth forward within the shared power limit',()=>{
 const table={audioPan:x=>x/25,audioDepth:(x,z)=>z};
 const a=[-2,0,0,0,2.4,0],b=[-1,0,0,1,2.4,0];
 const mix=audioClose=>rollMix(a,b,false,0,{...table,audioClose},1,.5);
 const base=mix(),mid=mix(.5),near=mix(1);
 assert.deepEqual(mix(0),base);
 assert.deepEqual(near[1],base[1]);
 for(const k of ['speed','rate','pan','offset'])assert.equal(near[0][k],base[0][k]);
 for(const k of ['level','cutoff']){
  assert(base[0][k]<mid[0][k]&&mid[0][k]<near[0][k]);
  assert(Math.abs(2*mid[0][k]-base[0][k]-near[0][k])<1e-10)
 }
 const world=f=>f.map((v,i)=>i%3===2?1:(v+(i%3?50:25))*10);
 assert.deepEqual(rollMix(world(a),world(b),true,0,{...table,audioClose:1},1,.5),near);
 for(const depth of [-50,-25,0,25,50])for(let k=1;k<=150;k++){
  const pair=rollMix(a,[-2+k/30,0,0,k/40,2.4,0],false,0,{...table,audioDepth:()=>depth,audioClose:1},1);
  assert(Math.hypot(...pair.map(m=>m.level))<=.02100000001)
 }
 const air=Object.assign([...a],{height:.5});
 assert.equal(rollMix(air,b,false,0,{...table,audioClose:1},1)[0],null)
});

import {windBell} from '../games/billiards/impact.mjs';
import {windStrike} from '../games/billiards/panorama.mjs';
test('a bronze wind bell is a single cached, bounded transient on every mixer rate',()=>{
 for(const sampleRate of [22050,44100,48000,96000]){
  const bank=impactBank({sampleRate,createBuffer(n,len,rate){
   assert.equal(n,1);assert.equal(rate,sampleRate);
   const pcm=new Float32Array(len);return {getChannelData:()=>pcm}
  }});
  const a=bank('windBell').getChannelData(0);
  assert.equal(a,bank('windBell').getChannelData(0));
  assert(a.every(v=>Number.isFinite(v)&&Math.abs(v)<.76));
  assert.equal(a[0],0);assert(Math.abs(a.at(-1))<.00001);
  assert(a.slice(0,sampleRate*.01).some(v=>Math.abs(v)>.31));
  assert(a.slice(sampleRate).every(v=>Math.abs(v)<.01))
 }
});
test('only a visible gust crossing can strike once, with no catch-up on resume',()=>{
 for(const step of [.08,.092,.125]){
  const hits=[];
  for(let t=0;t<66;t+=step){
   const x=windStrike(t,t+step);if(x!=null)hits.push(x)
  }
  assert.deepEqual(hits,[.32,.68,.32,.68])
 }
 assert.equal(windStrike(2.5,2.6),.32);
 for(const [a,b] of [[2.6,2.7],[0,22],[2.7,2.4],[17.79,17.79]])assert.equal(windStrike(a,b),undefined)
});
test('wind bell never stacks, drops muted tails and handles a missing stereo node',()=>{
 const sources=[],nodes=[];
 const make=()=>{const o={connect(n){this.dest=n},disconnect(){this.done=true}};nodes.push(o);return o};
 const ctx={state:'running',createBufferSource(){
  const src=Object.assign(make(),{start(){sources.push(src)},stop(){src.off=true}});return src
 },createGain:()=>Object.assign(make(),{gain:{}}),createStereoPanner:()=>Object.assign(make(),{pan:{}})};
 const bell=windBell(),out={},ring=x=>bell.ring(ctx,out,k=>{assert.equal(k,'windBell');return {}},x);
 ring(-.4);ring(.2);assert.equal(sources.length,1);assert(sources[0].dest.dest.pan.value<0);
 const old=sources[0].onended;bell.stop();bell.stop();assert(sources[0].off&&nodes.every(n=>n.done));
 ring(.7);old();ring(0);assert.equal(sources.length,2);assert(sources[1].dest.dest.pan.value>0);
 sources[1].onended();assert(nodes.every(n=>n.done));
 ctx.state='suspended';ring(.3);ctx.state='running';ring(NaN);assert.equal(sources.length,2);
 delete ctx.createStereoPanner;ring(1);assert.equal(sources[2].dest.dest,out);
 bell.stop();assert(nodes.every(n=>n.done))
});

test('studio cue attacks stay distinct across power bands without changing timing or fallback',()=>{
 for(let i=0;i<15;i++){
  let previous=0;
  for(const p of [.025,.16,.31,.32,.48,.73,.74,.85,1]){
   const fallback=contactMix('cue',155*p,i);
   const studio=contactMix('cue',155*p,i,0,true);
   assert.equal(fallback.level,.62*(155*p/155)**.5);
   assert.deepEqual(studio,{...fallback,level:fallback.level*1.35});
   assert(studio.level>previous&&studio.level<.84);
   previous=studio.level
  }
 }
 for(const kind of ['hit','rail','land','jump','reject']){
  assert.deepEqual(contactMix(kind,100,0,2,true),contactMix(kind,100,0,2,false))
 }
});

for(const [power,range] of [[.99,6],[1,7]])test('release from band '+range+' in the same audio quantum preserves the final pull attack until the fade',()=>{
 const levels=[];
 const node=()=>({connect(next){return next},disconnect(){}});
 const param=()=>({setTargetAtTime(){},cancelScheduledValues(){}});
 const ctx={currentTime:2,state:'running',
  createBufferSource:()=>({...node(),playbackRate:param(),start(){},stop(){}}),
  createBiquadFilter:()=>({...node(),frequency:param(),Q:{}}),
  createGain(){
   const queue=[];levels.push(queue);
   return {...node(),disconnect(){queue.detached=true},gain:{
    setTargetAtTime(v,t){queue.push([v,t])},
    cancelScheduledValues(t){while(queue.length&&queue.at(-1)[1]>=t)queue.pop()}
   }}
  }
 };
 const voice=pullVoice();
 voice.update(ctx,{},()=>({}),power,false,range);
 ctx.currentTime=2.2;
 voice.update(ctx,{},()=>({}),.1,false,1);
 voice.finish();
 const [attack,fade]=levels.at(-1);
 assert(attack[0]>0&&attack[0]<.01);
 assert.equal(attack[1],ctx.currentTime);
 assert.deepEqual(fade,[0,ctx.currentTime+.077]);
 if(range===7)assert(levels[0].detached);
 else assert.equal(levels[0].at(-1)[1],ctx.currentTime)
});
