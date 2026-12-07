const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fixture,wait}=require('./pajang-today-fixture.cjs');

const row=(id,name,gender='female')=>({id,name,gender,region:'서울',interest:'book',avatarId:9,
  sent:false,received:false,choice:0,reason:'같이 산책하고 싶어요.',at:'2026-12-02T01:00:00Z'});
const page=(items,next=null)=>({day:'2026-11-30',slot:'pm',questionIndex:2,mine:{choice:0},items,total:3,next});
const settle=()=>new Promise(resolve=>setTimeout(resolve,30));
async function openFeed(f){
  await wait(()=>f.tabs().length>1);f.tabs()[1].click();
  await wait(()=>f.w.document.querySelector('#answers .history-more'));
  return ()=>[...f.w.document.querySelectorAll('#answers .choicecard:not(.mycard) .person strong')].map(node=>node.textContent);
}

test('a failed today question can be retried immediately without dismissing into an empty loader',async t=>{
  let first=true;
  const f=await fixture(t,{quiet:true,rpc(name){
    if(name==='pajang_balance_day'&&first){first=false;return {data:null,error:{message:'연결을 확인해 주세요.'}};}
  }});
  await wait(()=>f.w.document.querySelector('.balance-hero [role="alert"]'));
  const retry=f.w.document.querySelector('.balance-hero [role="alert"] button');
  assert.equal(retry.textContent,'다시 시도');retry.click();
  await wait(()=>f.w.document.querySelector('.balance-hero .balance-choice'));
  assert.equal(f.calls.filter(call=>call.name==='pajang_balance_day').length,2);
  assert.equal(f.w.document.querySelector('.balance-hero [role="alert"]'),null);
});

test('rapid more clicks issue one request and moving pages keep one card per member',async t=>{
  let complete;
  const a=row('person-a','첫 회원'),b=row('person-b','다음 회원');
  const f=await fixture(t,{hash:'#harmony',rpc(name,args){
    if(name!=='pajang_balance_feed')return;
    if(args.p_offset===0)return {data:page([a],24),error:null};
    return new Promise(resolve=>{complete=resolve;});
  }});
  const names=await openFeed(f),button=f.w.document.querySelector('#answers .history-more');
  button.click();button.click();
  await wait(()=>complete);await settle();
  assert.equal(f.calls.filter(call=>call.name==='pajang_balance_feed'&&call.args.p_offset===24).length,1);
  assert.equal(button.disabled,true,'pagination remains locked until the response settles');
  complete({data:page([a,b]),error:null});
  await wait(()=>names().includes('다음 회원'));
  assert.deepEqual(names(),['첫 회원','다음 회원']);
});

test('a late more result cannot append old-filter members after a gender change',async t=>{
  let complete;
  const f=await fixture(t,{hash:'#harmony',rpc(name,args){
    if(name!=='pajang_balance_feed')return;
    if(args.p_offset!==0)return new Promise(resolve=>{complete=resolve;});
    return {data:page([args.p_gender==='female'?row('fresh','새 조건 회원'):row('initial','첫 회원')],24),error:null};
  }});
  const names=await openFeed(f);
  f.w.document.querySelector('#answers .history-more').click();await wait(()=>complete);
  f.w.document.querySelector('#answers input[value="female"]').click();
  await wait(()=>names().includes('새 조건 회원'));
  complete({data:page([row('stale','이전 조건 회원','male')]),error:null});await settle();
  assert.deepEqual(names(),['새 조건 회원']);
  assert.equal(f.w.document.querySelector('#answers .history-more').disabled,false,
    'settling an obsolete request cannot change the current request state');
});

test('a failed more request retains the current page and can be retried',async t=>{
  let fail=true;
  const f=await fixture(t,{hash:'#harmony',rpc(name,args){
    if(name!=='pajang_balance_feed')return;
    if(args.p_offset===0)return {data:page([row('first','첫 회원')],24),error:null};
    if(fail){fail=false;return {data:null,error:{message:'잠시 연결이 끊겼어요.'}};}
    return {data:page([row('next','다음 회원')]),error:null};
  }});
  const names=await openFeed(f);
  f.w.document.querySelector('#answers .history-more').click();
  await wait(()=>f.w.document.querySelector('#answers [role="alert"]'));
  assert.deepEqual(names(),['첫 회원']);
  const more=f.w.document.querySelector('#answers .history-more');
  assert.equal(more.disabled,false);more.click();
  await wait(()=>names().length===2);
  assert.deepEqual(names(),['첫 회원','다음 회원']);
  assert.equal(f.w.document.querySelector('#answers [role="alert"]'),null);
});
