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
function party() {
  $('h1').textContent = '파티게임';
  const prompts = [
    '말없이 몸으로 동물 하나를 표현해요. 먼저 맞힌 사람이 다음 차례예요.',
    '돌아가며 과일 이름을 하나씩 말해요. 이미 나온 이름은 쓸 수 없어요.',
    '한 사람이 짧은 박수를 만들고 다음 사람은 한 박자씩 더해 보세요.',
    '첫 번째 사람이 한 단어를 말하면 다음 사람은 끝말을 이어 가요.',
    '다 같이 눈을 감고 10초를 세어 보세요. 10초에 가장 가까운 사람은 누구인가요?',
    '동시에 가위바위보! 모두 같은 손을 낼 때까지 몇 번 걸릴까요?',
    '한 명이 노래를 흥얼거리고 나머지는 제목을 맞혀요.',
    '첫 사람이 동작 하나를 하고 다음 사람은 따라 한 뒤 동작 하나를 추가해요.',
    '세 글자 음식 이름을 돌아가며 말해요. 먼저 다섯 개를 채우면 성공!',
    '한 문장씩 이어서 엉뚱한 이야기를 만들어 보세요.',
    '서로 마주 보고 10초 동안 웃음을 참아 보세요.',
    '지금 보이는 파란 물건을 한 명씩 찾아요. 같은 물건은 한 번만!'
  ];
  let round = 0, pool = [];
  board.className = 'party';
  function next() {
    if (!pool.length) pool = prompts.slice();
    const index = Math.floor(Math.random()*pool.length);
    board.textContent = pool.splice(index,1)[0];
    status.textContent = (++round)+'번째 미션';
  }
  next();
  button('다음 미션', next);
  $('#note').textContent = '2명 이상 · 한 화면을 함께 보며 진행해요.';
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
async function cards() {
  $('h1').textContent = '막고';
  const {Game, aiChooseCard, aiChoose, aiGoStop} = await import('/games/matgo/matgo-engine.mjs');
  const {cardSVG} = await import('/games/matgo/matgo-art.mjs');
  $('#note').innerHTML = '기록과 게임머니가 없는 컴퓨터 대전 · 같은 달의 패를 모아 7점을 내세요.<br>그림 Marcus Richert · Louie Mantia Jr. 원작 기반 · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>';
  board.innerHTML = '<div id="score"></div><h2>바닥패</h2><div class="cards" id="floor"></div><h2>내 손패</h2><div class="cards" id="hand"></div>';
  let result = '', busy = false;
  function ask(text,options) {
    status.textContent = text;
    return new Promise(resolve => {
      for (const [label,value] of options) button(label,()=>{actions.replaceChildren();resolve(value);});
    });
  }
  const game = new Game({
    event(type,data) {
      if(type==='end') result=(data.winner===0?'내가 이겼어요!':'컴퓨터 승리')+' · '+data.total+'점';
      if(type==='nagari') result='무승부';
    },
    choose:(p,indices)=> p ? aiChoose(game,p,indices) : ask('가져올 패를 골라요',indices.map(i=>['바닥 '+(i+1)+'번',i])),
    goStop:(p,points)=>p ? aiGoStop(game,p,points) : ask(points+'점! 계속할까요?', [['고','go'],['스톱','stop']])
  });
  function draw() {
    $('#score').textContent='나 '+game.pts(0)+'점 · '+game.caps[0].length+'장　컴퓨터 '+game.pts(1)+'점 · '+game.caps[1].length+'장';
    for(const id of ['floor','hand']) {
      const row = $('#'+id);
      row.replaceChildren();
      for (const c of id==='floor'?game.floor.map(stack=>stack[0]):game.hand[0]) {
        const active=id==='hand'&&!busy&&!game.over;
        const el=document.createElement(active?'button':'div');
        el.className='card';
        el.innerHTML=cardSVG(c);
        if(active) {
          if(game.matches(c.m).length)el.classList.add('match');
          el.onclick=()=>turn(c);
        }
        row.append(el);
      }
    }
    status.textContent=result || (busy?'진행 중…':'낼 패를 선택하세요');
  }
  async function turn(card) {
    if(busy||game.over)return;
    busy=true;
    draw();
    await game.play(0,card);
    while(!game.over && game.turn===1) {
      draw();
      status.textContent='컴퓨터 차례';
      await new Promise(resolve=>setTimeout(resolve,550));
      await game.play(1,aiChooseCard(game,1));
    }
    busy=false;
    draw();
    if(game.over)button('한 판 더',()=>location.reload());
  }
  game.cpuMode='normal';
  game.rate=0;
  game.settleGold=()=>({});
  game.deal();
  const pending=game.pendingChongtong();
  if(pending)await game.declareChongtong(pending.p,'win');
  draw();
}
if(document.documentElement.dataset.playStoreAgit!=='true'||['matgo','photo_ttang','party'].includes(mode)){
  if(mode==='party'||mode==='drinking')party();
  else if(mode==='photo_ttang')photo();
  else if(mode==='matgo')await cards();
  else location.replace('/world.html?tab=arcade');
}
