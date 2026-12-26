import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const flush=()=>new Promise(setImmediate);
const fallback={lat:36.3504,lon:127.3845,live:false};
const fix={coords:{latitude:35.11,longitude:129.05}};
let n=0;
async function fixture(t,initial='granted'){
 const window=new EventTarget(),document=Object.assign(new EventTarget(),{hidden:false});
 const cache=new Map([['sky-place',JSON.stringify({lat:39,lon:123,at:Date.now()})],['ojjuda:gps:v1:pajang:cell:test','other']]);
 const permission=Object.assign(new EventTarget(),{state:initial});
 const calls=[],changes=[],busy=[],errors=[];
 const navigator={geolocation:{getCurrentPosition(ok,fail,options){calls.push({ok,fail,options});}}};
 if(initial!==null)navigator.permissions={query:async()=>permission};
 const fetched=[];let approxReply=null;
 const fetchStub=async url=>{fetched.push(String(url));if(approxReply)return {ok:true,json:async()=>approxReply};throw Error('offline');};
 for(const [key,value] of Object.entries({navigator,document,window,fetch:fetchStub,sessionStorage:{removeItem:key=>cache.delete(key)}})){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
 }
 const {bindSkyLocation,observerPlace}=await import('../star/sky-location.js?test='+ ++n);
 assert.deepEqual(observerPlace(),fallback);
 assert.equal(cache.has('sky-place'),false);
 const bind=async options=>{
  const route=new AbortController();
  const request=bindSkyLocation({signal:route.signal,change:p=>changes.push(p),busy:p=>busy.push(p),error:e=>errors.push(e),...options});
  t.after(()=>route.abort());
  await flush();
  return {request,leave:()=>route.abort()};
 };
 return {bind,window,document,permission,calls,cache,busy,changes,errors,fetched,
  setApprox(reply){approxReply=reply;},
  set(state){permission.state=state;permission.dispatchEvent(new Event('change'));}};
}

