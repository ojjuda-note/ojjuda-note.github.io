import assert from 'node:assert/strict';
import test from 'node:test';

let nextModule=0;
async function fixture(t){
  const original=Object.getOwnPropertyDescriptor(globalThis,'Image'),images=[];
  class ControlledImage{
    naturalWidth=1536;naturalHeight=1024;
    constructor(){images.push(this);}
    set src(value){this.url=value;}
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
  assert.deepEqual(themes.THEME_IDS,ids);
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
