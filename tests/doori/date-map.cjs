'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require(process.env.DOORI_TEST_NODE_MODULES?path.join(process.env.DOORI_TEST_NODE_MODULES,'jsdom'):'jsdom');
const read=f=>fs.readFileSync(path.resolve(__dirname,'../..',f),'utf8');

test('Agit map uses the shared shell, handles stale links and shows only individual place actions',async t=>{
  const dom=new JSDOM(read('doori/index.html'),{runScripts:'outside-only',url:'https://ojjuda.kr/doori/?view=date&dateSpot=old'});
  const w=dom.window;
  t.after(()=>w.close());
  const $=selector=>w.document.querySelector(selector);
  const rows=Array.from({length:27},(_,i)=>({name:'식당 '+i,id:String(i),region:'대전',address:'대전',lat:36.3+i*.001,lng:127.41,sourceUrl:'https://example.org/source'}));
  let reads=0;
  w.OjjudaOutingPosition={subscribe(){},read:async options=>{
    assert.equal(options.feature,'doori');assert.equal(options.interactive,true);reads++;
    return {coords:{latitude:36.326,longitude:127.41,accuracy:24}};
  }};
  w.fetch=async url=>({ok:true,json:async()=>url===w.OjjudaOutingSources.certifiedRestaurants?rows:[]});
  for(const {src} of w.document.scripts){
    const file=new URL(src).pathname.slice(1);
    if(/^(app\/world\/world-themes|shared\/brand\/outing-data-sources|features\/date-guide\/model|features\/doori\/(date-model|discovery|explore))\.js$/.test(file))w.eval(read(file));
  }
  const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
  await tick();
  assert.ok($('link[href*="/features/home/agit-hub.css"]'));
  assert.ok($('.agit-hub .agit-hero #season'));
  assert.ok($('.ojjuda-service-brand .ojjuda-service-logo'));
  assert.equal($('.ojjuda-service-home').getAttribute('href'),'/world.html?tab=hub');
  assert.equal($('#season').getAttribute('src').split('/').pop().split('?')[0],w.document.documentElement.dataset.worldTheme+'.webp');
  assert.equal(reads,0);
  assert.equal(w.document.querySelectorAll('summary').length,25);
  for(const kind of ['event','date','food','all']){
    const button=$('[data-kind='+kind+']');
    button.querySelector('svg').firstElementChild.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
    assert.equal(button.getAttribute('aria-pressed'),'true');
    assert.equal(w.document.querySelectorAll('summary').length,['event','date'].includes(kind)?0:25);
  }
  $('#more').click();assert.equal(w.document.querySelectorAll('summary').length,27);
  $('#locate').click();await tick();
  assert.equal(reads,1);
  assert.equal($('#locate').getAttribute('aria-pressed'),'true');
  assert.equal($('summary strong').textContent,'식당 26');
  assert.equal($('.distance').textContent,'0m');
  $('summary').click();await tick();
  assert.equal(new URL($('.actions a').href).hostname,'map.kakao.com');
  assert.equal($('dialog,#plan,#routeForm'),null);
  assert.doesNotMatch(w.document.body.textContent,/코스 추천|자동추천|코스에 넣기|출발지로 선택/);
  $('#reset').click();assert.equal($('#locate').getAttribute('aria-pressed'),'false');
  assert.equal($('.distance').textContent,'');
  assert.equal($('#notice').textContent,'');
});
