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
  assert.equal($('.ojjuda-service-name').textContent,'나들이');
  assert.match(w.document.title,/오쭈다 나들이/);
  assert.equal(JSON.parse(read('doori/manifest.webmanifest')).short_name,'오쭈다 나들이');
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
  $('[data-kind=food]').click();
  $('#q').value='없는이름';
  $('#q').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',isComposing:true}));
  assert.equal($('.clear-query'),null);
  $('#q').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter'}));
  $('.clear-query').click();
  assert.equal($('#q').value,'');
  assert.equal($('[data-kind=food]').getAttribute('aria-pressed'),'true');
  assert.equal(w.document.activeElement,$('#q'));
  $('[data-kind=all]').click();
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

test('photo previews keep full galleries, offer a fallback and never expand the place on thumbnail tap',async t=>{
  const dom=new JSDOM(read('doori/index.html'),{runScripts:'outside-only',url:'https://ojjuda.kr/doori/?kind=date'});
  const w=dom.window,$=s=>w.document.querySelector(s);
  t.after(()=>w.close());
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  const photo=i=>({url:'https://example.org/image'+i,thumbnailUrl:'https://example.org/small'+i,
    title:'원제목 '+i,alt:'정원 '+i,credit:'작가 '+i,license:'CC BY',sourceUrl:'https://example.org/source'+i,
    licenseUrl:'https://example.org/license',sourceCheckedAt:'2026-12-01'});
  const data={id:'garden',category:'unique',status:'active',name:'정원',address:'대전 중구',sourceUrl:'https://example.org/',
    photos:[photo(1),photo(2),{...photo(3),url:'javascript:alert(1)'},{...photo(4),credit:''},photo(2)]};
  w.fetch=async url=>({ok:true,json:async()=>url===w.OjjudaOutingSources.dateGuide.places?[data]:[]});
  for(const {src} of w.document.scripts){
    const file=new URL(src).pathname.slice(1);
    if(/^(app\/world\/world-themes|shared\/brand\/outing-data-sources|features\/date-guide\/model|features\/doori\/(date-model|discovery|explore))\.js$/.test(file))w.eval(read(file));
  }
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal($('.photo-count').textContent,'2장');
  const image=$('.photo-preview img');
  assert.equal(image.src,photo(1).thumbnailUrl);
  image.dispatchEvent(new w.Event('error'));
  assert.equal(image.src,photo(1).url);
  $('.photo-preview').click();
  assert.equal($('details').open,false);
  assert.equal($('dialog[open] img').src,photo(1).url);
  assert.equal($('dialog .photo-credit a').href,photo(1).sourceUrl);
  $('.photo-nav button:last-child').click();
  assert.equal($('dialog img').src,photo(2).url);
  assert.match($('.photo-credit').textContent,/작가 2/);
  assert.equal($('.photo-credit a:last-child').href,photo(2).licenseUrl);
  $('dialog img').dispatchEvent(new w.Event('error'));
  assert.equal($('dialog img').src,photo(2).thumbnailUrl);
  $('dialog img').dispatchEvent(new w.Event('error'));
  assert.match($('dialog .photo-stage').textContent,/출처/);
  $('.photo-nav button:first-child').click();
  assert.equal($('dialog img').src,photo(1).url);
  $('.photo-bar button').click();
  assert.equal($('dialog'),null);
});

test('drive photos keep their source attribution without using a different stop as cover',()=>{
  const model=require('../../features/doori/date-model.js');
  const image={url:'https://example.org/park.jpg',title:'바다공원',alt:'바다공원 전경',credit:'작가',license:'CC BY',
    licenseUrl:'https://example.org/license',sourceUrl:'https://example.org/park',sourceCheckedAt:'2026-12-01'};
  const route=['공원','바다공원'].map((name,i)=>({name,lat:35+i,lng:127,sourceUrl:'https://example.org/'+i}));
  const drives=[{name:'바닷길',id:'drive',status:'active',route,sourceUrl:'https://example.org/drive',photos:[image]}];
  const [one,two]=model.normalizeData([],[],[],{drives});
  assert.equal(one.photo,undefined);
  assert.equal(one.drivePhotos[0].credit,'작가');
  assert.equal(two.photo.url,image.url);
  assert.equal(two.photos[0].sourceUrl,image.sourceUrl);
});

