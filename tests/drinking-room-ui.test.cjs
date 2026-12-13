'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {screen, until, tick, rpcArgs} = require('./helpers/drinking-ui-fixture.cjs');
const {fixture} = require('./drinking-room-fixture.cjs');

const hub = patch => ({code:'ROOM01', title:'친구들 방', players:['하나','둘'], me:0, capacity:12,
  phase:'lobby', kind:null, child:null, revision:1, round:0, ...patch});
const liar = patch => ({code:'LIAR01', title:'라이어 방', players:['하나','둘','셋'], me:0, capacity:3,
  phase:'hints', revision:1, round:1, turn:0, hints:[], role:'citizen', word:'사과', ...patch});
const quiet = () => ({data:null,error:null});

test('room directory filters titles only and keeps rooms with identical names distinct',async t=>{
  const rooms=['ROOM01','ROOM02','ROOM03'].map((code,i)=>({
    code,title:i===2?'다른 방':'금요일 Café',host:'친구',players:1,capacity:4,phase:'lobby'
  }));
  const f=await screen({rpc:(_name,args)=>args.p_action==='mine'?{room:null}:{rooms}});
  t.after(()=>f.close());
  await until(()=>f.find('#room-list').children.length===3,'directory loaded');
  assert.ok(f.find('#create-form').hidden && f.find('#join-form').hidden);
  assert.equal(f.find('#open-create').search,'?mode=multi&view=create');
  const search=f.find('#room-search');
  const filter=value=>{search.value=value;search.dispatchEvent(new f.w.Event('input'));};
  filter('  CAFE\u0301 ');
  const results=[...f.find('#room-list').querySelectorAll('a')];
  assert.deepEqual(results.map(a=>new URL(a.href).searchParams.get('room')),['ROOM01','ROOM02']);
  assert.ok(results.every(a=>a.querySelector('strong').textContent==='금요일 Café'));
  for(const word of ['ROOM01','친구']){
    filter(word);assert.equal(f.find('#room-list').children.length,0);
    assert.match(f.find('#room-message').textContent,/검색 결과가 없어요/);
  }
  filter('');assert.equal(f.find('#room-list').children.length,3);
  assert.equal(f.find('[name="code"]'),null);
});

test('random start draws from every multiplayer game the joined players can play',async t=>{
  const threeRequired=['liar','king','minority','mission'];
  for(const size of [1,2,3,12]){
    const current=hub({players:Array.from({length:size},(_,i)=>'참가자 '+(i+1))});
    const f=await screen({rpc:(_name,args)=>args.p_action==='mine'?{room:{...current}}:{...current}});
    t.after(()=>f.close());
    await until(()=>!f.find('#lobby').hidden);
    assert.deepEqual([...f.find('.room-actions').querySelectorAll('button')].map(button=>button.id), ['leave','start'], 'room exit stays before host start');
    const all=Array.from(f.find('#games').children,tile=>tile.dataset.game);
    for(const id of all) assert.equal(f.find('[data-game='+id+'] .card-players').textContent,threeRequired.includes(id)?'3~12명':'2~12명');
    assert.ok(all.includes('partyroulette'));
    const pool=size<2?[]:all.filter(kind=>size>=3||!threeRequired.includes(kind));
    const button=f.find('#random-start');
    assert.equal(button.hidden,false);assert.equal(button.disabled,size===1);
    if(size===1){button.click();assert.ok(!f.calls.some(c=>c.args.p_action==='start'));continue;}
    for(let i=0;i<pool.length;i++){
      f.w.Math.random=()=>(i+0.5)/pool.length;
      button.click();button.click();
      await until(()=>!button.disabled);
      const starts=f.calls.filter(c=>c.args.p_action==='start');
      assert.equal(starts.length,i+1);
      assert.equal(starts[i].args.p_options.kind,pool[i]);
      // Move to a fresh lobby revision for the next independent draw.
      current.revision++;
      await f.wake();await until(()=>f.calls.at(-1).settled);
    }
  }
});

test('retrying a random start after a lost reply reuses the draw and request ID',async t=>{
  const current=hub();
  const f=await screen({rpc:(_name,args)=>{
    if(args.p_action==='start')return {error:{message:'Failed to fetch'}};
    return args.p_action==='mine'?{room:current}:current;
  }});
  t.after(()=>f.close());
  await until(()=>!f.find('#lobby').hidden);
  const button=f.find('#random-start');
  f.w.Math.random=()=>0;button.click();await until(()=>!button.disabled);
  f.w.Math.random=()=>0.99;button.click();await until(()=>!button.disabled);
  const starts=f.calls.filter(c=>c.args.p_action==='start');
  assert.equal(starts.length,2);
  assert.deepEqual(starts[1].args.p_options,starts[0].args.p_options);
});

test('a delayed lobby read cannot roll back a newer game selection or duplicate the action', async t => {
  let current = hub(), answerRead;
  const f = await screen({rpc(name, args) {
    if (args.p_action === 'mine') return {room: current};
    if (args.p_action === 'state' && !answerRead) return new Promise(resolve => { answerRead = resolve; });
    if (args.p_action === 'select') { current = hub({revision:3, kind:'bottle'}); return current; }
    return current;
  }});
  t.after(() => f.close());
  await until(() => f.find('#room-title')?.textContent === '친구들 방', 'initial lobby');
  await f.wake(); await until(() => answerRead, 'delayed poll');
  f.click('[data-game="bottle"]');
  f.find('[data-game="bottle"]').click();
  await until(() => /술병/.test(f.find('#selected-game').textContent), 'new selection');
  answerRead(hub({revision:2,kind:'king'})); await tick(); await tick();
  assert.match(f.find('#selected-game').textContent, /술병/);
  assert.equal(f.calls.filter(c => c.args.p_action === 'select').length, 1);
  assert.equal(f.find('#notice').textContent, '');
  assert.deepEqual(f.errors, []);
});

