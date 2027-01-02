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
  get session(){return E},refresh:Je,
  get rules(){return Xe.janggi},
  async connectGrade(id){
   D.online=true;D.user={id};g.bdKind='janggi';
   S={rpc:async(name,args)=>{
    if(['get_janggi_grade','record_janggi_grade_result'].includes(name))
     return window.gradeRpc(name,args);
    if(name==='buy_janggi_round_hints'||name==='record_practice_game_result')
     throw Error('unexpected second ledger call');
    return {data:[]};
   }};
   await vn('janggi');
  },
  finishWon(){
   // Local result fixture. Use a legal recorded move for the review.
   if(!E||E.over||E.mode!=='ai'||E.me!==E.s.t)throw Error('no AI session');
   const m=this.rules.find(E.s,{f:54,t:45},true);
   E.hist.push({s:E.s,last:null,moves:[]});
   E.s=this.rules.apply(E.s,m);E.last=m;E.moves.push(m);pa();
   E.over={over:true,result:E.me,reason:'resign'};Je();
  },
  onlineRound(){
   this.member();
   const other='00000000-0000-4000-8000-000000000728';
   const layout={c:'eheh',h:'hehe'};
   const row={id:'room',p1:D.user.id,p2:other,kind:'janggi',status:'active',
    undo_p1_count:0,undo_p2_count:0,moves:[{f:54,t:45}],janggi_layout:layout};
   E=jp('janggi','online',{me:'c',layout,online:{id:row.id,p1:row.p1,p2:other,layoutReady:true,
    status:'active',undoP1Count:0,undoP2Count:0,undoRequestedBy:D.user.id,undoRequestedPly:1}});
   E.moves=row.moves.slice();E.last=E.moves[0];E.s=this.rules.apply(E.s,E.last);pa();Je();
   this.row=row;
  },
  answer(yes){
   const update=yes?{...this.row,undo_p1_count:1,moves:[]}:this.row;
   x2(update);
  },
  async guestMate(member=false){
   const {sample}=await import('/games/janggi/capture-preview.mjs?v=20270102-jg29');
   await jgLoadInk();
   if(!E||!!E.owner!==member||E.me!=='c'||E.s.n!==0)throw Error('new seat expected');
   const {prior,move}=sample(this.rules,'c',9);
   E.s=prior;pa();Je();
   Ka(move);
   return {result:E.over?.result,reason:E.over?.reason,film:E.anim?.film?.cues,record:E.gradeRecord};
  },
  activeSounds(){return jgTableAudio?.size||0},
  finalRecord(moves){
   this.member();
   E=jp('janggi','local',{layout:{c:'hehe',h:'eheh'}});
   for(const [f,t] of moves){
    const m=this.rules.find(E.s,{f,t});
    if(!m)throw Error('Invalid fixture at '+E.s.n);
    E.s=this.rules.apply(E.s,m);E.moves.push(m);E.last=m;
   }
   pa();E.over=this.rules.status(E.s);
   if(E.over.reason!=='checkmate')throw Error('checkmate expected');
   Je();
  },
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
 const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844},serviceWorkers:'block'});
 const page=await context.newPage();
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

test('animation is the default, effects never block the grid and plain stays plain across reloads',{timeout:78000},async t=>{
 const {page:p,errors}=await open(t);
 const mode=p.locator('select.jg-presentation:visible');
 assert.deepEqual(await mode.locator('option').allTextContents(),['애니메이션','효과','일반']);
 assert.equal(await mode.inputValue(),'animation');
 await mode.selectOption('effects');await p.locator('.jg-material').selectOption('flat');
 await p.reload({waitUntil:'domcontentloaded'});await mode.waitFor();
 assert.equal(await mode.inputValue(),'effects');
 const requests=[];
 p.on('request',r=>requests.push(new URL(r.url()).pathname));
 await p.evaluate(()=>{testSeat.member();testSeat.local()});
 await p.locator('.bd-svg[data-surface=flat]').waitFor();
 const tap=async(f,to)=>{
  for(const n of [f,to])await p.locator('[data-act=bd-sq][data-i="'+n+'"]').tap();
 };
 const effects=new Set();
 for(const [f,to] of [[54,45],[27,36],[45,36],[29,38],[56,47],[38,47]]){
  await tap(f,to);
  const fx=p.locator('#bd-root canvas.jg-landing');
  await fx.waitFor();
  effects.add(await fx.getAttribute('data-effect'));
  assert.equal(await p.locator('.jg-ink-scene,.jg-skip,.jg-filming,.bd-svg[inert]').count(),0);
  assert.equal(await p.locator('#bd-root [data-act=bd-sq]').count(),90);
  assert.equal(await fx.evaluate(c=>getComputedStyle(c).pointerEvents),'none');
  await p.waitForFunction(()=>{
   const c=document.querySelector('.jg-landing');
   return c&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>45);
  });
 }
 assert.deepEqual([...effects].sort(),['arcs','dust','glints','petals','rings','sparks']);
 assert.ok(!requests.some(x=>/ink-battle|grade-charge|last-charge/.test(x)));
 await mode.selectOption('plain');
 assert.equal(await p.locator('.jg-landing').count(),0);
 await p.locator('.jg-turn-view').selectOption('cyber');
 await p.locator('.jg-projected').waitFor();
 await tap(58,49);
 assert.equal(await p.evaluate(()=>testSeat.session.anim?.plain),true);
 assert.equal(await p.locator('.jg-landing,.jg-filming,.jg-skip,.jg-ink-scene').count(),0);
 await p.reload({waitUntil:'domcontentloaded'});await mode.waitFor();
 assert.equal(await mode.inputValue(),'plain');
 assert.equal(await p.locator('.jg-preview:visible,.jg-pace:visible').count(),0);
 await mode.selectOption('animation');
 assert.equal(await p.locator('.jg-preview:visible').count(),1);
 assert.deepEqual(errors,[]);
});