test('live Star data is retired on revocation, and enabling again demands a new reading',async t=>{
 const s=await fixture(t);
 await s.bind();
 assert.equal(s.calls[0].options.maximumAge,0);
 await s.calls[0].ok(fix);
 assert.deepEqual(s.changes.at(-1),{live:true,lat:35.11,lon:129.05,height:0});
 s.set('denied');
 assert.deepEqual(s.changes.at(-1),fallback);
 s.set('granted');s.set('prompt');
 await s.calls[1].ok(fix);
 assert.deepEqual(s.changes.at(-1),fallback);
 assert.equal(s.busy.at(-1),false);
 s.set('granted');
 await s.calls[2].ok(fix);
 assert.equal(s.changes.at(-1).live,true);
 assert.deepEqual([...s.cache],[['ojjuda:gps:v1:pajang:cell:test','other']]);
});
test('Star keeps only reliable GPS altitude and clears it with the location grant',async t=>{
 const s=await fixture(t);
 const {request}=await s.bind();
 for(const [altitudeAccuracy,height] of [[100,125],[101,0],[-1,0],[null,0],[10,125]]){
  if(s.changes.length)request();
  await s.calls.at(-1).ok({coords:{...fix.coords,altitude:125,altitudeAccuracy}});
  assert.deepEqual(s.changes.at(-1),{live:true,lat:35.11,lon:129.05,height});
 }
 s.set('denied');
 assert.deepEqual(s.changes.at(-1),fallback);
});
test('cached visits and incoming callbacks cannot override a denied permission',async t=>{
 const s=await fixture(t,'denied');
 const {request}=await s.bind();
 assert.equal(s.calls.length,0);
 request();s.calls[0].fail({code:1});
 assert.deepEqual(s.errors,['denied']);
 s.set('granted');
 s.permission.state='denied'; // a permission event may be delayed
 await s.calls[1].ok(fix);
 assert.equal(s.changes.length,0);
 assert.equal(s.busy.at(-1),false);
});
test('route changes cancel old requests and an article cannot initiate first consent',async t=>{
 const s=await fixture(t);
 const article=await s.bind({article:true});
 assert.equal(s.calls.length,0);article.leave();
 const map=await s.bind();
 map.leave();await s.calls[0].ok(fix);
 assert.equal(s.changes.length,0);
 const gallery=await s.bind();await s.calls[1].ok(fix);gallery.leave();
 assert.deepEqual(s.changes.at(-1),fallback);
 await s.bind({article:true});assert.equal(s.calls.length,3);
 await s.calls[2].ok(fix);s.set('denied');
 assert.deepEqual(s.changes.at(-1),fallback);
 s.set('granted');assert.equal(s.calls.length,3);
});
test('suspension forgets coordinates and a restored tab checks permissions again',async t=>{
 const s=await fixture(t);
 await s.bind();await s.calls[0].ok(fix);
 s.document.hidden=true;s.document.dispatchEvent(new Event('visibilitychange'));
 assert.deepEqual(s.changes.at(-1),fallback);
 s.document.hidden=false;s.document.dispatchEvent(new Event('visibilitychange'));await flush();
 s.window.dispatchEvent(new Event('pagehide'));
 await s.calls[1].ok(fix);
 s.permission.state='denied';s.window.dispatchEvent(new Event('pageshow'));await flush();
 assert.equal(s.calls.length,2);
 assert.deepEqual(s.changes.at(-1),fallback);
});
test('browsers without a permission query try on entry and reject invalid or stale fixes',async t=>{
 const s=await fixture(t,null);
 const {request}=await s.bind();
 assert.equal(s.calls.length,1);
 await s.calls[0].ok(fix);assert.equal(s.changes.at(-1).live,true);
 request();s.calls[1].fail({code:1});assert.deepEqual(s.changes.at(-1),fallback);
 request();await s.calls[2].ok({coords:{latitude:99,longitude:95}});
 request();await s.calls[3].ok({...fix,timestamp:Date.now()-60000});
 assert.deepEqual(s.errors,['denied','unavailable','unavailable']);
 assert.equal(s.changes.length,2);
});
test('map and stories load the same version of the Star GPS module',()=>{
 const source=file=>readFileSync(new URL('../star/'+file,import.meta.url),'utf8');
 // The map loader can ship independently of the shared location graph.
 const version=source('index.html').match(/location-access\.css\?v=([\w-]+)"/)[1];
 assert.equal(source('stories.html').match(/location-access\.css\?v=([\w-]+)"/)[1],version);
 for(const [file,deps] of Object.entries({
  'navigation.js':['story-hub'],'story-hub.js':['gallery-page','stories-page'],
  'app.js':['photos','sky-location','location-access','star-entry'],'gallery-page.js':['sky-location','location-access'],'location-access.js':['sky-location'],'stories-page.js':['sky-location','photos','star-entry'],
  'photos.js':['sky-location'],'star-entry.js':['sky-location']
 })){
  for(const dep of deps)assert.ok(source(file).includes("'./"+dep+".js?v="+version+"'"),file+' -> '+dep);
 }
});

test('the map tries location on entry before permission is decided, while an article waits',async t=>{
 const s=await fixture(t,'prompt');
 await s.bind();
 assert.equal(s.calls.length,1);
 assert.equal(s.calls[0].options.maximumAge,0);
 s.set('granted');assert.equal(s.calls.length,1);
 await s.calls[0].ok(fix);
 assert.equal(s.changes.at(-1).live,true);
 const article=await fixture(t,'prompt');
 await article.bind({article:true});
 assert.equal(article.calls.length,0);
 assert.equal(article.fetched.length,0);
});

async function accessFixture(t,{native=true,wide=true,initial='denied'}={}){
 const s=await fixture(t,initial);
 const {JSDOM}=await import('jsdom');
 const dom=new JSDOM('<header class="sky-head"><button id="locate">내 위치</button></header>',{pretendToBeVisual:true});
 const win=dom.window;
 win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 win.HTMLDialogElement.prototype.close=function(){this.open=false;};
 if(native)win.HTMLGeolocationElement=class{};
 globalThis.window=win;
 globalThis.document=win.document;
 const media=Object.assign(new win.EventTarget(),{matches:wide});
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'matchMedia');
 globalThis.matchMedia=()=>media;
 t.after(()=>{
  if(descriptor)Object.defineProperty(globalThis,'matchMedia',descriptor);
  else delete globalThis.matchMedia;
  win.close();
 });
 const {bindLocationButton}=await import('../star/location-access.js?test='+ ++n);
 const button=win.document.querySelector('#locate'),route=new win.AbortController();
 button.onclick=bindLocationButton({signal:route.signal,button,change:p=>s.changes.push(p),busy:v=>button.disabled=v,error:assert.fail});
 await flush();
 return {...s,button,find:q=>win.document.querySelector(q),leave:()=>route.abort()};
}
test('a blocked wide screen exposes one real recovery control and rechecks without reusing its coordinates',async t=>{
 const s=await accessFixture(t);
 const control=s.find('geolocation');
 assert.ok(control);assert.equal(s.button.style.display,'none');assert.equal(s.calls.length,0);
 s.set('granted');await flush();
 assert.equal(s.find('geolocation'),null);assert.equal(s.calls.length,1);
 assert.equal(s.calls[0].options.maximumAge,0);
 await s.calls[0].ok(fix);assert.equal(s.changes.at(-1).live,true);
 s.set('denied');assert.ok(s.find('geolocation'));
 s.leave();assert.equal(s.find('geolocation'),null);assert.equal(s.button.style.display,'');
});
test('narrow screen offers a direct browser control without a second step: denied',async t=>{
 const s=await accessFixture(t,{wide:false,initial:'denied'});
 assert.ok(s.find('.sky-head > geolocation'));
 assert.equal(s.find('dialog'),null);
 assert.equal(s.calls.length,0);
 s.set('granted');
 assert.equal(s.calls.length,1);
 assert.equal(s.find('geolocation'),null);
 assert.equal(s.find('dialog'),null);
 await s.calls[0].ok(fix);
 assert.equal(s.changes.at(-1).live,true);
 s.set('denied');assert.ok(s.find('.sky-head > geolocation'));
 assert.equal(s.find('dialog'),null);
 s.leave();
});
test('undecided narrow screen asks automatically and restores the browser control after a denial',async t=>{
 const s=await accessFixture(t,{wide:false,initial:'prompt'});
 assert.equal(s.calls.length,1);
 assert.equal(s.find('geolocation'),null);
 await s.calls[0].fail({code:1});
 await flush();await flush();
 assert.ok(s.find('.sky-head > geolocation'));
 assert.equal(s.find('dialog'),null);
 s.set('granted');
 assert.equal(s.calls.length,2);
 await s.calls[1].ok(fix);
 assert.equal(s.changes.at(-1).live,true);
 s.leave();
});
test('unsupported browsers try directly before showing device help and resume automatically',async t=>{
 const s=await accessFixture(t,{native:false});
 assert.equal(s.find('geolocation'),null);
 s.button.click();assert.equal(s.calls.length,1);assert.equal(s.find('dialog'),null);
 s.calls[0].fail({code:1});assert.ok(s.find('dialog[open]'));
 s.set('granted');assert.equal(s.find('dialog'),null);assert.equal(s.calls.length,2);
 await s.calls[1].ok(fix);assert.equal(s.changes.at(-1).live,true);
 s.leave();
});
test('previously granted location applies on entry without tapping the control',async t=>{
 const s=await accessFixture(t,{initial:'granted'});
 assert.equal(s.find('geolocation'),null);assert.equal(s.find('dialog'),null);
 assert.equal(s.calls.length,1);assert.equal(s.calls[0].options.maximumAge,0);
 await s.calls[0].ok(fix);
 assert.equal(s.changes.at(-1).live,true);
 s.leave();
});

test('a silent automatic Star fix releases the button and ignores late coordinates',async t=>{
 const s=await fixture(t);
 t.mock.timers.enable({apis:['setTimeout']});
 const route=await s.bind();
 t.mock.timers.tick(10000);
 assert.deepEqual(s.busy,[true,false]);
 assert.deepEqual(s.errors,[]);
 route.request();
 await s.calls[0].ok(fix);
 assert.equal(s.changes.length,0);
 await s.calls[1].ok(fix);
 assert.equal(s.changes.at(-1).live,true);
});

test('manual Star reconnect releases a silent device and ignores the prior fix',async t=>{
 const s=await fixture(t,null);
 t.mock.timers.enable({apis:['setTimeout']});
 const route=await s.bind();
 assert.equal(s.calls.length,1);
 t.mock.timers.tick(10000);
 route.request();
 t.mock.timers.tick(15000);
 assert.deepEqual(s.errors,['unavailable']);
 route.request();
 await s.calls[1].ok(fix);
 assert.equal(s.changes.filter(x=>x.live).length,0);
 await s.calls[2].ok(fix);
 assert.equal(s.changes.at(-1).live,true);
});
test('denied map entry falls back to an approximate Korean location',async t=>{
 const s=await fixture(t,'denied');
 s.setApprox({success:true,country_code:'KR',latitude:36.35,longitude:127.43});
 const {leave}=await s.bind();
 await flush();await flush();
 assert.deepEqual(s.changes.at(-1),{lat:36.35,lon:127.43,live:false,approx:true});
 assert.equal(s.fetched.length,1);
 assert.match(s.fetched[0],/^https:\/\/ipwho\.is\//);
 leave();
});
test('non-Korean IP data is ignored as a location fallback',async t=>{
 const other=await fixture(t,'denied');
 other.setApprox({success:true,country_code:'US',latitude:45.8,longitude:-119.7});
 const second=await other.bind();
 await flush();await flush();
 assert.equal(other.changes.length,0);
 assert.equal(other.fetched.length,1);
 second.leave();
});
test('a dismissed first-visit prompt uses the fallback and does not ask again on return',async t=>{
 const s=await fixture(t,'prompt');
 s.setApprox({success:true,country_code:'KR',latitude:36.35,longitude:127.43});
 const {leave}=await s.bind();
 assert.equal(s.calls.length,1);
 s.calls[0].fail({code:1});
 await flush();await flush();
 assert.deepEqual(s.changes.at(-1),{lat:36.35,lon:127.43,live:false,approx:true});
 const before=s.calls.length;
 s.document.hidden=true;s.document.dispatchEvent(new Event('visibilitychange'));
 s.document.hidden=false;s.document.dispatchEvent(new Event('visibilitychange'));
 await flush();await flush();
 assert.equal(s.calls.length,before);
 leave();
});

test('GPS switch reflects the location actually used, not just the permission preference',async t=>{
 const s=await fixture(t,'granted');
 const {JSDOM}=await import('jsdom');
 const dom=new JSDOM('<input type="checkbox" id="gps">',{url:'https://star.test/',pretendToBeVisual:true});
 const w=dom.window,input=w.document.getElementById('gps');
 globalThis.window=w;globalThis.document=w.document;
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{value:w.localStorage,configurable:true});
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;w.close();});
 const {bindLocationSwitch}=await import('../star/location-access.js?switch='+ ++n);
 const route=new w.AbortController();
 bindLocationSwitch({signal:route.signal,input,change:p=>s.changes.push(p)});
 await flush();
 assert.equal(input.checked,false);assert.equal(s.calls.length,1);
 await s.calls[0].ok(fix);
 assert.equal(input.checked,true);assert.equal(s.changes.at(-1).live,true);
 s.set('denied');assert.equal(input.checked,false);assert.equal(s.changes.at(-1).live,false);
 s.set('granted');await s.calls.at(-1).ok(fix);
 assert.equal(input.checked,true);
 input.click();assert.equal(input.checked,false);assert.equal(s.changes.at(-1).live,false);
 route.abort();
});
