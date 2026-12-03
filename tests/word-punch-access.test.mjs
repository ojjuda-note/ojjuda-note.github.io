import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccessController, validatePayload} from '../games/word-punch/gate.js';

const payload = {version:'1.0.0', revision:'20261203-word-punch-v10', html:'<main>게임 준비</main>', css:'body{margin:0}', program:'(()=>{})();'};
const member = (id = 'adult-a', anonymous = false) => ({user:{id,is_anonymous:anonymous},access_token:'token-' + id});
const deferred = () => {let resolve; const promise = new Promise(done => {resolve = done;}); return {promise,resolve};};
async function until(check) {for (let i=0;i<80&&!check();i++) await Promise.resolve(); assert.ok(check(), 'expected async checkpoint');}

function harness(options = {}) {
  let session = Object.hasOwn(options,'session') ? options.session : member();
  let visible = true, online = true, authListener, timerId = 0;
  const timers = new Map(), states = [], frames = [];
  const calls = {auth:0, age:0, program:0, unsubscribe:0, headers:[]};
  const db = {
    auth:{
      async getSession() {return {data:{session},error:null};},
      async getUser(token) {calls.auth++; assert.ok(token); return {data:{user:options.wrongUser ? member('different').user : session?.user},error:null};},
      onAuthStateChange(callback) {authListener=callback; return {data:{subscription:{unsubscribe(){calls.unsubscribe++;}}}};},
    },
    rpc(name) {
      assert.equal(name,'pajang_age_group'); calls.age++;
      const query = options.ageWait?.promise || Promise.resolve({data:Object.hasOwn(options,'age')?options.age:'adult',error:null});
      query.setHeader = (key,value) => {calls.headers.push([key,value]); return query;};
      query.abortSignal = signal => {assert.ok(signal instanceof AbortSignal); return query;};
      return query;
    },
    functions:{invoke(name, settings) {
      assert.equal(name,'word-punch-program'); assert.equal(settings.method,'POST');
      assert.ok(settings.signal instanceof AbortSignal); assert.match(settings.headers.Authorization,/^Bearer token-/);
      calls.program++;
      return options.programWait?.promise || Promise.resolve({data:options.payload || payload,error:null});
    }},
  };
  const controller = createAccessController({
    getClient:async()=>db,
    onState:state=>states.push(state),
    isVisible:()=>visible, isOnline:()=>online,
    setTimer(callback,delay) {const id=++timerId;timers.set(id,{callback,delay});return id;},
    clearTimer:id=>timers.delete(id),
    mount(value,{userId}) {
      assert.equal(value,payload); assert.equal(userId,session.user.id);
      const frame={shown:0,hidden:0,disposed:0,ready:options.frameWait?.promise || Promise.resolve(),
        show(){this.shown++;},hide(){this.hidden++;},dispose(){this.disposed++;}};
      frames.push(frame); return frame;
    },
  });
  return {controller,calls,frames,states,timers,
    switchTo(next) {session=next;authListener(next?'SIGNED_IN':'SIGNED_OUT',next);},
    visible(value) {visible=value;}, online(value) {online=value;},
    fire(delay) {const entry=[...timers].find(([,timer])=>timer.delay===delay);assert.ok(entry,'scheduled timer');timers.delete(entry[0]);entry[1].callback();},
  };
}

test('signed-out and anonymous sessions cannot request the age API or private program', async () => {
  for (const session of [null,member('guest',true)]) {
    const h=harness({session}); assert.equal(await h.controller.verify(),false);
    assert.equal(h.states.at(-1),'login'); assert.equal(h.calls.age,0); assert.equal(h.calls.program,0); assert.equal(h.frames.length,0);
    h.controller.destroy();
  }
});

test('underage, blocked, missing and unknown server results fail closed', async () => {
  for (const [age,state] of [['teen','underage'],['blocked','blocked'],[null,'unavailable'],['ADULT','unavailable'],[{},'unavailable']]) {
    const h=harness({age}); assert.equal(await h.controller.verify(),false);
    assert.equal(h.states.at(-1),state); assert.equal(h.calls.program,0); assert.equal(h.frames.length,0);
    h.controller.destroy();
  }
});

