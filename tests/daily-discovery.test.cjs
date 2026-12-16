const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');

test('daily constellation story changes only through its own page navigation',async t=>{
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:640}});
  page.setDefaultTimeout(10000);
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://fixture.test')return route.abort();
    const file=path.join(__dirname,'..',url.pathname);
    if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
    return route.fulfill({path:file});
  });
  await page.goto('https://fixture.test/star/stories.html');
  const daily=page.getByRole('link',{name:/오늘의 별자리 이야기/});
  const first=await daily.getAttribute('href');
  await daily.click();await page.locator('#page article').waitFor();
  await page.getByRole('link',{name:'별자리 목록',exact:true}).click();
  assert.notEqual(await daily.getAttribute('href'),first);
  assert.match(await daily.innerText(),/1 \/ /);
});
