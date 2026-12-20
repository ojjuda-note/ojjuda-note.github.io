(() => {
  'use strict';
  function progressStorage(){return globalThis.window?.parent?.OjjudaGuestAccess?.progressStorage?.() ?? localStorage;}

  if(window.self!==window.top)document.body.classList.add('embedded');
  const $=id=>document.getElementById(id),puzzles=window.JJUDA_PUZZLES,core=window.JjudaGame,wallet=window.JjudaWallet;
  const embeddedOwner=new URLSearchParams(location.search).get('owner');
  const storageKey='jjuda-spot-six-v1';let stored=null,storageWorks=true;
  try{stored=JSON.parse(progressStorage().getItem(storageKey));}catch{storageWorks=false;}
  // Keep the last picture and completion history, with a fresh round on return.
  // Confirmed hints/time belong to one round; unresolved receipts survive on
  // every picture so recovery never creates a replacement charge.
  const recovered=core.cleanProgress(stored,puzzles),state=core.cleanProgress(null,puzzles);
  state.current=recovered.current;state.completed=recovered.completed;
  for(const p of puzzles){
    const previous=recovered.rounds[p.id];
    if(previous?.pending)state.rounds[p.id]={...core.freshRound(),status:'payment',pending:previous.pending,rankOwner:previous.rankOwner||previous.pending.userId};
    else if(previous?.deferredHelp)state.rounds[p.id]={...previous,status:'ready',deadline:null};
  }
  let standaloneClears=null,clearOwner=null;
  const canPlay=index=>Number.isInteger(index)&&index>=0&&index<puzzles.length&&(core.canSelectPuzzle(state,puzzles,index));
  const canOpen=index=>canPlay(index)||!!state.rounds[puzzles[index]?.id]?.pending;
  const classicOrder=state.order.filter(i=>!puzzles[i].motionScene),motionOrder=state.order.filter(i=>puzzles[i].motionScene);
  const collectionOf=index=>puzzles[index].motionScene?'motion':'classic';
  const collectionOrder=()=>puzzles[state.current].motionScene?motionOrder:classicOrder;
  const lastStage={};
  for(const [name,order] of [['classic',classicOrder],['motion',motionOrder]]){
    const last=order.find(i=>puzzles[i].id===stored?.collectionLast?.[name]);
    if(last!==undefined)lastStage[name]=puzzles[last].id;
  }
  function collectionTarget(moving){
    const lastId=lastStage[moving?'motion':'classic'],order=moving?motionOrder:classicOrder;
    const previous=order.find(i=>puzzles[i].id===lastId&&canOpen(i));
    return previous??core.nextUnclearedIndex(state,puzzles,moving);
  }
  lastStage[collectionOf(state.current)]=puzzles[state.current].id;
  const requestedCollection=new URLSearchParams(location.search).get('collection');
  if(!state.rounds[puzzles[state.current].id]?.pending){
    if(requestedCollection==='motion'&&motionOrder.length)state.current=collectionTarget(true);
    else if(requestedCollection==='classic')state.current=collectionTarget(false);
    else if(!canOpen(state.current))state.current=collectionTarget(!!puzzles[state.current].motionScene);
  }
  const surfaces=[...document.querySelectorAll('.picture')],zoomDialog=$('zoom-dialog'),authDialog=$('auth-dialog');
  const motionBoard=window.OjjudaMotionBoard?.createBoard(surfaces,zoomDialog,[$('motion-pause'),$('zoom-motion-pause')].filter(Boolean));
  let autoStartToken=null;
  const celebration=$('celebration'),failure=$('spot-failure');
  let loadToken=0,imagesReady=false,paymentBusy=false,keyboardPoint={x:50,y:50};
  const puzzle=()=>puzzles[state.current];
  const targetCount=()=>puzzle().spots.length;
  const difficultyLabels={normal:'보통','slightly-hard':'조금 어려움',hard:'어려움','very-hard':'매우 어려움'};
  const pictureRatio=()=>Number.isFinite(puzzle().aspectRatio)&&puzzle().aspectRatio>0?puzzle().aspectRatio:1.5;
  const isSolved=p=>(state.found[p.id]||[]).length===p.spots.length;
  const isCompleted=p=>state.completed.includes(p.id)||isSolved(p);
  const found=()=>state.found[puzzle().id]||(state.found[puzzle().id]=[]);
  const round=()=>state.rounds[puzzle().id]||(state.rounds[puzzle().id]=core.freshRound());
  const position=()=>collectionOrder().indexOf(state.current);
  const clearedRound=()=>round().status==='won'&&isSolved(puzzle());
  function save(){
    try{progressStorage().setItem(storageKey,JSON.stringify({version:2,...state,collectionLast:lastStage}));storageWorks=true;}catch{storageWorks=false;}
    $('storage-note').textContent=storageWorks?'한 그림을 완료하면 다음 그림이 열려요. 완료한 그림은 다시 고를 수 있어요.':'완료하면 다음 그림이 열려요. 진행을 기억하고 ZU를 쓰려면 브라우저 저장을 허용해 주세요.';
    return storageWorks;
  }
  function speak(message,good=false){
    $('message').textContent=message;$('message').classList.toggle('good',good);$('zoom-status').textContent=`${found().length} / ${targetCount()} · ${message}`;
    $('zoom-status').scrollTop=0;
    if(failure.open)$('retry-status').textContent=message;
  }
  function makeMark(spot,isHint=false){
    const mark=document.createElement('div');mark.className='mark'+(isHint?' hint-mark':'');
    // Convert vertical percent to picture-width units, preserving a round marker.
    const sizeScale=isHint?1:0.7;
    Object.assign(mark.style,{left:`${spot.x}%`,top:`${spot.y}%`,width:`${Math.max(spot.rx,spot.ry/pictureRatio())*2*sizeScale}%`,height:'auto'});
    return mark;
  }
  function renderMarks(){
    for(const surface of surfaces){
      const layer=surface.querySelector('.marks');
      for(const mark of [...layer.children])if(!mark.classList.contains('hint-mark'))mark.remove();
      layer.append(...found().map(spotIndex=>makeMark(puzzle().spots[spotIndex])));
    }
    renderHintMarks();
  }
  function renderHintMarks(){
    const r=round(),active=['playing','payment'].includes(r.status);
    const remaining=active?r.paid.filter(i=>!found().includes(i)):[];
    const keys=new Set(remaining.map(i=>`${puzzle().id}:${i}`));
    for(const surface of surfaces){
      const layer=surface.querySelector('.marks'),existing=new Set();
      for(const mark of layer.querySelectorAll('.hint-mark')){
        if(keys.has(mark.dataset.hintKey))existing.add(mark.dataset.hintKey);else mark.remove();
      }
      for(const i of remaining){
        const key=`${puzzle().id}:${i}`;if(existing.has(key))continue;
        const mark=makeMark(puzzle().spots[i],true);mark.dataset.hintKey=key;layer.append(mark);
      }
    }
  }
  function renderTime(){
    const r=round(),ms=core.timeLeft(r),seconds=Math.ceil(ms/1000),urgent=r.status==='playing'&&seconds>0&&seconds<=10,expired=r.status==='lost'&&r.hearts>0&&seconds===0,ratio=Math.max(0,Math.min(1,ms/r.totalMs));
    for(const id of ['time-left','zoom-time-left'])$(id).textContent=seconds;
    document.querySelectorAll('.picture-timer').forEach(el=>{el.classList.toggle('urgent',urgent);el.classList.toggle('expired',expired);el.style.setProperty('--time-ratio',String(ratio));});
    document.querySelectorAll('.time-progress').forEach(el=>{el.setAttribute('aria-valuenow',seconds);el.setAttribute('aria-valuemax',Math.ceil(r.totalMs/1000));el.setAttribute('aria-valuetext',`남은 시간 ${seconds}초`);});
    document.querySelectorAll('.time-fill').forEach(el=>el.style.width=`${ratio*100}%`);
    const showExtension=r.hearts>0&&(urgent||expired||(r.status==='payment'&&ms<=10000));
    for(const id of ['extend','zoom-extend'])$(id).hidden=!showExtension;
  }
  function renderHearts(){
    for(const id of ['hearts','zoom-hearts']){
      const el=$(id);el.setAttribute('aria-label',`남은 하트 ${round().hearts}개`);
      el.replaceChildren(...Array.from({length:3},(_,i)=>{const heart=document.createElement('span');heart.textContent='♥';if(i>=round().hearts)heart.className='empty';return heart;}));
    }
  }
  function refreshControls(){
    const r=round(),playing=r.status==='playing',won=r.status==='won',lost=r.status==='lost',pending=r.status==='payment';
    $('board-shell').classList.toggle('covered',!playing&&!won&&!lost);$('board-curtain').hidden=playing||won||lost||failure.open;
    $('board-shell').classList.toggle('round-ended',lost);
    $('board-curtain').dataset.entry=!playing&&!won&&!lost&&!pending?'menu':'round';
    $('gate-eyebrow').textContent=pending?'ZU 사용 확인':lost?'이번 도전 종료':'오쭈다 오락실';
    $('gate-title').textContent=pending?(paymentBusy?'잠깐만 기다려 주세요':'구매 결과를 확인해 주세요'):lost?(r.hearts===0?'하트를 모두 썼어요':'시간이 다 됐어요'):puzzle().motionScene?'움직이는 틀린그림찾기':'틀린그림찾기';
    $('gate-copy').textContent=pending?'확인하는 동안 시간은 멈춰요. 같은 구매는 한 번만 차감돼요.':lost?'이전 그림이나 지금 그림에서 다시 도전하세요. 이번 그림을 완료하면 다음 그림으로 갈 수 있어요.':puzzle().motionScene?'그림 차이 5곳과 움직임 차이 5곳을 찾으세요. 똑같이 움직이는 곳도 10곳 있어요.':`두 그림에서 다른 곳 ${targetCount()}개를 찾아보세요. 그림을 꾹 누른 채 움직이면 두 곳을 함께 확대해요.`;
    $('retry-level-choice').hidden=(!lost&&!pending);
    if(lost||failure.open)updateEndChoices('retry');
    if(!lost&&!pending&&failure.open)failure.close();
    $('gate-entry-hint').hidden=pending||lost;$('gate-entry-hint').textContent=`하트 ${r.hearts}개 · ${Math.ceil(r.remainingMs/1000)}초 도전`;
    $('start').hidden=lost;
    $('start').textContent=!imagesReady?'그림 불러오는 중':pending?(paymentBusy?'확인 중…':'구매 다시 확인'):'시작하기';
    $('start').disabled=!imagesReady||paymentBusy;
    const showPreviousHint=r.hintIndex!==null&&!found().includes(r.hintIndex)&&$('hint-panel').hidden;
    const unpaidHint=puzzle().spots.some((_,i)=>!found().includes(i)&&!r.paid.includes(i));
    const hintLabel=showPreviousHint||!unpaidHint?'힌트 다시 보기':r.paid.length?'다음 힌트 · 1 ZU':'힌트 · 1 ZU';
    for(const id of ['hint','zoom-hint']){
      const label=pending?(paymentBusy?'확인 중…':'구매 다시 확인'):hintLabel;
      $(id).disabled=(!playing&&!pending)||paymentBusy;
      // Keep the narrow zoom control within two lines; aria-label retains the full purchase action.
      $(id).textContent=pending?(id==='zoom-hint'&&!paymentBusy?'다시 확인':label):showPreviousHint||!unpaidHint?'힌트 보기':'힌트 · 1 ZU';
      $(id).setAttribute('aria-label',label);$(id).classList.toggle('ju-paid-action',!pending&&!showPreviousHint&&unpaidHint);
    }
    const extendable=!r.timeBought&&(playing||(lost&&r.hearts>0))&&!paymentBusy;
    for(const id of ['extend','zoom-extend'])$(id).disabled=!extendable;
    $('retry-extend').hidden=!(r.pending?.kind==='time'||!r.timeBought&&r.hearts>0&&lost);
    $('retry-extend').disabled=paymentBusy;
    $('retry-extend').textContent=pending?(paymentBusy?'확인 중…':'구매 다시 확인'):'30초 연장 · 1 ZU';
    $('zoom').disabled=(!playing&&!won)||paymentBusy||!imagesReady;
    const order=collectionOrder(),previousIndex=order[position()-1],nextIndex=order[position()+1];
    const switcher=$('motion-entry');
    if(switcher){
      switcher.hidden=!motionOrder.length;
      switcher.disabled=paymentBusy||!!r.pending;
      switcher.textContent=puzzle().motionScene?'일반 그림으로':'움직이는 그림 30장';
    }
    motionBoard?.sync(playing);
    $('prev').disabled=previousIndex===undefined||!canOpen(previousIndex)||paymentBusy||pending;$('next').disabled=nextIndex===undefined||!canPlay(nextIndex)||paymentBusy||pending||!clearedRound();
    $('stage-picker').disabled=paymentBusy||pending;$('reset').disabled=paymentBusy||pending;$('wallet-logout').disabled=paymentBusy;
    $('continue').disabled=paymentBusy||pending||!clearedRound()||(nextIndex!==undefined&&!canPlay(nextIndex));
    for(const id of ['game-home','zoom-home','celebration-exit','retry-exit'])$(id).setAttribute('aria-disabled',String(paymentBusy));
    renderHearts();renderTime();
  }
  function refresh(){
    const ids=found(),total=targetCount();renderMarks();$('found-count').textContent=ids.length;$('found-total').textContent=total;
    $('dots').replaceChildren(...Array.from({length:total},(_,i)=>{const dot=document.createElement('span');dot.className='dot'+(i<ids.length?' found':'');return dot;}));
    const order=collectionOrder(),solved=order.filter(i=>isCompleted(puzzles[i])).length;
    $('solved-total').textContent=solved;$('stage-total').textContent=order.length;
    for(const option of $('stage-picker').options){
      const index=Number(option.value),p=puzzles[index],locked=!canPlay(index),pending=!!state.rounds[p.id]?.pending;
      option.disabled=locked&&!pending;
      option.textContent=`${String(order.indexOf(index)+1).padStart(2,'0')}. ${p.title}${pending?' · 구매 확인':locked?' 🔒':isCompleted(p)?' ✓':''}`;
    }
    $('found-details').hidden=ids.length===0;$('found-summary').textContent=`${ids.length} / ${total}`;
    $('answers').replaceChildren(...ids.map((i,order)=>{const li=document.createElement('li');li.value=order+1;li.textContent=puzzle().spots[i].text;return li;}));
    $('continue').textContent=position()===order.length-1?'아직 안 푼 문제':'다음 문제';$('continue').hidden=solved===order.length;
    $('zoom-status').textContent=`${ids.length} / ${total} 찾았어요`;
    refreshControls();save();
  }
  function hideHint(clear=false){
    $('hint-panel').hidden=true;
    if(clear)round().hintIndex=null;
    renderHintMarks();
    refreshControls();
  }
  function showHint(){
    const i=round().hintIndex;if(i===null||!round().paid.includes(i))return;
    $('hint-text').textContent=puzzle().spots[i].text;$('hint-panel').hidden=false;
    renderHintMarks();speak(`힌트: ${puzzle().spots[i].text} · 점선 원 안을 찾아보세요.`);refreshControls();
  }
  function clearCelebration(){
    if(celebration.open)celebration.close();
    if(failure.open)failure.close();
  }
  function lastClassicCleared(){
    return !puzzle().motionScene&&motionOrder.length>0&&position()===classicOrder.length-1&&clearedRound();
  }
  function updateEndChoices(prefix){
    const order=collectionOrder();
    for(const [i,name] of ['previous','current','next'].entries()){
      const button=$(prefix+'-'+name),pos=position()+i-1;
      const crossCollection=prefix==='celebration'&&i===2&&lastClassicCleared();
      const outside=pos<0||pos>=order.length,needsClear=i===2&&!clearedRound(),locked=!outside&&!canOpen(order[pos]);
      button.querySelector('span').textContent=crossCollection?'움직이는 그림':['이전 그림','지금 그림','다음 그림'][i];
      button.disabled=(outside&&!crossCollection)||needsClear||locked||paymentBusy||!!round().pending;
      button.querySelector('small').textContent=crossCollection?'새 컬렉션 열기':outside?'없음':needsClear?'이번 그림 완료 후':locked?'앞선 그림 완료 후':`${pos+1} / ${order.length} · ${difficultyLabels[core.puzzleDifficulty(puzzles[order[pos]])]}`;
    }
    const forward=prefix==='celebration'&&!$(prefix+'-next').disabled;
    $(prefix+'-continue').disabled=$(prefix+(forward?'-next':'-current')).disabled;
    $(prefix+'-continue').onclick=()=>playChosenLevel(forward?1:0);
  }
  function playChosenLevel(offset){
    if(paymentBusy||round().pending||!['won','lost'].includes(round().status))return;
    if(window.OjjudaGameResults?.canPlay?.()===false)return;
    if(![-1,0,1].includes(offset))return;
    if(offset===1&&!clearedRound())return;
    if(offset===1&&lastClassicCleared()){show(collectionTarget(true));return;}
    const index=collectionOrder()[position()+offset];
    if(index===undefined||!canOpen(index))return;
    const id=puzzles[index].id;
    if(state.rounds[id]?.pending){show(index,{navigation:offset===1?'next':'select'});return;}
    if(state.rounds[id]?.deferredHelp){show(index,{autoStart:true,navigation:offset===1?'next':'select'});return;}
    state.found[id]=[];state.rounds[id]=core.freshRound();
    show(index,{autoStart:true,navigation:offset===1?'next':'select'});window.scrollTo({top:0,behavior:'instant'});
  }
  function celebrate(){
    clearCelebration();const allDone=collectionOrder().every(i=>isCompleted(puzzles[i]));
    $('celebration-count').textContent=`${targetCount()} / ${targetCount()}`;
    const title=$('celebration-title'),copy=$('celebration-copy');
    if(title)title.textContent=allDone?'모든 그림을 완성했어요!':'축하해요! 모두 찾았어요!';
    if(copy)copy.textContent='';
    updateEndChoices('celebration');
    $('celebration-confetti')?.replaceChildren(...Array.from({length:20},(_,i)=>{
      const piece=document.createElement('i');piece.style.setProperty('--piece',i);piece.style.setProperty('--color',['#ffb547','#8b7bd8','#ff789a','#57c6b0','#5a9de2'][i%5]);return piece;
    }));
    window.OjjudaGameResults?.decorate(celebration,{game:'spot',outcome:'success',metric:$('celebration-count'),key:`spot:${puzzle().id}:${loadToken}:won`,actions:[celebration.querySelector('.end-picture-choices'),$('celebration-navigation')]});
    celebration.removeAttribute('aria-labelledby');celebration.removeAttribute('aria-describedby');celebration.setAttribute('aria-label','틀린그림찾기 성공');
    celebration.showModal();$(position()<collectionOrder().length-1||lastClassicCleared()?'celebration-next':'celebration-current').focus({preventScroll:true});
  }
  function showFailure(){
    $('retry-count').textContent=`${found().length} / ${targetCount()} · ${round().hearts?'시간 종료':'하트 0'}`;
    $('retry-status').textContent='';updateEndChoices('retry');
    window.OjjudaGameResults?.decorate(failure,{game:'spot',outcome:'failure',metric:$('retry-count'),key:`spot:${puzzle().id}:${loadToken}:lost:${round().timeBought}`,actions:[$('retry-level-choice'),$('retry-navigation')],extra:[$('retry-tools')]});
    if(!failure.open)failure.showModal();$('retry-current').focus({preventScroll:true});
  }
  function startNextWhenReady(){
    if(autoStartToken!==loadToken||!imagesReady||document.hidden)return;
    autoStartToken=null;start();surfaces[0].focus({preventScroll:true});
  }
  window.addEventListener('pagehide',()=>{clearCelebration();autoStartToken=null;});
  function finish(reason){
    const r=round();if(r.status!=='playing')return;
    if(reason==='won'&&found().length!==targetCount())return;
    r.remainingMs=core.timeLeft(r);r.deadline=null;r.status=reason==='won'?'won':'lost';
    if(reason==='won'&&found().length===targetCount()&&!state.completed.includes(puzzle().id))state.completed.push(puzzle().id);
    if(reason==='time')r.remainingMs=0;
    if(zoomDialog.open)zoomDialog.close();hideHint();refresh();
    speak(reason==='won'?`${targetCount()}곳을 모두 찾았어요!`:reason==='time'?'시간이 다 됐어요. 1 ZU로 30초를 연장할 수 있어요.':'하트를 모두 썼어요. 다시 도전해 보세요.',reason==='won');
    if(window.parent!==window)window.parent.postMessage({type:'ojjuda:spot-finished'},window.location.origin);
    if(reason==='won'&&found().length===targetCount()&&(r.rankOwner||window.parent!==window)){
      const stage=puzzle().id,owner=r.rankOwner,completedAt=new Date(Date.now()).toISOString();
      if(window.parent!==window)window.parent.postMessage({type:'ojjuda:spot-clear',stage,owner,completedAt},window.location.origin);
      else if(owner===clearOwner)standaloneClears?.add(stage,completedAt);
      else{
        const saved=window.OjjudaPuzzleRecords.rememberPicture('spot',owner,stage,completedAt);
        speak(saved?'게임을 시작한 계정으로 로그인하면 기록을 등록해요.':'이 화면에서 게임을 시작한 계정으로 다시 로그인해 주세요.');
      }
    }
    if(reason==='won')celebrate();
    else showFailure();
  }
  function tick(){if(round().status==='playing'&&core.timeLeft(round())<=0)finish('time');else renderTime();}
  function start(){
    if(!imagesReady||paymentBusy)return;
    if(!round().pending&&window.OjjudaGameResults?.canPlay?.()===false)return;
    const r=round();if(r.status==='payment'){purchase();return;}
    if(!canPlay(state.current))return;
    if(r.status!=='ready')return;
    delete r.deferredHelp;
    r.rankOwner=wallet.getState().userId;
    if(window.parent!==window&&embeddedOwner)r.rankOwner=embeddedOwner==='guest'?null:embeddedOwner;
    r.status='playing';r.deadline=Date.now()+r.remainingMs;refresh();
    speak(`시작! 다른 곳 ${targetCount()}개를 찾아보세요.`);
    if(r.hintIndex!==null)showHint();
  }
  function renderArtwork(){
    const credit=$('artwork-credit'),p=puzzle(),artwork=p.artwork;
    credit.replaceChildren();credit.hidden=!artwork;
    if(!artwork)return;
    const title=document.createElement('strong');title.textContent=p.title;credit.append(title);
    const details=[artwork.artist,artwork.year,artwork.museum].filter(value=>typeof value==='string'||typeof value==='number').map(value=>String(value).trim()).filter(Boolean);
    if(details.length)credit.append(document.createTextNode(` · ${details.join(' · ')}`));
    try{
      const url=new URL(artwork.sourceUrl);
      if(url.protocol!=='https:')return;
      const link=document.createElement('a');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent='원작 보기';
      credit.append(document.createTextNode(' · '),link);
    }catch{}
  }
  function show(index,{autoStart=false,navigation='select'}={}){
    if(!Number.isInteger(index)||index<0||index>=puzzles.length)throw new Error('문제 번호를 확인해 주세요.');
    if(paymentBusy||(index!==state.current&&round().pending)){$('stage-picker').value=state.current;return false;}
    if(!canOpen(index)){
      $('stage-picker').value=state.current;speak('앞선 그림을 완료하면 이 그림이 열려요.');return false;
    }
    if(navigation==='next'&&(!clearedRound()||collectionOrder().indexOf(index)!==position()+1)){
      $('stage-picker').value=state.current;speak('이번 그림을 모두 찾으면 다음 그림으로 갈 수 있어요.');return false;
    }
    clearCelebration();autoStartToken=null;
    if(zoomDialog.open)zoomDialog.close();hideHint();
    const oldCollection=collectionOf(state.current);
    motionBoard?.clear();state.current=index;imagesReady=false;keyboardPoint={x:50,y:50};
    const collection=collectionOf(index);lastStage[collection]=puzzles[index].id;
    if(oldCollection!==collection){
      populatePicker();
      const url=new URL(location.href);
      if(url.searchParams.has('collection')){url.searchParams.set('collection',collection);history.replaceState(history.state,'',url);}
    }
    $('found-details').open=false;$('hint-panel').hidden=true;
    const p=puzzle(),difficulty=difficultyLabels[core.puzzleDifficulty(p)];$('scene-title').textContent=p.title;$('stage-label').textContent=`${p.motionScene?'움직이는 그림':'그림'} ${String(position()+1).padStart(2,'0')} / ${collectionOrder().length} · ${p.motionScene?'': '난이도순 · '}${difficulty}`;
    $('scene-instructions').textContent=p.motionScene?'그림 차이 5곳과 움직임 차이 5곳을 찾아보세요.':`1분 안에 ${targetCount()}곳을 찾아보세요. 찾은 곳은 붉은 원으로 표시돼요.`;
    $('difference-status').textContent=`${targetCount()}곳이 달라요`;
    const brightness=Number.isFinite(p.displayBrightness)?Math.max(1,Math.min(1.15,p.displayBrightness)):1;
    for(const surface of surfaces){
      surface.style.setProperty('--picture-ratio',String(pictureRatio()));
      surface.style.setProperty('--picture-brightness',String(brightness));
      surface.classList.toggle('is-brightened',brightness>1);
    }
    renderArtwork();
    const layers=p.layers||(p.contrast?[p.contrast]:[]);
    $('stage-picker').value=index;$('load-error').hidden=true;const token=++loadToken,loaded=new Set(),required=2+layers.length;autoStartToken=autoStart?token:null;
    surfaces.forEach(surface=>surface.querySelectorAll('.contrast-overlay').forEach(image=>image.remove()));
    function loadedSide(side){if(token!==loadToken)return;loaded.add(side);if($(side))$(side).parentElement.classList.remove('loading');if(loaded.size===required&&!imagesReady){
      if(p.motionScene){
        try{
          if(!motionBoard)throw new Error('움직이는 그림을 불러올 수 없어요.');
          motionBoard.load($('original'),p.motionScene);
        }catch(error){$('load-error').hidden=false;refreshControls();return;}
      }
      imagesReady=true;$('load-error').hidden=true;refreshControls();startNextWhenReady();}}
    for(const side of ['original','difference']){
      const im=$(side);im.parentElement.classList.add('loading');im.onload=()=>loadedSide(side);
      im.onerror=()=>{if(token!==loadToken)return;imagesReady=false;$('load-error').hidden=false;im.parentElement.classList.add('loading');refreshControls();};
      im.alt=`${p.title} · ${side==='original'?'첫 번째':'두 번째'} 그림`;im.src=p[side];$('zoom-'+side).src=p[side];$('zoom-'+side).alt=`확대한 ${im.alt}`;
      if(im.complete&&im.naturalWidth)loadedSide(side);
    }
    layers.forEach((layer,layerIndex)=>{
      const layerKey=`overlay-${layerIndex}`;
      const bounds=layer.imageBounds;
      const cropped=bounds&&['left','top','right','bottom'].every(key=>Number.isFinite(bounds[key]))&&bounds.left>=0&&bounds.top>=0&&bounds.left<bounds.right&&bounds.top<bounds.bottom&&bounds.right<=100&&bounds.bottom<=100;
      const cropWidth=cropped?bounds.right-bounds.left:100,cropHeight=cropped?bounds.bottom-bounds.top:100;
      // Crop placement uses scene percentages; answer masks keep their existing
      // scene coordinates and are converted only for this image's local mask.
      const regions=cropped?layer.regions.map(region=>({...region,x:(region.x-bounds.left)/cropWidth*100,y:(region.y-bounds.top)/cropHeight*100,rx:region.rx/cropWidth*100,ry:region.ry/cropHeight*100})):layer.regions;
      const clips=regions.map(region=>{
        if(region.shape!=='rect')return {image:`radial-gradient(ellipse ${region.rx}% ${region.ry}% at ${region.x}% ${region.y}%, #000 94%, transparent 100%)`,size:'100% 100%',position:'0% 0%'};
        const left=Math.min(100,Math.max(0,region.x-region.rx)),top=Math.min(100,Math.max(0,region.y-region.ry)),width=Math.max(0,Math.min(100,region.x+region.rx)-left),height=Math.max(0,Math.min(100,region.y+region.ry)-top);
        return {image:'linear-gradient(#000,#000)',size:`${width}% ${height}%`,position:`${width===100?0:left/(100-width)*100}% ${height===100?0:top/(100-height)*100}%`};
      });
      let mask=clips.map(clip=>clip.image).join(','),maskSize=clips.map(clip=>clip.size).join(','),maskPosition=clips.map(clip=>clip.position).join(',');
      // Soft rectangular edges keep the original scan outside each artwork edit.
      const soft=layer.regions.length===1&&layer.regions[0].shape==='rect'&&Number.isFinite(layer.regions[0].feather)?Math.max(0,Math.min(.3,layer.regions[0].feather)):0;
      if(soft){
        const edge=soft*100;
        mask=`linear-gradient(to right,transparent,#000 ${edge}%,#000 ${100-edge}%,transparent),linear-gradient(to bottom,transparent,#000 ${edge}%,#000 ${100-edge}%,transparent)`;
        maskSize=`${maskSize},${maskSize}`;maskPosition=`${maskPosition},${maskPosition}`;
      }
      for(const surface of surfaces.filter(surface=>surface.dataset.side==='difference')){
        const image=document.createElement('img');image.className='contrast-overlay';image.alt='';image.setAttribute('aria-hidden','true');image.draggable=false;
        if(cropped){image.style.inset=`${bounds.top}% auto auto ${bounds.left}%`;image.style.width=`${cropWidth}%`;image.style.height=`${cropHeight}%`;}
        image.style.maskImage=mask;image.style.webkitMaskImage=mask;
        image.style.maskSize=maskSize;image.style.webkitMaskSize=maskSize;image.style.maskPosition=maskPosition;image.style.webkitMaskPosition=maskPosition;
        if(soft){image.style.maskComposite='intersect';image.style.webkitMaskComposite='source-in';}
        // Polygon vertices are image-local for both full-scene and crop assets.
        const polygon=layer.clipPolygon;
        if(Array.isArray(polygon)&&polygon.length>=3&&polygon.every(point=>Array.isArray(point)&&point.length===2&&point.every(value=>Number.isFinite(value)&&value>=0&&value<=100))){
          image.style.clipPath=`polygon(${polygon.map(([x,y])=>`${x}% ${y}%`).join(',')})`;
        }
        // A color-only edit retains the museum scan's original light and texture.
        if(layer.blend==='color')image.style.mixBlendMode='color';
        if(Number.isFinite(layer.brightness)&&layer.brightness>0)image.style.filter=`brightness(${Math.min(2,layer.brightness)})`;
        const main=!surface.classList.contains('zoom-picture');
        if(main){image.onload=()=>loadedSide(layerKey);image.onerror=()=>{if(token!==loadToken)return;imagesReady=false;$('load-error').hidden=false;refreshControls();};}
        surface.insertBefore(image,surface.querySelector('.marks'));image.src=layer.image;
        if(main&&image.complete&&image.naturalWidth)loadedSide(layerKey);
      }
    });
    tick();refresh();
    startNextWhenReady();
    speak(round().status==='won'?'이 장면은 이미 완성했어요.':round().status==='playing'?'이어서 찾아보세요.':'시작을 누르면 시간이 흘러요.');
    return true;
  }
  function reset(){
    if(paymentBusy||round().pending)return;
    if(round().status==='playing'&&found().length&&!confirm('찾은 표시를 지우고 하트 3개, 1분으로 다시 풀까요?'))return;
    const id=puzzle().id;
    state.found[id]=[];state.rounds[id]=core.freshRound();show(state.current);
  }
  let lastMiss;
  function guess(x,y,surface,padding){
    tick();const r=round();if(!canPlay(state.current)||r.status!=='playing'||paymentBusy||!imagesReady)return;
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>100||y<0||y>100)return;
    const result=core.hitTest(puzzle(),x,y,found(),padding);
    if(!result){
      const now=performance.now();
      if(lastMiss?.r===r&&now-lastMiss.at<350&&Math.hypot(x-lastMiss.x,y-lastMiss.y)<2.5)return;
      lastMiss={r,x,y,at:now};
      r.hearts--;if(r.hearts===0){finish('hearts');return;}
      refreshControls();save();speak(`아쉬워요. 하트가 ${r.hearts}개 남았어요.`);
      if(surface){const miss=document.createElement('span');miss.className='miss';miss.textContent='×';miss.setAttribute('aria-hidden','true');Object.assign(miss.style,{left:`${x}%`,top:`${y}%`});surface.querySelector('.marks').append(miss);setTimeout(()=>miss.remove(),800);}return;
    }
    if(result.alreadyFound){speak('이미 찾은 곳이에요.');return;}
    lastMiss=null;found().push(result.index);if(r.hintIndex===result.index)hideHint(true);
    if(found().length===targetCount()){finish('won');return;}refresh();speak('맞았어요!',true);
  }
  function openAuth(){if(zoomDialog.open)zoomDialog.close();$('auth-error').textContent='';authDialog.showModal();}
  async function purchase(kind,spot=-1){
    if(paymentBusy)return;tick();
    const r=round(),p=puzzle(),w=wallet.getState();
    if(!w.userId){openAuth();return;}
    if(r.pending&&r.pending.userId!==w.userId){speak('구매를 시작한 계정으로 다시 로그인해 주세요.');return;}
    if(!r.pending){
      if(kind==='hint'&&r.status!=='playing')return;
      if(kind==='time'&&(!['playing','lost'].includes(r.status)||r.hearts===0))return;
      const price=1;
      if((kind==='hint'&&r.paid.length>=2)||(kind==='time'&&r.timeBought)){speak('이번 판의 도움 횟수를 모두 사용했어요.');return;}
      if(!confirm(kind==='hint'?'1 ZU로 힌트를 볼까요? (판당 2회)':'1 ZU로 30초를 추가할까요? (판당 1회)'))return;
      if(w.coins===null){speak('잔액을 먼저 확인해 주세요.');wallet.refresh().catch(()=>{});return;}
      if(w.coins<price){speak(`${price} ZU가 필요해요. 현재 ${w.coins} ZU예요.`);return;}
      if(!globalThis.crypto?.randomUUID){speak('ZU를 사용하려면 온라인 게임 링크에서 열어 주세요.');return;}
      r.remainingMs=core.timeLeft(r);r.pending={kind,spot,requestId:crypto.randomUUID(),userId:w.userId};r.deadline=null;r.status='payment';
      if(!save()){r.pending=null;r.status=r.remainingMs>0?'playing':'lost';r.deadline=r.status==='playing'?Date.now()+r.remainingMs:null;refreshControls();speak('ZU를 쓰려면 브라우저 저장을 허용해 주세요.');return;}
    }
    // Keep the active zoom dialog, scale and scroll position while verifying payment.
    const request=r.pending;paymentBusy=true;refreshControls();
    speak('ZU 사용을 확인하고 있어요. 확인하는 동안 시간은 멈춰요.');
    try{
      const result=await wallet.buy(request,p.id);
      if(result.ok){
        if(result.kind!==request.kind||result.stage!==p.id||result.spot!==request.spot||![1,...(request.kind==='time'?[3]:[])].includes(result.price))throw new Error('구매 결과를 다시 확인해 주세요.');
        r.assisted=true;
        if(request.kind==='time'){const extra=result.extend_ms||60000;r.remainingMs+=extra;r.totalMs+=extra;r.timeBought=true;}
        else{if(!r.paid.includes(request.spot))r.paid.push(request.spot);r.hintIndex=request.spot;}
        r.pending=null;r.status=r.remainingMs>0?'playing':'lost';r.deadline=r.status==='playing'?Date.now()+r.remainingMs:null;
        if(!canPlay(state.current)){
          r.status='ready';r.deadline=null;r.deferredHelp=true;paymentBusy=false;save();
          show(core.nextUnclearedIndex(state,puzzles));speak('구매 확인을 마쳤어요. 이 그림의 도움은 단계가 열리면 사용할 수 있어요.');return;
        }
        paymentBusy=false;refresh();
        if(request.kind==='hint'){showHint();speak(`1 ZU를 사용했어요. 힌트: ${p.spots[request.spot].text} · 찾을 때까지 점선 원이 표시돼요.`);}
        else speak(`${result.price} ZU를 사용하고 ${(result.extend_ms||60000)/1000}초를 더 받았어요!`,true);
      }else{
        r.pending=null;r.status=r.remainingMs>0?'playing':'lost';r.deadline=r.status==='playing'?Date.now()+r.remainingMs:null;
        if(!canPlay(state.current)){r.status='ready';r.deadline=null;paymentBusy=false;save();show(core.nextUnclearedIndex(state,puzzles));speak('구매되지 않았어요. 앞선 그림부터 완료해 주세요.');return;}
        paymentBusy=false;refresh();
        speak(result.reason==='coins'?'ZU가 부족해요. 차감되지 않았어요.':result.reason==='banned'?'이 계정은 지금 ZU를 사용할 수 없어요.':'구매하지 못했어요. 잔액과 계정을 확인해 주세요.');
      }
    }catch(error){paymentBusy=false;refresh();speak(error.message||'구매 확인을 다시 눌러주세요. 같은 구매는 한 번만 차감돼요.');}
  }
  function hint(){
    tick();const r=round();if(paymentBusy)return;
    if(r.pending){purchase();return;}
    if(r.status!=='playing')return;
    if(r.hintIndex!==null&&!found().includes(r.hintIndex)&&$('hint-panel').hidden){showHint();return;}
    const remaining=puzzle().spots.map((_,i)=>i).filter(i=>!found().includes(i)),unpaid=remaining.filter(i=>!r.paid.includes(i));
    if(unpaid.length&&r.paid.length>=2){speak('힌트는 한 판에 2번까지 사용할 수 있어요.');return;}
    if(unpaid.length)purchase('hint',unpaid[0]);
    else if(remaining.length){r.hintIndex=remaining[(remaining.indexOf(r.hintIndex)+1)%remaining.length];showHint();save();}
  }
  for(const surface of surfaces){
    let down=null,ignoreClick=null,touchStart=null,lastHandledTouch=null;
    const moved=e=>down&&(Math.hypot(e.clientX-down.x,e.clientY-down.y)>14||Math.abs(surface.parentElement.scrollLeft-down.scrollX)>5||Math.abs(surface.parentElement.scrollTop-down.scrollY)>5);
    const sameTouch=e=>lastHandledTouch&&performance.now()-lastHandledTouch.at<120&&Math.hypot(e.clientX-lastHandledTouch.x,e.clientY-lastHandledTouch.y)<18;
    const rememberTouch=e=>{lastHandledTouch={x:e.clientX,y:e.clientY,at:performance.now()};ignoreClick=lastHandledTouch;};
    function choose(e,isTouch=false){
      if(surface.classList.contains('loading'))return;
      const rect=surface.getBoundingClientRect(),point=core.normalizedPoint(rect,e.clientX,e.clientY);
      const padding=isTouch?{x:Math.min(4,1000/(rect.width||1)),y:Math.min(6,1000/(rect.height||1))}:undefined;
      guess(point.x,point.y,surface,padding);
    }
    surface.addEventListener('pointerdown',e=>{
      if((e.isPrimary===false&&['touch','pen'].includes(e.pointerType))||(e.pointerType==='mouse'&&e.button!==0))return;
      down={id:e.pointerId,pointerType:e.pointerType,x:e.clientX,y:e.clientY,scrollX:surface.parentElement.scrollLeft,scrollY:surface.parentElement.scrollTop};
    });
    surface.addEventListener('pointercancel',e=>{if(down?.id===e.pointerId)down=null;});
    function cancelTap(){down=null;touchStart=null;}
    window.addEventListener('blur',cancelTap);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelTap();});
    function finishPointer(e){
      if(!down||down.id!==e.pointerId||down.pointerType==='mouse')return;
      const dragged=moved(e)||pictureDrag||!!picturePinch||picturePointers.size>1;
      down=null;
      if(sameTouch(e))return;
      // Pointer capture can move the release event to the zoom scroll pane.
      rememberTouch(e);
      if(!dragged)choose(e,true);
    }
    surface.addEventListener('pointerup',finishPointer);
    window.addEventListener('pointerup',finishPointer);
    window.addEventListener('pointercancel',e=>{if(down?.id===e.pointerId)down=null;});
    // Some mobile browsers cancel pointer events after a pinch. The matching
    // touchend still recognizes a stationary tap without turning drags into guesses.
    surface.addEventListener('touchstart',e=>{
      if(e.touches.length!==1){touchStart=null;return;}
      const t=e.changedTouches[0]||e.touches[0];
      touchStart={id:t.identifier,x:t.clientX,y:t.clientY,scrollX:surface.parentElement.scrollLeft,scrollY:surface.parentElement.scrollTop,dragged:false};
    },{passive:true});
    surface.addEventListener('touchmove',e=>{
      if(!touchStart)return;
      if(e.touches.length!==1){touchStart=null;return;}
      const t=Array.from(e.touches).find(t=>t.identifier===touchStart.id);
      if(t&&Math.hypot(t.clientX-touchStart.x,t.clientY-touchStart.y)>14)touchStart.dragged=true;
    },{passive:true});
    surface.addEventListener('touchcancel',()=>{touchStart=null;},{passive:true});
    surface.addEventListener('touchend',e=>{
      if(!touchStart)return;
      const t=Array.from(e.changedTouches).find(t=>t.identifier===touchStart.id);
      if(!t)return;
      const start=touchStart;touchStart=null;
      if(down?.pointerType==='touch')down=null;
      if(start.dragged||Math.hypot(t.clientX-start.x,t.clientY-start.y)>14||Math.abs(surface.parentElement.scrollLeft-start.scrollX)>5||Math.abs(surface.parentElement.scrollTop-start.scrollY)>5||pictureDrag||picturePinch||picturePointers.size>1)return;
      if(sameTouch(t))return;
      rememberTouch(t);choose(t,true);
    },{passive:true});
    surface.addEventListener('click',e=>{
      if(ignoreClick&&performance.now()-ignoreClick.at<900&&Math.hypot(e.clientX-ignoreClick.x,e.clientY-ignoreClick.y)<24){ignoreClick=null;return;}
      const hadDown=!!down;
      if(down){const dragged=moved(e);down=null;if(dragged)return;}
      if(e.detail===0&&!hadDown)return; // Direction keys and Enter are handled below.
      choose(e,e.pointerType==='touch'||e.pointerType==='pen'||e.sourceCapabilities?.firesTouchEvents===true);
    });
    surface.addEventListener('keydown',e=>{
      if(surface.classList.contains('loading')||round().status!=='playing')return;
      const step=e.shiftKey?.3:2,delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
      if(delta){e.preventDefault();keyboardPoint.x=Math.max(0,Math.min(100,keyboardPoint.x+delta[0]));keyboardPoint.y=Math.max(0,Math.min(100,keyboardPoint.y+delta[1]));surface.querySelectorAll('.crosshair').forEach(m=>m.remove());const cursor=document.createElement('div');cursor.className='crosshair';cursor.style.left=keyboardPoint.x+'%';cursor.style.top=keyboardPoint.y+'%';surface.querySelector('.marks').append(cursor);}
      else if(e.key==='Enter'||e.key===' '){e.preventDefault();guess(keyboardPoint.x,keyboardPoint.y,surface);}
    });
  }
  function populatePicker(){
    const picker=$('stage-picker');
    picker.replaceChildren();
    const groups=puzzle().motionScene
      ?[['very-hard','움직이는 그림 · 매우 어려움 · 10곳 찾기']]
      :[['normal','쭈다의 일상 · 보통'],['slightly-hard','귀여운 동화와 반려동물 · 조금 어려움 · 10곳 찾기'],['hard','도시와 사계절 산 · 어려움'],['very-hard','세계 명화 · 매우 어려움 · 10곳 찾기']];
    for(const [difficulty,label] of groups){
      const group=document.createElement('optgroup');group.label=label;
      for(const i of collectionOrder().filter(i=>core.puzzleDifficulty(puzzles[i])===difficulty)){
        const option=document.createElement('option');option.value=i;option.textContent=puzzles[i].title;group.append(option);
      }
      if(group.children.length)picker.append(group);
    }
  }
  populatePicker();
  $('motion-entry')?.addEventListener('click',()=>{
    if(paymentBusy||round().pending)return;
    const index=collectionTarget(!puzzle().motionScene);
    if(index!==undefined)show(index);
  });
  $('stage-picker').onchange=e=>{show(Number(e.target.value));closeWalletMenu();walletMenu.querySelector('summary').focus();};$('prev').onclick=()=>{const index=collectionOrder()[position()-1];if(index!==undefined)show(index);};$('next').onclick=()=>{const index=collectionOrder()[position()+1];if(index!==undefined)show(index,{navigation:'next'});};
  $('retry').onclick=()=>show(state.current);$('hint').onclick=hint;$('zoom-hint').onclick=hint;$('hide-hint').onclick=()=>hideHint();
  $('start').onclick=start;$('reset').onclick=reset;$('extend').onclick=()=>purchase('time');$('zoom-extend').onclick=()=>purchase('time');
  $('retry-extend').onclick=()=>purchase('time');
  failure.addEventListener('cancel',event=>event.preventDefault());
  for(const prefix of ['celebration','retry'])for(const [i,name] of ['previous','current','next'].entries())$(prefix+'-'+name).onclick=()=>playChosenLevel(i-1);
  $('continue').onclick=()=>{if(!clearedRound())return;const order=collectionOrder(),pos=position(),index=pos<order.length-1?order[pos+1]:order.find(i=>!isCompleted(puzzles[i]));if(index!==undefined)show(index,{navigation:pos<order.length-1?'next':'select'});window.scrollTo({top:0,behavior:'smooth'});};
  const scrollA=$('zoom-scroll-a'),scrollB=$('zoom-scroll-b'),zoomPanes=[scrollA,scrollB];let zoomScale=1;
  const picturePointers=new Map();let pictureDrag=false,picturePinch=null,picturePane=null,ignorePictureClickUntil=0;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const zoomBase=()=>Math.max(850,scrollA.clientWidth,scrollB.clientWidth);
  const fitZoom=()=>Math.min(1,Math.max(...zoomPanes.map(p=>(p.clientWidth||850)/zoomBase())));
  function syncScroll(from,to){
    const x=from.scrollLeft/(from.scrollWidth-from.clientWidth||1),y=from.scrollTop/(from.scrollHeight-from.clientHeight||1);
    const nextX=x*Math.max(0,to.scrollWidth-to.clientWidth),nextY=y*Math.max(0,to.scrollHeight-to.clientHeight);
    if(Math.abs(to.scrollLeft-nextX)<1&&Math.abs(to.scrollTop-nextY)<1)return;
    to.scrollLeft=nextX;to.scrollTop=nextY;
  }
  scrollA.addEventListener('scroll',()=>syncScroll(scrollA,scrollB),{passive:true});scrollB.addEventListener('scroll',()=>syncScroll(scrollB,scrollA),{passive:true});
  function zoomAnchor(pane,x,y){
    const rect=pane.getBoundingClientRect(),picture=pane.querySelector('.zoom-picture').getBoundingClientRect();
    const left=Number.isFinite(x)?clamp(x-rect.left,0,pane.clientWidth):pane.clientWidth/2,top=Number.isFinite(y)?clamp(y-rect.top,0,pane.clientHeight):pane.clientHeight/2;
    return {u:(pane.scrollLeft+left)/(picture.width||pane.scrollWidth||1),v:(pane.scrollTop+top)/(picture.height||pane.scrollHeight||1),x:left/(pane.clientWidth||1),y:top/(pane.clientHeight||1)};
  }
  function resizeZoom(scale=zoomScale,anchor=zoomAnchor(scrollA)){
    zoomScale=clamp(Number.isFinite(scale)?scale:zoomScale,fitZoom(),3);
    const width=zoomBase()*zoomScale;
    for(const surface of document.querySelectorAll('.zoom-picture'))surface.style.width=`${width}px`;
    for(const pane of zoomPanes){const picture=pane.querySelector('.zoom-picture').getBoundingClientRect();pane.scrollLeft=anchor.u*(picture.width||pane.scrollWidth)-anchor.x*pane.clientWidth;pane.scrollTop=anchor.v*(picture.height||pane.scrollHeight)-anchor.y*pane.clientHeight;}
    const preset=[1,1.5,2].find(value=>Math.abs(value-zoomScale)<.001);let custom=$('zoom-custom-level');
    if(preset!==undefined){$('zoom-level').value=String(preset);custom?.remove();}
    else{if(!custom){custom=document.createElement('option');custom.id='zoom-custom-level';$('zoom-level').append(custom);}custom.value=String(zoomScale);custom.textContent=`${Math.round(zoomScale*100)}%`;$('zoom-level').value=custom.value;}
  }
  function notifyZoom(open){if(window.self!==window.top)window.parent.postMessage({type:'ojjuda:spot-zoom',open},window.location.origin);}
  function goHome(event){
    if(paymentBusy){event.preventDefault();speak('ZU 사용 확인이 끝나면 홈으로 이동할 수 있어요.');return;}
    if(window.self!==window.top){event.preventDefault();window.parent.postMessage({type:'ojjuda:spot-home'},window.location.origin);}
  }
  for(const id of ['game-home','zoom-home','celebration-exit','retry-exit'])$(id).onclick=goHome;
  function closeZoomSettings(){zoomDialog.classList.remove('settings-open');$('zoom-more').setAttribute('aria-expanded','false');}
  $('zoom-more').onclick=()=>{const open=zoomDialog.classList.toggle('settings-open');$('zoom-more').setAttribute('aria-expanded',String(open));if(open)$('zoom-level').focus();};
  function openZoom(){
    if($('zoom').disabled)return false;
    closeZoomSettings();zoomDialog.showModal();document.body.style.overflow='hidden';notifyZoom(true);resizeZoom(1);for(const pane of zoomPanes){pane.scrollLeft=0;pane.scrollTop=0;}refresh();return true;
  }
  $('zoom').onclick=openZoom;
  let loupe=null,loupeTimer;
  function closeLoupe(){
    clearTimeout(loupeTimer);loupe?.strip.remove();loupe=null;
  }
  function moveLoupe(point){
    const {strip,frames}=loupe,r=point.surface.getBoundingClientRect();
    const x=Math.max(0,Math.min(r.width,point.x-r.left)),y=Math.max(0,Math.min(r.height,point.y-r.top));
    strip.style.top=point.y>innerHeight/2?'max(14px, env(safe-area-inset-top))':'auto';
    strip.style.bottom=point.y>innerHeight/2?'auto':'max(14px, env(safe-area-inset-bottom))';
    for(const frame of frames)frame.style.transform='translate3d('+(-x*2)+'px,'+(-y*2)+'px,0)';
  }
  function armLoupe(id,point){
    const token=loadToken;
    loupeTimer=setTimeout(()=>{
      if(token!==loadToken||picturePointers.get(id)!==point||picturePointers.size!==1||pictureDrag||picturePinch||
        !imagesReady||paymentBusy||round().status!=='playing'||puzzle().motionScene)return;
      const strip=document.createElement('div'),frames=[],r=point.surface.getBoundingClientRect();
      strip.className='comparison-loupe';strip.setAttribute('aria-hidden','true');
      strip.style.cssText='position:fixed;z-index:2147483646;left:50%;transform:translateX(-50%);display:flex;gap:3px;padding:4px;background:#15223b;border-radius:18px;pointer-events:none;box-shadow:0 8px 28px #0006';
      for(const source of surfaces.filter(s=>!s.classList.contains('zoom-picture'))){
        const pane=document.createElement('div'),frame=document.createElement('div'),ring=document.createElement('div');
        pane.style.cssText='position:relative;overflow:hidden;border-radius:14px;width:min(43vw,165px);height:min(26vh,118px)';
        frame.style.cssText='position:absolute;top:50%;left:50%;isolation:isolate;width:'+r.width*2+'px;height:'+r.height*2+'px';
        for(const img of source.querySelectorAll(':scope > img')){
          const copy=img.cloneNode(false);copy.removeAttribute('id');
          Object.assign(copy.style,{position:'absolute',maxWidth:'none',inset:img.style.inset||'0',width:img.style.width||'100%',height:img.style.height||'100%'});
          frame.append(copy);
        }
        ring.style.cssText='position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:38px;height:38px;border:1.5px solid white;border-radius:50%;box-shadow:0 0 0 1px #0007';
        frames.push(frame);pane.append(frame,ring);strip.append(pane);
      }
      (zoomDialog.open?zoomDialog:document.body).append(strip);
      loupe={strip,frames};pictureDrag=true;capturePicture(id,point.surface);moveLoupe(point);
    },340);
  }
  function clearPictureGesture(){closeLoupe();if(picturePointers.size)ignorePictureClickUntil=Date.now()+400;picturePointers.clear();picturePinch=null;pictureDrag=false;picturePane=null;}
  $('close-zoom').onclick=()=>zoomDialog.close();zoomDialog.addEventListener('close',()=>{clearPictureGesture();closeZoomSettings();notifyZoom(false);document.body.style.overflow='';$('zoom').focus();});
  $('zoom-level').onchange=()=>{resizeZoom(Number($('zoom-level').value));closeZoomSettings();};window.addEventListener('resize',()=>{if(zoomDialog.open)resizeZoom();});
  function pointerPair(){const [a,b]=picturePointers.values();return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};}
  function capturePicture(id,target){try{target.setPointerCapture(id);}catch{}}
  function enterPairedZoom(surface,x,y){
    const isZoom=surface.classList.contains('zoom-picture'),rect=surface.getBoundingClientRect();
    const original={u:clamp((x-rect.left)/(rect.width||1),0,1),v:clamp((y-rect.top)/(rect.height||1),0,1)};
    if(!isZoom&&!openZoom())return null;
    const pane=surface.dataset.side==='original'?scrollA:scrollB;
    if(!isZoom)resizeZoom(fitZoom(),{...original,x:.5,y:.5});
    return {pane,anchor:zoomAnchor(pane,x,y)};
  }
  for(const surface of surfaces){
    surface.addEventListener('pointerdown',event=>{
      if(!['touch','pen'].includes(event.pointerType)||surface.classList.contains('loading'))return;
      // A fresh primary touch recovers if a previous pinch lost its release event.
      if(event.isPrimary===true&&picturePointers.size)clearPictureGesture();
      if(picturePointers.size>=2)return;
      picturePointers.set(event.pointerId,{x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,surface});
      closeLoupe();
      if(picturePointers.size===1){picturePane=surface.classList.contains('zoom-picture')?surface.parentElement:null;pictureDrag=false;armLoupe(event.pointerId,picturePointers.get(event.pointerId));return;}
      const pair=pointerPair(),first=picturePointers.values().next().value,ready=enterPairedZoom(first.surface,pair.x,pair.y);
      if(!ready){clearPictureGesture();return;}
      picturePane=ready.pane;picturePinch={distance:pair.distance,scale:zoomScale,anchor:ready.anchor};pictureDrag=true;
      for(const id of picturePointers.keys())capturePicture(id,picturePane);event.preventDefault();
    });
    surface.addEventListener('click',event=>{if(pictureDrag||picturePinch||Date.now()<ignorePictureClickUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
  }
  window.addEventListener('pointermove',event=>{
    const point=picturePointers.get(event.pointerId);if(!point)return;
    const dx=event.clientX-point.x,dy=event.clientY-point.y;point.x=event.clientX;point.y=event.clientY;
    if(loupe){event.preventDefault();moveLoupe(point);return;}
    if(picturePointers.size===2&&picturePinch){
      const pair=pointerPair(),rect=picturePane.getBoundingClientRect();event.preventDefault();
      resizeZoom(picturePinch.scale*pair.distance/picturePinch.distance,{...picturePinch.anchor,x:clamp((pair.x-rect.left)/(picturePane.clientWidth||1),0,1),y:clamp((pair.y-rect.top)/(picturePane.clientHeight||1),0,1)});
    }else{
      if(!pictureDrag&&Math.hypot(point.x-point.startX,point.y-point.startY)>14){pictureDrag=true;capturePicture(event.pointerId,picturePane||point.surface);}
      if(pictureDrag){event.preventDefault();if(picturePane){picturePane.scrollLeft-=dx;picturePane.scrollTop-=dy;syncScroll(picturePane,picturePane===scrollA?scrollB:scrollA);}else window.scrollBy(0,-dy);}
    }
  },{passive:false});
  function endPicturePointer(event){if(!picturePointers.has(event.pointerId))return;closeLoupe();if(event.type==='pointercancel'||pictureDrag||picturePinch)ignorePictureClickUntil=Date.now()+400;picturePointers.delete(event.pointerId);picturePinch=null;if(!picturePointers.size){pictureDrag=false;picturePane=null;}}
  window.addEventListener('pointerup',endPicturePointer);window.addEventListener('pointercancel',endPicturePointer);window.addEventListener('blur',clearPictureGesture);window.addEventListener('pagehide',clearPictureGesture);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearPictureGesture();});
  document.addEventListener('wheel',event=>{
    const surface=event.target.closest?.('.picture');if(!event.ctrlKey||!surface||surface.classList.contains('loading'))return;
    const ready=enterPairedZoom(surface,event.clientX,event.clientY);if(!ready)return;event.preventDefault();resizeZoom(zoomScale*Math.exp(-event.deltaY*.01),ready.anchor);
  },{passive:false});
  $('wallet-login').onclick=openAuth;$('close-auth').onclick=()=>authDialog.close();
  $('login-form').onsubmit=async e=>{e.preventDefault();$('login-submit').disabled=true;$('auth-error').textContent='';try{await wallet.signIn($('email').value.trim(),$('password').value);$('password').value='';authDialog.close();speak('오쭈다 계정으로 연결했어요.');}catch(error){$('auth-error').textContent=error.message;}finally{$('password').value='';$('login-submit').disabled=false;}};
  authDialog.addEventListener('close',()=>{$('password').value='';});
  const walletMenu=$('wallet-menu');
  function closeWalletMenu(){walletMenu.removeAttribute('open');}
  walletMenu.addEventListener('click',event=>{const button=event.target.closest('button');if(button&&!button.disabled){closeWalletMenu();if(walletMenu.contains(document.activeElement))walletMenu.querySelector('summary').focus();}});
  document.addEventListener('click',event=>{if(!walletMenu.contains(event.target))closeWalletMenu();});
  walletMenu.addEventListener('keydown',event=>{if(event.key==='Escape'&&walletMenu.hasAttribute('open')){event.preventDefault();event.stopPropagation();closeWalletMenu();walletMenu.querySelector('summary').focus();}});
  walletMenu.addEventListener('focusout',event=>{if(!walletMenu.contains(event.relatedTarget))closeWalletMenu();});
  $('wallet-refresh').onclick=()=>{closeWalletMenu();walletMenu.querySelector('summary').focus();return wallet.refresh().catch(()=>speak('인터넷 연결을 확인해 주세요.'));};
  $('wallet-logout').onclick=async()=>{if(paymentBusy)return;closeWalletMenu();walletMenu.querySelector('summary').focus();try{await wallet.signOut();$('wallet-login').focus();speak('로그아웃했어요.');}catch{speak('로그아웃하지 못했어요. 다시 시도해 주세요.');}};
  wallet.subscribe(w=>{
    if(window.parent===window&&w.userId!==clearOwner){
      standaloneClears?.dispose();clearOwner=w.userId;
      standaloneClears=w.userId?window.OjjudaPuzzleRecords.pictures({game:'spot',owner:w.userId,
        active:()=>wallet.getState().userId===w.userId,
        submit:item=>wallet.recordClear(w.userId,item.stage,item.completedAt),
        status:(state,result)=>{if(state==='failed')speak('완료 기록을 보관했어요. 연결되면 다시 등록해요.');else if(result?.previous_period)speak('이전 달 완료 기록을 저장했어요.');}
      }):null;
      void standaloneClears?.flush();
    }
    $('wallet-balance').textContent=w.userId?(w.coins===null?'잔액 확인 중':`${w.coins.toLocaleString()} ZU`):'로그인 필요';
    $('wallet-login').hidden=!!w.userId;$('wallet-refresh').hidden=!w.userId;$('wallet-logout').hidden=!w.userId;
    $('wallet-note').textContent=w.error||`힌트 1개 1 ZU · 30초 연장 1 ZU${w.userId?'':' · 로그인 후 이용할 수 있어요.'}`;
    $('wallet-note').classList.toggle('error-note',!!w.error);refresh();
  });
  show(state.current);setInterval(tick,200);window.addEventListener('pageshow',event=>{if(event.persisted){location.reload();return;}tick();});document.addEventListener('visibilitychange',()=>{tick();startNextWhenReady();});
  if(document.modelContext?.registerTool){
    const lifecycle=new AbortController(),tools=[
      {name:'read_game_progress',title:'게임 진행 보기',description:'현재 장면, 하트와 남은 시간을 확인합니다.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:false},execute:()=>({stage:puzzle().id,position:position()+1,title:puzzle().title,found:found().length,target:targetCount(),hearts:round().hearts,seconds:Math.ceil(core.timeLeft(round())/1000),status:round().status,totalStages:puzzles.length})},
      {name:'open_game_stage',title:'게임 장면 선택',description:`1~${puzzles.length}번 중 열린 장면이나 완료한 장면을 엽니다. ZU를 사용하지 않습니다.`,inputSchema:{type:'object',properties:{stage:{type:'integer',minimum:1,maximum:puzzles.length}},required:['stage'],additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:false},execute:input=>{if(!input||!Number.isInteger(input.stage)||input.stage<1||input.stage>puzzles.length)throw new Error(`1~${puzzles.length} 사이 문제 번호가 필요해요.`);if(paymentBusy||round().pending)throw new Error('구매 결과를 먼저 확인해 주세요.');if(!show(input.stage-1))throw new Error('앞선 그림을 완료하면 이 그림이 열려요.');return {stage:puzzle().id,title:puzzle().title,found:found().length};}}
    ];
    for(const tool of tools){try{Promise.resolve(document.modelContext.registerTool(tool,{signal:lifecycle.signal})).catch(()=>{});}catch{}}window.addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
  }
})();
