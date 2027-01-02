import {timeAt,beatTime,landing,guardContact,cartPose,cueWindow} from './cinema-time.mjs?v=20270102-jg29';
import {lines,reply} from './royal-dialogue.mjs?v=20270102-jg29';
import {soundtrack,retreatSounds} from './field-sound.mjs?v=20270102-jg28';
// All layers use the game's existing recorded stone, mixed through its
// existing effects bus. No music state or system volume is changed.
// [pitch, shelf frequency, shelf gain, tail, capture rebound, fragment resonance].
const soundboard={
 oak:[1,2400,-2.4,.38,.043,664],
 jade:[1.15,3250,1.5,.38,.043,1640],
 classic:[.882,1990,-4.37,.32,.056,532],
 cyber:[1.075,3520,2.06,.226,.034,1360],
 plastic:[1.248,2810,-.33,.164,.024,939]
};
function profile(key){return Object.hasOwn(soundboard,key)?soundboard[key]:soundboard.oak}
const weight={K:.84,A:1.13,P:1.16};
const endings={
 win:[[0,.78,.88],[.145,.58,1.02],[.32,.46,1.19]],
 loss:[[0,.68,.94],[.225,.49,.74]],
 draw:[[0,.48,.97],[.175,.48,.97]]
};

export function contacts({event,stone,material,capture,check,escaped,film},random=Math.random){
 if(event==='scene')return [];
 if(film?.cues?.length){check=film.cues[0]==='check';escaped=film.cues[0]==='escape'}
 const [speed,,,,rebound]=profile(material);
 const base=speed*(weight[stone?.toUpperCase()]||1);
 const rate=base*(.974+.052*random());
 if(event==='select')return [[0,.24,rate*1.06]];
 if(Object.hasOwn(endings,event))return endings[event].map(([dt,gain,pitch])=>[dt,gain,pitch*(1+(speed-1)*.5667)]);
 const layers=[[0,capture ? .84:.74,rate]];
 if(capture)layers.push([rebound+random()*.009,.43,rate*.79]);
 if(check)layers.push([.174,.57,rate*1.23],[.266,.32,rate*1.09]);
 else if(escaped)layers.push([.185,.45,rate*.82]);
 return layers;
}


