const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../features/pajang/member.mjs'), 'utf8');
const adult = {id:'member',is_anonymous:false};
const accepted = {data:{joined:true,body:'보호되는 답변'}};

function fixture(t, rpc, getUser = async () => ({data:{user:adult}})) {
  const dom = new JSDOM('<main id="gate"></main><main id="welcome" hidden></main><main id="station" hidden></main>',
    {url:'https://ojjuda.kr/features/pajang/station.html?tab=inbox',runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window;
  const db = {
    auth:{
      getSession: async () => ({data:{session:{user:adult,access_token:'member-fixture-token'}}}),
      getUser,
      onAuthStateChange: () => ({data:{subscription:{unsubscribe(){}}}})
    },
    rpc,
    from:()=>({select(){return this;},eq(){return this;},maybeSingle(){return this;},
      setHeader:async()=>({data:{id:adult.id}})})
  };
  w.OjjudaGetClient = async () => db;
  const {sameMember,requireMember,call} = vm.runInContext(
    source.replace(/^export /gm,'') + '\n;({sameMember,requireMember,call})', dom.getInternalVMContext());
  return {w,db,requireMember,call,verified:() => sameMember(db)};
}

test('registered youth denied by the server cannot warm or mount Pajang member content',async t=>{
  const app=fixture(t,async () => ({error:{code:'42501',message:'파장은 성인 회원만 이용할 수 있어요.'}}));
  let warmed=0,rendered=0;
  assert.equal(await app.requireMember('state',()=>warmed++,()=>rendered++),undefined);
  assert.equal(await app.verified(),false);
  assert.equal(warmed,0);
  assert.equal(rendered,0);
  assert.equal(app.w.document.querySelector('#station').hidden,true);
  assert.match(app.w.document.querySelector('#gate').textContent,/19세가 되는 해의 1월 1일/);
});

test('account and database permission failures do not falsely classify adults as underage',async t=>{
  for(const message of ['member_unavailable','permission denied for schema pajang_private','permission denied for function member_payload']){
    const app=fixture(t,async()=>({error:{code:'42501',message}}));
    let warmed=0,rendered=0;
    assert.equal(await app.requireMember('state',()=>warmed++,()=>rendered++),undefined);
    assert.equal(await app.verified(),false);
    assert.equal(warmed,0);assert.equal(rendered,0);
    const gate=app.w.document.querySelector('#gate');
    assert.doesNotMatch(gate.textContent,/19세|이 계정은 파장을 이용할 수 없어요/);
    assert.doesNotMatch(gate.textContent,/pajang_private|member_payload|member_unavailable/);
    assert.match(gate.textContent,/회원 정보.*확인하지 못/);
    assert.equal(app.w.document.querySelector('#station').hidden,true);
  }
});

test('a server sign-in failure offers authentication without an age rejection',async t=>{
  const app=fixture(t,async()=>({error:{code:'42501',message:'sign_in_required'}}));
  assert.equal(await app.requireMember('state'),undefined);
  const gate=app.w.document.querySelector('#gate');
  assert.ok(gate.querySelector('[data-guest-account]'));
  assert.match(gate.textContent,/로그인/);assert.doesNotMatch(gate.textContent,/19세/);
  assert.equal(await app.verified(),false);
});

test('adult data waits for the same server-confirmed identity, including on a deep link',async t=>{
  let resolveIdentity;
  const app=fixture(t,async () => accepted,()=>new Promise(resolve=>{resolveIdentity=resolve;}));
  let warmed=0,rendered=0;
  const loading=app.requireMember('state',()=>warmed++,()=>rendered++);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(warmed,0);
  assert.equal(rendered,0);
  resolveIdentity({data:{user:{...adult,id:'other-account'}}});
  assert.equal(await loading,undefined);
  assert.equal(await app.verified(),false);
  assert.equal(warmed,0);
  assert.equal(rendered,0);
});

test('going back hides adult content before a cached document is restored',async t=>{
  const app=fixture(t,async () => accepted);
  assert.equal((await app.requireMember()).joined,true);
  assert.equal(await app.verified(),true);
  app.w.document.querySelector('#station').hidden=false;
  const pagehide=new app.w.Event('pagehide');
  Object.defineProperty(pagehide,'persisted',{value:true});
  app.w.dispatchEvent(pagehide);
  assert.equal(app.w.document.querySelector('#station').hidden,true);
  assert.equal(await app.verified(),false);
});

test('old answered-round hint only admits an unjoined account after a fresh successful entry check',async t=>{
  const missing={error:{code:'42501',message:'먼저 파장에 참여해 주세요.'}};
  const calls=[];
  const app=fixture(t,async (name,args)=>{
    calls.push(args.p_action);
    return args.p_action==='state'?missing:{data:{joined:false}};
  });
  assert.equal((await app.requireMember('state')).joined,false);
  assert.equal(await app.verified(),true);
  assert.deepEqual(calls,['state','entry']);
});

test('temporary account lookup failures do not present the signed-out entrance', async t => {
  const error = {status:503, message:'Service unavailable'};
  for (const stage of ['session', 'user']) {
    const app = fixture(t, async () => accepted);
    if (stage === 'session') app.db.auth.getSession = async () => ({data:{session:null}, error});
    else app.db.auth.getUser = async () => ({data:{user:null}, error});
    assert.equal(await app.requireMember(), undefined);
    const gate = app.w.document.querySelector('#gate');
    assert.equal(gate.querySelector('[data-guest-account]'), null);
    assert.match(gate.textContent, /다시/);
    assert.equal(app.w.document.querySelector('#station').hidden, true);
  }
});

test('participation pins the verified account token if Auth changes as the request is created',async t=>{
  let session={access_token:'first-account-fixture-token',user:adult};
  const writes=[];
  const app=fixture(t,(_name,args)=>{
    if(args.p_action!=='participate')return Promise.resolve(accepted);
    const headers={};
    session={access_token:'other-account-fixture-token',user:{id:'other-account'}};
    return {setHeader(key,value){headers[key]=value;return this;},then(resolve,reject){
      writes.push({headers,...args});
      return Promise.resolve({data:{authenticated:true,me:{id:'first-profile'}}}).then(resolve,reject);
    }};
  });
  app.db.auth.getSession=async()=>({data:{session}});
  await app.requireMember('entry');
  const profile={name:'회원',consent:true};
  const saved=await app.call('participate',profile);
  assert.equal(writes.length,1);
  assert.equal(writes[0].headers.Authorization,'Bearer first-account-fixture-token');
  assert.equal(writes[0].p_data,profile);
  assert.equal(saved.me.id,'first-profile');
  assert.equal(await app.verified(),false,'the old response cannot enter the new account screen');
});

test('participation refuses an account switch while obtaining the client or session',async t=>{
  for(const boundary of ['client','session']){
    let resolve,writes=0,session={access_token:'verified-fixture-token',user:adult};
    const app=fixture(t,(_name,args)=>{
      if(args.p_action==='participate')writes++;
      return Promise.resolve(accepted);
    });
    app.db.auth.getSession=async()=>({data:{session}});
    await app.requireMember('entry');
    if(boundary==='client')app.w.OjjudaGetClient=()=>new Promise(done=>{resolve=done;});
    else app.db.auth.getSession=()=>new Promise(done=>{resolve=done;});
    const pending=app.call('participate',{consent:true});
    await new Promise(done=>setImmediate(done));
    session={access_token:'changed-fixture-token',user:{id:'other-account'}};
    resolve(boundary==='client'?app.db:{data:{session}});
    await assert.rejects(pending,{code:'account_changed'});
    assert.equal(writes,0);
  }
});

test('missing identity collects only missing Pajang fields and keeps the adult bundle blocked',async t=>{
  const denied={error:{code:'42501',message:'파장은 성인 회원만 이용할 수 있어요.'}};
  for(const identity of [null,{birth_date:null,gender:null},{birth_date:'1990-01-01',gender:null},{birth_date:null,gender:'female'}]){
    const writes=[];
    const app=fixture(t,(name,args)=>{
      if(name==='get_my_member_identity')return Promise.resolve({data:identity});
      if(name==='complete_my_member_identity')return {setHeader(k,v){writes.push({args,k,v});return Promise.resolve({error:{message:'fixture denied'}});}};
      return Promise.resolve(denied);
    });
    let warmed=0,rendered=0;
    assert.equal(await app.requireMember('entry',()=>warmed++,()=>rendered++),undefined);
    const form=app.w.document.querySelector('[data-pajang-identity-completion]');
    assert.ok(form);assert.equal(Boolean(form.querySelector('[name=birth_date]')), !identity?.birth_date);
    assert.equal(Boolean(form.querySelector('[name=gender]')), !identity?.gender);
    assert.equal(form.querySelector('input[type=tel]'),null);
    if(form.elements.birth_date)form.elements.birth_date.value='1990-01-01';
    if(form.elements.gender)form.elements.gender.value='female';
    form.querySelector('input[type=checkbox]').checked=true;
    form.dispatchEvent(new app.w.Event('submit',{cancelable:true}));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.length,1);assert.equal(writes[0].args.p_phone,null);
    assert.equal(writes[0].args.p_birth_six,identity?.birth_date?null:'1990-01-01');
    assert.equal(writes[0].args.p_gender_code,identity?.gender?null:'female');
    assert.equal(writes[0].k,'Authorization');assert.equal(writes[0].v,'Bearer member-fixture-token');
    assert.equal(warmed,0);assert.equal(rendered,0);assert.equal(await app.verified(),false);
  }
});
