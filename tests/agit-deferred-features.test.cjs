const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function fixture() {
  const added = [], timers = new Map();
  const style = {dataset:{worldFeature:'support',href:'/note/support.css?v=fixture'},removeAttribute(name){delete this[name];}};
  const window = {};
  let timerId = 0;
  vm.runInNewContext(read('app/world/world-deferred-features.js'), {
    window, document:{querySelectorAll:()=>[style], createElement:()=>({remove(){this.removed=true;}}),head:{append(node){added.push(node);}}},
    setTimeout(callback){timers.set(++timerId,callback);return timerId;},clearTimeout(id){timers.delete(id);}
  });
  return {window, added, style, timers, load:name=>window.OjjudaWorldDeferred.load(name)};
}
test('optional panels make no initial request and share a concurrent first opening', async () => {
  const f=fixture();
  assert.equal(f.added.length,0);assert.equal(f.style.href,undefined);
  const first=f.load('support'),second=f.load('support');
  assert.equal(f.added.length,1,'concurrent openings share one script');
  assert.equal(f.style.href,'/note/support.css?v=fixture');
  f.window.OjjudaNoteSupport={open(){}};
  f.added[0].onload();f.style.onload();
  assert.equal(await first,f.window.OjjudaNoteSupport);
  assert.equal(await second,f.window.OjjudaNoteSupport);
  await f.load('support');
  assert.equal(f.added.length,1,'successful panels are reused');
  assert.equal(f.timers.size,0);
});
test('a failed script can retry without reloading its successful stylesheet', async () => {
  const f=fixture(),first=f.load('support');
  f.style.onload();f.added[0].onerror();
  await assert.rejects(first,/optional_feature_unavailable/);
  const loadedStyleHandler=f.style.onload,second=f.load('support');
  assert.equal(f.added.length,2);
  assert.equal(f.added[0].removed,true);
  assert.equal(f.style.onload,loadedStyleHandler);
  f.window.OjjudaNoteSupport={open(){}};f.added[1].onload();
  await second;
});
test('a timed out request keeps the same pending script for a later click', async () => {
  const f=fixture(),first=f.load('deletion');
  [...f.timers.values()][0]();
  await assert.rejects(first,/optional_feature_timeout/);
  const second=f.load('deletion');
  assert.equal(f.added.length,1);
  f.window.OjjudaAccountDeletion={run(){}};f.added[0].onload();
  await second;
});
test('an optional stylesheet failure is retried before opening the already loaded script', async () => {
  const f=fixture(),first=f.load('support');
  f.window.OjjudaNoteSupport={open(){}};f.added[0].onload();f.style.onerror();
  await assert.rejects(first,/optional_feature_unavailable/);
  assert.equal(f.style.href,undefined);
  const second=f.load('support');
  assert.equal(f.added.length,1);
  f.style.onload();await second;
});
function supportFixture() {
  const source=read('world.html');
  const start=source.indexOf('var worldSupportRequest=0;'),end=source.indexOf('async function openWorldInquiryLink(',start);
  const calls=[],messages=[];let ready;
  const pending=new Promise(resolve=>{ready=resolve;});
  const context={D:{online:true,user:{id:'first'}},location:{href:'https://fixture/world.html?tab=hub'},
    window:{OjjudaWorldDeferred:{load:()=>pending}},z:()=>({firstElementChild:null}),M:text=>messages.push(text),
    dt:()=>calls.push('close'),ensureSharedSupport:()=>calls.push('install')};
  vm.runInNewContext(source.slice(start,end),context);
  return {context,calls,messages,ready(){context.window.OjjudaNoteSupport={open:id=>calls.push(id)};ready();}};
}
test('a delayed support panel does not open after navigation or an account change', async () => {
  for (const change of [f=>{f.context.location.href+='&changed=1';},f=>{f.context.D.user.id='second';}]) {
    const f=supportFixture(),opening=f.context.openWorldSupport('open','inquiry');
    change(f);f.ready();
    assert.equal(await opening,false);assert.deepEqual(f.calls,[]);
  }
});
test('the first support click opens once after its assets are ready', async () => {
  const f=supportFixture(),first=f.context.openWorldSupport('open','first'),last=f.context.openWorldSupport('open','last');
  f.ready();assert.equal(await first,false);assert.equal(await last,true);
  assert.deepEqual(f.calls,['install','close','last']);
});
test('administrator inquiries wait for the shared support panel and render once it is ready', async () => {
  const world=read('world.html'),start=world.indexOf('var worldAdminLoading=null;'),end=world.indexOf('var mountedOperationsContainer=',start);
  let resolveSupport,ready=false,renders=0,loads=0;
  const loading=new Promise(resolve=>{resolveSupport=resolve;});
  const context={L:{tab:'feedback'},D:{user:{id:'admin'},isAdmin:true},g:{tab:'admin'},
    window:{OjjudaAdminAssets:{loadTab:()=>null},OjjudaWorldDeferred:{ready:()=>ready,load(){loads++;return loading;}}},
    H:()=>{renders++;},document:{querySelector:()=>null}};
  vm.runInNewContext(world.slice(start,end),context);
  context.ensureWorldAdminAssets();context.ensureWorldAdminAssets();
  assert.equal(loads,1);assert.equal(renders,0);
  ready=true;resolveSupport();await loading;await new Promise(setImmediate);
  assert.equal(renders,1);
  context.ensureWorldAdminAssets();
  assert.equal(loads,1,'a rendered administrator panel does not enter a reload loop');
  assert.equal(context.worldAdminLoading,null);
});
test('photo editing ignores a closed modal, detached opener, navigation and account changes while loading', async () => {
  const world=read('world.html'),start=world.indexOf('async function openWorldProfilePhoto('),end=world.indexOf('function worldProfileOwner()',start);
  for(const change of [f=>{f.context.D.user.id='second';},f=>{f.root.firstElementChild=null;},f=>{f.button.isConnected=false;},f=>{f.context.location.href+='&left=1';}]) {
    let ready,opens=0;
    const root={firstElementChild:{}},button={isConnected:true};
    const context={worldPhotoOpenRequest:0,D:{online:true,user:{id:'first'}},location:{href:'https://fixture/world.html?tab=my'},
      z:()=>root,worldPhotoApi:()=>new Promise(resolve=>{ready=()=>resolve({open(){opens++;}});}),M(){},rememberWorldProfileDraft(){},$:{me:{}}};
    vm.runInNewContext(world.slice(start,end),context);
    const opening=context.openWorldProfilePhoto(button);
    change({context,root,button});ready();await opening;
    assert.equal(opens,0);
  }
});
test('a cancelled withdrawal cannot start after its deferred code finishes loading', async () => {
  const world=read('world.html'),start=world.indexOf('async function ly('),end=world.indexOf('var mm=',start);
  for(const change of [f=>{f.root.firstElementChild=null;},f=>{f.button.isConnected=false;},f=>{f.context.location.href+='&left=1';},f=>{f.context.g.tab='hub';},f=>{f.context.D.user.id='other';}]) {
    let ready,runs=0;
    const button={isConnected:true,disabled:false},modal={isConnected:true,contains:node=>node===button},root={firstElementChild:modal};
    const context={D:{online:true,user:{id:'first'}},g:{tab:'my'},location:{href:'https://fixture/world.html?tab=my'},$:{me:{nick:'fixture'}},S:{},
      z:selector=>selector==='#modal-root'?root:{value:'fixture'},M(){},console,
      window:{OjjudaWorldDeferred:{load:()=>new Promise(resolve=>{ready=()=>{context.window.OjjudaAccountDeletion={run(){runs++;}};resolve();};})}}};
    vm.runInNewContext(world.slice(start,end),context);
    const withdrawing=context.ly(button);
    change({context,root,button});ready();await withdrawing;
    assert.equal(runs,0,'no server cleanup begins after cancellation');
  }
});
test('publishing changed cleanup rules refreshes the deferred loader and its shell cache key', t => {
  const {execFileSync}=require('node:child_process'),{createHash}=require('node:crypto');
  const site=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'agit-panel-cache-'));
  t.after(()=>fs.rmSync(site,{recursive:true,force:true}));
  const write=(file,content)=>{const target=path.join(site,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,content);};
  for(const file of ['version.json','features/arcade/version.json','park/version.json'])write(file,'{"version":"1.0.0"}');
  write('world.html',`var Go="0.0.0"; const releases={arcade:{name:'오락실',version:'0.0.0'},park:{name:'공원',version:'0.0.0'}}; <script src="/app/world/world-deferred-features.js?v=old"></script>`);
  write('park/index.html','<script src="/features/account/account-deletion.js?v=old"></script>');
  write('app/world/world-deferred-features.js',`const asset='/features/account/account-deletion.js?v=old'; const following='preserved';`);
  const stamp=()=>execFileSync(process.execPath,[path.join(__dirname,'../scripts/sync-section-versions.mjs'),site]);
  const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,12);
  for(const code of ['/* cleanup one */','/* cleanup two */']) {
    write('features/account/account-deletion.js',code);stamp();
    const loader=fs.readFileSync(path.join(site,'app/world/world-deferred-features.js'),'utf8');
    assert.ok(loader.includes(`account-deletion.js?v=${hash(code)}'`));
    assert.ok(loader.includes("const following='preserved';"),'single-quoted URLs cannot consume the rest of the script');
    assert.ok(fs.readFileSync(path.join(site,'park/index.html'),'utf8').includes(hash(code)));
    assert.ok(fs.readFileSync(path.join(site,'world.html'),'utf8').includes(`world-deferred-features.js?v=${hash(loader)}`));
  }
});
test('confirmed withdrawal starts once and preserves its account guard after cleanup begins', async () => {
  const world=read('world.html'),start=world.indexOf('async function ly('),end=world.indexOf('var mm=',start);
  let ready,runs=0;
  const button={isConnected:true,disabled:false},modal={isConnected:true,contains:node=>node===button},root={firstElementChild:modal};
  const context={D:{online:true,user:{id:'first'}},g:{tab:'my'},location:{href:'https://fixture/world.html?tab=my'},$:{me:{nick:'fixture'}},S:{},
    z:selector=>selector==='#modal-root'?root:{value:'fixture'},M(){},console,
    window:{OjjudaWorldDeferred:{load:()=>new Promise(resolve=>{ready=()=>{context.window.OjjudaAccountDeletion={run({isCurrent}){
      runs++;root.firstElementChild=null;button.isConnected=false;
      assert.equal(isCurrent(),true,'an already started cleanup retains its original account-bound lifecycle');
      context.D.online=false;
    }};resolve();};})}}};
  vm.runInNewContext(world.slice(start,end),context);
  const withdrawing=context.ly(button);ready();await withdrawing;assert.equal(runs,1);
});
