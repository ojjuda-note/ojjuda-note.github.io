/* Shared, local-only navigation for the four Doori outing tools. */
(() => {
  'use strict';
  const sourceIsDoori = new URLSearchParams(location.search).get('source') === 'doori';
  const items = [
    {id:'restaurants', label:'인증맛집', href:'/games/certified-restaurants/index.html?source=doori', caption:'맛있는 발견', cover:'daily-restaurants.webp', tone:3},
    {id:'festivals', label:'축제일정', href:'/games/festival-schedule/index.html?source=doori', caption:'이번 주 어디 갈까?', cover:'daily-festival.webp', tone:2},
    {id:'courses', label:'데이트코스', href:'/date/?source=doori', caption:'카페 · 산책 · 드라이브 · 이색 체험', cover:'theme-illustrations/valentine.webp', tone:4, scene:true},
    {id:'auto', label:'자동추천', href:'/doori/?view=date', caption:'내 일정에 맞는 코스', cover:'daily-itinerary.webp', tone:1}
  ];
  const svg = content => '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">'+content+'</svg>';

  function bannerContent({label,caption,cover,scene}) {
    return `<span class="agit-life-top"><span class="agit-life-tile-arrow" aria-hidden="true">→</span></span>
      <span class="agit-life-art${scene?' agit-life-art--scene':''}"><img src="/features/home/${cover}" alt="" width="${scene?960:600}" height="${scene?640:400}" loading="lazy" decoding="async"></span>
      <span class="agit-life-title"><strong class="doori-outing-label">${label}</strong><small>${caption}</small></span>`;
  }
  class OjjudaOutings extends HTMLElement {
    static get observedAttributes() { return ['variant','current','in-doori']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { if (this.isConnected) this.render(); }
    render() {
      const banners = this.getAttribute('variant') === 'banners';
      const current = this.getAttribute('current');
      const links = items.map(item => {
        const active = !banners && current === item.id;
        const content = banners ? bannerContent(item) : '<span class="doori-outing-label">'+item.label+'</span>';
        const classes = banners ? 'agit-life-tile agit-life-tile--'+item.tone : 'doori-outing-link'+(active?' is-current':'');
        const attributes = 'class="'+classes+'"'+(banners?' aria-label="'+item.label+'"':'');
        if (active) return '<span class="'+classes+'" aria-current="page">'+content+'</span>';
        if (this.hasAttribute('in-doori') && item.id === 'auto') return '<button type="button" '+attributes+' data-action="datePlanner">'+content+'</button>';
        return '<a '+attributes+' href="'+item.href+'" target="_top">'+content+'</a>';
      }).join('');
      this.innerHTML = '<nav class="doori-outings '+(banners?'doori-outings-banners agit-life-grid':'doori-outings-tabs')+'" aria-label="함께 가볼 곳">'+links+'</nav>';
    }
  }
  if (!customElements.get('ojjuda-outings')) customElements.define('ojjuda-outings', OjjudaOutings);
  function connectReturnLink() {
    if (!sourceIsDoori || window.self !== window.top) return;
    const brand = document.querySelector('.site-header a.brand');
    if (brand) {
      const url = new URL(brand.href, location.href);
      if (url.origin === location.origin) { url.searchParams.set('source','doori'); brand.href = url.pathname + url.search + url.hash; }
    }
    const actions = document.querySelector('.site-header .header-actions');
    if (!actions) return;
    let back = document.querySelector('.site-header #back-link, .site-header .home-link');
    if (!back) { back = document.createElement('a'); actions.append(back); }
    back.classList.add('doori-outings-return');
    back.href = '/doori/';
    back.target = '_top';
    back.setAttribute('aria-label','오쭈다 같이로 돌아가기');
    back.setAttribute('title','오쭈다 같이로 돌아가기');
    back.innerHTML = svg('<path d="M19 12H5m6-6-6 6 6 6"/>');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connectReturnLink, {once:true});
  else connectReturnLink();
})();
