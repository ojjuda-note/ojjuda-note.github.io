'use strict';
// Full-page integration in the real HTML script order. GPS, tiles, clipboard and
// HTTP are local mocks; location replies remain controllable after cancellation.
// DOORI_TEST_NODE_MODULES=/path/to/node_modules node tests/date-guide/app.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function requireJsdom() {
  const candidates = ['jsdom',
    process.env.DOORI_TEST_NODE_MODULES && path.join(process.env.DOORI_TEST_NODE_MODULES,'jsdom'),
    process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES && path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'jsdom')];
  for (const candidate of candidates.filter(Boolean)) {
    try { return require(candidate); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw Error('Set DOORI_TEST_NODE_MODULES to an installed jsdom node_modules directory.');
}
const {JSDOM,VirtualConsole} = requireJsdom();
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname,'../..');
const HTML = fs.readFileSync(path.join(ROOT,'date/index.html'),'utf8');
const FILES = ['/features/date-guide/places.json','/features/date-guide/drives.json','/features/doori/walks.json','/features/date-guide/exclusions.json'];
const published = Object.fromEntries(FILES.map(file => [file,JSON.parse(fs.readFileSync(path.join(ROOT,file.slice(1)),'utf8'))]));
const SAVED_KEY = 'ojjuda.dateGuide.saved.v1';
const NOW = Date.parse('2026-12-03T03:00:00Z');
const ORIGIN = {lat:37.50012345,lng:127.00012345,accuracy:40};
const plain = value => JSON.parse(JSON.stringify(value));
const flush = () => new Promise(setImmediate);
function deferred() { let resolve,reject; const promise = new Promise((yes,no) => {resolve=yes;reject=no;}); return {promise,resolve,reject}; }
function place(id,extra = {}) {
  return {id,name:id,category:'cafe',region:'서울',city:'종로구',address:'서울 종로구 테스트길 10',lat:37.501,lng:127.001,
    summary:'앱 회귀 검증용 가상 장소입니다.',tags:['초록'],indoor:true,reservation:'unknown',
    sourceUrl:'https://tour.example.test/place/' + id,sourceName:'테스트 공식 자료',sourceCheckedAt:'2026-12-03',status:'active',...extra};
}
function photo(number) {
  return {url:'https://images.example.test/place-'+number+'.jpg',thumbnailUrl:'https://images.example.test/thumb-'+number+'.jpg',
    alt:'검증 사진 '+number,credit:'테스트 작가 '+number,license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl:'https://source.example.test/File:photo-'+number,sourceName:'테스트 사진 출처',sourceCheckedAt:'2026-12-03'};
}
function fixtureData() {
  return {
    [FILES[0]]:{version:1,updatedAt:'2026-12-03',places:[
      place('cafe-near',{name:'가까운 초록 카페',photos:[photo(1),photo(2)]}),
      place('cafe-far',{name:'먼 초록 카페',lat:37.6,lng:127.15}),
      place('unique-mid',{name:'도시 전시관',category:'unique',lat:37.52,lng:127.02}),
      place('unknown',{name:'좌표 없는 카페',lat:null,lng:null,tags:['좌표 확인 중']}),
      place('busan',{name:'바다 카페',region:'부산',city:'해운대구',lat:35.16,lng:129.16}),
      place('cafe-outdoor',{name:'야외 초록 카페',lat:37.503,lng:127.003,indoor:false}),
      place('excluded',{name:'숨긴 장소'})]},
    [FILES[1]]:{version:1,updatedAt:'2026-12-03',drives:[place('drive',{name:'근교 드라이브',category:'drive',region:'경기',city:'가평군',
      lat:35.1,lng:129.1,route:[
        {name:'첫 방문지',address:'서울 테스트길 20',lat:37.504,lng:127.004,sourceUrl:'https://tour.example.test/first'},
        {name:'마지막 방문지',address:'강원 테스트길 30',lat:38.02,lng:128.2,sourceUrl:'https://tour.example.test/last'}]})]},
    [FILES[2]]:{schemaVersion:1,sourceCheckedAt:'2026-12-03',walks:[place('walk-near',{name:'강변 산책',lat:37.502,lng:127.002})]},
    [FILES[3]]:{exclusions:[{id:'excluded'}]}
  };
}

function leafletStub(w) {
  const maps = [],layers = [];
  function layer(kind,coordinates,options = {}) {
    const element = w.document.createElement('div');
    if (options.icon) { element.className = options.icon.className || ''; element.innerHTML = options.icon.html || ''; }
    const result = {kind,coordinates:coordinates && plain(coordinates),options,element,handlers:{},removed:false,
      on(type,listener){this.handlers[type]=listener;return this;},
      addTo(target){target.addLayer(this);this.target=target;return this;},remove(){this.target?.removeLayer(this);return this;},
      bindTooltip(value){this.tooltip=value;return this;},getElement(){return element;},bindPopup(make){this.makePopup=make;return this;},openPopup(){this.target.container.append(this.makePopup());return this;}};
    layers.push(result);return result;
  }
  const L = {
    map(container,options) {
      const map = {container,options,layers:new Set(),fits:[],views:[],invalidations:0,removed:false,
        addLayer(item){this.layers.add(item);item.removed=false;if(item.element)this.container.append(item.element);},
        removeLayer(item){this.layers.delete(item);item.removed=true;item.element?.remove();return this;},
        on(){return this;},getZoom(){return this.views.at(-1)?.zoom || 7;},getBounds(){return {pad(){return this;},contains(){return true;}};},setView(coordinates,zoom){this.views.push({coordinates:plain(coordinates),zoom});return this;},
        fitBounds(coordinates,settings){this.fits.push({coordinates:plain(coordinates),settings:plain(settings)});return this;},
        invalidateSize(){this.invalidations++;return this;},remove(){this.removed=true;}};
      maps.push(map);return map;
    },
    layerGroup() {
      return {kind:'group',layers:[],map:null,addTo(map){this.map=map;map.addLayer(this);return this;},
        addLayer(item){this.layers.push(item);item.removed=false;if(item.element)this.map.container.append(item.element);},
        clearLayers(){this.layers.forEach(item=>{item.removed=true;item.element?.remove();});this.layers=[];},
        getLayers(){return this.layers;}};
    },
    tileLayer(url,options){return layer('tiles',null,{url,...options});},
    marker(coordinates,options){return layer('place',coordinates,options);},
    circleMarker(coordinates,options){return layer('position',coordinates,options);},
    polyline(coordinates,options){return layer('route',coordinates,options);},
    divIcon(options){return options;}
  };
  return {L,maps,layers};
}