test('a delayed member promotion plays a single charge, never a capture or an encirclement',{timeout:50000},async t=>{
 const {page:p,errors}=await open(t);
 const initial={grade:1,wins:0,losses:0,revision:0};
 let calls=0,ack;
 const pending=new Promise(resolve=>ack=resolve);
 await p.exposeFunction('gradeRpc',async(name,args)=>{
  if(name==='get_janggi_grade')return {data:{ok:true,progress:initial}};
  calls++;await pending;
  return {data:{ok:true,counted:true,progress:{...initial,grade:2,revision:1},
   change:{from:1,to:2,instant:true,revision:1}}};
 });
 await p.evaluate(()=>testSeat.connectGrade('00000000-0000-4000-8000-000000000724'));
 await p.waitForFunction(()=>document.querySelector('#bd-menu')?.jgFetching===false);
 await p.locator('.jg-material').selectOption('flat');
 await p.locator('#jg-grade').selectOption('4');
 await p.locator('[data-act="bd-start"][data-mode="ai"]').tap();
 await p.locator('.bd-svg').waitFor();
 const end=await p.evaluate(()=>testSeat.guestMate(true));
 assert.equal(end.reason,'checkmate');assert.equal(end.film,undefined);
 await p.waitForTimeout(930);
 assert.equal(calls,1);
 assert.equal(await p.locator('.jg-ink-scene,.jg-skip,.jg-ceremony').count(),0);
 ack();
 const ceremony=p.locator('dialog.jg-ceremony[open]');
 await ceremony.waitFor();
 assert.equal(await ceremony.getAttribute('data-scene'),'charge');
 assert.equal(await p.locator('.jg-ink-scene,.jg-skip').count(),0);
 await ceremony.locator('button').tap();
 await p.locator('[data-jg-grade-receipt]').waitFor();
 assert.match(await p.locator('[data-jg-grade-receipt]').innerText(),/12급.*11급/);
 await p.evaluate(()=>testSeat.refresh());
 assert.equal(await p.locator('.jg-ink-scene,.jg-skip,.jg-ceremony').count(),0);
 assert.equal(calls,1);
 assert.deepEqual(errors,[]);
});

for(const mode of ['plain','effects'])test(mode+' finishes an upset with the grade but without a character scene',{timeout:35000},async t=>{
 const {page:p,errors}=await open(t);
 const files=[];
 p.on('request',r=>files.push(new URL(r.url()).pathname));
 await p.locator('.jg-presentation').selectOption(mode);
 await p.locator('.jg-material').selectOption('flat');
 await p.locator('#jg-grade').selectOption('4');
 await p.locator('[data-act="bd-start"][data-mode="ai"]').tap();
 await p.locator('.bd-svg').waitFor();
 const end=await p.evaluate(()=>testSeat.guestMate());
 assert.equal(end.film,undefined);
 const receipt=p.locator('[data-jg-grade-receipt]');
 await receipt.waitFor();
 assert.match(await receipt.innerText(),/12급.*11급/);
 assert.equal(await p.locator('.jg-ink-scene,.jg-skip,.jg-ceremony').count(),0);
 assert.equal(await receipt.evaluate(x=>x.matches('.jg-trial-award')),mode==='effects');
 assert.ok(!files.some(x=>/grade-charge|last-charge/.test(x)));
 assert.deepEqual(errors,[]);
});

test('a confirmed guest promotion replaces mate and shows the rank before trial sign-in',{timeout:48000},async t=>{
 const {page:p,errors}=await open(t);
 await p.locator('.jg-material').selectOption('flat');
 await p.locator('.jg-presentation').selectOption('animation');
 await p.locator('#jg-grade').selectOption('4');
 await p.locator('[data-act="bd-start"][data-mode="ai"]').tap();
 await p.locator('.bd-svg').waitFor();
 await p.setViewportSize({width:568,height:320});
 const finished=await p.evaluate(()=>testSeat.guestMate());
 assert.equal(finished.record.progress.grade,2);
 assert.equal(finished.result,'c');
 await p.locator('.jg-ceremony[data-scene=charge][open]').waitFor();
 assert.equal(await p.locator('.jg-ink-scene, .jg-skip').count(),0);
 const login=p.waitForRequest(r=>r.isNavigationRequest()&&new URL(r.url()).searchParams.get('auth')==='login',{timeout:5200});
 await p.locator('.jg-ceremony-skip').tap();
 await p.locator('[data-jg-grade-receipt]').waitFor();
 const data=await p.evaluate(()=>{
  const receipt=document.querySelector('[data-jg-grade-receipt]');
  const b=receipt.getBoundingClientRect();
  return {
   text:receipt.innerText,stamp:!!receipt.querySelector('strong'),
   used:sessionStorage.getItem('ojjuda.guest-round-completed.v1'),
   modal:!!document.querySelector('dialog.jg-ceremony'),bounds:[b.x,b.y,b.right,b.bottom],
   overflow:receipt.scrollWidth>receipt.clientWidth+1,
   saved:JSON.parse(localStorage.getItem('ojjuda:janggi:grade:v1:guest'))
  };
 });
 assert.equal(data.used,'1');
 assert.ok(data.stamp&&!data.modal);
 assert.equal(data.overflow,false);
 assert.ok(data.bounds[1]>0&&data.bounds[3]<=320,'grade fits a short screen');
 assert.match(data.text,/축하/);assert.match(data.text,/12급.*11급/);
 assert.deepEqual(data.saved,finished.record.progress);
 assert.equal(new URL((await login).url()).searchParams.get('next'),'world');
 assert.deepEqual(errors,[]);
});

