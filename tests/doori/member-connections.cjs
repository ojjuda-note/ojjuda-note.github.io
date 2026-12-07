'use strict';
// Full-module regression for member discovery and consent. All HTTP and device APIs
// are mocked; this test does not read production accounts or send real invitations.
// Node 20+, jsdom 26.x. Set DOORI_TEST_NODE_MODULES to its node_modules directory.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
function requireJsdom() {
  for (const candidate of ['jsdom',
    process.env.DOORI_TEST_NODE_MODULES && path.join(process.env.DOORI_TEST_NODE_MODULES, 'jsdom'),
    process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES && path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'jsdom'),
    '/tmp/doori-members-qa/node_modules/jsdom'].filter(Boolean)) {
    try { return require(candidate); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw Error('Install jsdom@26.1.0 and set DOORI_TEST_NODE_MODULES to its node_modules directory.');
}
const {JSDOM, VirtualConsole} = requireJsdom();
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'doori/index.html'), 'utf8');
const sessionKey = 'doori.account.v1';
const user = {id:'00000000-0000-4000-8000-000000000001', name:'회원하나QA'};
const partner = {id:'00000000-0000-4000-8000-000000000002', name:'회원둘QA'};
const other = {id:'00000000-0000-4000-8000-000000000003', name:'다른계정QA'};
const requestId = '20000000-0000-4000-8000-000000000001';
const room = {id:'10000000-0000-4000-8000-000000000001', partner, relation:'연인'};
const incomingCode = 'a'.repeat(32), outgoingCode = 'b'.repeat(32);
const flush = () => new Promise(resolve => setImmediate(resolve));
async function settle() { for (let count=0; count<5; count++) await flush(); }
function requestItem(name = partner.name) {
  return {id:requestId,user_id:partner.id,name,created_at:new Date().toISOString(),expires_at:new Date(Date.now()+86400000).toISOString()};
}
function member(name = partner.name, extra={}) {
  return {id:partner.id,name,connected:false,pair_id:null,request_id:null,request_direction:null,...extra};
}

