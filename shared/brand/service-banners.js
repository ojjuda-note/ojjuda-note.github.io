/* Shared links between Ojjuda services. */
(() => {
  'use strict';
  if (customElements.get('ojjuda-service-banners')) return;
  const services = {
    agit: {
      name: '아지트', caption: '모임의 파티룸', href: '/world.html?tab=hub',
      image: '/features/home/theme-illustrations/classic.webp', width: 960, height: 640,
      label: '아지트, 우리 모임의 파티룸'
    },
    park: {
      name: '공원', caption: '일상·소통', href: '/park/',
      image: '/features/home/park-community-3d-20261119.webp',
      label: '공원, 일상 이야기 둘러보기'
    },
    pajang: {
      name: '파장', caption: '성인 회원 소개팅', href: '/pajang/',
      image: '/features/home/pajang-signal-3d-20261119.webp',
      label: '파장, 성인 회원 소개팅, 오늘의 질문 보기'
    },
    focus: {
      name: '포커스', caption: '촬영·AI 사진 편집',
      href: 'https://play.google.com/apps/testing/kr.framenote.camera.studio',
      image: '/features/lifetime/focus.webp', width: 260, height: 260,
      label: '오쭈다 포커스 앱 열기'
    },
    star: {
      name: '별보기', caption: '밤하늘 별자리',
      href: '/star/',
      image: '/star/icon-192.png', width: 192, height: 192,
      label: '별보기, 실시간 밤하늘 보기'
    },
    lifetime: {
      name: '수명시계', caption: '인생 하루 시계',
      href: '/lifetime/',
      image: '/lifetime/icon-192.png', width: 192, height: 192,
      label: '수명시계, 내 인생 시계 보기'
    },
    arcade: {
      name: '오락실', caption: '미니게임·랭킹',
      href: '/world.html?tab=arcade',
      image: '/features/home/agit-arcade-scene.webp', width: 768, height: 768,
      label: '오락실, 미니게임과 랭킹 보기'
    }
  };

  class ServiceBanners extends HTMLElement {
    static get observedAttributes() { return ['current']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { if (this.isConnected) this.render(); }
    render() {
      const current = this.getAttribute('current');
      if (current !== 'doori' && !Object.hasOwn(services, current)) { this.replaceChildren(); return; }
      const nav = document.createElement('nav');
      nav.className = 'ojjuda-service-banners';
      nav.setAttribute('aria-label', '다른 오쭈다 서비스');
      for (const [id, service] of Object.entries(services)) {
        if (id === current) continue;
        const link = document.createElement('a');
        link.className = 'ojjuda-service-banner';
        link.dataset.service = id;
        link.href = service.href;
        link.target = '_top';
        link.setAttribute('aria-label', service.label);
        if (id === 'focus') link.setAttribute('data-focus-entry', '');
        if (id === 'pajang') link.setAttribute('data-pajang-launch', '');
        const copy = document.createElement('span');
        copy.className = 'ojjuda-service-banner-copy';
        const title = document.createElement('strong');
        title.textContent = service.name;
        const caption = document.createElement('small');
        caption.textContent = service.caption;
        const arrow = document.createElement('span');
        arrow.className = 'ojjuda-service-banner-arrow';
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '→';
        copy.append(title, caption, arrow);
        const art = document.createElement('img');
        art.className = 'ojjuda-service-banner-art';
        art.src = service.image;
        art.alt = '';
        art.width = service.width || 768;
        art.height = service.height || 768;
        art.loading = 'lazy';
        art.decoding = 'async';
        link.append(copy, art);
        nav.append(link);
      }
      this.replaceChildren(nav);
    }
  }
  customElements.define('ojjuda-service-banners', ServiceBanners);
})();

