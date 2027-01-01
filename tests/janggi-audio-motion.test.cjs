const test=require('node:test'),assert=require('node:assert/strict');
const table=()=>import('../games/janggi/impacts.mjs');

test('every material has a distinct recorded contact profile and preserves the size ordering',async()=>{
 const {contacts}=await table();
 const {finishId}=await import('../games/janggi/table-finishes.mjs');
 const keys=['oak','jade','cyber','classic','plastic'];
 const tones=new Set();
 for(const [i,key] of keys.entries()){
  const tone=stone=>contacts({material:key,stone},()=>.5)[0][2];
  assert.ok(tone('K')<tone('R')&&tone('R')<tone('P'));
  assert.equal(finishId(key),i);
  assert.equal(tone('K'),tone('k'));
  tones.add(tone('R'));
 }
 assert.equal(tones.size,5);
 assert.equal(finishId('__proto__'),0);
});

test('each call belongs to the right army, fits the cue and never spills into the next turn',async()=>{
 const {orders}=await table(),{timing}=await import('../games/janggi/cinema-time.mjs');
 for(const stone of ['r','R'])for(const cues of [['mate'],['escape','check'],['check'],['escape']]){
  for(const pace of ['quick','normal','slow'])for(let take=0;take<3;take++){
   const f={...timing('R',465,true,cues,pace),calls:cues.map(()=>take),cues};
   const events=orders(f,stone);
   let previous=0;
   for(const e of events){
    const end=e.delay+e.length/e.rate;
    assert.ok(e.delay>previous&&end<=f.total/1000);
    assert.ok(e.start>=0&&e.start+e.length<=16);
    const blue=(stone==='R')!==(e.cue==='mate');
    assert.equal(e.voice,blue?'c':'h');
    previous=end;
   }
  }
 }
});

test('pending voice decode does not resurrect an old move or a muted sound',async t=>{
 const {createTableSound}=await table();
 const {timing}=await import('../games/janggi/cinema-time.mjs');
 const events=[];
 let onFetch,requests=0;
 t.mock.method(globalThis,'fetch',url=>{
  requests++;
  assert.ok(String(url).includes('/games/janggi/calls.mp3'));
  return new Promise(resolve=>{onFetch=()=>resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)})});
 });
 const param={setValueAtTime(){},exponentialRampToValueAtTime(){}};
 const node={connect(){},disconnect(){},frequency:{},gain:param,playbackRate:{}};
 const context={currentTime:100,state:'running',
  createBufferSource(){return {...node,start(...args){events.push(args)},stop(){}}},
  createBiquadFilter(){return {...node}},
  createGain(){return {...node}},
  createBuffer(){return {copyToChannel(){}}},
  decodeAudioData:async()=>({duration:16})};
 const sound=createTableSound();
 const film={type:'R',shot:false,cues:['check'],calls:[0],...timing('R',369,false,['check'],'normal')};
 const play=()=>sound.play(context,{}, {duration:.24},{event:'place',stone:'R',material:'classic',film});
 const loading=sound.prepare(context);
 assert.equal(sound.prepare(context),loading);
 play();
 sound.stop();assert.equal(sound.size,0);
 const earlier=events.length;
 onFetch();await loading;
 assert.ok(sound.ready);assert.equal(requests,1);
 assert.equal(events.length,earlier);assert.equal(sound.size,0);
 play();assert.equal(events.filter(x=>x.length===3).length,1);
 for(let i=0;i<13;i++)sound.play(context,{}, {duration:.3},{event:'place',stone:'P'});
 assert.ok(sound.size<=10);sound.stop();assert.equal(sound.size,0);
 assert.equal(sound.play(context,{},{duration:.2},{event:'place'}),true);
 sound.stop();assert.equal(sound.play(context,{},null,{event:'place'}),false);
});

