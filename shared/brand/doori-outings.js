/* Shared, local-only navigation for the four Doori outing tools. */
(() => {
  'use strict';
  const originParams = new URLSearchParams(location.search);
  const fromTogether = originParams.get('from') === 'together' || originParams.get('source') === 'doori';
  const items = [
    {id:'restaurants', label:'인증맛집', href:'/world.html?game=restaurants', caption:'맛있는 발견', cover:'daily-restaurants.webp', tone:3},
    {id:'festivals', label:'축제일정', href:'/games/festival-schedule/index.html', caption:'이번 주 어디 갈까?', cover:'daily-festival.webp', tone:2},
    {id:'courses', label:'데이트코스', href:'/date/', caption:'카페 · 산책 · 드라이브 · 이색 체험', cover:'theme-illustrations/valentine.webp', tone:4, scene:true},
    {id:'auto', label:'자동추천', href:'/doori/?view=date', caption:'내 일정에 맞는 코스', cover:'daily-itinerary.webp', tone:1}
  ];
  function outingHref(item, inTogether) {
    const url = new URL(item.href, location.origin);
    if (item.id !== 'auto' && (inTogether || fromTogether)) url.searchParams.set('from', 'together');
    return url.pathname + url.search;
  }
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
        return '<a '+attributes+' href="'+outingHref(item,this.hasAttribute('in-doori'))+'" target="_top">'+content+'</a>';
      }).join('');
      this.innerHTML = '<nav class="doori-outings '+(banners?'doori-outings-banners agit-life-grid':'doori-outings-tabs')+'" aria-label="함께 가볼 곳">'+links+'</nav>';
    }
  }
  if (!customElements.get('ojjuda-outings')) customElements.define('ojjuda-outings', OjjudaOutings);
  function connectReturnLink() {
    for (const link of document.querySelectorAll('a[data-outing-destination]')) {
      const item = items.find(item => item.id === link.dataset.outingDestination);
      if (item) link.href = outingHref(item, false);
    }
    const back = document.querySelector('.site-header .doori-outings-return');
    if (!back) return;
    if (window.self !== window.top) { back.hidden = true; return; }
    if (!fromTogether) return;
    back.href = '/doori/';
    back.setAttribute('aria-label','같이로 돌아가기');
    back.textContent = '← 같이';
    const brand = document.querySelector('.site-header a.brand');
    if (brand) {
      const url = new URL(brand.href,location.href);
      if (url.origin === location.origin) { url.searchParams.set('from','together'); brand.href = url.pathname + url.search + url.hash; }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connectReturnLink, {once:true});
  else connectReturnLink();
})();
