const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
let world = read('world.html')
  .replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g, '')
  .replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";', 'const screwGame={};');
// This fixture supplies preloaded synthetic admin modules; provide their real styles too.
world = world.replace('</head>', '<link rel="stylesheet" href="/note/admin.css"></head>');
world = world.replace('<script type="module">', `<script>${read('admin/service-scope.js')}</script><script>${read('admin/navigation.js')}</script><script>${read('app/world/world-navigation.js')}</script><script>${read('note/admin.js')}\nwindow.actualNoteAdmin=window.OjjudaNoteAdmin;</script><script type="module">`);
const boot = world.indexOf('j1(()=>H());gm(');
assert.ok(boot > 0, 'replace only the live boot with a synthetic service fixture');

function fixtureBoot() {
  const fixture = window.fixture = {
    mounts: [], refreshes: [], options: {}, controllers: {}, archiveCalls: [], edits: [], editResult: null
  };
  function mount(name, options) {
    const host = options.container;
    fixture.mounts.push(name); fixture.options[name] = options;
    host.dataset.fixtureModule = name;
    const input = document.createElement('textarea'); input.setAttribute('aria-label', name + ' 합성 입력');
    host.replaceChildren(input);
    const controller = {
      pending: false,
      canLeave: () => !controller.pending,
      hasDraft: () => input.value !== input.defaultValue,
      getState: () => ({ text: input.value }),
      refresh() { fixture.refreshes.push(name); },
      destroy() { controller.destroyed = true; }
    };
    fixture.controllers[name] = controller;
    return controller;
  }
  window.OjjudaAdminTrash = { mount: options => mount('trash', options) };
  window.OjjudaAdminAccounts = { mount: options => mount('accounts', options) };
  window.OjjudaReviewInbox = { mount: options => mount('review', options) };
  window.OjjudaAdminActivity = { mount: options => mount('activity', options) };
  window.OjjudaAdminFortunePurchases = { mount: options => mount('fortune-purchases', options) };
  window.OjjudaAdminDrinkingPrompts = { mount: options => mount('drinking-prompts', options) };
  window.OjjudaPhotoStageAdmin = { mount: options => mount('photo-stages', options) };
  window.OjjudaAdminFriendMessages = { mount: options => mount('messages', options) };
  window.OjjudaAdminPajang = { mount: options => mount('pajang-' + options.view, options) };
  window.OjjudaAdminAssetLibrary = { mount: options => mount('asset-library', options) };
  window.OjjudaConnections = { mount: options => mount('connections', options) };
  window.OjjudaOperations = {
    renderReports: async options => mount('reports', options),
    renderSupport: async options => mount('support', options)
  };
  window.OjjudaNoteAdmin = {
    getTabs: () => [{ id: 'cards', label: '전체 카드' }, { id: 'risk', label: '위험 신호' }],
    mount: (container, options) => mount('note', { ...options, container }),
    unmount() {},
    selectTab(id) { fixture.options.note.onTabChange(id); },
    canLeave: () => fixture.controllers.note?.canLeave() !== false,
    hasDraft: () => fixture.controllers.note?.hasDraft() === true,
    refresh: () => fixture.controllers.note?.refresh()
  };
  if (new URL(location.href).searchParams.has('actualNote')) {
    window.OjjudaNoteAdmin = window.actualNoteAdmin;
    S = {
      schema() { return this; },
      auth: {
        onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
        async getSession() { return { data: { session: { user: { id: 'synthetic-admin' } } } }; }
      },
      async rpc(name, args) {
        if (name === 'is_note_moderator') return { data: true };
        if (name === 'admin_settings') return { data: { notice: fixture.notice ?? '오늘도 서로를 배려해 주세요.' } };
        if (name === 'admin_patch_service_settings') { fixture.notice = args.p_notice; return { data: {} }; }
        if (name === 'admin_spam_settings') return { data: { max_consecutive: 2, window_seconds: 60, max_posts: 2 } };
        if (['admin_cards', 'admin_risk_cards'].includes(name)) return { data: [{
          id: '10000000-0000-4000-8000-000000000001', author_id: '20000000-0000-4000-8000-000000000001',
          kind: 'card', body: '함께 걷는 이곳에 따뜻한 인사를 남겨요.', tags: [], total_count: 1, reply_count: 2,
          created_at: '2026-10-04T00:00:00Z'
        }] };
        throw new Error('Unexpected synthetic RPC: ' + name);
      }
    };
  }
  U.cleanupMedia = async () => { throw new Error('A navigation test must not delete media'); };
  U.overview = async () => ({ users: 12, users_today: 2, banned: 3, reports_open: 3, feedback_open: 1, errors_24h: 2 });
  U.contentFeed = async kind => kind === 'risk' ? [] : [{
    id: 'synthetic-post', kind: 'diary', title: '검증용 제목', body: '검증용 원문',
    author_nick: '합성 회원', author_id: 'synthetic-member', created_at: '2026-10-04T00:00:00Z'
  }];
  U.chatFeed = async () => { throw new Error('Retired chat feed must never be called'); };
  U.logList = async () => [];
  U.setConfig = async (key, value) => { fixture.savedConfig = {key, value}; };
  U.findUsers = async () => [];
  U.reports = async () => [];
  U.feedback = async () => [];
  U.errors = async () => [];
  U.bannedList = async () => ({ words: [], allow: [], off: [], baseReady: true });
  U.quizStats = async () => ({});
  U.quizList = async () => [];
  U.archiveFeed = async (reason, offset) => {
    fixture.archiveCalls.push({ reason, offset });
    return { total: 20, items: offset ? [] : Array.from({ length: 20 }, (_, i) => ({
      id: 'archive-' + i, kind: 'diary', reason: 'admin', body: '보관 검증 글 ' + i,
      created_at: '2026-10-01T00:00:00Z', archived_at: '2026-10-04T00:00:00Z', purge_after: '2026-11-03T00:00:00Z'
    })) };
  };
  U.editItem = async (kind, id, title, body) => {
    fixture.edits.push({ kind, id, title, body });
    return new Promise(resolve => { fixture.editResult = resolve; });
  };
  window.worldTest = { service:()=>worldAdminService, state: g, auth: D, admin: L, adminApi: U, config: wt, actions: sr, render: H, clear: clearWorldAdminView };
  gm(() => { g.tab = 'friends'; H(); });
  H(); D.online = true; D.user = { id: 'synthetic-admin' }; D.isAdmin = true;
  restoreWorldAdminView(new URL(location.href).searchParams.get('admin')); H();
}
world = world.slice(0, boot) + `(${fixtureBoot.toString()})();\n` + world.slice(world.indexOf('</script>', boot));

