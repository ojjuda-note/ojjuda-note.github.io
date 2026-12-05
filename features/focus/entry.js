(() => {
  const android=/Android/i.test(navigator.userAgent)||navigator.userAgentData?.platform==='Android';
  if(!android)return;
  const intent=fallback=>'intent://gallery#Intent;scheme=ojjudafocus;package=kr.framenote.camera.studio;S.browser_fallback_url='+encodeURIComponent(fallback)+';end';
  const native=document.getElementById('native');
  if(native){native.href=intent('https://play.google.com/store/apps/details?id=kr.framenote.camera.studio'); native.hidden=false;}
  // Embedded hosts which cannot dispatch Chrome intents keep the normal HTTPS entrance.
  if(!/Chrome\//.test(navigator.userAgent)||/; wv\)|Version\/4\.0 Chrome\//.test(navigator.userAgent))return;
  document.addEventListener('click', event=>{
    const link=event.target.closest?.('a[data-focus-entry]');
    if(!link||event.defaultPrevented||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;
    if(window.top!==window.self)return;
    // A real, user-activated navigation permits Chrome to hand off to the installed application.
    link.href=intent(new URL('/focus/',location.origin).href);
    setTimeout(()=>{link.href='/focus/';},0);
  });
})();
