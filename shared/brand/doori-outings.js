/* Shared, local-only navigation for the four Doori outing tools. */
(() => {
  'use strict';
  const sourceIsDoori = new URLSearchParams(location.search).get('source') === 'doori';
  const items = [
    {id:'restaurants', label:'인증맛집', href:'/games/certified-restaurants/index.html?source=doori', icon:'<path d="M5 3v6m-3-6v4a3 3 0 0 0 6 0V3M5 10v11M18 3c-3 3-4 6-4 10h5V3Zm1 10v8"/>'},
    {id:'festivals', label:'축제일정', href:'/games/festival-schedule/index.html?source=doori', icon:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h2m4 0h2m-8 4h2"/>'},
    {id:'courses', label:'데이트코스', href:'/date/?source=doori', icon:'<circle cx="6" cy="5" r="2"/><circle cx="18" cy="19" r="2"/><path d="M6 7v3a4 4 0 0 0 4 4h4a4 4 0 0 1 4 3M13 5h4a3 3 0 0 1 0 6h-1M4 18h5"/>'},
    {id:'auto', label:'자동추천', href:'/doori/?view=date', icon:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Zm7-1v4m-2-2h4"/>'}
  ];
  const svg = content => '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">'+content+'</svg>';
  const arrow = svg('<path d="M5 12h14m-5-5 5 5-5 5"/>');
  class OjjudaOutings extends HTMLElement {
    static get observedAttributes() { return ['variant','current','in-doori']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { if (this.isConnected) this.render(); }
    render() {
      const banners = this.getAttribute('variant') === 'banners';
      const current = this.getAttribute('current');
      const links = items.map(item => {
        const active = !banners && current === item.id;
        const content = (banners?'<span class="doori-outing-icon">'+svg(item.icon)+'</span>':'')+
          '<span class="doori-outing-label">'+item.label+'</span>'+
          (banners?'<span class="doori-outing-arrow">'+arrow+'</span>':'');
        const classes = 'doori-outing-link'+(active?' is-current':'');
        if (active) return '<span class="'+classes+'" aria-current="page">'+content+'</span>';
        if (this.hasAttribute('in-doori') && item.id === 'auto') return '<button type="button" class="'+classes+'" data-action="datePlanner">'+content+'</button>';
        return '<a class="'+classes+'" href="'+item.href+'" target="_top">'+content+'</a>';
      }).join('');
      this.innerHTML = '<nav class="doori-outings '+(banners?'doori-outings-banners':'doori-outings-tabs')+'" aria-label="함께 가볼 곳">'+links+'</nav>';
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
