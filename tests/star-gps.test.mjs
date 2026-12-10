import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const flush=()=>new Promise(setImmediate);
const fallback={lat:37.5665,lon:126.978,live:false};
const fix={coords:{latitude:35.11,longitude:129.05}};
let n=0;
async function fixture(t,initial='granted'){
 const window=new EventTarget(),document=Object.assign(new EventTarget(),{hidden:false});
 const cache=new Map([['sky-place',JSON.stringify({lat:39,lon:123,at:Date.now()})],['ojjuda:gps:v1:pajang:cell:test','other']]);
 const permission=Object.assign(new EventTarget(),{state:initial});
 const calls=[],changes=[],busy=[],errors=[];
 const navigator={geolocation:{getCurrentPosition(ok,fail,options){calls.push({ok,fail,options});}}};
 if(initial!==null)navigator.permissions={query:async()=>permission};
 for(const [key,value] of Object.entries({navigator,document,window,sessionStorage:{removeItem:key=>cache.delete(key)}})){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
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
 return {bind,window,document,permission,calls,cache,busy,changes,errors,
  set(state){permission.state=state;permission.dispatchEvent(new Event('change'));}};
}

test('live Star data is retired on revocation, and enabling again demands a new reading',async t=>{
 const s=await fixture(t);
 await s.bind();
 assert.equal(s.calls[0].options.maximumAge,0);
 await s.calls[0].ok(fix);
 assert.deepEqual(s.changes.at(-1),{live:true,lat:35.11,lon:129.05});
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
test('cached visits and incoming callbacks cannot override a denied permission',async t=>{
 const s=await fixture(t,'denied');
 const {request}=await s.bind({prompt:true});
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
test('manual-only browsers clear after denial and reject invalid or stale fixes',async t=>{
 const s=await fixture(t,null);
 const {request}=await s.bind();
 assert.equal(s.calls.length,0);
 request();await s.calls[0].ok(fix);assert.equal(s.changes.at(-1).live,true);
 request();s.calls[1].fail({code:1});assert.deepEqual(s.changes.at(-1),fallback);
 request();await s.calls[2].ok({coords:{latitude:99,longitude:95}});
 request();await s.calls[3].ok({...fix,timestamp:Date.now()-60000});
 assert.deepEqual(s.errors,['denied','unavailable','unavailable']);
 assert.equal(s.changes.length,2);
});
test('map and stories load the same version of the Star GPS module',()=>{
 const source=file=>readFileSync(new URL('../star/'+file,import.meta.url),'utf8');
 const version=source('index.html').match(/navigation\.js\?v=([\w-]+)/)[1];
 for(const [file,deps] of Object.entries({
  'stories.html':['navigation'],'navigation.js':['app','story-hub'],'story-hub.js':['gallery-page','stories-page'],
  'app.js':['photos','sky-location'],'gallery-page.js':['sky-location'],'stories-page.js':['sky-location','photos']
 })){
  for(const dep of deps)assert.ok(source(file).includes('./'+dep+'.js?v='+version),file+' -> '+dep);
 }
});