test('a guest mate commits one promotion before closing a running film',{timeout:48000},async t=>{
 const {page:p,errors}=await open(t);
 await p.locator('.jg-material').selectOption('flat');
 await p.locator('.jg-presentation').selectOption('animation');
 await p.locator('#jg-grade').selectOption('4');
 await p.locator('[data-act="bd-start"][data-mode="ai"]').tap();
 await p.locator('.bd-svg').waitFor();
 const result=await p.evaluate(()=>testSeat.guestMate());
 assert.equal(result.result,'c');assert.equal(result.reason,'checkmate');
 assert.equal(result.film,undefined);
 assert.deepEqual(result.record.progress,{grade:2,wins:0,losses:0,revision:1});
 await p.locator('.jg-ceremony[data-scene=charge][open]').waitFor();
 await p.evaluate(()=>testSeat.refresh());
 assert.equal(await p.locator('.jg-ceremony[open]').count(),1);
 // The guest trial may redirect a second visit to the login screen.
 // Inspect the persisted grade from another page on the same test origin.
 const context=p.context();await p.close();
 const next=await context.newPage();
 await next.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>local</title>'}));
 await next.goto(base+'/receipt');
 const saved=await next.evaluate(()=>JSON.parse(localStorage.getItem('ojjuda:janggi:grade:v1:guest')));
 assert.deepEqual(saved,result.record.progress);
 assert.deepEqual(errors,[]);
});

test('a new tab can update my grade without erasing an opponent I picked',{timeout:48000},async t=>{
 const {page:p,errors}=await open(t);
 const other=await p.context().newPage();
 await other.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>local</title>'}));
 await other.goto(base+'/other');
 const store=(grade,revision)=>other.evaluate(([grade,revision])=>{
  localStorage.setItem('ojjuda:janggi:grade:v1:guest',JSON.stringify({grade,wins:0,losses:0,revision}));
 },[grade,revision]);
 await store(3,1);
 await p.waitForFunction(()=>document.querySelector('#jg-grade')?.value==='3');
 await p.locator('#jg-grade').selectOption('11');
 await store(4,2);
 await p.waitForFunction(()=>document.querySelector('.jg-grade-self')?.textContent.includes('9급'));
 assert.equal(await p.locator('#jg-grade').inputValue(),'11');
 await p.locator('.jg-grade-self').tap();
 assert.equal(await p.locator('#jg-grade').inputValue(),'4');
 await other.close();assert.deepEqual(errors,[]);
});

test('the ink board can celebrate and encourage without a GL context, including after returning',{timeout:70000},async t=>{
 const {page:p,errors}=await open(t);
 const dependencies=[];
 p.on('request',request=>dependencies.push(new URL(request.url()).pathname));
 await p.locator('.jg-material').selectOption('flat');
 await p.locator('.jg-grade-self').tap();
 const auto=p.locator('.jg-grade-auto input');
 assert.ok(await auto.isChecked());
 await auto.uncheck();
 await p.reload({waitUntil:'domcontentloaded'});
 await p.locator('.jg-grade-self').tap();
 assert.equal(await auto.isChecked(),false);
 assert.equal(await p.locator('.jg-material').inputValue(),'flat');
 // Explicit previews remain usable with automatic playback turned off.
 for(const mode of ['up','down']){
  await p.locator('[data-jg-promo="'+mode+'"]').tap();
  const box=p.locator('dialog.jg-ceremony[open]');
  await box.waitFor();
  assert.equal(await box.getAttribute('data-change'),mode);
  await p.waitForTimeout(600);
  const drawn=await box.locator('canvas').nth(1).evaluate(el=>{
   const c=el.getContext('2d');
   return !!c&&!el.hidden&&c.getImageData(0,0,el.width,el.height).data.some((ch,i)=>i%4===3&&ch>100);
  });
  assert.ok(drawn);
  await box.locator('.jg-ceremony-skip').tap();
  await box.waitFor({state:'detached'});
 }
 assert.ok(!dependencies.some(url=>/(board-3d|capture-3d|honor-guard|miniatures|render-worker)\.mjs/.test(url)));
 await auto.check();
 assert.equal(await p.evaluate(()=>localStorage.getItem('jg.gradeFilms')),'on');
 assert.equal(await p.locator('.jg-grade').inputValue(),'1');
 assert.deepEqual(errors,[]);
});

test('2D ink defaults to animation, works without the 3D player and gives the live hit map back',{timeout:80000},async t=>{
 const {page:p,act,errors}=await open(t);
 const dependencies=[];
 p.on('request',request=>dependencies.push(new URL(request.url()).pathname));
 await p.locator('.jg-material').selectOption('flat');
 assert.equal(await p.locator('.jg-presentation').inputValue(),'animation');
 await p.locator('.jg-presentation').selectOption('animation');
 await p.reload({waitUntil:'domcontentloaded'});
 await p.locator('.jg-presentation').waitFor();
 assert.equal(await p.locator('.jg-presentation').inputValue(),'animation');
 assert.equal(await p.locator('.jg-material').inputValue(),'flat');
 await act('jg-preview').click();
 const demo=p.locator('.jg-demo');
 await demo.locator('canvas.jg-ink-scene').waitFor();
 await demo.locator('[data-scene="9"]').tap();
 await demo.locator('.jg-seal[data-cue="mate"]').waitFor();
 assert.equal(await demo.locator('.jg-seal').textContent(),'외통');
 assert.equal(await demo.locator('.jg-command').count(),0);
 await demo.locator('[data-close]').tap();
 await p.evaluate(()=>{testSeat.member();testSeat.local()});
 await p.locator('.bd-svg[data-surface="flat"]').waitFor();
 const tap=async moves=>{
  for(const i of moves)await p.locator('[data-act="bd-sq"][data-i="'+i+'"]').tap();
 };
 await tap([54,45,27,36,45,36]);
 await p.locator('#bd-root .jg-ink-scene').waitFor();
 assert.equal(await p.locator('#bd-root .bd-svg[inert]').count(),1);
 const size=await p.locator('.jg-ink-scene').evaluate(el=>[el.width,el.height]);
 assert.ok(size[0]>=356&&size[1]>=394);
 assert.ok(!dependencies.some(x=>/board-3d|capture-3d|render-worker|miniatures|encounter|royal-retreat/.test(x)));
 await p.locator('.jg-skip').tap();
 assert.equal(await p.locator('#bd-root .bd-svg[inert],.jg-ink-scene,.jg-skip').count(),0);
 assert.equal(await p.locator('.bd-pc[data-sq="36"][data-piece="P"]').count(),1);
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),3);
 await p.locator('.jg-turn-view').selectOption('cyber');
 await p.locator('.jg-projected').waitFor();
 await p.locator('.jg-turn-view').selectOption('flat');
 await tap([29,38]);
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),4);
 assert.deepEqual(errors,[]);
});

