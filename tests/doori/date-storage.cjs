'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname, '../../features/doori/date-storage.js'), 'utf8');
const cases = [];
function test(name, run) { cases.push({name, run}); }
const plain = value => JSON.parse(JSON.stringify(value));
function example() {
  return {id:'random-course-a', title:'서울에서 보내는 하루', days:[{date:'2026-12-05', stops:[
    {id:'random-stop-a', name:'맛있는 식당', kind:'restaurant', slot:'lunch', time:'12:00', lat:null, lng:null, address:'서울 중구 한길 12', sourceUrl:'https://example.com/food'},
    {id:'festival-1', name:'겨울 축제', kind:'festival', slot:'afternoon', time:'14:00', lat:37.57, lng:126.98, address:'서울 광장', sourceUrl:'https://example.com/festival'}
  ]}]};
}
function harness(options = {}) {
  let context = {generation:1, userId:null, pairId:null, instance:null};
  const environment = {
    TextEncoder, URL, Date, console, window:{},
    state:{events:[]}, remote:{user:null, pair:null, busy:false}, recordWritePending:false,
    localStorage:{setItem(){throw Error('The adapter must not create a separate local store.');}},
    dooriRecordContext:() => ({...context}),
    dooriRecordContextCurrent:value => !!value && Object.keys(context).every(key => value[key] === context[key]),
    save:async value => { calls.push(value); return true; }
  };
  const calls = [];
  if (options.member) {
    context = {generation:1, userId:'member-a', pairId:'room-a', instance:'login-a'};
    environment.remote.user = {id:'member-a'};
    environment.remote.pair = {id:'room-a', archived_at:null};
  }
  vm.createContext(environment); vm.runInContext(source, environment, {filename:'date-storage.js'});
  return {environment, api:environment.window.dooriDateStorage, calls,
    change(values) { context = {...context, ...values}; },
    saving(implementation) { environment.save = async value => { calls.push(value); return implementation(value); }; }
  };
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}

test('event records match the existing server allowlist, keep unknown coordinates usable, and fit field limits', () => {
  const h = harness(), course = example();
  Object.assign(course.days[0].stops[0], {name:'한😀글'.repeat(120), address:'주소 '.repeat(200), time:'9:05', extra:'never persisted'});
  const events = plain(h.api.courseEvents(course));
  const allowed = ['id','title','date','time','category','place','memo','repeat','remind','done'].sort();
  for (const event of events) {
    assert.deepEqual(Object.keys(event).sort(), allowed);
    assert.ok(event.title.length <= 80 && event.place.length <= 100 && event.memo.length <= 500);
    assert.ok(!/[\uD800-\uDBFF]$/.test(event.title));
    assert.equal(event.category, '계획'); assert.equal(event.repeat, false); assert.equal(event.done, false);
    assert.match(event.id, /^[a-zA-Z0-9_-]{1,80}$/);
    assert.match(event.memo, /^오쭈다 같이 코스: [a-f0-9]{16}\n/);
  }
  assert.equal(events[0].time, '09:05');
  assert.ok(!('lat' in events[0]) && !('lng' in events[0]));
});

test('identical plans retain IDs despite random course and stop IDs, options, and a different display title', () => {
  const h = harness(), first = example(), second = example();
  second.id = 'other-seed'; second.title = '다른 제목'; second.options = {seed:Math.random()};
  second.days[0].stops.forEach((stop, index) => stop.id = 'random-' + index);
  assert.deepEqual(plain(h.api.courseEvents(first)).map(event => event.id), plain(h.api.courseEvents(second)).map(event => event.id));
  second.days[0].stops[0].time = '13:00';
  assert.notEqual(h.api.courseEvents(first)[0].id, h.api.courseEvents(second)[0].id);
});

test('invalid civil dates, missing names and invalid clock times fail before any state mutation', async () => {
  for (const alter of [course => course.days[0].date = '2026-02-29', course => course.days[0].date = '2026-13-01',
    course => course.days[0].stops[0].name = '', course => course.days[0].stops[0].time = '24:00']) {
    const h = harness(), course = example(); alter(course);
    const result = await h.api.saveCourse(course, h.api.captureContext());
    assert.equal(result.ok, false); assert.equal(h.calls.length, 0); assert.equal(h.environment.state.events.length, 0);
  }
});

test('guest saving uses the existing save adapter and repeated saving preserves edited records without duplication', async () => {
  const h = harness(), course = example(), context = h.api.captureContext();
  assert.equal(h.api.isCurrent(context), true);
  const saved = await h.api.saveCourse(course, context);
  assert.equal(saved.ok, true); assert.equal(saved.count, 2); assert.equal(h.calls.length, 1);
  h.environment.state.events[0].title = '내가 바꾼 식사 일정';
  course.id = 'new-random-seed';
  const repeated = await h.api.saveCourse(course, context);
  assert.equal(repeated.ok, true); assert.equal(repeated.count, 0);
  assert.equal(h.calls.length, 1); assert.equal(h.environment.state.events.length, 2);
  assert.equal(repeated.events[0].title, '내가 바꾼 식사 일정');
});

