// Exercise the production submit/receive paths with two independent browser
// sessions and the same local Postgres and game-action fixture as board takeover.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('./board-takeover-fixture.cjs');
const root=path.join(__dirname,'..'),origin='https://janggi-sync.test';

function entry(){
 const html=fs.readFileSync(path.join(root,'world.html'),'utf8').replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g,'');
 const start=html.indexOf('j1(()=>H());gm(');
 assert.ok(start>0);
 return html.slice(0,start)+`
D.online=false;S={};g.tab='arcade';qt=true;H();
const actor=new URL(location.href).searchParams.get('actor');
let sub;
S={
 from(table){return {select(){return this},eq(_key,id){this.id=id;return this},maybeSingle(){return window.fixtureRead(this.id)}}},
 rpc:async(name,args)=>name==='game_resign'?window.fixtureResign(args):{data:[],error:null},
 functions:{invoke:(_,args)=>window.fixtureMove(args.body)},
 channel(){return {on(_event,_filter,receive){sub=receive;return this},subscribe(){return this}}},
 removeChannel(){sub=null}
};
D.online=true;D.user={id:actor};
window.linkTest={
 open:kl,
 step:i=>g2(i),
 deliver:record=>sub?.({new:record}),
 snapshot:()=>({n:E.moves.length,over:E.over||null,s:E.s,ready:$l(),syncing:!!E.online.syncing,busy:!!E.online.moveBusy})
};
`+html.slice(html.indexOf('</script>',start));
}

test('two participants converge after a dropped send or lost acknowledgement without duplicate writes',{timeout:90000},async()=>{
 const service=await createFixture();
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 try{
  const html=entry(),game=await service.create('janggi'),errors=[];
  const players=[];
  let writes=0,fault='drop',offline=false,resignations=0;
  for(const [seat,user] of service.ids.entries()){
   const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
   p.on('pageerror',error=>errors.push(error.message));
   await p.exposeFunction('fixtureRead',async id=>seat===0&&offline?{error:'offline'}:{data:await service.read(user,id)});
   await p.exposeFunction('fixtureResign',async args=>{
    resignations++;
    if(resignations===1)return {error:{message:'offline'}};
    if(resignations===2)return {error:null,data:null}; // No-op RPC.
    const result=await service.rpc(user,'game_resign',args);
    assert.ok(!result.error);
    throw Error('lost acknowledgement');
   });
   await p.exposeFunction('fixtureMove',async body=>{
    writes++;
    if(fault==='drop'){offline=true;throw Error('offline')}
    const result=await service.call(user,body);
    if(result.error)throw Error(result.error.message);
    if(fault==='lost'){offline=true;throw Error('reply lost')}
    return result;
   });
   await p.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/world.html')return route.fulfill({contentType:'text/html',body:html});
    const file=path.resolve(root,'.'+url.pathname);
    return file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.abort();
   });
   await p.goto(origin+'/world.html?actor='+user);
   await p.evaluate(row=>linkTest.open(row),game);players.push(p);
  }
  const [first,second]=players;
  const step=(p,f,t)=>p.evaluate(([from,to])=>{linkTest.step(from);linkTest.step(to)},[f,t]);
  const state=p=>p.evaluate(()=>linkTest.snapshot());
  const reconnect=async p=>{
   offline=false;
   await p.evaluate(()=>window.dispatchEvent(new Event('online')));
   await p.waitForFunction(()=>!linkTest.snapshot().syncing);
  };
  assert.equal((await state(first)).ready,true);
  assert.equal((await state(second)).ready,false);
  await step(first,54,45);
  await first.waitForFunction(()=>linkTest.snapshot().syncing);
  assert.equal((await state(first)).ready,false);
  await reconnect(first);
  assert.equal((await state(first)).n,0);
  fault='lost';
  await step(first,54,45);
  await first.waitForFunction(()=>linkTest.snapshot().syncing);
  const saved=await service.read(service.ids[1],game.id);
  assert.equal(saved.moves.length,1);
  await second.evaluate(row=>{linkTest.deliver(row);linkTest.deliver(row)},saved);
  await reconnect(first);
  assert.equal((await state(first)).n,1);
  assert.deepEqual((await state(first)).s,(await state(second)).s);
  fault=null;
  await step(second,27,36);
  await second.waitForFunction(()=>!linkTest.snapshot().busy);
  const latest=await service.read(service.ids[0],game.id);
  assert.equal(latest.moves.length,2);
  await first.evaluate(([last,stale])=>{linkTest.deliver(last);linkTest.deliver(stale)},[latest,saved]);
  assert.deepEqual((await state(first)).s,(await state(second)).s);
  assert.equal((await state(first)).ready,true);
  assert.equal((await state(first)).n,2);
  assert.equal(writes,3);
  const resign=async confirm=>{
   await first.locator('[data-act=bd-resign]').click();
   const dialog=first.locator('dialog.jg-resign');
   await dialog.waitFor();
   if(confirm==='escape')await first.keyboard.press('Escape');
   else await dialog.getByRole('button',{name:confirm?'기권':'취소',exact:true}).click();
   await dialog.waitFor({state:'detached'});
   await first.waitForFunction(()=>!linkTest.snapshot().busy);
  };
  await resign(false);await resign('escape');
  assert.equal(resignations,0);
  assert.equal((await state(first)).ready,true);
  for(const count of [1,2]){
   await resign(true);
   const snapshot=await state(first);
   assert.equal(resignations,count);
   assert.equal(snapshot.n,2);assert.equal(snapshot.over,null);
   assert.equal(snapshot.ready,true);
   assert.equal((await service.read(service.ids[1],game.id)).status,'playing');
  }
  await resign(true);
  const end=await service.read(service.ids[1],game.id);
  assert.equal(end.status,'done');
  await second.evaluate(row=>linkTest.deliver(row),end);
  assert.equal((await state(first)).over.result,'h');
  assert.equal((await state(first)).over.reason,'resign');
  assert.deepEqual((await state(first)).over,(await state(second)).over);
  assert.equal(resignations,3);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await service.close()}
});