test('the gallery switches eras without losing the cast, takes, pace or saved finish',{timeout:100000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('plastic');
 assert.match(await p.locator('.jg-campaign').innerText(),/현대전/);
 await act('jg-preview').click();
 const box=p.locator('dialog.jg-demo');
 await box.locator('[data-side="h"]').tap();
 await box.locator('[data-scene="2"]').tap();
 await box.locator('[data-victim="A"]').tap();
 await box.locator('[data-take]').selectOption('2');
 await box.locator('[data-reaction]').selectOption('3');
 const selector=box.locator('[data-era]');
 const titles=new Set();
 for(const [finish,width,height] of [['cyber',320,568],['jade',390,844],['flat',768,1024],['classic',844,390],['oak',1280,800],['plastic',360,740]]){
  await p.setViewportSize({width,height});
  await selector.selectOption(finish);
  await box.locator('svg[data-surface="'+finish+'"] ~ .jg-skip').waitFor();
  assert.equal(await box.locator('[data-reaction]').inputValue(),'3');
  assert.equal(await box.locator('[data-take]').inputValue(),'2');
  assert.equal(await box.getAttribute('data-faction'),'h');
  assert.equal(await box.locator('[data-victim="A"]').getAttribute('aria-pressed'),'true');
  const status=await box.locator('p[role=status]').textContent();
  assert.match(status,/마 × 사/);
  titles.add(status);
  assert.equal(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,finish+' fits');
 }
 assert.deepEqual([...titles].map(title=>title.split('·').at(-1).trim()),[
  '위성 사이로','꽃잎 사이로','방패를 넘는 말','방패 사이로','방패를 넘는 일격','방공망을 넘어'
 ]);
 await box.locator('[data-close]').tap();
 assert.equal(await p.locator('.jg-material').inputValue(),'plastic');
 assert.equal(await p.evaluate(()=>localStorage.getItem('jg.material')),'plastic');
 assert.ok(!await p.evaluate(()=>!!testSeat.session));
 assert.deepEqual(errors,[]);
});

test('a cold preview waits for all shaders but a cold board still accepts the first move',{timeout:75000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('cyber');
 await p.locator('.jg-presentation').selectOption('animation');
 await p.evaluate(()=>{
  const waiting=window.waiting=[];
  window.Worker=class extends Worker{
   constructor(url,options){
    super(url,options);
    if(options?.name!=='janggi-3d')return;
    this.addEventListener('message',event=>{
     if(event.data.type!=='primed'||event.data.delivered)return;
     event.stopImmediatePropagation();
     waiting.push(()=>this.dispatchEvent(new MessageEvent('message',{data:{...event.data,delivered:true}})));
    });
   }
  };
 });
 const preview=p.locator('dialog.jg-demo');
 const waitForKit=()=>p.waitForFunction(()=>window.waiting.length===1);
 const release=()=>p.evaluate(()=>window.waiting.shift()());
 await act('jg-preview').tap();
 await waitForKit();
 await preview.locator('.jg-position[aria-busy=true]').waitFor();
 assert.equal(await preview.locator('.jg-skip').count(),0);
 await preview.locator('[data-close]').tap();
 await release();
 await p.waitForTimeout(330);
 assert.equal(await p.locator('.jg-skip,.jg-position[aria-busy=true]').count(),0);
 await act('jg-preview').tap();
 await waitForKit();
 await preview.locator('[data-scene="9"]').tap();
 await release();
 await preview.locator('.jg-skip').waitFor();
 assert.equal(await preview.locator('[aria-busy=true]').count(),0);
 assert.match(await preview.locator('p[role=status]').textContent(),/외통/);
 await preview.locator('[data-close]').tap();
 await preview.waitFor({state:'detached'});
 await p.evaluate(()=>{testSeat.member();testSeat.local()});
 await waitForKit();
 await p.locator('#bd-root .jg-projected').waitFor();
 for(const q of [54,45])await p.locator('[data-act="bd-sq"][data-i="'+q+'"]').tap();
 await p.waitForFunction(()=>testSeat.session?.s.n===1);
 await release();
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),1);
 assert.deepEqual(errors,[]);
});

