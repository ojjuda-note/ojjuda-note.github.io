const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const owner = '10000000-0000-4000-8000-000000000001';
const peer = '10000000-0000-4000-8000-000000000002';
const tick = () => new Promise(resolve => setTimeout(resolve,0));

async function fixture(t, app) {
  const dom = new JSDOM('<!doctype html><body>', {
    url:`https://fixture.test/${app}/`, runScripts:'outside-only'
  });
  t.after(() => dom.window.close());
  const w = dom.window, doc = w.document, sent = [];
  let helperCalls = 0;
  if (app === 'agit') {
    w.eval(read('shared/content/word-mask.js'));
    const shared = w.OjjudaWordMask;
    w.OjjudaWordMask = {...shared,maskedTextLength(value) {helperCalls++;return shared.maskedTextLength(value);}};
  }
  w.HTMLDialogElement.prototype.showModal = function() {this.open = true;};
  w.HTMLDialogElement.prototype.close = function() {this.open = false;};
  const client = {
    auth:{onAuthStateChange() {}},
    async rpc(name,args) {
      if (name === 'send_friend_message') {
        sent.push(args);
        return {data:{app,ok:true}};
      }
      assert.equal(name,'friend_message_thread');
      return {data:{app,peer_id:peer,nickname:'친구',can_send:true,
        has_legacy:false,items:[],has_more:false,next_cursor:null}};
    }
  };
  w.eval(read('features/friends/friend-messages.js'));
  const api = w.OjjudaFriendMessages.install({app,client,getUserId:() => owner});
  await api.open(peer);
  const input = doc.querySelector('.fm-input'), send = doc.querySelector('.fm-send');
  return {doc,input,send,sent,helperCalls:() => helperCalls,
    fill(value) {input.value = value;input.dispatchEvent(new w.Event('input'));},
    async submit() {
      doc.querySelector('.fm-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
      await tick();await tick();
    }
  };
}

for (const app of ['agit','park']) {
  test(`${app} can paste and send 1,000 saved masks without truncation`, async t => {
    const f = await fixture(t,app), body = '❤️❤️'.repeat(1000);
    assert.ok(f.input.maxLength >= body.length,'the native input must admit the whole first paste');
    f.fill(body);
    assert.equal(f.doc.querySelector('.fm-counter').textContent,'1,000 / 1,000');
    assert.equal(f.input.validity.valid,true);
    assert.equal(f.send.disabled,false);
    await f.submit();
    assert.equal(f.sent.length,1);
    assert.equal(f.sent[0].p_body,body);
    assert.equal(f.sent[0].p_app,app);
    assert.equal(f.input.value,'');
    if (app === 'agit') assert.ok(f.helperCalls()>0,'reuse the common word-mask length helper when present');
  });

  test(`${app} keeps the 1,000-code-point boundary for normal text, emoji and mixed masks`, async t => {
    const f = await fixture(t,app);
    for (const body of ['가'.repeat(1000),'a'.repeat(1000),'😀'.repeat(1000),'가'.repeat(999)+'❤️❤️']) {
      f.fill(body);
      assert.equal(f.doc.querySelector('.fm-counter').textContent,'1,000 / 1,000');
      assert.equal(f.send.disabled,false);
      assert.equal(f.input.validity.valid,true);
      const before = f.sent.length;
      await f.submit();
      assert.equal(f.sent.length,before+1);
      assert.equal(f.sent.at(-1).p_body,body);
    }
  });

  test(`${app} explains and blocks over-limit input while keeping the draft editable`, async t => {
    const f = await fixture(t,app);
    for (const body of ['가'.repeat(1001),'a'.repeat(1001),'😀'.repeat(1001),'❤️❤️'.repeat(1001),
      '가'.repeat(995)+'👨‍👩‍👧‍👦']) {
      f.fill(body);
      assert.equal(f.send.disabled,true);
      assert.equal(f.input.validity.valid,false);
      assert.match(f.doc.querySelector('.fm-status').textContent,/1,000자까지/);
      await f.submit();
      assert.equal(f.sent.length,0,'even a synthetic submit cannot bypass the limit');
      assert.equal(f.input.value,body,'length validation does not silently remove writing');
    }
    f.fill('❤️❤️');
    assert.equal(f.doc.querySelector('.fm-counter').textContent,'1 / 1,000');
    assert.equal(f.input.validity.valid,true);
    assert.equal(f.send.disabled,false);
    assert.doesNotMatch(f.doc.querySelector('.fm-status').textContent,/1,000자까지/);
  });
}
