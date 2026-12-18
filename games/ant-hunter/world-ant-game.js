/* The ant hunt runs in its own page inside the arcade dialog, like the other
   standalone games: the arcade owns the frame, the game owns its canvas.
   A finished hunt submits its kill count as that round's monthly score, and the
   entrance asks the arcade for this month's leaderboard. */
(() => {
  'use strict';
  const runPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const MAX_SCORE = 200000;
  let active = null;
  window.OjjudaAntGame = {
    open({ owner = null, client = null, authorized = () => true, onRanking = null, onScore = null } = {}) {
      if (active) { active.dialog.focus(); return; }
      const previous = document.activeElement;
      const wasGaming = document.body.classList.contains('gaming');
      const dialog = document.createElement('dialog');
      dialog.className = 'tour-game-dialog ant-game-dialog';
      dialog.setAttribute('aria-label', '개미 사냥');
      dialog.innerHTML = '<header class="tour-game-header"><button type="button" class="arcade-return">← 오쭈다 오락실</button><span>개미 사냥 · 시즌 1~4</span></header><iframe title="개미 사냥" src="/games/ant-hunter/index.html?v=20261214-rank-loading1" allow="autoplay; fullscreen"></iframe>';
      const frame = dialog.querySelector('iframe');
      const records = new Map();
      let closed = false;
      let rankingRequest = null;
      let rankingReply = null;
      const current = () => active?.dialog === dialog && !closed;
      function send(message) {
        if (!current() || !frame.contentWindow) return;
        frame.contentWindow.postMessage({ source: 'ojjuda-world', ...message }, location.origin);
      }
      function close() {
        if (!current()) return;
        closed = true;
        active = null;
        rankingRequest?.controller.abort();
        window.removeEventListener('message', receive);
        dialog.close();
        dialog.remove();
        if (!wasGaming) document.body.classList.remove('gaming');
        if (previous?.isConnected) previous.focus({ preventScroll: true });
      }
      function startRanking() {
        const controller = new AbortController();
        let timer;
        const deadline = new Promise(resolve => {
          const cancelled = () => resolve({ error: true });
          controller.signal.addEventListener('abort', cancelled, { once: true });
          timer = setTimeout(() => controller.abort(), 4300);
        });
        const result = Promise.resolve().then(() => {
          if (!current() || controller.signal.aborted || !authorized()) return null;
          return onRanking(controller.signal);
        }).then(rows => Array.isArray(rows) ? { rows: rows.slice(0, 10) } : { error: true })
          .catch(() => ({ error: true }));
        return { controller, promise: Promise.race([result, deadline]).finally(() => clearTimeout(timer)) };
      }
      async function ranking(requestId) {
        if (!owner || !authorized() || typeof onRanking !== 'function') return;
        if (requestId !== undefined && !Number.isSafeInteger(requestId)) return;
        const request = rankingRequest ||= startRanking();
        const reply = rankingReply = {};
        const response = await request.promise;
        if (rankingReply !== reply) return;
        rankingRequest = null;
        if (authorized()) send({ type: 'ojjuda-ant-ranking', requestId, ...response });
      }
      async function record(message) {
        const { runId } = message;
        const score = message.score;
        const finished = Date.parse(message.finishedAt ?? '');
        if (window.OjjudaAdminPreview?.isEnabled?.() === true) {
          send({ type: 'ojjuda-ant-record', runId, ok: false, preview: true });
          return;
        }
        if (!runPattern.test(String(runId || '')) || !Number.isSafeInteger(score) || score < 0 || score > MAX_SCORE || !Number.isFinite(finished)) return;
        let pending = records.get(runId);
        if (pending && pending.score !== score) return;
        if (!pending) {
          pending = { score, promise: Promise.resolve().then(async () => {
            if (!current() || !authorized() || typeof onScore !== 'function') return { ok: false };
            return onScore(score, runId, finished);
          }).catch(() => ({ ok: false })) };
          records.set(runId, pending);
          if (records.size > 100) records.delete(records.keys().next().value);
        }
        const result = await pending.promise;
        send({ type: 'ojjuda-ant-record', runId, ok: result?.ok === true });
      }
      function receive(event) {
        if (event.origin !== location.origin || event.source !== frame.contentWindow || !current()) return;
        const message = event.data;
        if (message?.source !== 'ojjuda-ant-hunter') return;
        if (message.type === 'ojjuda-game-ready') {
          send({ type: 'ojjuda-ant-init', owner: owner || 'guest', ranking: !!owner });
        }
        if (message.type === 'ojjuda-game-exit') close();
        if (message.type === 'ojjuda-game-finished' && !owner) window.OjjudaGuestAccess?.finished?.();
        if (message.type === 'ojjuda-game-result') void record(message);
        if (message.type === 'ojjuda-game-ranking') void ranking(message.requestId);
      }
      active = { dialog, close };
      window.addEventListener('message', receive);
      if (owner && authorized() && typeof onRanking === 'function') rankingRequest = startRanking();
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
