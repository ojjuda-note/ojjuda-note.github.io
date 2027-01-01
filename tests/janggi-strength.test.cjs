const {test}=require('node:test');
const assert=require('node:assert/strict');

test('21 grades ascend across 1급 and 1단, with all six server categories preserved',async()=>{
 const {baseGrade,gradeLevel,gradeText,normalizeGrade,searchProfile,JANGGI_LEVELS}=await import('../games/janggi/strength.mjs');
 const levels=Object.keys(JANGGI_LEVELS),presets=[1,5,9,13,16,19];
 const labels=Array.from({length:21},(_,i)=>i<12?(12-i)+'급':(i-11)+'단');
 for(let n=1;n<=labels.length;n++){
  const level=levels[presets.findLastIndex(a=>a<=n)];
  assert.equal(gradeText(n),labels[n-1]);
  assert.equal(gradeLevel(n),level);
  for(const id of levels){
   assert.equal(normalizeGrade(id,n),id===level?n:baseGrade(id));
  }
 }
 for(const invalid of [undefined,0,-1,null,'9','1단',18.25,22,28,{},[1]]){
  assert.equal(gradeText(invalid),'');
  assert.equal(gradeLevel(invalid),null);
  assert.equal(normalizeGrade('hard',invalid),9);
 }
 for(const invalid of [null,'__proto__','constructor','unknown',[],['easy'],{}]){
  assert.equal(searchProfile(invalid,1),null);
 }
 for(const [i,level] of levels.entries()){
  assert.equal(baseGrade(level),presets[i]);
  const noExtraDraw=()=>{throw Error('preset should keep its original random stream')};
  assert.equal(searchProfile(level,presets[i],noExtraDraw),JANGGI_LEVELS[level]);
  assert.equal(searchProfile(level,undefined,noExtraDraw),JANGGI_LEVELS[level]);
 }
});

test('every successive grade raises node and wall budgets and mean depth without reversing selectivity',async()=>{
 const {searchProfile,gradeLevel}=await import('../games/janggi/strength.mjs');
 let prev;
 for(let n=1;n<=21;n++){
  const configs=Array.from({length:120},(_,i)=>searchProfile(gradeLevel(n),n,()=>(i+.5)/120));
  const profile=configs[0];
  const depth=configs.reduce((s,c)=>s+c.maxDepth,0);
  const quiet=configs.reduce((s,c)=>s+c.quiescence,0);
  for(const c of configs){
   assert.ok(Number.isInteger(c.nodes)&&c.nodes===profile.nodes);
   assert.ok(Number.isInteger(c.budgetMs)&&c.budgetMs===profile.budgetMs);
   assert.ok(c.neuralChance>=0&&c.neuralChance<=1);
   assert.ok(c.maxDepth>=1&&c.maxDepth<=12&&Number.isInteger(c.maxDepth));
   assert.ok(c.quiescence>=1&&c.quiescence<=6&&Number.isInteger(c.quiescence));
   if(n>9&&![13,16,19].includes(n))assert.ok(c.neuralChance&&Number.isInteger(c.neuralNodes));
  }
  if(prev){
   assert.ok(profile.nodes>prev.nodes&&profile.budgetMs>prev.budgetMs,'budget at '+n);
   assert.ok(profile.neuralChance>=prev.neuralChance&&profile.moveMargin<=prev.moveMargin,'policy at '+n);
   assert.ok(depth>prev.depth&&quiet>=prev.quiet,'depth at '+n);
  }
  prev={...profile,depth,quiet};
 }
});

test('each grade reaches the production worker and returns one legal response, never a ranked list',async()=>{
 const {createJanggiStart,janggiRules:r}=await import('../games/janggi/worker-rules.mjs');
 const {gradeLevel,searchProfile}=await import('../games/janggi/strength.mjs');
 const state=createJanggiStart({c:'ehhe',h:'heeh'}),proof=JSON.stringify(state),replies=[];
 globalThis.self={postMessage:message=>replies.push(message)};
 try{
  await import('../games/janggi/master-worker.mjs?grades');
  const legal=r.moves(state);
  for(let grade=1;grade<=21;grade++){
   const level=gradeLevel(grade),limit=searchProfile(level,grade,()=>0);
   // A unit-test wall cap is used only here. The game arena never supplies it.
   await self.onmessage({data:{state,grade,level,requestId:grade,budgetMs:135,rankHints:true}});
   assert.equal(replies.length,1);
   const response=replies.shift();
   assert.equal(response.error,undefined);
   assert.equal(response.requestId,grade);
   assert.ok(response.nodes>0&&response.nodes<=limit.nodes);
   assert.ok(response.depth>=0&&response.depth<=limit.maxDepth);
   assert.equal(Object.hasOwn(response,'recommendations'),false);
   assert.ok(legal.some(m=>m.f===response.move.f&&m.t===response.move.t));
   assert.equal(JSON.stringify(state),proof);
  }
 }finally{delete globalThis.self}
});
