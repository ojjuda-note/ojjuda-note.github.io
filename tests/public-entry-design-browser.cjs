// Public files and real UI renderers; every account and network response stays in this fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const origin = 'https://public-entry.test';
const proof = process.env.PUBLIC_ENTRY_PROOF_DIR || path.join(__dirname, 'artifacts/pajang-discovery/entrances');
fs.mkdirSync(proof, { recursive: true });

// Use the existing world-design test's bootstrap seam, keeping the production
// shell, styles, main renderers and navigation. Individual games are outside this test.
function agitDocument() {
  let html = read('world.html')
    .replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g, '')
    .replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";', 'const screwGame={};');
  const helpers = [
    'shared/auth/invite-referral.js',
    'shared/share/page-share.js',
    'features/home/agit-hub.js', 'features/home/agit-welcome.js', 'features/home/agit-sky.js', 'app/world/world-group-tab.js',
    'park/world-park-notes.js', 'app/world/world-themes.js',
    'shared/games/world-game-rankings.js', 'shared/games/world-game-assets.js',
    'features/arcade/arcade-rooms.js'
  ].map(read).join('\n') + '\n' + read('app/world/world-navigation.js').split('/* World-only ambient audio;')[0];
  html = html.replace('</head>', () => `<script>${helpers}</script></head>`);
  const boot = html.indexOf('j1(()=>H());gm(');
  assert.ok(boot > 0, 'World exposes its existing startup seam');
  const end = html.indexOf('</script>', boot);
  assert.ok(end > boot);
  return html.slice(0, boot) + `
    $.me.nick='구경하는 이웃';$.me.bio='';$.coins=0;S=window.entryFixture.client;
    const entryParams=new URL(location.href).searchParams,parkEntry=entryParams.get('place')==='park';
    g.tab=parkEntry?'place':entryParams.get('tab')==='my'?'my':'group';g.place=parkEntry?{id:'park',ch:1,count:0,log:[]}:null;
    D.online=false;D.parkGuest=true;D.user=null;gm(()=>{});if(parkEntry)H();else sr.tab({tab:entryParams.get('tab')||'group'});
    window.entryWorld={
      member(value){entryFixture.setMember(value);D.online=value;D.parkGuest=!value;D.user=entryFixture.session?.user||null;$.coins=value?129447:0;H();},
      welcome(){OjjudaAgitWelcome.preview('join-benefits');}
    };
  ` + html.slice(end);
}

