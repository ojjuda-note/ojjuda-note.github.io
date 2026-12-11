(() => {
  'use strict';

  const licensePath = '/features/focus/app/src/main/assets/licenses/';
  const types = ['photo', 'venue', 'campaign'];
  const imageHosts = ['thumb.wikimedia.org', 'upload.wikimedia.org'];
  const pageSize = 60;
  const dates = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short'
  });
  const el = id => document.getElementById(id);

  function wikiUrl(value, hosts) {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && hosts.includes(url.host) && !url.username && !url.password) {
        return url.href;
      }
    } catch {}
    return '';
  }

  function parseStudy(text, type) {
    const [header, ...lines] = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    const columns = header.split('\t');
    const indexes = ['author', 'title', 'genre', 'split', 'license', 'source', type === 'campaign' ? 'original' : 'thumbnail']
      .map(column => columns.indexOf(column));
    if (indexes.includes(-1)) throw new Error('Invalid study TSV headers');
    return lines.filter(line => line.trim()).map(line => {
      const values = line.split('\t');
      const [author, title, genre, split, license, source, image] = indexes.map(index => values[index] || '');
      return {type, author, title, genre, split, license,
        source: wikiUrl(source, ['commons.wikimedia.org']),
        image: wikiUrl(image, imageHosts)};
    });
  }

  function media(src, alt, lazy = false) {
    const frame = document.createElement('span');
    frame.className = 'study-media';
    if (!src) {
      frame.textContent = '원본 없음';
      return frame;
    }
    const img = document.createElement('img');
    img.alt = alt;
    if (lazy) img.loading = 'lazy';
    img.addEventListener('error', () => { frame.textContent = '원본 없음'; }, {once: true});
    frame.append(img);
    img.src = src;
    return frame;
  }

  function detailList(fields) {
    return fields.flatMap(([key, value]) => {
      const label = document.createElement('dt');
      const detail = document.createElement('dd');
      label.textContent = key;
      detail.textContent = value ?? '—';
      return [label, detail];
    });
  }

  function create({rpc, referenceFields, detailFields, kinds, scenes}) {
    const tabs = [el('tab-review'), el('tab-learned')];
    const panels = [el('review-panel'), el('learned-panel')];
    const [type, genre, split, search] = ['study-type', 'study-genre', 'study-split', 'study-search'].map(el);
    const count = el('study-count');
    const grid = el('study-grid');
    const dialog = el('study-dialog');
    const large = el('study-large');
    const details = el('study-details');
    const source = el('study-source');
    const approvedGrid = el('approved-grid');
    const approvedStatus = el('approved-status');
    const actions = el('study-actions');
    const showExcluded = el('study-show-excluded');
    let unlocked = false;
    let officialLoad;
    let rows = [];
    let page = 0;
    let approvedLoad;
    let approvedVersion = 0;
    let modalVersion = 0;
    const excluded = new Map();
    let exclusionError = false;
    const studyKey = row => row.type + '\n' + row.title;

    function open(title, fields, href = '') {
      el('study-title').textContent = title;
      details.replaceChildren(...detailList(fields));
      large.replaceChildren();
      source.hidden = !href;
      actions.hidden = true;
      actions.replaceChildren();
      if (href) source.href = href;
      else source.removeAttribute('href');
      dialog.showModal();
      return ++modalVersion;
    }

    function showOfficial(row) {
      open(row.title, [['작가', row.author], ['라이선스', row.license],
        ['구분', row.split], ['장르', row.genre]], row.source);
      large.append(media(row.image, row.title));
      const off = excluded.has(studyKey(row));
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.textContent = off ? '목록에 다시 표시' : '목록에서 제외';
      const hint = document.createElement('p');
      hint.className = 'meta';
      hint.textContent = '제외한 공식 사진은 관리자 목록에서 숨겨지고, 다음 앱 재학습·빌드에 반영 대상으로 기록돼요.';
      toggle.addEventListener('click', async () => {
        toggle.disabled = true;
        try {
          if (off) await rpc('study', 'admin_include', {p_type: row.type, p_name: row.title});
          else await rpc('study', 'admin_exclude', {p_type: row.type, p_name: row.title, p_author: row.author});
          await loadExclusions();
          dialog.close();
        } catch {
          toggle.disabled = false;
          hint.textContent = '제외 목록을 저장하지 못했어요. DB 업데이트를 확인해 주세요.';
        }
      });
      actions.replaceChildren(toggle, hint);
      actions.hidden = false;
    }

    function studyCard(row) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'study-card';
      if (excluded.has(studyKey(row))) button.classList.add('excluded');
      const caption = document.createElement('span');
      caption.className = 'study-caption';
      caption.textContent = row.title + (excluded.has(studyKey(row)) ? ' · 제외됨' : '');
      button.append(media(row.image, '', true), caption);
      button.addEventListener('click', () => showOfficial(row));
      return button;
    }

    function renderStudies() {
      const query = search.value.trim().toLocaleLowerCase('ko-KR');
      const filtered = rows.filter(row =>
        (showExcluded.checked || !excluded.has(studyKey(row))) &&
        (!type.value || row.type === type.value) && (!genre.value || row.genre === genre.value) &&
        (!split.value || row.split === split.value) &&
        (!query || [row.title, row.author].some(value => value.toLocaleLowerCase('ko-KR').includes(query)))
      );
      const start = page * pageSize;
      const shown = filtered.slice(start, start + pageSize);
      const pages = Math.ceil(filtered.length / pageSize);
      grid.replaceChildren(...shown.map(studyCard));
      const hidden = excluded.size && !showExcluded.checked ? ` · 제외 ${excluded.size}장` : '';
      count.textContent = shown.length
        ? `${filtered.length}장 중 ${start + 1}–${start + shown.length}번 · ${shown.length}장 표시${hidden}`
        : (exclusionError ? '제외 목록을 불러오지 못했어요. DB 업데이트를 확인해 주세요.'
          : `조건에 맞는 사진이 없어요.${hidden}`);
      el('study-pages').hidden = pages <= 1;
      el('study-page').textContent = `${page + 1} / ${pages}`;
      el('study-prev').disabled = page === 0;
      el('study-next').disabled = page + 1 >= pages;
    }

    async function loadExclusions() {
      try {
        const list = await rpc('study', 'admin_list');
        excluded.clear();
        for (const row of Array.isArray(list) ? list : []) excluded.set(row.type + '\n' + row.name, row);
        exclusionError = false;
      } catch {
        exclusionError = true;
      }
      if (rows.length) renderStudies();
    }

    async function loadStudies() {
      count.textContent = '공식 학습 사진을 불러오고 있어요.';
      try {
        await loadExclusions();
        rows = (await Promise.all(types.map(async type => {
          const response = await fetch(licensePath + type + '-study.tsv');
          if (!response.ok) throw new Error('Study TSV unavailable');
          return parseStudy(await response.text(), type);
        }))).flat();
        const genres = [...new Set(rows.map(row => row.genre).filter(Boolean))].sort();
        genre.replaceChildren(new Option('전체', ''), ...genres.map(value => new Option(value, value)));
        renderStudies();
      } catch {
        officialLoad = null;
        count.textContent = '공식 학습 사진을 불러오지 못했어요. 탭을 다시 열어 주세요.';
      }
    }

    function approvedFields(row) {
      const fields = [
        ['승인 일시', dates.format(new Date(row.decided_at))],
        ['접수 일시', dates.format(new Date(row.created_at))],
        ['등록 경로', row.source === 'admin' ? '관리자 등록' : '앱 승인']
      ];
      if (row.note) fields.push(['메모', row.note]);
      if (row.kind === 'reference') return fields.concat(referenceFields(row));
      return fields.concat([['장면', scenes[row.scene] || row.scene]], detailFields(row));
    }

    async function showApproved(row, label) {
      const version = open(label, approvedFields(row));
      if (!row.has_photo && !row.has_before) {
        large.textContent = '사진 없음';
        return;
      }
      large.textContent = '승인 사진을 불러오고 있어요.';
      try {
        const item = await rpc(row.kind, 'approved_photo', {p_request: row.id});
        if (!dialog.open || modalVersion !== version) return;
        const photos = row.kind === 'reference' ? [['참고 사진', item.photo]] : [['보정 전', item.before], ['보정 후', item.photo]];
        const gallery = document.createElement('div');
        if (photos.length > 1) gallery.className = 'pair';
        for (const [caption, jpeg] of photos) {
          if (!jpeg) continue;
          const figure = document.createElement('figure');
          const title = document.createElement('figcaption');
          title.textContent = caption;
          figure.append(title, media('data:image/jpeg;base64,' + jpeg, caption));
          gallery.append(figure);
        }
        if (gallery.childElementCount) large.replaceChildren(gallery);
        else large.textContent = '사진 없음';
      } catch {
        if (dialog.open && modalVersion === version) large.textContent = '승인 사진을 불러오지 못했어요.';
      }
    }

    function approvedCard(row) {
      const category = row.kind === 'reference' ? '참고 사진' : '수동 보정';
      const scene = (row.kind === 'reference' ? kinds : scenes)[row.scene] || row.scene;
      const label = category + ' · ' + scene;
      const item = document.createElement('div');
      item.className = 'approved-item';
      const button = document.createElement('button');
      button.className = 'approved-open';
      button.type = 'button';
      button.textContent = label + ' · ' + dates.format(new Date(row.decided_at));
      button.addEventListener('click', () => showApproved(row, label));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'approved-remove';
      remove.textContent = '삭제';
      remove.addEventListener('click', () => deleteApproved(row, label, remove));
      item.append(button, remove);
      return item;
    }

    async function deleteApproved(row, label, remove) {
      const note = row.kind === 'reference' && row.source === 'admin' ? ' 관리자가 등록한 학습 사진이에요.' : '';
      if (!window.confirm(label + '을(를) AI 학습에서 삭제할까요?\n삭제하면 학습 레시피에서 바로 빠지고 되돌릴 수 없어요.' + note)) return;
      remove.disabled = true;
      try {
        const result = await rpc(row.kind, 'admin_delete', {p_id: row.id});
        if (result?.deleted !== true) throw new Error('unexpected result');
        approvedStatus.textContent = label + '을(를) 삭제했어요. AI 학습에서도 빠졌어요.';
        invalidateApproved();
      } catch {
        remove.disabled = false;
        approvedStatus.textContent = '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.';
      }
    }

    async function loadApproved() {
      const version = approvedVersion;
      approvedStatus.textContent = '승인 사진을 불러오고 있어요.';
      const results = await Promise.allSettled(['reference', 'detail'].map(async kind =>
        (await rpc(kind, 'approved')).map(row => ({...row, kind}))
      ));
      if (version !== approvedVersion) return;
      const approved = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
      approved.sort((a, b) => Date.parse(b.decided_at) - Date.parse(a.decided_at) || a.id.localeCompare(b.id));
      approvedGrid.replaceChildren(...approved.map(approvedCard));
      const failures = results.filter(result => result.status === 'rejected');
      if (failures.length) {
        approvedLoad = null;
        approvedStatus.textContent = failures.some(({reason}) => ['PGRST202', '42883'].includes(reason?.code))
          ? 'DB 업데이트 적용 후 표시됩니다'
          : '승인 목록을 불러오지 못했어요. 탭을 다시 열어 주세요.';
      } else {
        approvedStatus.textContent = approved.length ? `승인 ${approved.length}건` : '승인된 사진이 없어요.';
      }
    }

    function syncTab() {
      const wasLearned = !panels[1].hidden;
      const index = unlocked && location.hash === '#learned' ? 1 : 0;
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
        panels[i].hidden = i !== index;
      });
      if (index === 1) {
        officialLoad ||= loadStudies();
        approvedLoad ||= loadApproved();
      } else if (wasLearned) {
        if (dialog.open) dialog.close();
        invalidateApproved();
      }
    }

    function activate(index) {
      const hash = index === 1 ? '#learned' : '';
      if (location.hash !== hash) history.pushState(null, '', location.pathname + location.search + hash);
      syncTab();
    }

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => activate(index));
      tab.addEventListener('keydown', event => {
        const next = {ArrowLeft: 1-index, ArrowRight: 1-index, Home: 0, End: 1}[event.key];
        if (next === undefined) return;
        event.preventDefault();
        activate(next);
        tabs[next].focus();
      });
    });
    window.addEventListener('hashchange', syncTab);

    function changeFilter() {
      page = 0;
      if (rows.length) renderStudies();
    }
    for (const filter of [type, genre, split]) filter.addEventListener('change', changeFilter);
    search.addEventListener('input', changeFilter);
    showExcluded.addEventListener('change', changeFilter);
    for (const [id, step] of [['study-prev', -1], ['study-next', 1]]) {
      el(id).addEventListener('click', () => {
        page += step;
        renderStudies();
        grid.firstElementChild?.focus();
      });
    }

    el('study-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      modalVersion++;
      large.replaceChildren();
      details.replaceChildren();
      actions.replaceChildren();
      actions.hidden = true;
    });

    function invalidateApproved() {
      approvedVersion++;
      approvedLoad = null;
      approvedGrid.replaceChildren();
      if (!panels[1].hidden) approvedLoad = loadApproved();
    }
    return {
      unlock() {
        unlocked = true;
        el('review-tabs').hidden = false;
        syncTab();
      },
      lock() {
        unlocked = false;
        el('review-tabs').hidden = true;
        syncTab();
        approvedStatus.textContent = '';
        large.replaceChildren();
        details.replaceChildren();
      },
      invalidateApproved
    };
  }

  window.OjjudaFocusGallery = {create};
})();
