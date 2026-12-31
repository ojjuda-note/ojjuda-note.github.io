const {chromium}=require('playwright');
const fs=require('fs'), http=require('http'), assert=require('assert/strict'), path=require('path');
const base=process.cwd(); let mode='success', reads=0;
const release=JSON.parse(fs.readFileSync('admin/app/release.json'));
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/admin/app/release.json'){
  reads++; if(mode==='fail'){res.writeHead(503);res.end();return;}
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify(mode==='wrong'?{...release,packageName:'kr.ojjuda.admin'}:release));return;
 }
 if(url.pathname==='/admin/app/icon-preview.mjs'){res.setHeader('Content-Type','text/javascript');res.end('');return;}
 let p=path.join(base,url.pathname);
 if(p.endsWith('/'))p+='index.html';
 if(!fs.existsSync(p)){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',p.endsWith('.mjs')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');
 res.end(fs.readFileSync(p))
});
(async()=>{
 server.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:320,height:700}});
 let errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url='http://127.0.0.1:'+server.address().port+'/admin/app/';
 await page.goto(url);await page.locator('#release-details').waitFor({state:'visible'});
 const compare=page.getByRole('button',{name:'비교하기'}), input=page.locator('#installed-version'), status=page.locator('#release-status'), link=page.locator('#release-download');
 assert.match(await status.textContent(),/입력하면/);
 assert.equal(await link.getAttribute('href'),'/admin/app/ojjuda-admin.apk?v=15-'+release.sha256);
 await input.fill('0.9.5');await compare.click();assert.match(await status.textContent(),/새 버전/);
 await page.reload();await page.locator('#release-details').waitFor({state:'visible'});assert.equal(await input.inputValue(),'0.9.5');
 await input.fill('0.9.6');await compare.click();assert.match(await status.textContent(),/같아요/);
 await input.fill('0.10.0');await compare.click();assert.equal(await link.isVisible(),false);
 await page.locator('#installed-forget').click();assert.equal(await input.inputValue(),'');assert.equal(await link.isVisible(),true);
 mode='fail';await page.locator('#release-retry').click();await page.waitForFunction(()=>document.querySelector('#release-status').textContent.includes('못했어요'));assert.equal(await link.isVisible(),false);
 mode='wrong';await page.locator('#release-retry').click();await page.waitForFunction(()=>document.querySelector('#release-status').textContent.includes('못했어요'));assert.equal(await link.isVisible(),false);
 mode='success';await page.locator('#release-retry').click();await page.locator('#release-details').waitFor({state:'visible'});
 for(const w of [320,360,390,1280]){
  await page.setViewportSize({width:w,height:700});
  const m=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth,button:document.querySelector('#installed-form .action').getBoundingClientRect().height,link:document.querySelector('#release-download').getBoundingClientRect().height}));assert.ok(m.width<=m.viewport,JSON.stringify(m));assert.ok(m.button>=44&&m.link>=44);console.log('viewport PASS',w);
 }
 assert.deepEqual(errors,[]);console.log('PASS: unknown, update, reload, current, no downgrade, reset, failure, wrong package, retry',reads);
 await browser.close();server.close();
})().catch(e=>{console.error(e);server.close();process.exit(1)});