async function harness(options={}) {
  const errors=[], requests=[], confirmations=[], gates=new Map(), failures=new Map();
  const virtualConsole=new VirtualConsole(); virtualConsole.on('jsdomError', error=>errors.push(error.message));
  const dom=new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''), {
    url:options.url||'https://ojjuda.kr/doori/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole
  });
  const w=dom.window, context=dom.getInternalVMContext();
  Object.assign(w,{structuredClone,TextEncoder,AbortSignal,scrollTo(){},
    confirm(message){confirmations.push(message);return true;},matchMedia:()=>({matches:false,addEventListener(){}})});
  w.setInterval=()=>1;w.clearInterval=()=>{};
  w.navigator.geolocation={clearWatch(){},watchPosition(){throw Error('Member connections must not activate location');},getCurrentPosition(){throw Error('Member connections must not request location');}};
  w.navigator.vibrate=()=>true;
  w.Notification={permission:'default',requestPermission(){throw Error('Member connections must not request notifications');}};
  w.HTMLElement.prototype.getClientRects=function(){return this.isConnected&&!this.closest('[hidden]')?[{x:0,y:0,width:100,height:30}]:[];};
  w.HTMLElement.prototype.scrollIntoView=function(){};
  let actor=user,availableSpaces=options.hasRoom?[room]:[],members=options.members||[member()];
  let inbox=structuredClone(options.incoming||[]),outbox=structuredClone(options.outgoing||[]),sendResult=null;
  function snapshot(id=null, who=actor) {
    const spaces=who.id===user.id?availableSpaces:[],selected=spaces.find(item=>item.id===id), date=new Date().toISOString().slice(0,10);
    return {user:who,spaces,pair:selected?{id:selected.id,partner:selected.partner}:null,pair_id:selected?.id||null,
      version:(id||'list')+':'+availableSpaces.length,records_version:(id||'list')+':'+availableSpaces.length,
      hearts:[],location:{mine:false,theirs:false,points:[]},invite_version:null,invite_expires_at:null,
      records:selected?[{kind:'settings',id:'settings',rev:1,data:{start:date,motto:'둘만의 공간QA'}},
        {kind:'goal',id:'goal',rev:1,data:{title:'목표QA',target:100000,saved:0}}]:[]};
  }
  function requestState(){return {incoming:structuredClone(inbox),outgoing:structuredClone(outbox)};}
  const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>structuredClone(data),text:async()=>''});
  w.fetch=async(url,init={})=>{
    const pathname=new URL(url,w.location.href).pathname,payload=JSON.parse(init.body||'{}');
    const currentActor=actor,name=pathname.endsWith('/doori_members')?'member:'+payload.action:payload.action||pathname;
    requests.push({pathname,name,...payload,headers:init.headers});
    if(pathname.endsWith('/design-v4.txt'))return {ok:false};
    if(pathname.endsWith('/doori_spaces_ready'))return response(1);
    if(pathname.endsWith('/auth/v1/token'))return response({access_token:'qa-token',refresh_token:'qa-refresh',user:currentActor,expires_in:3600});
    if(pathname.endsWith('/auth/v1/logout'))return response(null,204);
    if(pathname.endsWith('/doori_members')){
      let result; const data=payload.payload||{};
      const failure=failures.get(payload.action)?.shift();
      if(failure){
        if(gates.has(name))await gates.get(name).promise;
        return response({message:'잠시 후 다시 시도해 주세요.'},failure);
      }
      if(payload.action==='search')result={members:structuredClone(members)};
      else if(payload.action==='requests')result=requestState();
      else if(payload.action==='send'){
        if(sendResult)result=sendResult;
        else{outbox=[requestItem()];result={id:requestId,sent:true,...requestState()};}
      }else if(payload.action==='accept'){
        assert.equal(data.id,requestId);availableSpaces=[room];inbox=[];result=snapshot(room.id,currentActor);
      }else if(payload.action==='decline'){inbox=[];result={ok:true,...requestState()};}
      else if(payload.action==='cancel'){outbox=[];result={ok:true,...requestState()};}
      else throw Error('Unexpected member action '+payload.action);
      if(gates.has(name))await gates.get(name).promise;
      return response(result);
    }
    if(pathname.endsWith('/doori_spaces')){
      if(payload.action==='state'||payload.action==='status')return response(snapshot(payload.payload?.pair_id,currentActor));
      if(payload.action==='join'){availableSpaces=[room];return response(snapshot(room.id,currentActor));}
      if(payload.action==='invite')return response({code:outgoingCode,expires_at:new Date(Date.now()+900000).toISOString(),invite_version:outgoingCode.repeat(2)});
    }
    if(pathname.endsWith('/doori_cycle')&&payload.action==='state')return response({pair_id:payload.payload?.pair_id,mine:{settings:{cycle_days:28,period_days:5,prediction_enabled:false,rev:0},periods:[],intimacy:[],sharing:{periods:false,intimacy:false,rev:0}},partner:{...partner,settings:null,periods:[],intimacy:[],sharing:{periods:false,intimacy:false}}});
    throw Error('Unexpected HTTP request '+pathname+' '+(payload.action||''));
  };
  const run=source=>vm.runInContext(source,context);
  const scripts=Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi))
    .map(match=>new URL(match[1],w.location.href).pathname).filter(source=>source.startsWith('/features/doori/'));
  assert(scripts.some(source=>source.endsWith('/members.js')),'index.html loads member connections');
  for(const source of scripts)vm.runInContext(fs.readFileSync(path.join(root,source.slice(1)),'utf8'),context,{filename:source});
  await settle();
  const $=selector=>w.document.querySelector(selector);
  async function signed(who=user,instance='QA-SESSION'){
    actor=who;
    w.localStorage.setItem(sessionKey,JSON.stringify({user:who.id,instance,access:'qa-token-'+instance,refresh:'qa-refresh',expires:Date.now()/1000+3600}));
    w.fixture=snapshot(null,who);run('dooriActiveId=dooriGetSession().instance;apply(fixture);render()');await settle();
  }
  function hold(name){let release;const promise=new Promise(resolve=>release=resolve);gates.set(name,{promise,release});}
  function release(name){const gate=gates.get(name);gates.delete(name);gate?.release();}
  function count(action){return requests.filter(item=>item.name==='member:'+action).length;}
  return {dom,w,run,$,requests,confirmations,signed,hold,release,count,
    setMembers(value){members=value;},setSendResult(value){sendResult=value;},
    fail(action,statuses){failures.set(action,statuses.slice());},
    assertNoErrors(){assert.deepEqual(errors,[],'no runtime errors from the real production modules');},
    close(){for(const gate of gates.values())gate.release();dom.window.close();}};
}

