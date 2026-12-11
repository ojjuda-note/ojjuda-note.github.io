const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const root=process.env.ADMIN_WEB_ROOT||path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function defer(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function setup(t,files=[]){
  const dom=new JSDOM('<main></main>',{url:'https://ojjuda.test/admin/',runScripts:'outside-only'});
  const w=dom.window,container=w.document.querySelector('main');
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.confirm=()=>false;
  for(const file of files)w.eval(read(file));
  t.after(()=>dom.window.close());
  return {w,container};
}
function named(container,name){return [...container.querySelectorAll('button')].find(b=>b.textContent===name);}
function submit(w,form){form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));}

test('an older group failure cannot overwrite the newer search result',async t=>{
  const {w,container}=setup(t,['admin/groups.js']);
  const calls=[];
  w.OjjudaAdminGroups.mount({container,getAdminId:()=> 'fixture-admin',isCurrent:()=>true,
    client:{rpc(){const d=defer();calls.push(d);return d.promise;}}});
  const form=container.querySelector('[data-ag-search]');
  form.elements.query.value='새 검색';submit(w,form);
  assert.equal(calls.length,2);
  calls[1].resolve({data:[{id:'new-result',room_name:'새 모임',author_name:'검수',created_at:'2026-12-11T00:00:00Z',updated_at:'2026-12-11T00:00:00Z',kind:'post',body:'최신 글',media:[]}],error:null});
  await tick();
  calls[0].resolve({data:null,error:Error('오래된 오류')});await tick();
  assert.match(container.querySelector('[data-ag-list]').textContent,/최신 글/);
  assert.doesNotMatch(container.textContent,/오래된 오류|목록을 불러오지 못했어요/);
  assert.equal(container.querySelector('[data-ag-refresh]').disabled,false);
});

async function prompts(t,write){
  const {w,container}=setup(t,['admin/drinking-prompts.js']);
  const calls=[];
  const client={auth:{onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};}},
    async rpc(name,args){calls.push({name,...args});
      if(args.p_action==='list'||args.p_action==='admin_list')return {data:{items:[{id:1,kind:'bomb',text:'기존 문구',revision:1},{id:2,kind:'bomb',text:'다른 문구',revision:1}],next:5},error:null};
      return write?write(name,args):{data:{ok:true},error:null};
    }};
  const controller=w.OjjudaAdminDrinkingPrompts.mount({container,client,getAdminId:()=> 'fixture-admin',isCurrent:()=>true});
  await tick();
  named(container,'새 항목 추가').click();
  const body=container.querySelector('.drink-admin-edit [name="text"]');
  body.value='저장하지 않은 문구';body.dispatchEvent(new w.Event('input',{bubbles:true}));
  return {w,container,controller,calls,body};
}

test('cancelled refresh, tabs, game, search and editor changes retain a prompt draft',async t=>{
  const {w,container,controller,calls,body}=await prompts(t);
  let confirms=0;w.confirm=()=>{confirms++;return false;};
  assert.equal(controller.canLeave(),true);assert.equal(controller.hasDraft(),true);
  await controller.refresh();
  named(container,'등록 대기').click();
  const select=container.querySelector('#drink-catalog-kind');
  select.value='liar';select.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(select.value,'bomb');
  const search=container.querySelector('input[type="search"]');search.value='찾기';submit(w,search.form);
  named(container,'수정').click();
  assert.equal(container.querySelector('.drink-admin-edit [name="text"]'),body);
  assert.equal(body.value,'저장하지 않은 문구');
  assert.equal(calls.length,1);
  assert.ok(confirms>=5);
});

test('a pending prompt save cannot repeat and a successful save clears the draft',async t=>{
  const pending=defer();
  const {w,container,controller,calls}=await prompts(t,()=>pending.promise);
  const form=container.querySelector('.drink-admin-edit');
  submit(w,form);submit(w,form);
  assert.equal(calls.filter(x=>x.p_action==='add').length,1);
  assert.equal(controller.canLeave(),false);
  assert.equal(named(container,'새로고침').disabled,true);
  pending.resolve({data:{ok:true},error:null});await tick();await tick();
  assert.equal(container.querySelector('.drink-admin-edit'),null);
  assert.equal(controller.canLeave(),true);
  assert.equal(named(container,'새로고침').disabled,false);
});

test('duplicate or concurrent-change errors keep the typed prompt for correction',async t=>{
  let reason='duplicate_prompt';
  const {w,container,controller,body}=await prompts(t,()=>({data:null,error:Error(reason)}));
  for(reason of ['duplicate_prompt','stale_revision','network unavailable']){
    submit(w,container.querySelector('.drink-admin-edit'));await tick();
    assert.equal(container.querySelector('.drink-admin-edit [name="text"]'),body);
    assert.equal(body.value,'저장하지 않은 문구');
    assert.equal(named(container,'새로고침').disabled,false);
    assert.equal(controller.canLeave(),true);assert.equal(controller.hasDraft(),true);
  }
});

function library(t){
  const {w,container}=setup(t,['app/world/world-themes.js','features/home/agit-welcome.js','admin/asset-library.js']);
  const controller=w.OjjudaAdminAssetLibrary.mount({container,getAdminId:()=> 'fixture-admin',isCurrent:()=>true});
  return {w,container,controller};
}

test('back closes the welcome preview and then the local image dialog',t=>{
  const {w,container,controller}=library(t);
  container.querySelector('[data-library-open^="popup-"]').click();
  assert.equal(w.OjjudaAgitWelcome.isOpen(),true);
  assert.equal(controller.handleBack(),true);
  assert.equal(w.OjjudaAgitWelcome.isOpen(),false);
  container.querySelector('[data-library-open^="theme-"]').click();
  assert.equal(container.querySelector('dialog').open,true);
  assert.equal(controller.handleBack(),true);
  assert.equal(container.querySelector('dialog').open,false);
  assert.equal(controller.handleBack(),false);
});

test('leaving the asset library removes a preview hosted outside its container',t=>{
  const {w,container,controller}=library(t);
  container.querySelector('[data-library-open^="popup-"]').click();
  assert.equal(w.OjjudaAgitWelcome.isOpen(),true);
  controller.destroy();
  assert.equal(w.OjjudaAgitWelcome.isOpen(),false);
  assert.equal(w.document.querySelector('.agit-welcome-overlay'),null);
});
