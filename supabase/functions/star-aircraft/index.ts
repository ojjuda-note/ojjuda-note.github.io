// Public flight data only. Validate the project's publishable key in the handler.
// No user sessions, location storage or database access.
const origins=new Set(['https://ojjuda.kr','https://www.ojjuda.kr','https://ojjuda-note.github.io']);
const fields=['hex','flight','category','t','lat','lon','alt_baro','alt_geom','gs','track','geom_rate','baro_rate','seen_pos'];
type Feed={body:string,status:number,until:number};
const cache=new Map<string,Feed>();
const pending=new Map<string,Promise<Feed>>();
let cooldown=0;

function validRegion(region:string){
 const [lat,lon]=region.split('/').map(Number);
 return region===lat+'/'+lon && (lat%4===0||Math.abs(lat)===90) && lon%4===0
   && Math.abs(lat)<=90 && Math.abs(lon)<=180;
}
function civil(a:Record<string,any>){
 return a && !(a.dbFlags&13) && !a.mil && !a.on_ground && a.alt_baro!=='ground' &&
  !/^[BCD]|^A[67]/.test(a.category) && /^[a-f0-9]{6}$/i.test(a.hex) &&
  /^[A-Z]{3}\d[A-Z0-9]{0,4}$/i.test(String(a.flight??'').trim()) &&
  Number.isFinite(a.lat) && Number.isFinite(a.lon) && Number.isFinite(a.seen_pos) &&
  a.seen_pos>=0 && a.seen_pos<=30;
}
function limited():Feed{return {status:429,body:'{"error":"limited"}',until:cooldown};}
async function load(region:string):Promise<Feed>{
 const start=Date.now();
 const headers=new Headers({'User-Agent':'OjjudaStar/1.0 (https://ojjuda.kr/star/)'});
 const key=Deno.env.get('STAR_ADSB_API_KEY');
 if(key)headers.set('x-api-key',key);
 const res=await fetch('https://api.adsb.lol/v2/point/'+region+'/250',{
  headers,signal:AbortSignal.timeout(6000),redirect:'error'
 });
 if(!res.ok){
  await res.body?.cancel();
  if(res.status===429){
   const wait=res.headers.get('retry-after')||'';
   cooldown=Date.now()+Math.max(60,Number(wait)||(Date.parse(wait)-Date.now())/1000||3600)*1000;
   return limited();
  }
  console.warn('ADS-B HTTP',res.status);
  throw Error('upstream');
 }
 const data=await res.json(),rows=data.ac??data.aircraft;
 if(!Number.isFinite(data.now)||!Array.isArray(rows))throw Error('format');
 const ac=rows.filter(civil).map(a=>Object.fromEntries(fields.map(k=>[k,a[k]])));
 return {body:JSON.stringify({now:data.now,ac}),status:200,until:start+12000};
}
async function feed(region:string):Promise<Feed>{
 const cached=cache.get(region);
 if(cached&&cached.until>Date.now())return cached;
 if(cooldown>Date.now())return limited();
 const existing=pending.get(region);
 if(existing)return existing;
 if(pending.size>=8)return {body:'{"error":"busy"}',status:503,until:0};
 const task=load(region);
 pending.set(region,task);
 try{
  const result=await task;
  if(result.status===200){
   cache.delete(region);
   if(cache.size>=8)cache.delete(cache.keys().next().value!);
   cache.set(region,result);
  }
  return result;
 }finally{pending.delete(region);}
}
export async function handler(req:Request):Promise<Response>{
 const origin=req.headers.get('origin')||'';
 if(!origins.has(origin))return new Response(null,{status:403});
 const headers=new Headers({'Access-Control-Allow-Origin':origin,'Vary':'Origin',
  'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'apikey',
  'Access-Control-Expose-Headers':'Retry-After','Access-Control-Max-Age':'1800',
  'Content-Type':'application/json','Cache-Control':'no-store'});
 const reply=(status:number,body:string|null=null)=>new Response(body,{status,headers});
 if(req.method==='OPTIONS')return reply(204);
 if(req.method!=='GET')return reply(405);
 const expected=JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default;
 if(!expected||req.headers.get('apikey')!==expected)return reply(401);
 const url=new URL(req.url),region=url.searchParams.get('region')||'';
 if(!validRegion(region)||[...url.searchParams].length!==1)return reply(400);
 try{
  const result=await feed(region);
  if(result.status===429)headers.set('Retry-After',String(Math.max(1,Math.ceil((result.until-Date.now())/1000))));
  return reply(result.status,result.body);
 }catch{return reply(502,'{"error":"unavailable"}');}
}
if(typeof Deno!=='undefined')Deno.serve(handler);
