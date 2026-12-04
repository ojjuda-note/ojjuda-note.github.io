/* The same keyboard-accessible filter disclosure across the three discovery pages. */
(() => {
  const toggle = document.getElementById('filter-toggle');
  const panel = document.getElementById('filter-options');
  if (!toggle || !panel) return;

  function setExpanded(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }

  toggle.addEventListener('click', () => setExpanded(panel.hidden));
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      setExpanded(false);
      toggle.focus();
    }
  });

  // Reveal the region selector before a page-specific handler focuses or opens it.
  document.querySelector('[data-choose-outing-region]')?.addEventListener('click', () => setExpanded(true), true);
})();
