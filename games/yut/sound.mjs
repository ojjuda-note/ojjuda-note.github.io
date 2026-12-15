// Yut owns its wood recordings; retiring another game must not mute the sticks.
// Recording provenance and CC0 credits are in ./audio/CREDITS.md.
const recordings={
  wood:'/games/yut/audio/wood-ball-impact-clean.wav',
  roll:'/games/yut/audio/wood-ball-roll-clean.wav',
  table:'/games/drinking/audio/table-foley-v1.wav',
  // Hand claps from the Versilian Community Sample Library (CC0), https://github.com/sgossner/VCSL
  applause:'/games/yut/audio/bonus-applause.mp3'
};
const preference='ojjuda.yut.sound';
export function createTableSounds(){
  const buffers=new Map(),active=new Set();
  let context,enabled=true,generation=0,resuming;
  try{enabled=window.localStorage.getItem(preference)!=='off';}catch{}
  function load(key){
    if(!buffers.has(key)){
      const pending=window.fetch(recordings[key]).then(response=>{
        if(!response.ok)throw Error('sound unavailable');
        return response.arrayBuffer();
      }).then(bytes=>context.decodeAudioData(bytes)).catch(()=>{buffers.delete(key);return null;});
      buffers.set(key,pending);
    }
    return buffers.get(key);
  }
  function unlock(){
    if(!enabled||document.hidden)return;
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return;
    try{
      context??=new Audio();
      if(context.state!=='running')void resumeAudio();
      for(const key of Object.keys(recordings))void load(key);
    }catch{}
  }
  function resumeAudio(){
    if(!resuming)resuming=Promise.resolve(context.resume()).catch(()=>{}).finally(()=>{resuming=null;});
    return resuming;
  }
  function stop(){
    generation++;
    for(const source of active)source.stop();
    active.clear();
  }
  function setEnabled(value){
    enabled=value;
    try{window.localStorage.setItem(preference,enabled?'on':'off');}catch{}
    if(enabled)unlock();else stop();
  }
  function play(key,delay,level,rate,offset=0,length){
    if(!enabled||document.hidden||!context)return;
    const token=generation,target=performance.now()+delay;
    void load(key).then(buffer=>{
      if(!buffer||generation!==token||!enabled||document.hidden||context.state!=='running')return;
      const remaining=target-performance.now();
      if(remaining < -100)return; // A late download must not replay an old turn.
      const start=context.currentTime+Math.max(0,remaining)/1000;
      const source=context.createBufferSource(),gain=context.createGain();
      const span=Math.min(length??buffer.duration-offset,buffer.duration-offset);
      source.buffer=buffer;source.playbackRate.value=rate;
      gain.gain.setValueAtTime(0,start);
      gain.gain.linearRampToValueAtTime(level,start+.002);
      const end=start+span/rate;
      gain.gain.setValueAtTime(level,Math.max(start+.002,end-.016));
      gain.gain.linearRampToValueAtTime(0,end);
      source.connect(gain);gain.connect(context.destination);active.add(source);
      source.onended=()=>{active.delete(source);source.disconnect();gain.disconnect();};
      source.start(start,offset,span);
    }).catch(()=>{});
  }
  function synthesize(schedule){
    if(!enabled||document.hidden)return;
    const token=generation,requested=performance.now();
    unlock();
    if(!context||typeof context.createOscillator!=='function')return;
    const ready=waited=>{
      if(generation!==token||!enabled||document.hidden||context.state!=='running')return;
      try{schedule(waited);}catch{}
    };
    if(context.state==='running')ready(0);
    else void resumeAudio().then(()=>ready(Math.max(0,performance.now()-requested)));
  }
  function tone(start,duration,level,frequency,settled,type='sine'){
    const source=context.createOscillator(),gain=context.createGain(),end=start+duration;
    source.type=type;
    source.frequency.setValueAtTime(frequency,start);
    source.frequency.exponentialRampToValueAtTime(settled,start+Math.min(.035,duration*.28));
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(level,start+Math.min(.004,duration*.10));
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration*.86);
    gain.gain.linearRampToValueAtTime(0,end);
    source.connect(gain);gain.connect(context.destination);
    source.onended=()=>{active.delete(source);source.disconnect();gain.disconnect();};
    source.start(start);active.add(source);source.stop(end);
  }
  function openingSuspense({elapsed=0,revealMs=1500}={}){
    const end=Number.isFinite(revealMs)?Math.max(0,revealMs):1500;
    const from=Number.isFinite(elapsed)?Math.max(0,elapsed):0;
    if(!end||from>=end)return;
    synthesize(waited=>{
      const passed=from+waited,scale=end/1500,beats=[0,350,650,890,1080,1230,1350];
      if(passed>=end)return;
      for(const [i,beat] of beats.entries()){
        const at=beat*scale;
        // A newly unlocked browser may need a few milliseconds for the first
        // hit. Older beats are skipped instead of bunching up after a resume.
        if(at<passed&&!(i===0&&passed<=40))continue;
        const start=context.currentTime+Math.max(0,at-passed)/1000;
        const duration=(i===beats.length-1?80:Math.min(135,(beats[i+1]-beat)*.45))*scale/1000;
        const level=.105+i*.009;
        // A round bass body plus a quiet, short skin strike makes a soft drum.
        tone(start,duration,level,152+i*3,86+i*1.5);
        tone(start,duration*.46,level*.16,286+i*4,184+i*2,'triangle');
      }
    });
  }
  function openingReveal(){
    synthesize(waited=>{
      if(waited>120)return;
      const start=context.currentTime;
      tone(start,.23,.070,403,392);
      tone(start+.055,.20,.052,538,523.25);
    });
  }
  function throwSticks(plan){
    play('wood',0,.32,1.38);play('wood',42,.28,1.19);
    for(const rod of plan.rods){
      const impact=rod.delay+rod.flight,rate=.87+rod.index*.11;
      play('wood',impact,.60,rate);
      play('wood',impact+rod.bounce,.26,rate*1.08);
      if(rod.index===plan.upper)play('roll',impact+rod.bounce+9,.27,1.12,.45,.22);
    }
  }
  function quickThrow(){
    play('wood',0,.53,.96);play('wood',37,.38,1.15);play('wood',94,.21,1.03);
  }
  function spinFirstSeat(elapsed){
    if(elapsed<160)play('roll',0,.27,.87,.38,.55);
  }
  function applaud(){
    play('applause',0,.60,1);
  }
  function land(kind,delay=0,step=0){
    // A single landing for the whole stack, with an extra physical contact on special moves.
    play('table',delay,.74,1+(step%3)*.065,0,.09646);
    if(kind==='carry'||kind==='capture')play('table',delay+61,.65,.94,.92292,.08950);
    if(kind==='back')play('roll',delay+7,.40,.89,.77,.17);
    if(kind==='home')play('wood',delay+44,.56,.74);
    if(kind==='finish')play('table',delay+85,.57,1.04,1.48375,.29342);
  }
  return {unlock,stop,setEnabled,get enabled(){return enabled;},throwSticks,quickThrow,spinFirstSeat,openingSuspense,openingReveal,applaud,land};
}
