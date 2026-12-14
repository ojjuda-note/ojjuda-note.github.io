const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const hub=require('../features/home/agit-hub.js');
const script=fs.readFileSync(require.resolve('../features/home/stack-week.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const result={week:'2026-12-07',players:3,place:2,top:20,best:15};
function fixture(t,query=''){
 const dom=new JSDOM(hub.markup({}, {},'2026-12-13',{weekly:true}),{url:'https://ojjuda.kr/world.html?'+query,runScripts:'outside-only'});
 const w=dom.window;
 t.after(()=>w.close());
 w.Date.now=()=>Date.parse('2026-12-13T23:59:59+09:00');
 w.eval(script);
 return {w,api:w.OjjudaStackWeek,get:s=>w.document.querySelector(s)};
}
test('only members outside community mode can enter',()=>{
 for(const option of [{guest:true},{communityOnly:true}]){
   assert.doesNotMatch(hub.markup({}, {},'2026-12-13',{weekly:true,...option}),/data-stack-week/);
 }
});
test('compare link, share only own best and expire at Monday KST',async t=>{
 const {w,api,get}=fixture(t,'stackWeek=2026-12-07&floors=16');
 let data=result,share;
 w.navigator.share=async x=>{share=x;};
 api.mount('member',()=>({data}),()=>true);await tick();
 assert.match(get('[data-week-target]').textContent,/2층 더/);
 assert.match(get('[data-week-best]').textContent,/15층 · 2위/);
 get('[data-week-share]').click();await tick();
 assert.equal(share.url,'https://ojjuda.kr/world.html?tab=hub&stackWeek=2026-12-07&floors=15');
 w.Date.now=()=>Date.parse('2026-12-14T00:00:00+09:00');
 data={week:'2026-12-14',best:0,place:null,players:0,top:0};
 get('[data-week-refresh]').click();await tick();
 assert.ok(get('[data-week-share]').hidden);
 assert.match(get('[data-week-target]').textContent,/지난 대회/);
});
test('stale responses, errors and forged scores cannot replace standings',async t=>{
 const {api,get}=fixture(t,'stackWeek=2026-12-07&floors=300&floors=400');
 let resolve;
 api.mount('first',()=>new Promise(r=>resolve=r),()=>true);await tick();
 api.mount('second',()=>({error:true}),()=>true);await tick();
 resolve({data:result});await tick();
 assert.match(get('[role=status]').textContent,/새로고침/);
 assert.ok(get('[data-week-share]').hidden);
 assert.doesNotMatch(get('[data-week-target]').textContent,/친구/);
});

test('only the current member and latest round can receive a weekly result',async t=>{
 const {api}=fixture(t,'stackWeek=2026-12-07&floors=12');
 let read=()=>({data:result}), resolve;
 api.mount('first',()=>read(),()=>true);await tick();
 api.begin('first');
 assert.equal(api.targetFor('first'),12);
 assert.equal(api.targetFor('second'),null);
 assert.equal(await api.standing('second'),'');
 read=()=>new Promise(r=>{resolve=r;});
 const late=api.standing('first');
 read=()=>({data:{...result,place:1,best:20}});
 assert.match(await api.standing('first'),/주간 1위/);
 resolve({data:result});assert.equal(await late,'');
 api.mount('second',()=>({data:result}),()=>true);await tick();
 assert.equal(await api.standing('first'),'');
});

test('a failed week reports the RPC reason and refresh makes a new request even with a warm cache',async t=>{
 const {w,api,get}=fixture(t);
 const warnings=[];
 w.console.warn=(...args)=>warnings.push(args);
 let reads=0;
 const read=()=>++reads===1?{error:{code:'42501',message:'helper_scope_denied'}}:{data:result};
 api.mount('member',read,()=>true);await tick();
 assert.match(get('[role=status]').textContent,/기록을 못 불러왔어요/);
 assert.deepEqual(warnings,[['agit_stack_week','42501','helper_scope_denied']]);
 get('[data-week-refresh]').click();await tick();
 assert.equal(get('[role=status]').textContent,'3명 참여 · 선두 20층');
 assert.equal(get('[data-week-best]').textContent,'15층 · 2위');
 assert.equal(get('[data-week-share]').hidden,false);
 get('[data-week-refresh]').click();await tick();
 assert.equal(reads,3);
});
