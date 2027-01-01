const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');

const load=()=>import('../games/janggi/grade-progress.mjs?test='+randomUUID());
const initial=()=>({grade:1,wins:0,losses:0,revision:0});
const always=()=>true;
function storage(t){
 const entries=new Map();
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  get length(){return entries.size},key:i=>[...entries.keys()][i],
  setItem(k,v){entries.set(k,v)},getItem:k=>entries.get(k)??null,removeItem(k){entries.delete(k)}
 }});
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage});
 return entries;
}

test('all opponents, grades, streaks and outcomes obey the same three-step threshold',async()=>{
 const {instantPromotion,nextGrade,gradeReceipt}=await load();
 let count=0;
 for(let grade=1;grade<=21;grade++)for(let opp=1;opp<=21;opp++){
  assert.equal(instantPromotion(grade,opp),opp-grade>=3);
  for(const [wins,losses] of [[0,0],[1,0],[2,0],[0,1]])for(const action of ['win','loss','draw']){
   const prior=Object.freeze({grade,wins,losses,revision:24});
   const record=nextGrade(prior,opp,action);
   const {progress:p,change}=record;
   const promoted=action==='win'&&(opp-grade>=3||wins===2&&opp>=grade);
   const demoted=action==='loss'&&!!losses;
   const target=Math.min(21,Math.max(1,grade+Number(promoted)-Number(demoted)));
   assert.equal(p.grade,target);assert.equal(p.revision,25);
   assert.equal(p.wins,action==='loss'||promoted?0:wins+Number(action==='win'&&opp>=grade));
   assert.equal(p.losses,action==='win'||demoted?0:losses+Number(action==='loss'));
   assert.equal(!!change,grade!==target);
   if(change){
    assert.equal(change.from,grade);assert.equal(change.to,target);
    assert.equal(!!change.instant,action==='win'&&opp-grade>=3);
   }
   assert.ok(gradeReceipt(record));count++;
  }
 }
 assert.equal(count,5292);
 for(const bad of [0,22,1.2,'12',null,Infinity,NaN]){
  assert.throws(()=>nextGrade(initial(),bad,'win'));
  assert.equal(instantPromotion(bad,21),false);
 }
 assert.throws(()=>nextGrade(initial(),1,'unknown'));
 assert.throws(()=>nextGrade({...initial(),wins:1,losses:1},1,'draw'));
});

test('daily boundaries, reload, upset and alternating results do not lose guest progress or change accounts',async t=>{
 storage(t);
 let api=await load();
 let stamp=Date.parse('2026-12-31T23:55:00+09:00');
 t.mock.method(Date,'now',()=>stamp);
 assert.deepEqual(api.myGrade(null),initial());
 api.saveGuestGrade(1,'win');
 stamp+=86400000;
 api=await load();assert.equal(api.myGrade(null).wins,1);
 api.saveGuestGrade(2,'win');
 assert.equal(api.gradeReceipt(api.saveGuestGrade(1,'win')),'승급 · 12급 → 11급');
 api.saveGuestGrade(2,'win');api.saveGuestGrade(3,'win');
 api.saveGuestGrade(2,'loss');
 assert.equal(api.myGrade(null).wins,0);assert.equal(api.myGrade(null).losses,1);
 for(let i=0;i<2;i++)api.saveGuestGrade(3,'win');
 assert.equal(api.myGrade(null).grade,2);
 api.saveGuestGrade(2,'win');assert.equal(api.myGrade(null).grade,3);
 api.saveGuestGrade(21,'loss');stamp+=382*86400000;api=await load();
 assert.equal(api.gradeReceipt(api.saveGuestGrade(3,'loss')),'강등 · 10급 → 11급');
 assert.equal(api.gradeReceipt(api.saveGuestGrade(13,'win')),'즉시 승급 · 11급 → 10급');
 assert.equal(api.myGrade(null).wins,0);
 assert.deepEqual(api.myGrade(randomUUID()),initial());
 assert.equal(api.gradePending(null),false);
});

