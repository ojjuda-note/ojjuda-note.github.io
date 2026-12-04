function renderFanCatalog() {
  'use strict';
  const popularity = window.OJJUDA_FAN_POPULARITY || { rankedIds: [] };
  const popularityRanks = new Map(popularity.rankedIds.map((id, index) => [id, index]));
  const artists = [...(window.OJJUDA_FAN_ARTISTS || [])].sort((a, b) => {
    const aRank = popularityRanks.get(a.id) ?? Infinity;
    const bRank = popularityRanks.get(b.id) ?? Infinity;
    return aRank === bRank ? a.korean.localeCompare(b.korean, 'ko') : aRank - bRank;
  });
  const profiles = window.OJJUDA_FAN_PROFILES || {};
  const videoLibrary = window.OJJUDA_FAN_VIDEOS || {};
  const savedKey = 'ojjuda-fanpages-saved-v1';
  const $ = (selector, base = document) => base.querySelector(selector);
  const page = document.body.dataset.page;
  const ids = new Set(artists.map((item) => item.id));
  const categoryOf = (artist) => artist.category || (artist.id === 'a2osoul' ? 'boy' : 'girl');
  let savedSnapshot = [];
  const pendingSaved = new Map();
  let savedTemporarily = false;

  function getSaved() {
    try {
      const parsed = JSON.parse(localStorage.getItem(savedKey) || '[]');
      savedSnapshot = Array.isArray(parsed) ? parsed.filter((id) => ids.has(id)) : [];
    } catch { /* Keep the last readable state when browser storage is unavailable. */ }
    const saved = new Set(savedSnapshot);
    pendingSaved.forEach((active, id) => { active ? saved.add(id) : saved.delete(id); });
    return [...saved];
  }
  function persistSaved() {
    const next = getSaved();
    try {
      localStorage.setItem(savedKey, JSON.stringify(next));
      savedSnapshot = next;
      pendingSaved.clear();
      savedTemporarily = false;
    } catch { savedTemporarily = true; }
  }
  function toggleSaved(id) {
    const active = !getSaved().includes(id);
    if (savedSnapshot.includes(id) === active) pendingSaved.delete(id);
    else pendingSaved.set(id, active);
    if (pendingSaved.size) persistSaved();
    else savedTemporarily = false;
    return active;
  }
  function savedNotice(anchor, position = 'afterend') {
    let notice = null;
    return () => {
      if (!savedTemporarily) { notice?.remove(); notice = null; return; }
      if (notice) return;
      notice = document.createElement('p');
      notice.id = 'fan-saved-status';
      notice.className = 'source-note';
      notice.setAttribute('role', 'status');
      notice.textContent = '이 브라우저에 저장하지 못해 관심 목록을 이 화면에서만 보관하고 있어요. 페이지를 닫으면 변경 내용이 사라질 수 있어요.';
      anchor.insertAdjacentElement(position, notice);
    };
  }
  function watchSavedState(refresh) {
    const synchronize = () => {
      // Merge only our unsaved choices into the latest stored list on recovery.
      if (pendingSaved.size) persistSaved();
      refresh();
    };
    window.addEventListener('storage', (event) => {
      if (event.key === savedKey || event.key === null) synchronize();
    });
    window.addEventListener('pageshow', synchronize);
    window.addEventListener('focus', synchronize);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') synchronize();
    });
  }
  function groupUrl(id) { return `./artist.html?group=${encodeURIComponent(id)}`; }
  function openLink(url, label, className = '') { if (!url) return ''; return `<a class="${className}" href="${url}" target="_blank" rel="noopener noreferrer">${label} <span aria-hidden="true">↗</span></a>`; }
  function initShareButton(button, url, title) {
    if (!button) return;
    const label = $('.share-label', button);
    const originalLabel = label.textContent;
    let feedbackTimer;
    function feedback(message) {
      clearTimeout(feedbackTimer);
      label.textContent = message;
      feedbackTimer = setTimeout(() => { label.textContent = originalLabel; }, 2500);
    }
    button.addEventListener('click', async () => {
      if (navigator.share) {
        try {
          await navigator.share({ title, url });
          feedback('공유 완료');
          return;
        } catch (error) {
          if (error?.name === 'AbortError') return;
        }
      }
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url);
          copied = true;
        }
      } catch { /* Try legacy clipboard fallback. */ }
      if (!copied) {
        const field = document.createElement('textarea');
        field.value = url;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.append(field);
        field.select();
        try { copied = document.execCommand('copy'); } catch { /* Clipboard unavailable. */ }
        field.remove();
        button.focus();
      }
      feedback(copied ? '링크 복사됨' : '주소창에서 복사해 주세요');
    });
  }
  function attachImageFallback(root = document) {
    root.querySelectorAll('img[data-external-image]').forEach((image) => {
      const fallback = () => {
        image.closest('.image-surface')?.classList.add('image-failed');
        image.remove();
      };
      image.addEventListener('error', fallback, { once: true });
      if (image.complete && image.naturalWidth === 0) fallback();
    });
  }
  function imageHtml(src, alt, extra = '') {
    if (!src) return `<div class="image-surface image-failed ${extra}"><span class="image-placeholder" aria-hidden="true">✳</span></div>`;
    return `<div class="image-surface ${extra}"><span class="image-placeholder" aria-hidden="true">✳</span><img data-external-image src="${src}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer"></div>`;
  }

  function initFeatured() {
    const stage = $('#featured-carousel');
    if (!stage || artists.length < 2) return;
    // Feature the first nine artists in the same popularity order as the grid.
    const featured = artists.slice(0, 9);
    const total = featured.length;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    const slides = [featured[total - 1], ...featured, featured[0]];
    const slideHtml = (item) => `<a class="feature-group feature-slide ${item.name.length > 9 ? 'feature-long' : ''}" style="--artist-light:${item.light};--artist-accent:${item.accent}" href="${groupUrl(item.id)}" aria-label="${item.korean} 팬페이지 열기">
      <span class="feature-mini">FAN SPACE / ${String(artists.indexOf(item) + 1).padStart(2, '0')}</span>
      <div class="feature-portrait"><span class="feature-photo-fallback" aria-hidden="true">${item.shape}</span><img data-external-image src="${item.image}" alt="${item.korean} 그룹 사진" loading="${item.id === artists[0].id ? 'eager' : 'lazy'}" referrerpolicy="no-referrer"></div>
      <span class="feature-name">${item.name}<span>↗</span></span><span class="feature-sub">${item.korean} · ${item.fan}</span><span class="feature-sticker">${item.shape}</span>
    </a>`;
    stage.innerHTML = `<div class="feature-track">${slides.map(slideHtml).join('')}</div><div class="feature-dots" role="group" aria-label="아이돌 슬라이드 선택">${featured.map((item, i) => `<button type="button" class="feature-dot" data-slide="${i}" aria-label="${item.korean} 보기" aria-pressed="false"></button>`).join('')}</div>`;
    const track = $('.feature-track', stage);
    const cards = [...stage.querySelectorAll('.feature-slide')];
    const dots = [...stage.querySelectorAll('.feature-dot')];
    let position = 1;
    let moving = false;
    let paused = false;
    let touchX = null;
    let swipedAt = 0;
    let timer = null;
    let sequence = 0;
    let pendingSlide = null;

    function updateControls() {
      const active = (position - 1 + total) % total;
      cards.forEach((card, index) => {
        const visible = index === position;
        card.inert = !visible;
        card.tabIndex = visible ? 0 : -1;
        card.setAttribute('aria-hidden', String(!visible));
      });
      dots.forEach((dot, index) => {
        const selected = index === active;
        dot.classList.toggle('is-active', selected);
        dot.setAttribute('aria-pressed', String(selected));
      });
    }
    function setPosition(instant = false) {
      track.style.transition = instant || reducedMotion ? 'none' : '';
      track.style.transform = `translate3d(${-100 * position}%, 0, 0)`;
    }
    function finish() {
      if (!moving) return;
      if (position === 0 || position === total + 1) {
        position = position === 0 ? total : 1;
        setPosition(true);
        void track.offsetWidth;
        track.style.transition = '';
      }
      moving = false;
      updateControls();
      if (pendingSlide !== null) {
        const next = pendingSlide;
        pendingSlide = null;
        selectSlide(next);
      }
    }
    function move(to) {
      if (moving || to === position) return;
      if (reducedMotion) {
        position = to === 0 ? total : to === total + 1 ? 1 : to;
        setPosition(true);
        updateControls();
        return;
      }
      moving = true;
      position = to;
      setPosition();
      updateControls();
      const currentSequence = ++sequence;
      setTimeout(() => { if (sequence === currentSequence) finish(); }, 900);
    }
    function restartTimer() {
      if (timer) clearInterval(timer);
      if (!reducedMotion) timer = setInterval(() => {
        if (!paused && !document.hidden) move(position + 1);
      }, 5700);
    }
    track.addEventListener('transitionend', (event) => {
      if (event.target === track && event.propertyName === 'transform') finish();
    });
    function selectSlide(index) {
      if (moving) {
        pendingSlide = index;
        return;
      }
      const target = index + 1;
      if (position === total && target === 1) move(total + 1);
      else if (position === 1 && target === total) move(0);
      else move(target);
    }
    dots.forEach((dot, index) => dot.addEventListener('click', () => {
      selectSlide(index);
      restartTimer();
    }));
    stage.addEventListener('mouseenter', () => { paused = true; });
    stage.addEventListener('mouseleave', () => { paused = stage.contains(document.activeElement); });
    stage.addEventListener('focusin', () => { paused = true; });
    stage.addEventListener('focusout', () => { paused = stage.matches(':hover'); });
    stage.addEventListener('touchstart', (event) => { touchX = event.touches[0]?.clientX ?? null; }, { passive: true });
    stage.addEventListener('touchend', (event) => {
      if (touchX === null) return;
      const distance = (event.changedTouches[0]?.clientX ?? touchX) - touchX;
      touchX = null;
      if (Math.abs(distance) < 45) return;
      swipedAt = Date.now();
      move(position + (distance < 0 ? 1 : -1));
      restartTimer();
    }, { passive: true });
    stage.addEventListener('click', (event) => {
      if (Date.now() - swipedAt < 500 && event.target.closest('a')) event.preventDefault();
    }, true);
    setPosition(true);
    updateControls();
    attachImageFallback(stage);
    restartTimer();
  }

  const fanHubPath = new URL('./index.html', location.href).pathname;
  const fanDetailPath = new URL('./artist.html', location.href).pathname;
  const hubReturnKey = 'ojjuda-fanpages-return';
  function fanPageKind(value) {
    if (!value) return '';
    let url;
    try { url = new URL(value, location.href); } catch { return ''; }
    if (url.origin !== location.origin) return '';
    if (url.pathname === fanHubPath || url.pathname + 'index.html' === fanHubPath) return 'hub';
    return url.pathname === fanDetailPath ? 'artist' : '';
  }

  let returningToFanList = false;
  function returnToFanList(event) {
    const link = event.target.closest?.('a[href]');
    if (!link || fanPageKind(link.href) !== 'hub' || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (link.target && link.target !== '_self')) return;
    event.preventDefault();
    if (returningToFanList) return;
    returningToFanList = true;
    // The real list visit can precede several artist pages or in-page section jumps.
    const nav = window.navigation;
    if (nav?.entries && nav.currentEntry) {
      const entries = nav.entries();
      for (let i = nav.currentEntry.index - 1; i >= 0; i--) {
        const kind = fanPageKind(entries[i]?.url);
        if (kind === 'hub') {
          history.go(i - nav.currentEntry.index);
          return;
        }
        if (kind !== 'artist') break;
      }
    } else if (fanPageKind(document.referrer) && !history.state?.ojjudaSectionBack && history.length > 1) {
      // Older browsers expose the referrer, but not a list of history entries.
      try {
        if (sessionStorage.getItem(hubReturnKey) === 'visited') {
          sessionStorage.setItem(hubReturnKey, 'returning');
          history.back();
          return;
        }
      } catch { /* Storage can be blocked. A direct Back still works from the list. */ }
      if (fanPageKind(document.referrer) === 'hub' && !location.hash) {
        history.back();
        return;
      }
    }
    location.replace(link.href);
  }

  function initHub() {
    const rankSource = $('#popularity-source');
    if (rankSource && popularity.weekStart && popularity.asOf && popularity.source) {
      const from = popularity.weekStart.slice(5).replace('-', '.');
      const to = popularity.asOf.slice(5).replace('-', '.');
      rankSource.href = popularity.source;
      rankSource.title = `${popularity.weekStart} ~ ${popularity.asOf} 주간 글로벌 인기순위 상위 30 기준 · 순위 밖 그룹은 가나다순`;
      rankSource.querySelector('span').textContent = `· ${from}~${to} 기준 ↗`;
    }
    initFeatured();
    initShareButton($('#hub-share'), new URL('./index.html', location.href).href, '오쭈다 아이돌 팬페이지');
    const grid = $('#artist-grid');
    const search = $('#artist-search');
    const buttons = [...document.querySelectorAll('[data-category]')];
    const updateSavedNotice = savedNotice(grid, 'beforebegin');
    const savedView = history.state?.fanHubView;
    if (!window.navigation?.entries) {
      const finishReturn = () => {
        try { sessionStorage.removeItem(hubReturnKey); } catch { /* Optional fallback. */ }
      };
      window.addEventListener('pageshow', finishReturn);
      finishReturn();
    }
    let filter = buttons.some(button => button.dataset.category === savedView?.filter) ? savedView.filter : 'all';
    if (typeof savedView?.query === 'string') search.value = savedView.query;
    function setCategory(category) {
      filter = category;
      for (const button of buttons) {
        const selected = button.dataset.category === category;
        button.classList.toggle('is-active', selected);
        button.setAttribute('aria-pressed', String(selected));
      }
    }
    setCategory(filter);
    document.addEventListener('click', event => {
      const link = event.target.closest?.('a[href]');
      if (!link || fanPageKind(link.href) !== 'artist' || event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const artist = grid.contains(link) ? new URL(link.href).searchParams.get('group') : null;
      const view = { filter, query:search.value, scrollY:window.scrollY, artist };
      try { history.replaceState({...history.state, fanHubView:view}, ''); } catch { /* Native history still works. */ }
      if (!window.navigation?.entries) {
        try { sessionStorage.setItem(hubReturnKey, 'visited'); } catch { /* Optional fallback. */ }
      }
    });
    $('#artist-total').textContent = String(artists.length).padStart(2, '0');
    function render() {
      const focused = document.activeElement;
      const card = focused?.closest('.artist-tile');
      const previousFocus = card && grid.contains(card) ? {
        id: card.querySelector('[data-save]').dataset.save,
        index: [...grid.children].indexOf(card),
        control: [...card.querySelectorAll('a, button')].indexOf(focused)
      } : null;
      const query = search.value.trim().toLocaleLowerCase();
      const saved = new Set(getSaved());
      const items = artists.filter((item) => {
        if (filter === 'saved' && !saved.has(item.id)) return false;
        if ((filter === 'girl' || filter === 'boy') && categoryOf(item) !== filter) return false;
        const raw = window.OjjudaFanCatalog?.raw.get(item.id)?.artist || item;
        return `${raw.name} ${raw.korean} ${raw.fan}`.toLocaleLowerCase().includes(query);
      });
      grid.innerHTML = items.map((item, index) => `<article class="artist-tile ${item.theme?.night ? 'is-night' : ''}" style="--artist-accent:${item.accent};--artist-light:${item.light};--artist-dark:${item.dark}">
        <div class="tile-art" aria-hidden="true">
          ${imageHtml(item.image, `${item.korean} 그룹 사진`, 'tile-photo')}
          <span class="tile-number">${String(artists.indexOf(item) + 1).padStart(2, '0')} / FAN SPACE</span>
          <span class="tile-sticker">${item.shape}</span>
        </div>
        <div class="tile-bottom"><a class="tile-cover" href="${groupUrl(item.id)}" aria-label="${item.korean} 팬페이지 열기"><small>${item.fan}</small><strong>${item.name}</strong><span>${item.korean}</span></a><button type="button" class="tile-save ${saved.has(item.id) ? 'is-saved' : ''}" data-save="${item.id}" aria-label="${item.korean} 관심 ${saved.has(item.id) ? '취소' : '등록'}" aria-pressed="${saved.has(item.id)}">${saved.has(item.id) ? '♥' : '♡'}</button></div>
      </article>`).join('');
      $('#filter-count').textContent = `${items.length} / ${artists.length}`;
      $('#empty-content').hidden = items.length > 0;
      grid.querySelectorAll('[data-save]').forEach((button, index) => button.addEventListener('click', () => {
        const id = button.dataset.save;
        toggleSaved(id);
        render();
        const remaining = [...grid.querySelectorAll('[data-save]')];
        const nextFocus = remaining.find((item) => item.dataset.save === id)
          || remaining[Math.min(index, remaining.length - 1)]
          || buttons.find((item) => item.dataset.category === 'saved');
        nextFocus?.focus({ preventScroll: true });
      }));
      attachImageFallback(grid);
      updateSavedNotice();
      if (previousFocus) {
        const cards = [...grid.children];
        const nextCard = cards.find((item) => item.querySelector('[data-save]').dataset.save === previousFocus.id)
          || cards[Math.min(previousFocus.index, cards.length - 1)];
        const nextFocus = nextCard?.querySelectorAll('a, button')[previousFocus.control]
          || buttons.find((item) => item.dataset.category === filter);
        nextFocus?.focus({ preventScroll: true });
      }
    }
    buttons.forEach((button) => button.addEventListener('click', () => {
      setCategory(button.dataset.category);
      render();
    }));
    search.addEventListener('input', render);
    watchSavedState(render);
    render();
    if (savedView) requestAnimationFrame(() => {
      const link = [...grid.querySelectorAll('.tile-cover')].find(item =>
        new URL(item.href).searchParams.get('group') === savedView.artist);
      link?.focus({preventScroll:true});
      if (Number.isFinite(savedView.scrollY)) window.scrollTo(0, savedView.scrollY);
    });
  }

  function initPhotoViewer(root, artist) {
    const dialog = $('#photo-viewer', root);
    const buttons = [...root.querySelectorAll('[data-photo-index]')];
    if (!dialog || !buttons.length) return;

    const image = $('#photo-viewer-image', dialog);
    const missing = $('#photo-viewer-missing', dialog);
    const number = $('#photo-viewer-number', dialog);
    const title = $('#photo-viewer-title', dialog);
    const credit = $('#photo-viewer-credit', dialog);
    const source = $('#photo-viewer-source', dialog);
    const license = $('#photo-viewer-license', dialog);
    const close = $('.photo-viewer-close', dialog);
    const stage = $('.photo-viewer-stage', dialog);
    if (artist.photos.length < 2) {
      $('.photo-viewer-prev', dialog).hidden = true;
      $('.photo-viewer-next', dialog).hidden = true;
    }
    let active = 0;
    let trigger = null;
    let touchX = null;

    function show(index) {
      active = (index + artist.photos.length) % artist.photos.length;
      const photo = artist.photos[active];
      number.textContent = `${String(active + 1).padStart(2, '0')} / ${String(artist.photos.length).padStart(2, '0')}`;
      title.textContent = photo.label;
      credit.textContent = `${photo.meta} · ${photo.credit}${photo.optimized ? ' · 크기 조정 WebP' : ''}`;
      source.href = photo.href || photo.full || photo.image;
      source.textContent = photo.sourceLabel || (photo.href ? '원본·출처 ↗' : '사진 파일 열기 ↗');
      license.hidden = !photo.licenseUrl;
      if (photo.licenseUrl) {
        license.href = photo.licenseUrl;
        license.textContent = photo.license;
      }
      missing.hidden = true;
      image.hidden = false;
      image.alt = `${artist.korean} ${photo.label} 사진`;
      image.onerror = () => { image.hidden = true; missing.hidden = false; };
      image.src = photo.full || photo.image;
    }

    buttons.forEach((button) => button.addEventListener('click', () => {
      if (typeof dialog.showModal !== 'function') {
        window.open(artist.photos[Number(button.dataset.photoIndex)].image, '_blank', 'noopener');
        return;
      }
      trigger = button;
      show(Number(button.dataset.photoIndex));
      dialog.showModal();
      window.OjjudaSectionNavigation?.openDialog(dialog, () => { dialog.showModal(); document.body.classList.add('photo-viewing'); close.focus(); });
      document.body.classList.add('photo-viewing');
      close.focus();
    }));
    close.addEventListener('click', () => dialog.close());
    $('.photo-viewer-prev', dialog).addEventListener('click', () => show(active - 1));
    $('.photo-viewer-next', dialog).addEventListener('click', () => show(active + 1));
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      document.body.classList.remove('photo-viewing');
      trigger?.focus();
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        show(active + (event.key === 'ArrowRight' ? 1 : -1));
      }
    });
    stage.addEventListener('touchstart', (event) => { touchX = event.touches[0]?.clientX ?? null; }, { passive: true });
    stage.addEventListener('touchend', (event) => {
      if (touchX === null) return;
      const delta = (event.changedTouches[0]?.clientX ?? touchX) - touchX;
      touchX = null;
      if (Math.abs(delta) > 55) show(active + (delta < 0 ? 1 : -1));
    }, { passive: true });
  }

  function initVideoViewer(root, videos) {
    const dialog = $('#video-viewer', root);
    if (!dialog || !videos.length) return;
    const player = $('#video-viewer-player', dialog);
    const title = $('#video-viewer-title', dialog);
    const source = $('#video-viewer-source', dialog);
    const original = $('#video-viewer-original', dialog);
    const close = $('.video-viewer-close', dialog);
    let trigger = null;

    root.querySelectorAll('[data-video-index]').forEach((button) => button.addEventListener('click', () => {
      const video = videos[Number(button.dataset.videoIndex)];
      if (!video || (!video.file && !/^[a-zA-Z0-9_-]{11}$/.test(video.id))) return;
      const url = video.file || `https://www.youtube.com/watch?v=${video.id}`;
      if (typeof dialog.showModal !== 'function') {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      trigger = button;
      title.textContent = video.title;
      source.textContent = `${video.kind} · ${video.source}`;
      original.href = url;
      original.textContent = video.file ? '영상 파일 열기 ↗' : 'YouTube에서 보기 ↗';
      if (video.file) {
        const media = document.createElement('video');
        media.src = video.file; media.controls = true; media.playsInline = true;
        player.replaceChildren(media);
        dialog.showModal(); window.OjjudaSectionNavigation?.openDialog(dialog, () => button.click()); close.focus(); return;
      }
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`;
      iframe.title = `${video.title} 영상 재생`;
      iframe.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      player.replaceChildren(iframe);
      dialog.showModal();
      window.OjjudaSectionNavigation?.openDialog(dialog, () => button.click());
      close.focus();
    }));
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      player.replaceChildren(); // Release the player and stop playback immediately.
      trigger?.focus();
    });
  }

  function artistProfileHtml(artist, profile) {
    if (!profile) return '';
    if (profile.basic && !profile.expanded) {
      const official = profile.sources[0];
      return `<section id="profile" class="detail-section profile-section basic-profile" aria-labelledby="profile-heading">
        <div class="detail-heading"><div><span>01 / ARTIST FILE</span><h2 id="profile-heading">소개 <em>${artist.shape}</em></h2></div><span class="profile-checked">CHECKED ${profile.checkedAt}</span></div>
        <div class="basic-profile-card">
          <div class="basic-profile-story"><span>${artist.name} / THE STORY</span><strong>${profile.concept}</strong><p>데뷔 ${profile.debut} · ${profile.debutWork}</p><p>${profile.agency} · ${artist.fan}</p>${openLink(official?.href, '공식 정보 확인')}</div>
          <div class="basic-profile-members"><div><span>MEMBER ARCHIVE</span><strong>${String(profile.members.length).padStart(2, '0')} MEMBERS</strong></div><ul>${profile.members.map((member) => `<li>${member.name}</li>`).join('')}</ul><small>개인 정보는 공식 자료가 확인되는 대로 보완해요.</small></div>
        </div>
      </section>`;
    }
    const profileSources = [
      ...profile.sources,
      { label: '키 참고', href: profile.heightSource },
      ...profile.members.filter((member) => member.heightSource).map((member) => ({ label: `${member.name} 키`, href: member.heightSource }))
    ].filter((source) => source.href);
    const dossier = (label, value, extra = '') => `<div class="profile-fact"><span>${label}</span><strong class="${extra}">${value}</strong></div>`;
    const revealButton = (id, closedLabel, openLabel, extra = '') => `<button type="button" class="content-reveal ${extra}" data-reveal-target="${id}" data-label-closed="${closedLabel}" data-label-open="${openLabel}" aria-controls="${id}" aria-expanded="false"><span class="content-reveal-text">${closedLabel}</span><span class="content-reveal-icon" aria-hidden="true">⌄</span></button>`;
    const history = (entries, label, sign, id) => `<div class="profile-history-group"><div class="profile-history-label"><span>${sign}</span><strong>${label}</strong><small>${String(entries.length).padStart(2, '0')}</small></div><div class="profile-history-list ${entries.length > 1 ? 'is-preview' : ''}" id="${id}">${entries.length ? entries.map((entry) => `<a href="${entry.href}" target="_blank" rel="noopener noreferrer" class="profile-history-item"><span class="profile-history-year">${entry.year}</span><span class="profile-history-main"><strong>${entry.title}</strong><small>${entry.detail}</small></span><span class="profile-history-arrow" aria-hidden="true">↗</span></a>`).join('') : '<span class="profile-history-pending">확인된 수상 내역 없음</span>'}</div>${entries.length > 1 ? revealButton(id, `${label} 더 보기`, `${label} 접기`, 'content-reveal-small') : ''}</div>`;
    const members = profile.members.map((member, i) => {
      const birthDate = member.birthday?.replaceAll('.', '-');
      const pending = '<span class="profile-pending">확인 중</span>';
      const stat = (label, value) => `<div><span>${label}</span><strong>${value || pending}</strong></div>`;
      return `<article class="profile-member-card">
        <div class="profile-member-top"><span class="profile-member-index">${String(i + 1).padStart(2, '0')}</span><span class="profile-member-spark" aria-hidden="true">${artist.shape}</span></div>
        <div class="profile-member-name"><h4>${member.name}</h4><span>${member.note || 'MEMBER'}</span></div>
        <div class="profile-member-vitals">${stat('키', member.height ? `${member.height}cm` : '')}${stat('혈액형', member.bloodType ? `${member.bloodType}형` : '')}${stat('MBTI', member.mbti)}</div>
        <dl><div><dt>생일</dt><dd>${birthDate ? `<time datetime="${birthDate}">${member.birthday}</time>` : pending}</dd></div><div><dt>고향·출신</dt><dd>${member.hometown || pending}</dd></div><div><dt>학교·학력</dt><dd>${member.school || pending}</dd></div></dl>
        ${member.source ? `<a class="profile-member-source" href="${member.source}" target="_blank" rel="noopener noreferrer" aria-label="${member.name} 관련 자료 보기">관련 자료 <span aria-hidden="true">↗</span></a>` : ''}
      </article>`;
    }).join('');
    return `<section id="profile" class="detail-section profile-section" aria-labelledby="profile-heading">
      <div class="detail-heading"><div><span>01 / ARTIST FILE</span><h2 id="profile-heading">소개 <em>${artist.shape}</em></h2></div><span class="profile-checked">CHECKED ${profile.checkedAt}</span></div>
      <div class="profile-overview">
        <div class="profile-identity"><div class="profile-identity-shape" aria-hidden="true">${artist.shape}</div><span class="profile-kicker">${artist.name} / THE STORY</span><strong class="profile-debut"><small>DEBUT</small><time datetime="${profile.debut.replaceAll('.', '-')}">${profile.debut}</time></strong><p>${profile.concept}</p><div class="profile-facts">${dossier('데뷔곡·음반', profile.debutWork)}${dossier('기획사', profile.agency)}${dossier('팬덤', artist.fan)}</div></div>
        <div class="profile-history">${history(profile.awards, '수상', '✦', 'profile-awards')}${history(profile.records, '기록', '↗', 'profile-records')}</div>
      </div>
      <div class="profile-members-title"><div><span>MEMBER ARCHIVE</span><h3>멤버 프로필</h3></div><strong>${String(profile.members.length).padStart(2, '0')} MEMBERS</strong></div>
      <div class="profile-member-grid ${profile.members.length > 3 ? 'is-preview' : ''}" id="profile-members">${members}</div>
      ${profile.members.length > 3 ? revealButton('profile-members', `멤버 ${profile.members.length}명 모두 보기`, '멤버 간단히 보기') : ''}
      <details class="profile-sources"><summary><span>자료 출처</span><small>${profileSources.length}곳</small><span class="profile-sources-arrow" aria-hidden="true">⌄</span></summary><div class="profile-source-links">${profileSources.map((source) => `<a href="${source.href}" target="_blank" rel="noopener noreferrer">${source.label} ↗</a>`).join('')}<small>키·혈액형은 공개 참고치, MBTI는 변동 가능해요. 미확인 정보는 비워 둡니다.</small></div></details>
    </section>`;
  }

  function initProgressiveReveal(root) {
    root.querySelectorAll('[data-reveal-target]').forEach((button) => {
      const target = root.querySelector(`#${button.dataset.revealTarget}`);
      if (!target) return;
      button.addEventListener('click', () => {
        const expanded = button.getAttribute('aria-expanded') !== 'true';
        target.classList.toggle('is-expanded', expanded);
        button.setAttribute('aria-expanded', String(expanded));
        $('.content-reveal-text', button).textContent = expanded ? button.dataset.labelOpen : button.dataset.labelClosed;
      });
    });
  }

  function initArtist() {
    document.addEventListener('click', returnToFanList);
    window.addEventListener('pageshow', () => { returningToFanList = false; });
    if (!window.navigation?.entries) {
      let stepTimer;
      const resumeReturn = () => {
        clearTimeout(stepTimer);
        stepTimer = setTimeout(() => {
          try {
            if (sessionStorage.getItem(hubReturnKey) !== 'returning') return;
            if (fanPageKind(document.referrer) && !history.state?.ojjudaSectionBack && history.length > 1) {
              history.back();
            } else {
              sessionStorage.removeItem(hubReturnKey);
              location.replace(fanHubPath);
            }
          } catch { /* Direct entry never needs to traverse another site. */ }
        }, 0);
      };
      window.addEventListener('popstate', resumeReturn);
      window.addEventListener('pageshow', resumeReturn);
      resumeReturn();
    }
    const id = new URLSearchParams(location.search).get('group');
    const artist = artists.find((item) => item.id === id);
    const root = $('#artist-root');
    if (!artist) {
      root.innerHTML = `<section class="not-found"><span>✳</span><h1>페이지가 없어요.</h1><a href="./index.html">전체 아티스트 보기 ↗</a></section>`;
      document.title = '팬페이지 | 오쭈다';
      return;
    }
    const index = artists.indexOf(artist);
    const profile = profiles[artist.id];
    const saved = getSaved().includes(artist.id);
    document.body.dataset.artist = artist.id;
    document.documentElement.style.setProperty('--group-accent', artist.accent);
    document.documentElement.style.setProperty('--group-light', artist.light);
    document.documentElement.style.setProperty('--group-dark', artist.dark);
    if (artist.theme) {
      const night = artist.theme.night;
      document.body.dataset.theme = night ? 'night' : 'day';
      const vars = {
        bg: artist.theme.bg,
        ink: night ? '#f7f3fa' : artist.dark,
        card: night ? `color-mix(in srgb, ${artist.theme.bg} 80%, ${artist.light})` : '#fff',
        line: night ? `color-mix(in srgb, ${artist.accent} 35%, ${artist.theme.bg})` : `color-mix(in srgb, ${artist.accent} 24%, #fff)`,
        chip: artist.light,
        hover: night ? `color-mix(in srgb, ${artist.theme.bg} 65%, ${artist.accent})` : `color-mix(in srgb, ${artist.light} 74%, #fff)`,
        mist: night ? `color-mix(in srgb, ${artist.accent} 25%, ${artist.theme.bg})` : artist.light,
        muted: night ? '#bdb1c8' : `color-mix(in srgb, ${artist.dark} 63%, #aeb0ba)`,
        topbar: `color-mix(in srgb, ${artist.theme.bg} 92%, transparent)`
      };
      Object.entries(vars).forEach(([name, value]) => document.body.style.setProperty(`--theme-${name}`, value));
    }
    const plain = window.OjjudaFanCatalog?.raw.get(artist.id);
    const plainArtist = plain?.artist || artist;
    document.title = `${plainArtist.korean} (${plainArtist.name}) | 오쭈다 팬페이지`;
    const empty = (label) => `<p class="event-empty">등록된 ${label} 없어요.</p>`;
    const gallery = artist.photos.map((photo, i) => `<button class="detail-photo" type="button" data-photo-index="${i}" aria-haspopup="dialog" aria-label="${artist.korean} ${photo.label} 사진 크게 보기">
      ${imageHtml(photo.image, `${artist.korean} ${photo.label} 사진`, `detail-photo-image image-${i}`)}
      <div class="detail-photo-caption"><div><small>${photo.meta}</small><strong>${photo.label}</strong><span>${photo.credit}</span></div><span class="out-arrow" aria-hidden="true">⤢</span></div>
    </button>`).join('');
    const videos = videoLibrary[artist.id] || [];
    const videoCards = videos.map((video, i) => `<button type="button" class="video-card" data-video-index="${i}" aria-haspopup="dialog" aria-label="${artist.korean} ${video.title} ${video.kind} 재생">
      <span class="video-card-visual">${video.file ? '' : `<img src="https://i.ytimg.com/vi/${video.id}/hqdefault.jpg" alt="" loading="lazy" decoding="async">`}<span class="video-card-play" aria-hidden="true">▶</span><span class="video-card-kind">${video.kind}</span></span>
      <span class="video-card-info"><strong>${video.title}</strong><small>${video.source}</small></span>
    </button>`).join('') || `<a class="fan-video-empty" href="${artist.links.find((link) => link.label === 'YouTube')?.url || artist.official || `https://www.youtube.com/results?search_query=${encodeURIComponent(plainArtist.name)}`}" target="_blank" rel="noopener noreferrer">공식 YouTube에서 영상 둘러보기 ↗</a>`;
    const resources = (entries, kind) => entries.map((entry, i) => `<a class="resource-item" href="${entry.href}" target="_blank" rel="noopener noreferrer"><span class="resource-icon">${kind === 'merch' ? '◈' : '▦'}</span><div><small>${entry.sub}</small><strong>${entry.title}</strong></div><span class="resource-arrow">↗</span></a>`).join('');
    const reveal = (target, closedLabel, openLabel) => `<button type="button" class="content-reveal" data-reveal-target="${target}" data-label-closed="${closedLabel}" data-label-open="${openLabel}" aria-controls="${target}" aria-expanded="false"><span class="content-reveal-text">${closedLabel}</span><span class="content-reveal-icon" aria-hidden="true">⌄</span></button>`;
    const albums = artist.music || [];
    const albumCards = albums.map((album, i) => `<article class="album-card">
      <div class="album-card-top"><span class="album-number">${String(i + 1).padStart(2, '0')}</span><span>${album.type}</span></div>
      <a class="album-card-title" href="${album.href}" target="_blank" rel="noopener noreferrer"><strong>${album.title}</strong><span aria-hidden="true">↗</span></a>
      <time datetime="${album.date.replaceAll('.', '-')}">${album.date}</time>
      <ol class="album-tracks">${album.songs.map((song, n) => `<li><span>${String(n + 1).padStart(2, '0')}</span><strong>${song}</strong></li>`).join('')}</ol>
    </article>`).join('');
    const now = new Date();
    const today = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
    const events = (artist.appearances || []).filter((event) => {
      let localToday = today;
      // Dates stay venue-local; date-only events expire after that local day.
      if (event.timeZone) {
        try { localToday = now.toLocaleDateString('sv-SE', { timeZone: event.timeZone }); }
        catch { /* Invalid manager input must not break the artist page. */ }
      }
      return (event.endDate || event.date) >= localToday;
    }).sort((a, b) => a.date.localeCompare(b.date));
    const eventCards = events.map((event) => `<a class="event-card" href="${event.href}" target="_blank" rel="noopener noreferrer">
      <time datetime="${event.date}"><strong>${event.date.slice(5).replace('-', '.')}</strong><small>${event.date.slice(0, 4)}</small></time>
      <span class="event-card-info"><strong>${event.title}</strong><small>${event.sub}</small></span><span class="event-arrow" aria-hidden="true">↗</span>
    </a>`).join('');
    const campaigns = artist.campaigns || [];
    const campaignCards = campaigns.map((entry) => `<a class="campaign-card" href="${entry.href}" target="_blank" rel="noopener noreferrer"><span class="campaign-type">${entry.kind}</span><span class="campaign-info"><strong>${entry.title}</strong><small>${entry.sub}</small></span><span class="campaign-date">${entry.date}</span><b aria-hidden="true">↗</b></a>`).join('');
    const other = artists.filter((item) => item.id !== artist.id)
      .sort((a, b) => Number(categoryOf(b) === categoryOf(artist)) - Number(categoryOf(a) === categoryOf(artist)))
      .slice(0, 8)
      .map((item) => `<a href="${groupUrl(item.id)}" class="other-group" style="--other-light:${item.light};--other-accent:${item.accent}"><span>${item.shape}</span><div><strong>${item.name}</strong><small>${item.korean}</small></div><span>↗</span></a>`).join('');

    root.innerHTML = `
      <nav class="breadcrumb" aria-label="위치"><a href="./index.html">← 전체 팬페이지</a><span>/</span><span>${artist.korean}</span></nav>
      <section class="detail-hero stage-hero">
        <div class="stage-energy" aria-hidden="true">
          <span class="stage-orb stage-orb-a"></span><span class="stage-orb stage-orb-b"></span><span class="stage-orb stage-orb-c"></span>
          <span class="stage-ring stage-ring-a"></span><span class="stage-ring stage-ring-b"></span>
          <span class="stage-beam stage-beam-a"></span><span class="stage-beam stage-beam-b"></span>
          <span class="stage-glyph stage-glyph-a">${artist.shape}</span><span class="stage-glyph stage-glyph-b">${artist.shape}</span><span class="stage-glyph stage-glyph-c">${artist.shape}</span>
          <span class="stage-ghost-number">${String(index + 1).padStart(2, '0')}</span>
        </div>
        <div class="detail-hero-copy"><span class="detail-overline">OJJUDA FAN SPACE / ${String(index + 1).padStart(2, '0')}</span><div class="detail-hero-main"><div class="detail-heart">${artist.shape}</div><h1>${artist.name}</h1><p>${artist.korean} <span>·</span> ${artist.fan}</p></div><div class="detail-hero-actions"><a href="#photos" class="detail-primary">사진 보기 ↗</a><button class="detail-save ${saved ? 'is-saved' : ''}" type="button" id="detail-save" aria-pressed="${saved}">${saved ? '♥ 관심 등록됨' : '♡ 관심 등록'}</button><button class="fan-share detail-share" type="button" id="detail-share" aria-label="${artist.korean} 팬페이지 공유"><span aria-hidden="true">↗</span><span class="share-label" aria-live="polite">공유</span></button></div><span class="agency-label">${artist.agency} · FAN MADE</span></div>
        <div class="detail-hero-visual">${imageHtml(artist.image, `${artist.korean} 그룹 사진`, 'detail-hero-image')}<span class="hero-vertical">${artist.status}</span><span class="stage-visual-tag" aria-hidden="true">${artist.fan}</span>${openLink(artist.imageLink, artist.imageCredit, 'hero-image-credit')}</div>
      </section>
      <div class="stage-ticker" aria-hidden="true"><div class="stage-ticker-track">${Array.from({ length: 8 }, () => `<span>${artist.name}<b>${artist.shape}</b>${artist.fan}<b>✦</b></span>`).join('')}</div></div>
      <div class="member-strip"><span>MEMBERS</span><div>${artist.members.map((name) => `<span>${name}</span>`).join('')}</div></div>
      <nav class="detail-shortcuts ${campaigns.length ? 'has-campaigns' : ''}" aria-label="팬페이지 메뉴"><a href="#profile"><span>01</span><strong>소개</strong><b>↗</b></a><a href="#photos"><span>02</span><strong>사진</strong><b>↗</b></a><a href="#videos"><span>03</span><strong>영상</strong><b>↗</b></a><a href="#music"><span>04</span><strong>음악</strong><b>↗</b></a><a href="#goods"><span>05</span><strong>굿즈</strong><b>↗</b></a><a href="#schedule"><span>06</span><strong>일정</strong><b>↗</b></a><a href="#news"><span>07</span><strong>소식</strong><b>↗</b></a>${campaigns.length ? '<a href="#collabs"><span>08</span><strong>콜라보</strong><b>↗</b></a>' : ''}</nav>
      ${artistProfileHtml(artist, profile)}
      <section id="photos" class="detail-section"><div class="detail-heading"><div><span>02 / GALLERY</span><h2>사진 <em>${artist.shape}</em></h2></div><div class="gallery-heading-actions"><span class="gallery-count">${artist.photos.length} PHOTOS</span>${openLink(artist.links.find((item) => item.label === 'Instagram')?.url || artist.imageLink, artist.basicProfile ? '사진 출처 보기' : '공식 사진 더 보기', 'section-more')}</div></div><div class="detail-photo-grid ${artist.photos.length > 3 ? 'is-preview' : ''}" id="artist-photo-grid">${gallery || empty('사진이')}</div>${artist.photos.length > 3 ? `<button type="button" class="content-reveal" data-reveal-target="artist-photo-grid" data-label-closed="사진 ${artist.photos.length}장 모두 보기" data-label-open="사진 간단히 보기" aria-controls="artist-photo-grid" aria-expanded="false"><span class="content-reveal-text">사진 ${artist.photos.length}장 모두 보기</span><span class="content-reveal-icon" aria-hidden="true">⌄</span></button>` : ''}<p class="photo-disclaimer" ${artist.photos.length ? '' : 'hidden'}>사진을 누르면 이 페이지에서 크게 볼 수 있어요. 출처 또는 사진 파일 링크는 확대 화면에서 확인할 수 있어요.</p></section>
      <dialog class="photo-viewer" id="photo-viewer" aria-labelledby="photo-viewer-title"><div class="photo-viewer-panel">
        <div class="photo-viewer-top"><span>OJJUDA PHOTO GALLERY <b id="photo-viewer-number"></b></span><button type="button" class="photo-viewer-close" aria-label="사진 닫기">✕</button></div>
        <div class="photo-viewer-stage"><button type="button" class="photo-viewer-arrow photo-viewer-prev" aria-label="이전 사진">‹</button><div class="photo-viewer-frame"><img id="photo-viewer-image" alt=""><span class="photo-viewer-missing" id="photo-viewer-missing" hidden>사진을 불러올 수 없어요.</span></div><button type="button" class="photo-viewer-arrow photo-viewer-next" aria-label="다음 사진">›</button></div>
        <div class="photo-viewer-bottom"><div><h3 id="photo-viewer-title"></h3><p id="photo-viewer-credit"></p></div><div class="photo-viewer-actions"><a id="photo-viewer-license" href="#" target="_blank" rel="noopener noreferrer" hidden>이용 조건</a><a id="photo-viewer-source" href="#" target="_blank" rel="noopener noreferrer">원본·출처 ↗</a></div></div>
      </div></dialog>
      <section id="videos" class="detail-section video-section"><div class="detail-heading"><div><span>03 / VIDEO ARCHIVE</span><h2>영상 <em>${artist.shape}</em></h2></div><div class="gallery-heading-actions"><span class="gallery-count">${videos.length} VIDEOS</span>${openLink(artist.links.find((item) => item.label === 'YouTube')?.url || `https://www.youtube.com/results?search_query=${encodeURIComponent(artist.name)}`, '공식 영상 더 보기', 'section-more')}</div></div><div class="video-grid ${videos.length > 3 ? 'is-preview' : ''}" id="artist-video-grid">${videoCards}</div>${videos.length > 3 ? reveal('artist-video-grid', `영상 ${videos.length}개 모두 보기`, '영상 간단히 보기') : ''}</section>
      <dialog class="video-viewer" id="video-viewer" aria-labelledby="video-viewer-title"><div class="video-viewer-top"><span>OJJUDA VIDEO ARCHIVE</span><button type="button" class="video-viewer-close" aria-label="영상 닫기">✕</button></div><div class="video-viewer-player" id="video-viewer-player"></div><div class="video-viewer-bottom"><div><h3 id="video-viewer-title"></h3><p id="video-viewer-source"></p></div><a id="video-viewer-original" href="#" target="_blank" rel="noopener noreferrer">YouTube에서 보기 ↗</a></div></dialog>
      <section id="music" class="detail-section music-section"><div class="detail-heading"><div><span>04 / DISCOGRAPHY</span><h2>앨범·노래 <em>${artist.shape}</em></h2></div><span class="section-count">${albums.length} RELEASES</span></div><div class="album-grid ${albums.length > 2 ? 'is-preview' : ''}" id="artist-albums">${albumCards || empty('음반이')}</div>${albums.length > 2 ? reveal('artist-albums', `앨범 ${albums.length}개 모두 보기`, '앨범 간단히 보기') : ''}</section>
      <section id="goods" class="detail-section"><div class="detail-heading"><div><span>05 / COLLECTION</span><h2>굿즈 <em>${artist.shape}</em></h2></div></div><div class="resource-grid">${resources(artist.merch, 'merch') || empty('굿즈가')}</div></section>
      <section id="schedule" class="detail-section"><div class="detail-heading"><div><span>06 / UPCOMING</span><h2>출연 예정 <em>${artist.shape}</em></h2></div><span class="section-count">${events.length} EVENTS</span></div><div class="event-list ${events.length > 2 ? 'is-preview' : ''}" id="artist-events">${events.length ? eventCards : '<div class="event-empty">확인된 예정 행사 없음</div>'}</div>${events.length > 2 ? reveal('artist-events', `행사 ${events.length}개 모두 보기`, '행사 간단히 보기') : ''}<div class="resource-subhead">공식 일정 확인</div><div class="resource-grid">${resources(artist.schedules, 'schedule')}</div></section>
      <section id="news" class="detail-section"><div class="detail-heading"><div><span>07 / UPDATES</span><h2>소식 <em>${artist.shape}</em></h2></div></div><div class="detail-news-list">${artist.news.map((entry) => `<a href="${entry.href}" target="_blank" rel="noopener noreferrer" class="detail-news-row"><span class="detail-news-date">${entry.date}</span><div><span>${entry.tag}</span><strong>${entry.title}</strong></div><b>↗</b></a>`).join('')}</div></section>
      ${campaigns.length ? `<section id="collabs" class="detail-section campaign-section"><div class="detail-heading"><div><span>08 / PARTNERSHIPS</span><h2>콜라보·광고 <em>${artist.shape}</em></h2></div><span class="section-count">${campaigns.length} STORIES</span></div><div class="campaign-list ${campaigns.length > 3 ? 'is-preview' : ''}" id="artist-campaigns">${campaignCards}</div>${campaigns.length > 3 ? reveal('artist-campaigns', `${campaigns.length}건 모두 보기`, '간단히 보기') : ''}</section>` : ''}
      <section class="channels-section"><div><span>OFFICIAL CHANNELS</span><h2>공식 채널</h2></div><div class="channel-links">${artist.links.map((link) => `<a href="${link.url}" target="_blank" rel="noopener noreferrer"><span>${link.icon}</span><strong>${link.label}</strong><b>↗</b></a>`).join('')}</div></section>
      <section class="other-section"><div class="detail-heading"><div><span>MORE FAN SPACES</span><h2>다른 아이돌</h2></div><a class="section-more" href="./index.html">모두 보기 ↗</a></div><div class="other-grid">${other}</div></section>
      <div class="detail-source-note">비공식 팬페이지 · 소개 정보 ${profile?.checkedAt || '확인 중'} 기준 · 사진 출처 및 일정·판매 정보는 공식 원문 확인 · 테마 색상은 팬메이드</div>`;
    const saveButton = $('#detail-save', root);
    const updateSavedNotice = savedNotice(saveButton.closest('.detail-hero-actions'));
    function refreshSavedButton() {
      const active = getSaved().includes(artist.id);
      saveButton.classList.toggle('is-saved', active);
      saveButton.textContent = active ? '♥ 관심 등록됨' : '♡ 관심 등록';
      saveButton.setAttribute('aria-pressed', String(active));
      updateSavedNotice();
    }
    saveButton.addEventListener('click', () => {
      toggleSaved(artist.id);
      refreshSavedButton();
    });
    watchSavedState(refreshSavedButton);
    refreshSavedButton();
    initShareButton($('#detail-share', root), new URL(groupUrl(artist.id), location.href).href, `${artist.korean} | 오쭈다 팬페이지`);
    attachImageFallback(root);
    initProgressiveReveal(root);
    initPhotoViewer(root, plainArtist);
    initVideoViewer(root, plain?.videos || videos);
    if ('IntersectionObserver' in window && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      }), { threshold: 0.08, rootMargin: '0px 0px -20px 0px' });
      root.querySelectorAll('.detail-section, .channels-section, .other-section').forEach((section) => {
        section.classList.add('will-reveal');
        observer.observe(section);
      });
    }
  }

  if (page === 'hub') initHub();
  if (page === 'artist') initArtist();
  document.querySelector('main')?.setAttribute('aria-busy', 'false');
  document.body.querySelectorAll('[data-fan-loading-control]').forEach(control => { control.disabled = false; });
  const loadingStatus = $('#catalog-status');
  if (loadingStatus && (!window.OjjudaFanCatalog || window.OjjudaFanCatalog.available)) loadingStatus.hidden = true;
}

if (window.OjjudaFanCatalog) window.OjjudaFanCatalog.ready.then(renderFanCatalog);
else renderFanCatalog();
