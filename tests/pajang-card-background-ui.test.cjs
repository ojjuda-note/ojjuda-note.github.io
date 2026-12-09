const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const test=require('node:test');
const {createRequire}=require('node:module');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'..');
const feature=path.join(root,'features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const origin='https://pajang-card-background.test';
const person={id:'11111111-1111-4111-8111-111111111111',name:'보리',region:'서울특별시',interest:'book',avatarId:101,gender:'male'};
const photoIds=['22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'];
const photoRows=photoIds.map((id,index)=>({id,slot:index+1,path:person.id+'/'+id+'.jpg'}));

// The transport and accounts are synthetic; React components, image decoding,
// dialog layout and styles are the production code. No uploaded user image is used.
function installFixture(input){
  const options=new URLSearchParams(location.search);
  const copy=value=>structuredClone(value);
  const own=input.person.id;
  const listeners=new Set();
  let session={user:{id:'fixture-owner',is_anonymous:false},access_token:'fixture-token'};
  const photos=options.has('empty')?[]:copy(input.photoRows);
  const privatePhotos=options.has('privateEmpty')?[]:input.photoRows.map((photo,index)=>{
    const id='55555555-5555-4555-8555-'+String(index+1).padStart(12,'0');
    return {id,slot:index+1,path:own+'/'+id+'.jpg'};
  });
  if(options.has('full'))for(let slot=photos.length+1;slot<=10;slot++){
    const id='44444444-4444-4444-8444-'+String(slot).padStart(12,'0');
    photos.push({id,slot,path:own+'/'+id+'.jpg'});
  }
  const reservations=new Map(),stored=new Map();
  let selected=options.has('selected')&&photos[0]?{...photos[0],position:{x:50,y:50}}:null;
  const c=window.coverFixture={person:input.person,photos,privatePhotos,calls:[],writes:[],requests:[],uploads:[],removed:[],saved:0,uploaded:0,changed:0,busy:[],
    failSave:false,failPhoto:false,failUpload:false,holdSave:false,holdUpload:false,pending:[],pendingUploads:[],revoked:[],unexpected:[],
    changeUser(id){
      session=id?{user:{id,is_anonymous:false},access_token:'next-fixture-token'}:null;
      for(const listener of listeners)listener(id?'SIGNED_IN':'SIGNED_OUT',session);
    },
    finishSave(){for(const finish of c.pending.splice(0))finish();},
    finishUpload(){for(const finish of c.pendingUploads.splice(0))finish();},
    selectedBackground(){return copy(selected);}
  };
  const revoke=URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL=url=>{c.revoked.push(url);revoke(url);};
  const canvas=document.createElement('canvas');canvas.width=720;canvas.height=960;
  const ctx=canvas.getContext('2d'),gradient=ctx.createLinearGradient(0,0,720,960);
  gradient.addColorStop(0,'#9dcfd2');gradient.addColorStop(.5,'#e4d0aa');gradient.addColorStop(1,'#3c6474');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,720,960);
  ctx.fillStyle='#f5efe4';ctx.fillRect(90,130,540,330);ctx.fillStyle='#a4795e';ctx.fillRect(90,460,540,38);
  const jpeg=new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));
  const landscape=document.createElement('canvas');landscape.width=960;landscape.height=720;
  landscape.getContext('2d').drawImage(canvas,0,0,960,720);
  const landscapeJpeg=new Promise(resolve=>landscape.toBlob(resolve,'image/jpeg',.85));
  const fitted=document.createElement('canvas');fitted.width=1080;fitted.height=1000;
  fitted.getContext('2d').drawImage(canvas,0,0,1080,1000);
  const fittedJpeg=new Promise(resolve=>fitted.toBlob(resolve,'image/jpeg',.85));
  const nativeFetch=window.fetch.bind(window);
  window.fetch=async(url,init)=>{
    if(String(url).includes('/storage/v1/object/authenticated/pajang-exchange-photos/')){
      c.requests.push({url:String(url),authorization:init.headers.Authorization,cache:init.cache});
      const filePath=String(url).split('/pajang-exchange-photos/')[1];
      if(c.failPhoto||!session||![...photos,...privatePhotos].some(photo=>photo.path===filePath))return new Response('',{status:403});
      const fallback=options.has('fitted')?fittedJpeg:filePath===input.photoRows[1].path?landscapeJpeg:jpeg;
      return new Response(stored.get(filePath)??await fallback,{status:200,headers:{'content-type':'image/jpeg'}});
    }
    return nativeFetch(url,init);
  };
  function query(run){
    let promise,signal;
    return {abortSignal(value){signal=value;return this;},then(resolve,reject){promise??=Promise.resolve().then(()=>run(signal));return promise.then(resolve,reject);}};
  }
  const db={auth:{getSession:async()=>({data:{session},error:null}),
    onAuthStateChange(listener){listeners.add(listener);return {data:{subscription:{unsubscribe(){listeners.delete(listener);}}}};}},
    storage:{from(bucket){return {async upload(filePath,body,settings){
      c.uploads.push({bucket,path:filePath,size:body.size,type:body.type,settings:copy(settings),signature:Array.from(new Uint8Array(await body.slice(0,3).arrayBuffer()))});
      if(c.holdUpload)await new Promise(resolve=>c.pendingUploads.push(resolve));
      if(c.failUpload)return {data:null,error:{message:'upload connection failed'}};
      const reserved=[...reservations.values()].find(entry=>entry.photo.path===filePath);
      if(!reserved)return {data:null,error:{message:'photo reservation required'}};
      stored.set(filePath,body);(reserved.purpose==='background'?photos:privatePhotos).push(copy(reserved.photo));c.uploaded++;
      return {data:{path:filePath},error:null};
    },async remove(paths){
      c.removed.push({bucket,paths:copy(paths)});
      for(const filePath of paths)stored.delete(filePath);
      return {data:paths.map(name=>({name})),error:null};
    }};}},
    rpc(name,args){return query(async()=>{
      c.calls.push({name,args:copy(args)});
      if(name==='pajang_photos'||name==='pajang_background_photos'){
        const purpose=name==='pajang_background_photos'?'background':'exchange';
        const library=purpose==='background'?photos:privatePhotos;
        if(args.p_action==='list')return {data:copy(library),error:null};
        if(args.p_action==='reserve'){
          const slot=Array.from({length:10},(_,index)=>index+1).find(value=>!library.some(photo=>photo.slot===value)&&![...reservations.values()].some(entry=>entry.purpose===purpose&&entry.photo.slot===value));
          if(!slot)return {data:null,error:{message:'photo limit'}};
          const photo={id:args.p_photo,slot,path:own+'/'+args.p_photo+'.jpg'};
          reservations.set(photo.id,{photo,purpose});return {data:copy(photo),error:null};
        }
        if(args.p_action==='release'){
          reservations.delete(args.p_photo);const index=library.findIndex(photo=>photo.id===args.p_photo);
          if(index>=0)library.splice(index,1);
          if(purpose==='background'&&selected?.id===args.p_photo)selected=null;
          return {data:{},error:null};
        }
      }
      if(name==='pajang_card_background'){
        if(args.p_publish===true||args.p_clear===true){
          c.writes.push(copy(args));
          if(c.holdSave)await new Promise(resolve=>c.pending.push(resolve));
          if(c.failSave)return {data:null,error:{message:'connection failed'}};
          const photo=photos.find(photo=>photo.id===args.p_photo);
          if(!args.p_clear&&!photo)return {data:null,error:{message:'background photo required'}};
          const x=args.p_position_x??50,y=args.p_position_y??50;
          if(![x,y].every(value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100))return {data:null,error:{message:'invalid position'}};
          selected=args.p_clear?null:{...photo,position:{x,y}};
        }
        return {data:{person:own,photo:copy(selected)},error:null};
      }
      c.unexpected.push(name);return {data:null,error:{message:'unexpected RPC'}};
    });}
  };
  window.OjjudaGetClient=async()=>db;
  window.OJJUDA_CONFIG={supabaseUrl:origin,supabaseKey:'fixture-publishable-key'};
}

