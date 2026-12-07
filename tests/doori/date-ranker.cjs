const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {createClient,RANKED_THEMES}=require('../../features/doori/date-ranker.js');
const {THEMES}=require('../../features/doori/date-themes.js');
const core=import('../../supabase/functions/date-theme-ranker/handler.mjs');
const profile=import('../../supabase/functions/date-theme-ranker/profile.mjs');
const snapshot=import('../../supabase/functions/date-theme-ranker/theme-vectors.mjs');
const origin='https://ojjuda.kr',key='sb_publishable_fixture';
const options={theme:'auto',transport:'walk',pace:'normal',budget:'any',startTime:'12:00',endTime:'16:00',
  conditions:['fair'],availableThemes:['healing','art']};
function request(optionsOverride={},http={}) {
  return new Request('https://test.invalid/',{method:'POST',body:JSON.stringify({...options,...optionsOverride}),
    headers:{origin,apikey:key,'content-type':'application/json'},...http});
}
async function setup(extra={}) {
  const {createHandler}=await core;
  const {packed}=await snapshot;
  const signed=id=>Array.from(Buffer.from(packed[id],'base64'),v=>v>127?v-256:v);
  const calls=[];
  const handle=createHandler({publicKeys:[key],embed:async text=>{
    calls.push(text);return signed(text.includes('rainy-day')?'art':'healing');
  },...extra});
  return {handle,calls};
}
test('snapshot covers each theme and embeds its current English description',async()=>{
  const {descriptionDigest,packed}=await snapshot,{descriptions}=await profile;
  assert.deepEqual(Object.keys(descriptions),Object.keys(packed));
  assert.deepEqual(RANKED_THEMES,Object.keys(descriptions));
  assert.deepEqual(THEMES.map(theme=>theme.id),RANKED_THEMES);
  assert.equal(createHash('sha256').update(JSON.stringify(descriptions)).digest('hex'),descriptionDigest);
  for(const v of Object.values(packed))assert.equal(Buffer.from(v,'base64').length,384);
});
test('compares real candidate ids and shares one inference across equivalent times and subsets',async()=>{
  const {handle,calls}=await setup();
  const first=await (await handle(request())).json();
  assert.equal(first.model,'gte-small');
  assert.equal(first.scores.healing,1);
  assert.ok(first.scores.art<first.scores.healing);
  const second=await (await handle(request({availableThemes:['art'],conditions:['fair','fair'],startTime:'12:15'}))).json();
  assert.deepEqual(second.scores,{art:first.scores.art});
  assert.equal(calls.length,1);
  const rain=await (await handle(request({conditions:['rain']}))).json();
  assert.equal(rain.scores.art,1);
  assert.equal(calls.length,2);
});
test('rejects unsupported input and credentials before any model work',async()=>{
  const {handle,calls}=await setup();
  for(const invalid of [{city:'서울'},{likes:['fishing']},{avoids:['hiking']},{theme:'__proto__'},{transport:'taxi'},{pace:'race'},{budget:'private text'},
    {conditions:['raw weather']},{availableThemes:[]},{availableThemes:['healing','healing']},{endTime:'12:30'},
    {startTime:'24:59'},{x:'x'.repeat(2000)}])assert.equal((await handle(request(invalid))).status,400);
  assert.equal((await handle(request({},{headers:{origin,apikey:'invalid'}}))).status,401);
  assert.equal((await handle(request({},{headers:{origin:'https://invalid.example',apikey:key}}))).status,403);
  assert.equal(calls.length,0);
  const {configuredKeys}=await core;
  assert.deepEqual(configuredKeys(JSON.stringify({default:key,old:'eyJfixture',private:'sb_secret_fixture'})),[key]);
  assert.deepEqual(configuredKeys('bad'),[]);
});
test('provider failures back off and hanging inferences retain their concurrency slots',async()=>{
  let tries=0;
  const {handle}=await setup({embed:()=>{tries++;throw Error('offline');}});
  assert.equal((await handle(request())).status,503);
  assert.equal((await handle(request({conditions:['rain']}))).status,503);
  assert.equal(tries,1);
  const blocked=await setup({embed:()=>new Promise(()=>{}),inferenceTimeoutMs:10});
  const [a,b]=await Promise.all([blocked.handle(request()),blocked.handle(request({conditions:['rain']}))]);
  assert.equal(a.status,503);assert.equal(b.status,503);
  assert.equal((await blocked.handle(request({conditions:['snow']}))).status,429);
});
test('browser projects only allowed profile fields and caches complete successful scores',async()=>{
  const {handle}=await setup(),sent=[];
  const client=createClient({key:()=>key,request:async(url,init)=>{
    sent.push([url,init]);return handle(new Request(url,init));
  }});
  const input={...options,conditions:['rain','weather_with_private_value'],availableThemes:['art','healing','private_name'],
    userId:'private_id',origin:{lat:37.5,lng:126.9},requiredPlaceId:'member_restaurant',likes:['fishing'],avoids:['hiking']};
  const result=await client.rank(input);
  assert.equal(result.model,'gte-small');assert.equal(result.scores.art,1);
  assert.equal(sent.length,1);
  const [url,init]=sent[0];
  assert.equal(new URL(url).pathname,'/functions/v1/date-theme-ranker');
  assert.deepEqual(init.headers,{'Content-Type':'application/json',apikey:key});
  assert.equal(init.credentials,'omit');assert.equal(init.referrerPolicy,'no-referrer');
  assert.deepEqual(JSON.parse(init.body),{...options,conditions:['rain']});
  assert.deepEqual(await client.rank(input),result);assert.equal(sent.length,1);
});
test('selected activities reach inference and distinct interests use distinct cached queries',async()=>{
  const {handle,calls}=await setup();
  const client=createClient({key:()=>key,request:(url,init)=>handle(new Request(url,init))});
  await client.rank({...options,likedActivities:['bowling','art','not-a-supported-activity']});
  await client.rank({...options,likedActivities:['hiking']});
  assert.equal(calls.length,2);
  assert.match(calls[0],/Favorite date activities: bowling, museums and art exhibitions/);
  assert.doesNotMatch(calls[0],/not-a-supported/);
  assert.match(calls[1],/Favorite date activities: hiking mountain trails/);
});

