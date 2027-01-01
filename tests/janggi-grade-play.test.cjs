const {test}=require('node:test');
const assert=require('node:assert/strict');

const sample=async()=>{
 const {searchProfile,gradeLevel}=await import('../games/janggi/strength.mjs');
 const {searchRules}=await import('../games/janggi/search-rules.mjs');
 const {inspectTactics,analyzeJanggiMasterMove}=await import('../games/janggi/master-ai.mjs');
 const {janggiRules,createJanggiStart}=await import('../games/janggi/worker-rules.mjs');
 return {searchRules,inspectTactics,analyzeJanggiMasterMove,searchProfile,gradeLevel,janggiRules,createJanggiStart};
};

test('beginners see a loose soldier first and progressively avoid the recapture',async()=>{
 const {searchRules,analyzeJanggiMasterMove,searchProfile,gradeLevel}=await sample();
 const b=Array(90).fill('');
 for(const [i,p] of [[76,'K'],[13,'k'],[45,'R'],[0,'r'],[27,'p'],[58,'P'],[35,'p']])b[i]=p;
 const pos={b,n:44,t:'c',passes:0};
 const after=searchRules.apply(pos,{f:45,t:27});
 assert.ok(searchRules.captures(after).some(m=>m.f===0&&m.t===27));
 const observations=[];
 for(let grade=1;grade<=5;grade++){
  const level=gradeLevel(grade);
  let take=0;
  for(let i=0;i<20;i++){
   const profile=searchProfile(level,grade,()=>(i+.5)/20);
   const {move}=analyzeJanggiMasterMove(pos,searchRules,{level,grade,profile,random:()=>0});
   if(move.f===45&&move.t===27)take++;
  }
  observations.push(take);
 }
 assert.deepEqual(observations,[20,7,2,0,0]);
});

test('the top grade denies an immediate mate, even when most legal moves lose',async()=>{
 const {searchRules:fast,inspectTactics,janggiRules:rules}=await sample();
 const b=Array.from('...a.a..r....k.....c..c.h...p.e....p.p....P..........P.............K..Ch.....r...e........',p=>p==='.'?'':p);
 assert.equal(b.length,90);
 const s={b,n:40,t:'c',passes:0};
 const before=structuredClone(s);
 const legal=rules.moves(s);
 assert.equal(legal.length,9);
 const tactics=inspectTactics(s,fast);
 assert.deepEqual(tactics.legal,[{f:42,t:41}]);
 for(const m of [...legal,{pass:1}]){
  const next=rules.apply(s,m);
  const wins=rules.moves(next).filter(q=>rules.status(rules.apply(next,q)).result==='h');
  assert.equal(wins.length===0,m.f===42&&m.t===41);
 }
 const trapped=rules.apply(s,{f:42,t:33}),attack=inspectTactics(trapped,fast);
 assert.deepEqual(attack.forced,{f:22,t:4});
 assert.equal(rules.status(rules.apply(trapped,attack.forced)).reason,'checkmate');
 assert.deepEqual(s,before);
});

test('the top profile has a deterministic main line, extra nodes and no opening lottery',async()=>{
 const {searchProfile,createJanggiStart,searchRules,inspectTactics}=await sample();
 const {createNeuralPlayer}=await import('../games/janggi/neural-player.mjs');
 const top=searchProfile('grandmaster',21,()=>assert.fail('random strength'));
 const eight=searchProfile('grandmaster',20);
 assert.equal(top.strongest,true);
 assert.ok(top.neuralNodes>=eight.neuralNodes*4);
 assert.equal(top.openingMargin+top.moveMargin,0);
 const board=createJanggiStart();
 const plan=inspectTactics(board,searchRules);
 assert.deepEqual(plan.legal,searchRules.moves(board));
 const commands=[];
 const worker={postMessage(q){
  const emit=data=>queueMicrotask(()=>worker.onmessage({data}));
  if(typeof q==='object')return emit('nnue-ready');
  commands.push(q);
  if(q==='uci')emit('uciok');
  if(q==='isready')emit('readyok');
  if(q.startsWith('go ')){
   const first=q.split(' searchmoves ')[1].split(' ')[0];
   emit('info string NNUE evaluation using /janggi.nnue enabled');
   emit('bestmove '+first);
  }
 },terminate(){}};
 const player=createNeuralPlayer(()=>worker);
 const subset=plan.legal.slice(1,3);
 assert.deepEqual(await player.choose(board,'grandmaster',searchRules,top.budgetMs,null,top.neuralNodes,21,subset),subset[0]);
 assert.ok(commands.includes('setoption name MultiPV value 1'));
 const go=commands.find(c=>c.startsWith('go '));
 assert.ok(go.startsWith('go nodes '+top.neuralNodes+' movetime '));
 assert.equal(go.split(' searchmoves ')[1].split(' ').length,2);
});

test('on move 200 the highest grade verifies the real points verdict before spending the clock',async()=>{
 const {createJanggiStart,searchRules:fast,inspectTactics,janggiRules:rules}=await sample();
 const pos={...createJanggiStart(),t:'h',n:199};
 const {forced}=inspectTactics(pos,fast);
 assert.ok(forced);
 const st=rules.status(rules.apply(pos,forced));
 assert.equal(st.reason,'points');assert.equal(st.result,'h');
 assert.deepEqual(st.points,{c:72,h:73.5});
});
