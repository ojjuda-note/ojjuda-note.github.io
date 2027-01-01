// Exercise the exact WASM and NNUE files staged for Pages, including their UCI
// options and board coordinates. No browser account or saved games are needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
 const staged = path.resolve(process.argv[2], 'games/janggi/fairy-4d4b393-9991472750de');
 const {BOOK_FILE,openingCounts,warmOpeningBook} = await import('../games/janggi/opening-book.mjs?v=20261115-janggi-book1');
 const data = fs.readFileSync(path.join(path.dirname(staged),BOOK_FILE));
 const book = JSON.parse(data);
 assert.deepEqual(book.meta.accepted,[23529,24641]);
 assert.equal(Object.keys(book.positions).length,4306);
 global.location = new URL('https://ojjuda.kr');
 global.fetch = async url => {
  assert.equal(path.basename(url.pathname),BOOK_FILE);
  return {ok:true,json:async()=>book};
 };
 await warmOpeningBook();
 const {createNeuralPlayer} = await import('../games/janggi/neural-player.mjs');
 const {createJanggiStart,janggiRules} = await import('../games/janggi/worker-rules.mjs');
 for(const c of ['eheh','ehhe','heeh','hehe'])for(const h of ['eheh','ehhe','heeh','hehe']){
  const state=createJanggiStart({c,h});
  const legal=new Set(janggiRules.moves(state).map(m=>String(m.f*90+m.t)));
  const counts=openingCounts(state);
  assert.ok(Object.keys(counts).length>1);
  assert.ok(Object.entries(counts).every(([id,n])=>legal.has(id)&&n>=8));
 }
 const engine = await require(path.join(staged,'stockfish.js'))({
  wasmBinary:fs.readFileSync(path.join(staged,'stockfish.wasm'))
 });
 let command='',variation='',depth=0,nodes=0;
 const bridge = {
  postMessage(msg){
   if(typeof msg==='string'){
    if(msg.startsWith('go nodes ')){command=msg;depth=nodes=0}
    if(msg.startsWith('setoption name MultiPV '))variation=msg;
    return engine.postMessage(msg);
   }
   engine.FS.writeFile('/janggi.nnue',fs.readFileSync(path.join(staged,path.basename(msg.url))));
   setImmediate(()=>bridge.onmessage({data:'nnue-ready'}));
  },
  terminate(){}
 };
 engine.addMessageListener(data=>{
  const line=/^info depth (\d+).*?\bnodes (\d+)/.exec(data);
  if(line){depth=Number(line[1]);nodes=Number(line[2])}
  bridge.onmessage({data});
 });
 const player=createNeuralPlayer(()=>bridge);
 assert.equal(await player.start(),true);
 const board=Array(90).fill('');
 for(const [sq,piece] of [[0,'R'],[12,'a'],[13,'k'],[39,'P'],[41,'H'],[75,'K'],[86,'C'],[88,'p'],[89,'p']])board[sq]=piece;
 for(const level of ['pro','master','grandmaster']){
  const start=createJanggiStart();
  const opening=await player.choose(start,level,janggiRules,1200);
  assert.ok(opening&&janggiRules.moves(start).some(m=>m.f===opening.f&&m.t===opening.t));
  const position={b:board,t:'c',n:24,passes:0};
  const mate=await player.choose(position,level,janggiRules,1200);
  assert.deepEqual(mate,{f:0,t:5});
  assert.equal(janggiRules.status(janggiRules.apply(position,mate)).reason,'checkmate');
 }
 const start=createJanggiStart();
 const {searchProfile}=await import('../games/janggi/strength.mjs');
 const config=searchProfile('hard',12,()=>0);
 const graded=await player.choose(start,'hard',janggiRules,config.budgetMs,null,config.neuralNodes,12);
 assert.ok(graded&&janggiRules.moves(start).some(m=>m.f===graded.f&&m.t===graded.t),'intermediate grade can invoke NNUE');
 const top=searchProfile('grandmaster',21);
 const strongest=await player.choose(start,'grandmaster',janggiRules,top.budgetMs,null,top.neuralNodes,21);
 assert.ok(strongest&&janggiRules.moves(start).some(m=>m.f===strongest.f&&m.t===strongest.t),'9 dan legal NNUE opening');
 assert.ok(command.startsWith('go nodes 1920000 movetime ')&&command.includes(' searchmoves '));
 assert.equal(variation,'setoption name MultiPV value 1');
 assert.ok(depth>0&&nodes>0,'the shipped engine must actually search the root');
 console.log('9 dan NNUE opening: depth',depth,'nodes',nodes,'budget',top.budgetMs,'ms');
 const guarded=board.slice();guarded[49]='P';
 const mate=await player.choose({b:guarded,t:'c',n:24,passes:0},'grandmaster',janggiRules,1600);
 assert.deepEqual(mate,{f:0,t:5},'a guarded king also has a mating move');
 console.log('PASS: shipped Fairy-Stockfish and NNUE, opening book for all layouts and one-move mate on all three tiers');
 process.exit(0);
})().catch(error=>{console.error(error);process.exit(1)});
