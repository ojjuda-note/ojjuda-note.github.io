const element = (tag, className = '', text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
};
const count = value => value.toLocaleString('ko-KR');

function sourceLink(label, value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    const link = element('a', '', label);
    link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer';
    return link;
  } catch { return null; }
}

function checkItems(data) {
  if (!Array.isArray(data?.items)) throw Error('invalid_assessments');
  const keys = new Set();
  for (const item of data.items) {
    const key = item?.id + ':' + item?.version;
    if (!item || typeof item.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(item.id)
      || !Number.isSafeInteger(item.version) || item.version < 1 || keys.has(key)
      || typeof item.title !== 'string' || typeof item.enabled !== 'boolean'
      || ![item.resultCount, item.sharedCount].every(value => Number.isSafeInteger(value) && value >= 0)
      || item.clinical === true && item.sharedCount !== 0
      || !Array.isArray(item.questions) || !Array.isArray(item.dimensions)) throw Error('invalid_assessment');
    keys.add(key);
  }
  return data.items;
}

export function mountAssessments({container, client, isCurrent = () => container.isConnected, getAdminId, onChanged}) {
  const root = element('section', 'pj-assessments');
  root.innerHTML = `
    <header class="pj-assessment-row"><h3>성향 검사</h3><button type="button" data-refresh>새로고침</button></header>
    <p>검사 내용과 출처, 저장·공개 건수를 확인해요. 회원 개인의 답변과 결과는 표시하지 않아요.</p>
    <p class="pj-assessment-note">운영을 중지하면 새 참여와 공개·추천 노출이 멈춰요. 이미 저장한 결과는 보존되며 본인은 계속 확인하거나 삭제할 수 있어요.</p>
    <p data-status role="status" aria-live="polite"></p>
    <p data-error role="alert"></p>
    <div data-list></div>`;
  container.replaceChildren(root);
  const list = root.querySelector('[data-list]');
  const status = root.querySelector('[data-status]');
  const errorBox = root.querySelector('[data-error]');
  const refreshButton = root.querySelector('[data-refresh]');
  let owner = getAdminId?.(), alive = true, generation = 0, loading = false, saving = false;
  let subscription = null;

  function invalidateAccount() {
    generation++; owner = null; loading = false; saving = false;
    if (!alive || !root.isConnected || !isCurrent()) return;
    list.replaceChildren(); errorBox.textContent = '';
    status.textContent = '관리자 계정으로 다시 열어 주세요.';
    syncBusy();
  }
  function active() {
    if (!alive || !root.isConnected || !isCurrent()) return false;
    if (!owner || getAdminId?.() !== owner) { invalidateAccount(); return false; }
    return true;
  }
  const valid = ticket => active() && ticket === generation;
  function syncBusy() {
    const busy = loading || saving;
    root.setAttribute('aria-busy', String(busy));
    refreshButton.disabled = !owner || busy;
    for (const button of list.querySelectorAll('[data-toggle]')) button.disabled = !owner || busy;
  }
  const errorMessage = error => ['42501', 'PGRST301', 'PGRST302'].includes(error?.code)
    ? '관리자 계정으로 다시 로그인해 주세요.'
    : ['22023', 'PT409'].includes(error?.code)
      ? '검사 정보가 바뀌었어요. 새로고침한 뒤 다시 시도해 주세요.'
      : '불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.';

  function questionsPreview(item) {
    const detail = element('details', 'pj-assessment-detail');
    detail.append(element('summary', '', `문항 미리보기 (${count(item.questions.length)}개)`));
    if (item.instructions) detail.append(element('p', '', item.instructions));
    if (item.timeframe) detail.append(element('p', 'pj-assessment-note', '응답 기준: ' + item.timeframe));
    if (Array.isArray(item.scale?.labels)) detail.append(element('p', 'pj-assessment-note', '응답: ' + item.scale.labels.join(' / ')));
    const questions = element('ol');
    const scored = new Set(item.dimensions.flatMap(dimension => (dimension.items || []).map(value => value.id)));
    for (const question of item.questions) {
      const row = element('li');
      row.append(element('p', '', question.text));
      if (question.original) row.append(element('small', '', '원문: ' + question.original));
      if (question.required === false || !scored.has(question.id)) {
        row.append(element('small', '', [question.required === false ? '선택 응답' : '',
          !scored.has(question.id) ? '점수에 포함하지 않음' : ''].filter(Boolean).join(' · ')));
      }
      if (Array.isArray(question.scale?.labels)) row.append(element('small', '', '응답: ' + question.scale.labels.join(' / ')));
      questions.append(row);
    }
    detail.append(questions);
    return detail;
  }

  function scoringPreview(item) {
    const detail = element('details', 'pj-assessment-detail');
    detail.append(element('summary', '', '채점·해석 기준'));
    const dimensions = element('ul');
    const questionNumbers = new Map(item.questions.map((question, index) => [question.id, index + 1]));
    for (const dimension of item.dimensions) {
      const row = element('li'), entries = Array.isArray(dimension.items) ? dimension.items : [];
      const numbers = entries.map(value => String(questionNumbers.get(value.id) ?? value.id)
        + (value.reverse ? ' (역채점)' : '') + (value.weight != null && value.weight !== 1 ? ' × ' + value.weight : ''));
      const method = dimension.method === 'mean' ? '평균' : dimension.method === 'sum' ? '합계' : dimension.method;
      row.append(element('strong', '', dimension.label), element('p', '', `문항 ${numbers.join(', ')}의 ${method}`));
      const transforms = [];
      if (dimension.offset != null && dimension.offset !== 0) transforms.push('보정값 ' + dimension.offset);
      if (dimension.multiplier != null && dimension.multiplier !== 1) transforms.push('배율 ' + dimension.multiplier);
      if (transforms.length) row.append(element('p', 'pj-assessment-note', transforms.join(' · ')));
      if (dimension.lowLabel || dimension.highLabel) row.append(element('p', '', `${dimension.lowLabel || '낮은 점수'} ↔ ${dimension.highLabel || '높은 점수'}`));
      if (dimension.lowDescription) row.append(element('p', 'pj-assessment-note', dimension.lowDescription));
      if (dimension.highDescription) row.append(element('p', 'pj-assessment-note', dimension.highDescription));
      dimensions.append(row);
    }
    detail.append(dimensions);
    if (Array.isArray(item.interpretation?.bands) && item.interpretation.bands.length) {
      const bands = element('ul');
      for (const band of item.interpretation.bands) {
        const dimension = item.dimensions.find(value => value.id === band.dimension);
        const row = element('li');
        row.append(element('strong', '', `${dimension ? dimension.label + ' · ' : ''}${band.min}–${band.max}: ${band.label}`));
        if (band.description) row.append(element('p', '', band.description));
        bands.append(row);
      }
      detail.append(bands);
    }
    if (item.interpretation?.note) detail.append(element('p', 'pj-assessment-note', item.interpretation.note));
    const link = sourceLink('채점·해석 원문', item.interpretation?.sourceUrl);
    if (link) detail.append(link);
    return detail;
  }

  function draw(items) {
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const card = element('article', 'pj-assessment-card');
      card.dataset.testId = item.id; card.dataset.version = String(item.version);
      const head = element('div', 'pj-assessment-row');
      head.append(element('h4', '', item.title));
      const state = element('span', 'pj-assessment-badge', item.enabled ? '운영 중' : '운영 중지');
      state.dataset.enabled = String(item.enabled); head.append(state);
      card.append(head, element('p', 'pj-assessment-note', [item.category, '버전 ' + item.version].filter(Boolean).join(' · ')));
      if (item.clinical) card.append(element('p', 'pj-assessment-private', '마음 건강 검사 · 항상 비공개 · 추천에 사용하지 않음'));
      else if (item.sensitive) card.append(element('p', 'pj-assessment-note', '민감한 내용이 포함된 검사'));
      if (item.description) card.append(element('p', '', item.description));
      card.append(element('p', 'pj-assessment-counts', `저장 결과 ${count(item.resultCount)}건 · 공개 결과 ${count(item.sharedCount)}건`));
      const sources = element('div', 'pj-assessment-source');
      sources.append(element('p', '', '출처: ' + (item.source?.name || '등록된 출처 없음')));
      if (item.source?.license) sources.append(element('p', 'pj-assessment-note', '사용 조건: ' + item.source.license));
      const links = element('div', 'pj-assessment-links');
      for (const [label, url] of [['문항 원문', item.source?.url], ['사용 허용 근거', item.source?.licenseUrl], ['채점·해석 원문', item.interpretation?.sourceUrl]]) {
        const link = sourceLink(label, url); if (link) links.append(link);
      }
      sources.append(links);
      if (item.source?.translationNote) sources.append(element('p', 'pj-assessment-note', item.source.translationNote));
      card.append(sources, questionsPreview(item), scoringPreview(item));
      const actions = element('div', 'pj-assessment-row');
      const toggle = element('button', '', item.enabled ? '운영 중지' : '운영 시작');
      toggle.type = 'button'; toggle.dataset.toggle = '';
      toggle.setAttribute('aria-label', `${item.title} 버전 ${item.version} ${toggle.textContent}`);
      toggle.addEventListener('click', () => { void setEnabled(item); });
      actions.append(toggle); card.append(actions); fragment.append(card);
    }
    list.replaceChildren(fragment);
  }

  async function load(notice = '') {
    if (!active()) return false;
    const ticket = ++generation;
    loading = true; errorBox.textContent = ''; status.textContent = '검사를 불러오는 중이에요.'; syncBusy();
    try {
      const {data, error} = await client.rpc('admin_pajang_assessments');
      if (!valid(ticket)) return false;
      if (error) throw error;
      const items = checkItems(data);
      draw(items);
      status.textContent = [notice, items.length ? `검사 ${count(items.length)}개 · 운영 중 ${count(items.filter(item => item.enabled).length)}개` : '등록된 검사가 없어요.'].filter(Boolean).join(' ');
      return true;
    } catch (error) {
      if (!valid(ticket)) return false;
      list.replaceChildren(); status.textContent = notice;
      errorBox.textContent = errorMessage(error);
      return false;
    } finally {
      if (valid(ticket)) { loading = false; syncBusy(); }
    }
  }

  async function setEnabled(item) {
    if (!active() || saving || loading) return;
    const enabled = !item.enabled, ticket = ++generation;
    saving = true; errorBox.textContent = ''; status.textContent = '운영 상태를 저장하고 있어요.'; syncBusy();
    let saved = false;
    try {
      const {data, error} = await client.rpc('admin_pajang_assessment_set_enabled', {
        p_test: item.id, p_version: item.version, p_enabled: enabled
      });
      if (!valid(ticket)) return;
      if (error) throw error;
      if (data?.testId !== item.id || data?.version !== item.version || data?.enabled !== enabled) throw Error('invalid_assessment_write');
      saved = true;
      try { Promise.resolve(onChanged?.()).catch(() => {}); } catch { /* The state was saved even if a host refresh fails. */ }
      await load(enabled ? '검사 운영을 시작했어요.' : '검사 운영을 중지했어요. 저장된 결과는 보존돼요.');
    } catch (error) {
      if (!valid(ticket)) return;
      status.textContent = '';
      errorBox.textContent = error?.code ? errorMessage(error) : '저장 결과를 확인하지 못했어요. 새로고침으로 현재 상태를 확인해 주세요.';
      // A lost response can follow a successful write; do not offer another toggle from stale data.
      list.replaceChildren();
    } finally {
      if (active()) { saving = false; syncBusy(); }
    }
    return saved;
  }

  const refresh = () => saving ? Promise.resolve(false) : load();
  refreshButton.addEventListener('click', () => { void refresh(); });
  subscription = client.auth?.onAuthStateChange((_event, session) => {
    if (alive && session?.user?.id !== owner) invalidateAccount();
  })?.data?.subscription;
  void refresh();
  return {
    refresh,
    canLeave: () => !alive || !saving,
    destroy() {
      if (!alive) return;
      alive = false; generation++; subscription?.unsubscribe(); root.remove();
    }
  };
}
