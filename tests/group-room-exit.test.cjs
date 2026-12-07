const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const first='10000000-0000-4000-8000-000000000001',second='20000000-0000-4000-8000-000000000002';
const source=fs.readFileSync(path.join(__dirname,'../groups/app.js'),'utf8')
 .replace('void initialize();',`
user={id:'member'};
rooms=[{id:'${first}'},{id:'${second}'}];
render=()=>{document.getElementById('app').textContent=roomId||'groups';};
loadFeed=async()=>{};showSharedInvitation=async()=>{};
window.fixture={route,idle:()=>!pendingDialogDismiss,room:index=>route(rooms[index].id)};
`)
 .replace("if(!document.body.classList.contains('world-redesign'))mount();",'window.__board=mount();');
function fixture(){
 const dom=new JSDOM('<!doctype html><main id="app"></main><div id="toast"></div>',{url:'https://group-exit.test/before',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){if(!this.open)return;this.open=false;w.setTimeout(()=>this.dispatchEvent(new w.Event('close')),0);};
 w.history.pushState({retained:'yes'},'','/world.html?tab=group');w.eval(source);
 const tick=()=>new Promise(resolve=>w.setTimeout(resolve,0));
 const settle=async()=>{
  await tick();await tick();await tick();
  for(let i=0;i<100;i++){
   if(w.fixture.idle())return;
   await tick();
  }
  throw Error('Group history did not settle');
 };
 return {w,api:w.fixture,board:w.__board,settle,close:()=>w.close()};
}
// The world navigation records another tab as a new entry, keeping the group's
// payload but moving to a different visit of the same Agit document.
function visitAnotherTab(f,id){
 const room={...f.w.history.state};
 f.w.history.pushState({...room,ojjudaWorldHistory:{version:1,session:'fixture',index:1,route:{tab:'hub'}}},'','/world.html?tab=hub');
 f.w.history.pushState({...room,ojjudaWorldHistory:{version:1,session:'fixture',index:2,route:{tab:'group'}}},'','/world.html?tab=group#room='+id);
}
test('Back inside a room after another Agit tab keeps the group list',async()=>{
 const f=fixture();try{
  f.api.room(0);await f.settle();
  assert.equal(f.w.location.hash,'#room='+first);
  const roomState=f.w.history.state;
  visitAnotherTab(f,first);
  assert.equal(f.w.location.hash,'#room='+first);
  assert.equal(f.board.back(),true);await f.settle();
  assert.equal(f.w.location.hash,'','the room closes on its own entry');
  assert.equal(f.w.location.pathname,'/world.html');
  assert.doesNotMatch(f.w.location.href,/tab=hub/,'Back never lands on the tab visited in between');
  assert.equal(f.w.history.state.ojjudaWorldHistory.index,2,'the group entry is replaced, not traversed');
  assert.equal(f.w.document.getElementById('app').textContent,'groups');
  assert.equal(f.w.history.state.ojjudaGroupDirectory,undefined,'the list no longer claims a room');
  assert.equal(roomState.retained,'yes');
 }finally{f.close();}
});
test('Back inside a room opened from its list returns to that same entry',async()=>{
 const f=fixture();try{
  f.api.room(0);await f.settle();
  assert.equal(f.board.back(),true);await f.settle();
  assert.equal(f.w.location.hash,'');
  assert.equal(f.w.location.pathname,'/world.html');
  assert.equal(f.w.document.getElementById('app').textContent,'groups');
  assert.equal(f.board.back(),false,'the list has no higher group screen');
 }finally{f.close();}
});
test('The list button recovers when a history traversal never arrives',async()=>{
 const f=fixture();try{
  f.api.room(0);await f.settle();
  const go=f.w.history.go.bind(f.w.history);
  f.w.history.go=()=>{};
  assert.equal(f.board.back(),true,'the first press starts a traversal');
  f.w.history.go=go;
  await new Promise(resolve=>f.w.setTimeout(resolve,1400));
  assert.equal(f.board.back(),true,'the lock is released so the list button still answers');
  await f.settle();
  assert.equal(f.w.location.hash,'');
  assert.equal(f.w.document.getElementById('app').textContent,'groups');
 }finally{f.close();}
});
test('The group menu leaves an opened room for its list',async()=>{
 const f=fixture();try{
  assert.equal(f.board.returnHome(),false,'the list itself has nothing to leave');
  f.api.room(1);await f.settle();
  assert.equal(f.w.location.hash,'#room='+second);
  assert.equal(f.board.returnHome(),true);await f.settle();
  assert.equal(f.w.location.hash,'');
  assert.equal(f.w.document.getElementById('app').textContent,'groups');
  assert.equal(f.board.returnHome(),false);
 }finally{f.close();}
});
