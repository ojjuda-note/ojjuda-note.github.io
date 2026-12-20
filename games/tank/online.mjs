import {createEngine,teamOf,planTeams,TEAM_NAMES,WEAPONS,PLAYABLE_WEAPONS,TANK_MODELS,roundFor,DEFENSE_ITEMS,ARMOR_BARRIER,shellRadius,canUseNuclear,NUCLEAR,STRAIGHT_PIERCE,canUsePiercing,straightRange,ENERGY_PACK} from './engine.mjs?v=20261205-tank-mixed1';
const $=id=>document.getElementById(id),view=window.TankView;
const pending=new Map(),origin=location.origin;
let ready=false,available=false,current=null,engine=null,busy=false,uncertain=false,animation=false,moves=[],timer=0,polling=false,offset=0,coins=0,noticeTimer=0,epoch=0,selectedMode='solo',cpuTimer=0,cpuVersion='';
let restoreCheck=true,resumeOnEntry=false,eliminationRoom=null,eliminationPopup=null;
const SOLO_SPEEDS=[1,2,4,8];
const NUCLEAR_CHARGE_FRAMES=60;
const PIERCING_ROUNDS=Object.freeze([...PLAYABLE_WEAPONS,STRAIGHT_PIERCE]);
const EMERGENCY_ROUNDS=Object.freeze([...PIERCING_ROUNDS,NUCLEAR]);
let chargeFrames=0;
let soloSpeed=1;
try{const saved=Number(localStorage.getItem('ojjuda.tank.solo.speed'));if(SOLO_SPEEDS.includes(saved))soloSpeed=saved;}catch{}
const playbackSpeed=()=>current?.mode==='solo'?soloSpeed:1;
const messages={invalid_move:'선택한 전차의 일반탄 또는 전용탄을 골라 주세요.',not_signed_in:'오쭈다에 로그인한 뒤 이용해 주세요.',banned:'지금은 대전방을 이용할 수 없어요.',room_in_progress:'참여 중인 방을 먼저 마무리해 주세요.',room_rate_limit:'잠시 후 방을 다시 만들어 주세요.',room_full:'방 인원이 꽉 찼어요.',room_not_found:'방 번호를 확인해 주세요.',room_unavailable:'이미 닫힌 방이에요.',room_already_started:'이미 전투가 시작됐어요.',not_room_owner:'방장만 시작할 수 있어요.',need_players:'두 명 이상 모이면 시작할 수 있어요.',state_conflict:'다른 기기에서 진행됐어요. 최신 화면으로 맞추고 있어요.',not_your_turn:'내 차례에 발사해 주세요.',coins:'ZU가 부족해요. 무료 기본탄을 선택할 수 있어요.',wallet_unavailable:'ZU 잔액을 확인하지 못했어요.',already_eliminated:'이미 탈락해 관전 중이에요.',unavailable:'연결이 원활하지 않아요. 다시 연결하고 있어요.'};
messages.team_full='한 팀에는 최대 6명까지 들어갈 수 있어요.';
messages.energy_full='에너지가 이미 가득 찼어요.';messages.repair_used='이번 차례에는 이미 회복했어요.';
messages.piercing_locked='관통탄은 내 에너지가 1~40%일 때만 쓸 수 있어요.';
messages.nuclear_locked='핵탄은 내 에너지가 1~19%일 때만 쓸 수 있어요.';messages.defense_unavailable='이미 사용했거나 장착 중인 방어 아이템이 있어요.';
messages.choose_models='참가자 모두가 전차를 고르면 시작할 수 있어요.';messages.model_locked='전투가 시작되어 전차가 고정됐어요.';
messages.admin_preview='관리자 체험 중에는 탱크게임을 시작할 수 없어요. 관리자 체험을 끈 뒤 다시 들어와 주세요.';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notify(text){$('netMessage').textContent=text;$('netNotice').textContent=current?.game&&!resumeOnEntry?text:'';clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{$('netNotice').textContent='';},6000);}
function rpc(body){
 if(!available)return Promise.reject(Error('not_signed_in'));
 const requestId=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{pending.delete(requestId);reject(Error('unavailable'));},20000);
  pending.set(requestId,{resolve,reject,timer});
  parent.postMessage({source:'ojjuda-tank',type:'request',requestId,body},origin);
 });
}
async function request(body){
 for(let attempt=0;attempt<2;attempt++){
  try{const result=await rpc(body);if(!result?.ok)throw Error(result?.error||'unavailable');return result;}
  catch(e){if(e.message!=='unavailable'||attempt||(document.hidden&&['mine','read','list'].includes(body.action)))throw e;}
 }
}
let rankRequest=0;
async function showRanking(){
 const dialog=$('tankRanking'),rows=$('tankRankRows'),status=$('tankRankStatus'),id=++rankRequest;
 if(!dialog.open)dialog.showModal();
 rows.replaceChildren();status.textContent='순위를 불러오는 중이에요.';
 try{
  const {ranking}=await request({action:'ranking'});
  if(id!==rankRequest||!dialog.open)return;
  const leaders=ranking.leaders.map((record,i)=>({...record,rank:i+1}));
  if(ranking.mine?.rank>10)leaders.push(ranking.mine);
  for(const record of leaders){
   const row=document.createElement('li'),place=document.createElement('span'),name=document.createElement('strong'),score=document.createElement('small');
   place.textContent=record.rank+'위';name.textContent=record.nick+(record.me?' (나)':'');
   score.textContent=record.opponents+'명 상대 · '+record.score+'연승';
   row.append(place,name,score);rows.append(row);
  }
  status.textContent=leaders.length?'':'이번 달 승리 기록이 아직 없어요.';
 }catch(e){
  if(id===rankRequest&&dialog.open)status.textContent=e.message==='not_signed_in'?'로그인하면 순위를 볼 수 있어요.':'순위를 불러오지 못했어요. 잠시 후 다시 열어 주세요.';
 }
}
$('rankEntry').onclick=$('rankResult').onclick=showRanking;
function playerSeat(){return current?.mode==='local'?(engine?.view().turn??current.game?.turn??0):current?.seat??-1;}
function canAim(){const seat=playerSeat();return !!(!resumeOnEntry&&current?.status==='active'&&engine&&!animation&&!busy&&!uncertain&&seat===current.game.turn&&!current.computerSeats?.includes(seat)&&engine.view().tanks[seat]?.hp>0&&(current.mode!=='online'||Date.parse(current.deadline)>Date.now()+offset));}
function chooseMode(mode){
 selectedMode=mode;
 lobby();
 if(mode==='online'&&!current)void refresh();
}
const modelIds=Object.keys(TANK_MODELS),localModels=Array.from({length:12},(_,i)=>modelIds[i%3]);
let myModel='needle',localSeat=0;
function privateModels(mode,count){return mode==='local'?localModels.slice(0,count):[myModel];}
function modelSetup(){
 const setup=$('modelSection'),waiting=current?.status==='waiting',local=selectedMode==='local';
 setup.hidden=!!current&&!waiting;if(setup.hidden)return;
 const count=local?(waiting?current.capacity:Number($('localPlayers').value)):1,seat=$('modelSeat');
 $('seatChoice').hidden=!local;localSeat=Math.min(localSeat,count-1);
 if(local&&seat.children.length!==count){
  seat.replaceChildren();for(let i=0;i<count;i++){const option=document.createElement('option');option.value=String(i);option.textContent='플레이어 '+(i+1);seat.append(option);}
 }
 if(local)seat.value=String(localSeat);
 const onlineRoom=waiting&&current.mode==='online';
 const selected=onlineRoom?current.lobbyModels?.[current.seat]:local?localModels[localSeat]:myModel;
 const grid=$('modelGrid');
 if(!grid.children.length)for(const [id,m] of Object.entries(TANK_MODELS)){
  const card=document.createElement('button');card.type='button';card.className='model-card';card.dataset.model=id;
  const canvas=document.createElement('canvas');canvas.width=120;canvas.height=52;canvas.setAttribute('aria-hidden','true');view.paintModel?.(canvas,id,m.color);
  const label=document.createElement('b');label.textContent=m.name+' · '+m.role;
  const info=document.createElement('small');info.textContent=roundFor(6,id,1).name+' · 1 ZU';
  card.append(canvas,label,info);grid.append(card);
 }
 for(const card of grid.children){card.disabled=busy||uncertain;card.setAttribute('aria-pressed',String(card.dataset.model===selected));}
 const m=TANK_MODELS[selected],round=m&&roundFor(6,selected,1);
 $('modelHint').textContent=m?'조준선 '+Math.round(m.guide*100)+'% · 일반탄 '+(m.volley===1?m.damage:(m.damage/m.volley)+'씩 '+m.volley+'발')+' · 피해 감소 '+Math.round(m.armor*100)+'% · '+round.name+' — '+round.desc:'이번 경기에 사용할 전차를 선택해 주세요.';
}
$('modelGrid').onclick=e=>{
 const id=e.target.closest('[data-model]')?.dataset.model;if(!Object.hasOwn(TANK_MODELS,id)||busy||uncertain)return;
 if(current?.status==='waiting'&&current.mode==='online'){void perform({action:'choose_model',room_id:current.id,model:id,version:current.version});return;}
 if(current&&current.status!=='waiting')return;
 if(selectedMode==='local')localModels[localSeat]=id;else myModel=id;
 modelSetup();
};
$('modelSeat').onchange=e=>{localSeat=Number(e.target.value);modelSetup();teamPreview();};
const teamLabel=(seat,teams=current?.game?.teams)=>TEAM_NAMES[teamOf(seat,teams)];
const localPicks=Array(12).fill(null);
const wantsTeams=()=>$('battleRules').value==='teams';
function teamPreview(){
 const hint=$('teamPreview');
 const waiting=current?.status==='waiting',local=selectedMode==='local',solo=selectedMode==='solo';
 const pick=$('teamPick'),picker=$('teamPicker');
 picker.hidden=!wantsTeams()||solo||(!local&&!waiting)||!!current&&!waiting;
 if(!picker.hidden){
  const picks=local?localPicks.slice(0,current?.capacity??Number($('localPlayers').value)):current.teamPicks??[];
  const chosen=picks[local?localSeat:current.seat]??null;
  pick.value=chosen===null?'auto':String(chosen);
  pick.disabled=busy||uncertain;
  for(const opt of pick.options)opt.disabled=opt.value!=='auto'&&Number(opt.value)!==chosen&&picks.filter(t=>t===Number(opt.value)).length>=6;
 }
 hint.hidden=!wantsTeams()||!!current;
 if(hint.hidden)return;
 const count=solo?Number($('soloOpponents').value)+1:Number($(local?'localPlayers':'roomCapacity').value);
 if(!local&&!solo){hint.textContent='대기실에서 팀을 골라요. 부족한 팀은 컴퓨터가 채워요.';return;}
 const teams=planTeams(local?localPicks.slice(0,count):Array(count).fill(null));
 const seats=teams.map((_,i)=>i);
 const name=i=>i>=count?'컴퓨터 '+(solo?i:i-count+1)+' (자동)':solo?(i===0?'나':'컴퓨터 '+i):'플레이어 '+(i+1);
 hint.replaceChildren(...TEAM_NAMES.map((label,team)=>{
  const side=seats.filter(i=>teams[i]===team),row=document.createElement('div');
  row.className='teamLine side'+team;
  row.textContent=label+' · '+side.map(name).join(', ');
  return row;
 }));
}
$('teamPick').onchange=e=>{
 const side=e.target.value==='auto'?null:Number(e.target.value);
 if(selectedMode==='local'){localPicks[localSeat]=side;teamPreview();if(current)lobby();return;}
 if(current?.status==='waiting'&&current.mode==='online'&&!busy)void perform({action:'choose_team',team:side,room_id:current.id,version:current.version});
};
$('battleRules').onchange=$('soloOpponents').onchange=$('roomCapacity').onchange=teamPreview;
$('localPlayers').onchange=()=>{modelSetup();teamPreview();};
function lobby(){
 modelSetup();teamPreview();
 clearTimeout(cpuTimer);cpuTimer=0;cpuVersion='';
 for(const id of ['solo','local','online']){$(id+'Mode').classList.toggle('on',id===selectedMode);$(id+'Mode').setAttribute('aria-pressed',String(id===selectedMode));}
 $('entryCopy').innerHTML=selectedMode==='solo'?'바람을 읽고, 각도를 맞춰 한 발!<br>컴퓨터와 가볍게 한 판 즐겨요.':selectedMode==='local'?'한 기기로 둘러앉아 한 판!<br>차례대로 번갈아 조작해요 · 2~12명':'바람을 읽고, 각도를 맞춰 한 발!<br>각자의 기기에서 함께해요 · 2~12명';
 document.body.classList.remove('in-match');$('menu').classList.remove('hidden');$('over').classList.add('hidden');$('netHud').hidden=true;
 $('mapSetup').hidden=current?current.status!=='waiting'||current.seat!==current.hostSeat:selectedMode==='online';
 $('entryHome').hidden=!!current;$('soloSetup').hidden=selectedMode!=='solo';$('localSetup').hidden=selectedMode!=='local';$('lobbyHome').hidden=!!current||selectedMode!=='online';$('waitingRoom').hidden=!current||current.status!=='waiting';
 $('resumeHome').hidden=!resumeOnEntry||!current?.game;
 if(resumeOnEntry&&current?.game){
  const online=current.mode==='online',finished=current.status==='finished';
  $('entryCopy').textContent=online&&!finished?'참여 중인 온라인 대전이 있어요. 이어서 참여해 주세요.':'하던 게임이 있어요. 이어서 하거나 새로 시작해 보세요.';
  $('resumeInfo').textContent=current.mode==='solo'?`혼자 하기 · 컴퓨터 ${current.capacity-1}명`:current.mode==='local'?`같은 기기 · ${current.capacity}명`:`온라인 대전 · ${current.names.length}명`;
  $('resumeMatch').textContent=finished?'게임 결과 보기':'하던 게임 이어서 하기';
  $('resumeMatch').disabled=$('newMatch').disabled=busy||!ready||!available||uncertain;
  $('newMatch').hidden=online&&!finished;
  $('resumeHint').textContent=online&&!finished?'온라인 대전은 계속 진행돼요. 이어서 참여해 주세요.':'체력·지형·차례가 저장되어 있어요. 마지막 진행 후 24시간까지 이어 할 수 있어요.';
 }
 $('startSolo').disabled=$('startLocal').disabled=busy||!ready||!available||uncertain;
 for(const button of document.querySelectorAll('#lobbyHome button'))button.disabled=busy||!available;
 $('soloMode').disabled=$('localMode').disabled=$('onlineMode').disabled=busy;
 if(current?.status==='waiting'){
  const solo=current.mode==='solo',local=current.mode==='local',privateMatch=solo||local;
  $('waitingTitle').textContent=(current.teamBattle?'두 팀전 · ':'')+current.title;$('waitingCode').textContent=current.code;$('waitingCount').textContent=`${current.names.length} / ${current.capacity}명`;
  $('waitingCodeRow').hidden=privateMatch;$('waitingCount').textContent=local?`${current.capacity}명이 같은 기기에서 대전`:solo?`나 1명 + 컴퓨터 ${current.capacity-1}명`:$('waitingCount').textContent;
  $('waitingHint').textContent=!privateMatch&&current.lobbyModels?.some(m=>!m)?'전차 선택을 마치면 방장이 전투를 시작할 수 있어요.':local?'준비됐어요. 차례대로 번갈아 조작해 주세요.':solo?'준비됐어요. 혼자 시작해 보세요.':'방장이 시작하면 모두 함께 전투에 들어가요.';
  const names=local?Array.from({length:current.capacity},(_,i)=>`플레이어 ${i+1}`):solo?[current.names[0],...Array.from({length:current.capacity-1},(_,i)=>`컴퓨터 ${i+1}`)]:current.names;
  const picks=local?localPicks.slice(0,names.length):current.teamPicks??names.map(()=>null);
  const teams=current.teamBattle?planTeams(picks):[];
  const roster=[...names,...teams.slice(names.length).map((_,i)=>'컴퓨터 '+(solo?names.length+i:i+1))];
  if(current.teamBattle){const count=teams.length/2;const bots=roster.length-names.length;
   $('waitingCount').textContent=count+' 대 '+count+(bots?' · 컴퓨터 '+bots+'대 자동 합류':'');}
  $('waitingNames').innerHTML=roster.map((name,i)=>`<span class="seatBadge${current.teamBattle?' side'+teams[i]:''}${!local&&i===current.seat?' me':''}">${current.teamBattle?teamLabel(i,teams)+' · ':''}${esc(name)}${!privateMatch&&i<names.length?' · '+(TANK_MODELS[current.lobbyModels?.[i]]?.name||'선택 중'):''}${!local&&i===current.hostSeat?' · 방장':''}${!local&&i===current.seat?' · 나':''}</span>`).join('');
  $('inviteFriends').hidden=privateMatch||current.seat!==current.hostSeat;$('inviteFriends').disabled=busy||current.names.length>=current.capacity;
  $('startMatch').hidden=current.seat!==current.hostSeat;$('startMatch').disabled=busy||(!privateMatch&&(!current.teamBattle&&current.names.length<2||current.lobbyModels?.some(m=>!m)));
 }
}
function flightLabel(){
 if(chargeFrames)return '핵탄 기 모으는 중';
 if(engine?.view().quake)return '지진 · 지형 붕괴 중';
 const weapon=roundFor(current?.event?.command?.weapon,current?.game?.tanks[current?.event?.actor]?.model,current?.game?.loadout);
 if(weapon?.kind==='steelrain'){
  const v=engine?.view();
  if(v?.shots.some(s=>s.w.kind==='steelrain'))return '강철비 비행 중';
  return v?.shots.some(s=>s.w.kind==='steelrain-pellet')||v?.booms.some(b=>b.airburst||b.w.kind==='steelrain-pellet')?'강철비 10발 확산 중':'강철비 폭발';
 }
 if(weapon?.kind==='bunker'){
  const missile=engine?.view().shots.find(s=>s.bunker);
  return missile?`벙커버스터 ${missile.bunker.phase==='fall'?'미사일 낙하 중':'지하 관통 중'}`:engine?.view().shots.length?'벙커버스터 표적탄 비행 중':'벙커버스터 지하 폭발';
 }
 return `${weapon?.name||'포탄'} 비행 중`;
}
function render(){
 if(!current?.game||resumeOnEntry){eliminationPopup?.close();eliminationPopup=null;lobby();return;}
 document.body.classList.add('in-match');$('menu').classList.add('hidden');$('netHud').hidden=false;
 $('netCoins').textContent=`보유 ${coins} ZU`;
 const solo=current.mode==='solo',local=current.mode==='local',privateMatch=solo||local;
 $('soloSpeed').hidden=!solo;$('soloSpeed').textContent='속도 ×'+soloSpeed;
 $('soloSpeed').setAttribute('aria-label',`혼자 하기 속도 ${soloSpeed}배, 누르면 ${SOLO_SPEEDS[(SOLO_SPEEDS.indexOf(soloSpeed)+1)%SOLO_SPEEDS.length]}배`);
 const alive=local?current.game.tanks.some(t=>t.hp>0):current.game.tanks[current.seat]?.hp>0,remaining=Math.max(0,Math.ceil((Date.parse(current.deadline)-Date.now()-offset)/1000));
 const teams=current.game.teamBattle;
 const survivors=current.game.tanks.flatMap((t,i)=>t.hp>0?[i]:[]);
 $('teamScore').hidden=!teams;
 if(teams)$('teamScore').textContent=TEAM_NAMES.map((name,team)=>name+' '+survivors.filter(i=>teamOf(i,current.game.teams)===team).length).join(' · ');
 $('netTurn').textContent=animation?flightLabel():current.status==='finished'?'전투 종료':!alive?'관전 중 · '+current.game.names[current.game.turn]+' 차례 · 생존 '+survivors.length+'명 · '+remaining+'초':`${teams?teamLabel(current.game.turn)+' · ':''}${current.game.names[current.game.turn]}${!local&&current.game.turn===current.seat?' (나)':''} 차례${current.computerSeats?.includes(current.game.turn)?' · 자동 진행':local?' · 번갈아 조작해 주세요':solo?'':' · '+remaining+'초'}`;
 $('surrender').textContent=privateMatch?'그만하기':'항복';$('surrender').hidden=!alive||current.status!=='active';$('surrender').disabled=busy||animation;
 $('bAgain').title=privateMatch?'다시 하기':'대기실로';$('bMenu').title=privateMatch?'처음 화면으로':'게임 목록';
 if(current.status==='finished'&&!animation&&!view.hasEffects()){
  eliminationPopup?.close();eliminationPopup=null;
  const winner=survivors[0];
  const won=local||(teams?teamOf(current.seat,current.game.teams)===teamOf(winner,current.game.teams):alive);
  const outcome=winner===undefined?'draw':won?'success':'failure';
  const metric=winner===undefined?'동시 탈락':teams?teamLabel(winner)+' 승리 · '+survivors.length+'대 생존':`남은 체력 ${current.game.tanks[winner].hp}`;
  window.showTankResult(outcome,metric,`tank:${current.id}`);
 }else{
  $('over').classList.add('hidden');
  if(!teams&&!local&&!alive&&current.status==='active'&&!animation&&!view.hasEffects()&&eliminationRoom!==current.id){
   eliminationRoom=current.id;
   eliminationPopup=window.OjjudaGameResults.show({game:'tank',outcome:'failure',key:`tank-out:${current.id}`,metric:'내 탱크 탈락',dismissible:true,actions:[{label:'나가기',onClick:()=>{exit();return false;}},{label:'계속하기',autofocus:true,onClick:()=>{eliminationPopup=null;}}]});
  }
 }
 view.refresh();queueComputer();
}
function queueComputer(){
 const eligible=!resumeOnEntry&&current?.status==='active'&&(current.mode==='solo'&&current.game.turn!==current.seat||current.mode==='local'&&current.computerSeats?.includes(current.game.turn))&&!animation&&!busy&&!uncertain&&!document.hidden;
 const key=eligible?current.id+':'+current.version+':'+playbackSpeed():'';
 if(!key){clearTimeout(cpuTimer);cpuTimer=0;cpuVersion='';return;}
 if(cpuTimer&&cpuVersion===key)return;
 clearTimeout(cpuTimer);cpuVersion=key;
 cpuTimer=setTimeout(()=>{cpuTimer=0;if(current?.id+':'+current?.version+':'+playbackSpeed()!==key)return;void perform({action:'cpu',room_id:current.id,version:current.version,request_id:crypto.randomUUID()});},900/playbackSpeed());
}
function accept(result,animate=true){
 if(Number.isInteger(result.coins))coins=result.coins;
 const next=result.room;
 if(next&&Number.isInteger(next.coins))coins=next.coins;
 if(next&&current?.id===next.id&&next.version<current.version)return;
 if(next){$('battleRules').value=next.teamBattle?'teams':'individual';offset=next.serverTime-Date.now();selectedMode=next.mode||'online';}
 if(next&&current?.id===next.id&&next.version===current.version){current=next;render();return;}
 const prior=current;current=next;moves=[];uncertain=false;chargeFrames=0;view.resetInput();
 if(!next?.game){resumeOnEntry=false;engine=null;animation=false;view.resetHistory();render();return;}
 const replay=animate&&!resumeOnEntry&&!document.hidden&&!animation&&prior?.id===next.id&&prior.game&&next.event?.type==='fire'&&next.event.fromVersion===prior.version&&next.game.shotNo>prior.game.shotNo;
 if(prior?.id!==next.id)view.resetHistory();
 if(replay){
  engine=createEngine(prior.game);engine.begin(next.event.command);animation=true;
  if(next.event.command.weapon===NUCLEAR&&engine.view().shots.length)chargeFrames=NUCLEAR_CHARGE_FRAMES;
  else announceLaunch();
 }
 else{engine=createEngine(next.game);animation=false;}
 view.use(engine,canAim());render();
}
function announceLaunch(){
 const {command,actor}=current.event;
 view.sound('fire');
 view.notify(roundFor(command.weapon,current.game.tanks[actor]?.model,current.game.loadout).name+' 발사');
}
async function list(revision){
 const result=await request({action:'list'});if(revision!==epoch||current||selectedMode!=='online')return;
 if(Number.isInteger(result.coins))coins=result.coins;
 $('rooms').innerHTML=result.rooms?.length?result.rooms.map(r=>`<div class="roomRow"><div class="roomInfo">${esc(r.title)}<small>${r.teamBattle?'두 팀전':'개인전'} · ${esc(r.code)} · ${r.players}/${r.capacity}명</small></div><button class="ge-secondary" data-code="${esc(r.code)}"${r.players>=r.capacity?' disabled':''}>참여</button></div>`).join(''):'<p>아직 열린 방이 없어요. 첫 방을 만들어 보세요.</p>';
}
// Returning to a hidden game fetches the current server state immediately.
function schedule(){clearTimeout(timer);if(ready&&available&&!document.hidden&&window.navigator?.onLine!==false)timer=setTimeout(refresh,current?2000:6000);}
async function refresh(){
 if(document.hidden||window.navigator?.onLine===false)return;
 if(busy||polling){schedule();return;}
 polling=true;const revision=epoch;
 try{
  const result=await request(current?{action:'read',room_id:current.id}:{action:'mine'});
  if(revision!==epoch)return;
  if(restoreCheck){restoreCheck=false;resumeOnEntry=!!result.room?.game;}
  uncertain=false;accept(result);
  // A public-room listing is optional for solo/same-device play. Its failure
  // must not invalidate the successfully loaded state of the player's match.
  if(!document.hidden&&!current&&selectedMode==='online'){
   try{await list(revision);}
   catch(e){
    if(revision!==epoch)return;
    if(['not_signed_in','banned'].includes(e.message))throw e;
    if(!current&&selectedMode==='online')$('rooms').textContent='대전방 목록을 불러오지 못했어요. 새로고침을 눌러 다시 확인해 주세요.';
   }
  }
  if(revision!==epoch)return;
  if(!$('netNotice').textContent)$('netMessage').textContent=current?.status==='waiting'?(current.mode==='solo'?'준비되면 전투를 시작하세요.':'방 번호를 알려 주고 친구를 기다려 주세요.'):current?'':`보유 ${coins} ZU · 일반탄 무료 · 전용탄 1 ZU`;
 }catch(e){
  if(revision!==epoch)return;
  if(['room_not_found','room_unavailable'].includes(e.message)){accept({room:null});}
  else if(e.message==='not_signed_in'){available=false;uncertain=true;}
  else uncertain=true;
  notify(messages[e.message]||messages.unavailable);render();
 }finally{polling=false;schedule();}
}
async function perform(body){
 if(busy)return;restoreCheck=false;busy=true;epoch++;clearTimeout(timer);view.refresh();render();
 try{
  const result=await request(body);accept(result);notify(body.action==='create'&&body.options?.mode!=='solo'?'방을 만들었어요. 방 번호로 모여 주세요.':'');return result;
 }catch(e){
  uncertain=['state_conflict','not_your_turn','unavailable'].includes(e.message);
  notify(messages[e.message]||messages.unavailable);view.resetInput();
 }finally{busy=false;render();schedule();if(uncertain)void refresh();}
}
async function fire(){
 if(!canAim())return;
 const body={action:'fire',room_id:current.id,version:current.version,request_id:crypto.randomUUID(),command:{...view.input(),moves:[...moves]}};
 await perform(body);
}
async function repair(){
 if(!canAim()||coins<ENERGY_PACK.price)return;
 const t=engine.view().tanks[current.game.turn];
 if(current.game.equipment!==1||t.repaired||t.hp<=0||t.hp>=100)return;
 const aim=view.input(),version=current.version,room=current.id;
 const result=await perform({action:'repair',room_id:room,version,request_id:crypto.randomUUID(),moves:[...moves]});
 if(!result?.ok||current?.id!==room||current.version!==version+1||current.event?.type!=='repair')return;
 const tank=engine.view().tanks[current.game.turn];
 tank.ang=aim.angle;tank.pow=aim.power;
 tank.w=window.TankOnline.playableWeapons.includes(aim.weapon)?aim.weapon:0;
 tank.pendingDefense=aim.defense;view.use(engine,canAim());view.refresh();
 notify('에너지 +'+current.event.amount+' · 현재 '+tank.hp+'%');
}
window.TankOnline={repair,straightRange,energyPack:ENERGY_PACK,models:TANK_MODELS,round:(id,model)=>roundFor(id,model,current?.game?.loadout),defenses:DEFENSE_ITEMS,armorBarrier:ARMOR_BARRIER,shellRadius,
 get chargeProgress(){return chargeFrames?1-chargeFrames/NUCLEAR_CHARGE_FRAMES:null;},
 get playableWeapons(){
  const state=engine?.view();
  if(state?.equipment!==1)return PLAYABLE_WEAPONS;
  const hp=state.tanks[state.turn]?.hp;
  if(!canUsePiercing(hp))return PLAYABLE_WEAPONS;
  if(state.loadout===1)return canUseNuclear(hp)?EMERGENCY_ROUNDS:PIERCING_ROUNDS;
  return canUseNuclear(hp)?[...PLAYABLE_WEAPONS,NUCLEAR]:PLAYABLE_WEAPONS;
 },hasGame:()=>!!engine,seat:playerSeat,canAim,balance:()=>coins,fire,
 tick(){
  if(!engine||resumeOnEntry)return;
  if(chargeFrames){
   // Hold the replay at the muzzle for one second, even at a faster solo speed.
   if(--chargeFrames===0)announceLaunch();
  }else if(animation){
   for(let i=0;i<playbackSpeed()&&animation;i++){
    engine.step();
    if(!['fly','settle'].includes(engine.view().state)){
     view.finishAnimation(engine);engine=createEngine(current.game);animation=false;view.resetInput();render();
    }
   }
  }else{
   view.tickInput(engine,dir=>{if(moves.length>=250)return false;moves.push(dir);return true;});
   // Falling during movement can eliminate the current tank; commit that movement without charging ammo.
   const seat=playerSeat();
   if(!busy&&!uncertain&&current?.status==='active'&&seat===current.game.turn&&current.game.tanks[seat].hp>0&&engine.view().tanks[seat].hp<=0){
    void perform({action:'fire',room_id:current.id,version:current.version,request_id:crypto.randomUUID(),command:{weapon:0,angle:view.input().angle,power:view.input().power,moves:[...moves]}});
   }
  }
  view.use(engine,canAim());
  if(animation){
   const label=flightLabel();if($('netTurn').textContent!==label)$('netTurn').textContent=label;
  }
  let finishedEffects=false;
  for(let i=0;i<playbackSpeed();i++)finishedEffects=view.tickEffects(1/playbackSpeed())||finishedEffects;
  if(finishedEffects)render();
 }
};
$('soloSpeed').onclick=()=>{
 if(current?.mode!=='solo')return;
 soloSpeed=SOLO_SPEEDS[(SOLO_SPEEDS.indexOf(soloSpeed)+1)%SOLO_SPEEDS.length];
 try{localStorage.setItem('ojjuda.tank.solo.speed',String(soloSpeed));}catch{}
 render();
};
async function startPrivate(mode){
 if(busy||!available)return;
 void view.fullscreen();
 const capacity=mode==='local'?Number($('localPlayers').value):Number($('soloOpponents').value)+1;
 const created=await perform({action:'create',request_id:crypto.randomUUID(),options:{mode,teamBattle:wantsTeams(),title:mode==='local'?'같은 기기에서 탱크 한 판':'컴퓨터와 탱크 한 판',capacity}});
 if(created?.room?.status==='waiting')await perform({action:'start',models:privateModels(mode,capacity),...(mode==='local'&&created.room.teamBattle?{teams:localPicks.slice(0,capacity)}:{}),battlefield:$('battlefield').value,room_id:created.room.id,version:created.room.version,request_id:crypto.randomUUID()});
}
$('soloMode').onclick=()=>chooseMode('solo');$('localMode').onclick=()=>chooseMode('local');$('onlineMode').onclick=()=>chooseMode('online');$('startSolo').onclick=()=>startPrivate('solo');$('startLocal').onclick=()=>startPrivate('local');
$('resumeMatch').onclick=()=>{if(!current?.game||busy||uncertain)return;resumeOnEntry=false;void view.fullscreen();render();};
$('newMatch').onclick=async()=>{
 if(!current||busy||uncertain||(current.mode==='online'&&current.status==='active'))return;
 if(!confirm('새 게임을 준비하면 하던 게임이 끝나요. 새로 시작할까요?'))return;
 if(current.mode==='solo')$('soloOpponents').value=String(current.capacity-1);
 if(current.mode==='local')$('localPlayers').value=String(current.capacity);
 await perform({action:'leave',room_id:current.id});
};
$('createRoom').onsubmit=e=>{e.preventDefault();void perform({action:'create',model:myModel,request_id:crypto.randomUUID(),options:{teamBattle:wantsTeams(),title:$('roomTitle').value.trim(),capacity:Number($('roomCapacity').value)}});};
$('joinRoom').onsubmit=e=>{e.preventDefault();void perform({action:'join',model:myModel,code:$('roomCode').value.trim().toUpperCase()});};
$('rooms').onclick=e=>{const b=e.target.closest('[data-code]');if(b&&!b.disabled)void perform({action:'join',model:myModel,code:b.dataset.code});};
$('refreshRooms').onclick=()=>{if(!busy&&!polling)void refresh();};
$('startMatch').onclick=async()=>{if(!current||busy)return;void view.fullscreen();await perform({action:'start',...(current.mode==='online'?{}:{models:privateModels(current.mode,current.capacity),...(current.mode==='local'&&current.teamBattle?{teams:localPicks.slice(0,current.capacity)}:{})}),battlefield:$('battlefield').value,room_id:current.id,version:current.version,request_id:crypto.randomUUID()});};
$('leaveRoom').onclick=()=>current&&!busy&&perform({action:'leave',room_id:current.id});
$('inviteFriends').onclick=async()=>{
 if(busy||current?.status!=='waiting'||current.mode!=='online'||current.seat!==current.hostSeat)return;
 const room=current.id;$('inviteFriends').disabled=true;
 try{await request({action:'invite',room_id:room});}catch(e){notify(messages[e.message]||'친구 초대를 열지 못했어요. 다시 시도해 주세요.');}
 finally{render();}
};
$('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText(current.code);notify('방 번호를 복사했어요.');}catch{notify('방 번호 '+current.code+'를 알려 주세요.');}};
$('surrender').onclick=async()=>{
 if(busy||!current||current.status!=='active')return;
 const {id,mode}=current,online=mode==='online';
 const message=online?'항복하고 관전할까요?':'이번 게임을 끝내고 처음 화면으로 갈까요?';
 const confirmed=await (window.OjjudaGameResults?.confirmExit?.(message,{exitLabel:online?'항복하고 관전':'나가기'})??confirm(message));
 if(confirmed&&!busy&&current?.id===id&&current.status==='active')void perform({action:online?'surrender':'leave',room_id:id,version:current.version,request_id:crypto.randomUUID()});
};
$('bAgain').onclick=async()=>{if(!current||busy)return;const mode=current.mode;if(mode==='solo')$('soloOpponents').value=String(current.capacity-1);if(mode==='local')$('localPlayers').value=String(current.capacity);await perform({action:'leave',room_id:current.id});};
const exit=()=>parent.postMessage({source:'ojjuda-tank',type:'exit'},origin);
$('bMenu').onclick=()=>current&&current.mode!=='online'&&!busy?perform({action:'leave',room_id:current.id}):exit();$('exitEntry').onclick=exit;
addEventListener('message',e=>{
 if(e.source!==parent||e.origin!==origin||e.data?.source!=='ojjuda-world')return;
 const m=e.data;
 if(m.type==='tank-invite-sent'){notify('친구를 초대했어요. 친구가 받으면 이 방으로 들어와요.');}
 else if(m.type==='tank-response'){
  const p=pending.get(m.replyTo);if(!p)return;clearTimeout(p.timer);pending.delete(m.replyTo);p.resolve(m.result);
 }else if(m.type==='tank-init'&&!ready){
  ready=true;available=m.available===true;
  if(available){
   if(typeof m.joinCode==='string'&&/^[A-F0-9]{8}$/.test(m.joinCode)){selectedMode='online';void perform({action:'join',model:null,code:m.joinCode});}
   else void refresh();
  }else{notify(messages.not_signed_in);lobby();}
 }
});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){clearTimeout(timer);view.resetInput();queueComputer();return;}
 if(animation&&current?.game){animation=false;chargeFrames=0;engine=createEngine(current.game);view.use(engine,false);}
 uncertain=true;void refresh();
});
addEventListener('offline',()=>{
 clearTimeout(timer);
 if(ready&&available&&current){view.resetInput();uncertain=true;render()}
});
addEventListener('pageshow',e=>{if(e.persisted&&ready&&available)void refresh()});
addEventListener('online',()=>{if(ready&&available)void refresh()});
setInterval(()=>{if(current&&!document.hidden)render();},1000);
parent.postMessage({source:'ojjuda-tank',type:'ready'},origin);
if(parent===window){notify('오쭈다 오락실에서 탱크게임을 열어 주세요.');const link=document.createElement('a');link.href='/world.html?game=tank';link.textContent='오쭈다 탱크게임으로 이동';link.style.color='#f6c27a';$('menu').append(link);}
