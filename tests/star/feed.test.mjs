import test from 'node:test';
import assert from 'node:assert/strict';
import {handler} from '../../supabase/functions/star-aircraft/index.ts';

const origin='https://ojjuda.kr';
const headers={origin,apikey:'publishable'};
const query=(region='36/128',opts={})=>handler(new Request('https://example.org/star-aircraft?region='+region,{headers,...opts}));
test('별보기 민항기 중계는 앱 출처와 공개키를 확인하고, 정해진 구역만 요청한다',async t=>{
 globalThis.Deno={env:{get:k=>k==='SUPABASE_PUBLISHABLE_KEYS'?JSON.stringify({default:headers.apikey}):undefined}};
 t.after(()=>{delete globalThis.Deno;});
 t.mock.timers.enable({apis:['Date'],now:1797184322500});
 const requests=[];
 const a={flight:'KAL123',hex:'123abc',lat:36,lon:127,alt_geom:23000,seen_pos:0,privateField:'hidden'};
 t.mock.method(globalThis,'fetch',async (url,opt)=>{
  requests.push({url,opt});
  if(requests.length>1)return new Response(null,{status:429,headers:{'retry-after':'150'}});
  const ac=[a,...[{dbFlags:1},{dbFlags:4},{dbFlags:8},{mil:1},{on_ground:true},{alt_baro:'ground'},{seen_pos:32},{flight:'-'}].map(p=>({...a,...p}))];
  return Response.json({ac,now:Date.now()});
 });
 assert.equal((await query(undefined,{headers:{origin:'https://example.com'}})).status,403);
 assert.equal((await query(undefined,{headers:{origin}})).status,401);
 assert.equal((await query(undefined,{headers:{origin},method:'OPTIONS'})).status,204);
 assert.equal((await query(undefined,{method:'POST'})).status,405);
 for(const x of ['37.5/127.3','36/128/0','0/0&lat=42','36/128&region=0/0','00/00','92/128','36/184','36/128.0'])
  assert.equal((await query(x)).status,400);
 assert.equal(requests.length,0);
 const [r,r2]=await Promise.all([query(),query()]);
 assert.equal(r.status,200);assert.equal(r2.status,200);
 assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
 const body=await r.json();assert.equal(body.ac.length,1);
 assert.equal(body.ac[0].flight,'KAL123');assert.equal(body.ac[0].privateField,undefined);
 assert.equal((await query()).status,200);assert.equal(requests.length,1);
 assert.equal(requests[0].url,'https://api.adsb.lol/v2/point/36/128/250');
 assert.equal(requests[0].opt.headers.has('apikey'),false);
 t.mock.timers.tick(15000);
 const limited=await query();
 assert.equal(limited.status,429);assert.equal(limited.headers.get('Retry-After'),'150');
 t.mock.timers.tick(10000);
 assert.equal((await query('52/0')).headers.get('Retry-After'),'140');
 assert.equal(requests.length,2);
});
