/* Navigation between web services. Focus needs a native app test registration. */
(() => {
  'use strict';
  if (customElements.get('ojjuda-service-banners')) return;
  const services = {
    agit: {
      name: '아지트', caption: '모임의 파티룸',
      image: '/features/home/theme-illustrations/classic.webp', width: 960, height: 640,
      label: '아지트, 우리 모임의 파티룸'
    },
    park: {
      name: '공원', caption: '일상·소통',
      image: '/features/home/park-community-3d-20261119.webp',
      label: '공원, 일상 이야기 둘러보기'
    },
    pajang: {
      name: '파장', caption: '성인 회원 소개팅',
      image: '/features/home/pajang-signal-3d-20261119.webp',
      label: '파장, 성인 회원 소개팅, 오늘의 질문 보기'
    },
    focus: {
      name: '포커스', caption: '촬영·AI 사진 편집',
      image: '/features/lifetime/focus.webp', width: 260, height: 260,
      label: '오쭈다 포커스 앱 테스트 참여'
    },
    star: {
      name: '별보기', caption: '밤하늘 별자리',
      image: '/star/icon-192.png', width: 192, height: 192,
      label: '별보기, 실시간 밤하늘 보기'
    },
    lifetime: {
      name: '수명시계', caption: '인생 하루 시계',
      image: '/lifetime/icon-192.png', width: 192, height: 192,
      label: '수명시계, 내 인생 시계 보기'
    }
  };

  const destinations = {
    agit: '/world.html?tab=hub', park: '/park/', pajang: '/pajang/',
    focus: '/tester/?from=focus', star: '/star/', lifetime: '/lifetime/'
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
      nav.setAttribute('aria-label', '앱 테스터 모집');
      const menu = document.createElement('nav');
      menu.className = 'ojjuda-direct-services';
      menu.setAttribute('aria-label', '다른 서비스 바로가기');
      const title = document.createElement('p');
      title.textContent = '다른 서비스 바로가기';
      const list = document.createElement('ul');
      menu.append(title, list);
      let nativeItem;
      for (const [id, service] of Object.entries(services)) {
        if (id === current) continue;
        const item = document.createElement('li');
        const direct = document.createElement('a');
        direct.href = destinations[id];
        direct.target = '_top';
        direct.dataset.service = id;
        direct.textContent = id === 'focus' ? '포커스 테스터 신청' : service.name;
        item.append(direct);
        if (id === "focus") nativeItem = item;
        else list.append(item);

        const link = document.createElement('a');
        link.className = 'ojjuda-service-banner';
        link.dataset.service = id;
        link.href = '/tester/?from=' + id;
        link.target = '_top';
        link.setAttribute('aria-label', service.name + ' 테스터 신청');
        const copy = document.createElement('span');
        copy.className = 'ojjuda-service-banner-copy';
        const title = document.createElement('strong');
        title.textContent = service.name;
        const caption = document.createElement('small');
        caption.textContent = '테스터 신청';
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
      // Keep the card count in its own attribute: a bare data-count is also
      // used by the room-presence counter, which rewrites the text of every
      // element that carries it.
      nav.dataset.bannerCount = String(nav.children.length);
      if (nativeItem) list.append(nativeItem);
      this.replaceChildren(menu, nav);
    }
  }
  customElements.define('ojjuda-service-banners', ServiceBanners);
})();
