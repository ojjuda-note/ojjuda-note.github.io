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
   // A cached page can be restored without a separate visibility event.
   // No extra touch should be needed for the next shot; muted stays muted.
   await table.locator('#listen').evaluate(el=>{
    const win=el.ownerDocument.defaultView;
    for(const type of ['pagehide','pageshow'])win.dispatchEvent(new win.PageTransitionEvent(type,{persisted:true}))
   });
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
   if(kind==='pool8'){
    const initial={...first,id:'resume-test',moves:[],turn:'p1'};
    const checked=verifyAction(initial,'a',{action:'game_shot',p_ply:0,p_move:{s:[0,-1,2653,0,0]}});
    await join(viewer,initial,'viewer');
    // Hold only the host shot callback. Return after 900 ms, then cross all
    // remaining contacts in a single visible frame.
    const inspect=await viewer.evaluate(record=>{
     const w=document.querySelector('#gov iframe').contentWindow;
     const game=billiardTest.state(),impact=game.impact;
     const originalRAF=window.requestAnimationFrame,now=performance.now.bind(performance);
     const start=now(),events=[];
     let time=start,step;
     try{
      window.requestAnimationFrame=callback=>{step=callback;return 0};
      Object.defineProperty(performance,'now',{configurable:true,value:()=>time});
      game.impact=(kind,v,positions,id,e)=>{events.push([kind,e?.s??0]);return true};
      receive(record);
      const visible=game.anim.events.filter(e=>e.s>456);
      const setHidden=hidden=>{
       Object.defineProperty(w.document,'hidden',{configurable:true,value:hidden});
       w.document.dispatchEvent(new w.Event('visibilitychange'))
      };
      setHidden(true);time+=900;setHidden(false);
      step(time);const onReturn=events.length;
      step(start+10000);
      return {onReturn,events,later:visible.map(e=>e.s),length:game.moveCount}
     }finally{
      window.requestAnimationFrame=originalRAF;game.impact=impact;
      delete performance.now;delete w.document.hidden
     }
    },{...initial,moves:[checked.move],turn:checked.turn});
    assert.equal(inspect.onReturn,0);
    assert(inspect.later.length>0);assert.deepEqual(inspect.events.map(e=>e[1]),inspect.later);
    assert.equal(inspect.length,1);
    assert.deepEqual((await read(viewer)).balls,checked.move.f);
    console.log('Hidden impacts skipped, later contacts and final state intact')
   }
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
    // No polling and no reply at all. A duplicate snapshot can include
    // the next player's move while the first submit is still pending.
    for(const queued of [false,true]){
     const initial={...first,id:'broadcast-'+queued,moves:[],turn:'p1'};
     await join(one,initial,'a');
     await one.evaluate(()=>{window.holdReply=true});
     assert.equal(await fire(one),true);
     const snapshot={...(queued?second:first),id:initial.id};
     await one.evaluate(([before,record])=>{
      receive({...record,id:'another-table'});receive(before);
      if(billiardTest.state().anim||billiardTest.state().moveCount)throw Error('unconfirmed shot');
      receive(record);receive(record);receive(before)
     },[initial,snapshot]);
     await settled(one,snapshot.moves.length);
     const result=await read(one);
     assert.equal(result.shots,snapshot.moves.length);
     assert.equal(result.turn,snapshot.turn);
     assert.deepEqual(result.balls,snapshot.moves.at(-1).f);
     assert.equal(result.cards,0);
     await one.evaluate(()=>{window.failReply();window.holdReply=false;delete window.failReply});
     await push(one,snapshot);
     assert.deepEqual(await read(one),result)
    }
    const alternate={...first,id:'other-device',moves:[],turn:'p1'};
    const replacement=verifyAction(alternate,'a',{action:'game_shot',p_ply:0,p_move:{s:[1,0,312,0,0]}});
    await join(one,alternate,'a');
    await one.evaluate(()=>{window.holdReply=true});
    assert.equal(await fire(one),true);
    await push(one,{...alternate,moves:[replacement.move],turn:replacement.turn});
    await one.waitForFunction(()=>billiardTest.state().anim||billiardTest.state().moveCount===1);
    const angle=await one.evaluate(()=>billiardTest.state().anim?.angle);
    if(angle!=null)assert.equal(angle,Math.PI/2);
    await settled(one,1);
    assert.deepEqual((await read(one)).balls,replacement.move.f);
    await one.evaluate(()=>{window.failReply();window.holdReply=false;delete window.failReply});
    console.log('Playing snapshots recover stalled submissions once, including queued shots')
   }
  }
  assert.deepEqual(errors,[])
 }finally{await Promise.all(clients.map(c=>c.close()))}
};