test('lobby read failures retain the roster and recover once after offline/online', async t => {
  let current = hub(), failing = false, holdRecovery = false, finishRecovery;
  const f = await screen({rpc(name, args) {
    if (failing) return {data:null,error:{message:'Failed to fetch'}};
    if (holdRecovery) return new Promise(resolve => {finishRecovery=resolve;});
    return args.p_action === 'mine' ? {room:current} : current;
  }});
  t.after(() => f.close());
  await until(() => f.find('#room-title')?.textContent === '친구들 방', 'initial lobby');
  const roster = f.find('#members');
  failing = true; await f.wake();
  await until(() => f.find('#notice').textContent, 'temporary network message');
  assert.equal(f.find('#members'), roster);
  assert.match(roster.textContent, /하나/);
  await f.online(false);
  const before = f.calls.length;
  await f.advance(60000);
  assert.equal(f.calls.length, before, 'offline clients make no polling requests');
  failing = false; holdRecovery = true; current = hub({revision:2,players:['하나','둘','셋']});
  await f.online(true); await until(()=>finishRecovery,'recovery read'); await f.wake();
  holdRecovery=false;finishRecovery(current);
  await until(() => f.find('#members').children.length === 3, 'recovered roster');
  assert.equal(f.find('#notice').textContent, '');
  assert.equal(f.calls.length, before+1, 'wake events share one read while it is pending');
  assert.equal(f.navigations.length, 0);
});

test('a departed lobby never renders its late response or restarts polling', async t => {
  let resolveState;
  const f = await screen({rpc(name,args) {
    if (args.p_action === 'mine') return {room:hub()};
    return new Promise(resolve => {resolveState=resolve;});
  }});
  t.after(() => f.close());
  await until(() => f.find('#room-title').textContent === '친구들 방', 'lobby');
  await f.wake(); await until(() => resolveState, 'poll');
  await f.event('pagehide');
  const before = f.calls.length;
  resolveState(hub({revision:5,title:'이전 화면의 응답'}));
  await tick(); await f.advance(60000);
  assert.equal(f.find('#room-title').textContent, '친구들 방');
  assert.equal(f.calls.length, before);
});

test('returning to a cached lobby resumes state reads after the main-link departure', async t => {
  let current=hub();
  const f=await screen({rpc(name,args){return args.p_action==='mine'?{room:current}:current;}});
  t.after(()=>f.close());
  await until(()=>f.find('#room-title').textContent === '친구들 방','lobby before departure');
  f.find('#hub-back').click();
  await f.event('pagehide');
  const before=f.calls.length;
  current=hub({revision:2,kind:'liar'});
  f.w.dispatchEvent(new f.w.PageTransitionEvent('pageshow',{persisted:true}));
  await f.advance(0);
  await until(()=>/라이어/.test(f.find('#selected-game').textContent),'cached lobby refreshed');
  assert.ok(f.calls.length>before);
});

for(const action of ['create','join']) {
  test('a committed '+action+' with a lost response is recovered by reading membership on return', async t=>{
    let member=false,reply;
    const f=await screen({url:action==='join'?'/games/drinking/?room=ROOM01':'/games/drinking/?mode=multi&view=create',
      rpc(name,args){
        if(args.p_action===action){member=true;return new Promise(resolve=>{reply=resolve;});}
        if(args.p_action==='mine')return {room:member?hub():null};
        if(args.p_action==='state')return member?hub():{data:null,error:{message:'not_room_member'}};
        if(args.p_action==='list')return {rooms:[]};
        return quiet();
      }
    });
    t.after(()=>f.close());
    await until(()=>!f.find('#entry').hidden,'entry before '+action);
    const form=f.find(action==='create'?'#create-form':'#join-form');
    form.elements.password.value='room-pass';
    const suggestedTitle=form.elements.title?.value;
    if(action==='create'){
      assert.ok(suggestedTitle.trim());
      form.elements.title.value='  ';
    }
    f.submit(action==='create'?'#create-form':'#join-form');
    await until(()=>reply,'server committed '+action);
    if(action==='create')assert.equal(f.calls.find(c=>c.args.p_action==='create').args.p_options.title,suggestedTitle);
    await f.hidden(true);await f.hidden(false);
    await until(()=>!f.find('#lobby').hidden&&f.find('#room-title').textContent === '친구들 방','membership readback');
    assert.equal(f.calls.filter(c=>c.args.p_action===action).length,1,'no blind re-submission');
    assert.ok(f.calls.some(c=>c.args.p_action==='mine'&&c.settled));
    reply(hub());await tick();
    assert.equal(f.find('#members').children.length,2);
  });
}

