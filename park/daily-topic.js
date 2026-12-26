(() => {
  'use strict';
  const root = document.getElementById('park-topic');
  if (!root || typeof openComposer !== 'function') return;

  const question = document.getElementById('park-topic-question');
  const source = document.getElementById('park-topic-source');
  const write = document.getElementById('park-topic-write');
  const prompt = document.getElementById('park-topic-prompt');
  const dialog = document.getElementById('composer-backdrop');
  const input = document.getElementById('compose-text');
  const defaultPlaceholder = input.placeholder;
  const questions = [
    '오늘 점심엔 뭘 드셨나요?', '요즘 자주 듣는 노래가 있나요?',
    '친구에게 추천하고 싶은 카페가 있나요?', '요즘 어떤 고민을 하고 있나요?',
    '요즘 푹 빠진 취미가 있나요?', '주말에 가볍게 걷기 좋은 곳은 어디예요?',
    '오늘 가장 많이 웃었던 순간은 언제였나요?', '어릴 적 가장 좋아한 간식은 뭐였나요?',
    '하루를 기분 좋게 시작하는 방법이 있나요?', '최근에 본 영화 중 어떤 장면이 기억에 남나요?',
    '시간이 한 시간 더 생긴다면 뭘 하고 싶으세요?', '요즘 자주 해 먹는 요리는 뭐예요?',
    '다시 가 보고 싶은 여행지는 어디인가요?', '오늘 누구에게 고맙다는 말을 전하고 싶나요?',
    '요즘 눈에 띈 동네 풍경이 있나요?', '작지만 오래 지켜 온 습관이 있나요?',
    '오늘 어떤 말이 힘이 됐나요?', '요즘 새로 배워 보고 싶은 게 있나요?',
    '비 오는 날엔 어떤 음식이 생각나세요?', '잠깐 쉬고 싶을 때 어떻게 쉬세요?',
    '요즘 읽은 책 중에 추천하고 싶은 책이 있나요?', '오래 간직하고 싶은 추억이 있나요?'
  ];
  const dayMs = 86400000;
  const koreanTime = () => Date.now() + 9 * 3600000;
  const dateKey = () => new Date(koreanTime()).toISOString().slice(0, 10);
  let shownDate = '', shownPeriod = '', nextCheck = 0, timer;
  const periodAt = () => { const h=new Date(koreanTime()).getUTCHours(); return h<11?'morning':h<16?'day':'evening'; };
  const context = date => ({'12-24':'크리스마스 이브, 오늘 어떤 순간을 기억하고 싶나요?','12-25':'크리스마스, 오늘 누구에게 안부를 전하고 싶나요?','12-31':'올해 가장 기억에 남는 일은 무엇인가요?','01-01':'새해에 가장 먼저 하고 싶은 일은 무엇인가요?'})[date.slice(5)];
  const fallback=(date,today,period)=>context(date)||(period==='morning'?['오늘 하루를 어떻게 시작하고 싶나요?','아침에 가장 기분 좋은 순간은 언제인가요?','오늘 기대되는 일은 무엇인가요?'][today%3]:period==='evening'?['오늘 하루 중 가장 기억에 남는 순간은 무엇인가요?','지금 가장 듣고 싶은 말은 무엇인가요?','오늘 저녁에는 어떻게 쉬고 싶나요?'][today%3]:questions[today%questions.length]);
  const validText = (s, max) => typeof s === 'string' && s.trim() && s.length <= max && !/[<>\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(s);

  // Only the reviewed, same-day record may replace the offline question.
  function newsLink(item, date) {
    if (item?.date !== date || !validText(item.question, 55) || !item.question.endsWith('?')
        || !validText(item.source, 18) || (item.topic && !validText(item.topic, 18))
        || typeof item.url !== 'string' || item.url.length > 500) return;
    const url = new URL(item.url);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname === '/') return;
    if (!/(^|\.)(korea\.kr|go\.kr|yna\.co\.kr|kbs\.co\.kr|imbc\.com|sbs\.co\.kr)$/.test(url.hostname)) return;
    if (/(^|\.)yna\.co\.kr$/.test(url.hostname) &&
        !url.pathname.startsWith('/view/AKR' + date.replaceAll('-', ''))) return;
    return url.href;
  }

  async function refresh() {
    clearTimeout(timer);
    if (document.hidden || (typeof parkViewVisible === 'function' && !parkViewVisible())) return;
    const date = dateKey();
    const today = Math.floor(koreanTime() / dayMs), period=periodAt();
    if (date !== shownDate || period !== shownPeriod) {
      shownDate = date; shownPeriod=period;
      nextCheck = 0;
      question.textContent = fallback(date,today,period);
      source.hidden = true;
      source.removeAttribute('href');
      source.removeAttribute('aria-label');
      source.removeAttribute('title');
      source.textContent = '';
      root.hidden = false;
    }
    const midnight = dayMs - koreanTime() % dayMs;
    const hour=new Date(koreanTime()).getUTCHours();
    const nextPeriod=period==='morning'?11:period==='day'?16:24;
    const periodDue=(nextPeriod-hour)*3600000-(koreanTime()%3600000);
    const due = !context(date) && Date.now() >= nextCheck && source.hidden;
    if (due) nextCheck = Date.now() + 3600000;
    timer = setTimeout(refresh, Math.min(midnight,periodDue, due ? nextCheck-Date.now() : source.hidden&&!context(date)?Math.max(1000,nextCheck-Date.now()):midnight) + 100);
    if (!due) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch('/park/daily-topic.json', {
        cache: 'no-cache', credentials: 'omit', redirect: 'error', signal: controller.signal
      });
      if (!response.ok) return;
      const item = await response.json();
      const href = newsLink(item, date);
      if (!href || date !== dateKey() || date !== shownDate || period!==periodAt() || period!==shownPeriod) return;
      // A news topic should not ask about a meal in the past (keep its reviewed source otherwise).
      if(period==='evening' && /점심|아침|오전/.test(item.question))return;
      question.textContent = item.question;
      const [, month, day] = date.split('-');
      source.href = href;
      const headline = (item.topic ? item.topic + ' · ' : '') + item.source;
      source.textContent = headline + ' ↗';
      source.title = headline + ' ' + Number(month) + '월 ' + Number(day) + '일';
      source.setAttribute('aria-label', source.title + ' 기사 새 창에서 보기');
      source.hidden = false;
    } catch {
      // The local question remains available without network or valid news.
    } finally { clearTimeout(timeout); }
  }

  // A single opt-in, text-only pause. Never put the body in the feed, history or storage.
  const pause = document.getElementById('park-topic-pause');
  const paused = document.getElementById('park-topic-paused');
  const resume = document.getElementById('park-topic-resume');
  const discard = document.getElementById('park-topic-delete');
  const epoch = () => typeof identityEpoch === 'undefined' ? 0 : identityEpoch;
  let held = null, activeRun = -1, opening = false;

  function forget() {
    held = null;
    paused.hidden = true;
  }
  function resetPrompt() {
    activeRun = -1;
    pause.hidden = prompt.hidden = true;
    prompt.textContent = '';
    input.placeholder = defaultPlaceholder;
    input.removeAttribute('aria-describedby');
  }
  function syncPause() {
    pause.hidden = prompt.hidden || !!held;
    pause.disabled = input.disabled || !input.value.trim() ||
      (typeof cardPhotoPreparing !== 'undefined' && (cardPhotoPreparing || !!cardPhotoBlob));
  }
  async function start(saved) {
    if (opening || !dialog.hidden || (saved && saved.owner !== epoch())) return;
    const selected = saved ? saved.question : question.textContent;
    const run = composerRun + 1, owner = epoch();
    opening = true;
    try {
      await openComposer('new');
      if (composerRun !== run || owner !== epoch() || dialog.hidden || input.value) return;
      if (saved && held !== saved) return;
      activeRun = run;
      prompt.textContent = selected;
      prompt.hidden = false;
      input.placeholder = '내 생각을 적어 보세요';
      input.setAttribute('aria-describedby', prompt.id);
      if (saved) {
        input.value = saved.body;
        input.setSelectionRange(saved.start, saved.end);
        forget();
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      syncPause();
      resizeComposerText();
    } finally { opening = false; }
  }
  write.addEventListener('click', () => start(null));
  resume.addEventListener('click', () => { if (held) start(held); });
  discard.addEventListener('click', () => {
    if (!opening && held && confirm('접어 둔 글을 지울까요?')) {
      forget();
      write.focus({ preventScroll: true });
    }
  });
  pause.addEventListener('click', () => {
    syncPause();
    if (pause.hidden || pause.disabled || dialog.hidden || activeRun !== composerRun || busy || draftLoading) return;
    if (!confirm('본문만 잠시 접어 둘까요? 사진과 꾸미기 설정은 유지되지 않아요. 새로고침하거나 오쭈다 마음을 나가면 글이 사라져요.')) return;
    const saved = { owner: epoch(), question: prompt.textContent, body: input.value,
      start: input.selectionStart, end: input.selectionEnd };
    closeComposer();
    if (!dialog.hidden || saved.owner !== epoch()) return;
    input.value = '';
    const tags = document.getElementById('compose-tags');
    if (tags) tags.value = '';
    held = saved;
    paused.hidden = false;
    resume.focus();
  });
  input.addEventListener('input', syncPause);
  new MutationObserver(syncPause).observe(input, { attributes:true, attributeFilter:['disabled'] });
  const removePhoto = document.getElementById('card-photo-remove');
  if (removePhoto) new MutationObserver(syncPause).observe(removePhoto, { attributes:true, attributeFilter:['hidden'] });
  new MutationObserver(() => {
    if (!prompt.hidden && (dialog.hidden || activeRun !== composerRun)) resetPrompt();
  }).observe(dialog, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('pagehide', forget);
  document.addEventListener('ojjuda:park-identity-change', () => { forget(); resetPrompt(); });

  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  document.addEventListener('ojjuda:park-view', refresh);
  refresh();
})();
