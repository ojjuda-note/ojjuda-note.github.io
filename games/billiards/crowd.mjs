// One crowd voice at a time, including rapid changes of the sound setting.
export function crowdVoice(){
 let active=null;
 function stop(){
  const current=active;
  active=null;
  if(current){
   try{current.voice.stop()}catch{}finally{current.cleanup()}
  }
 }
 return {
  stop,
  play(voice,gain,output){
   stop();
   let cleaned=false;
   const current={voice,cleanup(){
    if(cleaned)return;
    cleaned=true;
    if(active===current)active=null;
    voice.onended=null;
    try{voice.disconnect()}catch{}
    try{gain.disconnect()}catch{}
   }};
   voice.onended=current.cleanup;
   try{
    voice.connect(gain).connect(output);active=current;voice.start();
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
