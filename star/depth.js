import { $ } from './reading-ui.js';

const nasaWebb = 'https://science.nasa.gov/asset/webb/';
const stops = [
  {id:'rho-ophiuchi', name:'뱀주인자리 로 구름', region:'우리 은하', epoch:'390년', note:'금빛 먼지 구름 속에서 어린 별들이 태어나는 곳',
   alt:'금빛 먼지 구름에 둘러싸인 어린 별들과 붉은 가스 줄기.', source:nasaWebb+'rho-ophiuchi-nircam-image/'},
  {id:'webb-tarantula', name:'타란툴라 성운', region:'대마젤란은하', epoch:'16만 년', note:'우리 은하를 벗어나 이웃 은하에서 본 별들의 탄생지',
   alt:'대마젤란은하의 성운 한가운데 푸른 별무리가 빛나고 주변으로 가스가 길게 뻗어 있다.', source:nasaWebb+'tarantula-nebula-nircam-image/'},
  {id:'messier-31', name:'안드로메다은하', region:'국부은하군', epoch:'250만 년', note:'비스듬히 보이는 은하 원반을 가로지르는 검은 먼지 띠',
   alt:'안드로메다은하의 밝은 중심부에서 양옆으로 길게 이어지는 원반과 가느다란 먼지 띠.', source:'https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-31/'},
  {id:'stephans-quintet', name:'스테판의 오중주', region:'은하군', epoch:'2억 9천만 년', note:'서로 끌어당기는 네 은하의 빛. 왼쪽 은하는 더 가까워요.',
   alt:'가까운 은하가 왼쪽에 겹쳐 보이고 그 뒤로 네 은하와 휘어진 가스의 꼬리가 보인다.', source:nasaWebb+'stephans-quintet-nircam-and-miri-composite-image/'},
  {id:'deep-field', name:'SMACS 0723', region:'은하단', epoch:'46억 년', note:'가운데 은하단의 중력이 더 먼 은하의 빛을 활처럼 휘게 해요.',
   alt:'흰 은하들이 모인 중심부 주위에 먼 배경 은하의 주황색 호가 보인다.', source:nasaWebb+'webbs-first-deep-field-nircam-image/'},
  {id:'jades-depth', name:'JADES-GS-z14-0', region:'초기 우주', epoch:'134억 년', note:'오른쪽 위 화살표가 가리키는 붉은 점이 초기 은하예요.',
   alt:'먼 은하들이 가득한 관측 사진. 오른쪽 위 확대 창의 화살표가 작은 붉은 은하를 가리킨다.', source:nasaWebb+'jades-gs-z14-0-pullout-nircam/'}
];

export function renderDepth(signal) {
  const range = $('distance');
  const view = $('depthView');
  const near = $('near');
  const far = $('far');
  const photo = $('skyImage');
  const cinema = $('cinema');
  const film = $('film');
  let index = -1;

  function imageUrl(stop) {
    return './assets/nasa/' + stop.id + '.webp';
  }

  function selectStop(nextIndex, updateUrl = true) {
    if (!Number.isInteger(nextIndex) || !stops[nextIndex] || nextIndex === index) return;
    const previous = index;
    index = nextIndex;
    const stop = stops[index];
    const epoch = '약 ' + stop.epoch + ' 전';
    $('region').textContent = stop.region;
    $('target').textContent = stop.name;
    $('epoch').textContent = epoch;
    $('note').textContent = stop.note;
    $('source').href = stop.source;
    $('imageError').hidden = true;
    photo.hidden = false;
    photo.alt = stop.alt;
    photo.style.setProperty('--from', previous < index ? '.97' : '1.03');
    if (photo.getAttribute('src') !== imageUrl(stop)) photo.src = imageUrl(stop);
    if (photo.complete && !photo.naturalWidth) imageFailed();
    range.value = String(index);
    range.setAttribute('aria-valuetext', stop.name + ', ' + epoch);
    range.style.setProperty('--progress', (100 * index / (stops.length - 1)) + '%');
    near.disabled = index === 0;
    far.disabled = index === stops.length - 1;
    if (updateUrl && location.hash !== '#' + stop.id) {
      history.replaceState(history.state, '', '#' + stop.id);
    }
  }

  function imageFailed() {
    photo.hidden = true;
    $('imageError').hidden = false;
  }
  photo.addEventListener('error', imageFailed);
  photo.addEventListener('load', () => {
    photo.hidden = false;
    $('imageError').hidden = true;
    photo.classList.remove('arrive');
    void photo.offsetWidth;
    photo.classList.add('arrive');
  });
  $('retry').addEventListener('click', () => { photo.src = imageUrl(stops[index]); });

  function selectFromHash() {
    const position = stops.findIndex(stop => '#' + stop.id === location.hash);
    selectStop(Math.max(0, position), false);
  }
  range.max = String(stops.length - 1);
  range.addEventListener('input', () => selectStop(range.valueAsNumber));
  near.addEventListener('click', () => selectStop(index - 1));
  far.addEventListener('click', () => selectStop(index + 1));
  window.addEventListener('hashchange', selectFromHash, {signal});
  selectFromHash();

  let touch;
  view.addEventListener('touchstart', event => {
    touch = event.touches.length === 1 ? event.touches[0] : null;
  }, {passive:true});
  view.addEventListener('touchcancel', () => { touch = null; });
  view.addEventListener('touchend', event => {
    if (!touch) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - touch.clientX;
    const dy = end.clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      selectStop(index + (dx < 0 ? 1 : -1));
    }
  }, {passive:true});
  document.addEventListener('keydown', event => {
    if (cinema.open || event.target === range || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      selectStop(index + (event.key === 'ArrowRight' ? 1 : -1));
    }
  }, {signal});

  $('flight').addEventListener('click', () => {
    cinema.showModal();
    if (!film.hasAttribute('src')) film.src = './assets/nasa/jades-flight.mp4';
    film.play().catch(() => {});
  });
  cinema.addEventListener('close', () => film.pause());
  window.addEventListener('pagehide', () => film.pause(), {signal});
}
