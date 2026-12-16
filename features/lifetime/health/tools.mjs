import {
  cycleInfo,
  M,
  shortDate,
  fmt,
  rows,
  saveEntry,
  id,
  pad,
} from './data.mjs?v=20261216-integrations1';
import { summarize, lengthLabel, timeInKorea, duration } from './route.mjs';
import { analyzeRoute, formatPace, overlaps, withRun } from './activity.mjs?v=1';
import {
  sleepLength,
  sleepPattern,
  mealSummary,
  portion,
  foods,
  previousWorkout,
  volume,
  validSet,
  medDays,
  medDue,
  alarmCalendar,
} from './journal.mjs?v=1';
import { Timer } from './vendor/easytimer.mjs?v=1';

const symptoms = ['아랫배 통증', '허리 통증', '두통', '피로', '붓기', '기분 변화', '여드름'];
const minLabel = (m) =>
  [m >= 60 ? Math.floor(m / 60) + '시간' : '', m % 60 ? (m % 60) + '분' : '']
    .filter(Boolean)
    .join(' ') || '0분';
const meter = (title, value) =>
  `<div><small>${title}</small><strong class="num">${value}</strong></div>`;
const printSet = (s) => (s.w ? fmt(s.w) + ' kg × ' : '') + s.r + '회';

