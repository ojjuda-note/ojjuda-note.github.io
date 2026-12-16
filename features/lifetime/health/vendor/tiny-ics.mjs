// tiny-ics · https://github.com/binochoi/tiny-ics/tree/5a02393f026b2eba30497e82a15db09688323956/
// MIT. Converted to JS and added daily recurrence, inclusive end date and display alarm. · Full license in NOTICES.txt
const CRLF = '\r\n';
const FOLD_LIMIT = 75;

function escapeText(value) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

// RFC5545 3.1 라인 폴딩: 75옥텟(바이트) 넘는 줄은 CRLF + 스페이스 1개로 이어붙인다.
// 멀티바이트 UTF-8 문자 중간을 자르지 않도록 continuation byte 위치까지 경계를 되돌린다.
function foldLine(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= FOLD_LIMIT) return line;

  const chunks = [];
  let offset = 0;
  let limit = FOLD_LIMIT;
  while (offset < bytes.length) {
    let end = Math.min(offset + limit, bytes.length);
    while (end < bytes.length && (bytes[end] & 0b11000000) === 0b10000000) end--;
    chunks.push(new TextDecoder().decode(bytes.slice(offset, end)));
    offset = end;
    limit = FOLD_LIMIT - 1; // 이어지는 줄은 앞에 붙는 공백 1개만큼 여유를 줄인다
  }
  return chunks.join(`${CRLF} `);
}

function pad(n, width = 2) {
  return String(n).padStart(width, '0');
}

function formatDateOnly(date) {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;
}

function formatDateTimeUtc(date) {
  return `${formatDateOnly(date)}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function buildEventLines(event, dtstamp) {
  const lines = ['BEGIN:VEVENT', `UID:${escapeText(event.uid)}`, `DTSTAMP:${dtstamp}`];

  if (event.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${formatDateOnly(event.startDate)}`);
    lines.push(`DTEND;VALUE=DATE:${formatDateOnly(event.endDate)}`);
  } else {
    lines.push(`DTSTART:${formatDateTimeUtc(event.startDate)}`);
    lines.push(`DTEND:${formatDateTimeUtc(event.endDate)}`);
  }

  lines.push(`SUMMARY:${escapeText(event.title)}`);
  if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  if (event.repeat)
    lines.push('RRULE:FREQ=DAILY' + (event.until ? ';UNTIL=' + formatDateTimeUtc(event.until) : ''));
  if (event.alarm)
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:' + escapeText(event.title),
      'TRIGGER:PT0S',
      'END:VALARM',
    );
  lines.push('END:VEVENT');
  return lines;
}

/** 이벤트 목록을 하나의 VCALENDAR 문자열로 직렬화한다. `now` 는 테스트에서 DTSTAMP 고정용으로만 주입. */
export function buildIcsCalendar(input, now = new Date()) {
  const dtstamp = formatDateTimeUtc(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${input.prodId ?? '-//ics//Calendar//EN'}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(input.calendarName)}`,
    ...input.events.flatMap((event) => buildEventLines(event, dtstamp)),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}
