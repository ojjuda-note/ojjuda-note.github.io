import {
  ZODIAC_ANIMALS,
  STAR_SIGNS,
  todayInSeoul,
  addDays,
  isValidIsoDate,
  getZodiacByBirth,
  getStarSignByBirth,
  buildDailyFortune,
} from './engine.mjs?v=20261208-fortune9';
import {
  renderOverallGaugeSvg,
  renderCompassSvg,
  renderColorOrbSvg,
  renderNumbersSvg,
  renderTimeHourglassSvg,
  renderItemCharmSvg,
  renderZodiacMedallionSvg,
  renderConstellationSvg,
} from './visuals.mjs?v=20261208-fortune12';
import { FortunePayment, PRICE } from './payment.mjs?v=20261208-fortune12';

const ZODIAC_HANJA = {
  rat: '子', ox: '丑', tiger: '寅', rabbit: '卯', dragon: '辰', snake: '巳',
  horse: '午', sheep: '未', monkey: '申', rooster: '酉', dog: '戌', pig: '亥',
};
function formatSymbol(item, attrName) {
  if (attrName === 'zodiac') return ZODIAC_HANJA[item.id] || '✦';
  const raw = String(item.symbol || '').replace(/\uFE0F/g, '');
  return raw ? `${raw}\uFE0E` : '✦';
}

const PREFS_KEY = 'ojjuda-daily-fortune-prefs-v1';

const els = {
  swipeStage: document.getElementById('swipe-stage'),
  stageTrack: document.getElementById('stage-track'),
  stepTabsBox: document.querySelector('.step-tabs'),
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
  openBtn: document.getElementById('open-fortune-btn'),
  offerText: document.getElementById('fortune-offer'),
  walletBalance: document.getElementById('wallet-balance'),
  payStatus: document.getElementById('payment-status'),
  loginLink: document.getElementById('login-link'),
  stepTabs: [...document.querySelectorAll('.step-tab')],
  pages: [...document.querySelectorAll('.stage-card[data-page]')],
};

const payState = {
  ready: false,
  entitled: false,
  busy: false,
  expectedCharge: PRICE,
};

const billing = new FortunePayment({
  onAccountChange: () => { refreshPaymentStatus(); },
  onBalance: coins => {
    els.walletBalance.textContent = Number.isSafeInteger(coins) ? `보유 ${coins.toLocaleString('ko-KR')} ZU` : '';
  },
});

async function refreshPaymentStatus() {
  payState.busy = true;
  updatePayUi();
  try {
    const res = await billing.status(todayInSeoul());
    payState.ready = true;
    payState.entitled = Boolean(res.entitlement);
    payState.expectedCharge = payState.entitled ? 0 : PRICE;
    els.loginLink.hidden = true;
    els.payStatus.textContent = payState.entitled
      ? '오늘의 운세 이용권을 사용 중이에요. 24시간 동안 자유롭게 볼 수 있어요.'
      : '하루 10 ZU로 오늘의 운세를 24시간 동안 모두 볼 수 있어요.';
  } catch (err) {
    payState.ready = false;
    payState.entitled = false;
    payState.expectedCharge = PRICE;
    const needLogin = err.code === 'not_signed_in' || err.code === 'member_required';
    els.loginLink.hidden = !needLogin;
    els.payStatus.textContent = err.message;
  } finally {
    payState.busy = false;
    updatePayUi();
  }
}

function updatePayUi() {
  if (!els.openBtn) return;
  els.offerText.textContent = payState.entitled ? '이용 중 · 0 ZU' : `${PRICE} ZU · 하루 이용권`;
  els.openBtn.disabled = payState.busy || !payState.ready;
  els.openBtn.textContent = payState.busy
    ? '확인 중…'
    : payState.entitled
      ? '이어서 보기 · 0 ZU →'
      : `${PRICE} ZU로 운세 보기 →`;
}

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

const STEP_SLOT_WIDTH = 116;

function applyTrackTransform(stepNum, dragPx = 0) {
  if (!els.stageTrack) return;
  const pct = -(stepNum - 1) * 100;
  els.stageTrack.style.transform = dragPx
    ? `translate3d(calc(${pct}% + ${dragPx}px), 0, 0)`
    : `translate3d(${pct}%, 0, 0)`;
}

