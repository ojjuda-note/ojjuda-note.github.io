(() => {
  'use strict';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const COPY = Object.freeze({ drinking_invite:'친구가 파티게임방에 초대했어요.', visit_gift: '방문 선물', group_invite: '그룹 초대가 도착했어요.', daily_update: '오쭈다에 변경된 내용이 있어요.', broadcast_update: '오쭈다에 새 소식이 있어요.', world_message: '친구에게 새 쪽지가 도착했어요.', reply: '내 카드에 새 답글이 달렸어요.', like: '내 카드에 좋아요가 도착했어요.', inquiry_reply: '내 문의에 답변이 도착했어요.', world_guestbook: '새 방명록이 도착했어요.', world_friend_request: '새 친구 신청이 도착했어요.', world_friend_accepted: '친구 신청이 수락됐어요.', world_comment: '내 사진·영상에 새 댓글이 달렸어요.' });
  const el = (tag, text, cls) => { const item = document.createElement(tag); if (text !== undefined) item.textContent = text; if (cls) item.className = cls; return item; };
  const button = (text, action, cls = 'button') => { const item = el('button', text, cls); item.type = 'button'; item.addEventListener('click', action); return item; };
  const updateLines = (kind, summary) => (kind === 'daily_update' ? summary.split(' · ') : summary
    .replace(/\s+(?=새 게임:)/g, '\n')
    .replace(/([!?])\s+(?=\S)/g, '$1\n')
    .replace(/\.\s+(?=[^\d\s])/g, '.\n').split('\n')).filter(Boolean);
  function updateCopy(kind, summary) {
    const copy = el('div', undefined, 'nn-copy nn-update-copy');
    for (const [index, line] of updateLines(kind, summary).entries()) {
      if (kind === 'daily_update') {
        // Daily headlines are structured as "짧은 제목 — 설명". Render the
        // heading and description as distinct blocks, not a single dense line.
        const parts = /^(.{2,26}?) — (.+)$/u.exec(line);
        if (parts) {
          const section = el('section', undefined, 'nn-update-section nn-update-daily-section');
          section.append(el('strong', parts[1].trim(), 'nn-update-label'));
          section.append(el('p', parts[2].trim(), 'nn-update-detail'));
          copy.append(section);
        } else {
          copy.append(el('p', line, 'nn-update-daily-item'));
        }
        continue;
      }
      if (index === 0 && line.startsWith('오쭈다')) {
        copy.append(el('p', line, 'nn-update-intro'));
        continue;
      }
      const section = el('div', undefined, 'nn-update-section');
      let label = '', detail = line;
      if (line.startsWith('새 게임:')) {
        detail = line.slice('새 게임:'.length).trim();
        const gameNames = detail.split('·').map(name => name.trim()).filter(Boolean);
        label = `🎮 새 게임${gameNames.length > 1 ? ` ${gameNames.length}종` : ''}`;
        if (gameNames.length >= 8) {
          const middle = Math.ceil(gameNames.length / 2);
          section.append(el('strong', label, 'nn-update-label'));
          section.append(el('p', gameNames.slice(0, middle).join(' · '), 'nn-update-detail'));
          section.append(el('p', gameNames.slice(middle).join(' · '), 'nn-update-detail'));
          copy.append(section);
          continue;
        }
      } else if (/^[가-힣]{2} 타짜/.test(line)) {
        label = '✨ 기존 게임 개선';
        detail = '막고' + line.slice(2);
      }
      else if (line.startsWith('일상에는')) {
        label = '🌷 일상 소식';
        detail = line.slice('일상에는'.length).trim();
      }
      if (label) section.append(el('strong', label, 'nn-update-label'));
      section.append(el('p', detail.replace(/·/g, ' · '), 'nn-update-detail'));
      copy.append(section);
    }
    return copy;
  }
  let instance;
  const validApp=app=>['agit','park','pajang'].includes(app);
  const scopeError=error=>error?.message==='notification_app_mismatch'||/notification_app_required|invalid_notification_app/.test(error?.message||'');
  const scopeMessage='알림 연결을 확인하지 못했어요. 새로고침한 뒤 다시 시도해 주세요.';

  function install({ app, client, getUserId = () => null, refreshClosedBadge = true, onOpenCard, onOpenInquiry, onKeepCard, onOpenWorld, canOpenWorldTarget = () => true, allowInviteNavigation = true, onGiftClaimed, onOpenGroup = id => location.assign('/groups/#room=' + encodeURIComponent(id)) } = {}) {
    if (!validApp(app)) return;
    if (instance) return instance.app===app?instance:undefined;
    if (!client?.schema || !client?.auth) return;
    let identity = getUserId() || null, identityRun = 0, viewRun = 0, listRun = 0, countRun = 0;
    let items = [], retentionItems = [], cursor = null, snapshotAt = null, hasMore = false;
    let notificationUnread = 0, retentionUnread = 0, unread = 0, loading = false, saving = false, loadError = '';
    let browsingHistory = false, couponOnly = false, hasCoupons = false;
    let readRefreshPending = false, readRefreshQueued = false;
    let countRequest = null, lastRefresh = 0, priorFocus = null, priorOverflow = '', inertState = [];
    const trigger = button('알림', () => open(), 'btn nn-trigger'); trigger.id = 'note-notifications';
    const badge = el('span', '', 'nn-badge'); badge.id = 'note-notification-badge'; badge.hidden = true; badge.setAttribute('aria-hidden', 'true'); trigger.append(badge);
    trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-controls', 'note-notification-dialog');
    const layer = el('div', undefined, 'nn-backdrop'); layer.id = 'note-notification-backdrop'; layer.hidden = true;
    const panel = el('section', undefined, 'nn-dialog'); panel.id = 'note-notification-dialog'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'note-notification-title'); panel.tabIndex = -1;
    const heading = el('header', undefined, 'nn-heading'), title = el('h2', '알림'); title.id = 'note-notification-title';
    const closeButton = button('닫기', close); heading.append(title, closeButton);
    const toolbar = el('div', undefined, 'nn-toolbar'), summary = el('p', '', 'nn-summary');
    const readAll = button('모두 읽음', () => void markRead(null)); readAll.id = 'note-notifications-read-all';
    const reload = button('새로고침', () => void loadPage()); const toolbarActions=el('div',undefined,'nn-toolbar-actions'); toolbarActions.append(reload,readAll); toolbar.append(summary,toolbarActions);
    const walletLink = el('a', '상품권 보관함 열기', 'button');
    walletLink.href = window.OjjudaPlayScope?.urlFor('/gift.html') || '/gift.html';
    const couponFilter = button('상품권만 보기', () => {
      if (loading || saving || (!hasCoupons && !couponOnly)) return;
      couponOnly = !couponOnly;
      items = []; cursor = snapshotAt = null; hasMore = browsingHistory = false;
      rows.replaceChildren(); footer.replaceChildren(); body.scrollTop = 0;
      void loadPage();
    });
    const body = el('div', undefined, 'nn-body'), rows = el('ul', undefined, 'nn-list'); rows.id = 'note-notification-list'; rows.setAttribute('aria-label', '내 알림');
    const footer = el('div', undefined, 'nn-pagination'); footer.tabIndex = -1;
    const status = el('p', '', 'nn-status'); status.id = 'note-notification-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.setAttribute('aria-atomic', 'true');
    body.append(rows, footer); panel.append(heading, toolbar, body, status); layer.append(panel); document.body.append(layer);
    attach();

    const appRpcs={list_notifications:'list_app_notifications',notification_unread_count:'app_notification_unread_count',notification_summary:'app_notification_summary',mark_notifications_read:'mark_app_notifications_read_state'};
    async function rpc(name, args = {}) {
      const { data, error } = await (appRpcs[name] ? client.rpc(appRpcs[name],{...args,p_app:app}) : client.schema('ojjuda_note').rpc(name,args));
      if (error) throw error;
      if (['list_notifications','notification_summary','mark_notifications_read'].includes(name)&&data?.app!==app) throw Error('notification_app_mismatch');
      if (name==='list_notifications'&&Array.isArray(data.items)&&data.items.some(item=>!item||![app,'common'].includes(item.origin_app))) throw Error('notification_app_mismatch');
      if (name==='mark_notifications_read'&&(!validCount(data.changed)||typeof data.shared!=='boolean')) throw Error('invalid_read_receipt');
      return data;
    }
    const validCount=value=>Number.isSafeInteger(value)&&value>=0;
    const missingSummary=error=>['PGRST202','42883'].includes(error?.code)
      && /\b(?:public\.)?app_notification_summary\b/.test(String(error.message||''));
    const validNoticeId=value=>typeof value==='string'&&value.length>0&&value.length<=512;
    let channel;
    try { channel=new BroadcastChannel('ojjuda-notifications'); } catch { /* Focus and polling remain available. */ }
    function syncBadges() {
      for (const item of document.querySelectorAll('[data-notification-dot]')) item.hidden = unread === 0;
      for(const item of document.querySelectorAll('[data-notification-badge]')) { item.hidden=!unread;item.textContent=unread>99?'99+':String(unread); }
      for (const item of document.querySelectorAll('[data-note-my]')) {
        const label = item.dataset.settingsLabel || '메뉴';
        item.setAttribute('aria-label', unread ? `${label}, 읽지 않은 알림 ${unread}개` : label);
      }
      for(const item of document.querySelectorAll('[data-notifications-open]')) item.setAttribute('aria-label',unread?`알림, 읽지 않은 알림 ${unread}개`:'알림');
    }
    function attach() {
      const slot=document.querySelector('[data-notifications-slot]');if(slot&&trigger.parentElement!==slot)slot.append(trigger);
      syncBadges();
    }
    function scheduleReadRefresh() {
      if (!readRefreshPending || readRefreshQueued) return;
      readRefreshQueued = true;
      queueMicrotask(() => {
        readRefreshQueued = false;
        if (!readRefreshPending || !identity || identity !== userNow() ||
            document.visibilityState === 'hidden' || loading || saving) return;
        if (!layer.hidden) void loadPage();
        else if (!countRequest?.afterRead) {
          // A pre-read snapshot is obsolete. Start one fresh count immediately;
          // later read events share a trailing count if this one is still busy.
          countRequest = null;
          void refreshCount(true);
        }
      });
    }
    function invalidateRead() {
      if (!identity || identity !== userNow()) return;
      readRefreshPending = true;
      countRun++;
      lastRefresh = 0;
      scheduleReadRefresh();
    }
    function announceRead(run,user,shared=false) {
      if (!current(run,user)) return;
      invalidateRead();
      channel?.postMessage({type:'read',user,app,shared:shared===true});
    }
    if (channel) channel.onmessage = event => {
      if (event.data?.type === 'read' && event.data.user === userNow() &&
          validApp(event.data.app) && (event.data.app === app || event.data.shared === true)) invalidateRead();
    };
    document.addEventListener('click',event=>{if(event.target.closest('[data-notifications-open]')){event.preventDefault();open();}});
    const userNow = () => getUserId() || null;
    const current = (run, user) => run === identityRun && user === identity && user === userNow();
    const currentView = (run, user, view) => current(run, user) && view === viewRun && !layer.hidden;
    const focusables = () => [...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),a[href],[tabindex="0"]')].filter(item => !item.hidden && item.getClientRects().length);
    function keepFocus() {
      if (layer.hidden) return;
      const active = document.activeElement;
      if (!panel.contains(active) || active?.disabled || !active?.getClientRects().length) closeButton.focus({ preventScroll: true });
    }
    function setUnread(notifications = notificationUnread, retention = retentionUnread) {
      notificationUnread = Math.max(0, Number.isFinite(Number(notifications)) ? Math.floor(Number(notifications)) : 0);
      retentionUnread = Math.max(0, Number.isFinite(Number(retention)) ? Math.floor(Number(retention)) : 0);
      unread = notificationUnread + retentionUnread;
      toolbar.hidden = !identity; syncBadges();
      badge.textContent = unread > 99 ? '99+' : String(unread); badge.hidden = unread === 0;
      trigger.setAttribute('aria-label', unread ? `알림, 읽지 않은 알림 ${unread}개` : '알림');
      summary.textContent = unread ? `읽지 않은 알림 ${unread}개` : '새 알림이 없어요.';
      updateControls();
    }
    function updateControls() {
      couponFilter.disabled = loading || saving;
      couponFilter.textContent = couponOnly ? '전체 알림 보기' : '상품권만 보기';
      if (app === 'agit' && identity && (hasCoupons || couponOnly)) {
        if (!couponFilter.isConnected) toolbarActions.prepend(couponFilter);
      } else couponFilter.remove();
      title.textContent = couponOnly ? '받은 상품권 알림' : '알림';
      if (couponOnly) {
        readAll.remove();
        if (!walletLink.isConnected) toolbarActions.append(walletLink);
      } else {
        walletLink.remove();
        if (!readAll.isConnected) toolbarActions.append(readAll);
      }
      summary.hidden = !identity || loading || Boolean(loadError);
      reload.disabled=!identity||loading||saving;
      readAll.disabled = !identity || !unread || loading || saving || (!snapshotAt && !retentionItems.some(item => !item.read_at));
      for (const control of rows.querySelectorAll('button')) control.disabled = loading || saving;
      for (const control of footer.querySelectorAll('button')) control.disabled = loading || saving;
      rows.setAttribute('aria-busy', String(loading || saving));
      if (!loading && !saving) scheduleReadRefresh();
    }
    function clearView() {
      couponOnly = hasCoupons = false;
      viewRun++; listRun++; loading = false; saving = false; items = []; retentionItems = [];
      cursor = null; snapshotAt = null; hasMore = false; browsingHistory = false; loadError = '';
      rows.replaceChildren(); footer.replaceChildren(); status.textContent = ''; updateControls();
    }
    function close() {
      clearView();
      if (layer.hidden) return;
      layer.hidden = true; trigger.setAttribute('aria-expanded', 'false');
      for (const [item, wasInert] of inertState) if (item.isConnected) item.inert = wasInert;
      inertState = []; document.body.style.overflow = priorOverflow;
      const focus = priorFocus; priorFocus = null;
      if (focus?.isConnected && !focus.closest('[inert]') && focus.getClientRects().length) focus.focus({ preventScroll: true });
    }
    let pollTimer=null, pageAway=false;
    function syncPolling(){
      const visible=identity&&!pageAway&&document.visibilityState==='visible';
      if(!visible){clearInterval(pollTimer);pollTimer=null;}
      else if(pollTimer===null)pollTimer=setInterval(()=>{
        if(!pageAway&&document.visibilityState==='visible'&&!loading&&!saving)void refresh({force:false});
      },15000);
    }
    function changeIdentity(next) {
      if (next === identity) return false;
      document.querySelector('dialog.nn-detail-dialog[open]')?.close();
      identityRun++; countRun++; readRefreshPending = false; countRequest = null; lastRefresh = 0; close(); identity = next; setUnread(0, 0); syncPolling();
      return true;
    }
    function showEmpty(text) { const row = el('li', text, 'nn-empty'); rows.replaceChildren(row); }
    function showLogin() {
      showEmpty('로그인하면 내 알림을 확인할 수 있어요.');
      const login = el('a', '로그인', 'button');
      const params = new URLSearchParams({auth:'login', next:app === 'park' ? 'note' : app === 'pajang' ? 'pajang' : 'world'});
      const currentUrl = new URL(location.href);
      if (app === 'agit') {
        const tab = currentUrl.searchParams.get('tab');
        params.set('tab', ['hub','group','arcade','my'].includes(tab) ? tab : 'hub');
      } else if (app === 'park' && UUID.test(currentUrl.searchParams.get('card') || '')) {
        params.set('card', currentUrl.searchParams.get('card'));
      }
      const path = '/?' + params;
      login.href = window.OjjudaInvite?.withReferral(path) || path;
      footer.replaceChildren(login);
    }
    const retentionCount = values => values.filter(item => !item.read_at).length;
    const validRetention = item => item && UUID.test(item.id || '') && UUID.test(item.card_id || '')
      && Number.isFinite(Date.parse(item.created_at)) && Number.isFinite(Date.parse(item.archive_due_at));
    const noticeItems = () => [...items, ...retentionItems].sort((a, b) =>
      Date.parse(b.created_at) - Date.parse(a.created_at) || String(b.id).localeCompare(String(a.id)));
    function receivedCoupon(item) {
      if (app !== 'agit' || item.origin_app !== 'agit' || item.source !== 'world' ||
          item.kind !== 'world_message' || item.target_type !== 'message' || !canOpenWorldTarget('message')) return null;
      const coupon = item.coupon;
      return coupon && UUID.test(coupon.id) && typeof coupon.title === 'string' && coupon.title.trim() &&
        /^\d{4}-\d{2}-\d{2}$/.test(coupon.expires_on) ? coupon : null;
    }
    function rowFor(item) {
      const historical = item.coupon_history === true && !!receivedCoupon(item);
      const row = el('li', undefined, `nn-item${item.read_at || historical ? '' : ' nn-unread'}`); row.dataset.notificationId = item.id; row.tabIndex = -1;
      const retention = item.kind === 'retention';
      const gift = item.kind === 'visit_gift';
      const coupon = receivedCoupon(item);
      const update = ['daily_update','broadcast_update'].includes(item.kind)
        && typeof item.summary === 'string' && item.summary.length <= 200;
      const cardAction = app === 'park' && (retention || ['reply','like'].includes(item.kind))
        && UUID.test(item.card_id || '') && typeof onOpenCard === 'function';
      const worldAction = app === 'agit' && item.source==='world' && validNoticeId(item.target_id)
        && ['guestbook','friends','media','message'].includes(item.target_type)
        && canOpenWorldTarget(item.target_type) && typeof onOpenWorld==='function';
      const message = retention
        ? item.reason === 'parent_due' ? '상위 카드와 함께 공개 종료 예정이에요.' : '내 카드가 곧 공개 종료돼요.'
        : item.kind === 'drinking_invite' ? `${item.sender_name || '친구'}님이 ‘${item.room_title || '파티게임방'}’에 초대했어요.`
        : item.kind === 'group_invite' && item.group_name ? `${item.sender_name || '방장'}님이 ‘${item.group_name}’ 그룹에 초대했어요.` : COPY[item.kind];
      const inquiryAction = item.kind === 'inquiry_reply' && UUID.test(item.inquiry_id || '') && typeof onOpenInquiry === 'function';
      const detailAction = update || gift;
      const text = update ? updateCopy(item.kind, item.summary) : (cardAction || worldAction || inquiryAction)
        ? button(message, () => void openItem(item), 'nn-copy nn-card-link') : el('p', coupon ? coupon.title : message, 'nn-copy');
      const meta = el('div', undefined, 'nn-meta'), source = el('span',item.source==='updates'?'오쭈다':item.kind==='drinking_invite'?'파티게임':item.kind==='group_invite'?'그룹':item.kind==='inquiry_reply'?'문의':item.source==='world'?(item.kind==='world_message'?'쪽지':'친구'):'익명카드','nn-source'), state = el('span', item.read_at ? '읽음' : '안 읽음');
      const time = el('time'); const created = new Date(item.created_at);
      if (Number.isFinite(created.getTime())) { time.dateTime = created.toISOString(); time.textContent = created.toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
      if (gift) {
        source.textContent = '오쭈다 선물';
        const parts = [];
        if (item.first_visit_ju) parts.push('첫 방문 선물 ' + item.first_visit_ju.toLocaleString('ko-KR') + ' ZU');
        if (item.launch_ju) parts.push('타로카드·사주·바이오리듬 오픈 기념 ' + item.launch_ju.toLocaleString('ko-KR') + ' ZU');
        const amount = (item.first_visit_ju + item.launch_ju).toLocaleString('ko-KR');
        text.textContent = parts.join(' + ') + (item.claimed ? '. 총 ' + amount + ' ZU를 받았어요.' : '. 확인을 누르면 총 ' + amount + ' ZU를 받아요.');
        state.textContent = item.claimed ? '지급 완료' : '받기 전';
      }
      if (coupon) source.textContent = '받은 상품권';
      if (historical) state.textContent = '이전 지급';
      meta.append(source, state, time);
      if (retention) {
        const due = new Date(item.archive_due_at);
        meta.append(el('span', `공개 종료 ${due.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })}`));
        row.append(text, el('p', (item.body || '내용 없는 카드').slice(0, 100), 'nn-retention-preview'));
      } else if (coupon) {
        row.append(text, el('p', '사용기한 ' + coupon.expires_on, 'nn-summary'));
      } else row.append(text);
      const actions = el('div', undefined, 'nn-actions');
      if (detailAction) { const control=button(gift?'선물 보기':'소식 자세히 보기',()=>void openItem(item));control.dataset.notificationOpen=item.id;actions.append(control); }
      if (gift && !item.claimed) actions.append(button('선물 받기', () => void claimGift(item)));
      if (['group_invite','drinking_invite'].includes(item.kind) && UUID.test(item.target_id || '')) {
        for (const [action, label] of [['accept','수락'],['decline','거절']]) {
          const control = button(label, () => void respondInvite(item, action));
          if(item.kind==='group_invite') control.dataset.groupInviteAction=action;
          else control.dataset.drinkingInviteAction=action; actions.append(control);
        }
      }
      const world=item.source==='world';
      const target = world ? item.target_id : item.kind === 'inquiry_reply' ? item.inquiry_id : item.card_id;
      const action = world ? onOpenWorld : item.kind === 'inquiry_reply' ? onOpenInquiry : onOpenCard;
      if ((world ? validNoticeId(target)&&['guestbook','friends','media','message'].includes(item.target_type)&&canOpenWorldTarget(item.target_type) : UUID.test(target || '')) && typeof action === 'function') {
        const openButton = button(coupon ? '상품권 보기' : world ? ({guestbook:'방명록 보기',friends:'친구 보기',media:'사진·댓글 보기',message:'쪽지 읽기'}[item.target_type]||'보기') : item.kind === 'inquiry_reply' ? '답변 보기' : '카드 보기', () => void openItem(item)); openButton.dataset.notificationOpen = item.id; actions.append(openButton);
      }
      if (retention && typeof onKeepCard === 'function') actions.append(button('10 ZU로 영구보관', () => void keepCard(item)));
      if (!gift && !historical && !item.read_at) { const readButton = button('읽음 표시', () => void (retention ? markRetentionRead(item) : markRead([item.id]))); readButton.dataset.notificationRead = item.id; actions.append(readButton); }
      row.append(meta, actions);
      // A tap anywhere on a navigable notification opens the same verified target.
      // Invite/claim/read buttons retain their distinct actions and never auto-accept.
      if (detailAction || cardAction || worldAction || inquiryAction) {
        row.classList.add('nn-navigable');
        row.addEventListener('click', event => {
          if (event.target.closest('button,a,input,select,textarea,label')) return;
          void openItem(item);
        });
      }
      return row;
    }
    function render(retryMore = false, firstNewId = null) {
      const active = document.activeElement;
      const focusedRow = active?.closest('[data-notification-id]');
      const focusId = focusedRow?.dataset.notificationId;
      if (!retryMore) {
        const visible = noticeItems();
        rows.replaceChildren(...visible.map(rowFor));
        if (!visible.length) showEmpty(loadError?'알림을 불러오지 못했어요.':couponOnly?'받은 상품권 알림이 없어요.':'아직 받은 알림이 없어요.');
      }
      footer.replaceChildren();
      if (!retryMore && hasMore && cursor) { const more = button('알림 더 보기', () => void loadPage(true)); more.id = 'note-notifications-more'; footer.append(more); }
      if (loadError) footer.append(button('다시 시도', () => void loadPage(retryMore)));
      updateControls();
      if (active === footer) {
        const firstNew = firstNewId && [...rows.children].find(row => row.dataset.notificationId === firstNewId);
        const target = firstNew || footer.querySelector('button') || rows.querySelector('[data-notification-id]:last-child') || closeButton;
        target.focus();
      } else if (focusId) {
        const row = [...rows.children].find(item => item.dataset.notificationId === focusId);
        const target = active === focusedRow ? row : (row?.querySelector('button') || row);
        target?.focus({ preventScroll: true });
      }
      keepFocus();
    }
    async function loadPage(more = false) {
      if (loading || saving || layer.hidden || !identity || identity !== userNow()) return;
      const run = identityRun, user = identity, view = viewRun, request = ++listRun;
      const after = more ? cursor : null;
      if (more) {
        browsingHistory = true;
        if (footer.contains(document.activeElement)) footer.focus({ preventScroll: true });
      } else readRefreshPending = false;
      loading = true; countRun++; status.textContent = '알림을 불러오는 중이에요.';
      updateControls(); keepFocus();
      const requests = [rpc('list_notifications', { p_limit: 30, ...(couponOnly ? {p_coupon_only:true} : {}),
        p_before_created_at: after?.created_at || null, p_before_id: after?.id || null })];
      if (!more && app === 'park') requests.push(rpc('list_retention_alerts'));
      const results = await Promise.allSettled(requests);
      if (!currentView(run, user, view) || request !== listRun) return;
      if (readRefreshPending && document.visibilityState === 'visible') {
        loading = false;
        return loadPage();
      }
      const normal = results[0], retention = results[1];
      const wrongApp=normal.status==='rejected'&&scopeError(normal.reason);
      let generalOk = false, retentionOk = more || app !== 'park', firstNewId;
      if(wrongApp){hasCoupons=false;items=[];cursor=null;snapshotAt=null;hasMore=false;browsingHistory=false;setUnread(0,retentionUnread);}
      if (normal.status === 'fulfilled' && normal.value && Array.isArray(normal.value.items)) {
        const data = normal.value;
        hasCoupons = app === 'agit' && data.has_coupon_notifications === true;
        const incoming = data.items.filter(item => item && (!couponOnly || receivedCoupon(item)) && validNoticeId(item.id) && Object.hasOwn(COPY, item.kind) && Number.isFinite(Date.parse(item.created_at)));
        const merged = new Map((more ? items : []).map(item => [item.id, item]));
        if (more) firstNewId = incoming.find(item => !merged.has(item.id))?.id;
        for (const item of incoming) merged.set(item.id, item);
        items = [...merged.values()];
        if (!more) {
          snapshotAt = Number.isFinite(Date.parse(data.as_of)) ? data.as_of : null;
          browsingHistory = false;
        }
        cursor = data.next_cursor && validNoticeId(data.next_cursor.id) && Number.isFinite(Date.parse(data.next_cursor.created_at)) ? data.next_cursor : null;
        hasMore = Boolean(data.has_more && cursor);
        setUnread(data.unread_count); generalOk = true;
      }
      if (!more && retention?.status === 'fulfilled' && Array.isArray(retention.value)) {
        retentionItems = retention.value.filter(validRetention).map(item => ({ ...item, originalKind: item.kind, kind: 'retention' }));
        setUnread(notificationUnread, retentionCount(retentionItems)); retentionOk = true;
      }
      loading = false;
      loadError = !generalOk && !retentionOk ? '알림을 불러오지 못했어요.'
        : !generalOk ? '일반 알림을 불러오지 못했어요.'
          : !retentionOk ? '삭제 예정 카드 목록을 불러오지 못했어요.' : '';
      status.textContent = wrongApp ? scopeMessage : loadError ? `${loadError} 다시 시도해 주세요.` : '';
      if (generalOk || (!more && retentionOk)) lastRefresh = Date.now();
      render(more && !generalOk, firstNewId);
      return !loadError;
    }
    async function refreshCount(force = false) {
      if (!refreshClosedBadge && layer.hidden) return;
      const user = identity, run = identityRun;
      if (!user || user !== userNow() || document.visibilityState === 'hidden') return;
      if (countRequest?.user === user && countRequest.run === run) return countRequest.promise;
      if (!force && !readRefreshPending && Date.now() - lastRefresh < 15000) return;
      const request = ++countRun, holder = { user, run, afterRead: readRefreshPending, promise: null };
      readRefreshPending = false;
      countRequest = holder;
      holder.promise = (async () => {
        try {
          try {
            const counts = await rpc('notification_summary');
            if (current(run, user) && request === countRun && counts
              && validCount(counts.notifications) && validCount(counts.retention)) {
              setUnread(counts.notifications, app === 'park' ? counts.retention : 0);
            }
            return;
          } catch (error) {
            if(scopeError(error)){
              if(current(run,user)&&request===countRun){clearView();setUnread(0,0);status.textContent=scopeMessage;}
              return;
            }
            // Older deployments may not have the summary RPC yet. Other errors
            // retain the last good counts and must not multiply failed requests.
            if (!missingSummary(error)) return;
          }
          if (!current(run, user) || request !== countRun) return;
          const [normal, retention] = await Promise.allSettled([
            rpc('notification_unread_count'), app === 'park' ? rpc('list_retention_alerts') : []
          ]);
          if (current(run, user) && request === countRun) {
            const normalOk = normal.status === 'fulfilled' && validCount(normal.value);
            const retentionOk = retention.status === 'fulfilled' && Array.isArray(retention.value);
            if (normalOk) setUnread(normal.value);
            if (retentionOk) {
              setUnread(notificationUnread, retentionCount(retention.value.filter(validRetention)));
            }
          }
        }
        finally {
          if (countRequest === holder) {
            // Throttle passive refreshes after a timeout as well as after a successful read.
            if (current(run, user) && request === countRun) lastRefresh = Date.now();
            countRequest = null;
            scheduleReadRefresh();
          }
        }
      })();
      return holder.promise;
    }
    async function markRead(ids) {
      if (saving || loading || !identity || layer.hidden || identity !== userNow()) return;
      const expected = ids ? items.find(item => item.id === ids[0])?.created_at : null;
      const pendingRetention = ids ? [] : retentionItems.filter(item => !item.read_at);
      if (ids ? !expected : !snapshotAt && !pendingRetention.length) return;
      const run = identityRun, user = identity, view = viewRun;
      saving = true; countRun++; status.textContent = '읽음으로 표시하는 중이에요.'; updateControls(); keepFocus();
      const requests = [];
      if (ids || snapshotAt) requests.push(rpc('mark_notifications_read', {
        p_ids: ids, p_expected_created_at: expected, p_before: ids ? null : snapshotAt }));
      for (const item of pendingRetention) requests.push(rpc('mark_retention_alert_read', { p_id: item.id }));
      const results = await Promise.allSettled(requests);
      const changed=results.filter(result=>result.status==='fulfilled'&&(!result.value?.app||result.value.changed>0));
      if(changed.length)announceRead(run,user,changed.some(result=>result.value?.shared===true));
      if (!currentView(run, user, view)) return;
      saving = false; updateControls();
      const failed = results.some(result => result.status === 'rejected');
      const refreshed = await loadPage();
      if (!currentView(run, user, view)) return;
      status.textContent = failed ? '일부 알림을 읽음으로 표시하지 못했어요. 다시 시도해 주세요.'
        : refreshed ? ids ? '읽음으로 표시했어요.' : '모두 읽음으로 표시했어요.'
          : '읽음 표시는 저장됐지만 목록을 다시 불러오지 못했어요. 다시 시도해 주세요.';
      if (!refreshed) { countRequest = null; void refreshCount(true); }
    }
    async function claimGift(item) {
      if (saving || loading || !identity || identity !== userNow() || item.claimed || !items.includes(item)) return;
      const user = identity, run = identityRun, view = viewRun;
      saving = true; status.textContent = '선물을 받고 있어요.'; updateControls();
      try {
        const {data,error} = await client.rpc('claim_visit_gift', {p_member:user});
        if (error || !Number.isSafeInteger(data?.amount) || data.amount <= 0) throw error || Error('invalid_receipt');
        if (!current(run,user)) return;
        announceRead(run,user,data.replayed!==true); onGiftClaimed?.(user);
        if (!currentView(run,user,view)) return;
        item.claimed = true; item.read_at ||= new Date().toISOString();
        saving = false; render(); await loadPage();
        if (currentView(run,user,view)) status.textContent = data.replayed ? '이미 받은 선물이에요.' : data.amount.toLocaleString('ko-KR') + ' ZU를 받았어요.';
      } catch {
        if (currentView(run,user,view)) status.textContent = '지급을 확인하지 못했어요. 다시 눌러 주세요.';
      } finally {
        if (currentView(run,user,view)) { saving = false; updateControls(); }
      }
    }
    async function markRetentionRead(item) {
      if (saving || loading || !identity || layer.hidden || identity !== userNow() || !retentionItems.some(value => value.id === item.id)) return;
      const run = identityRun, user = identity, view = viewRun;
      saving = true; status.textContent = '읽음으로 표시하는 중이에요.'; updateControls(); keepFocus();
      let failed = false;
      try { await rpc('mark_retention_alert_read', { p_id: item.id }); }
      catch { failed = true; }
      if(!failed)announceRead(run,user);
      if (!currentView(run, user, view)) return;
      saving = false;
      if (failed) { status.textContent = '읽음 표시를 저장하지 못했어요. 다시 눌러 주세요.'; updateControls(); return; }
      const refreshed = await loadPage();
      if (currentView(run, user, view)) status.textContent = refreshed ? '읽음으로 표시했어요.' : '목록을 다시 불러오지 못했어요.';
    }
    async function markSeenOnNavigate(item) {
      if (item.read_at || (item.coupon_history === true && receivedCoupon(item))) return;
      const run = identityRun, user = identity;
      try {
        if(item.kind==='retention'){
          await rpc('mark_retention_alert_read',{p_id:item.id});announceRead(run,user);
        }else{
          const result=await rpc('mark_notifications_read',{p_ids:[item.id],p_expected_created_at:item.created_at,p_before:null});
          if(result.changed>0)announceRead(run,user,result.shared===true);
        }
      } catch { /* The destination still checks access; an unsuccessful read stays unread. */ }
    }
    function openDetail(item) {
      const owner=identity,run=identityRun;
      const gift=item.kind==='visit_gift';
      const dialog=el('dialog',undefined,'nn-detail-dialog');
      const title=el('h2',gift?'오쭈다 선물':'오쭈다 새 소식');title.id='nn-detail-title';
      dialog.setAttribute('aria-labelledby',title.id);
      const header=el('header',undefined,'nn-heading');
      header.append(title,button('닫기',()=>dialog.close()));
      dialog.append(header);
      if(gift){
        const total=(Number(item.first_visit_ju)||0)+(Number(item.launch_ju)||0);
        dialog.append(el('p',total.toLocaleString('ko-KR')+' ZU','nn-detail-amount'),el('p',item.claimed?'지급 완료 · 잔액과 내역에서 확인할 수 있어요.':'받기 전 · 아래에서 직접 선물을 받을 수 있어요.'));
        if(item.claimed){
          dialog.append(button('ZU 잔액·내역 보기',()=>{dialog.close();if(owner===userNow())window.OjjudaCharge?.open?.();}));
        }else{
          const receive=button('선물 받기',async()=>{
            if(!current(run,owner)||receive.disabled)return;
            receive.disabled=true;
            const status=el('p','선물 지급을 확인하고 있어요.');status.setAttribute('role','status');dialog.append(status);
            try{
              const {data,error}=await client.rpc('claim_visit_gift',{p_member:owner});
              if(error||!Number.isSafeInteger(data?.amount)||data.amount<=0)throw error||Error('invalid_receipt');
              if(!current(run,owner))return;
              announceRead(run,owner,data.replayed!==true);onGiftClaimed?.(owner);
              if(!dialog.open)return;
              void refresh({force:true});
              status.textContent=data.replayed?'이미 받은 선물이에요.':data.amount.toLocaleString('ko-KR')+' ZU를 받았어요.';
              receive.replaceWith(button('ZU 잔액·내역 보기',()=>{dialog.close();if(owner===userNow())window.OjjudaCharge?.open?.();}));
            }catch{if(dialog.open){status.textContent='지급 여부를 확인하지 못했어요. 다시 시도해 주세요.';receive.disabled=false;}}
          });
          dialog.append(receive);
        }
      }else{
        dialog.append(updateCopy(item.kind,item.summary));
        const when=el('p',new Date(item.created_at).toLocaleString('ko-KR'),'nn-summary');
        dialog.append(when);
      }
      dialog.append(button('알림 목록으로',()=>{dialog.close();if(owner===userNow())open();}));
      document.body.append(dialog);
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});
      dialog.showModal();
    }
    async function openItem(item) {
      if (saving || loading || !noticeItems().some(value => value.id === item.id && value.kind === item.kind)) return;
      const run=identityRun,user=identity,view=viewRun,world=item.source==='world';
      if(!currentView(run,user,view))return;
      if(item.kind==='visit_gift'||(['daily_update','broadcast_update'].includes(item.kind)&&typeof item.summary==='string'&&item.summary.length<=200)){
        if(item.kind!=='visit_gift'||item.claimed)void markSeenOnNavigate(item);
        close();openDetail(item);return;
      }
      const target=world?item.target_id:item.kind==='inquiry_reply'?item.inquiry_id:item.card_id;
      const action=world?onOpenWorld:item.kind==='inquiry_reply'?onOpenInquiry:onOpenCard;
      if(typeof action!=='function'||!(world?validNoticeId(target)&&['guestbook','friends','media','message'].includes(item.target_type)&&canOpenWorldTarget(item.target_type):UUID.test(target||'')))return;
      if (!currentView(run,user,view)) return;
      if (app === 'park' && ['reply','like','retention'].includes(item.kind)) {
        void markSeenOnNavigate(item);
        close(); action(target); return;
      }
      void markSeenOnNavigate(item);
      if(!currentView(run,user,view))return;
      const coupon = receivedCoupon(item);
      if (coupon) {
        updateControls();
        const path = '/gift.html?id=' + coupon.id;
        location.assign(window.OjjudaPlayScope?.urlFor(path) || path);
      } else {
        close();
        if(world)action(item.target_type,target);else action(target);
      }
    }
    async function respondInvite(item, action) {
      if (saving || loading || !identity || identity !== userNow() || !items.some(value => value.id === item.id && ['group_invite','drinking_invite'].includes(value.kind))) return;
      const run=identityRun,user=identity,view=viewRun;
      const row=[...rows.children].find(node=>node.dataset.notificationId===item.id);
      const field=action==='accept'&&item.kind==='group_invite'?row?.querySelector('input[type=password]'):null;
      if(field&&!field.reportValidity())return;
      saving=true;status.textContent='초대를 처리하고 있어요.';updateControls();keepFocus();
      try {
        const drinking=item.kind==='drinking_invite';
        const {data,error}=drinking
          ? await client.rpc('arcade_friend_invite',{p_action:action,p_id:item.target_id})
          : await client.rpc('group_invitation',{p_action:action,p_payload:{id:item.target_id,...(field?{password:field.value}:{})}});
        if(error)throw error;
        if(!current(run,user))return;
        if(!drinking&&action==='accept'&&data?.ok===false&&data.reason?.startsWith('password_')){
          if(!currentView(run,user,view)||!row?.isConnected)return;
          let input=field;
          if(!input){
            const label=el('label','그룹 비밀번호 ','nn-group-password');
            input=el('input');input.type='password';input.required=true;input.autocomplete='current-password';
            input.maxLength=72;input.setAttribute('autocapitalize','none');input.spellcheck=false;
            label.append(input);row.querySelector('.nn-actions').before(label);
            input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();void respondInvite(item,'accept');}});
          }
          status.textContent=data.message||'그룹 비밀번호를 입력해 주세요.';input.focus();input.select();return;
        }
        announceRead(run,user);
        if(!currentView(run,user,view))return;
        saving=false;
        if(allowInviteNavigation && drinking && action==='accept'){
          if(data?.kind!=='drinking' || !/^[A-Z0-9]{6}$/.test(data.code)) throw Error('room_unavailable');
          close();location.assign('/games/drinking/?room='+data.code);return;
        }
        if(allowInviteNavigation && action==='accept' && UUID.test(data?.room_id||'')) {close();onOpenGroup(data.room_id);return;}
        await loadPage();
        if(currentView(run,user,view))status.textContent=action==='decline'?'초대를 거절했어요.':'초대를 수락했어요.';
      } catch(error) {
        if(!currentView(run,user,view))return;
        saving=false;await loadPage();
        if(currentView(run,user,view))status.textContent=item.kind==='drinking_invite'
          ? (/room_in_progress/.test(error?.message)?'참여 중인 방을 먼저 나가 주세요.':'입장할 수 없는 초대예요. 친구에게 다시 초대해 달라고 해 주세요.')
          : error?.message||'초대를 처리하지 못했어요. 다시 시도해 주세요.';
      } finally {if(currentView(run,user,view)){saving=false;updateControls();}}
    }
    async function keepCard(item) {
      if (saving || loading || item.kind !== 'retention' || !retentionItems.some(value => value.id === item.id)
        || typeof onKeepCard !== 'function') return;
      const run=identityRun,user=identity,view=viewRun;
      if (!currentView(run,user,view)) return;
      if (app === 'park' && ['reply','like','retention'].includes(item.kind)) {
        void markSeenOnNavigate(item);
        close(); onKeepCard(item.card_id,item.originalKind); return;
      }
      saving=true;updateControls();keepFocus();await markSeenOnNavigate(item);
      if(!currentView(run,user,view))return;
      saving=false;close();onKeepCard(item.card_id,item.originalKind);
    }
    function open() {
      changeIdentity(userNow());
      if (!layer.hidden) { closeButton.focus({ preventScroll: true }); return; }
      priorFocus = document.activeElement; priorOverflow = document.body.style.overflow;
      inertState = [...document.body.children].filter(item => item !== layer && item instanceof HTMLElement).map(item => [item, item.inert]);
      for (const [item] of inertState) item.inert = true;
      layer.hidden = false; trigger.setAttribute('aria-expanded', 'true'); document.body.style.overflow = 'hidden'; closeButton.focus({ preventScroll: true });
      if (!identity) { showLogin(); updateControls(); return; }
      void loadPage();
    }
    async function refresh(options = {}) {
      changeIdentity(userNow());
      if (!identity || document.visibilityState === 'hidden') return;
      const force = options.force !== false;
      if (!force && !readRefreshPending && Date.now() - lastRefresh < 15000) return;
      // While reading older pages, passive updates must leave rows, focus and retry controls intact.
      if (!layer.hidden && browsingHistory && !force && !readRefreshPending) {
        if (!loading && !saving) return refreshCount(false);
        return;
      }
      if (!layer.hidden) return loadPage();
      return refreshCount(force);
    }
    layer.addEventListener('click', event => { if (event.target === layer) close(); });
    layer.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
      if (event.key !== 'Tab') return;
      event.stopPropagation();
      const controls = focusables(), first = controls[0], last = controls.at(-1);
      if (!controls.length) { event.preventDefault(); panel.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    });
    window.addEventListener('ojjuda:messages-read', event => {
      const messageApp=event.detail?.app;
      if(messageApp!==app)return;
      announceRead(identityRun,userNow());
    });
    const resume=()=>{if(!pageAway&&document.visibilityState==='visible')void refresh({force:false});};
    window.addEventListener('focus',resume);
    document.addEventListener('visibilitychange',()=>{syncPolling();resume();});
    window.addEventListener('pagehide',()=>{pageAway=true;syncPolling();});
    window.addEventListener('pageshow',event=>{pageAway=false;syncPolling();if(event.persisted)resume();});
    client.auth.onAuthStateChange((_event, session) => {
      const next = session?.user?.id || null;
      const changed = changeIdentity(next);
      if (changed || !lastRefresh) {
        const run = identityRun;
        // Supabase auth callbacks must return before issuing another client request.
        setTimeout(() => { if (run === identityRun && next === userNow() && !pageAway && document.visibilityState==='visible') void refresh(); }, 0);
      }
    });
    setUnread(0); trigger.setAttribute('aria-expanded', 'false');
    instance = Object.freeze({ app, open, close, refresh, attach, isOpen:()=>!layer.hidden });
    syncPolling();
    setTimeout(resume,0);
    return instance;
  }
  window.OjjudaNotifications = window.OjjudaNoteNotifications = Object.freeze({ install });
})();
