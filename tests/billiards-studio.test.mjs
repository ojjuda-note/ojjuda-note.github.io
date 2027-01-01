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
 const start=club.indexOf('function sound(type,v,ball,event){');
 const mix=Function('remember','contactMix',`
  const hits={hit:0},audio={state:'running'},document={hidden:false},contacts={admits:()=>true};
  const library={choose:()=>null},pick=null,enabled=true,output=true;
  let burstAt=-1,burst=0;
  ${club.slice(start,club.indexOf('  const src=audio.createBufferSource()',start))}
   return mix
  }catch(e){throw e}
  }
  return (e,t)=>{audio.currentTime=t;return sound('hit',e.v,null,e)}
 `)(shotSounds(),contactMix);
 const events=shoot(rack(9),.03,.85).events.filter(e=>e.type==='hit'&&e.t>1&&e.t<1.115);
 assert(events.length>=3&&events.length<=8);
 const render=(offset,scale)=>events.map(e=>mix(e,offset+Math.ceil(e.t*60*scale)/60));
 const live=render(0,1);
 assert.deepEqual(render(5,2),live);
 assert.deepEqual(render(10,1.5),live);
 assert.deepEqual(mix(events.at(-2),20),live.at(-2));
 assert.equal(mix({v:155},21).delay,0);
 assert(mix({v:155},21.01).delay>0)
});
