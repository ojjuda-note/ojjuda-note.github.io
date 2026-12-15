import assert from 'node:assert/strict';
import test from 'node:test';

let nextModule=0;
async function fixture(t){
  const original=Object.getOwnPropertyDescriptor(globalThis,'Image'),images=[];
  class ControlledImage{
    naturalWidth=1536;naturalHeight=1024;
    constructor(){images.push(this);}
    set src(value){this.url=value;if(value.includes('taegeuk-board-v1.webp'))this.naturalWidth=this.naturalHeight=768;}
    async decode(){}
  }
  Object.defineProperty(globalThis,'Image',{value:ControlledImage,writable:true,configurable:true});
  t.after(()=>{if(original)Object.defineProperty(globalThis,'Image',original);else delete globalThis.Image;});
  const url=new URL('../games/yut/themes.mjs',import.meta.url);url.searchParams.set('loader-test',String(++nextModule));
  return {themes:await import(url.href),images};
}
function drawing(){
  const calls=[];
  const ctx=new Proxy({globalAlpha:1},{get:(target,key)=>key in target?target[key]:(...args)=>calls.push([key,...args])});
  return {ctx,calls};
}

test('board and pickers share one decoded atlas and retain the six saved theme crops',async t=>{
  const {themes,images}=await fixture(t),notices=[];
  themes.onThemeArtReady(()=>notices.push('board'));
  themes.onThemeArtReady(()=>notices.push('picker'));
  const load=themes.loadThemeArt();assert.equal(themes.loadThemeArt(),load);assert.equal(images.length,1);
  assert.match(images[0].url,/\/games\/yut\/assets\/minhwa-boards-v1\.webp\?v=20261216-yut-presentation1$/);
  const before=drawing();themes.drawThemeIllustration(before.ctx,'storybook');
  assert.equal(before.calls.some(([op])=>op==='drawImage'),false,'vector art must work while loading');
  let decode;images[0].decode=()=>new Promise(resolve=>{decode=resolve;});
  const onload=images[0].onload();await Promise.resolve();assert.deepEqual(notices,[]);
  decode();await onload;assert.equal(await load,true);await Promise.resolve();
  assert.deepEqual(notices,['board','picker']);assert.equal(images[0].onload,null);assert.equal(images[0].onerror,null);
  const ids=['storybook','forest','moonlight','winter','seaside','wood'];
  assert.deepEqual(themes.THEME_IDS,[...ids,'taegeuk']);
  for(const [slot,id] of ids.entries()){
    const {ctx,calls}=drawing();themes.drawThemeIllustration(ctx,id,200,200);
    assert.deepEqual(calls.filter(([op])=>op==='drawImage'),[
      ['drawImage',images[0],slot%3*512,Math.floor(slot/3)*512,512,512,0,0,100,100]
    ]);
    assert.equal(calls.filter(([op])=>op==='save').length,calls.filter(([op])=>op==='restore').length);
  }
  assert.equal(themes.loadThemeArt(),load);assert.equal(images.length,1);
});

test('destroyed consumers cannot redraw after network or cached completion',async t=>{
  const {themes,images}=await fixture(t);let notices=0;
  const stopPending=themes.onThemeArtReady(()=>notices++);stopPending();stopPending();
  images[0].decode=undefined;
  const stopQueued=themes.onThemeArtReady(()=>notices++);
  const onload=images[0].onload();stopQueued();await onload;await Promise.resolve();
  const stopCached=themes.onThemeArtReady(()=>notices++);stopCached();await Promise.resolve();
  assert.equal(notices,0);
  themes.onThemeArtReady(()=>notices++);await Promise.resolve();assert.equal(notices,1);
});

