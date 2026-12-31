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
