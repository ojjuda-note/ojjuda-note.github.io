// Only the outer page announces transitions. Never reload a draft or replay a submission.
(() => {
  if (window !== window.top || document.getElementById('ojjuda-connection')) return;
  const notice = document.createElement('div');
  notice.id = 'ojjuda-connection';
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-atomic', 'true');
  notice.style.cssText = `position:fixed;z-index:2147483646;pointer-events:none;
    top:calc(env(safe-area-inset-top,0px) + 12px);left:50%;transform:translateX(-50%);
    width:max-content;max-width:90vw;box-sizing:border-box;padding:10px 16px;
    background:#202632;color:white;border-radius:16px;font:500 14px/1.5 system-ui,sans-serif;
    text-align:center;word-break:keep-all;box-shadow:0 3px 14px #0003;opacity:0`;
  document.body.append(notice);
  let connected = true;
  let timer;
  function update() {
    const online = navigator.onLine !== false;
    if (connected === online) return;
    connected = online;
    clearTimeout(timer);
    notice.textContent = online ? '인터넷에 다시 연결됐어요.'
      : '인터넷 연결이 끊겼어요. 저장이나 전송이 안 될 수 있어요.';
    notice.style.opacity = '1';
    timer = setTimeout(() => {
      notice.style.opacity = '0';
      notice.textContent = '';
    }, online ? 3500 : 5500);
  }
  for (const event of ['online', 'offline', 'pageshow']) window.addEventListener(event, update);
  update();
})();
