const assert=require('node:assert/strict');
const {readFileSync,existsSync,mkdirSync}=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');

async function fixture(run){
  let browser,context;
  const errors=[];
  try{
    const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||(existsSync('/tmp/chromium')?'/tmp/chromium':null);
    browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(executablePath?{executablePath}:{})});
    context=await browser.newContext({viewport:{width:320,height:568},hasTouch:true,deviceScaleFactor:1,reducedMotion:'no-preference'});
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    await page.clock.install({time:new Date('2026-12-15T12:00:00Z')});
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://fixture.test')return route.fulfill({status:404,body:''});
      if(url.pathname==='/presentation.html')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/games/yut/presentation.css"><style>body{margin:0;font-family:system-ui;background:white}.scene{position:relative;width:320px;height:305px;background:#e1e7d9}#target{position:absolute;left:105px;top:30px;width:110px;height:44px}</style><section class="scene"><button id="target">말 선택</button></section><div id="victory" style="margin:8px;width:284px"></div><script type="module">
        import {createActionPresentation,createVictoryPortrait} from '/games/yut/presentation.mjs';
        window.testReduced=false;window.targetTouches=0;document.getElementById('target').onclick=()=>window.targetTouches++;
        window.team={name:'산호',color:'#ed7057',mark:'●'};
        window.actions=createActionPresentation(document.querySelector('.scene'),{reduced:()=>window.testReduced});
        window.victory=animals=>document.getElementById('victory').replaceChildren(createVictoryPortrait({team,animals,document}));
        window.ready=true;
      </script>`});
      const file=path.join(root,url.pathname);
      if(!file.startsWith(root+path.sep)||!existsSync(file))return route.fulfill({status:404,body:''});
      return route.fulfill({body:readFileSync(file),contentType:file.endsWith('.css')?'text/css':'text/javascript'});
    });
    await page.goto('https://fixture.test/presentation.html');await page.waitForFunction(()=>window.ready);
    await run(page);
    assert.deepEqual(errors,[]);
  }finally{try{await context?.close();}finally{await browser?.close();}}
}

test('a newer action survives the old deadline, while clear, hidden pages and destroy cancel presentation',async()=>{
  await fixture(async page=>{
    await page.evaluate(()=>actions.show('capture',{team,animal:12,count:2}));
    const host=page.locator('.yut-action-presentation');
    assert.equal(await host.getAttribute('aria-hidden'),'true');
    await page.locator('#target').tap();
    assert.equal(await page.evaluate(()=>targetTouches),1,'the portrait cannot intercept a board target');
    assert.equal(await host.isHidden(),true,'a new board gesture clears the visual panel immediately');
    await page.evaluate(()=>actions.show('capture',{team,animal:12,count:2}));
    await page.clock.runFor(500);
    await page.evaluate(()=>actions.show('carry',{team,animal:21,count:2}));
    await page.clock.runFor(300);
    assert.equal(await host.isVisible(),true,'the replaced capture deadline cannot clear the new carry');
    assert.equal(await host.getAttribute('data-kind'),'carry');
    await page.clock.runFor(460);
    assert.equal(await host.isHidden(),true);
    await page.evaluate(()=>{actions.show('finish',{team,animal:3});actions.clear();});
    await page.clock.runFor(1000);assert.equal(await host.isHidden(),true);
    await page.evaluate(()=>{actions.show('capture',{team,animal:12});Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
    assert.equal(await host.isHidden(),true);
    assert.equal(await page.evaluate(()=>actions.show('finish',{team,animal:12})),false);
    await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});actions.show('finish',{team,animal:12});window.dispatchEvent(new PageTransitionEvent('pagehide'));});
    assert.equal(await host.isHidden(),true);
    await page.evaluate(()=>{actions.show('carry',{team,animal:12});actions.destroy();actions.destroy();});
    await page.clock.runFor(2000);
    assert.equal(await host.count(),0);
    assert.equal(await page.evaluate(()=>actions.show('finish',{team,animal:12})),false);
  });
});

test('reduced motion is immediately static and the winner strip retains selected character IDs',async()=>{
  await fixture(async page=>{
    await page.evaluate(()=>{window.testReduced=true;actions.show('capture',{team,animal:12,count:2});victory([12,21]);});
    for(const selector of ['.yut-action-card','.yut-action-portrait']){
      const style=await page.locator(selector).evaluate(node=>{const s=getComputedStyle(node);return {animation:s.animationName,transform:s.transform,opacity:s.opacity};});
      assert.deepEqual(style,{animation:'none',transform:'none',opacity:'1'});
    }
    const card=await page.locator('.yut-action-card').boundingBox();
    assert.ok(card.x>=0&&card.x+card.width<=320&&card.y+card.height<=100,'the short scene-top panel fits a 320px viewport');
    assert.deepEqual(await page.locator('.yut-victory-animal').evaluateAll(nodes=>nodes.map(node=>Number(node.dataset.animal))),[12,21]);
    assert.equal(await page.locator('.yut-victory-portrait').getAttribute('aria-hidden'),'true');
    for(const canvas of await page.locator('.yut-action-portrait,.yut-victory-animal').all()){
      assert.equal(await canvas.evaluate(node=>node.getContext('2d').getImageData(0,0,node.width,node.height).data.some(value=>value!==0)),true,'the real character renderer paints the requested portrait');
    }
    if(process.env.YUT_PRESENTATION_PROOF_DIR){
      mkdirSync(process.env.YUT_PRESENTATION_PROOF_DIR,{recursive:true});
      await page.screenshot({path:path.join(process.env.YUT_PRESENTATION_PROOF_DIR,'action-capture-and-victory-320.png')});
      for(const [kind,animal,count] of [['carry',21,2],['finish',3,1]]){
        await page.evaluate(({kind,animal,count})=>actions.show(kind,{team,animal,count}),{kind,animal,count});
        await page.screenshot({path:path.join(process.env.YUT_PRESENTATION_PROOF_DIR,'action-'+kind+'-and-victory-320.png')});
      }
    }
    await page.evaluate(()=>{window.testReduced=false;actions.show('carry',{team,animal:21});});
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await page.locator('.yut-action-card').evaluate(node=>getComputedStyle(node).animationName),'none','an OS change also stops an already visible animation');
    await page.clock.runFor(760);
    assert.equal(await page.locator('.yut-action-presentation').isHidden(),true);
  });
});
