const $ = selector => document.querySelector(selector);
const board = $('#board'), status = $('#status'), actions = $('#actions');
const mode = new URL(location.href).searchParams.get('game');
$('#reset').onclick = () => location.reload();
function button(text, handle) {
  const el = document.createElement('button');
  el.textContent = text;
  el.onclick = handle;
  actions.append(el);
  return el;
}
function photo() {
  // Keep legacy bookmarks, but let the member page resolve the real session.
  const target = new URL('/photo-ttang.html', location.origin);
  target.searchParams.set('v', '20261216-photo-login1');
  if (document.documentElement.dataset.playStoreAgit === 'true') target.searchParams.set('play_store', '1');
  location.replace(target.pathname + target.search);
}
if(document.documentElement.dataset.playStoreAgit!=='true'||['matgo','photo_ttang','party'].includes(mode)){
  if(mode==='party'||mode==='drinking')location.replace('/features/arcade/party.html'+location.hash);
  else if(mode==='photo_ttang')photo();
  else if(mode==='matgo')location.replace('/games/makgo-practice.html');
  else location.replace('/world.html?tab=arcade');
}
