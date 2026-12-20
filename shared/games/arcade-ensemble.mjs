// Original 32-bar arrangements. Pitch, tempo, lead, rhythm and motif are per game.
// octave numbers are MIDI, motif digits are indices into the pentatonic scale.
export const scores={
 runner:[45,122,'pulse','02457542'],breakout:[43,114,'pulse','04257154'],stacker:[41,86,'glass','30427542'],
 mole:[43,116,'funk','21034051'], ant:[40,105,'pulse','00432542'], archery:[38,72,'silk','20315732'],
 saetbyeol:[42,80,'glass','14573240'],chacha_rush:[41,132,'pulse','02542754'],tank:[38,112,'pulse','00314230'],
 ttang:[40,117,'funk','01452432'],photo_ttang:[45,108,'glass','43205142'],screw:[43,96,'keys','03124531'],
 mines:[38,85,'keys','03214532'],solitaire:[41,76,'keys','54213021'],spot:[43,72,'glass','24571432'],
 sacheonseong:[40,78,'silk','10235743'],janggi:[38,68,'silk','03425210'],chess:[41,70,'keys','04532410'],
 billiards:[43,82,'keys','43120532'],onecard:[45,102,'funk','31420543'],yut:[43,94,'silk','21024531'],
 tour:[41,99,'glass','13547251'],matgo:[40,90,'silk','42401321'],
 croc:[40,113,'funk','00302541'],bottle:[45,117,'funk','51243024'],bomb:[38,128,'pulse','00204325'],
 stopwatch:[43,120,'keys','02013542'],liar:[41,94,'keys','43103120'],king:[45,106,'silk','02431542'],
 truth:[42,81,'glass','54231402'],initial:[43,110,'funk','21540312'],minority:[40,104,'funk','43512042'],
 mission:[41,119,'pulse','01421035'],fingers:[43,116,'funk','20120453'],imagevote:[45,98,'keys','23457152'],
 updown:[38,112,'pulse','02457531'],secretcount:[41,88,'glass','41032153'],partyroulette:[43,124,'funk','50342135'],
 shapematch:[45,126,'pulse','20542103']
};
export function perform(ctx,id){
 const [root,bpm,voice,phrase]=scores[id],beat=60/bpm;
 const drive=voice==='pulse',funk=voice==='funk',silk=voice==='silk',glass=voice==='glass';
 const scale=drive||silk?[0,3,5,7,10]:[0,2,4,7,9];
 const degree=i=>root+scale[(i+50)%5]+12*Math.floor(i/5);
 const master=ctx.createGain(),echo=ctx.createDelay(2),returnBus=ctx.createGain(),low=ctx.createBiquadFilter();
 low.frequency.value=2450;echo.delayTime.value=beat*.75;returnBus.gain.value=.19;
 echo.connect(low).connect(returnBus).connect(master);
 master.gain.value=.0001;master.gain.linearRampToValueAtTime(.46,ctx.currentTime+.48);
 const compressor=ctx.createDynamicsCompressor();compressor.threshold.value=-16;compressor.ratio.value=3;
 master.connect(compressor).connect(ctx.destination);
 const noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.21),ctx.sampleRate),samples=noise.getChannelData(0);
 let last=0;
 for(let i=0;i<samples.length;i++){const a=Math.random()*2-1;samples[i]=(a-last)*.5;last=a}
 function note(midi,at,len,vol,type='sine',pan=0,wet=false,attack=.009){
  const env=ctx.createGain(),p=ctx.createStereoPanner();p.pan.value=pan;
  env.connect(p).connect(master);if(wet)p.connect(echo);
  env.gain.setValueAtTime(.00001,at);env.gain.linearRampToValueAtTime(vol,at+attack);
  env.gain.exponentialRampToValueAtTime(.00001,at+len);
  let s;
  if(type==='brush'){s=ctx.createBufferSource();s.buffer=noise}
  else{
   s=ctx.createOscillator();s.type=type==='kick'?'sine':type;
   if(type==='kick'){s.frequency.setValueAtTime(145,at);s.frequency.exponentialRampToValueAtTime(44,at+.13)}
   else s.frequency.value=440*Math.pow(2,(midi-69)/12);
  }
  s.connect(env);s.start(at);s.stop(at+len+.01);
 }
 let index=0,time=ctx.currentTime+.04,intensity=0,stopped=false;
 function step(i,t){
  const bar=Math.floor(i/8)%32,k=i%8,part=bar>>3;
  const base=(drive||silk?[0,-2,-1,-3,0,-2,1,-1]:[0,-1,-3,-2,0,1,-1,-2])[bar%8];
  const groove=drive||funk||part===2||intensity>0;
  if(!k){
   for(const [a,j] of [0,2,3,6].entries())note(degree(base+j)+12,t+.033*a,beat*6,.059,'sine',a%2?.56:-.56,true,.24);
  }
  if(!k||k===4||groove&&k===7)note(degree(base)+(k===4?7:0),t,beat*(groove?1.35:2.5),.146,'sine');
  const mask=(funk?[0,3,4,7]:drive?[0,2,3,5,6]:silk?[0,3,6]:[0,2,5,7]);
  if(mask.includes(k)&&!(bar%4===3&&k>3)){
   const pos=(bar*3+mask.indexOf(k)+part)%8;
   const degreeIndex=Number(phrase[part===3?7-pos:pos])+(bar%2?base:0);
   const m=degree(degreeIndex)+12+(glass?12:0);
   const lead=t+(funk&&k%2?.075*beat:0);
   note(m,lead,beat*(drive?1.3:3),.116,drive||silk?'triangle':'sine',-.17,true);
   note(m+(glass?19.04:silk?12.09:24.02),lead+.002,.33,.038,'sine',.27,true,.003);
  }
  if((part===1||part===2||intensity)&&k%2===1)
    note(degree(base+[3,5,6,7][(k-1)/2])+12,t,beat*1.5,.052,'sine',.49,true);
  if(groove){
   if(k===0||k===4||drive&&k%2===0)note(0,t,.38,.21,'kick',0,false,.003);
   if(k===2||k===6){note(0,t,.17,.077,'brush',-.13);note(53,t,.14,.053,'triangle')}
   if(k%2)note(0,t,.062,.037,'brush',.36,false,.003);
   if(intensity>=2)note(degree(base+5)+12,t+beat*.25,.19,.043,'triangle',-.46);
  }
 }
 function pump(){
  if(stopped||ctx.state!=='running')return;
  if(time<ctx.currentTime)time=ctx.currentTime+.024;
  while(time<ctx.currentTime+.28){step(index++,time);time+=beat/2}
 }
 pump();const timer=setInterval(pump,75);
 return {change(level){intensity=level},stop(){stopped=true;clearInterval(timer);master.disconnect()},disconnect(){compressor.disconnect()}};
}
