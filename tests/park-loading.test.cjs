const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// The parent covers the iframe only until it is usable; returning to a cached
// Park does not reintroduce a loading delay.
{
  let inPark = true, created = 0, onMessage;
  const timers = [];
  const cover = { hidden: false }, compose = { hidden: false };
  const frame = { isConnected: true, dataset: {}, events: {},
    contentWindow: { location: new URL('https://fixture.test/park/'), postMessage() {}, OjjudaParkFull: { cardOpen: () => false, returnHome: () => true } },
    addEventListener(name, listener) { this.events[name] = listener; } };
  const slot = { replaceChildren(child) { assert.equal(child, frame); } };
  const panel = { hidden: false, isConnected: true,
    querySelector(selector) { return { '[data-park-loading]': cover, '.park-compose-fab': compose, '[data-park-app-slot]': slot }[selector] || null; },
    setAttribute() {}, removeAttribute() {} };
  const doc = { querySelector: selector => selector === '[data-park-app]' ? panel : null, querySelectorAll: () => [], createElement: () => { created++; return frame; },
    documentElement: { classList: { toggle() {} } }, addEventListener() {} };
  const scope = { document: doc, URL, Set, location: new URL('https://fixture.test/world.html?place=park'),
    setTimeout: (_, delay) => { timers.push(delay); return 1; }, clearTimeout() {}, addEventListener(type, listener) { if (type === 'message') onMessage = listener; } };
  scope.window = scope;
  vm.runInNewContext(read('park/world-park-notes.js'), scope);
  const app = { place: () => ({ id: inPark ? 'park' : 'arcade' }), userId: () => 'member-1',
    enter() {}, onFrameReady: () => () => {} };
  const controller = scope.OjjudaParkNotes.install(app);
  const markup = controller.markup();
  assert.equal((markup.match(/class="park-skeleton-card"/g) || []).length, 3);
  assert.match(markup, /data-park-loading role="status"/);
  controller.sync();
  assert.equal(created, 1);
  assert.deepEqual(timers, [], 'cold opening adds no minimum display timer');
  assert.equal(cover.hidden, false, 'slow iframe keeps the preview visible');
  assert.equal(compose.hidden, true, 'composer cannot cover the preview before the frame is ready');
  frame.contentWindow.location = new URL('https://fixture.test/');
  frame.events.load();
  assert.equal(cover.hidden, false, 'an initial empty iframe must not dismiss the preview');
  frame.contentWindow.location = new URL('https://fixture.test/park/');
  onMessage({ origin: scope.location.origin, source: frame.contentWindow, data: { type: 'ojjuda:park-ready' } });
  assert.equal(cover.hidden, true, 'Park readiness removes the preview immediately');
  assert.equal(compose.hidden, false);
  frame.events.load();
  assert.equal(cover.hidden, true, 'load cannot restore an already finished preview');
  inPark = false; controller.sync();
  assert.equal(panel.hidden, true);
  assert.deepEqual(timers, [60_000], 'only idle frame retirement uses a timer');
  inPark = true; controller.sync();
  assert.equal(created, 1, 'cached re-entry reuses the existing iframe');
  assert.equal(cover.hidden, true, 'cached re-entry has no artificial loader');
}

// The embedded feed shows three cards while its first query is pending; the
// existing feed renderer replaces them as soon as actual data or an error arrives.
{
  const source = read('note/preview.js');
  const from = source.indexOf('function showFeedLoading() {');
  const to = source.indexOf('\nfunction banner(', from);
  assert.ok(from > 0 && to > from);
  const calls = [];
  const list = { replaceChildren(...children) { calls.push(children); } };
  const node = (tag, className, value) => ({ tag, className, value, children: [],
    append(...children) { this.children.push(...children); }, setAttribute(name, value) { this[name] = value; } });
  const scope = { parkEmbedded: true, list, node, state() { throw new Error('embedded Park should use card placeholders'); } };
  vm.runInNewContext(source.slice(from, to) + '\nshowFeedLoading();', scope);
  const [status, ...cards] = calls.at(-1);
  assert.equal(status.role, 'status');
  assert.equal(cards.length, 3);
  assert.ok(cards.every(card => card.className === 'park-skeleton-card' && card['aria-hidden'] === 'true'));
  assert.match(source, /if \(!quiet\) \{ showFeedLoading\(\); banner\('카드를 불러오는 중'\); \}/);
  assert.equal((read('park/index.html').match(/class="park-skeleton-card"/g) || []).length, 3,
    'the initial HTML shows cards even before scripts initialize');
  assert.match(read('park/design.css'), /prefers-reduced-motion:reduce/);
}

