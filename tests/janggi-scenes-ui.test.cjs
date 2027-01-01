// Full page with only local files and a mock member. No account, live room,
// purchase or network dependency. Production workers still choose the moves.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://janggi-ui.test';
const types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript',
 '.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.mp3':'audio/mpeg','.woff2':'font/woff2'};

function instrument(){
 const page=fs.readFileSync(path.join(root,'world.html'),'utf8');
 const start=page.indexOf('j1(()=>H());gm(');
 assert.ok(start>0);
 return page.slice(0,start)+`
 window.testSeat={
  get session(){return E},
  get rules(){return Xe.janggi},
  async readyForReview(){await jgLoadReview()},
  checkDuringFlight(moves){
   for(const [f,t] of moves){
    const m=this.rules.find(E.s,{f,t});
    if(!m)throw Error('Invalid fixture at '+E.s.n);
    if(E.s.n===moves.length-1){Ka(m);break}
    E.s=this.rules.apply(E.s,m);E.moves.push(m);E.last=m;pa();
   }
   return {n:E.s.n,check:E.st.check,buttons:document.querySelectorAll('#bd-root .jg-skip').length,
    locked:document.querySelector('#bd-root .bd-svg').hasAttribute('inert')};
  },
  why:jgWhy, markup:qp, menu:()=>vn('janggi'), local:()=>zp('janggi','local',{layout:{c:'eheh',h:'hehe'}}),
  member(){D.online=true;D.user={id:'00000000-0000-4000-8000-000000000721'};g.bdKind='janggi'},
  track(){
   this.member();
   window.receipts=[];
   S={rpc:async(name,args)=>{
     if(name==='buy_janggi_round_hints')receipts.push(args.p_round);
     return {data:[]};
   }};
  }
 };`+page.slice(start);
}

async function open(t){
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 t.after(()=>browser.close());
 const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:844},serviceWorkers:'block'});
 page.setDefaultTimeout(19000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(/장기 3D/.test(m.text())&&m.type()==='warning')errors.push(m.text())});
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.origin!==base)return r.abort();
  const f=path.resolve(root,'.'+url.pathname),contentType=types[path.extname(f)];
  if(url.pathname==='/world.html')return r.fulfill({body:instrument(),contentType});
  if(!f.startsWith(root+path.sep)||!contentType||!fs.existsSync(f))return r.fulfill({status:404});
  return r.fulfill({path:f,contentType});
 });
 await page.goto(base+'/world.html?game=janggi',{waitUntil:'domcontentloaded'});
 await page.locator('.jg-material').waitFor();
 const act=name=>page.locator('[data-act="'+name+'"]');
 return {page,act,errors};
}

test('live shaders, faction, replay pace and the imaginary cannon duel stay in a read-only viewer',{timeout:100000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('oak');
 await p.locator('.jg-pace').selectOption('slow');
 await act('jg-preview').click();
 const demo=p.locator('.jg-demo');
 await demo.locator('svg.jg-filming').waitFor();
 assert.equal(await demo.locator('.jg-pace').inputValue(),'slow');
 await demo.locator('[data-victim="C"]').click();
 await demo.locator('.jg-filming').waitFor();
 assert.match(await demo.locator('p[role=status]').innerText(),/가상 결투.*포는 포를 잡지/);
 const sample=await demo.locator('.jg-scene').evaluate(c=>{
  if(c.dataset.renderer==='worker')return {w:c.width,depth:+c.dataset.depth,error:+c.dataset.glError};
  const gl=c.getContext('webgl2');
  return {w:c.width,depth:gl.getParameter(gl.DEPTH_BITS),error:gl.getError()};
 });
 assert.ok(sample.w>180&&sample.depth>=16);
 assert.equal(sample.error,0);
 const rect=await demo.locator('.jg-scene').boundingBox();
 await p.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2);
 assert.equal(await demo.locator('.jg-skip').count(),1,'casual taps must not skip a shot');
 await demo.locator('.jg-skip').click();
 await demo.locator('[data-side="h"]').click();
 await demo.locator('.jg-pace').selectOption('quick');
 await demo.locator('[data-scene="9"]').click();
 await demo.locator('.jg-command').waitFor();
 assert.match(await demo.locator('.jg-command').textContent(),/돌격/);
 assert.equal(await demo.getAttribute('data-faction'),'h');
 await demo.locator('[data-close]').click();
 await demo.waitFor({state:'detached'});
 assert.equal(await p.locator('.jg-pace').inputValue(),'quick');
 assert.equal(await p.evaluate(()=>localStorage.getItem('jg.pace')),'quick');
 assert.ok(!await p.evaluate(()=>!!testSeat.session?.moves?.length));
 assert.deepEqual(errors,[]);
});

