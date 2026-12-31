// Only the existing preview package belongs to this download channel.
export const PACKAGE = 'kr.ojjuda.admin.preview';
export const SIGNER = 'deb6d417624980aa9bbbb074a7da880fd54a3f5abb7bc13c1766763a67e3209b';
const VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
export function validVersion(value) {
  return typeof value === 'string' && VERSION.test(value);
}
export function validateRelease(value) {
  if (!value || value.schema !== 1 || value.packageName !== PACKAGE ||
      value.signerSha256 !== SIGNER || !validVersion(value.versionName) ||
      !Number.isSafeInteger(value.versionCode) || value.versionCode < 1 ||
      !Number.isSafeInteger(value.bytes) || value.bytes < 1 ||
      typeof value.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.sha256) ||
      typeof value.releasedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.releasedOn) ||
      !Number.isFinite(Date.parse(value.releasedOn)) ||
      new Date(value.releasedOn).toISOString().slice(0,10) !== value.releasedOn) {
    throw new Error('Invalid administrator release');
  }
  return value;
}
export function compareVersion(left, right) {
  if (!validVersion(left) || !validVersion(right)) return null;
  const a = left.split('.').map(Number), b = right.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return Math.sign(a[i] - b[i]);
  }
  return 0;
}
export function downloadPath(data) {
  const release = validateRelease(data);
  return '/admin/app/ojjuda-admin.apk?v=' + release.versionCode + '-' + release.sha256;
}

const key = 'ojjuda.admin.preview.confirmed-version';
export function mount(root = document, fetcher = fetch, storage = window.localStorage) {
  const form = root.getElementById('installed-form');
  const input = root.getElementById('installed-version');
  const status = root.getElementById('release-status');
  const details = root.getElementById('release-details');
  const info = root.getElementById('release-version');
  const download = root.getElementById('release-download');
  const retry = root.getElementById('release-retry');
  const forget = root.getElementById('installed-forget');
  let release = null, confirmed = '', pending = false;
  try {
    const saved = storage.getItem(key);
    if (validVersion(saved)) confirmed = saved;
  } catch { /* storage off: still works for this visit */ }
  input.value = confirmed;
  function render() {
    forget.hidden = !confirmed;
    if (!release) return;
    const order = compareVersion(confirmed, release.versionName);
    info.textContent = release.versionName + ' · ' + release.releasedOn + ' · ' +
      (release.bytes / 1000000).toFixed(1) + ' MB';
    status.textContent = order === null ? '설치 버전을 입력하면 업데이트 여부를 비교할 수 있어요.'
      : order < 0 ? '새 버전이 있어요. 아래에서 업데이트할 수 있어요.'
      : order === 0 ? '입력한 버전이 현재 제공 버전과 같아요.'
      : '입력한 버전이 제공 버전보다 높아요. 이전 버전으로 설치하지 마세요.';
    download.textContent = order === 0 ? 'APK 다시 다운로드' : order < 0 ? '업데이트 APK 다운로드' : 'Android APK 다운로드';
    download.hidden = order > 0;
    if (order > 0) download.removeAttribute('href');
    else download.href = downloadPath(release);
    details.hidden = false;
  }
  async function check() {
    if (pending) return;
    pending = true;
    release = null;
    details.hidden = true;
    download.removeAttribute('href');
    retry.disabled = true;
    status.textContent = '최신 버전을 확인하고 있어요.';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetcher('/admin/app/release.json', {
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal
      });
      if (!response.ok) throw new Error('Release unavailable');
      release = validateRelease(await response.json());
      render();
    } catch {
      status.textContent = '최신 버전을 확인하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.';
    } finally {
      clearTimeout(timeout);
      pending = false;
      retry.disabled = false;
    }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const version = input.value.trim();
    if (!validVersion(version)) {
      input.setCustomValidity('앱의 버전을 0.9.6처럼 입력해 주세요.');
      input.reportValidity();
      return;
    }
    confirmed = version;
    try { storage.setItem(key, version); } catch { /* optional */ }
    render();
  });
  input.addEventListener('input', () => input.setCustomValidity(''));
  forget.addEventListener('click', () => {
    confirmed = ''; input.value = '';
    input.setCustomValidity('');
    try { storage.removeItem(key); } catch { /* optional */ }
    render();
    input.focus();
  });
  retry.addEventListener('click', check);
  root.addEventListener('visibilitychange', () => { if (root.visibilityState === 'visible') check(); });
  check();
}
if (typeof document !== 'undefined' && document.getElementById('installed-form')) {
  let storage;
  try { storage = window.localStorage; } catch { storage = null; }
  mount(document, window.fetch.bind(window), storage);
}
