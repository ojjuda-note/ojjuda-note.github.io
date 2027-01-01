const {test}=require('node:test');
const assert=require('node:assert/strict');

test('the external opening sample uses legal moves, all 16 formations and no player data',async()=>{
 const {preferences}=await import('../games/janggi/training-data.mjs');
 const {bookKey}=await import('../games/janggi/opening-book.mjs');
 const {createJanggiStart,janggiRules:r}=await import('../games/janggi/worker-rules.mjs');
 const forms=['eheh','ehhe','heeh','hehe'];
 for(const c of forms)for(const h of forms)assert.ok(preferences[bookKey(createJanggiStart({c,h}))]);
 const labels=new Set();
 assert.equal(Object.keys(preferences).length,68);
 for(const [key,counts] of Object.entries(preferences)){
  assert.match(key,/^[ch][KAEHRCPkaehrcp.]{90}$/);
  const state={b:Array.from(key.slice(1),x=>x==='.'?'':x),t:key[0],passes:0,n:0};
  const legal=new Set(r.moves(state).map(q=>q.f*90+q.t));
  let n=0;
  assert.ok(Object.keys(counts).length>1);
  for(const [m,tallies] of Object.entries(counts)){
   assert.ok(legal.has(+m),key+' '+m);
   assert.equal(tallies.length%2,0);
   for(let j=0;j<tallies.length;j+=2){
    const label=tallies[j],count=tallies[j+1];
    assert.ok(Number.isInteger(label)&&label>=0&&label<=24);
    assert.ok(Number.isInteger(count)&&count>=1);labels.add(label);n+=count;
   }
  }
  assert.ok(n>=9);
 }
 assert.equal(labels.size,25);
});

test('rank-conditioned weights can only break ties between the admitted root moves',async()=>{
 const {gradeWeights,pickByGrade}=await import('../games/janggi/training.mjs');
 const {gradeLevel}=await import('../games/janggi/strength.mjs');
 const {createJanggiStart,janggiRules:r}=await import('../games/janggi/worker-rules.mjs');
 const s=createJanggiStart(),moves=r.moves(s);
 const counts=Object.fromEntries(moves.map(({f,t},i)=>[f*90+t,i*i]));
 const backup=JSON.stringify({s,moves,counts});
 const seen=new Set();
 for(let g=1;g<=21;g++){
  const level=gradeLevel(g);
  const p=gradeWeights(s,moves,counts,level,g);
  const prior=i=>i*2/(moves.length*(moves.length-1));
  assert.ok(p&&p.length===moves.length&&Math.abs(p.reduce((a,b)=>a+b,0)-1)<1e-7);
  assert.ok(p.every((v,i)=>v>=prior(i)*.8-1e-8));
  seen.add(JSON.stringify(p));
  const subset=moves.slice(-3);
  for(const value of [0,.2,.49,.7,.99]){
   let calls=0;
   const pick=pickByGrade(s,subset,counts,level,g,()=>{calls++;return value});
   assert.ok(subset.includes(pick));assert.equal(calls,1);
  }
  const forced=pickByGrade(s,[moves[3]],counts,level,g,()=>assert.fail('forced move'));
  assert.equal(forced,moves[3]);
  assert.equal(gradeWeights({...s,n:6},moves,counts,level,g),null);
  assert.equal(gradeWeights({...s,passes:1},moves,counts,level,g),null);
 }
 assert.equal(JSON.stringify({s,moves,counts}),backup);
 assert.equal(seen.size,21);
});
