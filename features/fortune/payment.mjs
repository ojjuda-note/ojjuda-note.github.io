export const PRICE = 10;
const ACCESS_MS = 24 * 60 * 60 * 1000;
const HASH = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const messages = {
  not_signed_in: '오쭈다 라운지에 로그인한 뒤 10 ZU로 오늘의 운세를 볼 수 있어요.',
  member_required: '회원으로 로그인하면 오늘의 운세를 볼 수 있어요.',
  account_changed: '로그인한 계정이 바뀌었어요. 다시 확인해 주세요.',
  coins: 'ZU가 부족해요. 오쭈다 라운지에서 보유한 ZU를 확인해 주세요.',
  banned: '현재 계정으로는 이용할 수 없어요.',
  profile_unavailable: '회원 정보를 확인하지 못했어요. 오쭈다 라운지에서 다시 로그인해 주세요.',
  wallet_unavailable: '보유한 ZU를 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  access_expired: '24시간 이용이 끝났어요. 다시 10 ZU로 열어 주세요.',
  price_changed: '이용 내역이 바뀌었어요. 화면을 확인한 뒤 다시 눌러 주세요.',
  request_conflict: '이용 내역이 달라졌어요. 새로고침한 뒤 다시 확인해 주세요.',
  receipt_unavailable: '결제 내역을 확인하지 못했어요. 다시 누르면 같은 결제를 확인해요.',
  invalid: '이용 정보를 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  busy: '이용 내역을 확인하고 있어요. 잠시만 기다려 주세요.',
  network: '연결을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
};

function problem(code = 'network', detail) {
  return Object.assign(new Error(detail || messages[code] || messages.network), { code });
}

function loadConfig() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => { clearTimeout(timer); script.remove(); reject(problem()); };
    const timer = setTimeout(fail, 15000);
    script.src = '/config.js?v=20261211-member-settings1';
    script.onload = () => { clearTimeout(timer); resolve(); };
    script.onerror = fail;
    document.head.append(script);
  });
}

async function dayFingerprint(dayStr, owner) {
  if (!UUID.test(owner || '') || !globalThis.crypto?.subtle) throw problem('invalid');
  const bytes = new TextEncoder().encode(JSON.stringify(['ojjuda:fortune:v1', owner.toLowerCase(), dayStr]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export class FortunePayment {
  constructor({ onAccountChange = () => {}, onBalance = () => {} } = {}) {
    this.onAccountChange = onAccountChange;
    this.onBalance = onBalance;
    this.client = null;
    this.user = null;
    this.anonymous = false;
    this.balance = null;
    this.ready = false;
    this.hasSession = false;
    this.revision = 0;
    this.requests = new Map();
    this.initializing = null;
    this.pending = null;
    this.bound = false;
  }

  get signedIn() { return Boolean(this.user && !this.anonymous); }

  accept(session) {
    const user = session?.user?.id || null;
    const anonymous = session?.user?.is_anonymous === true;
    const changed = user !== this.user || anonymous !== this.anonymous;
    const notify = this.hasSession && changed;
    this.hasSession = true;
    if (!changed) return;
    this.user = user;
    this.anonymous = anonymous;
    this.revision++;
    this.balance = null;
    this.requests.clear();
    if (notify) this.onAccountChange();
  }

  async init() {
    if (this.ready) return this;
    if (this.initializing) return this.initializing;
    const task = (async () => {
      if (!window.ojjudaSupabase?.auth && !window.OjjudaGetClient) await loadConfig();
      this.client = window.ojjudaSupabase?.auth ? window.ojjudaSupabase : await window.OjjudaGetClient?.();
      if (!this.client?.auth) throw problem();
      window.ojjudaSupabase = this.client;
      if (!this.bound) {
        this.client.auth.onAuthStateChange((_ev, session) => this.accept(session));
        this.bound = true;
      }
      const { data, error } = await this.client.auth.getSession();
      if (error) throw problem();
      this.accept(data?.session);
      this.ready = true;
      return this;
    })();
    this.initializing = task;
    try { return await task; } finally { if (this.initializing === task) this.initializing = null; }
  }

  async status(dayStr) {
    await this.init();
    if (!this.signedIn) throw problem(this.anonymous ? 'member_required' : 'not_signed_in');
    const key = await dayFingerprint(dayStr, this.user);
    const { data, error } = await this.client.rpc('fortune_status_v1', { p_day_key: key });
    if (error) throw problem('network', error.message);
    if (!data?.ok) throw problem(data?.reason || 'network');
    if (Number.isSafeInteger(data.coins)) {
      this.balance = data.coins;
      this.onBalance(data.coins);
    }
    return data;
  }

  async buy(dayStr, { expectedCharge } = {}) {
    if (this.pending) throw problem('busy');
    const task = (async () => {
      await this.init();
      if (!this.signedIn) throw problem(this.anonymous ? 'member_required' : 'not_signed_in');
      const key = await dayFingerprint(dayStr, this.user);
      if (!this.requests.has(key)) this.requests.set(key, crypto.randomUUID());
      const { data, error } = await this.client.rpc('fortune_buy_v1', {
        p_request_id: this.requests.get(key),
        p_day_key: key,
        p_expected_user: this.user,
        p_expected_charge: expectedCharge,
        p_verify_only: false,
      });
      if (error) throw problem('network', error.message);
      if (Number.isSafeInteger(data?.coins)) {
        this.balance = data.coins;
        this.onBalance(data.coins);
      }
      if (!data?.ok) {
        if (data?.reason === 'access_expired') this.requests.delete(key);
        throw problem(data?.reason || 'network');
      }
      return data;
    })();
    this.pending = task;
    try { return await task; } finally { if (this.pending === task) this.pending = null; }
  }
}
