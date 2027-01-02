// Each slot is a separate performance, never a resampled copy of a neighbour.
// WAV, mono PCM16LE. The guide and test use the same offsets as the player.
export const reels={
 strike:{rate:32000,v:1,rows:[['cue',15,160],['hit',24,108]]},
 surface:{rate:24000,v:1,rows:[
  ['rail',12,144],['pot',12,680],['reject',6,190],['jump',4,112],['land',4,112],
  ['chalk',5,112],['slip',5,117],['return',4,540]
 ]},
 texture:{rate:16000,v:1,rows:[['roll',8,1280],['pull',10,760]]},
 stands:{rate:16000,v:1,rows:[['applause',8,1800],['surprise',6,1280],['sigh',6,1280]]},
 comic:{rate:16000,v:1,rows:[
  ['crow',4,890],['cat',2,1180],['paper',3,1010],['snail',2,610],['turtle',2,610],
  ['polish',2,610],['whirl',2,610],['ghost',2,610],['net',2,610],['fizzle',2,610],['seat',2,610]
 ]}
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
const thresholds={cue:[.32,.74],hit:[.23,.62],rail:[.5],pot:[.2,.5],reject:[.3],
 jump:[.64],land:[.19],roll:[.40],pull:[.21,.41,.61,.81],applause:[.7]};
export function variations(random=Math.random){
 const bags=new Map();
 return (kind,energy=0)=>{
  const count=groups.get(kind);
  if(!count)return;
  const boundaries=thresholds[kind]||[];
  let group=0;
  while(group<boundaries.length&&energy+1e-8>=boundaries[group])group++;
  const key=kind+'/'+group,n=count/(1+boundaries.length);
  let bag=bags.get(key);
  if(!bag){bag={values:[],recent:[]};bags.set(key,bag)}
  if(!bag.values.length){
   const a=bag.values;
   for(let i=0;i<n;i++)a.push(n*group+i);
   for(let i=n-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]]
   }
  }
  // Carry half a band across the shuffle boundary. Within the current
  // cycle each take is already unique, so a fresh one is always available.
  const {values,recent}=bag;
  let i=values.length-1;
  while(i>0&&recent.includes(values[i]))i--;
  const take=values[i];
  values[i]=values.at(-1);values.pop();
  recent.push(take);
  if(recent.length>Math.floor(n/2))recent.shift();
  return kind+':'+take
 }
}

// Cache choices, never audio buffers, on the identity of the event or
// frame array. Seeking and changing replay cameras must not draw again.
// Weak keys leave the solver data and the saved shot format untouched.
export function shotSounds(){
 const choices=new WeakMap();
 return (event,layer,choose)=>{
  if(!event)return choose();
  let layers=choices.get(event);
  if(!layers){layers=new Map();choices.set(event,layers)}
  if(!layers.has(layer))layers.set(layer,choose());
  return layers.get(layer)
 }
}

// Select on the immutable physics tape, not on the audio clock. A dense
// break can have 30 hits within 42 ms. Keep the first attack and the
// strongest seven that follow. Playback still visits them in tape order.
// Keep the original 42 ms groups even when a slow display batches multiple
// impacts, or a replay starts halfway through a group. -1 means inaudible.
const ordersByTape=new WeakMap();
export function hitOrder(events,event){
 if(!events||!event)return;
 let order=ordersByTape.get(events);
 if(!order){
  order=new Map();
  let start=-Infinity;
  const group=[];
  function finish(){
   if(group.length>8){
    const rest=group.slice(1).sort((a,b)=>b.v-a.v);
    for(let i=7;i<rest.length;i++)order.set(rest[i],-1)
   }
   let rank=0;
   for(const e of group)if(!order.has(e))order.set(e,rank++);
   group.length=0
  }
  for(const e of events){
   if(e.type!=='hit'&&e.t!=='hit')continue;
   if(!(e.v>0)){order.set(e,-1);continue}
   const at=e.t==='hit'?e.s/600:e.t;
   if(at>start+.042){finish();start=at}
   group.push(e)
  }
  finish();
  ordersByTape.set(events,order)
 }
 return order.get(event)
}
export function audibleHit(events,event){
 return hitOrder(events,event)!==-1
}