const cases=[];
function test(name,fn){cases.push({name,fn});}
async function openMembers(h,requests=false){
  await h.run(requests?'actions.memberRequests()':'actions.newSpace()');await settle();
  assert(h.$('#dooriMembersPanel'),'the real member connection dialog opens');
}
async function search(h,query='회원둘'){
  const form=h.$('#dooriMemberSearch');assert(form);
  form.elements.query.value=query;
  await form.onsubmit({preventDefault(){}});await settle();
}
async function click(h,selector){const button=h.$(selector);assert(button,selector+' exists');button.click();await settle();}
async function login(h){
  const form=h.$('#accountForm');assert(form,'the normal account login form opens');
  form.elements.email.value='qa@example.test';form.elements.password.value='fake-password';
  await form.onsubmit({preventDefault(){}});await settle();
}

test('guest add-lover entry resumes member search after login without sending anything',async()=>{
  const h=await harness();
  try{
    await click(h,'#page [data-action="newSpace"]');
    assert.equal(h.count('send'),0);assert.equal(h.count('accept'),0);
    await login(h);
    assert(h.$('#dooriMembersPanel'),'guest intent survives login');
    assert.equal(h.count('send'),0);assert.equal(h.count('accept'),0);assert.equal(h.run('remote.pair'),null);
    h.assertNoErrors();
  }finally{h.close();}
});

test('member search is explicit, escapes public names and never connects on discovery',async()=>{
  const unsafe='<img src=x onerror="window.memberXss=1">';
  const h=await harness({members:[member(unsafe)]});
  try{
    await h.signed();await openMembers(h);
    assert.equal(h.count('search'),0);assert.equal(h.count('send'),0);
    await search(h,'테스트');
    assert.equal(h.count('search'),1);
    assert.equal(h.requests.find(item=>item.name==='member:search').payload.query,'테스트');
    assert.equal(h.$('#dooriMemberResults img'),null);
    assert(h.$('#dooriMemberResults').textContent.includes(unsafe));assert.equal(h.w.memberXss,undefined);
    assert.equal(h.count('send'),0);assert.equal(h.count('accept'),0);assert.equal(h.run('remote.pair'),null);
    assert.equal(h.$('#dooriMemberQuery').maxLength,40);
    assert.equal(h.$('#dooriMemberSearchStatus').getAttribute('role'),'status');
    h.assertNoErrors();
  }finally{h.close();}
});

test('one send stays pending and duplicate taps cannot dispatch a second request',async()=>{
  const h=await harness();
  try{
    await h.signed();await openMembers(h);await search(h);
    h.hold('member:send');const button=h.$('[data-member-action="send"]');button.click();await settle();
    button.dispatchEvent(new h.w.MouseEvent('click',{bubbles:true}));await settle();
    assert.equal(h.count('send'),1);assert.equal(button.disabled,true);assert.equal(h.run('remote.pair'),null);
    h.release('member:send');await settle();
    assert.equal(h.count('send'),1);assert.equal(h.count('accept'),0);assert.equal(h.run('remote.pair'),null);
    assert.equal(h.run('remote.busy'),false);assert(h.$('#dooriMemberRequests').textContent.includes('수락 대기'));
    assert.equal(h.$('[data-member-action="send"]'),null);h.assertNoErrors();
  }finally{h.close();}
});

test('incoming request is read-only until explicit acceptance and repeated taps create one connection',async()=>{
  const h=await harness({incoming:[requestItem()]});
  try{
    await h.signed();await openMembers(h,true);
    assert(h.$('#dooriMemberRequests').textContent.includes(partner.name));
    assert.equal(h.count('accept'),0);assert.equal(h.run('remote.pair'),null);
    h.hold('member:accept');const button=h.$('[data-member-action="accept"]');button.click();await settle();
    button.dispatchEvent(new h.w.MouseEvent('click',{bubbles:true}));await settle();
    assert.equal(h.count('accept'),1);assert.equal(h.run('remote.pair'),null);
    h.release('member:accept');await settle();
    assert.equal(h.run('remote.pair?.id'),room.id);assert.equal(h.run('current'),'home');assert(h.$('#sheet').hidden);
    assert.equal(h.count('accept'),1);assert.equal(h.run('remote.spaces[0].relation'),'연인');h.assertNoErrors();
  }finally{h.close();}
});

