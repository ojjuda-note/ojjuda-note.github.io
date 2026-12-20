const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');

const root = path.join(__dirname,'..');
const read = file=>fs.readFileSync(path.join(root,file),'utf8');
const page = read('features/arcade/monthly-ranking.html');
const viewer = read('features/arcade/monthly-ranking.js');
const results = read('shared/games/game-results.js');
const memberAuth = {onAuthStateChange(){},async getSession(){return {data:{session:{user:{id:'member'}}}};}};

test('the month selector changes at Korea 01:00 and keeps midnight in the previous month',async t=>{
 for(const [now,month] of [['2026-11-30T23:59:59.999+09:00','2026-11'],['2026-12-01T00:00:00.000+09:00','2026-11'],['2026-12-01T00:59:59.999+09:00','2026-11'],['2026-12-01T01:00:00.000+09:00','2026-12']]){
  const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window;w.Date.now=()=>Date.parse(now);
  w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
  w.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session:null}})},rpc(){assert.fail('guests do not request rankings');}})};
  w.eval(viewer);await new Promise(resolve=>setImmediate(resolve));
  const pick=w.document.querySelector('#ranking-month');
  assert.equal(pick.value,month);
  assert.equal(pick.options.length,1);
  assert.equal(pick.options[0].textContent,'2026년 '+Number(month.slice(5))+'월 · 이번 달');
 }
});

test('rank viewer paints only top ten, highlights me and separates a personal 12th place',async t=>{
 const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html?game=runner',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const {window}=dom;
 window.AbortSignal=AbortSignal;
 window.OJJUDA_CONFIG={supabaseUrl:'https://example.supabase.co',supabaseKey:'public-key'};
 const queries=[];
 window.supabase={createClient:()=>({auth:memberAuth,rpc:(name,args)=>{
  if(name==='community_game_monthly_history')return {abortSignal:async()=>({error:{message:'history unavailable'}})};
  queries.push([name,args]);
  const topScore={matgo:999}[args.p_game]??57680;
  const response={month:'2026-11',startsAt:'2026-10-31T16:00:00Z',endsAt:'2026-11-30T16:00:00Z',
   leaders:Array.from({length:10},(_,i)=>({nick:'선수'+(i+1),score:i===0?topScore:100-i*5,me:args.p_game==='mines'&&i===2})),
   mine:args.p_game==='mines'?null:{rank:12,nick:'나',score:20,me:true}};
  return {abortSignal:async()=>({data:response,error:null})};
 }})};
 window.eval(read('shared/games/score-format.js'));
 window.eval(viewer);
 await new Promise(resolve=>setTimeout(resolve,15));
 const document=window.document;
 assert.equal(queries.length,1,'one RPC supplies all ten rows and the personal position');
 assert.equal(queries[0][0],'community_game_monthly_personal');
 assert.equal(queries[0][1].p_game,'runner');
 assert.equal(document.querySelectorAll('#ranking-leaders .rank-row').length,10);
 assert.equal(document.querySelectorAll('#ranking-leaders .rank-row.is-me').length,0);
 assert.equal(document.querySelector('#ranking-mine .rank-place').textContent,'12위');
 assert.equal(document.querySelector('#ranking-mine .rank-points').textContent,'20점');
 assert.equal(document.querySelector('#ranking-leaders .rank-points').textContent,'57,680점');
 assert.equal(document.querySelector('#ranking-leaders .rank-points').title,'57,680점');
 for(const [score,label] of [[999,'999'],[1000,'1.0K'],[999950,'1.0M'],[1000000,'1.0M'],[1250000,'1.3M']]){
  assert.equal(window.OjjudaScoreFormat(score),label);
 }
 assert.equal(document.querySelector('#ranking-period').textContent,'2026년 11월 · 11월 1일 1시부터 12월 1일 1시까지 (한국 시간)');
 assert.equal(document.querySelector('#ranking-mine').hidden,false);

 document.querySelector('#ranking-game').value='mines';
 document.querySelector('#ranking-game').dispatchEvent(new window.Event('change'));
 await new Promise(resolve=>setTimeout(resolve,15));
 assert.equal(queries.length,2);
 assert.equal(queries[1][1].p_game,'mines');
 assert.equal(document.querySelectorAll('#ranking-leaders .rank-row.is-me').length,1,'top-ten member is highlighted');
 assert.equal(document.querySelector('#ranking-mine').hidden,true,'top-ten members have no duplicate record below');
 assert.equal(new URL(window.location.href).searchParams.get('game'),'mines');

 for(const [id,label,full] of [['matgo','999G','999G']]){
  const select=document.querySelector('#ranking-game');
  select.value=id;select.dispatchEvent(new window.Event('change'));
  await new Promise(resolve=>setTimeout(resolve,15));
  const top=document.querySelector('#ranking-leaders .rank-points');
  assert.equal(top.textContent,label);assert.equal(top.title,full);
  assert.equal(document.querySelector('#ranking-mine .rank-points').textContent,'20G');
 }
});

