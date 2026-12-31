// Short, non-musical contact impulses. Each body has independent resonances,
// a broadband attack and its own decay. Build once, then vary speed per hit.
const profiles={
 cue:[.084,685,1750,.018,.32,.009],
 hit:[.055,1540,3490,.009,.57,.0038],
 rail:[.132,206,465,.025,.21,.016],
 pot:[.254,132,320,.034,.41,.023]
};
export function impactPCM(kind,rate){
 const [duration,low,high,decay,noise,tail]=profiles[kind];
 const data=new Float32Array(Math.ceil(rate*duration));
 let seed=low,filtered=0;
 for(let i=1;i<data.length-1;i++){
  const t=i/rate;
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  const white=seed/2147483648-1;
  filtered+=(white-filtered)*(kind==='hit' ? .82 : kind==='cue' ? .54 : .19);
  const body=(u,f)=>Math.sin(Math.PI*2*f*u);
  let value=.63*body(t,low)*Math.exp(-t/decay)+.29*body(t,high)*Math.exp(-2*t/decay)
    +noise*filtered*Math.exp(-t/tail);
  if(kind==='pot'&&t>.062){
   const u=t-.062;
   value+=.46*(body(u,94)+.6*filtered)*Math.exp(-u/.037)*Math.min(1,u*1400)
  }
  data[i]=Math.tanh(value)*Math.min(1,t*5000,(duration-t)*180)
 }
 return data
}
export function impactBank(ctx){
 const buffers=new Map();
 return kind=>{
  if(!buffers.has(kind)){
   const pcm=impactPCM(kind,ctx.sampleRate);
   const buffer=ctx.createBuffer(1,pcm.length,ctx.sampleRate);
   buffer.getChannelData(0).set(pcm);buffers.set(kind,buffer)
  }
  return buffers.get(kind)
 }
}
