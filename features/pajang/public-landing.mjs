// 비로그인 첫 화면: 파장에 지금 올라온 질문을 그대로 보여 주고, 예시 답변 하나를
// 골랐을 때 "모두의 답변"에 어떻게 보이는지만 미리 보여 준다.
// 이 화면은 아무것도 저장·전송하지 않고 위치도 묻지 않는다. 답변은 로그인한
// 회원만 실제로 올릴 수 있으므로, 마지막 안내는 푸터의 회원가입·로그인 링크로 잇는다.
import { themeFor } from './questions.mjs?v=20261120-question-copy1';

const CHOICE_LIMIT = 3;
const POINTS = ['slate', 'sage', 'clay', 'amber'];
const LOAD_LIMIT = 4000;

function seoulClock(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', hourCycle: 'h23'
    }).formatToParts(now);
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
  const prompt = (Array.isArray(value.q) ? value.q.join(' ') : String(value.q ?? '')).trim();
  if (!prompt) return null;
  const answers = [...new Set((Array.isArray(value.answers) ? value.answers : [])
    .filter(answer => typeof answer === 'string' && answer.trim()))].map(answer => answer.trim());
  return { prompt, answers };
}

// The published question is read with the public key only. A missing endpoint,
// an offline device or a slow network all fall back to the clearly labelled
// example instead of showing nothing or waiting on the gate.
async function loadPublishedQuestions() {
  try {
    const db = await window.OjjudaGetClient?.();
    const query = db.rpc('pajang_public_question');
    const { data, error } = await Promise.race([
      query,
      new Promise(resolve => setTimeout(() => resolve({ error: 'timeout' }), LOAD_LIMIT))
    ]);
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) return null;
    const am = readQuestion(data.am);
    const pm = readQuestion(data.pm);
    if (!am && !pm) return null;
    return { slot: data.slot === 'am' || data.slot === 'pm' ? data.slot : '', am, pm };
  } catch {
    return null;
  }
}

function questionRows(published, clock) {
  if (published) {
    const currentSlot = published.slot || clock.slot;
    const rows = [];
    if (published[currentSlot]) {
      rows.push({ label: '지금 질문', prompt: published[currentSlot].prompt, answers: published[currentSlot].answers });
    }
    if (currentSlot === 'pm' && published.am) {
      rows.push({ label: '오늘 오전 질문', prompt: published.am.prompt, answers: published.am.answers });
    }
    if (rows.length) return { rows, example: false };
  }
  const theme = themeFor(clock.day, clock.slot);
  return {
    rows: [{ label: '맛보기 질문', prompt: theme.q.join(' '), answers: [...theme.answers] }],
    example: true
  };
}

function scrollOptions() {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return { block: 'nearest', behavior: reduce ? 'auto' : 'smooth' };
}

export async function startPublicLanding() {
  const invitation = document.querySelector('#gate > .pajang-invitation');
  if (!invitation || invitation.dataset.pajangLanding === 'on' || invitation.dataset.pajangNotice === 'on') return false;
  invitation.dataset.pajangLanding = 'on';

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
  if (!list || !questions || !panel) return false;

  let rows = [];
  let opened = -1;

  function openTaste(index) {
    const row = rows[index];
    if (!row) return false;
    opened = index;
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
    if (panel.getBoundingClientRect().top > window.innerHeight) panel.scrollIntoView(scrollOptions());
    choices.querySelector('[data-pajang-answer]')?.focus({ preventScroll: true });
    return true;
  }

  function closeTaste() {
    panel.hidden = true;
    for (const button of list.querySelectorAll('[data-pajang-question]')) button.removeAttribute('data-open');
    const button = list.querySelector(`[data-pajang-question="${opened}"]`);
    opened = -1;
    button?.focus();
  }

  function showPreview(answer) {
    if (!preview) return;
    preview.hidden = false;
    if (previewQuote) previewQuote.textContent = `“${answer}”`;
    if (previewQuestion) previewQuestion.textContent = `Q. ${rows[opened]?.prompt ?? ''}`;
  }

  invitation.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.pajangQuestion !== undefined) {
      openTaste(Number(target.dataset.pajangQuestion));
      return;
    }
    if (target.dataset.pajangTaste === 'now') {
      if (!openTaste(opened >= 0 ? opened : 0)) questions.scrollIntoView(scrollOptions());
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
      return;
    }
    if (target.hasAttribute('data-pajang-signup')) {
      // The footer link is the site's own account route, including any invitation code.
      invitation.querySelector('.pajang-invitation-footer .ojjuda-guest-account-signup')?.click();
    }
  });

  if (start) {
    start.disabled = true;
    start.setAttribute('aria-busy', 'true');
  }
  const clock = seoulClock();
  const built = questionRows(await loadPublishedQuestions(), clock);
  rows = built.rows;

  if (built.example) {
    if (title) title.textContent = '질문 예시';
    if (note) note.textContent = '회원은 오늘의 질문에 바로 답해요';
  }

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
    meta.textContent = row.answers.length
      ? `예시 답변 ${row.answers.length}개 · 답하면 모두의 답변에 올라가요`
      : '답하면 모두의 답변에 올라가요';
    body.append(label, prompt, meta);
    const arrow = document.createElement('i');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';
    button.append(body, arrow);
    item.append(button);
    return item;
  }));
  questions.hidden = false;
  if (start) {
    start.disabled = false;
    start.removeAttribute('aria-busy');
  }
  return true;
}
