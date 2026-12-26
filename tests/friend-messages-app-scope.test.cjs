const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../features/friends/friend-messages.js'), 'utf8');
const id = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const owner = id(1), peer = id(2);
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const defer = () => {let resolve; const promise = new Promise(done => {resolve = done;}); return {promise, resolve};};

function fixture(t, app, options = {}) {
  const dom = new JSDOM('<!doctype html><body>', {url:`https://fixture.test/${app}/`, runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window, doc = w.document, calls = [], alerts = [], reads = [], callbacks = [];
  let userId = owner, confirm = true;
  const messages = options.messages || ['agit', 'park', 'legacy'].map((scope, index) => ({
    id:id(10 + index), app:scope, sender_id:peer, recipient_id:owner,
    body:`${scope} 안에서 보낸 쪽지`, created_at:`2026-12-01T07:00:0${index}Z`
  }));
  const behavior = {};
  const client = {
    auth:{onAuthStateChange(callback) {callbacks.push(callback);}},
    async rpc(name, args) {
      calls.push({name, args:{...args}});
      if (behavior[name]) return behavior[name](args);
      if (name === 'friend_message_thread') return {data:{
        app:args.p_app, peer_id:args.p_peer, nickname:'친구', can_send:args.p_app !== 'legacy',
        has_legacy:messages.some(item => item.app === 'legacy'),
        items:messages.filter(item => item.app === args.p_app), has_more:false, next_cursor:null
      }};
      if (name === 'friend_message_target') {
        const message = messages.find(item => item.id === args.p_id && item.app === args.p_app);
        return message ? {data:{app:args.p_app,peer_id:peer,message_id:message.id}}
          : {error:{code:'42501',message:'friend_message_unavailable'}};
      }
      if (name === 'send_friend_message') {
        assert.notEqual(args.p_app, 'legacy');
        messages.push({id:id(20 + messages.length),app:args.p_app,sender_id:userId,
          recipient_id:args.p_recipient,body:args.p_body,created_at:'2026-12-01T08:00:00Z'});
        return {data:{app:args.p_app,ok:true}};
      }
      throw Error(`Unexpected RPC: ${name}`);
    }
  };
  w.HTMLDialogElement.prototype.showModal = function () {this.open = true;};
  w.HTMLDialogElement.prototype.close = function () {this.open = false;};
  w.confirm = () => confirm;
  w.alert = message => alerts.push(message);
  w.addEventListener('ojjuda:messages-read', event => reads.push(event.detail.app));
  w.eval(source);
  const install = nextApp => w.OjjudaFriendMessages.install({app:nextApp,client,getUserId:() => userId});
  const api = install(app);
  const input = () => doc.querySelector('.fm-input');
  const fill = value => {input().value = value; input().dispatchEvent(new w.Event('input'));};
  async function submit(value) {
    if (value !== undefined) fill(value);
    doc.querySelector('.fm-form').dispatchEvent(new w.Event('submit', {bubbles:true,cancelable:true}));
    await tick(); await tick();
  }
  return {w,doc,api,client,calls,alerts,reads,behavior,install,messages,input,fill,submit,
    bodies:() => [...doc.querySelectorAll('.fm-body')].map(item => item.textContent),
    confirm:value => {confirm = value;},
    async archive() {doc.querySelector('.fm-archive').click(); await tick(); await tick();},
    async changeUser(next) {userId = next; for (const callback of callbacks) callback('SIGNED_IN',next ? {user:{id:next}} : null); await tick();}
  };
}

test('a message dialog requires a fixed application and cannot be reused for another app', t => {
  const f = fixture(t, 'agit');
  assert.equal(f.install('agit'),f.api);
  for (const invalid of ['park','pajang','legacy',undefined]) assert.equal(f.install(invalid),undefined);
  assert.equal(f.doc.querySelectorAll('.fm-dialog').length,1);
  assert.equal(f.calls.length,0);
});

test('the same owner and friend read, open and send only inside their own application', async t => {
  for (const app of ['agit','park']) {
    const f = fixture(t,app);
    await f.api.open(peer);
    assert.deepEqual(f.bodies(),[`${app} 안에서 보낸 쪽지`]);
    assert.equal(f.doc.querySelector('.fm-form').hidden,false);
    f.api.close();
    await f.api.openMessage(id(app === 'agit' ? 10 : 11));
    await f.submit(`${app} 새 쪽지`);
    assert.deepEqual(f.bodies(),[`${app} 안에서 보낸 쪽지`,`${app} 새 쪽지`]);
    for (const call of f.calls) assert.equal(call.args.p_app,app,`${call.name} must name its application`);
    assert.ok(f.calls.some(call => call.name === 'friend_message_target'));
    assert.ok(f.calls.some(call => call.name === 'send_friend_message'));
    assert.ok(f.reads.every(value => value === app));
  }
});

test('legacy messages are explicit read-only history and never merge with an app conversation', async t => {
  const f = fixture(t,'park');
  await f.api.open(peer);
  assert.equal(f.doc.querySelector('.fm-archive').hidden,false);
  await f.archive();
  assert.deepEqual(f.bodies(),['legacy 안에서 보낸 쪽지']);
  assert.equal(f.doc.querySelector('.fm-form').hidden,true);
  assert.equal(f.input().disabled,true);
  assert.equal(f.doc.querySelector('.fm-archive').textContent,'오쭈다 마음 쪽지로 돌아가기');
  assert.match(f.doc.querySelector('.fm-status').textContent,/읽기만/);
  await f.submit('전송되면 안 됨');
  assert.equal(f.calls.filter(call => call.name === 'send_friend_message').length,0);
  f.fill(''); await f.archive();
  assert.deepEqual(f.bodies(),['park 안에서 보낸 쪽지']);
  assert.equal(f.doc.querySelector('.fm-form').hidden,false);
  assert.deepEqual(f.reads,['park','legacy','park']);
  assert.equal(f.messages.length,3,'reading the history changes no stored messages');
});

test('no legacy archive entry is shown without history and leaving a draft requires confirmation', async t => {
  const empty = fixture(t,'agit',{messages:[]}); await empty.api.open(peer);
  assert.equal(empty.doc.querySelector('.fm-archive').hidden,true);
  const f = fixture(t,'park'); await f.api.open(peer);
  f.fill('아직 작성 중'); f.confirm(false); await f.archive();
  assert.equal(f.input().value,'아직 작성 중');
  assert.deepEqual(f.bodies(),['park 안에서 보낸 쪽지']);
  f.confirm(true); await f.archive();
  assert.equal(f.input().value,'');
  assert.deepEqual(f.bodies(),['legacy 안에서 보낸 쪽지']);
});

test('unscoped or mixed-app responses display no messages and never fall back to an unscoped RPC', async t => {
  for (const mode of ['missing','wrong','mixed','old-server','message_app_required','invalid_message_app']) {
    const f = fixture(t,'park');
    f.behavior.friend_message_thread = async args => mode === 'old-server'
      ? {error:{code:'PGRST202',message:'missing scoped RPC'}}
      : ['message_app_required','invalid_message_app'].includes(mode) ? {error:{code:'22023',message:mode}}
      : {data:{app:mode === 'missing' ? undefined : mode === 'wrong' ? 'agit' : args.p_app,
        peer_id:peer,can_send:true,items:[{...f.messages[0],app:'agit'}]}};
    await f.api.open(peer);
    assert.deepEqual(f.bodies(),[]);
    assert.equal(f.doc.querySelector('.fm-send').disabled,true);
    assert.equal(f.calls.length,1);
    assert.equal(f.calls[0].args.p_app,'park');
    assert.deepEqual(f.reads,[]);
    if (mode !== 'old-server') assert.match(f.doc.querySelector('.fm-status').textContent,/새로고침/);
  }
});

test('a notification target from another app cannot replace the current conversation', async t => {
  const f = fixture(t,'park'); await f.api.open(peer);
  f.behavior.friend_message_target = async () => ({data:{app:'agit',peer_id:peer,message_id:id(10)}});
  assert.equal(await f.api.openMessage(id(10)),false);
  assert.deepEqual(f.bodies(),['park 안에서 보낸 쪽지']);
  assert.equal(f.alerts.length,1);
  assert.equal(f.calls.filter(call => call.name === 'friend_message_thread').length,1);
  assert.equal(f.calls.at(-1).args.p_app,'park');
  await f.submit('현재 공원에서 답장');
  assert.ok(f.bodies().includes('현재 공원에서 답장'));
});

test('opening notifications from legacy history still uses the app of this window', async t => {
  const f = fixture(t,'park'); await f.api.open(peer); await f.archive();
  await f.api.openMessage(id(11));
  assert.deepEqual(f.bodies(),['park 안에서 보낸 쪽지']);
  assert.equal(f.doc.querySelector('.fm-form').hidden,false);
  assert.equal(f.calls.find(call => call.name === 'friend_message_target').args.p_app,'park');
});

test('a retry retains the request ID and application after an uncertain send', async t => {
  const f = fixture(t,'agit'); await f.api.open(peer);
  let first = true;
  f.behavior.send_friend_message = async args => {
    if (first) {first = false; return {error:{message:'temporary connection loss'}};}
    return {data:{app:args.p_app,ok:true}};
  };
  await f.submit('한 번만 보내기');
  assert.equal(f.input().value,'한 번만 보내기');
  await f.submit();
  const sends = f.calls.filter(call => call.name === 'send_friend_message');
  assert.equal(sends.length,2);
  assert.equal(sends[0].args.p_request,sends[1].args.p_request);
  assert.ok(sends.every(call => call.args.p_app === 'agit'));
  assert.equal(f.input().value,'');
});

test('late thread and notification responses cannot reopen a previous account', async t => {
  const f = fixture(t,'park'), heldThread = defer();
  f.behavior.friend_message_thread = () => heldThread.promise;
  const opening = f.api.open(peer);
  await f.changeUser(id(3));
  heldThread.resolve({data:{app:'park',peer_id:peer,can_send:true,items:[f.messages[1]]}});
  await opening;
  assert.equal(f.api.isOpen(),false); assert.deepEqual(f.bodies(),[]);
  const heldTarget = defer(); f.behavior.friend_message_target = () => heldTarget.promise;
  const target = f.api.openMessage(id(11)); await f.changeUser(id(4));
  heldTarget.resolve({data:{app:'park',peer_id:peer,message_id:id(11)}});
  assert.equal(await target,false); assert.equal(f.api.isOpen(),false);
});

test('a failed notification lookup cannot strand an in-flight send', async t => {
  const f = fixture(t,'park'), sending = defer(); await f.api.open(peer);
  f.behavior.send_friend_message = () => sending.promise;
  await f.submit('보내는 중인 쪽지');
  assert.equal(f.doc.querySelector('.fm-send').textContent,'보내는 중…');
  assert.equal(await f.api.openMessage(id(10)),false);
  sending.resolve({data:{app:'park',ok:true}}); await tick(); await tick();
  assert.equal(f.input().value,'');
  assert.equal(f.doc.querySelector('.fm-send').textContent,'보내기');
});
