// Date plans reuse the selected space's existing event records and save adapter.
(() => {
  'use strict';
  const encoder = new TextEncoder();
  const markerPrefix = '오쭈다 같이 코스: ';
  let pendingWrite = null;

  function truncate(value, limit) {
    const text = String(value ?? '');
    return text.length <= limit ? text : text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '');
  }
  function line(value, limit = 1000) {
    return truncate(typeof value === 'string' || typeof value === 'number'
      ? String(value).normalize('NFC').replace(/[\u0000-\u001F\u007F\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim()
      : '', limit);
  }
  function monthDays(year, month) {
    return [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
      31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  }
  function validDay(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= monthDays(year, month);
  }
  function clock(value) {
    const text = line(value, 16);
    if (!text) return '';
    const match = /^(\d{1,2}):([0-5]\d)$/.exec(text);
    if (!match || Number(match[1]) > 23) throw Error('방문 시간을 확인해 주세요.');
    return match[1].padStart(2, '0') + ':' + match[2];
  }
  function sourceLink(value) {
    if (typeof value !== 'string') return '';
    try {
      const url = new URL(value);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
    } catch { return ''; }
  }
  function coordinate(value, max) {
    return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max
      ? Math.round(value * 1e6) / 1e6 : null;
  }
  // A deterministic identifier for deduplication, not an authentication token.
  function fingerprint(value) {
    const bytes = encoder.encode(value);
    let first = 0x811c9dc5, second = 0x9e3779b9;
    for (const byte of bytes) {
      first = Math.imul(first ^ byte, 0x01000193);
      second = Math.imul(second ^ byte, 0x85ebca6b);
      second ^= second >>> 13;
    }
    return (first >>> 0).toString(16).padStart(8, '0') + (second >>> 0).toString(16).padStart(8, '0');
  }
  function normalizeCourse(course) {
    if (!course || !Array.isArray(course.days) || !course.days.length) throw Error('코스를 먼저 만들어 주세요.');
    const days = course.days.map(day => {
      if (!validDay(day?.date) || !Array.isArray(day.stops)) throw Error('코스의 날짜와 장소를 확인해 주세요.');
      return {date:day.date, stops:day.stops.map((stop, index) => {
        const name = line(stop?.name, 300);
        if (!name) throw Error('방문할 장소의 이름을 확인해 주세요.');
        return {name, kind:line(stop.kind, 60), slot:line(stop.slot, 80) || String(index + 1),
          time:clock(stop.time), address:line(stop.address, 500), sourceUrl:sourceLink(stop.sourceUrl),
          bookingNote:line(stop.bookingNote,180)||(stop.reservation===true||['required','필수'].includes(stop.reservation)?'예약 필요 · 예약 가능 여부는 별도 확인':''),
          priceNote:line(stop.priceNote,120),
          lat:coordinate(stop.lat, 90), lng:coordinate(stop.lng, 180)};
      })};
    });
    if (!days.some(day => day.stops.length)) throw Error('코스에 저장할 장소가 없어요.');
    const signature = days.map(day => ({date:day.date, stops:day.stops.map(({sourceUrl, bookingNote, priceNote, ...stop}) => stop)}));
    return {title:line(course.title, 80) || '데이트코스', days, fingerprint:fingerprint(JSON.stringify(signature))};
  }
  function memoFor(plan, stop) {
    const lines = [markerPrefix + plan.fingerprint, '코스: ' + plan.title];
    if (stop.bookingNote) lines.push('예약 안내: ' + truncate(stop.bookingNote,160));
    if (stop.priceNote) lines.push('요금 안내: ' + truncate(stop.priceNote,80));
    if (stop.sourceUrl && [...lines, '안내: ' + stop.sourceUrl].join('\n').length <= 500) {
      lines.push('안내: ' + stop.sourceUrl);
    }
    if (stop.address) {
      const room=500-lines.join('\n').length-5;
      if(room>0)lines.push('주소: '+truncate(stop.address,Math.min(room,250)));
    }
    return truncate(lines.join('\n'), 500);
  }
  function courseEvents(course) {
    const plan = normalizeCourse(course);
    return plan.days.flatMap((day, dayIndex) => day.stops.map((stop, stopIndex) => ({
      id:'date_' + plan.fingerprint + '_' + dayIndex + '_' + stopIndex,
      title:truncate('데이트 · ' + stop.name, 80), date:day.date, time:stop.time,
      category:'계획', place:truncate(stop.address || stop.name, 100), memo:memoFor(plan, stop),
      repeat:false, remind:'1', done:false
    })));
  }
  function captureContext() { return dooriRecordContext(); }
  function isCurrent(context) {
    try { return !!context && dooriRecordContextCurrent(context); } catch { return false; }
  }
  function failure(reason) { return {ok:false, count:0, reason, events:[]}; }
  function eventMarker(event) {
    return /^(?:오쭈다 같이|둘이) 코스: ([a-f0-9]{16})$/m.exec(String(event?.memo || ''))?.[1] || '';
  }
  function equivalent(existing, event) {
    return existing.id === event.id || eventMarker(existing) === eventMarker(event) &&
      existing.date === event.date && (existing.time || '') === event.time &&
      existing.title === event.title && existing.place === event.place;
  }
  async function saveCourse(course, context) {
    if (!isCurrent(context)) return failure('계정이나 공간이 바뀌었어요. 현재 공간에서 코스를 다시 열어 주세요.');
    if ((context.userId || null) !== (remote.user?.id || null)) {
      return failure('계정 정보를 불러온 뒤 다시 저장해 주세요.');
    }
    if (pendingWrite || remote.busy || typeof recordWritePending !== 'undefined' && recordWritePending) {
      return failure('현재 저장을 마친 뒤 다시 시도해 주세요.');
    }
    if (remote.user && !remote.pair) return failure('함께 쓸 공간을 먼저 열어 주세요.');
    if ((context.pairId || null) !== (remote.pair?.id || null)) {
      return failure('선택한 공간을 불러온 뒤 다시 저장해 주세요.');
    }
    if (remote.pair?.archived_at) return failure('보관된 공간에는 새 일정을 저장할 수 없어요.');
    let candidates;
    try { candidates = courseEvents(course); }
    catch (error) { return failure(error.message || '코스 내용을 확인해 주세요.'); }
    if (!Array.isArray(state?.events)) return failure('현재 공간의 일정을 다시 불러와 주세요.');
    const operationState = state, previousEvents = operationState.events;
    const used = new Set(), chosen = [], added = [];
    for (const event of candidates) {
      const existing = previousEvents.find(item => !used.has(item) && equivalent(item, event));
      if (existing) { used.add(existing); chosen.push(existing); }
      else { added.push(event); chosen.push(event); }
    }
    if (!isCurrent(context)) return failure('공간이 바뀌었어요. 현재 공간에서 다시 시도해 주세요.');
    if (!added.length) return {ok:true, count:0, reason:'이미 일정에 담은 코스예요.', events:chosen};
    if (added.length > 50) return failure('한 번에 저장할 수 있는 장소는 50곳까지예요.');
    const operation = {}, addedSet = new Set(added);
    function rollbackLocalChange() {
      // The remote save adapter replaces state with its authoritative snapshot.
      // Only remove our own inserted objects if this is still the same local state.
      if (!isCurrent(context) || state !== operationState || !Array.isArray(operationState.events)) return;
      const remaining = operationState.events.filter(event => !addedSet.has(event));
      operationState.events = remaining.length === previousEvents.length && remaining.every((event, index) => event === previousEvents[index])
        ? previousEvents : remaining;
    }
    pendingWrite = operation;
    operationState.events = [...previousEvents, ...added];
    try {
      const saved = await save(context);
      if (!saved) {
        rollbackLocalChange();
        return failure(isCurrent(context) ? '일정을 저장하지 못했어요. 다시 시도해 주세요.' : '공간이 바뀌었어요. 일정을 다시 확인해 주세요.');
      }
      if (!isCurrent(context)) return failure('공간이 바뀌었어요. 일정을 다시 확인해 주세요.');
      const savedEvents = chosen.map(event => state.events.find(item => item.id === event.id) || event);
      return {ok:true, count:added.length, reason:'', events:savedEvents};
    } catch (error) {
      rollbackLocalChange();
      return failure(isCurrent(context) ? error?.message || '일정을 저장하지 못했어요. 다시 시도해 주세요.' : '공간이 바뀌었어요. 일정을 다시 확인해 주세요.');
    } finally {
      if (pendingWrite === operation) pendingWrite = null;
    }
  }
  function calendarText(value) {
    return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/\\/g, '\\\\').replace(/\r\n|\r|\n|\u2028|\u2029/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
  }
  function foldLine(value) {
    const lines = [];
    let current = '', bytes = 0;
    for (const character of value) {
      const length = encoder.encode(character).length;
      if (bytes + length > 75) { lines.push(current); current = ' '; bytes = 1; }
      current += character; bytes += length;
    }
    lines.push(current);
    return lines.join('\r\n');
  }
  function followingDay(value) {
    let [year, month, day] = value.split('-').map(Number);
    if (++day > monthDays(year, month)) { day = 1; if (++month > 12) { month = 1; year++; } }
    return year > 9999 ? null : String(year).padStart(4, '0') + String(month).padStart(2, '0') + String(day).padStart(2, '0');
  }
  function exportCalendar(course) {
    const events = courseEvents(course);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ojjuda//DoOri Date Planner//KO',
      'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + calendarText(line(course.title, 80) || '데이트코스'),
      'X-WR-TIMEZONE:Asia/Seoul', 'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD',
      'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE'];
    for (const event of events) {
      const date = event.date.replace(/-/g, '');
      lines.push('BEGIN:VEVENT', 'UID:' + event.id + '@doori.ojjuda.kr', 'DTSTAMP:' + stamp);
      if (event.time) lines.push('DTSTART;TZID=Asia/Seoul:' + date + 'T' + event.time.replace(':', '') + '00');
      else {
        lines.push('DTSTART;VALUE=DATE:' + date);
        const next = followingDay(event.date);
        if (next) lines.push('DTEND;VALUE=DATE:' + next);
      }
      lines.push('SUMMARY:' + calendarText(event.title), 'LOCATION:' + calendarText(event.place),
        'DESCRIPTION:' + calendarText(event.memo), 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join('\r\n') + '\r\n';
  }
  window.dooriDateStorage = Object.freeze({captureContext, isCurrent, saveCourse, exportCalendar, courseEvents});
})();