console.log('PASS: Park preview during cold iframe and card fetch, immediate readiness, no cached re-entry delay and reduced-motion placeholders');

const { test } = require('node:test');
const { JSDOM } = require('jsdom');

for (const visitor of ['guest', 'anonymous session', 'member']) {
  test(`cold Park entry requests the first page once for ${visitor}`, async () => {
    const dom = new JSDOM(read('park/index.html'), {
      url: 'https://fixture.test/park/', runScripts: 'outside-only', pretendToBeVisual: true
    });
    try {
      const window = dom.window;
      window.scrollTo = () => {};
      window.matchMedia = () => ({ matches: false });
      const member = visitor === 'member';
      const session = visitor === 'guest' ? null : { user: { id: visitor, is_anonymous: !member } };
      const requested = [];
      const cards = Array.from({ length: 20 }, (_, index) => ({
        id: '12345678-1234-4123-8123-' + String(index + 1).padStart(12, '0'), kind: 'memo',
        body: '공원 이야기', background_key: String(10 + index), tags: [], created_at: '2026-11-10T00:00:00Z'
      }));
      let onAuth, intersect;
      const observed = new Set();
      window.IntersectionObserver = class {
        constructor(callback) { intersect = callback; }
        observe(photo) { observed.add(photo); }
        unobserve(photo) { observed.delete(photo); }
      };
      const client = {
        auth: {
          onAuthStateChange(callback) { onAuth = callback; },
          async getSession() { return { data: { session } }; }
        },
        rpc: async () => ({ data: {} }),
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
        schema: () => ({ rpc: async name => {
          name = name.replace(/^(list_cards|guest_card_feed)_page$/, '$1');
          if (name === 'list_cards' || name === 'guest_card_feed') {
            requested.push(name);
            return { data: cards };
          }
          return { data: name === 'get_note_state' ? {} : [] };
        } })
      };
      window.OJJUDA_CONFIG = { supabaseUrl: 'https://fixture.test', supabaseKey: 'test' };
      window.supabase = { createClient: () => client };
      let dateFormatters = 0;
      const NativeDateTimeFormat = window.Intl.DateTimeFormat;
      window.Intl.DateTimeFormat = class extends NativeDateTimeFormat {
        constructor(locale, options) {
          super(locale, options);
          if (locale === 'ko-KR' && options?.day === 'numeric') dateFormatters++;
        }
      };
      window.eval(read('note/preview.js'));
      if (member) {
        // Supabase can emit a provisional empty initial event while restoring
        // the persisted session on an Android app cold start.
        onAuth('INITIAL_SESSION', null);
        assert.equal(window.document.getElementById('park-guest-entry').hidden, true,
          'a not-yet-resolved member never sees the Park guest entrance');
      }
      onAuth('INITIAL_SESSION', session);
      const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));
      // Guest opening now waits for the actual initial Auth read rather than
      // starting work from a provisional null event.
      for (let attempt = 0; attempt < 20 && requested.length === 0; attempt++) await settle();
      const firstFeed = member ? 'list_cards' : 'guest_card_feed';
      assert.deepEqual(requested, [firstFeed]);
      const labels = [...window.document.querySelectorAll('#feed-list .card-meta small')];
      const expectedDate = new NativeDateTimeFormat('ko-KR', {
        month: 'numeric', day: 'numeric', hour:'2-digit', minute:'2-digit', timeZone:'Asia/Seoul'
      }).format(new Date(cards[0].created_at));
      assert.equal(labels.length, cards.length);
      assert.ok(labels.every(label => label.textContent === expectedDate));
      assert.equal(dateFormatters, 1, 'the first page shares one date formatter');
      const photos = [...window.document.querySelectorAll('#feed-list article .photo')];
      assert.equal(photos.length, 20);
      assert.equal(photos.filter(photo => photo.style.backgroundImage).length, 3);
      assert.equal(observed.size, 17);
      intersect([{ target: photos[3], isIntersecting: true }]);
      assert.match(photos[3].style.backgroundImage, /13\.jpg/);
      assert.equal(observed.has(photos[3]), false);
      onAuth('TOKEN_REFRESHED', session);
      await settle();
      assert.deepEqual(requested, [firstFeed]);
      onAuth('SIGNED_IN', { user: { id: 'another-member' } });
      await settle();
      assert.deepEqual(requested, [firstFeed, 'list_cards']);
    } finally {
      dom.window.close();
    }
  });
}