test('monthly shortcut follows the selection and respects archived games and Play store mode', t=>{
 for(const mode of ['web','play-query','play-session']){
  const url='https://ojjuda.kr/features/arcade/monthly-ranking.html?game=pool8'+(mode==='play-query'?'&play_store=1':'');
  const dom=new JSDOM(page,{url,runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window;
  if(mode==='play-session')w.sessionStorage.setItem('ojjuda:play-store:agit:v1','1');
  w.eval(viewer);
  const link=w.document.querySelector('#ranking-play'),select=w.document.querySelector('#ranking-game');
  const suffix=mode==='web'?'':'&play_store=1';
  if(suffix) assert.equal(select.querySelector('[value=matgo],[value=photo_ttang]'),null);
  assert.equal(link.getAttribute('href'),'/world.html?game=pool8'+suffix);
  for(const choice of select.options){
   select.value=choice.value;
   select.dispatchEvent(new w.Event('change'));
   const playable=choice.value!=='all';
   assert.equal(link.hidden,!playable);
   assert.equal(link.getAttribute('href'),playable?'/world.html?game='+choice.value+suffix:null);
   if(playable)assert.equal(link.getAttribute('aria-label'),choice.textContent+' 게임 바로가기');
  }
 }
});

test('old casino ranking links open the overview and retain the selected month', t=>{
 for(const id of ['poker','roulette']){
  const dom=new JSDOM(page,{url:'https://fixture.test/ranking?game='+id+'&month=2026-11',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window;w.eval(viewer);
  assert.equal(w.document.querySelector('#ranking-game').value,'all');
  assert.equal(w.document.querySelector('#ranking-play').hidden,true);
  assert.equal(w.location.search,'?month=2026-11');
 }
});

test('an unknown game opens the default ranking',async t=>{
 const dom=new JSDOM(page,{url:'https://fixture.test/ranking?game=constructor',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const {window}=dom,requested=[];
 window.AbortSignal=AbortSignal;
 window.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'synthetic'};
 window.supabase={createClient:()=>({auth:memberAuth,rpc(_name,args){
  if(_name==='community_game_monthly_history')return {abortSignal:async()=>({error:{message:'history unavailable'}})};
  requested.push(args.p_game);
  return {abortSignal:async()=>({data:null,error:{message:'fixture'}})};
 }})};
 window.eval(read('shared/games/score-format.js'));
 window.eval(viewer);
 await new Promise(setImmediate);
 assert.deepEqual(requested,['sacheonseong']);
 assert.equal(window.document.querySelector('#ranking-game').value,'sacheonseong');
});

test('One Card opens its monthly personal board with one game option and winning-streak units',async t=>{
 const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html?game=onecard',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,requests=[];
 w.AbortSignal=AbortSignal;
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'public'};
 w.supabase={createClient:()=>({auth:{onAuthStateChange(){},async getSession(){return {data:{session:{user:{id:'member-a'}}}};}},rpc(name,args){
  if(name==='community_game_monthly_history')return {abortSignal:async()=>({error:{message:'history unavailable'}})};
  requests.push({name,args});return {abortSignal:async()=>({data:{month:'2026-11',startsAt:'2026-10-31T16:00:00Z',endsAt:'2026-11-30T16:00:00Z',
   leaders:[{nick:'원카드친구',score:7,source:'best_streak'}],mine:{rank:12,nick:'나',score:3,me:true,source:'best_streak'}}})};
 }})};
 w.eval(read('shared/games/score-format.js'));w.eval(viewer);
 await new Promise(resolve=>setTimeout(resolve,15));
 assert.equal(requests.length,1);assert.equal(requests[0].name,'community_game_monthly_personal');
 assert.equal(requests[0].args.p_game,'onecard');assert.equal(requests[0].args.p_guest_token,null);
 const doc=w.document;
 assert.equal(doc.querySelectorAll('#ranking-game option[value="onecard"]').length,1);
 assert.equal(doc.querySelector('#ranking-game').value,'onecard');
 assert.equal(doc.querySelector('#ranking-leaders .rank-points').textContent,'7연승');
 assert.equal(doc.querySelector('#ranking-mine .rank-points').textContent,'3연승');
 assert.equal(doc.querySelector('#ranking-mine .rank-place').textContent,'12위');
 assert.equal(new URL(w.location.href).searchParams.get('game'),'onecard');
});

test('an account switch replaces the guest highlight and ignores stale replies',async t=>{
 const dom=new JSDOM(page,{url:'https://example.test/ranking?game=runner',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,doc=w.document,token='a'.repeat(64),requests=[];
 let session=null,authChanged;
 const wait=()=>new Promise(resolve=>setTimeout(resolve,10));
 const change=(event,user)=>{session=user?{user}:null;authChanged(event,session);};
 const guest={nick:'손님',score:100},member={rank:12,nick:'회원',score:25,me:true};
 w.AbortSignal=AbortSignal;w.localStorage.setItem('ojjuda.guest-ranking.v1',token);
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'test'};
 w.supabase={createClient:()=>({
  auth:{onAuthStateChange(fn){authChanged=fn;},async getSession(){return {data:{session}};}},
  rpc(_name,args){if(_name==='community_game_monthly_history')return {abortSignal:async()=>({error:{message:'history unavailable'}})};return {abortSignal:()=>new Promise(resolve=>{
   requests.push({args,reply:(leaders,mine=null)=>resolve({data:{
    month:'2026-11',startsAt:'2026-10-31T16:00:00Z',endsAt:'2026-11-30T16:00:00Z',leaders,mine
   }})});
  })};}
 })};
 w.eval(viewer);await wait();
 assert.equal(requests.length,0);
 change('SIGNED_IN',{id:'member-1'});await wait();
 assert.equal(requests[0].args.p_guest_token,null);
 requests[0].reply([guest],member);await wait();
 assert.equal(doc.querySelector('#ranking-mine .rank-place').textContent,'12위');
 doc.querySelector('#ranking-refresh').click();await wait();
 change('SIGNED_IN',{id:'member-2'});await wait();
 requests[2].reply([guest]);requests[1].reply([guest],member);await wait();
 assert.equal(doc.querySelector('#ranking-mine').hidden,true);
 change('SIGNED_OUT',null);await wait();
 assert.equal(requests.length,3);
 assert.equal(doc.querySelector('#ranking-leaders').children.length,0);
 assert.match(doc.querySelector('#ranking-status').textContent,/로그인/);
});

test('shared entry/result links remain while extra ranking tiles stay out of the arcade grid',async t=>{
 const dom=new JSDOM('<!doctype html><html><body><section class="game-entry" data-entry-key="screw"></section><a data-v="chacha_rush" href="https://external.example">차차 러시</a></body></html>',
  {url:'https://ojjuda.kr/world.html',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const {window}=dom;
 window.matchMedia=()=>({matches:true,addEventListener:()=>{}});
 window.eval(results);
 const document=window.document;
 assert.deepEqual([...document.querySelectorAll('.game-entry-monthly-link')].map(a=>new URL(a.href).searchParams.get('game')),
  ['screw_box','screw_flat']);
 assert.equal(document.querySelectorAll('.chacha-monthly-rank-link').length,0,'Chacha Rush must not create a standalone grid tile');
 const another=document.createElement('a');another.dataset.v='chacha_rush';another.textContent='차차 러시';document.body.append(another);
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(document.querySelectorAll('.chacha-monthly-rank-link').length,0,'rerendering the arcade must not create duplicate ranking tiles');
 const rendered=window.OjjudaGameResults.markup({game:'sacheonseong',outcome:'success'});
 assert.match(rendered,/monthly-ranking\.html\?game=sacheonseong/);
 assert.match(rendered,/game-result-social/);
 assert.match(rendered,/noopener noreferrer/);
 for(const game of ['onecard','sacheonseong','tank','saetbyeol','solitaire','mines','tour','billiards',
  'janggi','chess','screw_box','screw_flat','spot','ttang','mole','runner','stacker',
  'breakout','matgo','photo_ttang','archery','chacha_rush']) {
  assert.match(window.OjjudaGameResults.markup({game,outcome:'success'}),
   new RegExp('monthly-ranking\\.html\\?game='+game),`missing result link: ${game}`);
 }
 const card=document.createElement('section');card.className='game-entry';card.dataset.entryKey='billiards';document.body.append(card);
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(card.querySelectorAll('.game-entry-monthly-link').length,1);
 assert.equal(new URL(card.querySelector('a').href).searchParams.get('game'),'billiards');
 const old=card.querySelector('.game-entry-monthly-links');old.remove();
 card.append(document.createElement('span'));
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(card.querySelectorAll('.game-entry-monthly-links').length,1,'rerendered entry receives a replacement link');
});

test('Chacha Rush keeps the game-first popup and closes like other arcade games',t=>{
 const dom=new JSDOM('<!doctype html><html><body><button id="origin">오락실</button></body></html>',
  {url:'https://ojjuda.kr/world.html',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const {window}=dom;
 Object.defineProperty(window.crypto,'randomUUID',{value:()=> 'test-nonce'});
 window.eval(read('shared/games/chacha-rush-portal.js').replace('export function installChachaRushPortal','function installChachaRushPortal'));
 const portal=window.installChachaRushPortal({currentOwner:()=>null,submitScore:async()=>null});
 window.document.getElementById('origin').focus();
 assert.equal(portal.open(),true);
 const overlay=window.document.querySelector('section[role="dialog"]');
 assert.ok(overlay.querySelector('iframe[sandbox]'),'the external game remains sandboxed');
 assert.equal(overlay.querySelectorAll('a').length,0,'the game popup does not add distracting ranking tiles');
 assert.equal(window.document.querySelectorAll('.chacha-monthly-rank-link').length,0);
 assert.equal(window.document.activeElement?.textContent,'← 오쭈다 오락실');
 window.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',cancelable:true,bubbles:true}));
 assert.equal(window.document.querySelector('section[role="dialog"]'),null,'Escape closes the game');
 assert.equal(window.document.activeElement?.id,'origin','focus returns to the arcade card');
 assert.equal(window.document.body.style.overflow,'','page scrolling is restored');
 assert.equal(portal.open(),true);
 window.document.querySelector('section[role="dialog"] button').click();
 assert.equal(window.document.querySelector('section[role="dialog"]'),null,'close button uses the same lifecycle');
 assert.match(read('shared/games/chacha-rush-portal.js'),/location\.replace\('\/features\/arcade\/monthly-ranking\.html\?game=chacha_rush'\)/,'ranking stays available through the authenticated game bridge');
});

test('standalone games and shared scripts point to the shipped monthly viewer',()=>{
 const html=['world.html','games/solitaire/index.html','games/sacheonseong/index.html',
  'games/forest-archer/index.html','games/bulssi/index.html'];
 for(const file of html)assert.match(read(file),/monthly-ranking\.html\?game=|game-results\.js\?v=\d{8}-[\w-]+/,file);
 const revision=JSON.parse(read('game-release.json')).revision;
 assert.ok(/^\d{8}-[\w-]+$/.test(revision));
 assert.ok(read('shared/games/world-game-assets.js').includes("const revision='"+revision+"'"));
 assert.ok(read('world.html').includes('world-game-assets.js?v='+revision));
 const sharedUiRevision=(read('world.html').match(/\/shared\/games\/game-results\.css\?v=([\w-]+)/)||[])[1];
 assert.ok(sharedUiRevision,'shared results cache revision exists');
 assert.ok(read('world.html').includes('game-results.js?v='+sharedUiRevision));
});

test('arcade uses one compact ranking link instead of the embedded carousel',()=>{
 const world=read('world.html');
 assert.ok(/<a class="arcade-ranking-entry" href="\/features\/arcade\/monthly-ranking\.html(?:\?v=[\w-]+)?"/.test(world));
 assert.doesNotMatch(world,/<section data-arcade-rank-root /);
});

test('full arcade ranking page lists every game including a recorded One Card win',async t=>{
 const markup=read('features/arcade/monthly-ranking.html'),script=read('features/arcade/monthly-ranking.js');
 const dom=new JSDOM(markup,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,calls=[];
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 w.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session:{user:{id:'member-a',is_anonymous:false}}}}),
   onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
  rpc(name,args){
   if(name==='community_game_monthly_history')return Promise.resolve({error:{message:'history unavailable'}});
   calls.push({name,args});
   if(name==='community_game_monthly_personal')return Promise.resolve({data:{leaders:[{nick:'원카드회원',score:1}]},error:null});
   return Promise.resolve({data:Object.fromEntries(args.p_games.map(id=>[id,id==='onecard'?{nick:'원카드회원',score:1}:null])),error:null});
  }
 })};
 w.eval(script);await new Promise(resolve=>setImmediate(resolve));
 const doc=w.document,entries=doc.querySelectorAll('.rank-entry'),one=doc.querySelector('[data-game="onecard"]');
 assert.equal(entries.length,24,'all 24 games are present without swiping or paging');
 assert.equal(doc.querySelectorAll('.rank-section').length,1,'one ranking list');
 assert.ok(one,'One Card cannot be hidden behind a carousel');
 assert.equal(one.querySelector('.first-name').textContent,'1위 · 원카드회원');
 assert.equal(one.querySelector('.first-score').textContent,'1연승');
 assert.match(one.href,/monthly-ranking\.html\?game=onecard$/);
 assert.equal(calls.length,2,'one batch request and an independent One Card recovery');
 const batch=calls.find(call=>call.name==='community_game_monthly_leaders');
 assert.equal(batch.args.p_games.length,24);assert.ok(!batch.args.p_games.includes('bang'));
 assert.deepEqual([...doc.querySelectorAll('.rank-entry[data-game=matgo],.rank-entry[data-game=photo_ttang]')].map(row=>row.dataset.game),['matgo','photo_ttang']);
 assert.ok(['poker','roulette'].every(id=>!batch.args.p_games.includes(id)&&!doc.querySelector('#ranking-game option[value='+id+']')));
});

test('guest arcade overview keeps one-card details member-only but shows all game choices',async t=>{
 const dom=new JSDOM(read('features/arcade/monthly-ranking.html'),{
  url:'https://ojjuda.kr/features/arcade/monthly-ranking.html',runScripts:'outside-only'
 });
 t.after(()=>dom.window.close());
 const w=dom.window,calls=[];
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 w.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
  rpc(name,args){
   calls.push({name,args});
   return Promise.resolve({data:{leaders:[{nick:'손님',score:13}]},error:null});
  }
 })};
 w.eval(read('features/arcade/monthly-ranking.js'));
 await new Promise(resolve=>setImmediate(resolve));
 const doc=w.document;
 assert.equal(doc.querySelectorAll('.rank-entry').length,24);
 assert.match(doc.querySelector('[data-game="onecard"] .first-name').textContent,/로그인/);
 assert.equal(doc.querySelector('[data-game="onecard"] .first-score').textContent,'—');
 assert.equal(doc.querySelector('[data-game="saetbyeol"] .first-score').textContent,'—');
 assert.equal(calls.length,0,'guests cannot read any leaderboards');
 assert.ok(calls.every(call=>call.name==='community_game_monthly_personal'&&call.args.p_game!=='onecard'));
});

test('full leaderboard recovers One Card when the shared monthly batch fails',async t=>{
 const dom=new JSDOM(read('features/arcade/monthly-ranking.html'),{
  url:'https://ojjuda.kr/features/arcade/monthly-ranking.html',runScripts:'outside-only'
 });
 t.after(()=>dom.window.close());
 const w=dom.window,calls=[];
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 w.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session:{user:{id:'member-b',is_anonymous:false}}}}),
   onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
  rpc(name,args){
   if(name==='community_game_monthly_history')return Promise.resolve({error:{message:'history unavailable'}});
   calls.push({name,args});
   if(name==='community_game_monthly_leaders')return Promise.resolve({error:{message:'batch unavailable'}});
   return Promise.resolve({data:{leaders:args.p_game==='onecard'?[{nick:'원카드복구',score:2}]:[]},error:null});
  }
 })};
 w.eval(read('features/arcade/monthly-ranking.js'));
 await new Promise(resolve=>setImmediate(resolve));
 const one= w.document.querySelector('[data-game="onecard"]');
 assert.equal(one.querySelector('.first-name').textContent,'1위 · 원카드복구');
 assert.equal(one.querySelector('.first-score').textContent,'2연승');
 assert.equal(calls.filter(call=>call.name==='community_game_monthly_personal').length,24);
});

