const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../world.html'), 'utf8');
const rules = vm.createContext({ Date, Math });
vm.runInContext(source.slice(source.indexOf('var Yh='), source.indexOf('var Xe=')), rules);
const api = {
 moves: rules.Dr, apply: rules.ca, evaluate: rules.pl,
 isCheck: rules.hl, isDraw: rules.jgBikjangDraw, status: rules.Mp
};
const plain = value => JSON.parse(JSON.stringify(value));

test('the Janggi menu has six levels, without adding advanced levels to chess', async () => {
 vm.runInContext(source.slice(source.indexOf('var Xe='), source.indexOf('function pa(')), rules);
 vm.runInContext(source.slice(source.indexOf('function jgChooser('), source.indexOf('async function vn(')), rules);
 vm.runInContext(source.slice(source.indexOf('var Qp={'), source.indexOf('var to=[]')), rules);
 rules.g = {};
 rules.D = { online: false };
 rules.JG_EXTRA_LEVELS = [['pro', '프로'], ['master', '마스터'], ['grandmaster', '그랜드마스터']];
 rules.document = { getElementById: () => null };
 rules.ln = async () => '';
 rules.newPracticeStreakRound = () => null;

 const janggi = await rules.Hp('janggi');
 const chess = await rules.Hp('chess');
 assert.match(janggi,/상대는 프로 · 내 차례마다 그랜드마스터 추천수 최대 3개/);
 for(const level of ['easy','normal','hard','pro','master','grandmaster']){
  assert.equal(rules.jp('janggi','ai',{level,hints:{}}).level,'pro');
  assert.equal(rules.jp('janggi','ai',{level}).level,level);
 }
 assert.deepEqual([...janggi.matchAll(/data-act="bd-lv" data-v="([^"]+)"/g)].map(match => match[1]), ['easy', 'normal', 'hard', 'pro', 'master', 'grandmaster']);
 assert.deepEqual([...chess.matchAll(/data-act="bd-lv" data-v="([^"]+)"/g)].map(match => match[1]), ['easy', 'normal', 'hard']);
 assert.match(janggi, /class="seg bd-seg jg-level-grid"/, 'Janggi uses its two-row difficulty grid');
 assert.doesNotMatch(chess, /jg-level-grid/, 'chess keeps its existing layout');
 assert.match(janggi, /AI 수읽기: 프로 약 3초/);
 assert.doesNotMatch(janggi, /상위 AI는 별도 엔진|연승 기록은 어려움/, 'circled extra text was removed');
 const css = fs.readFileSync(path.join(__dirname, '../games/janggi/janggi-levels.css'), 'utf8');
 assert.match(css, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/, 'three columns create two rows of three');

 rules.Qp['bd-lv']({ k: 'janggi', v: 'pro' });
 assert.equal(rules.g.bdLevel, 'pro');
 let launched;
 rules.zp = (kind, mode, options) => { launched = { kind, mode, ...options }; };
 rules.Qp['bd-start']({ k: 'janggi', mode: 'ai' });
 assert.equal(launched.level, 'pro');
 assert.equal(launched.kind, 'janggi');
 for (const tier of ['master', 'grandmaster']) {
  rules.Qp['bd-lv']({ k: 'janggi', v: tier });
  rules.Qp['bd-start']({ k: 'janggi', mode: 'ai' });
  assert.equal(launched.level, tier);
 }
 await rules.Hp('chess');
 assert.equal(rules.g.bdLevel, 'normal', 'chess never inherits the Janggi-only levels');
});

test('pro AI chooses only legal moves and never changes the current board', async () => {
 const { chooseJanggiProMove } = await import('../games/janggi/pro-ai.mjs');
 for (const [c, h] of [['eheh', 'hehe'], ['heeh', 'ehhe']]) {
  const state = rules.vp({ c, h });
  const before = plain(state);
  const move = chooseJanggiProMove(state, api, 120);
  assert.ok(move, 'AI has an opening move');
  assert.ok(rules.Dp(state, move), 'the game engine accepts the chosen move');
  assert.deepEqual(plain(state), before, 'search does not mutate the live game');
 }
});

test('starting pro play renders the computer name without throwing', () => {
 const ctx = vm.createContext({
  E: { kind: 'janggi', mode: 'ai', level: 'pro', me: 'c' },
  Rp: [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']],
  JG_EXTRA_LEVELS: [['pro', '프로'], ['master', '마스터'], ['grandmaster', '그랜드마스터']],
  ze: () => ({ first: 'c', second: 'h', side: { c: '초', h: '한' } }),
  da: side => side === 'c' ? 'h' : 'c'
 });
 vm.runInContext(source.slice(source.indexOf('function Op(){'), source.indexOf('var Lp={')), ctx);
 assert.equal(ctx.Op().h, '컴퓨터 (프로)');
 for (const [level, label] of [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']]) {
  ctx.E.level = level;
  assert.equal(ctx.Op().h, `컴퓨터 (${label})`);
 }
 for (const [level, label] of ctx.JG_EXTRA_LEVELS) {
  ctx.E.level = level;
  assert.equal(ctx.Op().h, `컴퓨터 (${label})`);
 }
});

test('pro search can see beyond a tempting shallow move', async () => {
 const { chooseJanggiProMove } = await import('../games/janggi/pro-ai.mjs');
 const root = { id: 0, t: 'c', n: 0 };
 const nodes = {
  0: [{ f: 10, t: 11, to: 1 }, { f: 10, t: 12, to: 2 }],
  1: [{ f: 20, t: 21, to: 3 }],
  2: [{ f: 20, t: 22, to: 4 }]
 };
 const makeState = state => ({ ...state, b: Array(90).fill('').map((_, i) => i === state.id ? 'P' : '') });
 const fakeRules = {
  moves: s => nodes[s.id] || [],
  apply: (s, move) => makeState({ id: move.to, t: s.t === 'c' ? 'h' : 'c', n: move.to > 2 ? 400 : s.n + 1 }),
  evaluate: s => ({ 0: 0, 1: -400, 2: -100, 3: -800, 4: 100 })[s.id],
  isCheck: () => false,
  isDraw: () => false,
  status: s => ({ over: s.n >= 400, result: s.id === 3 ? 'h' : 'c' })
 };
 const move = chooseJanggiProMove(makeState(root), fakeRules, 200);
 assert.deepEqual(plain(move), nodes[0][1], 'AI avoids the immediate reward that loses next turn');
});

test('all Janggi levels submit separate results, including confirmed hard', async () => {
 const start = source.indexOf('async function savePracticeStreak(');
 const end = source.indexOf('\n}\n', start) + 2;
 const calls = [];
 const ctx = vm.createContext({
  adminGamePreviewActive: () => false,
  D: { online: true, user: { id: 'member' } },
  JG_EXTRA_LEVELS: [['pro', '프로'], ['master', '마스터'], ['grandmaster', '그랜드마스터']],
  S: { rpc: async (_name, data) => { calls.push(data); return { data: { ok: true } }; } },
  notifyStreakSaved: () => {}, console
 });
 vm.runInContext(source.slice(start, end), ctx);
 const round = { id: 'round', owner: 'member', saved: false, pending: false, retry: { remove() {} } };
 for (const [index, level] of ['easy','normal','hard','pro','master','grandmaster'].entries()) {
  const sessionRound = { ...round, id: `round-${index}`, saved: false, pending: false };
  await ctx.savePracticeStreak({ kind: 'janggi', mode: 'ai', level, me: 'c', owner: 'member', streakRound: sessionRound }, 'c');
  assert.equal(calls[index].p_difficulty, level==='hard'?'hard_exact':level);
  assert.equal(sessionRound.saved, true);
 }
});

test('administrator preview never submits a practice result',async()=>{
 const start=source.indexOf('async function savePracticeStreak(');
 const end=source.indexOf('\n}\n',start)+2;
 let calls=0,guestFinishes=0;
 const ctx=vm.createContext({
  adminGamePreviewActive:()=>true,
  window:{OjjudaGuestAccess:{finished(){guestFinishes++;}}},
  D:{online:true,user:{id:'member'}},
  S:{rpc:async()=>{calls++;return {data:{ok:true}};}}
 });
 vm.runInContext(source.slice(start,end),ctx);
 const round={id:'preview',owner:'member',saved:false,pending:false};
 await ctx.savePracticeStreak({kind:'janggi',mode:'ai',level:'pro',owner:'member',streakRound:round},'c');
 await ctx.savePracticeStreak({kind:'janggi',mode:'ai'},'c');
 assert.equal(calls,0);assert.equal(guestFinishes,0);
 assert.equal(round.saved,false);assert.equal(round.pending,false);
});

test('Janggi menu and result card show separate records, including old mixed rounds', async t => {
 const {JSDOM}=require('jsdom');
 const dom=new JSDOM('<div id="bd-menu"></div>',{runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window, levels=['easy','normal','hard_exact','pro','master','grandmaster','hard'];
 const stats=Object.fromEntries(levels.map(id=>[id,{current:null,best:null,monthly_best:null}]));
 stats.pro={current:0,best:3,monthly_best:4};
 stats.hard={current:null,best:null,monthly_best:9};
 Object.assign(w,{
  D:{online:true,user:{id:'A'}},g:{bdKind:'janggi'},
  Xe:{janggi:{name:'장기',emoji:'',first:'c',side:{c:'초'}}},
  Rp:[['easy','쉬움'],['normal','보통'],['hard','어려움']],
  JG_EXTRA_LEVELS:[['pro','프로'],['master','마스터'],['grandmaster','그랜드마스터']],
  jgChooser:()=>'',ln:async()=>'',S:{rpc:async()=>({data:stats})}
 });
 const part=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)+1));
 w.eval(part('async function Hp(', 'async function vn(')+part('async function loadJanggiStreaks(', 'var Qp='));
 const menu=w.document.querySelector('#bd-menu');
 await w.renderBoardMenu(menu,'janggi');
 const panel=menu.querySelector('.jg-streaks');panel.open=true;
 await new Promise(r=>setTimeout(r,15));
 const rows=[...panel.querySelectorAll('tbody tr')].map(row=>[...row.cells].map(cell=>cell.textContent));
 assert.equal(rows.length,7);
 assert.deepEqual(rows[2],['어려움','—','—','—']);
 assert.deepEqual(rows[3],['프로','0연승','3연승','4연승']);
 assert.deepEqual(rows[6],['기존 통합','—','—','9연승']);
 const session={kind:'janggi',owner:'A',mode:'ai',level:'pro',me:'c',streakRound:{id:'round',owner:'A'},over:{result:'c'}};
 Object.assign(w,{E:session,w:x=>x,Op:()=>({}),jgReplayReason:()=>'',worldGameResultKey:()=>'end',
  worldGameResultMarkup:options=>options.extra,adminGamePreviewActive:()=>false,notifyStreakSaved:()=>{}});
 w.eval(part('function jgStreakReceipt(', 'var cPromoGlyph=')+part('async function savePracticeStreak(', 'let chachaRushPortalPromise'));
 menu.innerHTML=w.worldBoardResultMarkup();
 w.S.rpc=async()=>({data:{ok:true,streak:{current:2,best:4}}});
 await w.savePracticeStreak(session,'c');
 assert.equal(menu.querySelector('[data-jg-streak-receipt]').textContent,'프로 · 내 현재 2연승 · 내 최고 4연승');
 w.D.user.id='B';
 assert.equal(w.jgStreakReceipt(session),'');
});