for(const game of ['croc','liar','king','bomb','mission']) {
  test(game+' restores a committed native-room join after its response is interrupted', async t=>{
    let joined=false,reply;
    const state={code:'NATIVE',title:'친구의 방',players:['방장','참가자'],me:1,capacity:3,
      phase:'waiting',revision:2,round:0,turn:0,hints:[],game:{}};
    const f=await screen({url:'/games/'+game+'/?room=NATIVE',rpc(name,args){
      if(args.p_action==='join'){joined=true;return new Promise(resolve=>{reply=resolve;});}
      if(args.p_action==='state')return joined?state:{data:null,error:{message:'not_room_member'}};
      return quiet();
    }});
    t.after(()=>f.close());
    await until(()=>f.find('form#entry'),'native join form');
    f.find('form#entry').elements.password.value='room-pass';
    f.submit('form#entry');
    await until(()=>reply,'native join committed');
    await f.hidden(true);await f.hidden(false);
    await until(()=>f.find('#view .members')?.children.length===2,'native membership restored');
    assert.equal(f.calls.filter(c=>c.args.p_action==='join').length,1);
    reply(state);await tick();
    assert.deepEqual(f.errors,[]);
  });
}

test('temporary access failures preserve mounted drafts and require fresh approval to expose them', async t => {
  const f = await screen({url:'/games/drinking/?mode=multi&view=create',gate:true,rpc(name,args) {
    if (args.p_action === 'mine') return {room:null};
    if (args.p_action === 'list') return {rooms:[]};
    return quiet();
  }});
  t.after(() => f.close());
  await until(() => !f.find('#access-content').hidden && f.find('#create-form'), 'approved entry');
  const field = f.find('#create-form [name="title"]');
  field.value = '입력하던 방 이름'; field.focus(); field.setSelectionRange(3,6);
  await f.online(false);
  assert.equal(f.find('#access-content').hidden, true);
  assert.equal(f.w.OjjudaDrinkingAccessReady, false);
  assert.equal(f.find('#create-form [name="title"]'), field);
  f.identityFailure('unavailable');
  await f.online(true);
  await until(() => f.find('#access-screen').dataset.state === 'unavailable', 'failed recheck');
  assert.equal(f.find('#access-content').hidden, true);
  assert.equal(f.navigations.length, 0, 'a temporary outage does not reload and discard the draft');
  f.identityFailure(null);
  await f.advance(16000);
  await until(() => !f.find('#access-content').hidden, 'automatic reapproval');
  assert.equal(f.find('#create-form [name="title"]'), field);
  assert.equal(field.value, '입력하던 방 이름');
  assert.equal(f.w.OjjudaDrinkingAccessReady, true);
  assert.equal(f.navigations.length, 0);
});

test('an account change conceals the old room before a delayed answer can be applied', async t => {
  let resolveState;
  const f = await screen({gate:true,rpc(name,args) {
    if (args.p_action === 'mine') return {room:hub()};
    if (args.p_action === 'state') return new Promise(resolve => {resolveState=resolve;});
    return quiet();
  }});
  t.after(() => f.close());
  await until(() => !f.find('#access-content').hidden && f.find('#room-title').textContent === '친구들 방', 'old account room');
  await f.wake(); await until(() => resolveState, 'old account poll');
  await f.account('member-b');
  assert.equal(f.find('#access-content').hidden, true);
  assert.equal(f.w.OjjudaDrinkingAccessReady, false);
  const before = f.calls.length;
  resolveState(hub({revision:9,title:'다른 계정에 보이면 안 되는 방'}));
  await tick(); await f.advance(30000);
  assert.equal(f.find('#room-title').textContent, '친구들 방');
  assert.equal(f.calls.length, before);
  assert.ok(f.navigations.length > 0, 'a different account starts a clean document');
});

test('liar hints retain focus, selection and Korean composition across same-turn updates', async t => {
  let state = liar();
  const f = await screen({url:'/games/liar/?room=LIAR01',rpc:() => state});
  t.after(() => f.close());
  await until(() => f.find('[name="hint"]'), 'hint field');
  f.click('[data-drinking-dialog="guide"] [data-drinking-close]');
  const first = f.find('[name="hint"]');
  first.value='내가 적던 한글 힌트'; first.focus(); first.setSelectionRange(3,7);
  first.dispatchEvent(new f.w.CompositionEvent('compositionstart',{bubbles:true,data:'힌'}));
  state=liar({revision:2}); await f.wake(); await tick();
  assert.equal(f.find('[name="hint"]'),first,'do not replace a field during an active Korean composition');
  first.dispatchEvent(new f.w.CompositionEvent('compositionend',{bubbles:true,data:'힌트'}));
  await tick();
  const field=f.find('[name="hint"]');
  assert.equal(field.value,'내가 적던 한글 힌트');
  assert.equal(f.w.document.activeElement,field);
  assert.equal(field.selectionStart,3); assert.equal(field.selectionEnd,7);
  assert.equal(f.navigations.length,0);
});

test('a slow clock sample cannot jump a live countdown backward or forward', async t => {
  let state={code:'BOMB01',title:'폭탄 방',players:['하나','둘'],me:0,capacity:2,
    phase:'playing',round:1,revision:1,serverMs:1800000100000,game:{}}, resolveState, reads=0;
  const f = await screen({url:'/games/bomb/?room=BOMB01',
    scripts:['/games/drinking/connection.js','/games/drinking/child.js','/games/party-live/room.js'],
    prepare(w) { w.PartyLiveGame={view(s,ui){w.__clock=ui.now;return '<p data-clock>진행 중</p>';}}; },
    rpc() { if(++reads===1)return state;return new Promise(resolve=>{resolveState=resolve;}); }
  });
  t.after(()=>f.close());
  await until(()=>f.w.__clock,'initial clock');
  await f.wake(); await until(()=>resolveState,'slow read');
  await f.advance(4000);
  const before=f.w.__clock();
  resolveState({...state,revision:2,serverMs:state.serverMs-20000});
  await tick(); await tick();
  const after=f.w.__clock();
  assert.ok(after>=before,'server clock does not run backward');
  assert.ok(after-before<100,'a multi-second delayed packet cannot abruptly move the displayed clock');
});