test('server and browser rank the two outdoor themes and only return available candidates',async()=>{
  const {packed}=await snapshot, {createHandler}=await core;
  const handle=createHandler({publicKeys:[key],embed:async text=>{
    const theme=text.includes('Cast a line')?'fishing':'hiking';
    return new Int8Array(Buffer.from(packed[theme],'base64'));
  }});
  const client=createClient({key:()=>key,request:(url,init)=>handle(new Request(url,init))});
  for(const theme of ['fishing','hiking']){
    const result=await client.rank({...options,theme,availableThemes:['fishing','hiking']});
    assert.deepEqual(Object.keys(result.scores),['fishing','hiking']);
    assert.equal(result.scores[theme],1);
    assert(result.scores[theme==='fishing'?'hiking':'fishing']<1);
  }
});
test('browser returns null on cancellation, deadline, missing candidates and malformed model answers',async()=>{
  let count=0;
  const hung=createClient({key:()=>key,request:()=>{count++;return new Promise(()=>{});},timeoutMs:10});
  const controller=new AbortController();
  const job=hung.rank(options,{signal:controller.signal});controller.abort();
  assert.equal(await job,null);
  assert.equal(await hung.rank(options),null);
  assert.equal(await hung.rank({...options,availableThemes:[]}),null);
  assert.equal(count,2);
  const invalid=createClient({key:()=>key,request:async()=>Response.json({model:'gte-small',scores:{art:3}})});
  assert.equal(await invalid.rank(options),null);
});
test('caps unique model work per minute while serving cached results and recovering automatically',async()=>{
  let tick=1;
  const {handle}=await setup({now:()=>tick});
  const inputs=[];
  for(const theme of ['auto','healing','art','craft','drive','night','foodie']){
    for(const transport of ['walk','traffic','car'])inputs.push({theme,transport});
  }
  for(const input of inputs.slice(0,20))assert.equal((await handle(request(input))).status,200);
  assert.equal((await handle(request(inputs[20]))).status,429);
  assert.equal((await handle(request(inputs[0]))).status,200);
  tick+=60001;
  assert.equal((await handle(request(inputs[20]))).status,200);
});
test('overlapping equivalent requests share inference and invalid vector never produces a score',async()=>{
  let finish,calls=0;
  const {handle}=await setup({embed:()=>{calls++;return new Promise(resolve=>{finish=resolve;});}});
  const one=handle(request()),two=handle(request({availableThemes:['art']}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,1);finish(new Array(384).fill(NaN));
  assert.deepEqual((await Promise.all([one,two])).map(r=>r.status),[503,503]);
});
