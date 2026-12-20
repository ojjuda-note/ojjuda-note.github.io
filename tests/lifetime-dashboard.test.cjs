const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const read=file=>require('node:fs').readFileSync(require('node:path').resolve(__dirname,'..',file),'utf8');
const today='2026-12-16';
test('walking estimate filters single jolts, noise and sampling pauses',async()=>{
  const {strideDetector}=await import('../features/lifetime/health/steps.mjs');
  let s=strideDetector(),n=0;
  for(let ms=0;ms<=10180;ms+=20){
    const shake=ms===100 || (ms>=2000&&ms<10000&&ms%500===0);
    n+=s({x:0,y:0,z:9.8+(shake?2.3:0.15*Math.sin(ms))},ms);
  }
  assert.equal(n,16);assert.equal(s({x:0,y:0,z:13},20000),0);
});
test('upgrade preserves the original TWA settings and estimates without duplicating them',async t=>{
 const w=new JSDOM(read('lifetime/index.html'),{url:'https://ojjuda.kr/lifetime/',runScripts:'outside-only',pretendToBeVisual:true}).window;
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
 const journal='ojjuda:lifetime:fitness:v1:my';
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
 // Keep the dashboard's weather request inside the lifetime of this DOM.
 // An unavailable forecast must not interrupt migration or leak a real request.
 const weather=[];
 t.mock.method(global,'fetch',async url=>{
   weather.push(new URL(url).origin);
   return {ok:false,status:503};
 });
 await import('../features/lifetime/health/app.mjs');
 await new Promise(r=>setImmediate(r));
 const doc=w.document,root=doc.getElementById('originalClock').shadowRoot;
 assert.deepEqual(weather,['https://api.open-meteo.com']);
 assert.match(doc.querySelector('.lifeCard').textContent,/날씨 확인 불가/);
 const get=id=>root.getElementById(id);
 const click=v=>{const p=doc.querySelector('dialog#sheet[open]')||doc;const btn=p.querySelector('[data-do="'+v+'"]');assert(btn,v);btn.click()};
 assert.equal(doc.documentElement.dataset.lifetimeVersion,'2.0.0');
 assert.equal(w.localStorage.getItem(key),raw);
 assert.equal(get('remaining').textContent,before);assert.equal(get('birth-time').value,'08:45');
 assert.equal(get('remaining-label').textContent,'남은 시간');
 for(const field of ['exam-conditions','input-pressure','input-glucose','input-history','input-newdiabetes','input-kidney','input-liver'])assert.equal(get(field),null,field);
 assert.equal(doc.querySelectorAll('#nav button').length,5);
 assert.equal(doc.querySelector('#nav [data-do="nav5"]'),null);
 assert(!doc.getElementById('app').textContent.includes('6,842'));
 const homeCard=doc.querySelector('#app .lifeCard');
 assert(homeCard,'today tab shows the lifetime clock card');
 assert.equal(homeCard.dataset.state,'ready');
 assert.equal(homeCard.querySelector('[data-life="lifeSub"]').textContent.trim().split(/\s+/).at(-1),get('life-time').textContent);
 assert.match(homeCard.querySelector('[data-life="clock"]').textContent,/^\d\d:\d\d:\d\d$/);
 homeCard.click();
 assert.equal(doc.getElementById('originalClock').hidden,false);
 assert.equal(doc.getElementById('clockBar').hidden,false);
 assert(doc.querySelector('#app').textContent.includes('계산 방법'));
 doc.querySelector('#clockBar [data-do="nav0"]').click();
 assert.equal(doc.getElementById('originalClock').hidden,true);
 assert.equal(doc.getElementById('clockBar').hidden,true);
 assert(doc.querySelector('#app .lifeCard'));
 for(let n=1;n<=4;n++){click('nav'+n);assert(doc.querySelector('#app').textContent.length>20)}
 click('nav2');
 assert.equal(doc.querySelector('[data-do="log:bp"]'),null);
 assert.equal(doc.querySelector('[data-do="report"]'),null);
 assert(doc.querySelector('[data-do="log:cycle"]'));assert(doc.querySelector('[data-do="log:meal"]'));
 click('nav3');click('eventadd');
 assert.deepEqual([...doc.querySelectorAll('#sheet input[name=k]')].map(n=>n.value),['walk','sleep','task']);
 assert.equal(doc.querySelector('#sheet #stock'),null);
 click('close');
 click('nav0');get('open-conditions').click();assert.equal(get('input-region').value,'대전');get('cancel').click();
 click('settings');click('stepsSetup');click('logSteps');
 const f=doc.querySelector('form[data-form=entry]');assert(f);
 const number=f.querySelector('input[type=number]');number.value='4321';
 f.dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}));
 const data=JSON.parse(w.localStorage.getItem(journal));assert.equal(data.entries[0].v,4321);
 assert(!Object.hasOwn(data,'birth'));assert.equal(w.localStorage.getItem(key),raw);
 click('clock');click('unset');click('removeBirth');
 assert.equal(w.localStorage.getItem(key),raw);assert.equal(w.localStorage.getItem('life-clock-activity-v1'),'null');
 assert.equal(get('remaining').textContent,'—');
 assert.equal(JSON.parse(w.localStorage.getItem(journal)).entries[0].v,4321);
 assert.equal(w.localStorage.getItem('other-app'),'keep');
 get('birth').value='2004-03-15';get('birth-form').requestSubmit();
 assert.equal(get('life-time').textContent,'05:36:11');
 click('settings');click('wipe');click('wipeOK');
 assert.equal(w.localStorage.getItem(key),raw);assert.equal(w.localStorage.getItem('life-clock-activity-v1'),'null');assert.equal(JSON.parse(w.localStorage.getItem(journal)).entries.length,0);
 assert.equal(w.localStorage.getItem('other-app'),'keep');
});

test('birth form gives accessible date, time and result examples without requiring a time',t=>{
 const w=new JSDOM(read('lifetime/index.html'),{url:'https://ojjuda.kr/lifetime/'}).window;
 t.after(()=>w.close());
 const d=w.document,form=d.getElementById('birth-form');
 const birth=form.querySelector('#birth'),time=form.querySelector('#birth-time'),submit=form.querySelector('button[type="submit"]');
 assert.equal(birth.required,true);assert.equal(time.required,false);
 for(const [input,id,expected] of [[birth,'birth-date-note',/2004년 3월 15일/],[time,'birth-time-note',/오전 8시 30분.*00:00/],[submit,'birth-submit-note',/내 생의 24시간.*반영/]]){
  assert.equal(input.getAttribute('aria-describedby'),id);
  assert.match(form.querySelector('#'+id).textContent,expected);
 }
 assert.equal(d.getElementById('life-label').textContent,'내 생의 24시간');
});
