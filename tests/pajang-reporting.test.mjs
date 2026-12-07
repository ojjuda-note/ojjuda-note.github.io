import assert from 'node:assert/strict';
import test from 'node:test';
import {createReportSubmission,reportBody,reportError} from '../features/pajang/src/lib/reporting.mjs';

const receipt='a1000000-0000-4000-8000-000000000001';
const target={kind:'message',peer:'peer-profile',name:'상대',messageId:'message-id',body:'확인한 메시지',context:'2026-12-01T01:02:03.000Z'};
function fixture(){
  const state={current:true,session:{user:{id:'auth-member',is_anonymous:false},access_token:'member-token'},calls:[],read:null,send:null};
  const account={userId:'auth-member',isCurrent:()=>state.current,db:{
    auth:{getSession:async()=>{if(state.read)await state.read();return {data:{session:state.session},error:null};}},
    schema(schema){assert.equal(schema,'ojjuda_note');return {rpc(name,args){
      assert.equal(name,'submit_inquiry');const call={name,args,headers:{}};state.calls.push(call);
      return {setHeader(key,value){call.headers[key]=value;return (async()=>state.send?state.send(call):{data:receipt,error:null})();}};
    }};}
  }};
  return {state,account,submit:createReportSubmission(account,'my-profile',target)};
}

test('reports reuse the private inquiry RPC with the Auth token and distinct Pajang profile IDs',async()=>{
  const f=fixture();const saved=await f.submit({reason:'spam',detail:'금전 요구'});
  assert.equal(saved,receipt);assert.notEqual(saved,f.state.calls[0].args.p_request_id);
  assert.equal(f.state.calls.length,1);
  const call=f.state.calls[0];assert.equal(call.headers.Authorization,'Bearer member-token');
  assert.equal(call.args.p_app,'pajang');
  assert.match(call.args.p_body,/신고자 파장 프로필: my-profile/);
  assert.match(call.args.p_body,/대상 파장 프로필: peer-profile/);
  assert.match(call.args.p_body,/메시지 ID: message-id/);
  assert.match(call.args.p_body,/스팸·광고/);assert.match(call.args.p_body,/금전 요구/);
  assert.doesNotMatch(call.args.p_body,/member-token|auth-member/);
});

test('an uncertain retry keeps its request ID; edited report contents receive a separate ID',async()=>{
  const f=fixture();let first=true;
  f.state.send=call=>{if(first){first=false;throw Error('network');}return {data:call.args.p_request_id,error:null};};
  await assert.rejects(f.submit({reason:'spam',detail:'첫 내용'}),/network/);
  await f.submit({reason:'spam',detail:'첫 내용'});
  assert.equal(f.state.calls[0].args.p_request_id,f.state.calls[1].args.p_request_id);
  await f.submit({reason:'spam',detail:'수정한 내용'});
  assert.notEqual(f.state.calls[1].args.p_request_id,f.state.calls[2].args.p_request_id);
});

test('account switches and stale forms cannot submit another account’s report',async()=>{
  const f=fixture();f.state.read=()=>{f.state.current=false;};
  await assert.rejects(f.submit({reason:'abuse',detail:''}),/account_changed/);assert.equal(f.state.calls.length,0);
  const stale=fixture();await assert.rejects(stale.submit({reason:'abuse',detail:'',isCurrent:()=>false}),/account_changed/);
  assert.equal(stale.state.calls.length,0);
  const changed=fixture();changed.state.session.user.id='another-auth-member';
  await assert.rejects(changed.submit({reason:'abuse',detail:''}),/account_changed/);assert.equal(changed.state.calls.length,0);
});

test('an in-flight account switch retains the original token and suppresses success for the new account',async()=>{
  const f=fixture();f.state.send=call=>{f.state.current=false;f.state.session={user:{id:'other'},access_token:'other-token'};return {data:call.args.p_request_id,error:null};};
  await assert.rejects(f.submit({reason:'other',detail:''}),/account_changed/);
  assert.equal(f.state.calls[0].headers.Authorization,'Bearer member-token');
});

test('a failed, empty, or malformed receipt is never presented as accepted',async()=>{
  const f=fixture();f.state.send=()=>({data:null,error:{code:'22023'}});
  await assert.rejects(f.submit({reason:'other',detail:''}),error=>error.code==='22023');
  assert.match(reportError({code:'22023'}),/24시간.*3건/);
  f.state.send=()=>({data:null,error:null});
  await assert.rejects(f.submit({reason:'other',detail:''}),/report_unconfirmed/);
  f.state.send=()=>({data:'another-receipt',error:null});
  await assert.rejects(f.submit({reason:'other',detail:''}),/report_unconfirmed/);
});

test('all report kinds fit the existing 2,000-character limit without cutting emoji pairs',()=>{
  for(const kind of ['profile','answer','message']){
    const body=reportBody('me'.repeat(80),{...target,kind,peer:'peer'.repeat(80),name:'이름'.repeat(80),context:'시각'.repeat(140),question:'질문'.repeat(220),body:'🙂'.repeat(700)},'child-safety','가'.repeat(900));
    assert.ok(Array.from(body).length<=2000);assert.ok(!body.includes('\ufffd'));
    assert.match(body,/아동·청소년 성적 학대·착취/);
  }
  assert.throws(()=>reportBody('me',{...target,peer:'me'},'other',''),/invalid_report/);
  assert.throws(()=>reportBody('me',{...target,messageId:''},'other',''),/invalid_report/);
});

test('the report refers to the visible target snapshot even if a feed object changes later',async()=>{
  const f=fixture(),visible={...target};const submit=createReportSubmission(f.account,'my-profile',visible);
  visible.peer='unrelated-profile';visible.body='다른 내용';
  await submit({reason:'other',detail:''});
  assert.match(f.state.calls[0].args.p_body,/대상 파장 프로필: peer-profile/);
  assert.match(f.state.calls[0].args.p_body,/확인한 메시지/);
  assert.doesNotMatch(f.state.calls[0].args.p_body,/unrelated-profile/);
});