function setStep(nextStep, { scrollTop = true } = {}) {
  const requested = Math.min(8, Math.max(1, Number(nextStep) || 1));
  if (requested > 1 && !payState.entitled) {
    applyTrackTransform(state.step, 0);
    showToast('10 ZU 이용권을 연 뒤 볼 수 있어요');
    return;
  }
  const stepNum = requested;
  state.step = stepNum;
  for (const tab of els.stepTabs) {
    tab.setAttribute('aria-selected', String(Number(tab.dataset.step) === stepNum));
  }
  applyTrackTransform(stepNum, 0);
  if (els.stepTabsBox) {
    const targetLeft = (stepNum - 1) * STEP_SLOT_WIDTH;
    if (Math.abs(els.stepTabsBox.scrollLeft - targetLeft) > 2) {
      els.stepTabsBox.dataset.programmatic = '1';
      els.stepTabsBox.scrollTo({ left: targetLeft, behavior: 'smooth' });
      clearTimeout(els.stepTabsBox._progTimer);
      els.stepTabsBox._progTimer = setTimeout(() => { delete els.stepTabsBox.dataset.programmatic; }, 320);
    }
  }
  if (scrollTop) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

const WHEEL_ITEM_HEIGHT = 40;

function buildWheelDom(container, items, attrName) {
  container.innerHTML = [
    '<div class="wheel-pad" aria-hidden="true"></div>',
    ...items.map(item => `
      <button type="button" class="wheel-item" role="option" data-${attrName}="${item.id}" aria-selected="false">
        <span class="wheel-glyph" aria-hidden="true">${formatSymbol(item, attrName)}</span>
        <span class="wheel-name">${item.name}</span>
      </button>
    `),
    '<div class="wheel-pad" aria-hidden="true"></div>',
  ].join('');
}

function syncWheelHighlight(container, items, selectedId, attrName, scrollBehavior = 'auto') {
  const idx = Math.max(0, items.findIndex(x => x.id === selectedId));
  for (const btn of container.querySelectorAll('.wheel-item')) {
    const active = btn.dataset[attrName] === selectedId;
    btn.classList.toggle('is-selected', active);
    btn.setAttribute('aria-selected', String(active));
  }
  const targetTop = idx * WHEEL_ITEM_HEIGHT;
  if (Math.abs(container.scrollTop - targetTop) > 2) {
    container.dataset.programmatic = '1';
    container.scrollTo({ top: targetTop, behavior: scrollBehavior });
    clearTimeout(container._progTimer);
    container._progTimer = setTimeout(() => { delete container.dataset.programmatic; }, 320);
  }
}

let wheelsReady = false;
function renderChips() {
  if (!wheelsReady) {
    buildWheelDom(els.zodiacGrid, ZODIAC_ANIMALS, 'zodiac');
    buildWheelDom(els.starGrid, STAR_SIGNS, 'star');
    wheelsReady = true;
  }
  syncWheelHighlight(els.zodiacGrid, ZODIAC_ANIMALS, state.zodiacId, 'zodiac', 'smooth');
  syncWheelHighlight(els.starGrid, STAR_SIGNS, state.starSignId, 'star', 'smooth');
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
    <span class="pill"><i aria-hidden="true">${formatSymbol(fortune.zodiac, 'zodiac')}</i> ${fortune.zodiac.name}</span>
    <span class="pill"><i aria-hidden="true">${formatSymbol(fortune.star, 'star')}</i> ${fortune.star.name}</span>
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
  els.zodiacTitle.textContent = `${formatSymbol(fortune.zodiac, 'zodiac')} ${fortune.zodiac.name}`;
  els.zodiacVisual.innerHTML = renderZodiacMedallionSvg(fortune.zodiac);
  els.zodiacBody.textContent = fortune.zodiacReading.summary;
  els.zodiacYears.innerHTML = fortune.zodiacReading.yearHints.map(item => `
    <div class="year-row"><strong>${item.year}년생</strong><span>${item.note}</span></div>
  `).join('');

  els.starMeta.textContent = `${dateText} · ${fortune.star.range}`;
  els.starTitle.textContent = `${formatSymbol(fortune.star, 'star')} ${fortune.star.name}`;
  els.starVisual.innerHTML = renderConstellationSvg(fortune.star);
  els.starBody.textContent = fortune.starReading.summary;
  els.starMatch.innerHTML = `<span>오늘 잘 맞는 별자리</span><strong>${formatSymbol(fortune.starReading.matchStar, 'star')} ${fortune.starReading.matchStar.name}</strong>`;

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
  if (els.openBtn) {
    els.openBtn.addEventListener('click', async () => {
      if (payState.busy) return;
      if (payState.entitled) {
        setStep(2);
        return;
      }
      payState.busy = true;
      updatePayUi();
      try {
        await billing.buy(todayInSeoul(), { expectedCharge: payState.expectedCharge });
        payState.entitled = true;
        payState.expectedCharge = 0;
        els.payStatus.textContent = '10 ZU를 사용했어요. 24시간 동안 자유롭게 볼 수 있어요.';
        setStep(2);
      } catch (err) {
        showToast(err.message);
        els.payStatus.textContent = err.message;
        await refreshPaymentStatus();
      } finally {
        payState.busy = false;
        updatePayUi();
      }
    });
  }

  for (const tab of els.stepTabs) {
    tab.addEventListener('click', () => setStep(tab.dataset.step));
  }
  document.addEventListener('click', event => {
    const arrowBtn = event.target.closest('[data-step-arrow]');
    if (arrowBtn) {
      const delta = Number(arrowBtn.dataset.stepArrow) || 0;
      const next = ((state.step - 1 + delta + 8) % 8) + 1;
      setStep(next, { scrollTop: false });
      return;
    }
    const goBtn = event.target.closest('[data-go]');
    if (goBtn) setStep(goBtn.dataset.go);
  });

  if (els.stepTabsBox) {
    let tabScrollTimer = null;
    els.stepTabsBox.addEventListener('scroll', () => {
      if (els.stepTabsBox.dataset.programmatic === '1') return;
      clearTimeout(tabScrollTimer);
      tabScrollTimer = setTimeout(() => {
        const idx = Math.max(0, Math.min(7, Math.round(els.stepTabsBox.scrollLeft / STEP_SLOT_WIDTH)));
        const nextStep = idx + 1;
        if (nextStep !== state.step) {
          setStep(nextStep, { scrollTop: false });
        }
      }, 90);
    }, { passive: true });
  }

  if (els.swipeStage && els.stageTrack) {
    let sx = 0;
    let sy = 0;
    let startTime = 0;
    let mode = ''; // '' | 'h' | 'v'
    let lastDx = 0;

    els.swipeStage.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) return;
      if (e.target.closest('.step-slot-bar, input, select, textarea')) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      startTime = Date.now();
      mode = '';
      lastDx = 0;
    }, { passive: true });

    els.swipeStage.addEventListener('touchmove', e => {
      if (!startTime || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      if (!mode) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        mode = Math.abs(dx) > Math.abs(dy) * 1.1 ? 'h' : 'v';
        if (mode === 'h') els.stageTrack.classList.add('is-dragging');
      }
      if (mode !== 'h') return;
      e.preventDefault();
      const blocked =
        (dx > 0 && state.step === 1) ||
        (dx < 0 && state.step === 8) ||
        (dx < 0 && state.step === 1 && !payState.entitled);
      lastDx = blocked ? dx * 0.24 : dx;
      applyTrackTransform(state.step, lastDx);
    }, { passive: false });

    const finishDrag = () => {
      if (!startTime) return;
      const wasH = mode === 'h';
      const elapsed = Math.max(1, Date.now() - startTime);
      startTime = 0;
      mode = '';
      els.stageTrack.classList.remove('is-dragging');
      if (!wasH) return;
      const width = els.swipeStage.clientWidth || 360;
      const velocity = Math.abs(lastDx) / elapsed;
      const shouldMove = Math.abs(lastDx) > width * 0.18 || (Math.abs(lastDx) > 36 && velocity > 0.35);
      if (shouldMove && lastDx < 0 && state.step < 8) {
        setStep(state.step + 1, { scrollTop: false });
      } else if (shouldMove && lastDx > 0 && state.step > 1) {
        setStep(state.step - 1, { scrollTop: false });
      } else {
        applyTrackTransform(state.step, 0);
      }
      lastDx = 0;
    };

    els.swipeStage.addEventListener('touchend', finishDrag, { passive: true });
    els.swipeStage.addEventListener('touchcancel', finishDrag, { passive: true });
  }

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

  function bindWheel(container, items, getId, setId, attrName) {
    let scrollTimer = null;
    container.addEventListener('scroll', () => {
      if (container.dataset.programmatic === '1') return;
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        const idx = Math.max(0, Math.min(items.length - 1, Math.round(container.scrollTop / WHEEL_ITEM_HEIGHT)));
        const nextId = items[idx].id;
        if (nextId !== getId()) {
          setId(nextId);
          savePrefs();
          renderFortune();
        }
      }, 90);
    }, { passive: true });

    container.addEventListener('click', event => {
      const btn = event.target.closest(`[data-${attrName}]`);
      if (!btn) return;
      setId(btn.dataset[attrName]);
      savePrefs();
      renderFortune();
    });
  }

  bindWheel(els.zodiacGrid, ZODIAC_ANIMALS, () => state.zodiacId, v => { state.zodiacId = v; }, 'zodiac');
  bindWheel(els.starGrid, STAR_SIGNS, () => state.starSignId, v => { state.starSignId = v; }, 'star');

  document.addEventListener('click', event => {
    const stepBtn = event.target.closest('[data-wheel-step]');
    if (!stepBtn) return;
    const [kind, deltaStr] = stepBtn.dataset.wheelStep.split(':');
    const delta = Number(deltaStr) || 0;
    if (kind === 'zodiac') {
      const cur = ZODIAC_ANIMALS.findIndex(z => z.id === state.zodiacId);
      const next = (cur + delta + ZODIAC_ANIMALS.length) % ZODIAC_ANIMALS.length;
      state.zodiacId = ZODIAC_ANIMALS[next].id;
    } else {
      const cur = STAR_SIGNS.findIndex(s => s.id === state.starSignId);
      const next = (cur + delta + STAR_SIGNS.length) % STAR_SIGNS.length;
      state.starSignId = STAR_SIGNS[next].id;
    }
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
refreshPaymentStatus();
