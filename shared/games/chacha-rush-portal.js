// Connect the Chacha Rush popup to Ojjuda's existing authenticated score RPC.
// Never send a member's session or credentials to the game origin.
const GAME_ORIGIN = 'https://chacharush-arcade-2611.mj830417686850.chatgpt.site';
const CHANNEL = 'ojjuda:chacha-rush';
const MAX_SCORE = 1_999_999_999;
const SESSION_LIFETIME_MS = 6 * 60 * 60 * 1000;

export function installChachaRushPortal({ currentOwner, submitScore, onSaved, onNotice, onReturn, nightCourse=false }) {
  const sessions = new Map();
  let active = null;

  function open(night=nightCourse) {
    if (window.OjjudaGuestAccess?.canPlay() === false) return false;
    const owner = currentOwner();
    if (active && active.owner === owner) return true;
    active?.close();
    const nonce = crypto.randomUUID();
    const fragment = new URLSearchParams({ ojjuda_run: nonce, ojjuda_origin: location.origin });

    // Keep the game inside Ojjuda so cross-origin popup isolation cannot sever
    // the score channel. The child is sandboxed and never sees member tokens.
    const overlay = document.createElement('section');
    overlay.id = 'chacha-rush-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', '차차 러시 게임');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;background:#edf2e3;';
    // Other Ojjuda games use a full-screen entrance with a quiet corner close.
    // Keep this close outside the iframe so a failed game load can still exit.
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '← 오쭈다 오락실';
    close.className = 'arcade-return chacha-arcade-return';
    const frame = document.createElement('iframe');
    frame.title = '차차 러시 3D 레이싱';
    frame.src = night?'/games/chacha-rush/night.html?v=20261220-rush14#'+fragment:`${GAME_ORIGIN}/#${fragment}`;
    frame.style.cssText = 'display:block;flex:1;min-height:0;width:100%;border:0;background:#edf2e3;';
    frame.setAttribute('sandbox', night?'allow-scripts':'allow-scripts allow-same-origin allow-forms allow-pointer-lock');
    frame.setAttribute('allow', 'autoplay; fullscreen');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    const bar=document.createElement('div');
    bar.style.cssText='display:flex;align-items:center;justify-content:space-between';
    const music=document.createElement('button');
    music.type='button'; music.dataset.arcadeMusicToggle=''; music.textContent='배경음악';
    bar.append(close,music); overlay.append(bar,frame);
    const oldOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    let expiryTimer = null;
    // Race entry can load before the score bridge sends its first message.
    const retry=document.createElement('button');
    retry.type='button';
    retry.className='chacha-reconnect';
    retry.textContent='다시 연결';
    retry.style.cssText='min-height:44px;border:0;border-radius:12px;background:#152a31;color:white;padding:0 12px;font-weight:700';
    retry.hidden=true;
    bar.insertBefore(retry,music);
    let listening=true;
    let offlineStart=navigator.onLine===false;
    const resumeInitial=()=>{
      if(!offlineStart||!listening||!sessions.has(nonce)||currentOwner()!==owner)return;
      offlineStart=false;
      retry.hidden=true;
      frame.src=frame.src;
    };
    window.addEventListener('online',resumeInitial);
    const timeout=setTimeout(()=>{if(listening)retry.hidden=false;},9000);
    const connected=()=>{
      listening=false;window.removeEventListener('online',resumeInitial);
      clearTimeout(timeout);
      retry.hidden=true;
    };
    frame.addEventListener('load',()=>{
      // A network error document can also fire load. Wait for a valid game message.
      if(listening&&navigator.onLine===false){offlineStart=true;retry.hidden=false;}
    });
    frame.addEventListener('error',()=>{if(listening)retry.hidden=false;},{once:true});
    retry.addEventListener('click',()=>{
      if(!listening||retry.hidden||!sessions.has(nonce))return;
      closeGame();
      open(night);
    });
    const onKeyDown = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeGame();
    };
    const onPageHide = () => closeGame();
    const closeGame = () => {
      connected();
      overlay.remove();
      document.body.style.overflow = oldOverflow;
      clearTimeout(expiryTimer);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pagehide', onPageHide);
      sessions.delete(nonce);
      if (active?.close === closeGame) active = null;
      if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
    };
    close.addEventListener('click', () => { closeGame(); onReturn?.(); });
    active = { owner, close: closeGame };
    document.body.style.overflow = 'hidden';
    document.body.append(overlay);
    window.OjjudaArcadeMusic?.mount("chacha_rush",overlay);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pagehide', onPageHide, { once: true });
    close.focus({ preventScroll: true });
    sessions.set(nonce, { night, target: frame.contentWindow, connected, owner, startedAt: 0, round: 0, finished: false, createdAt: Date.now() });
    expiryTimer = setTimeout(() => { if (sessions.has(nonce)) closeGame(); }, SESSION_LIFETIME_MS);
    return true;
  }

  function respond(session, nonce, action, extra = {}, round = session.round) {
    session.target?.postMessage({ channel: CHANNEL, nonce, action, round, ...extra }, session.night?'*':GAME_ORIGIN);
  }

  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-v="chacha_rush"]');
    if (!link) return;
    event.preventDefault();
    open();
  }, true);

  window.addEventListener('message', async event => {
    if (event.origin !== GAME_ORIGIN && event.origin!=='null') return;
    const data = event.data;
    if (!data || typeof data !== 'object' || data.channel !== CHANNEL || typeof data.nonce !== 'string') return;
    const session = sessions.get(data.nonce);
    if (!session || event.source !== session.target || Date.now() - session.createdAt > SESSION_LIFETIME_MS) return;

    if(event.origin!==(session.night?'null':GAME_ORIGIN))return;
    if(session.night){
      if(data.action==='sector'&&data.round===session.round&&[1,2].includes(data.sector))window.OjjudaArcadeMusic?.change?.(data.sector,'chacha_rush');
      if(data.action==='hello'){session.connected();return}
      if(data.action==='classic'){
        if(currentOwner()!==session.owner)return;
        active?.close();open(false);return;
      }
      if(data.action==='start'){
        if(!Number.isSafeInteger(data.round)||data.round<=session.round)return;
        if(currentOwner()!==session.owner||window.OjjudaGuestAccess?.canPlay()===false){
          respond(session,data.nonce,'denied',{},data.round);return;
        }
        window.OjjudaArcadeMusic?.change?.(0,'chacha_rush');session.round=data.round;session.finished=false;session.connected();
        respond(session,data.nonce,'ready');return;
      }
      if(data.action==='finish'&&session.round>0&&data.round===session.round&&!session.finished){
        session.finished=true;
        if(!session.owner&&!currentOwner())window.OjjudaGuestAccess?.finished();
      }
      if(data.action==='exit'){active?.close();onReturn?.()}
      return;
    }
    if (data.action === 'hello') {
      session.connected();
      respond(session, data.nonce, 'connected', { signedIn: !!session.owner && session.owner === currentOwner() });
      return;
    }
    if (data.action === 'exit') {
      active?.close();
      onReturn?.();
      return;
    }
    if (data.action === 'ranking') {
      // Replace the game's history entry; pagehide releases the frame after navigation.
      location.replace('/features/arcade/monthly-ranking.html?game=chacha_rush');
      return;
    }
    if (data.action === 'start') {
      if (!Number.isSafeInteger(data.round) || data.round <= session.round) return;
      if (window.OjjudaGuestAccess?.canPlay() === false) return;
      session.connected();
      session.round = data.round;
      session.startedAt = Date.now();
      session.finished = false;
      return;
    }
    if (data.action !== 'finish' || data.round !== session.round || session.finished) return;
    session.finished = true;
    if (session.startedAt && !session.owner && !currentOwner()) window.OjjudaGuestAccess?.finished();
    const round = session.round, owner = session.owner, nonce = data.nonce;
    const current = () => sessions.get(nonce) === session && session.round === round &&
      session.owner === owner && currentOwner() === owner;
    const resultFeedback = extra => {
      if (current()) respond(session, nonce, 'result', extra, round);
    };
    const seconds = (Date.now() - session.startedAt) / 1000;
    const score = data.score;
    if (!session.startedAt || !Number.isSafeInteger(score) || score <= 0 || score > MAX_SCORE ||
        seconds < 0.4 || score > 1_000_000 + seconds * 100_000) {
      respond(session, nonce, 'result', { ok: false, message: '유효한 기록이 아니어서 등록되지 않았어요.' }, round);
      return;
    }
    if (!owner || owner !== currentOwner()) {
      respond(session, nonce, 'result', { ok: false, message: '오쭈다에 로그인한 상태에서 시작해야 순위에 등록돼요.' }, round);
      return;
    }
    const describe = result => {
      if (!current()) return;
      if (result?.ok) {
        onSaved?.(owner);
        resultFeedback({ok:true,message:result.previous_period?'완료한 달의 기록으로 저장했어요.':'🏆 오쭈다 월간 게임순위에 등록됐어요!'});
      } else if (result?.pending) {
        resultFeedback({ok:false,message:result.durable?'점수를 보관했어요. 연결되면 자동으로 저장해요.':'이 화면이 열려 있는 동안 다시 저장해요.'});
      } else if (result?.reason==='period_closed') {
        resultFeedback({ok:false,message:'이번 달 순위가 마감됐어요.'});
      } else {
        resultFeedback({ok:false,message:result?.reason==='too_fast'?'잠깐 기다린 뒤 다시 도전해 주세요.':'점수를 저장하지 못했어요.'});
      }
    };
    try {
      let first=true;
      const receipt=await submitScore(score,{owner,id:crypto.randomUUID(),finishedAt:Date.now()},settled=>{if(!first)describe(settled);});
      first=false;
      describe(receipt);
    } catch {
      resultFeedback({ok:false,message:'연결 오류로 저장하지 못했어요.'});
    }
  });

  return { open };
}
