'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const {registrationTimes,selectRecent,kstDay}=require('../features/doori/recent.js');

const now=Date.parse('2026-12-15T15:00:00Z'); // midnight, Seoul
const day=86400000;
const ledger=(entries)=>'/* registrations */'+JSON.stringify(entries)+'/* registrations */';
const rows=(...ids)=>ids.map(sourceId=>({p:{sourceId,name:'장소 '+sourceId}}));

test('first registration controls the KST day, including duplicates and midnight',()=>{
  const source=ledger({[now/1000]:['new','old'],[now/1000-1]:['old'],bad:['invalid']});
  const times=registrationTimes(source);
  assert.equal(times.size,2);
  assert.equal(kstDay(times.get('new')),kstDay(now));
  assert.equal(kstDay(times.get('old')),kstDay(now)-1);
  assert.throws(()=>registrationTimes('console.log("never evaluated")'));
});

test('keep the filtered list intact and deduplicate drive stops, stale and future entries',()=>{
  const times=new Map([['drive',now],['near',now],['far',now],['week',now-6*day],
    ['stale',now-7*day],['future',now+1],['elsewhere',now]]);
  const data=rows('far','near','week','stale','future','unknown','a','b');
  data[0].km=8;data[1].km=.8;
  data[6].p.driveId=data[7].p.driveId='drive';
  const result=selectRecent(data,times,now,p=>{if(p.driveId)p.drivePhotos=[{}];});
  assert.deepEqual(result.map(x=>x.p.sourceId),['near','far','a','week']);
  assert.equal(data[0].p.sourceId,'far');
  assert.equal(result[2].photo,undefined,'an unrelated waypoint cannot be the cover');
  data[7].p.photos=[{title:'Stop b'}];
  assert.equal(selectRecent(data,times,now,()=>{})[2].photo.title,'Stop b');
});

function browser(t,fetch,reduced=true){
  const w=new JSDOM('<section id="outing-recent" hidden></section>',{
    url:'https://ojjuda.kr/doori/',runScripts:'outside-only',pretendToBeVisual:true
  }).window;
  t.after(()=>w.close());
  w.Date.now=()=>now;
  w.fetch=fetch;
  w.matchMedia=()=>({matches:reduced});
  w.OutingDiscovery={label:{food:'맛집',event:'축제',date:'데이트'}};
  w.eval(readFileSync(require.resolve('../features/doori/recent.js'),'utf8'));
  return w;
}
const reply=()=>({ok:true,text:async()=>ledger({[now/1000]:['a','b'],[now/1000-1]:['c','d']})});
const makeRows=()=>({kind:'food',rows:rows('a','b','c','d'),attach(){},reload(){}});

test('three cards advance one at a time, only today gets a label, reduced motion stays manual',async t=>{
  let calls=0,selected;
  const w=browser(t,async(url,opt)=>{
    assert.equal(opt.credentials,'omit');calls++;return reply();
  });
  const {document:d,OjjudaRecentOutings:rail}=w;
  const args={...makeRows(),show:p=>{selected=p.sourceId;}};
  await rail.update(args);
  const names=()=>Array.from(d.querySelectorAll('.recent-place strong'),n=>n.textContent);
  assert.deepEqual(names(),['장소 a','장소 b','장소 c']);
  assert.equal(d.querySelectorAll('.recent-bar h2.recent-stamp.today').length,1);
  assert.equal(d.querySelector('.recent-place .recent-stamp'),null);
  assert.equal(d.querySelector('.recent-bar h2').textContent,'TODAY UPDATE');
  assert.match(d.querySelector('.recent-place').getAttribute('aria-label'),/^오늘 등록 /);
  assert.equal(d.querySelector('.recent-place:last-child').textContent,'장소 c');
  assert.equal(d.querySelector('.recent-place:last-child').getAttribute('aria-label'),'장소 c 상세 보기');
  assert.ok(d.querySelector('.recent-auto').hidden);
  d.querySelector('[aria-label="다음 장소"]').click();
  assert.deepEqual(names(),['장소 b','장소 c','장소 d']);
  assert.equal(d.querySelector('.recent-bar .today').textContent,'TODAY UPDATE');
  assert.equal(d.querySelector('.recent-track .today'),null);
  d.querySelector('.recent-place').click();
  assert.equal(selected,'b');
  d.querySelector('[aria-label="이전 장소"]').click();
  assert.deepEqual(names(),['장소 a','장소 b','장소 c']);
  await rail.update({...args,rows:rows('c')});
  assert.equal(d.querySelector('.recent-stamp'),null);
  assert.equal(d.querySelector('h2').textContent,'최근 등록');
  assert.equal(d.querySelector('.recent-step'),null);
  assert.equal(calls,1);
  await rail.update({...args,rows:[]});
  assert.ok(d.querySelector('section').hidden);
});