test('the arcade leaderboard shares the existing automatic calendar themes and artwork',t=>{
 for(const base of ['monthly-ranking']){
  const html=read('features/arcade/'+base+'.html');
  const css=read('features/arcade/'+base+'.css');
  assert.match(html,/\/app\/world\/world-themes\.css\?v=20261119-auto-theme1/);
  assert.match(html,/\/app\/world\/world-themes\.js\?v=[\w-]+/);
  assert.match(css,/background-image:var\(--hero-art\)/,
   'the rank board uses the same seasonal or holiday artwork, not an unrelated illustration');
  assert.match(css,/var\(--season-accent/,
   'the rank board preserves the current calendar theme colors');
 }
 const dom=new JSDOM('<!doctype html><html><head><meta name="theme-color" content="#fff"></head><body></body></html>',{
  url:'https://ojjuda.kr/features/arcade/monthly-ranking.html',runScripts:'outside-only'
 });
 t.after(()=>dom.window.close());
 const w=dom.window;
 w.eval(read('app/world/world-themes.js'));
 assert.ok(w.OjjudaThemes,'the shared theme calendar loads without the world shell');
 for(const [day,expected] of [
  ['2026-04-15','spring'],['2026-07-15','summer'],['2026-11-22','autumn'],['2026-12-15','winter'],
  ['2026-02-17','seollal'],['2026-09-25','chuseok'],['2026-11-11','pepero'],['2026-12-25','christmas']
 ]){
  assert.equal(w.OjjudaThemes.resolve(new Date(day+'T03:00:00Z')),expected,
   day+' uses the same auto-selected Korean calendar theme as Agit');
 }
 assert.ok(w.document.documentElement.dataset.worldTheme,
  'the shared theme writes data-world-theme for the rank-board artwork');
});

test('ranking match details use only actual difficulty and participant metadata',t=>{
 const dom=new JSDOM('',{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window;w.eval(read('games/solitaire/rules.js'));w.eval(read('games/mines/rules.js'));
 w.eval(read('games/mole/ranking.js'));w.eval(read('shared/games/ranking-details.js'));
 const describe=w.OjjudaRankingDetails.describe;
 assert.equal(describe('janggi',{score:9,difficulty:'hard'}),'2인 대국 · 과거 고난도 · 어려움급');
 assert.equal(describe('janggi',{score:2,difficulty:'normal'}),'2인 대국 · 보통');
 assert.equal(describe('chess',{score:3,difficulty:'online'}),'2인 대국 · 온라인 대전');
 assert.equal(describe('billiards',{score:1,difficulty:'easy',variant:'carom4'}),'4구 · 2인 대국 · 쉬움');
 assert.equal(describe('tank',{score:16,opponents:11}),'상대 11명');
 assert.equal(describe('tank',{score:2,opponents:3}),'상대 3명');
 assert.equal(describe('onecard',{score:1}),'5인 경기');
 assert.equal(describe('onecard',{score:1,mode:'solo'}),'5인 경기 · 컴퓨터 대전');
 assert.equal(describe('yut',{score:6}),'팀 수 미기록','never invent unrecorded Yut participants');
 assert.equal(describe('yut',{score:6,players:4,mode:'island'}),'4팀 경기 · 보통 · 장애물 놀이');
 assert.equal(describe('tour',{score:2,player_count:3}),'3인 경기');
 assert.equal(describe('tour',{score:3,minPlayers:2,maxPlayers:6}),'2~6인 경기');
 assert.equal(describe('yut',{score:3,minPlayers:3,maxPlayers:7}),'3~7팀 경기');
 assert.equal(describe('bang',{score:3,minPlayers:4,maxPlayers:7}),'4~7인 경기');
 for(const details of [{minPlayers:2,maxPlayers:7},{minPlayers:6},{minPlayers:5,maxPlayers:4}]){
  assert.equal(describe('bang',{score:3,...details}),'참가 인원 미기록','do not infer invalid or partial counts');
 }
 assert.equal(describe('bang',{score:3,players:15}),'참가 인원 미기록','reject invalid participant counts');
 assert.equal(describe('mines',{score:1}), '', 'do not invent a difficulty from invalid scoring');
 assert.equal(describe('tank',{score:0,opponents:11}),'','zero scores are not wins');
});

test('all-game overview shows ranking conditions directly under the winning name',async t=>{
 const markup=read('features/arcade/monthly-ranking.html'),script=read('features/arcade/monthly-ranking.js');
 assert.match(markup,/shared\/games\/ranking-details\.js/);
 const dom=new JSDOM(markup,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window;
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 w.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session:{user:{id:'member-a',is_anonymous:false}}}}),
   onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
  rpc(_name,args){
   if(_name==='community_game_monthly_history')return Promise.resolve({error:{message:'history unavailable'}});
   if(_name==='community_game_monthly_personal')return Promise.resolve({data:{leaders:[{nick:'카드 승자',score:1}]},error:null});
   return Promise.resolve({data:Object.fromEntries(args.p_games.map(id=>[id,
    id==='onecard'?{nick:'카드 승자',score:1}:
    id==='tank'?{nick:'탱크 승자',score:16,opponents:11}:
    id==='janggi'?{nick:'장기 승자',score:9,difficulty:'hard'}:
    id==='yut'?{nick:'윷 승자',score:6}:null])),error:null});
  }
 })};
 w.eval(read('shared/games/ranking-details.js'));
 w.eval(script);await new Promise(resolve=>setImmediate(resolve));
 const d=w.document;
 const detail=id=>d.querySelector('[data-game="'+id+'"] .first-detail').textContent;
 assert.equal(detail('onecard'),'5인 경기');
 assert.equal(detail('tank'),'상대 11명');
 assert.equal(detail('janggi'),'2인 대국 · 과거 고난도 · 어려움급');
 assert.equal(detail('yut'),'팀 수 미기록');
 assert.equal(d.querySelector('[data-game="onecard"] .first-name').textContent,'1위 · 카드 승자');
 assert.equal(d.querySelector('[data-game="tank"] .first-score').textContent,'16연승');
 assert.equal(d.querySelector('[data-game="chess"] .first-detail').textContent,'','empty leaders show no fake detail');
 assert.equal(d.querySelectorAll('.rank-entry').length,24);
});

