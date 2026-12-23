const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const preview = read('note/preview.js');
const authBoot = preview.lastIndexOf('\nif (client) {\n  client.auth.onAuthStateChange');
assert.ok(authBoot > 0);
const member = '12345678-1234-4123-8123-123456789abc';
const serverSnapshot = '2026-12-10T06:30:00.123456+00:00';
const id = number => '12345678-1234-4123-8123-' + String(number).padStart(12, '0');

function fixture(t, { guest = false, missingPage = false, clockSkew = false, pageError = null } = {}) {
  const dom = new JSDOM(read('park/index.html'), {
    url: 'https://fixture.test/park/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  t.after(() => dom.window.close());
  const w = dom.window, calls = [];
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollTo = () => {};
  w.matchMedia = () => ({ matches: false });
  w.console.warn = () => {};
  if (clockSkew) {
    const NativeDate = w.Date;
    w.Date = class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : ['2020-01-01T00:00:00Z'])); }
      static now() { return Date.parse('2020-01-01T00:00:00Z'); }
    };
  }
  const rows = Array.from({ length: 25 }, (_, index) => ({
    id: id(index + 1), kind: 'memo', body: '카드 ' + (index + 1), tags: [], background_key: '10',
    created_at: index === 24 ? '2026-12-10T06:20:00Z' : '2026-12-09T06:00:00Z',
    like_count: 100 - index, distance_m: index * 100
  }));
  const client = {
    schema: () => ({ rpc: async (name, args) => {
      calls.push({ name, args: JSON.parse(JSON.stringify(args)), requestedAt: Date.now() });
      const isPage = /_page$/.test(name);
      if (isPage && missingPage) return { error: { code: 'PGRST202', message: 'function missing' } };
      if (isPage && pageError) return { error: pageError };
      assert.ok(['list_cards_page', 'guest_card_feed_page', 'list_cards', 'guest_card_feed'].includes(name));
      const snapshot = args.p_cursor?.snapshot || serverSnapshot;
      const visible = rows.filter(card => Date.parse(card.created_at) <= Date.parse(snapshot));
      if (args.p_sort === 'nearby') visible.sort((a, b) => a.distance_m - b.distance_m);
      else visible.sort((a, b) => b.like_count - a.like_count);
      return { data: visible.slice(args.p_cursor?.offset || 0, (args.p_cursor?.offset || 0) + args.p_limit)
        .map(card => isPage ? { ...card, feed_snapshot: snapshot } : { ...card }) };
    } })
  };
  let support;
  w.OJJUDA_CONFIG = { supabaseUrl: 'https://fixture.test', supabaseKey: 'test' };
  w.supabase = { createClient: () => client };
  w.OjjudaLocation = { parkChoice: () => ({ enabled: true }), authorizePosition: async () => {} };
  w.OjjudaNoteSupport = { install: options => { support = options; } };
  const run = code => new vm.Script(code).runInContext(dom.getInternalVMContext());
  run(preview.slice(0, authBoot));
  run(`session = ${guest ? 'null' : JSON.stringify({ user: { id: member } })};
    authKnown = true; ready = true; parkViewVisible = () => false;
    updateComposer = () => {}; consumeInitialCard = () => {}; resumeGuestWriting = () => {};
    automaticParkFix = async () => null;`);
  return { w, doc: w.document, calls, rows, support, run,
    load: (sort, more = false) => run(`feedSort = ${JSON.stringify(sort)};
      nearbyPosition = ${sort === 'nearby' ? '{ latitude: 37, longitude: 127, capturedAt: Date.now() }' : 'null'};
      loadFeed(${more});`) };
}

for (const sort of ['popular', 'nearby']) test(`${sort}: newer cards outside page one remain visible with the server snapshot`, async t => {
  const f = fixture(t, { clockSkew: true });
  await f.load(sort);
  assert.equal(f.doc.querySelectorAll('#feed-list article[data-card-id]').length, 20);
  assert.equal(f.doc.querySelector(`[data-card-id="${id(25)}"]`), null);
  await f.load(sort, true);
  assert.equal(f.calls.length, 2);
  assert.ok(f.calls.every(call => call.name === 'list_cards_page'));
  assert.equal(f.calls[1].args.p_cursor.snapshot, serverSnapshot, 'keep microseconds and ignore the incorrect device clock');
  assert.equal(f.calls[1].args.p_cursor.offset, 20);
  assert.equal(f.doc.querySelectorAll('#feed-list article[data-card-id]').length, 25);
  assert.ok(f.doc.querySelector(`[data-card-id="${id(25)}"]`), 'the newer low-ranked card must not disappear');
});