test('completed record analyzes only the actual ply without changing the record',{timeout:80000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('flat');
 await p.evaluate(()=>{testSeat.member();testSeat.local()});
 for(const i of [54,55])await p.locator('[data-act="bd-sq"][data-i="'+i+'"]').tap();
 await p.waitForFunction(()=>testSeat.session.moves.length===1);
 await act('bd-resign').click();
 await p.getByRole('button',{name:'기권',exact:true}).last().click();
 await act('bd-review-open').click();
 const record=()=>p.evaluate(()=>JSON.stringify([testSeat.session.moves,testSeat.session.s,testSeat.session.over]));
 const before=await record();
 await act('bd-review-ai').click();
 await p.locator('.jg-explained').waitFor();
 const result=await p.evaluate(()=>{
  const e=testSeat.session,data=e.reviewCache.get(1);
  return {fields:Object.keys(data).sort(),why:data.why,estimate:data.estimate,step:e.reviewStep};
 });
 assert.deepEqual(result.fields,['estimate','why']);
 assert.ok(result.why.length>8&&result.step===1);
 assert.match(result.estimate,/AI 형세 추정/);
 assert.equal(await act('jg-review-toggle').count(),0);
 assert.match(await p.locator('.jg-review-current').innerText(),/실전/);
 assert.doesNotMatch(await p.locator('.jg-review-body').innerText(),/추천|최선/);
 assert.equal(await record(),before);
 await act('bd-review-step').filter({hasText:'처음'}).first().click();
 assert.equal(await act('bd-review-ai').count(),0);
 await act('bd-review-step').filter({hasText:'끝'}).first().click();
 assert.equal(await p.locator('.jg-explained').count(),1);
 assert.deepEqual(errors,[]);
});

