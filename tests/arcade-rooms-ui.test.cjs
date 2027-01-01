const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{fixture,A,B,C,MINOR}=require('./arcade-rooms-fixture.cjs');
const root=path.join(__dirname,'..');
let world=fs.readFileSync(path.join(root,'world.html'),'utf8').replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g,'').replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";','const screwGame={};');
const boot=world.indexOf('j1(()=>H());gm(');assert.ok(boot>0);
world=world.slice(0,boot)+`
S=window.fixtureClient;P.loaded=true;P.friends=[];
D.online=true;D.user={id:window.fixtureActor};D.doorReady=true;D.boardReady=true;D.billiardsReady=true;D.janggiLayoutReady=true;
window.arcadeTest={actions:sr,render:H,auth:D,state:g,client:S,rooms:()=>worldArcadeRooms,chat:text=>{g.place.log.push({sys:true,text});eo();},redraw:Bf,
 switchActor:id=>{D.user={id};window.fixtureActor=id;worldArcadeRooms.sync()}};
g.tab='friends';H();
`+world.slice(world.indexOf('</script>',boot));
world=world.replace('</head>','<script src="/shared/games/game-entry.js" defer></script><script src="/features/arcade/arcade-rooms.js"></script><script src="/games/matgo/matgo-access.js"></script><script src="/games/matgo/matgo-bridge.js"></script></head>');
const partyWorld=world.replace("g.tab='friends';H();","sr.tab({tab:'hub'});")
 .replace('</head>','<script src="/features/home/agit-hub.js"></script><script src="/features/home/party-rooms.js"></script><script src="/app/world/world-group-tab.js"></script></head>');
async function runRooms(exercise){
 const f=await fixture();const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox']});
 const errors=[];
 async function screen(actor,width=390,partyUrl=null){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await context.exposeBinding('roomFixture',async(_,type,actor,params)=>{
    if(type==='arcade')return f.roomRpc(actor,params);
    if(type==='matgo')return {data:await f.call(actor,params)};
    if(type==='from'){
      let rows=params.table==='board_games'?(await f.db.query('select * from public.board_games')).rows:[];
      for(const [field,value] of params.eq)rows=rows.filter(r=>r[field]===value);
      for(const [field,values] of params.in)rows=rows.filter(r=>values.includes(r[field]));
      if(params.table==='board_games')rows=rows.filter(r=>r.p1===actor||r.p2===actor);
      return {data:params.single?rows[0]||null:rows,error:null};
    }
  });
  await context.addInitScript(({actor,minor})=>{
    window.fixtureActor=actor;
    window.OJJUDA_CONFIG={supabaseUrl:'https://mock.invalid',supabaseKey:'public'};
    window.fixtureChannels=[];
    function channel(name,options){
      const listeners=[],state={};
      const ch={name,on(type,filter,callback){if(type==='broadcast'||filter.table==='place_messages')this.hasChat=true;listeners.push({type,filter,callback});return this},
        subscribe(callback){if(callback)queueMicrotask(()=>callback('SUBSCRIBED'));return this},
        async track(value){state[options?.config?.presence?.key||fixtureActor]=[value];ch.sync();return 'ok';},
        async untrack(){},unsubscribe(){},presenceState:()=>state,
        sync(){for(const l of listeners)if(l.type==='presence')l.callback()},
        message(value){for(const l of listeners)if(l.type==='postgres_changes')l.callback({new:value})}};
      fixtureChannels.push(ch);return ch;
    }
    const client={auth:{getUser:async()=>({data:{user:{id:fixtureActor}}}),getSession:async()=>({data:{session:{access_token:fixtureActor,user:{id:fixtureActor}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
      rpc:(name,params)=>name==='arcade_room_service'?roomFixture('arcade',fixtureActor,params):Promise.resolve({data:{age:minor?11:36,adult_eligible:!minor,locked:true}}),
      functions:{invoke:(_,{body})=>roomFixture('matgo',fixtureActor,body)},channel,removeChannel(){},
      from(table){const p={table,eq:[],in:[],single:false};const q={select(){return q},eq(k,v){p.eq.push([k,v]);return q},in(k,v){p.in.push([k,v]);return q},gt(){return q},order(){return q},limit(){return q},or(){return q},maybeSingle(){p.single=true;return q},then(resolve,reject){return roomFixture('from',fixtureActor,p).then(resolve,reject)}};return q;}};
    window.OjjudaGetClient=async()=>client;window.fixtureClient=client;window.supabase={createClient:()=>client};
  },{actor,minor:actor===MINOR});
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin==='https://mock.invalid'&&url.pathname==='/functions/v1/matgo')return route.fulfill({contentType:'application/json',body:JSON.stringify(await f.call(actor,route.request().postDataJSON()))});
    if(url.origin!=='https://fixture.test')return route.fulfill({body:''});
    if(url.pathname==='/world.html')return route.fulfill({contentType:'text/html',body:partyUrl?partyWorld:world});
    if(url.pathname==='/config.js')return route.fulfill({contentType:'text/javascript',body:''});
    const file=path.join(root,decodeURIComponent(url.pathname));
    return fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file,contentType:/\.(js|mjs)$/.test(file)?'text/javascript':url.pathname.endsWith('.css')?'text/css':undefined}):route.fulfill({status:404,body:''});
  });
  const page=await context.newPage();page.setDefaultTimeout(8000);
  await page.goto(partyUrl||'https://fixture.test/world.html');await page.waitForFunction(()=>window.arcadeTest);
  if(partyUrl){await page.locator('#world-group-tab .directory-lobby').waitFor();return {page,context};}
  await page.evaluate(async()=>{OjjudaMatgoAccess.configure(arcadeTest.client);await OjjudaMatgoAccess.check().catch(()=>{});arcadeTest.actions['enter-place']({id:'arcade'});await arcadeTest.rooms().refresh();});
  await page.waitForFunction(()=>arcadeTest.state.place.joined);
  return {page,context};
 }
 const refresh=page=>page.evaluate(()=>arcadeTest.rooms().refresh());
 try{await exercise({f,screen,refresh,errors});}
 finally{await browser.close();await f.close();}
}

