const test=require('node:test'),assert=require('node:assert/strict');
const master=()=>import('../games/janggi/master-ai.mjs');
const ruleSet=()=>import('../games/janggi/worker-rules.mjs');
const back={f:36,t:45},advance={f:36,t:37};
const repeated=back.f*90+back.t;
const compact=b=>b.map(p=>p||'.').join('');
const state=()=>({
 t:'c',n:40,passes:0,shuttle:{c:{f:45,t:36,run:1}},
 b:Object.assign(Array(90).fill(''),{13:'k',76:'K',36:'R',40:'P',31:'p',47:'h'})
});

test('only recent matching board reversals contribute to repetition costs',async()=>{
 const {repetitionCosts}=await master(),{janggiRules:r}=await ruleSet();
 const s=state(),snapshot=structuredClone(s);
 const previous=r.apply(s,back),board=compact(previous.b);
 const costs=(recent,extra={})=>repetitionCosts({...s,...extra},recent,{isCheck:()=>false});
 assert.equal(costs([board]).get(repeated),67);
 assert.equal(costs([board,board,board]).get(repeated),112);
 assert.equal(costs([board.replace('R','C'),compact(s.b),board.slice(3),'',null,{},123]).size,0);
 assert.equal(costs([board,...Array(12).fill(compact(s.b))]).size,0);
 assert.equal(costs([],{shuttle:{c:{...s.shuttle.c,run:2}}}).get(repeated),26);
 assert.equal(costs([board],{n:199}).size,0);
 assert.equal(costs([board],{passes:1}).size,0);
 assert.equal(costs([board],{shuttle:{}}).size,0);
 assert.equal(repetitionCosts(s,[board],{isCheck:()=>true}).size,0);
 assert.deepEqual(s,snapshot);
});

test('quiet ties prefer a fresh move without hiding a forced move, a point win or a mate',async()=>{
 const {analyzeJanggiMasterMove:choose}=await master();
 const {janggiRules:r}=await ruleSet();
 const s=state(),avoid=new Map([[repeated,112]]);
 const run=({score=0,only=false,mate=false,win=false}={})=>{
  const rules={
   moves:node=>node.t==='c'?only?[back]:[back,advance]:[],
   apply:(node,move)=>({...r.apply(node,move),repeated:move.t===back.t}),
   evaluate:node=>node.repeated?-score:0,
   isDraw:()=>false,
   isCheck:node=>mate&&!!node.repeated,
   pointsDue:node=>win&&!!node.repeated,
   status:()=>({over:true,result:'c'})
  };
  return choose(s,rules,{level:'grandmaster',maxDepth:1,random:()=>0,repetitionCosts:avoid});
 };
 assert.deepEqual(run().move,advance);
 assert.deepEqual(run({score:180}).move,back);
 assert.deepEqual(run({only:true}).move,back);
 assert.deepEqual(run({mate:true}).move,back);
 assert.deepEqual(run({win:true}).move,back);
 assert.equal(Object.hasOwn(run({score:50}),'recommendations'),false);
});
