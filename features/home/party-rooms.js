/* The party room is another view of the existing Arcade directory. One
   controller owns auth, eligibility, polling, mutations and game handoff. */
(() => {
  'use strict';
  const pendingKey = 'ojjuda:party-room:login:v1';
  const roomNumber = value => /^[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(+value) ? String(value) : '';
  let panel, controller, directory, observer, target = '';

  function markup({guest = false} = {}) {
    const contents = guest
      ? '<p>로그인하면 친구가 만든 방에 참여할 수 있어요.</p><a class="btn pri party-room-login" href="/?auth=login&amp;next=world&amp;from=agit">로그인하고 참여하기</a>'
      : window.OjjudaArcadeRooms?.markup() || '<p role="status">방 목록을 열 수 없어요. 새로고침해 주세요.</p>';
    return `<div class="party-rooms">
      <p class="party-room-notice" role="status" hidden></p>
      ${contents}
    </div>`;
  }

  function panelMarkup({guest} = {}) {
    return `<dialog class="party-sheet" id="party-room-panel" aria-labelledby="party-room-title" data-world-swipe="off">
      <header><h2 id="party-room-title">함께 게임하기</h2><button type="button" data-party-close aria-label="닫기">닫기</button></header>
      <div data-party-return hidden></div>${markup({guest})}
    </dialog>`;
  }

  // Only an explicit login from an invitation carries its public number
  // through the redirect. Do not keep game codes, titles or identities.
  function arrival(member) {
    const url = new URL(location.href);
    const numbers = url.searchParams.getAll('partyRoom');
    if (numbers.length) {
      url.searchParams.delete('partyRoom');
      history.replaceState(history.state, '', url);
      try { sessionStorage.removeItem(pendingKey); } catch {}
      return numbers.length === 1 ? roomNumber(numbers[0]) : '';
    }
    if (member) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(pendingKey));
        sessionStorage.removeItem(pendingKey);
        if (saved?.until > Date.now()) return roomNumber(saved.room);
      } catch {}
    }
    return '';
  }

  async function invite(button) {
    const room = roomNumber(button.dataset.partyInvite);
    if (!room) return;
    const url = new URL('/world.html?tab=hub', location.origin);
    url.searchParams.set('partyRoom', room);
    const status = button.parentElement.querySelector('[role="status"]');
    status.replaceChildren();
    if (navigator.share) {
      try {
        await navigator.share({title:'오쭈다 라운지', text:`방 #${room}에서 같이 한 판 해요!`, url:url.href});
        return;
      } catch (error) { if (error.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(url.href);
      status.textContent = '초대 링크를 복사했어요.';
    } catch {
      const field = document.createElement('input');
      field.value = url.href;
      field.readOnly = true;
      field.setAttribute('aria-label', '복사할 초대 링크');
      status.replaceChildren('링크를 복사해 주세요.', field);
      field.select();
    }
  }

  function summary(mine) {
    const slot = document.querySelector('[data-party-return]');
    if (!slot) return;
    const number = roomNumber(mine?.querySelector('[data-room]')?.dataset.room);
    const waiting = !!number && !mine.querySelector('.arcade-room-state.playing') &&
      !directory.querySelector('[data-room-issue]:not([hidden])');
    const key = number + (waiting ? '-waiting' : '');
    if (slot.dataset.roomState === key) return;
    slot.dataset.roomState = key;
    slot.hidden = !number;
    slot.innerHTML = number ? `<button type="button" data-party-current="${number}">내 방 #${number}</button>
      ${waiting ? `<button type="button" class="party-invite" data-party-invite="${number}">친구 초대</button>` : ''}
      <span role="status"></span>` : '';
  }

  // The normal Arcade search also matches partial numbers and titles. A
  // shared link must never suggest room #312 as a substitute for #12.
  function reflect() {
    const notice = panel.querySelector('.party-room-notice');
    const list = directory?.querySelector('[data-room-list]');
    notice.hidden = !target;
    const cards = list?.querySelectorAll('.arcade-room-card') || [];
    let hit = false;
    for (const card of cards) {
      const matches = card.querySelector('[data-room]')?.dataset.room === target;
      if (matches) hit = true;
      card.style.display = target && !matches ? 'none' : '';
    }
    if (target) {
      const text = cards.length && !hit ? `방 #${target}을 찾을 수 없어요.` : `방 #${target}`;
      if (notice.textContent !== text) notice.textContent = text;
    }
    if (!list) return;
    const mine = list.querySelector('.arcade-room-card.mine');
    summary(mine);
    if (!panel.open && !mine) suspend();
  }

  // Detached directories do not poll while the user is on the home screen.
  // The shared controller continues to track a waiting/playing room itself.
  function suspend() {
    if (!directory?.hasAttribute('data-arcade-rooms')) return;
    directory.removeAttribute('data-arcade-rooms');
    controller?.sync();
  }

  function search(value) {
    const input = directory?.querySelector('[data-room-search]');
    if (!input) return;
    input.value = value;
    input.dispatchEvent(new Event('input', {bubbles:true}));
  }

  function clearFilters() {
    const toggle = directory.querySelector('[data-arcade-action="toggle-available"]');
    if (toggle?.getAttribute('aria-pressed') === 'true') toggle.click();
    const filter = directory.querySelector('[data-room-filter]');
    if (filter?.value) {
      filter.value = '';
      filter.dispatchEvent(new Event('change', {bubbles:true}));
    }
  }

  function open(room = '') {
    if (!panel?.isConnected) return;
    if (!panel.open) panel.showModal();
    if (directory) {
      directory.setAttribute('data-arcade-rooms', '');
      controller?.sync();
      if (room) {
        clearFilters();
        search('#' + room);
      }
    }
    target = room;
    reflect();
  }

  function sync(rooms) {
    controller = rooms;
    const next = document.getElementById('party-room-panel');
    if (next === panel) return;
    const reopen = panel?.open && next;
    observer?.disconnect();
    panel = next;
    directory = panel?.querySelector('[data-arcade-rooms]');
    if (!panel) { target = ''; return; }
    const incoming = arrival(!!directory);
    if (directory) {
      // The controller has already shown its cached result or loading state.
      // Watch the first reply before suspending a closed directory.
      observer = new MutationObserver(reflect);
      observer.observe(directory, {childList:true, subtree:true});
      summary(directory.querySelector('.arcade-room-card.mine'));
    }
    panel.addEventListener('click', event => {
      if (event.target !== next) return;
      const rect = next.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) next.close();
    });
    panel.addEventListener('close', () => {
      if (panel !== next || next.open) return;
      // Availability and game filters can exclude the user's own room.
      if (directory) clearFilters();
      if (directory) search('');
      target = '';
      reflect();
    });
    panel.addEventListener('input', event => {
      if (target && event.target.matches('[data-room-search],[data-room-filter]')) {
        target = '';
        reflect();
      }
    });
    // Old login links may ask to show a form. Never create or join automatically.
    let request;
    if (directory) {
      try {
        const raw = sessionStorage.getItem('ojjuda:party:after-login');
        sessionStorage.removeItem('ojjuda:party:after-login');
        request = JSON.parse(raw);
      } catch {}
    }
    if (incoming || reopen) open(incoming || target);
    else if (request?.until > Date.now()) {
      if (request.action === 'browse') open();
      else if (request.action === 'create') controller?.openCreate('yut');
    }
  }

  // Close the native dialog before the game's own modal takes focus.
  document.addEventListener('click', event => {
    const button = event.target.closest('button,a');
    if (!button || button.disabled) return;
    if (button.matches('[data-party-invite]')) return void invite(button);
    if (!panel?.isConnected) return;
    if (button.matches('[data-party-close]')) return panel.close();
    if (button.matches('[data-party-current]')) open(roomNumber(button.dataset.partyCurrent));
    if (target && button.matches('.party-room-login')) {
      try { sessionStorage.setItem(pendingKey, JSON.stringify({room:target, until:Date.now()+600000})); } catch {}
    }
    if (panel.open && button.matches('[data-arcade-action="join"],[data-arcade-action="create"],[data-act="party-invite-group"]')) panel.close();
  }, true);
  window.OjjudaPartyRooms = {markup, panelMarkup, sync, open};
})();
