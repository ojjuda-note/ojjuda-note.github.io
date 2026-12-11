const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const context=await browser.newContext({viewport:{width:1200,height:900}});
    await context.route('**/*',route=>route.abort());
    const page=await context.newPage();const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><main style="max-width:1100px;margin:20px auto;padding:16px"><div id="admin-root"></div></main>');
    await page.addStyleTag({content:read('admin/style.css')});
    await page.addStyleTag({content:read('admin/connections.css')});
    await page.evaluate(()=>{
      window.calls=[];window.mode='success';window.adminAllowed=true;window.adminId='fixture-admin';window.unsubscribed=0;
      Date.now=()=>Date.parse('2026-09-29T10:00:00Z');
      window.fetch=async(url,options)=>{
        calls.push({url,credentials:options.credentials,headers:options.headers});
        if(mode==='error')return{ok:false,status:403};
        const result=url.includes('/jobs?')?{jobs:[{name:'backup',status:'completed',conclusion:mode==='skipped'?'skipped':mode==='failed'?'failure':'success',
          completed_at:mode==='weekly'?'2026-09-23T08:08:33Z':mode==='old'?'2026-09-20T08:08:33Z':'2026-09-29T08:08:33Z',
          steps:[{name:'Back up, encrypt, upload and verify',conclusion:mode==='stepFailed'?'failure':'success'}]}]}:
          {workflow_runs:[{id:999,event:'push',status:'completed',conclusion:'success'},{id:123,event:'workflow_dispatch',status:'completed'}]};
        return{ok:true,json:async()=>result};
      };
      window.S={auth:{async getUser(){return{data:{user:adminId?{id:adminId}:null}}},
        onAuthStateChange(cb){window.authChanged=cb;return{data:{subscription:{unsubscribe(){unsubscribed++}}}}}},
        from(table){if(table!=='app_admins')throw new Error('Unexpected private data query');return{select(){return this},eq(_,id){if(id!==adminId)throw new Error('Wrong admin');return this},async maybeSingle(){return{data:adminAllowed?{user_id:adminId}:null}}}}};
    });
    await page.addScriptTag({content:read('admin/connections.js')});
    await page.evaluate(()=>{
      window.showConnections=()=>{
        window.connectionsController?.destroy();
        window.connectionsController=OjjudaConnections.mount({
          container:document.querySelector('#admin-root'),client:S,getAdminId:()=>adminId,isCurrent:()=>true
        });
      };
      showConnections();
    });
    await page.getByText('백업 성공 확인',{exact:true}).waitFor({timeout:10000});
    assert.ok(await page.locator('.oc-row').count()>=24);
    assert.equal(await page.getByRole('link',{name:'미리보기',exact:true}).count(),0);
    assert.match(await page.locator('.oc-directory').innerText(),/매주 일요일 오전 3시/);
    assert.match(await page.locator('.oc-directory').innerText(),/친구 쪽지/);
    assert.equal(await page.locator('.oc-summary').innerText(),'도메인\n가비아\n운영 DB·원본 사진\nSupabase\n외부 백업\n네이버클라우드');
    assert.ok(await page.locator('.oc-critical').count()>8);
    assert.equal(await page.locator('.oc-backup-status a').getAttribute('href'),'https://github.com/ojjuda-note/ojjuda-note.github.io/actions/runs/123','push-only success cannot stand in for a backup');
    assert.equal(await page.evaluate(()=>calls.every(c=>c.credentials==='omit'&&!('Authorization'in c.headers))),true);
    assert.equal(await page.locator('.oc-link').evaluateAll(links=>links.every(a=>a.rel.includes('noopener')&&a.href.startsWith('https://'))),true);
    await page.screenshot({path:'/tmp/ojjuda-connections-desktop.png'});
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'page fits phone width');
    assert.equal(await page.locator('.oc-table-wrap').evaluate(el=>el.scrollWidth>el.clientWidth),true);
    await page.locator('.oc-table-wrap').focus();await page.keyboard.press('ArrowRight');
    await page.waitForFunction(()=>document.querySelector('.oc-table-wrap').scrollLeft>0);
    await page.screenshot({path:'/tmp/ojjuda-connections-mobile.png'});
    for(const [mode,label]of [['weekly','백업 성공 확인'],['skipped','확인 필요 · 백업 미완료'],['failed','확인 필요 · 백업 미완료'],['stepFailed','확인 필요 · 백업 미완료'],['old','확인 필요 · 주간 백업 지연'],['error','현재 결과 조회 불가']]){
      await page.evaluate(value=>{window.mode=value},mode);
      await page.getByRole('button',{name:'백업 실행 결과 새로고침',exact:true}).click();
      await page.getByText(label,{exact:true}).waitFor();
    }
    await page.evaluate(()=>{adminAllowed=false;connectionsController.refresh()});
    await page.getByText('관리자 권한을 확인할 수 없어요. 다시 로그인해 주세요.',{exact:true}).waitFor();
    assert.equal(await page.locator('.oc-table').count(),0);
    await page.evaluate(()=>{adminAllowed=true;mode='success';showConnections()});
    await page.getByText('백업 성공 확인',{exact:true}).waitFor();
    await page.evaluate(()=>{adminId=null;authChanged('SIGNED_OUT',null)});
    assert.equal(await page.locator('.oc-table').count(),0);
    await page.evaluate(()=>connectionsController.destroy());
    assert.ok(await page.evaluate(()=>unsubscribed)>=2);
    assert.deepEqual(errors,[]);
    console.log('PASS: dedicated connections controller, 24-service inventory, auth/logout, no read-only cleanup, backup step/age/failure checks, mobile overflow and keyboard scrolling.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
