/* Desktop and mobile use the same Park settings route. */
(() => {
  'use strict';
  const main = document.getElementById('main');
  if (main) main.tabIndex = -1;
  document.addEventListener('click', event => {
    if (!event.target.closest?.('[data-note-my]')) return;
    event.preventDefault();
    window.OjjudaParkFull?.navigate('settings');
  }, true);
})();
