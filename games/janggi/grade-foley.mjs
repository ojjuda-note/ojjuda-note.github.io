// Non-musical foley. Each salvo, footfall and grip is timed to the same
// normalized clock as the invitation, gesture and change of rank.
import {salvos} from './festival-sky.mjs?v=20270102-jg28';

export function eventTrack(up,seconds,rate=24000){
 const pcm=new Float32Array(Math.ceil(seconds*rate));
 let state=up?122526:65922;
 const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/2147483648)-1;
 // Soft, band-limited impacts. Keep the low body of each step separate
 // from its short scuff and the longer decay of a shell over the roofs.
 function air(at,length,level,color,attack=.006,low=.042){
  const first=Math.round(at*seconds*rate),n=Math.min(Math.round(length*rate),pcm.length-first);
  let mid=0,bass=0;
  for(let j=0;j<n;j++){
   mid+=(rand()-mid)*color;
   bass+=(mid-bass)*low;
   const v=Math.min(1,j/(rate*attack));
   const env=v*v*(3-2*v)*(1-j/n)**3;
   if(first+j>=0)pcm[first+j]+=(mid-bass)*level*env;
  }
 }
 function thump(at,power,stretch=1){
  air(at,.127*stretch,power*.41,.85,.0019);
  air(at,.36*stretch,power*1.45,.082,.003,.016);
  air(at,.7*stretch,power*.99,.029,.007,.009);
 }
 function boot(at){
  thump(at,.295,.54);air(at-.006,.148,.108,.84,.012,.231);
 }
 if(up){
  for(const t of [.029,.085,.136,.177,.234,.473,.563,.732,.858])boot(t);
  air(.256,.56,.46,.346,.211,.087);
  air(.378,.49,.162,.941,.011,.575);
  for(const [at,,,r] of salvos){
   air(at-.042,.39,.134,.43,.121,.13);
   const power=.27+r*.0028;
   thump(at,power,2.22);
   thump(at+.026,power*.31,2.55);
   for(let i=0;i<47;i++)air(at+.019+(1+rand())*.062,.073,.088+.059*rand(),.78,.0016,.29);
  }
 }else{
  air(.008,4.31,.108,.094,.46,.038);
  for(const t of [.087,.142,.182,.222,.511,.585,.715,.802,.858,.911,.974])boot(t);
  air(.165,.63,.157,.41,.195,.13);
  thump(.346,.28,.56);
  air(.371,1.37,.225,.33,.334,.026);
  air(.514,.74,.16,.736,.096,.28);
  for(const t of [.681,.716,.751])thump(t,.206,.492);
  air(.739,2.01,.143,.352,.421,.137);
 }
 const fade=rate*.102;
 for(let i=0;i<pcm.length;i++){
  const gain=Math.min((pcm.length-i-1)/fade,1);
  pcm[i]=.746*Math.tanh(pcm[i]*1.42)*gain;
 }
 return pcm;
}

export function playFoley(sound,up,ms,prepared){
 if(!sound||sound.context.state!=='running')return null;
 const {context,bus}=sound;
 const pcm=prepared||eventTrack(up,ms/1000);
 const buffer=context.createBuffer(1,pcm.length,24000);
 buffer.copyToChannel(pcm,0);
 const source=context.createBufferSource();
 source.buffer=buffer;
 source.connect(bus);
 source.onended=()=>source.disconnect();
 source.start();
 return ()=>{source.onended=null;source.stop();source.disconnect()};
}
