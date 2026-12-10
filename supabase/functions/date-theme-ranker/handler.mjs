import {readProfile} from './profile.mjs';
import {packed} from './theme-vectors.mjs';

const origins=new Set(['https://ojjuda.kr','https://www.ojjuda.kr']);
const maxBytes=1024, minute=60000;
const vectors=Object.entries(packed).map(([id,bytes])=>{
  const vector=Int8Array.from(atob(bytes),char=>char.charCodeAt(0));
  return [id,vector,Math.hypot(...vector)];
});
function scoreThemes(embedding) {
  if ((!Array.isArray(embedding)&&!ArrayBuffer.isView(embedding)) || embedding.length!==384 ||
      !embedding.every(Number.isFinite)) throw Error('Invalid embedding');
  const queryNorm=Math.hypot(...embedding);
  if (!(queryNorm>0)) throw Error('Invalid embedding');
  const cosines=vectors.map(([id,vector,norm])=>{
    let product=0;
    for (let i=0;i<vector.length;i++) product+=embedding[i]*vector[i];
    return [id,product/(norm*queryNorm)];
  });
  const values=cosines.map(([,value])=>value);
  const high=Math.max(...values),low=Math.min(...values);
  // Rank against the fixed catalog so removing an unavailable theme cannot change the other scores.
  return Object.fromEntries(cosines.map(([id,value])=>[id,high===low?0.5:Math.round(1000*(value-low)/(high-low))/1000]));
}
async function readJson(request) {
  if (!request.headers.get('content-type')?.match(/^application\/json(?:\s*;|$)/i) ||
      Number(request.headers.get('content-length'))>maxBytes || !request.body) throw Error('Invalid body');
  const reader=request.body.getReader(),parts=[];
  let received=0;
  try {
    for (;;) {
      const {value,done}=await reader.read();
      if (done) break;
      received+=value.byteLength;
      if (received>maxBytes) {await reader.cancel();throw Error('Invalid body');}
      parts.push(value);
    }
  } finally {reader.releaseLock();}
  const bytes=new Uint8Array(received);
  let offset=0;
  for (const part of parts) {bytes.set(part,offset);offset+=part.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
export function configuredKeys(raw) {
  try {
    const keys=JSON.parse(raw);
    if (!keys || typeof keys!=='object' || Array.isArray(keys)) return [];
    return Object.values(keys).filter(k=>typeof k==='string'&&/^sb_publishable_[A-Za-z0-9_-]{1,240}$/.test(k));
  } catch {return [];}
}
function withDeadline(work,ms) {
  let timeout;
  const dead=new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('deadline')),ms);});
  return Promise.race([work,dead]).finally(()=>clearTimeout(timeout));
}
export function createHandler({embed,publicKeys,now=Date.now,inferenceTimeoutMs=4000}) {
  const cache=new Map(), pending=new Map();
  let start=0, calls=0, retryAt=0;
  function scores(query) {
    if (cache.has(query)) return cache.get(query);
    if (pending.has(query)) return pending.get(query);
    const at=now();
    if (at<retryAt) return null;
    if (!start||at-start>=minute) {start=at;calls=0;}
    if (calls>=20 || pending.size>=2) return false;
    calls++;
    const work=Promise.resolve().then(()=>embed(query)).then(scoreThemes).then(result=>{
      if (cache.size>=256) cache.delete(cache.keys().next().value);
      cache.set(query,result);
      return result;
    }).catch(error=>{retryAt=now()+15000;throw error;}).finally(()=>pending.delete(query));
    // Keep the concurrency slot until inference really ends, even if a requesting client times out.
    pending.set(query,work);
    return work;
  }
  return async function handle(request) {
    const origin=request.headers.get('origin');
    const headers={'Cache-Control':'no-store','Vary':'Origin','Content-Type':'application/json'};
    const response=(status,body,extra)=>new Response(body?JSON.stringify(body):null,{status,headers:{...headers,...extra}});
    if (origin && !origins.has(origin)) return response(403,{error:'origin'});
    if (origin) headers['Access-Control-Allow-Origin']=origin;
    if (request.method==='OPTIONS') return response(204,null,{'Access-Control-Allow-Headers':'apikey, content-type',
      'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Max-Age':'86400'});
    if (request.method!=='POST') return response(405,{error:'method'},{Allow:'POST, OPTIONS'});
    if (!publicKeys.includes(request.headers.get('apikey'))) return response(401,{error:'apikey'});
    if (new URL(request.url).search) return response(400,{error:'invalid_input'});
    let profile;
    try {profile=readProfile(await readJson(request));} catch {profile=null;}
    if (!profile) return response(400,{error:'invalid_input'});
    const work=scores(profile.query);
    if (work===false) return response(429,{error:'busy'},{'Retry-After':'60'});
    try {
      if (!work) throw Error('backoff');
      const result=await withDeadline(work,inferenceTimeoutMs);
      return response(200,{scores:Object.fromEntries(profile.ids.map(id=>[id,result[id]])),model:'gte-small'});
    } catch {return response(503,{error:'model_unavailable'},{'Retry-After':'15'});}
  };
}
