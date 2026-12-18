// The URL fragment lives only until the first paint. It contains no health data.
(() => {
  if(window!==window.top || location.origin!=='https://ojjuda.kr' || !/^\/lifetime\/?$/.test(location.pathname))return;
  const DIAG_VERSION='diag1';
  const tag=/^#lt-device-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.exec(location.hash);
  // Keep the entry to the native control panel on a reload, without persisting the ticket.
  const historyTicket=history.state?.ltDeviceTicket;
  if(!tag&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(historyTicket||'')){
    // Temporary connection diagnostic. It holds only connection metadata, never the
    // ticket value, location or health records.
    window.__ltDiag='ver='+DIAG_VERSION+' ticket=0 wmsg=0 origin=- src=- ports=- data=- pmsg=0 hello=0 reason=no_ticket';
    try{if(sessionStorage.getItem('lt-device-host')==='1')window.lifetimeDevice={onReady(){},read(){},calendar(){},diag(){return window.__ltDiag||''}}}catch{}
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
  // Temporary connection diagnostic (diag1): connection metadata only, no ticket,
  // location or health records. Remove together with the sheet line after diagnosis.
  let diagReason='waiting',diagMsgs=0,diagPortMsgs=0,diagHello=0,
    diagOrigin='-',diagSource='-',diagPorts='-',diagData='-';
  const diag=()=>'ver='+DIAG_VERSION+' ticket=1 wmsg='+diagMsgs+' origin='+diagOrigin+' src='+diagSource+
    ' ports='+diagPorts+' data='+diagData+' pmsg='+diagPortMsgs+' hello='+diagHello+' reason='+diagReason;
  try{Object.defineProperty(window,'__ltDiag',{get:diag,configurable:true})}catch{}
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
    },
    diag(){return diag()}
  });
  function clearPendingTimer(){if(pendingTimer){clearTimeout(pendingTimer);pendingTimer=null;}}
  function dropPending(){clearPendingTimer();if(pending){const old=pending;pending=null;old.close?.();}}
  function activate(candidate){
    if(pending!==candidate)return;
    clearPendingTimer();
    pending=null;
    if(port&&port!==candidate)port.close?.();
    port=candidate;
    diagHello=1;
    diagReason='ok';
    candidate.onmessage=e=>{
      diagPortMsgs++;
      if(port!==candidate)return;
      if(typeof e.data!=='string'||e.data.length>=100000){diagReason='bad_port_data';return;}
      if(e.data===hello){ready?.();return;}
      if(e.data==='')return;
      message?.(e.data);
    };
    ready?.();
  }
  window.addEventListener('message',event=>{
    // Temporary diagnostic: count and classify every window message before any filter.
    diagMsgs++;
    const origin=String(event.origin??'').slice(0,48).replace(/[\s\u0000-\u001f]/g,'_')||'-';
    diagOrigin=origin;
    diagSource=event.source?'1':'0';
    diagPorts=event.ports?.length||0;
    const data=event.data;
    diagData=typeof data==='string'?(data===''?'empty':data===hello?'hello':'str:'+data.length):typeof data;
    // Chrome's TWA first transfers a MessagePort in an empty window event.
    // The app's hello arrives afterwards on that port, not on the window.
    // Retain support for a hello accompanying the port in older clients/tests.
    if(!trusted.has(event.origin)){diagReason='origin_blocked:'+origin;return;}
    if(event.source){diagReason='source_nonzero';return;}
    if(event.ports?.length!==1){diagReason='ports_ne_1';return;}
    if(data!==''&&data!==hello){diagReason='bad_data';return;}
    const candidate=event.ports[0];
    if(!candidate){diagReason='no_port';return;}
    if(candidate===port||candidate===pending){diagReason='duplicate_port';return;}
    dropPending();
    pending=candidate;
    if(data===hello){activate(candidate);return;}
    diagReason='waiting_hello';
    // Wait for hello on the port. A native client may flush an empty frame on
    // the port before hello; ignore it instead of closing a valid channel.
    pendingTimer=setTimeout(()=>{
      if(pending!==candidate)return;
      pending=null;pendingTimer=null;candidate.close?.();
      diagReason='hello_timeout';
    },HELLO_TIMEOUT);
    candidate.onmessage=e=>{
      if(pending!==candidate)return;
      diagPortMsgs++;
      if(e.data===hello){activate(candidate);return;}
      if(e.data==='')return;
      clearPendingTimer();
      pending=null;candidate.close?.();
      diagReason='port_closed';
    };
  });
})();