test('late results never replace the active category and network issues are retryable',async t=>{
  let resolve,tries=0;
  const w=browser(t,async url=>{
    if(url.includes('restaurants'))return new Promise(done=>{resolve=done;});
    if(++tries===1)throw Error('offline');
    return reply();
  });
  const rail=w.OjjudaRecentOutings;
  const slow=rail.update(makeRows()),args={...makeRows(),kind:'event'};
  await rail.update(args);
  assert.ok(w.document.querySelector('section').hidden);
  await rail.update(args);
  resolve(reply());await slow;
  assert.equal(w.document.querySelector('h2').textContent,'TODAY UPDATE');
  assert.equal(tries,2);
});

test('autoplay advances one card after four seconds, pauses for dialogs, and can be stopped',async t=>{
  const w=browser(t,async()=>reply(),false);
  const scheduled=new Map();
  w.setTimeout=(fn,ms)=>{scheduled.set(ms,fn);return ms;};
  w.clearTimeout=id=>scheduled.delete(id);
  await w.OjjudaRecentOutings.update(makeRows());
  const first=()=>w.document.querySelector('.recent-copy strong').textContent;
  assert.equal(first(),'장소 a');
  scheduled.get(4000)();
  assert.equal(first(),'장소 b');
  w.document.querySelector('.recent-auto').click();
  assert.equal(scheduled.has(4000),false);
  w.document.querySelector('.recent-auto').click();
  const dialog=w.document.createElement('dialog');
  dialog.open=true;w.document.body.append(dialog);
  scheduled.get(4000)();
  assert.equal(first(),'장소 b');
  dialog.open=false;dialog.dispatchEvent(new w.Event('close'));
  scheduled.get(4000)();
  assert.equal(first(),'장소 c');
});

test('the midnight refresh removes yesterday’s badge without removing a recent place',async t=>{
  const w=browser(t,async()=>reply());
  const scheduled=new Map();
  w.setTimeout=(fn,ms)=>{scheduled.set(ms,fn);return ms;};
  w.clearTimeout=id=>scheduled.delete(id);
  let next;
  const args={...makeRows(),reload(){next=w.OjjudaRecentOutings.update(args);}};
  await w.OjjudaRecentOutings.update(args);
  assert.equal(w.document.querySelectorAll('.recent-bar .today').length,1);
  w.Date.now=()=>now+day;
  scheduled.get(day+100)();
  await next;
  assert.equal(w.document.querySelectorAll('.recent-place').length,3);
  assert.equal(w.document.querySelectorAll('.recent-stamp').length,0);
});

test('all interleaves categories, keeps identical IDs separate and opens the matching detail',async t=>{
  const calls=[];
  const w=browser(t,async url=>{
    calls.push(url);
    const dayOffset=url.includes('date-guide')?1:0;
    return {ok:true,text:async()=>ledger({[now/1000-dayOffset]:['shared','extra']})};
  });
  const d=w.document,rail=w.OjjudaRecentOutings;
  const list=['food','food','event','date'].map((kind,i)=>({kind,p:{name:'항목'+i,sourceId:i===1?'extra':'shared'}}));
  let picked;
  const args={...makeRows(),kind:'all',rows:list,show:(p,kind)=>picked=[p.name,kind]};
  await rail.update(args);
  const cards=()=>Array.from(d.querySelectorAll('.recent-place'),el=>el.dataset.kind);
  assert.deepEqual(cards(),['food','event','date']);
  assert.equal(d.querySelectorAll('.recent-bar .today').length,1);
  assert.equal(d.querySelector('.recent-place:last-child small').textContent,'데이트');
  d.querySelector('.recent-place:last-child').click();
  assert.deepEqual(picked,['항목3','date']);
  d.querySelector('[aria-label="다음 장소"]').click();
  assert.deepEqual(cards(),['event','date','food']);
  await rail.update({...args,kind:'food',rows:list.slice(0,2)});
  await rail.update(args);
  assert.equal(calls.length,3);
  assert.deepEqual(cards(),['food','event','date']);
});

test('all fills gaps after a failed ledger and never fetches a filtered-out category',async t=>{
  let calls=0;
  const w=browser(t,async url=>{
    calls++;
    if(url.includes('festival'))throw Error('offline');
    return reply();
  });
  const list=rows('a','b','c','d').map((item,i)=>({...item,kind:i?'food':'event'}));
  await w.OjjudaRecentOutings.update({...makeRows(),rows:list,kind:'all'});
  assert.equal(calls,2);
  assert.equal(w.document.querySelectorAll('.recent-place').length,3);
  assert.equal(w.document.querySelector('.recent-place strong').textContent,'장소 b');
});
