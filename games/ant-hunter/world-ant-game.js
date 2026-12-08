/* The ant hunt runs in its own page inside the arcade dialog, like the other
   standalone games: the arcade owns the frame, the game owns its canvas. */
(() => {
  'use strict';
  let active = null;
  window.OjjudaAntGame = {
    open({ owner = null, client = null, authorized = () => true } = {}) {
      if (active) { active.dialog.focus(); return; }
      const previous = document.activeElement;
      const wasGaming = document.body.classList.contains('gaming');
      const dialog = document.createElement('dialog');
      dialog.className = 'tour-game-dialog ant-game-dialog';
      dialog.setAttribute('aria-label', '개미 사냥');
      dialog.innerHTML = '<header class="tour-game-header"><button type="button" class="arcade-return">← 오쭈다 오락실</button><span>개미 사냥 · 시즌 1</span></header><iframe title="개미 사냥" src="/games/ant-hunter/index.html?v=20261209-ant10" allow="autoplay; fullscreen"></iframe>';
      const frame = dialog.querySelector('iframe');
      let ready = false;
      let closed = false;
      const current = () => active?.dialog === dialog && !closed;
      function send(message) {
        if (!current() || !frame.contentWindow) return;
        frame.contentWindow.postMessage({ source: 'ojjuda-world', ...message }, location.origin);
      }
      function close() {
        if (!current()) return;
        closed = true;
        active = null;
        window.removeEventListener('message', receive);
        dialog.close();
        dialog.remove();
        if (!wasGaming) document.body.classList.remove('gaming');
        if (previous?.isConnected) previous.focus({ preventScroll: true });
      }
      function receive(event) {
        if (event.origin !== location.origin || event.source !== frame.contentWindow || !current()) return;
        const message = event.data;
        if (message?.source !== 'ojjuda-ant-hunter') return;
        if (message.type === 'ojjuda-game-ready') {
          ready = true;
          send({ type: 'ojjuda-ant-init', owner: owner || 'guest' });
        }
        if (message.type === 'ojjuda-game-exit') close();
        if (message.type === 'ojjuda-game-finished' && !owner) window.OjjudaGuestAccess?.finished?.();
      }
      active = { dialog, close };
      window.addEventListener('message', receive);
      dialog.querySelector('button').addEventListener('click', close);
      dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
      document.body.append(dialog);
      document.body.classList.add('gaming');
      dialog.showModal();
      dialog.querySelector('button').focus({ preventScroll: true });
    },
    close() { active?.close(); }
  };
})();
