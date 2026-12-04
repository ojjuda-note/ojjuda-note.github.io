'use strict';
// UTC model and real-module DOM regressions. All transport and device APIs are mocked.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'../..');
const source=fs.readFileSync(path.join(root,'features/doori/occasions.js'),'utf8');
const calendar=JSON.parse(fs.readFileSync(path.join(root,'shared/app-icons/calendar.json'),'utf8'));
const model=vm.createContext({Date});vm.runInContext(source,model);
const plain=value=>JSON.parse(JSON.stringify(value));
const addDays=(date,count)=>model.dooriOccasionDate(model.dooriOccasionDay(date)+count);
const generate=options=>plain(model.dooriOccasions(options));

test('50 days then each 100 days use D+1 and stay identical across DST/timezones',()=>{
  const original=process.env.TZ;
  const expected=[['우리 50일','2026-02-19'],['우리 100일','2026-04-10'],['우리 200일','2026-07-19'],['우리 300일','2026-10-27'],['우리 400일','2027-02-04'],['우리 500일','2027-05-15']];
  try {
    for(const zone of ['UTC','Asia/Seoul','America/New_York','Pacific/Auckland']) {
      process.env.TZ=zone;
      const occasions=generate({start:'2026-01-01',from:'2026-01-01',to:'2027-05-15'});
      assert.deepEqual(occasions.filter(event=>event.occasionKind==='milestone').map(event=>[event.title,event.date]),expected,zone);
      assert(occasions.some(event=>event.title==='우리 1주년'&&event.date==='2027-01-01'));
      assert(!occasions.some(event=>/우리 (150|250|350)일/.test(event.title)));
    }
  } finally {if(original===undefined)delete process.env.TZ;else process.env.TZ=original;}
  assert.equal(generate({start:'2026-03-08',from:'2026-04-26',to:'2026-04-26'}).find(event=>event.occasionKind==='milestone').title,'우리 50일');
});

test('annual anniversaries use February 28 only in non-leap years',()=>{
  const dates=generate({start:'2024-02-29',from:'2024-01-01',to:'2028-12-31'}).filter(event=>event.occasionKind==='anniversary');
  assert.deepEqual(dates.map(event=>[event.title,event.date]),[
    ['우리 1주년','2025-02-28'],['우리 2주년','2026-02-28'],['우리 3주년','2027-02-28'],['우리 4주년','2028-02-29']
  ]);
  assert.deepEqual(plain(model.dooriOccasionMonth(2024,1)),{from:'2024-02-01',to:'2024-02-29'});
  assert.deepEqual(plain(model.dooriOccasionMonth(2026,1)),{from:'2026-02-01',to:'2026-02-28'});
  assert.equal(model.dooriOccasionMonth(2026,12),null);
});

test('strict civil dates reject rollovers and absent starts retain only common occasions',()=>{
  for(const start of [null,undefined,'','2026-02-30','2026-2-01','2026-01-01T00:00:00Z','2026-13-01']) {
    const events=generate({start,from:'2026-01-01',to:'2026-12-31'});
    assert.equal(events.length,7);
    assert(events.every(event=>event.occasionKind==='annual'));
  }
  assert.deepEqual(generate({start:'2026-01-01',from:'2026-02-30',to:'2026-12-31'}),[]);
  assert.deepEqual(generate({start:'2026-01-01',from:'2026-12-31',to:'2026-01-01'}),[]);
});

test('signed-in starts come only from the selected account and room saved settings',()=>{
  const context={user:{id:'one'},pair:{id:'A'},profile:{start:'2000-01-01'},snapshot:{user:{id:'one'},pair:{id:'A'},pair_id:'A',records:[]}};
  assert.equal(model.dooriOccasionSavedStart(context),null,'the new-room profile default is not a saved start');
  context.snapshot.records=[{kind:'settings',data:{start:'2026-02-14'}}];
  assert.equal(model.dooriOccasionSavedStart(context),'2026-02-14');
  assert.equal(model.dooriOccasionSavedStart({...context,user:{id:'two'}}),null);
  assert.equal(model.dooriOccasionSavedStart({...context,pair:{id:'B'}}),null);
  assert.equal(model.dooriOccasionSavedStart({...context,snapshot:{...context.snapshot,pair_id:'B'}}),null);
  assert.equal(model.dooriOccasionSavedStart({...context,pair:null}),null);
  assert.equal(model.dooriOccasionSavedStart({profile:{start:'2024-02-29'}}),'2024-02-29','an explicit guest demo stays separate');
});

