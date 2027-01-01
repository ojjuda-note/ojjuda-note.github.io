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
 prepare:async material=>{
  qt=false;
  jgSetView(material);jgCinema=true;jgPaperEnabled=true;
  if(material==='flat')await jgLoadInk();
 },
 records:()=>jgRecentReplays().map(rec=>({n:rec.moves.length,result:rec.over.result,reason:rec.over.reason})),
 film:()=>E.anim?.film?.cues||[],
 pending:()=>E.pendingAction,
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

test('only a confirmed online mate plays and it survives duplicate delivery, a lost reply and reload',{timeout:110000},async()=>{
 const service=await createFixture();
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
 let release,network='empty';
 try{
  const html=entry(),errors=[];
  // Mirror an engine match into the fixture's left-right formation.
  const mirror=n=>n+8-2*(n%9);
  const moves=[[54,55],[31,30],[87,68],[27,28],[81,0],[19,55],[56,55],[13,12],[0,1],[12,13],[1,2],[8,17],[70,66],[13,4],[2,3]].map(([f,t])=>({f:mirror(f),t:mirror(t)}));
  let writes=0;
  async function setup(){
   const game=await service.create('janggi');
   for(const [i,m] of moves.slice(0,-1).entries()){
    const r=await service.call(service.ids[i%2],{action:'game_move',p_id:game.id,p_ply:i,p_move:m});
    assert.equal(r.error,null,'failed to set up '+(i+1)+' '+JSON.stringify(r.error));
   }
   const row=await service.read(service.ids[0],game.id);
   assert.equal(row.moves.length,14);
   return row;
  }
  const before=await setup();
  const players=[];
  for(const [seat,user] of service.ids.entries()){
   const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'no-preference'});
   p.setDefaultTimeout(20000);
   p.on('pageerror',e=>errors.push(e.message));
   await p.exposeFunction('fixtureRead',async id=>network==='lost'&&id===before.id
    ?{data:before} // Only the subscription can confirm this turn.
    :{data:await service.read(user,id)});
   await p.exposeFunction('fixtureMove',async body=>{
    writes++;
    if(network==='empty'||network==='resign'){
     await new Promise(resolve=>{release=resolve});
     return {data:null,error:null}; // A broken reply without a commit.
    }
    const result=await service.call(user,body);
    if(result.error)throw Error(result.error.message);
    if(network==='http')return result;
    await new Promise(resolve=>{release=resolve});
    throw Error('successful transaction, missing acknowledgement');
   });
   await p.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/world.html')return route.fulfill({contentType:'text/html',body:html});
    const file=path.resolve(root,'.'+url.pathname);
    return file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.abort();
   });
   await p.goto(origin+'/world.html?actor='+user);
   await p.evaluate(value=>linkTest.prepare(value),seat===0?'cyber':'flat');
   await p.evaluate(row=>linkTest.open(row),before);
   if(!seat)await p.locator('#bd-root .jg-projected').waitFor();
   players.push(p);
  }
  const [first,second]=players;
  const status=page=>page.evaluate(()=>({state:linkTest.snapshot(),films:linkTest.film(),archive:linkTest.records()}));
  const move=()=>first.evaluate(m=>{linkTest.step(m.f);linkTest.step(m.t)},moves.at(-1));
  const submit=async(count=0)=>{
   await move();
   const predicted=await status(first);
   assert.equal(predicted.state.busy,true);
   assert.equal(predicted.state.over,null);
   assert.equal(predicted.archive.length,count);
   assert.deepEqual(predicted.films,[],'no retreat until the server accepts the move');
   for(let i=0;i<180&&!release;i++)await new Promise(resolve=>setTimeout(resolve,25));
   assert.ok(release);
  };
  await submit();
  release();release=null;
  await first.waitForFunction(()=>linkTest.snapshot().n===14&&linkTest.snapshot().ready);
  const rejected=await status(first);
  assert.deepEqual(rejected.films,[]);
  assert.equal(rejected.state.over,null);
  assert.equal(rejected.archive.length,0);
  network='lost';
  await submit();
  const accepted=await service.read(service.ids[1],before.id);
  assert.equal(accepted.status,'done');
  assert.equal(accepted.reason,'checkmate');
  assert.equal(accepted.result,'p1');
  for(const page of players){
   await page.evaluate(([final,stale])=>{linkTest.deliver(final);linkTest.deliver(stale);linkTest.deliver(final)},[accepted,before]);
   await page.waitForFunction(()=>linkTest.snapshot().over?.reason==='checkmate');
  }
  await first.waitForFunction(()=>!linkTest.snapshot().busy);
  const delivered=await Promise.all(players.map(status));
  release();release=null;
  await first.evaluate(()=>linkTest.pending());
  const end=await Promise.all(players.map(status));
  assert.equal(writes,2);
  for(const q of [...delivered,...end]){
   assert.equal(q.state.n,15);assert.equal(q.state.over.result,'c');
   assert.deepEqual(q.archive,[{n:15,result:'c',reason:'checkmate'}]);
   assert.deepEqual(q.films,['mate']);
  }
  assert.deepEqual(end[0].state.s,end[1].state.s);
  network='http';
  for(const page of players){
   await page.locator('.jg-skip').first().click();
   await page.locator('.bd-result-root').waitFor();
   await page.reload();
   await page.evaluate(row=>linkTest.open(row),accepted);
   await page.locator('.bd-result-root').waitFor();
   assert.deepEqual((await status(page)).archive,end[0].archive);
  }
  // The exact same line in another room must be saved separately, even
  // when the only receipt comes from the server function.
  const other=await setup();
  await first.evaluate(()=>linkTest.prepare('classic'));
  await first.evaluate(row=>linkTest.open(row),other);
  await first.locator('#bd-root .jg-projected').waitFor();
  await move();
  await first.waitForFunction(()=>!linkTest.snapshot().busy&&linkTest.snapshot().over);
  const direct=await status(first);
  assert.deepEqual(direct.films,['mate']);
  assert.deepEqual(direct.archive,[...end[0].archive,...end[0].archive]);
  await first.locator('.jg-skip').first().click();

  // Opponent resigned before the putative mate was committed.
  network='resign';
  const raced=await setup();
  await first.evaluate(row=>linkTest.open(row),raced);
  await submit(2);
  const quit=await service.rpc(service.ids[1],'game_resign',{p_id:raced.id});
  assert.equal(quit.error,null);
  const resigned=await service.read(service.ids[0],raced.id);
  assert.equal(resigned.status,'done');
  await first.evaluate(row=>linkTest.deliver(row),resigned);
  release();release=null;
  const actual=await status(first);
  assert.deepEqual(actual.films,[]);
  assert.equal(actual.state.n,14);
  assert.equal(actual.state.over.reason,'resign');
  assert.deepEqual(actual.archive,[{n:14,result:'c',reason:'resign'},...direct.archive]);
  assert.equal(writes,4);assert.deepEqual(errors,[]);
 }finally{release?.();await browser.close();await service.close()}
});