function installAccountFixture() {
  const member = new URL(location.href).searchParams.get('member') === '1';
  const user = { id: '00000000-0000-4000-8000-000000000001', email: 'entrance@example.invalid',
    is_anonymous: false, user_metadata: { nickname: '테스트 이웃' } };
  const callbacks = new Set();
  const state = window.entryFixture = { session: member ? { user, access_token: 'fixture-token' } : null,
    calls: [], logins: [], downloads: [], shares: [] };
  Object.defineProperty(navigator, 'share', { configurable: true, value: async payload => {
    state.shares.push({ ...payload });
  } });
  const result = data => {
    const promise = Promise.resolve({ data, error: null });
    promise.abortSignal = promise.setHeader = () => promise;
    return promise;
  };
  const query = table => {
    const q = { then(resolve, reject) { return result([]).then(resolve, reject); },
      maybeSingle: () => result(table === 'user_private' ? { coins: 0 } : table === 'profiles' ? {id:user.id,nickname:user.user_metadata.nickname} : null), single: () => result(null) };
    for (const name of ['select', 'eq', 'neq', 'is', 'in', 'or', 'order', 'limit', 'range', 'gte', 'lte', 'gt', 'lt', 'abortSignal']) q[name] = () => q;
    return q;
  };
  const cards = Array.from({ length: 6 }, (_, i) => ({
    id: '12345678-1234-4123-8123-' + String(i + 1).padStart(12, '0'),
    kind: 'memo', body: ['느리게 걸어도 괜찮은 하루.', '오늘 만난 작은 다정함.', '잠깐 쉬어가는 마음.'][i % 3],
    background_key: String(10 + i), tags: [], created_at: '2026-11-19T01:00:00Z'
  }));
  const reply = { ...cards[1], kind:'comment', parent_id:cards[0].id, body:'답글 알림으로 열린 카드' };
  const notice = { id:'note:'+reply.id, source:'note', origin_app:'park', kind:'reply', card_id:reply.id, created_at:reply.created_at };
  const client = state.client = {
    auth: {
      getSession: async () => ({ data: { session: state.session }, error: null }),
      getUser: async () => ({ data: { user: state.session?.user || null }, error: null }),
      onAuthStateChange(callback) { callbacks.add(callback); return { data: { subscription: { unsubscribe() { callbacks.delete(callback); } } } }; },
      async signInWithPassword(args) { state.logins.push(args); state.session = { user, access_token: 'fixture-token' }; return { data: { session: state.session, user }, error: null }; },
      async signUp() { return { data: { user, session: null }, error: null }; },
      async signOut() { state.setMember(false); return { error: null }; }
    },
    from: query,
    schema() { return client; },
    rpc(name, args) {
      state.calls.push({ name, args });
      if (name === 'group_home_sorted') return result({ rooms: [], directory: [], invitations: [] });
      if (name === 'list_cards' || name === 'guest_card_feed') return result(cards);
      if (name === 'get_note_state') return result({});
      if (name === 'get_card') return result(args.p_id===reply.id ? reply : null);
      const app = args?.p_app;
      const unread = state.checkReply && app === 'park' ? 1 : 0;
      if (name === 'app_notification_summary') return result({ app, notifications:unread, retention:0 });
      if (name === 'list_app_notifications') return result({ app, items:unread ? [notice] : [], unread_count:unread, as_of:notice.created_at, has_more:false, next_cursor:null });
      if (name === 'mark_app_notifications_read_state') return result({ app, changed:unread, shared:false });
      if (name === 'beta_charge_status') return result({ ok: true, enabled: true, coins: 0, left: 5, limit: 5 });
      if (name === 'mask_banned') return result(args.t);
      if (name === 'resolve_signup_referrer') return result([{ id: args.p_ref, nickname: '초대한이웃' }]);
      if (name === 'ensure_member_for_note') return result(true);
      if (name === 'pajang_member') {
        if (new URL(location.href).searchParams.has('blocked')) return Promise.resolve({ data: null, error: { code: '42501' } });
        if (args.p_action === 'state') return Promise.resolve({ data: null, error: { code: '42501', message: '먼저 파장에 참여해 주세요.' } });
        return result({ joined: false, body: '', nickname: '테스트 이웃',
          day: '2026-11-19', slot: 'am', nextAt: '2099-11-19T09:00:00Z', locationEnabled: false,
          question: { id: 'entry-fixture', q: ['오늘 나누고 싶은', '작은 이야기는 무엇인가요?'], answers: [] } });
      }
      return result([]);
    },
    functions: { invoke: async () => ({ data: { bucket: 'fixture', files: { 'station.js': '0'.repeat(64) } }, error: null }) },
    storage: { from: () => ({
      download: async file => { state.downloads.push(file); return { data: null, error: { message: 'No private bundle in the entrance fixture' } }; },
      getPublicUrl: file => ({ data: { publicUrl: location.origin + '/' + file } }),
      createSignedUrls: async () => ({ data: [], error: null }),
      createSignedUrl: async () => ({ data: null, error: null })
    }) },
    channel() { const channel = { on: () => channel, subscribe: () => channel, unsubscribe() {} }; return channel; },
    removeChannel: async () => {}
  };
  state.setMember = value => {
    state.session = value ? { user, access_token: 'fixture-token' } : null;
    for (const callback of callbacks) callback(value ? 'SIGNED_IN' : 'SIGNED_OUT', state.session);
  };
  window.OJJUDA_CONFIG = { supabaseUrl: location.origin, supabaseKey: 'fixture-key' };
  window.supabase = { createClient: () => client };
  window.ojjudaSupabase = client;
  window.OjjudaGetClient = async () => client;
}

const spaces = [
  { id: 'agit', url: '/world.html?tab=hub', selector: '#world-group-tab .directory-swipe-tip', title: '그룹 목록', next: 'world',
    login: '#agit-settings-login', signup: '#agit-settings-signup' },
  { id: 'park', url: '/park/', selector: '#park-guest-entry', title: '오쭈다 마음', next: 'note',
    login: '#park-guest-entry a[href*="auth=login"]', signup: '#park-guest-entry a[href*="auth=signup"]' },
  { id: 'pajang', url: '/features/pajang/', selector: '#gate > .pajang-invitation', title: '오늘의 한마디.', next: 'pajang',
    login: '.pajang-invitation a[href*="auth=login"]', signup: '.pajang-invitation a[href*="auth=signup"]' }
];