test('21 grades automatically group into six levels, launch at the selected grade, persist and never request payment',{timeout:95000},async t=>{
 const {page:p,act,errors}=await open(t);
 const pick=p.locator('select.jg-grade');
 const step=n=>p.locator('[data-act="jg-grade-step"][data-step="'+n+'"]');
 const levels=['easy','normal','hard','pro','master','grandmaster'];
 const anchors=[1,5,9,13,16,19],names=['쉬움','보통','어려움','프로','마스터','그랜드마스터'];
 const ranges=['12~9급','8~5급','4~1급','1~3단','4~6단','7~9단'];
 assert.equal(await pick.inputValue(),'1','first-time player starts at 12급');
 assert.equal(await p.locator('#jg-grade-goal').innerText(),'첫 대국');
 const goals=new Set();
 assert.equal(await p.locator('[data-hints],.jg-hint-entry').count(),0);
 assert.doesNotMatch(await p.locator('#bd-menu').innerText(),/추천수|100 ZU/);
 assert.equal(await act('bd-lv').count(),0,'no second selector for the same setting');
 assert.equal(await pick.locator('option').count(),21);
 assert.deepEqual(await pick.locator('optgroup').evaluateAll(all=>all.map(x=>x.label)),ranges);
 await pick.selectOption('21');
 assert.ok(await step(1).isDisabled());
 for(let n=21;n>=1;n--){
  if(n<21)await step(-1).tap();
  const group=anchors.findLastIndex(a=>n>=a);
  const label=(n<=12?13-n+'급':n-12+'단')+' · '+names[group];
  assert.equal(await pick.inputValue(),String(n));
  assert.equal(await pick.locator('option:checked').innerText(),label);
  assert.equal(await pick.evaluate(el=>el.selectedOptions[0].parentElement.dataset.level),levels[group]);
  assert.equal(await p.locator('.jg-grade-note').innerText(),'연승 구간 '+ranges[group]);
  const goal=await p.locator('#jg-grade-goal').innerText();
  assert.ok(goal&&goal.length<=11);
  goals.add(goal);
 }
 assert.equal(goals.size,21);
 assert.ok(await step(-1).isDisabled());
 await pick.selectOption('12');await step(1).tap();assert.equal(await pick.inputValue(),'13');
 await pick.selectOption('7');
 await p.reload({waitUntil:'domcontentloaded'});
 await pick.waitFor();
 assert.equal(await pick.inputValue(),'7');
 await p.locator('.jg-material').selectOption('flat');
 await p.evaluate(()=>testSeat.track());
 await p.locator('[data-act="bd-start"][data-mode="ai"]').tap();
 await p.locator('.bd-who').first().waitFor();
 assert.match(await p.locator('.bd-who').first().innerText(),/6급/);
 for(const i of [54,55])await p.locator('[data-act="bd-sq"][data-i="'+i+'"]').tap();
 await p.waitForFunction(()=>testSeat.session?.moves.length===2);
 const proof=()=>p.evaluate(()=>{
  const e=testSeat.session;
  return {grade:e.grade,level:e.level,rank:!!e.streakRound,paid:!!e.hints,calls:window.receipts.length};
 });
 const expected={grade:7,level:'normal',rank:true,paid:false,calls:0};
 assert.deepEqual(await proof(),expected);
 assert.equal(await p.locator('.jg-hint-slot,[data-act="bd-hint-pick"]').count(),0);
 await p.evaluate(()=>testSeat.menu());
 assert.equal(await pick.inputValue(),'1','a new account starts at 12급 without inheriting the guest grade');
 await pick.selectOption('20');
 const resume=p.locator('[data-act="jg-continue"][data-mode="ai"]');
 assert.match(await resume.innerText(),/6급/);
 await resume.tap();await p.locator('.bd-who').first().waitFor();
 assert.deepEqual(await proof(),expected);
 assert.deepEqual(errors,[]);
});

test('ordinary moves retain the 90 targets and match a fresh board in both views',{timeout:90000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('flat');
 await p.evaluate(()=>{testSeat.member();testSeat.local()});
 const square=i=>p.locator('[data-act="bd-sq"][data-i="'+i+'"]');
 const check=async n=>{
  const actual=await p.evaluate(()=>{
   const live=document.querySelector('#bd-root'),compare=document.createElement('div');
   compare.innerHTML=testSeat.markup();
   const project=scope=>{
    const at=selector=>scope.querySelector(selector);
    const all=selector=>[...scope.querySelectorAll(selector)];
    return {
     cells:all('circle[data-i]').map(x=>x.getAttribute('aria-label')),
     pieces:all('.bd-pc').map(x=>[x.dataset.sq,x.dataset.piece,x.parentNode.getAttribute('transform')]).sort(),
     markers:at('.jg-markers').innerHTML,targets:at('.jg-destinations').innerHTML,
     guide:at('.jg-guide').textContent,players:all('.bd-who').map(x=>[x.className,x.textContent]),
     notice:at('.bd-status').textContent,actions:all('.bd-acts button').map(x=>[x.dataset.act,x.disabled])
    };
   };
   return {n:testSeat.session.moves.length,retained:live.querySelector('.bd-svg')===window.sameBoard,
    live:project(live),fresh:project(compare)};
  });
  assert.equal(actual.n,n);
  assert.ok(actual.retained);
  assert.equal(actual.live.cells.length,90);
  assert.deepEqual(actual.live,actual.fresh);
 };
 for(const [style,base,f,to] of [['flat',0,54,45],['jade',1,27,36]]){
  if(base){
   await p.locator('.jg-turn-view').selectOption(style);
   await p.locator('.jg-projected').waitFor();
  }
  await p.evaluate(()=>{window.sameBoard=document.querySelector('#bd-root .bd-svg')});
  await square(f).focus();
  await p.keyboard.press('Enter');
  await check(base);
  assert.ok(await p.locator('.jg-destinations circle').count()>0);
  await p.keyboard.press(f>to?'ArrowUp':'ArrowDown');
  await p.keyboard.press('Enter');
  await check(base+1);
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.i),String(to));
  assert.equal(await p.locator('.jg-last').count(),2);
 }
 await act('bd-undo').click();
 await p.locator('[data-act="bd-undo-answer"][data-accept="1"]').click();
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),1);
 assert.equal(await p.locator('.bd-pc[data-sq="27"]').count(),1);
 assert.equal(await p.locator('.bd-pc[data-sq="36"]').count(),0);
 assert.deepEqual(errors,[]);
});