test('twelve isolated pages share one actual SQL room through joins, outage, updates and host handoff', {timeout:60000}, async t => {
  const db = await fixture(), windows=[];
  t.after(async()=>{windows.forEach(f=>f.close());await db.close();});
  async function open(actor,url='/games/drinking/?mode=multi') {
    const f=await screen({actor,url,async rpc(name,args) {
      try{return {data:await db.publicRpc(actor,name,rpcArgs(name,args)),error:null};}
      catch(error){return {data:null,error:{message:error.message}};}
    }});
    windows.push(f); return f;
  }
  const host=await open(db.users[0],'/games/drinking/?mode=multi&view=create');
  await until(()=>!host.find('#entry').hidden,'host entry');
  const create=host.find('#create-form');
  create.elements.title.value='열두 명 연결 검사'; create.elements.capacity.value='12';create.elements.password.value='room-pass';
  host.submit('#create-form');host.submit('#create-form');
  await until(()=>!host.find('#lobby').hidden,'created room');
  const code=new URL(host.w.location.href).searchParams.get('room');
  assert.equal(host.calls.filter(c=>c.args.p_action==='create').length,1);
  const guests=await Promise.all(db.users.slice(1,12).map(user=>open(user,'/games/drinking/?room='+code)));
  await Promise.all(guests.map(async f=>{
    await until(()=>!f.find('#entry').hidden,'guest entry');
    f.find('#join-form').elements.password.value='room-pass';
    f.submit('#join-form');
    await until(()=>!f.find('#lobby').hidden,'guest joined');
  }));
  await Promise.all(windows.map(f=>f.wake()));
  await until(()=>windows.every(f=>f.find('#members').children.length===12),'every roster has twelve participants');
  const roster=host.find('#members').textContent;
  assert.equal(new Set([...host.find('#members').children].map(n=>n.textContent.replace(/ \([^)]*\)/g,''))).size,12);
  assert.match(roster,/참가자 12/);
  const recovering=guests[3];
  await recovering.online(false);const pausedCalls=recovering.calls.length;
  await recovering.advance(30000);assert.equal(recovering.calls.length,pausedCalls);
  host.click('[data-game="liar"]');
  await until(()=>/라이어/.test(host.find('#selected-game').textContent),'host selects a game');
  await Promise.all(windows.filter(f=>f!==recovering).map(f=>f.wake()));
  await recovering.online(true);
  await until(()=>windows.every(f=>/라이어/.test(f.find('#selected-game').textContent)),'online return catches the latest game');
  assert.equal(recovering.find('#members').children.length,12);
  assert.equal(recovering.navigations.length,0);
  host.click('#leave');
  await until(()=>host.calls.some(c=>c.args.p_action==='leave'&&c.settled),'host departure');
  await Promise.all(guests.map(f=>f.wake()));
  await until(()=>guests.every(f=>f.find('#members').children.length===11),'remaining clients retain room');
  const snapshots=await Promise.all(db.users.slice(1,12).map(actor=>db.publicRpc(actor,'drinking_room',['state',code,{}])));
  assert.ok(snapshots.every(s=>s.code===code&&s.players.length===11));
  assert.equal(snapshots.filter(s=>s.me===0).length,1,'exactly one remaining participant owns the room');
  assert.equal(new Set(snapshots.map(s=>s.revision)).size,1);
  assert.equal(new Set(snapshots.map(s=>s.players.join('|'))).size,1);
  assert.ok(windows.every(f=>f.errors.length===0));
  t.diagnostic(`12 independent DOM/session realms, real ${db.migrations.length}-migration PostgreSQL fixture, overlapping member requests; PGlite serializes its single connection, so this is not a production load benchmark.`);
});

test('one-device fingers uses topic menus and keeps an independent custom draft through a failed catalog load',async t=>{
  const bank=['목걸이 한 사람 접어','흰 티 입은 사람 접어','소개팅한 사람 접어','아침에 일찍 일어난 사람 접어'];
  let available=false;
  const ui=await screen({url:'/games/drinking/local/#fingers',
    prepare(w){w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){}});w.HTMLElement.prototype.scrollIntoView=()=>{};},
    rpc(name,args){
      if(name==='drinking_content'){
        assert.equal(args.p_options.round_mix,false);
        if(!available)throw Error('offline');
        return {banks:{fingers:bank}};
      }
      return {ok:true};
    }});t.after(()=>ui.close());
  ui.click('[data-action="start"]');
  await until(()=>ui.find('[data-finger-retry]')?.hidden===false,'retry list');
  ui.click('[data-finger-mode="write"]');
  const field=ui.find('[data-finger-panel="write"] textarea');
  field.value='   ';field.dispatchEvent(new ui.w.Event('input',{bubbles:true}));
  assert.equal(ui.find('#party-prompt [type="submit"]').disabled,true);
  field.value='오늘 산책한 사람 접어';field.dispatchEvent(new ui.w.Event('input',{bubbles:true}));
  ui.click('[data-finger-mode="list"]');available=true;ui.click('[data-finger-retry]');
  const topic=ui.find('[data-finger-topic]'),choice=ui.find('[data-finger-choice]');
  await until(()=>choice.options.length===bank.length,'all current instructions');
  topic.value='옷·액세서리';topic.dispatchEvent(new ui.w.Event('change'));
  assert.deepEqual([...choice.options].map(o=>o.value),bank.slice(0,2));
  ui.click('[data-finger-mode="write"]');assert.equal(field.value,'오늘 산책한 사람 접어');
  ui.submit('#party-prompt');assert.equal(ui.find('.play-body h2').textContent,field.value);
  ui.submit('#fold-form');await until(()=>ui.find('[data-finger-choice]')?.options.length===bank.length,'next turn');
  const next=ui.find('[data-finger-choice]');next.value=bank[2];next.dispatchEvent(new ui.w.Event('change'));
  ui.submit('#party-prompt');assert.equal(ui.find('.play-body h2').textContent,bank[2]);
});