test('an enlarged preview traverses all 18 distinct encirclements without changing the board or saving a result',{timeout:110000},async t=>{
 const {page:p,act,errors}=await open(t);
 const material=p.locator('select.jg-material');
 await material.selectOption('cyber');
 await act('jg-preview').click();
 const box=p.locator('.jg-demo'),scale=box.locator('[data-enlarge]');
 await box.locator('[data-side="h"]').click();
 await box.locator('[data-scene="9"]').click();
 await box.locator('[data-take]').selectOption('0');
 await p.setViewportSize({width:320,height:568});
 const width=async()=>Math.round((await box.locator('.jg-position').boundingBox()).width);
 const prior=await width();
 await scale.click();
 assert.equal(await scale.getAttribute('aria-expanded'),'true');
 assert.ok(await width()>prior&&await width()>280);
 const names=new Set();
 for(let i=0;i<18;i++){
  if(i===3)await p.setViewportSize({width:568,height:320});
  if(i===6)await p.setViewportSize({width:768,height:1024});
  if(i===12)await p.setViewportSize({width:390,height:844});
  const theme=await box.locator('[data-era]').inputValue();
  await box.locator('svg[data-surface="'+theme+'"] ~ .jg-skip').waitFor();
  assert.equal(await box.locator('[data-take]').inputValue(),String(i%3));
  assert.equal(await box.getAttribute('data-faction'),'h');
  const name=await box.locator('p[role=status]').textContent();
  assert.match(name,/외통/);
  assert.match(name,/초의 궁 포위/);
  names.add(await box.locator('[data-take] option:checked').textContent());
  assert.equal(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+2),true,theme);
  await box.locator('[data-advance]').click();
 }
 assert.equal(names.size,18);
 assert.equal(await box.locator('[data-era]').inputValue(),'cyber');
 await p.keyboard.press('Escape');
 assert.equal(await scale.getAttribute('aria-expanded'),'false');
 assert.equal(await box.locator('[data-side="h"]').getAttribute('aria-pressed'),'true');
 await p.keyboard.press('Escape');
 await box.waitFor({state:'detached'});
 assert.equal(await material.inputValue(),'cyber');
 assert.equal(await p.evaluate(()=>localStorage.getItem('jg.material')),'cyber');
 assert.equal(await p.evaluate(()=>!!testSeat.session),false);
 assert.deepEqual(errors,[]);
});

test('live shaders, faction, replay pace and the imaginary cannon duel stay in a read-only viewer',{timeout:100000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('oak');
 await p.locator('.jg-pace').selectOption('slow');
 const behind=()=>p.evaluate(()=>['app','modal-root'].map(id=>getComputedStyle(document.getElementById(id)).clipPath));
 const before=await behind();
 await act('jg-preview').click();
 const demo=p.locator('.jg-demo');
 await demo.locator('svg.jg-filming').waitFor();
 assert.equal(await demo.locator('.jg-pace').inputValue(),'slow');
 assert.deepEqual(await behind(),['inset(100%)','inset(100%)']);
 // Inspect the end of the click handler, without waiting an arbitrary
 // number of frames. The old cut must be inert before the imports resume.
 const state=await demo.evaluateHandle(el=>{
  const result={},old=el.querySelector('.jg-skip'),board=el.querySelector('svg.jg-filming');
  el.addEventListener('click',()=>{
   result.retired=!old.isConnected&&!board.classList.contains('jg-filming');
   result.load=el.querySelector('p[role=status]').textContent.includes('가상 결투');
  },{once:true});
  return result;
 });
 await demo.locator('[data-victim="C"]').click();
 assert.deepEqual(await state.jsonValue(),{retired:true,load:true});
 await state.dispose();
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
 await demo.locator('.jg-seal[data-cue="mate"]').waitFor();
 assert.equal(await demo.locator('.jg-seal').textContent(),'외통');
 assert.equal(await demo.locator('.jg-command').count(),0);
 assert.equal(await demo.getAttribute('data-faction'),'h');
 await demo.locator('[data-close]').click();
 await demo.waitFor({state:'detached'});
 assert.deepEqual(await behind(),before);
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

test('only the actual capture and checkmate can be restaged from a finished record',{timeout:97000},async t=>{
 const {page:p,act,errors}=await open(t);
 // Played with the normal search limits. On move 15 the blue chariot
 // captures a guard. The encirclement takes priority over the capture.
 const line=[[54,55],[31,30],[87,68],[27,28],[81,0],[19,55],[56,55],[13,12],[0,1],[12,13],[1,2],[8,17],[70,66],[13,4],[2,3]];
 await p.locator('.jg-material').selectOption('jade');
 await p.evaluate(moves=>testSeat.finalRecord(moves),line);
 await act('bd-review-open').click();
 const review=p.locator('#bd-root.jg-review');
 await review.locator('.jg-projected').waitFor();
 const saved=()=>p.evaluate(()=>{
  const e=testSeat.session;
  return JSON.stringify({moves:e.moves,s:e.s,over:e.over,step:e.reviewStep,
   storage:Object.entries(localStorage).filter(([key])=>key.includes('janggi')||key.startsWith('jg.'))});
 });
 const start=await saved(),view=p.locator('dialog.jg-recorded');
 const positions=box=>box.locator('[data-sq]').evaluateAll(es=>es.map(e=>[e.dataset.sq,e.dataset.piece]).sort());
 const final=await positions(review);
 assert.equal(final.length,26);
 assert.match(await act('jg-review-scene').innerText(),/외통/);
 await act('jg-review-scene').tap();
 await view.locator('.jg-skip').waitFor();
 assert.deepEqual(await positions(view),final);
 assert.equal(await view.locator('[data-side],[data-victim],[data-scene],[data-act=bd-sq]').count(),0);
 assert.equal(await view.locator('[data-era]').inputValue(),'jade');
 await view.locator('[data-era]').selectOption('cyber');
 await view.locator('.jg-filming[data-surface=cyber]').waitFor();
 assert.match(await view.locator('p[role=status]').innerText(),/15수.*외통.*한/);
 assert.match(await view.locator('[data-take] option:checked').innerText(),/광자 포위망/);
 await view.locator('[data-advance]').tap();
 assert.equal(await view.locator('[data-take]').inputValue(),'1');
 await view.locator('.jg-skip').waitFor();
 // Simulate the browser backgrounding the tab while a take runs.
 await p.evaluate(()=>{
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
  document.dispatchEvent(new Event('visibilitychange'));
 });
 await view.locator('.jg-skip').waitFor({state:'detached'});
 assert.match(await view.locator('p[role=status]').innerText(),/멈췄어요/);
 assert.equal(await p.evaluate(()=>testSeat.activeSounds()),0);
 await p.evaluate(()=>{
  delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
 });
 await p.waitForTimeout(450);
 assert.equal(await view.locator('.jg-skip').count(),0);
 await view.locator('[data-play]').tap();
 await view.locator('.jg-skip').waitFor();
 await view.locator('[data-era]').selectOption('flat');
 await view.locator('canvas.jg-ink-scene').waitFor();
 await p.keyboard.press('Escape');
 await view.waitFor({state:'detached'});
 await review.locator('.jg-projected[data-surface=jade]').waitFor();
 assert.equal(await saved(),start);
 assert.deepEqual(await positions(review),final);
 await act('bd-review-step').filter({hasText:'처음'}).first().click();
 assert.equal(await act('jg-review-scene').count(),0);
 await p.locator('.jg-review-move[data-i="1"]').tap();
 assert.equal(await act('jg-review-scene').count(),0);
 await p.locator('.jg-review-move[data-i="6"]').tap();
 assert.match(await act('jg-review-scene').innerText(),/잡기/);
 const middle=await saved();
 await act('jg-review-scene').tap();
 await view.locator('.jg-skip').waitFor();
 assert.equal(await view.getAttribute('data-faction'),'h');
 assert.match(await view.locator('p[role=status]').innerText(),/6수.*포 × 졸/);
 await view.locator('[data-close]').tap();
 await view.waitFor({state:'detached'});
 await review.locator('.jg-projected[data-surface=jade]').waitFor();
 assert.equal(await saved(),middle);
 await act('bd-review-ai').click();
 await p.locator('.jg-explained').waitFor();
 assert.equal(await act('jg-review-scene').count(),1);
 assert.equal(await saved(),middle);
 await p.locator('.jg-review-move[data-i="15"]').tap();
 await act('bd-review-ai').click();
 await p.locator('.jg-explained').waitFor();
 assert.match(await p.locator('.jg-explained').innerText(),/포가 차를 지키고, 차가 나머지 퇴로를 막아 외통/);
 assert.equal(await saved(),start);
 assert.deepEqual(errors,[]);
});

test('all six campaign names keep preview, pace and the start control accessible on small screens',{timeout:55000},async t=>{
 const {page,errors}=await open(t);
 await page.evaluate(()=>document.fonts.ready);
 for(const [width,height] of [[320,568],[390,844],[568,320],[844,390],[1024,600]]){
  await page.setViewportSize({width,height});
  for(const theme of ['oak','cyber','plastic','jade','flat','classic']){
   await page.locator('.jg-material').selectOption(theme);
   const layout=await page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect();
    const switcher=box('.jg-films label'),speed=box('.jg-films .jg-pace');
    const preview=box('.jg-films .jg-preview'),start=box('[data-act=bd-start][data-mode=ai]');
    return {
     order:switcher.right<=speed.left+1&&speed.right<=preview.left+1,
     visible:[switcher,speed,preview,start].every(b=>b.height>=36&&b.left>=0&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1)
    };
   });
   assert.deepEqual(layout,{order:true,visible:true},theme+' at '+width+'×'+height);
  }
 }
 assert.deepEqual(errors,[]);
});

