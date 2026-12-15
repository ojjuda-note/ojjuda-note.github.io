import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {createThrow} from '../games/yut/toss.mjs';
import {createTableSounds} from '../games/yut/sound.mjs';

test('Yut keeps the original short wood recordings locally with their source credit',()=>{
  for(const [name,hash,seconds] of [
    ['wood-ball-impact-clean.wav','cdd312c77a6e1386bf18a728565d28bd3e80c45c',.19],
    ['wood-ball-roll-clean.wav','15883319aa2c6a0bb1a3389b8ebdf4ebd53446f5',2.62]
  ]){
    const wav=readFileSync(new URL('../games/yut/audio/'+name,import.meta.url));
    const original=createHash('sha1').update('blob '+wav.length+'\0').update(wav).digest('hex');
    assert.equal(original,hash,'restored PCM must remain byte-identical to the credited original');
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.toString('ascii',8,12),'WAVE');
    const data=wav.indexOf('data'),duration=wav.readUInt32LE(data+4)/wav.readUInt32LE(28);
    assert.ok(Math.abs(duration-seconds)<.00001);
  }
  const credit=readFileSync(new URL('../games/yut/audio/CREDITS.md',import.meta.url),'utf8');
  assert.match(credit,/KaleidacousticsAudio/);assert.match(credit,/629002/);assert.match(credit,/CC0 1\.0/);
});

test('recorded sounds follow each stick contact, pawn action and mute preference',async t=>{
  const starts=[],requests=[],prefs=new Map();
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  class AudioContext {
    currentTime=3;
    state='suspended';
    async resume(){this.state='running';}
    async decodeAudioData(bytes){
      const wav=Buffer.from(bytes),data=wav.indexOf('data');
      if(wav.toString('ascii',0,3)==='ID3'){
        assert.ok(wav.includes(Buffer.from('Info')));
        return {duration:1.48,clapping:true};
      }
      assert.equal(wav.toString('ascii',0,4),'RIFF');
      assert.equal(wav.toString('ascii',8,12),'WAVE');
      assert.ok(data>0);
      const duration=wav.readUInt32LE(data+4)/wav.readUInt32LE(28);
      return {duration};
    }
    createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}};}
    createBufferSource(){
      return {playbackRate:{},connect(){},disconnect(){},
        start(time,offset,duration){starts.push({time,offset,duration,source:this});},
        stop(){this.stopped=true;}};
    }
  }
  globalThis.document={hidden:false};
  globalThis.window={AudioContext,localStorage:{getItem:key=>prefs.get(key),setItem:(key,value)=>prefs.set(key,value)},
    async fetch(path){
      requests.push(path);
      const wav=readFileSync(new URL('..'+path,import.meta.url));
      return {ok:true,arrayBuffer:async()=>wav.buffer.slice(wav.byteOffset,wav.byteOffset+wav.byteLength)};
    }};
  t.mock.method(performance,'now',()=>1000);
  const sound=createTableSounds(),plan=createThrow([0,1,1,0],32);
  sound.unlock();sound.unlock();sound.throwSticks(plan);
  await flush();
  assert.equal(requests.length,4);
  assert.ok(requests.includes('/games/yut/audio/wood-ball-impact-clean.wav'));
  assert.ok(requests.includes('/games/yut/audio/wood-ball-roll-clean.wav'));
  assert.equal(requests.some(path=>path.startsWith('/games/roulette/')),false);
  assert.ok(requests.includes('/games/yut/audio/bonus-applause.mp3'));
  assert.equal(starts.length,11);
  assert.ok(starts.every(cue=>cue.duration>0));
  assert.ok(starts.every(cue=>cue.duration<=.22),'stick contacts must not overlap as a full sample bank');
  assert.ok(starts.every(cue=>cue.offset+cue.duration<=cue.source.buffer.duration+.00001));
  for(const rod of plan.rods){
    for(const t of [rod.delay+rod.flight,rod.delay+rod.flight+rod.bounce]){
      assert.ok(starts.some(cue=>Math.abs(cue.time-3-t/1000)<.00001));
    }
  }
  for(const [kind,extra] of [[null,0],['capture',1],['carry',1],['home',1],['back',1],['finish',1]]){
    const n=starts.length;
    sound.land(kind,265);
    await flush();
    assert.equal(starts.length-n,1+extra);
    assert.equal(starts[n].time,3.265);
    assert.ok(starts.slice(n).every(cue=>cue.duration>0));
  }
  const beforeApplause=starts.length;sound.applaud();await flush();
  assert.deepEqual(starts.slice(beforeApplause).map(cue=>[cue.time,cue.offset,cue.source.buffer.clapping]),[[3,0,true]]);
  const n=starts.length;
  sound.quickThrow();sound.setEnabled(false);
  await flush();
  assert.equal(starts.length,n);
  assert.ok(starts.every(cue=>cue.source.stopped));
  assert.equal(createTableSounds().enabled,false);
  sound.setEnabled(true);document.hidden=true;sound.land('home');
  await flush();assert.equal(starts.length,n);
  document.hidden=false;sound.quickThrow();
  await flush();assert.equal(starts.length,n+3);
});

