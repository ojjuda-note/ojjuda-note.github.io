import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {createTableSounds} from '../games/yut/sound.mjs';
import {createThrow} from '../games/yut/toss.mjs';

const names=['step','capture','carry','return','finish','throw'];
const prefix='/games/yut/audio/presentation-v2-';
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function pcm(bytes){
  const wav=Buffer.from(bytes);
  assert.equal(wav.toString('ascii',0,4),'RIFF');assert.equal(wav.toString('ascii',8,12),'WAVE');
  let format,data;
  for(let at=12;at+8<=wav.length;){
    const size=wav.readUInt32LE(at+4),kind=wav.toString('ascii',at,at+4);
    if(kind==='fmt ')format=at+8;if(kind==='data')data={start:at+8,size};
    at+=8+size+(size%2);
  }
  assert.ok(format&&data,'PCM format and data are present');
  assert.equal(wav.readUInt16LE(format),1);assert.equal(wav.readUInt16LE(format+2),1);
  assert.equal(wav.readUInt16LE(format+14),16);
  const sampleRate=wav.readUInt32LE(format+4),samples=new Float64Array(data.size/2);
  for(let i=0;i<samples.length;i++)samples[i]=wav.readInt16LE(data.start+2*i)/32768;
  return {samples,sampleRate,duration:samples.length/sampleRate};
}

test('the six authored PCM cues are local, short, distinct, unclipped and under 400 KB together',()=>{
  let bytes=0;const hashes=new Set(),credits=readFileSync(new URL('../games/yut/audio/CREDITS.md',import.meta.url),'utf8');
  for(const name of names){
    const filename=`presentation-v2-${name}.wav`,wav=readFileSync(new URL('../games/yut/audio/'+filename,import.meta.url));
    const audio=pcm(wav);bytes+=wav.length;hashes.add(createHash('sha256').update(wav).digest('hex'));
    assert.equal(audio.sampleRate,32000);assert.ok(audio.duration>=.12&&audio.duration<1.5);
    let peak=0,squares=0,sum=0;
    for(const sample of audio.samples){peak=Math.max(peak,Math.abs(sample));squares+=sample*sample;sum+=sample;}
    const rms=Math.sqrt(squares/audio.samples.length);
    assert.ok(peak>=.25&&peak<=.60,`${filename} retains transient headroom`);
    assert.ok(rms>=.02&&rms<=.12,`${filename} has audible body without excessive average level`);
    assert.ok(Math.abs(sum/audio.samples.length)<.001,`${filename} has no meaningful DC offset`);
    assert.equal(audio.samples[0],0);assert.equal(audio.samples.at(-1),0);
    assert.ok(credits.includes(filename),`${filename} is credited`);
  }
  assert.equal(hashes.size,6);assert.ok(bytes<=400_000);assert.ok(bytes>100_000);
});

function fixture(t,{pending=false,suspended=false,failOnce=null}={}){
  const requests=[],starts=[],sources=[],waiting=[],prefs=new Map(),descriptors=new Map();
  let now=1000,releaseResume,failed=false;
  const document={hidden:false};
  class AudioContext {
    currentTime=4;
    state=suspended?'suspended':'running';
    destination={};
    async resume(){if(suspended)await new Promise(resolve=>{releaseResume=resolve;});this.state='running';}
    async decodeAudioData(bytes){
      const raw=Buffer.from(bytes);
      return raw.toString('ascii',0,3)==='ID3'?{duration:1.48,url:bytes.url}:{...pcm(bytes),url:bytes.url};
    }
    createGain(){
      const gain={levels:[],connect(){},disconnect(){this.disconnected=true;}};
      gain.gain={setValueAtTime:value=>gain.levels.push(value),linearRampToValueAtTime:value=>gain.levels.push(value)};
      return gain;
    }
    createBufferSource(){
      const source={playbackRate:{},connect(gain){this.gain=gain;},disconnect(){this.disconnected=true;},
        start(time,offset,duration){starts.push({time,offset,duration,source:this});},stop(){this.stopped=true;}};
      sources.push(source);return source;
    }
  }
  const window={AudioContext,localStorage:{getItem:key=>prefs.get(key),setItem:(key,value)=>prefs.set(key,value)},
    async fetch(url){
      assert.ok(url.startsWith('/games/yut/audio/'),'Yut does not load another game’s sound bank');
      requests.push(url);
      if(pending)await new Promise(resolve=>waiting.push(resolve));
      if(!failed&&failOnce&&url.endsWith(failOnce)){failed=true;return {ok:false};}
      const bytes=readFileSync(new URL('..'+url,import.meta.url));
      return {ok:true,async arrayBuffer(){const result=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);result.url=url;return result;}};
    }};
  for(const [key,value] of Object.entries({window,document})){
    descriptors.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  t.mock.method(performance,'now',()=>now);
  const sound=createTableSounds();
  t.after(()=>{sound.stop();for(const [key,value] of descriptors)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});
  return {sound,requests,starts,sources,prefs,document,setNow:value=>{now=value;},
    release(){pending=false;for(const done of waiting.splice(0))done();},resume(){suspended=false;releaseResume?.();}};
}