async function fits(page, label, selectors = []) {
  const layout = await page.evaluate(selectors => ({
    width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    controls: selectors.flatMap(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => {
      const box = node.getBoundingClientRect();
      return { selector, left: box.left, right: box.right, width: box.width, height: box.height };
    }))
  }), selectors);
  assert.ok(layout.scrollWidth <= layout.width + 1, `${label}: document overflows (${JSON.stringify(layout)})`);
  for (const box of layout.controls) {
    assert.ok(box.left >= -1 && box.right <= layout.width + 1, `${label}: clipped control ${JSON.stringify(box)}`);
    assert.ok(box.width >= 44 && box.height >= 44, `${label}: small account target ${JSON.stringify(box)}`);
  }
}

// Take the baseline first so nested labels double once, as with larger system text.
async function doubleText(page, rootSelector) {
  await page.locator(rootSelector).evaluate(root => {
    const elements = [root, ...root.querySelectorAll('*')].filter(node => node.getClientRects().length);
    const sizes = elements.map(node => parseFloat(getComputedStyle(node).fontSize));
    elements.forEach((node, i) => node.style.setProperty('font-size', sizes[i] * 2 + 'px', 'important'));
  });
}

async function mainInvitation(page, service, label, share = true) {
  const names = { agit: '그룹', arcade: '오락실', park: '오쭈다 마음', pajang: '오쭈다 소개팅' };
  const paths = { agit: '/groups/', arcade: '/world.html?tab=arcade', park: '/park/', pajang: '/features/pajang/' };
  const button = page.locator('.ojjuda-service-actions .ojjuda-service-invite:visible');
  assert.equal(await button.count(), 1, `${label}: exactly one visible main invitation`);
  assert.equal(await button.getAttribute('data-share-page'), service === 'agit' ? 'groups' : service, `${label}: invitation matches the current service`);
  assert.equal(await button.innerText(), '초대');
  assert.equal(await button.getAttribute('aria-label'), names[service] + ' 초대 링크 공유');
  const layout = await button.evaluate(invite => {
    const rect = node => { const { left, right, top, bottom, width, height } = node.getBoundingClientRect(); return { left, right, top, bottom, width, height }; };
    const visible = node => node && node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
    const actions = invite.closest('.ojjuda-service-actions');
    const brands = [...document.querySelectorAll('.ojjuda-service-brand')].filter(visible);
    const controls = [invite, actions.querySelector('[data-notifications-open]'), actions.querySelector('.ojjuda-service-balance')];
    const navigation = [...document.querySelectorAll('.sidenav,.station-nav')].filter(visible);
    const label = invite.querySelector('span') || invite;
    const range = document.createRange(); range.selectNodeContents(label);
    const text = range.getBoundingClientRect();
    return { width: innerWidth, scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      controls: controls.map(node => ({ visible: !!visible(node), box: node ? rect(node) : null })),
      regions: [...brands, actions, ...navigation].map(rect),
      brandCount: brands.length, text: { left: text.left, right: text.right, width: text.width, height: text.height } };
  });
  assert.equal(layout.brandCount, 1, `${label}: the main brand remains visible`);
  assert.ok(layout.scrollWidth <= layout.width + 1, `${label}: no document overflow ${JSON.stringify(layout)}`);
  assert.ok(layout.controls.every(control => control.visible), `${label}: invitation, notifications and wallet remain visible`);
  const bounds = [...layout.regions, ...layout.controls.map(control => control.box)];
  assert.ok(bounds.every(box => box.width > 0 && box.height > 0 && box.left >= -1 && box.right <= layout.width + 1), `${label}: header stays in the viewport ${JSON.stringify(layout)}`);
  const invite = layout.controls[0].box;
  assert.ok(layout.text.width > 5 && layout.text.height > 5 && layout.text.left >= invite.left - 1 && layout.text.right <= invite.right + 1, `${label}: invitation text is not clipped`);
  const overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  for (const boxes of [layout.regions, layout.controls.map(control => control.box)]) {
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++)
      assert.equal(overlaps(boxes[i], boxes[j]), false, `${label}: header elements overlap ${JSON.stringify(layout)}`);
  }
  if (share) {
    assert.equal(await page.evaluate(() => window.OjjudaInvite?.ready()), true, `${label}: invitation account is ready`);
    const before = await page.evaluate(() => entryFixture.shares.length);
    await button.click();
    await page.waitForFunction(count => entryFixture.shares.length === count + 1, before);
    const payload = await page.evaluate(() => entryFixture.shares.at(-1));
    const sender = await page.evaluate(() => entryFixture.session?.user?.id || null);
    const expected = new URL(paths[service], origin);
    if (sender) expected.searchParams.set('ref', sender);
    assert.equal(payload.url, expected.href, `${label}: actual main button shares only its public route and current sender`);
    assert.match(payload.title, new RegExp(names[service]));
  }
}

