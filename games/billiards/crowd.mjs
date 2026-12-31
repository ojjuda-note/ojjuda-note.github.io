// One crowd voice at a time, including rapid changes of the sound setting.
export function crowdVoice(){
 let active=null;
 function stop(){
  const current=active;
  active=null;
  if(current)try{current.stop()}catch{}
 }
 return {
  stop,
  play(voice,gain,output){
   stop();
   const cleanup=()=>{
    if(active===voice)active=null;
    voice.disconnect();gain.disconnect()
   };
   voice.onended=cleanup;
   try{
    voice.connect(gain).connect(output);active=voice;voice.start();
   }catch(error){cleanup();throw error}
  }
 }
}
