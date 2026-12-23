// Meeus, Astronomical Algorithms, ch. 27. Convert the December solstice
// from terrestrial time to a Korean civil day, independent of device timezone.
(() => {
  if (document.getElementById('ojjuda-dongji')) return;
  const day = 86400000, korea = 9 * 3600000;
  function dongji(year) {
    const y = (year - 2000) / 1000;
    const jde = 2451900.05952 + 365242.74049*y - .06223*y**2 - .00823*y**3 + .00032*y**4;
    const t = (jde - 2451545) / 36525;
    const cos = degrees => Math.cos(degrees * Math.PI / 180);
    const w = 35999.373*t - 2.47;
    const terms = [
      [485,324.96,1934.136],[203,337.23,32964.467],[199,342.08,20.186],
      [182,27.85,445267.112],[156,73.14,45036.886],[136,171.52,22518.443],
      [77,222.54,65928.934],[74,296.72,3034.906],[70,243.58,9037.513],
      [58,119.81,33718.147],[52,297.17,150.678],[50,21.02,2281.226],
      [45,247.54,29929.562],[44,325.15,31555.956],[29,60.93,4443.417],
      [18,155.12,67555.328],[17,288.79,4562.452],[16,198.04,62894.029],
      [14,199.76,31436.921],[12,95.39,14577.848],[12,287.11,31931.756],
      [12,320.81,34777.259],[9,227.73,1222.114],[8,15.45,16859.074]
    ];
    const sum = terms.reduce((s,[a,b,c]) => s + a*cos(b+c*t), 0);
    const tt = jde + .00001*sum/(1+.0334*cos(w)+.0007*cos(2*w));
    const seconds = year < 2050 ? 62.92+.32217*(year-2000)+.005589*(year-2000)**2
      : -20+32*((year-1820)/100)**2 - .5628*Math.max(0,2150-year);
    return Math.floor(tt-2440587.5+(korea-seconds*1000)/day)*day-korea;
  }
  const style = document.createElement('style');
  style.id = 'ojjuda-dongji';
  style.textContent = `
    :root { --dongji-bowl: url("/shared/brand/dongji.svg?v=20261222"); }
    :root :is(.ojjuda-service-home .ojjuda-service-logo, .site-header .logo-symbol,
        .site-header .brand-mark, .site-header .brand-symbol, .clockmark, .brand-emblem) {
      background: transparent var(--dongji-bowl) center / contain no-repeat !important;
      mask: none !important;
      border: 0 !important;
      color: transparent !important;
      border-radius: 0 !important;
      filter: none !important;
    }
    :root :is(.ojjuda-service-logo, .site-header .logo-symbol, .site-header .brand-mark,
        .clockmark, .brand-emblem) > *,
    :root :is(.clockmark, .pajang-official-logo, .brand-emblem)::before,
    :root :is(.clockmark, .pajang-official-logo, .brand-emblem)::after { visibility:hidden !important; }
    #healthDashboard #header .brand img { content:var(--dongji-bowl); }
    :root :is(.sleep-ui header h1,.hero .hero-badge,.entry-intro .entry-slot,
        .outing-directory .site-header .brand:not(:has(.brand-mark)) h1)::before {
      content:""; display:inline-block; width:1.25em; height:1.25em;
      vertical-align:-.24em; margin-right:.32em;
      background:var(--dongji-bowl) center / contain no-repeat;
    }
    :root :is(.ojjuda-service-header, .site-header, .sky-head, #healthDashboard #header,
        .sleep-ui main > header, .bar:has(.brand-emblem), #classicClock > header) {
      border-bottom-color:#b55c59 !important;
      background-image:url("/shared/brand/dongji-ridge.svg?v=20261222") !important;
      background-size:360px 56px !important;
      background-position:center bottom !important;
      background-repeat:repeat-x !important;
    }
  `;
  let timer;
  function sync() {
    clearTimeout(timer);
    const now = Date.now();
    const year = new Date(now + korea).getUTCFullYear();
    const start = dongji(year);
    const active = now >= start && now < start + day;
    if (active && !style.isConnected) document.head.append(style);
    if (!active) style.remove();
    const next = active ? start + day : now < start ? start : dongji(year+1);
    timer = setTimeout(sync, Math.min(2147483647, next-now));
  }
  window.addEventListener('pageshow', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
})();
