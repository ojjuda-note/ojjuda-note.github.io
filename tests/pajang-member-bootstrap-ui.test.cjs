const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {JSDOM}=require('jsdom');

const source=fs.readFileSync(path.join(__dirname,'../features/pajang/member.mjs'),'utf8');
const unavailable={error:{code:'42501',message:'member_unavailable'}};
const unjoined={error:{code:'42501',message:'먼저 파장에 참여해 주세요.'}};
const admitted={data:{authenticated:true,me:{id:'person-one'}}};
const member={id:'account-one',is_anonymous:false,user_metadata:{nickname:' 가입한 회원 '}};
const turn=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(t,respond){
  const dom=new JSDOM('<main id="gate"></main><main id="welcome" hidden></main><main id="station" hidden></main>',{
    url:'https://ojjuda.kr/pajang/',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window,state={session:{user:member,access_token:'account-one-token'},calls:[],profileReads:[],profileResponse:{data:null},warmed:0,rendered:0};
  const db={auth:{
    getSession:async()=>({data:{session:state.session}}),
    getUser:async()=>({data:{user:member}}),
    onAuthStateChange:fn=>{state.onAuth=fn;return {data:{subscription:{unsubscribe(){}}}};},
  },from(table){
    assert.equal(table,'profiles');const lookup={table,headers:{}};
    return {select(columns){assert.equal(columns,'id');return this;},eq(column,id){lookup[column]=id;return this;},
      maybeSingle(){return this;},setHeader(key,value){lookup.headers[key]=value;return this;},then(resolve,reject){
        state.profileReads.push(lookup);return Promise.resolve(state.profileResponse).then(resolve,reject);
      }};
  },rpc(name,args){
    const headers={};state.onCreate?.(name,args);
    return {setHeader(key,value){headers[key]=value;return this;},then(resolve,reject){
      const call={name,args,headers};state.calls.push(call);
      return Promise.resolve(respond(call,state)).then(resolve,reject);
    }};
  }};
  w.OjjudaGetClient=async()=>db;
  const api=vm.runInContext(source.replace(/^export /gm,'')+';({requireMember,sameMember})',dom.getInternalVMContext());
  return {w,db,state,api,run:()=>api.requireMember('state',()=>state.warmed++,()=>state.rendered++),
    gate:()=>w.document.querySelector('#gate').textContent};
}

test('existing healthy members read once and never run profile preparation',async t=>{
  const f=fixture(t,()=>admitted);
  assert.equal((await f.run()).me.id,'person-one');
  assert.deepEqual(f.state.calls.map(x=>x.name),['pajang_member']);
  assert.equal(f.state.profileReads.length,0);
  assert.equal(f.state.warmed,1);assert.equal(f.state.rendered,1);
});

test('a verified adult with a missing common profile prepares it once and retries the same account',async t=>{
  let reads=0;
  const f=fixture(t,call=>call.name==='ensure_member_for_note'?{data:true}:++reads===1?unavailable:admitted);
  assert.equal((await f.run())?.me.id,'person-one');
  assert.deepEqual(f.state.calls.map(x=>x.name),['pajang_member','ensure_member_for_note','pajang_member']);
  assert.deepEqual(JSON.parse(JSON.stringify(f.state.calls[1].args)),{p_nickname:'가입한 회원'});
  assert.equal(f.state.calls[1].headers.Authorization,'Bearer account-one-token');
  assert.equal(f.state.calls[2].headers.Authorization,'Bearer account-one-token');
  assert.equal(f.state.profileReads.length,1);assert.equal(f.state.profileReads[0].id,member.id);
  assert.equal(f.state.profileReads[0].headers.Authorization,'Bearer account-one-token');
  assert.equal(await f.api.sameMember(f.db),true);
  assert.equal(f.state.warmed,1);assert.equal(f.state.rendered,1);
});

test('preparing a common profile still leaves a first Pajang visit at the explicit consent form',async t=>{
  let reads=0;
  const f=fixture(t,call=>call.name==='ensure_member_for_note'?{data:true}:
    call.args.p_action==='entry'?{data:{joined:false}}:++reads===1?unavailable:unjoined);
  assert.equal((await f.run())?.joined,false);
  assert.deepEqual(f.state.calls.map(x=>x.name==='pajang_member'?x.args.p_action:x.name),
    ['state','ensure_member_for_note','state','entry']);
  assert.equal(f.state.calls.some(x=>x.args.p_action==='participate'),false);
  assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
});

test('a failed or still-restricted preparation cannot admit or endlessly retry the account',async t=>{
  for(const repaired of [{data:false},{error:{code:'42501',message:'member_unavailable'}},{data:true}]){
    const f=fixture(t,call=>call.name==='ensure_member_for_note'?repaired:unavailable);
    assert.equal(await f.run(),undefined);
    assert.equal(f.state.calls.filter(x=>x.name==='ensure_member_for_note').length,1);
    assert.ok(f.state.calls.length<=3);
    assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
    assert.equal(await f.api.sameMember(f.db),false);
    assert.doesNotMatch(f.gate(),/19세|member_unavailable/);
  }
});

test('real age denials and unrelated permission errors never start profile preparation',async t=>{
  for(const message of ['파장은 만 19세 이상 회원만 이용할 수 있어요.','permission denied for schema pajang_private']){
    const f=fixture(t,()=>({error:{code:'42501',message}}));
    assert.equal(await f.run(),undefined);
    assert.deepEqual(f.state.calls.map(x=>x.name),['pajang_member']);
    assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
    assert.equal(await f.api.sameMember(f.db),false);
  }
});

test('an existing or unreadable profile is never treated as a missing signup row',async t=>{
  for(const profileResponse of [{data:{id:member.id}},{error:{code:'42501',message:'permission denied for table profiles'}},{data:undefined}]){
    const f=fixture(t,()=>unavailable);f.state.profileResponse=profileResponse;
    assert.equal(await f.run(),undefined);
    assert.equal(f.state.profileReads.length,1);
    assert.deepEqual(f.state.calls.map(x=>x.name),['pajang_member']);
    assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
  }
});

test('an identity mismatch is rejected before any profile preparation write',async t=>{
  const f=fixture(t,()=>unavailable);
  f.db.auth.getUser=async()=>({data:{user:{...member,id:'different-account'}}});
  assert.equal(await f.run(),undefined);
  assert.deepEqual(f.state.calls.map(x=>x.name),['pajang_member']);
});

test('an account change before preparation prevents the write',async t=>{
  let reads=0,release;
  const f=fixture(t,()=>unavailable);
  f.db.auth.getSession=async()=>++reads===1?{data:{session:f.state.session}}:new Promise(resolve=>{release=resolve;});
  const pending=f.run();await turn();
  assert.ok(release,'recovery rechecks the account immediately before preparing it');
  f.state.session={user:{id:'other-account'},access_token:'other-token'};
  release({data:{session:f.state.session}});
  assert.equal(await pending,undefined);
  assert.deepEqual(f.state.calls.map(x=>x.name),['pajang_member']);
});

test('an account switch while creating the repair request keeps its JWT pinned and cannot render stale data',async t=>{
  const f=fixture(t,call=>call.name==='ensure_member_for_note'?{data:true}:unavailable);
  f.state.onCreate=name=>{if(name==='ensure_member_for_note')f.state.session={user:{id:'other-account'},access_token:'other-token'};};
  assert.equal(await f.run(),undefined);
  const write=f.state.calls.find(x=>x.name==='ensure_member_for_note');
  assert.equal(write?.headers.Authorization,'Bearer account-one-token');
  assert.equal(f.state.calls.filter(x=>x.name==='pajang_member').length,1);
  assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
});

test('leaving during profile preparation ignores the response and never mounts the departed screen',async t=>{
  let release;
  const f=fixture(t,call=>call.name==='ensure_member_for_note'?new Promise(resolve=>{release=resolve;}):unavailable);
  const pending=f.run();await turn();assert.ok(release);
  f.w.dispatchEvent(new f.w.Event('pagehide'));
  release({data:true});
  assert.equal(await pending,undefined);
  assert.equal(f.state.calls.filter(x=>x.name==='pajang_member').length,1);
  assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
});
