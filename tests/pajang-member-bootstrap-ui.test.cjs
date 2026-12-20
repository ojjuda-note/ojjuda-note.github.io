const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {JSDOM,VirtualConsole}=require('jsdom');

const source=fs.readFileSync(path.join(__dirname,'../features/pajang/member.mjs'),'utf8');
const unavailable={error:{code:'42501',message:'member_unavailable'}};
const unjoined={error:{code:'42501',message:'먼저 파장에 참여해 주세요.'}};
const admitted={data:{authenticated:true,me:{id:'person-one'}}};
const member={id:'account-one',is_anonymous:false,user_metadata:{nickname:' 가입한 회원 '}};
const turn=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(t,respond){
  const dom=new JSDOM('<main id="gate"></main><main id="welcome" hidden></main><main id="station" hidden></main>',{
    url:'https://ojjuda.kr/pajang/',runScripts:'outside-only',virtualConsole:new VirtualConsole()});
  t.after(()=>dom.window.close());
  const w=dom.window,state={session:{user:member,access_token:'account-one-token'},user:member,calls:[],profileReads:[],profileResponse:{data:null},warmed:0,rendered:0};
  const db={auth:{
    getSession:async()=>({data:{session:state.session}}),
    getUser:async()=>({data:{user:state.user}}),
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
    const ageDenied=message.startsWith('파장은');
    const f=fixture(t,call=>call.name==='get_my_member_identity'
      ?{data:{birth_date:'2010-01-01',gender:'female'}}
      :{error:{code:'42501',message}});
    assert.equal(await f.run(),undefined);
    assert.deepEqual(f.state.calls.map(x=>x.name),ageDenied?['pajang_member','get_my_member_identity']:['pajang_member']);
    if(ageDenied)assert.equal(f.state.calls[1].headers.Authorization,'Bearer account-one-token');
    assert.doesNotMatch(f.gate(),/생년월일과 성별을 확인/);
    assert.equal(f.state.profileReads.length,0);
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

function nicknameForm(f){
  const form=f.w.document.querySelector('[data-pajang-nickname-recovery]');
  assert.ok(form,'a recoverable nickname conflict offers an editable field in the current Pajang entrance');
  return {form,input:form.querySelector('input[name="nickname"]'),button:form.querySelector('button[type="submit"]'),
    submit(name){if(name!==undefined){this.input.value=name;this.input.dispatchEvent(new f.w.Event('input',{bubbles:true}));}
      form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));}};
}

test('a missing or duplicate signup nickname can be corrected without restarting signup',async t=>{
  for(const code of ['22023','23505']){
    let writes=0,reads=0;
    const f=fixture(t,call=>call.name==='ensure_member_for_note'?++writes===1?
      {error:{code,message:'private_schema.profiles_nickname_key'}}:{data:true}:++reads===1?unavailable:admitted);
    if(code==='22023')f.state.user={...member,user_metadata:{}};
    const pending=f.run();await turn();const ui=nicknameForm(f);
    assert.equal(ui.input.value,code==='22023'?'':'가입한 회원');
    assert.match(ui.input.labels[0].textContent,/닉네임/);
    assert.doesNotMatch(f.gate(),/private_schema|profiles_nickname_key|19세/);
    assert.equal(await f.api.sameMember(f.db),false,'a nickname form does not admit the account');
    ui.submit(' 새❤️❤️이름 ');ui.submit();
    assert.equal((await pending)?.me.id,'person-one');
    const saved=f.state.calls.filter(call=>call.name==='ensure_member_for_note');
    assert.equal(saved.length,2,'double submit sends just one corrected write');
    assert.equal(saved[1].args.p_nickname,'새❤️❤️이름');
    assert.equal(saved[1].headers.Authorization,'Bearer account-one-token');
    assert.equal(f.state.calls.filter(call=>call.name==='pajang_member').length,2);
    assert.equal(f.state.warmed,1);assert.equal(f.state.rendered,1);
  }
});

test('nickname correction validates 1–12 logical characters and keeps server masking authoritative',async t=>{
  for(const valid of ['😀'.repeat(12),'❤️❤️'.repeat(12)]){
    let writes=0,reads=0;
    const f=fixture(t,call=>call.name==='ensure_member_for_note'?++writes===1?
      {error:{code:'22023',message:'nickname_required'}}:{data:true}:++reads===1?unavailable:admitted);
    const pending=f.run();await turn();const ui=nicknameForm(f);
    assert.equal(ui.input.maxLength,48,'the browser leaves enough UTF-16 space before input events run');
    assert.ok(valid.length<=ui.input.maxLength,'twelve emoji or saved masks fit without native truncation');
    for(const value of ['   ','가'.repeat(13)]){
      ui.submit(value);await turn();
      assert.equal(writes,1);assert.match(f.gate(),/1~12/);assert.equal(ui.button.disabled,false);
    }
    ui.submit(valid);assert.ok(await pending);assert.equal(writes,2);
    assert.equal(f.state.calls.findLast(call=>call.name==='ensure_member_for_note').args.p_nickname,valid);
  }
});

test('a repeated nickname collision preserves the edited name and permits another correction',async t=>{
  let writes=0,reads=0;
  const f=fixture(t,call=>call.name==='ensure_member_for_note'?++writes<3?
    {error:{code:'23505',message:'duplicate profiles_nickname_key'}}:{data:true}:++reads===1?unavailable:admitted);
  const pending=f.run();await turn();const ui=nicknameForm(f);
  ui.submit('<img src=x>');await turn();
  assert.equal(ui.input.value,'<img src=x>');assert.equal(ui.button.disabled,false);
  assert.equal(f.w.document.querySelector('#gate img'),null,'nickname text is never inserted as HTML');
  assert.match(f.gate(),/다른 이름/);
  ui.submit('다른 이름');assert.ok(await pending);assert.equal(writes,3);
});

test('correcting the nickname cannot bypass the original adult eligibility check',async t=>{
  let writes=0,reads=0;
  const f=fixture(t,call=>call.name==='ensure_member_for_note'?++writes===1?
    {error:{code:'23505',message:'duplicate'}}:{data:true}:++reads===1?unavailable:
      {error:{code:'42501',message:'파장은 만 19세 이상 회원만 이용할 수 있어요.'}});
  const pending=f.run();await turn();nicknameForm(f).submit('새 이름');
  assert.equal(await pending,undefined);assert.equal(await f.api.sameMember(f.db),false);
  assert.match(f.gate(),/19세/);assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
});

test('account changes and page departure cancel a waiting nickname correction',async t=>{
  for(const change of ['auth','pagehide']){
    const f=fixture(t,call=>call.name==='ensure_member_for_note'?{error:{code:'23505',message:'duplicate'}}:unavailable);
    const pending=f.run();await turn();const ui=nicknameForm(f);
    if(change==='auth'){
      f.state.session={user:{id:'other-account'},access_token:'other-token'};
      f.state.onAuth('SIGNED_IN',f.state.session);
    }else f.w.dispatchEvent(new f.w.Event('pagehide'));
    assert.equal(await pending,undefined);
    ui.submit('뒤늦은 이름');await turn();
    assert.equal(f.state.calls.filter(call=>call.name==='ensure_member_for_note').length,1);
    assert.equal(await f.api.sameMember(f.db),false);
    assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
  }
});

test('a corrected nickname write pins the verified token and ignores an account switch before its response',async t=>{
  let writes=0,created=0;
  const f=fixture(t,call=>call.name==='ensure_member_for_note'?++writes===1?
    {error:{code:'23505',message:'duplicate'}}:{data:true}:unavailable);
  f.state.onCreate=name=>{if(name==='ensure_member_for_note'&&++created===2)
    f.state.session={user:{id:'other-account'},access_token:'other-token'};};
  const pending=f.run();await turn();nicknameForm(f).submit('새 이름');
  assert.equal(await pending,undefined);
  assert.equal(f.state.calls.findLast(call=>call.name==='ensure_member_for_note').headers.Authorization,'Bearer account-one-token');
  assert.equal(f.state.calls.filter(call=>call.name==='pajang_member').length,1);
  assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
});

test('leaving during nickname save settles the gate and ignores a late completion',async t=>{
  let writes=0,release;
  const f=fixture(t,call=>call.name==='ensure_member_for_note'?++writes===1?
    {error:{code:'23505',message:'duplicate'}}:new Promise(resolve=>{release=resolve;}):unavailable);
  const pending=f.run();await turn();const ui=nicknameForm(f);ui.submit('새 이름');await turn();
  assert.ok(release);assert.equal(ui.button.disabled,true);
  f.w.dispatchEvent(new f.w.Event('pagehide'));
  assert.equal(await pending,undefined);
  release({data:true});await turn();ui.submit('다시 저장');await turn();
  assert.equal(writes,2);assert.equal(f.state.calls.filter(call=>call.name==='pajang_member').length,1);
  assert.equal(f.state.warmed,0);assert.equal(f.state.rendered,0);
});