export function healthTools({
  state,
  action,
  field,
  choose,
  numinput,
  safe,
  show,
  done,
  flash,
  ic,
  modal,
  routeList,
  nowTime,
  goTo,
}) {
  const $ = (sel) => modal.querySelector(sel);
  const selected = (k, d) => rows(state().x, k, d).at(-1);
  function routeAnalysis(sections, dt) {
    const r = analyzeRoute(sections);
    if (!r.ms) return '<p class="note">연속된 이동 지점이 쌓이면 속도와 구간을 표시해요.</p>';
    const entry = selected('workout', dt);
    const splits = r.splits
      .map(
        (s) =>
          `<div class="splitLine"><span>${s.index}구간</span><span>${lengthLabel(s.distanceM)}</span><b>${formatPace(s.paceSecPerKm)}</b></div>`,
      )
      .join('');
    return `<div class="lifeMore"><div class="lifeMeters">${meter('이동 평균', r.kmh.toFixed(1) + ' km/h')}${meter('평균 페이스', formatPace(r.pace))}${meter('이동 시간', duration(r.ms))}</div>
   <details class="detailsLife"><summary>1 km 구간별 페이스 · ${r.splits.length}개</summary><div class="splitList num">${splits}</div>
   <p class="note">이동 중 최고 ${r.peak.toFixed(1)} km/h · 정지하거나 신호가 끊긴 시간은 제외해요. 차량 이동도 포함될 수 있어요.</p></details>
   ${
     r.candidates.length
       ? `<h3>자동으로 찾은 운동</h3><p class="note">속도로 추정했어요. 직접 운동한 구간만 추가하세요.</p>${r.candidates
           .map(
             (c) =>
               `<div class="lifeLine"><span><b>${c.kind} · ${minLabel(c.minutes)}</b><small>${timeInKorea(c.start)} – ${timeInKorea(c.end)} · ${lengthLabel(c.meters)}</small></span>
     ${overlaps(entry, c) ? '<small>추가됨</small>' : action('runAdd:' + dt + ':' + c.start, '운동에 추가', 'soft tiny')}</div>`,
           )
           .join('')}`
       : '<p class="note">5분 이상 이어진 걷기나 달리기 구간을 자동으로 찾아요.</p>'
   }</div>`;
  }
  function addRun(dt, start) {
    const { x, current } = state();
    const c = analyzeRoute(summarize(routeList(dt)).sections).candidates.find((r) => r.start === +start);
    const record = selected('workout', dt) ?? { id: id(), d: dt, k: 'workout', v: 0, note: '' };
    const next = withRun(record, c);
    if (!next || dt > current) {
      flash('이미 추가했거나 기록할 수 없는 구간이에요.');
      return;
    }
    saveEntry(x, next);
    goTo(dt);
    done(c.kind + ' ' + c.minutes + '분을 더했어요. 이날 운동은 총 ' + next.v + '분이에요.');
  }
  const fields = (id, enabled, html) =>
    `<fieldset class="lifeFields" id="${id}" ${enabled ? '' : 'hidden disabled'}>${html}</fieldset>`;
  function sleepFields(i, amountFields) {
    const timed = !!i?.bed,
      clock = (label, key) =>
        field(label, `<input name="${key}" type="time" value="${safe(i?.[key])}" required>`);
    return (
      choose(
        'method',
        [
          ['length', '시간 직접 입력'],
          ['times', '취침 · 기상'],
        ],
        timed ? 'times' : 'length',
      ) +
      fields('asLength', !timed, amountFields) +
      fields(
        'asTimes',
        timed,
        `<div class="two">${clock('취침', 'bed')}${clock('기상', 'wake')}</div>
   <output class="lifeOutput" id="sleepLength"></output><p class="note">일어난 날짜에 기록해요. 취침이 기상보다 늦은 시각이면 전날에 잠든 것으로 계산해요.</p>`,
      )
    );
  }
  function sleepPanel() {
    const { day, x, range } = state(),
      p = sleepPattern(x, day, range);
    return `<section class="panel lifePanel"><div class="panelTitle"><h2>취침 패턴</h2><small>최근 ${range}일</small></div>
   ${
     p.nights.length
       ? `<div class="lifeMeters">${meter('취침 중앙값', p.typical)}${meter('규칙성', p.regularity === null ? '—' : p.regularity + '%')}${meter('기록한 날', p.nights.length + '일')}</div>
    <p class="note">${p.regularity === null ? '3일 이상 취침과 기상을 남기면 규칙성을 보여드려요.' : '취침 시각이 평소보다 30분 이내로 차이 난 날의 비율이에요.'}</p>
    ${p.nights
      .slice(0, 7)
      .map(
        (n) =>
          `<div class="nightRow num"><small>${shortDate(n.d)}</small><span>${n.bed} – ${n.wake}</span><i><em style="width:${Math.min(100, n.v / 7.2)}%"></em></i><b>${minLabel(n.v)}</b></div>`,
      )
      .join('')}`
       : '<p class="note">수면 기록에서 ‘취침 · 기상’을 골라 보세요. 잠드는 시각과 수면 시간을 비교할 수 있어요.</p>'
   }</section>`;
  }
  function cycleFields(i, showSymptoms = true) {
    const { x } = state(),
      p = cycleInfo(x);
    const chips = symptoms
      .map(
        (s) =>
          `<label><input type="checkbox" name="symptom" value="${s}" ${i?.symptoms?.includes(s) ? 'checked' : ''}><span>${s}</span></label>`,
      )
      .join('');
    return (
      (showSymptoms
        ? '<h3 class="lifeLabel">함께 기록할 증상</h3><div class="optgroup symptomList">' +
          chips +
          '</div>'
        : '') +
      numinput('평소 주기 (일)', 'cycle', x.cycle, 1, 365) +
      `<label class="checkrow"><input type="checkbox" name="useCycles" ${x.useCycles ? 'checked' : ''}>최근 시작일로 주기 계산</label>
   <p class="note">시작일 3개부터 최근 최대 6회 간격의 평균을 사용해요. 그전에는 평소 주기로 계산해요.${p.use ? ' 현재 평균은 ' + p.days + '일이에요.' : ''} 예상일은 참고용이며 피임이나 임신 판단에 사용할 수 없어요.</p>`
    );
  }
  function cycleBasis() {
    const s = cycleInfo(state().x);
    return s.use ? '최근 ' + s.count + '회 평균 ' + s.days + '일' : '평소 주기 ' + s.days + '일';
  }
  function mealFields(i) {
    const known = i?.fdc != null;
    return (
      field(
        '음식 이름 (선택)',
        `<input name="food" maxlength="48" autocomplete="off" value="${safe(i?.food)}" placeholder="예) 흰쌀밥, 달걀, 닭가슴살">`,
      ) +
      '<div class="foodQuick" id="matches"></div>' +
      choose(
        'basis',
        [
          ['grams', '무게로 계산'],
          ['manual', '열량 직접 입력'],
        ],
        known || !i ? 'grams' : 'manual',
      ) +
      fields(
        'byWeight',
        known || !i,
        numinput('먹은 양 (g)', 'grams', i?.grams || 100, 0.1, 10000, true) +
          `<output class="lifeOutput" id="calories"></output><p class="note">USDA 식품 자료 ${foods.length}종 기준 추정값입니다. 조리법과 제품에 따라 달라요.</p>`,
      ) +
      fields(
        'manualKcal',
        !known && i,
        field(
          '먹은 양의 열량 (kcal, 선택)',
          `<input name="kcal" type="number" min="0" max="100000" inputmode="numeric" value="${known ? '' : safe(i?.kcal)}" placeholder="포장지의 열량">`,
        ) + '<p class="note">열량을 비워 두면 식사 기록만 저장해요.</p>',
      )
    );
  }
  function meals() {
    const { x, day } = state(),
      s = mealSummary(x, day);
    if (!s.count) return '';
    const info = M.meal.items.filter((t) => s.byMeal[t] != null);
    return `<section class="panel lifePanel mealPanel"><div class="panelTitle"><h2>${ic('fork', 20)} 식사</h2>${action('log:meal', '음식 추가', 'soft tiny')}</div>
   <strong class="mealTotal num">${s.kcal == null ? '열량 미입력' : fmt(s.kcal) + ' kcal'}</strong>
   <div class="mealBar">${info.map((t) => `<i style="width:${(s.byMeal[t] * 100) / (s.kcal || 1)}%"></i>`).join('')}</div>
   <p class="note">${info.map((t) => t + ' ' + fmt(s.byMeal[t])).join(' · ')}${s.missing ? ' 열량 미입력 ' + s.missing + '건' : ''}</p></section>`;
  }
  function historyDetail(i) {
    let text = '';
    if (i.k === 'sleep' && i.bed) text = i.bed + ' 취침 · ' + i.wake + ' 기상';
    if (i.k === 'meal')
      text = [i.food, i.grams ? i.grams + ' g' : '', i.kcal != null ? fmt(i.kcal) + ' kcal' : '']
        .filter(Boolean)
        .join(' · ');
    if (i.k === 'cycle') text = i.symptoms?.join(' · ');
    if (i.k === 'workout')
      text = [
        i.sets?.length ? i.sets.length + '세트' : '',
        ...(i.routes || []).map((c) => c.kind + ' ' + c.minutes + '분'),
      ]
        .filter(Boolean)
        .join(' · ');
    return text ? '<small class="entryMore">' + safe(text) + '</small>' : '';
  }
  const rest = new Timer();
  let until = 0;
  function drawRest() {
    const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    if (until && !left) {
      until = 0;
      rest.stop();
      if (!document.hidden) {
        flash('휴식이 끝났어요.');
        if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(110);
      }
    }
    document.querySelectorAll('.restWatch').forEach((root) => {
      root.hidden = !left;
      root.querySelector('output').textContent = Math.floor(left / 60) + ':' + pad(left % 60);
    });
  }
  const watch =
    () => `<div class="restWatch" ${until > Date.now() ? '' : 'hidden'}><b>휴식 <output class="num"></output></b>
  ${action('moreRest', '+15초', 'soft tiny')}${action('endRest', '끝내기', 'soft tiny')}</div>`;
  rest.on('secondsUpdated', drawRest);
  rest.on('targetAchieved', drawRest);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) drawRest();
  });
  function startRest(seconds) {
    rest.stop();
    until = seconds ? Date.now() + seconds * 1000 : 0;
    if (seconds) rest.start({ countdown: true, startValues: { seconds: seconds + 1 } });
    drawRest();
  }
  const setRow = (s = {}) => `<div class="liftSet">
  <label>운동 이름<input name="exercise" list="liftNames" placeholder="스쿼트" required maxlength="36" value="${safe(s.name)}"></label>
  <label>kg<input type="number" inputmode="decimal" name="load" required step=".01" min="0" max="2000" value="${safe(s.w ?? 0)}"></label>
  <label>횟수<input type="number" inputmode="numeric" name="reps" required min="1" max="9999" value="${safe(s.r)}"></label>
  ${action('dropSet', ic('close', 16), 'ib', 'aria-label="세트 삭제"')}
  <small class="prior"></small>${action('setDone', '완료 · 휴식', 'soft tiny', 'aria-pressed="false"')}</div>`;
  function workoutFields(i, dt) {
    const prev = previousWorkout(state().x, dt);
    const names = [
      ...new Set([
        ...(prev?.sets || []).map((s) => s.name),
        '스쿼트',
        '벤치프레스',
        '데드리프트',
        '팔굽혀펴기',
        '런지',
        '숄더프레스',
        '턱걸이',
      ]),
    ];
    return `<div class="liftHead"><b>근력 운동</b><label>세트 후 휴식 <select name="rest" aria-label="세트 후 휴식">${[0, 30, 45, 60, 90, 120, 180].map((t) => `<option value="${t}" ${(i?.rest ?? 60) === t ? 'selected' : ''}>${t ? t + '초' : '끄기'}</option>`).join('')}</select></label></div>
   <datalist id="liftNames">${names.map((s) => `<option value="${safe(s)}"></option>`).join('')}</datalist>
   ${watch()}<div id="priorSets"></div>
   <div id="setList">${(i?.sets || []).map(setRow).join('')}</div>
   ${action('addSet', ic('plus', 16) + '세트 추가', 'soft wide addLift')}
   <p class="note">맨몸 운동은 0 kg으로 남기세요. 저장하면 입력한 세트를 모두 기록해요.</p>
   ${(i?.routes || []).map((r) => `<div class="lifeLine"><span>${safe(r.kind)} · ${r.minutes}분<small>${timeInKorea(r.start)} – ${timeInKorea(r.end)} · ${lengthLabel(r.meters)}</small></span>${action('removeRun:' + r.start, '빼기', 'soft tiny')}</div>`).join('')}`;
  }
  function priorInfo() {
    const { x } = state(),
      date = $('[name=d]').value;
    if (!date) return;
    const prev = previousWorkout(x, date);
    $('#priorSets').innerHTML = prev
      ? `<div class="lifeLine"><span><b>${shortDate(prev.d)} 운동 · ${prev.sets.length}세트</b><small>${safe([...new Set(prev.sets.map((s) => s.name))].slice(0, 3).join(', '))}</small></span>${action('copySets', '불러오기', 'soft tiny')}</div>`
      : '';
    const order = new Map();
    for (const row of $('#setList').children) {
      const name = row.querySelector('[name=exercise]').value.trim();
      const p = name && previousWorkout(x, date, name),
        idx = order.get(name) || 0;
      order.set(name, idx + 1);
      const s = p?.sets?.[idx];
      row.querySelector('.prior').textContent = idx + 1 + '세트' + (s ? ' · 이전 ' + printSet(s) : '');
    }
  }
  function readSet(row) {
    return {
      name: row.querySelector('[name=exercise]').value.trim(),
      w: +row.querySelector('[name=load]').value,
      r: +row.querySelector('[name=reps]').value,
    };
  }
  function setAction(cmd, button) {
    const list = $('#setList'),
      row = button.closest('.liftSet');
    if (!list) return;
    if (cmd === 'dropSet') row.remove();
    if (cmd === 'copySets') {
      const prev = previousWorkout(state().x, $('[name=d]').value);
      if (prev) list.insertAdjacentHTML('beforeend', prev.sets.map(setRow).join(''));
    }
    if (cmd === 'addSet') {
      const last = list.lastElementChild;
      list.insertAdjacentHTML('beforeend', setRow(last ? readSet(last) : {}));
      const next = list.lastElementChild.querySelector(last ? '[name=reps]' : '[name=exercise]');
      next.focus();
      next.select();
    }
    if (cmd === 'setDone') {
      const on = button.getAttribute('aria-pressed') !== 'true';
      if (on) {
        for (const node of row.querySelectorAll('input')) if (!node.reportValidity()) return;
        if (!validSet(readSet(row))) {
          row.querySelector('input').focus();
          return;
        }
      }
      button.setAttribute('aria-pressed', String(on));
      button.textContent = on ? '완료 취소' : '완료 · 휴식';
      startRest(on ? +$('[name=rest]').value : 0);
    }
    priorInfo();
  }
  function workoutPanel() {
    const { day, x } = state(),
      current = selected('workout', day),
      p = previousWorkout(x, day);
    const sets = current?.sets?.length ? current.sets : p?.sets;
    if (!sets?.length) return '';
    const total = volume(sets);
    return `<section class="panel lifePanel"><div class="panelTitle"><h2>${current?.sets?.length ? '근력 운동' : shortDate(p.d) + ' 이전 운동'}</h2><small>${sets.length}세트${total ? ' · 총 ' + fmt(total) + ' kg' : ''}</small></div>
   ${[...new Set(sets.map((s) => s.name))]
     .map(
       (name) =>
         `<div class="lifeLine"><span><b>${safe(name)}</b><small>${sets
           .filter((s) => s.name === name)
           .map(printSet)
           .join(' · ')}</small></span></div>`,
     )
     .join('')}</section>`;
  }
  function medicationLink() {
    return state().x.events.some((i) => i.k === 'med')
      ? action('meds', ic('pill', 18) + '복약 기록과 알림', 'soft wide medLink')
      : '';
  }
  function meds() {
    const { x, current } = state();
    const list = medDays(x, current),
      events = x.events.filter((i) => i.k === 'med');
    show(
      '복약 기록과 알림',
      `<div class="medSheet"><h3>지난 7일 · 오늘 포함</h3>
   <p class="note">총 ${list.length}건 중 ${list.filter((i) => i.checked).length}건 확인 · 표시 시각은 완료를 누른 때예요.</p>
   ${list
     .map(({ event: i, date, checked, time }) => {
       const late = date < current || i.tm <= nowTime();
       return `<div class="lifeLine"><span><b>${safe(i.title)}</b><small>${shortDate(date)} · ${i.tm}${time ? ' · ' + shortDate(new Date(time + 32400000).toISOString().slice(0, 10)) + ' ' + timeInKorea(time) + ' 확인' : ''}</small></span>
     ${action('mark:' + i.id + ':' + date, checked ? '확인 완료' : late ? '확인 전' : '예정', 'soft tiny', 'aria-pressed="' + checked + '"')}</div>`;
     })
     .join('')}
   <h3>휴대폰 달력에 알림 추가</h3>
   <p class="note">파일을 받아 달력에서 열고 저장하세요. 약 이름 없이 ‘복약 시간’과 일정만 담아요. 달력의 알림·동기화 설정이 적용되며, 이후 변경과 삭제는 달력에서도 따로 해야 해요.</p>
   ${events.map((i) => `<div class="lifeLine"><span><b>${safe(i.title)}</b><small>${shortDate(i.d)} · ${i.tm}${i.repeat ? '부터 매일' : ''}${i.until ? ' · ' + shortDate(i.until) + '까지' : ''}</small></span>${action('alarm:' + i.id, '알림 파일', 'soft tiny')}</div>`).join('')}
   </div>`,
    );
  }
  function exportAlarm(code) {
    const i = state().x.events.find((e) => e.id === code && e.k === 'med');
    if (!i) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([alarmCalendar(i)], { type: 'text/calendar;charset=utf-8' }));
    a.download = 'lifetime-reminder.ics';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function banner() {
    const { x, current } = state(),
      due = medDue(x, current, nowTime());
    return due.length
      ? action(
          'meds',
          ic('pill', 19) + '복약 일정 ' + due.length + '건 확인 전 · ' + due[0].tm + ' 〉',
          'medBanner soft wide',
        )
      : '';
  }
  function refreshBanner() {
    const root = document.getElementById('medNow');
    if (!root) return;
    const html = banner();
    if (root.dataset.last !== html) {
      root.innerHTML = html;
      root.dataset.last = html;
    }
  }
  function refresh(f, source) {
    if (f?.dataset.form !== 'entry') return;
    const toggle = (sel, on) => {
      const el = $(sel);
      el.disabled = el.hidden = !on;
    };
    if (f.dataset.k === 'sleep') {
      const timed = f.elements.method.value === 'times';
      toggle('#asTimes', timed);
      toggle('#asLength', !timed);
      f.elements.tm.disabled = f.elements.tm.closest('label').hidden = timed;
      const a = f.elements.bed.value,
        b = f.elements.wake.value;
      $('#sleepLength').textContent =
        a && b ? '수면 시간 ' + minLabel(sleepLength(a, b)) : '취침 · 기상 시각을 입력하세요.';
    }
    if (f.dataset.k === 'workout') {
      if (!source || ['d', 'exercise'].includes(source.name)) priorInfo();
      if (source?.closest('.liftSet')) {
        const b = source.closest('.liftSet').querySelector('[data-do=setDone]');
        b.setAttribute('aria-pressed', 'false');
        b.textContent = '완료 · 휴식';
      }
      drawRest();
    }
    if (f.dataset.k === 'meal') {
      const food = f.elements.food.value.trim(),
        g = +f.elements.grams.value;
      const manual = f.elements.basis.value === 'manual';
      toggle('#byWeight', !manual);
      toggle('#manualKcal', manual);
      const norm = (s) => s.replace(/\s/g, '').replace('계란', '달걀');
      const hits = foods.filter((i) => norm(i.name).includes(norm(food)));
      $('#matches').innerHTML =
        manual || hits.some((i) => i.name === food)
          ? ''
          : hits
              .slice(0, 6)
              .map((i) => action('food:' + i.id, safe(i.name), 'soft tiny'))
              .join('');
      const p = portion(food, g);
      $('#calories').textContent = p
        ? fmt(p.kcal) + ' kcal · 단백질 ' + +p.nutrients[1003].toFixed(1) + ' g'
        : !food
          ? '음식을 고르면 열량을 계산해요.'
          : hits.length
            ? '음식을 선택하고 양을 입력하세요.'
            : '목록에 없는 음식은 열량 직접 입력을 선택하세요.';
    }
  }
  function collect(f, q, old, warn) {
    const k = f.dataset.k;
    if (k === 'sleep') {
      if (q.method === 'times') {
        const v = sleepLength(q.bed, q.wake);
        if (!v) {
          warn('wake', '취침과 기상 시각을 다르게 입력하세요.');
          return null;
        }
        return { v, bed: q.bed, wake: q.wake, tm: q.wake };
      }
      const v = +q.h * 60 + +q.min;
      if (v > 1440) {
        warn('min', '하루 총 수면 시간은 24시간 이내로 입력해 주세요.');
        return null;
      }
      return { v };
    }
    if (k === 'meal') {
      const name = q.food.trim();
      if (q.basis === 'grams' && name) {
        const p = portion(name, +q.grams);
        if (!p) {
          warn('food', '목록에서 고르거나 열량 직접 입력을 선택하세요.');
          return null;
        }
        return p;
      }
      return { food: name, kcal: q.kcal ? +q.kcal : null };
    }
    if (k === 'cycle')
      return { symptoms: Array.from(f.querySelectorAll('[name=symptom]:checked'), (c) => c.value) };
    if (k === 'workout') {
      const sets = [];
      for (const row of $('#setList').children) {
        const s = readSet(row);
        if (!validSet(s)) {
          const n = row.querySelector('input');
          n.setCustomValidity('운동 이름, 무게, 횟수를 확인하세요.');
          n.reportValidity();
          return null;
        }
        sets.push(s);
      }
      const routes = (old?.routes || []).filter((r) => $(`[data-do="removeRun:${r.start}"]`));
      if (routes.length && q.d !== old.d) {
        warn('d', '경로와 함께 기록한 운동은 원래 날짜에 저장하세요.');
        return null;
      }
      if (routes.reduce((v, r) => v + r.minutes, 0) > +q.v) {
        warn('v', '하루 총 운동 시간에 추가한 경로 시간을 포함하세요.');
        return null;
      }
      return { sets, rest: +q.rest, routes };
    }
    return {};
  }
  function handle(cmd, b, c, btn) {
    switch (cmd) {
      case 'runAdd':
        addRun(b, c);
        break;
      case 'food': {
        const n = $('[name=food]');
        n.value = foods.find((i) => i.id === +b).name;
        n.setCustomValidity('');
        refresh(n.form);
        $('[name=grams]').select();
        break;
      }
      case 'copySets':
      case 'addSet':
      case 'dropSet':
      case 'setDone':
        setAction(cmd, btn);
        break;
      case 'removeRun': {
        const r = state()
            .x.entries.find((i) => i.id === $('form').dataset.id)
            ?.routes?.find((c) => c.start === +b),
          v = $('[name=v]');
        v.value = Math.max(0, +v.value - (r?.minutes || 0));
        v.setCustomValidity('');
        btn.closest('.lifeLine').remove();
        break;
      }
      case 'moreRest':
        startRest(Math.max(0, Math.ceil((until - Date.now()) / 1000)) + 15);
        break;
      case 'endRest':
        startRest(0);
        break;
      case 'meds':
        meds();
        break;
      case 'alarm':
        exportAlarm(b);
        break;
      default:
        return false;
    }
    return true;
  }
  const panel = (k) => (k === 'sleep' ? sleepPanel() : k === 'workout' ? workoutPanel() : '');
  return {
    routeAnalysis,
    cycleFields,
    cycleBasis,
    mealFields,
    meals,
    sleepFields,
    workoutFields,
    historyDetail,
    refresh,
    collect,
    handle,
    panel,
    medicationLink,
    meds,
    banner,
    refreshBanner,
    watch,
    drawRest,
    stop: () => startRest(0),
  };
}