test('guest Popular uses the page wrapper and preserves the server cutoff', async t => {
  const f = fixture(t, { guest: true, clockSkew: true });
  await f.load('popular'); await f.load('popular', true);
  assert.deepEqual(f.calls.map(call => call.name), ['guest_card_feed_page', 'guest_card_feed_page']);
  assert.equal(f.calls[1].args.p_cursor.snapshot, serverSnapshot);
  assert.equal(f.calls[1].args.p_lat, undefined);
  assert.ok(f.doc.querySelector(`[data-card-id="${id(25)}"]`));
});

test('an older API falls back only for a missing wrapper and keeps one request cutoff', async t => {
  const f = fixture(t, { missingPage: true });
  const before = Date.now();
  await f.load('popular');
  const after = Date.now();
  await f.load('popular', true);
  assert.deepEqual(f.calls.map(call => call.name), ['list_cards_page', 'list_cards', 'list_cards_page', 'list_cards']);
  const cutoff = f.calls[2].args.p_cursor.snapshot;
  assert.ok(Date.parse(cutoff) >= before && Date.parse(cutoff) <= after);
  assert.equal(f.calls[3].args.p_cursor.snapshot, cutoff);
  assert.notEqual(cutoff, f.rows[0].created_at, 'legacy fallback must not shrink to the oldest first-page cards');
});

test('a permission failure does not retry the less specific old endpoint', async t => {
  const f = fixture(t, { pageError: { code: '42501', message: 'permission denied' } });
  assert.equal(await f.load('popular'), false);
  assert.deepEqual(f.calls.map(call => call.name), ['list_cards_page']);
  assert.match(f.doc.querySelector('#feed-list').textContent, /불러오지 못했어요/);
});

test('the opening request cutoff is retained when its legacy result is consumed', async t => {
  const f = fixture(t);
  f.w.OjjudaParkOpening = { take: () => Promise.resolve({ data: f.rows.slice(0, 20), requestedAt: serverSnapshot }) };
  await f.load('latest'); await f.load('latest', true);
  assert.equal(f.calls.length, 1, 'the first page reuses the prepared response');
  assert.equal(f.calls[0].args.p_cursor.snapshot, serverSnapshot);
});

test('publishing keeps location, attachment and feed warnings together', async t => {
  const f = fixture(t);
  f.run('selectCollection = async () => false;');
  await f.run("showPublishedFeed('memo', ['19금'], true, true)");
  const message = f.doc.querySelector('.note-feature-message');
  for (const expected of ['카드를 올렸어요', '19금', '첨부 파일을 붙이지 못했어요', '위치는 함께 저장하지 못했어요', '목록을 불러오지 못했어요'])
    assert.ok(message.textContent.includes(expected), expected);
  assert.equal(f.run('flashTimer'), null, 'partial success must stay visible instead of disappearing as a normal success toast');
  f.run('selectCollection = async () => true;');
  await f.run("showPublishedFeed('memo', [], false, true)");
  assert.match(message.textContent, /위치는 함께 저장하지 못했어요/);
});

test('feedback records the version embedded in the running Park page', t => {
  const f = fixture(t);
  const meta = f.doc.querySelector('meta[name="ojjuda-app-version"]') || f.doc.head.appendChild(f.doc.createElement('meta'));
  meta.name = 'ojjuda-app-version'; meta.content = '9.8.7';
  assert.equal(f.support.getAppVersion(), '9.8.7');
  meta.content = '9.8.8';
  assert.equal(f.support.getAppVersion(), '9.8.8');
  meta.remove();
  assert.equal(f.support.getAppVersion(), '', 'a missing version must not invent an obsolete beta release');
});

test('like and bookmark refresh keep the visible distance only while Park location is enabled', async t => {
  const f = fixture(t);
  f.rows[0].distance_band = '2km';
  await f.load('nearby');
  const band = () => f.doc.querySelector('#feed-list article .meta-tail')?.textContent;
  assert.equal(band(), '2km');
  f.run(`noteState = {is_restricted:false};
    client.schema = () => ({from: table => {
      if(table === 'reactions') return {insert:async()=>({error:null})};
      const q = {select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{
        id:'${id(1)}',kind:'memo',body:'카드 1',tags:[],background_key:'10',is_liked:true,
        created_at:new Date().toISOString()
      }})};
      return q;
    }});`);
  await f.run(`toggleReaction('${id(1)}','like')`);
  assert.equal(f.run(`cache.get('${id(1)}').is_liked`), true);
  assert.equal(band(), '2km');
  await f.run(`toggleReaction('${id(1)}','bookmark')`);
  assert.equal(band(), '2km');
  f.w.OjjudaLocation.parkChoice = () => ({enabled:false});
  await f.run(`toggleReaction('${id(1)}','bookmark')`);
  assert.equal(band(), undefined);
});

