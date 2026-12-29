// 비로그인 첫 화면: 파장에 지금 올라온 질문을 그대로 보여 주고, 예시 답변 하나를
// 골랐을 때 "모두의 답변"에 어떻게 보이는지만 미리 보여 준다.
// 이 화면은 답변을 서버에 저장·전송하지 않고 위치도 묻지 않는다. 맛보기 선택은
// 이 탭의 방문 기록에만 남겨 가입창에서 돌아왔을 때 복원한다. 답변은 로그인한
// 회원만 실제로 올릴 수 있으므로, 마지막 안내는 푸터의 회원가입·로그인 링크로 잇는다.
const CHOICE_LIMIT = 3;
const POINTS = ['slate', 'sage', 'clay', 'amber'];
const LOAD_LIMIT = 4000;
const REFRESH_INTERVAL = 60000;
let activeLanding;

let dateFormatter;
function seoulClock(now = new Date()) {
  try {
    dateFormatter ??= new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', hourCycle: 'h23'
    });
    const parts = dateFormatter.formatToParts(now);
    const part = type => parts.find(item => item.type === type)?.value ?? '';
    return {
      day: `${part('year')}-${part('month')}-${part('day')}`,
      slot: Number(part('hour')) % 24 < 12 ? 'am' : 'pm'
    };
  } catch {
    const local = new Date(now.getTime() + 9 * 3600000);
    return { day: local.toISOString().slice(0, 10), slot: local.getUTCHours() < 12 ? 'am' : 'pm' };
  }
}

function readQuestion(value) {
  if (!value || typeof value !== 'object') return null;
  const prompt = (Array.isArray(value.q) ? value.q.filter(line => typeof line === 'string').join(' ')
    : typeof value.q === 'string' ? value.q : '').trim();
  if (!prompt) return null;
  const answers = [...new Set((Array.isArray(value.answers) ? value.answers : [])
    .filter(answer => typeof answer === 'string').map(answer => answer.trim()).filter(Boolean))];
  return { prompt, answers };
}

// An unavailable publication stays unavailable. Never replace it with a local
// rotating example that a visitor may already have seen as a real question.
async function loadPublishedQuestions(signal) {
  let timer, cancel;
  try {
    const { data, error } = await Promise.race([
      (async () => {
        const db = await window.OjjudaGetClient?.();
        if (signal.aborted) return { error: 'cancelled' };
        const query = db.rpc('pajang_public_question');
        return typeof query.abortSignal === 'function' ? query.abortSignal(signal) : query;
      })(),
      new Promise(resolve => {
        cancel = () => resolve({ error: 'cancelled' });
        timer = window.setTimeout(() => resolve({ error: 'timeout' }), LOAD_LIMIT);
        signal.addEventListener('abort', cancel, { once: true });
        if (signal.aborted) cancel();
      })
    ]);
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.day) || !['am', 'pm'].includes(data.slot)) return null;
    return { day: data.day, slot: data.slot, am: readQuestion(data.am), pm: readQuestion(data.pm) };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

function questionRows(published) {
  const rows = [];
  if (published[published.slot]) {
    rows.push({ label: '지금 질문', ...published[published.slot] });
  }
  if (published.slot === 'pm' && published.am) {
    rows.push({ label: '오늘 오전 질문', ...published.am });
  }
  return rows;
}

const windowKey = clock => `${clock.day}/${clock.slot}`;
function nextWindowAt(clock) {
  return Date.parse(`${clock.day}T${clock.slot === 'am' ? '12' : '00'}:00:00+09:00`)
    + (clock.slot === 'pm' ? 86400000 : 0);
}

function scrollOptions() {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return { block: 'nearest', behavior: reduce ? 'auto' : 'smooth' };
}