test('a prior event with the same course marker and slot is reused even when its ID differs', async () => {
  const h = harness(), course = example();
  h.environment.state.events = plain(h.api.courseEvents(course)).map((event, index) => ({...event, id:'existing-' + index, memo:event.memo.replace('오쭈다 같이 코스:', '둘이 코스:')}));
  const result = await h.api.saveCourse(course, h.api.captureContext());
  assert.equal(result.ok, true); assert.equal(result.count, 0); assert.equal(h.calls.length, 0);
  assert.equal(result.events[0].id, 'existing-0');
});

test('old contexts, including A to B to A selections, cannot write into a current room', async () => {
  const h = harness({member:true}), context = h.api.captureContext(), original = h.environment.state;
  h.change({generation:3});
  assert.equal(h.api.isCurrent(context), false);
  const result = await h.api.saveCourse(example(), context);
  assert.equal(result.ok, false); assert.equal(h.calls.length, 0);
  assert.equal(h.environment.state, original); assert.deepEqual(h.environment.state.events, []);
});

test('unselected signed-in accounts, archived rooms and busy saves are blocked before mutation', async () => {
  for (const setup of [h => h.environment.remote.pair = null,
    h => h.environment.remote.pair.archived_at = '2026-12-01T00:00:00Z',
    h => h.environment.remote.busy = true, h => h.environment.recordWritePending = true]) {
    const h = harness({member:true}); setup(h);
    const result = await h.api.saveCourse(example(), h.api.captureContext());
    assert.equal(result.ok, false); assert.ok(result.reason); assert.equal(h.calls.length, 0);
    assert.equal(h.environment.state.events.length, 0);
  }
});

test('a restoring login cannot leak a member plan into the guest notebook or an unmatched displayed room', async () => {
  const h = harness();
  h.change({userId:'restoring-member', instance:'restoring-login'});
  let result = await h.api.saveCourse(example(), h.api.captureContext());
  assert.equal(result.ok, false); assert.equal(h.calls.length, 0); assert.equal(h.environment.state.events.length, 0);
  h.environment.remote.user = {id:'restoring-member'}; h.environment.remote.pair = {id:'stale-room'};
  h.change({pairId:'selected-room'});
  result = await h.api.saveCourse(example(), h.api.captureContext());
  assert.equal(result.ok, false); assert.equal(h.calls.length, 0); assert.equal(h.environment.state.events.length, 0);
});

test('a late save completion never changes a newly selected room or exposes old event results', async () => {
  const h = harness({member:true}), waiting = deferred(); h.saving(() => waiting.promise);
  const pending = h.api.saveCourse(example(), h.api.captureContext());
  const other = {events:[{id:'other-room-event', title:'다른 공간'}]};
  h.change({generation:2, pairId:'room-b'}); h.environment.remote.pair = {id:'room-b'}; h.environment.state = other;
  waiting.resolve(false);
  const result = await pending;
  assert.equal(result.ok, false); assert.equal(result.events.length, 0);
  assert.equal(h.environment.state, other); assert.equal(other.events[0].id, 'other-room-event');
});

test('local failure removes only the adapter inserts and preserves an unrelated concurrent event', async () => {
  const h = harness(), waiting = deferred(), original = {id:'prior'};
  h.environment.state.events.push(original); h.saving(() => waiting.promise);
  const pending = h.api.saveCourse(example(), h.api.captureContext());
  const concurrent = {id:'unrelated'}; h.environment.state.events.push(concurrent);
  waiting.resolve(false); const result = await pending;
  assert.equal(result.ok, false); assert.deepEqual(plain(h.environment.state.events), [{id:'prior'}, {id:'unrelated'}]);
  assert.equal(h.environment.state.events[0], original); assert.equal(h.environment.state.events[1], concurrent);
});

test('remote failure keeps the authoritative replacement snapshot instead of restoring old arrays', async () => {
  const h = harness({member:true}), snapshot = {events:[{id:'server-current'}]};
  h.saving(() => { h.environment.state = snapshot; return false; });
  const result = await h.api.saveCourse(example(), h.api.captureContext());
  assert.equal(result.ok, false); assert.equal(h.environment.state, snapshot);
  assert.equal(snapshot.events.length, 1); assert.equal(snapshot.events[0].id, 'server-current');
});

test('parallel saves cannot double-submit, rejected saves roll back, and retry works', async () => {
  const h = harness(), waiting = deferred(); h.saving(() => waiting.promise);
  const first = h.api.saveCourse(example(), h.api.captureContext());
  const second = await h.api.saveCourse(example(), h.api.captureContext());
  assert.equal(second.ok, false); assert.equal(h.calls.length, 1);
  waiting.reject(Error('서버 연결 실패')); const failed = await first;
  assert.equal(failed.ok, false); assert.equal(failed.reason, '서버 연결 실패');
  assert.equal(h.environment.state.events.length, 0);
  h.saving(() => true);
  assert.equal((await h.api.saveCourse(example(), h.api.captureContext())).ok, true);
});