// Older world pocket events omit velocity. Both the live bridge and
// replay use the last moving segment, in local table units per second.
export function pocketSpeed(frames,e){
 if(e?.entrySpeed>0&&Number.isFinite(e.entrySpeed))return e.entrySpeed/10;
 if(e?.v>0&&Number.isFinite(e.v))return e.v/10;
 const end=Math.ceil(e?.s/10),k=e?.b*3;
 const a=frames?.[end-1],b=frames?.[end];
 if(!a?.[k+2]||!b?.[k+2])return 48;
 const v=Math.hypot(b[k]-a[k],b[k+1]-a[k+1])*(end===1?60:6);
 return Number.isFinite(v)&&v>0?v:48
}

// Replays may wrap from one camera to the next, pause, or seek. The cursor
// belongs to this viewing only. Skipping ahead must not play past contacts.
export function replayCursor(seek=false){
 // The moment menu converts ticks to seconds and back to frames.
 // Treat round-off at a boundary as the same instant, including on seek.
 const epsilon=1e-9;
 let previous=-1,cut=-1,next=0,tape;
 return (shot,t,emit)=>{
  const {world,events,frames}=shot;
  const take=shot.cut??0;
  const start=shot.reel?.begin??0;
  const when=e=>world?(e.bankTime??e.railTurn?.t??e.pocketTime??e.hitTime??e.s/10):e.t*60;
  if(tape!==frames||cut!==take||t+epsilon<previous){
   previous=seek?t:start-.001;cut=take;next=0;seek=false;tape=frames
  }
  const from=Math.max(previous,t-6);
  if(from<0&&t>=0)emit('cue',Math.max(.025,shot.power??.55)*155);
  while(next<events.length){
   const e=events[next],at=when(e);
   if(at>t+epsilon&&t<frames.length)break;
   next++;
   if(!(at>from+epsilon))continue;
   const raw=world?e.t:e.type;
   const type=raw==='pocket'?'pot':raw==='cush'?'rail':raw;
   if(!['rail','pot','hit','land'].includes(type))continue;
   if(type==='hit'&&!audibleHit(events,e))continue;
   const v=world?(type==='pot'?pocketSpeed(frames,e):e.v/10):e.v;
   if(v>0||type==='pot')emit(type,Math.max(.01,v||0),e)
  }
  previous=t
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
  // Some reactions have a long quiet lead. Keep 16 ms before onset,
  // with a short fade at the cut. Never trim a contact, ramp or rolling loop.
  let skip=0;
  if(s.name==='comic'||s.name==='stands'){
   const limit=Math.min(s.size,Math.round(s.rate*.45));
   for(let i=0;i<limit;i++){
    if(Math.abs(bytes.getInt16(44+2*(s.start+i),true))<328)continue;
    if(i>s.rate*.08)skip=i-Math.round(s.rate*.016);
    break
   }
  }
  const buffer=ctx.createBuffer(1,s.size-skip,s.rate),pcm=buffer.getChannelData(0);
  for(let i=0;i<pcm.length;i++)pcm[i]=bytes.getInt16(44+2*(s.start+skip+i),true)/32768;
  if(skip){pcm[0]=0;for(let i=1;i<64;i++)pcm[i]*=i/64}
  // Bound memory on phones even after long matches and repeated changes of venue.
  if(cache.size>=48)cache.delete(cache.keys().next().value);
  cache.set(id,buffer);
  return buffer
 }
 // A missing bank is a real choice: remember the fallback for this
 // event, and leave all unused recordings available to the next shot.
 function choose(pick,kind,energy){
  const bank=slot(kind+':0')?.name;
  return data.has(bank)?pick(kind,energy):null
 }
 return {warm,get,choose,loaded:name=>data.has(name)}
}