test('card backgrounds require explicit publication and remain usable on mobile',async t=>{
  const output=await build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import {useEffect,useRef,useState} from 'react';
    import {CardBackgroundEditor,PersonCover} from './src/app/card-background';
    import {ProfileCharacter} from './src/app/profile-character';
    import {MyExchangePhotos} from './src/app/exchange-photos';
    const fixture=window.coverFixture;
    function App(){
      const [open,setOpen]=useState(true),[cover,setCover]=useState(fixture.photos[0]??null);
      const dialog=useRef(null),[busy,setBusy]=useState(false);
      const [mode,setMode]=useState(new URLSearchParams(location.search).get('mode'));
      useEffect(()=>{if(open&&dialog.current&&!dialog.current.open)dialog.current.showModal();},[open]);
      window.hideFixture=()=>setOpen(false);
      window.openFixture=()=>{setMode(null);setOpen(true);};
      window.showSavedFixtureCover=()=>{setCover(fixture.selectedBackground());setOpen(false);setMode('cover');};
      window.clearFixtureCover=()=>setCover(null);
      if(mode==='profile')return <section className='station-account innerpage'><div className='ojjuda-settings'>
        <section className='profile-inline profile-inline-photos'><h2>내 사진</h2><MyExchangePhotos/></section>
        <section className='profile-inline profile-inline-editor'><h2>내 프로필 수정</h2><ProfileCharacter avatar={{id:101,form:'full',bg:4}} collection='male' showGender owned={[]} coins={0} disabled={false} onPurchase={async()=>{}} onChange={()=>{}} onBackground={()=>{fixture.openedFromCharacter=true;}}/></section>
      </div></section>;
      if(mode==='cover')return <section id='matches'><article className='answercard matchcard pj-visual-person'><PersonCover photo={cover} interest='book'/></article></section>;
      return open?<dialog ref={dialog} className='dialog' aria-label='배경 꾸미기'>
        <div className='sheet-bar'><button className='iconbtn' aria-label='닫기' disabled={busy} onClick={()=>setOpen(false)}>×</button></div>
        <CardBackgroundEditor person={fixture.person} onBusyChange={value=>{fixture.busy.push(value);setBusy(value);}}
          onSaved={()=>{fixture.saved++;setOpen(false);}} onChanged={()=>{fixture.changed++;}}/>
      </dialog>:<p role='status'>창을 닫았어요.</p>;
    }
    createRoot(document.getElementById('station')).render(<App/>);
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
  const template=`<!doctype html><html lang='ko'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>
    ${['station','shell','letterroom','member-v3','entry-design','visual'].map(name=>`<link rel='stylesheet' href='/features/pajang/${name}.css'>`).join('')}
    </head><body class='pj3'><div id='station'></div><script src='/fixture.js'></script><script src='/program.js'></script></body></html>`;
  const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],...(executablePath?{executablePath}:{})});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'ko-KR',hasTouch:true});
  const errors=[];
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:template});
    if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:`(${installFixture.toString()})(${JSON.stringify({person,photoRows})});`});
    if(url.pathname==='/program.js')return route.fulfill({contentType:'text/javascript',body:output.outputFiles[0].text});
    if(!/\.(?:css|svg|woff2?|webp|png)$/.test(url.pathname))return route.abort();
    const file=path.resolve(root,'.'+url.pathname);
    if(!file.startsWith(root+path.sep))return route.abort();
    try{return await route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
  });
  const page=await context.newPage();page.setDefaultTimeout(7000);
  page.on('pageerror',error=>errors.push(error.message));
  const reset=async(query='')=>{
    await page.goto(origin+'/'+query);
    if(!query.includes('mode='))await page.locator('.pj-background-default').waitFor();
  };
  const writes=()=>page.evaluate(()=>window.coverFixture.writes);
  const photoButton=number=>page.getByRole('button',{name:new RegExp('^'+number+'번 사진')});
  const apply=()=>page.getByRole('button',{name:'이 사진 적용',exact:true});
  const preview=()=>page.locator('.pj-background-preview[aria-label="배경 사진 위치 조절"]');
  const shownPosition=async locator=>locator.evaluate(img=>getComputedStyle(img).objectPosition.split(' ').map(value=>parseFloat(value)));
  const previewPosition=()=>shownPosition(preview().locator('.pj-person-cover img'));
  const readyPreview=()=>page.waitForFunction(()=>{
    const img=document.querySelector('.pj-background-preview .pj-person-cover img');
    return img?.src.startsWith('blob:')&&img.complete&&img.naturalWidth>0;
  });
  const reopen=async()=>{await page.evaluate(()=>window.openFixture());await photoButton(1).waitFor();await readyPreview();};
  const uploadFile={name:'card-source.png',mimeType:'image/png',buffer:await fs.readFile(path.join(feature,'assets/icon-192.png'))};
  const openFilePicker=async name=>{
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name,exact:true}).click()]);
    assert.equal(chooser.isMultiple(),false,'background uploads pick one photo at a time');
    assert.equal(await page.getByRole('dialog',{name:'배경 꾸미기',exact:true}).isVisible(),true,'the background editor stays open while picking a photo');
    return chooser;
  };

  await t.test('opening, previewing and closing do not publish; applying publishes only the chosen photo',async()=>{
    await reset();assert.deepEqual(await writes(),[]);
    await photoButton(1).click();await apply().waitFor();await page.waitForFunction(()=>!document.querySelector('.pj-background-apply .primary').disabled);
    assert.deepEqual(await writes(),[]);
    assert.equal((await page.locator('.pj-background-disclosure').textContent()).trim(),'이 사진은 다른 회원에게 보여요.');
    await page.getByRole('button',{name:'닫기',exact:true}).click();assert.deepEqual(await writes(),[]);
    await reset();await photoButton(2).click();await page.waitForFunction(()=>!document.querySelector('.pj-background-apply .primary').disabled);
    assert.equal(await page.locator('.pj-background-preview .pj-person-cover img').evaluate(img=>img.src.startsWith('blob:')&&img.naturalWidth>0),true);
    const dialog=page.getByRole('dialog');
    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});
      assert.equal(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true,'no horizontal dialog overflow at '+width+'px');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'page fits '+width+'px');
      const box=await preview().boundingBox();assert.ok(Math.abs(box.width/box.height-1.08)<.001,'preview keeps the published card crop at '+width+'px');
    }
    const screenshot=process.env.PAJANG_BACKGROUND_SCREENSHOT;
    if(screenshot){await fs.mkdir(path.dirname(screenshot),{recursive:true});await dialog.screenshot({path:screenshot});}
    await apply().click();await page.waitForFunction(()=>window.coverFixture.saved===1);
    assert.deepEqual(await writes(),[{p_expected_person:person.id,p_photo:photoIds[1],p_publish:true,p_position_x:50,p_position_y:50}]);
    assert.deepEqual(await page.evaluate(()=>window.coverFixture.busy),[true,false]);
    const requests=await page.evaluate(()=>window.coverFixture.requests);
    assert.ok(requests.length>0);assert.ok(requests.every(request=>request.authorization==='Bearer fixture-token'&&request.cache==='no-store'));
    assert.ok(requests.every(request=>request.url.includes('/object/authenticated/')));
  });

  await t.test('failed saves keep selection for retry and default restoration needs a separate apply',async()=>{
    await reset('?selected=1');await photoButton(2).click();await page.waitForFunction(()=>!document.querySelector('.pj-background-apply .primary').disabled);
    await page.evaluate(()=>{window.coverFixture.failSave=true;});await apply().click();
    await page.locator('[role="alert"]').waitFor();assert.equal(await photoButton(2).getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>window.coverFixture.saved),0);assert.equal(await apply().isEnabled(),true);
    await page.evaluate(()=>{window.coverFixture.failSave=false;});await apply().click();await page.waitForFunction(()=>window.coverFixture.saved===1);
    assert.equal((await writes()).length,2);
    await reset('?selected=1');await page.getByRole('button',{name:'기본 배경으로',exact:true}).click();assert.deepEqual(await writes(),[]);
    await page.getByRole('button',{name:'기본 배경 적용',exact:true}).click();await page.waitForFunction(()=>window.coverFixture.saved===1);
    assert.deepEqual(await writes(),[{p_expected_person:person.id,p_clear:true}]);
  });

  await t.test('mouse and touch positioning persist only on apply and render on other people cards',async()=>{
    await reset('?selected=1');await readyPreview();
    assert.deepEqual(await previewPosition(),[50,50]);assert.equal(await apply().isDisabled(),true);
    const box=await preview().boundingBox(),start={x:box.x+box.width/2,y:box.y+box.height/2};
    await page.mouse.move(start.x,start.y);await page.mouse.down();
    await page.mouse.move(start.x,start.y+24,{steps:4});await page.mouse.up();
    const moved=await previewPosition();assert.equal(moved[0],50);assert.ok(moved[1]>=0&&moved[1]<50,'dragging the portrait down reveals its upper portion');
    assert.equal(await apply().isEnabled(),true,'the same photo can save a changed position');assert.deepEqual(await writes(),[]);
    await apply().click();await page.waitForFunction(()=>window.coverFixture.saved===1);
    const first=(await writes())[0];
    assert.equal(first.p_photo,photoIds[0]);assert.equal(first.p_position_x,moved[0]);assert.ok(Math.abs(first.p_position_y-moved[1])<.01);
    await reopen();assert.equal(await apply().isDisabled(),true);
    const restored=await previewPosition();assert.ok(Math.abs(restored[1]-first.p_position_y)<.01,'reopening restores the saved crop');
    await page.evaluate(()=>window.showSavedFixtureCover());
    await page.waitForFunction(()=>document.querySelector('#matches .pj-person-cover img')?.src.startsWith('blob:'));
    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});
      assert.deepEqual(await shownPosition(page.locator('#matches .pj-person-cover img')),restored,'a person card uses the same saved position at '+width+'px');
      const box=await page.locator('#matches .pj-visual-person').boundingBox();
      assert.ok(Math.abs(box.width/box.height-1.08)<.001,'published card keeps the preview crop at '+width+'px');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'published card fits '+width+'px');
    }

    await reopen();await page.getByRole('button',{name:'가운데로',exact:true}).click();
    assert.deepEqual(await previewPosition(),[50,50]);assert.equal((await writes()).length,1,'reset is still only a preview');
    await page.getByRole('button',{name:'닫기',exact:true}).click();await reopen();
    assert.deepEqual(await previewPosition(),restored,'closing discards an unapplied position reset');
    await page.getByRole('button',{name:'가운데로',exact:true}).click();await apply().click();
    await page.waitForFunction(()=>window.coverFixture.saved===2);
    assert.deepEqual((await writes())[1],{p_expected_person:person.id,p_photo:photoIds[0],p_publish:true,p_position_x:50,p_position_y:50});

    await reopen();await photoButton(2).click();await readyPreview();
    const wide=await preview().boundingBox(),touch={x:wide.x+wide.width/2,y:wide.y+wide.height/2};
    const touchSession=await context.newCDPSession(page);
    await touchSession.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
    await touchSession.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touch.x+18,y:touch.y}]});
    await touchSession.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await touchSession.detach();
    const touched=await previewPosition();assert.ok(touched[0]>=0&&touched[0]<50,'touch moves a landscape photo horizontally');assert.equal(touched[1],50);
    assert.equal((await writes()).length,2,'touching never publishes automatically');
    await page.getByRole('button',{name:'닫기',exact:true}).click();await reopen();
    assert.equal(await photoButton(1).getAttribute('aria-pressed'),'true');assert.deepEqual(await previewPosition(),[50,50]);

    await reset('?selected=1&fitted=1');await readyPreview();
    const fittedPreview=page.locator('.pj-background-preview');
    assert.equal(await fittedPreview.getAttribute('data-positionable'),null,'an exact-ratio photo has no movable crop');
    assert.equal(await fittedPreview.getAttribute('aria-label'),'내 카드 미리보기');
    assert.equal(await page.locator('.pj-background-position-tools').count(),0,'no drag hint is shown when the whole photo fits');
    assert.equal(await fittedPreview.evaluate(node=>getComputedStyle(node).touchAction),'auto','the photo allows ordinary touch scrolling');
    await page.getByRole('dialog').evaluate(node=>{node.scrollTop=0;});
    const fittedBox=await fittedPreview.boundingBox(),scrollTouch={x:fittedBox.x+fittedBox.width/2,y:fittedBox.y+fittedBox.height/2};
    const scrollSession=await context.newCDPSession(page);
    await scrollSession.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[scrollTouch]});
    for(let step=1;step<=5;step++)await scrollSession.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:scrollTouch.x,y:scrollTouch.y-step*18}]});
    await scrollSession.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await scrollSession.detach();
    await page.waitForFunction(()=>document.querySelector('dialog').scrollTop>0);
    assert.deepEqual(await shownPosition(fittedPreview.locator('.pj-person-cover img')),[50,50]);
    assert.equal(await apply().isDisabled(),true);assert.deepEqual(await writes(),[],'scrolling a fitted photo does not change or publish its position');
  });

  await t.test('native photo upload reaches the gallery and preview before explicit publication',async()=>{
    await reset('?empty=1');await page.getByText('아직 올린 사진이 없어요.',{exact:true}).waitFor();
    const privateBefore=await page.evaluate(()=>window.coverFixture.privatePhotos);
    assert.equal(privateBefore.length,2,'chat photos exist separately from an empty background library');
    await (await openFilePicker('사진 올리기')).setFiles([]);
    assert.equal(await page.evaluate(()=>window.coverFixture.uploads.length),0,'cancel does not upload');
    await (await openFilePicker('사진 올리기')).setFiles(uploadFile);
    await page.waitForFunction(()=>window.coverFixture.uploaded===1);
    await photoButton(1).waitFor();assert.equal(await photoButton(1).getAttribute('aria-pressed'),'true','the uploaded photo is selected automatically');
    await page.waitForFunction(()=>!document.querySelector('.pj-background-apply .primary').disabled);
    assert.deepEqual(await page.evaluate(()=>window.coverFixture.privatePhotos),privateBefore,'background upload never adds to chat photos');
    assert.equal(await page.evaluate(()=>window.coverFixture.calls.some(call=>call.name==='pajang_photos')),false,'the background editor does not read or mutate the chat library');
    assert.equal(await page.getByRole('dialog',{name:'배경 꾸미기',exact:true}).isVisible(),true,'upload keeps the editor open');
    assert.equal(await page.locator('.pj-background-preview .pj-person-cover img').evaluate(img=>img.src.startsWith('blob:')&&img.naturalWidth>0),true,'uploaded photo has decoded in the actual card preview');
    assert.deepEqual(await writes(),[],'uploading and previewing never publish automatically');
    const uploaded=await page.evaluate(()=>({item:window.coverFixture.photos[0],write:window.coverFixture.uploads[0]}));
    assert.equal(uploaded.write.bucket,'pajang-exchange-photos');assert.equal(uploaded.write.path,uploaded.item.path);
    assert.equal(uploaded.write.type,'image/jpeg');assert.deepEqual(uploaded.write.signature,[255,216,255]);
    assert.ok(uploaded.write.size>0&&uploaded.write.size<=2*1024*1024);
    assert.deepEqual(uploaded.write.settings,{contentType:'image/jpeg',cacheControl:'0',upsert:false});
    await apply().click();await page.waitForFunction(()=>window.coverFixture.saved===1);
    assert.deepEqual(await writes(),[{p_expected_person:person.id,p_photo:uploaded.item.id,p_publish:true,p_position_x:50,p_position_y:50}]);
    const privateAfter=await page.evaluate(async()=>{const db=await window.OjjudaGetClient();return (await db.rpc('pajang_photos',{p_action:'list'})).data;});
    assert.deepEqual(privateAfter,privateBefore,'the real chat-photo RPC still returns only its original photos');

    await reset('?selected=1');await (await openFilePicker('사진 더 올리기')).setFiles([]);
    assert.equal(await photoButton(1).getAttribute('aria-pressed'),'true','cancelling preserves the previous selection');
    assert.equal(await page.evaluate(()=>window.coverFixture.uploads.length),0);assert.deepEqual(await writes(),[]);
    await page.evaluate(()=>{window.coverFixture.failUpload=true;});
    await (await openFilePicker('사진 더 올리기')).setFiles(uploadFile);
    await page.getByRole('alert').filter({hasText:'사진을 올리지 못했어요'}).waitFor();
    assert.equal(await page.evaluate(()=>window.coverFixture.photos.length),2,'failed upload leaves existing photos untouched');
    assert.equal(await page.evaluate(()=>window.coverFixture.privatePhotos.length),2,'failed background upload does not touch chat photos');
    assert.deepEqual(await writes(),[]);assert.equal(await photoButton(1).getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>window.coverFixture.calls.some(call=>call.name==='pajang_background_photos'&&call.args.p_action==='release')),true,'failed background reservation is released');
    await page.evaluate(()=>{window.coverFixture.failUpload=false;});
    await (await openFilePicker('사진 더 올리기')).setFiles(uploadFile);
    await page.waitForFunction(()=>window.coverFixture.uploaded===1);
    await photoButton(3).waitFor();assert.equal(await photoButton(3).getAttribute('aria-pressed'),'true');
    await page.waitForFunction(()=>!document.querySelector('.pj-background-apply .primary').disabled);
    assert.equal(await page.evaluate(()=>window.coverFixture.uploads.length),2,'the same file can be retried after failure');
    assert.deepEqual(await writes(),[]);await apply().click();await page.waitForFunction(()=>window.coverFixture.saved===1);

    await reset('?full=1&selected=1');await page.getByText('사진 10장 등록됨',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'사진 10장 등록됨',exact:true}).isDisabled(),true);
    assert.equal(await page.evaluate(()=>window.coverFixture.uploads.length),0);
    const fullPrivate=await page.evaluate(()=>window.coverFixture.privatePhotos);
    await photoButton(2).click();await page.getByRole('button',{name:'사진 삭제',exact:true}).click();
    await page.waitForFunction(()=>window.coverFixture.changed===1);
    assert.equal(await page.locator('.pj-background-choice').count(),9);
    assert.equal(await photoButton(1).getAttribute('aria-pressed'),'true','deleting an unused selection restores the applied background');
    assert.equal(await page.getByRole('dialog',{name:'배경 꾸미기',exact:true}).isVisible(),true,'deletion keeps the editor open');
    assert.deepEqual(await page.evaluate(()=>window.coverFixture.removed),[{bucket:'pajang-exchange-photos',paths:[photoRows[1].path]}]);
    assert.equal(await page.getByRole('button',{name:'사진 더 올리기',exact:true}).isEnabled(),true,'deleting a full-library photo frees an upload slot');
    await (await openFilePicker('사진 더 올리기')).setFiles(uploadFile);
    await page.waitForFunction(()=>window.coverFixture.uploaded===1);
    assert.equal(await page.locator('.pj-background-choice').count(),10);
    assert.equal(await photoButton(2).getAttribute('aria-pressed'),'true','the replacement photo reuses the vacant slot');
    await photoButton(1).click();await page.getByRole('button',{name:'사진 삭제',exact:true}).click();
    await page.waitForFunction(()=>window.coverFixture.changed===2);
    assert.equal(await page.getByRole('button',{name:'기본 배경으로',exact:true}).getAttribute('aria-pressed'),'true','deleting the applied background restores the default');
    assert.equal(await page.evaluate(()=>window.coverFixture.selectedBackground()),null);
    assert.deepEqual(await page.evaluate(()=>window.coverFixture.privatePhotos),fullPrivate,'background deletion and replacement do not change chat photos');
    assert.equal(await page.evaluate(()=>window.coverFixture.calls.some(call=>call.name==='pajang_photos')),false);
    assert.deepEqual(await writes(),[],'deletion and replacement never publish a new photo');

    await reset('?empty=1');await page.evaluate(()=>{window.coverFixture.holdUpload=true;});
    await (await openFilePicker('사진 올리기')).setFiles(uploadFile);
    await page.waitForFunction(()=>window.coverFixture.uploads.length===1);
    await page.evaluate(()=>{window.coverFixture.changeUser('next-account');window.coverFixture.finishUpload();});
    await page.getByRole('alert').filter({hasText:'로그인 계정이 바뀌었어요'}).waitFor();
    assert.equal(await page.evaluate(()=>window.coverFixture.privatePhotos.length),2,'stale background upload never enters the chat library');
    assert.equal(await page.locator('.pj-background-choice').count(),0);assert.deepEqual(await writes(),[]);

    await reset('?mode=profile');await page.getByRole('button',{name:'캐릭터 선택',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'배경 선택',exact:true}).count(),0);assert.equal(await page.locator('.pj-avatar-scenes').count(),0);
    assert.equal(await page.getByText('사진은 선택 사항이에요. 최대 10장까지 올릴 수 있어요.',{exact:true}).count(),0);
    await page.locator('.photo-slot-grid > li').nth(5).waitFor();
    assert.equal(await page.locator('.photo-slot-grid > li').count(),6);
    const sharingNote=page.getByText('내 사진은 채팅에서 수락시에 상대방이 볼 수 있습니다.',{exact:true});
    await sharingNote.waitFor();
    assert.equal(await page.locator('.photo-slot-grid').evaluate(node=>node.nextElementSibling?.textContent),'내 사진은 채팅에서 수락시에 상대방이 볼 수 있습니다.');
    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});
      const character=await page.getByRole('button',{name:'캐릭터 선택',exact:true}).boundingBox();
      const background=await page.getByRole('button',{name:'배경 꾸미기',exact:true}).boundingBox();
      assert.ok(character&&background&&background.y>=character.y+character.height,'background action is below character selection at '+width+'px');
      assert.ok(Math.abs(character.x-background.x)<=1&&Math.abs(character.width-background.width)<=1,'both actions share one aligned column');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'profile fits '+width+'px');
      const slots=await page.locator('.photo-slot-grid > li').evaluateAll(nodes=>nodes.map(node=>{const {x,y,width,height}=node.getBoundingClientRect();return {x,y,width,height};}));
      assert.ok(slots.every(slot=>Math.abs(slot.width-slot.height)<=1),'photo slots stay square at '+width+'px');
      assert.ok(slots.slice(0,3).every(slot=>Math.abs(slot.y-slots[0].y)<=1)&&slots.slice(3).every(slot=>Math.abs(slot.y-slots[3].y)<=1),'photo slots keep three columns and two rows');
      assert.ok(slots[1].x>slots[0].x&&slots[2].x>slots[1].x&&slots[3].y>=slots[0].y+slots[0].height,'rows do not overlap');
      const screenshot=process.env.PAJANG_BACKGROUND_SCREENSHOT;
      if(screenshot)await page.locator('.station-account').screenshot({path:screenshot.replace(/\.png$/,'-profile-'+width+'.png')});
    }
    await page.getByRole('button',{name:'배경 꾸미기',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.coverFixture.openedFromCharacter),true);
    await reset('?mode=profile&privateEmpty=1');await page.locator('.photo-slot-grid > li').nth(5).waitFor();
    assert.equal(await page.locator('.photo-slot-grid > li').count(),6);
    assert.equal(await page.locator('.photo-slot-grid > li').first().getByLabel('빈칸에 사진 추가하기',{exact:true}).count(),1,'the first empty slot opens photo upload');
  });

  await t.test('a changed account cannot publish stale selections or complete an old request',async()=>{
    await reset();await photoButton(1).click();await page.waitForFunction(()=>!document.querySelector('.pj-background-apply .primary').disabled);
    await page.evaluate(()=>window.coverFixture.changeUser('new-account'));
    await page.getByRole('alert').filter({hasText:'로그인 계정이 바뀌었어요'}).waitFor();
    assert.equal(await page.locator('.pj-background-choice').count(),0);assert.equal(await apply().count(),0);assert.deepEqual(await writes(),[]);
    await reset();await photoButton(1).click();await page.waitForFunction(()=>!document.querySelector('.pj-background-apply .primary').disabled);
    await page.evaluate(()=>{window.coverFixture.holdSave=true;});await apply().click();await page.waitForFunction(()=>window.coverFixture.writes.length===1);
    await page.evaluate(()=>{window.coverFixture.changeUser('new-account');window.coverFixture.finishSave();});
    await page.getByRole('alert').filter({hasText:'로그인 계정이 바뀌었어요'}).waitFor();
    assert.equal(await page.evaluate(()=>window.coverFixture.saved),0);
  });

  await t.test('failed photo reads restore a default cover and old in-memory photo URLs are released',async()=>{
    await reset('?mode=cover');await page.waitForFunction(()=>document.querySelector('.pj-person-cover img')?.src.startsWith('blob:'));
    const first=await page.locator('.pj-person-cover img').getAttribute('src');
    await page.evaluate(()=>window.clearFixtureCover());await page.waitForFunction(()=>document.querySelector('.pj-person-cover img')?.src.endsWith('/book.webp'));
    assert.ok((await page.evaluate(()=>window.coverFixture.revoked)).includes(first));
    await reset('?mode=cover');await page.waitForFunction(()=>document.querySelector('.pj-person-cover img')?.src.startsWith('blob:'));
    await page.evaluate(()=>{window.coverFixture.failPhoto=true;window.coverFixture.changeUser('another-account');});
    await page.waitForFunction(()=>document.querySelector('.pj-person-cover img')?.src.endsWith('/book.webp'));
    assert.ok((await page.evaluate(()=>window.coverFixture.requests.length))>=2,'account change rechecks authenticated read');
  });
  assert.deepEqual(errors,[],'no browser runtime errors');
});