test('lunar holidays reuse verified eventDate, never icon windows or extrapolated years',()=>{
  const events=generate({from:'2026-01-01',to:'2036-12-31',datedEvents:calendar.datedEvents});
  const holidays=events.filter(event=>event.occasionKind==='holiday');
  assert.equal(holidays.length,20);
  assert(holidays.some(event=>event.title==='설날'&&event.date==='2026-02-17'));
  assert(holidays.some(event=>event.title==='추석'&&event.date==='2026-09-25'));
  assert(holidays.some(event=>event.title==='설날'&&event.date==='2027-02-07'));
  assert(!holidays.some(event=>event.date.startsWith('2036-')));
  for(const event of calendar.datedEvents)assert(holidays.some(holiday=>holiday.date===event.eventDate));
  const malformed=[calendar.datedEvents[0],calendar.datedEvents[0],{theme:'seollal',sourceId:'kasi-lunar',start:'2026-02-10',end:'2026-02-18'},{theme:'chuseok',eventDate:'2026-09-25',sourceId:'unknown'}];
  assert.equal(generate({from:'2026-01-01',to:'2026-12-31',datedEvents:malformed}).filter(event=>event.occasionKind==='holiday').length,1);
});

test('calendar merge preserves authored data, gives it same-day priority and avoids exact duplicates',()=>{
  const written=Object.freeze([
    Object.freeze({id:'custom',title:'내 약속',date:'2026-02-14',time:'23:00',category:'약속'}),
    Object.freeze({id:'same',title:'발렌타인데이',date:'2026-02-14',category:'기념일'})
  ]);
  const automatic=generate({start:'2025-02-14',from:'2026-02-01',to:'2026-02-28'});
  const merged=plain(model.dooriMergeOccasions(written,automatic));
  const sameDay=merged.filter(event=>event.date==='2026-02-14');
  assert.deepEqual(sameDay.slice(0,2).map(event=>event.id).sort(),['custom','same']);
  assert.equal(sameDay.filter(event=>event.title==='발렌타인데이').length,1);
  assert(sameDay.some(event=>event.title==='우리 1주년'));
  assert(automatic.every(event=>event.automatic && event.readOnly && event.remind==='off'));
  assert.equal(written.length,2);assert.equal(written[0].time,'23:00');
});

// Reuse the full real-source harness without running its launcher suite a second time.
// That harness deliberately keeps this marker for isolated feature and preview fixtures.
const harnessFile=path.join(__dirname,'first-space-inline.cjs');
const harnessSource=fs.readFileSync(harnessFile,'utf8');
const marker=harnessSource.indexOf('\nconst cases = [];');assert(marker>0);
const moduleBox={exports:{}};
vm.runInNewContext(harnessSource.slice(0,marker)+'\nmodule.exports={harness,room,user,partner,flush};',{
  require:createRequire(harnessFile),module:moduleBox,__dirname,process,console,structuredClone,TextEncoder,AbortSignal,URL,setImmediate
},{filename:harnessFile});
const base=moduleBox.exports;
const secondRoom={id:'10000000-0000-4000-8000-000000000002',partner:{id:'00000000-0000-4000-8000-000000000003',name:'두번째상대QA'},relation:'친구'};
const settings=start=>start?[{kind:'settings',id:'settings',rev:1,data:{start,motto:''}}]:[];
const eventRecord=(data,id='written-event')=>({kind:'events',id,rev:1,data});
async function fixture(options={}) {
  const h=await base.harness({spaces:[base.room,secondRoom],allowPublicCatalogs:true});
  const originalFetch=h.w.fetch,records=new Map();
  let release;const gate=options.deferHoliday?new Promise(resolve=>{release=resolve;}):null;
  h.w.fetch=async(url,init={})=>{
    const parsed=new URL(url,h.w.location.href);
    if(parsed.pathname==='/shared/app-icons/calendar.json') {
      h.requests.push({pathname:parsed.pathname,init});
      assert.equal(parsed.search,'');assert.equal(init.credentials,'omit');assert.equal(init.referrerPolicy,'no-referrer');
      assert.equal(init.headers?.Authorization,undefined);
      if(gate)await gate;
      if(options.offline)throw Error('offline fixture');
      return {ok:true,status:200,json:async()=>structuredClone(calendar)};
    }
    const response=await originalFetch(url,init);
    if(parsed.pathname.endsWith('/doori_spaces')) {
      const snapshot=await response.json();
      if(snapshot.pair && records.has(snapshot.pair.id))snapshot.records=structuredClone(records.get(snapshot.pair.id));
      return {...response,json:async()=>snapshot};
    }
    return response;
  };
  h.today=h.run('today');
  h.publicRequests=()=>h.requests.filter(request=>request.pathname==='/shared/app-icons/calendar.json');
  h.records=(id,data)=>records.set(id,structuredClone(data));
  h.select=async id=>{await h.run('dooriOpenSpace('+JSON.stringify(id)+')');await base.flush();};
  h.releaseHoliday=async()=>{release?.();await base.flush();await base.flush();};
  h.stored=()=>{
    const snapshot=h.persistent();delete snapshot.current;return plain(snapshot);
  };
  return h;
}