test('a failed request keeps the vector fallback and never retries per picker',async t=>{
  const {themes,images}=await fixture(t);let notices=0;
  const before=drawing();themes.drawThemeIllustration(before.ctx,'forest');
  themes.onThemeArtReady(()=>notices++);
  images[0].onerror();assert.equal(await themes.loadThemeArt(),false);
  themes.onThemeArtReady(()=>notices++);assert.equal(await themes.loadThemeArt(),false);
  const after=drawing();themes.drawThemeIllustration(after.ctx,'forest');
  assert.deepEqual(after.calls,before.calls);assert.equal(notices,0);assert.equal(images.length,1);
  assert.equal(images[0].onload,null);assert.equal(images[0].onerror,null);
});

test('bad atlas geometry and decode failure use a complete fallback instead of wrong theme art',async t=>{
  for(const scenario of ['wrong-grid','decode-failed']){
    await t.test(scenario,async t=>{
      const {themes,images}=await fixture(t);let notices=0;
      themes.onThemeArtReady(()=>notices++);
      if(scenario==='wrong-grid')images[0].naturalWidth=1024;
      else images[0].decode=async()=>{throw new Error('broken webp');};
      await images[0].onload();assert.equal(await themes.loadThemeArt(),false);
      const {ctx,calls}=drawing();themes.drawThemeIllustration(ctx,'moonlight');
      assert.equal(calls.some(([op])=>op==='drawImage'),false);
      assert.ok(calls.some(([op])=>op==='fill'),'the full vector page still draws');
      assert.equal(notices,0);
    });
  }
});

test('taegeuk loads only when drawn, shares one decode and never uses a seventh atlas cell',async t=>{
  const {themes,images}=await fixture(t),notices=[];
  themes.onThemeArtReady(()=>notices.push('redraw'));
  assert.equal(images.length,1,'subscribing to art must not request the optional flag');
  await images[0].onload();await themes.loadThemeArt();await Promise.resolve();
  assert.deepEqual(notices,['redraw']);
  themes.drawThemePreview(drawing().ctx,'forest');assert.equal(images.length,1);
  const pending=drawing();themes.drawThemeIllustration(pending.ctx,'taegeuk');
  assert.equal(images.length,2);assert.equal(pending.calls.some(([op])=>op==='drawImage'),false);
  assert.ok(pending.calls.some(([op])=>op==='fillRect'),'white paper remains visible before the flag is ready');
  assert.match(images[1].url,/\/games\/yut\/assets\/taegeuk-board-v1\.webp\?v=20261216-yut-taegeuk1$/);
  const load=themes.loadThemeArt('taegeuk');assert.equal(themes.loadThemeArt('taegeuk'),load);
  themes.drawThemePreview(drawing().ctx,'taegeuk');assert.equal(images.length,2);
  let decode;images[1].decode=()=>new Promise(resolve=>{decode=resolve;});
  const onload=images[1].onload();await Promise.resolve();
  const undecoded=drawing();themes.drawThemeIllustration(undecoded.ctx,'taegeuk');
  assert.equal(undecoded.calls.some(([op])=>op==='drawImage'),false);assert.equal(notices.length,1);
  decode();await onload;assert.equal(await load,true);await Promise.resolve();
  assert.deepEqual(notices,['redraw','redraw'],'the same live consumer redraws once for each independent image');
  const ready=drawing();themes.drawThemeIllustration(ready.ctx,'taegeuk',200,200);
  assert.deepEqual(ready.calls.filter(([op])=>op==='drawImage'),[
    ['drawImage',images[1],0,0,768,768,0,0,100,100]
  ]);
  const original=drawing();themes.drawThemeIllustration(original.ctx,'wood');
  assert.deepEqual(original.calls.filter(([op])=>op==='drawImage'),[
    ['drawImage',images[0],1024,512,512,512,0,0,100,100]
  ]);
  assert.equal(images[1].onload,null);assert.equal(images[1].onerror,null);
  assert.equal(images.length,2);assert.equal(themes.DEFAULT_THEME,'storybook');
  assert.equal(themes.getTheme('missing-board').id,'storybook');
});

