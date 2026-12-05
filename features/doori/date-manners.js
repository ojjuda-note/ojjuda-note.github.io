/* The guide is independent of the current planner form and its itinerary. */
(() => {
  'use strict';
  const trigger = document.getElementById('dateMannersOpen');
  const dialog = document.getElementById('dateManners');
  const closeButton = document.getElementById('dateMannersClose');

  function openGuide() {
    if (dialog.open) return;
    dialog.showModal();
    dialog.querySelector('.dc-manners-list').scrollTop = 0;
  }
  function closeGuide() {
    if (history.state?.dooriDateManners) history.back();
    else dialog.close();
  }
  function followHistory() {
    if (history.state?.dooriDateManners && history.state?.dooriPage === 'date') openGuide();
    else if (dialog.open) dialog.close();
  }
  trigger.addEventListener('click', () => {
    if (dialog.open) return;
    history.pushState({...history.state, dooriPage:'date', dooriDateManners:true}, '');
    openGuide();
  });
  closeButton.addEventListener('click', closeGuide);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    closeGuide();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) closeGuide();
  });
  window.addEventListener('popstate', followHistory);
  window.addEventListener('pageshow', followHistory);
})();
