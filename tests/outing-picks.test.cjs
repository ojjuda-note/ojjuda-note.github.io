// Local fixtures only. No account, live RPC or location access.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

test('나들이 추천 · 회원 구분, 등록과 재시도, 반응, 좁은 화면', async t => {
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  t.after(() => browser.close());
  const p = await browser.newPage({viewport:{width:320,height:568}});
  p.setDefaultTimeout(3500);
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const url = new URL(r.request().url());
    const filename = path.join(__dirname,'..',url.pathname);
    if (url.host !== 'preview.test' || (url.pathname !== '/doori/index.html' &&
        url.pathname !== '/features/doori/picks.js' && !url.pathname.endsWith('.css')) ||
        !fs.existsSync(filename)) return r.abort();
    return r.fulfill({path:filename});
  });
  await p.addInitScript(() => {
    window.calls = [];
    const session = {user:{id:'member'}};
    const publicRow = {id:'example',name:'<em>꽃길</em>',address:'대전 유성구 공원로',reason:'꽃이 예뻐요',status:'approved',want:2};
    window.ojjudaSupabase = {
      auth:{
        async getSession() {return {data:{session:window.member ? session:null}};},
        onAuthStateChange(fn) {window.signout=fn;return {data:{subscription:{unsubscribe(){}}}};}
      },
      rpc(name,args) {
        return {async abortSignal() {
          window.calls.push({name,args});
          if (window.fail) {const message=window.fail;window.fail=null;return {error:{message}};}
          switch (name) {
            case 'outing_suggestions':
              return {data:args.p_scope==='public' ? [publicRow] : window.mine || []};
            case 'outing_react':
              return {data:{want:args.p_reaction==='want'?3:2,visited:0,reaction:args.p_reaction}};
            case 'outing_suggest':
              window.mine=[{...publicRow,mine:true,status:'pending',name:args.p_name}];
              return {data:{id:args.p_id,status:'pending'}};
            case 'outing_suggestion_delete':
              window.mine=[];
              return {data:true};
            default: throw Error('Unexpected RPC');
          }
        }};
      }
    };
  });
  await p.goto('https://preview.test/doori/index.html');
  const screenshot = async (element,name) => {
    if (process.env.PICKS_PROOF) await element.screenshot({path:'../picks-'+name+'.png'});
  };
  const fits = async () => {
    assert.deepEqual(await p.locator('.summary,.op-sheet,.op-nav,.op-body,.op-form').evaluateAll(els =>
      els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e=>[e.className,e.scrollWidth,e.clientWidth])),[]);
  };
  const click = name => p.getByRole('button',{name,exact:true}).click();
  const trigger = p.locator('#outing-picks');
  await p.locator('#count').evaluate(e=>e.textContent='가까운 순 · 1,883곳 중 25곳');
  await screenshot(p.locator('.summary'),'after');
  await trigger.click();
  await p.locator('.op-body a[href*="auth=login"]').waitFor();
  assert.equal(await p.evaluate(()=>calls.length),0);
  await click('닫기');
  await p.evaluate(() => {window.member=true;window.fail='offline';});
  await trigger.click();
  await click('다시 시도');
  await p.locator('.op-card').waitFor();
  assert.equal(await p.locator('.op-card em').count(),0);
  assert.equal(await p.locator('.op-card h3').innerText(),'<em>꽃길</em>');
  await click('가보고 싶어요 2');
  await click('가보고 싶어요 3');
  await p.locator('.op-actions [aria-pressed=false]').first().waitFor();
  assert.equal(await p.evaluate(()=>calls.at(-1).args.p_reaction),null);
  await fits();
  await screenshot(p.locator('.op-sheet'),'list');
  await click('추천 쓰기');
  await p.locator('.op-nav select').selectOption('festival');
  await p.evaluate(()=>dispatchEvent(new CustomEvent('ojjuda:outing-catalog',{detail:[
    {kind:'event',p:{name:'지역축제',address:'대전 유성구 대학로',lat:36.3,lng:127.5,start:'2099-01-01',end:'2099-01-02'}}
  ]})));
  const inputs = p.locator('.op-form input[type=text]');
  await inputs.first().fill('지역');
  await p.locator('.op-matches button').click();
  assert.equal(await inputs.last().inputValue(),'대전 유성구 대학로');
  await inputs.first().fill('다른 이름');
  assert.equal(await inputs.last().inputValue(),'');
  assert.deepEqual(await p.locator('.op-form input[type=date]').evaluateAll(els=>els.map(e=>e.value)),['','']);
  await inputs.first().fill('지역');
  await p.locator('.op-matches button').click();
  await p.locator('.op-form textarea').fill('가족과 함께 가기 좋아요.');
  await fits();
  await screenshot(p.locator('.op-sheet'),'form');
  await p.locator('input[type=file]').evaluate(async el=>{
    const canvas=document.createElement('canvas');
    canvas.width=880;
    const blob=await new Promise(resolve=>canvas.toBlob(resolve));
    const dt=new DataTransfer();
    dt.items.add(new File([blob],'local.png',{type:'image/png'}));
    el.files=dt.files;
    el.dispatchEvent(new Event('change'));
  });
  await p.locator('.op-preview img').waitFor();
  assert.equal(await p.locator('.op-preview img').evaluate(async img=>{await img.decode();return img.naturalWidth;}),640);
  await p.evaluate(()=>window.fail='offline');
  await click('추천 보내기');
  await p.locator('.op-problem').waitFor();
  await click('추천 보내기');
  await p.getByText('검토 중',{exact:true}).waitFor();
  assert.equal(await p.evaluate(()=>{
    const [a,b]=calls.filter(c=>c.name==='outing_suggest').map(c=>c.args);
    return a.p_id===b.p_id && b.p_kind==='festival' && b.p_lat===36.3 && b.p_lng===127.5 &&
      b.p_start==='2099-01-01' && b.p_end==='2099-01-02' && b.p_photo.startsWith('data:image/jpeg;base64,');
  }),true);
  p.once('dialog', d=>d.accept());
  await click('삭제');
  await p.getByText('아직 보낸 추천이 없어요.').waitFor();
  for (const [width,height,type] of [[390,844,'date'],[1280,800,'restaurant']]) {
    await p.setViewportSize({width,height});
    await click('추천 쓰기');
    await p.locator('.op-nav select').selectOption(type);
    await inputs.first().fill('산책길');
    await inputs.last().fill('대전 유성구 대학로');
    await p.locator('.op-form textarea').fill('풍경이 좋아요.');
    await fits();
    await screenshot(p.locator('.op-sheet'),'form'+width);
    await p.evaluate(()=>window.fail='duplicate_place');
    await click('추천 보내기');
    await p.getByText(/이미 추천된 곳/).waitFor();
    assert.equal(await p.evaluate(kind=>{
      const {args}=calls.at(-1);
      return args.p_kind===kind && args.p_lat===null && args.p_lng===null &&
        args.p_photo===null && args.p_start===null && args.p_end===null;
    },type),true);
    if (width===390) {
      p.once('dialog',d=>d.accept());
      await click('모두');
    }
  }
  await p.evaluate(()=>signout('SIGNED_OUT',null));
  await p.locator('.op-sheet').waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
});