test('monthly top ten also shows real opponents and difficulty for each winner',async t=>{
 const markup=read('features/arcade/monthly-ranking.html');
 assert.match(markup,/shared\/games\/ranking-details\.js/);
 const dom=new JSDOM(markup,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html?game=tank',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window;w.AbortSignal=AbortSignal;
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 w.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session:{user:{id:'member-a',is_anonymous:false}}}}),onAuthStateChange(){}},
  rpc(){return {abortSignal:async()=>({data:{month:'2026-11',startsAt:'2026-10-31T16:00:00Z',endsAt:'2026-11-30T16:00:00Z',
   leaders:[{nick:'탱크 챔피언',score:16,opponents:11}],mine:null},error:null})};}
 })};
 w.eval(read('shared/games/ranking-details.js'));
 w.eval(read('features/arcade/monthly-ranking.js'));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(w.document.querySelector('#ranking-leaders .rank-person small').textContent,'상대 11명');
 assert.equal(w.document.querySelector('#ranking-leaders .rank-points').textContent,'16연승');
});

test('Janggi ranking rules belong in the guide, not in the leaderboard UI',()=>{
 const guide=read('guide.html');
 const overview=read('features/arcade/monthly-ranking.html');
 const detailCss=read('features/arcade/monthly-ranking.css');
 const pageCss=read('features/arcade/monthly-ranking.css');
 const content=new JSDOM(page).window.document;
 assert.equal(content.querySelector('#ranking-criteria'),null);
 assert.equal(content.querySelector('main > .note'),null,'no general ranking explanation below the board');
 assert.equal(content.querySelector('.intro > p:not(.period)'),null,'no reset instructions above the ranking');
 assert.equal(content.querySelector('#ranking-mine > p'),null,'my ranking contains data, not an explanatory paragraph');
 assert.doesNotMatch(viewer,/updateCriteria|ranking-criteria/);
 assert.doesNotMatch(overview,/rank-footnote/);
 assert.doesNotMatch(detailCss,/data-game="janggi".*game-name::after|content:"난이도 우선"/);
 assert.doesNotMatch(pageCss,/\.ranking-criteria/);
 assert.match(guide,/회원 대결 → 그랜드마스터 → 마스터 → 프로 → 어려움 → 보통 → 쉬움/);
 assert.match(guide,/난이도가 높은 1승이 낮은 난이도의 10승보다 우선/);
 assert.match(guide,/같은 난이도에서는 이번 달 최고 연승/);
 assert.match(read('shared/games/ranking-details.js'),/row\.difficulty==='hard'/,
  'ranking metadata still shows actual historical difficulty without extra instructions');
});