test('watch, pause, step and replay work when both worker types are blocked',{timeout:60000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('flat');
 await p.evaluate(()=>{
  testSeat.member();
  window.Worker=undefined;window.SharedWorker=undefined;
 });
 await act('jg-observe').click();
 await act('jg-watch-pause').click();
 const count=()=>p.evaluate(()=>testSeat.session.moves.length);
 const n=await count();
 await p.waitForTimeout(350);
 assert.equal(await count(),n);
 await act('jg-watch-step').click();
 await p.waitForFunction(n=>testSeat.session.moves.length===n+1,n);
 assert.equal(await count(),n+1);
 const seat=await p.evaluate(()=>({paused:testSeat.session.paused,watching:testSeat.session.watching}));
 assert.deepEqual(seat,{paused:true,watching:true});
 await p.evaluate(()=>testSeat.local());
 for(const i of [54,55])await p.locator('[data-act="bd-sq"][data-i="'+i+'"]').tap();
 await p.waitForFunction(()=>testSeat.session.moves.length===1);
 await act('bd-resign').click();
 await p.getByRole('button',{name:'기권',exact:true}).last().click();
 await act('bd-review-open').click();
 // Delay the real analysis module rather than the board clock. A late
 // module must not cache the wrong step after a user changes position.
 let unblock;
 const ready=new Promise(resolve=>{unblock=resolve});
 await p.route('**/games/janggi/review.mjs*',async route=>{
  await ready;
  await route.fallback();
 },{times:1});
 await act('bd-review-ai').click();
 await p.locator('.jg-comparison[data-busy="1"]').waitFor();
 await act('bd-review-step').filter({hasText:'처음'}).first().click();
 unblock();
 await p.evaluate(()=>testSeat.readyForReview());
 assert.equal(await p.evaluate(()=>!!testSeat.session.reviewCache?.has(1)),false);
 await act('bd-review-step').filter({hasText:'끝'}).first().click();
 await act('bd-review-ai').click();
 await p.locator('.jg-explained').waitFor();
 assert.deepEqual(await p.evaluate(()=>Object.keys(testSeat.session.reviewCache.get(1)).sort()),['estimate','why']);
 assert.match(await p.locator('.jg-explained').innerText(),/AI 형세 추정/);
 assert.doesNotMatch(await p.locator('.jg-review-body').innerText(),/추천|최선/);
 assert.equal(await count(),1);
 assert.deepEqual(errors,[]);
});