test('decline and cancel update only request UI without creating a room',async()=>{
  const h=await harness({incoming:[requestItem()],outgoing:[{...requestItem('보낸회원QA'),id:'20000000-0000-4000-8000-000000000002',user_id:other.id}]});
  try{
    await h.signed();await openMembers(h,true);
    await click(h,'[data-member-action="decline"]');assert.equal(h.count('decline'),1);
    assert(h.$('#dooriMemberRequests').textContent.includes('받은 요청이 없어요.'));
    await click(h,'[data-member-action="cancel"]');assert.equal(h.count('cancel'),1);
    assert(h.$('#dooriMemberRequests').textContent.includes('보낸 요청이 없어요.'));
    assert.equal(h.run('remote.pair'),null);assert.equal(h.count('accept'),0);h.assertNoErrors();
  }finally{h.close();}
});

test('changed query ignores a late result and allows a fresh search',async()=>{
  const h=await harness();
  try{
    await h.signed();await openMembers(h);h.hold('member:search');
    const pending=search(h,'이전검색');await settle();
    h.$('#dooriMemberQuery').value='새검색';h.$('#dooriMemberQuery').dispatchEvent(new h.w.Event('input',{bubbles:true}));
    h.release('member:search');await pending;
    assert.equal(h.$('#dooriMemberResults').textContent,'');assert.equal(h.$('#dooriMemberSearch button').disabled,false);
    h.setMembers([member('새검색회원QA')]);await search(h,'새검색');
    assert(h.$('#dooriMemberResults').textContent.includes('새검색회원QA'));h.assertNoErrors();
  }finally{h.close();}
});

test('a search started before cancel or decline cannot restore the stale request controls',async()=>{
  for(const [action,direction] of [['cancel','outgoing'],['decline','incoming']]){
    const h=await harness({[direction]:[requestItem()],members:[member(partner.name,{request_id:requestId,request_direction:direction})]});
    try{
      await h.signed();await openMembers(h);h.hold('member:search');
      const pending=search(h);await settle();
      await click(h,'#dooriMemberRequests [data-member-action="'+action+'"]');
      assert.equal(h.count(action),1);assert.equal(h.$('#dooriMemberRequests [data-member-action="'+action+'"]'),null);
      h.release('member:search');await pending;
      assert.equal(h.$('#dooriMemberResults').textContent,'','old search data must be discarded after a request changes');
      assert.equal(h.$('#dooriMemberSearchStatus').textContent,'');
      assert.equal(h.$('#dooriMemberResults [data-member-action="accept"]'),null);assert.equal(h.run('remote.pair'),null);
      h.assertNoErrors();
    }finally{h.close();}
  }
});

test('a missing stored session clears stale account UI and opens login without recursive routing',async()=>{
  const h=await harness();
  try{
    await h.signed();assert.equal(h.run('remote.user.id'),user.id);
    h.w.localStorage.removeItem(sessionKey);
    await click(h,'#page [data-action="newSpace"]');
    assert(h.$('#accountForm'),'stale account state returns to the login form');
    assert.equal(h.run('remote.user'),null);assert.equal(h.run('remote.pair'),null);
    assert.equal(h.count('send'),0);assert.equal(h.count('accept'),0);
    await login(h);assert(h.$('#dooriMembersPanel'),'login retains the add-lover intent');h.assertNoErrors();
  }finally{h.close();}
});

test('a failed refresh started before cancellation cannot overwrite the newer successful request state',async()=>{
  const h=await harness({outgoing:[requestItem()]});
  try{
    await h.signed();await openMembers(h,true);h.hold('member:requests');h.fail('requests',[503]);
    const pending=h.run('dooriRefreshMemberRequests(true)');await settle();
    await click(h,'[data-member-action="cancel"]');assert.equal(h.count('cancel'),1);
    assert(h.$('#dooriMemberRequests').textContent.includes('보낸 요청이 없어요.'));
    h.release('member:requests');await pending;await settle();
    assert.equal(h.$('#dooriMemberRequestStatus').textContent,'','old failed refresh must not add an error after a newer success');
    assert(h.$('#dooriMemberRequests').textContent.includes('보낸 요청이 없어요.'));
    assert.match(h.$('#dooriMemberActionStatus').textContent,/취소했어요/);h.assertNoErrors();
  }finally{h.close();}
});