export async function startPublicLanding() {
  const invitation = document.querySelector('#gate > .pajang-invitation');
  if (!invitation || invitation.dataset.pajangLanding === 'on' || invitation.dataset.pajangNotice === 'on') return false;

  const start = invitation.querySelector('[data-pajang-taste="now"]');
  const list = invitation.querySelector('[data-pajang-question-list]');
  const questions = invitation.querySelector('[data-pajang-questions]');
  const title = invitation.querySelector('[data-pajang-questions-title]');
  const note = invitation.querySelector('[data-pajang-questions-note]');
  const panel = invitation.querySelector('[data-pajang-taste-panel]');
  const tag = invitation.querySelector('[data-pajang-taste-tag]');
  const questionText = invitation.querySelector('[data-pajang-taste-question]');
  const hint = invitation.querySelector('[data-pajang-taste-hint]');
  const choices = invitation.querySelector('[data-pajang-taste-choices]');
  const preview = invitation.querySelector('[data-pajang-preview]');
  const previewQuote = invitation.querySelector('[data-pajang-preview-quote]');
  const previewQuestion = invitation.querySelector('[data-pajang-preview-question]');
  if (!list || !questions || !panel || !choices) return false;
  activeLanding?.dispose();
  invitation.dataset.pajangLanding = 'on';

  let rows = [];
  let opened = -1;
  const seen = new Set();
  const nextQuestion = document.createElement('button');
  nextQuestion.type = 'button';
  nextQuestion.className = 'pajang-entry-choice';
  nextQuestion.hidden = true;
  nextQuestion.addEventListener('click', () => {
    const index = rows.findIndex((_,i) => !seen.has(i));
    if (index >= 0) openTaste(index);
  });
  panel.append(nextQuestion);
  let renderedWindow = '', fingerprint = '';
  let revision = 0, pending, timer, away = false, closed = false;
  const gate = invitation.parentElement;
  const live = () => !closed && invitation.isConnected && invitation.parentElement === gate
    && !gate.hidden && invitation.dataset.pajangNotice !== 'on';
  if (note) { note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite'); }

  function resetContent() {
    seen.clear(); nextQuestion.hidden = true;
    rows = []; opened = -1; renderedWindow = ''; fingerprint = '';
    list.replaceChildren(); choices.replaceChildren(); panel.hidden = true;
    if (questionText) questionText.textContent = '';
    if (preview) preview.hidden = true;
    if (previewQuote) previewQuote.textContent = '';
    if (previewQuestion) previewQuestion.textContent = '';
  }

  function startState(label, busy = false) {
    questions.setAttribute('aria-busy', String(busy));
    if (!start) return;
    start.disabled = busy;
    start.toggleAttribute('aria-busy', busy);
    if (busy) start.setAttribute('aria-busy', 'true');
    const copy = start.querySelector('span');
    if (copy) copy.textContent = label;
  }

  function showStatus(kind) {
    resetContent(); questions.hidden = false;
    if (title) title.textContent = '오늘의 질문';
    if (note) note.textContent = kind === 'loading' ? '오늘의 질문을 불러오고 있어요.'
      : kind === 'error' ? '질문을 불러오지 못했어요. 다시 불러와 주세요.'
      : '새 질문을 준비하고 있어요. 잠시 후 다시 확인해 주세요.';
    startState(kind === 'loading' ? '질문을 불러오는 중' : kind === 'error' ? '다시 불러오기' : '질문 다시 확인', kind === 'loading');
  }

  function currentWindow() {
    if (renderedWindow && renderedWindow === windowKey(seoulClock())) return true;
    void refresh();
    return false;
  }

  function rememberTaste() {
    try {
      const state = { ...window.history.state };
      const row = rows[opened];
      if (row) state.pajangPublicTaste = {
        window: renderedWindow, question: row.prompt, seen: [...seen].map(i=>rows[i]?.prompt).filter(Boolean),
        answer: choices.querySelector('[data-pajang-answer][aria-pressed="true"]')?.dataset.pajangAnswer || ''
      };
      else delete state.pajangPublicTaste;
      window.history.replaceState(state, '');
    } catch { /* Browsing still works when a webview disallows history state. */ }
  }

  function focusTaste() {
    const answer = choices.querySelector('[aria-pressed="true"]') || choices.querySelector('[data-pajang-answer]');
    const target = answer || panel.querySelector('[data-pajang-taste-close]');
    target?.focus({ preventScroll: true });
    // Keep the prompt and choices together. On a short screen prioritise the focused control.
    const bounds = panel.getBoundingClientRect();
    if (bounds.height > window.innerHeight) target?.scrollIntoView({ ...scrollOptions(), block: 'center' });
    else if (bounds.top < 0 || bounds.bottom > window.innerHeight) panel.scrollIntoView(scrollOptions());
  }

  function openTaste(index, focus = true) {
    if (!currentWindow()) return false;
    const row = rows[index];
    if (!row) return false;
    if (opened === index) {
      if (focus) focusTaste();
      return true;
    }
    opened = index;
    seen.add(index);
    nextQuestion.hidden = seen.size >= rows.length;
    nextQuestion.textContent = '안 본 질문 보기 · ' + (rows.length - seen.size) + '개 남음';
    panel.hidden = false;
    if (tag) {
      tag.textContent = row.label;
      tag.dataset.point = POINTS[index % POINTS.length];
    }
    if (questionText) questionText.textContent = row.prompt;
    if (hint) {
      hint.textContent = row.answers.length > CHOICE_LIMIT
        ? `예시 답변 ${row.answers.length}개 중 셋이에요. 회원은 직접 써서 답해요.`
        : '회원은 이 자리에 직접 써서 답할 수 있어요.';
    }
    choices.replaceChildren(...row.answers.slice(0, CHOICE_LIMIT).map(answer => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pajang-entry-choice';
      button.dataset.pajangAnswer = answer;
      button.setAttribute('aria-pressed', 'false');
      button.textContent = answer;
      return button;
    }));
    if (preview) preview.hidden = true;
    for (const button of list.querySelectorAll('[data-pajang-question]')) {
      button.toggleAttribute('data-open', button.dataset.pajangQuestion === String(index));
    }
    if (focus) focusTaste();
    rememberTaste();
    return true;
  }

  function closeTaste() {
    panel.hidden = true;
    for (const button of list.querySelectorAll('[data-pajang-question]')) button.removeAttribute('data-open');
    const button = list.querySelector(`[data-pajang-question="${opened}"]`);
    opened = -1;
    rememberTaste();
    button?.focus();
  }

  function showPreview(answer) {
    if (!preview || !currentWindow() || !rows[opened]?.answers.includes(answer)) return;
    preview.hidden = false;
    if (previewQuote) previewQuote.textContent = `“${answer}”`;
    if (previewQuestion) previewQuestion.textContent = `Q. ${rows[opened]?.prompt ?? ''}`;
    rememberTaste();
  }

  function click(event) {
    const target = event.target.closest('button');
    if (!target || !invitation.contains(target)) return;
    if (target.dataset.pajangQuestion !== undefined) {
      openTaste(Number(target.dataset.pajangQuestion));
      return;
    }
    if (target.dataset.pajangTaste === 'now') {
      if (!rows.length) void refresh();
      else if (!openTaste(opened >= 0 ? opened : 0)) questions.scrollIntoView(scrollOptions());
      return;
    }
    if (target.hasAttribute('data-pajang-taste-close')) {
      closeTaste();
      return;
    }
    if (target.dataset.pajangAnswer !== undefined) {
      for (const other of choices.querySelectorAll('[data-pajang-answer]')) {
        other.setAttribute('aria-pressed', String(other === target));
      }
      showPreview(target.dataset.pajangAnswer);
      if (preview && !preview.hidden) preview.scrollIntoView(scrollOptions());
      return;
    }
    if (target.hasAttribute('data-pajang-signup')) {
      // The footer link is the site's own account route, including any invitation code.
      invitation.querySelector('.pajang-invitation-footer .ojjuda-guest-account-signup')?.click();
    }
  }

  function renderPublished(published) {
    const nextFingerprint = JSON.stringify(published);
    const nextRows = questionRows(published);
    if (!nextRows.length) { showStatus('empty'); return; }
    if (fingerprint !== nextFingerprint) {
      resetContent();
      rows = nextRows;
      renderedWindow = windowKey(published); fingerprint = nextFingerprint;
      list.replaceChildren(...rows.map((row, index) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pajang-entry-question';
        button.dataset.pajangQuestion = String(index);
        button.dataset.point = POINTS[index % POINTS.length];
        const body = document.createElement('span');
        body.className = 'pajang-entry-question-body';
        const label = document.createElement('span');
        label.className = 'pajang-entry-question-label';
        label.textContent = row.label;
        const prompt = document.createElement('b');
        prompt.textContent = row.prompt;
        const meta = document.createElement('em');
        meta.textContent = row.answers.length ? `예시 답변 ${row.answers.length}개` : '';
        if (!meta.textContent) meta.hidden = true;
        body.append(label, prompt, meta);
        const arrow = document.createElement('i');
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '→';
        button.append(body, arrow);
        item.append(button);
        return item;
      }));
    }
    questions.hidden = false;
    if (title) title.textContent = '오늘의 질문';
    if (note) note.textContent = published[published.slot]
      ? '오쭈다 소개팅에 올라온 질문 그대로예요'
      : '지금 질문을 준비하고 있어요. 오늘 오전 질문을 먼저 볼 수 있어요.';
    startState(published[published.slot] ? '오늘의 질문 맛보기' : '오늘 오전 질문 보기');
    if (opened < 0) {
      const saved = window.history.state?.pajangPublicTaste;
      const index = saved?.window === renderedWindow
        ? rows.findIndex(row => row.prompt === saved.question) : -1;
      if (index >= 0) {
        if(Array.isArray(saved.seen)) rows.forEach((row,i)=>{
          if(saved.seen.includes(row.prompt))seen.add(i);
        });
        openTaste(index, false);
        const answer = [...choices.querySelectorAll('[data-pajang-answer]')]
          .find(button => button.dataset.pajangAnswer === saved.answer);
        if (answer) {
          answer.setAttribute('aria-pressed', 'true');
          showPreview(saved.answer);
        }
      } else if (saved) rememberTaste();
    }
  }

  function schedule() {
    window.clearTimeout(timer);
    if (!live() || away || document.hidden) return;
    const delay = Math.max(50, Math.min(REFRESH_INTERVAL, nextWindowAt(seoulClock()) - Date.now() + 50));
    timer = window.setTimeout(() => { timer = undefined; void refresh(); }, delay);
  }

  function refresh() {
    if (!live()) { dispose(); return Promise.resolve(false); }
    if (away || document.hidden) return Promise.resolve(false);
    const clock = seoulClock(), key = windowKey(clock);
    if (pending?.key === key) return pending.promise;
    window.clearTimeout(timer);
    pending?.controller.abort();
    const current = ++revision;
    const request = { key, controller: new AbortController(), promise: undefined };
    pending = request;
    // Remove an old window immediately, before the network can return. Same-window
    // background reads preserve an open taste and its selected sample answer.
    if (renderedWindow !== key) showStatus('loading');
    schedule();
    request.promise = (async () => {
      try {
        const published = await loadPublishedQuestions(request.controller.signal);
        if (!live() || current !== revision) return false;
        if (windowKey(seoulClock()) !== key) return refresh();
        if (!published || windowKey(published) !== key) showStatus('error');
        else renderPublished(published);
        return true;
      } finally {
        request.controller.abort();
        if (pending === request) { pending = undefined; schedule(); }
      }
    })();
    return request.promise;
  }

  function suspend() {
    ++revision; pending?.controller.abort(); pending = undefined;
    window.clearTimeout(timer); timer = undefined;
    showStatus('loading');
  }
  function visibility() {
    if (document.hidden) suspend();
    else void refresh();
  }
  function pagehide(event) {
    if (!event.persisted) { dispose(); return; }
    away = true; suspend();
  }
  function pageshow(event) {
    if (!away && !event.persisted) return;
    away = false; void refresh();
  }
  function online() { void refresh(); }
  function dispose() {
    if (closed) return;
    closed = true; ++revision; pending?.controller.abort(); pending = undefined;
    window.clearTimeout(timer); observer.disconnect();
    invitation.removeEventListener('click', click);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pagehide', pagehide);
    window.removeEventListener('pageshow', pageshow);
    window.removeEventListener('online', online);
    delete invitation.dataset.pajangLanding;
    if (activeLanding?.node === invitation) activeLanding = undefined;
  }
  const observer = new MutationObserver(() => { if (!live()) dispose(); });
  observer.observe(gate, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  observer.observe(invitation, { attributes: true, attributeFilter: ['data-pajang-notice'] });
  activeLanding = { node: invitation, dispose };
  invitation.addEventListener('click', click);
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', pagehide);
  window.addEventListener('pageshow', pageshow);
  window.addEventListener('online', online);
  showStatus('loading');
  await refresh();
  return true;
}
