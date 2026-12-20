const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('reconnected arcade entry retries once and removes its listener on exit',async t=>{
 const dom=new JSDOM('<dialog><iframe></iframe></dialog>',{runScripts:'outside-only'});
 const w=dom.window;t.after(()=>w.close());
 w.eval(fs.readFileSync(path.join(__dirname,'../shared/games/game-session.js'),'utf8'));
 let online=false,opened=0,reads=0;
 Object.defineProperty(w.navigator,'onLine',{get:()=>online});
 const session=w.OjjudaGameSession.create({dialog:w.document.querySelector('dialog'),frame:w.document.querySelector('iframe'),
  authorized:()=>true,available:()=>true,dispose:()=>{},invoke:async body=>{
   assert.equal(body.action,'mine');reads++;
   if(!online)throw Error('offline');
   return {ok:true,room:null};
  }});
 assert.equal(await session.enter(()=>opened++),false);
 online=true;
 const reconnect=()=>w.dispatchEvent(new w.Event('online'));
 reconnect();reconnect();await tick();
 assert.equal(opened,1);assert.equal(reads,2);assert.equal(session.ready,true);
 await session.close();reconnect();await tick();assert.equal(reads,3);
});
test('restoring onecard from browser cache only reads current state',async t=>{
 const bus=new EventTarget(),calls=[];
 for(const name of ['addEventListener','removeEventListener']){
  const old=globalThis[name];
  globalThis[name]=bus[name].bind(bus);
  t.after(()=>{if(old)globalThis[name]=old;else delete globalThis[name];});
 }
 const {createOnlineClient}=await import('../games/onecard/online.mjs');
 const client=createOnlineClient({invoke:async body=>{
  calls.push(body.action);
  return {ok:true,userId:'a',room:{id:'r',version:1,status:'waiting',players:[]}};
 }});
 t.after(()=>client.close());
 await client.enter();
 const restore=()=>bus.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));
 restore();restore();await tick();client.close();restore();await tick();
 assert.deepEqual(calls,['mine','read']);
});