test('public holidays do not load on guest or signed-in launcher; blank saved settings do not borrow a sample start',async()=>{
  const h=await fixture();
  try {
    assert.equal(h.publicRequests().length,0);
    h.run('dooriUpcomingOccasions([])');assert.equal(h.publicRequests().length,0);
    await h.signed();assert.equal(h.publicRequests().length,0);
    h.records(base.room.id,[]);await h.select(base.room.id);
    h.run("state.profile.start='2000-01-01';render()");
    const events=plain(h.run('upcoming()'));
    assert.equal(events.length,3);assert(events.every(event=>['annual','holiday'].includes(event.occasionKind)));
    assert.equal(h.$('#page .doori-room-bottom'),null);
    assert.equal(h.$('#page').querySelectorAll('.doori-next-event.is-automatic').length,3);
    h.run("render();setPage('calendar');render();setPage('home')");await base.flush();
    assert.equal(h.publicRequests().length,1);assert.deepEqual(plain(h.run('state.events')),[]);h.assertNoErrors();
  } finally {h.close();}
});

test('home, header and calendar show read-only occasions without state, storage, notification or record writes',async()=>{
  const h=await fixture();
  try {
    h.records(base.room.id,settings(addDays(h.today,-99)));await h.signed();await h.select(base.room.id);
    const baseline=h.stored(),devices=h.deviceCalls.length;
    assert.equal(h.$('.doori-next-event strong').textContent, String(Number(h.today.slice(8))));
    assert.equal(h.$('.doori-event-copy strong').textContent,'우리 100일');
    h.$('#right').click();
    assert.equal(h.run('current'),'calendar');assert(h.$('#sheet').hidden);
    assert.equal(h.$('#dooriCalendarScope').value,'upcoming');
    const rows=h.$('#dooriCalendarList').querySelectorAll('.doori-auto-event');assert.equal(rows.length,3);
    assert.equal(h.$('#dooriCalendarList [data-action="editEvent"],#dooriCalendarList [data-action="delEvent"],#dooriCalendarList [data-action="completeEvent"],#dooriCalendarList [data-action="calendarExport"]'),null);
    const date=rows[0].dataset.id;rows[0].click();await base.flush();
    assert.equal(h.run('current'),'calendar');assert.equal(h.run('selected'),date);assert.equal(h.$('#dooriCalendarScope').value,'day');
    assert.equal(h.$('.calendar [aria-pressed="true"]').dataset.id,date);
    assert(h.$('#page .doori-auto-event'));assert.deepEqual(h.stored(),baseline);
    assert.equal(h.deviceCalls.length,devices);
    assert(!h.requests.some(request=>['save','delete','heart','send','notify'].includes(request.action)));
    assert.equal(h.run('upcomingByDate().length'),0,'the existing authored-event alert source excludes automatic occasions');h.assertNoErrors();
  } finally {h.close();}
});

test('authored upcoming and annual repeats keep priority while the calendar also shows occasions',async()=>{
  const h=await fixture();
  try {
    const oldYear=String(Number(h.today.slice(0,4))-2),oldDate=oldYear+h.today.slice(4);
    h.records(base.room.id,[...settings(addDays(h.today,-99)),eventRecord({title:'직접 만든 약속',date:oldDate,time:'23:00',category:'약속',repeat:true,done:false,remind:'off'})]);
    await h.signed();await h.select(base.room.id);
    const authored=plain(h.run('upcoming()'));assert.equal(authored.length,1);assert.equal(authored[0].title,'직접 만든 약속');assert.equal(authored[0].date,h.today);
    assert.equal(h.$('#page').querySelectorAll('.doori-next-event').length,1);assert.equal(h.$('.doori-next-event.is-automatic'),null);
    h.run("setPage('calendar');calendarScope='day';render()");await base.flush();
    const entries=[...h.$('#page').querySelectorAll('.entry .grow b')].map(element=>element.textContent);
    assert.equal(entries[0],'직접 만든 약속');assert(entries.includes('우리 100일'));
    const writtenBefore=h.run('JSON.stringify(state.events)');
    h.$('[data-action="viewEvent"]').click();assert(h.$('#sheetbody [data-action="editEvent"]'));assert(h.$('#sheetbody [data-action="calendarExport"]'));
    assert.equal(h.run('JSON.stringify(state.events)'),writtenBefore);h.assertNoErrors();
  } finally {h.close();}
});

