const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {stripTypeScriptTypes} = require('node:module');

const source = stripTypeScriptTypes(fs.readFileSync(path.join(__dirname,'../supabase/functions/ojjuda-push/index.ts'),'utf8')
  .replace(/^import webpush[^\n]+\n/,''),{mode:'transform'});
const card = '11111111-2222-4333-8444-555555555555';
function fixture({valid=true,apps=['park']}={}) {
  let handler; const sent=[];
  const json = value => new Response(JSON.stringify(value),{status:200});
  vm.runInNewContext(source,{
    Deno:{env:{get:key=>({SUPABASE_URL:'https://project.invalid',SUPABASE_ANON_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'server'})[key]},
      serve:fn=>{handler=fn;}},
    webpush:{setVapidDetails(){},async sendNotification(target,payload){sent.push(JSON.parse(payload));}},
    Request,Response,AbortSignal,Uint8Array,ArrayBuffer,URL,btoa,
    fetch:async(url,options)=>{
      if(url.endsWith('/ojjuda_push_verify_webhook'))return json(valid);
      if(url.endsWith('/ojjuda_push_keys'))return json({publicKey:'fixture',jwk:{d:'fixture'}});
      if(url.endsWith('/ojjuda_push_device'))return json(apps.map(app=>({app,endpoint:'https://push.invalid/'+app,p256dh:'fixture',auth:'fixture'})));
      throw new Error('Unexpected request '+url);
    }
  });
  const send = data => handler(new Request('https://edge.invalid/ojjuda-push',{
    method:'POST',headers:{'content-type':'application/json','x-ojjuda-webhook':'fixture'},
    body:JSON.stringify({action:'notifyUser',kind:'reply',card_id:card,...data})
  }));
  return {send,sent};
}

test('authenticated card pushes open the card and preserve other app destinations',async()=>{
  const f=fixture({apps:['park','agit','pajang']});
  assert.equal((await f.send({})).status,200);
  assert.deepEqual(f.sent.map(item=>item.url),[
    'https://ojjuda.kr/park/?card='+card,'https://ojjuda.kr/world.html','https://ojjuda.kr/features/pajang/'
  ]);
  assert.ok(f.sent.every(item=>!Object.keys(item).some(key=>['lat','lon','card_body'].includes(key))));
  const like=fixture(); await like.send({kind:'like',card_id:card.toUpperCase()});
  assert.equal(like.sent[0].url,'https://ojjuda.kr/park/?card='+card);
});

test('invalid IDs, unrelated events and broadcasts cannot inject a card destination',async()=>{
  for(const data of [{card_id:'https://evil.invalid/'},{card_id:card+'&token=secret'},{card_id:null},{card_id:{id:card}},
    {kind:'daily_update'},{action:'broadcastApp',app:'park'}]) {
    const f=fixture();assert.equal((await f.send(data)).status,200);
    assert.equal(f.sent[0].url,'https://ojjuda.kr/park/');
  }
  const f=fixture({valid:false});
  assert.equal((await f.send({})).status,403);
  assert.equal(f.sent.length,0);
});
