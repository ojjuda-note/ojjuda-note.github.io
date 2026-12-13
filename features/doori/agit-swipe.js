// Only the launcher participates in Agit's outer tab order. Rooms own their gestures.
(() => {
  'use strict';
  const blocked = () => !document.body.classList.contains('doori-dial-mode') ||
    !!document.querySelector('#sheet:not([hidden]), .doori-launcher-opening, dialog[open]');
  window.OjjudaWorldNavigation?.installTabSwipes({
    surfaceSelector:'#page', zoneSelector:'#page, #app > header',
    currentTab:()=>'together', tabs:['arcade','together','my'],
    changeTab(tab) {
      const url = new URL('/world.html', location.href);
      url.searchParams.set('tab',tab);
      if (new URL(location.href).searchParams.get('play_store') === '1') url.searchParams.set('play_store','1');
      location.assign(url.href);
    }
  }, blocked);
})();
