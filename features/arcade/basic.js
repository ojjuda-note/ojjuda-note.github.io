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
  $('h1').textContent = '포토땅따먹기';
  const frame = document.createElement('iframe');
  const run = crypto.randomUUID();
  let started = false;
  window.OjjudaPhotoTtangDemo = Object.freeze({
    allowed: () => frame.isConnected,
    beginRound: id => {
      if (id !== run || started) return false;
      started = true;
      return true;
    }
  });
  frame.title = '포토땅따먹기 기본 사진';
  frame.onload = () => {
    if (!frame.contentWindow.OjjudaPhotoTtang?.demo(run)) status.textContent='게임을 불러오지 못했어요. 다시 하기를 눌러 주세요.';
  };
  frame.src = '/games/photo-ttang.html?demo=1';
  board.append(frame);
  window.addEventListener('message',event=>{
    if(event.origin===location.origin && event.source===frame.contentWindow && event.data?.type==='ojjuda:photottang:close')location.href='/world.html?tab=arcade';
  });
}
if(document.documentElement.dataset.playStoreAgit!=='true'||['matgo','photo_ttang','party'].includes(mode)){
  if(mode==='party'||mode==='drinking')location.replace('/features/arcade/party.html'+location.hash);
  else if(mode==='photo_ttang')photo();
  else if(mode==='matgo')location.replace('/games/makgo-practice.html');
  else location.replace('/world.html?tab=arcade');
}
