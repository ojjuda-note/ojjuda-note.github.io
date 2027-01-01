// One crowd voice at a time, including rapid changes of the sound setting.
export function crowdVoice(){
 let active=null,focused=false;
 // Keep the old crowd reaction behind a precision stroke. A new reaction
 // has its own gain node and never inherits a pending restore ramp.
 function focus(on,shooting=false){
  focused=on;
  if(!active?.gain?.gain)return;
  const {gain,level}=active,t=gain.context.currentTime;
  gain.gain.cancelScheduledValues(t);
  const delay=!on&&shooting ? .21 : 0;
  gain.gain.setTargetAtTime(on ? level*.2 : level,t+delay,on ? .018 : .045)
 }
 function stop(){
  const current=active;
  active=null;
  if(current){
   try{current.voice.stop()}catch{}finally{current.cleanup()}
  }
 }
 return {
  stop,focus,
  play(voice,gain,output,position){
   stop();
   let cleaned=false,pan;
   // Ordinary crowd sounds stay centered. Follow only a visible character.
   const ctx=gain.context;
   if(Number.isFinite(position)&&ctx?.createStereoPanner){
    try{
     pan=ctx.createStereoPanner();
     pan.pan.setValueAtTime(position,ctx.currentTime)
    }catch{pan?.disconnect();pan=undefined}
   }
   const level=gain.gain?.value;
   if(focused&&gain.gain)gain.gain.value=level*.2;
   const current={voice,gain,level,cleanup(){
    if(cleaned)return;
    cleaned=true;
    if(active===current)active=null;
    voice.onended=null;
    try{voice.disconnect()}catch{}
    try{gain.disconnect()}catch{}
    try{pan?.disconnect()}catch{}
   }};
   voice.onended=current.cleanup;
   try{
    voice.connect(gain).connect(pan||output);
    if(pan)pan.connect(output);
    active=current;voice.start();
    if(Number.isFinite(position))return {
     move(x){
      if(active!==current||!pan||!Number.isFinite(x)||position===x)return;
      position=x;
      pan.pan.setTargetAtTime(x,ctx.currentTime,.015)
     },
     stop(){if(active===current)stop()}
    }
   }catch(error){current.cleanup();throw error}
  }
 }
}

// A failed download or decode must not disable cheering for the whole match.
export function crowdBuffers(load,{now=()=>Date.now(),retryMs=10000}={}){
 const entries=new Map();
 return {
  get(name){return entries.get(name)?.buffer},
  request(name){
   const previous=entries.get(name);
   if(previous?.buffer)return Promise.resolve(previous.buffer);
   if(previous?.pending)return previous.pending;
   if(previous&&now()<previous.retryAt)return Promise.resolve(undefined);
   const entry={retryAt:0};
   entries.set(name,entry);
   entry.pending=Promise.resolve().then(()=>load(name)).then(buffer=>{
    if(!buffer)throw Error('Missing crowd audio');
    entry.buffer=buffer;return buffer;
   }).catch(()=>{entry.retryAt=now()+retryMs;return undefined}).finally(()=>{entry.pending=null});
   return entry.pending;
  }
 }
}
