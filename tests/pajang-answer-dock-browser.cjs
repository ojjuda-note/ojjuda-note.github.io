const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),feature=path.join(root,'features/pajang');
const origin='https://pajang-answer-dock.test';
function fixture(){
  const station={day:'2027-01-02',slot:'pm',question:{id:20184,kind:'question',
    q:['동네 행사에 참여한다면 어떤 역할에서 보람을 느낄 것 같나요?'],
    answers:['사람들이 즐길 프로그램을 만드는 역할이요.','행사가 원활하게 돌아가게 준비하는 일이요.','처음 온 사람이 편하게 참여하도록 돕는 일이요.']},
    nextAt:new Date(Date.now()+3600000).toISOString(),authenticated:true,remaining:3,
    me:{id:'pajang-me',name:'보리',region:'서울특별시',interest:'book'},
    people:[],signals:[],messages:[],locationEnabled:false,locationVersion:0,radarOn:false};
  const session={user:{id:'auth-owner',is_anonymous:false},access_token:'fixture-token'};
  const writes=window.answerDockWrites=[];
  const db={auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user:session.user},error:null}),
    onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};}},
    rpc(name,args){const q={setHeader(){return q;},abortSignal(){return q;},then(resolve,reject){return Promise.resolve().then(()=>{
      if(name==='pajang_member'&&args.p_action==='state')return {data:structuredClone(station),error:null};
      if(name==='pajang_member'&&['answer','edit-answer'].includes(args.p_action))writes.push(args);
      return {data:null,error:null};
    }).then(resolve,reject);}};return q;}};
  window.OjjudaGetClient=async()=>db;window.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
  window.pajangArt={};window.pajangLoadArt=async()=>undefined;window.pajangState=structuredClone(station);
}
(async()=>{
  const bundle=await fs.readFile(process.env.PAJANG_TEST_BUNDLE||path.join(feature,'assets/station.js'));
  const template=(await fs.readFile(path.join(feature,'station.html'),'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
    .replace('<main id="gate"','<main hidden id="gate"').replace('id="station" hidden','id="station"')
    .replace('</body>','<script src="/fixture.js"></script><script src="/program.js"></script></body>');
  const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
  try{
    const context=await browser.newContext({viewport:{width:681,height:468},locale:'ko-KR'});
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
      if(url.pathname==='/features/pajang/station.html')return route.fulfill({contentType:'text/html',body:template});
      if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:`(${fixture.toString()})();`});
      if(url.pathname==='/program.js')return route.fulfill({contentType:'text/javascript',body:bundle});
      if(!/\.(?:css|svg|woff2?|webp|png)$/.test(url.pathname))return route.abort();
      const file=path.resolve(root,'.'+url.pathname);if(!file.startsWith(root+path.sep))return route.abort();
      try{return await route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
    });
    const page=await context.newPage();page.setDefaultTimeout(10000);
    const geometry=()=>page.evaluate(()=>{
      const rect=s=>document.querySelector(s)?.getBoundingClientRect().toJSON();
      return {save:rect('.pajang-answer-card .balance-actions .primary'),editor:rect('.pajang-written textarea'),dock:rect('.station-nav'),header:rect('.pajang-mast')};
    });
    for(const [width,height] of [[681,468],[390,844],[320,568]]){
      await page.setViewportSize({width,height});await page.goto(origin+'/features/pajang/station.html');
      const custom=page.getByRole('radio',{name:'직접 쓰기',exact:true});await custom.waitFor();
      await page.locator('.pj-answer-custom').click();
      await page.locator('.pajang-written textarea').waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      let boxes=await geometry();
      assert.ok(boxes.save.bottom<=boxes.dock.top-2&&boxes.editor.top>=boxes.header.bottom-1,JSON.stringify({width,height,boxes}));
      assert.equal(await page.locator('.pajang-answer-card .balance-actions .primary').isDisabled(),true);
      await page.locator('.pj-answer-list .pj-visual-option').first().click();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));boxes=await geometry();
      assert.ok(boxes.save.bottom<=boxes.dock.top-2,JSON.stringify({width,height,boxes}));
      assert.equal(await page.evaluate(()=>answerDockWrites.length),0,'selecting samples stays local until explicit save');
      console.log('PASS today editor and save above dock',width,height);
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
