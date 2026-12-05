(() => {
  const agent = navigator.userAgent;
  const android = /Android/i.test(agent) || navigator.userAgentData?.platform === 'Android';
  const embedded = /; wv\)|Version\/4\.0 Chrome\//.test(agent);
  if (!android || !/Chrome\//.test(agent) || embedded) return;

  const listing = 'https://play.google.com/store/apps/details?id=kr.framenote.camera.studio';
  const app = 'intent://gallery#Intent;scheme=ojjudafocus;package=kr.framenote.camera.studio;' +
    'S.browser_fallback_url=' + encodeURIComponent(listing) + ';end';

  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-focus-entry]');
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    link.href = app;
    setTimeout(() => { link.href = listing; }, 0);
  });
})();