test('sentence menus filter mild and spicy, alternate mixed recommendations and preserve the written question',async t=>{
  const items=['누가 산책을 좋아할까요?','친구와 캠핑을 간 사람은?','첫 키스의 기억은?','연인과 스킨십을 먼저 제안할 사람은?'];
  const ui=await screen({url:'/games/drinking/local/#imagevote',prepare(w){w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){}});w.HTMLElement.prototype.scrollIntoView=()=>{};},rpc(name){return name==='drinking_content'?{banks:{imagevote:items}}:{ok:true};}});t.after(()=>ui.close());
  ui.click('[data-action="start"]');
  const menu=()=>ui.find('.question-picker'),selector=menu().querySelector('[data-question]'),flavor=menu().querySelector('[data-prompt-flavor]');
  const change=el=>el.dispatchEvent(new ui.w.Event('change',{bubbles:true}));
  await until(()=>selector.options.length===4);
  const level=()=>ui.w.PartyPromptFlavors.level('imagevote',menu().querySelector('[data-selected]').textContent);
  const before=level();menu().querySelector('[data-another]').click();
  assert.notEqual(level(),before);
  flavor.value='mild';change(flavor);await until(()=>selector.options.length===2);assert.deepEqual([...selector.options].map(o=>o.text),items.slice(0,2));
  flavor.value='spicy';change(flavor);await until(()=>selector.options.length===2);assert.deepEqual([...selector.options].map(o=>o.text),items.slice(2));
  menu().querySelector('[data-mode="write"]').click();const field=menu().querySelector('textarea');field.value='선물로 받고 싶은 것은?';field.dispatchEvent(new ui.w.Event('input'));
  menu().querySelector('[data-mode="list"]').click();menu().querySelector('[data-mode="write"]').click();assert.equal(field.value,'선물로 받고 싶은 것은?');
  ui.submit('#party-prompt');ui.click('[data-action="open-vote"]');
  assert.ok(ui.find('.play-body').textContent.includes(field.value));
});

test('king pair orders follow both selected card numbers in local and multiplayer games',async t=>{
  const solo='손을 들기.';
  const template='둘이 먼저 뽑힌 사람이 나중에 뽑힌 사람 손바닥에 숫자를 쓰면 나중에 뽑힌 사람이 맞히기.';
  const bank={banks:{king:[solo,template]},flavors:{king:[null,'spicy']}};
  const expected=(a,b)=>a+'번이 '+b+'번 손바닥에 숫자를 쓰면 '+b+'번이 맞히기.';
  for(const local of [true,false])await t.test(local?'one phone':'separate phones',async st=>{
    let room={code:'KING01',title:'왕게임',capacity:4,players:['가','나','다','라'],me:0,king:0,card:0,round:1,revision:1,phase:'order'};
    const ui=await screen({url:local?'/games/drinking/local/#king':'/games/king/?room=KING01',
      ...(local?{prepare(w){w.scrollTo=()=>{};}}:{scripts:['/games/drinking/prompt-submissions.js','/games/king/room.js']}),
      rpc(name,args){
        if(name==='drinking_content')return bank;
        if(name==='king_multiplayer'){
          if(args.p_action==='order'){
            const {number,second,mission}=args.p_options;
            room={...room,phase:'response',revision:2,number,second,mission,recipient:number,secondRecipient:second,accepted:[]};
          }
          return room;
        }
        return {ok:true};
      }});
    st.after(()=>ui.close());
    const form=local?'#king-order-form':'#order';
    function deal(){
      ui.click('[data-action="start"]');
      for(let i=0;i<4;i++){ui.click('[data-action="reveal"]');ui.click('[data-action="hide"]');}
    }
    if(local)deal();
    const select=(selector,value)=>{
      const el=ui.find(selector);
      el.value=String(value);el.dispatchEvent(new ui.w.Event('change',{bubbles:true}));
    };
    const first=local?'#king-number':'#order [name="number"]',second=local?'#king-second':'#order [name="second"]';
    const chosen=()=>ui.find('[data-selected]')?.textContent;
    await until(()=>chosen()===solo,'solo catalog');
    select(second,2);
    await until(()=>chosen()===expected(1,2),'pair loaded');
    const catalogReads=()=>ui.calls.filter(c=>c.name==='drinking_content').length;
    const reads=catalogReads();
    select(first,3);select(second,1);
    assert.equal(chosen(),expected(3,1));
    assert.deepEqual([...ui.find('[data-question]').options].map(option=>option.text),[expected(3,1)]);
    assert.equal(catalogReads(),reads,'changing numbers within a pair only changes display labels');
    assert.deepEqual([...ui.w.DrinkingPrompts.list('king')],[solo,template]);
    select(first,1);
    await until(()=>chosen()===solo,'a repeated number restores the solo catalog');
    assert.equal(ui.find(second).value,'');
    select(first,3);select(second,1);
    await until(()=>chosen()===expected(3,1),'second pair');
    ui.submit(form);
    const heading=local?'.king-order h2':'.king-order h1';
    await until(()=>ui.find(heading)?.textContent===expected(3,1),'revealed numbered order');
    if(!local){
      assert.equal(room.mission,expected(3,1),'all room clients receive the same resolved round snapshot');
    }else{
      ui.click('[data-action="king-no"]');
      deal();select(second,2);
      ui.click('[data-mode="write"]');
      const field=ui.find('#prompt-text-0');
      field.value='먼저 뽑힌 사람이 <b>나중에 뽑힌 사람</b>을 부르기.';
      field.dispatchEvent(new ui.w.Event('input'));ui.submit(form);
      assert.equal(ui.find(heading).textContent,field.value,'manual missions remain literal');
      assert.equal(ui.find(heading+' b'),null);
    }
    assert.deepEqual(ui.errors,[]);
  });
});