// Noise transients, air, friction and damped resonances only. The brief
// cloth sound is independent so that it can play while the worker starts.
export function battleTrack(film,material,rate=24000,layer='all'){
 const intro=layer==='intro';
 const pcm=new Float32Array(Math.ceil(rate*(intro?.47:film.total/1000+.06)));
 let seed=0x312221+film.type.charCodeAt(0);
 const next=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648)-1;
 const jade=material==='jade';
 const contact=film.contact/1000;
 function impulse(at,length,strength,freq,noise,attack=.003,fall=5){
  const first=Math.round(at*rate),size=Math.round(length*rate);
  let phase=0,low=0;
  for(let i=0;i<size&&first+i<pcm.length;i++){
   const t=i/rate,u=i/size;
   const detune=freq<155?.167:.016;
   phase+=6.283185*freq*(1+detune*(1-u)**4)/rate;
   const r=next();
   low+=.15*(r-low);
   const resonance=Math.sin(phase)+(.38*Math.sin(2.61*phase)+.17*Math.sin(4.04*phase))*(1-u)**2;
   const env=Math.min(1,t/attack)*(1-u)*Math.exp(-u*fall);
   pcm[first+i]+=strength*env*(noise*(r*.36+low*2.16)+(1-noise)*resonance);
  }
 }
 function wind(at,length,volume){
  const first=Math.round(at*rate),size=Math.round(length*rate);
  let low=0,high=0,wisp=0,drift=0;
  for(let i=0;i<size&&first+i<pcm.length;i++){
   const u=i/size,e=4*u*(1-u),v=next();
   drift+=.0027*(v-drift);
   low+=(.035+.089*u)*(v-low);
   high+=.023*(low-high);
   wisp+=.186*(low-wisp);
   pcm[first+i]+=((wisp-high)*.86+.63*drift)*e*e*volume;
  }
 }
 // Footfalls and fabric use filtered friction, not a repeated oscillator.
 // Random material grains sit below irregular heel and toe transients.
 function friction(at,length,strength,soft=.052,flutter=.45){
  const first=Math.round(at*rate),n=Math.round(length*rate);
  let bass=0,mid=0,edge=0,drift=0;
  for(let i=0;i<n&&first+i<pcm.length;i++){
   const u=i/n,w=next();
   drift+=.00083*(w-drift);
   bass+=.019*(w-bass);
   mid+=soft*(w-mid);
   edge+=.224*(w-edge);
   const air=1+Math.min(.84,Math.abs(drift)*19)*flutter;
   const e=Math.min(1,u*14)*(1-u)*(1-u);
   pcm[first+i]+=(1.52*bass+.89*mid+.21*edge)*air*e*strength;
  }
 }
 const hit=pose=>timeAt('hit',pose)*film.action/1000;
 if(film.shot){
  if(layer==='body'){
   // Advance the fixed noise sequence to the same point as the full mix.
   const n=Math.round(.36*rate);
   for(let i=0;i<n;i++)next();
  }else wind(.026,.36,.098);
 }
 if(film.shot&&!intro){
  if(['cyber','plastic','jade','classic'].includes(material)){
   soundtrack(material,film,{hit,impulse,wind,friction,next});
   if(film.type==='C'&&film.target==='C'){
    impulse(hit(.335),.31,.214,111,.58);
    impulse(hit(.451),.284,.224,97,.66);
   }
  }else switch(film.type){
   case 'C':{
    const launch=film.launch/1000;
    if(film.take===2)for(const earlier of [.054,.027]){
     impulse(hit(.312-earlier),.24,.25,95,.62);
     impulse(hit(.57-earlier),.132,.163,129,.71);
    }
    // The imaginary gun duel in the gallery has a second muzzle and a
    // midair collision. It can never be a move in a real game.
    if(film.target==='C'){
     impulse(hit(.335),.37,.32,99,.61);
     wind(hit(.338),hit(.451)-hit(.338),.32);
     impulse(hit(.451),.39,.25,72,.67);
     impulse(hit(.451)+.022,.31,.115,842,.46);
    }
    impulse(launch,.59,.53,film.take===1?61:73,.45);
    impulse(launch+.008,.33,.44,123,.88,.002,7);
    impulse(launch+.064,.56,.16,53,.72,.016);
    friction(launch+.021,.94,.49,.045);
    friction(launch+.132,1.17,.26,.031);
    wind(launch+.07,contact-launch,.27);
    impulse(launch+.18,.82,.16,63,.61,.043);
    wind(launch+.17,.83,.15);
    impulse(launch+.383,.47,.09,53,.68,.064);
    wind(contact-.46,.4,.42);
    friction(contact,.53,.32,.072);
    friction(contact+.138,.66,.12,.097);
    break;
   }
   case 'R':
   case 'H':
   case 'E':{
    const heavy=film.type==='E';
    if(film.type==='R'&&film.distance){
     // Wheel joints knock twice per turn and hooves follow the animated
     // stride, including the extra pair on the double-horse charge.
     const radius=38*('AP'.includes(film.target)?.36:.43);
     // Axle, leather and sand surround the much brighter nail strikes.
     wind(hit(.17),contact-hit(.17)+.33,.218);
     friction(hit(.238),contact-hit(.238)+.28,.113,.041);
     friction(hit(.427),contact-hit(.427)+.4,.184,.036);
     let wheel=0,step=1;
     for(let tick=1;tick<=112;tick++){
      const u=tick/112;
      const d=cartPose(.155+.415*u,film.distance,film.take,radius).distance;
      if(d>=wheel){
       const at=hit(.155+.415*u);
       impulse(at,.092,.083,292+next()*26,.78);
       impulse(at+.019,.137,.035,822+next()*67,.44);
       wheel+=7.35*Math.PI;
      }
      if(d>=step){
       const at=hit(.155+.415*u);
       impulse(at,.141,.163,126+next()*13,.49);
       impulse(at+.039,.08,.081,280+next()*24,.72);
       if(film.take===2)impulse(at+.057,.12,.105,117,.58);
       step+=17.6;
      }
     }
     wind(contact-.32,.43,.27);
     break;
    }
    const steps=Math.max(4,Math.round(contact/(heavy?.33:.154)));
    for(let n=0;n<steps;n++){
     const at=contact*(.176+n*.827/steps)+(n%2?.014:0);
     impulse(at,heavy?.24:.134,heavy?.32:.126+(n%2)*.055,heavy?70:134+next()*22,.47);
     if(film.type==='R')impulse(at+.036,.099,.075,346,.63);
    }
    wind(contact-.27,.34,.24);
    break;
   }
   case 'K':wind(contact-.42,.43,.42);break;
   case 'A':impulse(film.action*.00017,.16,.125,352,.65);wind(contact-.21,.26,.21);break;
   case 'P':wind(contact-.23,.24,.4);break;
  }
  if(film.reaction===0)for(let j=0;j<6;j++)impulse(contact-.685+j*.127,.084,.094,185,.62);
  if(film.type!=='C'&&film.type!=='K'){
   const ram=film.type==='R';
   const when=timeAt('hit',.57+.43*landing(ram))*film.action/1000;
   impulse(when,.19,ram?.254:.156,ram?92:122,.59);
   impulse(when+.057,.127,.086,profile(material)[5]*.35,.72);
   wind(when-.24,.31,.15);
  }
  if(film.reaction===3)wind(contact+.137,.47,.18);
  if(film.target==='C'&&film.type!=='C')impulse(film.type==='H'?hit(.335):contact-.32,.28,.246,84,.39);
  if(film.target==='R')for(const dt of [.146,.212,.304])impulse(contact+dt,.112,.092,370,.46);
  if(film.target==='A')impulse(contact+.027,.46,.073,634,.36);
  impulse(contact,.31,.19,film.type==='K'?57:89,.53);
  if(film.type==='C'||film.type==='K'){
   for(let i=0;i<22;i++){
    const u=(i+next()*.43)/22;
    impulse(contact+.044+.56*u,.058+.036*u,.122*(1-u), profile(material)[5]*(1+next()*.59),jade?.46:.75);
   }
  }else if(film.type==='A'||film.type==='H'){
   impulse(contact+.024,.38,.10,764,.34);
  }else wind(contact+.085,.38,.18);
 }
 if(!intro)for(const [i,cue] of film.cues.entries()){
  const {start,span}=cueWindow(film,i),at=start/1000;
  const stamp=x=>at+beatTime(cue,x,span)/1000;
  wind(at,Math.min(2.1,span*.00048),.24);
  impulse(stamp(cue==='charge'?.088:.185),.39,cue==='charge'?.35:.19,cue==='escape'?148:85,.28);
  const take=film.calls?.[i]||0;
  if(cue==='escape'){
   impulse(stamp(.25),.31,.083,992,.24);
   for(let j=0;j<[1,3,3][take];j++){
    const impact=stamp(guardContact(cue,take,j));
    wind(impact-.204,.194,.18);
    impulse(impact,.079,.114,147,.78);
    impulse(impact+.004,.251,.069,726+next()*76,.49);
    wind(impact+.026,.226,.158);
   }
  }else if(cue==='check'){
   const volley=take===2;
   for(let j=0;j<[3,4,12][take];j++){
    const impact=stamp(guardContact(cue,take,j));
    wind(impact-.27,.25,volley?.083:.196);
    impulse(impact,volley?.136:.285,volley?.069:.117,
     (volley?384:take?817:298)+next()*67,volley?.77:.58);
    if(!volley)impulse(impact+.024,.104,.07,165,.78);
   }
  }
  if(cue==='mate'){
   // Four converging steps, then one short metallic lock.
   for(const step of [.178,.278,.373,.448])impulse(stamp(step),.178,.114,108+step*92,.41);
   friction(stamp(.31),.29,.085,.062);
   impulse(stamp(.526),.35,.238,136,.26);
   impulse(stamp(.536),.24,.064,878,.56);
  }
  if(cue==='charge'){
   retreatSounds(material,stamp,{friction,wind,impulse,next},take);
   // Near boots, then several loose waves of footsteps. The rear ranks
   // begin late and recede into a low rumble underneath the straggler.
   const rush=stamp(.282),fade=stamp(.669);
   for(let line=0;line<6;line++){
    const start=rush+(.062+next()*.035)*line;
    const cadence=.182+.039*next()+.019*line;
    for(let t=start;t<fade;t+=cadence+.039*next()){
     const g=Math.min(1,(fade-t)/(fade-rush));
     const gain=.235*(.73+next()*.26)*g/(1+.21*line);
     friction(t,.106+next()*.039,gain,.047+.023*next());
     friction(t+.041+next()*.012,.069,gain*.49,.115);
    }
   }
   for(const beat of [.263,.289,.311,.336,.352,.377,.4,.419]){
    const foot=stamp(beat);
    friction(foot,.119,.325,.048);
    impulse(foot+.006,.107,.072,81+next()*18,.73);
    friction(foot+.046,.114,.12,.104);
    wind(foot+.031,.14,.072);
   }
   friction(stamp(.3),fade-rush,.154,.033);
   wind(rush,fade-rush,.186);
   wind(rush+.322,(fade-rush)*.67,.107);
   // Helmet and shaft land in quick succession. The last guard scrambles up.
   const fall=stamp(.419);
   friction(fall,.51,.45,.071);
   impulse(fall,.271,.28,99,.57);
   impulse(fall+.083,.19,.152,413,.31);
   impulse(fall+.223,.153,.128,627,.32);
   friction(stamp(.427),.67,.168,.162);
   wind(stamp(.464),.49,.24);
   impulse(stamp(.52),.177,.1,162,.62);
   impulse(stamp(.599),.074,.078,824,.21);
   impulse(stamp(.662),.09,.062,685,.24);
   if(material!=='cyber'&&material!=='plastic'){
   const sword=stamp(material==='flat'?.731:.705);
   friction(sword,.24,.172,.121);
   impulse(sword,.186,.17,367,.74);
   impulse(sword+.016,.55,.074,1034,.19);
   impulse(sword+.016,.47,.037,1962,.27);
   impulse(sword+.081,.21,.063,782,.43);
   impulse(stamp(.741),.115,.081,462,.53);
   }
   for(const move of [.756,.807,.847,.884]){
    const flutter=stamp(move);
    wind(flutter-.071,.477+.083*next(),.126);
    friction(flutter+.059,.184,.046,.216,.92);
    friction(flutter+.11,.119,.026,.172);
   }
  }
 }
 // Short room reflections. Read backwards to use only the original
 // transients. No feedback loop or audio nodes survive a cancelled cut.
 const wall=Math.round(.0233*rate),roof=Math.round(.0407*rate),gate=Math.round(.0761*rate);
 let peak=0;
 for(let j=pcm.length-1;j>=0;j--){
  if(j>=gate)pcm[j]+=.179*pcm[j-wall]-.107*pcm[j-roof]+.071*pcm[j-gate];
  peak=Math.max(peak,Math.abs(pcm[j]));
 }
 if(peak>.62)for(let i=0;i<pcm.length;i++)pcm[i]*=.62/peak;
 return pcm;
}