test('a guest or anonymous visitor can reach login but never writes a reaction', async t => {
  const f=fixture(t,{guest:true});
  await f.load('latest');
  f.run("authKnown=true; window.loginTargets=[]; openParkLogin=id=>window.loginTargets.push(id); client.schema=()=>({from(){throw Error('guest wrote a reaction');}})");
  for (const identity of ["null","{user:{id:'guest',is_anonymous:true}}"]) {
    f.run('session='+identity+'; updateReactionButtons()');
    assert.equal(f.doc.querySelector('[data-reaction="like"]').disabled,false);
    await f.run(`toggleReaction('${id(1)}','like')`);
  }
  assert.deepEqual(Array.from(f.w.loginTargets),[id(1),id(1)]);
});

test('member like is painted immediately, deduplicated while pending and rolled back on error', async t => {
  const f=fixture(t);
  await f.load('latest');
  const selector=`[data-reaction="like"][data-card-id="${id(1)}"]`;
  const button=()=>f.doc.querySelector(selector), count=()=>Number(button().querySelector('.action-count').textContent);
  assert.equal(count(),100);
  f.run(`noteState={is_restricted:false}; window.writes=0;
    client.schema=()=>({from:()=>({insert:()=>{window.writes++;return new Promise(resolve=>window.finishReaction=resolve);}})});`);
  const pending=f.run(`toggleReaction('${id(1)}','like')`);
  assert.equal(count(),101);
  assert.equal(button().getAttribute('aria-pressed'),'true');
  assert.equal(button().disabled,true);
  await f.run(`toggleReaction('${id(1)}','like')`);
  assert.equal(f.w.writes,1);
  f.w.finishReaction({error:{message:'fixture write failure'}});
  await pending;
  assert.equal(count(),100);
  assert.equal(button().getAttribute('aria-pressed'),'false');
  assert.equal(button().disabled,false);
  assert.match(f.doc.querySelector('.note-feature-message').textContent,/확인하지 못했어요/);
});

test('Popular keeps the second page, card and snapshot through like and undo', async t => {
  const f = fixture(t);
  await f.load('popular');
  await f.load('popular', true);
  const target = id(22);
  const button = f.doc.querySelector(`[data-reaction="like"][data-card-id="${target}"]`);
  const pages = f.calls.length;
  const snapshot = f.run('feedSnapshot');
  f.run(`noteState={is_restricted:false};
    window.confirmed={...cache.get('${target}')};window.writes=0;
    const schema=client.schema;
    client.schema=()=>({...schema(),from:table=>{
      const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{...confirmed}}),
        insert:async()=>{writes++;confirmed.is_liked=true;confirmed.like_count+=2;return {error:null}},
        delete:()=>{writes++;confirmed.is_liked=false;confirmed.like_count--;return q}};
      return q;
    }});`);
  for (const [liked,count] of [[true,'81'],[false,'80']]) {
    const pending = f.run(`toggleReaction('${target}','like')`);
    assert.equal(button.getAttribute('aria-busy'),'true');
    await f.run(`toggleReaction('${target}','like')`);
    await pending;
    assert.equal(f.calls.length,pages);
    assert.equal(f.run('feedSnapshot'),snapshot);
    assert.equal(f.doc.querySelectorAll('#feed-list article[data-card-id]').length,25);
    assert.ok(button.isConnected);
    assert.equal(button.hasAttribute('aria-busy'),false);
    assert.equal(button.disabled,false);
    assert.equal(button.getAttribute('aria-pressed'),String(liked));
    assert.equal(button.querySelector('.action-count').textContent,count);
  }
  assert.equal(f.w.writes,2);
});

test('a failed reaction after location opt-out also clears cached bands',async t=>{
  const f=fixture(t);
  f.rows[0].distance_band='2km';
  await f.load('nearby');
  f.run(`noteState={is_restricted:false};client.schema=()=>({from:()=>({insert:()=>new Promise(resolve=>window.fail=resolve)})})`);
  const pending=f.run(`toggleReaction('${id(1)}','like')`);
  f.w.OjjudaLocation.parkChoice=()=>({enabled:false});
  f.w.fail({error:{message:'private error detail'}});
  await pending;
  assert.equal(f.run(`cache.get('${id(1)}').distance_band`),undefined);
  assert.equal(f.doc.querySelector('[data-park-distance]'),null);
  assert.doesNotMatch(f.doc.body.textContent,/private error detail/);
});
