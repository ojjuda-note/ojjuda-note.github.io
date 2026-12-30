// Settings and first-screen app switcher use the same actual destination links.
(() => {
  'use strict';
  if (customElements.get('ojjuda-directory')) return;
  // Presentation only. Never use these signals for authentication or access control.
  const installed = !!(window.OjjudaPlayScope?.active || window.lifetimeDevice ||
    navigator.standalone || window.matchMedia?.('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: fullscreen)')?.matches ||
    /^android-app:\/\/(?:ojjuda\.kr\/)?kr\.ojjuda\.(?:agit|park|pajang|star|lifetime)\/?$/.test(document.referrer));
  if (installed) {
    window.OjjudaInstalledApp = true;
    document.documentElement.classList.add('od-installed');
  }
  const apps = [
    ['agit','오쭈다 라운지','/world.html?tab=hub','start'],
    ['park','오쭈다 마음','/park/','park'],
    ['pajang','오쭈다 소개팅','/pajang/','pajang'],
    ['star','오쭈다 별밤','/star/','star'],
    ['lifetime','오쭈다 건강노트','/lifetime/','lifetime'],
    ['focus','오쭈다 카메라','https://play.google.com/store/apps/details?id=kr.framenote.camera.studio&hl=ko','focus']
  ];
  const fallbackIcons = {agit:'/icon-192.png',park:'/park/assets/icon-192.png',pajang:'/features/pajang/assets/icon-192.png',star:'/star/icon-192.png',lifetime:'/lifetime/icon-192.png',focus:'/focus/icon-192.png'};
  const icons = () => import('/shared/app-icons/monthly.mjs?v=20261226-monthly2');
  class Directory extends HTMLElement {
    connectedCallback() {
      if (this.dataset.ready !== undefined && this.firstElementChild) return;
      const current = this.getAttribute('current');
      const app = apps.find(([id]) => id === current);
      if (!app) return;
      if (installed) {
        this.replaceChildren();
        this.dataset.ready = '';
        return;
      }
      const grid = document.createElement('div');
      grid.className = 'od-grid';
      grid.setAttribute('role','navigation');
      grid.setAttribute('aria-label','오쭈다 앱 바로가기');
      for (const [id,name,url] of apps) {
        const item = document.createElement(id === current ? 'span' : 'a');
        if (id === current) { item.setAttribute('aria-current','page'); item.setAttribute('aria-label',name+' 현재 앱'); }
        else { item.href = url; item.target = '_top'; }
        const img = document.createElement('img');
        img.alt = '';
        img.width = img.height = 44;
        img.dataset.monthlyAppIcon = id;
        img.decoding = 'async';
        img.src = fallbackIcons[id];
        img.addEventListener('error', () => { if (img.getAttribute('src')!==fallbackIcons[id]) img.src=fallbackIcons[id]; });
        item.append(img, document.createTextNode(name));
        if (id === 'focus') {
          const note = document.createElement('small');
          note.textContent = 'Play 설치';
          item.append(note);
        }
        if (id === current) { const note = document.createElement('small'); note.textContent='현재 앱'; item.append(note); }
        grid.append(item);
      }
      const info = document.createElement('div');
      info.className = 'od-info';
      for (const [name,path] of [['오쭈다 소개','/guide.html#main'],['앱별 사용법','/guide.html#'+app[3]],['공식 웹사이트','/']]) {
        const a = document.createElement('a');
        a.href = path;
        a.target = '_top';
        a.textContent = name;
        info.append(a);
      }
      const heading = label => {
        const title = document.createElement('h3');
        title.textContent = label;
        return title;
      };
      this.replaceChildren(heading('오쭈다 앱 바로가기'),grid,heading('오쭈다 안내'),info);
      this.dataset.ready = '';
      icons().then(module => {
        if (this.isConnected && grid.parentNode === this) this.stop = module.mountMonthlyIcons(this);
      }).catch(() => {});
    }
    disconnectedCallback() { this.stop?.(); this.stop = null; }
  }
  customElements.define('ojjuda-directory',Directory);
  // Lazy mount keeps the same destinations in one open menu, with no extra
  // visible Play installation link or tester flow on the home screen.
  class AppSwitcher extends HTMLElement {
    connectedCallback(){
      if(installed || this.firstElementChild)return;
      const button=document.createElement('button');
      button.type='button';button.className='od-launch-button';
      button.textContent='다른 앱';button.setAttribute('aria-haspopup','dialog');
      button.addEventListener('click',()=>{
        if(document.querySelector('dialog.od-quick-menu[open]'))return;
        const dialog=document.createElement('dialog');
        dialog.className='od-quick-menu';dialog.setAttribute('aria-label','오쭈다 앱 바로가기');
        const close=document.createElement('button');
        close.type='button';close.className='od-close';close.textContent='닫기';
        const grid=document.createElement('ojjuda-directory');
        grid.setAttribute('current',this.getAttribute('current'));
        dialog.append(close,grid);document.body.append(dialog);
        close.onclick=()=>dialog.close();
        dialog.addEventListener('close',()=>{dialog.remove();button.focus({preventScroll:true});},{once:true});
        dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
        dialog.showModal();
      });
      this.append(button);
    }
  }
  customElements.define('ojjuda-app-switcher',AppSwitcher);

  // Lifetime replaces the contents of this one sheet whenever its view changes.
  const sheet = document.querySelector('#healthDashboard #sheet');
  if (sheet) {
    const mount = () => {
      const old = sheet.querySelector('.settingsAppLinks');
      if (!old || sheet.querySelector('ojjuda-directory')) return;
      const menu = document.createElement('ojjuda-directory');
      menu.setAttribute('current','lifetime');
      old.replaceWith(menu);
    };
    new MutationObserver(mount).observe(sheet,{childList:true});
    mount();
  }
})();

// Swap only the artwork after it loads. Preserve native buttons, text and hit areas.
(() => {
  const root = document.documentElement;
  const path = location.pathname;
  const id = path.includes('/pajang/') ? 'pajang' : path.startsWith('/park/') ? 'park' :
    path.startsWith('/star/') ? 'star' : (path.startsWith('/lifetime/')||path.startsWith('/lifetime-journal/')) ? 'lifetime' : 'agit';
  const start = async () => {
    const {mountMonthlyIcons} = await import('/shared/app-icons/monthly.mjs?v=20261226-monthly2');
    const marks = document.createElement('span');
    marks.hidden = true;
    for (const key of id === 'agit' && !window.OjjudaInstalledApp ? ['agit','park'] : [id]) {
      const img = document.createElement('img');
      img.alt = '';
      img.dataset.monthlyAppIcon = key;
      img.onload = () => {
        root.style.setProperty('--od-'+key,'url("'+img.src+'")');
        root.classList.add('od-has-'+key);
      };
      img.onerror = () => root.classList.remove('od-has-'+key);
      marks.append(img);
    }
    document.body.append(marks);
    mountMonthlyIcons(marks);
  };
  const load = () => start().catch(()=>{});
  if (document.readyState === 'complete') load();
  else window.addEventListener('load',load,{once:true});
})();