// The short, original Korean shouts are decoded once into the effects bus.
// Captions and the rest of the effects work even if the audio file is offline.
const clips={
 c:{charge:[0,3.75],check:[4,1.76],escape:[6,1.92]},
 h:{charge:[8,3.75],check:[12,1.76],escape:[14,1.9]}
};
export function orders(film,stone){
 const attack=stone===stone?.toUpperCase()?'c':'h';
 const side=cue=>cue==='charge'?(attack==='c'?'h':'c'):attack;
 return film.cues.flatMap((cue,i)=>{
  if(cue==='mate')return [];
  const voice=side(cue),[start,length]=clips[voice][cue];
  const window=cueWindow(film,i);
  const offset=cue==='charge'?640:cue==='escape'?34:Math.min(325,window.span*.128);
  const time=window.start+offset;
  const rate=cue==='charge'?1:(film.calls[i]===1?1.028:film.calls[i]===2?.974:1);
  // Keep the original low voice. Only the room tail is shortened and
  // faded for a short defence, with no speed-up or raised pitch.
  const duration=cue==='escape'?Math.min(length,(window.span-offset-22)*rate/1000):length;
  return {cue,voice,start,length:duration,rate,delay:time/1000};
 });
}

export function createTableSound(){
 const active=new Set();
 const callsFile=()=>new URL('./calls.mp3?v=20270101-voices1',import.meta.url);
 const replyFile=material=>new URL('./replies-'+material+'.mp3?v=20270102-jg28',import.meta.url);
 let cancelRender=null;
 let buffer,loading,cancelled=0,failedAt=0;
 function prepare(context){
  if(!context||context.state==='closed')return Promise.resolve(null);
  if(buffer)return Promise.resolve(buffer);
  if(loading)return loading;
  if(Date.now()-failedAt<30000)return Promise.resolve(null);
  loading=fetch(callsFile())
   .then(response=>{
    if(!response.ok)throw Error('voice asset unavailable');
    return response.arrayBuffer();
   }).then(raw=>context.decodeAudioData(raw))
   .then(clip=>{buffer=clip;return clip})
   .catch(()=>{failedAt=Date.now();return null})
   .finally(()=>{loading=null});
  return loading;
 }
 // Only a promotion needs the army's reply for the selected era.
 // Only the latest bank is retained, even if two decodes finish out of order.
 let era;
 function prepareReply(context,material){
  if(!context||context.state==='closed'||!Object.hasOwn(lines,material))return Promise.resolve(null);
  if(era?.material===material)return era.pending;
  const entry={material};
  entry.pending=fetch(replyFile(material))
   .then(response=>{
    if(!response.ok)throw Error('reply asset unavailable');
    return response.arrayBuffer();
   }).then(raw=>context.decodeAudioData(raw))
   .then(clip=>{entry.clip=clip;return clip})
   .catch(()=>{if(era===entry)era=null;return null});
  era=entry;
  return entry.pending;
 }
 function track(source,...nodes){
  while(active.size>=10){
   const oldest=active.values().next().value;
   try{oldest.source.stop()}catch{}
   oldest.release();
  }
  const voice={source,release(){
   source.onended=null;source.disconnect();
   for(const node of nodes)node.disconnect();
   active.delete(voice);
  }};
  active.add(voice);source.onended=voice.release;
 }
 function scheduleCalls(context,bus,film,stone,material,now){
  if(!film.cues.length)return;
  const epoch=cancelled;
  const calls=orders(film,stone);
  const charge=calls.find(call=>call.cue==='charge');
  if(!calls.length)return;
  const line=charge&&reply(film,charge.voice,material);
  if(line){
   const answer=clip=>{
    const at=now+line.delay;
    if(!clip||epoch!==cancelled||context.state==='closed'||at<context.currentTime-.08)return;
    if(line.start+line.length>clip.duration+.02)return;
    const source=context.createBufferSource();
    source.buffer=clip;source.connect(bus);track(source);
    source.start(at,line.start,line.length);
   };
   if(era?.material===material&&era.clip)answer(era.clip);
   else if(!context.startRendering)void prepareReply(context,material).then(answer);
  }
  const playCalls=clip=>{
   if(!clip||epoch!==cancelled||context.state==='closed')return;
   for(const {cue,start,length,delay,rate} of calls){
    // A slow connection must never replay an old shout in the next position.
    const at=now+delay;
    if(at<context.currentTime-.08||start+length>clip.duration+.02)continue;
    const source=context.createBufferSource();
    source.buffer=clip;source.playbackRate.value=rate;
    if(cue==='escape'){
     const gain=context.createGain(),end=at+length/rate;
     gain.gain.setValueAtTime(1,end-.113);
     gain.gain.exponentialRampToValueAtTime(.0001,end);
     source.connect(gain);gain.connect(bus);track(source,gain);
    }else{source.connect(bus);track(source)}
    source.start(at,start,length);
   }
  };
  if(buffer)playCalls(buffer);
  else if(!context.startRendering)void prepare(context).then(playCalls);
 }
 function scheduleBattle(context,bus,options,now){
  cancelRender?.();
  const epoch=cancelled,{film,material}=options;
  const use=samples=>{
   if(epoch!==cancelled||context.state==='closed'||!samples?.length)return;
   const clip=context.createBuffer(1,samples.length,24000);
   clip.copyToChannel(samples,0);
   // Align the already-elapsed attack with the visual clock. A slow device
   // must never delay the collision, the spoken order or the next turn.
   const at=Math.max(context.currentTime,now),offset=at-now;
   if(offset>=clip.duration)return;
   const source=context.createBufferSource();
   source.buffer=clip;source.connect(bus);track(source);
   source.start(at,offset);
  };
  if(context.startRendering||typeof Worker!=='function'){
   use(battleTrack(film,material));return;
  }
  if(film.shot)use(battleTrack(film,material,24000,'intro'));
  const local=()=>use(battleTrack(film,material,24000,'body'));
  let worker,timer;
  function end(){
   if(cancelRender!==end)return false;
   cancelRender=null;clearTimeout(timer);
   if(worker){
    worker.onmessage=worker.onerror=worker.onmessageerror=null;
    worker.terminate();
   }
   return true;
  }
  function fallback(event){
   event?.preventDefault?.();
   if(end()&&epoch===cancelled&&context.state!=='closed'&&context.currentTime-now<film.total/1000)local();
  }
  cancelRender=end;
  try{
   worker=new Worker(new URL('./foley-worker.mjs?v=20270102-jg29',import.meta.url),{type:'module',name:'janggi-foley'});
   worker.onmessage=({data})=>{if(end())use(data)};
   worker.onerror=worker.onmessageerror=fallback;
   timer=setTimeout(fallback,1600);
   worker.postMessage({film,material});
  }catch{fallback()}
 }
 // Some embedded browsers can play MP3 but have no Web Audio. Schedule
 // separate elements so seeking the reply cannot interrupt the command.
 const players=new Set();
 function media(url,{start=0,delay=0,length},level,tail=0){
  const audio=new Audio();
  if(!audio.canPlayType('audio/mpeg'))return;
  const at=performance.now()+delay*1000;
  let launch,fade,deadline;
  function release(){
   if(!players.delete(release))return;
   clearTimeout(launch);clearTimeout(deadline);clearInterval(fade);
   audio.onerror=audio.onended=audio.onloadedmetadata=audio.onplaying=audio.onseeked=null;
   audio.pause();
  }
  function begin(){
   if(!players.has(release))return;
   if(document.hidden||performance.now()>at+160)return release();
   try{
    // Media stacks may report the old cursor until playback actually
    // begins. Do not allow a failed seek to speak another army's line.
    audio.volume=0;
    if(start&&audio.volume!==0)return release();
    audio.onplaying=()=>{
     const now=performance.now();
     if(document.hidden||now>at+200||audio.currentTime<start-.06||audio.currentTime>start+.22)return release();
     audio.onplaying=null;
     audio.volume=level;
     clearTimeout(deadline);
     const span=Math.min(length,start+length-audio.currentTime)*1000;
     const end=now+span;
     deadline=setTimeout(release,span);
     if(tail)fade=setInterval(()=>{
      const left=end-performance.now();
      if(left<=0)return release();
      if(left<tail)audio.volume=level*(left/tail)**2;
     },22);
    };
    audio.play()?.catch(release);
   }catch{release()}
  }
  function ready(){
   audio.onseeked=null;
   const wait=at-performance.now();
   if(wait>0)launch=setTimeout(begin,wait);
   else begin();
  }
  while(players.size>=10)players.values().next().value();
  players.add(release);
  deadline=setTimeout(release,delay*1000+210);
  audio.onerror=audio.onended=release;
  try{
   audio.preload='auto';
   if(!start){audio.src=url.href;return ready()}
   audio.onloadedmetadata=()=>{
    audio.onloadedmetadata=null;
    if(start+length>audio.duration+.02)return release();
    audio.onseeked=ready;
    try{audio.currentTime=start}catch{release()}
   };
   audio.src=url.href;
  }catch{release()}
 }
 function playMedia(options){
  if(typeof Audio!=='function'||document.hidden)return;
  const {film,stone,material,event}=options;
  if(film?.cues?.length){
   for(const call of orders(film,stone)){
    media(callsFile(),call,.81,call.cue==='escape'?113:0);
    if(call.cue!=='charge')continue;
    const answer=reply(film,call.voice,material);
    if(answer)media(replyFile(material),answer,.81);
   }
  }
  const decay=event==='select' ? .082 : profile(material)[3];
  for(const [dt,level,rate] of contacts(options)){
   const offset=film?.cues?.length&&dt>.15?film.cueAt/1000:(options.delay||0);
   // Native MP3 stacks can skip an entire short clip on a rate change.
   // Convey size and material with the original attack and a shorter tail.
   const length=Math.min(.44,decay/rate);
   media(new URL('./stone.mp3?v=20270102-jg28',import.meta.url),
    {delay:dt+offset,length},level*(film?.shot ? .59 : .77)/Math.sqrt(rate),length*420);
  }
 }
 function stop(){
  for(const release of players)release();
  cancelled++;
  cancelRender?.();
  for(const voice of active){
   try{voice.source.stop()}catch{}
   voice.release();
  }
 }
 function play(context,bus,sample,options){
  if(!context||!bus||!sample||context.state==='closed')return false;
  const layers=contacts(options);
  const now=context.currentTime;
  const start=now+(options.delay||0);
  if(options.film){
   scheduleCalls(context,bus,options.film,options.stone,options.material,now);
   scheduleBattle(context,bus,options,now);
  }
  const [,hz,brightness,decay]=profile(options.material);
  const select=options.event==='select';
  for(const [dt,level,rate] of layers){
   const source=context.createBufferSource(),tone=context.createBiquadFilter(),gain=context.createGain();
   source.buffer=sample;source.playbackRate.value=rate;
   tone.type='highshelf';tone.frequency.value=hz;
   tone.gain.value=select?-7:brightness;
   const gainScale=options.film?.shot ? .77 : 1;
   const signal=options.film?.cues?.length&&dt>.15;
   const at=(signal?now+options.film.cueAt/1000:start)+dt,tail=Math.min(sample.duration/rate,select ? .082:decay);
   gain.gain.setValueAtTime(level*gainScale,at);
   gain.gain.setValueAtTime(level*gainScale,at+tail*.56);
   gain.gain.exponentialRampToValueAtTime(.0001,at+tail);
   source.connect(tone);tone.connect(gain);gain.connect(bus);
   track(source,tone,gain);
   source.start(at);source.stop(at+tail+.002);
  }
  return true;
 }
 return {play,playMedia,stop,prepare,prepareReply,get ready(){return !!buffer},get size(){return active.size+players.size}};
}