async function harness(t,options = {}) {
  const errors = [],requests = [],gps = [],permissionQueries = [],clipboard = [],storageWrites = [],historyWrites = [],geoRequests = [];
  const vc = new VirtualConsole();vc.on('jsdomError',error=>errors.push(error.message));
  const dom = new JSDOM(HTML.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{
    url:options.url || 'https://ojjuda.kr/date/?sort=balanced&view=list',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc
  });
  t.after(()=>{dom.window.close();assert.deepEqual(errors,[],'no browser runtime errors');assert.equal(gps.length,0,'no native GPS API is used');});
  const w = dom.window,context = dom.getInternalVMContext();
  let now = NOW,sequence = 0;
  const timers = new Map();
  w.Date = class extends Date { constructor(...args){super(...(args.length ? args : [now]));}static now(){return now;} };
  w.setTimeout = (fn,ms = 0,...args) => {const id=++sequence;timers.set(id,{fn,args,at:now+Number(ms)});return id;};
  w.clearTimeout = id => timers.delete(id);
  w.setInterval = (fn,ms,...args) => {const id=++sequence;timers.set(id,{fn,args,at:now+ms,interval:ms});return id;};
  w.clearInterval = w.clearTimeout;
  w.navigator.geolocation = {getCurrentPosition(){gps.push('getCurrentPosition');throw Error('Unexpected real GPS request');}};
  const permission = new w.EventTarget();permission.state = options.permission || 'granted';
  if (options.permissions !== false) w.navigator.permissions = {query(settings){permissionQueries.push(settings);return Promise.resolve(permission);}};
  w.navigator.clipboard = {async writeText(value){clipboard.push(value);}};
  w.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
  w.HTMLDialogElement.prototype.close = function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  const originalSetItem = w.Storage.prototype.setItem;
  w.Storage.prototype.setItem = function(key,value){storageWrites.push({storage:this===w.localStorage?'local':'session',key:String(key),value:String(value)});return originalSetItem.call(this,key,value);};
  const originalReplace = w.history.replaceState.bind(w.history);
  w.history.replaceState = (state,title,url) => {historyWrites.push(String(url));return originalReplace(state,title,url);};
  const data = options.data || (options.published ? published : fixtureData());
  w.fetch = async (url,init = {}) => {
    const parsed = new URL(url,w.location.href);requests.push({url:parsed.href,method:init.method||'GET',credentials:init.credentials,body:init.body});
    assert.ok(FILES.includes(parsed.pathname),'only public fixture JSON may be fetched');
    assert.equal(parsed.origin,'https://ojjuda.kr');assert.equal(parsed.search,'');assert.equal(init.credentials,'omit');
    assert.equal(init.cache,'no-cache');
    if (options.beforeFetch) await options.beforeFetch(parsed.pathname);
    return {ok:true,status:200,json:async()=>plain(data[parsed.pathname])};
  };
  const map = leafletStub(w);w.L=map.L;
  const scripts = [...HTML.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi)].map(match=>new URL(match[1],w.location.href).pathname)
    .filter(file=>['/shared/brand/outing-data-sources.js','/shared/brand/outing-map.js','/shared/brand/outing-map-pins.js','/shared/brand/outing-search.js','/shared/brand/doori-outings.js'].includes(file) || file.startsWith('/features/date-guide/'));
  assert.ok(scripts.indexOf('/features/date-guide/model.js')<scripts.indexOf('/features/date-guide/app.js'));
  assert.ok(scripts.indexOf('/features/date-guide/location.js')>=0 && scripts.indexOf('/features/date-guide/location.js')<scripts.indexOf('/features/date-guide/app.js'));
  for (const file of scripts) {
    vm.runInContext(fs.readFileSync(path.join(ROOT,file.slice(1)),'utf8'),context,{filename:file});
    if (file.endsWith('/location.js')) {
      const real = w.OjjudaDateLocation;
      w.OjjudaDateLocation = {...real,readPosition(settings = {}) {
        const controlled = deferred();geoRequests.push({...controlled,...settings});return controlled.promise;
      }};
    }
  }
  async function settle(){await flush();await flush();}
  await settle();
  const $ = selector => w.document.querySelector(selector);
  const all = selector => [...w.document.querySelectorAll(selector)];
  const click = selector => {const element=$(selector);assert.ok(element,'missing '+selector);element.click();};
  const set = (id,value) => {const element=$('#'+id);assert.ok(element,id);element.value=value;element.dispatchEvent(new w.Event('change',{bubbles:true}));};
  const search = value => {$('input#query').value=value;$('form#search-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));};
  const cards = () => all('#results [data-card]').map(element=>element.dataset.card);
  const mainMap = () => map.maps.find(item=>item.container.id==='places-map');
  const userMarkers = () => [...(mainMap()?.layers || [])].filter(item=>item.options?.icon?.className==='outing-user-location');
  const markers = () => [...(mainMap()?.layers || [])].filter(item=>item.options?.icon?.className?.includes('outing-place-pin'));
  const position = extra => ({...ORIGIN,checkedAt:now,...extra});
  async function success(extra = {},request = geoRequests.at(-1)) {assert.ok(request,'a location request exists');request.resolve(position(extra));await settle();}
  async function failure(code,request = geoRequests.at(-1)) {assert.ok(request,'a location request exists');request.reject(Object.assign(new Error(code),{code}));await settle();}
  async function locate(extra = {}) {click('#nearby-search');await success(extra);}
  async function changePermission(state) {permission.state=state;permission.dispatchEvent(new w.Event('change'));await settle();}
  async function advance(ms) {
    const target = now+ms;
    for (;;) {
      const entry=[...timers].filter(([,timer])=>timer.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];
      if(!entry)break;
      const [id,timer]=entry;now=timer.at;
      if (timer.interval) timer.at+=timer.interval;
      else timers.delete(id);
      timer.fn(...timer.args);await settle();
    }
    now=target;await settle();
  }
  assert.equal($('#results').getAttribute('aria-busy'),'false');assert.ok($('#load-error').hidden,'fixtures load successfully');
  return {w,$,all,click,set,search,cards,settle,position,success,failure,locate,changePermission,advance,
    geoRequests,requests,permissionQueries,clipboard,storageWrites,historyWrites,map,mainMap,userMarkers,markers,data};
}

test('an explicit balanced catalog boots with the map and first 25 filtered cards',async t=>{
  const h=await harness(t,{published:true,url:'https://ojjuda.kr/date/?sort=balanced'});
  const expected=h.w.OjjudaDateGuide.normalizeCatalog(...FILES.map(file=>h.data[file])).places;
  assert.ok(expected.length>25);assert.equal(h.cards().length,25);
  assert.equal(h.$('#outing-list-panel').hidden,false);
  assert.match(h.$('#result-count').textContent,new RegExp(expected.length.toLocaleString('ko-KR')));
  assert.match(h.$('#page-summary').textContent,/1–25곳/);
  assert.equal(h.requests.length,4);assert.equal(h.geoRequests.length,0);assert.equal(h.permissionQueries.length,0);
  assert.equal(h.$('#sort').value,'balanced');assert.equal(h.$('#nearby-search').getAttribute('aria-pressed'),'false');
  assert.equal(h.$('#results-layout').dataset.view,'map');assert.equal(h.map.maps.length,1);
  assert.equal(h.all('.card-distance').length,0);assert.equal(h.userMarkers().length,0);
});


test('a periodic refresh keeps the page, filters, saved places and an open map link',async t=>{
  const data=fixtureData();
  const rows=Array.from({length:33},(_,i)=>place('catalog-'+String(i).padStart(2,'0')));
  data[FILES[0]].places=rows;
  const h=await harness(t,{data});
  h.set('region','서울');h.set('sort','name');h.click('[data-category="cafe"]');h.click('#page-next');
  const id=h.cards()[0];
  h.click('[data-save="'+id+'"]');h.click('[data-open="'+id+'"]');
  const href=h.w.location.href,length=h.w.history.length,link=h.$('.detail-actions a');
  link.focus();
  await h.advance(300000);
  assert.equal(h.requests.length,8);assert.equal(h.$('.detail-actions a'),link);
  rows.push(place('catalog-99'));await h.advance(300000);
  assert.ok(h.cards().includes('catalog-99'));assert.equal(h.$('.detail-actions a'),link);
  rows.find(row=>row.id===id).scheduleNote='새 휴무 안내';
  await h.advance(300000);
  assert.match(h.$('.detail-info').textContent,/새 휴무 안내/);
  assert.equal(h.w.document.activeElement,h.$('.detail-actions a'));
  assert.equal(h.$('.detail-actions a').href,link.href);
  assert.equal(h.$('#detail').open,true);assert.equal(h.w.location.href,href);assert.equal(h.w.history.length,length);
  assert.match(h.$('#page-status').textContent,/2 \/ 2/);assert.equal(h.$('#region').value,'서울');
  assert.equal(h.$('[data-category="cafe"]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(JSON.parse(h.w.localStorage.getItem(SAVED_KEY)),[id]);
});

test('an in-flight refresh removes a newly closed detail opened after the request began',async t=>{
  const gate=deferred();
  let hold=false;
  const h=await harness(t,{beforeFetch:file=>hold && file===FILES[0] ? gate.promise : undefined});
  hold=true;
  await h.advance(300000);
  h.click('[data-open="cafe-near"]');h.click('[data-photo-expand]');
  h.w.document.dispatchEvent(new h.w.Event('visibilitychange'));
  assert.equal(h.requests.length,8,'a concurrent wake-up shares the active request');
  h.data[FILES[0]].places[0].status='temporarily_closed';gate.resolve();await h.settle();
  assert.equal(h.$('#detail').open,false);assert.equal(h.$('#photo-viewer').open,false);
  assert.equal(h.$('.detail-actions a'),null);assert.equal(h.cards().includes('cafe-near'),false);
  assert.equal(new URL(h.w.location.href).searchParams.has('spot'),false);
  assert.match(h.$('#toast').textContent,/현재 목록에 없어요/);
});

test('background return and retry retain the last valid catalog after an incomplete response',async t=>{
  const h=await harness(t);const cards=h.cards();
  Object.defineProperty(h.w.document,'hidden',{configurable:true,value:true});
  await h.advance(300000);assert.equal(h.requests.length,4);
  h.data[FILES[3]]={};
  Object.defineProperty(h.w.document,'hidden',{configurable:true,value:false});
  h.w.document.dispatchEvent(new h.w.Event('visibilitychange'));await h.settle();
  assert.equal(h.requests.length,8);assert.deepEqual(h.cards(),cards);assert.equal(h.$('#load-error').hidden,false);
  h.data[FILES[3]]={exclusions:[{id:'excluded'},{id:'cafe-near'}]};
  h.click('#retry');await h.settle();
  assert.equal(h.requests.length,12);assert.equal(h.$('#load-error').hidden,true);
  assert.equal(h.cards().includes('cafe-near'),false);assert.equal(h.cards().includes('excluded'),false);
});

test('a fresh visit starts nearby discovery and orders the first page with the confirmed location',async t=>{
  const h=await harness(t,{url:'https://ojjuda.kr/date/'});
  assert.equal(h.geoRequests.length,1);assert.equal(h.$('#sort').value,'pending');
  assert.equal(h.$('#nearby-search').getAttribute('aria-busy'),'true');
  assert.equal(h.all('.card-distance').length,0);assert.match(h.$('#list-label').textContent,/위치 확인 중/);
  assert.equal(h.$('#photo-filter').getAttribute('aria-pressed'),'false');
  await h.success();h.click('#list-view');assert.equal(h.cards()[0],'cafe-near');
  h.click('#map-view');await h.settle();assert.equal(h.$('#sort').value,'distance');assert.equal(h.userMarkers().length,1);
});

test('automatic nearby failure quietly preserves nationwide fallback results',async t=>{
  const h=await harness(t,{url:'https://ojjuda.kr/date/'});await h.failure('denied');
  assert.equal(h.$('#sort').value,'balanced');assert.equal(h.all('.card-distance').length,0);
  assert.equal(h.$('#location-feedback').hidden,true);assert.equal(h.$('#location-retry').hidden,true);
  assert.match(h.$('#list-label').textContent,/골고루/);assert.equal(h.w.location.search,'');
});

test('choosing a different sort cancels automatic nearby discovery and survives sharing',async t=>{
  const h=await harness(t,{url:'https://ojjuda.kr/date/'});const request=h.geoRequests[0];
  h.set('sort','name');const order=h.cards();await h.success({},request);
  assert.equal(request.signal.aborted,true);assert.deepEqual(h.cards(),order);
  assert.equal(h.$('#sort').value,'name');assert.match(h.w.location.search,/sort=name/);
});

test('pages retain every place and restart when filters change',async t=>{
  const data=fixtureData();
  data[FILES[0]].places=Array.from({length:65},(_,i)=>place('page-'+String(i+1).padStart(2,'0'),{lat:37.5+i/1000,photos:[photo(i+1)]}));
  data[FILES[1]].drives=[];data[FILES[2]].walks=[];data[FILES[3]].exclusions=[];
  const h=await harness(t,{data});
  const first=h.cards();assert.equal(first.length,25);assert.equal(h.all('#results img').length,25);
  assert.equal(h.markers().length,0);assert.equal(h.$('#page-prev').disabled,true);
  h.click('#page-next');await h.settle();const second=h.cards();
  assert.equal(second.length,25);assert.equal(second.some(id=>first.includes(id)),false);
  assert.match(h.$('#page-summary').textContent,/26–50곳/);
  h.click('#page-next');await h.settle();const third=h.cards();
  assert.equal(third.length,15);assert.equal(h.$('#page-next').disabled,true);
  assert.equal(new Set([...first,...second,...third]).size,65);assert.match(h.$('#page-status').textContent,/3 \/ 3/);
  h.click('#page-prev');assert.deepEqual(h.cards(),second);
  h.click('#map-view');await h.settle();assert.equal(h.$('#places-map').dataset.mappedTotal,'65');
  h.click('#list-view');assert.deepEqual(h.cards(),second);
  h.set('region','서울');assert.deepEqual(h.cards(),first);assert.match(h.$('#page-status').textContent,/1 \/ 3/);
  h.search('일치하지않는장소');assert.equal(h.cards().length,0);assert.equal(h.$('#pagination').hidden,true);
  h.search('');assert.deepEqual(h.cards(),first);
});

test('photo filtering shows both the complete cafe count and the smaller photo count',async t=>{
  const h=await harness(t);h.click('[data-category="cafe"]');h.click('#photo-filter');
  assert.equal(h.$('[data-category="cafe"] .category-count').textContent,'5');
  assert.equal(h.cards().length,1);assert.match(h.$('#result-count').textContent,/카페 · 사진 있는 곳 1/);
  assert.match(h.$('#photo-notice-text').textContent,/카페 전체 5곳 중 사진이 있는 1곳/);
  h.click('#photo-show-all');assert.equal(h.cards().length,5);assert.equal(h.$('#photo-notice').hidden,true);
});

test('place photos retain attribution, enlarge, cycle by keyboard and return to the same detail',async t=>{
  const h=await harness(t);
  const thumb=h.$('[data-card="cafe-near"] img');
  assert.equal(thumb.src,photo(1).thumbnailUrl);assert.equal(thumb.getAttribute('loading'),'lazy');
  assert.match(h.$('[data-card="cafe-near"] figcaption').textContent,/테스트 작가 1.*CC BY 4.0/);
  h.click('[data-open="cafe-near"]');
  assert.equal(h.$('#detail').open,true);assert.equal(h.$('#detail-photos img').src,photo(1).url);
  h.click('[data-photo-expand]');assert.equal(h.$('#photo-viewer').open,true);
  h.click('#photo-viewer [data-photo-next]');
  assert.equal(h.$('#photo-content img').src,photo(2).url);
  assert.equal(h.$('#detail-photos img').src,photo(2).url);
  assert.match(h.$('#photo-content .photo-credit').textContent,/테스트 작가 2/);
  h.$('#photo-viewer').dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert.equal(h.$('#photo-content img').src,photo(1).url);
  h.click('[data-photo-close]');assert.equal(h.$('#photo-viewer').open,false);
  assert.equal(h.$('#detail').open,true);assert.equal(h.$('#detail-title').textContent,'가까운 초록 카페');
  assert.equal(h.w.document.activeElement,h.$('[data-photo-expand]'));
  assert.equal(h.$('#detail .detail-cta'),null);
  assert.doesNotMatch(h.$('#detail').textContent,/자동추천|코스 만들기/);
  assert.equal(new URL(h.$('#detail .detail-actions a').href).hostname,'map.kakao.com');
  h.click('#detail [data-save]');assert.equal(h.$('#detail-photos img').src,photo(1).url);
});

test('detail Back and Forward keep the map and filters and a shared detail can return to its list',async t=>{
  const h=await harness(t,{url:'https://ojjuda.kr/date/?sort=balanced&from=together&region='+encodeURIComponent('서울')});
  h.search('초록');
  const list=h.w.location.href, length=h.w.history.length, map=h.mainMap();
  h.click('[data-open="cafe-near"]');h.click('[data-open="cafe-near"]');
  assert.equal(h.w.history.length,length+1);
  const traversal=async direction=>{h.w.history[direction]();await h.advance(10);};
  await traversal('back');
  assert.equal(h.$('#detail').open,false);assert.equal(h.w.location.href,list);
  assert.equal(h.$('#query').value,'초록');assert.equal(h.mainMap(),map);
  h.search('전시관');
  const editedList=h.w.location.href;
  await traversal('forward');assert.equal(h.$('#detail').open,true);assert.equal(h.$('#query').value,'초록');
  h.click('#detail [data-close]');await h.advance(10);
  assert.equal(h.w.location.href,editedList);assert.equal(h.$('#query').value,'전시관');
  const direct=await harness(t,{url:list+'&spot=cafe-near'});
  assert.equal(direct.$('#detail').open,true);
  direct.w.history.back();await direct.advance(10);
  assert.equal(direct.$('#detail').open,false);assert.equal(direct.w.location.href,list);
});

test('footer and top navigation use identical restaurant and festival destinations',async t=>{
  for (const origin of ['', '?from=together', '?source=doori']) {
    const h=await harness(t,{url:'https://ojjuda.kr/date/'+origin});
    for(const [id,label] of [['restaurants','맛집'],['festivals','축제']]){
      const top=h.all('.doori-outing-link').find(link=>link.textContent===label);
      const footer=h.$('footer a[data-outing-destination="'+id+'"]');
      assert.equal(footer.href,top.href);
      assert.equal(new URL(footer.href).pathname,'/doori/');
      assert.equal(new URL(footer.href).searchParams.get('kind'),id==='restaurants'?'food':'event');
    }
  }
});

test('missing and failed images keep a useful source link and never replace another place photo',async t=>{
  const h=await harness(t);
  h.click('[data-open="cafe-far"]');
  assert.equal(h.all('#detail-photos img').length,0);
  const search=new URL(h.$('#detail-photos a:last-child').href);
  assert.equal(search.searchParams.get('where'),'image');assert.equal(search.searchParams.get('query'),'서울 종로구 먼 초록 카페');
  assert.equal(h.$('#detail-photos a:last-child').href,search.href);
  assert.equal(h.$('#detail-photos a').href,h.data[FILES[0]].places[1].sourceUrl);
  h.click('#detail [data-close]');await h.advance(10);h.click('[data-open="cafe-near"]');
  const card=h.$('[data-card="cafe-near"] img');card.dispatchEvent(new h.w.Event('error'));
  assert.equal(card.src,photo(1).url);assert.equal(card.hidden,false);
  const img=h.$('#detail-photos img');assert.equal(img.src,photo(1).url);
  img.dispatchEvent(new h.w.Event('error'));
  assert.equal(img.hidden,true);assert.equal(img.nextElementSibling.hidden,false);
  assert.equal(h.$('#detail-photos .photo-credit a').href,photo(1).sourceUrl);
  h.click('#detail-photos [data-photo-next]');assert.equal(h.$('#detail-photos img').hidden,false);
  h.click('[data-photo-expand]');h.click('[data-photo-close]');h.click('#detail [data-close]');
  h.click('[data-open="cafe-near"]');await h.advance(10);assert.equal(h.$('#detail-photos img').hidden,true);
});

test('a verified Instagram page opens from photo guidance without posing as an embedded photo',async t=>{
  const data=fixtureData();
  data[FILES[0]].places[1].website='https://www.instagram.com/verified_cafe/';
  data[FILES[0]].places[3].website='https://instagram.com.example.test/unrelated/';
  const h=await harness(t,{data});
  h.click('[data-open="cafe-far"]');
  const instagram=h.$('#detail-photos a');
  assert.equal(instagram.href,'https://www.instagram.com/verified_cafe/');
  assert.match(instagram.textContent,/인스타에서 사진 보기/);
  assert.equal(h.$('#detail-photos a').href,instagram.href);
  assert.equal(h.all('#detail-photos img').length,0);
  assert.equal(h.$('#detail .detail-source a').href,data[FILES[0]].places[1].sourceUrl);
  h.click('#detail [data-close]');
  h.click('[data-open="unknown"]');
  await h.advance(10);
  assert.equal(h.$('#detail-photos a').href,data[FILES[0]].places[3].sourceUrl);
  h.click('#detail [data-close]');
  h.click('#photo-filter');
  assert.deepEqual(h.cards(),['cafe-near']);
});

test('photo filter combines with nearby and resets without hiding the rest of the catalog permanently',async t=>{
  const h=await harness(t);h.click('#photo-filter');
  assert.deepEqual(h.cards(),['cafe-near']);assert.equal(h.$('#photo-filter').getAttribute('aria-pressed'),'true');
  assert.match(h.w.location.search,/photos=1/);
  await h.locate();assert.deepEqual(h.cards(),['cafe-near']);
  h.click('#reset');assert.equal(h.$('#photo-filter').getAttribute('aria-pressed'),'false');assert.equal(h.cards().length,8);
});

test('repeated arrow navigation on the detail photo keeps keyboard focus inside the gallery',async t=>{
  const h=await harness(t);h.click('[data-open="cafe-near"]');h.$('[data-photo-expand]').focus();
  for (const expected of [2,1,2]) {
    h.w.document.activeElement.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
    assert.equal(h.$('#detail-photos img').src,photo(expected).url);
    assert.equal(h.w.document.activeElement,h.$('[data-photo-expand]'));
  }
});

test('a distance URL acquires the current visitor location and ignores coordinates in the link',async t=>{
  const h=await harness(t,{url:'https://ojjuda.kr/date/?sort=distance&lat=37.50012345&lng=127.00012345'});
  assert.equal(h.$('#sort').value,'pending');assert.equal(h.geoRequests.length,1);
  assert.equal(h.w.location.search,'');assert.equal(h.w.localStorage.length,0);assert.equal(h.w.sessionStorage.length,0);
  await h.success({lat:35.16,lng:129.16});h.click('#list-view');assert.equal(h.cards()[0],'busan');
});

test('nearby success binds distance order, badges and map bounds to the same selected position',async t=>{
  const h=await harness(t),before=h.cards();h.click('#nearby-search');
  assert.equal(h.geoRequests.length,1);assert.equal(h.geoRequests[0].force,false);
  assert.deepEqual(h.cards(),before);assert.equal(h.$('#nearby-search').getAttribute('aria-busy'),'true');assert.equal(h.$('#nearby-label').textContent,'확인 중');
  await h.success();
  assert.equal(h.$('#sort').value,'distance');assert.equal(h.$('#nearby-search').getAttribute('aria-pressed'),'true');
  assert.equal(h.$('#nearby-search').getAttribute('aria-busy'),'false');assert.match(h.$('#list-label').textContent,/가까운순.*직선거리/);
  assert.deepEqual(h.cards(),['cafe-near','walk-near','cafe-outdoor','drive','unique-mid','cafe-far','busan']);
  assert.equal(h.all('.card-distance').length,7);assert.match(h.$('[data-card="drive"] .card-distance').textContent,/출발지까지 약/);
  assert.equal(h.$('#page-summary').textContent,'전체 7곳 중 1–7곳 · 25곳씩 보기');
  h.click('#map-view');await h.settle();assert.equal(h.userMarkers().length,1);assert.deepEqual(h.userMarkers()[0].coordinates,[ORIGIN.lat,ORIGIN.lng]);
  assert.equal(h.$('#places-map').dataset.mappedTotal,'7');
  const nearView=h.mainMap().views.at(-1);assert.deepEqual(nearView.coordinates,[ORIGIN.lat,ORIGIN.lng]);assert.equal(nearView.zoom,10);
  assert.match(h.$('#map-note').textContent,/드라이브는 출발지/);
});

test('nearby from the map opens 25 distance-ranked results from the entire selection and refreshes the granted fix once on manual entry',async t=>{
  const data=fixtureData();
  const ranked=Array.from({length:32},(_,i)=>place('point-'+String(i+1).padStart(2,'0'),{lat:ORIGIN.lat+(i+1)/1000,lng:ORIGIN.lng}));
  data[FILES[0]].places=[...ranked].reverse().concat([
    place('unknown',{lat:null,lng:null}),
    place('outside-the-filter',{region:'부산',lat:ORIGIN.lat,lng:ORIGIN.lng})
  ]);
  data[FILES[1]].drives=[];data[FILES[2]].walks=[];data[FILES[3]].exclusions=[];
  const h=await harness(t,{data,url:'https://ojjuda.kr/date/?region='+encodeURIComponent('서울')});
  // Signed-in discovery may confirm a fix while the visitor remains on the map.
  h.w.OjjudaOutingPosition={hasContext:()=>true};
  await h.success();assert.equal(h.$('#results-layout').dataset.view,'map');
  assert.equal(h.$('#nearby-label').textContent,'내 주변');
  h.click('#nearby-search');await h.settle();
  assert.equal(h.geoRequests.at(-1).force,true);await h.success();
  const ids=ranked.map(record=>record.id);
  assert.equal(h.geoRequests.length,2);assert.equal(h.$('#results-layout').dataset.view,'map');
  assert.equal(h.$('#sort').value,'distance');assert.deepEqual(h.cards(),ids.slice(0,25));
  assert.equal(h.$('#page-summary').textContent,'전체 32곳 중 1–25곳 · 25곳씩 보기');
  assert.equal(h.all('.card-distance').length,25);assert.equal(h.$('#region').value,'서울');
  const map=h.mainMap(), fits=map.fits.length, views=map.views.length, pins=h.markers();
  h.click('#page-next');await h.settle();assert.deepEqual(h.cards(),ids.slice(25));
  assert.equal(map.fits.length,fits);assert.equal(map.views.length,views);assert.deepEqual(h.markers(),pins);
  h.click('#list-view');assert.equal(h.$('#map-panel').hidden,true);assert.deepEqual(h.cards(),ids.slice(25));
  h.click('#map-view');await h.settle();assert.equal(h.$('#map-panel').hidden,false);
  assert.deepEqual(h.cards(),ids.slice(25));assert.equal(h.$('#nearby-search').getAttribute('aria-pressed'),'true');
  h.click('#nearby-search');await h.settle();assert.equal(h.geoRequests.length,2);
  assert.deepEqual(h.cards(),ids.slice(0,25));assert.match(h.$('#result-count').textContent,/내 주변/);
  h.click('#nearby-search');assert.equal(h.geoRequests.length,2);
  assert.equal(h.$('#nearby-search').getAttribute('aria-pressed'),'false');
  h.click('#page-next');assert.ok(h.cards().includes('unknown'));
  h.click('#map-view');await h.settle();assert.equal(h.$('#places-map').dataset.mappedTotal,'32');
});

test('the nearby list reports zero when none of the filtered places have a known coordinate',async t=>{
  const h=await harness(t,{url:'https://ojjuda.kr/date/?sort=balanced'});
  h.search('좌표 없는 카페');await h.locate();
  assert.equal(h.$('#results-layout').dataset.view,'map');assert.deepEqual(h.cards(),[]);
  assert.match(h.$('#empty-title').textContent,/위치가 확인된 장소가 없어요/);
  h.click('#list-view');assert.deepEqual(h.cards(),[]);h.click('#nearby-search');assert.deepEqual(h.cards(),['unknown']);
  assert.equal(h.$('[data-card="unknown"] .card-distance').textContent,'거리 미확인');
});

test('changing the view or a filter supersedes a pending nearby request, including one started during passive discovery',async t=>{
  const h=await harness(t,{url:'https://ojjuda.kr/date/'});
  const passive=h.geoRequests[0];h.click('#nearby-search');
  const nearby=h.geoRequests.at(-1);
  assert.equal(passive.signal.aborted,true);assert.equal(nearby.interactive,true);
  h.set('region','부산');assert.equal(nearby.signal.aborted,true);
  await h.success({},passive);await h.success({},nearby);assert.equal(h.$('#results-layout').dataset.view,'map');
  assert.equal(h.$('#region').value,'부산');assert.equal(h.userMarkers().length,0);
  h.click('#nearby-search');const stale=h.geoRequests.at(-1);
  h.click('#list-view');h.click('#map-view');assert.equal(stale.signal.aborted,true);
  await h.success({},stale);assert.equal(h.$('#results-layout').dataset.view,'map');
  assert.equal(h.userMarkers().length,0);
});

test('the map location control only centers the map while preserving the selected ordering and filters',async t=>{
  const h=await harness(t,{url:'https://ojjuda.kr/date/?sort=name&region='+encodeURIComponent('서울')});
  h.click('#map-locate-direct');await h.success();
  assert.equal(h.$('#results-layout').dataset.view,'map');assert.equal(h.$('#sort').value,'name');
  assert.equal(h.$('#region').value,'서울');assert.equal(h.userMarkers().length,1);
  assert.deepEqual(h.mainMap().views.at(-1).coordinates,[ORIGIN.lat,ORIGIN.lng]);
  assert.equal(h.mainMap().views.at(-1).zoom,14);
});

test('nearby preserves category, region, environment, search and saved filters',async t=>{
  const h=await harness(t);
  h.click('[data-category="cafe"]');h.set('region','서울');h.set('environment','indoor');h.search('초록');
  assert.deepEqual(h.cards(),['cafe-near','cafe-far']);
  h.click('[data-save="cafe-far"]');h.click('#saved-filter');assert.deepEqual(h.cards(),['cafe-far']);
  await h.locate();assert.deepEqual(h.cards(),['cafe-far']);
  assert.equal(h.$('#region').value,'서울');assert.equal(h.$('#environment').value,'indoor');assert.equal(h.$('#query').value,'초록');
  assert.equal(h.$('[data-category="cafe"]').getAttribute('aria-pressed'),'true');assert.equal(h.$('#saved-filter').getAttribute('aria-pressed'),'true');
  h.click('#saved-filter');await h.settle();assert.deepEqual(h.cards(),['cafe-near','cafe-far']);
  h.click('#map-view');await h.settle();assert.equal(h.$('#places-map').dataset.mappedTotal,'2');assert.equal(h.userMarkers().length,1);h.click('#list-view');
  h.search('일치하지않는이름');await h.settle();assert.equal(h.cards().length,0);assert.equal(h.$('#empty').hidden,false);
});

for (const [code,message] of [['denied',/권한/],['timeout',/오래/]]) {
  test(code+' offers retry and region selection, and retry requests a fresh position',async t=>{
    const h=await harness(t);h.set('sort','distance');assert.equal(h.$('#sort').value,'balanced');
    await h.failure(code);
    assert.equal(h.$('#sort').value,'balanced');assert.equal(h.all('.card-distance').length,0);
    assert.match(h.$('#location-feedback-text').textContent,message);assert.equal(h.$('#location-retry').hidden,false);assert.equal(h.$('#location-region').hidden,false);
    h.click('#location-region');assert.equal(h.w.document.activeElement,h.$('#region'));
    h.click('#location-retry');assert.equal(h.geoRequests.at(-1).force,true);assert.equal(h.$('#location-retry').hidden,true);
    await h.success();assert.equal(h.$('#sort').value,'distance');assert.equal(h.$('#location-feedback').hidden,true);
  });
}

test('a cancelled late success cannot overwrite a newer pending location request',async t=>{
  const h=await harness(t);h.click('#nearby-search');const stale=h.geoRequests[0];
  h.click('#nearby-search');assert.equal(stale.signal.aborted,true);assert.match(h.$('#location-feedback-text').textContent,/취소/);
  assert.equal(h.$('#nearby-search').getAttribute('aria-busy'),'false');
  h.click('#nearby-search');assert.equal(h.geoRequests.length,2);
  await h.success({lat:35.16,lng:129.16},stale);
  assert.equal(h.$('#sort').value,'balanced');assert.equal(h.all('.card-distance').length,0);assert.equal(h.$('#nearby-search').getAttribute('aria-busy'),'true');
  await h.success();assert.equal(h.cards()[0],'cafe-near');h.click('#map-view');await h.settle();assert.deepEqual(h.userMarkers()[0].coordinates,[ORIGIN.lat,ORIGIN.lng]);
});

test('a cancelled late error cannot clear a newer successful position',async t=>{
  const h=await harness(t);h.click('#nearby-search');const stale=h.geoRequests[0];h.click('#nearby-search');
  await h.locate();await h.failure('denied',stale);
  h.click('#map-view');await h.settle();assert.equal(h.$('#sort').value,'distance');assert.equal(h.userMarkers().length,1);assert.match(h.$('#list-label').textContent,/직선거리/);
});

test('ordinary sorting cancels pending nearby work and ignores its late success',async t=>{
  const h=await harness(t);h.click('#nearby-search');const request=h.geoRequests[0];
  h.set('sort','name');const order=h.cards();assert.equal(request.signal.aborted,true);
  await h.success({},request);assert.deepEqual(h.cards(),order);
  assert.equal(h.$('#sort').value,'name');assert.match(h.$('#list-label').textContent,/이름순/);
  assert.equal(h.all('.card-distance').length,0);assert.equal(h.userMarkers().length,0);assert.equal(h.$('#location-feedback').hidden,true);
});

test('reset clears filters and rejects a pending location result without restarting GPS',async t=>{
  const h=await harness(t);h.set('region','부산');h.search('바다');h.click('#nearby-search');const request=h.geoRequests[0];
  h.click('#reset');assert.equal(request.signal.aborted,true);assert.equal(h.$('#region').value,'all');assert.equal(h.$('#query').value,'');
  const order=h.cards();await h.success({lat:35.16,lng:129.16},request);
  assert.deepEqual(h.cards(),order);assert.equal(h.$('#sort').value,'balanced');assert.equal(h.all('.card-distance').length,0);
  assert.equal(h.geoRequests.length,1);assert.equal(h.$('#location-feedback').hidden,true);
});

test('retry after an expired position requests a fresh position and opens the nearby list',async t=>{
  const h=await harness(t);await h.locate();
  await h.advance(h.w.OjjudaDateLocation.MAX_AGE_MS+11);assert.equal(h.$('#location-retry').hidden,false);
  h.click('#location-retry');assert.equal(h.geoRequests.length,2);assert.equal(h.geoRequests[1].force,true);
  await h.success({lat:35.16012345,lng:129.16012345});assert.equal(h.cards()[0],'busan');
  h.click('#map-view');await h.settle();assert.equal(h.userMarkers().length,1);
  assert.deepEqual(h.userMarkers()[0].coordinates,[35.16012345,129.16012345]);
});

test('permission revocation clears existing location and invalidates an in-flight refresh',async t=>{
  const h=await harness(t);await h.locate();
  await h.advance(h.w.OjjudaDateLocation.MAX_AGE_MS+11);
  assert.equal(h.$('#nearby-search').getAttribute('aria-pressed'),'false');
  h.click('#location-retry');const pending=h.geoRequests.at(-1);assert.equal(h.geoRequests.length,2);
  await h.changePermission('denied');
  assert.equal(pending.signal.aborted,true);assert.equal(h.$('#sort').value,'balanced');assert.equal(h.userMarkers().length,0);assert.equal(h.all('.card-distance').length,0);
  await h.success({lat:35.16,lng:129.16},pending);assert.equal(h.$('#sort').value,'balanced');assert.equal(h.userMarkers().length,0);
  await h.changePermission('granted');h.click('#nearby-search');assert.equal(h.geoRequests.length,3,'forgotten position must not be reused');
  await h.success();assert.equal(h.$('#sort').value,'distance');
});

test('a denied refresh deletes a previously valid position without Permissions API support',async t=>{
  const h=await harness(t,{permissions:false});await h.locate();h.click('#map-view');h.click('#nearby-search');
  h.click('#nearby-search');await h.failure('denied');
  assert.equal(h.$('#sort').value,'balanced');assert.equal(h.all('.card-distance').length,0);assert.equal(h.userMarkers().length,0);
  h.click('#location-retry');assert.equal(h.geoRequests.at(-1).force,true);await h.success();assert.equal(h.$('#sort').value,'distance');
});

test('visitor coordinates stay out of URLs, shared links, storage and public data requests',async t=>{
  const h=await harness(t);await h.locate();h.click('[data-save="cafe-near"]');h.click('#list-view');h.click('[data-share]');await h.settle();
  h.click('[data-open="cafe-near"]');h.click('#detail [data-share]');await h.settle();
  assert.equal(h.clipboard.length,2);assert.equal(new URL(h.clipboard[1]).searchParams.get('spot'),'cafe-near');
  assert.deepEqual(JSON.parse(h.w.localStorage.getItem(SAVED_KEY)),['cafe-near']);assert.equal(h.w.localStorage.length,1);assert.equal(h.w.sessionStorage.length,0);
  const outputs=JSON.stringify({url:h.w.location.href,history:h.historyWrites,clipboard:h.clipboard,storage:h.storageWrites,requests:h.requests,
    map:h.$('.detail-actions a').href});
  for(const secret of [String(ORIGIN.lat),String(ORIGIN.lng),String(NOW)])assert.equal(outputs.includes(secret),false,secret+' must stay in memory');
  for(const url of [h.w.location.href,...h.clipboard])assert.equal(new URL(url).searchParams.has('sort'),false,'distance sort is not restored without consent');
  assert.ok(h.storageWrites.every(write=>write.storage==='local'&&write.key===SAVED_KEY));assert.equal(h.requests.length,4);
});

test('expired location removes badges and the map marker without another automatic read',async t=>{
  const h=await harness(t);await h.locate();await h.advance(h.w.OjjudaDateLocation.MAX_AGE_MS+11);
  assert.equal(h.$('#sort').value,'balanced');assert.equal(h.all('.card-distance').length,0);assert.equal(h.userMarkers().length,0);
  assert.equal(h.geoRequests.length,1);assert.match(h.$('#location-feedback-text').textContent,/시간이 지났/);assert.equal(h.$('#location-retry').hidden,false);
});

test('backgrounding cancels pending work and a cached-page return cannot restore forgotten location',async t=>{
  const h=await harness(t);h.click('#nearby-search');const pending=h.geoRequests[0];
  Object.defineProperty(h.w.document,'hidden',{configurable:true,value:true});h.w.document.dispatchEvent(new h.w.Event('visibilitychange'));
  assert.equal(pending.signal.aborted,true);await h.success({},pending);assert.equal(h.$('#sort').value,'balanced');
  Object.defineProperty(h.w.document,'hidden',{configurable:true,value:false});await h.locate();
  h.w.dispatchEvent(new h.w.Event('pagehide'));
  const show=new h.w.Event('pageshow');Object.defineProperty(show,'persisted',{value:true});h.w.dispatchEvent(show);await h.settle();
  assert.equal(h.$('#sort').value,'balanced');assert.equal(h.all('.card-distance').length,0);assert.equal(h.userMarkers().length,0);
  assert.equal(h.geoRequests.length,3);assert.equal(h.geoRequests[2].interactive,false);
  await h.success({lat:35.16,lng:129.16});assert.equal(h.cards()[0],'busan','returning uses a newly authorized result');
});

test('map search opens the named place and returns focus to either keyboard entry point',async t=>{
  const h=await harness(t,{url:'https://ojjuda.kr/date/?from=together&sort=balanced'});
  h.search('도시 전시관'); await h.settle();
  assert.deepEqual(h.cards(),['unique-mid']);
  assert.equal(h.$('#places-map').dataset.mappedTotal,'1');
  const result=h.$('#results [data-open="unique-mid"]'), marker=h.markers()[0].getElement();
  result.click(); assert.equal(h.$('#detail').open,true);
  h.$('#detail').close(); await h.advance(10);
  assert.equal(h.w.document.activeElement,result);
  for (const key of ['Enter',' ']) {
    marker.focus();
    marker.dispatchEvent(new h.w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
    assert.equal(h.$('#detail').open,true);
    assert.equal(new URL(h.w.location.href).searchParams.get('spot'),'unique-mid');
    h.$('#detail').close(); await h.advance(10);
    assert.equal(h.w.document.activeElement,marker);
  }
  h.search('초록'); await h.settle(); const filtered=h.cards();assert.ok(filtered.length>1);
  h.click('#list-view'); assert.equal(h.$('#results-layout').dataset.view,'list');assert.deepEqual(h.cards(),filtered);
  h.click('#map-view'); h.search('결과없는장소');await h.settle();
  assert.equal(h.$('#empty').hidden,false);assert.equal(h.$('#places-map').dataset.mappedTotal,'0');
  h.click('#reset'); assert.equal(h.$('#empty').hidden,true);
  assert.equal(new URL(h.w.location.href).searchParams.get('from'),'together');
});