function openingAudio(t,{suspended=false}={}){
  const oscillators=[],contexts=[],preferences=new Map(),originals=new Map();
  let now=1000,finishResume;
  const parameter=()=>({events:[],
    setValueAtTime(value,time){this.events.push(['set',value,time]);},
    linearRampToValueAtTime(value,time){this.events.push(['linear',value,time]);},
    exponentialRampToValueAtTime(value,time){assert.ok(value>0,'an exponential envelope must remain above zero');this.events.push(['exponential',value,time]);}});
  class AudioContext {
    currentTime=7;
    state=suspended?'suspended':'running';
    destination={};
    constructor(){contexts.push(this);}
    resume(){
      if(!suspended){this.state='running';return Promise.resolve();}
      return new Promise(resolve=>{finishResume=()=>{this.state='running';resolve();};});
    }
    async decodeAudioData(){return {duration:6};}
    createGain(){return {gain:parameter(),connect(){},disconnect(){this.disconnected=true;}};}
    createOscillator(){
      const oscillator={frequency:parameter(),stopCalls:[],
        connect(gain){this.output=gain;},disconnect(){this.disconnected=true;},
        start(time){this.startTime=time;},stop(...args){this.stopCalls.push(args);}};
      oscillators.push(oscillator);return oscillator;
    }
  }
  const globals={document:{hidden:false},window:{AudioContext,
    localStorage:{getItem:key=>preferences.get(key),setItem:(key,value)=>preferences.set(key,value)},
    async fetch(){return {ok:true,arrayBuffer:async()=>new ArrayBuffer(0)};}}};
  for(const [key,value] of Object.entries(globals)){
    originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  t.mock.method(performance,'now',()=>now);
  const sound=createTableSounds();
  t.after(()=>{
    sound.stop();
    for(const [key,descriptor] of originals)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
  });
  return {sound,oscillators,contexts,document:globals.document,setNow:value=>{now=value;},finishResume:()=>finishResume(),
    flush:()=>new Promise(resolve=>setImmediate(resolve))};
}

test('opening drums accelerate seven times and leave silence before the flag',t=>{
  const {sound,oscillators,contexts}=openingAudio(t);sound.openingSuspense();
  const body=oscillators.filter(node=>node.type==='sine'),start=contexts[0].currentTime;
  assert.deepEqual(body.map(node=>Math.round((node.startTime-start)*1000)),[0,350,650,890,1080,1230,1350]);
  assert.ok(body.every(node=>node.frequency.events[0][1]<180),'the drum stays low rather than becoming an alert tone');
  assert.ok(body.every(node=>node.output.gain.events.find(([kind])=>kind==='linear')[1]<=.16));
  const lastEnd=Math.max(...oscillators.map(node=>node.stopCalls[0][0]));
  assert.ok(Math.abs(lastEnd-(start+1.430))<.000001,'the last drum leaves a 70 ms quiet gap');
  sound.stop();assert.ok(oscillators.every(node=>node.stopCalls.at(-1).length===0),'future notes are cancelled immediately');
});

test('opening audio resumes only the remaining beats and stays quiet after reveal time',t=>{
  const {sound,oscillators,contexts}=openingAudio(t);sound.openingSuspense({elapsed:700});
  const start=contexts[0].currentTime;
  assert.deepEqual(oscillators.filter(node=>node.type==='sine').map(node=>Math.round((node.startTime-start)*1000)),[190,380,530,650]);
  const count=oscillators.length;sound.openingSuspense({elapsed:1500});sound.openingSuspense({elapsed:1600});
  assert.equal(oscillators.length,count);
  sound.stop();sound.openingSuspense({revealMs:1000});
  const scaled=oscillators.slice(count).filter(node=>node.type==='sine');
  assert.equal(scaled.length,7);
  assert.ok(Math.abs(scaled.at(-1).stopCalls[0][0]-(start+1.430/1.5))<.000001);
});

test('opening sounds obey mute and hidden state, and the reveal is soft and brief',t=>{
  const {sound,oscillators,document}=openingAudio(t);
  sound.setEnabled(false);sound.openingSuspense();sound.openingReveal();assert.equal(oscillators.length,0);
  document.hidden=true;sound.setEnabled(true);sound.openingSuspense();sound.openingReveal();assert.equal(oscillators.length,0);
  document.hidden=false;sound.openingSuspense();assert.equal(oscillators.filter(node=>node.type==='sine').length,7);
  sound.setEnabled(false);assert.ok(oscillators.every(node=>node.stopCalls.at(-1).length===0));
  sound.setEnabled(true);const before=oscillators.length;sound.openingReveal();const reveal=oscillators.slice(before);
  assert.equal(reveal.length,2);
  assert.ok(reveal.every(node=>node.stopCalls[0][0]-reveal[0].startTime<.30));
  assert.ok(reveal.every(node=>node.output.gain.events.find(([kind])=>kind==='linear')[1]<=.07));
  // play.mjs routes visibilitychange/pagehide through stop(), including synths.
  document.hidden=true;sound.stop();assert.ok(reveal.every(node=>node.stopCalls.at(-1).length===0));
});

test('waiting for audio permission advances the drum timeline and never replays a late reveal',async t=>{
  const {sound,oscillators,contexts,setNow,finishResume,flush}=openingAudio(t,{suspended:true});
  sound.openingSuspense();sound.openingReveal();assert.equal(oscillators.length,0);
  setNow(1700);finishResume();await flush();
  const body=oscillators.filter(node=>node.type==='sine'),start=contexts[0].currentTime;
  assert.deepEqual(body.map(node=>Math.round((node.startTime-start)*1000)),[190,380,530,650]);
  assert.equal(oscillators.length,8,'a reveal delayed by permission must be skipped');
});

test('a brief first-click audio unlock keeps the first drum without shifting later beats',async t=>{
  const {sound,oscillators,contexts,setNow,finishResume,flush}=openingAudio(t,{suspended:true});
  sound.openingSuspense();setNow(1020);finishResume();await flush();
  const start=contexts[0].currentTime;
  assert.deepEqual(oscillators.filter(node=>node.type==='sine').map(node=>Math.round((node.startTime-start)*1000)),[0,330,630,870,1060,1210,1330]);
});

test('stop during a suspended audio context cancels both pending opening sounds',async t=>{
  const {sound,oscillators,finishResume,flush}=openingAudio(t,{suspended:true});
  sound.openingSuspense();sound.openingReveal();sound.stop();finishResume();await flush();
  assert.equal(oscillators.length,0);
  sound.openingReveal();assert.equal(oscillators.length,2,'the next explicit action can still make sound');
});