test('21 opponents map to six levels, declare an instant promotion, and reset to the personal grade',{timeout:95000},async t=>{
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
  assert.equal(goal,n>=4?'이기면 즉시 승급':n>1?'이기면 1승':'첫 대국');
  goals.add(await pick.getAttribute('title'));
 }
 assert.equal(goals.size,21);
 assert.ok(await step(-1).isDisabled());
 await pick.selectOption('12');await step(1).tap();assert.equal(await pick.inputValue(),'13');
 await pick.selectOption('7');
 await p.reload({waitUntil:'domcontentloaded'});
 await pick.waitFor();
 assert.equal(await pick.inputValue(),'1','opening a new game restores my grade');
 await pick.selectOption('7');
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

test('real local SQL and result controls save an upset once, retry, celebrate, resume and encourage a demotion',{timeout:115000},async t=>{
 const {gradeFixture}=require('./janggi-grade-fixture.cjs');
 const {db,a,b,get,claim,record}=await gradeFixture();
 t.after(()=>db.close());
 await db.exec('set role authenticated');await claim(a);
 const {page:p,act,errors}=await open(t);
 const received=[];
 let disconnect=false;
 await p.exposeFunction('gradeRpc',async(name,args)=>{
  if(name==='get_janggi_grade')return {data:await get(args.p_owner)};
  received.push(args);
  const data=await record(args.p_outcome,args.p_grade,args.p_round,args.p_owner);
  if(disconnect){disconnect=false;return {error:{message:'offline'}}}
  return {data};
 });
 const signIn=async id=>{
  await claim(id);
  await p.evaluate(id=>testSeat.connectGrade(id),id);
  await p.waitForFunction(()=>document.querySelector('#bd-menu')?.jgFetching===false);
 };
 const pick=p.locator('#jg-grade'),badge=p.locator('.jg-grade-self'),receipt=p.locator('[data-jg-grade-receipt]');
 const kickoff=async()=>{
  await p.locator('.jg-material').selectOption('flat');
  await p.locator('[data-act="bd-start"][data-mode="ai"]').click();
  await p.locator('.bd-svg').waitFor();
 };
 const over=async()=>{
  await p.waitForFunction(()=>testSeat.session?.streakRound?.saved);
  await receipt.waitFor();
 };
 const back=async grade=>{
  await act('bd-again').click();
  await p.waitForFunction(()=>document.querySelector('#bd-menu')?.jgFetching===false);
  assert.equal(await pick.inputValue(),String(grade));
 };
 await signIn(a);
 assert.equal(await pick.inputValue(),'1');
 await badge.click();await p.locator('.jg-challenge').click();
 assert.equal(await pick.inputValue(),'4');
 await badge.click();
 assert.equal(await pick.inputValue(),'1');
 await pick.selectOption('13');
 assert.equal(await p.locator('#jg-grade-goal').innerText(),'이기면 즉시 승급');
 await kickoff();
 disconnect=true;
 await p.evaluate(()=>testSeat.finishWon());
 const retry=p.getByRole('button',{name:'기록 다시 저장'});
 await retry.waitFor();
 assert.equal((await get()).progress.grade,2);
 await retry.click();await over();
 const dialog=p.locator('.jg-ceremony[open]');
 await dialog.waitFor();
 assert.equal(await dialog.getAttribute('data-change'),'up');
 assert.match(await receipt.innerText(),/즉시 승급 · 12급 → 11급/);
 assert.equal(received.length,2);assert.equal(received[0].p_round,received[1].p_round);
 assert.deepEqual((await get()).progress,{grade:2,wins:0,losses:0,revision:1});
 await dialog.locator('button').click();await dialog.waitFor({state:'detached'});
 await act('bd-review-open').click();
 await p.locator('.jg-review').waitFor();
 await act('bd-review-back').click();
 assert.equal(await dialog.count(),0);
 await back(2);
 await kickoff();
 disconnect=true;
 await act('bd-resign').click();await p.locator('[data-give-up]').click();
 await retry.waitFor();
 await p.evaluate(()=>{window.dispatchEvent(new Event('online'));window.dispatchEvent(new Event('online'))});
 await over();
 assert.equal(received.length,4);assert.equal(received[2].p_round,received[3].p_round);
 assert.equal(await retry.count(),0);
 assert.deepEqual((await get()).progress,{grade:2,wins:0,losses:1,revision:2});
 assert.match(await receipt.innerText(),/1패/);assert.equal(await dialog.count(),0);
 await back(2);
 await p.reload({waitUntil:'domcontentloaded'});await p.locator('#jg-grade').waitFor();await signIn(a);
 assert.equal(await pick.inputValue(),'2');assert.match(await badge.innerText(),/1패/);
 await kickoff();
 await act('bd-resign').click();await p.locator('[data-give-up]').click();await over();
 await dialog.waitFor();
 assert.equal(await dialog.getAttribute('data-change'),'down');
 assert.match(await dialog.getAttribute('aria-label'),/다시 함께/);
 await p.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
 await back(1);
 assert.deepEqual((await get()).progress,{grade:1,wins:0,losses:0,revision:3});
 await p.emulateMedia({reducedMotion:'reduce'});
 await p.reload({waitUntil:'domcontentloaded'});await p.locator('#jg-grade').waitFor();await signIn(a);
 for(let i=1;i<=3;i++){
  await kickoff();await p.evaluate(()=>testSeat.finishWon());await over();
  assert.equal(await dialog.count(),0);
  if(i<3)assert.match(await receipt.innerText(),new RegExp('승급까지 '+(3-i)+'승'));
  else assert.equal(await receipt.innerText(),'승급 · 12급 → 11급');
  await back(i===3?2:1);
  assert.equal(await p.locator('.jg-seals .filled').count(),i%3);
 }
 await signIn(b);
 assert.equal(await pick.inputValue(),'1');
 await signIn(a);assert.equal(await pick.inputValue(),'2');
 assert.equal(received.length,8);
 assert.equal(new Set(received.map(x=>x.p_round)).size,6);
 assert.deepEqual(errors,[]);
});

test('grade previews are read-only, respect reduced motion and can close without starting a trial',{timeout:55000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.emulateMedia({reducedMotion:'reduce'});
 await p.locator('.jg-grade-self').click();
 const initial=await p.evaluate(()=>JSON.stringify(localStorage));
 for(const change of ['up','down']){
  await p.locator('[data-jg-promo='+change+']').click();
  const d=p.locator('dialog.jg-ceremony[open]');await d.waitFor();
  assert.equal(await d.getAttribute('data-change'),change);
  assert.match(await d.getAttribute('aria-label'),/미리보기/);
  assert.equal(await d.locator('button').innerText(),'닫기');
  await d.locator('button').tap();
  assert.equal(await p.evaluate(()=>JSON.stringify(localStorage)),initial);
 }
 assert.equal(await p.locator('#jg-grade').inputValue(),'1');
 assert.equal(await act('bd-start').first().isVisible(),true);
 assert.deepEqual(errors,[]);
});

test('a refused online undo never rewinds and the same accepted revision cannot rewind twice',{timeout:45000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('flat');
 await p.evaluate(()=>testSeat.onlineRound());
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),1);
 await p.evaluate(()=>testSeat.answer(false));
 assert.equal(await p.locator('.jg-tape').count(),0);
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),1);
 const changed=await p.evaluate(()=>{
  testSeat.answer(true);
  const s=testSeat.session;
  return [s.moves.length,s.online.undoP1Count,s.anim?.rewind.length,document.querySelectorAll('.jg-tape').length];
 });
 assert.deepEqual(changed,[0,1,1,1]);
 await p.locator('.jg-tape').waitFor({state:'detached'});
 const repeated=await p.evaluate(()=>{
  testSeat.answer(true);testSeat.answer(false);
  const s=testSeat.session;
  return [s.moves.length,s.online.undoP1Count,!!s.anim];
 });
 assert.deepEqual(repeated,[0,1,false]);
 assert.equal(await p.locator('.bd-pc').count(),32);
 assert.equal(await act('bd-sq').count(),90);
 assert.deepEqual(errors,[]);
});

