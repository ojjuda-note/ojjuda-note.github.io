const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
// Offline contract regression: actual production modules, fake transport and DOM, no live accounts.
const root=process.argv[2] || require('node:path').resolve(__dirname,'../../features/doori'), connect=fs.readFileSync(root+'/connect.js','utf8'),shared=fs.readFileSync(root+'/shared.js','utf8'),push=fs.readFileSync(root+'/push.js','utf8');
const A='a'.repeat(32),B='b'.repeat(32),C='c'.repeat(32);
const incomingKey='doori.invite.incoming.v1',sessionKey='doori.account.v1',outgoingKey='doori.invite.outgoing.v1',selectionKey='doori.space.selection.v1';
function session(user='one',instance='S1'){return {user,instance,access:'access-'+instance,refresh:'refresh-'+instance,expires:Date.now()/1000+3600};}
function storage(map,blocked=false){return {getItem:k=>{if(blocked)throw Error('blocked');return map.get(k)||null},setItem:(k,v)=>{if(blocked)throw Error('blocked');map.set(k,v)},removeItem:k=>{if(blocked)throw Error('blocked');map.delete(k)}};}
function harness(opts={}){
 const tab=opts.tab||new Map(),disk=opts.disk||new Map();
 const nodes=new Map(),calls=[],toasts=[],hooks={document:{},window:{}}, location=new URL(opts.url||'https://ojjuda.kr/doori/'),metadata={dooriPage:'home',retained:'yes'};
 const history={state:metadata,replaceState(state,unused,url){this.state=state;if(url)location.href=new URL(url,location.href).href}};
 const document={hidden:false,activeElement:null,addEventListener:(k,fn)=>(hooks.document[k]??=[]).push(fn)};
 let currentForm=null;
 function element(tag='div',attrs={}){
  const el={tagName:tag.toUpperCase(),dataset:{},disabled:false,hidden:false,isConnected:true,textContent:'',value:'',children:[],...attrs,
   focus(){document.activeElement=this},select(){this.selected=true},
   querySelector(s){if(s==='h2')return nodes.get('heading');if(s.includes('submit'))return this.children.find(x=>x.type==='submit')||null;return null;},
   querySelectorAll(){return []},append(){},setAttribute(){},insertAdjacentHTML(){},
  };
  Object.defineProperty(el,'innerHTML',{get(){return this.markup||''},set(html){this.markup=html;parse(html,this)}});
  return el;
 }
 const sheet=element();sheet.hidden=true;const body=element();const page=element();page.querySelector=()=>null;page.querySelectorAll=()=>commentDraft ? [{value:commentDraft}] : [];
 let commentDraft='',canDismiss=true,confirmed=true;
 function parse(html,parent){
  for(const m of html.matchAll(/<\/?(?:form|button|input|textarea|select|a|h2|p|div)\b[^>]*>/g)){
   const tag=m[0];if(tag.startsWith('</form')){currentForm=null;continue}if(tag.startsWith('</'))continue;
   const attr=n=>tag.match(new RegExp('\\b'+n+'="([^"]*)"'))?.[1];
   const type=tag.match(/^<(\w+)/)[1],el=element(type,{name:attr('name'),id:attr('id'),type:attr('type'),value:attr('value')||'',disabled:/\sdisabled(?:\s|>)/.test(tag),hidden:/\shidden(?:\s|>)/.test(tag)});
   if(type==='form')currentForm=el;
   if(currentForm&&type!=='form')currentForm.children.push(el);
   if(el.id)nodes.set(el.id,el);
   if(type==='h2')nodes.set('heading',el);
   parent.children.push(el);
  }
 }
 function clear(){for(const n of nodes.values())n.isConnected=false;nodes.clear();body.children=[];}
 function openSheet(title,content){clear();body.innerHTML='<h2>'+title+'</h2>'+content;body.title=title;sheet.hidden=false;}
 function close(){clear();sheet.hidden=true;}
 let inviteCode=A,activeInvite=null,serverClock=1,inviteCount=0,joinFailure=false,holdJoin=false,releaseJoin,joinResult=null,clipboardFailure=false,copyHold=false,releaseCopy,shareFailure=null;
 const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
 const rooms=opts.rooms || new Map(), tokenUsers=new Map();
 function addRoom(id,partner='partner-'+id) {
   rooms.set(id,{id,partner:{id:partner,name:partner},owner:'one',relation:null,archived_at:null,rev:1,records:[{id:'note-'+id,kind:'diary',data:{title:id},rev:1}],hearts:[],location:{mine:false,theirs:false,points:[]}});
   serverClock++;
 }
 function baseSnapshot(pairId=null,actor='one') {
   const members=[...rooms.values()].filter(room=>room.owner===actor),room=members.find(room=>room.id===pairId);
   return {user:{id:actor,name:actor},spaces:members.map(r=>({id:r.id,partner:r.partner,relation:r.relation,archived_at:r.archived_at,version:r.rev})),pair:room?{id:room.id,partner:room.partner,archived_at:room.archived_at}:null,
    pair_id:room?.id||null,version:[serverClock,room?.rev||0,activeInvite?.version||'none'].join(':'),records_version:[actor,room?.id||'none',room?.rev||0].join(':'),
    records:room?structuredClone(room.records):[],hearts:room?structuredClone(room.hearts):[],location:room?structuredClone(room.location):{mine:false,theirs:false,points:[]},
    invite_version:activeInvite?.version||null,invite_expires_at:activeInvite?.expires||null};
 }
 const gates=new Map();
 function hold(action) {let release;const promise=new Promise(resolve=>release=resolve);gates.set(action,{promise,release});}
 function release(action){const gate=gates.get(action);gates.delete(action);gate?.release();}
 const navigator={...(opts.locks ? {locks:opts.locks} : {}),clipboard:{async writeText(value){calls.push({action:'clipboard',value});if(copyHold)await new Promise((resolve,reject)=>releaseCopy={resolve,reject});if(clipboardFailure)throw Error('Denied');}},
 async share(data){calls.push({action:'share',data});if(shareFailure)throw shareFailure;},
 geolocation:{clearWatch(id){calls.push({action:'clearWatch',id})},watchPosition(success){calls.push({action:'watchPosition'});return 71;},getCurrentPosition(){calls.push({action:'getCurrentPosition'});}}};
 async function fetch(url,options){
  const requestURL=new URL(url),path=requestURL.pathname, payload=JSON.parse(options.body||'{}');
  const currentSession=JSON.parse(disk.get(sessionKey)||'null');
  const token=String(options.headers.Authorization||'').replace('Bearer ','');
  const actor=tokenUsers.get(token)||(currentSession?.access===token?currentSession.user:'one');
  const action=payload.action||path;
  calls.push({action,payload,headers:options.headers,path});
  if(path.endsWith('/token')){
   const captured=currentSession;
   if(requestURL.searchParams.get('grant_type')==='refresh_token' && gates.has('refresh'))await gates.get('refresh').promise;
   tokenUsers.set('access-login',captured?.user||'one');
   return response({access_token:'access-login',refresh_token:'refresh-login',user:{id:captured?.user||'one'},expires_in:3600});
  }
  if(path.endsWith('/logout'))return response(null,204);
  if(path.endsWith('/doori_spaces') || path.endsWith('/doori_location') && payload.action==='location'){
   const data=payload.payload||{};
   if(payload.action==='state'||payload.action==='status'){
    const snapshot=baseSnapshot(data.pair_id,actor);
    if(payload.action==='status'){delete snapshot.records;delete snapshot.hearts;delete snapshot.pair;}
    if(gates.has(action))await gates.get(action).promise;
    return response(snapshot);
   }
   if(payload.action==='invite'){
    inviteCount++;activeInvite={code:inviteCode,version:inviteCode.repeat(2),expires:new Date(Date.now()+900000).toISOString()};serverClock++;
    if(gates.has(action))await gates.get(action).promise;
    return response({code:inviteCode,expires_at:activeInvite.expires,invite_version:activeInvite.version});
   }
   if(payload.action==='join'){
    if(holdJoin)await new Promise(resolve=>releaseJoin=resolve);
    if(joinFailure)return response({message:'인터넷 연결을 확인해 주세요.'},503);
    const reused=rooms.has('pair');if(!reused)addRoom('pair','two');
    return response(joinResult||{...baseSnapshot('pair',actor),reused});
   }
   if(payload.action==='unpair'){
    const room=rooms.get(data.pair_id);
    if(!room || room.owner!==actor)return response({message:'선택한 공간을 확인해 주세요.'},403);
    room.archived_at=room.archived_at||new Date().toISOString();room.rev++;
    room.location={mine:false,theirs:false,points:[]};serverClock++;return response(baseSnapshot(null,actor));
   }
   if(['sync','profile','heart','relation'].includes(payload.action)){
    const room=rooms.get(data.pair_id);
    if(!room)return response({message:'선택한 공간을 확인해 주세요.'},403);
    if(action==='heart')room.hearts.unshift({id:data.id,user_id:actor,created:Date.now()/1000,kind:data.kind});
    if(action==='relation')room.relation=data.relation;
    room.rev++;const snapshot=baseSnapshot(data.pair_id,actor);
    if(gates.has(action))await gates.get(action).promise;
    return response(snapshot);
   }
   if(payload.action==='location'){
    const room=rooms.get(data.pair_id);const lease='lease-'+data.pair_id;
    const result={location:{mine:data.mode!=='off',theirs:true,points:[]},...(data.mode==='on'?{lease}:{})};
    if(gates.has('location:'+data.mode))await gates.get('location:'+data.mode).promise;
    if(room)room.location=result.location;
    return response(result);
   }
   throw Error('unexpected action '+payload.action);
  }
  if(path.endsWith('/doori-push'))return response({ok:true});
  throw Error('unexpected path '+path);
 }
 const window={isSecureContext:true,addEventListener:(k,fn)=>(hooks.window[k]??=[]).push(fn),scrollTo(){}};
 const ctx=vm.createContext({console,URL,URLSearchParams,structuredClone,Date,crypto:webcrypto,TextEncoder,AbortSignal,window,document,navigator,history,location,sessionStorage:storage(tab,opts.blockStorage),localStorage:storage(disk),fetch,
 openSheet,close,page,sheet,body,$:s=>nodes.get(s.replace(/^#/,''))||null,toast:s=>toasts.push(s),esc:s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
 canDismissSheet:()=>canDismiss,confirm:()=>confirmed,
 setInterval:()=>1,clearInterval(){},setTimeout,clearTimeout,queueMicrotask,FormData:class{constructor(form){return Object.entries(form.values||{})}},btoa,atob
 });
 vm.runInContext(`
 let api,actions={},remote={enabled:false,busy:false,user:null,pair:null,spaces:[],snap:null,watch:null},state={};
 let current='home',render=()=>{},setPage=p=>{current=p},clearLoc=()=>{if(remote.watch!==null)navigator.geolocation.clearWatch(remote.watch);remote.watch=null},clearVoice=()=>{},demoState=()=>({demo:true}),
 apply=s=>{remote.user=s.user;remote.pair=s.pair;remote.spaces=s.spaces||[];remote.snap=s;state=s},blank=()=>({}),checkIncoming=()=>{},account=()=>openSheet('관리',''),heartSettings=()=>openSheet('알림',''),poll,stopShare,startShare,sendPoint;
 async function showSpaces(){if(remote.user && !await selectSpace(null))return false;close();setPage('home');return true;}
 
 `,ctx);
 vm.runInContext(connect,ctx);
 const run=code=>vm.runInContext(code,ctx);
 function loadShared(){vm.runInContext(shared,ctx);}
 if(opts.shared!==false)loadShared();
 if(opts.push)vm.runInContext(push,ctx);
 function signed(user='one',instance='S1'){
  disk.set(sessionKey,JSON.stringify(session(user,instance)));
  tokenUsers.set('access-'+instance,user);
  ctx.person=user;ctx.snap=baseSnapshot(null,user);
  run('dooriSelectedSpace=null;dooriSelectionGeneration++;apply(snap);dooriActiveId=dooriGetSession().instance;remote.busy=false');
 }
 return {run,ctx,calls,toasts,tab,disk,nodes,body,sheet,location,history,navigator,loadShared,signed,
 addRoom,rooms,hold,release,set commentDraft(value){commentDraft=value},set canDismiss(value){canDismiss=value},set confirmed(value){confirmed=value},
 consumeInvite(){activeInvite=null;serverClock++;},snapshot:(id)=>baseSnapshot(id),
 event:(event,scope='document',value={})=>hooks[scope][event]?.forEach(f=>f(value)),
 set joinFailure(v){joinFailure=v},set holdJoin(v){holdJoin=v},releaseJoin:()=>releaseJoin(),set inviteCode(v){inviteCode=v},
 get inviteCount(){return inviteCount},set clipboardFailure(v){clipboardFailure=v},set shareFailure(v){shareFailure=v},set copyHold(v){copyHold=v},rejectCopy:()=>releaseCopy.reject(Error('Denied')),
 count:action=>calls.filter(c=>c.action===action).length};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const cases=[];
function test(name,fn){cases.push({name,fn});}
test('captures invite while preserving query PKCE, auth hash and history metadata',async()=>{
 const h=harness({shared:false,url:'https://ojjuda.kr/doori/?code=PKCE&next=kept#invite='+A+'&access_token=token&refresh_token=refresh&type=signup'});
 assert.equal(h.run('dooriPendingInvite().code'),A);assert.equal(h.location.search,'?code=PKCE&next=kept');
 const hash=new URLSearchParams(h.location.hash.slice(1));assert.equal(hash.get('access_token'),'token');assert.equal(hash.get('refresh_token'),'refresh');assert.equal(hash.get('type'),'signup');assert(!hash.has('invite'));assert.equal(h.history.state.retained,'yes');
 h.loadShared();await flush();assert.equal(h.run('dooriPendingInvite().code'),A);assert.equal(h.count('join'),0);
});
test('received link survives reload and login, joins only on accept',async()=>{
 let h=harness({url:'https://ojjuda.kr/doori/#invite='+A});h.event('DOMContentLoaded');assert.match(h.body.title,/로그인/);assert.equal(h.count('join'),0);
 const tab=h.tab,disk=h.disk;
 h=harness({tab,disk});h.event('DOMContentLoaded');const form=h.nodes.get('accountForm');form.values={email:'unused@example.test',password:'dummy'};
 await form.onsubmit({preventDefault(){},target:form});assert.equal(h.run('dooriPendingInvite().code'),A);assert(h.nodes.has('dooriAcceptInvite'));assert.equal(h.count('join'),0);
 await h.nodes.get('dooriAcceptInvite').onclick();assert.equal(h.count('join'),1);assert.equal(h.run('remote.pair.id'),'pair');assert.equal(h.run('dooriPendingInvite()'),null);
});
test('tab storage failure preserves fragment and keeps explicit accept',async()=>{
 const h=harness({blockStorage:true,url:'https://ojjuda.kr/doori/#invite='+A});assert(h.location.hash.includes(A));assert.equal(h.run('dooriPendingInvite().code'),A);h.signed();h.run('account()');assert.equal(h.count('join'),0);await h.nodes.get('dooriAcceptInvite').onclick();assert.equal(h.count('join'),1);assert.equal(h.location.hash,'');
});
test('duplicate join clicks are blocked and stale session cannot accept',async()=>{
 const h=harness({url:'https://ojjuda.kr/doori/#invite='+A});h.signed();h.run('account()');
 const button=h.nodes.get('dooriAcceptInvite');h.holdJoin=true;const first=button.onclick();await flush();await button.onclick();assert.equal(h.count('join'),1);h.releaseJoin();await first;
 const k=harness({url:'https://ojjuda.kr/doori/#invite='+A});k.signed();k.run('account()');const stale=k.nodes.get('dooriAcceptInvite');k.signed('other','S2');await stale.onclick();assert.equal(k.count('join'),0);assert.match(k.toasts.at(-1),/계정/);
});
test('network failure preserves pending code and reenables retry',async()=>{
 const h=harness({url:'https://ojjuda.kr/doori/#invite='+B});h.signed();h.run('account()');const button=h.nodes.get('dooriAcceptInvite');h.joinFailure=true;await button.onclick();
 assert.equal(h.count('join'),1);assert.equal(button.disabled,false);assert.equal(h.run('remote.busy'),false);assert.equal(h.run('dooriPendingInvite().code'),B);
 h.joinFailure=false;await button.onclick();assert.equal(h.count('join'),2);assert.equal(h.run('remote.pair.id'),'pair');
});
test('outgoing invitation reused until expiry, renews before sharing',async()=>{
 const h=harness();h.signed();h.run('dooriConnectAccount()');await flush();assert.equal(h.inviteCount,1);const ready=h.run('dooriOwnInvite().code');
 h.run('close();dooriConnectAccount()');await flush();assert.equal(h.inviteCount,1);assert.equal(h.run('dooriOwnInvite().code'),ready);
 h.run('dooriOutgoing.expires=Date.now()-1;dooriWriteInvite(dooriOutgoingKey,dooriOutgoing)');h.inviteCode=C;await h.run('dooriShareInvitation()');assert.equal(h.inviteCount,2);assert.equal(h.count('share'),0);
 await h.run('dooriShareInvitation()');assert.equal(h.count('share'),1);assert.equal(h.calls.at(-1).data.url,'https://ojjuda.kr/doori/#invite='+C);
});
test('copy fallback, native share abort and unsupported share',async()=>{
 const h=harness();h.signed();h.run('dooriConnectAccount()');await flush();h.clipboardFailure=true;await h.run('dooriCopyInvitation()');assert.equal(h.nodes.get('dooriInviteFallback').hidden,false);assert.equal(h.nodes.get('dooriCopyValue').value,'https://ojjuda.kr/doori/#invite='+A);assert(h.nodes.get('dooriCopyValue').selected);
 h.shareFailure=Object.assign(Error('cancel'),{name:'AbortError'});await h.run('dooriShareInvitation()');assert.equal(h.run('dooriInviteSharing'),false);assert.equal(h.inviteCount,1);
 delete h.navigator.share;h.clipboardFailure=false;await h.run('dooriShareInvitation()');assert.equal(h.count('clipboard'),2);
});
test('clipboard rejection after account switch must not expose old invite in new panel',async()=>{
 const h=harness();h.signed();h.run('dooriConnectAccount()');await flush();h.copyHold=true;const old=h.run('dooriCopyInvitation()');await flush();
 h.signed('other','S2');h.inviteCode=B;h.run('close();dooriConnectAccount()');await flush();h.rejectCopy();await old;
 assert.equal(h.nodes.get('dooriInviteFallback').hidden,true);
});
test('restored session waits for state then opens acceptance without joining',async()=>{
 const disk=new Map([[sessionKey,JSON.stringify(session())]]);
 const h=harness({disk,url:'https://ojjuda.kr/doori/#invite='+A});h.event('DOMContentLoaded');
 assert.equal(h.nodes.has('dooriAcceptInvite'),false);await h.run('poll()');assert(h.nodes.has('dooriAcceptInvite'));assert.equal(h.count('join'),0);
});
test('switch-account action carries incoming invitation through logout to login',async()=>{
 const h=harness({url:'https://ojjuda.kr/doori/#invite='+A});h.signed();h.run('account()');
 await h.nodes.get('dooriSwitchAccount').onclick();assert.equal(h.run('dooriGetSession()'),null);assert.equal(h.run('dooriPendingInvite().code'),A);assert(h.nodes.has('accountForm'));assert.equal(h.count('join'),0);
});
test('inflight join result cannot overwrite a newer account',async()=>{
 const h=harness({url:'https://ojjuda.kr/doori/#invite='+A});h.signed();h.run('account()');h.holdJoin=true;
 const request=h.nodes.get('dooriAcceptInvite').onclick();await flush();h.signed('other','S2');h.run('remote.busy=true');h.releaseJoin();await request;
 assert.equal(h.run('remote.user.id'),'other');assert.equal(h.run('remote.pair'),null);assert.equal(h.run('remote.busy'),true);
});
test('newly received invitation invalidates an already displayed older accept button',async()=>{
 const h=harness({url:'https://ojjuda.kr/doori/#invite='+A});h.signed();h.run('account()');
 const older=h.nodes.get('dooriAcceptInvite');h.location.hash='invite='+B;h.event('hashchange','window');
 assert.equal(h.run('dooriPendingInvite().code'),B);await older.onclick();
 assert.equal(h.count('join'),0);assert.equal(h.run('dooriPendingInvite().code'),B);
});
test('two tabs share one cached outbound invitation under the creation lock',async()=>{
 const disk=new Map(),queues=new Map(),requests=[];
 const locks={request(name,fn){
   requests.push(name);
   const prior=queues.get(name)||Promise.resolve();
   const job=prior.catch(()=>{}).then(()=>fn({name}));
   queues.set(name,job.catch(()=>{}));
   return job;
 }};
 const one=harness({disk,locks}),two=harness({disk,locks});
 one.signed();two.signed();
 one.run('dooriConnectAccount()');two.run('dooriConnectAccount()');
 await flush();
 assert.equal(one.count('invite')+two.count('invite'),1);
 assert.equal(one.run('dooriOwnInvite().code'),two.run('dooriOwnInvite().code'));
 assert.equal(JSON.parse(disk.get(outgoingKey)).code,one.run('dooriOwnInvite().code'));
 assert.equal(one.tab.has(outgoingKey),false);assert.equal(two.tab.has(outgoingKey),false);
 assert.equal(requests.filter(name=>name==='doori-invite-create').length,2);
 one.run('close();dooriConnectAccount()');two.run('close();dooriConnectAccount()');await flush();
 assert.equal(one.count('invite')+two.count('invite'),1);
 assert.equal(one.run('dooriOwnInvite().code'),two.run('dooriOwnInvite().code'));
});
test('multiple rooms remain independent and a room selection is stored only in this tab',async()=>{
 const disk=new Map(),rooms=new Map(),one=harness({disk,rooms}),two=harness({disk,rooms});one.addRoom('A');one.addRoom('B');one.signed();two.signed();
 assert.equal(await one.run("selectSpace('A')"),true);assert.equal(await two.run("selectSpace('B')"),true);
 assert.equal(one.run('state.records[0].data.title'),'A');assert.equal(two.run('state.records[0].data.title'),'B');
 assert.equal(JSON.parse(one.tab.get(selectionKey)).id,'A');assert.equal(JSON.parse(two.tab.get(selectionKey)).id,'B');assert.equal(disk.has(selectionKey),false);
 const restored=harness({disk,rooms,tab:one.tab});await restored.run('poll()');assert.equal(restored.run('remote.pair.id'),'A');
});
test('pending invite explicitly adds another room and repeated partner join opens the existing room',async()=>{
 const h=harness({url:'https://ojjuda.kr/doori/#invite='+A});h.addRoom('A');h.signed();await h.run("selectSpace('A')");h.run('account()');
 assert.equal(h.count('join'),0);await h.nodes.get('dooriAcceptInvite').onclick();assert.equal(h.run('remote.pair.id'),'pair');assert.equal(h.run('remote.spaces.length'),2);assert(h.rooms.has('A'));
 h.location.hash='invite='+B;h.event('hashchange','window');await h.nodes.get('dooriAcceptInvite').onclick();assert.equal(h.run('remote.spaces.length'),2);assert.equal(h.run('remote.pair.id'),'pair');assert.match(h.toasts.at(-1),/이미/);
});
test('selected room can create an invitation without changing its selection',async()=>{
 const h=harness();h.addRoom('A');h.signed();await h.run("selectSpace('A')");h.run('dooriConnectAccount()');await flush();
 assert.equal(h.count('invite'),1);assert.equal(h.run('remote.pair.id'),'A');assert.equal(h.run('dooriOwnInvite().code'),A);
});
test('server consumption of a cached invite forces a fresh link without joining automatically',async()=>{
 const h=harness();h.signed();h.run('dooriConnectAccount()');await flush();assert.equal(h.inviteCount,1);
 h.consumeInvite();await h.run('poll()');assert.equal(h.run('dooriOwnInvite()'),null);assert.equal(h.count('join'),0);assert.match(h.nodes.get('dooriSendInvite').textContent,/새 초대/);
 h.inviteCode=B;await h.nodes.get('dooriSendInvite').onclick();assert.equal(h.inviteCount,2);assert.equal(h.run('dooriOwnInvite().code'),B);
});
test('cancelled form or comment confirmation leaves room, data, and selection generation intact',async()=>{
 const h=harness();h.addRoom('A');h.addRoom('B');h.signed();await h.run("selectSpace('A')");const generation=h.run('dooriContext().generation'),count=h.count('state');
 h.canDismiss=false;assert.equal(await h.run("selectSpace('B')"),false);assert.equal(h.run('remote.pair.id'),'A');assert.equal(h.count('state'),count);assert.equal(h.run('dooriContext().generation'),generation);
 h.canDismiss=true;h.commentDraft='보내지 않은 댓글';h.confirmed=false;assert.equal(await h.run("selectSpace('B')"),false);assert.equal(h.run('remote.pair.id'),'A');
 h.confirmed=true;assert.equal(await h.run("selectSpace('B')"),true);assert.equal(h.run('remote.pair.id'),'B');
});
test('every selected-room write includes its exact room and rejects an old room payload',async()=>{
 const h=harness();h.addRoom('A');h.addRoom('B');h.signed();await h.run("selectSpace('A')");
 await h.run("api('profile',{name:'새 이름'})");await h.run("api('relation',{relation:'친구'})");
 assert.equal(h.calls.find(c=>c.action==='profile').payload.payload.pair_id,'A');assert.equal(h.calls.find(c=>c.action==='relation').payload.payload.pair_id,'A');
 await h.run("selectSpace('B')");await assert.rejects(h.run("api('sync',{pair_id:'A',ops:[]})"),/공간/);assert.equal(h.count('sync'),0);
});
test('late A write response is rejected after A to B to A selection, despite the same pair id',async()=>{
 const h=harness();h.addRoom('A');h.addRoom('B');h.signed();await h.run("selectSpace('A')");h.hold('sync');
 const pending=h.run("api('sync',{pair_id:'A',ops:[]})").then(()=>null,error=>error);await flush();
 await h.run("selectSpace('B')");await h.run("selectSpace('A')");h.release('sync');const error=await pending;
 assert.match(error.message,/공간/);assert.equal(h.run('remote.pair.id'),'A');assert.equal(h.run('state.records[0].data.title'),'A');
});
test('changing selection during token refresh cancels a stale write before network dispatch',async()=>{
 const h=harness();h.addRoom('A');h.addRoom('B');h.signed();await h.run("selectSpace('A')");const stored=JSON.parse(h.disk.get(sessionKey));stored.expires=0;h.disk.set(sessionKey,JSON.stringify(stored));h.hold('refresh');
 const write=h.run("api('sync',{pair_id:'A',ops:[]})").then(()=>null,error=>error);await flush();
 const switchRoom=h.run("selectSpace('B')");await flush();h.release('refresh');const error=await write;await switchRoom;
 assert.match(error.message,/공간/);assert.equal(h.count('sync'),0);assert.equal(h.run('remote.pair.id'),'B');
});
test('late status from the previous room cannot overwrite a new room or its location',async()=>{
 const h=harness();h.addRoom('A');h.addRoom('B');h.signed();await h.run("selectSpace('A')");h.hold('status');const polling=h.run('poll()');await flush();
 await h.run("selectSpace('B')");h.release('status');await polling;assert.equal(h.run('remote.pair.id'),'B');assert.equal(h.run('state.records[0].data.title'),'B');
});
test('poll refreshes the space list without downloading room records when records_version is unchanged',async()=>{
 const h=harness();h.addRoom('A');h.signed();await h.run("selectSpace('A')");const reads=h.count('state');h.addRoom('B');
 await h.run('poll()');assert.equal(h.run('remote.spaces.length'),2);assert.equal(h.count('state'),reads);assert.equal(h.run('remote.pair.id'),'A');
});
test('poll completing after a draft opens preserves the current room data and draft',async()=>{
 const h=harness();h.addRoom('A');h.signed();await h.run("selectSpace('A')");h.rooms.get('A').records[0].data.title='new title';h.rooms.get('A').rev++;h.hold('state');
 const polling=h.run('poll()');await flush();h.run("openSheet('편집','<form id=\"draft\"><input name=\"text\"></form>')");h.release('state');await polling;
 assert.equal(h.run('state.records[0].data.title'),'A');assert.equal(h.sheet.hidden,false);
});
test('deleted selected room clears private view and keeps the remaining space list',async()=>{
 const h=harness();h.addRoom('A');h.addRoom('B');h.signed();await h.run("selectSpace('A')");h.rooms.delete('A');
 await h.run('poll()');assert.equal(h.run('remote.pair'),null);assert.equal(h.run('dooriContext().pairId'),null);assert.equal(h.run('state.records.length'),0);assert.equal(h.run('remote.spaces[0].id'),'B');assert.equal(h.tab.has(selectionKey),false);
});
test('unpair archives only the selected room and preserves both rooms and their records',async()=>{
 const h=harness();h.addRoom('A');h.addRoom('B');h.signed();
 const recordsA=structuredClone(h.rooms.get('A').records),recordsB=structuredClone(h.rooms.get('B').records);
 await h.run("selectSpace('A')");await h.run('actions.unpair()');
 assert.equal(h.calls.find(c=>c.action==='unpair').payload.payload.pair_id,'A');
 assert(h.rooms.has('A'));assert(h.rooms.has('B'));assert(h.rooms.get('A').archived_at);assert.equal(h.rooms.get('B').archived_at,null);
 assert.deepEqual(h.rooms.get('A').records,recordsA);assert.deepEqual(h.rooms.get('B').records,recordsB);
 assert.equal(h.run('remote.pair'),null);assert.equal(h.run('remote.spaces.length'),2);assert.equal(h.run('dooriContext().pairId'),null);
 await h.run("selectSpace('A')");assert(h.run('remote.pair.archived_at'));assert.equal(h.run('state.records[0].data.title'),'A');
 const count=h.count('sync');await assert.rejects(h.run("api('sync',{ops:[]})"),/읽기만/);assert.equal(h.count('sync'),count);
 await h.run('actions.unpair()');assert.equal(h.count('unpair'),1);
});
test('switching space stops the watch and revokes the exact old room lease',async()=>{
 const h=harness();h.addRoom('A');h.addRoom('B');h.signed();await h.run("selectSpace('A')");h.run("remote.watch=81;dooriLease='lease-A';remote.snap.location.mine=true");
 await h.run("selectSpace('B')");await flush();assert.equal(h.calls.filter(c=>c.action==='clearWatch')[0].id,81);
 const off=h.calls.find(c=>c.action==='location'&&c.payload.payload.mode==='off');assert.equal(off.payload.payload.pair_id,'A');assert.equal(off.payload.payload.lease,'lease-A');assert.equal(h.run('dooriLease'),null);assert.equal(h.run('remote.pair.id'),'B');
});
test('late location consent never requests GPS in a different room and cleans up its old lease',async()=>{
 const h=harness();h.addRoom('A');h.addRoom('B');h.signed();await h.run("selectSpace('A')");h.hold('location:on');const starting=h.run('startShare()');await flush();
 await h.run("selectSpace('B')");h.release('location:on');await starting;await flush();assert.equal(h.count('watchPosition'),0);assert.equal(h.count('getCurrentPosition'),0);
 const off=h.calls.find(c=>c.action==='location'&&c.payload.payload.mode==='off');assert.equal(off.payload.payload.pair_id,'A');assert.equal(off.payload.payload.lease,'lease-A');assert.equal(h.run('remote.snap.location.mine'),false);
});
test('geolocation never retimestamps an old or repeated browser sample',async()=>{
 const h=harness();h.addRoom('A');h.signed();await h.run("selectSpace('A')");h.run("dooriLease='lease-A'");
 h.ctx.oldPoint={timestamp:Date.now()-100000,coords:{latitude:1,longitude:2,accuracy:3}};h.run('dooriQueuePoint(oldPoint,dooriLocationEpoch)');await flush();assert.equal(h.count('location'),0);
 const timestamp=Date.now();h.ctx.newPoint={timestamp,coords:{latitude:1,longitude:2,accuracy:3}};h.run('dooriQueuePoint(newPoint,dooriLocationEpoch)');await flush();h.run('dooriQueuePoint(newPoint,dooriLocationEpoch)');await flush();
 const points=h.calls.filter(c=>c.action==='location'&&c.payload.payload.mode==='point');assert.equal(points.length,1);assert.equal(points[0].payload.payload.sampled_at,timestamp);
});
test('a cross-tab signout clears room records, remembered selection, and pending response ownership',async()=>{
 const h=harness();h.addRoom('A');h.signed();await h.run("selectSpace('A')");h.hold('sync');const request=h.run("api('sync',{ops:[]})").then(()=>null,error=>error);await flush();
 h.disk.delete(sessionKey);h.event('storage','window',{key:sessionKey});assert.equal(h.run('remote.user'),null);assert.equal(h.run('remote.pair'),null);assert.equal(h.run('remote.spaces.length'),0);assert.equal(h.tab.has(selectionKey),false);
 h.release('sync');const error=await request;assert(error);assert.equal(h.run('state.demo'),true);
});
test('cold new and legacy notification links force the first restored request to the space list',async()=>{
 for(const hash of ['#spaces','#hearts']){
  const disk=new Map([[sessionKey,JSON.stringify(session())]]),tab=new Map([[selectionKey,JSON.stringify({user:'one',instance:'S1',id:'A'})]]);
  const h=harness({disk,tab,push:true,url:'https://ojjuda.kr/doori/'+hash});h.addRoom('A');h.addRoom('B');
  assert.equal(h.run('dooriContext().pairId'),null);assert.equal(tab.has(selectionKey),false);
  await h.run('poll()');h.event('DOMContentLoaded');await flush();
  assert.equal(h.calls.find(c=>c.action==='state').payload.payload.pair_id,null);assert.equal(h.run('remote.pair'),null);assert.equal(h.run('remote.spaces.length'),2);assert.equal(h.location.hash,'');
 }
});
test('account-wide device subscription works from the list, persists across rooms and clears on logout',async()=>{
 const h=harness({push:true});h.addRoom('A');h.addRoom('B');h.signed();h.ctx.Notification={permission:'granted'};h.ctx.pushKey=Buffer.from([4,...Array(64).fill(7)]).toString('base64');
 h.run(`let deviceStore=null,pushCalls=[],unsubscribed=0;dooriPushSupport=()=>true;
 dooriPushStore=async(mode,value,expected)=>{if(mode==='readonly')return deviceStore;if(expected&&(deviceStore?.instance!==expected.instance||deviceStore?.endpoint!==expected.endpoint))return false;deviceStore=value;return true;};
 const fakeSubscription={endpoint:'https://push.example.test/device',unsubscribe:async()=>{unsubscribed++;return true;}};
 dooriRegistration=async()=>({pushManager:{getSubscription:async()=>fakeSubscription,subscribe:async()=>fakeSubscription},getNotifications:async()=>[]});
 dooriPushCall=async(action,payload)=>{pushCalls.push({action,payload});return action==='publicKey'?{publicKey:pushKey}:{ok:true};};
 `);
 await h.run('dooriPushEnable()');assert.equal(h.run('deviceStore.scope'),'account');assert.equal(h.run('deviceStore.pair'),undefined);assert.equal(h.run("pushCalls.find(c=>c.action==='subscribe').payload.pair_id"),'A');
 await h.run("selectSpace('A')");assert.equal(h.run('!!dooriPushMatches(deviceStore)'),true);await h.run("selectSpace('B')");assert.equal(h.run('!!dooriPushMatches(deviceStore)'),true);
 await h.run('actions.unpair()');assert.equal(h.run('!!dooriPushMatches(deviceStore)'),true);assert.equal(h.run('unsubscribed'),0);
 await h.run("api('logout')");await flush();assert.equal(h.run('deviceStore'),null);assert(h.run('unsubscribed')>0);
});
(async()=>{let failures=0;for(const t of cases){try{await t.fn();console.log('PASS '+t.name)}catch(error){failures++;console.log('FAIL '+t.name+' -> '+error.message)}}process.exitCode=failures?1:0})()
