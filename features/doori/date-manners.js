/* The guide is independent of the current planner form and its itinerary. */
(() => {
  'use strict';
  const trigger = document.getElementById('dateMannersOpen');
  const dialog = document.getElementById('dateManners');
  const closeButton = document.getElementById('dateMannersClose');
  const fallbackTemplate = document.getElementById('dateMannersImageFallback');

  for (const image of dialog.querySelectorAll('.dc-manners-scene img')) {
    let fallback;
    function showFallback() {
      if (!fallback) {
        fallback = fallbackTemplate.content.firstElementChild.cloneNode(true);
        fallback.querySelector('.dc-manners-image-description').textContent = image.alt;
        fallback.querySelector('button').addEventListener('click', () => {
          if (fallback.getAttribute('aria-busy') === 'true') return;
          fallback.setAttribute('aria-busy', 'true');
          fallback.querySelector('[role="status"]').textContent = '그림을 불러오는 중이에요.';
          const retryUrl = new URL(image.src);
          retryUrl.searchParams.set('retry', Date.now().toString());
          image.loading = 'eager';
          image.src = retryUrl.href;
        });
        image.after(fallback);
      }
      image.hidden = true;
      fallback.removeAttribute('aria-busy');
      fallback.querySelector('[role="status"]').textContent = '그림을 불러오지 못했어요.';
    }
    image.addEventListener('error', showFallback);
    image.addEventListener('load', () => {
      if (!fallback) return;
      const restoreFocus = fallback.contains(document.activeElement);
      image.hidden = false;
      fallback.remove();
      fallback = null;
      if (restoreFocus) image.closest('details').querySelector('summary').focus({preventScroll:true});
    });
    if (image.complete && image.currentSrc && !image.naturalWidth) showFallback();
  }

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
