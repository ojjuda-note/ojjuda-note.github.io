// Keep map drags and form controls independent of hub swipes.
(() => {
  'use strict';
  const blocked = () => !!document.querySelector('dialog[open]');
  window.OjjudaWorldNavigation?.installTabSwipes({
    surfaceSelector:'main', zoneSelector:'header, .tools, .results',
    currentTab:()=>'together', tabs:['arcade','together','my'],
    changeTab(tab) {
      const url = new URL('/world.html', location.href);
      url.searchParams.set('tab',tab);
      if (new URL(location.href).searchParams.get('play_store') === '1') url.searchParams.set('play_store','1');
      location.assign(url.href);
    }
  }, blocked);
})();
