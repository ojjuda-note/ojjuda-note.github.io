// Each slot is a separate performance, never a resampled copy of a neighbour.
// WAV, mono PCM16LE. The guide and test use the same offsets as the player.
export const reels={
 strike:{rate:32000,v:1,rows:[['cue',15,160],['hit',24,108]]}
};
const slots=new Map(),groups=new Map();
for(const [name,reel] of Object.entries(reels)){
 let start=0;
 for(const [kind,count,ms] of reel.rows){
  const size=Math.round(ms*reel.rate/1000);
  groups.set(kind,count);
  for(let i=0;i<count;i++){
   slots.set(kind+':'+i,{name,start,size,rate:reel.rate});
   start+=size
  }
 }
 reel.bytes=44+2*start
}
export const slot=k=>slots.get(k);
export function readReel(name,bytes){
 const data=new DataView(bytes),le=true;
 if(data.byteLength!==reels[name].bytes||data.getUint32(0)!==0x52494646||
    data.getUint32(8)!==0x57415645||data.getUint32(12)!==0x666d7420||
    data.getUint32(16,le)!==16||data.getUint16(20,le)!==1||data.getUint16(22,le)!==1||
    data.getUint32(24,le)!==reels[name].rate||data.getUint16(34,le)!==16||
    data.getUint32(36)!==0x64617461||data.getUint32(40,le)!==bytes.byteLength-44)
  throw Error('Unexpected sound reel '+name);
 return data
}
// Randomize within an intensity band. Every take plays once before refilling.
// Independent state per band prevents a quiet contact from advancing a hard one.
export function variations(random=Math.random){
 const bags=new Map();
 return (kind,energy=0)=>{
  const count=groups.get(kind);
  if(!count)return;
  const bands=kind==='cue'||kind==='hit'?3:1;
  energy+=1e-8;
  const group=bands===1?0:energy<(kind==='cue'?.32:.23)?0:energy<(kind==='cue'?.74:.62)?1:2;
  const key=kind+'/'+group,n=count/bands;
  let bag=bags.get(key);
  if(!bag){bag={values:[],last:-1};bags.set(key,bag)}
  if(!bag.values.length){
   const a=bag.values;
   for(let i=0;i<n;i++)a.push(n*group+i);
   for(let i=n-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]]
   }
   if(a.at(-1)===bag.last&&n>1)[a[0],a[n-1]]=[a[n-1],a[0]]
  }
  bag.last=bag.values.pop();
  return kind+':'+bag.last
 }
}

// Fetch a compact bank once. No network work or file decoding on the collision path.
// Missing, old or incomplete responses fall back immediately and can retry on input.
export function soundLibrary(load=url=>fetch(url),now=()=>Date.now()){
 const pending=new Map(),data=new Map(),retry=new Map(),cache=new Map();
 function warm(name){
  if(data.has(name)||now()<(retry.get(name)||0))return;
  if(pending.has(name))return pending.get(name);
  const reel=reels[name],url=new URL('./'+name+'.wav?v='+reel.v,import.meta.url);
  const task=Promise.resolve().then(()=>load(url)).then(r=>{
   if(!r.ok)throw Error('Audio unavailable');
   return r.arrayBuffer()
  }).then(bytes=>{data.set(name,readReel(name,bytes))}).catch(()=>retry.set(name,now()+10000))
   .finally(()=>pending.delete(name));
  pending.set(name,task);
  return task
 }
 function get(ctx,id){
  const s=slot(id);
  if(!s||!data.has(s.name))return;
  if(cache.has(id))return cache.get(id);
  const bytes=data.get(s.name);
  const buffer=ctx.createBuffer(1,s.size,s.rate),pcm=buffer.getChannelData(0);
  for(let i=0;i<pcm.length;i++)pcm[i]=bytes.getInt16(44+2*(s.start+i),true)/32768;
  // Bound memory on phones even after long matches and repeated changes of venue.
  if(cache.size>=48)cache.delete(cache.keys().next().value);
  cache.set(id,buffer);
  return buffer
 }
 return {warm,get,loaded:name=>data.has(name)}
}