test('two AI plies rewind together, including captures, and an immediate tap settles the tape without a stale move',{timeout:60000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.locator('.jg-material').selectOption('oak');
 await p.evaluate(()=>testSeat.track());
 await p.locator('[data-act="bd-start"][data-mode="ai"]').tap();
 await p.locator('.jg-projected').waitFor();
 const restored=await p.evaluate(()=>{
  const s=testSeat.session;
  // The active player's soldier and the opponent's chariot capture on
  // the same square. Neither move is a fabricated grant of a game result.
  let saved;
  for(const [f,t] of [[54,45],[27,36],[45,36],[0,36]]){
   const m=testSeat.rules.find(s.s,{f,t},true);
   if(!m)throw Error('invalid test position');
   s.hist.push({s:s.s,last:s.last,moves:s.moves.slice()});
   s.s=testSeat.rules.apply(s.s,m);s.last=m;s.moves.push(m);
   s.st=testSeat.rules.status(s.s);
   if(s.moves.length===2)saved=s.s.b.slice();
  }
  return saved;
 });
 const frame=await p.evaluate(()=>{
  const s=testSeat.session;
  testSeat.refresh();
  const button=document.querySelector('[data-act="bd-undo"]');
  if(button.disabled)throw Error('legal undo not available');
  button.click();
  return {board:s.s.b,used:s.undoUsed.c,sequence:s.anim?.rewind.map(m=>m.f),
   pictures:document.querySelectorAll('.jg-tape canvas').length,art:!!document.querySelector('.jg-reverse-art')};
 });
 assert.deepEqual(frame,{board:restored,used:1,sequence:[0,45],pictures:1,art:true});
 await p.locator('[data-act="bd-sq"][data-i="45"]').tap();
 assert.equal(await p.locator('.jg-tape,.jg-reverse-art').count(),0);
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),2);
 await p.waitForTimeout(1430);
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),2);
 assert.equal(await p.locator('.bd-pc').count(),32);
 assert.equal(await p.locator('.jg-projected').count(),1);
 assert.deepEqual(errors,[]);
});