test('pawn actions choose distinct local recordings while keeping their scheduled landing time',async t=>{
  const f=fixture(t);f.sound.unlock();await flush();
  for(const [kind,file] of [[null,'step'],['capture','capture'],['carry','carry'],['home','return'],['back','return'],['finish','finish']]){
    const before=f.starts.length;f.sound.land(kind,265,2);await flush();
    assert.equal(f.starts.length-before,1,'one physical landing represents the entire stack');
    const event=f.starts.at(-1);
    assert.equal(event.source.buffer.url,`${prefix}${file}.wav`);assert.equal(event.time,4.265);
    assert.equal(event.offset,0);assert.ok(event.duration>0&&event.duration<1.5);
    assert.ok(Math.max(...event.source.gain.levels)<=.8);
  }
  for(const name of names)assert.ok(f.requests.includes(`${prefix}${name}.wav`));
});

test('mute persists, immediately cancels scheduled voices, and only a new unmuted action makes sound',async t=>{
  const f=fixture(t);f.sound.unlock();await flush();f.sound.land('finish',500);await flush();
  assert.equal(f.starts.length,1);f.sound.setEnabled(false);
  assert.ok(f.sources.every(source=>source.stopped));assert.equal(f.prefs.get('ojjuda.yut.sound'),'off');
  assert.equal(createTableSounds().enabled,false);
  f.sound.land('capture');f.sound.quickThrow();await flush();assert.equal(f.starts.length,1);
  f.sound.setEnabled(true);f.sound.land('capture');await flush();
  assert.equal(f.starts.length,2);assert.equal(f.starts.at(-1).source.buffer.url,`${prefix}capture.wav`);
});

test('a cancelled generation cannot play a newly downloaded finish, but the next action can',async t=>{
  const f=fixture(t,{pending:true});f.sound.unlock();f.sound.land('finish',500);f.sound.stop();
  f.release();await flush();assert.equal(f.starts.length,0);
  f.sound.land('finish');await flush();assert.equal(f.starts.length,1);
});

test('late files and a hidden page never replay old actions on returning to the game',async t=>{
  const f=fixture(t,{pending:true});f.sound.unlock();f.sound.land('carry');f.setNow(1150);f.release();await flush();
  assert.equal(f.starts.length,0,'a download over 100 ms late is dropped');
  f.sound.land('capture');f.document.hidden=true;await flush();assert.equal(f.starts.length,0);
  f.document.hidden=false;await flush();assert.equal(f.starts.length,0,'visibility alone does not replay it');
  f.sound.land('capture');await flush();assert.equal(f.starts.length,1);
});

test('an in-time download preserves a future contact and a hidden page stays quiet',async t=>{
  const f=fixture(t,{pending:true});f.sound.unlock();f.sound.land('step',400);f.setNow(1150);f.release();await flush();
  assert.equal(f.starts.length,1);assert.equal(f.starts[0].time,4.25);
  f.sound.stop();f.document.hidden=true;f.sound.land('finish');await flush();assert.equal(f.starts.length,1);
});

test('permission and a failed file load are retryable without replaying an earlier action',async t=>{
  const f=fixture(t,{suspended:true,failOnce:'presentation-v2-carry.wav'});
  f.sound.unlock();f.sound.land('finish');await flush();assert.equal(f.starts.length,0);
  f.resume();await flush();assert.equal(f.starts.length,0);
  f.sound.land('carry');await flush();assert.equal(f.starts.length,1);
  assert.equal(f.starts[0].source.buffer.url,`${prefix}carry.wav`);
  assert.equal(f.requests.filter(url=>url.endsWith('presentation-v2-carry.wav')).length,2);
});

function mixedPeak(events){
  const rate=32000,start=Math.min(...events.map(event=>event.time));
  const end=Math.max(...events.map(event=>event.time+event.duration/event.source.playbackRate.value));
  const mixed=new Float64Array(Math.ceil((end-start)*rate)+2);
  for(const event of events){
    const {buffer,playbackRate,gain}=event.source,level=Math.max(...gain.levels);
    const first=Math.round((event.time-start)*rate),length=Math.floor(event.duration/playbackRate.value*rate);
    for(let i=0;i<length;i++){
      const at=(event.offset+i/rate*playbackRate.value)*buffer.sampleRate,index=Math.floor(at),fraction=at-index;
      if(index+1>=buffer.samples.length)break;
      // Ignoring the extra runtime fade overestimates, rather than hides, peaks.
      mixed[first+i]+=level*(buffer.samples[index]*(1-fraction)+buffer.samples[index+1]*fraction);
    }
  }
  let peak=0;for(const sample of mixed)peak=Math.max(peak,Math.abs(sample));return peak;
}

test('the real stick schedule keeps original contacts and leaves headroom when its voices overlap',async t=>{
  const f=fixture(t);f.sound.unlock();await flush();let peak=0;
  for(let mask=0;mask<16;mask++)for(const seed of [1,32,147]){
    const plan=createThrow(Array.from({length:4},(_,index)=>(mask>>index)&1),seed);
    const before=f.starts.length;f.sound.throwSticks(plan);await flush();const events=f.starts.slice(before);
    assert.equal(events[0].source.buffer.url,`${prefix}throw.wav`);
    for(const rod of plan.rods)for(const contact of [rod.delay+rod.flight,rod.delay+rod.flight+rod.bounce]){
      assert.ok(events.some(event=>event.source.buffer.url.endsWith('wood-ball-impact-clean.wav')&&Math.abs(event.time-4-contact/1000)<.00001));
    }
    peak=Math.max(peak,mixedPeak(events));f.sound.stop();
  }
  assert.ok(peak<.9,`48 representative throws leave headroom; observed peak ${peak}`);
  t.diagnostic(`Offline linear mix estimate across 48 deterministic throws: peak ${peak.toFixed(4)} (${(20*Math.log10(peak)).toFixed(2)} dBFS); not a device playback measurement.`);
});