test('more than fifty new places are rejected without partial writes', async () => {
  const h = harness(), course = example();
  course.days[0].stops = Array.from({length:51}, (_, index) => ({...course.days[0].stops[0], name:'장소 ' + index, slot:String(index)}));
  const result = await h.api.saveCourse(course, h.api.captureContext());
  assert.equal(result.ok, false); assert.equal(h.calls.length, 0); assert.equal(h.environment.state.events.length, 0);
});

test('calendar export uses Seoul time, escapes text, folds UTF-8 at seventy-five octets, and prevents line injection', () => {
  const h = harness(), course = example();
  course.title = '우리, 둘; 여행\\기록\r\nBEGIN:VEVENT';
  course.days[0].stops[0].name = '한글😀'.repeat(30) + '\r\nEND:VEVENT';
  course.days[0].stops[0].address = '서울, 중구; 역\\앞\r\nATTENDEE:evil@example.com';
  course.days[0].stops[0].sourceUrl = 'javascript:alert(1)';
  course.days[0].stops[1].time = '';
  const ics = h.api.exportCalendar(course), physical = ics.split('\r\n');
  assert.equal(ics.replace(/\r\n/g, '').includes('\n'), false);
  assert.ok(ics.endsWith('\r\n'));
  physical.forEach(value => assert.ok(Buffer.byteLength(value, 'utf8') <= 75));
  const unfolded = ics.replace(/\r\n[ \t]/g, '');
  assert.match(unfolded, /DTSTART;TZID=Asia\/Seoul:20261205T120000\r\n/);
  assert.match(unfolded, /DTSTART;VALUE=DATE:20261205\r\nDTEND;VALUE=DATE:20261206/);
  assert.match(unfolded, /TZOFFSETTO:\+0900/);
  assert.match(unfolded, /서울\\, 중구\\; 역\\\\앞/);
  assert.ok(unfolded.includes('DESCRIPTION:오쭈다 같이 코스: ') && unfolded.includes('\\n코스:'));
  assert.equal((unfolded.match(/^BEGIN:VEVENT$/gm) || []).length, 2);
  assert.equal((unfolded.match(/^END:VEVENT$/gm) || []).length, 2);
  assert.equal(/^ATTENDEE:/m.test(unfolded), false); assert.equal(ics.includes('javascript:'), false);
  const ids = unfolded.match(/^UID:.*$/gm); course.id = 'changed-random-id';
  assert.deepEqual(h.api.exportCalendar(course).replace(/\r\n[ \t]/g, '').match(/^UID:.*$/gm), ids);
});

test('all-day export advances leap days and year boundaries without depending on the host timezone', () => {
  const h = harness();
  for (const [date, next] of [['2028-02-29','20280301'], ['2026-12-31','20270101']]) {
    const course = example(); course.days[0].date = date; course.days[0].stops[0].time = '';
    assert.ok(h.api.exportCalendar(course).includes('DTEND;VALUE=DATE:' + next + '\r\n'));
  }
});

test('booking and price notes survive saving without turning refreshed advice into a duplicate appointment',async()=>{
  const h=harness(),course=example();
  Object.assign(course.days[0].stops[0],{kind:'unique',bookingNote:'공식 사이트에서 사전 예약 필요',priceNote:'체험 요금은 예약처 확인'});
  const events=h.api.courseEvents(course);
  assert.match(events[0].memo,/예약 안내: 공식 사이트에서 사전 예약 필요/);
  assert.match(events[0].memo,/요금 안내: 체험 요금은 예약처 확인/);
  assert.match(events[0].memo,/https:\/\/example.com\/food/);
  assert.ok(events[0].memo.length<=500);
  const saved=await h.api.saveCourse(course,h.api.captureContext());assert.equal(saved.ok,true);
  course.days[0].stops[0].bookingNote='예약 공지를 다시 확인해 주세요';
  course.days[0].stops[0].priceNote='가격 안내가 갱신되었어요';
  assert.equal(h.api.courseEvents(course)[0].id,events[0].id);
  const repeated=await h.api.saveCourse(course,h.api.captureContext());
  assert.equal(repeated.count,0);assert.equal(h.environment.state.events.length,2);
});

(async () => {
  let failures = 0;
  for (const {name, run} of cases) {
    try { await run(); console.log('PASS ' + name); }
    catch (error) { failures++; console.error('FAIL ' + name); console.error(error); }
  }
  console.log(`${cases.length - failures}/${cases.length} date storage checks passed`);
  process.exitCode = failures ? 1 : 0;
})();
