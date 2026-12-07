// Share the public entrance without including the observer's location or viewing state.
(() => {
  const button = document.getElementById('shareSky');
  const dialog = document.getElementById('shareLink');
  const field = dialog.querySelector('input');
  const share = {title: '오쭈다 별보기', url: field.value};
  const label = button.querySelector('span');
  let busy = false;
  let labelTimer;
  field.addEventListener('click', () => field.select());
  dialog.addEventListener('close', () => button.focus({preventScroll:true}));
  button.addEventListener('click', async () => {
    if (busy || dialog.open) return;
    busy = true;
    try {
      if (typeof navigator.share === 'function') {
        try { await navigator.share(share); return; }
        catch (error) { if (error?.name === 'AbortError') return; }
      }
      try {
        await navigator.clipboard.writeText(share.url);
        label.textContent = '복사했어요';
        clearTimeout(labelTimer);
        labelTimer = setTimeout(() => { label.textContent = '공유하기'; }, 2200);
      } catch {
        dialog.showModal();
        field.focus();
        field.select();
      }
    } finally { busy = false; }
  });
})();