test('destroying a consumer cancels both independent pending or cached redraws',async t=>{
  const {themes,images}=await fixture(t);let notices=0;
  const stopPending=themes.onThemeArtReady(()=>notices++);
  themes.drawThemeIllustration(drawing().ctx,'taegeuk');
  stopPending();stopPending();
  const stopQueued=themes.onThemeArtReady(()=>notices++);
  for(const image of images)image.decode=undefined;
  const loads=images.map(image=>image.onload());stopQueued();
  await Promise.all(loads);await Promise.resolve();assert.equal(notices,0);
  const stopCached=themes.onThemeArtReady(()=>notices++);stopCached();await Promise.resolve();
  assert.equal(notices,0,'cached completion must also honor destruction before its microtask');
  themes.onThemeArtReady(()=>notices++);await Promise.resolve();assert.equal(notices,2);
  for(const id of ['storybook','taegeuk','taegeuk'])themes.drawThemePreview(drawing().ctx,id);
  await themes.loadThemeArt();await themes.loadThemeArt('taegeuk');await Promise.resolve();
  assert.equal(notices,2,'one consumer must not be retained for repeated draws');
});

test('a consumer removed after the atlas completes cannot redraw for the later flag',async t=>{
  const {themes,images}=await fixture(t);let notices=0;
  const stop=themes.onThemeArtReady(()=>notices++);
  await images[0].onload();await Promise.resolve();assert.equal(notices,1);
  stop();themes.drawThemeIllustration(drawing().ctx,'taegeuk');
  await images[1].onload();await Promise.resolve();assert.equal(notices,1);
});

test('failed flag requests and invalid images keep white paper without retries or broken atlas crops',async t=>{
  for(const failure of ['network','wrong-size','decode'])await t.test(failure,async t=>{
    const {themes,images}=await fixture(t);let notices=0;
    themes.onThemeArtReady(()=>notices++);
    await images[0].onload();await Promise.resolve();assert.equal(notices,1);
    const before=drawing();themes.drawThemeIllustration(before.ctx,'taegeuk');
    const image=images[1];
    if(failure==='network')image.onerror();
    else{
      if(failure==='wrong-size')image.naturalHeight=512;
      else image.decode=async()=>{throw Error('broken flag image');};
      await image.onload();
    }
    assert.equal(await themes.loadThemeArt('taegeuk'),false);
    const after=drawing();themes.drawThemeIllustration(after.ctx,'taegeuk');
    assert.deepEqual(after.calls,before.calls);assert.equal(notices,1);
    assert.equal(image.onload,null);assert.equal(image.onerror,null);assert.equal(images.length,2);
    const original=drawing();themes.drawThemeIllustration(original.ctx,'winter');
    assert.deepEqual(original.calls.filter(([op])=>op==='drawImage'),[
      ['drawImage',images[0],0,512,512,512,0,0,100,100]
    ]);
    const stop=themes.onThemeArtReady(()=>notices++);await Promise.resolve();stop();
    assert.equal(notices,2,'the cached atlas remains available when the separate flag fails');
  });
});

test('atlas failure does not cancel the separate flag or its live consumers',async t=>{
  const {themes,images}=await fixture(t);let notices=0;
  themes.onThemeArtReady(()=>notices++);images[0].onerror();
  assert.equal(await themes.loadThemeArt(),false);
  themes.drawThemeIllustration(drawing().ctx,'taegeuk');
  await images[1].onload();assert.equal(await themes.loadThemeArt('taegeuk'),true);await Promise.resolve();
  assert.equal(notices,1);
  const flag=drawing();themes.drawThemePreview(flag.ctx,'taegeuk');
  assert.ok(flag.calls.some(([op,image])=>op==='drawImage'&&image===images[1]));
  const original=drawing();themes.drawThemeIllustration(original.ctx,'storybook');
  assert.equal(original.calls.some(([op])=>op==='drawImage'),false);
  const stop=themes.onThemeArtReady(()=>notices++);await Promise.resolve();stop();
  assert.equal(notices,2);assert.equal(images.length,2);
});
