// Standalone apps leave a dated receipt for the same member's Agit.
(() => {
  'use strict';
  if (window.top !== window.self) return;
  const sessionKey = 'sb-ziezbdjofcugznowiuda-auth-token';

  function record(session, day) {
    if (!session?.user?.id || session.user.is_anonymous || !(session.expires_at > Date.now() / 1000)) return;
    localStorage.setItem('ojjuda:agit-app-visit:' + session.user.id + ':' + day, '1');
  }

  async function arrive() {
    const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0,10);
    try {
      const session = JSON.parse(localStorage.getItem(sessionKey));
      if (!session || session.user?.is_anonymous) return;
      if (session.expires_at > Date.now() / 1000) {
        record(session, day);
      } else if (window.OjjudaGetClient) {
        const client = await window.OjjudaGetClient();
        const {data} = await client.auth.getSession();
        if (data.session?.user?.id === session.user?.id) record(data.session, day);
      }
    } catch { /* Device storage and auth failures do not interrupt the app. */ }
  }
  void arrive();
  window.addEventListener('pageshow', event => { if (event.persisted) void arrive(); });
})();