test('member tags share pending reads, retry in place and clear on account changes or sign-out', async () => {
  const dom = new JSDOM(read('park/index.html'), {
    url: 'https://fixture.test/park/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window, doc = w.document;
  try {
    w.scrollTo = () => {};
    w.matchMedia = () => ({ matches: false });
    let authChanged;
    const reads = [];
    const tags = {
      select() { return this; }, eq() { return this; }, not() { return this; }, order() { return this; },
      limit() { return new Promise(resolve => reads.push(resolve)); }
    };
    w.OJJUDA_CONFIG = { supabaseUrl: 'https://fixture.test', supabaseKey: 'test' };
    w.supabase = { createClient: () => ({
      auth: {
        onAuthStateChange(fn) { authChanged = fn; },
        getSession: async () => ({ data: { session: { user: { id: 'member-a' } } } })
      },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
      rpc: async () => ({ data: {} }),
      schema: () => ({ from: () => tags, rpc: async () => ({ data: [] }) })
    }) };
    w.eval(read('note/preview.js'));
    const tick = () => new Promise(resolve => w.setTimeout(resolve, 0));
    const tab = name => doc.querySelector('[data-sort="' + name + '"]').click();
    const chips = doc.querySelector('[aria-label="요즘 많이 쓰는 태그"]');
    await tick(); await tick();
    tab('tag'); tab('latest'); tab('tag');
    assert.equal(reads.length, 1, 'returning while the first lookup is pending shares it');
    reads[0]({ data: [{ tags: ['산책'] }] }); await tick();
    assert.match(chips.textContent, /#산책/);
    tab('latest'); tab('tag');
    assert.equal(reads.length, 1, 'completed results are reused for the same viewer');

    authChanged('SIGNED_IN', { user: { id: 'member-b' } });
    assert.equal(chips.childElementCount, 0);
    await tick();
    assert.ok(doc.querySelector('#note-tag-panel').hidden);
    assert.equal(reads.length, 1, 'switching accounts waits for the next tag visit');
    tab('tag');
    assert.equal(reads.length, 2);
    authChanged('SIGNED_OUT', null);
    await tick();
    assert.ok(doc.querySelector('#note-tag-panel').hidden);
    assert.equal(reads.length, 2, 'a guest cannot start a popular tag read');
    authChanged('SIGNED_IN', { user: { id: 'member-c' } });
    await tick();
    tab('tag');
    assert.equal(reads.length, 3);
    reads[2]({ error: { message: 'fixture network error' } }); await tick();
    const retry = chips.querySelector('button');
    assert.match(retry.textContent, /다시/);
    retry.click(); retry.click();
    assert.equal(reads.length, 4, 'repeated retries share the current request');
    reads[1]({ data: [{ tags: ['이전계정'] }] }); await tick();
    assert.doesNotMatch(chips.textContent, /이전계정/);
    reads[3]({ data: [{ tags: ['가을'] }] }); await tick();
    assert.match(chips.textContent, /#가을/);
    authChanged('TOKEN_REFRESHED', { user: { id: 'member-c' } });
    tab('latest');
    authChanged('SIGNED_IN', { user: { id: 'member-d' } }); await tick();
    assert.equal(reads.length, 4, 'a hidden panel does not fetch tags on account change');
    tab('tag');
    assert.equal(reads.length, 5);
    reads[4]({ data: [] }); await tick();
    assert.match(chips.textContent, /아직 태그가 달린 카드가 없어요/);
  } finally { dom.window.close(); }
});

test('a shared card starts before the feed and fetches reply backgrounds near the rail', async () => {
  const id = '12345678-1234-4123-8123-000000000001';
  const dom = new JSDOM(read('park/index.html'), {
    url: 'https://fixture.test/park/?card=' + id, runScripts: 'outside-only', pretendToBeVisual: true
  });
  const observers = [];
  try {
    const w = dom.window, doc = w.document, calls = [], watches = new Map();
    w.MutationObserver = class extends w.MutationObserver {
      constructor(callback) { super(callback); observers.push(this); }
    };
    w.scrollTo = () => {};
    w.matchMedia = () => ({ matches: false });
    doc.documentElement.setAttribute('data-park-webp', '');
    w.IntersectionObserver = class {
      constructor(callback, options) { this.root = options?.root; this.callback = callback; }
      observe(photo) { watches.set(photo, this); }
      unobserve(photo) { watches.delete(photo); }
    };
    const parent = { id, kind: 'memo', body: '원글', tags: [], background_key: '10', created_at: '2026-11-12T00:00:00Z' };
    const rows = Array.from({length: 30}, (_, i) => ({...parent, id: id.slice(0,-3) + String(i+2).padStart(3,'0'), kind: 'comment'}));
    let finishCard;
    let delayCard = false;
    let failCard = false;
    w.OJJUDA_CONFIG = { supabaseUrl: 'https://fixture.test', supabaseKey: 'test' };
    w.supabase = { createClient: () => ({
      auth: { onAuthStateChange(){}, getSession: async () => ({ data:{session:null} }) },
      schema: () => ({ rpc: async (name, args) => {
          name = name.replace(/^(list_cards|guest_card_feed)_page$/, '$1');
        if(name==='get_card') {
          calls.push(name);
          if (failCard) return {error: {message:'temporary test failure'}};
          if (delayCard) await new Promise(resolve => { finishCard = resolve; });
          return {data: parent};
        }
        if (name === 'guest_card_replies') {
          assert.equal(args.p_parent, parent.id);
          calls.push(name);
          return { data: rows };
        }
        if(name==='guest_card_feed') {calls.push(name);return {data:[parent]};}
        return {data:[]};
      } })
    }) };
    w.eval(read('note/preview.js') + '\n' + read('park/integration.js'));
    const settle = () => new Promise(resolve => w.setTimeout(resolve, 0));
    await settle(); await settle();
    assert.deepEqual(calls, ['get_card','guest_card_replies']);
    assert.equal(doc.querySelectorAll('#feed-list article').length, 0);
    const photos = [...doc.querySelectorAll('#reply-list .photo')];
    assert.equal(photos.length, 30);
    assert.equal(photos.filter(p=>p.querySelector('img.park-card-background')).length, 2);
    const observer = watches.get(photos[2]);
    assert.equal(observer.root, doc.querySelector('#reply-list'));
    observer.callback([{target: photos[2], isIntersecting:true}]);
    const img = photos[2].querySelector('img.park-card-background');
    assert.match(img.srcset,/480w, .*800w, .*1200w$/);
    img.dispatchEvent(new w.Event('error'));
    assert.equal(img.srcset,'');
    assert.match(img.src,/\/10\.jpg$/);
    await w.OjjudaParkFull.refresh();
    await settle();
    assert.deepEqual(calls, ['get_card','guest_card_replies','get_card','guest_card_replies'], 'detail refresh rechecks the card and replies without loading the hidden feed');

    delayCard = true;
    const pending = w.OjjudaParkFull.refresh();
    await settle();
    doc.querySelector('.back-button').click();
    await settle();
    assert.equal(doc.querySelector('#detail').hidden, true);
    assert.equal(calls.filter(name => name === 'guest_card_feed').length, 1);
    finishCard();
    await pending;
    await settle();
    delayCard = false;
    assert.deepEqual(calls.slice(-2), ['get_card','guest_card_feed'], 'late card data cannot re-open a detail or fetch replies after Back');
    assert.equal(doc.querySelectorAll('#feed-list article').length, 1);
    doc.querySelector('#feed-list article .photo').click();
    await settle();
    assert.equal(doc.querySelector('#detail').hidden,false);
    const feedRequests = () => calls.filter(name=>name==='guest_card_feed').length;
    await w.OjjudaParkFull.refresh();
    await settle();
    assert.equal(feedRequests(), 1, 'refresh reads the visible card without fetching the hidden feed');
    failCard = true;
    await w.OjjudaParkFull.refresh();
    const retry = doc.querySelector('#detail [data-retry-card]');
    assert.ok(retry, 'a temporary detail failure can be retried in place');
    failCard = false;
    const beforeRetry = calls.length;
    retry.click(); retry.click();
    await settle();
    assert.deepEqual(calls.slice(beforeRetry), ['get_card', 'guest_card_replies']);
    assert.equal(w.OjjudaParkFull.returnHome(),true);
    assert.equal(doc.querySelector('#detail').hidden,true);
    assert.equal(doc.querySelector('#feed').hidden,false);
    assert.equal(new URL(w.location.href).searchParams.has('card'),false);
    assert.equal(feedRequests(),2,'returning from several detail refreshes reads the updated feed once');
    doc.querySelector('[data-sort="popular"]').click();
    await settle();
    assert.equal(w.OjjudaParkFull.returnHome(),true);
    await settle();
    assert.equal(doc.querySelector('[data-sort="latest"]').getAttribute('aria-pressed'),'true');
    assert.equal(feedRequests(),4,'switching back from Popular loads the Latest feed once');
    doc.querySelector('#composer-backdrop').hidden=false;
    doc.querySelector('#compose-text').value='아직 작성 중인 카드';w.confirm=()=>false;
    assert.equal(w.OjjudaParkFull.returnHome(),false,'an unconfirmed draft blocks resetting the loaded frame');
    assert.equal(doc.querySelector('#composer-backdrop').hidden,false);
    await settle();
  } finally {
    for (const observer of observers) observer.disconnect();
    dom.window.close();
  }
});

test('returning from a reply restores the original feed button and reading position', async () => {
  const dom = new JSDOM(read('park/index.html'), {
    url: 'https://fixture.test/park/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window, doc = w.document;
  try {
    w.matchMedia = () => ({ matches: false });
    w.scrollTo = ({ top }) => { w.scrollY = top; };
    const id = index => '12345678-1234-4123-8123-' + String(index).padStart(12, '0');
    const root = { id: id(1), kind: 'memo', body: '공원', tags: [] };
    const reply = { ...root, id: id(2), kind: 'comment', parent_id: root.id };
    w.OJJUDA_CONFIG = { supabaseUrl: 'https://fixture.test', supabaseKey: 'test' };
    w.supabase = { createClient: () => ({
      auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: null } }) },
      schema: () => ({
        rpc: async (name, args) => {
          name = name.replace(/^(list_cards|guest_card_feed)_page$/, '$1');
          if (name === 'guest_card_feed') return { data: [root] };
          if (name === 'get_card') return { data: args.p_id === root.id ? root : reply };
          if (name === 'guest_card_replies' && args.p_parent === root.id) return { data: [reply] };
          return { data: [] };
        }
      })
    }) };
    w.eval(read('note/preview.js'));
    const settle = () => new Promise(resolve => w.setTimeout(resolve, 0));
    const back = async () => {
      const popped = new Promise(resolve => w.addEventListener('popstate', resolve, { once: true }));
      doc.querySelector('.back-button').click();
      await popped; await settle();
    };
    await settle(); await settle();
    for (const selector of ['.photo-open', '.card-actions [data-open]']) {
      const opener = doc.querySelector('#feed-list ' + selector);
      opener.focus();
      w.scrollTo({ top: 840 });
      opener.click(); await settle();
      assert.equal(w.scrollY, 0);
      doc.querySelector('#reply-list .photo-open').click(); await settle();
      await back();
      assert.equal(new URL(w.location.href).searchParams.get('card'), root.id);
      await back();
      assert.equal(doc.activeElement, opener);
      assert.equal(w.scrollY, 840);
    }
  } finally {
    dom.window.close();
  }
});

test('a stalled Park feed is aborted and a single automatic retry restores cards', async () => {
  const dom = new JSDOM(read('park/index.html'), {
    url: 'https://fixture.test/park/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window, doc = w.document;
  const nativeSetTimeout = w.setTimeout.bind(w);
  try {
    w.scrollTo = () => {};
    w.matchMedia = () => ({ matches: false });
    w.setTimeout = (fn, delay, ...args) => nativeSetTimeout(fn,
      delay === 18000 || delay === 1400 ? 15 : delay, ...args);
    let reads = 0, aborted = 0;
    const card = {
      id: '12345678-1234-4123-8123-000000000001', kind: 'memo',
      body: '다시 연결된 카드', background_key: '10', tags: [],
      created_at: '2026-11-22T06:00:00Z'
    };
    const client = {
      auth: {
        onAuthStateChange() {},
        getSession: async () => ({ data: { session: null } })
      },
      schema: () => ({
        rpc(name) {
          name = name.replace(/^(list_cards|guest_card_feed)_page$/, '$1');
          if (name !== 'guest_card_feed') return Promise.resolve({ data: [] });
          reads++;
          if (reads === 1) {
            return { abortSignal(signal) {
              return new Promise((resolve, reject) => signal.addEventListener('abort', () => {
                aborted++; reject(new Error('aborted'));
              }, { once: true }));
            } };
          }
          return { abortSignal: () => Promise.resolve({ data: [card] }) };
        }
      })
    };
    w.OJJUDA_CONFIG = { supabaseUrl: 'https://fixture.test', supabaseKey: 'test' };
    w.supabase = { createClient: () => client };
    w.eval(read('note/preview.js'));
    // Busy CI runners may delay both the retry and the rendered card.
    // Wait for both real results within two seconds without weakening assertions.
    const recoveryDeadline = Date.now() + 2000;
    while (Date.now() < recoveryDeadline &&
        (reads < 2 || !doc.querySelector('#feed-list [data-card-id="' + card.id + '"]'))) {
      await new Promise(resolve => nativeSetTimeout(resolve, 20));
    }
    assert.equal(aborted, 1, 'stalled network work is aborted at the deadline');
    assert.equal(reads, 2, 'one automatic recovery attempt runs after a timeout');
    assert.ok(doc.querySelector('#feed-list [data-card-id="' + card.id + '"]'),
      'the recovered response replaces the loading cards');
    assert.equal(doc.querySelector('#connection-status').hidden, true);
    assert.equal(doc.querySelector('[data-retry-feed]'), null);
  } finally {
    dom.window.close();
  }
});

test('a stalled initial auth session still opens the public Park feed', async () => {
  const dom = new JSDOM(read('park/index.html'), {
    url: 'https://fixture.test/park/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window, doc = w.document, nativeSetTimeout = w.setTimeout.bind(w);
  try {
    w.scrollTo = () => {};
    w.matchMedia = () => ({ matches: false });
    w.setTimeout = (fn, delay, ...args) => nativeSetTimeout(fn, delay === 8500 ? 15 : delay, ...args);
    let reads = 0;
    w.OJJUDA_CONFIG = { supabaseUrl: 'https://fixture.test', supabaseKey: 'test' };
    w.supabase = { createClient: () => ({
      auth: {
        onAuthStateChange() {},
        getSession: () => new Promise(() => {})
      },
      schema: () => ({
        rpc(name) {
          name = name.replace(/^(list_cards|guest_card_feed)_page$/, '$1');
          if (name === 'guest_card_feed') {
            reads++;
            return Promise.resolve({ data: [{
              id: '12345678-1234-4123-8123-000000000002', kind: 'memo',
              body: '공개 카드', tags: [], background_key: '10',
              created_at: '2026-11-22T06:00:00Z'
            }] });
          }
          return Promise.resolve({ data: [] });
        }
      })
    }) };
    w.eval(read('note/preview.js'));
    for (let attempt=0; attempt<40 && !doc.querySelector('#feed-list article'); attempt++) {
      await new Promise(resolve => nativeSetTimeout(resolve, 10));
    }
    assert.equal(reads, 1, 'authentication stalls must not block public feed access');
    assert.ok(doc.querySelector('#feed-list [data-card-id="12345678-1234-4123-8123-000000000002"]'));
  } finally {
    dom.window.close();
  }
});


test('Park paints its public cards before optional GPS and defers feature-only styles',()=>{
  const source=read('note/preview.js'), html=read('park/index.html');
  const start=source.indexOf('async function loadFeed('),end=source.indexOf('function locationErrorText(',start);
  assert.ok(start>=0&&end>start);
  const feedSource=source.slice(start,end);
  assert.ok(feedSource.indexOf('for (const card of data || []) {')>=0);
  assert.ok(feedSource.indexOf('for (const card of data || []) {')<feedSource.indexOf('const locateAfterPaint ='),
    'the card DOM is built before location acquisition starts');
  assert.match(feedSource,/requestAnimationFrame\(\(\) => requestAnimationFrame\(locateAfterPaint\)\)/,
    'allow the first cards to paint before checking GPS');
  const locateAt=feedSource.indexOf('const locateAfterPaint =');
  assert.ok(feedSource.indexOf('automaticParkFix()',locateAt)>locateAt,
    'the after-paint warm-up takes the shared Park entry fix');
  assert.doesNotMatch(feedSource,/permission === 'granted'/,
    'a phone that already allows GPS is not blocked by a prompt answer');
  const nearbyAt=feedSource.indexOf("feedSort === 'nearby' && !nearbyPosition && parkMember()");
  assert.ok(nearbyAt>=0&&feedSource.indexOf('automaticParkFix()',nearbyAt)>nearbyAt,
    'a stale 근처 fix is asked again before the member sees a button');
  for (const path of ['/note/map.css', '/note/composer-tools.css']) {
    assert.ok(!html.includes('href="' + path + '?'), path + ' loads when its feature opens');
  }
  for(const path of ['/note/notifications.css','/features/wallet/ju-charge.css','/features/account/settings-list.css']){
    const tag=html.split('\n').find(line=>line.includes('href="'+path+'?'));
    assert.ok(tag,'expected stylesheet '+path);
    assert.match(tag,/media="print" onload="this\.media='all'"/);
  }
  for(const path of ['/note/style.css','/note/features.css','/park/design.css']){
    const tag=html.split('\n').find(line=>line.includes('href="'+path+'?'));
    assert.ok(tag,'expected essential feed style '+path);
    assert.doesNotMatch(tag,/media="print"/,'feed styles must remain immediately available');
  }
});

test('a late brush renderer repaints the first card without repeating the feed query', async () => {
  const dom = new JSDOM(read('park/index.html'), {
    url: 'https://fixture.test/park/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window;
  try {
    w.scrollTo = () => {};
    w.matchMedia = () => ({ matches: false });
    let reads = 0;
    const card = { id: '12345678-1234-4123-8123-000000000001',
      kind: 'memo', body: '오늘의 붓글씨 카드', style: { font: 'calligraphy' },
      background_key: '10', tags: [], created_at: '2026-11-23T00:00:00Z' };
    w.OJJUDA_CONFIG = { supabaseUrl: 'https://fixture.test', supabaseKey: 'test' };
    w.supabase = { createClient: () => ({
      auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: null } }) },
      schema: () => ({ rpc: async name => {
          name = name.replace(/^(list_cards|guest_card_feed)_page$/, '$1');
        if (name === 'guest_card_feed') { reads++; return { data: [card] }; }
        return { data: [] };
      } })
    }) };
    w.eval(read('note/preview.js'));
    let canvas;
    for (let attempt = 0; attempt < 30; attempt++) {
      canvas = w.document.querySelector('#feed-list .park-ink-art');
      if (canvas) break;
      await new Promise(resolve => w.setTimeout(resolve, 0));
    }
    assert.ok(canvas, 'first ink card has its canvas before the large brush engine loads');
    assert.notEqual(canvas.dataset.inkReady, 'true');
    w.ParkCalligraphy = {
      render: canvas => canvas,
      inkBounds: () => ({ x: .1, y: .2, width: .8, height: .6 })
    };
    w.dispatchEvent(new w.Event('ojjuda:park-calligraphy-ready'));
    assert.equal(canvas.dataset.inkReady, 'true', 'late renderer restores the displayed original card');
    assert.equal(reads, 1, 'repainting does not re-request private or public card data');
  } finally { dom.window.close(); }
});

test('optional brush follows Park readiness and Agit does not preload the Park application', () => {
  const html = read('park/index.html'), host = read('park/world-park-notes.js');
  const ready = html.indexOf('/park/integration.js?'), brush = html.indexOf('/note/calligraphy.js?');
  const preview = html.indexOf('/note/preview.js?');
  assert.ok(preview >= 0 && ready > preview && brush > ready,
    'Park signals readiness before the optional brush runtime');
  // The Agit entry deliberately stopped warming Park in cc6beec so its first
  // screen does not compete with an unopened application's scripts and data.
  const idle = [], created = [], requests = [];
  const scope = { URL, location: new URL('https://fixture.test/world.html?tab=hub'),
    addEventListener() {}, requestIdleCallback(callback) { idle.push(callback); },
    fetch(url) { requests.push(url); return Promise.resolve({}); },
    document: { hidden: false, head: { append() {} }, addEventListener() {},
      createElement(tag) { created.push(tag); return {}; } } };
  scope.window = scope;
  vm.runInNewContext(host, scope);
  scope.OjjudaParkNotes.install({ place: () => ({ id: 'agit' }), userId: () => 'member' });
  for (const callback of idle) callback();
  assert.deepEqual(created, [], 'an unopened Park creates no prefetch links or iframe');
  assert.deepEqual(requests, [], 'an unopened Park requests no assets or member data');
});
