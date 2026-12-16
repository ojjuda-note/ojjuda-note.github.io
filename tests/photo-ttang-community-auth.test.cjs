const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const html=fs.readFileSync(path.join(__dirname,'../games/photo-ttang.html'),'utf8');
const start=html.indexOf('const Comm={');
const end=html.indexOf('\nfunction loadScript(',start);
assert.ok(start>=0&&end>start,'read the actual game community connector');
const source=html.slice(start,end);

function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
function member(id){return {data:{user:{id,is_anonymous:false}},error:null};}
function client(getUser){return {from(){throw Error('this test must not query photo records');},auth:{getUser}};}
function fixture(initialClient=null){
  const parent={OjjudaPhotoTtangBridge:{client:initialClient}},progress=[];
  let allowed=true;
  const context={window:{parent},location:{search:''},URLSearchParams,mode:'menu',
    photoAllowed:()=>allowed,syncCommunityProgress:uid=>progress.push(uid),console:{warn(){}}};
  vm.createContext(context);
  const comm=vm.runInContext(source+'\nComm;',context);
  return {comm,context,parent,progress,setAllowed(value){allowed=value;},
    setClient(value){parent.OjjudaPhotoTtangBridge.client=value;}};
}

test('a missing parent client is retried when the authenticated bridge arrives',async()=>{
  const f=fixture();assert.equal(await f.comm.ready(),false);
  let calls=0;const current=client(async()=>{calls++;return member('member-a');});
  f.setClient(current);
  assert.equal(await f.comm.ready(),true);
  assert.equal(calls,1);assert.equal(f.comm.sb,current);assert.equal(f.comm.uid,'member-a');
});

test('a rejected identity request does not remain cached',async()=>{
  let calls=0;
  const f=fixture(client(async()=>{if(++calls===1)throw Error('temporary offline');return member('member-a');}));
  assert.equal(await f.comm.ready(),false);
  assert.equal(f.comm.sb,null);assert.equal(f.comm.uid,null);
  assert.equal(await f.comm.ready(),true);assert.equal(calls,2);assert.equal(f.comm.uid,'member-a');
});

test('an Auth error is not accepted as a member and a later successful retry recovers',async()=>{
  let calls=0;
  const f=fixture(client(async()=>++calls===1?{data:{user:null},error:{message:'temporary error'}}:member('member-a')));
  assert.equal(await f.comm.ready(),false);
  assert.equal(f.comm.sb,null);assert.equal(f.comm.uid,null);
  assert.equal(await f.comm.ready(),true);assert.equal(calls,2);
});

test('concurrent readiness checks share only the pending identity request',async()=>{
  const gate=deferred();let calls=0;
  const f=fixture(client(()=>{calls++;return gate.promise;}));
  const requests=[f.comm.ready(),f.comm.ready(),f.comm.ready()];
  assert.equal(calls,1);gate.resolve(member('member-a'));
  assert.deepEqual(await Promise.all(requests),[true,true,true]);
  assert.equal(calls,1);
  assert.equal(await f.comm.ready(),true);
  assert.equal(calls,2,'a completed check is refreshed rather than trusted forever');
});

test('a signed-out or anonymous user cannot keep the previous member connector',async()=>{
  for(const nextUser of [null,{id:'anonymous-user',is_anonymous:true}]){
    let result=member('member-a');
    const f=fixture(client(async()=>result));
    assert.equal(await f.comm.ready(),true);
    result={data:{user:nextUser},error:null};
    assert.equal(await f.comm.ready(),false);
    assert.equal(f.comm.sb,null);assert.equal(f.comm.uid,null);
    assert.equal(f.progress.at(-1),null,'community progress no longer belongs to the old account');
  }
});

test('an account change revalidates identity and replaces the community progress owner',async()=>{
  let result=member('member-a'),calls=0;
  const f=fixture(client(async()=>{calls++;return result;}));
  assert.equal(await f.comm.ready(),true);assert.equal(f.comm.uid,'member-a');
  result=member('member-b');
  assert.equal(await f.comm.ready(),true);
  assert.equal(calls,2);assert.equal(f.comm.uid,'member-b');
  assert.deepEqual(f.progress,['member-a','member-b']);
});

test('a parent access revocation blocks even a previously successful connection',async()=>{
  const f=fixture(client(async()=>member('member-a')));
  assert.equal(await f.comm.ready(),true);f.setAllowed(false);
  assert.equal(await f.comm.ready(),false);
  assert.equal(f.comm.sb,null);assert.equal(f.comm.uid,null);
});

test('late identity results cannot restore a revoked or disposed game',async()=>{
  for(const reason of ['revoked','disposed']){
    const gate=deferred(),f=fixture(client(()=>gate.promise));
    const pending=f.comm.ready();
    if(reason==='revoked')f.setAllowed(false);else f.context.mode='closed';
    gate.resolve(member('member-a'));
    assert.equal(await pending,false,reason);
    assert.equal(f.comm.sb,null);assert.equal(f.comm.uid,null);
    assert.equal(f.progress.includes('member-a'),false,'old photos must not be assigned to a closed game');
  }
});

test('a temporary missing bridge after a valid session clears stale state and permits recovery',async()=>{
  const first=client(async()=>member('member-a')),f=fixture(first);
  assert.equal(await f.comm.ready(),true);f.setClient(null);
  assert.equal(await f.comm.ready(),false);
  assert.equal(f.comm.sb,null);assert.equal(f.comm.uid,null);
  const second=client(async()=>member('member-b'));f.setClient(second);
  assert.equal(await f.comm.ready(),true);
  assert.equal(f.comm.sb,second);assert.equal(f.comm.uid,'member-b');
});
