// A personal log on this device. Never used in the lifespan calculation.
(() => {
  const host = document.querySelector('#daily-goal');
  if (!host) return;
  const goals = ['잠깐 산책하기','고마운 사람에게 연락하기','책 한 쪽 읽기','좋아하는 음악 듣기','주변 한 곳 정리하기','오늘의 사진 남기기','새로운 것 하나 배우기'];
  const key = 'ojjuda:lifetime:week';
  const day = () => Math.floor((Date.now()+32400000)/86400000);
  const choice = host.querySelector('select'), done = host.querySelector('button'), status = host.querySelector('output');
  goals.forEach((label,i)=>choice.add(new Option(label,i)));
  // Rotate categories before advancing to the next tip in each one.
  // Neither the birthday nor the saved conditions select these public tips.
  const library = document.getElementById('health-tips');
  const topics = library?.querySelectorAll('.tip-library section');
  function showTip(dayNumber) {
    if (!topics?.length) return;
    const section = topics[dayNumber % topics.length];
    const items = section.querySelectorAll('li');
    if (!items.length) return;
    const index = Math.floor(dayNumber / topics.length) % items.length;
    library.querySelector('#tip-topic').textContent = ' · ' + section.querySelector('h3').textContent;
    library.querySelector('#tip-text').textContent = items[index].textContent;
  }
  let today, state;
  function render(save=false) {
    today = day();
    showTip(today);
    if (!save) {
      try { state = JSON.parse(localStorage.getItem(key)); } catch { state = null; }
      if (!state || typeof state !== 'object' || Array.isArray(state)) state = {};
    }
    for (const d of Object.keys(state)) {
      if (!Number.isInteger(+d) || +d<today-6 || +d>today || !Number.isInteger(state[d]) || !goals[state[d]]) delete state[d];
    }
    let stored=true;
    if (save) try { localStorage.setItem(key, JSON.stringify(state)); } catch { stored=false; }
    const complete=state[today]!==undefined;
    choice.value=String(state[today]??today%goals.length);
    choice.disabled=complete;
    done.textContent=complete?'완료 취소':'오늘 완료';
    done.setAttribute('aria-pressed',String(complete));
    let streak=0;
    for(let d=complete?today:today-1;state[d]!==undefined;d--)streak++;
    const progress=streak ? (streak===7?'7일 모두 완료':streak+'일 연속 완료')+' · ' : '';
    status.textContent=progress+'최근 7일 중 '+Object.keys(state).length+'일 완료'+(stored?'':' · 기기에 저장되지 않았어요');
  }
  done.onclick=()=>{
    if (today!==day()) return render();
    if (state[today]!==undefined) delete state[today]; else state[today]=Number(choice.value);
    render(true);
  };
  function refresh(){ if (today!==day()) render(); }
  window.addEventListener('pageshow',refresh);
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('storage',e=>{if (!e.key || e.key===key) render();});
  function midnight(){
    setTimeout(()=>{refresh();midnight();},86400000-(Date.now()+32400000)%86400000+50);
  }
  render();midnight();
})();
