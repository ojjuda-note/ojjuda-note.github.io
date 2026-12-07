const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const {JSDOM,VirtualConsole} = require('jsdom');
const root = path.resolve(__dirname,'../..');
const html = fs.readFileSync(path.join(root,'doori/index.html'),'utf8');
const tick = () => new Promise(resolve=>setTimeout(resolve,0));
async function settle() { for(let n=0;n<8;n++) await tick(); }
function session(id='member-a') {
  return {access_token:'qa-access-'+id,refresh_token:'qa-refresh-'+id,expires_at:Date.now()/1000+3600,user:{id}};
}
function gate() { let release; const promise=new Promise(resolve=>release=resolve); return {promise,release}; }

async function harness(t,options={}) {
  const errors=[],calls=[],requests=[],listeners=[],authActions=[];
  const console = new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom = new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),
    {url:'https://ojjuda.kr/doori/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  const w=dom.window,context=dom.getInternalVMContext();
  Object.assign(w,{structuredClone,TextEncoder,AbortSignal,scrollTo(){},confirm:()=>true,matchMedia:()=>({matches:false})});
  w.setInterval=()=>1;w.clearInterval=()=>{};
  w.navigator.vibrate=()=>true;w.navigator.geolocation={clearWatch(){}};
  w.HTMLElement.prototype.scrollIntoView=function(){};
  let canonical=Object.hasOwn(options,'session')?options.session:session();
  let stateGate=options.stateGate,sessionGate=options.sessionGate,authFailure=options.authFailure;
  let stateError=null,stateErrorStatus=403,loginError=null;
  const tokens=new Map();
  function remember(s) { if(s)tokens.set(s.access_token,s.user.id); }
  remember(canonical);
  const emit=(event,s)=>{canonical=s;remember(s);listeners.forEach(callback=>callback(event,s));};
  const client={auth:{
    async getSession(){calls.push('getSession');if(sessionGate)await sessionGate.promise;if(authFailure)throw authFailure;return {data:{session:canonical},error:null};},
    async setSession(data){calls.push('setSession');canonical=session('legacy-member');remember(canonical);return {data:{session:canonical},error:null};},
    onAuthStateChange(callback){listeners.push(callback);return {data:{subscription:{unsubscribe(){}}}};},
    async refreshSession(){calls.push('refreshSession');await tick();canonical={...canonical,access_token:canonical.access_token+'-new',expires_at:Date.now()/1000+3600};remember(canonical);emit('TOKEN_REFRESHED',canonical);return {data:{session:canonical},error:null};},
    async signInWithPassword(){calls.push('signInWithPassword');if(loginError)return {error:loginError};emit('SIGNED_IN',session());return {data:{session:canonical},error:null};},
    async signOut(options){calls.push('signOut');authActions.push({action:'signOut',options});emit('SIGNED_OUT',null);return {error:null};}
  }};
  w.OjjudaGetClient=async()=>client;
  if(options.legacy)w.localStorage.setItem('doori.account.v1',JSON.stringify(options.legacy));
  if(options.rememberedRoom) {
    const identity={user:canonical.user.id,instance:'saved-tab'};
    w.sessionStorage.setItem('doori.ojjuda.identity.v1',JSON.stringify(identity));
    w.sessionStorage.setItem('doori.space.selection.v1',JSON.stringify({...identity,id:options.rememberedRoom}));
  }
  const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>structuredClone(data)});
  w.fetch=async(url,init={})=>{
    const parsed=new URL(url,w.location.href),pathname=parsed.pathname;
    if(pathname.endsWith('/design-v4.txt'))return {ok:false};
    const body=JSON.parse(init.body||'{}'),actor=tokens.get((init.headers?.Authorization||'').replace('Bearer ',''));
    requests.push({pathname,search:parsed.search,headers:init.headers,method:init.method,keepalive:init.keepalive,...body,actor});
    if(pathname==='/auth/v1/logout') {
      assert.equal(parsed.search,'?scope=local','only the previous Auth session may be revoked');
      return response({});
    }
    assert(!pathname.startsWith('/auth/'),'the shared SDK owns auth requests');
    if(pathname.endsWith('/doori_spaces_ready'))return response(1);
    if(pathname.endsWith('/doori_members'))return response({incoming:[],outgoing:[]});
    if(pathname.endsWith('/doori_location')) {
      assert.equal(body.action,'location');assert.equal(body.payload.mode,'off');
      return response({location:{mine:false,theirs:false,points:[]}});
    }
    assert(pathname.endsWith('/doori_spaces'),pathname);
    if(stateGate)await stateGate.promise;
    if(stateError)return response(stateError,stateErrorStatus);
    const spaces=options.rooms||[],pair=spaces.find(space=>space.id===body.payload?.pair_id)||null;
    return response({user:{id:actor,name:actor},spaces,pair,pair_id:pair?.id||null,records:[],hearts:[],
      version:actor,records_version:actor,location:{mine:false,theirs:false,points:[]}});
  };
  const run=source=>vm.runInContext(source,context);
  for(const name of ['app','connect','shared','auth','spaces','members','dial','start']) {
    vm.runInContext(fs.readFileSync(path.join(root,'features/doori',name+'.js'),'utf8'),context,{filename:name+'.js'});
  }
  t.after(()=>{sessionGate?.release();stateGate?.release();dom.window.close();});
  return {w,run,calls,requests,errors,emit,session,client,authActions,
    $(selector){return w.document.querySelector(selector);},
    releaseSession(){sessionGate?.release();sessionGate=null;},releaseState(){stateGate?.release();stateGate=null;},
    failState(value,status=403){stateError=value;stateErrorStatus=status;},failLogin(value){loginError=value;},clearAuthFailure(){authFailure=null;},
    count(action){return requests.filter(request=>request.action===action).length;}};
}