test('authored previews open their exact date and room controls share one settings page', async()=>{
  const h=await fixture();
  try {
    const future=addDays(h.today,50);
    h.records(base.room.id,[...settings(h.today),eventRecord({title:'함께 걷기',date:future,category:'약속',done:false})]);
    await h.signed();await h.select(base.room.id);
    const baseline=h.stored();
    h.$('.doori-next-event').click();
    assert.equal(h.run('current'),'calendar');assert.equal(h.$('#dooriCalendarScope').value,'day');
    assert.equal(h.$('.calendar [aria-pressed="true"]').dataset.id,future);
    assert.match(h.$('#dooriCalendarList').textContent,/함께 걷기/);
    h.$('#nav [data-page="more"]').click();
    for(const action of ['profile','privateRelation','unpair'])assert.equal(h.w.document.querySelectorAll('#page [data-action="'+action+'"]').length,1);
    assert.equal(h.$('#page [data-action="manageSpace"],#page [data-action="datePlanner"],#page [data-action="cycleRecords"]'),null);
    assert(h.$('details.doori-space-danger [data-action="unpair"]'));
    h.$('#nav [data-page="home"]').click();h.$('[data-action="upcomingCalendar"]').click();
    assert(h.$('#sheet').hidden);assert.equal(h.$('#dooriCalendarScope').value,'upcoming');
    h.$('#dooriCalendarList [data-action="viewEvent"]').click();assert.match(h.$('#sheetbody').textContent,/함께 걷기/);
    assert.deepEqual(h.stored(),baseline);h.assertNoErrors();
  } finally {h.close();}
});

test('delayed public data recomputes the current room and cannot carry a prior account start',async()=>{
  const h=await fixture({deferHoliday:true});
  try {
    h.records(base.room.id,settings(addDays(h.today,-99)));h.records(secondRoom.id,settings(addDays(h.today,-199)));
    await h.signed();await h.select(base.room.id);assert.equal(h.$('.doori-event-copy strong').textContent,'우리 100일');
    await h.select(secondRoom.id);assert.equal(h.$('.doori-event-copy strong').textContent,'우리 200일');
    await h.releaseHoliday();assert.equal(h.$('.doori-event-copy strong').textContent,'우리 200일');assert.doesNotMatch(h.$('#page').textContent,/우리 100일/);
    assert.equal(h.publicRequests().length,1);
    h.run("remote.user={id:'another-account',name:'다른계정'};state.profile.start='2000-01-01'");
    assert.equal(h.run('dooriOccasionStart()'),null);
    assert(plain(h.run('upcoming()')).every(event=>['annual','holiday'].includes(event.occasionKind)));
    h.run('dooriClearDisplay()');assert.equal(h.$('.doori-next-event'),null);assert.equal(h.run('dooriUpcomingOccasions([]).length'),0);h.assertNoErrors();
  } finally {h.close();}
});

test('a public holiday response preserves a focused date and an open event form draft',async()=>{
  const h=await fixture({deferHoliday:true});
  try {
    h.records(base.room.id,[]);await h.signed();await h.select(base.room.id);
    h.run("setPage('calendar')");const day=h.$('.calendar [data-id="'+h.today+'"]');day.focus();
    await h.releaseHoliday();assert.equal(h.w.document.activeElement.dataset.id,h.today);
    h.assertNoErrors();
  } finally {h.close();}
  const draft=await fixture({deferHoliday:true});
  try {
    draft.records(base.room.id,[]);await draft.signed();await draft.select(base.room.id);draft.run("setPage('calendar');eventForm()");
    const input=draft.$('#sheetbody [name="title"]');input.value='작성 중인 약속';input.focus();
    await draft.releaseHoliday();assert.equal(draft.$('#sheetbody [name="title"]'),input);assert.equal(input.value,'작성 중인 약속');assert.equal(draft.w.document.activeElement,input);
    assert.equal(draft.run('state.events.length'),0);draft.assertNoErrors();
  } finally {draft.close();}
});

test('offline public calendar still shows fixed and relationship occasions without a retry loop',async()=>{
  const h=await fixture({offline:true});
  try {
    h.records(base.room.id,settings(addDays(h.today,-49)));await h.signed();await h.select(base.room.id);
    assert.equal(h.$('.doori-event-copy strong').textContent,'우리 50일');
    h.run("render();setPage('calendar');render();setPage('home')");await base.flush();
    assert.equal(h.publicRequests().length,1);assert.equal(h.run('state.events.length'),0);h.assertNoErrors();
  } finally {h.close();}
});