async function settled(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function openGuestSettings(page) {
  await page.locator(':is(.bottomnav,.sidenav):visible [data-tab=my]').click();
  await page.locator('#agit-settings-login').waitFor();
}

async function openSpace(page, space) {
  await page.goto(origin + space.url);
  if (space.id === 'park') {
    assert.equal(new URL(page.url()).pathname, '/park/', 'Park starts without World or an iframe');
    assert.equal(page.frames().length, 1, 'Park has its own document and navigation');
  }
  return page;
}

(async () => {
  const world = agitDocument();
  const browser = await chromium.launch({ headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  let page, checkpoint = 'startup';
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 },
      locale: 'ko-KR', timezoneId: 'Asia/Seoul', reducedMotion: 'reduce', colorScheme: 'light', serviceWorkers: 'block' });
    await context.addInitScript(installAccountFixture);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'cdn.jsdelivr.net' || url.pathname.startsWith('/shared/vendor/supabase-js/')) return route.fulfill({ contentType: 'text/javascript', body: '/* SDK supplied by the local account fixture. */' });
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/config.js') return route.fulfill({ contentType: 'text/javascript', body: '/* Configuration supplied by the local account fixture. */' });
      if (url.pathname === '/world.html') return route.fulfill({ contentType: 'text/html', body: world });
      if (url.pathname === '/functions/v1/theme-weather') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ kind: null, expiresAt: Date.now() + 600000 }) });
      const file = path.resolve(root, '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: 'Missing test resource' });
      return route.fulfill({ path: file });
    });
    page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-11-19T03:00:00+09:00'));

    for (const space of spaces) {
      for (const width of (space.id === 'agit' ? [320, 390, 750, 899, 900, 1080, 1280] : [320, 390, 750, 1080, 1280])) {
        checkpoint = `${space.id}-guest-${width}`;
        await page.setViewportSize({ width, height: width === 750 ? 750 : 844 });
        const surface = await openSpace(page, space);
        const gate = surface.locator(space.selector);
        await gate.waitFor({ state: 'visible' });
        assert.ok((await gate.innerText()).includes(space.title), `${space.id} explains the space`);
        if (space.id === 'agit') {
          const directory = page.locator('#world-group-tab');
          await directory.locator('agit-sky[directory] time').waitFor();
          assert.equal(await directory.locator('a.back').getAttribute('href'), '/?auth=login&next=groups');
          assert.equal(await page.locator('[data-tab=arcade]:visible').count(), 1);
          assert.equal(await page.locator('ojjuda-app-switcher').count(), 0);
          await openGuestSettings(page);
        }
        for (const mode of ['login', 'signup']) {
          const link = surface.locator(space[mode]);
          assert.equal(await link.getAttribute('href'), `/?auth=${mode}&next=${space.next}${space.id === 'agit' ? '&from=agit-settings' : ''}`, `${space.id} preserves the return destination`);
          if (space.id !== 'agit') assert.equal(await link.getAttribute('target'), '_top');
        }
        if (space.id === 'park') await surface.locator('#feed-list article').first().waitFor();
        if (space.id === 'pajang') assert.equal(await page.locator('#welcome').isVisible(), false);
        await settled(surface);
        await fits(surface, checkpoint, [space.login, space.signup]);
        if (space.id === 'agit') {
          await page.locator(':is(.bottomnav,.sidenav):visible [data-tab=group]').click();
          await gate.waitFor();
        }
        if (space.id === 'park') assert.equal(page.frames().length, 1, 'no duplicate host frame');
        await mainInvitation(page, space.id, checkpoint);
        if (width === 390 || width === 750) await page.screenshot({ path: path.join(proof, checkpoint + '.png') });
        await page.screenshot({ path: path.join(proof, `${space.id}-invite-header-${width}.png`), clip: { x: 0, y: 0, width, height: 100 } });
        if (space.id !== 'pajang') {
          if (space.id === 'park') await page.evaluate(() => {
            entryFixture.setMember(true); entryFixture.setMember(false); entryFixture.setMember(true);
          });
          else {
            await page.evaluate(() => { entryWorld.member(true); entryWorld.member(false); entryWorld.member(true); });
            await page.locator('#world-group-tab .mine-toggle').waitFor();
          }
          await settled(page);
          await mainInvitation(page, space.id, `${space.id}-member-${width}`);
        }
      }
      console.log('PASS guest entrance, main invitation and account targets:', space.id, '320/390/750/1080/1280');
    }

    for (const width of [320, 390, 750, 1080, 1280]) {
      checkpoint = `arcade-guest-${width}`;
      await page.setViewportSize({ width, height: width === 750 ? 750 : 844 });
      await page.goto(origin + '/world.html?tab=arcade');
      await page.locator('.arcade-home[aria-label="오락실"]').waitFor({ state: 'visible' });
      await settled(page);
      await mainInvitation(page, 'arcade', checkpoint);
      await page.screenshot({ path: path.join(proof, `arcade-invite-header-${width}.png`), clip: { x: 0, y: 0, width, height: 100 } });
      await page.evaluate(() => { entryWorld.member(true); entryWorld.member(false); entryWorld.member(true); });
      await settled(page);
      checkpoint = `arcade-member-${width}`;
      await mainInvitation(page, 'arcade', checkpoint);
    }
    console.log('PASS arcade main invitation, generic/self-ref links and guest/member rerenders: 320/390/750/1080/1280');

    for (const width of [320, 390]) {
      checkpoint = 'agit-large-text-' + width;
      await page.setViewportSize({width, height:740});
      await openSpace(page, spaces[0]);
      await page.locator(spaces[0].selector).waitFor();
      await settled(page);
      await doubleText(page, '.topbar.ojjuda-service-header');
      await fits(page, checkpoint, ['.topbar .ojjuda-service-balance', '.topbar .world-account']);
      await openGuestSettings(page);
      await page.locator(spaces[0].signup).click();
      const dialog = page.locator('#auth-dialog[open]');
      await dialog.waitFor(); await settled(page);
      await doubleText(page, '#auth-dialog');
      await fits(page, checkpoint, ['#login-tab', '#signup-tab', '[data-close-dialog]']);
      const labelFits = await dialog.locator('label[for="nickname"]').evaluate(label => {
        const text = document.createRange();
        text.selectNodeContents(label);
        return text.getBoundingClientRect().right <= label.closest('dialog').getBoundingClientRect().right;
      });
      assert.ok(labelFits, 'double-size nickname label stays inside the signup dialog');
    }

    for (const mode of ['signup', 'login']) {
      checkpoint = 'agit-account-cancel-' + mode;
      await openSpace(page, spaces[0]);
      await openGuestSettings(page);
      await page.locator(spaces[0][mode]).click();
      await page.locator('#auth-dialog[open]').waitFor();
      const initial = page.locator('#' + mode + '-tab');
      await initial.focus();
      await page.keyboard.press('ArrowRight');
      const other = mode === 'login' ? 'signup' : 'login';
      assert.equal(await page.locator('#' + other + '-tab').getAttribute('aria-selected'), 'true');
      assert.equal(await page.evaluate(() => document.activeElement.id), other + '-tab');
      await page.keyboard.press('Home');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'login-tab');
      if (mode === 'signup') await page.locator('[data-close-dialog]').click();
      else await page.keyboard.press('Escape');
      await page.waitForURL(url => url.pathname === '/world.html' && url.hash === '#agit-settings-' + mode);
      await page.waitForFunction(mode => document.activeElement?.id === 'agit-settings-' + mode, mode);
    }
    console.log('PASS Agit double-size text, keyboard account tabs and focus after cancellation');

    const receivedReferral = '00000000-0000-4000-8000-000000000022';
    const inviteRoutes = { agit: '/world.html?tab=hub', park: '/park/', pajang: '/features/pajang/' };
    for (const space of spaces) {
      checkpoint = `${space.id}-received-invitation`;
      const incoming = new URL(inviteRoutes[space.id], origin); incoming.searchParams.set('ref', receivedReferral);
      const surface = await openSpace(page, { ...space, url: incoming.pathname + incoming.search });
      await surface.locator(space.selector).waitFor({ state: 'visible' });
      await settled(page);
      await mainInvitation(page, space.id, checkpoint);
      if (space.id === 'agit') await openGuestSettings(page);
      for (const mode of ['login', 'signup']) {
        const link = surface.locator(space[mode]);
        await link.waitFor({ state: 'visible' });
        assert.equal(await link.getAttribute('href'), `/?auth=${mode}&next=${space.next}${space.id === 'agit' ? '&from=agit-settings' : ''}&ref=${receivedReferral}`, `${space.id}: the incoming invitation survives its auth link`);
      }
      await surface.locator(space.signup).click();
      await page.locator(`#auth-dialog[open][data-entry-space="${space.id}"]`).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('ref'), receivedReferral);
      if (space.id === 'park') {
        assert.equal(await page.locator('#signup-birth').isVisible(),false);
      }
      await page.waitForFunction(() => document.getElementById('signup-referrer')?.value === '초대한이웃');
      assert.ok((await page.evaluate(() => entryFixture.calls)).some(call => call.name === 'resolve_signup_referrer' && call.args.p_ref === receivedReferral), `${space.id}: signup resolves the exact invitation code`);
    }

    checkpoint = 'agit-member-and-welcome';
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + spaces[0].url);
    await page.waitForFunction(() => window.entryWorld);
    await page.evaluate(() => entryWorld.member(true));
    await page.locator('#world-group-tab .directory-activities').click();
    assert.equal(await page.locator('#agit-recommend').isVisible(), true);
    await page.locator('#modal-root [data-act=close]').first().click();
    await page.evaluate(() => entryWorld.member(false));
    await page.locator('#world-group-tab a.back').waitFor();
    await page.evaluate(() => entryWorld.welcome());
    await page.getByRole('button', { name: '가입 안내 닫기', exact: true }).waitFor();
    await settled(page);
    await page.screenshot({ path: path.join(proof, 'agit-guest-welcome-390.png') });
    await page.getByRole('button', { name: '가입 안내 닫기', exact: true }).click();
    assert.equal(await page.locator('#world-group-tab a.back').isVisible(), true, 'closing the signup preview restores the guest directory');

    checkpoint = 'park-browse-and-membership';
    const parkFrame = await openSpace(page, spaces[1]);
    await parkFrame.locator('#feed-list article').first().waitFor();
    const feedBefore = await parkFrame.locator('#feed-list').evaluate(node => node.getBoundingClientRect().top);
    const browse = parkFrame.getByRole('button', { name: '카드 둘러보기' });
    assert.equal(await parkFrame.locator('.park-entry-footer').locator('button, a').first().textContent(), '카드 쓰기');
    assert.ok((await browse.boundingBox()).height >= 48, 'the primary browse action is comfortably tappable');
    await browse.press('Enter');
    await parkFrame.waitForFunction(before => document.getElementById('feed-list').getBoundingClientRect().top < before - 30, feedBefore);
    const filters = parkFrame.getByRole('group', { name: '카드 정렬' });
    assert.equal(await filters.evaluate(node => document.activeElement === node), true, 'keyboard users arrive at card filters');
    await parkFrame.keyboard.press('Tab');
    assert.equal(await filters.evaluate(node => node.contains(document.activeElement)), true, 'Tab reaches the first card filter');
    await parkFrame.evaluate(() => entryFixture.setMember(true));
    await parkFrame.locator('#park-guest-entry').waitFor({ state: 'hidden' });
    await parkFrame.evaluate(() => { entryFixture.checkReply=true; });
    await parkFrame.locator('[data-notifications-open]:visible').first().click();
    await parkFrame.getByRole('button',{name:'내 카드에 새 답글이 달렸어요.'}).click();
    await parkFrame.locator('#detail').getByText('답글 알림으로 열린 카드',{exact:true}).first().waitFor();
    assert.equal(new URL(parkFrame.url()).searchParams.get('card'),'12345678-1234-4123-8123-000000000002');
    assert.equal(await parkFrame.locator('#note-notification-backdrop').isVisible(),false);
    await parkFrame.locator('#detail .back-button').click();
    await parkFrame.evaluate(() => entryFixture.setMember(false));
    await parkFrame.locator('#park-guest-entry').waitFor({ state: 'visible' });
    await parkFrame.locator('#park-guest-entry a[href*="auth=login"]').click();
    await page.locator('#auth-dialog[open][data-entry-space="park"]').waitFor();
    assert.equal(page.frames().length, 1, 'standalone Park login remains in a single page');

    checkpoint = 'pajang-membership';
    await page.goto(origin + '/features/pajang/?member=1');
    await page.locator('#welcome').waitFor({ state: 'visible' });
    await mainInvitation(page, 'pajang', 'pajang-member-invitation');
    assert.equal(await page.locator('#gate').isVisible(), false, 'verified members skip the public entrance');
    assert.equal(await page.locator('#participation-form').isVisible(), true, 'first participants see the profile and consent form');
    assert.equal(await page.locator('#welcome textarea, #write, #browse').count(), 0, 'answers are written only inside the station');
    assert.equal(await page.locator('#participation-form button[type="submit"]').innerText(), '동의하고 오쭈다 소개팅 시작하기');
    assert.equal(await page.locator('#join-fields').isVisible(), true, 'new members still confirm participation');
    assert.deepEqual(await page.evaluate(() => entryFixture.downloads), [], 'participation consent comes before the protected member program');
    await page.goto(origin + '/features/pajang/station.html');
    const stationAccount = page.locator('#gate [data-guest-account="pajang"]');
    await stationAccount.waitFor({ state: 'visible' });
    const stationLinks = [];
    for (const mode of ['login','signup']) {
      const selector = '#gate .ojjuda-guest-account-' + mode;
      assert.equal(await page.locator(selector).getAttribute('href'), '/?auth=' + mode + '&next=pajang');
      stationLinks.push(selector);
    }
    assert.equal(await page.locator('#station').isVisible(), false, 'signed-out visits stay at the station login gate');
    await fits(page, 'direct Pajang station guest', stationLinks);
    for (const width of [320, 390, 750, 1080]) {
      await page.setViewportSize({ width, height: 844 });
      await settled(page);
      await mainInvitation(page, 'pajang', `pajang-station-${width}`);
    }
    await page.goto(origin + '/features/pajang/?member=1&blocked=1');
    await page.locator('#gate').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#gate > .pajang-invitation').count(), 0, 'account restriction keeps its existing error gate');
    assert.equal(await page.locator('#gate a').getAttribute('href'), '/features/pajang/');

    for (const space of spaces) {
      for (const mode of ['signup', 'login']) {
        checkpoint = `${space.id}-${mode}-route`;
        const surface = await openSpace(page, space);
        if (space.id === 'agit') await openGuestSettings(page);
        await surface.locator(space[mode]).click();
        await page.locator(`#auth-dialog[open][data-entry-space="${space.id}"]`).waitFor();
        assert.equal(new URL(page.url()).searchParams.get('next'), space.next);
        assert.equal(await page.locator('#auth-title').innerText(), `${space.id === 'agit' ? '오쭈다 라운지' : space.id === 'park' ? '오쭈다 마음' : '오쭈다 소개팅'}`);
        assert.equal(await page.locator(`#${mode}-tab`).getAttribute('aria-selected'), 'true');
        await page.locator(mode === 'login' ? '#signup-tab' : '#login-tab').click();
        assert.equal(await page.locator('#auth-dialog').getAttribute('data-entry-space'), space.id, 'switching auth mode retains the originating space');
      }
      for (const width of [320, 390, 750, 1280]) {
        checkpoint = `${space.id}-auth-${width}`;
        await page.setViewportSize({ width, height: width === 750 ? 750 : 844 });
        await page.goto(origin + `/?auth=login&next=${space.next}`);
        await page.locator('#auth-dialog[open]').waitFor();
        await settled(page);
        await fits(page, checkpoint, ['#auth-submit']);
        if (width === 390 || width === 750) await page.screenshot({ path: path.join(proof, checkpoint + '.png') });
      }
      await page.locator('#email').fill('entrance@example.invalid');
      await page.locator('#password').fill('fixture-password');
      await page.locator('#auth-submit').click();
      const entryPath = {pajang:'/features/pajang/', note:'/park/', world:'/world.html'}[space.next];
      await page.waitForURL(url => url.pathname === entryPath);
      console.log('PASS originating auth context, mode switch and login return:', space.id);
    }
    assert.deepEqual(errors, [], 'entrance scripts have no uncaught errors');
    console.log('PASS public entrance screenshots, responsive controls, guest/member visibility and real auth routes');
    await context.close();
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(proof, 'failure-' + checkpoint + '.png') }).catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
