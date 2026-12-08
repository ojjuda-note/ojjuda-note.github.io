import {
  ZODIAC_ANIMALS,
  STAR_SIGNS,
  todayInSeoul,
  addDays,
  isValidIsoDate,
  getZodiacByBirth,
  getStarSignByBirth,
  buildDailyFortune,
} from './engine.mjs?v=20261208-fortune6';
import {
  renderOverallGaugeSvg,
  renderCompassSvg,
  renderColorOrbSvg,
  renderNumbersSvg,
  renderTimeHourglassSvg,
  renderItemCharmSvg,
  renderZodiacMedallionSvg,
  renderConstellationSvg,
} from './visuals.mjs?v=20261208-fortune6';

const PREFS_KEY = 'ojjuda-daily-fortune-prefs-v1';

const els = {
  dateTexts: [...document.querySelectorAll('[data-date-text]')],
  birthInput: document.getElementById('birth-date'),
  targetInput: document.getElementById('target-date'),
  clearBirthBtn: document.getElementById('clear-birth'),
  zodiacGrid: document.getElementById('zodiac-chips'),
  starGrid: document.getElementById('star-chips'),
  prevDayBtn: document.getElementById('prev-day'),
  todayBtn: document.getElementById('today-btn'),
  nextDayBtn: document.getElementById('next-day'),
  p2Badges: document.getElementById('p2-badges'),
  p3Badges: document.getElementById('p3-badges'),
  p4Badges: document.getElementById('p4-badges'),
  p5Badges: document.getElementById('p5-badges'),
  p6Badges: document.getElementById('p6-badges'),
  overallScore: document.getElementById('overall-score'),
  headline: document.getElementById('fortune-headline'),
  scoreBars: document.getElementById('score-bars'),
  luckyNumColor: document.getElementById('lucky-num-color'),
  luckyDirTime: document.getElementById('lucky-dir-time'),
  luckyItemBox: document.getElementById('lucky-item-box'),
  zodiacTitle: document.getElementById('zodiac-card-title'),
  zodiacMeta: document.getElementById('zodiac-card-meta'),
  zodiacVisual: document.getElementById('zodiac-visual'),
  zodiacBody: document.getElementById('zodiac-card-body'),
  zodiacYears: document.getElementById('zodiac-year-list'),
  starTitle: document.getElementById('star-card-title'),
  starMeta: document.getElementById('star-card-meta'),
  starVisual: document.getElementById('star-visual'),
  starBody: document.getElementById('star-card-body'),
  starMatch: document.getElementById('star-match'),
  quoteText: document.getElementById('quote-text'),
  copyBtn: document.getElementById('copy-fortune'),
  toast: document.getElementById('status-toast'),
  stepTabs: [...document.querySelectorAll('.step-tab')],
  pages: [...document.querySelectorAll('.stage-card[data-page]')],
};

const state = {
  step: 1,
  birthDate: '',
  targetDate: todayInSeoul(),
  zodiacId: 'rat',
  starSignId: 'aquarius',
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      if (isValidIsoDate(parsed.birthDate)) state.birthDate = parsed.birthDate;
      if (ZODIAC_ANIMALS.some(z => z.id === parsed.zodiacId)) state.zodiacId = parsed.zodiacId;
      if (STAR_SIGNS.some(s => s.id === parsed.starSignId)) state.starSignId = parsed.starSignId;
    }
  } catch {
    // ignore storage errors
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      birthDate: state.birthDate,
      zodiacId: state.zodiacId,
      starSignId: state.starSignId,
    }));
  } catch {
    // ignore storage errors
  }
}

function showToast(msg) {
  if (!els.toast) return;
  els.toast.textContent = msg;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    els.toast.textContent = '';
  }, 2000);
}

function formatKoreanDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = ['일', '월', '화', '수', '목', '금', '토'][new Date(`${iso}T00:00:00Z`).getUTCDay()];
  return `${y}.${m}.${d} (${weekday})`;
}

