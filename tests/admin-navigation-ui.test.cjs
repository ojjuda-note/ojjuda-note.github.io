const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const origin = 'https://fixture.test';

function backend(role) {
  const user = {id:'11111111-1111-4111-8111-111111111111'};
  const query = {
    select() { return this; }, eq() { return this; }, order() { return this; },
    limit() { return this; },
    async maybeSingle() { return {data:role==='admin' ? {user_id:user.id} : null}; },
    then(yes, no) { return Promise.resolve({data:[]}).then(yes, no); }
  };
  window.OJJUDA_CONFIG = {supabaseUrl:location.origin, supabaseKey:'fixture'};
  window.supabase = {createClient:() => ({
    auth: {
      getUser:async()=>({data:{user:role==='guest' ? null : user}}),
      getSession:async()=>({data:{session:{user}}}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})
    },
    from:()=>query,
    schema() {return this;},
    rpc:async name=>({data:({
      is_note_moderator:true,
      photo_is_admin:true,
      admin_overview:{users:8,reports_open:2,open_reports:5},
      admin_pajang_answers_with_choices:{items:[],total_count:0}
    })[name] ?? []})
  })};
}

test('all Agit administrator menu tabs open their dedicated workspace', async t => {
  const browser = await chromium.launch({headless:true,
    executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args:['--no-sandbox','--disable-dev-shm-usage']});
  t.after(()=>browser.close());
  const context = await browser.newContext({viewport:{width:1280,height:900}});
  let role = 'guest';
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname.includes('@supabase/supabase-js')) {
      return route.fulfill({contentType:'text/javascript',body:'('+backend.toString()+')('+JSON.stringify(role)+')'});
    }
    if (url.origin!==origin) return route.abort();
    if (url.pathname==='/config.js') return route.fulfill({contentType:'text/javascript',body:''});
    const file = path.resolve(root, '.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
    if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
    return route.fulfill({path:file});
  });
  const page = await context.newPage(), errors=[];
  page.on('pageerror', error=>errors.push(error.message));
  for (const [identity, status] of [['guest','#auth-required'],['member','#no-permission']]) {
    role=identity;
    await page.goto(origin+'/admin/');
    await page.locator(status).waitFor();
    assert.equal(await page.locator('#workspace').isHidden(),true);
  }
  role='admin';
  await page.goto(origin+'/admin/');
  await page.locator('#admin-panel h2').waitFor();
  assert.equal(await page.locator('#workspace').getAttribute('data-admin-service'),'agit');
  assert.equal(await page.locator('#service-links a').last().getAttribute('href'),'/world.html?tab=my');
  const routes = await page.locator('#service-menu [data-act="adm-open"]').evaluateAll(items =>
    items.map(item => ({area:item.dataset.area, tab:item.dataset.v})));
  const headings = {
    messages:'쪽지 관리', groups:'그룹 관리', 'photo-stages':'포토땅따먹기 사진 검토',
    'drinking-prompts':'파티게임 질문·단어 관리', 'fortune-purchases':'운세·리듬 구매내역',
    overview:'운영 요약', errors:'오류 현황', settings:'첫 방문·무료 충전 설정', words:'금칙어'
  };
  assert.ok(routes.length >= 20);
  for (const tab of Object.keys(headings)) assert.ok(routes.some(route=>route.tab===tab),tab);
  for (const {area,tab} of routes) {
    await page.goto(origin+'/admin/?'+new URLSearchParams({from:'agit',admin:tab,area}));
    await page.locator('#workspace:not([hidden])').waitFor();
    const selected=page.locator('#service-menu [aria-current="page"]').first();
    assert.equal(await selected.getAttribute('data-v'),tab);
    const panel=page.locator('#admin-panel > section');
    await panel.locator('h2,h3,form,button').first().waitFor({state:'attached',timeout:6000}).catch(error=>{
      throw Error(tab+' workspace did not mount: '+error.message);
    });
    assert.equal(await panel.getByRole('alert').filter({hasText:'처리하지 못했어요'}).count(),0,tab);
    if (headings[tab]) assert.equal(await panel.getByRole('heading',{name:headings[tab],exact:true}).count(),1,tab);
    assert.equal(new URL(page.url()).pathname,'/admin/');
  }
  await page.goto(origin+'/admin/?from=agit');
  await page.locator('#workspace:not([hidden])').waitFor();
  const directory=page.locator('[data-admin-directory]');
  if(await directory.isVisible())await directory.click();
  await page.locator('[data-admin-folder="all"]').click();
  await page.locator('[data-act="adm-open"][data-v="messages"]').click();
  await page.getByRole('heading',{name:'쪽지 관리',exact:true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('admin'),'messages');
  await page.goBack();
  await page.getByRole('heading',{name:'운영 요약',exact:true}).waitFor();
  for (const width of [320,390,760,768,1280]) {
    await page.setViewportSize({width,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'width '+width);
  }
  assert.deepEqual(errors,[]);
  t.diagnostic(routes.map(({tab})=>tab).join(', '));
});
