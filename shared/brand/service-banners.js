/* One tester recruitment banner for every web service. */
(() => {
  'use strict';
  if (customElements.get('ojjuda-service-banners')) return;
  const services = ['agit', 'park', 'pajang', 'focus', 'star', 'lifetime', 'doori'];
  const testerHref = id => '/tester/?from=' + encodeURIComponent(id);
  const copy = {
    title: '오쭈다 앱 14일 테스터 참여',
    caption: 'Google Play에서 6개 앱 먼저 써보기',
    label: '오쭈다 앱 14일 테스터 참여 신청'
  };

  class ServiceBanners extends HTMLElement {
    static get observedAttributes() { return ['current']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { if (this.isConnected) this.render(); }
    render() {
      const current = this.getAttribute('current');
      if (!services.includes(current)) { this.replaceChildren(); return; }
      // Both the public entry and the protected member view create this element.
      if (current === 'pajang' && this.closest?.('.account-settings, .ojjuda-settings, #station') &&
          !this.closest('.account-settings, .ojjuda-settings, #station')?.querySelector('ojjuda-directory')) {
        const directory = document.createElement('ojjuda-directory');
        directory.setAttribute('current', current);
        this.before(directory);
      }
      if (current === 'pajang') {
        const scope=this.closest?.('.account-settings, .ojjuda-settings, #station');
        const directory=scope?.querySelector('ojjuda-directory[data-ready]');
        // Only hide the old app-only group after the replacement is available.
        if(directory) for(const group of scope.querySelectorAll('.ojjuda-settings-group')){
          if(group.querySelector(':scope > .ojjuda-settings-heading')?.textContent.trim()==='다른 앱 열기' &&
            group.querySelector('a[href="/park/"]') && group.querySelector('a[href="/star/"]')) group.style.display='none';
        }
      }
      const nav = document.createElement('nav');
      nav.className = 'ojjuda-service-banners';
      nav.setAttribute('aria-label', '앱 테스터 모집');
      const link = document.createElement('a');
      link.className = 'ojjuda-service-banner';
      link.dataset.service = 'tester';
      link.href = testerHref(current);
      link.target = '_top';
      link.setAttribute('aria-label', copy.label);
      const text = document.createElement('span');
      text.className = 'ojjuda-service-banner-copy';
      const title = document.createElement('strong');
      title.textContent = copy.title;
      const caption = document.createElement('small');
      caption.textContent = copy.caption;
      const arrow = document.createElement('span');
      arrow.className = 'ojjuda-service-banner-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';
      text.append(title, caption, arrow);
      const art = document.createElement('img');
      art.className = 'ojjuda-service-banner-art';
      art.src = '/brand/ojjuda-logo.svg';
      art.alt = '';
      art.width = 512;
      art.height = 512;
      art.loading = 'lazy';
      art.decoding = 'async';
      link.append(text, art);
      nav.append(link);
      // Keep the card count in its own attribute: a bare data-count is also
      // used by the room-presence counter, which rewrites the text of every
      // element that carries it.
      nav.dataset.bannerCount = String(nav.children.length);
      this.replaceChildren(nav);
    }
  }
  customElements.define('ojjuda-service-banners', ServiceBanners);
})();
