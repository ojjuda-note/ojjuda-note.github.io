// The URL fragment lives only until the first paint. It contains no health data.
(() => {
  if(window!==window.top || location.origin!=='https://ojjuda.kr' || !/^\/lifetime\/?$/.test(location.pathname))return;
  const tag=/^#lt-device-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.exec(location.hash);
  // Keep the entry to the native control panel on a reload, without persisting the ticket.
  if(!tag){
    try{if(sessionStorage.getItem('lt-device-host')==='1')window.lifetimeDevice={onReady(){},read(){},calendar(){}}}catch{}
    return;
  }
  try{sessionStorage.setItem('lt-device-host','1')}catch{}
  history.replaceState(history.state,'',location.pathname+location.search);
  const ticket=tag[1];
  let port,message,ready;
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
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.data!=='ojjuda-lifetime-device-v1'||event.ports?.length!==1||event.source)return;
    port?.close();
    port=event.ports[0];
    port.onmessage=e=>{if(typeof e.data==='string'&&e.data.length<100000)message?.(e.data)};
    ready?.();
  });
})();