test('a different authenticated user cannot pass using the cached session', async () => {
  const h=harness({wrongUser:true}); assert.equal(await h.controller.verify(),false);
  assert.equal(h.states.at(-1),'login'); assert.equal(h.calls.age,0); assert.equal(h.calls.program,0);
  h.controller.destroy();
});

test('an adult is revalidated before mounting; periodic checks keep the same frame visible', async () => {
  const h=harness(); assert.equal(await h.controller.verify(),true);
  assert.equal(h.calls.auth,2); assert.equal(h.calls.program,1); assert.equal(h.frames.length,1); assert.equal(h.frames[0].shown,1);
  const stateCount=h.states.length;
  h.fire(55000); await until(()=>h.calls.age===2); await until(()=>h.timers.size===1&&[...h.timers.values()][0].delay===55000);
  assert.deepEqual(h.states.slice(stateCount),['ready']); assert.equal(h.frames[0].hidden,0); assert.equal(h.calls.program,1);
  h.controller.destroy(); assert.equal(h.frames[0].disposed,1); assert.equal(h.timers.size,0); assert.equal(h.calls.unsubscribe,1);
});

test('an account switch while the private payload is in flight discards the old response', async () => {
  const response=deferred(),h=harness({programWait:response}); const pending=h.controller.verify();
  await until(()=>h.calls.program===1); h.switchTo(member('adult-b'));
  response.resolve({data:payload,error:null}); assert.equal(await pending,false);
  assert.equal(h.frames.length,0); assert.equal(h.states.at(-1),'checking'); h.controller.destroy();
});

test('sign-out removes even a still-loading iframe and cannot reveal its late completion', async () => {
  const ready=deferred(),h=harness({frameWait:ready}); const pending=h.controller.verify();
  await until(()=>h.frames.length===1); h.switchTo(null);
  assert.equal(h.frames[0].disposed,1); assert.equal(h.states.at(-1),'login');
  ready.resolve(); assert.equal(await pending,false); assert.equal(h.frames[0].shown,0); h.controller.destroy();
});

test('hidden and offline states destroy the runtime; returning requires a fresh authorization', async () => {
  const h=harness(); await h.controller.verify(); h.visible(false); h.controller.suspend();
  assert.equal(h.frames[0].disposed,1); assert.equal(await h.controller.verify(),false); assert.equal(h.calls.program,1);
  h.visible(true); assert.equal(await h.controller.verify(),true); assert.equal(h.calls.program,2);
  h.online(false); h.controller.offline(); assert.equal(h.frames[1].disposed,1); assert.equal(h.states.at(-1),'unavailable');
  h.controller.destroy();
});

test('a stalled age lookup times out without ever requesting the private program', async () => {
  const response=deferred(),h=harness({ageWait:response}); const pending=h.controller.verify();
  await until(()=>h.calls.age===1); h.fire(15000); assert.equal(await pending,false);
  assert.equal(h.states.at(-1),'unavailable'); assert.equal(h.calls.program,0); assert.equal(h.frames.length,0);
  response.resolve({data:'adult',error:null}); await Promise.resolve(); assert.equal(h.calls.program,0); h.controller.destroy();
});

test('malformed payloads and body scripts are rejected, while compatible revisions are accepted', () => {
  assert.equal(validatePayload(payload),payload);
  assert.doesNotThrow(()=>validatePayload({...payload,version:'1.1.0',revision:'20261204-word-punch-next'}));
  for (const invalid of [null,{}, {...payload,program:''}, {...payload,version:'2.0.0'}, {...payload,html:'<script src="x"></script>'}, {...payload,css:'</style><script></script>'}]) {
    assert.throws(()=>validatePayload(invalid),{code:'unavailable'});
  }
});