// Open the independent service pages with a local, empty administrator account.
async function checkServiceLayout(context) {
  const page = await context.newPage();
  let access = 'guest';
  await page.route('**/config.js?*', route => route.fulfill({
    contentType: 'text/javascript', body: "window.OJJUDA_CONFIG={supabaseUrl:'https://fixture.test',supabaseKey:'fixture'};"
  }));
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@*', route => route.fulfill({
    contentType: 'text/javascript', body: `
      const user = {id:'11111111-1111-4111-8111-111111111111'};
      const access = ${JSON.stringify(access)};
      window.supabase = {createClient: () => ({
        auth: {getUser: async () => ({data:{user:access === 'guest' ? null : user}}), getSession: async () => ({data:{session:{user}}}),
          onAuthStateChange: () => ({data:{subscription:{unsubscribe(){}}}})},
        from: () => ({select: () => ({eq: () => ({maybeSingle: async () => ({data:access === 'admin' ? {user_id:user.id} : null})})})}),
        schema() { return this; },
        rpc: async name => ({data: name === 'is_note_moderator' ? true :
          name === 'admin_pajang_answers_with_choices' ? {items:[],total_count:0} : []})
      })};
    `
  }));
  try {
    for (const [role, message] of [['guest', '#auth-required'], ['member', '#no-permission']]) {
      access = role;
      await page.goto('https://fixture.test/admin/index.html');
      await page.locator(message).waitFor();
      assert.ok(await page.locator('#workspace').isHidden(), role + ' sees only the entry message');
    }
    access = 'admin';
    for (const [service, tab, content] of [['park','cards','.na-embedded'], ['pajang','pajang-answers','.apm-panel']]) {
      await page.goto('https://fixture.test/admin/index.html?from=' + service + '&admin=' + tab);
      await page.locator('#admin-panel ' + content).waitFor();
      for (const width of [320, 390, 760, 768, 1280]) {
        await page.setViewportSize({width, height:844});
        const layout = await page.evaluate(() => {
          const bounds = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
          return {workspace:bounds('#workspace'), nav:bounds('.adm-navigation'),
            menu:bounds('#service-menu'), panel:bounds('#admin-panel'), pageWidth:document.documentElement.scrollWidth};
        });
        const {workspace, nav, menu, panel} = layout;
        const label = service + ' at ' + width + 'px: ' + JSON.stringify(layout);
        assert.ok(layout.pageWidth <= width, label);
        if (width <= 760) {
          assert.ok(Math.abs(nav.width - workspace.width) <= 1, label);
          assert.ok(Math.abs(panel.width - workspace.width) <= 1 && panel.top >= nav.bottom, label);
        } else {
          assert.ok(Math.abs(menu.top - panel.top) <= 1 && panel.left >= nav.right, label);
        }
      }
    }
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    // Serve source files locally; every request to a live service is blocked.
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname !== 'fixture.test') return route.abort();
      if (url.pathname === '/world.html') return route.fulfill({ contentType: 'text/html', body: world });
      const file = path.join(root, url.pathname);
      return file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
        ? route.fulfill({ path: file }) : route.abort();
    });
    await checkServiceLayout(context);
    const page = await context.newPage();
    const errors = [];
    let acceptDialogs = false, dialogCount = 0;
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => { dialogCount++; return acceptDialogs ? dialog.accept() : dialog.dismiss(); });
    async function openDirectory() {
      const toggle=page.locator('[data-admin-directory]');
      if(await toggle.isVisible() && await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
    }
    const loaded = () => page.waitForFunction(() => window.worldTest?.auth.online);
    const current = () => page.evaluate(() => ({ area: worldTest.admin.area, tab: worldTest.admin.tab }));
    const area = id => page.evaluate(id => worldTest.actions['adm-area']({v:id}), id);
    const service = id => page.locator('[data-act="adm-service"][data-v="'+id+'"]').click();
    const tab = id => page.evaluate(id => {
      const owner=window.OjjudaAdminScope.owner(id);
      if(owner&&worldTest.service()!==owner){
        worldTest.actions['adm-service']({v:owner});
        if(worldTest.service()!==owner)return;
      }
      worldTest.actions['adm-tab']({v:id});
    }, id);
    const mounted = name => page.waitForFunction(name => !!fixture.controllers[name], name);

    await page.goto('https://fixture.test/world.html?admin=overview'); await loaded();
    await page.locator('.adm-stat').filter({ hasText: '정지 계정' }).waitFor();
    assert.deepEqual(await page.locator('.adm-menu-group > h3').allTextContents(),
      ['운영 현황','회원·ZU','아지트 관리','신고·안전','운영·보관']);
    for(const [id,title,home] of [['park','공원','cards'],['pajang','파장','pajang-answers'],['agit','아지트','overview']]){
      await service(id);
      await page.getByRole('heading',{name:title+' 관리자 모드',exact:true}).waitFor();
      assert.equal((await current()).tab,home);
      assert.equal(await page.locator('[data-act="adm-service"][aria-pressed="true"]').getAttribute('data-v'),id);
      for(const [owner,tabs] of Object.entries(await page.evaluate(()=>OjjudaAdminScope.dedicated))){
        for(const target of tabs)assert.equal(await page.locator('.adm-menu-group .adm-menu-link[data-v="'+target+'"]').count(),owner===id?1:0,'dedicated menu '+target+' only belongs to '+owner);
      }
      for(const target of ['users','settings','reports','feedback','notice','activity'])assert.ok(await page.locator('.adm-menu-group .adm-menu-link[data-v="'+target+'"]').count()>0,'shared operation '+target+' remains in '+id);
      assert.equal(await page.locator('.adm-menu-group[data-group="headquarters"]').count(),0,
        'organization is available through public service help');
      if(id==='pajang'){
        await mounted('pajang-answers');assert.equal(await page.evaluate(()=>fixture.options['pajang-answers'].view),'answers');
        await tab('pajang-chats');await mounted('pajang-chats');assert.equal(await page.evaluate(()=>fixture.options['pajang-chats'].view),'chats');
      }
    }
    assert.equal(await page.locator('.adm-service-switch a[href="/admin/focus-review/"]').textContent(), '포커스',
      'the Focus review page is a first-class administrator service');
    const directory=page.locator('[data-admin-directory]');
    assert.equal(await directory.getAttribute('aria-expanded'),'false');
    assert.ok(await page.locator('.adm-queue').isVisible());
    assert.ok((await page.locator('.adm-queue').boundingBox()).y<500,'priority work is on the first mobile screen');
    await openDirectory();
    await page.getByLabel('기능 찾기').fill('없는업무');
    assert.ok(await page.getByRole('status').filter({hasText:'일치하는 관리 기능이 없어요.'}).isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await directory.getAttribute('aria-expanded'),'false');
    assert.ok(await directory.evaluate(el=>el===document.activeElement));
    assert.equal(await page.locator('[data-admin-folder]').count(),6);
    assert.equal(await page.locator('.adm-navigation').evaluate(node => node.scrollWidth <= node.clientWidth), true,
      'file folders fit the mobile width');
    await openDirectory();
    await page.locator('[data-admin-folder="all"]').click();
    assert.equal(await page.locator('.adm-menu-group:not([hidden])').count(),5);
    await page.getByLabel('기능 찾기').fill('포토땅');
    assert.equal(await page.locator('.adm-menu-group:not([hidden])').count(),1,'search narrows the group list');
    assert.equal(await page.locator('.adm-menu-link:not([hidden])').filter({hasText:'포토땅따먹기'}).count(),1);
    await page.getByLabel('기능 찾기').fill('');
    const mountsBeforePin = await page.evaluate(() => fixture.mounts.length);
    await page.locator('[data-act="adm-pin"][data-area="account"][data-v="visitors"]').click();
    assert.equal(await page.locator('.adm-menu-favorites [data-act="adm-open"][data-v="visitors"]').count(),1);
    assert.equal(await page.evaluate(() => fixture.mounts.length),mountsBeforePin,'pinning does not reset the active module');
    assert.equal(await page.locator('.adm-menu-count[data-admin-count="support:reports"]').first().textContent(),'3');
    await area('library');
    await mounted('asset-library');
    assert.deepEqual(await current(), {area:'library', tab:'assets'});
    await area('account');
    await page.locator('.adm-stat').filter({ hasText: '정지 계정' }).click();
    await mounted('accounts');
    assert.deepEqual(await current(), { area: 'account', tab: 'suspended' });
    assert.equal(await page.evaluate(() => fixture.options.accounts.view), 'suspended');
    assert.equal(await page.evaluate(() => fixture.options.accounts.renderActions({id:'blocked'})), '',
      'the separate suspended directory does not expose regular account power actions');
    await tab('users');
    assert.deepEqual(await current(), { area: 'account', tab: 'users' });
    assert.equal(await page.evaluate(() => fixture.options.accounts.view), 'members');
    // Currency adjustments are available directly in the member directory, with audit reason and confirmation.
    await page.evaluate(() => {
      fixture.coinChanges = [];
      worldTest.adminApi.adjustCoins = async (...args) => { fixture.coinChanges.push(args); return 800; };
      const host = document.createElement('div'); host.id = 'coin-fixture';
      host.innerHTML = fixture.options.accounts.renderActions({id:'synthetic-member',nickname:'합성 회원',coins:1000,is_admin:false});
      fixture.options.accounts.container.append(host);
    });
    await page.locator('#coin-fixture .zu-adjust').click();
    await page.locator('#am-operation').selectOption('subtract');
    await page.locator('#am-amount').fill('200');
    await page.locator('[data-act="adm-coins"]').click();
    assert.equal(await page.evaluate(() => fixture.coinChanges.length), 0, 'a reason is mandatory');
    await page.locator('#am-reason').fill('합성 테스트 정정');
    await page.locator('[data-act="adm-coins"]').click();
    await page.getByRole('button', {name:'차감 확정'}).click();
    await page.waitForFunction(() => fixture.coinChanges.length === 1);
    assert.deepEqual(await page.evaluate(() => fixture.coinChanges[0]), ['synthetic-member',-200,'합성 테스트 정정']);

    async function assertRefreshPreservesHost(name) {
      await mounted(name);
      await page.evaluate(name => { window.previousHost = fixture.options[name].container; }, name);
      const before = await page.evaluate(name => fixture.mounts.filter(value => value === name).length, name);
      await page.evaluate(async () => { await worldTest.actions['adm-refresh'](); });
      assert.equal(await page.evaluate(name => fixture.refreshes.at(-1) === name, name), true, name + ' owns its refresh');
      assert.equal(await page.evaluate(name => previousHost === fixture.options[name].container && previousHost.isConnected, name), true,
        name + ' refresh preserves the mounted host');
      assert.equal(await page.evaluate(name => fixture.mounts.filter(value => value === name).length, name), before);
    }
    await assertRefreshPreservesHost('accounts');

    // The host must honor a module's pending guard before changing any group.
    await page.evaluate(() => { fixture.controllers.accounts.pending = true; });
    await area('content');
    assert.deepEqual(await current(), { area: 'account', tab: 'users' });
    assert.match(await page.locator('#toast').textContent(), /저장 중/);
    await page.evaluate(() => { fixture.controllers.accounts.pending = false; });
    await page.getByLabel('accounts 합성 입력', { exact: true }).fill('저장되지 않은 변경');
    await area('content');
    assert.deepEqual(await current(), { area: 'account', tab: 'users' }, 'rejecting discard preserves the current group');
    assert.equal(await page.getByLabel('accounts 합성 입력', { exact: true }).inputValue(), '저장되지 않은 변경');
    acceptDialogs = true;
    await area('content');
    assert.deepEqual(await current(), { area: 'content', tab: 'messages' }, 'accepting discard opens the first Agit content tool');
    assert.equal(await page.evaluate(() => fixture.controllers.accounts.destroyed), true);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await openDirectory();
      await page.locator('[data-admin-folder="all"]').click();
      assert.equal(await page.locator('[data-admin-folder]').evaluateAll(buttons => buttons.every(button => button.getBoundingClientRect().height >= 44)),true,
        'all folder tabs are large enough to tap');
      const labels = await page.locator('.adm-menu-link').evaluateAll(buttons => buttons.filter(button=>button.getClientRects().length).map(button => ({
        text: button.textContent, width: button.clientWidth, content: button.scrollWidth,
        height: button.getBoundingClientRect().height
      })));
      assert.ok(labels.length>0,'active menu entries are visible');
      for (const label of labels) {
        assert.ok(label.content <= label.width + 1, `menu label fits its button at ${width}px: ${label.text}`);
        assert.ok(label.height >= 44, `menu touch target at ${width}px: ${label.text}`);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await area('account'); await tab('referrals'); await assertRefreshPreservesHost('accounts');
    assert.equal(await page.evaluate(() => fixture.options.accounts.view), 'referrals');
    await area('content'); await tab('photo-stages'); await assertRefreshPreservesHost('photo-stages');
    await area('support'); await assertRefreshPreservesHost('reports');
    await tab('feedback'); await assertRefreshPreservesHost('support');
    await area('operations'); await tab('connections'); await assertRefreshPreservesHost('connections');
    await tab('activity'); await assertRefreshPreservesHost('activity');
    await area('content'); await tab('cards'); await assertRefreshPreservesHost('note');
    assert.equal(await page.evaluate(() => fixture.options.note.initialTab), 'cards');
    await tab('risk');
    assert.equal(await page.evaluate(() => fixture.options.note.initialTab), 'risk');
    assert.deepEqual(await current(), { area: 'content', tab: 'risk' });
    assert.equal(await page.locator('[data-act="adm-content-kind"]').count(), 0, 'card risks have no retired chat selector');
    assert.equal(await page.evaluate(() => fixture.options.note.initialTab), 'risk');
    await area('operations');
    assert.deepEqual(await current(), { area: 'operations', tab: 'notice' });
    assert.equal(await page.evaluate(() => fixture.options.note.initialTab), 'settings');
    await tab('spam');
    assert.equal(await page.evaluate(() => fixture.options.note.initialTab), 'spam');
    assert.equal(await page.locator('[data-act="adm-content-kind"], [data-act="adm-chatlim"]').count(), 0, 'spam prevention only exposes current card rules');
    await tab('activity');
    await openDirectory();
    await page.locator('[data-admin-folder="system"]').click();
    const selectedTab = await page.locator('.adm-navigation').evaluate(bar => {
      const active = bar.querySelector('[aria-current="page"]');
      const a = active.getBoundingClientRect(), b = bar.getBoundingClientRect();
      return { left: a.left, right: a.right, start: b.left, end: b.right };
    });
    assert.ok(selectedTab.left >= selectedTab.start && selectedTab.right <= selectedTab.end,
      'selected submenu stays visible after the containing view redraws');
    await service('agit');await area('payment');
    assert.deepEqual(await current(), { area: 'payment', tab: 'settings' });
    assert.equal(await page.locator('#adm-free').count(), 1);
    await page.locator('#adm-limit').fill('0');
    await page.locator('[data-act="adm-limit"]').click();
    assert.equal(await page.locator('#adm-limit').inputValue(), '0', 'zero daily charges stays zero after saving');
    // Paid fortune records must be reachable from the visible member menu and own their host lifecycle.
    await openDirectory();
    await page.locator('[data-admin-folder="members"]').click();
    await page.locator('.adm-menu-group[data-group="members"] .adm-menu-link[data-area="payment"][data-v="fortune-purchases"]').click();
    await mounted('fortune-purchases');
    assert.deepEqual(await current(), { area: 'payment', tab: 'fortune-purchases' });
    assert.equal(await page.locator('#world-admin-fortune-purchases').getAttribute('data-fixture-module'), 'fortune-purchases');
    assert.equal(await page.evaluate(() => fixture.options['fortune-purchases'].getAdminId()), 'synthetic-admin');
    assert.equal(await page.evaluate(() => fixture.options['fortune-purchases'].isCurrent()), true);
    assert.equal(await page.locator('.adm-navigation [aria-current="page"]').first().textContent(), '운세·리듬 구매내역');
    await assertRefreshPreservesHost('fortune-purchases');
    await page.evaluate(() => { window.previousFortuneController = fixture.controllers['fortune-purchases']; });
    await tab('settings');
    assert.deepEqual(await current(), { area: 'payment', tab: 'settings' });
    assert.equal(await page.evaluate(() => previousFortuneController.destroyed), true, 'leaving purchase history releases its controller');
    assert.equal(await page.evaluate(() => fixture.options['fortune-purchases'].isCurrent()), false, 'detached purchase hosts cannot consume stale results');
    await tab('fortune-purchases'); await mounted('fortune-purchases');
    assert.deepEqual(await current(), { area: 'payment', tab: 'fortune-purchases' });
    assert.equal(await page.evaluate(() => fixture.controllers['fortune-purchases'] !== previousFortuneController), true);
    await area('content');
    assert.deepEqual(await page.locator('.adm-menu-group[data-group="content"] .adm-menu-link').allTextContents(), ['쪽지 관리','그룹 관리','포토땅따먹기','술게임 질문·단어 관리','자료 모아보기','포커스 사진 검토']);
    await openDirectory();
    await page.locator('.adm-menu-group[data-group="content"] .adm-menu-link[data-area="content"][data-v="drinking-prompts"]').click();
    await mounted('drinking-prompts');
    assert.deepEqual(await current(), { area: 'content', tab: 'drinking-prompts' });
    assert.equal(await page.evaluate(() => fixture.options['drinking-prompts'].getAdminId()), 'synthetic-admin');
    assert.equal(await page.evaluate(() => fixture.options['drinking-prompts'].isCurrent()), true);
    assert.equal(await page.locator('.adm-navigation [aria-current="page"]').first().textContent(), '술게임 질문·단어 관리');
    await page.evaluate(() => { window.previousDrinkingController = fixture.controllers['drinking-prompts']; });
    await tab('cards');
    assert.equal(await page.evaluate(() => previousDrinkingController.destroyed), true, 'leaving prompt review releases its controller');
    assert.equal(await page.evaluate(() => fixture.options['drinking-prompts'].isCurrent()), false, 'detached prompt review cannot consume stale results');
    await openDirectory();
    await page.locator('[data-admin-folder="members"]').click();
    const rewardLink=new URL(await page.getByRole('link',{name:'상품권 등록'}).getAttribute('href'),page.url());
    assert.equal(rewardLink.pathname,'/admin/rewards.html');assert.equal(rewardLink.searchParams.get('from'),'park');
    await tab('messages'); await assertRefreshPreservesHost('messages');
    for (const id of ['cards','risk','map']) { await tab(id); assert.equal(await page.evaluate(() => fixture.options.note.initialTab), id); }
    await area('support'); await tab('note-users'); assert.equal(await page.evaluate(() => fixture.options.note.initialTab), 'users');
    await area('operations'); await tab('words'); await page.getByText('검사해 보기', {exact:true}).waitFor();
    await tab('errors'); await page.getByText('오류 기록이 없어요 🎉', {exact:true}).waitFor();


    await area('trash'); await tab('trash-cards'); await assertRefreshPreservesHost('trash');
    assert.equal(await page.evaluate(() => fixture.options.trash.category), 'cards');
    assert.deepEqual(await page.locator('.adm-menu-group[data-group="system"] [data-area="trash"].adm-menu-link').allTextContents(),['휴지통 전체','삭제한 카드','기타 보관']);
    assert.equal(await page.locator('[data-act="adm-content-kind"]').count(), 0);

    await page.goto('https://fixture.test/world.html?admin=drinking-prompts'); await loaded(); await mounted('drinking-prompts');
    assert.deepEqual(await current(), { area: 'content', tab: 'drinking-prompts' }, 'direct prompt review URLs resolve to content management');
    assert.equal(await page.evaluate(() => fixture.options['drinking-prompts'].container.id), 'world-admin-drinking-prompts');
    await page.evaluate(() => { worldTest.auth.isAdmin = false; });
    assert.equal(await page.evaluate(() => fixture.options['drinking-prompts'].getAdminId()), null, 'revoked admin access is not exposed to the module');
    assert.equal(await page.evaluate(() => fixture.options['drinking-prompts'].isCurrent()), false, 'revoked admin access invalidates prompt review results');

    await page.goto('https://fixture.test/world.html?admin=fortune-purchases'); await loaded(); await mounted('fortune-purchases');
    assert.deepEqual(await current(), { area: 'payment', tab: 'fortune-purchases' }, 'direct purchase history URLs resolve to the payment group');
    assert.equal(await page.evaluate(() => fixture.options['fortune-purchases'].container.id), 'world-admin-fortune-purchases');
    assert.equal(await page.locator('.adm-navigation [aria-current="page"]').first().textContent(), '운세·리듬 구매내역');

    await page.goto('https://fixture.test/world.html?admin=note-actions'); await loaded(); await mounted('activity');
    assert.deepEqual(await current(), { area: 'operations', tab: 'activity' });
    assert.equal(await page.evaluate(() => fixture.options.activity.initialSource), 'park',
      'the legacy Note actions link opens Park activity in the new operations group');
    for (const [legacy, area, target, initialTab] of [
      ['events', 'content', 'cards', 'cards'], ['note-events', 'content', 'cards', 'cards'],
      ['note', 'content', 'cards', 'cards'], ['note-risk', 'content', 'risk', 'risk'],
      ['note-settings', 'operations', 'notice', 'settings'],
      ['notice', 'operations', 'notice', 'settings'], ['posts', 'content', 'cards', 'cards'], ['house-content', 'content', 'cards', 'cards'], ['review', 'content', 'cards', 'cards']
    ]) {
      await page.goto('https://fixture.test/world.html?admin=' + legacy); await loaded(); await mounted('note');
      assert.deepEqual(await current(), { area, tab: target }, legacy + ' maps to a functional menu');
      assert.equal(await page.evaluate(() => fixture.options.note.initialTab), initialTab);
    }
    for(const [legacy,category]of [['archive','cards'],['note-archive','cards'],['withdrawn','accounts'],['trash','all'],['trash-messages','messages']]){
      await page.goto('https://fixture.test/world.html?admin='+legacy);await loaded();await mounted('trash');
      assert.deepEqual(await current(),{area:'trash',tab:'trash-'+category});
      assert.equal(await page.evaluate(()=>fixture.options.trash.category),category);
    }
    await page.goto('https://fixture.test/world.html?admin=chats'); await loaded(); await mounted('messages');
    assert.deepEqual(await current(), {area:'content',tab:'messages'});
    await page.goto('https://fixture.test/world.html?admin=quiz'); await loaded();
    assert.deepEqual(await current(), {area:'account',tab:'overview'});
    for (const saved of [{area:'content',tab:'events'}, {area:'note',tab:'events',noteTab:'events'}, {area:'content',tab:'chats'}, {area:'content',tab:'risk',riskType:'chats'}, {area:'operations',tab:'spam',spamType:'chats'}]) {
      await page.evaluate(saved => sessionStorage.setItem('ojjuda.world.admin-view', JSON.stringify({...saved,userId:'synthetic-admin'})), saved);
      await page.goto('https://fixture.test/world.html'); await loaded();
      // An ordinary entry clears old admin state; restore only on an actual reload.
      await page.evaluate(saved => sessionStorage.setItem('ojjuda.world.admin-view', JSON.stringify({...saved,userId:'synthetic-admin'})), saved);
      await page.reload(); await loaded();
      assert.equal((await current()).tab, saved.tab==='events'?'cards':saved.tab==='chats'?'messages':saved.tab);
      assert.equal(await page.locator('[data-act="adm-cr"], [data-act="adm-chatlim"], [data-act="adm-content-kind"]').count(), 0);
    }
    assert.deepEqual(await page.locator('.adm-site-links [data-act="adm-back"]').allTextContents(), ['← 뒤로']);
    assert.equal(await page.locator('.adm-menu-external').count(), 0, 'the retired manuscript-room link is gone from every administrator view');
    assert.equal(await page.locator('.adm-site-links [data-act="adm-back"]').getAttribute('type'), 'button');
    // Both Back controls restore the actual visited administrator view.
    await area('operations'); const previousOperation=await current(); await tab('errors');
    await page.locator('[data-act="adm-back"]').click();
    await page.waitForFunction(expected=>worldTest.admin.area===expected.area&&worldTest.admin.tab===expected.tab,previousOperation);
    assert.deepEqual(await current(),previousOperation);
    assert.equal(await page.locator('[data-act="adm-back"]').count(),1,'every administrator view retains a history Back control');
    await area('account');await tab('overview');
    await area('content');const previousContent=await current();await tab('risk');
    await page.evaluate(() => history.back());
    await page.waitForFunction(expected=>worldTest.admin.area===expected.area&&worldTest.admin.tab===expected.tab,previousContent);
    await page.evaluate(() => history.forward());
    await page.waitForFunction(()=>worldTest.admin.area==='content'&&worldTest.admin.tab==='risk');
    // Exercise the real embedded editor with the host guard: discard is asked once.
    await page.goto('https://fixture.test/world.html?admin=notice&actualNote=1'); await loaded();
    await page.getByLabel(/^서비스 공지/).waitFor();
    assert.equal(await page.getByLabel(/^서비스 공지/).getAttribute('maxlength'), '1000');
    await page.getByLabel(/^서비스 공지/).fill('새로 저장한 서비스 공지');
    await page.getByLabel(/^처리 사유/).fill('합성 테스트 공지 갱신');
    await page.getByRole('button', { name: '공지 저장', exact: true }).click();
    await page.getByText('공지를 저장했어요.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => worldTest.config.notice), '새로 저장한 서비스 공지', 'a confirmed notice save updates the World config immediately');
    await page.getByLabel(/^서비스 공지/).fill('아직 저장하지 않은 공지');
    acceptDialogs = false;
    await tab('spam');
    assert.deepEqual(await current(), { area: 'operations', tab: 'notice' });
    assert.equal(await page.getByLabel(/^서비스 공지/).inputValue(), '아직 저장하지 않은 공지');
    acceptDialogs = true; const dialogsBefore = dialogCount;
    await tab('spam');
    await page.getByText('도배 방지 기준', { exact: true }).waitFor();
    assert.equal(dialogCount, dialogsBefore + 1, 'the host-approved Note tab transition asks to discard only once');
    await area('content'); await tab('risk');
    await page.getByText('함께 걷는 이곳에 따뜻한 인사를 남겨요.', { exact: true }).waitFor();
    await page.locator('.na-more-actions summary').click();
    await page.getByRole('button', { name: '이 작성자의 카드 모두 보기', exact: true }).click();
    await page.waitForFunction(() => worldTest.admin.tab === 'cards');
    assert.deepEqual(await current(), { area: 'content', tab: 'cards' }, 'a card action updates the functional host navigation');
    assert.equal(await page.locator('.adm-navigation [aria-current="page"]').first().textContent(), '카드');
    if (process.env.ADMIN_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.ADMIN_SCREENSHOT_DIR, { recursive: true });
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(process.env.ADMIN_SCREENSHOT_DIR, 'admin-content-' + width + '.png'), fullPage: true });
        await area('operations');
        await page.getByLabel(/^서비스 공지/).waitFor();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(process.env.ADMIN_SCREENSHOT_DIR, 'admin-notice-' + width + '.png'), fullPage: true });
        await area('content'); await tab('cards');
        await page.getByText('함께 걷는 이곳에 따뜻한 인사를 남겨요.', { exact: true }).waitFor();
      }
    }
    assert.deepEqual(errors, []);
    console.log('PASS: five functional admin groups and unified content/notice routes, suspended-member shortcut, fortune purchase menu and direct route, module refresh hosts, pending and draft navigation guards, legacy Note activity link and last archive page recovery.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