test('a venue-only event opens a place search without a route or estimated distance',async t=>{
  const dom=new JSDOM(read('doori/index.html'),{runScripts:'outside-only',url:'https://ojjuda.kr/doori/?kind=event'});
  const w=dom.window;
  t.after(()=>w.close());
  const $=selector=>w.document.querySelector(selector);
  w.Date.now=()=>Date.parse('2026-12-15T00:00:00Z');
  const event={id:'winter',title:'겨울 공연',region:'대전',city:'중구',venue:'런던스테이지',locationStatus:'unmapped',
    start:'2026-12-15',end:'2026-12-25',status:'scheduled',lat:null,lng:null,address:'',sourceUrl:'https://example.org/event'};
  w.fetch=async url=>({ok:true,json:async()=>url===w.OjjudaOutingSources.festivals?{events:[event]}:[]});
  for(const file of ['shared/brand/outing-data-sources','features/date-guide/model','features/doori/date-model','features/doori/discovery','features/doori/explore'])w.eval(read(file+'.js'));
  const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
  await tick();
  assert.match($('summary small').textContent,/장소명만 확인/);
  assert.equal($('.distance').textContent,'');
  $('summary').click();await tick();
  assert.doesNotMatch($('.actions').textContent,/길찾기|주소로 검색|지도에서 보기/);
  assert.equal($('.actions a').textContent,'장소 검색');
  assert.equal(decodeURIComponent($('.actions a').href),'https://map.kakao.com/link/search/대전 중구 런던스테이지');
});

test('late photos keep the open result and its directions, and survive tab changes',async t=>{
  const dom=new JSDOM(read('doori/index.html'),{runScripts:'outside-only',url:'https://ojjuda.kr/doori/?kind=food'});
  const w=dom.window,$=s=>w.document.querySelector(s);
  t.after(()=>w.close());
  w.Date.now=()=>Date.parse('2026-12-15T00:00:00Z');
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  let finish;
  const delayed=new Promise(resolve=>{finish=resolve;});
  const tick=()=>new Promise(resolve=>setTimeout(resolve,25));
  const r={id:'diner',name:'겨울식당',region:'대전',address:'대전 중구 길 5',lat:36.35,lng:127.42,sourceUrl:'https://example.org/r'};
  const event={...r,id:'light',title:'겨울축제',name:'겨울축제',venue:'빛 공원',start:'2026-12-15',end:'2026-12-25'};
  w.fetch=async url=>({ok:true,json:async()=>url.endsWith('/catalog-photos.json')?delayed:
    url===w.OjjudaOutingSources.certifiedRestaurants?[r]:url===w.OjjudaOutingSources.festivals?[event]:[]});
  for(const file of ['shared/brand/outing-data-sources','features/date-guide/model','features/doori/date-model','features/doori/discovery','features/doori/explore'])w.eval(read(file+'.js'));
  await tick();
  $('summary').click();await tick();
  const route=$('.actions a');
  assert.equal($('.photo-preview'),null);
  const pic={file:'12/312_image2_1.jpg',title:'겨울',type:3,preview:true};
  finish({sourceCheckedAt:'2026-12-15',restaurants:{diner:{name:r.name,location:r.address,album:'100'}},
    events:{light:{name:event.title,location:event.venue,album:'200',venueOnly:true}},
    albums:{100:[pic,{...pic,file:'13/313_image2_1.jpg'}],200:[pic]}});
  await tick();
  assert.ok($('details').open);
  assert.equal($('.actions a'),route);
  assert.equal($('.photo-count').textContent,'2장');
  assert.ok($('.show-photos'));
  $('[data-kind=event]').click();
  assert.equal($('.photo-count').textContent,'행사장');
  $('.photo-preview').click();
  assert.equal($('details').open,false);
  assert.match($('dialog[open] .photo-credit').textContent,/행사장 · 빛 공원/);
  assert.match($('dialog[open] .photo-credit a').href,/contentId=200&/);
});