test('background editing is entered below character selection, with the old entry and photo explanations removed',async t=>{
  const {fixture,wait}=require('./pajang-today-fixture.cjs');
  const f=await fixture(t,{hash:'#harmony',rpc(name,args,state){
    if(name==='pajang_photos'||name==='pajang_background_photos')return {data:[],error:null};
    if(name==='pajang_card_background')return {data:{person:state.me.id,photo:null},error:null};
    if(name==='pajang_profile_details')return {data:{...state.me,person:state.me.id,fields:{},avatar:{id:101,form:'full',bg:0},avatarCollection:'male',age:30,
      showAge:false,showGender:true,preferencesVersion:0,preferences:{relationship_intents:[],meeting_styles:[],relationship_values:[],affection_styles:[],life_priorities:[],
        custom:{meeting_styles:[],relationship_values:[],affection_styles:[],life_priorities:[]}}},error:null};
  }});
  assert.equal(f.w.document.querySelector('.harmony-heading button'),null);
  [...f.w.document.querySelectorAll('.station-nav a')].find(link=>link.textContent==='내 정보').click();
  await wait(()=>f.w.document.querySelector('.pj-avatar-row .pj-avatar-actions'));
  const actions=[...f.w.document.querySelectorAll('.pj-avatar-row .pj-avatar-actions button')];
  assert.deepEqual(actions.map(node=>node.textContent),['캐릭터 선택','배경 꾸미기']);
  assert.equal([...f.w.document.querySelectorAll('.account-settings button')].some(node=>/배경/.test(node.textContent)),false,'no separate background entry remains');
  assert.equal(f.w.document.querySelector('.profile-photo-note'),null);
  assert.doesNotMatch(f.w.document.querySelector('.profile-inline-photos').textContent,/사진 교환에 쓸 사진|선택 사항|최대 10장/);
  actions[1].click();
  await wait(()=>f.w.document.querySelector('dialog .pj-card-background-editor'));
  assert.equal(f.w.document.querySelector('dialog').getAttribute('aria-label'),'배경 꾸미기');
  assert.equal(f.calls.some(call=>call.name==='pajang_card_background'&&(call.args.p_publish||call.args.p_clear)),false);
});
