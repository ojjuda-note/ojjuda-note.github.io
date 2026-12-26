const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const read=file=>require('node:fs').readFileSync(require('node:path').resolve(__dirname,'..',file),'utf8');
const today='2026-12-16';
test('independent web journal keeps the original settings, full editor and saved data',async t=>{
 const w=new JSDOM(read('lifetime-journal/index.html'),{url:'https://ojjuda.kr/lifetime-journal/',runScripts:'outside-only',pretendToBeVisual:true}).window;
 t.after(()=>w.close());
 const fixed=Date.parse(today+'T18:00:00+09:00');
 w.Date.now=()=>fixed;
 w.matchMedia=()=>({matches:true});w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
 for(const [id,url] of [['healthStyle','style.css'],['faceStyle','clock.css']]){
  const temp=w.document.createElement('style');temp.textContent=read('features/lifetime/health/'+url);w.document.head.append(temp);
  Object.defineProperty(w.document.getElementById(id),'sheet',{value:temp.sheet});
 }
 const raw=JSON.stringify({birth:'2004-03-15',birthTime:'08:45',referenceDay:today,fields:{basis:'women',region:'대전',sleepBand:'1'},play:['lateDate']});
 const key='life-clock-settings-v3';
 const journal='ojjuda:lifetime:health:v2:my';
 w.localStorage.setItem(key,raw);
 w.localStorage.setItem('other-app','keep');
 const code=['population','research','estimate','conditions','survival','clock-scenery','clock-display','clock'].map(f=>read('features/lifetime/'+f+'.js')).join('\n');
 w.eval(code);
 const before=w.document.getElementById('remaining').textContent;
 const old={};
 for(const k of ['window','document','localStorage','FormData','StorageEvent','setInterval']){
   old[k]=global[k];global[k]=k==='window'?w:k==='setInterval'?w.setInterval.bind(w):w[k];
 }
 t.after(()=>{Object.assign(global,old)});
 // Settle the shared dashboard's weather request before tearing down the journal DOM.
 const weather=[];
 t.mock.method(global,'fetch',async url=>{
  weather.push(new URL(url).origin);
  return {ok:false,status:503};
 });
 await import('../features/lifetime/health/web-journal.mjs');
 await new Promise(r=>setImmediate(r));
 const doc=w.document,root=doc.getElementById('originalClock').shadowRoot;
 const get=id=>root.getElementById(id);
 const click=v=>{const p=doc.querySelector('dialog#sheet[open]')||doc;const btn=p.querySelector('[data-do="'+v+'"]');assert(btn,v);btn.click()};
 assert.equal(doc.documentElement.dataset.lifetimeVersion,'2.0.0');
 assert.equal(w.localStorage.getItem(key),raw);
 assert.equal(get('remaining').textContent,before);assert.equal(get('birth-time').value,'08:45');
 assert.equal(get('remaining-label').textContent,'남은 시간');
 assert.equal(doc.querySelectorAll('#nav button').length,5);
 assert.equal(doc.querySelector('#nav [data-do="nav5"]'),null);
 assert(!doc.getElementById('app').textContent.includes('6,842'));
 const homeCard=doc.querySelector('#app .lifeCard');
 assert(homeCard,'today tab shows the lifetime clock card');
 assert.equal(homeCard.dataset.state,'ready');
 assert.deepEqual(weather,['https://api.open-meteo.com']);
 assert.match(homeCard.querySelector('[data-life="realPhase"]').textContent,/날씨 확인 불가/);
 assert.match(homeCard.querySelector('[data-life="realTime"]').textContent,/^(오전|오후) \d\d:\d\d:\d\d$/);
 assert.equal(homeCard.querySelector('[data-life="lifeSub"]').textContent.trim().split(/\s+/).at(-1),get('life-time').textContent);
 assert.match(homeCard.querySelector('[data-life="clock"]').textContent,/^\d\d:\d\d:\d\d$/);
 homeCard.click();
 assert.equal(doc.getElementById('originalClock').hidden,false);
 assert.equal(doc.getElementById('clockBar').hidden,false);
 doc.querySelector('#clockBar [data-do="nav0"]').click();
 assert.equal(doc.getElementById('originalClock').hidden,true);
 assert(doc.querySelector('#app .lifeCard'));
 for(let n=1;n<=4;n++){click('nav'+n);assert(doc.querySelector('#app').textContent.length>20)}
 click('nav2');assert(doc.querySelector('[data-do="log:bp"]'));assert(doc.querySelector('[data-do="report"]'));
 click('nav3');click('eventadd');assert(doc.querySelector('#sheet input[name=k][value=med]'));click('close');
 assert(get('input-pressure'));assert(get('exam-conditions'));
 click('nav0');get('open-conditions').click();assert.equal(get('input-region').value,'대전');get('cancel').click();
 click('settings');click('stepsSetup');click('logSteps');
 const f=doc.querySelector('form[data-form=entry]');assert(f);
 const number=f.querySelector('input[type=number]');number.value='4321';
 f.dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}));
 const data=JSON.parse(w.localStorage.getItem(journal));assert.equal(data.entries[0].v,4321);
 assert(!Object.hasOwn(data,'birth'));assert.equal(w.localStorage.getItem(key),raw);
 click('clock');click('unset');click('removeBirth');
 assert.equal(w.localStorage.getItem(key),null);
 assert.equal(get('remaining').textContent,'—');
 assert.equal(JSON.parse(w.localStorage.getItem(journal)).entries[0].v,4321);
 assert.equal(w.localStorage.getItem('other-app'),'keep');
 get('birth').value='2004-03-15';get('birth-form').requestSubmit();
 assert.equal(get('life-time').textContent,'05:36:11');
 click('settings');click('wipe');click('wipeOK');
 assert.equal(w.localStorage.getItem(key),null);assert.equal(JSON.parse(w.localStorage.getItem(journal)).entries.length,0);
 assert.equal(w.localStorage.getItem('other-app'),'keep');
});
