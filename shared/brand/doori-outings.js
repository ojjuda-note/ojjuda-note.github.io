/* Shared, local-only navigation for the public outing tools. */
(() => {
  'use strict';
  const originParams = new URLSearchParams(location.search);
  const fromTogether = originParams.get('from') === 'together' || originParams.get('source') === 'doori';
  const items = [
    {id:'restaurants', label:'맛집', kind:'food'},
    {id:'festivals', label:'축제', kind:'event'},
    {id:'courses', label:'데이트', kind:'date'},
    {id:'map', label:'통합 지도'}
  ];
  function outingHref(item) {
    return '/doori/' + (item.kind ? '?kind=' + item.kind : '');
  }
  class OjjudaOutings extends HTMLElement {
    connectedCallback() {
      const nav=document.createElement('nav');
      nav.className='doori-outings doori-outings-tabs';
      nav.setAttribute('aria-label','함께 가볼 곳');
      for(const item of items){
        const link=document.createElement('a');
        link.className='doori-outing-link';
        link.target='_top';
        link.href=outingHref(item);
        link.textContent=item.label;
        nav.append(link);
      }
      this.replaceChildren(nav);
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
    if (fromTogether) {
      back.href = '/doori/';
      back.setAttribute('aria-label','나들이로 돌아가기');
      back.textContent = '← 나들이';
    }
    const brand = document.querySelector('.site-header a.brand');
    if (brand) {
      const url = new URL(brand.href,location.href);
      if (url.origin === location.origin) {
        if (fromTogether) url.searchParams.set('from','together');
        if (originParams.get('embedded') === '1' && window.self !== window.top) url.searchParams.set('embedded','1');
        brand.href = url.pathname + url.search + url.hash;
      }
    }
    // Once the directory is usable, its own back link takes over from the
    // loading header. The host still handles returning to the same Agit screen.
    const host = window.frameElement?.closest('.restaurant-guide-dialog, .festival-schedule-dialog');
    const header = host?.querySelector(':scope > header');
    const hostBack = header?.querySelector('button');
    if (!hostBack || originParams.get('embedded') !== '1') return;
    back.addEventListener('click',event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      hostBack.click();
    });
    function useDirectoryHeader() {
      const hadFocus = header.contains(host.ownerDocument.activeElement);
      header.hidden = true;
      if (hadFocus) back.focus({preventScroll:true});
    }
    useDirectoryHeader();
    window.addEventListener('pageshow',useDirectoryHeader);
    window.addEventListener('pagehide',() => { header.hidden = false; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connectReturnLink, {once:true});
  else connectReturnLink();
})();
