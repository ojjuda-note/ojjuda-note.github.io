const test=require('node:test');
const assert=require('node:assert/strict');

test('Janggi learning diagrams have legal goals and both combinations have exactly one possible reply',async()=>{
 const {position,solve,studies}=await import('../games/janggi/lessons.mjs');
 const {janggiRules:r}=await import('../games/janggi/worker-rules.mjs');
 assert.equal(studies.length,10);
 for(const [i,[name,,,,,f,t,goal,reply]] of studies.entries()){
  const state=position(i),snapshot=structuredClone(state);
  const status=r.status(state);
  assert.ok(status.moves.length>0,name);
  assert.ok(!r.status({...state,t:'h'}).check,name+' starts with the correct turn');
  const result=solve(r,i,0,state,{f,t});
  assert.ok(result,name);
  assert.equal(solve(r,i,0,state,{f,t:f}),null);
  assert.deepEqual(state,snapshot);
  if(goal==='mate'||goal==='force'){
   // Avoid diagrams where simply taking the opponent's last attacking
   // piece ends the game by points before the planned combination.
   const finishes=status.moves.map(m=>r.status(r.apply(state,m))).filter(st=>st.over);
   assert.deepEqual(finishes.map(st=>st.reason),goal==='mate'?['checkmate']:[],name);
  }
  if(goal==='force'){
   assert.ok(!result.done);
   const check=r.status(result.next);
   assert.equal(check.check,true);
   assert.equal(check.moves.length,1);
   assert.deepEqual(check.moves[0],result.answer);
   const second=r.apply(result.next,result.answer);
   const win=solve(r,i,2,second,{f:reply[2],t:reply[3]});
   assert.equal(win?.done,true);
   assert.equal(r.status(win.next).reason,'checkmate');
   assert.equal(r.status(win.next).result,'c');
  }else{
   assert.ok(result.done);
   if(goal==='mate')assert.equal(r.status(result.next).reason,'checkmate');
   else assert.equal(result.next.b[t],state.b[f]);
  }
  if(i===1||i===6)assert.ok(status.check&&!r.status({...result.next,t:'c'}).check);
  if([1,3,5].includes(i))assert.ok(r.status(result.next).check);
 }
});
