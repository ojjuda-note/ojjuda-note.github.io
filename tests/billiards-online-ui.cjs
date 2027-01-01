const assert=require('node:assert/strict');

// Real club iframes and game-action rules. Replace only the transport and
// identities, with a separate browser context for each simulated seat.
module.exports=async function online(browser,world,fixtureRoute){
 const {verifyAction}=await import('../supabase/functions/game-action/rules.mjs');
 const fixture=world.replace('window.billiardTest={',`
 window.matchTest={
  join(record,id){
   D.user={id};D.online=true;
   $.settings={...$.settings,sound:record.kind!=='carom3'||id!=='viewer'};
   S={
    channel(){return {on(type,filter,fn){window.receive=row=>fn({new:row});return this},subscribe(){return this}}},
    removeChannel(){},
    // No rescue from polling. An end event must survive the shot queue.
    from(){return {select(){return this},eq(){return this},async maybeSingle(){return {data:null}}}},
    functions:{invoke:(name,{body})=>{
     if(window.holdReply)return new Promise(resolve=>{window.failReply=()=>resolve({error:new Error('interrupted')})});
     return window.submitShot(body)
    }}
   };
   dp(record)
  },
  fire(){
   const club=document.querySelector('#gov iframe').club;
   const b=k.st.balls[ve(k.st)];
   return club.hit(0,.052,0,0,b.x/10-25,b.y/10-50)
  },
  read(){
   return {seat:k.me,watching:k.online.watching,count:k.moveCount,shots:k.st.shots,
    balls:k.st.balls.map(b=>[b.x,b.y,b.on?1:0]),turn:k.st.turn,score:k.st.score,
    winner:k.st.over?.winner??null,reason:k.st.over?.reason??null,ready:go(),
    cards:document.querySelectorAll('.world-billiards-result').length}
  }
 };
 window.billiardTest={`);
 let game,posts=[];
 const clients=[],errors=[];
 try{
  for(const id of ['a','b','viewer']){
   const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
   clients.push(context);
   await context.route('**/*',route=>route.request().url()==='https://fixture.test/world.html'?
    route.fulfill({contentType:'text/html',body:fixture}):fixtureRoute(route));
   const page=await context.newPage();
   page.on('pageerror',err=>errors.push(err.message));
   await page.addInitScript(()=>{
    localStorage.setItem('ojjuda.billiards.light','1');
    if(window===top)return;
    window.played=0;
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
     window.played++;return start.apply(this,args)
    }
   });
   await page.exposeFunction('submitShot',body=>{
    posts.push(id);
    const checked=verifyAction(game,id,body);
    game.moves.push(checked.move);game.verified_state=checked.state;game.turn=checked.turn;
    return {data:{ok:true,move:checked.move}}
   });
   await page.goto('https://fixture.test/world.html');
   await page.waitForFunction(()=>window.matchTest);
  }
  const pages=clients.map(c=>c.pages()[0]),[one,two,viewer]=pages;
  const join=async(page,row,id)=>{
   await page.evaluate(([record,user])=>matchTest.join(record,user),[row,id]);
   await page.waitForFunction(()=>!!billiardTest.state().impact);
  };
  const push=(page,row)=>page.evaluate(r=>receive(r),row);
  const fire=page=>page.evaluate(()=>matchTest.fire());
  const settled=(page,n)=>page.waitForFunction(total=>{
   const k=billiardTest.state();return !k.busy&&k.moveCount===total&&!k.queue.length
  },n,{timeout:15000});
  const read=page=>page.evaluate(()=>matchTest.read());
  for(const kind of ['carom4','carom3','pool8']){
   posts=[];
   game={kind,id:'local-'+kind,p1:'a',p2:'b',turn:'p1',moves:[],status:'playing'};
   const row=()=>{const {verified_state,...publicRow}=game;return structuredClone(publicRow)};
   await Promise.all(pages.map((p,i)=>join(p,row(),['a','b','viewer'][i])));
   const table=viewer.frameLocator('#gov iframe'),listen=table.locator('#listen');
   assert(await listen.isVisible());
   for(const selector of ['#power','#spin','#minus','#plus'])assert(await table.locator(selector).isHidden());
   assert(await table.locator('#cam').isVisible());
   assert(await two.frameLocator('#gov iframe').locator('#listen').isHidden());
   if(kind==='carom3'){
    assert.equal(await listen.textContent(),'소리 켜기')
   }else{
    await table.locator('#listen[aria-pressed=true]').waitFor({timeout:5000});
    if(kind==='pool8'){
     await listen.tap();assert.equal(await listen.textContent(),'소리 켜기');
     await listen.press('Enter');await table.locator('#listen[aria-pressed=true]').waitFor()
    }
   }
   assert.equal(await fire(viewer),false);assert.equal(await fire(two),false);
   assert.equal(await fire(one),true);
   await one.waitForFunction(()=>billiardTest.state().anim||billiardTest.state().moveCount===1);
   const first=row();
   await Promise.all([push(one,first),push(two,first)]);
   await Promise.all([one,two].map(p=>settled(p,1)));
   assert.equal(await fire(two),true);
   await two.waitForFunction(()=>billiardTest.state().anim||billiardTest.state().moveCount===2);
   const second=row();
   const end={...second,status:'done',result:'p1',reason:'resign'};
   // The viewer missed the first broadcast. Repeat the end update, then
   // deliver a stale playing snapshot while the last shot is in flight.
   await Promise.all(pages.map(p=>p.evaluate(([end,old])=>{receive(end);receive(end);receive(old)},[end,first])));
   await Promise.all(pages.map(p=>settled(p,2)));
   const started=await Promise.all(pages.map(page=>page.evaluate(()=>document.querySelector('#gov iframe').contentWindow.played)));
   assert(started[1]>0,'waiting player should hear the break');
   assert.equal(started[2]>0,kind!=='carom3','viewer audio must respect mute before the first shot');
   const states=await Promise.all(pages.map(read));
   console.log(kind,JSON.stringify(states.map(s=>[s.seat,s.shots,s.winner,s.ready,s.cards])));
   assert.deepEqual(posts,['a','b']);assert.deepEqual(errors,[]);
   for(const state of states){
    assert.equal(state.shots,2);assert.equal(state.turn,second.turn);
    assert.deepEqual(state.balls,second.moves[1].f);
    assert.deepEqual(state.score,game.verified_state.score);
    assert.equal(state.winner,'p1');assert.equal(state.reason,'기권');
    assert.equal(state.ready,false);assert.equal(state.cards,1)
   }
   assert.equal(states[2].watching,true);
   await join(viewer,end,'viewer');
   assert.deepEqual(await read(viewer),states[2]);
   assert.equal(await fire(one),false);
   // The last submission loses its reply. Only a shot actually present
   // in the public record may play, even when polling is unavailable.
   if(kind==='carom4'){
    for(const committed of [false,true]){
     const initial={...first,id:'lost-'+committed,moves:[],turn:'p1'};
     await join(one,initial,'a');
     await one.evaluate(()=>{window.holdReply=true});
     assert.equal(await fire(one),true);
     await one.evaluate(record=>{receive(record);window.failReply();window.holdReply=false;delete window.failReply},
      {...initial,moves:committed?first.moves:[],turn:committed?first.turn:'p1',status:'done',result:'p2',reason:'resign'});
     await settled(one,Number(committed));
     const result=await read(one);
     assert.equal(result.winner,'p2');assert.equal(result.cards,1);
     assert.equal(result.shots,Number(committed));assert.equal(result.ready,false);
     if(committed)assert.deepEqual(result.balls,first.moves[0].f)
    }
    console.log('Lost acknowledgement with and without a committed shot OK')
   }
  }
  assert.deepEqual(errors,[])
 }finally{await Promise.all(clients.map(c=>c.close()))}
};