test('Arcade games, matching, access and cancellation',()=>runRooms(async({f,screen,refresh,errors})=>{
  // Exercise every game menu and the actual board engines using two authenticated browser contexts.
  for(const kind of ['chess','janggi','carom4','carom3','pool8','matgo']){
    const a=await screen(A),b=await screen(B);
    const title=kind+' 초보 <b> & 친구들';
    if(kind==='matgo'){
      await a.page.locator('[data-act=matgo-open]').click();
      const frame=a.page.frameLocator('#matgo-overlay iframe');
      await frame.locator('[data-entry-mode=opponent]').click();
      await frame.locator('#public-room-title').fill(title);
      await frame.locator('#public-room-form button[type=submit]').click();
      await a.page.locator('#matgo-overlay').waitFor({state:'detached'});
    }else{
      await a.page.evaluate(kind=>arcadeTest.actions[/^(carom|pool)/.test(kind)?'bl-open':'bd-open']({v:kind}),kind);
      await a.page.locator('.ge-board-entry[data-entry-ready]').waitFor();
      await a.page.locator('[data-entry-mode=opponent]').click();
      await a.page.locator('details:has([data-arcade-action=create])>summary').click();
      await a.page.locator('[data-arcade-action=create][data-kind="'+kind+'"]').click();
      await a.page.locator('#arcade-room-form select[name=kind]').selectOption(kind);
      await a.page.locator('#arcade-room-form input[name=title]').fill(title);
      if(kind==='janggi')await a.page.locator('#arcade-room-form select[name=layout]').selectOption('heeh');
      await a.page.locator('#arcade-room-form button[type=submit]').click();
    }
    await a.page.locator('[data-arcade-rooms] .arcade-room-card.mine').waitFor();
    await a.page.evaluate(()=>fixtureChannels.find(c=>c.name.startsWith('place:')).sync());
    await a.page.locator('[data-arcade-rooms] .arcade-room-card.mine').waitFor();
    await b.page.locator('[data-arcade-rooms] .arcade-room-card').waitFor();
    assert.equal(await a.page.locator('[data-arcade-rooms] .arcade-room-card').count(),1,'room appears in its own list');
    assert.equal(await a.page.locator('#plog,#pmsg,[data-act=pl-send],[data-act=pl-react]').count(),0,'public Arcade chat has been removed');
    assert.equal(await a.page.evaluate(()=>fixtureChannels.filter(c=>c.name.startsWith('place:')).every(c=>!c.hasChat)),true,'presence channels do not subscribe to messages');
    await a.page.locator('[data-room-search]').fill(kind);
    await a.page.evaluate(()=>arcadeTest.chat('일반 채팅을 새로 받아요'));
    assert.equal(await a.page.locator('[data-arcade-rooms] .arcade-room-card').count(),1,'legacy message callbacks cannot replace the room list');
    assert.equal(await a.page.locator('[data-room-search]').inputValue(),kind,'room refresh preserves the search');
    assert.equal(await b.page.locator('.arcade-room-copy h4').textContent(),title,'untrusted title is rendered as text');
    const room=(await f.arcade(A,'list')).mine;
    if(kind==='matgo'){
      // An explicit transfer of this newly created room preserves its waiting match.
      await a.page.evaluate(room=>window.openMatgo({roomId:room.match_id,roomNo:room.room_no,title:room.title}),room);
      assert.equal(await a.page.frameLocator('#matgo-overlay iframe').locator('#resume-room').count(),0);
      await a.page.frameLocator('#matgo-overlay iframe').locator('#wait-in-chat').click();
      await a.page.locator('#matgo-overlay').waitFor({state:'detached'});
      assert.equal((await f.db.query('select status from ojjuda_matgo_internal.rooms where id=$1',[room.match_id])).rows[0].status,'waiting');
    }
    await b.page.locator('[data-room-search]').fill(String(room.room_no));await refresh(b.page);
    assert.equal(await b.page.locator('[data-room-search]').inputValue(),String(room.room_no));
    if(kind==='chess'){
      for(const width of [320,390,1280]){
        await b.page.setViewportSize({width,height:844});assert.equal(await b.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        await a.page.setViewportSize({width,height:844});
        const controls=await a.page.locator('.arcade-room-card.mine .arcade-room-buttons').evaluate(row=>[...row.children].map(button=>{
          const r=button.getBoundingClientRect();return {action:button.dataset.arcadeAction,x:r.x,y:r.y,right:r.right,height:r.height};
        }));
        assert.deepEqual(controls.map(button=>button.action),['cancel','join']);
        assert.ok(controls[0].right<=controls[1].x&&Math.abs(controls[0].y-controls[1].y)<1,JSON.stringify({width,controls}));
        assert.ok(controls.every(button=>button.x>=0&&button.right<=width&&button.height>=44),JSON.stringify({width,controls}));
      }
      await b.page.setViewportSize({width:390,height:844});await b.page.screenshot({path:path.join(process.env.WORLD_DESIGN_PROOF_DIR||'/tmp','arcade-rooms-mobile.png'),fullPage:true});
      await a.page.evaluate(()=>arcadeTest.actions.tab({tab:'friends'}));
    }
    await b.page.locator('[data-arcade-action=join][data-room="'+room.room_no+'"]').click();
    if(kind==='janggi'){await b.page.locator('#arcade-join-form select[name=layout]').selectOption('ehhe');await b.page.locator('#arcade-join-form button[type=submit]').click();}
    const target=kind==='matgo'?'#matgo-overlay':['chess','janggi'].includes(kind)?'#bd-root':'#gov';
    try{await b.page.locator(target).waitFor();await refresh(a.page);await a.page.locator(target).waitFor();}
    catch(error){console.error({kind,errors,guest:await b.page.locator('#toast').textContent(),host:await a.page.locator('#toast').textContent(),mine:(await f.arcade(B,'list')).mine,guestDialogs:await b.page.locator('[role=dialog]').allTextContents()});throw error;}
    assert.equal(await a.page.locator(target).count(),1);await refresh(a.page);assert.equal(await a.page.locator(target).count(),1,'refresh does not duplicate the game');
    const joined=(await f.arcade(B,'list')).mine;assert.equal(joined.match_id,(await f.arcade(A,'list')).mine.match_id);
    if(kind==='matgo'){
      const af=a.page.frameLocator('#matgo-overlay iframe'),bf=b.page.frameLocator('#matgo-overlay iframe');
      await af.locator('#hand').waitFor();await bf.locator('#hand').waitFor();
      assert.equal(await af.locator('#room-label').textContent(),`방 #${room.room_no} · ${title}`);
      assert.equal(await af.locator('.op-hand svg[aria-label="화투 뒷면"]').count(),10);
      await f.call(A,{action:'online_leave',room_id:joined.match_id});await f.call(B,{action:'online_leave',room_id:joined.match_id});
    }else{
      assert.match(await a.page.locator(target+' .arcade-match-caption').textContent(),new RegExp(String(room.room_no)));
      if(kind==='janggi')assert.deepEqual((await f.db.query('select janggi_layout from public.board_games where id=$1',[joined.match_id])).rows[0].janggi_layout,{c:'heeh',h:'ehhe'});
      await f.db.query("update public.board_games set status='done' where id=$1",[joined.match_id]);
    }
    await a.context.close();await b.context.close();await f.db.exec("update ojjuda_arcade_internal.rooms set created_at=created_at-interval '2 minutes'");
  }
  const a=await screen(A),b=await screen(B),minor=await screen(MINOR);
  await minor.page.locator('[data-arcade-action=create]').click();assert.equal(await minor.page.locator('#arcade-room-form option[value=matgo]').count(),0);await minor.context.close();
  await a.page.locator('[data-arcade-action=create]').click();await a.page.locator('#arcade-room-form select[name=kind]').selectOption('chess');await a.page.locator('#arcade-room-form input[name=title]').fill('취소할 방');await a.page.locator('#arcade-room-form button[type=submit]').click();await a.page.locator('.arcade-room-card.mine').waitFor();
  await refresh(b.page);await a.page.locator('[data-arcade-action=cancel]').click();await a.page.locator('.arcade-room-card').waitFor({state:'detached'});await refresh(b.page);assert.equal(await b.page.locator('.arcade-room-card').count(),0);
  await a.page.evaluate(()=>arcadeTest.switchActor(null));assert.equal(await a.page.locator('[data-arcade-action=create]').isDisabled(),true);assert.equal(await a.page.locator('.arcade-room-card').count(),0);
  await a.context.close();await b.context.close();assert.deepEqual(errors,[]);
  console.log('PASS: all 6 game rooms appear in the independent room list, public chat is absent, legacy callbacks preserve rooms, Matgo creation/return keeps waiting room, two browsers launch the same game, responsive widths, drafts, filters, cancellation, age and logout.');

}));

test('Group directory invitation opens the exact room and waits for both players',()=>runRooms(async({f,screen,refresh,errors})=>{
  // The link should open a specific room without entering it on the recipient's behalf.
  const host=await screen(A,390,'https://fixture.test/world.html?tab=hub');
  const hostPage=host.page;
  await hostPage.evaluate(()=>{Object.defineProperty(navigator,'share',{value:async({url})=>window.shared=url})});
  await hostPage.locator('#world-group-tab .directory-lobby').click();
  await hostPage.locator('#party-room-panel[open] [data-arcade-action=create]').click();
  await hostPage.locator('#arcade-room-form select[name=kind]').selectOption('chess');
  await hostPage.locator('#arcade-room-form button[type=submit]').click();
  await hostPage.locator('.arcade-home [data-party-invite]').waitFor();
  await hostPage.locator('.arcade-home [data-party-invite]').click();
  const invitation=await hostPage.evaluate(()=>window.shared);
  const n=(await f.arcade(A,'list')).mine.room_no;
  assert.equal(invitation,'https://fixture.test/world.html?tab=hub&partyRoom='+n);
  const joining=await screen(B,360,invitation);
  const guestPage=joining.page;
  const join=guestPage.locator('#party-room-panel[open] [data-arcade-action=join][data-room="'+n+'"]');
  await join.waitFor();
  assert.ok(!(await f.arcade(B,'list')).mine);
  await join.click();
  await guestPage.locator('#bd-root').waitFor();
  await refresh(hostPage);
  await hostPage.locator('#bd-root').waitFor();
  const first=(await f.arcade(A,'list')).mine, second=(await f.arcade(B,'list')).mine;
  assert.equal(first.match_id, second.match_id);
  assert.ok(first.match_id);
  assert.deepEqual(errors,[]);
  console.log('PASS two browsers, home -> create -> share -> filtered invitation -> explicit join -> same chess game');
  await host.context.close();await joining.context.close();
}));
