// Reconstructed from the connected Ojjuda Agit Supabase project.
window.OJJUDA_CONFIG = {
  // Kakao Developers JavaScript key. Register https://ojjuda.kr as both the
  // JavaScript SDK domain and a web link domain before enabling this feature.
  kakaoJavaScriptKey: '',
  supabaseUrl: 'https://ziezbdjofcugznowiuda.supabase.co',
  supabaseKey: "sb_publishable_iUpPUBr2HlJr9LhDRVtB0Q_toJUMazo",
  // Google Calendar (수명시계 일정 연동): put the OAuth web client ID here and register
  // https://ojjuda.kr as an authorised JavaScript origin in the same Google Cloud project.
  // The calendar.readonly scope keeps the connection read-only.
  googleCalendarClientId: ''
};

// Standalone tools and member history share one auth client, including during SDK loading.
(() => {
  if (window.OjjudaGetClient || (typeof document !== 'undefined' && document.currentScript?.hasAttribute('data-junior-route-only'))) return;
  let pending;
  window.OjjudaGetClient = () => {
    if (window.ojjudaSupabase?.auth) return Promise.resolve(window.ojjudaSupabase);
    if (pending) return pending;
    pending = (async () => {
      if (!window.supabase?.createClient) await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const fail = () => { clearTimeout(timer); script.remove(); reject(new Error('auth_sdk_unavailable')); };
        const timer = setTimeout(fail, 15000);
        script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/dist/umd/supabase.js';
        script.onload = () => { clearTimeout(timer); resolve(); };
        script.onerror = fail;
        document.head.append(script);
      });
      if (!window.ojjudaSupabase?.auth) {
        const config = window.OJJUDA_CONFIG;
        window.ojjudaSupabase = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
      }
      return window.ojjudaSupabase;
    })().catch(error => { pending = null; throw error; });
    return pending;
  };
})();

// Select the appropriate home on deep links before loading member navigation.
(() => {
  if (typeof document === 'undefined' || !location.pathname) return;
  const path = location.pathname;
  const juniorHome = '/agit/junior/';
  const project = new URL(window.OJJUDA_CONFIG.supabaseUrl).hostname.split('.')[0];
  const sessionKey = 'sb-' + project + '-auth-token';
  const accountPage = ['/', '/index.html'].includes(path);
  const informationPage = ['/terms.html', '/privacy.html'].includes(path) || path.startsWith('/agit/guardian/');
  const juniorPage = path === juniorHome || path === juniorHome + 'index.html';
  function routeJunior() {
    let user;
    try {
      const stored = JSON.parse(localStorage.getItem(sessionKey));
      user = stored?.user;
    } catch { return false; }
    if (user?.role !== 'agit_junior' && user?.app_metadata?.agit_guardian_account !== true) return false;
    if (!juniorPage && !accountPage && !informationPage) location.replace(juniorHome);
    return true;
  }
  window.addEventListener?.('storage', event => { if (event.key === sessionKey) routeJunior(); });
  window.addEventListener?.('pageshow', event => { if (event.persisted) routeJunior(); });
  if (routeJunior() || juniorPage || path.startsWith('/agit/guardian/') || document.currentScript?.hasAttribute('data-junior-route-only')) return;
  if (!['ojjuda.kr', 'www.ojjuda.kr'].includes(location.hostname.toLowerCase())) return;
  const activityScript = document.createElement('script');
  activityScript.src = '/shared/activity/member-navigation.js?v=20261211-member-settings1';
  document.head.append(activityScript);
})();