test('a quiet long-distance check is skippable from the travel frame, not only after contact',{timeout:60000},async t=>{
 const {page:p,errors}=await open(t);
 await p.locator('.jg-material').selectOption('jade');
 await p.evaluate(()=>{testSeat.member();testSeat.local()});
 await p.locator('#bd-root .jg-projected').waitFor();
 // A complete legal sequence from the guest smoke run. Ply 42 is a
 // non-capturing cannon check. Observe the DOM before the GPU can reply.
 const moves=[[82,57],[29,38],[83,66],[2,21],[57,32],[33,32],[66,49],[7,24],[49,32],[31,32],[88,69],[1,30],[81,63],[8,17],[89,71],[5,14],[58,49],[25,23],[87,58],[17,8],[49,40],[35,44],[58,29],[0,1],[29,4],[3,4],[40,31],[32,31],[56,47],[19,22],[69,58],[22,58],[47,38],[31,32],[60,51],[30,51],[76,67],[23,86],[38,29],[6,31],[54,45],[58,22]];
 const state=await p.evaluate(moves=>testSeat.checkDuringFlight(moves),moves);
 assert.deepEqual(state,{n:42,check:true,buttons:1,locked:true});
 await p.locator('#bd-root .jg-skip').click();
 await p.locator('#bd-root .jg-skip').waitFor({state:'detached'});
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),42);
 assert.equal(await p.locator('#bd-root .bd-svg').getAttribute('inert'),null);
 assert.deepEqual(errors,[]);
});

test('rosters, cancellation, undo and leaving a film preserve a real local board',{timeout:75000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('jade');
 await p.evaluate(()=>{testSeat.member();testSeat.local()});
 await p.locator('svg.jg-projected').waitFor();
 for(const i of [54,45,27,36,45,36])await p.locator('[data-act="bd-sq"][data-i="'+i+'"]').tap();
 await p.locator('.jg-skip').waitFor();
 await act('bd-resign').click();
 await p.locator('.jg-resign').getByRole('button',{name:'취소',exact:true}).tap();
 assert.equal(await p.locator('.jg-skip').count(),1);
 await act('bd-undo').click();
 assert.equal(await p.locator('.jg-skip').count(),0);
 await p.locator('[data-act="bd-undo-answer"][data-accept="0"]').tap();
 const snapshot=()=>p.evaluate(()=>JSON.stringify([testSeat.session.s,testSeat.session.moves,testSeat.session.over]));
 const before=await snapshot();
 for(const [width,height] of [[320,568],[568,320],[844,390]]){
  await p.setViewportSize({width,height});
  await act('jg-roster').first().click();
  const counts=p.locator('dialog.jg-roster');
  await counts.waitFor();
  const data=await counts.evaluate(d=>({
   shown:d.scrollWidth<=d.clientWidth+1&&d.scrollHeight<=d.clientHeight+1,
   blocks:d.querySelectorAll('table').length,
   lost:[...d.querySelectorAll('[data-side=h] tbody tr:last-child td')].map(t=>+t.textContent)
  }));
  assert.deepEqual(data,{shown:true,blocks:2,lost:[0,0,0,0,0,0,1]});
  await p.keyboard.press('Escape');
  await counts.waitFor({state:'detached'});
  assert.equal(await snapshot(),before);
  const buttons=await p.locator('.bd-acts button').evaluateAll(items=>items.map(b=>b.getBoundingClientRect().bottom));
  assert.ok(buttons.length===3&&buttons.every(y=>y<=height+1));
 }
 await act('bd-resign').click();
 await p.locator('dialog.jg-resign').waitFor();
 await p.keyboard.press('Escape');
 await p.locator('dialog.jg-resign').waitFor({state:'detached'});
 assert.equal(await snapshot(),before);
 assert.equal(await p.locator('svg.jg-projected').count(),1);
 assert.deepEqual(errors,[]);
});

