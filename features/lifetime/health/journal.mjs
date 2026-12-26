// Extensions for the independent web journal.
export * from './fitness-stats.mjs?v=20261216-active1';
import {shift,items} from './data.mjs?v=20261216-active1';
import { buildIcsCalendar } from './vendor/tiny-ics.mjs?v=1';
export const medDays = (x, d, days = 7) =>
  Array.from({ length: days }, (_, n) => shift(d, -n)).flatMap((date) =>
    items(x, date)
      .filter((e) => e.k === 'med')
      .map((event) => ({ date, event, checked: event.done.includes(date), time: event.doneAt?.[date] })),
  );
export const medDue = (x, date, tm) =>
  items(x, date).filter((e) => e.k === 'med' && !e.done.includes(date) && e.tm <= tm);
export function alarmCalendar(event, now = new Date()) {
  if (event.k !== 'med' || !/^[-a-z0-9]+$/i.test(event.id)) throw Error('Invalid medication event');
  const startDate = new Date(event.d + 'T' + event.tm + ':00+09:00');
  const until = event.until ? new Date(event.until + 'T' + event.tm + ':00+09:00') : undefined;
  return buildIcsCalendar(
    {
      calendarName: '오쭈다 건강노트',
      prodId: '-//Ojjuda//Lifetime//KO',
      events: [
        {
          uid: event.id + '@lifetime.ojjuda.kr',
          startDate,
          endDate: new Date(+startDate + 300000),
          allDay: false,
          alarm: true,
          title: '복약 시간',
          repeat: event.repeat,
          until,
        },
      ],
    },
    now,
  );
}

export function stockNotes(x,dt){
 return x.events.filter(i=>i.k==='med'&&i.stock&&i.repeat&&i.d<=dt&&(!i.until||i.until>=dt)).flatMap(i=>{
  const doses=Math.max(0,i.stock-i.done.filter(d=>d<=dt).length);
  const gap=shift(dt,doses+Number(i.done.includes(dt)));
  if(doses>3||(i.until&&gap>i.until))return [];
  return [{title:i.title,doses,gap}];
 });
}