test('weight bearing feet stay planted, a fallen guard gets up, and the thrown piece rebounds',async()=>{
 const {stride,chargePath,straggler}=await import('../games/janggi/motion-rig.mjs');
 const {throwPath}=await import('../games/janggi/capture-motion.mjs');
 const {landing}=await import('../games/janggi/cinema-time.mjs');
 for(const period of [13.8,18.74,35.2,31.6,23.7]){
  const planted=stride(0,period,1).x;
  for(let i=0;i<38;i++){
   const d=period*i/100;
   assert.ok(Math.abs(stride(d,period,1).x+d-planted)<1e-8);
   assert.equal(stride(d,period,1).lift,0);
  }
 }
 assert.ok(chargePath(.435).brake>.8&&chargePath(.52).running===0);
 assert.equal(straggler(.45).down,1);assert.equal(straggler(.63).down,0);
 assert.ok(straggler(.699).x<straggler(.526).x);
 for(const ram of [false,true]){
  const end=landing(ram);
  assert.equal(throwPath(end,ram,1).z,0);
  assert.ok(throwPath(end*.5,ram,1).z>20);
  assert.ok(throwPath(end+.095,ram,1).z>3.9);
  let x=0;
  for(let i=0;i<=100;i++){
   const p=throwPath(i/100,ram,1);
   assert.ok(p.x>=x&&p.z>=0);x=p.x;
  }
 }
});

test('18 royal endings keep their original speech rate, voice, and syllables at all three speeds',async()=>{
 const {timing,cueWindow,frameAt,beatTime,replyMs}=await import('../games/janggi/cinema-time.mjs');
 const {lines,reply,jaw}=await import('../games/janggi/royal-dialogue.mjs');
 const {sample}=await import('../games/janggi/capture-preview.mjs');
 const {janggiRules}=await import('../games/janggi/worker-rules.mjs');
 const {orders}=await table();
 const captions=new Set();
 for(const material of ['oak','flat','classic','jade','plastic','cyber']){
  for(let take=0;take<3;take++){
   captions.add(lines[material][take]);
   for(const side of ['c','h']){
    const voice=side==='c'?'h':'c',offset=(take+(side==='c'?3:0))*3.2;
    let before;
    for(const pace of ['slow','normal','quick']){
     const {motion}=sample(janggiRules,side,9,take,0,'',pace,material);
     const {film}=motion;
     const [call]=orders(film,motion.stone);
     assert.equal(call.voice,voice);
     const clip=reply(film,call.voice,material);
     assert.equal(clip.start,offset);assert.equal(clip.length,3);
     assert.ok(clip.delay>call.delay+call.length);
     assert.ok(1000*(clip.delay+clip.length)<film.total);
     const levels=[];
     for(let ms=20;ms<replyMs;ms+=40){
      const at=1000*clip.delay+ms;
      const {pose}=frameAt(film,at);
      levels.push(jaw(material,voice,take,pose).toFixed(2));
     }
     assert.ok(new Set(levels).size>=6&&Math.max(...levels)>.61);
     if(before)assert.deepEqual(levels,before);
     before=levels;
    }
   }
  }
 }
 assert.equal(captions.size,18);
 for(const pace of ['slow','normal','quick']){
  const film={cues:['mate'],...timing('P',499,false,['mate'],pace)};
  const {start,span}=cueWindow(film,0);
  let last=-1;
  for(let i=0;i<1000;i++){
   const ms=span*i/1000;
   const {pose}=frameAt(film,start+ms);
   assert.ok(pose>last);last=pose;
   assert.ok(Math.abs(beatTime('mate',pose,span)-ms)<.08);
  }
 }
});

test('a skipped mate cannot replay its reply, even if the next theme decodes first',async t=>{
 const {createTableSound}=await table();
 const {timing}=await import('../games/janggi/cinema-time.mjs');
 const bank={},events=[];
 t.mock.method(globalThis,'fetch',url=>{
  const match=/\/replies-([a-z]+)\.mp3\?v=/.exec(String(url));
  if(!match)return Promise.resolve({ok:false});
  return new Promise(resolve=>bank[match[1]]=()=>resolve({ok:true,arrayBuffer:async()=>match[1]}));
 });
 const param={setValueAtTime(){},exponentialRampToValueAtTime(){}};
 const node={connect(){},disconnect(){},frequency:{},gain:param,playbackRate:{}};
 const context={currentTime:100,state:'running',
  createBufferSource(){return {...node,start(...args){if(this.buffer?.era)events.push([this.buffer.era,...args])},stop(){}}},
  createBiquadFilter(){return {...node}},createGain(){return {...node}},
  createBuffer(){return {duration:15,copyToChannel(){}}},
  decodeAudioData:async era=>({duration:19.2,era})};
 const sound=createTableSound();
 const film={type:'R',shot:false,cues:['mate'],calls:[1],...timing('R',369,false,['mate'],'normal')};
 const play=material=>sound.play(context,{}, {duration:.24},{event:'place',stone:'R',material,film});
 assert.equal(await sound.prepareReply(context,'toString'),null);
 assert.equal(await sound.prepareReply(context,'../other'),null);
 play('oak');const earlier=sound.prepareReply(context,'oak');
 sound.stop();assert.equal(sound.size,0);
 play('flat');const later=sound.prepareReply(context,'flat');
 bank.flat();await later;bank.oak();await earlier;
 assert.equal(sound.prepareReply(context,'flat'),later);
 assert.equal(events.length,1);assert.equal(events[0][0],'flat');
 assert.deepEqual(events[0].slice(-2),[12.8,3]);
 sound.stop();
 play('cyber');const late=sound.prepareReply(context,'cyber');
 context.currentTime+=11;bank.cyber();await late;
 assert.equal(events.length,1);sound.stop();assert.equal(sound.size,0);
});