test('dropped acknowledgement, reload and two new rounds drain in order once under the owner lock',async t=>{
 const entries=storage(t),id=randomUUID(),other=randomUUID(),first=randomUUID();
 let api=await load(),p=initial(),missing=true;
 const ledger=new Map(),calls=[];
 const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 let locked=false;
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{
  async request(key,run){
   assert.equal(locked,false);locked=true;
   try{return await run()}finally{locked=false}
  }
 }}});
 t.after(()=>{if(nav)Object.defineProperty(globalThis,'navigator',nav);else delete globalThis.navigator});
 const send=async(name,args)=>{
  assert.equal(locked,true);
  assert.equal(args.p_owner,id);
  if(name==='get_janggi_grade')return {data:{ok:true,progress:p}};
  assert.equal(name,'record_janggi_grade_result');calls.push(args.p_round);
  if(!ledger.has(args.p_round)){
   const r=api.nextGrade(p,args.p_grade,args.p_outcome);
   ledger.set(args.p_round,r);p=r.progress;
  }
  if(missing){missing=false;throw Error('offline')}
  return {data:{ok:true,...ledger.get(args.p_round),progress:p}};
 };
 const result=api.saveMemberGrade(id,first,1,'win',send,always);
 assert.ok(entries.size>0,'outbox must be durable before the request');
 await assert.rejects(result,/offline/);
 assert.equal(api.gradePending(id),true);assert.equal(api.gradePending(other),false);
 assert.throws(()=>api.saveMemberGrade(id,first,2,'loss',send,always));
 api=await load();
 const last=await Promise.all([1,2].map(()=>api.saveMemberGrade(id,randomUUID(),1,'win',send,always)));
 assert.deepEqual(calls.slice(0,2),[first,first]);
 assert.equal(ledger.size,3);assert.equal(calls.length,4);assert.equal(api.gradePending(id),false);
 assert.deepEqual(p,{grade:2,wins:0,losses:0,revision:3});
 assert.equal(api.gradeReceipt(last.at(-1)),'승급 · 12급 → 11급');
 assert.deepEqual(await api.refreshGrade(id,send,always),p);
 assert.deepEqual(api.myGrade(other),initial());
 assert.equal(api.gradeReceipt(await api.saveMemberGrade(id,first,1,'win',send,always)),'내 급수 11급 · 승급까지 3승');
 assert.equal(ledger.size,3);
});

test('an owner change and corrupted data cannot grant a grade or deliver to a different identity',async t=>{
 const entries=storage(t),id=randomUUID(),other=randomUUID();
 entries.set('ojjuda:janggi:grade:v1:'+id,'{"grade":99}');
 entries.set('ojjuda:janggi:grade:v1:'+id+':pending:'+randomUUID(),'{');
 const api=await load(),never=()=>assert.fail('wrong account');
 assert.deepEqual(api.myGrade(id),initial());
 assert.equal(api.gradePending(id),false);
 assert.throws(()=>api.saveMemberGrade(id,randomUUID(),2,'win',never,()=>false));
 assert.throws(()=>api.saveMemberGrade(id,'invalid',2,'win',never,always));
 let current=true;
 const task=api.refreshGrade(id,async()=>{
  current=false;return {data:{ok:true,progress:{grade:4,wins:2,losses:0,revision:5}}};
 },()=>current);
 assert.equal(await task,null);
 assert.deepEqual(api.myGrade(other),initial());
 await assert.rejects(api.refreshGrade(id,async()=>({data:{ok:true,progress:{grade:21}}}),always));
 assert.equal(api.myGrade(id).grade,4);
 assert.equal(await api.refreshGrade(id,never,()=>false),null);
 const recorded=await api.saveMemberGrade(id,randomUUID(),3,'win',async method=>{
  if(method==='get_janggi_grade')return {data:{ok:true,progress:api.myGrade(id)}};
  return {error:{message:'result_already_recorded'}};
 },always);
 assert.equal(recorded.counted,false);assert.equal(recorded.change,null);
 assert.equal(api.gradePending(id),false);
});

test('privacy mode continues in memory and reports that guest storage is unavailable',async t=>{
 storage(t);
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('denied')}});
 const api=await load();
 assert.equal(api.saveGuestGrade(4,'win').local,false);
 assert.deepEqual(api.myGrade(null),{grade:2,wins:0,losses:0,revision:1});
});