test('losing a WebGL context during a capture releases the hit map and does not retry on every move',{timeout:75000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('plastic');
 await p.evaluate(()=>{testSeat.member();window.Worker=undefined;testSeat.local()});
 await p.locator('.jg-scene[data-renderer=webgl2]').waitFor();
 const tap=async list=>{
  for(const i of list)await p.locator('[data-act="bd-sq"][data-i="'+i+'"]').tap();
 };
 await tap([54,45,27,36,45,36]);
 await p.locator('.jg-skip').waitFor();
 await p.evaluate(()=>document.querySelector('.jg-scene').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
 await p.waitForFunction(()=>testSeat.session.noProjection&&!testSeat.session.anim);
 await tap([29,38]);
 assert.match(await p.locator('.jg-turn-view option:checked').textContent(),/2D/);
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),4);
 assert.equal(await p.locator('.jg-skip').count(),0);
 await p.locator('.jg-turn-view').selectOption('jade');
 await p.locator('svg.jg-projected').waitFor();
 await p.locator('.jg-turn-view').selectOption('flat');
 await p.evaluate(()=>{
  const create=HTMLCanvasElement.prototype.getContext;
  window.gpuAttempts=0;
  HTMLCanvasElement.prototype.getContext=function(key,...args){
   if(key==='webgl2'){gpuAttempts++;return null}
   return create.call(this,key,...args);
  };
 });
 await p.locator('.jg-turn-view').selectOption('cyber');
 await p.waitForFunction(()=>testSeat.session.noProjection);
 await tap([56,47]);
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),5);
 assert.equal(await p.evaluate(()=>gpuAttempts),1);
 assert.equal(await act('bd-sq').count(),90);
 assert.deepEqual(errors,[]);
});


test('all original capture drills fit short screens, accept a second try and return to the same setup',{timeout:55000},async t=>{
 const {page,errors}=await open(t);
 await page.locator('.jg-material').selectOption('classic');
 for(const [width,height] of [[320,568],[568,320]]){
  await page.setViewportSize({width,height});
  const start=page.locator('[data-drill="janggi"]');
  await start.tap();
  const drill=page.locator('dialog[data-court="janggi"]');
  const cell=i=>drill.locator('[data-square="'+i+'"]');
  for(const [from,to] of [[65,11],[57,68],[67,52]]){
   await cell(from).tap();
   await cell(49).tap();
   assert.match(await drill.locator('[role=status]').innerText(),/다른 경로/);
   await cell(to).tap();
   const next=drill.locator(':scope > button');
   await next.waitFor();
   assert.equal(await drill.locator('[data-square]').count(),90);
   assert.ok(await drill.evaluate(d=>{
    const s=d.querySelector('[data-square]').getBoundingClientRect();
    return s.width>=24&&s.height>=24&&d.scrollHeight<=d.clientHeight+1&&d.scrollWidth<=d.clientWidth+1;
   }));
   await next.tap();
  }
  await drill.waitFor({state:'detached'});
  assert.equal(await page.locator('.jg-material').inputValue(),'classic');
 }
 assert.deepEqual(errors,[]);
});

test('a new touch after a drag is handled once, even if the browser emits no compatibility click',{timeout:55000},async t=>{
 const {page:p,errors}=await open(t);
 const cdp=await p.context().newCDPSession(p);
 const send=(type,point)=>cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:point?[point]:[]});
 const tap=async point=>{await send('Start',point);await send('End')};
 const drag=async (from,to,cancel=false)=>{
  await send('Start',from);
  await send('Move',{x:(from.x+to.x)/2,y:(from.y+to.y)/2});
  await send('Move',to);
  await send(cancel?'Cancel':'End');
 };
 const read=()=>p.evaluate(()=>[testSeat.session.moves.length,testSeat.session.sel,window.scrollY]);
 await p.locator('.jg-material').selectOption('flat');
 await p.evaluate(()=>{testSeat.member();testSeat.local()});
 for(const style of ['flat','jade']){
  if(style==='jade'){
   await p.locator('.jg-turn-view').selectOption(style);
   await p.locator('svg.jg-projected').waitFor();
  }
  const [f,to,bad,other,reply,target]=await p.evaluate(()=>[54,45,46,56,27,36].map(i=>{
   const box=document.querySelector('[data-act="bd-sq"][data-i="'+i+'"]').getBoundingClientRect();
   return {x:box.x+box.width/2,y:box.y+box.height/2};
  }));
  await drag(f,to,true);
  assert.deepEqual(await read(),[0,-1,0]);
  await drag(f,bad);
  await tap(other);
  assert.deepEqual(await read(),[0,56,0]);
  await drag(f,to);
  await tap(reply);await tap(target);
  assert.deepEqual(await read(),[2,-1,0]);
  await p.evaluate(()=>testSeat.local());
 }
 assert.deepEqual(errors,[]);
});
