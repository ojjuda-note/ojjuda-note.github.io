const assert=require('node:assert/strict');
const {existsSync,mkdirSync}=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const atlas=path.join(root,'games/yut/assets/minhwa-boards-v1.webp');

async function fixture(fail,run){
  let browser,context,release;
  const errors=[];let requests=0;
  const gate=new Promise(resolve=>{release=resolve;});
  try{
    const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||(existsSync('/tmp/chromium')?'/tmp/chromium':null);
    browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(executablePath?{executablePath}:{})});
    context=await browser.newContext({viewport:{width:320,height:820},hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'});
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://fixture.test')return route.fulfill({status:404,body:''});
      if(url.pathname.endsWith('/minhwa-boards-v1.webp')){
        requests++;await gate;
        return fail?route.abort('failed'):route.fulfill({path:atlas,contentType:'image/webp'});
      }
      if(url.pathname==='/theme-art.html')return route.fulfill({contentType:'text/html',body:`<!doctype html>
        <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body{margin:0;background:#eee7d8;font-family:system-ui}#board{width:320px;height:390px;display:block}.retired{position:absolute;left:-2000px;width:320px}#retired-board{width:320px;height:390px}canvas{max-width:100%}</style>
        <canvas id="board"></canvas><section id="picker"></section>
        <section class="retired"><canvas id="retired-board"></canvas><div id="retired-picker"></div></section>
        <script type="module">
          import {createBoard} from '/games/yut/board.mjs';
          import {themePicker} from '/games/yut/customize.mjs';
          import {THEME_IDS,loadThemeArt} from '/games/yut/themes.mjs?v=20261216-yut-taegeuk1';
          const paints=[],drawImage=CanvasRenderingContext2D.prototype.drawImage;
          CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
            if(source instanceof HTMLImageElement&&source.src.includes('minhwa-boards-v1.webp')){
              paints.push({owner:this.canvas.closest('[id]')?.id??'',crop:args.slice(0,4)});
            }
            return drawImage.call(this,source,...args);
          };
          const canvas=document.getElementById('board');let hit=null;
          const board=createBoard(canvas,node=>{hit=node;}),retiredBoard=createBoard(document.getElementById('retired-board'));
          const picker=themePicker(document,{value:'forest'}),retiredPicker=themePicker(document,{value:'winter'});
          document.getElementById('picker').append(picker.element);document.getElementById('retired-picker').append(retiredPicker.element);
          picker.element.querySelector('summary').click();
          board.setTargets([0,1,5,10,15,20,22,24,28]);
          const map=()=>{
            const rect=canvas.getBoundingClientRect(),hits=[];
            for(let y=5;y<rect.height;y+=10)for(let x=5;x<rect.width;x+=10){
              hit=null;canvas.dispatchEvent(new MouseEvent('click',{clientX:rect.left+x,clientY:rect.top+y}));hits.push(hit);
            }
            return hits;
          };
          window.art={paints,map,load:loadThemeArt,ids:THEME_IDS.filter(id=>id!=='taegeuk'),
            retire(){retiredBoard.destroy();retiredPicker.destroy();retiredPicker.destroy();},
            theme:id=>board.setTheme(id),
            targets:on=>board.setTargets(on?[0,1,5,10,15,20,22,24,28]:[]),
            selection(){
              board.setTheme('storybook');board.setTargets([]);
              board.setState({activeTeam:0,pieces:[{team:0,index:0,node:21,animal:12}],snap:true});
              board.setMoves([{team:0,index:0,from:21,to:22,label:'도착'}],0);
            },
            anotherPicker(){const p=themePicker(document);document.getElementById('picker').append(p.element);return p;},
            finish(){board.destroy();picker.destroy();}
          };
          window.ready=true;
        </script>`});
      const file=path.join(root,url.pathname);
      if(!file.startsWith(root+path.sep)||!existsSync(file))return route.fulfill({status:404,body:''});
      return route.fulfill({path:file,contentType:/\.(mjs|js)$/.test(file)?'text/javascript':undefined});
    });
    await page.goto('https://fixture.test/theme-art.html',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.ready);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await run({page,release,requests:()=>requests});
    assert.deepEqual(errors,[]);
  }finally{release();try{await context?.close();}finally{await browser?.close();}}
}

test('one delayed real atlas refreshes the board cache and all live previews without moving targets',async()=>{
  assert.equal(existsSync(atlas),true,'the shipped atlas is required for this browser check');
  await fixture(false,async({page,release,requests})=>{
    const before=await page.evaluate(()=>art.map());
    assert.equal(new Set(before.filter(value=>value!==null)).size,9);
    assert.deepEqual(await page.evaluate(()=>art.paints),[]);
    await page.evaluate(()=>art.retire());release();assert.equal(await page.evaluate(()=>art.load()),true);
    await page.waitForFunction(()=>art.paints.some(p=>p.owner==='board')&&art.paints.filter(p=>p.owner==='picker').length>=7);
    assert.equal(requests(),1);
    const painted=await page.evaluate(()=>art.paints);
    assert.equal(painted.some(p=>p.owner.startsWith('retired')),false,'destroyed canvases must not redraw after the late load');
    assert.equal(new Set(painted.filter(p=>p.owner==='picker').map(p=>p.crop.join(','))).size,6);
    const ids=await page.evaluate(()=>art.ids);
    for(const [slot,id] of ids.entries()){
      await page.evaluate(id=>art.theme(id),id);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.deepEqual(await page.evaluate(()=>art.map()),before,'theme art cannot change the click map: '+id);
      assert.deepEqual(await page.evaluate(()=>art.paints.filter(p=>p.owner==='board').at(-1).crop),[slot%3*512,Math.floor(slot/3)*512,512,512]);
      if(process.env.YUT_THEME_PROOF_DIR){
        mkdirSync(process.env.YUT_THEME_PROOF_DIR,{recursive:true});
        await page.evaluate(()=>art.targets(false));
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        await page.locator('#board').screenshot({path:path.join(process.env.YUT_THEME_PROOF_DIR,'board-'+id+'-320.png')});
        await page.evaluate(()=>art.targets(true));
      }
    }
    if(process.env.YUT_THEME_PROOF_DIR){
      await page.evaluate(()=>art.selection());
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await page.locator('#board').screenshot({path:path.join(process.env.YUT_THEME_PROOF_DIR,'board-legal-target-320.png')});
    }
    assert.equal(requests(),1);await page.evaluate(()=>art.finish());
  });
});

test('a failed real image request leaves the board clickable and later pickers do not retry it',async()=>{
  await fixture(true,async({page,release,requests})=>{
    const before=await page.evaluate(()=>art.map());
    await page.evaluate(()=>art.retire());release();assert.equal(await page.evaluate(()=>art.load()),false);
    await page.evaluate(()=>{const p=art.anotherPicker();p.destroy();});
    await page.evaluate(()=>new Promise(requestAnimationFrame));
    assert.deepEqual(await page.evaluate(()=>art.map()),before);
    assert.deepEqual(await page.evaluate(()=>art.paints),[]);assert.equal(requests(),1);
    await page.evaluate(()=>art.finish());
  });
});
