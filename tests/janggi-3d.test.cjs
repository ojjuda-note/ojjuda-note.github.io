const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');

test('3D travel is monotone, lands at the contact cue and produces a small settling bounce',async()=>{
 const {sampleMotion}=await import('../games/janggi/board-3d.mjs');
 let last=0;
 for(let i=0;i<=100;i++){
  const sample=sampleMotion(i/100);
  assert.ok(sample.travel>=last&&sample.travel<=1);
  assert.ok(sample.lift>=0&&sample.lift<=13);
  last=sample.travel;
 }
 assert.equal(sampleMotion(0).lift,0);
 assert.equal(sampleMotion(.4).lift,13);
 assert.equal(sampleMotion(.8).travel,1);
 assert.equal(sampleMotion(.8).lift,0);
 assert.ok(sampleMotion(.9).lift>0&&sampleMotion(.9).lift<1);
 assert.ok(Math.abs(sampleMotion(1).lift)<.001);
});

test('sound layers vary by weight, material, event and contact',async()=>{
 const {contacts}=await import('../games/janggi/impacts.mjs');
 const sample=opts=>contacts(opts,()=>.5);
 const rate=(stone,material)=>sample({stone,material})[0][2];
 assert.ok(rate('k','oak')<rate('H','oak')&&rate('H','oak')<rate('P','oak'));
 assert.ok(rate('K','oak')<rate('K','jade'));
 assert.notEqual(contacts({},()=>0)[0][2],contacts({},()=>1)[0][2]);
 assert.equal(sample({capture:true}).length,2);
 assert.notDeepEqual(sample({escaped:true}),sample({check:true}));
 assert.equal(new Set(['select','place','win','draw','loss'].map(event=>JSON.stringify(sample({event})))).size,5);
});

test('rebuild a saved practice round, retaining history, side, record and undo count',async()=>{
 const {createJanggiStart,janggiRules:rules}=await import('../games/janggi/worker-rules.mjs');
 const {save,resume,list}=await import('../games/janggi/session.mjs');
 const store=new Map(),owner=randomUUID(),id=randomUUID();
 const layout={c:'hehe',h:'ehhe'},moves=[{f:54,t:45},{f:27,t:36},{pass:1}];
 const game={kind:'janggi',mode:'ai',level:'hard',grade:11,me:'h',owner,layout,streakRound:{id},moves,
  s:moves.reduce(rules.apply,createJanggiStart(layout)),undoUsed:{c:0,h:1}};
 global.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 try{
  assert.ok(save(game,owner));assert.equal(store.size,1);
  const [entry]=list(owner);
  assert.equal(entry.n,3);assert.equal(entry.id,id);
  assert.equal(resume(randomUUID(),'ai',id),null);
  const result=resume(owner,'ai',id);
  assert.deepEqual(result.s,game.s);assert.equal(result.checkpoint,id);
  assert.deepEqual(result.hist.at(-1).moves,moves.slice(0,2));
  assert.deepEqual(result.undoUsed,game.undoUsed);
  assert.equal(result.me,'h');assert.equal(result.level,'hard');
  assert.equal(result.grade,11);assert.equal(entry.grade,11);
  const [[key,raw]]=[...store];
  for(const grade of [undefined,19,[],0,'11',10.5]){
   store.set(key,JSON.stringify({...JSON.parse(raw),grade}));
   assert.equal(resume(owner,'ai',id).grade,9);
  }
  for(const change of [{moves:[{f:0,t:89}]},{moves:[{pass:1},{pass:1},{f:54,t:45}]},
   {mode:'paid'},{level:['hard']},{hints:{}},{undoUsed:{c:-1,h:0}},{layout:{c:'bad',h:'hehe'}}]){
   store.set(key,JSON.stringify({...JSON.parse(raw),...change}));
   assert.equal(resume(owner,'ai',id),null);
  }
  store.set(key,raw);
  assert.equal(save({...game,mode:'online'},owner),false);
  assert.equal(save({...game,watching:true},owner),false);
  game.over={result:'h'};save(game,owner);assert.equal(store.size,0);
  const paid={...game,level:'pro',over:null,checkpoint:null,lastSavedPosition:null,streakRound:null,hints:{round:randomUUID()}};
  assert.equal(save(paid,owner),false);assert.equal(store.size,0);
  assert.equal(resume(owner,'paid',paid.hints.round),null);
  assert.equal(resume(null,'paid',paid.hints.round),null);
  paid.over={result:'c'};save(paid,owner);assert.equal(list(owner).length,0);
 }finally{delete global.localStorage}
});