test('Agit login opens Doori without password or duplicate authentication requests',async t=>{
  const h=await harness(t);await settle();
  assert.equal(h.run('remote.user.id'),'member-a');
  assert.equal(h.count('state'),1);assert.equal(h.calls.filter(x=>x==='getSession').length,1);
  assert.equal(h.$('#accountForm'),null);
  assert(!h.requests.some(x=>x.pathname.endsWith('/doori_spaces_ready')));
  assert.equal(h.w.localStorage.getItem('doori.account.v1'),null);
  assert.deepEqual(h.errors,[]);
});
test('active common account takes precedence over a different former Doori account',async t=>{
  const h=await harness(t,{legacy:{user:'old-member',instance:'old',access:'old-access',refresh:'old-refresh',expires:Date.now()/1000+3600}});
  await settle();assert.equal(h.run('remote.user.id'),'member-a');assert(!h.calls.includes('setSession'));
  assert.equal(h.w.localStorage.getItem('doori.account.v1'),null);assert(h.requests.every(x=>!x.actor||x.actor==='member-a'));
});
test('a restored shared login starts at the dial before requesting any remembered room',async t=>{
  const h=await harness(t,{rememberedRoom:'previous-private-room'});await settle();
  assert.equal(h.run('remote.user.id'),'member-a');
  assert.equal(h.run('dooriSelectedSpace'),null);assert.equal(h.w.sessionStorage.getItem('doori.space.selection.v1'),null);
  const reads=h.requests.filter(request=>request.action==='state');
  assert.equal(reads.length,1);assert.equal(reads[0].payload.pair_id,null);
  assert(h.$('.doori-dial-page'));assert.equal(h.$('#accountForm'),null);assert.deepEqual(h.errors,[]);
});
test('connection count appears only after both the account and its connections are known',async t=>{
  const room={id:'room-a',partner:{id:'partner',name:'테스트 상대'}};
  const h=await harness(t,{sessionGate:gate(),stateGate:gate(),rooms:[room]});
  const heading=()=>h.$('.doori-launcher-toolbar h2').textContent;
  assert.equal(heading(),'연결');assert.equal(h.$('.doori-launcher-loading').textContent,'연결 확인 중');
  h.releaseSession();await settle();
  assert.equal(h.count('state'),1);assert.equal(heading(),'연결');assert.equal(h.$('.doori-dial-add'),null);
  h.releaseState();await settle();
  assert.equal(heading(),'연결 1');assert.equal(h.$('.doori-dial-contact').dataset.id,'room-a');
  h.emit('SIGNED_OUT',null);await settle();
  assert.equal(heading(),'연결 0');assert.equal(h.$('.doori-dial-contact'),null);assert(h.$('.doori-dial-add'));
});
test('a failed first connection read offers a retry, and only a confirmed empty list shows zero',async t=>{
  const h=await harness(t,{stateGate:gate()});await tick();
  h.failState({message:'temporary outage'},503);h.releaseState();await settle();
  assert.equal(h.$('.doori-launcher-toolbar h2').textContent,'연결');
  assert.match(h.$('.doori-launcher-loading').textContent,/불러오지 못/);assert.equal(h.$('.doori-dial-add'),null);
  h.failState(null);h.$('.doori-dial-reconnect').click();
  assert.equal(h.$('.doori-launcher-loading').textContent,'연결 확인 중');
  await settle();assert.equal(h.count('state'),2);assert.equal(h.$('.doori-launcher-toolbar h2').textContent,'연결 0');
  assert(h.$('.doori-dial-add'));assert.equal(h.$('#accountForm'),null);assert.deepEqual(h.errors,[]);
});
test('retrying a failed account check returns a signed-out visitor to the add action',async t=>{
  const h=await harness(t,{session:null,authFailure:Error('temporary auth outage')});await settle();
  assert.equal(h.$('.doori-launcher-toolbar h2').textContent,'연결');assert(h.$('.doori-dial-reconnect'));
  h.clearAuthFailure();h.$('.doori-dial-reconnect').click();await settle();
  assert.equal(h.$('.doori-launcher-loading'),null);assert(h.$('.doori-dial-add'));assert.equal(h.count('state'),0);
  assert.equal(h.$('.doori-launcher-toolbar h2').textContent,'연결 0');assert.deepEqual(h.errors,[]);
});
test('former Doori login is migrated only when the shared account is empty',async t=>{
  const h=await harness(t,{session:null,legacy:{user:'legacy-member',instance:'legacy',access:'legacy-access',refresh:'legacy-refresh',expires:Date.now()/1000+3600}});
  await settle();assert.equal(h.run('remote.user.id'),'legacy-member');assert.equal(h.calls.filter(x=>x==='setSession').length,1);
  assert.equal(h.w.localStorage.getItem('doori.account.v1'),null);
});
test('a click during slow session restore resumes once without a login or retry dialog',async t=>{
  const pending=gate(),h=await harness(t,{sessionGate:pending});
  h.$('header [aria-label="설정"]').click();await tick();
  assert.equal(h.$('#accountForm'),null);assert.equal(h.$('#dooriReconnect'),null);
  h.releaseSession();await settle();assert.equal(h.run('current'),'more');assert.equal(h.run('remote.user.id'),'member-a');
  assert.equal(h.count('state'),1);assert.equal(h.calls.filter(x=>x==='getSession').length,1);
});
test('a click during a slow initial state read shares the pending request',async t=>{
  const pending=gate(),h=await harness(t,{stateGate:pending});await tick();
  h.$('header [aria-label="설정"]').click();await tick();assert.equal(h.count('state'),1);
  h.releaseState();await settle();assert.equal(h.run('current'),'more');assert.equal(h.count('state'),1);
});
test('input and empty-content clicks never become navigation requests during pending or failed auth',async t=>{
  for(const recovering of [false,true]) {
    const pending=gate();
    const h=await harness(t,recovering?{authFailure:Error('temporary auth outage')}:{sessionGate:pending});
    await settle();
    assert(h.w.document.body.dataset.page,'the body carries route styling metadata');
    assert.equal(h.run('remote.user'),null);
    const panel=h.w.document.createElement('div'),input=h.w.document.createElement('input');
    input.type='text';input.setAttribute('aria-label','작성 중인 내용');input.value='저장 전 입력';
    panel.append(input);h.$('#page').append(panel);input.focus();
    const ticket=h.run('dooriAuthClick'),calls=h.calls.length,requestCount=h.requests.length;
    for(const target of [input,panel]) {
      const click=new h.w.MouseEvent('click',{bubbles:true,cancelable:true});
      target.dispatchEvent(click);
      assert.equal(click.defaultPrevented,false,'only actionable buttons may be deferred for auth');
    }
    await tick();
    assert.equal(h.run('dooriAuthClick'),ticket,'non-actions never replace a pending explicit action');
    assert.equal(h.calls.length,calls);assert.equal(h.requests.length,requestCount);
    assert.equal(h.w.document.activeElement,input);assert.equal(input.value,'저장 전 입력');
    assert.equal(h.w.document.body.hasAttribute('aria-busy'),false);
    assert.equal(h.$('#dooriReconnect'),null);assert.deepEqual(h.errors,[]);
    if(!recovering){h.releaseSession();await settle();assert.equal(h.run('current'),'home');}
  }
});
test('concurrent refreshes use the SDK once and preserve the current room identity',async t=>{
  const h=await harness(t);await settle();const before=h.run('dooriGetSession().instance');
  await h.run('Promise.all([dooriFresh(dooriGetSession().access),dooriFresh(dooriGetSession().access)])');
  await settle();assert.equal(h.calls.filter(x=>x==='refreshSession').length,1);assert.equal(h.run('dooriGetSession().instance'),before);
});
test('signout clears the active account and cannot revive the old dedicated session',async t=>{
  const h=await harness(t);await settle();await h.run("api('logout')");await settle();
  assert.equal(h.run('remote.user'),null);assert.equal(h.run('dooriGetSession()'),null);
  await h.run('poll()');assert.equal(h.count('state'),1);assert.equal(h.calls.filter(x=>x==='signOut').length,1);
  assert.deepEqual(h.authActions.map(call=>({action:call.action,scope:call.options?.scope})),[{action:'signOut',scope:'local'}]);
});
test('switching the common account revokes only the former local Auth session even with no selected room',async t=>{
  const h=await harness(t);await settle();assert.equal(h.run('remote.pair'),null);
  h.emit('SIGNED_IN',session('member-b'));await settle();
  const logouts=h.requests.filter(request=>request.pathname==='/auth/v1/logout');
  assert.equal(logouts.length,1);assert.equal(logouts[0].actor,'member-a');assert.equal(logouts[0].search,'?scope=local');
  assert.equal(logouts[0].headers.Authorization,'Bearer qa-access-member-a');assert.equal(logouts[0].method,'POST');
  assert.equal(logouts[0].keepalive,true);assert.equal(h.run('dooriGetSession().user'),'member-b');
  assert.equal(h.calls.filter(call=>call==='signOut').length,0,'the SDK must not sign out the newly selected account');
  assert.deepEqual(h.errors,[]);
});
test('SDK token refresh and ordinary room changes keep the current Auth session alive',async t=>{
  const rooms=[{id:'room-a',partner:{id:'peer-a',name:'상대 A'},archived_at:null},{id:'room-b',partner:{id:'peer-b',name:'상대 B'},archived_at:null}];
  const h=await harness(t,{rooms});await settle();const identity=h.run('dooriGetSession().instance');
  await h.run('selectSpace("room-a")');assert.equal(h.run('remote.pair.id'),'room-a');
  await h.run('selectSpace("room-b")');assert.equal(h.run('remote.pair.id'),'room-b');
  await h.run('dooriFresh(dooriGetSession().access)');await settle();
  assert.equal(h.run('dooriGetSession().instance'),identity);assert.equal(h.run('remote.pair.id'),'room-b');
  assert.equal(h.requests.filter(request=>request.pathname==='/auth/v1/logout').length,0);
  assert.equal(h.calls.filter(call=>call==='signOut').length,0);assert.deepEqual(h.errors,[]);
});
test('account change stops the old selected-room lease through the location endpoint using the old token',async t=>{
  const rooms=[{id:'room-a',partner:{id:'peer-a',name:'상대 A'},archived_at:null}];
  const h=await harness(t,{rooms});await settle();await h.run('selectSpace("room-a")');
  h.run('dooriLease="qa-old-lease";remote.snap.location.mine=true');
  h.emit('SIGNED_IN',session('member-b'));await settle();
  const stops=h.requests.filter(request=>request.pathname.endsWith('/doori_location')&&request.payload?.mode==='off');
  assert.equal(stops.length,1);assert.equal(stops[0].actor,'member-a');assert.equal(stops[0].keepalive,true);
  assert.deepEqual(stops[0].payload,{pair_id:'room-a',mode:'off',lease:'qa-old-lease'});
  assert.equal(h.run('dooriLease'),null);assert.equal(h.run('dooriGetSession().user'),'member-b');assert.deepEqual(h.errors,[]);
});
test('a revoked server session clears the SDK account instead of retrying forever',async t=>{
  const h=await harness(t);await settle();h.failState({code:'42501',message:'로그인이 필요해요.'});
  await assert.rejects(h.run("api('state')"),/다시 로그인/);await settle();
  assert.equal(h.run('dooriGetSession()'),null);assert.equal(h.run('remote.user'),null);assert.equal(h.calls.filter(x=>x==='signOut').length,1);
});
test('a failed password attempt releases the form for a retry',async t=>{
  const h=await harness(t,{session:null});await settle();h.failLogin({code:'invalid_credentials',status:400});
  await h.run('account()');const form=h.$('#accountForm');
  form.elements.email.value='qa@example.test';form.elements.password.value='test-only';
  await form.onsubmit({preventDefault(){}});
  assert.equal(h.run('remote.busy'),false);assert.equal(form.querySelector('[type=submit]').disabled,false);
});
test('SDK startup failure can retry without losing local records or prompting for a password',async t=>{
  const h=await harness(t,{authFailure:Error('temporary connection failure')});await settle();
  assert.equal(h.run('remote.user'),null);h.clearAuthFailure();h.$('header [aria-label="설정"]').click();await settle();
  assert.equal(h.run('remote.user.id'),'member-a');assert.equal(h.run('current'),'more');assert.equal(h.$('#accountForm'),null);
});
test('account change invalidates an old response before deferred auth work and promptly loads the new member',async t=>{
  const pending=gate(),h=await harness(t,{stateGate:pending});await tick();
  h.w.paintIds=[];h.run('const testApply=apply;apply=s=>{window.paintIds.push(s.user.id);return testApply(s)}');
  h.emit('SIGNED_IN',session('member-b'));
  assert.equal(h.run('dooriGetSession()'),null,'old identity is invalid inside the auth callback');
  h.releaseState();await settle();
  assert.equal(h.run('remote.user.id'),'member-b');assert.deepEqual(h.w.paintIds,['member-b']);
  assert.equal(h.count('state'),2,'new account follows the stale request without waiting for the timer');
});
test('a signout invalidates an old response immediately and never paints it',async t=>{
  const pending=gate(),h=await harness(t,{stateGate:pending});await tick();
  h.w.paintIds=[];h.run('const testApply=apply;apply=s=>{window.paintIds.push(s.user.id);return testApply(s)}');
  h.emit('SIGNED_OUT',null);assert.equal(h.run('dooriGetSession()'),null);
  h.releaseState();await settle();assert.equal(h.run('remote.user'),null);assert.deepEqual(h.w.paintIds,[]);
});
test('legacy email confirmation adopts its session into the common SDK',async t=>{
  const h=await harness(t,{session:null});await settle();await h.run('dooriAcceptLogin({access_token:"qa-confirmed",refresh_token:"qa-confirm-refresh"})');
  assert.equal(h.calls.filter(x=>x==='setSession').length,1);assert.equal(h.run('dooriGetSession().user'),'legacy-member');
  assert.equal(h.w.localStorage.getItem('doori.account.v1'),null);
});
test('password login resumes the requested member picker and restores controls',async t=>{
  const h=await harness(t,{session:null});await settle();await h.run('actions.newSpace()');await settle();
  const form=h.$('#accountForm');assert(form);form.elements.email.value='qa@example.test';form.elements.password.value='test-only';
  await form.onsubmit({preventDefault(){}});await settle();
  assert.equal(h.run('remote.user.id'),'member-a');assert.equal(h.run('remote.busy'),false);
  assert(h.$('#dooriMembersPanel'),'the original add-lover intent resumes after login');assert.equal(h.count('state'),1);
  assert.equal(h.$('#accountForm'),null);assert.deepEqual(h.errors,[]);
});
test('a temporary state failure after password login does not leave controls stuck',async t=>{
  const h=await harness(t,{session:null});await settle();h.failState({message:'잠시 후 다시 시도해 주세요.'},503);
  await h.run('account()');const form=h.$('#accountForm');form.elements.email.value='qa@example.test';form.elements.password.value='test-only';
  await form.onsubmit({preventDefault(){}});await settle();assert.equal(h.run('remote.busy'),false);
  h.failState(null);await h.run('poll()');assert.equal(h.run('remote.user.id'),'member-a');
});