test('the lobby invites an eligible friend and accepting the notification joins that exact room',async t=>{
  const fs=require('node:fs'), path=require('node:path');
  const migration=name=>fs.readFileSync(path.join(__dirname,'../supabase/migrations',name),'utf8');
  const db=await fixture();
  t.after(()=>db.close());
  const [host,friend,other]=db.users;
  await db.db.exec(`
    create schema ojjuda_matgo_internal;
    create table ojjuda_matgo_internal.rooms(host_id uuid, code text, status text);
    create table public.friendships(requester uuid,addressee uuid,status text);
    create function public.is_friend(uuid,uuid) returns boolean language sql stable as $$
      select exists(select 1 from public.friendships where status='accepted'
        and (requester=$1 and addressee=$2 or requester=$2 and addressee=$1)) $$;
    create function ojjuda_roulette_internal.arcade_eligible(uuid) returns boolean language sql as $$ select true $$;
  `);
  await db.db.query("insert into public.friendships values ($1,$2,'accepted')",[host,friend]);
  await db.db.exec(migration('20261009062933_arcade_friend_invites.sql'));
  await db.db.exec(migration('20261010134600_arcade_invite_popup.sql'));
  const roulette=migration('20261031123640_roulette_arcade_integration.sql');
  const service=roulette.match(/create or replace function ojjuda_arcade_internal\.friend_invite_service\([\s\S]*?end;\$\$;/i);
  await db.db.exec(service[0]);
  await db.db.exec(migration('20261115013320_drinking_room_directory.sql'));
  await db.db.exec(migration('20261115013328_drinking_friend_invitations.sql'));
  const room=await db.publicRpc(host,'drinking_room',['create','',{title:'친구들 테이블',capacity:4,password:'private-pass',request_id:crypto.randomUUID()}]);
  const invite=(actor,action,id=null)=>db.publicRpc(actor,'arcade_friend_invite',[action,null,null,null,id]);
  const f=await screen({actor:host,rpc:async(name,args)=>{
    const values=name==='arcade_friend_invite'?[args.p_action,args.p_to,args.p_kind,args.p_code,null]:rpcArgs(name,args);
    return db.publicRpc(host,name,values);
  }});
  t.after(()=>f.close());
  await until(()=>!f.find('#lobby').hidden,'lobby');
  f.click('#invite');
  await until(()=>f.find('#invite-list button'),'friend options');
  assert.equal(f.find('#invite-list').children.length,1);
  f.click('#invite-list button');
  await until(()=>f.find('#invite-status').textContent.includes('보냈어요'),'notification sent');
  assert.equal((await invite(other,'list')).invites.length,0);
  const [pending]=(await invite(friend,'list')).invites;
  assert.equal(pending.room_title,room.title);
  await assert.rejects(invite(other,'accept',pending.id),/invite_unavailable/);
  const joined=await invite(friend,'accept',pending.id);
  assert.equal(joined.code,room.code);
  assert.equal((await db.publicRpc(friend,'drinking_room',['state',room.code,{}])).me,1);
  assert.equal((await invite(friend,'list')).invites.length,0);
});

test('5,000 new cards reach the game selectors with their reviewed flavors',async t=>{
  const fs=require('node:fs'),path=require('node:path');
  const root=path.join(__dirname,'..');
  const dir=path.join(root,'supabase/migrations');
  const games=['king','truth','minority','imagevote','fingers'];
  const f=await fixture();t.after(()=>f.close());
  const pool=options=>f.publicRpc(f.users[0],'drinking_content',['pool',options]);
  const before=(await pool({kinds:games})).banks;
  const files=fs.readdirSync(dir);
  const {reviewedFlavorCatalog}=await import('../scripts/build-drinking-flavor500-reread.mjs');
  const {reviewedKingPairPlan}=await import('../scripts/build-drinking-king-pair-wording.mjs');
  const kingPlan=reviewedKingPairPlan();
  for(const name of ['drinking_prompt_flavors',...games.map(k=>'drinking_flavor500_'+k),'drinking_flavor500_reread','drinking_king_pair_moves','drinking_king_pair_wording']){
    const match=files.filter(file=>file.endsWith('_'+name+'.sql'));
    assert.equal(match.length,1,name);
    await f.db.exec(fs.readFileSync(path.join(dir,match[0]),'utf8'));
  }
  const ui=await screen({actor:f.users[0],url:'/games/drinking/local/',
    scripts:['/games/drinking/community-prompts.js','/games/drinking/prompt-flavors.js','/games/drinking/prompt-submissions.js','/games/party-live/truth.js'],
    rpc:(name,args)=>f.publicRpc(f.users[0],name,rpcArgs(name,args))});
  t.after(()=>ui.close());
  const {DrinkingPrompts:prompts,PartyPromptFlavors:tastes}=ui.w;
  for(const kind of games){
    const data=kind==='king'?kingPlan.catalog:reviewedFlavorCatalog(kind);
    assert.equal(await prompts.refresh(kind),true);
    if(kind==='truth'){
      const changes=JSON.parse(fs.readFileSync(path.join(root,'games/drinking/content/corrections/flavor500-reread.json'),'utf8')).truth;
      for(const edit of changes)ui.w.localStorage.setItem('oj.party.'+f.users[0]+'.truth.v2.card.'+edit.flavor+'.'+edit.from,'1');
      const deck=ui.w.PartyTruthCards.deck();
      for(const flavor of ['mild','spicy']){
        assert.deepEqual(Array.from(deck[flavor]),Array.from(prompts.truth()[flavor]),'superseded official questions stay out of personal decks');
        assert.equal(data[flavor].length,500);
        assert.deepEqual(Array.from(prompts.truth()[flavor]),[...before.truth[flavor],...data[flavor]]);
      }
      continue;
    }
    const previous=before[kind].length,items=prompts.list(kind);
    const expectedLegacy=kind==='king'?kingPlan.legacy:before[kind];
    assert.deepEqual(JSON.parse(JSON.stringify(items.slice(0,previous))),expectedLegacy);
    if(kind==='king'){
      for(const edit of kingPlan.legacyEdits)assert.equal(tastes.level(kind,edit.to),edit.flavor);
      assert.equal(prompts.kingChoices(items,true).length,682);
    }
    assert.equal(items.length,previous+1000);
    for(const flavor of ['mild','spicy']){
      const filtered=tastes.filter(kind,items.slice(previous),flavor);
      assert.equal(filtered.length,500);
      assert.deepEqual(JSON.parse(JSON.stringify(filtered)),data[flavor]);
      if(kind==='king'){
        assert.equal(prompts.kingChoices(filtered,false).length,250);
        assert.equal(prompts.kingChoices(filtered,true).length,250);
      }
      assert.ok(filtered.includes(tastes.recommend(kind,items.slice(previous),undefined,flavor)));
    }
  }
  assert.equal((await pool({kinds:games})).flavors,undefined,'older clients retain the original shape');
  await assert.rejects(f.publicRpc(f.users[14],'drinking_content',['pool',{kinds:games,include_flavors:true}]));
  assert.deepEqual(ui.errors,[]);
});

test('one-device names can be saved, reopened and reset without clearing another member',async t=>{
  const key='oj.party.member-a.players', other='oj.party.member-b.players';
  const open=async values=>{
    const f=await screen({url:'/games/drinking/local/#menu',prepare(w){
      w.scrollTo=()=>{};
      for(const [k,v] of Object.entries(values))w.localStorage.setItem(k,v);
    }});
    t.after(()=>f.close());
    f.click('[data-action="people"]');
    return f;
  };
  const names=f=>[...f.find('#name-fields').querySelectorAll('input')].map(input=>input.value);
  const edit=(f,index,value)=>{
    const field=f.find('#name-fields').querySelectorAll('input')[index];
    field.value=value;field.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  };
  const first=await open({[key]:JSON.stringify(['하나','두리']),[other]:'["파랑","노랑"]'});
  assert.deepEqual(names(first),['하나','두리']);
  first.click('#more');
  edit(first,0,' 세나 ');edit(first,2,'두리');
  first.submit('#player-form');
  assert.ok(first.find('#settings').open);
  assert.equal(first.find('#name-fields [data-index="2"]').validity.customError,true);
  edit(first,2,'다온');
  first.click('#player-form [type=submit]');
  assert.equal(first.find('#settings').open,false);
  assert.deepEqual(JSON.parse(first.w.localStorage.getItem(key)),['세나','두리','다온']);
  assert.match(first.find('#roster-feedback').textContent,/3명을 저장/);

  const again=await open({...first.w.localStorage});
  assert.deepEqual(names(again),['세나','두리','다온']);
  edit(again,0,'보류');again.click('#dismiss');again.click('[data-action="people"]');
  assert.equal(names(again)[0],'세나');
  again.click('#reset-players');
  const defaults=['참가자 1','참가자 2','참가자 3','참가자 4'];
  assert.deepEqual(names(again),defaults);
  assert.equal(again.w.localStorage.getItem(key),null);
  assert.deepEqual(JSON.parse(again.w.localStorage.getItem(other)),['파랑','노랑']);
  again.click('#dismiss');
  assert.match(again.find('.main-roster h2').textContent,/4명/);
  assert.deepEqual(names(await open({...again.w.localStorage})),defaults);
});

test('participant storage errors are visible and edits remain usable',async t=>{
  const key='oj.party.member-a.players';
  const f=await screen({url:'/games/drinking/local/#menu',prepare(w){
    w.scrollTo=()=>{};
    w.localStorage.setItem(key,'["노을","구름"]');
    w.Storage.prototype.setItem=w.Storage.prototype.removeItem=()=>{throw Error('storage unavailable');};
  }});
  t.after(()=>f.close());
  f.click('[data-action="people"]');f.click('#reset-players');
  assert.match(f.find('#player-status').textContent,/지우지 못했어요/);
  f.click('#more');f.click('#player-form [type=submit]');
  assert.match(f.find('#roster-feedback').textContent,/저장하지 못했어요/);
  assert.match(f.find('.main-roster h2').textContent,/3명/);
  assert.equal(f.w.localStorage.getItem(key),'["노을","구름"]');
});

test('local roulette opens from its link without a target picker and keeps saved participants',async t=>{
  const key='oj.party.member-a.players',saved='["하나","둘","셋"]';
  const f=await screen({url:'/games/drinking/local/#partyroulette',prepare(w){
    w.scrollTo=()=>{};w.localStorage.setItem(key,saved);w.Math.random=()=>.9999;
  }});
  t.after(()=>f.close());
  assert.equal(f.w.location.hash,'#partyroulette');
  f.click('[data-action="start"]');
  assert.equal(f.find('.roulette-table').dataset.step,'load');
  assert.equal(f.find('.pr-target'),null);
  assert.equal(f.find('.pr-wheel').children.length,4);
  assert.equal(f.find('.pr-wheel').querySelectorAll('.loaded').length,1);
  assert.equal(f.find('.pr-status').textContent,'4칸 중 한 칸에 한 발이 들어가요.');
  f.click('.pr-next');
  assert.equal(f.find('.roulette-table').dataset.step,'spin');
  f.click('.pr-next');
  assert.equal(f.find('.roulette-table').dataset.step,'play');
  assert.ok(!f.find('.pr-trigger').hidden);
  const shots=[];f.w.PartyFX.play=cue=>shots.push(cue);
  for(let i=0;i<3;i++){
    f.click('.pr-trigger');
    assert.match(f.find('.pr-status').textContent,/불발/);
    await f.advance(650);
  }
  f.click('.pr-trigger');
  assert.equal(f.find('.pr-status').textContent,'팡!');
  assert.deepEqual(shots,['dry','dry','dry','shot'],'the extra fourth chamber can contain the shot');
  assert.equal(f.w.localStorage.getItem(key),saved);
  assert.deepEqual(f.errors,[]);
});

test('online roulette preserves legacy chambers and uses the server count for new rounds',async t=>{
  for(const chambers of [undefined,3,4]){
    const state={code:'ROUL01',title:'친구들 방',players:['1번','2번','3번'],me:0,capacity:3,
      phase:'prepare',revision:1,round:1,game:{phase:'prepare',count:0,mine:false,...(chambers===undefined?{}:{chambers})}};
    const f=await screen({url:'/games/partyroulette/?room=ROUL01',rpc:()=>state});
    t.after(()=>f.close());
    await until(()=>!!f.find('.pr-wheel'),'roulette loading screen');
    assert.equal(f.find('.pr-wheel').children.length,chambers??3);
    assert.equal(f.find('.pr-wheel').querySelectorAll('.loaded').length,1);
    assert.deepEqual(f.errors,[]);
  }
});

test('previous roulette selection can be replaced in an existing lobby',async t=>{
  let current=hub({kind:'partyroulette'});
  const f=await screen({rpc:(_name,args)=>{
    if(args.p_action==='select')current=hub({kind:args.p_options.kind,revision:2});
    return args.p_action==='mine'?{room:current}:current;
  }});
  t.after(()=>f.close());
  await until(()=>!f.find('#lobby').hidden);
  assert.ok(!f.find('#start').disabled);
  assert.ok(f.find('[data-game="partyroulette"]'));
  f.click('[data-game="bottle"]');
  await until(()=>!f.find('#start').disabled);
  assert.match(f.find('#selected-game').textContent,/술병/);
});


// Run each native footer through its real renderer. A changed round host must
// retain replay authority while both host and guests see exit first.
test('native drinking result footers keep exit before replay and preserve host authority', async t => {
  for(const kind of ['croc','liar','king','minority','bomb'])for(const me of [0,1]){
    const state={code:'NATIVE',title:'같이 한 판',players:['친구','이번 방장','참가자'],me,hostSeat:1,capacity:3,
      phase:'done',revision:2,round:1,turn:0,hints:[],totals:[0,3,0],liar:0,word:'사과',
      pressed:[2],trap:2,loser:0,king:1,number:1,recipient:0,mission:'손뼉 치기',accepted:[],
      choices:['아침','저녁'],votes:[0,1,1],game:{}};
    const scripts=kind==='bomb'?['/games/party-live/room.js']:
      kind==='minority'?['/games/party-vote/room.js']:[`/games/${kind}/room.js`];
    const f=await screen({url:`/games/${kind}/?room=NATIVE`,scripts,
      prepare(w){w.PartyFX={quiet(){},play(){},startBite(){}};w.PartyLiveGame={view:()=>'<h1>라운드 결과</h1>'};},
      rpc(){return state;}});
    try{
      await until(()=>f.find('.drinking-round-actions'),'result footer');
      const buttons=[...f.find('.drinking-round-actions').querySelectorAll('button')];
      assert.deepEqual(buttons.map(button=>button.dataset.do),me===1?['leave','again']:['leave'],`${kind} member ${me}`);
      if(me===1){buttons.at(-1).click();await until(()=>f.calls.some(call=>call.args.p_action==='again'&&call.settled),'existing replay request');}
      assert.deepEqual(f.errors,[]);
    }finally{f.close();}
  }
});