test('a local pass rewinds only after approval, with no snow under reduced motion',{timeout:40000},async t=>{
 const {page:p,act,errors}=await open(t);
 await p.emulateMedia({reducedMotion:'reduce'});
 await p.reload({waitUntil:'domcontentloaded'});
 await p.locator('.jg-material').selectOption('flat');
 await p.evaluate(()=>{testSeat.member();testSeat.local()});
 await act('bd-pass').click();
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),1);
 await act('bd-undo').click();
 assert.equal(await p.locator('.jg-tape').count(),0);
 await p.locator('[data-act="bd-undo-answer"][data-accept="1"]').tap();
 assert.equal(await p.evaluate(()=>testSeat.session.moves.length),0);
 assert.equal(await p.locator('.jg-tape,.jg-reverse-art').count(),0);
 assert.equal(await p.locator('.bd-pc').count(),32);
 assert.deepEqual(errors,[]);
});


test('the ink army buffers only a moving strip and frees every bitmap on skip or worker failure',{timeout:45000},async t=>{
 const {page:p,errors}=await open(t);
 const log=await p.evaluate(async()=>{
  const [ink,cinema,clock]=await Promise.all(['ink-battle','grade-charge','cinema-time'].map(name=>import('/games/janggi/'+name+'.mjs')));
  const orig=window.Worker,seen=[],positions=[],terminated=[];
  const canvas=document.createElement('canvas');
  canvas.width=356;canvas.height=394;
  const stats={};
  let fail=false,cast;
  class Observe extends orig{
   constructor(url,options){
    if(fail)throw Error('worker unavailable');
    super(url,options);
    this.addEventListener('message',e=>{
     if(e.data?.frame)seen.push(e.data.frame);
    });
   }
   postMessage(data,...args){
    if(typeof data==='number')positions.push(data);
    else stats.keys=Object.keys(data).sort();
    return super.postMessage(data,...args);
   }
   terminate(){terminated.push(1);super.terminate()}
  }
  // A deterministic, slow canvas clock exercises the optional worker
  // even on headless machines with accelerated canvas drawing.
  const tick=(at,fn)=>{
   const now=performance.now.bind(performance);
   try{
    let ms=at;
    performance.now=()=>{const n=ms;ms+=3;return n};
    fn();
   }finally{performance.now=now}
  };
  const play=()=>{
   const film=cinema.promotionFilm('normal',1);
   tick(0,()=>{cast=ink.inkCharge(canvas,film,'h')});
   const at=t=>{
    const ms=clock.beatTime('charge',t,film.span);
    return cast.draw(t,ms);
   };
   at(.153);
   return at;
  };
  try{
   window.Worker=Observe;
   const show=play();
   const end=Date.now()+15000;
   while(seen.length<18&&Date.now()<end)await new Promise(r=>setTimeout(r,20));
   if(!seen.length)throw Error('no ink background');
   const probe=document.createElement('canvas');
   const first=seen[0];
   probe.width=first.width;probe.height=first.height;
   const c=probe.getContext('2d');c.drawImage(first,0,0);
   stats.ink=c.getImageData(0,0,probe.width,probe.height).data.filter((v,i)=>i%4===3&&v>32).length;
   stats.band=[probe.width,probe.height];stats.prefetch=positions.length;
   stats.covered=canvas.getContext('2d').getImageData(12,12,1,1).data[3]>200;
   show(.24);show(.43);
   cast.dispose();
   await new Promise(r=>setTimeout(r,90));
   stats.retired=seen.every(b=>b.width===0&&b.height===0)&&terminated.length===1;
   fail=true;
   const fallback=play();fallback(.35);
   stats.answer=fallback(.57).speech;
   cast.dispose();
   stats.cleared=seen.every(b=>b.width===0&&b.height===0)&&terminated.length===1;
   return stats;
  }finally{window.Worker=orig;cast?.dispose()}
 });
 assert.deepEqual(log.keys,['color','film','first','height','step','take','top','width']);
 assert.equal(log.prefetch,18);assert.equal(log.band[0],356);assert.ok(log.band[1]<=116);
 assert.ok(log.ink>1800);assert.ok(log.covered&&log.retired&&log.cleared);
 assert.match(log.answer,/먹물/);assert.deepEqual(errors,[]);
});
