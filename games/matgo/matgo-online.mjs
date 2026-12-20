import {shuffledFloorSlots,floorStackIds} from './matgo-table-flip.mjs?v=20261106-source-folders3';
import {CARDS,isPi,piVal,score} from './matgo-engine.mjs?v=20261112-matgo-gold-tiers';
import {floorLayout,heldPairMonths,piClaimMessage,positionGoStopPrompt,bindMonthDrop} from './matgo-view.mjs?v=20261220-match-drag1';
import {cardSVG as baseCardSVG,backSVG} from './matgo-art.mjs?v=20261106-source-folders3';
import {createWallet,invokeMatgo} from './matgo-wallet.mjs?v=20261205-adult-year1';
import {openMatgoSolo} from './matgo-start.mjs?v=20261205-adult-year1';
import {createOnlineMotion} from './matgo-online-motion.mjs?v=20261117-matgo-double-speed';
import {createOnlineSound} from './matgo-online-sound.mjs?v=20261205-adult-year1';
import {cpuPortraitHTML} from './matgo-opponent.mjs?v=20261106-source-folders3';
import {createVentControls} from './matgo-deck-tools.mjs?v=20261106-source-folders3';
const cardSVG=c=>baseCardSVG(c).replace('<svg',`<svg data-face="${Number(c.id)}"`);
const $=s=>document.querySelector(s),access=window.OjjudaMatgoAccess;
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=v=>Number(v||0).toLocaleString(),signed=v=>(v>=0?'+':'')+number(v);
const messages={client_update_required:'막고가 업데이트됐어요. 새로고침한 뒤 다시 시작해 주세요.',stake_offer_pending:'판돈 선택을 확인한 뒤 다시 시작해 주세요.',adult_required:'막고는 성인 회원만 이용할 수 있어요.',member_identity_required:'생년월일을 등록한 뒤 입장해 주세요.',not_signed_in:'다시 로그인해 주세요.',banned:'이용이 제한된 계정이에요.',gold_empty:'골드를 충전한 뒤 시작해 주세요.',room_not_found:'방 코드를 다시 확인해 주세요.',room_unavailable:'이미 시작하거나 종료된 방이에요.',match_in_progress:'진행 중인 대결을 먼저 마쳐 주세요.',state_conflict:'차례가 바뀌었어요. 현재 판을 다시 확인할게요.',not_your_turn:'상대 차례이거나 자동 진행 중이에요.'};
let wallet,room=null,cursor=0,busy=false,polling=false,closed=false,pendingMove=null,viewKey='',promptKey='',pollTimer,accessTimer,tickTimer,token=null,clockOffset=0;
let dialog=null,dialogKey='',eventTimer,eventQueue=[],showingEvent=false;
let friendInviteId=null,retiringRoom=null,retireLeave=false,entryPending=true,releaseAccess=()=>{};
let arcadeRoom=null,publicLobby=false,animating=false,presentationVersion=0,queuedRoom=null;
let floorSlotRound='';const floorSlotByCard=new Map();
const sound=createOnlineSound();
const vent=createVentControls({canPlay:()=>!closed&&access.allowed()&&room?.status==='active',purchase:effect=>wallet.vent(room.id,effect),onError:error=>toast(error.message),onRearrange:shuffleFloor});
const motion=createOnlineMotion({cardSVG,backSVG,sound,onEvent:queueEvent,onLayout:fitBoard});
function cancelPresentation(){presentationVersion++;queuedRoom=null;motion.cancel();animating=false;sound.cancel();clearEvents();}
const entryParams=new URLSearchParams(location.search);
const requestedRoom=!['friend_code','join_room','create_title'].some(key=>entryParams.get(key))&&/^[0-9a-f-]{36}$/i.test(entryParams.get('room_id')||'')?entryParams.get('room_id'):null;
function dispose(){closed=true;cancelPresentation();clearInterval(pollTimer);clearInterval(accessTimer);clearInterval(tickTimer);releaseAccess?.();if(friendInviteId){try{parent.OjjudaFriendInvites?.cancel(friendInviteId);}catch{}friendInviteId=null;}}
window.OjjudaMatgoSession={dispose};
function roomLabel(){const label=$('#room-label');if(!label)return;label.hidden=!arcadeRoom;label.textContent=arcadeRoom?`방 #${arcadeRoom.room_no} · ${arcadeRoom.title}`:'';}
function waitInChat(){
  if(!publicLobby||!arcadeRoom||room?.status==='active')return;
  closed=true;window.parent.postMessage({type:'ojjuda:matgo:room-created',room:arcadeRoom},location.origin);
}
async function arcadeRpc(action,params={}){
  let bridge;try{if(parent!==window)bridge=parent.OjjudaMatgoBridge;}catch{}
  const args={p_action:action,...params};
  const {data,error}=await (bridge?bridge.arcade(window,args):access.getClient().rpc('arcade_room_service',args));
  if(error||!data?.ok){const code=Object.keys({...messages,room_full:1,room_in_progress:1,invalid_title:1,room_rate_limit:1}).find(k=>String(error?.message||'').includes(k));const e=Error(messages[code]||({room_full:'다른 사람이 먼저 참여했어요.',room_in_progress:'참여 중인 대전방을 먼저 마무리해 주세요.',invalid_title:'방 제목을 1~40자로 입력해 주세요.',room_rate_limit:'잠시 후 다시 방을 만들어 주세요.'})[code]||'방에 연결하지 못했어요. 다시 시도해 주세요.');e.code=code;throw e;}
  return data;
}
function createPublicRoom(initialTitle,initialRequest){
  const fromArcade=typeof initialTitle==='string';
  if(fromArcade)queueMicrotask(()=>document.querySelector('[data-entry-mode=opponent]')?.click());
  const form=$('#public-room-form');let request=null,lastTitle='';
  form.onsubmit=async event=>{
    event.preventDefault();if(busy||closed||retiringRoom)return;
    const title=$('#public-room-title').value.trim();
    if(!title||[...title].length>40){$('#public-room-error').textContent='방 제목을 1~40자로 입력해 주세요.';return;}
    if(title!==lastTitle){request=crypto.randomUUID();lastTitle=title;}
    busy=true;form.querySelectorAll('button,input').forEach(el=>el.disabled=true);
    try{
      await wallet.prepareStake();
      arcadeRoom=(await arcadeRpc('create',{p_kind:'matgo',p_title:title,p_options:{request_id:request,stakes_version:1}})).room;
      if(publicLobby){waitInChat();return;}
      await accept((await rpc({action:'online_read',room_id:arcadeRoom.match_id})).room);roomLabel();connection();
    }catch(error){if(form.isConnected)$('#public-room-error').textContent=error.message;}
    finally{busy=false;form.querySelectorAll('button,input').forEach(el=>el.disabled=false);}
  };
  if(fromArcade){$('#public-room-title').value=initialTitle;lastTitle=initialTitle;request=initialRequest||crypto.randomUUID();form.requestSubmit();}
}
async function joinPublicRoom(number){
  if(busy||closed||retiringRoom)return;busy=true;
  try{await wallet.prepareStake();arcadeRoom=(await arcadeRpc('join',{p_room:Number(number),p_kind:'matgo',p_options:{stakes_version:1}})).room;await accept((await rpc({action:'online_read',room_id:arcadeRoom.match_id})).room);roomLabel();connection();}
  catch(error){if(error.code==='room_unavailable'&&/^[0-9]{8}$/.test(number)){busy=false;await enter('join',number);}else toast(error.message);}
  finally{busy=false;}
}
function toast(text){$('#toast').textContent=text;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,3500);}
function closeDialog(){dialog?.remove();dialog=null;dialogKey='';}
function modal(html,handlers={},key='manual',goStop=false){
  if(dialogKey===key)return;
  closeDialog();dialog=document.createElement('div');dialog.className='dialog';dialog.role='dialog';dialog.setAttribute('aria-modal','true');dialog.innerHTML='<section class="card'+(key.startsWith('result:')?' result-card':'')+'">'+html+'</section>';dialogKey=key;document.body.appendChild(dialog);if(goStop)positionGoStopPrompt(dialog);
  for(const [id,handler] of Object.entries(handlers)){const el=dialog.querySelector('#'+id);if(el)el.onclick=()=>{if((key.startsWith('turn:')||key==='pick')&&(busy||pendingMove||animating))return;closeDialog();handler();};}
  (dialog.querySelector('#stay, #rematch:not(:disabled), #result-lobby') || dialog.querySelector('button,input'))?.focus({preventScroll:true});
}
function connection(text=''){$('#connection').hidden=!text;$('#connection').textContent=text;}
async function rpc(body){
  const {data,error}=await invokeMatgo(access,{...body,stakes_version:1});let code=data?.error;
  if(error){try{code=(await error.context.json()).error;}catch{}}
  if(error||code||!data?.ok){const e=Error(messages[code]||'연결을 확인하고 있어요. 잠시만 기다려 주세요.');e.code=code||'unavailable';throw e;}
  return data;
}
function setGold(gold){$('#money').textContent=number(gold)+'G';}
function clearEvents(){clearTimeout(eventTimer);eventQueue=[];showingEvent=false;$('#event').hidden=true;}
function eventText(ev){
  const mine=ev.p===room.seat,who=mine?'':'상대 ';
  if(ev.type==='ppuk'&&ev.firstPpuk)return [who+'첫뻑!',(mine?'+300':'-300')+'G · 판 종료 시 정산'];
  if(ev.type==='ppuk')return [who+'쌌다!',`이번 판 ${ev.count}/3회${ev.bonusCount?' · 보너스도 함께 묶였어요':''}`];
  if(ev.type==='ppukget')return [mine?(ev.opening?'바닥뻑 먹기!':ev.self?'자뻑 먹기!':'뻑 먹기!'):'아이고!!',piClaimMessage(ev,room.seat)];
  if(ev.type==='shake')return [who+'흔들기!','이기면 점수 ×2',ev.cards];
  if(ev.type==='bomb')return [who+(ev.handCount===2?'두 장 폭탄!':'폭탄!'),'점수 ×2 · 폭탄 뒤집기 '+(ev.flips??2)+'회'];
  if(ev.type==='go')return [who+ev.n+'고!','다음 점수를 기다려요'];
  if(ev.type==='jjok')return [who+'쪽!',piClaimMessage(ev,room.seat)];
  if(ev.type==='ttadak')return [who+'따닥!',piClaimMessage(ev,room.seat)];
  if(ev.type==='sweep')return [who+'싹쓸이!',piClaimMessage(ev,room.seat)];
  if(ev.type==='bonusPlay'||ev.type==='flipBonus')return [who+'보너스!',`${ev.card?.pv===2?'쌍피':'쓰리피'} · 한 장 더 받아요`,ev.card?[ev.card]:null];
  if(ev.type==='steal'&&ev.card?.k==='bonus')return [ev.to===room.seat?'보너스 피 가져오기!':'보너스 피 뺏겼어요!',`${piVal(ev.card)}피 보너스 한 장`,[ev.card]];
  if(ev.type==='steal'&&ev.card)return [ev.to===room.seat?'피 가져왔어요!':'피 뺏겼어요!',`${piVal(ev.card)}피 한 장`,[ev.card]];
  if(ev.type==='ppukBonus')return [who+'보너스도 뻑에!',`보너스 ${ev.cards.length}장이 함께 묶였어요`,ev.cards];
  if(ev.type==='end')return [ev.winner===room.seat?'내가 이겼어요!':'상대가 이겼어요',ev.special==='chongtong'?'총통!':ev.special==='three_ppuk'?'뻑 3회!':'스톱 · 골드를 정산해요'];
  if(ev.type==='nagari')return ['나가리','다음 판은 점수 두 배!'];
  if(ev.type==='combo'&&ev.names?.length)return [who+ev.names.join(' · '),''];
  return null;
}
function queueEvent(ev){
  const text=eventText(ev);
  if(text){if(eventQueue.length>=3)eventQueue.shift();eventQueue.push({text,ev});showNextEvent();}
  else if(matchMedia('(prefers-reduced-motion: reduce)').matches){
    if((ev.type==='played'||ev.type==='flip')&&ev.card)sound.play('land',{onCards:ev.stack?.length>1});
    else if(ev.type==='take'||ev.type==='steal')sound.play(ev.type);
  }
}
function showNextEvent(){
  if(showingEvent||closed)return;
  if(!eventQueue.length){if(room?.game&&!animating)renderRoom();return;}
  const {text:[head,sub,cards],ev}=eventQueue.shift();showingEvent=true;const actor=ev.to??ev.p??ev.winner;
  const el=$('#event');el.className='event banner '+(actor===room.seat?'brag':'warn');el.dataset.kind=ev.type;el.dataset.side=actor===room.seat?'mine':'opponent';
  el.innerHTML=`<section class="event-card"><div class="rays"></div><strong class="txt">${escape(head)}</strong><span class="sub">${escape(sub)}</span>${cards?'<div class="cards">'+cards.map(cardSVG).join('')+'</div>':''}</section>`;el.hidden=false;
  sound.play(ev.type==='end'?(ev.winner===room.seat?'win':'lose'):ev.type,ev);
  eventTimer=setTimeout(()=>{el.hidden=true;showingEvent=false;showNextEvent();},ev.firstPpuk?1200:1000);
}
async function accept(next){
  if(closed)return;
  if(next.status==='cancelled'&&next.reason==='solo'){closed=true;cancelPresentation();location.replace('./matgo.html?v=20261208-hangeul-zu1&open='+Date.now());return;}
  if(room&&room.id===next.id&&next.version<room.version)return;
  const previous=room,changed=room?.id!==next.id||room?.round!==next.round;
  if(!changed&&next.version===room.version&&JSON.stringify(next.gold)===JSON.stringify(room.gold)){clockOffset=(next.serverTime||Date.now())-Date.now();tick();return;}
  // A response already in flight may arrive during another move's animation.
  // Finish that move before applying the newest snapshot from the same round.
  if(!changed&&animating&&next.status!=='cancelled'){
    if(!queuedRoom||next.version>=queuedRoom.version)queuedRoom=next;
    return;
  }
  const interrupted=animating;
  if(changed){cancelPresentation();cursor=0;promptKey='';closeDialog();}
  else if(interrupted){cancelPresentation();}
  if(next.status==='active'&&dialogKey.startsWith('result:'))closeDialog();
  const oldBots=room?.bots,autoCount=room?.autoCount??0;
  const events=changed?[]:(next.events||[]).filter(ev=>ev.id>=cursor);
  room=next;cursor=next.eventCount??0;clockOffset=(next.serverTime||Date.now())-Date.now();
  if(!changed&&next.autoCount>autoCount&&next.lastAuto?.reason==='timeout')toast('20초가 지나 '+(next.lastAuto.p===next.seat?'내 패를':'상대 패를')+' 자동으로 냈어요.');
  if(oldBots&&next.bots?.some((v,p)=>v&&!oldBots[p]))toast('나간 자리는 PC가 이어서 치고 있어요.');
  const version=++presentationVersion;
  if(previous?.game&&!changed&&!interrupted&&events.length&&!document.hidden){
    animating=true;updateEnabled();
    if(dialogKey.startsWith('turn:')||dialogKey==='pick')closeDialog();
    try{await motion.play(previous,next,events);}finally{if(version===presentationVersion)animating=false;}
  }
  if(closed||version!==presentationVersion)return;
  setGold(next.gold?.[next.seat]);renderRoom();
  const queued=queuedRoom;queuedRoom=null;
  if(queued)await accept(queued);
}
async function refresh(){
  if(retiringRoom){if(busy||polling||closed)return;polling=true;try{await reconcilePrevious();}catch(error){connection(error.message);}finally{polling=false;}return;}
  if(busy||polling||animating||closed||!room)return;
  const requestedRoom=room.id;
  polling=true;const retrying=!!pendingMove;if(retrying){busy=true;updateEnabled();}
  try{
    if(pendingMove){const data=await rpc(pendingMove);pendingMove=null;if(room?.id===requestedRoom)await accept(data.room);}
    else {const fallback=room.status==='waiting'&&room.mode==='quick'&&room.quickDeadline<=Date.now()+clockOffset;const data=await rpc({action:fallback?'online_fallback':'online_read',room_id:requestedRoom,cursor});if(room?.id===requestedRoom)await accept(data.room);}
    connection();
  }catch(error){
    if(['state_conflict','not_your_turn','room_unavailable'].includes(error.code)){pendingMove=null;connection();}
    else if(['adult_required','not_signed_in','banned'].includes(error.code)){deny(error);return;}
    else connection(error.message);
  }finally{polling=false;if(retrying)busy=false;updateEnabled();}
}
async function send(command){
  if(closed||busy||animating||pendingMove||!room||room.status!=='active'||room.bots[room.seat])return;
  busy=true;updateEnabled();
  pendingMove={action:'online_move',room_id:room.id,version:room.version,request_id:crypto.randomUUID(),command,cursor};
  try{const data=await rpc(pendingMove);pendingMove=null;await accept(data.room);connection();}
  catch(error){
    if(error.code!=='unavailable'){pendingMove=null;toast(error.message);promptKey='';}
    else connection('연결을 다시 확인하고 있어요. 같은 요청은 한 번만 처리돼요.');
  }finally{busy=false;updateEnabled();if(!pendingMove)void refresh();}
}
async function enter(action,code){
  if(busy||closed||retiringRoom)return;busy=true;$('#content').querySelectorAll('button').forEach(b=>b.disabled=true);
  try{await wallet.prepareStake();await accept((await rpc({action:'online_'+action,...(code?{code}:{})})).room);connection();}
  catch(error){toast(error.message);if(error.code==='gold_empty')await refill();else showLobby();}
  finally{busy=false;}
}
const lobbyTemplate=$('#content .game-entry').cloneNode(true);lobbyTemplate.removeAttribute('data-entry-ready');
const lobbyHTML=lobbyTemplate.outerHTML;
// The shared entrance script can reinitialize a replaced card. Keep the
// selected mode in this game's session, including while wallet checks finish.
let lobbyMode='computer';
function setLobbyMode(card,mode){
  if(!card||!['computer','opponent'].includes(mode))return;
  card.dataset.entryReady='true';
  card.querySelectorAll('[data-entry-mode]').forEach(button=>{
    const active=button.dataset.entryMode===mode;
    button.classList.toggle('on',active);
    button.setAttribute('aria-pressed',String(active));
  });
  card.querySelectorAll('[data-entry-panel]').forEach(panel=>{panel.hidden=panel.dataset.entryPanel!==mode;});
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-entry-mode]');
  const card=button?.closest('#content .game-entry');
  if(!card)return;
  lobbyMode=button.dataset.entryMode;
  setLobbyMode(card,lobbyMode);
},true);
function showLobby(){
  // A player may select online mode while wallet verification is in flight.
  // Preserve that choice when the initial lobby template is re-rendered.
  const selectedMode=$('#content .game-entry [data-entry-mode][aria-pressed="true"]')?.dataset.entryMode;
  if(selectedMode==='opponent')lobbyMode=selectedMode;
  cancelPresentation();
  arcadeRoom=null;roomLabel();
  $('#gukjin').hidden=true;viewKey='lobby';room=null;cursor=0;promptKey='';pendingMove=null;closeDialog();clearEvents();
  $('#content').innerHTML=lobbyHTML;
  setLobbyMode($('#content .game-entry'),lobbyMode);
  if(retiringRoom){
    const progress=document.createElement('p');progress.id='fresh-entry-state';progress.className='ge-copy';progress.setAttribute('role','status');
    progress.textContent=retireLeave?'이전 대전의 나가기를 확인하고 있어요. 완료되면 새 판을 시작할 수 있어요.':'상대의 대전과 골드 정산이 끝나면 새 판을 시작할 수 있어요.';
    $('.ge-play-modes').before(progress);
    $('#content').querySelectorAll('button,input').forEach(button=>button.disabled=true);
  }
  $('#invite-friend').onclick=()=>{
    let invites;try{invites=parent!==window?parent.OjjudaFriendInvites:null;}catch{}
    if(!invites?.available()){toast('친구 초대는 로그인한 오쭈다 아지트에서 이용해 주세요.');return;}
    invites.pick({kind:'matgo',prepare:async()=>{if(busy||closed||retiringRoom)throw Error('room_unavailable');busy=true;try{await wallet.prepareStake();const result=await rpc({action:'online_create'});await accept(result.room);return {code:result.room.code,cancel:()=>leave(false)};}finally{busy=false;}},onSent:id=>{friendInviteId=id;}});
  };
  $('#quick').onclick=()=>enter('quick');createPublicRoom();
  const input=$('#room-code');input.setAttribute('aria-label','방번호 또는 초대 코드');input.placeholder='방번호 또는 초대 코드';input.maxLength=16;input.removeAttribute('pattern');

  $('#join-form').onsubmit=e=>{e.preventDefault();const code=input.value.trim().replace(/^#/,'').toUpperCase();if(/^[0-9]{4,16}$/.test(code)&&Number.isSafeInteger(Number(code)))void joinPublicRoom(code);else if(/^[A-F0-9]{8}$/.test(code))void enter('join',code);else toast('방번호 또는 초대 코드 8자리를 입력해 주세요.');};
  $('#solo').onclick=event=>{if(!retiringRoom&&openMatgoSolo(event))closed=true;};
}
function caps(cards,own=false){
  const groups=[['광',cards.filter(c=>c.k==='gwang')],['열끗',cards.filter(c=>c.k==='yul'&&!c.asPi)],['띠',cards.filter(c=>c.k==='tti')],['피',cards.filter(isPi)]];
  return '<div class="caps'+(own?' caps-own':'')+'">'+groups.map(([name,cs],i)=>`<div class="cap" ${own?'role="button" tabindex="0" data-cap="'+i+'" aria-label="'+name+' '+cs.length+'장 크게 보기"':''}><span class="lb">${name} ${name==='피'?cs.reduce((a,c)=>a+piVal(c),0):cs.length}</span><div class="cap-cards" data-count="${cs.length}">${cs.map(cardSVG).join('')}</div></div>`).join('')+'</div>';
}
function fitCaps(){
  const sizes=[...document.querySelectorAll('.cap-cards')].map(el=>{const n=Number(el.dataset.count),own=el.closest('.caps-own');return [el,Math.max(1,Math.min(own?18:9,(el.clientWidth-(own?32:19))/Math.max(1,n-1)))+'px'];});
  for(const [el,step] of sizes)if(el.style.getPropertyValue('--step')!==step)el.style.setProperty('--step',step);
}
function highlight(month,on){document.querySelectorAll('.stack[data-month="'+month+'"]').forEach(el=>el.classList.toggle('hot2',on));}
function fitBoard(){
  const floor=$('.board .floor');if(!floor)return;
  const stacks=[...floor.querySelectorAll('.stack')],r=floor.getBoundingClientRect(),layout=floorLayout(r.width,r.height,stacks.length+1);
  floor.style.setProperty('--cw',layout.cw+'px');floor.style.setProperty('--ch',layout.ch+'px');
  const roundKey=room?.id+':'+room?.round;if(floorSlotRound!==roundKey){floorSlotRound=roundKey;floorSlotByCard.clear();}
  const live=new Set(stacks.flatMap(floorStackIds));for(const id of floorSlotByCard.keys())if(!live.has(id))floorSlotByCard.delete(id);
  const used=new Set();
  stacks.forEach(stack=>{const ids=floorStackIds(stack);let slot=ids.map(id=>floorSlotByCard.get(id)).find(slot=>Number.isInteger(slot)&&!used.has(slot));if(slot===undefined)slot=Number(stack.dataset.slot);if(!Number.isInteger(slot)||slot<0||slot>=layout.order.length||used.has(slot))slot=layout.order.find(i=>!used.has(i));used.add(slot);ids.forEach(id=>floorSlotByCard.set(id,slot));stack.dataset.slot=slot;const p=layout.position(slot);stack.style.left=p.x+'px';stack.style.top=p.y+'px';stack.querySelectorAll('.c').forEach((c,j)=>c.style.transform=`translate(${Math.min(3,j)*7*layout.cw/52}px,${-Math.min(3,j)*4*layout.cw/52}px) rotate(${j*6}deg)`);});
}
function shuffleFloor(){
  const floor=$('.board .floor');if(!floor||room?.status!=='active')return;
  fitBoard();const stacks=[...floor.querySelectorAll('.fl > .stack')],rect=floor.getBoundingClientRect();
  const layout=floorLayout(rect.width,rect.height,stacks.length+1),slots=shuffledFloorSlots(stacks.map(s=>Number(s.dataset.slot)),layout.order);
  stacks.forEach((stack,i)=>{stack.dataset.slot=slots[i];floorStackIds(stack).forEach(id=>floorSlotByCard.set(id,slots[i]));});fitBoard();
}
function updateEnabled(){
  vent.sync();
  $('#exit').disabled=busy;
  if(!room?.game)return;
  const playable=room.status==='active'&&!room.bots[room.seat]&&room.game.prompt?.type==='play'&&!busy&&!pendingMove&&!animating;
  document.querySelectorAll('#hand button,#flip,#gukjin,#shake').forEach(b=>b.disabled=!playable);
  document.querySelectorAll('.stack.pick').forEach(b=>b.disabled=busy||!!pendingMove||animating);
  if(dialog&&(dialogKey.startsWith('turn:')||dialogKey==='pick'))dialog.querySelectorAll('button').forEach(b=>b.disabled=busy||!!pendingMove||animating);
}
function tick(){
  if(!room)return;
  const quick=$('#quick-seconds');if(quick)quick.textContent=Math.max(0,Math.ceil((room.quickDeadline-Date.now()-clockOffset)/1000))+'초';
  const remaining=Date.parse(room.deadline)-Date.now()-clockOffset;
  const el=$('#turn-seconds');if(el)el.textContent=Math.max(0,Math.ceil(remaining/1000))+'초';
  if(showingEvent&&!animating&&remaining<5000&&room.game?.prompt?.p===room.seat&&['chongtong','gostop','gukjin'].includes(room.game.prompt.type)){clearEvents();renderRoom();}
}
function boardNodeKey(node){
  if(node.nodeType!==1)return '';
  if(node.id)return 'id:'+node.id;
  if(node.hasAttribute('data-face'))return 'face:'+node.getAttribute('data-face');
  if(node.hasAttribute('data-card'))return 'card:'+node.getAttribute('data-card');
  if(node.matches('.stack,.stack>.c')){
    const face=node.querySelector('[data-face]');
    if(face)return (node.matches('.stack')?'stack:':'floor-card:')+face.getAttribute('data-face');
  }
  if(node.matches('.cpu-portrait'))return 'portrait';
  return '';
}
function syncBoardNode(node,next){
  if(node.nodeType===3){if(node.data!==next.data)node.data=next.data;return;}
  if(node.nodeType!==1)return;
  // Preserve decoded artwork and ongoing CPU reactions as the table changes.
  if(node.localName==='svg'||node.matches('.cpu-portrait'))return;
  const layout=node.matches('.floor,.stack,.stack>.c,.cap-cards,.deck');
  for(const {name} of [...node.attributes]){
    if((layout&&name==='style')||name==='data-slot')continue;
    if(!next.hasAttribute(name))node.removeAttribute(name);
  }
  for(const {name,value} of next.attributes){
    if(layout&&name==='style')continue;
    if(node.getAttribute(name)!==value)node.setAttribute(name,value);
  }
  const wanted=[...next.childNodes],keys=new Set(wanted.map(boardNodeKey).filter(Boolean));
  // Remove departed cards first so surviving cards do not need to be moved.
  for(const child of [...node.childNodes]){
    const key=boardNodeKey(child);
    if(key&&!keys.has(key)&&child.id!=='matgo-vent')child.remove();
  }
  const remaining=[...node.childNodes].filter(child=>child.id!=='matgo-vent'),used=new Set();
  let anchor=node.firstChild;
  for(const desired of wanted){
    const key=boardNodeKey(desired);
    const match=remaining.find(child=>!used.has(child)&&boardNodeKey(child)===key&&child.nodeType===desired.nodeType&&child.nodeName===desired.nodeName);
    const child=match||desired;
    if(child!==anchor)node.insertBefore(child,anchor);
    if(match){used.add(match);syncBoardNode(match,desired);}
    anchor=child.nextSibling;
  }
  for(const child of remaining)if(!used.has(child))child.remove();
}
function updateBoard(markup){
  const template=document.createElement('template');template.innerHTML=markup;
  const next=template.content.firstElementChild,content=$('#content'),board=content.querySelector('.board');
  next.dataset.round=room.id+':'+room.round;
  if(!board||board.dataset.round!==next.dataset.round)content.replaceChildren(next);
  else syncBoardNode(board,next);
}
function renderRoom(){
  if(!room||animating)return;
  if(room.status==='waiting'){
    if(viewKey===room.id+':waiting')return;viewKey=room.id+':waiting';
    const quick=room.mode==='quick'&&!arcadeRoom;
    $('#content').innerHTML=`<section class="lobby waiting"><div class="orbit" aria-hidden="true"></div><h2>${quick?'상대를 찾고 있어요':'상대를 기다리고 있어요'}</h2><p>${quick?'5초 안에 상대가 없으면<br>컴퓨터와 바로 시작해요. <b id="quick-seconds"></b>':'상대가 입장하면 바로 시작해요.<br>이 코드를 친구에게 알려주세요.'}</p>${quick?'':`<strong class="code" id="invite-code">${escape(room.code)}</strong>`}<div class="row"><button id="cancel-wait" class="btn ghost">대기 취소</button>${quick?'':'<button id="copy-code" class="btn gold">코드 복사</button>'}</div>${quick?'':'<p class="fine">대결은 두 사람 모두 입장한 뒤 시작해요.</p>'}</section>`;
    if(arcadeRoom){$('.waiting h2').textContent=arcadeRoom.title;$('.waiting>p').textContent='오락실 대전방에 등록됐어요. 상대가 참여하면 시작해요.';$('#invite-code').textContent='#'+arcadeRoom.room_no;$('#copy-code').textContent='방번호 복사';roomLabel();
      if(publicLobby){$('.waiting .row').insertAdjacentHTML('beforebegin','<button id="wait-in-chat" class="btn gold">대전방 목록에서 기다리기</button>');$('#wait-in-chat').onclick=waitInChat;}
    }
    const copy=$('#copy-code');if(copy)copy.onclick=async()=>{const code=String(arcadeRoom?.room_no||room.code);try{await navigator.clipboard.writeText(code);toast(arcadeRoom?'방번호를 복사했어요.':'방 코드를 복사했어요.');}catch{toast('방번호 / 코드: '+code);}};$('#cancel-wait').onclick=()=>leave(false);return;
  }
  if(room.status==='cancelled'){
    if(viewKey===room.id+':cancelled')return;viewKey=room.id+':cancelled';closeDialog();clearEvents();
    $('#content').innerHTML='<section class="lobby waiting"><h2>대결이 종료됐어요</h2><p>진행 중인 판은 정산되지 않았어요.</p><div class="game-result-navigation"><button class="btn ghost" id="cancelled-exit">나가기</button><button class="btn gold" id="back-lobby" title="대기방으로">계속하기</button></div></section>';$('#cancelled-exit').onclick=()=>leave(true);$('#back-lobby').onclick=()=>lobby();return;
  }
  const g=room.game;if(!g)return;
  const me=room.seat,op=1-me,pr=g.prompt,myTurn=pr?.p===me&&!room.bots[me],selecting=pr?.type==='choose';
  $('#goldPending').textContent=!g.over&&g.firstPpukGold[me]?'첫뻑 '+signed(g.firstPpukGold[me])+'G · 판 종료 시 정산':'';
  const gc=g.caps[me].find(c=>c.tag==='gukjin');$('#gukjin').hidden=!gc;if(gc)$('#gukjin').textContent='구쌍피 → '+(gc.asPi?'그림(열끗)':'쌍피');
  const key=room.id+':'+room.round+':'+room.version;
  if(viewKey!==key){
    if(dialogKey.startsWith('turn:')||dialogKey==='pick')closeDialog();
    const scroll=$('#hand')?.scrollLeft||0;viewKey=key;
    const label=p=>escape(room.names[p])+(room.bots[p]?' · PC 대행':'');
    const badge=p=>`${g.go[p]?'<span class="go">'+g.go[p]+'고</span>':''}${g.ppukCount[p]?'<span>뻑 '+g.ppukCount[p]+'/3</span>':''}<span class="pts">${score(g.caps[p]).pts}점</span>`;
    const text=g.over?'판이 끝났어요':room.bots[me]?'PC가 내 자리를 이어서 진행 중이에요':selecting?'가져올 바닥 패를 골라주세요':myTurn?'내 차례 · 낼 패를 고르세요':room.bots[op]?'PC가 패를 고르고 있어요':'상대 차례예요';
    const floorMonths=new Set(g.floor.map(s=>s.cards[0].m)),pairs=heldPairMonths(g.hand,g.caps);
    updateBoard(`<section class="board"><div class="zone op"><div class="who"><b id="op-name"${room.bots[op]?' class="cpu-opponent"':''}>${room.bots[op]?cpuPortraitHTML()+'<span class="cpu-name">'+escape(room.names[op])+'<small>PC 대행</small></span>':label(op)}</b><span>손패 ${g.otherCount}장</span>${badge(op)}</div>${caps(g.caps[op])}<div class="hand op op-hand" aria-label="상대 손패 뒷면">${Array(g.otherCount).fill('<div class="c">'+backSVG+'</div>').join('')}</div></div><div class="floor felt"><div class="fl">${g.floor.map((stack,i)=>`<button class="stack${selecting&&pr.indices.includes(i)?' pick':selecting?' dimmed':''}${myTurn&&g.hand.some(c=>c.m===stack.cards[0].m)?' hot':''}" data-index="${i}" data-month="${stack.cards[0].m}" aria-label="${stack.cards[0].m}월 바닥 패 ${stack.cards.length}장" ${selecting&&pr.indices.includes(i)?'':'disabled'}>${stack.cards.map((c,j)=>`<span class="c" style="transform:translate(${Math.min(3,j)*7}px,${-Math.min(3,j)*4}px) rotate(${j*6}deg)">${cardSVG(c)}</span>`).join('')}${stack.ppuk?`<span class="ppuk">${stack.owner===null?'바닥뻑':stack.cards.some(c=>c.k==='bonus')?'뻑 + 보너스':'쌌다'}</span>`:''}</button>`).join('')}</div><div class="deck"><div class="back">${backSVG}</div><small>${g.deckCount}장</small></div></div><div class="turn compact-turn${myTurn?' my':''}" aria-live="polite"><span id="turn-label">${text}</span>${!g.over?'<time id="turn-seconds"></time>':''}</div><div class="zone me">${caps(g.caps[me],true)}<div class="my-score hand-score"><span class="stake-label" id="stakeRate">점당 ${number(room.rate??100)}G</span><span id="my-score" role="status" aria-label="내 점수"></span></div><div class="hand-row"><div id="hand" class="hand me">${[...g.hand].sort((a,b)=>a.m-b.m||a.id-b.id).map(c=>`<button class="c${myTurn&&floorMonths.has(c.m)?' match':''}" data-card="${c.id}" data-month="${c.m}" aria-label="${c.k==='bonus'?'보너스':c.m+'월'} 패 내기${pairs.has(c.m)?' · 짝패, 나머지 두 장은 이미 먹은 패':''}">${cardSVG(c)}${pairs.has(c.m)?'<span class="pair-mark">짝</span>':''}</button>`).join('')}</div>${g.bomb[me]>0&&g.deckCount?'<button id="flip" class="bomb-flip"><span>폭탄 뒤집기</span><strong>'+g.bomb[me]+'회 남음</strong><small>손패 없이 1장</small></button>':''}</div></div></section>`);
    $('#hand').scrollLeft=scroll;
    $('#hand').querySelectorAll('button').forEach(b=>{b.onclick=()=>pick(Number(b.dataset.card));b.onpointerenter=()=>highlight(b.dataset.month,true);b.onpointerleave=()=>highlight(b.dataset.month,false);
      bindMonthDrop(b,b.dataset.month,()=>[...document.querySelectorAll('.stack[data-month="'+b.dataset.month+'"]')],
        ()=>!busy&&!animating&&!b.disabled&&room?.game?.prompt?.type==='play'&&room.game.prompt.p===room.seat&&!room.bots[room.seat]?room.id+':'+room.version:null,
        ()=>pick(Number(b.dataset.card)));
      b.onfocus=()=>highlight(b.dataset.month,true);b.onblur=()=>highlight(b.dataset.month,false);
      b.onpointercancel=()=>highlight(b.dataset.month,false);
      b.onkeydown=e=>{
        if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
        const cards=[...$('#hand').querySelectorAll('button:not(:disabled)')];
        const next=cards[cards.indexOf(b)+(e.key==='ArrowRight'?1:-1)];
        if(next){e.preventDefault();next.focus()}
      };});
    document.querySelectorAll('.stack.pick').forEach(b=>b.onclick=()=>send({type:'choose',index:Number(b.dataset.index)}));
    if($('#flip'))$('#flip').onclick=()=>send({type:'play',card:null});
    if($('#gukjin'))$('#gukjin').onclick=()=>send({type:'gukjin'});
    document.querySelectorAll('.caps-own .cap').forEach((el,i)=>{const show=()=>{if(busy||animating||room.game.prompt?.type!=='play')return;const cards=g.caps[me].filter([c=>c.k==='gwang',c=>c.k==='yul'&&!c.asPi,c=>c.k==='tti',isPi][i]);if(!cards.length)return;modal('<h2>내가 먹은 패</h2><div class="captured-expanded">'+cards.map(cardSVG).join('')+'</div><button id="captured-close" class="btn">닫기</button>',{'captured-close':()=>{promptKey='';renderRoom();}},'turn:captured');};el.onclick=show;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show();}};});
    vent.mount();fitCaps();fitBoard();
  }
  $('#my-score').textContent=score(g.caps[me]).pts+'점';
  updateEnabled();tick();
  if(room.status==='finished'){if(!showingEvent&&!eventQueue.length)showResult();return;}
  const pk=room.id+':'+room.version+':'+pr?.type;
  if(myTurn&&!showingEvent&&!eventQueue.length&&['chongtong','gostop','gukjin'].includes(pr?.type)&&promptKey!==pk){
    promptKey=pk;
    if(pr.type==='gukjin')modal(`<h2>구쌍피를 먹었어요</h2><p>어느 쪽으로 사용할까요?<br>차례의 20초가 지나면 자동으로 선택해요.</p><div class="cards">${cardSVG(pr.card)}</div><div class="row"><button id="gukjin-yul" class="btn ghost">그림(열끗)</button><button id="gukjin-pi" class="btn gold">쌍피(피 2장)</button></div>`,{'gukjin-yul':()=>send({type:'gukjin',choice:'yul'}),'gukjin-pi':()=>send({type:'gukjin',choice:'pi'})},'turn:'+pk);
    else if(pr.type==='chongtong')modal(`<h2>총통!</h2><p>같은 월 네 장이 모였어요.<br>7점으로 이기거나 계속할 수 있어요.</p><div class="cards">${g.hand.filter(c=>c.m===pr.months[0]).map(cardSVG).join('')}</div><div class="row"><button id="chongtong-win" class="btn gold">7점으로 승리</button><button id="chongtong-continue" class="btn ghost">계속하기</button></div>`,{'chongtong-win':()=>send({type:'chongtong',decision:'win'}),'chongtong-continue':()=>send({type:'chongtong',decision:'continue'})},'turn:'+pk);
    else modal(`<div class="go-stop-summary"><h2 id="go-stop-title">${pr.points}점 · 고/스톱</h2><p>상대 ${score(g.caps[op]).pts}점 · 남은 패 ${g.deckCount}장</p></div><div class="row"><button id="go" class="btn gold">고!</button><button id="stop" class="btn ghost">스톱</button></div>`,{go:()=>send({type:'gostop',decision:'go'}),stop:()=>send({type:'gostop',decision:'stop'})},'turn:'+pk,true);
  }
}
function pick(id){
  if(busy||animating||!room||room.game.prompt?.type!=='play')return;
  const g=room.game,card=g.hand.find(c=>c.id===id);if(!card)return;
  const same=g.hand.filter(c=>c.m===card.m),matches=g.floor.filter(s=>s.cards[0].m===card.m);
  if([2,3].includes(same.length)&&!matches.some(s=>s.ppuk)&&matches.reduce((n,s)=>n+s.cards.length,0)===4-same.length){
    modal(`<h2>${same.length===2?'두 장 폭탄!':'폭탄!'}</h2><p>손패 ${same.length}장과 바닥 ${4-same.length}장을 함께 먹고 점수 ×2,<br>폭탄 뒤집기 ${same.length-1}회를 받아요.</p><div class="row"><button id="bomb" class="btn gold">폭탄 던지기</button><button id="single" class="btn ghost">한 장만 내기</button></div>`,{bomb:()=>send({type:'play',card:id,bomb:same.filter(c=>c.id!==id).map(c=>c.id)}),single:()=>send({type:'play',card:id})},'pick');
  }else if(same.length>=3&&!g.shake[room.seat]){
    modal('<h2>흔들기?</h2><p>상대에게 세 장을 보여주고,<br>이겼을 때 점수 ×2를 받아요.</p><div class="row"><button id="shake" class="btn gold">흔들기</button><button id="single" class="btn ghost">그냥 내기</button></div>',{shake:()=>send({type:'play',card:id,shake:true}),single:()=>send({type:'play',card:id})},'pick');
  }else void send({type:'play',card:id});
}
function showResult(){
  if(document.querySelector('#matgo-stake'))return;
  const me=room.seat,r=room.result,key='result:'+room.id+':'+room.version+':'+room.gold.join(',');
  if(dialogKey===key)return;
  clearTimeout(toast.timer);$('#toast').hidden=true;
  const delta=r.paidDelta[me],draw=r.type==='nagari',won=r.winner===me;
  const canRematch=!room.departed.some(Boolean),empty=room.gold[me]===0,waitingRefill=!empty&&room.gold[1-me]===0;
  const actions=`<button id="result-exit">나가기</button>${canRematch?'<button id="rematch" '+(room.ready[me]||waitingRefill?'disabled':'')+'>'+(empty?'골드 충전':waitingRefill?'상대 충전 중':room.ready[me]?'상대 준비 중':'계속하기')+'</button>':'<button id="result-lobby">대기실로 계속하기</button>'}`;
  const extra=`${draw?'<p>다음 판 ×'+r.nextCarry+'</p>':''}${room.gold[me]<1000?'<p>보유 '+number(room.gold[me])+' G</p>':''}${room.rankExcluded?.[me]?'<p role="status">순위 제외 · 정산 완료</p>':''}`;
  modal(window.OjjudaGameResults.markup({game:'matgo',outcome:draw?'draw':won?'success':'failure',metric:`${signed(delta)} G`,key,actions,extra}),{rematch:()=>ready(),'result-lobby':()=>leave(false),'result-exit':()=>leave(true)},key);
}
async function ready(){if(closed||busy)return;if(room.gold[room.seat]===0){await refill();return;}busy=true;try{await wallet.prepareStake();await accept((await rpc({action:'online_ready',room_id:room.id,cursor:0})).room);}catch(e){toast(e.message);}finally{busy=false;updateEnabled();renderRoom();}}
async function leave(close){if(friendInviteId){try{parent.OjjudaFriendInvites?.cancel(friendInviteId);}catch{}friendInviteId=null;}
  if(close&&window.parent!==window&&window.parent.OjjudaMatgoBridge){closed=true;cancelPresentation();closeApp();return;}
  if(busy)return;busy=true;cancelPresentation();
  try{
    if(room){await rpc({action:'online_leave',room_id:room.id,cursor});room=null;}
    if(close){closed=true;closeApp();}else await lobby();
  }catch(e){toast('나가기를 완료하지 못했어요. 다시 눌러 주세요.');}
  finally{busy=false;}
}
function closeApp(){if(window.parent!==window)window.parent.postMessage({type:'ojjuda:matgo:close'},location.origin);else location.href='../world.html';}
function requestExit(close=true){
  if(room?.status==='active'&&!room.departed[room.seat])modal('<h2>대결에서 나갈까요?</h2><p>PC가 내 자리를 이어서 쳐요.<br>판이 끝나면 승패에 따른 골드가 내 지갑에 정산돼요.<br>이번 판은 내 순위 기록에 반영하지 않아요.</p><div class="row game-result-navigation"><button id="leave" class="btn ghost">나가기</button><button id="stay" class="btn gold">계속하기</button></div>',{stay:()=>{promptKey='';renderRoom();},leave:()=>leave(close)});
  else void leave(close);
}
async function lobby(){const state=await wallet.status();if(closed)return;retiringRoom=state.online_room||null;retireLeave=!!retiringRoom;setGold(state.gold);showLobby();}
async function reconcilePrevious(){
  const id=retiringRoom;if(!id||closed)return;
  let previous;
  try{previous=(await rpc({action:retireLeave?'online_leave':'online_read',room_id:id})).room;}
  catch(error){if(!['room_not_found','room_unavailable'].includes(error.code))throw error;}
  if(closed||retiringRoom!==id)return;retireLeave=false;
  if(previous&&!['finished','cancelled'].includes(previous.status)){$('#fresh-entry-state').textContent='상대의 대전과 골드 정산이 끝나면 새 판을 시작할 수 있어요.';return;}
  const state=await wallet.status();if(closed||retiringRoom!==id)return;
  retiringRoom=state.online_room||null;retireLeave=!!retiringRoom;setGold(state.gold);showLobby();connection();
  if(!retiringRoom)await launchEntry();
}
async function launchEntry(){
  if(!entryPending||retiringRoom||closed)return;entryPending=false;
  const friendCode=entryParams.get('friend_code');
  if(/^[A-Fa-f0-9]{8}$/.test(friendCode||'')){await enter('join',friendCode);return;}
  const createTitle=entryParams.get('create_title');
  if(createTitle){createPublicRoom(createTitle,entryParams.get('create_request'));return;}
  const joinNumber=entryParams.get('join_room');
  if(/^[0-9]{4,16}$/.test(joinNumber||'')){await joinPublicRoom(joinNumber);return;}
  if(requestedRoom){try{
    if(typeof access.getClient().rpc==='function'){try{const listed=await arcadeRpc('list');if(listed.mine?.match_id===requestedRoom)arcadeRoom=listed.mine;}catch{}}
    await accept((await rpc({action:'online_read',room_id:requestedRoom})).room);roomLabel();
  }catch(error){toast(error.message);}}
}
async function refill(){
  if(room?.status==='active'||room?.status==='waiting'){toast('대결을 마친 뒤 충전할 수 있어요.');return;}
  try{
    const state=await wallet.status();setGold(state.gold);const paid=state.free_left===0;
    modal(`<h2>골드 충전</h2><p>보유 ${number(state.gold)}G · ${state.coins} ZU<br>오늘 무료 리필 ${state.free_left}회 남음<br>${state.gold<1000?(paid?'5 ZU로 남은 골드에 5,000G를 더해요.':'무료로 남은 골드에 5,000G를 더해요.'):'골드가 1,000G 미만일 때 충전할 수 있어요.'}</p><div class="row">${state.gold<1000?'<button id="refill" class="btn '+(paid?'ju-paid-action':'gold')+'">'+(paid?'5 ZU 사용 · 5,000G':'무료 5,000G 리필')+'</button>':''}<button id="close-refill" class="btn ghost">닫기</button></div>`,{refill:async()=>{try{const s=await wallet.refill(paid);setGold(s.gold);toast('5,000G를 충전했어요.');}catch(e){toast(e.message);}},'close-refill':()=>{}});
  }catch(e){toast(e.message);}
}
function deny(error){closed=true;cancelPresentation();clearInterval(pollTimer);clearInterval(accessTimer);closeDialog();clearEvents();$('#app').hidden=true;$('#content').replaceChildren();document.body.setAttribute('data-mp-entry-pending','');$('#gate').hidden=false;$('#gate-message').textContent=error.message;$('#retry').hidden=false;}
// Cache only the current session token for a best-effort authenticated pagehide
// notification. A dropped connection is also detected by server heartbeats.
async function refreshToken(){try{token=(await access.getClient().auth.getSession()).data?.session?.access_token||null;}catch{}}
function departing(){
  cancelPresentation();
  if(closed||!room||!['waiting','active'].includes(room.status)||!token)return;
  const cfg=window.OJJUDA_CONFIG;
  if(cfg?.supabaseUrl&&cfg.supabaseKey)fetch(cfg.supabaseUrl+'/functions/v1/matgo',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json',apikey:cfg.supabaseKey,authorization:'Bearer '+token},body:JSON.stringify({action:'online_leave',room_id:room.id})}).catch(()=>{});
}
$('#retry').onclick=()=>location.reload();
try{
  if(!access)throw Error('막고를 불러오지 못했어요. 새로고침해 주세요.');
  await access.check();if(closed)throw Error('closed');wallet=createWallet(access,{stakes:true});let state=await wallet.status();
  if(state.round?.id)state=await wallet.abandon(state.round.id);
  if(closed)throw Error('closed');
  retiringRoom=state.online_room&&state.online_room!==requestedRoom?state.online_room:null;retireLeave=!!retiringRoom;
  $('#gate').hidden=true;$('#app').hidden=false;setGold(state.gold);showLobby();
  $('#content').removeAttribute('inert');$('#content').setAttribute('aria-busy','false');$('#entry-loading').hidden=true;
  document.querySelectorAll('.menu-options button').forEach(b=>b.addEventListener('click',()=>document.querySelector('.game-menu').open=false));
  $('#sound').onclick=()=>sound.toggle();$('#sound-start').onclick=()=>sound.preview();
  $('#money').onclick=()=>refill();$('#exit').onclick=()=>requestExit();
  $('#rules').onclick=()=>modal(`<h2>막고 규칙</h2><p class="rules-copy">한 차례는 20초예요. 시간이 지나면 패·선택·고/스톱을 자동으로 처리해요. 상대가 나가면 PC가 남은 판을 이어서 쳐요.<br><br>처음 깔린 같은 달 3장(바닥뻑)을 먹으면 상대 피 1장 · 자뻑 횟수와 첫뻑 보상에는 포함되지 않아요.<br><br>7점부터 고/스톱 · 점당 ${number(room?.rate??wallet.current?.stake_rate??100)}G · 피로 점수가 났고 상대 피가 8장 이하면 피박 ×2(9장부터 면제)예요. 광박·멍박·고박·흔들기·폭탄 배수도 중복 적용해요(두 개 ×4, 세 개 ×8).<br>자뻑을 먹으면 상대 피 2장, 상대 뻑은 1장을 가져와요. 보너스는 표시된 피 점수만 얻고 상대 피를 가져오지 않아요. 뻑에 묶인 보너스도 추가 피를 가져오지 않아요. 일반 피와 쌍피 없이 3피 보너스만 남으면 그 한 장을 통째로 가져와요.<br>손패 2장 + 바닥 2장은 두 장 폭탄으로 뒤집기 1회, 손패 3장 + 바닥 1장은 뒤집기 2회를 받아요.<br>구쌍피를 먹으면 그림(열끗) 또는 쌍피(피 2장)를 선택해요.<br>총통은 7점 승리 또는 계속 선택 · 한 판 뻑 3회는 7점 승리, 상대가 고를 했다면 고박 ×2예요.<br>첫뻑은 300G. 첫뻑을 포함한 모든 골드는 판이 끝난 뒤 한 번에 정산해요. 상대 보유 골드보다 많이 가져올 수 없어요.<br><br>중간에 나가도 PC가 원래 자리를 이어받아 승패에 따른 골드를 내 지갑에 정산해요. PC가 대신 친 사람의 이번 판은 순위에서 제외하고, 남아서 직접 플레이한 사람은 정상 반영해요.<br>판돈은 10만G부터 점당 200G, 20만G부터 500G, 30만G부터 1,000G이며, 이후 보유 골드가 10만G 늘 때마다 점당 1,000G씩 다음 판부터 자동으로 올라가요. 한 번 오른 판돈은 골드가 줄어도 유지되고, 올인 후 충전하면 점당 100G부터 다시 시작해요. 두 사람의 자동 판돈 중 낮은 금액으로 시작하며, 진행 중인 판의 금액은 바뀌지 않아요.<br>처음 5,000G · 0G일 때 하루 2회 무료 리필, 이후 5 ZU로 5,000G 충전.</p><p class="credit">화투: Marcus Richert · 원도안 Louie Mantia Jr.<br><a href="https://www.marcusrichert.com/images/hwatu/" target="_blank" rel="noopener">원본</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a> · 크기 조정·WebP 변환</p><button class="btn" id="close-rules">닫기</button>`,{'close-rules':()=>{promptKey='';renderRoom();}});
  releaseAccess=access.subscribe(deny);
  accessTimer=setInterval(()=>{access.check().then(refreshToken).catch(deny);},45000);
  let verifying=false;
  function reconnect(){
    if(closed||document.hidden||navigator.onLine===false||verifying)return;
    verifying=true;
    const before=room;
    void access.check().then(()=>{
      if(!closed&&!document.hidden&&navigator.onLine!==false&&room===before)return refresh();
    }).catch(error=>{if(!closed&&navigator.onLine!==false)deny(error)})
      .finally(()=>{verifying=false});
  }
  window.addEventListener('online',reconnect);
  window.addEventListener('offline',()=>{if(!closed&&room)connection('연결을 기다리는 중이에요.');});
  pollTimer=setInterval(()=>{if(!verifying&&!document.hidden&&navigator.onLine!==false)void refresh();},1200);tickTimer=setInterval(tick,250);void refreshToken();
  window.addEventListener('resize',()=>{fitCaps();fitBoard();});
  window.addEventListener('pagehide',()=>{departing();dispose();});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  window.addEventListener('keydown',e=>{if(e.key==='Escape')requestExit();});
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.source!==window.parent)return;
    if(e.data?.type==='ojjuda:matgo:request-close')requestExit();
    if(e.data?.type==='ojjuda:matgo:capabilities'){publicLobby=e.data.publicLobby===true;if(room?.status==='waiting'){viewKey='';renderRoom();}}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelPresentation();renderRoom();}else reconnect();});
  if(window.parent!==window)window.parent.postMessage({type:'ojjuda:matgo:online-ready'},location.origin);
  if(retiringRoom){try{await reconcilePrevious();}catch(error){connection(error.message);}}
  else await launchEntry();
}catch(error){if(!closed)deny(error);}
