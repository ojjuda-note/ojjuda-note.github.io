/* Keep the existing editor fields and their listeners; only their presentation moves. */
(() => {
  'use strict';
  const icons = {
    photo: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',
    font: '<path d="m3 19 6-14 6 14M5 14h8m4-3h4m-2 0v8m-2 0h4"/>',
    color: '<path d="m12 3 7 9a7 7 0 1 1-14 0Z"/><path d="M8 15a4 4 0 0 0 4 4"/>',
    box: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 10h8m-8 4h5"/>',
    effect: '<path d="m10 3 2.4 6.6L19 12l-6.6 2.4L10 21l-2.4-6.6L1 12l6.6-2.4ZM20 2v6m-3-3h6m-2 11v6m-3-3h6"/>',
    location: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>'
  };
  const labels = { photo: '사진·영상·배경', font: '글꼴·크기', color: '글씨 색', box: '글상자 색·불투명도', effect: '꾸미기 효과', location: '위치', settings: '표시 설정' };
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  function install({ onOpen } = {}) {
    const composer = document.querySelector('.composer');
    if (!composer) return null;
    if (composer.ojjudaTools) return composer.ojjudaTools;
    const find = selector => composer.querySelector(selector);
    const body = find('.composer-body'), footer = find('.composer-footer');
    const more = find('#compose-more'), content = find('#compose-more-content');
    const summary = more?.querySelector('summary');
    if (!body || !footer || !content || !summary) return null;

    const dock = make('div', 'compose-tools-dock');
    const toolbar = make('div', 'compose-toolbar');
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', '글쓰기 옵션');
    const panels = {}, buttons = {};
    for (const [key, label] of Object.entries(labels)) {
      const panel = make('section', 'compose-tool-panel');
      panel.id = `compose-panel-${key}`;
      panel.dataset.composePanel = key;
      panel.setAttribute('aria-label', label);
      panel.hidden = true;
      panels[key] = panel;
      const button = make('button', 'compose-tool');
      button.type = 'button';
      button.dataset.composeTool = key;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-controls', panel.id);
      button.setAttribute('aria-expanded', 'false');
      button.tabIndex = key === 'photo' ? 0 : -1;
      // Icons are fixed application markup, never author-provided text.
      button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[key]}</svg>`;
      buttons[key] = button;
      toolbar.append(button);
    }
    const move = (selector, parent) => {
      const element = find(selector);
      if (element) parent.append(element);
      return element;
    };
    const attachment = make('div', 'compose-attachment');
    move('#card-photo-attach', attachment);
    move('#card-photo-remove', attachment);
    panels.photo.append(attachment);
    move('#card-media-status', panels.photo);
    move('#event-photo-choice', panels.photo);
    move('#note-photo-pick', panels.photo);
    const photoBrowse = panels.photo.querySelector('#photo-gallery-toggle');
    if (photoBrowse) {
      photoBrowse.setAttribute('aria-label', photoBrowse.textContent.replace('↗', '').trim());
      for (const node of photoBrowse.childNodes) {
        if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) node.textContent = '배경 288장 보기 ';
      }
    }
    const photoCaption = panels.photo.querySelector('.note-photo-random small');
    if (photoCaption) photoCaption.textContent = '무료 · 미리보기 유지';

    const effectFields = make('div', 'note-style-controls');
    const effectLabel = find('#compose-effect')?.closest('label');
    if (effectLabel) effectFields.append(effectLabel);
    panels.effect.append(effectFields);
    move('.ju-compose-tools', panels.effect);
    move('#note-style-controls', panels.font);
    const convert = move('#convert-calligraphy', panels.font);
    // Each color tool keeps its original inputs and listeners in a shorter panel.
    const colorFields = move('.note-color-fields', panels.box);
    const textColor = colorFields?.querySelector('[data-color-field="textColor"]');
    if (textColor) {
      const textColors = make('div', 'note-color-fields');
      textColors.setAttribute('aria-label', '글씨 색 선택');
      textColors.append(textColor);
      panels.color.append(textColors);
    }
    colorFields?.setAttribute('aria-label', '글상자 색 선택');
    // Compact labels sit on the control border without replacing native selects.
    for (const panel of [panels.font, panels.effect]) {
      for (const label of panel.querySelectorAll('.note-style-controls > label')) {
        const caption = make('span', 'compose-field-label');
        for (const node of [...label.childNodes]) {
          if (node.nodeType === Node.TEXT_NODE) caption.append(node);
        }
        label.prepend(caption);
      }
    }
    move('#card-location-consent', panels.location);
    move('#note-event-fields', panels.location);
    move('.compose-publish-settings', panels.settings);
    const identityQuick = find('#quick-identity')?.closest('.compose-quick');
    if (identityQuick) panels.settings.append(identityQuick);
    for (const row of [...content.querySelectorAll('.identity-row')]) panels.settings.append(row);
    const help = find('.note-setting-help');
    content.replaceChildren(...Object.values(panels));
    if (help) panels.font.append(help);

    // Reuse the native, always-present keyword editor. Do not replace or move
    // its input while the user is typing; older markup can still be upgraded.
    let tagEntry = find('.compose-tag-entry');
    if (!tagEntry) {
      tagEntry = make('label', 'compose-tag-entry');
      tagEntry.append(make('span', 'field-label', '키워드 · 최대 5개'));
      const tags = move('#compose-tags', tagEntry);
      if (tags) tags.placeholder = '#키워드 입력 또는 수정';
      body.prepend(tagEntry);
    }
    const selection = make('div', 'compose-selection-summary');
    const selectionButton = make('button', 'compose-selection-button');
    selectionButton.type = 'button';
    selectionButton.setAttribute('aria-controls', panels.settings.id);
    selectionButton.setAttribute('aria-expanded', 'false');
    selection.append(selectionButton);
    // The status stays at the start of the scrollable writing body, not in
    // a second fixed row that consumes the entire landscape keyboard area.
    body.prepend(selection);

    const head = find('.composer-head'), publish = find('#publish-card');
    head?.querySelector(':scope > span')?.remove();
    if (head && publish) head.append(publish);
    dock.append(more, toolbar);
    composer.append(dock);
    composer.classList.add('composer-tools-ready');
    composer.tabIndex = -1;
    let active = null, blocked = false, guest = false;
    let writingFrame = 0, caretMirror = null;

    function writingField() {
      const field = document.activeElement;
      return body.contains(field) && ['compose-text', 'compose-tags'].includes(field?.id) ? field : null;
    }
    function writingLine(field) {
      const bounds = field.getBoundingClientRect(), style = getComputedStyle(field);
      const pixels = name => parseFloat(style[name]) || 0;
      const lineHeight = pixels('lineHeight') || pixels('fontSize') * 1.4;
      if (field.tagName !== 'TEXTAREA') {
        const contentHeight = field.clientHeight - pixels('paddingTop') - pixels('paddingBottom');
        const top = bounds.top + pixels('borderTopWidth') + pixels('paddingTop') + Math.max(0, (contentHeight - lineHeight) / 2);
        return { top, bottom: top + lineHeight };
      }
      if (!caretMirror) {
        caretMirror = make('div');
        caretMirror.setAttribute('aria-hidden', 'true');
        caretMirror.inert = true;
        Object.assign(caretMirror.style, {
          position: 'fixed', left: '-10000px', top: '0', visibility: 'hidden',
          pointerEvents: 'none', boxSizing: 'border-box', height: 'auto',
          minHeight: '0', maxHeight: 'none', margin: '0', border: '0', overflow: 'visible'
        });
        document.body.append(caretMirror);
      }
      // A textarea can be taller than the visible editor. Measure its current line,
      // including wrapping, instead of centering the whole field or moving its caret.
      for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch',
        'fontVariant', 'fontKerning', 'fontFeatureSettings', 'fontVariationSettings',
        'letterSpacing', 'wordSpacing', 'lineHeight', 'textAlign', 'textIndent', 'textTransform',
        'direction', 'whiteSpace', 'wordBreak', 'overflowWrap', 'tabSize',
        'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']) caretMirror.style[property] = style[property];
      caretMirror.style.width = `${field.clientWidth}px`;
      const position = field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd;
      const marker = make('span');
      marker.textContent = field.value.slice(position) || '\u200b';
      caretMirror.replaceChildren(document.createTextNode(field.value.slice(0, position)), marker);
      try {
        const fragment = marker.getClientRects()[0] || marker.getBoundingClientRect();
        const leading = Math.max(0, (lineHeight - fragment.height) / 2);
        const top = bounds.top + pixels('borderTopWidth') + fragment.top - caretMirror.getBoundingClientRect().top
          - leading - field.scrollTop;
        return { top, bottom: top + lineHeight };
      } finally {
        // Do not keep a second copy of a member's writing after measurement.
        caretMirror.replaceChildren();
      }
    }
    function keepWritingVisible() {
      writingFrame = 0;
      const field = writingField();
      if (!field || composer.closest('[hidden]') || !field.getClientRects().length || body.clientHeight <= 0) return;
      if (window.visualViewport && Math.abs(window.visualViewport.scale - 1) > .02) return;
      const line = writingLine(field), bounds = body.getBoundingClientRect();
      const margin = Math.min(6, Math.max(0, (body.clientHeight - (line.bottom - line.top)) / 2));
      const top = bounds.top + margin, bottom = bounds.bottom - margin;
      const delta = line.bottom - line.top > bottom - top ? (line.top + line.bottom - top - bottom) / 2
        : line.top < top ? line.top - top : line.bottom > bottom ? line.bottom - bottom : 0;
      // Scroll this editor only: scrollIntoView would also move the iframe/World.
      if (Math.abs(delta) > .5) body.scrollTop += delta;
    }
    function scheduleWritingVisibility() {
      if (!writingFrame && writingField()) writingFrame = requestAnimationFrame(keepWritingVisible);
    }
    if (window.ResizeObserver) new ResizeObserver(scheduleWritingVisibility).observe(body);
    else {
      window.addEventListener('resize', scheduleWritingVisibility, { passive: true });
      window.visualViewport?.addEventListener('resize', scheduleWritingVisibility, { passive: true });
    }
    body.addEventListener('input', scheduleWritingVisibility);
    body.addEventListener('select', scheduleWritingVisibility);
    body.addEventListener('keyup', scheduleWritingVisibility);
    body.addEventListener('pointerup', scheduleWritingVisibility);
    document.addEventListener('selectionchange', scheduleWritingVisibility);

    function setExpanded(key) {
      for (const [name, button] of Object.entries(buttons)) {
        const value = String(name === key);
        if (button.getAttribute('aria-expanded') !== value) button.setAttribute('aria-expanded', value);
        panels[name].hidden = name !== key;
      }
      selectionButton.setAttribute('aria-expanded', String(key === 'settings'));
    }
    function close(returnFocus = true) {
      const previous = active;
      const wasOpen = more.open;
      active = null;
      more.open = false;
      setExpanded(null);
      if (returnFocus && previous && !buttons[previous].disabled) buttons[previous].focus({ preventScroll: true });
      return wasOpen;
    }
    function open(key, focus = true) {
      if (!buttons[key] || blocked || guest || buttons[key].disabled) return false;
      active = key;
      setExpanded(key);
      summary.textContent = labels[key];
      summary.setAttribute('aria-label', `${labels[key]} 설정 닫기`);
      more.open = true;
      content.scrollTop = 0;
      if (focus) summary.focus({ preventScroll: true });
      onOpen?.(key);
      return true;
    }
    for (const [key, button] of Object.entries(buttons)) {
      button.addEventListener('pointerdown', event => {
        // A tap opens settings above the keyboard without moving the native caret.
        if (event.button === 0 && event.isPrimary !== false && writingField()) event.preventDefault();
      });
      button.addEventListener('click', event => {
        const keepWriting = (event.detail > 0 || event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents) && !!writingField();
        if (active === key && more.open) close(!keepWriting);
        else open(key, !keepWriting);
      });
    }
    selectionButton.addEventListener('click', () => active === 'settings' ? close() : open('settings'));
    summary.addEventListener('click', event => { event.preventDefault(); close(); });
    more.addEventListener('toggle', () => {
      if (!more.open && active) close(false);
      else if (more.open && !active) open('font', false);
    });
    toolbar.addEventListener('focusin', event => {
      const focused = event.target.closest('.compose-tool');
      if (focused) for (const button of Object.values(buttons)) button.tabIndex = button === focused ? 0 : -1;
    });
    toolbar.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const available = Object.values(buttons).filter(button => !button.disabled);
      if (!available.length) return;
      event.preventDefault();
      const current = available.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1
        : (current + (event.key === 'ArrowRight' ? 1 : -1) + available.length) % available.length;
      available[next].focus({ preventScroll: true });
    });
    composer.addEventListener('focusin', event => {
      if (event.target.id === 'compose-text' || event.target.id === 'compose-tags') {
        close(false);
        scheduleWritingVisibility();
      }
    });
    function sync(state = {}) {
      guest = !!state.guest;
      blocked = !!state.disabled;
      toolbar.hidden = guest;
      tagEntry.hidden = guest;
      selection.hidden = guest;
      if (convert) {
        const parent = guest ? body : panels.font;
        if (convert.parentElement !== parent) {
          if (guest) body.insertBefore(convert, find('#guest-compose-login'));
          else panels.font.insertBefore(convert, help?.parentElement === panels.font ? help : null);
        }
      }
      const available = {
        photo: !find('#card-photo-attach')?.hidden || !find('#note-photo-pick')?.hidden || !find('#event-photo-choice')?.hidden,
        location: !find('#card-location-consent')?.hidden || !find('#note-event-fields')?.hidden
      };
      for (const [key, button] of Object.entries(buttons)) {
        button.disabled = blocked || guest || available[key] === false;
        const selected = String(!!state.selected?.[key]);
        if (button.dataset.selected !== selected) button.dataset.selected = selected;
        const required = key === 'location' && !guest && !!state.locationRequired;
        if (button.dataset.required !== String(required)) button.dataset.required = String(required);
        const label = labels[key] + (required ? ' · 확인 필요' : '');
        if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
      }
      selectionButton.disabled = blocked;
      const identity = find('#quick-identity'), gender = find('#quick-gender');
      const name = identity?.selectedOptions?.[0]?.textContent || '익명';
      const sex = gender?.closest('.quick-choice')?.hidden ? '' : gender?.value === 'private' ? '성별 비공개' : gender?.selectedOptions?.[0]?.textContent;
      const value = [name, sex, '전체 공개'].filter(Boolean).join(' · ');
      if (selectionButton.textContent !== value) selectionButton.textContent = value;
      selectionButton.setAttribute('aria-label', `${value} · 표시 설정 열기`);
      if (publish) {
        const label = publish.textContent || '등록하기';
        publish.setAttribute('aria-label', label);
        publish.title = label;
        publish.classList.toggle('has-price', /\d\s*(ZU|쭈)/i.test(label));
      }
      if (guest || (active && buttons[active].disabled)) close(false);
      const enabled = Object.values(buttons).filter(button => !button.disabled);
      if (enabled.length && !enabled.some(button => button.tabIndex === 0)) enabled[0].tabIndex = 0;
    }
    const api = Object.freeze({ open, close, sync, isOpen: () => more.open });
    composer.ojjudaTools = api;
    return api;
  }
  window.OjjudaComposerTools = Object.freeze({ install });
})();
