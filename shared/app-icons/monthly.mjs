import {selectTheme, toKstDate} from './selector.mjs?v=20261226-monthly2';

const APPS = new Set(['agit', 'pajang', 'park', 'focus', 'star', 'lifetime', 'sleep', 'admin']);
const REVISION = '20261226-monthly2';
const ADMIN_REVISION = '20261211-admin-icons1';
const DAY = 86400000;
const KST_OFFSET = 9 * 3600000;

export function selectMonthlyTheme(input = new Date(), calendar) {
  return selectTheme(input, calendar);
}

// Administrator assets retain their independently approved schedule.
export function adminTheme(input, calendar) {
  const date = toKstDate(input);
  if (date.slice(5, 7) === '12') return date.slice(8) <= '25' ? 'christmas' : 'newyear';
  const theme = selectTheme(date, calendar);
  return ['seollal', 'chuseok', 'newyear'].includes(theme) ? theme : 'm' + date.slice(5, 7);
}

export function monthlyIconURL(app, input = new Date(), calendar) {
  if (!APPS.has(app)) throw new TypeError('Unknown monthly icon app: ' + app);
  const revision = app === 'admin' ? ADMIN_REVISION : REVISION;
  const theme = app === 'admin' ? adminTheme(input, calendar) : selectMonthlyTheme(input, calendar);
  return `/shared/app-icons/monthly/${app}/${theme}.svg?v=${revision}`;
}

export function updateMonthlyIcons(root, input = new Date(), calendar) {
  const theme = selectMonthlyTheme(input, calendar);
  for (const img of root.querySelectorAll('img[data-monthly-app-icon]')) {
    const app = img.dataset.monthlyAppIcon;
    if (!APPS.has(app)) continue;
    const src = monthlyIconURL(app, input, calendar);
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    img.dataset.iconTheme = app === 'admin' ? adminTheme(input, calendar) : theme;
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
