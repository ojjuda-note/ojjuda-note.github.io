const {test}=require('node:test');
const assert=require('node:assert/strict');

test('recovery handles all levels, points, check and mate without a Worker',async()=>{
 const {recoverMove}=await import('../games/janggi/recovery.mjs');
 const {createJanggiStart,janggiRules:r}=await import('../games/janggi/worker-rules.mjs');
 const {JANGGI_LEVELS}=await import('../games/janggi/master-ai.mjs');
 const {position}=await import('../games/janggi/lessons.mjs');
 const state=createJanggiStart(),original=JSON.stringify(state);
 for(const level of Object.keys(JANGGI_LEVELS)){
  const move=await recoverMove(state,level,160);
  assert.ok(r.moves(state).some(x=>x.f===move.f&&x.t===move.t),level);
 }
 assert.equal(JSON.stringify(state),original);
 const end={...state,n:199,t:'h'};
 assert.deepEqual(await recoverMove(end,'master',200),{pass:1});
 for(const i of [1,2,8,9]){
  const p=position(i);
  const move=await recoverMove(p,'grandmaster',2400);
  assert.ok(r.moves(p).some(x=>x.f===move.f&&x.t===move.t));
  const next=r.apply(p,move);
  assert.ok(!r.isCheck({...next,t:p.t}));
  if(i===2)assert.equal(r.status(next).reason,'checkmate');
  if(i>=8){
   const replies=r.status(next).moves;
   assert.ok(r.isCheck(next));
   assert.ok(replies.every(m=>{
    const again=r.apply(next,m);
    return r.moves(again).some(x=>r.status(r.apply(again,x)).reason==='checkmate');
   }));
  }
 }
});

test('fallback yields to input and abandons a changed seat',async()=>{
 const {slicedSearch}=await import('../games/janggi/cooperative.mjs');
 const {createJanggiStart}=await import('../games/janggi/worker-rules.mjs');
 const board=createJanggiStart();
 let active=true;
 const stopped=new Promise(resolve=>setTimeout(()=>{active=false;resolve()},15));
 await assert.rejects(slicedSearch(board,'grandmaster',7500,()=>active),/취소/);
 await stopped;
 assert.equal(active,false);
});
