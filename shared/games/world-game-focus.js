/* The canvas and billiards screens render next to the world shell, outside its navigation. */
(() => {
  'use strict';
  let release = null;

  function mount(screen) {
    release?.(false);
    const shell = document.getElementById('app');
    const previous = document.activeElement;
    const game = screen.dataset.game || (screen.classList.contains('bl-ov') ? 'carom4' : '');
    const tile = () => Array.from(document.querySelectorAll('[data-arcade-games] .gbtn'))
      .find(node => node.dataset.v === game);
    const launcher = previous && shell?.contains(previous) && previous !== shell ? previous : tile();
    const ownsInert = shell && !shell.contains(screen) && !shell.inert;
    const panel = screen.querySelector('#gscreen');
    screen.tabIndex = -1;

    const restoreGameFocus = () => {
      const active = document.activeElement;
      // A native exit dialog or a secondary settings dialog owns its own focus.
      if (!screen.isConnected || (active !== document.body && active !== screen && active?.isConnected)) return;
      const primary = panel?.querySelector('.ge-primary:not(:disabled),[data-g="start"]:not(:disabled)');
      const target = primary?.getClientRects().length ? primary : screen;
      target.focus({preventScroll:true});
    };
    const restoreAfterBlur = () => queueMicrotask(restoreGameFocus);
    const cycle = event => {
      if (event.key !== 'Tab' || event.defaultPrevented || !screen.contains(document.activeElement)) return;
      const controls = [...screen.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]')]
        .filter(node => node.tabIndex >= 0 && !node.closest('[hidden],[inert]') && node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden');
      const active = document.activeElement, first = controls[0], last = controls.at(-1);
      if (!first || (event.shiftKey ? active === first || active === screen : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last || screen : first || screen).focus({preventScroll:true});
      }
    };
    const observer = new MutationObserver(() => {
      if (screen.isConnected) restoreGameFocus();
      else releaseScreen(true);
    });
    const releaseScreen = restore => {
      observer.disconnect();
      screen.removeEventListener('keydown', cycle);
      screen.removeEventListener('focusout', restoreAfterBlur);
      if (ownsInert) shell.inert = false;
      release = null;
      if (restore && (document.activeElement === document.body || screen.contains(document.activeElement))) {
        (launcher?.isConnected ? launcher : tile())?.focus({preventScroll:true});
      }
    };
    release = releaseScreen;
    screen.addEventListener('keydown', cycle);
    screen.addEventListener('focusout', restoreAfterBlur);
    // Screen removal and replacement of the start/menu buttons are separate events.
    observer.observe(screen.parentElement, {childList:true});
    if (panel) observer.observe(panel, {childList:true});
    if (ownsInert) shell.inert = true;
    screen.focus({preventScroll:true});
    restoreGameFocus();
  }

  window.OjjudaGameFocus = Object.freeze({mount});
})();