function setStep(nextStep) {
  const stepNum = Math.min(5, Math.max(1, Number(nextStep) || 1));
  state.step = stepNum;
  for (const tab of els.stepTabs) {
    tab.setAttribute('aria-selected', String(Number(tab.dataset.step) === stepNum));
  }
  for (const page of els.pages) {
    page.hidden = Number(page.dataset.page) !== stepNum;
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderChips() {
  els.zodiacGrid.innerHTML = ZODIAC_ANIMALS.map(z => `
    <button type="button" class="chip-btn" data-zodiac="${z.id}" aria-pressed="${z.id === state.zodiacId}">
      <span aria-hidden="true">${z.emoji}</span><span>${z.name}</span>
    </button>
  `).join('');

  els.starGrid.innerHTML = STAR_SIGNS.map(s => `
    <button type="button" class="chip-btn" data-star="${s.id}" aria-pressed="${s.id === state.starSignId}">
      <span aria-hidden="true">${s.symbol}</span><span>${s.name}</span>
    </button>
  `).join('');
}

function renderFortune() {
  const fortune = buildDailyFortune(state);
  const isToday = fortune.date === todayInSeoul();
  const dateText = formatKoreanDate(fortune.date);

  els.birthInput.value = state.birthDate;
  els.targetInput.value = fortune.date;
  els.clearBirthBtn.hidden = !state.birthDate;
  els.todayBtn.classList.toggle('is-active', isToday);

  for (const node of els.dateTexts) {
    node.textContent = dateText;
  }

  const badgesHtml = `
    <span class="pill">${fortune.zodiac.emoji} ${fortune.zodiac.name}</span>
    <span class="pill">${fortune.star.symbol} ${fortune.star.name}</span>
  `;
  els.p2Badges.innerHTML = badgesHtml;
  els.p3Badges.innerHTML = badgesHtml;
  els.p4Badges.innerHTML = badgesHtml;
  els.p5Badges.innerHTML = badgesHtml;
  els.p6Badges.innerHTML = badgesHtml;

  els.overallScore.innerHTML = renderOverallGaugeSvg(fortune.scores.overall);
  els.headline.textContent = fortune.headline;

  const categories = [
    { label: '애정운', value: fortune.scores.love },
    { label: '금전운', value: fortune.scores.money },
    { label: '건강운', value: fortune.scores.health },
    { label: '대인운', value: fortune.scores.social },
  ];
  els.scoreBars.innerHTML = categories.map(c => `
    <div class="score-item">
      <div class="score-item-head"><span>${c.label}</span><span>${c.value}</span></div>
      <div class="score-track"><div class="score-fill" style="width:${c.value}%"></div></div>
    </div>
  `).join('');

  const { numbers, direction, color, item, time } = fortune.lucky;
  els.luckyNumColor.innerHTML = `
    <article class="focus-item-card">
      <div class="focus-item-meta">
        <span class="lucky-label">행운의 숫자</span>
        <div class="lucky-value">${numbers[0]} · ${numbers[1]}</div>
        <p class="focus-item-desc">오늘 선택이나 번호를 고를 때 참고해 보세요.</p>
      </div>
      ${renderNumbersSvg(numbers)}
    </article>
    <article class="focus-item-card">
      <div class="focus-item-meta">
        <span class="lucky-label">행운의 색</span>
        <div class="lucky-value">${color.name}</div>
        <p class="focus-item-desc">${color.note}</p>
      </div>
      ${renderColorOrbSvg(color.hex)}
    </article>
  `;

  els.luckyDirTime.innerHTML = `
    <article class="focus-item-card">
      <div class="focus-item-meta">
        <span class="lucky-label">행운의 방향</span>
        <div class="lucky-value">${direction.name}</div>
        <p class="focus-item-desc">${direction.tip}</p>
      </div>
      ${renderCompassSvg(direction.name)}
    </article>
    <article class="focus-item-card">
      <div class="focus-item-meta">
        <span class="lucky-label">추천 시간</span>
        <div class="lucky-value">${time}</div>
        <p class="focus-item-desc">중요한 연락이나 결정은 이 시간대가 가장 좋아요.</p>
      </div>
      ${renderTimeHourglassSvg()}
    </article>
  `;

  els.luckyItemBox.innerHTML = `
    ${renderItemCharmSvg()}
    <span class="lucky-label">오늘의 행운 아이템</span>
    <div class="lucky-value" style="font-size:24px">${item}</div>
    <p class="focus-item-desc">가볍게 곁에 두면 하루의 기운이 한결 편안해져요.</p>
  `;

  els.zodiacMeta.textContent = `${dateText} · ${fortune.zodiac.branch}`;
  els.zodiacTitle.textContent = `${fortune.zodiac.emoji} ${fortune.zodiac.name}`;
  els.zodiacVisual.innerHTML = renderZodiacMedallionSvg(fortune.zodiac);
  els.zodiacBody.textContent = fortune.zodiacReading.summary;
  els.zodiacYears.innerHTML = fortune.zodiacReading.yearHints.map(item => `
    <div class="year-row"><strong>${item.year}년생</strong><span>${item.note}</span></div>
  `).join('');

  els.starMeta.textContent = `${dateText} · ${fortune.star.range}`;
  els.starTitle.textContent = `${fortune.star.symbol} ${fortune.star.name}`;
  els.starVisual.innerHTML = renderConstellationSvg(fortune.star);
  els.starBody.textContent = fortune.starReading.summary;
  els.starMatch.innerHTML = `<span>오늘 잘 맞는 별자리</span><strong>${fortune.starReading.matchStar.symbol} ${fortune.starReading.matchStar.name}</strong>`;

  els.quoteText.textContent = `“${fortune.quote}”`;
  els.copyBtn.dataset.copyText = [
    `[오쭈다 오늘의 운세] ${dateText}`,
    `${fortune.zodiac.emoji} ${fortune.zodiac.name} · ${fortune.star.symbol} ${fortune.star.name} (${fortune.scores.overall}점)`,
    fortune.headline,
    `• 숫자 ${numbers.join(', ')} · 방향 ${direction.name} · 색 ${color.name} · ${item}`,
    `• 띠별: ${fortune.zodiacReading.summary}`,
    `• 별자리: ${fortune.starReading.summary}`,
  ].join('\n');

  renderChips();
}

function bindEvents() {
  for (const tab of els.stepTabs) {
    tab.addEventListener('click', () => setStep(tab.dataset.step));
  }
  document.addEventListener('click', event => {
    const goBtn = event.target.closest('[data-go]');
    if (goBtn) setStep(goBtn.dataset.go);
  });

  els.birthInput.addEventListener('change', () => {
    const val = els.birthInput.value;
    if (isValidIsoDate(val)) {
      state.birthDate = val;
      state.zodiacId = getZodiacByBirth(val).id;
      state.starSignId = getStarSignByBirth(val).id;
      savePrefs();
      renderFortune();
    } else if (!val) {
      state.birthDate = '';
      savePrefs();
      renderFortune();
    }
  });

  els.clearBirthBtn.addEventListener('click', () => {
    state.birthDate = '';
    savePrefs();
    renderFortune();
  });

  els.targetInput.addEventListener('change', () => {
    if (isValidIsoDate(els.targetInput.value)) {
      state.targetDate = els.targetInput.value;
      renderFortune();
    }
  });

  els.prevDayBtn.addEventListener('click', () => {
    state.targetDate = addDays(state.targetDate, -1);
    renderFortune();
  });
  els.todayBtn.addEventListener('click', () => {
    state.targetDate = todayInSeoul();
    renderFortune();
  });
  els.nextDayBtn.addEventListener('click', () => {
    state.targetDate = addDays(state.targetDate, 1);
    renderFortune();
  });

  els.zodiacGrid.addEventListener('click', event => {
    const btn = event.target.closest('[data-zodiac]');
    if (!btn) return;
    state.zodiacId = btn.dataset.zodiac;
    savePrefs();
    renderFortune();
  });

  els.starGrid.addEventListener('click', event => {
    const btn = event.target.closest('[data-star]');
    if (!btn) return;
    state.starSignId = btn.dataset.star;
    savePrefs();
    renderFortune();
  });

  els.copyBtn.addEventListener('click', async () => {
    const text = els.copyBtn.dataset.copyText || '';
    try {
      await navigator.clipboard.writeText(text);
      showToast('복사했어요');
    } catch {
      showToast('복사하지 못했어요');
    }
  });
}

loadPrefs();
bindEvents();
renderFortune();
setStep(1);
