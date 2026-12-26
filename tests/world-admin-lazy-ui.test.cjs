const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const source=read('world.html');
const clean=source.replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/g,'');
const boot=clean.indexOf('j1(()=>H());gm(');
assert.ok(boot>0);
const fixture=clean.slice(0,boot)+[
  "const role = new URL(location.href).searchParams.get('fixtureRole');",
  "const calls = []; S={rpc:async(name)=>{calls.push(name);return {data:role==='admin' ? true : false};}};",
  "D.online=role!=='guest'; D.parkGuest=role==='guest'; D.user=D.online?{id:'fixture',user_metadata:{is_admin:true}}:null;",
  "g.tab = new URL(location.href).searchParams.get('tab') || 'hub';",
  "window.memberFixture={calls,state:g,actions:sr}; H();",
].join('\n')+'\n'+clean.slice(clean.indexOf('</script>',boot));

test('old administrator URLs use Agit settings and load no administrator assets',async t=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const requests=[];
  await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.hostname!=='fixture.test')return route.abort();
    requests.push(u.pathname);
    if(u.pathname==='/world.html')return route.fulfill({contentType:'text/html',body:fixture});
    const file=path.resolve(root,'.'+u.pathname);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
    return route.fulfill({path:file});
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const [query,role]of [['tab=admin','admin'],['admin=cards&from=park&place=park','member'],['area=payment&v=users','guest']]){
    await page.goto('https://fixture.test/world.html?'+query+'&fixtureRole='+role);
    await page.getByRole('heading',{name:'오쭈다 라운지 설정'}).waitFor();
    const url=new URL(page.url());
    assert.equal(url.searchParams.get('tab'),'my');
    assert.equal(url.searchParams.has('admin'),false);
    assert.equal(url.searchParams.has('area'),false);
    assert.equal(await page.locator('[data-act^="adm-"],#admin-preview-toggle,.adm-shell').count(),0);
    const link=page.getByRole('link',{name:'오쭈다 관리자 앱 다운로드'});
    if(role==='admin'){
      await link.waitFor();
      assert.equal(await link.getAttribute('href'),'/admin/app/');
    }else assert.equal(await link.count(),0);
    assert.equal(await page.evaluate(()=>memberFixture.calls.filter(name=>name==='is_admin').length),role==='guest'?0:1);
  }
  assert.deepEqual(requests.filter(pathname=>pathname.startsWith('/admin/')||pathname.includes('admin-preview')),[]);
  assert.deepEqual(errors,[]);
});