test('late search response from a previous account cannot populate the next account',async()=>{
  const h=await harness({members:[member('이전계정전용결과QA')]});
  try{
    await h.signed();await openMembers(h);h.hold('member:search');
    const pending=search(h);await settle();
    h.run('dooriClearDisplay()');await h.signed(other,'QA-OTHER');await openMembers(h);
    h.release('member:search');await pending;
    assert.equal(h.run('remote.user.id'),other.id);assert.equal(h.run('remote.pair'),null);
    assert(!h.$('#sheetbody').textContent.includes('이전계정전용결과QA'));assert.equal(h.count('send'),0);h.assertNoErrors();
  }finally{h.close();}
});

test('late acceptance after account change cannot select or expose the previous room',async()=>{
  const h=await harness({incoming:[requestItem()]});
  try{
    await h.signed();await openMembers(h,true);h.hold('member:accept');
    await click(h,'[data-member-action="accept"]');assert.equal(h.count('accept'),1);
    h.run('dooriClearDisplay()');await h.signed(other,'QA-OTHER');
    h.release('member:accept');await settle();
    assert.equal(h.run('remote.user.id'),other.id);assert.equal(h.run('remote.pair'),null);
    assert.equal(h.run('remote.spaces.length'),0);assert(!h.$('#page').textContent.includes('둘만의 공간QA'));h.assertNoErrors();
  }finally{h.close();}
});

test('temporary send failure restores controls and supports an explicit retry',async()=>{
  const h=await harness();
  try{
    await h.signed();await openMembers(h);await search(h);h.fail('send',[503]);
    await click(h,'[data-member-action="send"]');assert.equal(h.count('send'),1);
    assert.equal(h.run('remote.busy'),false);assert.equal(h.$('[data-member-action="send"]').disabled,false);
    assert.match(h.$('#dooriMemberActionStatus').textContent,/다시/);
    await click(h,'[data-member-action="send"]');assert.equal(h.count('send'),2);
    assert(h.$('#dooriMemberRequests').textContent.includes('수락 대기'));assert.equal(h.run('remote.pair'),null);h.assertNoErrors();
  }finally{h.close();}
});

test('an already connected search result opens its existing room without sending a new request',async()=>{
  const h=await harness({hasRoom:true,members:[member(partner.name,{connected:true,pair_id:room.id})]});
  try{
    await h.signed();await openMembers(h);await search(h);
    assert.equal(h.$('[data-member-action="send"]'),null);await click(h,'[data-member-action="open"]');
    assert.equal(h.run('remote.pair.id'),room.id);assert.equal(h.count('send'),0);assert.equal(h.count('accept'),0);h.assertNoErrors();
  }finally{h.close();}
});

test('link invitation remains available from the member dialog',async()=>{
  const h=await harness();
  try{
    await h.signed();await openMembers(h);await click(h,'#dooriMemberInviteLink');
    assert(h.$('#dooriSendPanel'));assert.equal(h.run('dooriOwnInvite()?.code'),outgoingCode);
    assert.equal(h.$('#dooriCopyInvite').hidden,false);assert.equal(h.count('send'),0);assert.equal(h.count('accept'),0);h.assertNoErrors();
  }finally{h.close();}
});

test('received invitation link keeps priority through login and requires its original accept button',async()=>{
  const h=await harness({url:'https://ojjuda.kr/doori/#invite='+incomingCode});
  try{
    await settle();if(!h.$('#accountForm'))await h.run('account()');await settle();
    await login(h);
    assert(h.$('#dooriAcceptInvite'));assert.equal(h.$('#dooriMembersPanel'),null);
    assert.equal(h.requests.filter(item=>item.action==='join').length,0);
    await click(h,'#dooriAcceptInvite');assert.equal(h.requests.filter(item=>item.action==='join').length,1);
    assert.equal(h.run('remote.pair.id'),room.id);assert.equal(h.count('accept'),0);h.assertNoErrors();
  }finally{h.close();}
});

(async()=>{
  let failed=0;
  for(const {name,fn} of cases){
    try{await fn();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+' -> '+(error.stack||error));}
  }
  console.log((cases.length-failed)+'/'+cases.length+' member-connection regressions passed');
  if(failed)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
