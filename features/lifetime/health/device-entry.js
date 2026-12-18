// The URL fragment lives only until the first paint. It contains no health data.
(() => {
  if(window!==window.top || location.origin!=='https://ojjuda.kr' || !/^\/lifetime\/?$/.test(location.pathname))return;
  const tag=/^#lt-device-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.exec(location.hash);
  // Keep the entry to the native control panel on a reload, without persisting the ticket.
  const historyTicket=history.state?.ltDeviceTicket;
  if(!tag&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(historyTicket||'')){
    try{if(sessionStorage.getItem('lt-device-host')==='1')window.lifetimeDevice={onReady(){},read(){},calendar(){}}}catch{}
    return;
  }
  try{sessionStorage.setItem('lt-device-host','1')}catch{}
  // Retain the nonce only in this history entry so a reload can reconnect.
  // Do not save it in origin-wide storage or include it in HTTP requests.
  const ticket=tag?tag[1]:historyTicket;
  history.replaceState({...history.state,ltDeviceTicket:ticket},'',location.pathname+location.search);
  const hello='ojjuda-lifetime-device-v1';
  // Chromium OriginVerifier.getPostMessageUriFromVerifiedOrigin constructs
  // android-app://<verified host>/<package>. Chrome/WebView can also report
  // the app origin from the package name (android-app://<package>) or strip
  // the package path. Accept only exact known forms for this site and app,
  // never opaque origins or other sites/apps.
  const trusted=new Set([location.origin,
    'android-app://ojjuda.kr','android-app://ojjuda.kr/',
    'android-app://ojjuda.kr/kr.ojjuda.lifetime','android-app://ojjuda.kr/kr.ojjuda.lifetime/',
    'android-app://kr.ojjuda.lifetime','android-app://kr.ojjuda.lifetime/']);
  const HELLO_TIMEOUT=10000;
  let port,pending,pendingTimer,message,ready;
  window.lifetimeDevice=Object.freeze({
    onReady(fn,receive){ready=fn;message=receive;if(port)ready()},
    read(day,offset,rev){
      if(!port||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isInteger(offset)||!Number.isInteger(rev))return;
      port.postMessage([ticket,day,offset,rev].join('|'));
    },
    // Phone calendars are read only after the person allows it in the native screen.
    calendar(days,from){
      if(!port||!Number.isInteger(days)||days<1||days>180||!/^\d{4}-\d{2}-\d{2}$/.test(from||''))return;
      port.postMessage([ticket,'cal',from,days].join('|'));
    }
  });
  function clearPendingTimer(){if(pendingTimer){clearTimeout(pendingTimer);pendingTimer=null;}}
  function dropPending(){clearPendingTimer();if(pending){const old=pending;pending=null;old.close?.();}}
  function activate(candidate){
    if(pending!==candidate)return;
    clearPendingTimer();
    pending=null;
    if(port&&port!==candidate)port.close?.();
    port=candidate;
    candidate.onmessage=e=>{
      if(port!==candidate||typeof e.data!=='string'||e.data.length>=100000)return;
      if(e.data===hello){ready?.();return;}
      if(e.data==='')return;
      message?.(e.data);
    };
    ready?.();
  }
  window.addEventListener('message',event=>{
    // Chrome's TWA first transfers a MessagePort in an empty window event.
    // The app's hello arrives afterwards on that port, not on the window.
    // Retain support for a hello accompanying the port in older clients/tests.
    if(!trusted.has(event.origin)||event.ports?.length!==1||event.source||
       (event.data!==''&&event.data!==hello))return;
    const candidate=event.ports[0];
    if(!candidate||candidate===port||candidate===pending)return;
    dropPending();
    pending=candidate;
    if(event.data===hello){activate(candidate);return;}
    // Wait for hello on the port. A native client may flush an empty frame on
    // the port before hello; ignore it instead of closing a valid channel.
    pendingTimer=setTimeout(()=>{
      if(pending!==candidate)return;
      pending=null;pendingTimer=null;candidate.close?.();
    },HELLO_TIMEOUT);
    candidate.onmessage=e=>{
      if(pending!==candidate)return;
      if(e.data===hello){activate(candidate);return;}
      if(e.data==='')return;
      clearPendingTimer();
      pending=null;candidate.close?.();
    };
  });
})();
