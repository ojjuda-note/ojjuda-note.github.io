import {selectTheme, toKstDate} from './selector.mjs?v=20261210-monthly1';

const APPS = new Set(['agit', 'pajang', 'park', 'focus', 'star', 'lifetime', 'admin']);
const REVISION = '20261210-monthly1';
const ADMIN_REVISION = '20261211-admin-icons1';
const DAY = 86400000;
const KST_OFFSET = 9 * 3600000;

// Match Android CalendarConfig.selectLauncher while keeping the existing
// eight-theme PWA selector unchanged. Unknown lunar years use the monthly art.
export function selectMonthlyTheme(input = new Date(), calendar) {
  const date = toKstDate(input);
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  if (month === 12) return day <= 25 ? 'christmas' : 'newyear';
  if (month === 1 && day === 1) return 'newyear';
  const event = selectTheme(date, calendar);
  if (event === 'seollal' || event === 'chuseok') return event;
  return 'm' + String(month).padStart(2, '0');
}

export function monthlyIconURL(app, input = new Date(), calendar) {
  if (!APPS.has(app)) throw new TypeError('Unknown monthly icon app: ' + app);
  const revision = app === 'admin' ? ADMIN_REVISION : REVISION;
  return `/shared/app-icons/monthly/${app}/${selectMonthlyTheme(input, calendar)}.svg?v=${revision}`;
}

export function updateMonthlyIcons(root, input = new Date(), calendar) {
  const theme = selectMonthlyTheme(input, calendar);
  for (const img of root.querySelectorAll('img[data-monthly-app-icon]')) {
    const app = img.dataset.monthlyAppIcon;
    if (!APPS.has(app)) continue;
    const src = monthlyIconURL(app, input, calendar);
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    img.dataset.iconTheme = theme;
  }
}

let calendarRequest;
function loadCalendar() {
  // One common calendar, shared by all cards and the shadow-DOM popup.
  calendarRequest ||= fetch(new URL('./calendar.json', import.meta.url), {cache: 'no-cache'})
    .then(response => {
      if (!response.ok) throw new Error('Calendar unavailable');
      return response.json();
    })
    .catch(() => { calendarRequest = undefined; return null; });
  return calendarRequest;
}

export function mountMonthlyIcons(root) {
  const doc = root.ownerDocument || root;
  const win = doc.defaultView;
  let calendar;
  let timer;
  let stopped = false;

  const refresh = () => {
    if (stopped) return;
    if (!root.isConnected) { stop(); return; }
    const now = Date.now();
    updateMonthlyIcons(root, now, calendar);
    win.clearTimeout(timer);
    // Update at Korean midnight even while the tester page stays open.
    timer = win.setTimeout(refresh, DAY - ((now + KST_OFFSET) % DAY) + 100);
  };
  const hydrate = () => loadCalendar().then(value => { calendar = value; refresh(); });
  const resume = () => {
    if (doc.visibilityState !== 'hidden') {
      refresh();
      if (!calendar) hydrate();
    }
  };
  const stop = () => {
    stopped = true;
    win.clearTimeout(timer);
    doc.removeEventListener('visibilitychange', resume);
    win.removeEventListener('pageshow', refresh);
    win.removeEventListener('online', hydrate);
  };

  refresh();
  if (stopped) return stop;
  doc.addEventListener('visibilitychange', resume);
  win.addEventListener('pageshow', refresh);
  win.addEventListener('online', hydrate);
  hydrate();
  return stop;
}
