// No message text or coordinates are included in a Web Push request.
const project = Deno.env.get('SUPABASE_URL')!.replace(/\/$/, '');
function projectKey(collection: string, legacy: string): string {
  const named = JSON.parse(Deno.env.get(collection) || '{}');
  const key = named.default || Object.values(named)[0] || Deno.env.get(legacy);
  if (typeof key !== 'string' || !key) throw new Error('Missing function configuration');
  return key;
}
const apiKey = projectKey('SUPABASE_PUBLISHABLE_KEYS','SUPABASE_ANON_KEY');
const serverKey = projectKey('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY');
const allowedOrigins = new Set(['https://ojjuda.kr','https://www.ojjuda.kr','https://ojjuda-note.github.io']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
class Failure extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
function b64url(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function permittedEndpoint(value: unknown): URL {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\]/.test(value)) throw new Failure(400,'지원하지 않는 알림 주소예요.');
  let u: URL;
  try { u = new URL(value); } catch { throw new Failure(400,'올바른 알림 주소를 확인해 주세요.'); }
  const h = u.hostname;
  const known = h === 'fcm.googleapis.com' && /^\/(fcm\/send|wp)\/.+/.test(u.pathname)
    || (h === 'updates.push.services.mozilla.com' || h === 'push.services.mozilla.com') && /^\/wpush\/.+/.test(u.pathname)
    || (h === 'web.push.apple.com' || /^[a-z0-9-]+\.push\.apple\.com$/.test(h)) && u.pathname.length > 1
    || /^[a-z0-9-]+\.notify\.windows\.com$/.test(h) && /^\/w\//.test(u.pathname);
  if (u.protocol !== 'https:' || u.port || u.username || u.password || u.hash || !known) {
    throw new Failure(400,'이 브라우저의 알림 주소를 지원하지 않아요.');
  }
  return u;
}
type Body = Record<string, unknown>;
async function input(req: Request): Promise<Body> {
  const r = req.body?.getReader();
  if (!r) throw new Failure(400,'요청 내용을 확인해 주세요.');
  let size=0; const chunks: Uint8Array[]=[];
  for (;;) {
    const {value,done}=await r.read(); if (done) break;
    size+=value.length;
    if (size>8192) { await r.cancel(); throw new Failure(413,'요청이 너무 길어요.'); }
    chunks.push(value);
  }
  const bytes=new Uint8Array(size);
  let offset=0; for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  try {
    const out=JSON.parse(new TextDecoder().decode(bytes));
    if(out && typeof out==='object' && !Array.isArray(out))return out;
  } catch { /* Reject malformed input. */ }
  throw new Failure(400,'요청 내용을 확인해 주세요.');
}
async function authenticated(req: Request) {
  const authorization = req.headers.get('Authorization') || '';
  if (!/^Bearer [\w.-]+$/.test(authorization) || authorization.length>10000) throw new Failure(401,'로그인이 필요해요.');
  const res = await fetch(project+'/auth/v1/user',{headers:{apikey:apiKey,Authorization:authorization},signal:AbortSignal.timeout(7000)});
  if (!res.ok) throw new Failure(res.status>=500?503:401,'계정을 확인할 수 없어요.');
  const user = await res.json();
  let claims;
  try {
    const segment=authorization.slice(7).split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
    claims=JSON.parse(atob(segment));
  } catch {throw new Failure(401,'다시 로그인해 주세요.');}
  if (!uuid.test(user.id) || claims.sub !== user.id || claims.role!=='authenticated' ||
      !uuid.test(claims.session_id) || user.is_anonymous) throw new Failure(401,'다시 로그인해 주세요.');
  return {actor:user.id as string,login_id:claims.session_id as string};
}
async function rpc(name: string, data: Body) {
  const headers: Record<string,string> = {apikey:serverKey,'Content-Type':'application/json'};
  if(!serverKey.startsWith('sb_secret_'))headers.Authorization='Bearer '+serverKey;
  const r=await fetch(project+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(data),signal:AbortSignal.timeout(8000)});
  if(!r.ok) {
    // PostgREST response text can contain submitted parameters. Keep it off logs and clients.
    if(r.status===401||r.status===403)throw new Failure(403,'연결 상태를 다시 확인해 주세요.');
    if(r.status===400||r.status===409)throw new Failure(409,'기기 알림을 껐다가 다시 연결해 주세요.');
    throw new Failure(503,'알림 서비스에 연결할 수 없어요.');
  }
  return await r.json();
}
type KeyRecord = {publicKey:string; jwk:JsonWebKey};
let keysPending: Promise<KeyRecord>|undefined;
async function applicationKey(): Promise<KeyRecord> {
  keysPending ||= (async()=>{
    const stored=await rpc('doori_push_keys',{candidate:null});
    if(stored)return stored;
    const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const candidate={publicKey:b64url(await crypto.subtle.exportKey('raw',keys.publicKey)),
      jwk:await crypto.subtle.exportKey('jwk',keys.privateKey)};
    return await rpc('doori_push_keys',{candidate});
  })().catch(err=>{keysPending=undefined;throw err;});
  return await keysPending;
}
async function vapid(key: KeyRecord, audience: string): Promise<string> {
  const header=b64url(encoder.encode(JSON.stringify({alg:'ES256',typ:'JWT'})));
  const payload=b64url(encoder.encode(JSON.stringify({aud:audience,exp:Math.floor(Date.now()/1000)+3600,sub:'https://ojjuda.kr/doori/'})));
  const unsigned=header+'.'+payload;
  const jwtKey=await crypto.subtle.importKey('jwk',key.jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},jwtKey,encoder.encode(unsigned));
  return 'vapid t='+unsigned+'.'+b64url(signature)+', k='+key.publicKey;
}
async function handle(req: Request): Promise<Response> {
  const origin=req.headers.get('Origin');
  const headers: Record<string,string>={'Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin'};
  const result=(status:number, body:Body)=>new Response(JSON.stringify(body),{status,headers});
  if(origin&&!allowedOrigins.has(origin))return result(403,{error:'사용할 수 없는 출처예요.'});
  if(origin)headers['Access-Control-Allow-Origin']=origin;
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Headers':'Authorization, apikey, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Max-Age':'600'}});
  if(req.method!=='POST')return result(405,{error:'POST 요청을 사용해 주세요.'});
  try {
    const data=await input(req);
    const identity=await authenticated(req);
    const device=(operation:string,payload:Body)=>rpc('doori_push_device',{operation,...identity,payload});
    if(data.action==='publicKey')return result(200,{publicKey:(await applicationKey()).publicKey});
    if(data.action==='subscribe'||data.action==='unsubscribe'){
      const endpoint=permittedEndpoint(data.endpoint).href;
      if(data.action==='subscribe'&&(typeof data.pair_id!=='string'||!uuid.test(data.pair_id)))throw new Failure(400,'연인을 연결해 주세요.');
      await device(data.action,{pair_id:data.pair_id,endpoint});return result(200,{ok:true});
    }
    if(data.action!=='deliver'||typeof data.pair_id!=='string'||!uuid.test(data.pair_id)||typeof data.heart_id!=='string'||! /^[a-zA-Z0-9_-]{1,80}$/.test(data.heart_id)){
      throw new Failure(400,'요청 항목을 확인해 주세요.');
    }
    const payload={pair_id:data.pair_id,heart_id:data.heart_id};
    const list:string[]=await device('plan',payload);
    if(list.length){
      const key=await applicationKey();
      const attempts = await Promise.allSettled(list.slice(0,12).map(async deviceId=>{
        // Check current membership, consent, session and delivery uniqueness as close to dispatch as possible.
        const target={...payload,device_id:deviceId};
        const selected=await device('take',target);
        if(!selected)return;
        const endpoint=permittedEndpoint(selected);
        const token=await vapid(key,endpoint.origin);
        const r=await fetch(endpoint,{method:'POST',redirect:'error',headers:{
          Authorization:token,TTL:'60',Urgency:'normal'
        },body:new Uint8Array(0),signal:AbortSignal.timeout(7000)});
        await r.body?.cancel();
        if(r.status===404||r.status===410)await device('gone',target);
        else if(!r.ok)throw new Failure(503,'알림을 전달하지 못했어요.');
      }));
      if (attempts.some(a=>a.status==='rejected')) console.warn('A DOORI background push could not be delivered.');
    }
    return result(200,{ok:true});
  }catch(e){
    if(e instanceof Failure)return result(e.status,{error:e.message});
    return result(503,{error:'알림을 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요.'});
  }
}
Deno.serve(handle);