test('a native player checks the speaker before raising the volume and cannot outlive a skip',async t=>{
 const {timing}=await import('../games/janggi/cinema-time.mjs');
 const {createTableSound,orders}=await table();
 const {reply}=await import('../games/janggi/royal-dialogue.mjs');
 const elements=[];
 let now=0;
 t.mock.method(performance,'now',()=>now);
 t.mock.timers.enable({apis:['setTimeout','setInterval']});
 const advance=to=>{const dt=to-now;now=to;t.mock.timers.tick(dt)};
 for(const key of ['Audio','document']){
  const prop=Object.getOwnPropertyDescriptor(globalThis,key);
  t.after(()=>{if(prop)Object.defineProperty(globalThis,key,prop);else delete globalThis[key]});
 }
 globalThis.document={hidden:false};
 globalThis.Audio=class{
  currentTime=0;volume=1;duration=19.2;
  constructor(){elements.push(this)}
  canPlayType(){return 'probably'}
  play(){assert.equal(this.volume,0);this.played=true;this.onplaying();return Promise.resolve()}
  pause(){this.paused=true}
 };
 const sound=createTableSound();
 const film={type:'R',shot:false,cues:['mate'],calls:[2],...timing('R',369,false,['mate'],'normal')};
 const play=()=>sound.playMedia({event:'place',stone:'R',material:'plastic',film});
 const [command]=orders(film,'R'),answer=reply(film,command.voice,'plastic');
 play();
 const [call,line,stone]=elements;
 assert.match(call.src,/\/calls\.mp3\?/);assert.match(line.src,/\/replies-plastic\.mp3\?/);
 assert.match(stone.src,/\/stone\.mp3\?/);assert.ok(stone.volume>0&&stone.volume<=1);
 for(const el of [call,line]){el.onloadedmetadata();el.onseeked()}
 assert.equal(call.currentTime,8);assert.equal(line.currentTime,16);
 assert.ok(!call.played&&!line.played);
 advance(Math.ceil(command.delay*1000)+5);
 assert.ok(call.played&&call.volume>0&&!call.paused);
 line.currentTime=0; // A decoder ignored the seek and selected the opposite side.
 advance(Math.ceil(answer.delay*1000)+5);
 assert.ok(line.played&&line.paused);assert.equal(line.volume,0);
 assert.ok(call.paused&&stone.paused);assert.equal(sound.size,0);
 play();
 const late=elements.at(-2);late.onloadedmetadata();late.onseeked();
 sound.stop();advance(now+20000);
 assert.ok(late.paused&&!late.played);assert.equal(sound.size,0);
 assert.ok(elements.every(el=>!el.onloadedmetadata&&!el.onseeked&&!el.onplaying));
 for(let i=0;i<20;i++)sound.playMedia({event:'select',material:'cyber'});
 assert.equal(sound.size,10);
 sound.stop();assert.equal(sound.size,0);
 document.hidden=true;
 play();assert.equal(sound.size,0);
});

test('MP3 fallback reuses the unchanged recorded stone and never changes the music setting',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const world=fs.readFileSync(path.join(__dirname,'../world.html'),'utf8');
 const sample=/"janggi":"([A-Za-z0-9+/]{3000,}={0,2})"/.exec(world)[1];
 assert.deepEqual(fs.readFileSync(path.join(__dirname,'../games/janggi/stone.mp3')),Buffer.from(sample,'base64'));
 const body=world.slice(world.indexOf('function jgSound('),world.indexOf('function jgResultSound('));
 assert.match(body,/!kr\(\)[\s\S]*if\(!context\)[\s\S]*playMedia/);
 assert.doesNotMatch(body,/settings\.music|setVolume/);
});