test('the rules link follows each game without requesting protected ranking data',t=>{
 const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html',runScripts:'outside-only'});
 const guide=new JSDOM(read('guide.html'));
 t.after(()=>{dom.window.close();guide.window.close();});
 const w=dom.window;w.eval(viewer);
 const select=w.document.querySelector('#ranking-game'),link=w.document.querySelector('#ranking-guide');
 for(const option of select.options){
  select.value=option.value;select.dispatchEvent(new w.Event('change'));
  assert.equal(new URL(link.href).pathname,'/guide.html');
  const target=guide.window.document.querySelector(link.hash);
  assert.ok(target,option.value+' has a matching rules section');
  if(option.value==='all')assert.equal(link.hash,'#rankings');
  else assert.ok(target.closest('.ranking-table'),option.value+' opens a rules row');
  if(['tour','yut'].includes(option.value)){
   assert.match(target.textContent,/2026년 12월/);
   assert.match(target.textContent,/2027년 1월/);
  }
 }
});

test('guest and anonymous accounts see a login link without a leaderboard request',async t=>{
 for(const user of [null,{id:'anon',is_anonymous:true}])for(const query of ['?game=mines','?month=2026-11']){
  const dom=new JSDOM(page,{url:'https://fixture.test/ranking'+query,runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window;
  let calls=0;
  w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'test'};
  w.supabase={createClient:()=>({auth:{onAuthStateChange(){},async getSession(){return {data:{session:user?{user}:null}};}},rpc(){calls++;}})};
  w.eval(viewer);
  await new Promise(setImmediate);
  assert.equal(calls,0);
  assert.equal(w.document.querySelector('#ranking-status a').textContent,'로그인');
  assert.doesNotMatch(w.document.querySelector('#ranking-period').textContent,/확인하고|준비하고/);
  assert.equal(w.document.querySelectorAll('.rank-result-status').length,0);
  assert.ok([...w.document.querySelectorAll('.first-result-status')].every(node=>!node.textContent));
 }
});

test('the retired overview preserves every shared query and hash in the canonical page',()=>{
 const html=read('features/arcade/all-rankings.html');
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 let target;
 vm.runInNewContext(script,{URL,location:{href:'https://ojjuda.kr/features/arcade/all-rankings.html?game=onecard&month=2026-11&play_store=1&from=arcade#records',
  search:'?game=onecard&month=2026-11&play_store=1&from=arcade',hash:'#records',replace(value){target=new URL(value);}}});
 assert.equal(target.pathname,'/features/arcade/monthly-ranking.html');
 assert.equal(target.search,'?game=onecard&month=2026-11&play_store=1&from=arcade');
 assert.equal(target.hash,'#records');
 assert.doesNotMatch(html,/supabase|all-rankings\.(?:js|css)/);
 assert.equal(fs.existsSync(path.join(root,'features/arcade/all-rankings.js')),false);
});

function assertNoPaymentUI(doc){
 assert.equal(doc.querySelectorAll('.rank-result-status,.first-result-status,.settlement-panel').length,0);
 assert.doesNotMatch(doc.body.textContent,/상품권|지급|선정|확정 1위/);
}

function unifiedFixture(t,{query='',archived=false,pending=false,pendingGames=[],historyError=false,historyLeaders,historySettlements}={}){
 const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html'+query,runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,calls=[];
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 w.supabase={createClient:()=>({auth:memberAuth,rpc(name,args){
  calls.push({name,args});
  if(name==='community_game_monthly_history'){
   if(historyError)return Promise.resolve({error:{message:'history unavailable'}});
   const closed=archived&&!!args.p_month;
   const leaders=closed&&historyLeaders
    ?Object.fromEntries(args.p_games.filter(id=>Object.prototype.hasOwnProperty.call(historyLeaders,id)).map(id=>[id,historyLeaders[id]]))
    :Object.fromEntries(args.p_games.map(id=>[id,id==='onecard'?(closed?{nick:'ojjuda',score:null,manualDisplay:true}:{nick:'이번달 우승자',score:3}):null]));
   const isPending=closed&&(pending||(args.p_games.length===1&&pendingGames.includes(args.p_games[0])));
   return Promise.resolve({data:{month:closed?'2026-11':'2026-12',currentMonth:'2026-12',closed,pending:isPending,pendingGames:closed?pendingGames:[],
    months:[{month:'2026-12'},{month:'2026-11'}],startsAt:closed?'2026-10-31T16:00:00Z':'2026-11-30T16:00:00Z',endsAt:closed?'2026-11-30T16:00:00Z':'2026-12-31T16:00:00Z',
    leaders:isPending?{}:leaders,settlements:closed?historySettlements:undefined}});
  }
  if(name==='community_game_monthly_personal')return Promise.resolve({data:{month:'2026-12',startsAt:'2026-11-30T16:00:00Z',endsAt:'2027-01-01T16:00:00Z',
   leaders:args.p_game==='onecard'?[{nick:'이번달 우승자',score:3}]:[],mine:args.p_game==='onecard'?{rank:12,nick:'나',score:1,me:true}:null}});
  throw Error('unexpected RPC '+name);
 }})};
 w.eval(viewer);
 return {w,doc:w.document,calls,settle:()=>new Promise(resolve=>setTimeout(resolve,10))};
}

test('one screen switches from all games to a top ten and back without losing the month selector',async t=>{
 const {w,doc,calls,settle}=unifiedFixture(t,{query:'?from=arcade'});await settle();
 assert.equal(doc.querySelector('#ranking-game').value,'all');
 assert.equal(doc.querySelector('#ranking-overview').hidden,false);
 assert.equal(doc.querySelector('#ranking-leaders').hidden,true);
 assert.equal(doc.querySelectorAll('.rank-entry').length,24);
 assert.equal(doc.querySelector('[data-game="onecard"] .first-score').textContent,'3연승');
 doc.querySelector('[data-game="onecard"]').click();await settle();
 assert.equal(w.location.pathname,'/features/arcade/monthly-ranking.html');
 assert.equal(new URL(w.location.href).searchParams.get('from'),'arcade');
 assert.equal(new URL(w.location.href).searchParams.get('game'),'onecard');
 assert.equal(doc.querySelector('#ranking-overview').hidden,true);
 assert.equal(doc.querySelector('#ranking-leaders').hidden,false);
 assert.equal(doc.querySelector('#ranking-leaders .rank-points').textContent,'3연승');
 assert.equal(doc.querySelector('#ranking-mine .rank-place').textContent,'12위');
 assert.equal(doc.querySelector('#ranking-month').options.length,2);
 const select=doc.querySelector('#ranking-game');select.value='all';select.dispatchEvent(new w.Event('change'));await settle();
 assert.equal(doc.querySelector('#ranking-overview').hidden,false);
 assert.equal(doc.querySelector('#ranking-mine').hidden,true);
 assert.equal(new URL(w.location.href).searchParams.has('game'),false);
 assert.equal(doc.querySelector('#ranking-play').hidden,true);
 assert.ok(calls.some(call=>call.name==='community_game_monthly_personal'&&call.args.p_game==='onecard'));
});

test('past manual ojjuda entries show first place with no invented score in overview and details',async t=>{
 const {w,doc,calls,settle}=unifiedFixture(t,{query:'?month=2026-11&play_store=1',archived:true});await settle();
 assert.equal(doc.querySelector('[data-game="onecard"] .first-name').textContent,'1위 · ojjuda');
 assert.equal(doc.querySelector('[data-game="onecard"] .first-score').textContent,'—');
 assert.equal(doc.querySelector('#leaders-title').textContent,'게임별 1위');
 assert.equal(doc.querySelector('#ranking-period').textContent,'2026년 11월');
 assertNoPaymentUI(doc);
 assert.equal(doc.querySelector('#ranking-month').value,'2026-11');
 doc.querySelector('[data-game="onecard"]').click();await settle();
 assert.equal(new URL(w.location.href).searchParams.get('month'),'2026-11');
 assert.equal(new URL(w.location.href).searchParams.get('play_store'),'1');
 assert.equal(doc.querySelectorAll('#ranking-leaders .rank-row').length,1);
 assert.equal(doc.querySelector('#ranking-leaders .rank-person strong').textContent,'ojjuda');
 assert.equal(doc.querySelector('#ranking-leaders .rank-points').textContent,'—');
 assert.equal(doc.querySelector('#leaders-title').textContent,'월간 1위');
 assert.equal(doc.querySelector('#ranking-status').textContent,'');
 assertNoPaymentUI(doc);
 assert.equal(doc.querySelector('#ranking-period').textContent,'2026년 11월');
 assert.equal(doc.querySelector('#ranking-mine').hidden,true);
 assert.equal(doc.querySelector('#ranking-play').hidden,false);
 assert.ok(calls.every(call=>call.name==='community_game_monthly_history'&&call.args.p_month==='2026-11-01'));
});

test('actual monthly records and manual ojjuda entries coexist without payment labels or borrowed details',async t=>{
 const settled=(nick,rewardStatus,extra={})=>({nick,score:7,resultSource:'monthly_settlement',source:'monthly_result',
  rewardStatus,capturedAt:'2026-11-30T14:59:08Z',...extra});
 const historyLeaders={
  photo_ttang:{nick:'쥬아',score:18,resultSource:'monthly_settlement',rewardStatus:'sent'},
  chess:{nick:'바다',score:1},
  archery:{nick:'ojjuda',score:null,manualDisplay:true,stage:99},
  onecard:{nick:'ojjuda',score:null,manualDisplay:true,players:5,mode:'online'},
  mole:{nick:'ojjuda',score:null,manualDisplay:true,grid:6},
  runner:{nick:'ojjuda',score:222,manualDisplay:true,me:true},
  stacker:{nick:'빈 기록',score:0,resultSource:'monthly_settlement',rewardStatus:'sent'}
 };
 const historySettlements={
  photo_ttang:settled('다른 결과','sent',{score:20}),chess:settled('바다','sent',{score:1}),
  janggi:settled('다른 결과','sent'),runner:settled('다른 결과','pending'),
  tank:settled('다른 결과','not_awarded'),billiards:settled('다른 결과','unknown'),
  screw_box:settled('다른 결과','unrecognized'),stacker:settled('다른 결과','sent')
 };
 const cases=[['photo_ttang','18장'],['chess','1연승'],['archery','—'],['onecard','—'],['mole','—'],['runner','222점']];
 const {w,doc,calls,settle}=unifiedFixture(t,{query:'?month=2026-11',archived:true,historyLeaders,historySettlements});
 w.eval(read('games/mole/ranking.js'));w.eval(read('shared/games/ranking-details.js'));await settle();
 assert.equal(doc.querySelector('#ranking-period').textContent,'2026년 11월');
 assert.equal(doc.querySelector('#leaders-title').textContent,'게임별 1위');
 for(const [id,score] of cases){
  assert.equal(doc.querySelector('[data-game="'+id+'"] .first-name').textContent,'1위 · '+historyLeaders[id].nick);
  assert.equal(doc.querySelector('[data-game="'+id+'"] .first-score').textContent,score);
  if(historyLeaders[id].score==null)assert.equal(doc.querySelector('[data-game="'+id+'"] .first-detail').textContent,'');
 }
 assert.equal(doc.querySelector('[data-game="stacker"] .first-name').textContent,'해당 월 기록 없음');
 assert.doesNotMatch(doc.body.textContent,/다른 결과|20장|99단계|0연승|0점/);
 assertNoPaymentUI(doc);
 for(const [id,score] of cases){
  const record=historyLeaders[id];
  const select=doc.querySelector('#ranking-game');select.value=id;select.dispatchEvent(new w.Event('change'));await settle();
  assert.equal(doc.querySelectorAll('#ranking-leaders .rank-row').length,1);
  assert.equal(doc.querySelector('#leaders-title').textContent,'월간 1위');
  assert.equal(doc.querySelector('#ranking-leaders .rank-person strong').firstChild.textContent,record.nick);
  assert.equal(doc.querySelector('#ranking-leaders .rank-points').textContent,score);
  if(record.score==null)assert.equal(doc.querySelector('#ranking-leaders .rank-person small'),null,'blank manual scores must not borrow game details');
  assert.equal(doc.querySelector('.rank-row').classList.contains('is-me'),record.me===true);
  assert.equal(doc.querySelector('#ranking-period').textContent,'2026년 11월');
  assert.equal(new URL(w.location.href).searchParams.get('month'),'2026-11');
  assertNoPaymentUI(doc);
 }
 assert.ok(calls.every(call=>call.name==='community_game_monthly_history'&&call.args.p_month==='2026-11-01'),
  'past rankings never consult current rankings');
 const gameSelect=doc.querySelector('#ranking-game');gameSelect.value='all';gameSelect.dispatchEvent(new w.Event('change'));await settle();
 const monthSelect=doc.querySelector('#ranking-month');monthSelect.value='2026-12';monthSelect.dispatchEvent(new w.Event('change'));await settle();
 assert.equal(doc.querySelector('#leaders-title').textContent,'게임별 1위');
 assert.equal(doc.querySelector('[data-game="onecard"] .first-name').textContent,'1위 · 이번달 우승자');
 assertNoPaymentUI(doc);
 assert.equal(new URL(w.location.href).searchParams.has('month'),false);
});

test('empty past records require both the exact ojjuda name and the manual display flag',async t=>{
 for(const record of [{nick:'다른 이름',score:null,manualDisplay:true},{nick:'ojjuda',score:null,manualDisplay:false}]){
  const {doc,calls,settle}=unifiedFixture(t,{query:'?month=2026-11',archived:true,historyLeaders:{onecard:record}});await settle();
  assert.equal(doc.querySelector('[data-game="onecard"] .first-name').textContent,'해당 월 기록 없음');
  doc.querySelector('[data-game="onecard"]').click();await settle();
  assert.equal(doc.querySelector('#ranking-leaders').children.length,0);
  assert.match(doc.querySelector('#ranking-status').textContent,/기록이 없어요/);
  assertNoPaymentUI(doc);
  assert.ok(calls.every(call=>call.name==='community_game_monthly_history'));
 }
});

test('unrelated payment metadata cannot bypass adult-game access in past rankings',async t=>{
 const {w,doc,calls,settle}=unifiedFixture(t,{query:'?month=2026-11',archived:true,
  historyLeaders:{janggi:{nick:'별빛',score:2}},
  historySettlements:{photo_ttang:{nick:'숨겨진 이름',score:18,resultSource:'monthly_settlement',rewardStatus:'sent'}}});await settle();
 assert.equal(doc.querySelector('[data-game="photo_ttang"] .first-name').textContent,'성인 인증 후 확인');
 assert.doesNotMatch(doc.body.textContent,/숨겨진 이름/);assertNoPaymentUI(doc);
 doc.querySelector('[data-game="photo_ttang"]').click();await settle();
 assert.match(doc.querySelector('#ranking-status').textContent,/성인 인증/);
 assert.equal(doc.querySelector('#ranking-leaders').children.length,0);
 assert.equal(doc.querySelector('#ranking-period').textContent,'2026년 11월');
 assertNoPaymentUI(doc);
 assert.ok(calls.every(call=>call.name==='community_game_monthly_history'&&call.args.p_month==='2026-11-01'));
});

test('unfinished monthly archives stay pending even when a separate payment record exists',async t=>{
 const {doc,calls,settle}=unifiedFixture(t,{query:'?month=2026-11',archived:true,pendingGames:['runner','matgo'],
  historyLeaders:{janggi:{nick:'별빛',score:2},runner:null},
  historySettlements:{runner:{nick:'다른 결과',score:999,resultSource:'monthly_settlement',rewardStatus:'sent'}}});await settle();
 assert.equal(doc.querySelector('[data-game="janggi"] .first-name').textContent,'1위 · 별빛');
 assert.equal(doc.querySelector('[data-game="runner"] .first-name').textContent,'보관 중');
 assert.equal(doc.querySelector('[data-game="matgo"] .first-name').textContent,'보관 중');
 assert.equal(doc.querySelector('[data-game="photo_ttang"] .first-name').textContent,'성인 인증 후 확인');
 assert.equal(doc.querySelector('#ranking-period').textContent,'2026년 11월');
 assert.doesNotMatch(doc.body.textContent,/다른 결과|999점/);assertNoPaymentUI(doc);
 doc.querySelector('[data-game="runner"]').click();await settle();
 assert.match(doc.querySelector('#ranking-status').textContent,/보관 중/);
 assert.equal(doc.querySelector('#ranking-leaders').children.length,0);
 assertNoPaymentUI(doc);
 assert.ok(calls.every(call=>call.name==='community_game_monthly_history'&&call.args.p_month==='2026-11-01'));
});

test('unavailable or pending archives never display current scores as past records',async t=>{
 for(const query of ['?month=2026-11','?game=onecard&month=2026-11']){
  const failed=unifiedFixture(t,{query,archived:true,historyError:true});await failed.settle();
  assert.equal(failed.calls.length,1);assert.equal(failed.calls[0].name,'community_game_monthly_history');
  assert.match(failed.doc.querySelector('#ranking-status').textContent,/불러오지 못/);
  assert.equal(failed.doc.querySelector('#ranking-leaders').children.length,0);
  assert.equal(failed.doc.querySelectorAll('.first-name.is-record').length,0);
  const pending=unifiedFixture(t,{query,archived:true,pending:true,
   historySettlements:{onecard:{nick:'다른 결과',score:99,resultSource:'monthly_settlement',rewardStatus:'sent'}}});await pending.settle();
  assert.equal(pending.calls.length,1);assert.match(pending.doc.querySelector('#ranking-status').textContent,/보관 중/);
  assert.equal(pending.doc.querySelector('#ranking-leaders').children.length,0);
  assert.equal(pending.doc.querySelectorAll('.first-name.is-record').length,0);
  assertNoPaymentUI(pending.doc);assert.doesNotMatch(pending.doc.body.textContent,/다른 결과/);
 }
});

test('an in-flight overview response cannot restore a signed-out account’s records',async t=>{
 const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,doc=w.document;
 let session={user:{id:'member-a'}},changed,finishOnecard;
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 w.supabase={createClient:()=>({auth:{onAuthStateChange(fn){changed=fn;},async getSession(){return {data:{session}};}},rpc(name,args){
  if(name==='community_game_monthly_history')return Promise.resolve({error:{message:'history unavailable'}});
  if(name==='community_game_monthly_personal')return new Promise(resolve=>{finishOnecard=resolve;});
  return Promise.resolve({data:Object.fromEntries(args.p_games.map(id=>[id,id==='runner'?{nick:'이전 계정 기록',score:8}:null]))});
 }})};
 w.eval(viewer);await new Promise(setImmediate);
 assert.equal(doc.querySelector('[data-game="runner"] .first-name').textContent,'1위 · 이전 계정 기록');
 session=null;changed('SIGNED_OUT',null);
 assert.equal(doc.querySelectorAll('.first-name.is-record').length,0,'clear account rows immediately');
 finishOnecard({data:{leaders:[{nick:'늦은 이전 기록',score:9}]}});
 await new Promise(resolve=>setTimeout(resolve,10));
 assert.match(doc.querySelector('#ranking-status').textContent,/로그인/);
 assert.equal(doc.querySelectorAll('.first-name.is-record').length,0);
 assert.equal(doc.querySelector('[data-game="onecard"] .first-score').textContent,'—');
});

async function rankingFailureFixture(t,{game='onecard',query='',error,batch=true}){
 const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html'+query,runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window;
 const record=id=>id==='tank'?{nick:'정상 탱크 기록',score:2}:null;
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 w.supabase={createClient:()=>({auth:memberAuth,rpc(name,args){
  if(name==='community_game_monthly_history')return Promise.resolve(batch?{data:{
   month:'2026-12',currentMonth:'2026-12',closed:false,months:[{month:'2026-12'}],
   leaders:Object.fromEntries(args.p_games.map(id=>[id,record(id)]))
  }}:{error:{message:'history unavailable'}});
  if(name==='community_game_monthly_leaders')return Promise.resolve({error:{message:'batch unavailable'}});
  assert.equal(name,'community_game_monthly_personal');
  if(args.p_game===game)return Promise.resolve({error});
  return Promise.resolve({data:{month:'2026-12',leaders:record(args.p_game)?[record(args.p_game)]:[],mine:null}});
 }})};
 w.eval(viewer);
 await new Promise(setImmediate);
 return w.document;
}

test('overview database permission failures do not misreport a signed-in member as logged out',async t=>{
 for(const message of ['helper_scope_denied','permission denied for function onecard_participants','not_allowed']){
  const doc=await rankingFailureFixture(t,{error:{code:'42501',message}});
  assert.equal(doc.querySelector('[data-game="onecard"] .first-name').textContent,'조회 실패 · 새로고침',message);
  assert.match(doc.querySelector('#ranking-status').textContent,/일부 순위를 불러오지 못했어요/);
  assert.equal(doc.querySelector('[data-game="tank"] .first-name').textContent,'1위 · 정상 탱크 기록');
  assert.equal(doc.querySelector('[data-game="onecard"] .first-score').textContent,'—');
 }
});

test('detail database permission failures do not ask a signed-in member to log in again',async t=>{
 for(const game of ['onecard','photo_ttang']){
  for(const message of ['helper_scope_denied','permission denied for schema ojjuda_onecard_internal']){
   const doc=await rankingFailureFixture(t,{game,query:'?game='+game,error:{code:'42501',message}});
   assert.equal(doc.querySelector('#ranking-status').textContent,'순위를 불러오지 못했어요. 잠시 후 새로고침해 주세요.');
   assert.equal(doc.querySelector('#ranking-leaders').children.length,0);
   assert.equal(doc.querySelector('#ranking-refresh').disabled,false);
  }
 }
});

test('explicit membership and adult access refusals retain their account guidance',async t=>{
 for(const message of ['not_signed_in','member_required']){
  const error={code:'42501',message};
  const overview=await rankingFailureFixture(t,{error});
  assert.equal(overview.querySelector('[data-game="onecard"] .first-name').textContent,'로그인 후 확인');
  const detail=await rankingFailureFixture(t,{query:'?game=onecard',error});
  assert.equal(detail.querySelector('#ranking-status').textContent,'회원 로그인 상태를 확인해 주세요.');
 }
 const error={code:'42501',message:'not_allowed'};
 const overview=await rankingFailureFixture(t,{game:'photo_ttang',error,batch:false});
 assert.equal(overview.querySelector('[data-game="photo_ttang"] .first-name').textContent,'성인 인증 후 확인');
 const detail=await rankingFailureFixture(t,{game:'photo_ttang',query:'?game=photo_ttang',error});
 assert.equal(detail.querySelector('#ranking-status').textContent,'회원 로그인 또는 성인 인증이 필요한 게임이에요. 아지트에서 확인해 주세요.');
});

test('a failed ranking read replaces the loading period and can be retried', async t => {
 const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html?game=runner',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window;
 w.AbortSignal=AbortSignal;
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 let available=false;
 w.supabase={createClient:()=>({auth:memberAuth,rpc:name=>({abortSignal:async()=>available&&name==='community_game_monthly_personal'
   ?{data:{month:'2026-12',leaders:[]}}:{error:{message:'unavailable'}}})})};
 w.eval(viewer);await new Promise(resolve=>setImmediate(resolve));
 const get=id=>w.document.getElementById(id);
 assert.match(get('ranking-status').textContent,/불러오지 못했어요/);
 assert.match(get('ranking-period').textContent,/^\d{4}년 \d{1,2}월$/);
 assert.equal(get('ranking-refresh').disabled,false);
 available=true;get('ranking-refresh').click();await new Promise(resolve=>setImmediate(resolve));
 assert.match(get('ranking-status').textContent,/아직 이번 달 기록이 없어요/);
 assert.equal(get('ranking-period').textContent,'2026년 12월');
});

test('cold Mole detail paints current standings even if the month history never resolves', async t => {
 const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html?game=mole',runScripts:'outside-only'});
 const w=dom.window, calls=[];
 t.after(()=>w.close());
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 w.supabase={createClient:()=>({auth:memberAuth,rpc(name){
  calls.push(name);
  return name==='community_game_monthly_history'?new Promise(()=>{}):
   Promise.resolve({data:{month:'2026-12',leaders:[{nick:'내 기록',score:44,me:true}]}});
 }})};
 w.eval(viewer);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,['community_game_monthly_personal','community_game_monthly_history']);
 assert.match(w.document.querySelector('#ranking-leaders').textContent,/내 기록/);
 assert.equal(w.document.querySelector('#ranking-refresh').disabled,false);
});

test('cold Mole auth timeout leaves refresh available and a retry can load standings', async t => {
 const dom=new JSDOM(page,{url:'https://ojjuda.kr/features/arcade/monthly-ranking.html?game=mole',runScripts:'outside-only'});
 const w=dom.window;
 t.after(()=>w.close());
 const realTimer=w.setTimeout.bind(w);
 w.setTimeout=(callback,delay)=>realTimer(callback,delay===4600?0:delay);
 w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
 let authCalls=0;
 w.supabase={createClient:()=>({
  auth:{...memberAuth,getSession:()=>++authCalls===1?new Promise(()=>{}):memberAuth.getSession()},
  rpc:()=>Promise.resolve({data:{month:'2026-12',leaders:[]}})
 })};
 w.eval(viewer);
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.match(w.document.querySelector('#ranking-status').textContent,/순위를 불러오지 못했어요/);
 const refresh=w.document.querySelector('#ranking-refresh');
 assert.equal(refresh.disabled,false);
 refresh.click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(w.document.querySelector('#ranking-status').textContent,/아직 이번 달 기록이 없어요/);
});
