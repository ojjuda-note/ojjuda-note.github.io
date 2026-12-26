/* Shared coin catalogue. Beta credits and the daily allowance are verified by
 * the server; paid checkout remains unavailable while no provider is connected.
 */
(() => {
  'use strict';
  if (window.OjjudaCharge) return;
  const packages = Object.freeze([
    { id: 'p1000', won: 1000, coins: 10 },
    { id: 'p3000', won: 3000, coins: 30 },
    { id: 'p5000', won: 5000, coins: 50, bonus: 5 },
    { id: 'p10000', won: 10000, coins: 100, bonus: 10 },
    { id: 'p30000', won: 30000, coins: 300, bonus: 35 },
    { id: 'p50000', won: 50000, coins: 500, bonus: 50 }
  ].map(Object.freeze));
  const number = value => value.toLocaleString('ko-KR');
  const total = pack => pack.coins + (pack.bonus || 0);
  let options = {}, dialog, opener, selected = packages[0], balanceRun = 0, pendingBalance = null;
  let installedClient = null, subscription = null, state = null, busy = false;

  function select(pack) {
    selected = pack;
    for (const button of dialog.querySelectorAll('[data-ju-pack]')) {
      button.setAttribute('aria-pressed', String(button.dataset.juPack === pack.id));
    }
    dialog.querySelector('[data-ju-selected]').textContent = `${number(pack.coins)} ZU${pack.bonus ? ` + 보너스 ${number(pack.bonus)} ZU` : ''}`;
    dialog.querySelector('[data-ju-total]').textContent = `총 ${number(total(pack))} ZU`;
    dialog.querySelector('[data-ju-price]').textContent = state?.enabled ? '0원 (베타 무료)' : `${number(pack.won)}원`;
    updateButton();
  }

  function updateButton() {
    if (!dialog) return;
    const button = dialog.querySelector('.ju-charge-checkout');
    button.disabled = busy || !state?.ok || !state.enabled || state.left < 1 || !options.getUserId?.();
    button.textContent = busy ? '충전 중…' : !options.getUserId?.() ? '로그인 후 무료 충전'
      : !state ? '충전 정보 확인 중' : !state.ok ? '충전 정보를 다시 확인해 주세요'
      : !state.enabled ? '결제 준비 중' : state.left < 1 ? '오늘 무료 충전을 모두 받았어요'
      : `${number(total(selected))} ZU 무료 충전`;
    for (const pack of dialog.querySelectorAll('[data-ju-pack]')) pack.disabled = busy;
  }

  async function refreshMovements(run,userId,list) {
    try {
      const {data,error} = await options.client.from('zu_balance_history').select('delta,balance_after,created_at')
        .eq('user_id',userId).order('id',{ascending:false}).limit(30);
      if (run !== balanceRun || !dialog.open || options.getUserId?.() !== userId) return;
      if (error || !Array.isArray(data)) throw Error('history_unavailable');
      list.replaceChildren();
      if (!data.length) {list.textContent='아직 기록된 잔액 변경이 없어요.';return;}
      for (const item of data) {
        if (!Number.isSafeInteger(item.delta)||!Number.isSafeInteger(item.balance_after)||item.delta===0) continue;
        const row=document.createElement('li'),time=new Date(item.created_at);
        row.textContent=(Number.isFinite(time.getTime())?time.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})+' · ':'')
          +(item.delta>0?'+' : '')+number(item.delta)+' ZU · 이후 잔액 '+number(item.balance_after)+' ZU';
        list.append(row);
      }
    } catch {
      if (run===balanceRun&&dialog.open&&options.getUserId?.()===userId) list.textContent='내역을 확인하지 못했어요. 새로고침해 주세요.';
    }
  }

  async function refreshHistory(run,userId) {
    const list = dialog.querySelector('[data-ju-history]');
    const movements = dialog.querySelector('[data-zu-movements]');
    movements.textContent = userId?'잔액 변경 확인 중…':'로그인 후 확인할 수 있어요.';
    if (userId) void refreshMovements(run,userId,movements);
    list.replaceChildren();
    list.textContent = userId ? '충전 내역 확인 중…' : '로그인 후 확인할 수 있어요.';
    if (!userId) return;
    try {
      const {data,error} = await options.client.from('coin_charges').select('coins,free,created_at')
        .eq('user_id',userId).order('created_at',{ascending:false}).limit(30);
      if (run !== balanceRun || !dialog.open || options.getUserId?.() !== userId) return;
      if (error || !Array.isArray(data)) throw Error('history_unavailable');
      list.replaceChildren();
      if (!data.length) {list.textContent='확인된 충전 내역이 없어요.';return;}
      for (const item of data) {
        if (!Number.isSafeInteger(item.coins) || item.coins <= 0) continue;
        const row = document.createElement('li');
        const time = new Date(item.created_at);
        row.textContent = (Number.isFinite(time.getTime()) ? time.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})+' · ' : '')
          + (item.free ? '무료 충전' : '충전') + ' · +' + number(item.coins)+' ZU';
        list.append(row);
      }
    } catch {
      if (run === balanceRun && dialog.open && options.getUserId?.() === userId) list.textContent='내역을 확인하지 못했어요. 아래 새로고침으로 다시 확인해 주세요.';
    }
  }

  async function refreshBalance() {
    if (!dialog?.open) return;
    const userId = options.getUserId?.();
    if (pendingBalance?.run === balanceRun && pendingBalance.userId === userId) return;
    const run = ++balanceRun;
    const balance = dialog.querySelector('[data-ju-balance]');
    const login = dialog.querySelector('[data-ju-login]');
    const remaining = dialog.querySelector('[data-ju-remaining]');
    state = null;
    void refreshHistory(run,userId);
    login.hidden = !!userId;
    const destination = ['note','pajang'].includes(options.source) ? options.source : 'world';
    const fromSettings = destination === 'world' && new URLSearchParams(location.search).get('tab') === 'my';
    login.href = '/?auth=login&next=' + destination + (fromSettings ? '&from=agit-settings' : '');
    balance.textContent = userId ? '확인 중' : '로그인 후 확인';
    remaining.textContent = userId ? '남은 횟수 확인 중' : '로그인 후 남은 횟수를 확인할 수 있어요';
    updateButton();
    if (!userId || !options.client) {
      if (userId) balance.textContent = '확인할 수 없어요';
      return;
    }
    pendingBalance = {run, userId};
    try {
      const { data, error } = await options.client.rpc('beta_charge_status');
      if (run !== balanceRun || !dialog.open || options.getUserId?.() !== userId) return;
      if (error || !data?.ok || !Number.isSafeInteger(data.coins) || !Number.isSafeInteger(data.left)) throw new Error('status_unavailable');
      state = data;
      balance.textContent = `${number(data.coins)} ZU`;
      remaining.textContent = data.enabled ? `오늘 ${data.limit}회 중 ${data.left}회 남았어요` : '무료 충전이 종료되었어요';
      dialog.querySelector('[data-ju-beta-title]').textContent = data.enabled ? `베타 기간 · 하루 ${data.limit}회 무료` : 'ZU 충전';
      dialog.querySelector('#ju-charge-payment-status').textContent = data.enabled
        ? '오쭈다 라운지·오쭈다 마음·오쭈다 소개팅의 무료 횟수는 함께 계산돼요. 매일 밤 12시(한국 시간)에 다시 받을 수 있어요.'
        : '현재 유료 결제를 준비 중이에요. 결제 연결이 완료되면 이용할 수 있어요.';
      dialog.classList.toggle('ju-charge-beta', data.enabled);
      select(selected);
      options.onBalance?.(data.coins, userId);
    } catch {
      if (run === balanceRun && dialog.open && options.getUserId?.() === userId) {
        state = { ok: false };
        balance.textContent = '확인할 수 없어요';
        remaining.textContent = '연결을 확인한 뒤 새로고침해 주세요';
        updateButton();
      }
    } finally {
      if (pendingBalance?.run === run) pendingBalance = null;
    }
  }

  async function charge() {
    const userId = options.getUserId?.();
    if (busy || !userId || !state?.ok || !state.enabled || state.left < 1) return;
    const pack = selected;
    const callback = options.onBalance;
    busy = true;
    ++balanceRun;
    updateButton();
    const message = dialog.querySelector('[data-ju-result]');
    message.textContent = '';
    try {
      // Only a product ID is submitted. Price, credit and limits come from SQL.
      const { data, error } = await options.client.rpc('beta_charge', { pack: pack.id });
      if (options.getUserId?.() !== userId) return;
      if (error || !data) throw new Error('charge_unavailable');
      if (data.ok) {
        callback?.(data.coins, userId);
        message.textContent = `${number(data.added)} ZU를 무료로 받았어요!${data.bonus ? ` (보너스 ${number(data.bonus)} ZU 포함)` : ''}`;
      } else {
        message.textContent = data.reason === 'limit' ? '오늘 무료 충전을 모두 받았어요. 내일 다시 이용해 주세요.'
          : data.reason === 'closed' ? '지금은 무료 충전을 이용할 수 없어요.'
          : '충전하지 못했어요. 계정 상태를 확인해 주세요.';
      }
    } catch {
      if (options.getUserId?.() === userId) message.textContent = '충전 결과를 확인하지 못했어요. 보유 ZU와 남은 횟수를 확인해 주세요.';
    } finally {
      busy = false;
      if (dialog.open) await refreshBalance();
      updateButton();
    }
  }

  function close() { if (dialog?.open) dialog.close(); }

  function createDialog() {
    dialog = document.createElement('dialog');
    dialog.className = 'ju-charge-dialog';
    dialog.id = 'ju-charge-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-labelledby', 'ju-charge-title');
    dialog.setAttribute('aria-describedby', 'ju-charge-description');
    dialog.innerHTML = `
      <header class="ju-charge-heading"><h2 id="ju-charge-title"><span class="ju-coin-icon" aria-hidden="true"></span>ZU 충전</h2><button class="ju-charge-close" type="button" aria-label="충전창 닫기" autofocus>닫기</button></header>
      <div class="ju-charge-content">
        <div class="ju-charge-wallet"><span><span class="ju-coin-icon" aria-hidden="true"></span>보유 ZU</span><strong data-ju-balance role="status">확인 중</strong></div>
        <div class="ju-charge-benefit"><strong data-ju-beta-title>베타 기간 · 하루 5회 무료</strong><span data-ju-remaining role="status">남은 횟수 확인 중</span></div>
        <section data-ju-wallet-summary hidden><p id="ju-wallet-description">현재 잔액과 오늘의 무료 충전 횟수를 확인할 수 있어요.</p><h3>최근 충전 내역</h3><ul data-ju-history aria-live="polite"></ul><p>최근 충전 30건</p><h3>잔액 변경 내역</h3><ul data-zu-movements aria-live="polite"></ul><p>기록 시작 이후의 실제 잔액 변동 최대 30건이에요. 이전 충전 외 내역은 복원할 수 없어요.</p><a class="ju-wallet-action" href="/world.html?tab=hub&amp;activities=1">미션·도장 보기 ›</a><button class="ju-wallet-action" type="button" data-ju-show-charge>ZU 충전 ›</button></section>
        <section data-ju-charge-products><p id="ju-charge-description">원하는 충전 금액을 골라 주세요.<br>ZU는 오쭈다 라운지·오쭈다 마음·오쭈다 소개팅에서 함께 사용할 수 있어요.</p>
        <div class="ju-charge-grid" role="group" aria-label="충전 상품 6종">${packages.map(pack => `
          <button class="ju-charge-pack" type="button" data-ju-pack="${pack.id}" aria-pressed="${pack.id === selected.id}">
            <img class="ju-charge-art" src="/ju-coins/${pack.coins}.svg?v=20261006-zu1" alt="" width="120" height="84" aria-hidden="true" decoding="async"><strong>${number(pack.coins)}<small>ZU</small></strong>
            ${pack.bonus ? `<span class="ju-charge-bonus">+${number(pack.bonus)} ZU 보너스</span>` : '<span class="ju-charge-bonus-space" aria-hidden="true"></span>'}
            <span class="ju-charge-pack-total">총 ${number(total(pack))} ZU</span><span class="ju-charge-won">${number(pack.won)}원</span>
          </button>`).join('')}
        </div>
        <div class="ju-charge-total" aria-live="polite" aria-atomic="true"><span>선택한 상품 <b data-ju-selected>10 ZU</b></span><span class="ju-charge-receive">받을 ZU <strong data-ju-total>총 10 ZU</strong></span><span>결제 금액 <strong data-ju-price>1,000원</strong></span></div>
        <p class="ju-charge-notice" id="ju-charge-payment-status">오쭈다 라운지·오쭈다 마음·오쭈다 소개팅의 무료 횟수는 함께 계산돼요. 매일 밤 12시(한국 시간)에 다시 받을 수 있어요.</p>
        </section><a class="ju-charge-login" data-ju-login href="/?auth=login&next=world" hidden>로그인하고 보유 ZU 확인하기 →</a>
        <p class="ju-charge-result" data-ju-result role="status" aria-live="polite"></p>
      </div>
      <footer class="ju-charge-footer"><button class="ju-wallet-action" type="button" data-ju-show-wallet hidden>잔액 보기</button><button class="ju-charge-checkout" type="button" disabled aria-describedby="ju-charge-payment-status">충전 정보 확인 중</button><button class="ju-charge-refresh" type="button">잔액·횟수 새로고침</button></footer>`;
    document.body.append(dialog);
    dialog.querySelector('.ju-charge-close').addEventListener('click', close);
    dialog.querySelector('.ju-charge-checkout').addEventListener('click', charge);
    dialog.querySelector('.ju-charge-refresh:not([data-ju-show-wallet])').addEventListener('click', () => { if (!busy) void refreshBalance(); });
    dialog.querySelector('[data-ju-show-charge]').addEventListener('click',()=>view('charge'));
    dialog.querySelector('[data-ju-show-wallet]').addEventListener('click',()=>{if(!busy)view('wallet');});
    dialog.addEventListener('click', event => {
      const button = event.target.closest('[data-ju-pack]');
      const pack = packages.find(item => item.id === button?.dataset.juPack);
      if (pack && !busy) select(pack);
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
      }
    });
    dialog.addEventListener('close', () => {
      ++balanceRun;
      dialog.querySelector('[data-ju-balance]').textContent = '확인 중';
      dialog.querySelector('[data-ju-history]').replaceChildren();
      dialog.querySelector('[data-zu-movements]').replaceChildren();
      document.documentElement.classList.remove('ju-charge-open');
      const target = opener?.isConnected ? opener : document.querySelector('[data-ju-charge-open]');
      target?.focus({ preventScroll: true });
    });
  }

  function view(mode){
    const wallet=mode==='wallet';
    dialog.querySelector('#ju-charge-title').lastChild.textContent=wallet?'ZU 잔액':'ZU 충전';
    dialog.setAttribute('aria-describedby',wallet?'ju-wallet-description':'ju-charge-description');
    dialog.querySelector('[data-ju-wallet-summary]').hidden=!wallet;
    dialog.querySelector('[data-ju-charge-products]').hidden=wallet;
    dialog.querySelector('.ju-charge-checkout').hidden=wallet;
    dialog.querySelector('[data-ju-show-wallet]').hidden=wallet;
  }
  function open(mode='charge') {
    if (!dialog) createDialog();
    if (dialog.open) return;
    opener = document.activeElement;
    state = null;
    dialog.querySelector('[data-ju-result]').textContent = '';
    select(packages[0]);
    view(mode);
    dialog.showModal();
    document.documentElement.classList.add('ju-charge-open');
    void refreshBalance();
  }

  function install(next = {}) {
    options = next;
    window.OjjudaDecorations?.install(next);
    if (installedClient !== next.client) {
      subscription?.unsubscribe?.();
      installedClient = next.client;
      subscription = next.client?.auth?.onAuthStateChange?.(() => {
        // Do not perform a Supabase request inside its synchronous auth callback.
        // Clear a previous account's balance before the deferred refresh.
        ++balanceRun;
        state = null;
        if (dialog?.open) {
          dialog.querySelector('[data-ju-balance]').textContent = '확인 중';
          dialog.querySelector('[data-ju-result]').textContent = '';
          updateButton();
        }
        setTimeout(() => void refreshBalance(), 0);
      })?.data?.subscription;
    }
  }

  document.addEventListener('click', event => {
    const trigger=event.target.closest?.('[data-ju-charge-open]');
    if(!trigger)return;
    event.preventDefault();
    open(trigger.matches('.ojjuda-service-balance,.coinpill,.note-coinpill')?'wallet':'charge');
  });
  window.OjjudaCharge = Object.freeze({ install, open, close, isOpen: () => !!dialog?.open, canLeave: () => !busy });
})();
