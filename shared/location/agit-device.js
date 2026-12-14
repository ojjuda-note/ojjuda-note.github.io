/* Active Play tab only. The native result never enters a URL or persistent storage. */
(() => {
  'use strict';
  if (window !== window.top || location.origin !== 'https://ojjuda.kr') return;
  try {
    if (sessionStorage.getItem('ojjuda:agit:settings-link') !== '3' ||
        sessionStorage.getItem('ojjuda:play-store:agit:v1') !== '1') return;
  } catch { return; }
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  const paths = {
    restaurants:/^\/games\/certified-restaurants\/(index\.html)?$/,
    festival:/^\/games\/festival-schedule\/(index\.html)?$/,
    date:/^\/date\/(index\.html)?$/,
    planner:/^\/doori\/(index\.html)?$/,
    doori:/^\/doori\/(index\.html)?$/
  };
  let ticket = '', port = null, pending = null, cancelled = null, waiting = null;
  const error = code => Object.assign(Error(code), {code});
  // The first tap can precede Android's verified channel on a cold launch.
  function waitForTicket(signal) {
    return new Promise((resolve, reject) => {
      const finish = code => {
        if (waiting !== finish) return;
        waiting = null;
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        document.removeEventListener('visibilitychange', onVisibility);
        if (code) reject(error(code));
        else resolve();
      };
      const cancel = () => finish('cancelled');
      const onVisibility = () => { if (document.hidden) cancel(); };
      const timer = setTimeout(() => finish('connection'), 1800);
      waiting = finish;
      signal.addEventListener('abort', cancel, {once:true});
      document.addEventListener('visibilitychange', onVisibility);
    });
  }
  function message(data) {
    if (typeof data !== 'string' || data.length > 650) return;
    let row;
    try { row = JSON.parse(data); } catch { return; }
    if (row?.type !== 'agit.gps.1' || !uuid.test(row.next)) return;
    if (!row.id) {
      if (!pending) { ticket = row.next; waiting?.(); }
      return;
    }
    if (!pending && cancelled && row.id === cancelled.id && row.feature === cancelled.feature) {
      cancelled = null;
      ticket = row.next;
      waiting?.();
      return;
    }
    if (!pending || row.id !== pending.id || pending.feature !== row.feature) return;
    ticket = row.next;
    pending.deliver(row);
  }
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source != null) return;
    const connection = event.ports?.[0];
    if (connection) {
      port?.close();
      port = connection;
      port.onmessage = e => { if (port === connection) message(e.data); };
    }
    message(event.data);
  });
  window.addEventListener('pagehide', () => {
    waiting?.('cancelled');
    pending?.cancel();
    ticket = '';
    cancelled = null;
    port?.close();
    port = null;
  });
  async function read(source, feature, signal) {
    if (signal.aborted || document.hidden) throw error('cancelled');
    if (pending || waiting) throw error('connection');
    if (!ticket) await waitForTicket(signal);
    return new Promise((resolve, reject) => {
      const allowed = () => {
        try {
          return source.top === window && source.location.origin === location.origin &&
            Object.hasOwn(paths,feature) && paths[feature].test(source.location.pathname) &&
            !source.document.hidden && !document.hidden && !signal.aborted &&
            (source === window || (source.parent === window &&
              (source.frameElement?.closest('dialog[open]') ||
                (feature==='doori' && document.documentElement.classList.contains('world-together-open') &&
                 document.getElementById('world-together-tab')===source.frameElement && source.frameElement.clientHeight>0)) &&
              source.frameElement.clientWidth > 0));
        } catch { return false; }
      };
      if (!allowed()) return reject(error('cancelled'));
      if (!ticket || pending) return reject(error('connection'));
      const id = ticket;
      ticket = '';
      function finish(row) {
        if (pending?.id !== id) return;
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', resume);
        signal.removeEventListener('abort', cancel);
        pending = null;
        if (!allowed()) return reject(error('cancelled'));
        if (row.error) return reject(error(row.error));
        const {latitude,longitude,accuracy,capturedAt} = row;
        const age = Date.now() - capturedAt;
        if (![latitude,longitude,accuracy,capturedAt].every(Number.isFinite) ||
            Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0 || accuracy > 5000 ||
            age < 0 || age > 60000) return reject(error('inaccurate'));
        resolve({latitude,longitude,accuracy,capturedAt});
      }
      const cancel = () => { cancelled={id,feature}; finish({error:'cancelled'}); };
      const timer = setTimeout(() => { cancelled={id,feature}; finish({error:'timeout'}); }, 17500);
      let reply;
      function resume() { if (reply && !document.hidden) finish(reply); }
      function deliver(row) {
        if (!document.hidden) return finish(row);
        reply = row;
        document.addEventListener('visibilitychange', resume);
      }
      pending = {id,feature,source,deliver,cancel};
      signal.addEventListener('abort',cancel,{once:true});
      try {
        location.href = 'intent://agit-location/fix?id=' + id + '&feature=' + feature +
          '#Intent;scheme=ojjuda;package=kr.ojjuda.agit;end';
      } catch { finish({error:'connection'}); }
    });
  }
  window.OjjudaAgitDevice = Object.freeze({read,ready:() => !!ticket && !pending,measuring:source=>pending?.source===source});
})();
