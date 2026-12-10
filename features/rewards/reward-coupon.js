(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const dateInKorea = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'});
  const extensions = {'image/png':'png', 'image/jpeg':'jpg', 'image/webp':'webp'};
  const config = window.OJJUDA_CONFIG;
  const view = $('gift-view'), zoom = $('gift-zoom'), directory = $('gift-list');
  let owner = null, generation = 0, imageRequest = 0, objectUrl = null;
  let coupons = [], selected = idFromUrl();

  function idFromUrl() {
    return new URL(location.href).searchParams.get('id')?.toLowerCase() ?? null;
  }
  function urlFor(id) {
    const url = new URL(location.href);
    url.searchParams.set('id', id);
    return url.pathname + url.search;
  }
  function resize(enlarged) {
    view.toggleAttribute('data-zoomed', enlarged);
    zoom.setAttribute('aria-pressed', String(enlarged));
    zoom.textContent = enlarged ? '원래 크기' : '크게 보기';
    view.scrollLeft = enlarged ? (view.scrollWidth - view.clientWidth) / 2 : 0;
    if (!enlarged) view.scrollTop = 0;
  }
  function clearImage() {
    imageRequest++;
    resize(false);
    $('gift-content').hidden = true;
    $('gift-image').removeAttribute('src');
    $('gift-download').removeAttribute('href');
    $('gift-download').removeAttribute('download');
    $('gift-title').textContent = $('gift-expiry').textContent = '';
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
  function reset() {
    generation++;
    owner = null;
    clearImage();
    coupons = [];
    $('gift-wallet').hidden = $('gift-pager').hidden = true;
    $('gift-list-title').textContent = '전체 상품권';
    $('gift-position').textContent = '';
    $('gift-items').replaceChildren();
    $('gift-list-status').textContent = $('gift-status').textContent = '';
    $('gift-list-retry').hidden = $('gift-retry').hidden = true;
  }

  function updatePosition() {
    const index = coupons.findIndex(coupon => coupon.id === selected);
    for (const link of $('gift-items').querySelectorAll('a')) {
      if (link.dataset.id === selected) link.setAttribute('aria-current','true');
      else link.removeAttribute('aria-current');
    }
    $('gift-pager').hidden = index < 0 || coupons.length < 2;
    $('gift-position').textContent = index < 0 ? '' : (index + 1) + ' / ' + coupons.length + '장';
    $('gift-prev').disabled = index <= 0;
    $('gift-next').disabled = index < 0 || index === coupons.length - 1;
  }
  function renderList() {
    const rows = document.createDocumentFragment();
    coupons.forEach((coupon, i) => {
      const row = document.createElement('li'), link = document.createElement('a');
      link.href = urlFor(coupon.id);
      link.dataset.id = coupon.id;
      const number = document.createElement('span'), title = document.createElement('strong'), dates = document.createElement('span');
      number.className = 'gift-number';
      number.textContent = (i + 1) + '.';
      title.textContent = coupon.title;
      dates.className = 'gift-dates';
      dates.textContent = '받은 날 ' + dateInKorea.format(new Date(coupon.received)) + ' · 사용기한 ' + coupon.expires_on;
      link.append(number, title, dates);
      row.append(link);
      rows.append(row);
    });
    $('gift-items').replaceChildren(rows);
    $('gift-list-title').textContent = '전체 상품권 ' + coupons.length + '장';
    $('gift-wallet').hidden = coupons.length === 0;
    directory.open = !coupons.some(coupon => coupon.id === selected);
    updatePosition();
  }
  async function loadList() {
    const ticket = generation;
    $('gift-list-retry').hidden = true;
    $('gift-list-status').textContent = '받은 상품권 목록을 불러오고 있어요.';
    try {
      const byId = new Map(), visited = new Set();
      let cursor = null;
      do {
        const {data, error} = await client.rpc('list_app_notifications', {p_app:'agit', p_coupon_only:true,
          p_limit:100, p_before_created_at:cursor?.created_at ?? null, p_before_id:cursor?.id ?? null});
        if (ticket !== generation) return;
        if (error || data?.app !== 'agit' || !Array.isArray(data.items)) throw Error('list_unavailable');
        for (const item of data.items) {
          const coupon = item.coupon;
          if (item.origin_app !== 'agit' || !uuid.test(coupon?.id) || typeof coupon.title !== 'string' ||
              !Number.isFinite(Date.parse(item.created_at))) throw Error('invalid_coupon_notice');
          byId.set(coupon.id, {...coupon, received:item.created_at});
        }
        if (!data.has_more) break;
        cursor = data.next_cursor;
        if (!cursor?.id || !Number.isFinite(Date.parse(cursor.created_at)) || visited.has(cursor.id)) throw Error('invalid_cursor');
        visited.add(cursor.id);
      } while (true);
      coupons = Array.from(byId.values());
      renderList();
      $('gift-list-status').textContent = !coupons.length && selected === null ? '아직 받은 상품권이 없어요.' : '';
    } catch {
      if (ticket !== generation) return;
      $('gift-list-status').textContent = '받은 상품권 목록을 불러오지 못했어요.';
      $('gift-list-retry').hidden = false;
    }
  }
  async function showImage() {
    clearImage();
    $('gift-retry').hidden = true;
    $('gift-status').textContent = '';
    if (selected === null) return;
    if (!uuid.test(selected)) { $('gift-status').textContent = '상품권 주소를 확인해 주세요.'; return; }
    const ticket = imageRequest;
    $('gift-status').textContent = '상품권을 확인하고 있어요.';
    try {
      const {data:gift, error} = await client.rpc('my_reward_coupon', {p_award:selected});
      if (ticket !== imageRequest) return;
      if (error || !gift?.storage_path) throw Error('coupon_unavailable');
      const image = await client.storage.from('reward-coupons').download(gift.storage_path);
      if (ticket !== imageRequest) return;
      if (image.error || !Object.hasOwn(extensions,image.data?.type)) throw Error('invalid_image');
      objectUrl = URL.createObjectURL(image.data);
      $('gift-image').src = objectUrl;
      $('gift-title').textContent = gift.title;
      $('gift-expiry').textContent = '사용기한 ' + gift.expires_on;
      $('gift-download').href = objectUrl;
      $('gift-download').download = '오쭈다-상품권-' + selected + '.' + extensions[image.data.type];
      $('gift-content').hidden = false;
      $('gift-status').textContent = gift.expires_on < dateInKorea.format(new Date()) ? '표시된 사용기한이 지났어요.' : '';
    } catch {
      if (ticket !== imageRequest) return;
      $('gift-status').textContent = '이 상품권을 볼 수 없거나 이미지를 불러오지 못했어요. 받은 계정인지 확인한 뒤 다시 시도해 주세요.';
      $('gift-retry').hidden = false;
    }
  }
  function select(id) {
    if (!owner || !id) return;
    const method = selected === null ? 'pushState' : 'replaceState';
    history[method](history.state, '', urlFor(id));
    selected = id;
    directory.open = false;
    updatePosition();
    void showImage();
  }
  function move(offset) {
    const i = coupons.findIndex(coupon => coupon.id === selected);
    if (i >= 0) select(coupons[i + offset]?.id);
  }
  $('gift-items').addEventListener('click', event => {
    const link = event.target.closest('a[data-id]');
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    select(link.dataset.id);
    directory.querySelector('summary').focus({preventScroll:true});
  });
  $('gift-prev').addEventListener('click', () => move(-1));
  $('gift-next').addEventListener('click', () => move(1));
  zoom.addEventListener('click', () => resize(!view.hasAttribute('data-zoomed')));
  if (!config?.supabaseUrl || !window.supabase?.createClient) {
    $('gift-status').textContent = '상품권을 연결하지 못했어요. 새로고침해 주세요.';
    return;
  }
  const client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
  async function start() {
    reset();
    const ticket = generation;
    $('gift-status').textContent = '받은 계정을 확인하고 있어요.';
    try {
      const {data,error} = await client.auth.getUser();
      if (ticket !== generation) return;
      if (error || !data?.user) throw Error('sign_in_required');
      owner = data.user.id;
      selected = idFromUrl();
      void loadList();
      void showImage();
    } catch {
      if (ticket !== generation) return;
      $('gift-status').textContent = '상품권을 받은 계정으로 오쭈다에 로그인한 뒤 다시 열어 주세요.';
      $('gift-retry').hidden = false;
    }
  }
  $('gift-list-retry').addEventListener('click', () => { if (owner) void loadList(); });
  $('gift-retry').addEventListener('click', () => owner ? showImage() : start());
  client.auth.onAuthStateChange((event,session) => {
    if (event === 'SIGNED_OUT' || (owner && owner !== session?.user?.id)) {
      reset();
      $('gift-status').textContent = '로그인이 바뀌었어요. 상품권을 받은 계정으로 다시 확인해 주세요.';
      $('gift-retry').hidden = false;
    } else if (event === 'SIGNED_IN' && session?.user?.id && !owner) {
      // Supabase can change accounts while the first getUser call is pending.
      reset();
      const ticket = generation;
      setTimeout(() => { if (ticket === generation) void start(); }, 0);
    }
  });
  window.addEventListener('popstate', () => {
    const id = idFromUrl();
    if (!owner || id === selected) return;
    selected = id;
    directory.open = id === null;
    updatePosition();
    void showImage();
  });
  window.addEventListener('pagehide', reset);
  window.addEventListener('pageshow', event => { if (event.persisted) void start(); });
  void start();
})();
