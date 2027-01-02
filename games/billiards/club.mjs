let lastFrame=null,intervals=[],summary="",interrupted=false;
import {clarity,focusArt,screenTime} from './event-fade.mjs?v=1';
import {awardSequence,awardNames,awardReel,shotSkill} from './awards.mjs?v=2';
import {playAward} from './ribbons.mjs?v=4';
import {highlightReactions,pocketedWhite,playSeats,scoringCuts,runLight} from './sideline.mjs?v=7';
import {playComic,sceneAlbum,showAlbum} from './cameos.mjs?v=5';
import {comicSequence,audienceMood,scoringRun,leadChange,winningBall,matchPoint,winningStroke,victoryApplause,validRecord} from './reactions.mjs?v=11';
import {sightLine} from './sight.mjs?v=1';
import {showcase,program,welcomePlan,welcomeLayer} from './ceremony.mjs?v=2';
import {hallKey,halls} from './halls.mjs?v=1';
import {browseHalls} from './hall-tour.mjs?v=1';
import {makeTour,makeMatchup} from './tour.mjs?v=2';
import {mapShot,paintStroke,caption} from './shot-card.mjs?v=1';
import {notebook,snapshot,rebuild} from './notebook.mjs?v=3';
import {cameraTime} from './broadcast.mjs?v=4';
import {tableEffects,decorate,cinema,closePass,readImpulse,chooseScene,sceneEnd,contactPose,onTape,shotView,directorMix} from './flair.mjs?v=44';
import {checkBridge,computerBridge,bridgeDiagram} from './bridge.mjs?v=1';
import {strokeMS,contactFrame,dragPower,band,powerPercent,cssTint,strokeGap,followThrough,recoil} from './energy.mjs?v=5';
import {soundLibrary,variations,replayCursor,pocketSpeed,shotSounds,audibleHit,hitOrder} from './sound/studio.mjs?v=16';
import {impactBank,makeDetent,contactMix,jumpStrength,roomBus,distanceMix,contactVoices,pullVoice,matchVoice,windBell,tipMix,rollMix,rollKey,clothVoice} from './impact.mjs?v=52';
import {crowdVoice} from './crowd.mjs?v=4';
import {build,overhead} from './scene.mjs?v=3d89';
import {finalCard,finalLayer} from './finale.mjs?v=1';
import {tableStroke,rack,targets,plan,shoot,prepareShot,legal,holes,ray,guideSegments} from './physics.mjs?v=3d43';
import {maker} from './maker.mjs?v=2';
import {layout,layoutRequested,trickCourse,precisionMode,strokeMode,strokeRound,daily,dailyChoice,missionRack,missionStages,missionCleared,examples,lesson,practiceReport} from './mission.mjs?v=3d25';
const {timeline,contactPoint}=tableEffects(cueTrack);
const $=id=>document.getElementById(id),host=window.frameElement?.club,canvas=$('view'),power=$('power'),panel=$('panel');
const precision=$('precision');let precisionState=null;
const mission=!host&&new URLSearchParams(location.search).has('mission');
const custom=mission&&!!layout;
let solvedLayout=false;
if(mission&&layoutRequested){
 // A second link opened in this tab may differ only in its fragment.
 const loadedHash=location.hash;
 addEventListener('hashchange',()=>{if(location.hash!==loadedHash)location.reload()})
}
function editBoard(notice){
 if(!mission||clip||!panel.open)return;
 maker($('studio'),layout,code=>{
  const url=new URL(location.href);
  url.searchParams.set('course','layout');url.hash=code;
  // Editing an existing layout changes only its fragment. Reinitialize the
  // mission even if the browser would otherwise perform an in-page jump.
  if(url.search===location.search){history.replaceState(null,'',url.href);location.reload()}
  else location.replace(url.href)
 },notice,solvedLayout)
}
$('makeBoard').onclick=()=>editBoard();
$('makeBoard').textContent=custom?'배치 편집 · 친구와 공유':'내 배치 만들기 · 친구 도전';
let tour=null;
if(!host&&!mission&&new URLSearchParams(location.search).get('tour')==='1'){
 let storage;try{storage=localStorage}catch{}
 tour=makeTour(storage);document.body.classList.add('touring')
}
let attempt=0,previous=null,showTrail=false,haptics=false;
const rumble=$('rumble'),trail=$('trail');
rumble.hidden=typeof navigator.vibrate!=='function';
function showRumble(){
 rumble.setAttribute('aria-pressed',String(haptics));
 rumble.textContent=haptics?'진동 끄기':'진동 켜기';
}
try{haptics=!rumble.hidden&&localStorage.getItem('ojjuda.billiards.haptics')==='1'}catch{}
showRumble();
rumble.onclick=()=>{
 haptics=!haptics;showRumble();
 try{localStorage.setItem('ojjuda.billiards.haptics',haptics?'1':'0')}catch{}
};
function feedback(power){
 if(haptics&&!document.hidden)try{navigator.vibrate(Math.round(8+18*power))}catch{}
}
function updateTrail(){
 trail.hidden=!mission||!previous||!!clip?.replay||missionWon;
 trail.setAttribute('aria-pressed',String(showTrail));
 trail.textContent=showTrail?'경로 숨기기':'지난 경로 보기';
}
trail.onclick=()=>{showTrail=!showTrail;updateTrail();dirty=true};
let missionIndex=0,cleared=0,missionWon=false,guided=false;
// Keep only local challenge progress. Never write match results or rankings.
const dailyKey='ojjuda.billiards.daily.v1';
let round=null;
if(mission&&strokeMode){
 let storage;try{storage=localStorage}catch{}
 round=strokeRound(storage,validRecord);document.body.classList.add('strokes')
}
$('strokeCourse').onclick=()=>{
 if(!mission||clip||round)return;
 const url=new URL(location.href);if(layoutRequested)url.hash='';url.searchParams.set('course','strokes');location.replace(url.href)
};
const special=mission&&precisionMode;
const training=trickCourse||special;
const lockedPower=()=>mission?missionStages[missionIndex].fixed:undefined;
$('precisionCourse').onclick=()=>{
 if(!mission||clip||special)return;
 const url=new URL(location.href);if(layoutRequested)url.hash='';url.searchParams.set('course','precision');location.replace(url.href)
};
const progressKey=special?'ojjuda.billiards.precision.v1':trickCourse?'ojjuda.billiards.tricks.v1':'ojjuda.billiards.mission.v1';
$('courseSwitch').textContent=daily||training||round||layoutRequested?'기본 미션으로 돌아가기':'점프 샷 · 마세 도전';
$('courseSwitch').onclick=()=>{
 if(!mission||clip)return;
 const url=new URL(location.href);
 if(layoutRequested)url.hash='';
 if(daily||training||round||layoutRequested)url.searchParams.delete('course');else url.searchParams.set('course','air');
 location.replace(url.href)
};
if(mission&&!daily&&!round&&!custom){
 try{
  const next=Number(localStorage.getItem(progressKey));
  if(Number.isInteger(next)&&next>=0&&next<missionStages.length)missionIndex=cleared=next
 }catch{}
}
function saveStage(index){
 if(daily||round||custom)return;
 try{localStorage.setItem(progressKey,String(index))}catch{}
}
const practice=$('practice'),recordKey=progressKey+'.best';
let unlocked=missionIndex;
const best=Array(mission?missionStages.length:0).fill(null);
let dailyBest=null;
function readDaily(){
 try{
  const data=JSON.parse(localStorage.getItem(dailyKey));
  if(data?.day===daily.day&&Array.isArray(data.shot))return validRecord(JSON.stringify(data.shot),data.shot[0])
 }catch{}
 return null
}
if(mission&&daily){
 dailyBest=readDaily();best[0]=dailyBest?.[0]??null
}else if(mission&&!round&&!custom){
 try{
  const saved=JSON.parse(localStorage.getItem(recordKey));
  if(Array.isArray(saved))for(let i=0;i<best.length;i++){
   if(Number.isSafeInteger(saved[i])&&saved[i]>=0)best[i]=saved[i];
  }
 }catch{}
 // Migrate progress made before personal bests were introduced.
 for(let i=0;i<missionIndex;i++)best[i]??=0;
 while(unlocked<best.length-1&&best[unlocked]!=null)unlocked++;
 cleared=best.filter(v=>v!=null).length;
}
let improvedFrom=null;
function recordSlot(){return recordKey+'.stroke.'+missionIndex}
function recordShot(){
 if(custom)return null;
 if(round)return round.record(missionIndex);
 if(daily)return dailyBest;
 try{return validRecord(localStorage.getItem(recordSlot()),best[missionIndex])}catch{return null}
}
function finishStage(){
 if(custom){solvedLayout=true;return}
 if(round){round.finish(missionIndex,attempt,clip);return}
 if(daily){
  const other=readDaily();
  if(other&&(!dailyBest||other[0]<dailyBest[0]))dailyBest=other;
  const old=dailyBest?.[0];
  improvedFrom=old>attempt?old:null;
  if(!dailyBest||attempt<old){
   dailyBest=[attempt,clip.direction,clip.power,...clip.contact,2];
   // A stale tab must never replace the next day's personal best.
   if(dailyChoice().day===daily.day)try{
    localStorage.setItem(dailyKey,JSON.stringify({day:daily.day,shot:dailyBest}))
   }catch{}
  }
  best[0]=dailyBest[0];return
 }
 // A second tab may have completed a stage since this table was opened.
 try{
  const latest=JSON.parse(localStorage.getItem(recordKey));
  if(Array.isArray(latest))for(let i=0;i<best.length;i++){
   const n=latest[i];
   if(Number.isSafeInteger(n)&&n>=0&&(!best[i]||n&&n<best[i]))best[i]=n
  }
 }catch{}
 const old=best[missionIndex];
 improvedFrom=old>attempt?old:null;
 best[missionIndex]=old?Math.min(attempt,old):attempt;
 cleared=best.filter(v=>v!=null).length;
 unlocked=Math.max(unlocked,Math.min(missionIndex+1,best.length-1));
 while(unlocked<best.length-1&&best[unlocked]!=null)unlocked++;
 try{
  localStorage.setItem(recordKey,JSON.stringify(best));
  if(best[missionIndex]===attempt)localStorage.setItem(recordSlot(),JSON.stringify([attempt,clip.direction,clip.power,...clip.contact,2]))
 }catch{}
 saveStage(Math.min(missionIndex+1,best.length-1))
}
practice.onchange=()=>choosePractice(Number(practice.value));
function choosePractice(index){
 if(!mission||round||custom||clip||!Number.isInteger(index)||index<0||index>unlocked)return;
 missionIndex=index;saveStage(index);panel.close();start()
};
const caromTable=host?.kind.startsWith('carom');
const reducedFX=window.matchMedia?.('(prefers-reduced-motion: reduce)');
let arcade=true;
try{arcade=localStorage.getItem('ojjuda.billiards.arcade')!=='0'}catch{}
const movieURL='/games/billiards/entrance.mp4?v=5';
// Explicit on/off choices from older releases retain their meaning. For a
// fresh player, do not reload the movie for another game in the same tab.
const seenKey='ojjuda.billiards.introSeen',arrivalMs=1600;
let openingMode,seenIntro=false;
try{openingMode=localStorage.getItem('ojjuda.billiards.opening')}catch{}
try{seenIntro=sessionStorage.getItem(seenKey)==='1'}catch{}
// A saved light view must not allocate a WebGL context before the first shot.
// Keep input on #view in both modes so pointer capture survives a switch.
const lightView=$('lightView'),viewKey='ojjuda.billiards.light';
const cueCaption=$('cueView').textContent,clubBrand=panel.querySelector('b').textContent;
let table,mainTable,lightCanvas,lightTable,preferLight=false;
try{preferLight=!!lightView&&localStorage.getItem(viewKey)==='1'}catch{}
function viewNotice(text=''){
 const note=$('viewNote');
 if(note){note.hidden=!text;note.textContent=text}
}
function openTable3D(){
 // Keep browser diagnostics local. Some drivers throw during creation
 // instead of returning null. Neither case should restart the match.
 let blocked=false;
 const failed=e=>{if(/was blocked/i.test(e.statusMessage))blocked=true};
 canvas.addEventListener('webglcontextcreationerror',failed);
 let model;
 try{model=build(canvas,caromTable,!!lightView)}
 catch(error){
  if(!lightView)throw error;
  console.warn('3D table initialization failed',error)
 }finally{canvas.removeEventListener('webglcontextcreationerror',failed)}
 if(!model)viewNotice(blocked?
  '브라우저가 3D 실행을 제한했어요. 2D로 계속 플레이하고 잠시 후 다시 시도해 주세요.':
  '3D 화면을 열지 못했어요. 2D로 계속 플레이할 수 있어요.');
 return model
}
function useTable(light){
 // Keep the input canvas available for another WebGL request. A 2D
 // context on that same canvas would prevent a retry until reload.
 const requested3D=!light;
 if(requested3D&&!mainTable)mainTable=openTable3D();
 if(mainTable||!requested3D)viewNotice();
 const unavailable=requested3D&&!mainTable;
 if(unavailable)light=true;
 if(light&&!lightCanvas){
  lightCanvas=document.createElement('canvas');
  lightCanvas.style.pointerEvents='none';
  lightCanvas.setAttribute('aria-hidden','true');
  canvas.after(lightCanvas);
  lightTable=overhead(lightCanvas,caromTable)
 }
 table=light?lightTable:mainTable;
 if(lightCanvas)lightCanvas.hidden=!light;
 canvas.style.opacity=light?'0':'1';
 canvas.setAttribute('aria-label',table.flat?'2D 당구대':table.eye()?'큐 뒤 샷 시점':'3D 당구대');
 $('cueView').textContent=table.flat?'샷 방향':cueCaption;
 panel.querySelector('b').textContent=table.flat?'OJJUDA　/　2D':clubBrand;
 if(lightView){
  lightView.hidden=false;
  lightView.textContent=unavailable?'2D 사용 중 · 3D 다시 시도':light?'3D 화면으로 돌아가기':'가벼운 2D 화면으로 전환'
 }
 return !unavailable
}
useTable(preferLight);
if(lightView)lightView.onclick=()=>{
 const light=table===mainTable;
 table.clearEffect();
 if(useTable(light)){
  try{localStorage.setItem(viewKey,light?'1':'0')}catch{}
 }else lightView.textContent='3D 사용 불가 · 다시 시도'
 syncTableView();openMenu()
};
function syncTableView(){
 table.venue(venue.value);
 if(tour)table.finishCue?.(tour.record.cue);
 dirty=true;panMode=false;hudKey='';updateViewMode()
}
// A lost context can outlive the current turn. Keep the game clock and
// replay running on the light canvas without changing the saved choice.
canvas.addEventListener('webglcontextlost',event=>{
 if(!mainTable||mainTable.flat)return;
 event.preventDefault();
 if(table===mainTable){
  if(drag||points.size)cancelGesture();
  table.clearEffect();useTable(true);syncTableView()
 }
 if(lightView){
  lightView.disabled=true;
  lightView.textContent='2D 사용 중 · 3D 복구 대기';
  viewNotice('3D 연결이 끊겨 2D로 전환했어요. 경기는 계속됩니다.')
 }
});
canvas.addEventListener('webglcontextrestored',()=>{
 if(!mainTable||mainTable.flat||table!==lightTable)return;
 // Let the player finish aiming before switching cameras.
 if(lightView){
  lightView.disabled=false;
  lightView.textContent='3D 화면으로 돌아가기';
  viewNotice('3D 화면이 복구됐어요. 원하는 때에 전환하세요.')
 }
 dirty=true
});
const venue=$('venue'),bell=windBell(),clicker=makeDetent(),sight=sightLine();
let choseView=false;
let chime=0;
function ringAt(x){
 if(enabled&&output&&venue.value==='hanok'&&!document.hidden&&!reducedFX?.matches&&arcade)
  bell.ring(audio,output,bufferFor,x,['bell','chime','windBell'][chime++%3])
}
$('browseHalls').onclick=()=>browseHalls($('hallTour'),venue,()=>arcade&&!table.flat,!!tour);
function setVenue(){
 bell.stop();
 document.body.dataset.hall=venue.value;
 table.venue(venue.value);
 if(tour)table.finishCue?.(tour.record.cue);
 document.title=venue.selectedOptions[0].textContent+' · 오쭈다 3D 당구';
}
venue.onchange=()=>{
 setVenue();
 if(!tour)try{localStorage.setItem('ojjuda.billiards.venue',venue.value)}catch{}
};
if(tour){venue.value='grand';setVenue()}
else try{const saved=localStorage.getItem('ojjuda.billiards.venue');if(saved&&Array.from(venue.options).some(o=>o.value===saved)){venue.value=saved;setVenue()}}catch{}
let moving=false,panMode=false,orbitOrigin=null,readout='',hudKey='',contact=[0,0],lastStriker=0,lastAim=0;
let review=null,s,angle=0,force=0,side=0,top=0,level=2,clip,last,source,aiAt=0,dirty=true,note='',until=0,enabled=host?host.sound():true,audio;
const now=()=>performance.now(),cue=()=>s.balls[s.cue||0];
const ready=()=>!clip&&s.winner===null&&(review?!review.result:host?host.ready():!s.turn||level<0);
function toast(msg){hudKey='';note=msg;until=now()+2300;dirty=true}
// Both game hosts use the same sampled table sounds. No result jingles.
const library=soundLibrary(),pick=variations(),remember=shotSounds();
function prepareSound(){
 if(!enabled||document.hidden)return;
 for(const name of ['strike','surface','texture'])library.warm(name)
}
const takePull=(fallback,p)=>library.get(audio,library.choose(pick,'pull',powerPercent(p)/100))??bufferFor(fallback);
const rolling=[null,null];
let rollBus,lastRoll=-1,burstAt=-1,burst=0;
const hits={cue:0,hit:0,rail:0,pot:0,land:0,reject:0,jump:0};
function endRoll(immediate=false){
 for(let i=0;i<2;i++){rolling[i]?.stop(immediate);rolling[i]=null}
 // A stopped ball can still be fading for 90 ms after it leaves its slot.
 // Retire the whole path so rapid unmute cannot restore those tails.
 if(immediate){rollBus?.disconnect();rollBus=null}
 if(lastRoll>=0)restoreMix();
 lastRoll=-1
}
function roll(shot,at,balls){
 if(!output||audio.state!=='running'||!enabled||document.hidden||!shot||!Number.isFinite(at)||at<0)return endRoll();
 const t=audio.currentTime;
 // Follow every displayed position, but skip duplicate Web Audio quanta.
 if(t===lastRoll)return;
 lastRoll=t;
 const i=Math.floor(at);
 const mixes=rollMix(shot.frames[i],shot.frames[i+1],shot!==clip||shot.world,shot.base?.cue??s.cue??0,table,i,at-i,balls,shot.frames.bank,shot.frames.firstHit);
 mixes.forEach((mix,slot)=>{
  if(!mix){rolling[slot]?.stop();rolling[slot]=null;return}
  if(!rollBus){rollBus=audio.createGain();rollBus.connect(output)}
  if(!rolling[slot]){
   const track=remember(shot.frames,'roll'+slot,()=>({
    id:library.choose(pick,'roll',mix.speed/155),key:rollKey(hits.cue,slot)
   }));
   const buffer=track.id?library.get(audio,track.id):bufferFor(track.key);
   rolling[slot]=clothVoice(audio,rollBus,buffer,mix)
  }
  rolling[slot].update(mix,t)
 })
 const active=shot===clip?clip:last;
 if(breakCue&&active?.frames===shot.frames)prepareBreak(active,at);
 if(queuedRail?.target&&active?.events===queuedRail.events)prepareBank(active,at);
 const focus=showDirector(active)?directorMix(active.scene,at):0;
 rollBus?.gain.setTargetAtTime?.(1+(active?.scene?.kind==='gap'?0:focus*.54),t,.018);
 room?.send.gain.setTargetAtTime?.(1-focus*.85,t,.026)
}
let output,volume,bufferFor,room;
const contacts=contactVoices(),pull=pullVoice(),pulse=matchVoice();
let tense=false;
function pressure(on,immediate=false){
 if(!on)pulse.stop(immediate);
 if(tense===on)return;
 tense=on;
 if(!precision.open)crowdPlayer.focus(on)
}
function deciding(){
 return !review&&!mission&&!guided&&!host?.online&&matchPoint(s,source?.target)
}
let maxLatched=false,holdAt=0,fullAt=null,primed=false;
function winding(p,brief=false){
 if(p)bell.stop();
 if(!arcade||reducedFX?.matches||document.hidden)p=0;
 if(p===1&&!maxLatched){feedback(0);fullAt=now()}
 if(p!==1){
  // Only cancel the short MAX detent while it can still be running.
  if(maxLatched&&haptics&&fullAt!==null&&now()-fullAt<8)try{navigator.vibrate(0)}catch{}
  fullAt=null
 }
 maxLatched=p===1;
 primed=!!p&&(!brief||maxLatched);
 holdAt=now()+230;
 pressure(!!(enabled&&p>.045&&ready()&&deciding()));
 if(tense)try{pulse.update(audio,output,bufferFor,p)}catch{pressure(false,true)}
 try{pull.update(audio,output,takePull,enabled?p:0,brief,band(p))}catch{pull.stop()}
}
addEventListener('pagehide',()=>{cancelGesture();silence()});
addEventListener('pageshow',e=>{if(e.persisted&&!document.hidden)restoreAudio()});
const muteKey='ojjuda.billiards.muted';
if(!host)try{enabled=localStorage.getItem(muteKey)!=='1'}catch{}
prepareSound();
// The return channel is below the table. Wait for the visible ball to
// clear the lip, including a slow cut or a replay stall. Reserve no audio
// nodes while waiting, and never transfer a sound to another camera cut.
const pocketReturns=new Set();
function queueReturn(shot,event,play){
 const n=shot.world?shot.base.balls[event.b]?.n:event.n;
 const pot=timeline(shot).pots.find(p=>p.n===n);
 if(!pot)return false;
 pocketReturns.add({frames:shot.frames,cut:shot.cut,pot,play});
 return true
}
function playReturns(shot,t){
 for(const item of pocketReturns){
  if(!shot||shot.frames!==item.frames||shot.cut!==item.cut||shot.dismissed||
     !enabled||document.hidden){
   pocketReturns.delete(item);continue
  }
  // A paused replay has no audio graph. Keep only the future return
  // belonging to this cut until its visible drop resumes.
  if(shot.replay&&shot.paused!=null)continue;
  if(shot.paused!=null||!output||audio.state!=='running'){
   pocketReturns.delete(item);continue
  }
  const p=item.pot,fx=arcade&&!reducedFX?.matches;
  const span=fx&&p.trick?p.length*(p.trick==='chick' ? .17 : 1):
   reducedFX?.matches?8:p.duration*(fx&&p.burst ? .68 : 1);
  const age=t-p.t-span;
  if(age<0)continue;
  pocketReturns.delete(item);
  if(age<5&&contacts.admits('return'))try{item.play(audio.currentTime)}catch{}
 }
}
let pendingCue,bankAttack,queuedRail,breakCue,replayRack;
function silence(keepReturns=false){
 bankAttack=null;queuedRail=null;breakCue=null;
 if(keepReturns&&replayRack){
  contacts.stop();holdRack()
 }else replayRack=null;
 breakVoices.clear();pendingCue?.();
 if(!keepReturns)pocketReturns.clear();
 bell.stop();clicker.stop();
 pressure(false,true);pull.stop(true);birdPlayer.stop();maxLatched=false;endRoll(true);crowdPlayer.stop();contacts.stop();
 room?.dispose();room=null;burstAt=-1;burst=0;
 // Dispose the compressor's look-ahead, including a rapid off/on in
 // the same render quantum. Reusing the old node can replay its tail.
 if(volume){
  volume.gain.setValueAtTime(0,audio.currentTime);
  volume.disconnect();output.disconnect();
  volume=output=null
 }
}
// Keep only timing and tape references across a pause. The old audio
// graph is always stopped, including sources that haven't started yet.
function watchHit(start){
 if(!audio.createAnalyser||!start.source)return;
 try{
  const tap=audio.createAnalyser();tap.fftSize=4096;
  start.source.connect(tap);
  return tap
 }catch{}
}
function holdRack(){
 const rack=replayRack;
 if(!rack||rack.held)return;
 const now=audio.currentTime;
 if(rack.items.every(item=>item.when<now-.05)){replayRack=null;return}
 // currentTime can lag the render thread by a quantum. Inspect only
 // the local break sources near that boundary, after disconnecting.
 let samples;
 for(const item of rack.items){
  item.pending=breakVoices.has(item.hit);
  item.left=item.when-now;
  if(item.played)continue;
  let played=item.left<-.5/audio.sampleRate;
  if(item.tap&&Math.abs(item.left)<.016)try{
   samples??=new Float32Array(item.tap.fftSize);
   item.tap.getFloatTimeDomainData(samples);
   played=samples.some(x=>Math.abs(x)>1e-6)
  }catch{}
  item.tap=null;
  item.played=played
 }
 rack.held=true
}
function resumeRack(shot,t){
 const rack=replayRack;
 if(!rack)return;
 if(rack.shot!==shot||rack.events!==shot.events||rack.cut!==shot.cut||t>rack.end+6){
  replayRack=null;return
 }
 if(!rack.held)return;
 if(!output||audio.state!=='running'||!enabled){replayRack=null;return}
 // A hit can have sounded ahead of the display, or the cursor can
 // have passed a hit while its source is still waiting to start.
 const batch=[],items=[];
 for(const item of rack.items){
  if(item.pending)breakVoices.add(item.hit);
  if(item.played)continue;
  const hit=item.hit,point=contactPoint(shot.base,shot.frames,hit,false);
  const index=batch.length;
  sound('hit',hit.v,point,hit,shot.events,batch);
  if(batch.length>index)items.push(item)
 }
 rack.held=false;
 if(!items.length)return;
 const clock=audio.currentTime+Math.max(0,Math.min(.012,512/audio.sampleRate)-items[0].left);
 for(const [i,item] of items.entries())try{
  item.when=clock+item.left;item.tap=watchHit(batch[i]);
  batch[i](item.when,true)
 }catch{}
}
function syncVolume(){
 if(!enabled||document.hidden)return silence();
 if(!audio||output)return;
 output=audio.createDynamicsCompressor();
 output.threshold.value=-12;output.knee.value=7;output.ratio.value=6;
 output.attack.value=.002;output.release.value=.09;
 volume=audio.createGain();output.connect(volume).connect(audio.destination);
 try{room=roomBus(audio,output)}catch{room=null}
}
let autoCamera=true,slowEvents=true;
try{slowEvents=localStorage.getItem('ojjuda.billiards.eventPace')!=='normal'}catch{}
const paceToggle=$('eventPace');
function showPace(){
 document.body.dataset.pace=slowEvents?'slow':'normal';
 paceToggle.textContent=slowEvents?'연출 · 천천히':'연출 · 표준';
 paceToggle.setAttribute('aria-pressed',String(slowEvents))
}
showPace();
paceToggle.onclick=()=>{
 slowEvents=!slowEvents;showPace();
 try{localStorage.setItem('ojjuda.billiards.eventPace',slowEvents?'slow':'normal')}catch{}
};
try{autoCamera=localStorage.getItem('ojjuda.billiards.broadcast')!=='0'}catch{}
const directorToggle=$('autoCamera'),skipCamera=$('skipCamera');
const sceneLabel={gap:'아슬아슬',thin:'얇은 접촉',winner:'승부구',carom:'승부구',bank:'뱅크 샷',curve:'마세',hang:'포켓 앞',reject:'포켓 앞',curl:'포켓 앞'};
function showCameraToggle(){
 directorToggle.textContent=autoCamera?'중계 카메라 켜짐':'중계 카메라 꺼짐';
 directorToggle.setAttribute('aria-pressed',String(autoCamera))
}
showCameraToggle();
function showDirector(shot){
 return !!shot?.scene&&!shot.dismissed&&!shot.clockOff&&autoCamera&&arcade&&!reducedFX?.matches&&
  !table.flat&&!moving&&!table.manual?.()&&!shot.reel&&!shot.demo&&(!shot.base.online||shot.replay)
}
function skipScene(){
 if(sight.active){sight.pause();skipCamera.hidden=true;dirty=true;return}
 const shot=clip||(host?.anim()?last:null);
 if(!shot||shot.dismissed)return;
 shot.dismissed=true;skipCamera.hidden=true;dirty=true;
 if(!clip&&host&&!host.online&&host.anim())host.anim().visualEnd=shot.frames.length;
 restoreMix();crowdPlayer.stop();leaveCrowd()
}
skipCamera.onclick=skipScene;
directorToggle.onclick=()=>{
 autoCamera=!autoCamera;showCameraToggle();
 if(autoCamera)choseView=false;
 try{localStorage.setItem('ojjuda.billiards.broadcast',autoCamera?'1':'0')}catch{}
 if(!autoCamera)skipScene()
};
function restoreMix(){
 if(!audio)return;
 for(const gain of [room?.send?.gain,rollBus?.gain])gain?.setTargetAtTime?.(1,audio.currentTime,.016)
}
let crowdSound=false;
const crowdPlayer=crowdVoice(),birdPlayer=crowdVoice();
function reactionSound(name,pan){
 if(!enabled||!arcade||reducedFX?.matches||document.hidden||audio?.state!=='running'||!output)return;
 const buffer=library.get(audio,library.choose(pick,name));if(!buffer)return;
 try{
  const voice=audio.createBufferSource(),gain=audio.createGain();
  voice.buffer=buffer;gain.gain.value=name==='crow'?.108:.12;
  return birdPlayer.play(voice,gain,output,pan)
 }catch{}
}

const crowdToggle=$('crowdSound');
try{crowdSound=localStorage.getItem('ojjuda.billiards.cheers')==='1'}catch{}
function showCrowdSound(){
 crowdToggle.setAttribute('aria-pressed',String(crowdSound));
 crowdToggle.textContent=crowdSound?'관중 소리 켜짐':'관중 소리 꺼짐'
}
showCrowdSound();
crowdToggle.onclick=()=>{
 crowdSound=!crowdSound;showCrowdSound();
 try{localStorage.setItem('ojjuda.billiards.cheers',crowdSound?'1':'0')}catch{}
 if(crowdSound&&enabled)unlock();
 else crowdPlayer.stop()
};
function loadCrowd(){
 if(!enabled||!arcade||document.hidden||reducedFX?.matches)return;
 if(crowdSound)library.warm('stands');
 if(!host?.online)library.warm('comic')
}
function cheer(name,intensity=.45){
 if(!crowdSound||!enabled||!arcade||reducedFX?.matches||document.hidden||audio?.state!=='running'||!output)return;
 try{
  const buffer=library.get(audio,library.choose(pick,name,intensity));
  if(!buffer)return;
  const voice=audio.createBufferSource(),gain=audio.createGain();
  voice.buffer=buffer;gain.gain.value=(name==='sigh'?.075:.105)*(.72+.36*intensity);
  crowdPlayer.play(voice,gain,output)
 }catch{}
}
const listen=$('listen');
function showListening(){
 if(!host?.watching)return;
 const playing=enabled&&audio?.state==='running';
 listen.textContent=playing?'소리 끄기':'소리 켜기';
 listen.setAttribute('aria-pressed',String(playing));
 listen.setAttribute('aria-label','관전 소리')
}
// Some desktop audio drivers block the first pointer event on device
// discovery. Prepare a disconnected context after the first paint, then
// resume and attach the mixer only from the existing gesture path.
let standbyAudio;
function discardStandby(){
 const ctx=standbyAudio;standbyAudio=null;
 try{ctx?.close().catch(()=>{})}catch{}
}
addEventListener('pagehide',discardStandby);
function prepareDesktopAudio(){
 if(!window.requestIdleCallback||!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches)return;
 const idle=()=>enabled&&!audio&&!standbyAudio&&!host?.online&&!host?.watching&&!document.hidden;
 if(!idle())return;
 requestAnimationFrame(()=>window.requestIdleCallback(()=>{
  if(!idle()||curtain||clip||drag||host?.anim?.()||host?.ai?.())return;
  const C=window.AudioContext||window.webkitAudioContext;
  if(!C)return;
  try{
   const ctx=new C({latencyHint:'interactive'});
   standbyAudio=ctx;
   if(ctx.state==='running')ctx.suspend().catch(()=>{})
  }catch{}
 }))
}
function unlock(){
 if(!enabled||document.hidden)return;
 prepareSound();
 const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
 try{
  const prepared=standbyAudio&&standbyAudio.state!=='closed';
  if(!audio){
   if(prepared)audio=standbyAudio;
   standbyAudio=null;
   audio??=new C({latencyHint:'interactive'});
   if(host?.watching)audio.addEventListener?.('statechange',showListening)
  }
  bufferFor??=impactBank(audio);
  syncVolume();
  loadCrowd();
  // A press can arrive while the idle suspend is still pending.
  if(prepared||audio.state==='suspended'||audio.state==='interrupted')audio.resume().catch(()=>{})}catch{}
}
// Let the button handle its own gesture. An early resume on pointerdown
// could otherwise turn the following click into a mute.
function unlockOnInput(e){if(e.target!==listen)unlock()}
addEventListener('pointerdown',unlockOnInput);
// A first touch can create a suspended context on press. Touch activation
// arrives on release, before the power control commits the stroke.
addEventListener('pointerup',e=>{
 if(e.pointerType!=='mouse'&&audio&&audio.state!=='running')unlockOnInput(e)
},true);
addEventListener('keydown',unlockOnInput);
function restoreAudio(){
 host?.resumeImpacts?.();
 joinAudio();syncVolume();showListening()
}
function joinAudio(){
 if(host?.online&&navigator.userActivation?.hasBeenActive&&enabled&&
    (!audio||audio.state!=='running'))unlock()
}
if(host?.watching){
 for(const el of [power,$('spin'),$('minus'),$('plus')])el.hidden=true;
 listen.hidden=false;
 listen.onclick=()=>{
  if(!enabled||audio?.state==='running')toggleSound();
  else unlock();
  showListening()
 }
}
// Two opening impacts can reach the mixer in a single animation frame.
// Anchor to the scheduled hit, not the time spent building its audio graph.
// A seek or a late frame must never replay the elapsed part of the gap.
function bankStart(event,events,now=audio.currentTime){
 if(event.t==='hit'){
  bankAttack={events,at:now,frame:event.bankTime};
  return now
 }
 const hit=bankAttack;bankAttack=null;
 if(!hit||hit.events!==events||event.t!=='cush')return now;
 const shot=clip?.replay?clip:last;
 const replay=!!shot?.replay;
 const scene=shot?.scene&&showDirector(shot)?shot.scene:null;
 const clock=t=>scene?cameraTime(t,scene,replay,true):t;
 const gap=clock(event.bankTime)-clock(hit.frame);
 const fps=replay?1000*replayRate(shot):60;
 return Math.max(now,hit.at+gap/fps)
}
function sound(type,v,ball,event,events,batch){
 if(document.hidden||!enabled||!Number.isFinite(v)||v<=0)return true;
 if(!output||audio?.state!=='running'){
  if(type!=='cue'||!output||audio?.state!=='suspended'||host?.online||clip?.replay||clip?.demo)return false;
  cueOnResume(()=>sound(type,v,ball,event,events));
  return true
 }
 if(type==='rail'&&ball?.reject)type='reject';
 // A slower replay can free a voice earlier than the live break. Remember
 // each layer independently, but never exceed the current voice limit.
 function admits(layer){
  const free=contacts.admits(layer,batch?.length);
  return remember(event,layer+'Voice',()=>free)&&free
 }
 if(!admits(type))return true;
 try{
  const t=audio.currentTime;
  if(type==='cue'){burstAt=-1;burst=0}
  // Group by the solver timestamps used to select the audible hits.
  // Only legacy calls without a tape need the audio clock.
  let rank=0;
  if(type==='hit'){
   rank=hitOrder(events,event);
   if(rank===-1)return true;
   if(rank==null){
    if(t-burstAt>.042){burstAt=t;burst=0}
    rank=burst++
   }
  }
  const {take,index,cluster}=remember(event,type,()=>({
   take:library.choose(pick,type,Math.min(1,v/155)),index:hits[type]++,cluster:rank
  }));
  const mix=contactMix(type,v,index,cluster,!!take);
  const src=audio.createBufferSource(),gain=audio.createGain(),pan=audio.createStereoPanner?.();
  const distance=distanceMix(ball&&table.audioDepth?.(ball.x,ball.z));
  mix.level*=distance.level;
  mix.cutoff*=distance.cutoff;
  src.buffer=take?library.get(audio,take):bufferFor(mix.key);
  if(take&&type==='hit')mix.level*=.57;
  const filter=audio.createBiquadFilter();
  filter.type='lowpass';filter.Q.value=-2;
  filter.frequency.value=Math.min(audio.sampleRate*.46,mix.cutoff);
  src.playbackRate.value=mix.rate;
  gain.gain.value=mix.level;
  if(mix.decay){
   gain.gain.setValueAtTime(mix.level,t+.004);
   gain.gain.exponentialRampToValueAtTime(.0001,t+mix.decay)
  }
  src.connect(filter).connect(gain);
  const position=pan&&ball?table.audioPan(ball.x,ball.z):0;
  if(pan){
   pan.pan.setValueAtTime(position,t);
   gain.connect(pan).connect(output)
  }else gain.connect(output);
  if(room){room.set(venue.value);(pan||gain).connect(room.send)}
  const start=(clock,exact=false)=>{
   // A measured return into the cue already has a physical offset.
   // Avoid adding the artificial spacing used for simultaneous hits.
   const when=event?.bankTime!=null?bankStart(event,events,clock):exact?clock-mix.delay:(clock??t);
   src.start(when+mix.delay);
   // Audio may have advanced while building the cue's filter graph.
   // A source requested in the past starts on the current render block.
   if(type==='cue'&&event&&(events?.[0]?.t==='hit'||events?.[0]?.type==='hit')&&!host?.online&&!host?.watching)
    breakCue={frames:event,at:Math.max(when+mix.delay,audio.currentTime)};
   contacts.track(src,()=>{src.disconnect();filter.disconnect();gain.disconnect();pan?.disconnect()},when+mix.delay)
   return pan?.pan
  };
  if(batch){
   if(type==='hit'){start.hit=event;start.source=src;start.delay=mix.delay}
   batch.push(start)
  }else start();
  // Keep the last three voices available for actual drops even on a break.
  if(type==='pot'&&take&&admits('return')){
   // The ball continues below the cloth. The same pan and distance follow
   // the channel without creating a second scoring or pocket event.
   try{
    const tunnel=library.get(audio,remember(event,'return',()=>pick('return')));
    if(tunnel){
     const play=when=>{
      const run=audio.createBufferSource(),level=audio.createGain(),pos=audio.createStereoPanner?.();
      run.buffer=tunnel;level.gain.value=.089*distance.level;
      run.connect(level);
      if(pos){
       const side=ball?table.audioPan(ball.x,ball.z):position;
       pos.pan.value=side*.72;level.connect(pos).connect(output)
      }else level.connect(output);
      run.start(when);
      contacts.track(run,()=>{run.disconnect();level.disconnect();pos?.disconnect()},when)
     };
     // Instant taps and network games keep their existing audio clock.
     const shot=events&&(clip||last);
     if(!shot||shot.events!==events||shot.base.online||host?.online||host?.watching||
        !queueReturn(shot,event,play))play(t+.178);
    }
   }catch{}
  }
  if(type==='cue'&&arcade&&!reducedFX?.matches){
   // Feed the same screen position and distance as the strike. Failure of
   // this optional layer must not trigger a second host strike sound.
   try{
    const stroke=clip?.replay||review?clip:host?host.anim():clip;
    const spin=stroke?.contact;
    const jump=jumpStrength(stroke?.frames,v);
    if(jump>0)sound('jump',jump,ball,event);
    const tip=tipMix(spin||[],Math.min(1,v/155),index);
    const dust=audio.createBufferSource(),level=audio.createGain(),pos=audio.createStereoPanner?.();
    const tipTake=remember(event,'tip',()=>library.choose(pick,tip.key.slice(0,-1)));
    dust.buffer=tipTake?library.get(audio,tipTake):bufferFor(tip.key);
    dust.playbackRate.value=tip.rate;
    level.gain.value=tip.level*distance.level;
    dust.connect(level);
    if(pos){pos.pan.value=position;level.connect(pos).connect(output)}
    else level.connect(output);
    dust.start(t+tip.delay);
    contacts.track(dust,()=>{dust.disconnect();level.disconnect();pos?.disconnect()},t+tip.delay)
   }catch{}
  }
  return true
 }catch{return false}
}
function cueOnResume(play){
 // Audio can still be starting at contact, even after a full wind-up.
 // Keep only the current local strike, never a queue of missed impacts.
 pendingCue?.();
 const context=audio,deadline=now()+75,stroke=clip,anim=host?.anim();
 function clear(){
  clearTimeout(timer);context.removeEventListener('statechange',resume);
  pendingCue=null
 }
 function resume(){
  if(context.state!=='running')return;
  clear();
  if(now()<=deadline&&stroke===clip&&anim===host?.anim()&&(!host||host.sound()))play()
 }
 const timer=setTimeout(clear,75);
 pendingCue=clear;context.addEventListener('statechange',resume)
}
// Use the impact frame, not the ball position at the next screen refresh.
host?.registerImpact?.((kind,speed,positions,id,event,frames)=>{
 pendingCue?.();
 if(!host.sound()||document.hidden)return true;
 if(!positions||!Number.isFinite(positions[id*3]))return false;
 const anim=host.anim();
 if(kind==='hit'&&!audibleHit(anim?.events,event))return true;
 // The host still delivers each physical contact on its original tick.
 // Group local opening contacts, paired banks and close cushion taps.
 if(!host.online&&!host.watching&&anim?.frames===frames&&anim?.events&&
    (anim.contact?.[2]>0&&(kind==='land'||kind==='rail'||kind==='hit'&&event)||event?.bankTime!=null||event?.hitTime!=null||kind==='rail'&&event&&(s.carom||event.railTurn?.followHit||event.railTurn?.run||event.railTurn?.inRun||event.railTurn?.triple||event.railTurn?.returnRail||event.railTurn?.paired||event.railTurn&&frames?.[Math.floor(event.railTurn.t)]?.railBySlot)||kind==='hit'&&event&&s.shots===0&&!s.carom&&
     (event.s===anim.events[0]?.s||breakVoices.has(event)))){
  return tableContact(last?.events===anim.events?last:hostShot(anim),kind,speed/10,event)
 }
 const point=event&&frames&&contactPoint(s,frames,event,true);
 // A reduced-motion shot never creates an animation. Derive strength
 // directly from its transmitted velocity in both playback paths.
 const v=kind==='cue'&&host.cuePower?155*Math.max(.025,host.cuePower(speed)):
  kind==='pot'&&event?pocketSpeed(frames,event):speed/10;
 const sourceEvent=kind==='cue'?(frames??host.anim()?.frames):event;
 const ball=point||{x:positions[id*3]/10-25,z:positions[id*3+1]/10-50};
 return sound(kind,v,ball,sourceEvent,host.anim()?.events)
});
let lift=0;
const canLift=!host||(!host.online&&!!host.preview);
let bridgeCache;
function bridgeAt(p=1){
 if(lockedPower())p=lockedPower()/100;
 const c=cue(),cached=bridgeCache;
 if(cached&&cached.state===s&&cached.a===angle&&cached.side===side&&cached.top===top&&
  cached.lift===lift&&cached.x===c.x&&cached.z===c.z&&cached.p===p)return cached.block;
 const block=checkBridge(s,angle,[side,top,lift],canLift,p);
 bridgeCache={state:s,a:angle,side,top,lift,x:c.x,z:c.z,p,block};
 return block
}
function obstructionText(block,brief=false){
 const name=s.carom?(block.n>=2?'빨간 공':'상대 공'):block.n+'번 공';
 const action=block.minimum?'큐 '+block.minimum+'° 이상':'방향이나 당점 변경';
 return name+(brief?'에 걸림 · ':'이 큐를 막아요 · ')+action
}
function showObstruction(block){
 const was=power.classList.contains('obstructed');
 power.classList.toggle('obstructed',!!block);
 $('msg').classList.toggle('obstructed',!!block);
 if(block){
  const label=power.querySelector('span'),sub=document.createElement('small');
  label.textContent='큐가 막힘';sub.textContent=block.minimum?'탭해서 각도 조절':'방향·당점 조절';label.append(sub)
 }else if(was&&!force){
  powerLabel()
 }
}
function clearShaft(){
 const p=precision.open?Number($('strength').value)/100:1;
 const blocked=bridgeAt(p);
 if(!blocked?.minimum||!ready()||!canLift)return;
 updateLift(blocked.minimum);
 if(precision.open){
  refreshStrength();schedulePreparation();$('precisionShoot').focus({preventScroll:true});
  if(p===1&&!bridgeAt(p))winding(1,true)
 }else $('lift').focus({preventScroll:true});
 hudKey='';dirty=true
}
$('raiseCue').onclick=$('bridgeRaise').onclick=clearShaft;
// The AI chooses its own legal stroke before submitting to the local solver.
host?.registerBridge?.((st,shot,slot,p)=>{
 const layout={cue:slot,balls:st.balls.map(b=>({x:b.x/10-25,z:b.y/10-50,n:b.id,out:!b.on}))};
 const a=Math.atan2(shot.dx,-shot.dy);
 const [x,y,e]=computerBridge(layout,a,[shot.side||0,shot.top||0,0],p);
 return {x,y,e,stroke:tableStroke(p,x,y,e)}
});
$('liftControl').hidden=!canLift;
function updateLift(value){
 lift=canLift?Number(value):0;
 $('lift').value=String(lift);
 $('liftValue').textContent=lift+'°';
 $('lift').setAttribute('aria-valuetext',lift+'도');
 const blocked=s?.balls?.length?bridgeAt():null;
 $('raiseCue').hidden=!blocked?.minimum;
 const diagram=$('bridgeDiagram');
 diagram.setAttribute('data-active',String(!!blocked?.minimum));
 if(blocked?.minimum){
  $('raiseCue').textContent='큐를 '+blocked.minimum+'°로 세우기';
  const view=bridgeDiagram(s,angle,[side,top,lift],blocked);
  for(const id of ['sideCue','sideBlock']){
   const circle=$(id);
   circle.setAttribute('r',view.r);circle.setAttribute('cy',view.ballY)
  }
  $('sideBlock').setAttribute('cx',view.ballX);
  $('sideRest').setAttribute('d',view.rest);$('sideRest').setAttribute('stroke-width',view.width);
  $('sideLift').setAttribute('d',view.lifted);$('sideLift').setAttribute('stroke-width',view.width*.86)
 }
 $('liftTip').classList.toggle('obstructed',!!blocked);
 $('liftTip').textContent=blocked?obstructionText(blocked):top<-.90001&&lift===0?'최대 끌어치기 · 더 내리면 공이 들려요':top<-.90001&&lift<8?'너무 낮게 치면 공이 들릴 수 있어요':lift&&Math.abs(side)>.05?'옆당점과 각도로 휘는 정도를 조절해요':lift?'강하게 치면 공이 튀어 올라요':'큐를 세우고 옆당점을 주면 공이 휘어요';
 dirty=true
}
$('lift').oninput=()=>updateLift($('lift').value);
function spin(x=0,y=0,tilt=lift){
 dirty=true;
 const d=Math.max(1,Math.hypot(x,y));side=x/d;top=y/d;updateLift(!tilt&&y< -1.045&&top<-.90001?1:tilt);
 for(const el of [$('spot'),$('disc')]){el.style.setProperty('--x',50+side*39+'%');el.style.setProperty('--y',50-top*39+'%')}
 const xPct=Math.round(side*100),yPct=Math.round(top*100);
 $('spinValue').textContent=(xPct===0?'좌우 중앙':(xPct<0?'왼쪽 ':'오른쪽 ')+Math.abs(xPct)+'%')+' · '+(yPct===0?'상하 중앙':(yPct<0?'아래 ':'위 ')+Math.abs(yPct)+'%');
}
function aim(){
 const c=cue(),valid=s.carom?[]:targets(s);
 const b=s.balls.find(b=>!b.out&&(s.carom?b.n===2:valid.includes(b.n)));
 angle=b?Math.atan2(b.x-c.x,c.z-b.z):0;spin(0,0,0);dirty=true;
}
function sync(){
 if(review)return;
 const st=host.read();if(st===source)return;source=st;
 const carom=st.mode!=='pool8';
 s={rule:8,carom,bankV:!carom&&!host.online?1:0,points:carom?[st.score?.p1,st.score?.p2]:null,preview:canLift?host.preview:null,embedded:true,online:!!host.online,balls:st.balls.map(b=>({x:b.x/10-25,z:b.y/10-50,n:b.id,out:!b.on})),
  shots:st.shots,hand:st.inHand,turn:+(st.turn==='p2'),cue:+(carom&&st.turn==='p2'),
  team:['p1','p2'].map(p=>({stripe:2,solid:1}[st.groups?.[p]]||0)),winner:st.over?.winner??null};
 if(s.hand&&cue().out){
  for(let i=0;i<100;i++){const x=(i%9-4)*4,z=26+Math.floor(i/9)*1.9;if(host.legal(x,z)){Object.assign(cue(),{x,z,out:false});break}}
 }
 if(s.winner===null)aim();dirty=true
}
// A suggestion never changes the solver, and only explicit acceptance counts.
const advice=$('advice'),reaction=$('reaction'),tip=$('tip'),heckle=$('heckle');
let quiet=0;
let pal=true,offer=null,waitShots=0,followed=false;
const palKey='ojjuda.billiards.pal';
try{pal=localStorage.getItem(palKey)!=='0'}catch{}
for(const el of [reaction,$('pitch')])el.prepend(tip.querySelector('svg').cloneNode(true));
function syncPal(){
 heckle.hidden=!mission||training||!!round||custom;heckle.textContent=pal?'훈수 켜짐':'훈수 꺼짐';
 heckle.setAttribute('aria-pressed',String(pal));
 tip.hidden=!offer||!pal||!ready()||moving||panMode||table.zoomLevel()>1.01;
 $('msg').hidden=!tip.hidden
}
heckle.onclick=()=>{
 pal=!pal;syncPal();
 try{localStorage.setItem(palKey,pal?'1':'0')}catch{}
};
function adviceFor(index,roll){
 const [aim,power,top=0]=examples[index];
 // Small aim errors, verified by playing both choices for every rack in tests.
 const offset=[.055,.024,.024,.024,.024,.024,.024,.024,.055,.024][index];
 return {aim:aim+(roll<.5?0:offset),power,top}
}
function invite(retry){
 reaction.hidden=true;followed=false;offer=null;
 if(mission&&!custom&&!training&&!round&&pal&&!quiet&&waitShots===0&&(retry||attempt===0&&missionIndex>0&&Math.random()<.12)){
  offer=adviceFor(missionIndex,Math.random());
  waitShots=3+Math.floor(Math.random()*3)
 }
 syncPal()
}
tip.onclick=()=>{
 if(!offer||!pal||!canAdjust())return;
 const {aim,power,top}=offer;
 const delta=Math.atan2(Math.sin(aim-angle),Math.cos(aim-angle))*180/Math.PI;
 const direction=Math.abs(delta)<.05?'지금 각도 그대로':(delta>0?'오른쪽':'왼쪽')+'으로 '+Math.abs(delta).toFixed(1)+'°';
 $('pitch').querySelector('span').textContent=direction+'! '+(top>0?'위':top<0?'아래':'중앙')+' 당점에 힘 '+power+'%면 돼.';
 advice.showModal()
};
$('ignore').onclick=()=>{advice.close();offer=null;syncPal()};
$('follow').onclick=()=>{
 if(!advice.open||!offer||!pal||!ready())return;
 advice.close();angle=offer.aim;spin(0,offer.top,0);followed=true;hit(offer.power/100)
};
function react(won){
 if(!followed)return;
 followed=false;
 const lines=won?[['proud','봤지? 내가 뭐랬어!'],['bow','박수는 넣어 둬. 익숙하니까.'],['spin','이 각도는 눈 감고도 알지!']]:
  [['run','어? 나 버스 왔다!'],['hide','…나 여기 없는 거다.'],['sweat','분명 어제는 됐는데…']];
 const [pose,text]=lines[Math.floor(Math.random()*lines.length)];
 reaction.className=pose;
 reaction.querySelector('span').textContent=text;
 reaction.querySelector('.face').setAttribute('d',won?'M20 38l4-4 4 3m9 0 4-4 4 3M28 41q5 9 10-1':'M21 34l6 3-6 2m23-6-6 3 6 2m-15 6q4-6 8-1');
 reaction.hidden=false
}
let aimSince=null,thinking=0,cancelReaction=null,comic=comicSequence(),run=null,lastLeader=null;
let commend=awardSequence(),lastAward=null,stopReward=null;
let stands=highlightReactions(),finalStage=null,stopSeats=null;
// Ordinary misses and long aims should leave the playing surface quiet.
// The setting only controls milestone cutaways, never the verdict.
const sideline=$('sideline'),sidelineKey='ojjuda.billiards.sideline';
let reactionsOn=true;
try{reactionsOn=localStorage.getItem(sidelineKey)!=='0'}catch{}
function showSideline(){
 sideline.hidden=!!(mission||host?.online||host?.watching);
 document.body.classList.toggle('sideline',reactionsOn&&!sideline.hidden);
 sideline.textContent=reactionsOn?'상대 · 주요 장면':'상대 반응 꺼짐';
 sideline.setAttribute('aria-pressed',String(reactionsOn))
}
sideline.onclick=()=>{
 reactionsOn=!reactionsOn;stopSeats?.();stopSeats=null;
 showSideline();
 try{localStorage.setItem(sidelineKey,reactionsOn?'1':'0')}catch{}
};
showSideline();
let cuts=[],reelButton=null,reviewingResult=null;
function updateFinalReel(){
 if(!finalStage?.isConnected||cuts.length!==10||!s.winner||host?.watching||host?.online)return;
 if(reelButton){reelButton.hidden=!arcade||!!reducedFX?.matches;return}
 const nav=finalStage.querySelector('.game-result-navigation');
 if(!nav)return;
 const button=reelButton=finalStage.ownerDocument.createElement('button');
 button.type='button';button.className='btn';button.textContent='10연속 득점 다시 보기';
 button.style.cssText='grid-column:1/-1;width:100%;min-height:44px';
 button.hidden=!arcade||!!reducedFX?.matches;
 button.onclick=()=>{
  if(clip||curtain||!arcade||reducedFX?.matches||!finalStage?.isConnected||button!==reelButton)return;
  clearReaction();leaveCrowd();panel.close();
  const display=finalStage.style.display;
  finalStage.style.display='none';
  clip={...cuts[0],series:cuts,cut:0,replay:true,start:now(),returnDisplay:display};
  dirty=true;hudKey='';
  requestAnimationFrame(()=>{if(clip?.series)$('stopReplay').focus({preventScroll:true})})
 };
 nav.before(button)
}
function restoreResult(shot){
 if(!shot?.series||!finalStage)return false;
 finalStage.style.display=shot.returnDisplay;
 const focus=reelButton?.hidden?finalStage.querySelector('[data-bl="again"]'):reelButton;
 focus?.focus({preventScroll:true});
 return true
}
function screenBalls(){
 return s.balls.flatMap((b,i)=>{
  if(b.out||!table.cueOffset)return [];
  const [x,y]=table.cueOffset(b);
  return [{x:innerWidth*(.5+x*.01),y:innerHeight*(.5+y*.01),cue:i===(s.cue||0)}]
 });
}
function stageView(final){
 return final&&finalStage?.isConnected?finalStage.ownerDocument.defaultView:document.defaultView
}
function seatReaction(role,options={}){
 if(!role||!arcade||reducedFX?.matches||document.hidden||mission||s.online)return;
 stopSeats?.();
 const finish=role==='applaud'||role==='lift';
 const view=stageView(finish);
 stopSeats=playSeats(view,{role,level:Math.max(0,Math.min(4,level)),score:s.points,final:finish,ovation:finish||role==='board',...options},screenBalls(),slowEvents,table.flat)
}
let stopLight=null;
function clearLight(){stopLight?.();stopLight=null}
for(const type of ['pointerdown','keydown','wheel','pagehide'])addEventListener(type,clearLight,{capture:true,passive:true});
function showRun(shot){
 if(mission||shot.base.online)return;
 const change=leadChange(lastLeader,shot,s);
 lastLeader=change.leader;
 const prior=run;
 run=scoringRun(run,shot);
 clearLight();
 const extinguish=!run.count&&prior?.owner===run.owner&&prior.count>=2;
 // Keep the composited SVG alternative on lightweight devices.
 if((table.flat||!window.CanvasRenderingContext2D)&&arcade&&!reducedFX?.matches&&!document.hidden&&!shot.dismissed&&s.winner==null&&!panel.open&&
   (extinguish||[1,2,3,5,7].includes(run.count))){
  const origin=timeline(shot).reel??s.balls[shot.base.cue||0];
  stopLight=runLight(window,run.count,$(run.owner?'right':'left'),table.cueOffset,origin,slowEvents)
 }
 const badge=$('runBadge');
 badge.hidden=(!change.comeback&&run.count<2)||!arcade||reducedFX?.matches||document.hidden;
 badge.toggleAttribute('data-comeback',change.comeback);
 if(badge.hidden)return change;
 const name=players()[run.owner].slice(0,8);
 badge.textContent=change.comeback?name+' 역전 · '+s.points[run.owner]+' 대 '+s.points[1-run.owner]:name+' · '+run.count+'연속 득점';
 if(change.comeback){
  const score=$(run.owner?'right':'left');
  score.animate?.([{color:'#fff',textShadow:'0 0 9px #ffd76a'},{color:'#ffe1a2',textShadow:'none'}],{duration:slowEvents?1850:950})
 }
 badge.dataset.tier=String(run.tier);
 badge.animate?.([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:slowEvents?1100:620});
 if((change.comeback||run.count===run.tier&&run.tier>=3)&&!shot.cheered){
  shot.cheered=true;cheer('applause',1)
 }
 return change
}
function clearReaction(){bell.stop();stopReward?.();stopReward=null;stopSeats?.();stopSeats=null;cancelReaction?.();cancelReaction=null;birdPlayer.stop()}
const book=$('sceneBook');
let album=null;
function updateBook(){
 book.hidden=!!host?.online||!!host?.watching;
 if(book.hidden)return;
 if(!album){
  let storage;try{storage=localStorage}catch{}
  album=sceneAlbum(storage)
 }
 showAlbum(book,album,book.open)
}
book.ontoggle=()=>{if(book.open&&panel.open)updateBook()};
function collectScene(id){
 if(custom)return;
 if(!arcade||reducedFX?.matches||document.hidden||host?.online||host?.watching)return;
 if(!album)updateBook();
 if(album?.discover(id)&&panel.open)showAlbum(book,album,book.open)
}
function reactToShot(shot){
 if(!shot||shot.replay||shot.demo||guided||shot.base.online)return;
 if(!mission&&victoryApplause(shot,s)){
  shot.cheered=true;cheer('applause',1)
 }
 const change=showRun(shot),data=timeline(shot);
 if(!mission&&shot.base.carom&&source?.target===10){
  cuts=scoringCuts(cuts,shot,s,data.reel);
  if(cuts.length===10)updateFinalReel()
 }
 const award=lastAward=mission?null:commend(shot,s,data,run,change);
 if(!mission&&s.winner!=null)showDecider(shot,award);
 const allowed=arcade&&!reducedFX?.matches&&!document.hidden&&!shot.advised&&!shot.dismissed;
 const rejected=data.pockets?.some(p=>p.kind==='reject');
 const hard=!!award?.skill&&award.skill.kind!=='clover';
 const role=mission?null:stands(shot,s,{target:source?.target,comeback:change?.comeback,run:run?.count,hard,rejected,featured:!!data.accent});
 // A pocket scratch gets a single cutaway. The rare ghost can take the
 // same slot, never stack with a player or slip past a recent gesture.
 const canCut=!reactionsOn||s.winner!=null||role==='tease'||!pocketedWhite(shot);
 const effect=comic(shot,shot.base.carom?[]:targets(shot.base),allowed&&!data.accent&&canCut,{
  after:mission?null:s,reject:rejected
 });
 if(!effect){
  if(allowed&&(award||role)){
   clearReaction();
   if(award){
    if(award.gap!=null&&!shot.cheered&&!award.final)
     cheer(award.gap?'surprise':'applause',.38+.54/(1+award.gap));
    // A full-length pocket cameo already played on this tape. Keep its
    // discovery and replay, but do not stage a second trick over it.
    const featured=['ufo','chick','meteor'].includes(data.accent)&&award.kind===award.skill?.kind;
    const presentation=featured?(award.first?{...award,kind:'first'}:null):award;
    if(presentation&&(!stopLight||presentation.final))stopReward=playAward(stageView(award.final),presentation,table.cueOffset,slowEvents,table.flat)
   }
   if(role&&(reactionsOn||s.winner!=null))seatReaction(role,award?.ovation?{ovation:true}:undefined)
  }
  return
 }
 clearReaction();
 leaveCrowd();
 if(enabled)library.warm('comic');
 const avoid=screenBalls();
 const corners=[];
 if(effect.birds===3&&table.cueOffset){
  for(const x of [26.6,-26.6])for(const z of [-51.4,51.4]){
   const [u,v]=table.cueOffset({x,z});
   corners.push({x:innerWidth*(.5+u*.01),y:innerHeight*(.5+v*.01)})
  }
 }
 cancelReaction=playComic(effect,document.defaultView,(name,pan)=>{
  if(name!=='bow')return reactionSound(name==='boo'?'ghost':name,pan)
 },{relaxed:slowEvents,level:Math.max(0,level),avoid,corners,light:table.flat,onShown:shot.byPlayer&&!host?.watching?collectScene:null});
}
addEventListener('pointerdown',clearReaction,true);
addEventListener('keydown',clearReaction,true);
addEventListener('pagehide',clearReaction);
addEventListener('wheel',clearReaction,{passive:true,capture:true});
function resetMatchReactions(){
 commend=awardSequence();lastAward=null;
 comic=comicSequence();stands=highlightReactions();
 clearLight();cuts=[];reelButton=null;finalStage=null;run=null;lastLeader=null;$('runBadge').hidden=true
}
let matchup=null,ladder;
function opponents(){
 if(!ladder){
  let storage;try{storage=localStorage}catch{}
  ladder=makeMatchup(storage)
 }
 return ladder
}
function showMatchup(){
 const card=$('matchup');
 if(!host&&!tour&&!mission)$('new').textContent='새 경기';
 card.hidden=!!(host||review||tour||mission)||$('level').value!=='adaptive';
 if(card.hidden)return;
 const rule=+$('kind').value,next=opponents().preview(rule);
 if(!next){card.hidden=true;return}
 const changed=matchup?.rule===rule&&s.winner!=null&&matchup.level!==next.level;
 $('new').textContent=next.name+((next.name.charCodeAt(next.name.length-1)-0xac00)%28?'과':'와')+' 대결';
 const intro=changed?(next.level>matchup.level?'단계 상승':'난이도 조정'):rule+'볼 · 다음 상대';
 card.style.setProperty('--face',next.level*25+'%');
 card.querySelector('strong').textContent=intro+' · '+next.name+' ('+next.rank+')';
 card.querySelector('span').textContent=(changed?'다음 경기부터 적용돼요.':next.hint)+(next.saved?'':' 이 창에서만 유지됩니다.')
}
$('kind').onchange=$('level').onchange=showMatchup;
function start(retry=false){
 if(output)resetPlayback();
 aimSince=null;clearReaction();if(!retry)resetMatchReactions();
 guided=false;
 crowdPlayer.stop();
 if(!retry){attempt=0;previous=null;showTrail=false}
 hudKey="";summary="";lastFrame=null;intervals=[];interrupted=false;
 if(host){sync();return}
 matchup=!tour&&!mission&&$('level').value==='adaptive'?opponents().begin(+$('kind').value):null;
 level=tour?tour.begin():mission?-1:matchup?.level??+$('level').value;
 document.body.classList.toggle('touring',!!(tour||matchup));
 if(tour||matchup)document.body.style.setProperty('--portrait',level*25+'%');
 s=mission?missionRack(missionIndex):rack(tour?9:+$('kind').value);
 if(!mission)s.bankV=2;
 clip=last=null;aiAt=0;note='';missionWon=false;aim();invite(retry);
 if(special||custom){
  $('strength').disabled=!!lockedPower();
  $('strength').value=String(lockedPower()||30);
  powerLabel()
 }
}
$('kind').value=new URLSearchParams(location.search).get('rule')==='9'?'9':'8';
const selectedLevel=new URLSearchParams(location.search).get('level');
if(!host&&!mission&&!tour&&['-1','0','1','2','3','4','adaptive'].includes(selectedLevel))$('level').value=selectedLevel;
start();
joinAudio();showListening();
function strokeCount(){return round.total+(missionWon?0:attempt)}
function players(){
 if(review)return ['복기','연습'];
 if(custom)return ['한 수',attempt?attempt+'번째':'연습'];
 if(round)return [(missionIndex+1)+'/'+missionStages.length,strokeCount()+'타'];
 if(mission&&daily)return ['오늘의 샷',best[0]?'최고 '+best[0]+'회':'기록 없음'];
 return tour||matchup?['나',tour?.name??matchup.name]:mission?['도전 '+(missionIndex+1)+'/'+missionStages.length,'성공 '+cleared]:host?host.names:level<0?['1P','2P']:['나','컴퓨터']}
function label(){return round?'최소 타수':tour?'9볼 '+(level+1)+'/5':mission?'샷 미션':s.carom?host.kind==='carom4'?'4구':'3쿠션':s.rule+'볼'}
function hud(){
 const names=players();
 names.forEach((name,i)=>{
  const el=$(i?'right':'left');el.className=i===s.turn?'on':'';
  el.textContent=name;const sub=document.createElement('small');
  sub.textContent=review?'':mission?(i===0?missionStages[missionIndex].title:round?.best?'최고 '+round.best+'타':''):s.carom?source.score[i?'p2':'p1']+' / '+source.target:s.team[i]?[null,'단색','줄무늬'][s.team[i]]:i===s.turn?'차례':'';
  el.append(sub)
 });
 $('rule').textContent=host?.watching?'관전 중':label();
 const compact=innerHeight<=540&&innerWidth>innerHeight;
 const block=ready()&&!moving?bridgeAt(force||1):null;
 showObstruction(block);
 const status=moving?readout:block?obstructionText(block,compact):pullHint?pullHint:ready()&&now()<until&&(note.includes('두께')||note==='쿠션 방향')?note:clip?.reel?.jump?'점프 샷 · 측면':clip?.series?(clip.cut+1)+'/10 · 연속 득점':clip?.reel?(clip.reel.flight?['1/3 · 점프 측면','2/3 · 착지','3/3 · 위에서']:['1/3 · 추적','2/3 · 측면','3/3 · 위에서'])[clip.cut]:clip?.demo?clip.demo:clip?.focus&&clip.held?clip.focus.label:clip?.replay?'슬로 모션':clip||host?.anim()?(compact?'샷 진행 중':'공이 움직이고 있어요'):s.winner!==null?(mission?(missionWon?'미션 성공':'다시 도전'):'경기 종료'):host?.message()||(!ready()?names[s.turn]+' 차례':now()<until?note:s.hand&&s.shots?(compact?'흰 공 배치':'흰 공을 끌어 위치를 정하세요'):table.eye()?'좌우로 끌어 조준':mission?(compact?missionStages[missionIndex].title:missionStages[missionIndex].hint):!s.shots?(compact?'공을 겨냥하세요':'공을 겨냥하고 힘을 조절하세요'):s.rule===9?targets(s)[0]+'번 공부터 맞히세요':'화면을 눌러 조준');
 const message=review&&!moving&&!clip&&!pullHint&&!block?(review.result?'메뉴에서 다시 치기 또는 경기 복귀':'복기 · 점수에 반영되지 않아요'):status;
 if($('msg').textContent!==message)$('msg').textContent=message;
 for(const el of [power,$('spin'),$('minus'),$('plus')])el.disabled=!ready();
 $('replay').disabled=(!last&&!clip?.replay)||(!ready()&&!clip?.replay&&s.winner===null);
 $('replay').textContent=clip?.replay?'다시 보기 종료':'다시 보기';$('new').disabled=review?!!clip:!!clip?.demo||!!host&&!ready()||!!round&&!!clip;
}
function arrange(shot){
 $('runBadge').hidden=true;
 shot.lottery=shot.demo||quiet||followed||!arcade||reducedFX?.matches?1:Math.random();
 // Use the result already computed by the host, or the exact same
 // mission and turn tests used at the end of a standalone shot.
 if(!shot.world)shot.scored=mission?missionCleared(shot,missionIndex):scoringRun(null,shot).count>0;
 shot.winning=mission?undefined:winningBall(shot);
 if(!table.flat&&arcade&&!reducedFX?.matches)shot.relaxed=slowEvents;
 if(shot.scored&&shot.contact?.[2]>=12&&!mission&&!shot.base.online)shot.lottery=1;
 const choice=timeline(shot);
 if(shot.base.carom&&!shot.won&&arcade&&!reducedFX?.matches&&!table.flat)shot.pass=closePass(shot);
 if(arcade&&!reducedFX?.matches&&!table.flat)shot.scene=chooseScene(shot,choice,shot.pass);
 // Leave five complete shots between draws. Guaranteed scoring effects
 // still use the actual result and never depend on the lottery.
 quiet=choice.accent||followed?5:Math.max(0,quiet-1);
 return shot
}
function hit(p,requested=now()){
 if(lockedPower())p=lockedPower()/100;
 bell.stop();
 // Validate at the last common boundary, including keyboard, touch, hints
 // and a possible turn or placement change since the power dialog opened.
 const computer=!review&&!host&&s.turn&&level>=0;
 if(computer)spin(...computerBridge(s,angle,[side,top,lift],p));
 const blocked=bridgeAt(p);
 if(blocked){
  pull.stop(true);winding(0);cancelPreparation();dirty=true;hudKey='';
  if(!computer)toast(obstructionText(blocked,true));
  return
 }
 pressure(false);
 if(!computer&&deciding())crowdPlayer.stop();
 if(!computer)clearReaction();
 thinking=aimSince===null?0:Math.max(0,requested-aimSince);aimSince=null;
 if(primed&&p>.045)pull.finish();else pull.stop();
 primed=false;maxLatched=false;
 if(note.includes('두께')||note==='쿠션 방향')until=0;
 const a=angle;contact=[side,top,lift];lastAim=a;lastStriker=p;
 const localStroke=(!!review||!host&&(!s.turn||level<0))&&haptics;
 if(review){
  const shot=reviewTape(s,a,p,side,top,lift);
  if(!shot)return;
  last={...shot,base:s,world:!!host,byPlayer:false,direction:a,power:p,contact,lottery:1};
  clip={...last,start:requested+strokeMS,event:0,localStroke,practice:true};
  spin(0,0,0);dirty=true;return
 }
 const row=!computer&&shotArchive()?snapshot(s,archiveKind,a,p,contact,source):null;
 if(host&&row)pendingLocal={state:source,row};
 if(host&&!host.online)playerStroke=true;
 if(host){if(!host.hit(a,p,side,top,cue().x,cue().z,canLift?tableStroke(p,side,top,lift):null,haptics?()=>feedback(p):null)){pendingLocal=null;pull.stop(true);playerStroke=false;toast('흰 공 위치를 다시 정하세요')}
  else {if(table.zoomLevel()>1.01)table.home()}}
 else {
  if(mission){offer=null;waitShots=Math.max(0,waitShots-1);tip.hidden=true;$('msg').hidden=false}
  const shot=preparedShot(p)??shoot(s,a,p,side,top,lift);
  if(table.zoomLevel()>1.01&&!moving)table.home()
  clearLight();last=arrange({...shot,row,base:s,thinking,advised:followed,byPlayer:!s.turn||level<0,direction:angle,power:p,contact});clip={...last,start:requested+strokeMS,event:0,localStroke};
 }
 spin(0,0,0);dirty=true
}
const crowd=$('crowd'),gallery=crowd.cloneNode(true);
gallery.id='gallery';$('guide').after(gallery);
let crowdUntil=0,crowdSpan=0,reactingTo=null;
function leaveCrowd(){
 crowdUntil=0;
 if(reactingTo)reactingTo.noticed=true;
 reactingTo=null;crowd.hidden=true
}
function fadeCrowd(){
 if(crowd.hidden)return;
 const left=crowdUntil-now();
 if(left<=0||!arcade||reducedFX?.matches||document.hidden||clip?.replay)return leaveCrowd();
 focusArt(crowd,clarity(1-left/crowdSpan),3.5)
}
addEventListener('pointerdown',leaveCrowd,true);
addEventListener('keydown',leaveCrowd,true);
document.addEventListener('visibilitychange',()=>{if(document.hidden)leaveCrowd()});
function audience(shot,t){
 // A point, a long run and the final verdict can coincide. Leave room
 // for the actual ball sounds until the host has committed the result.
 if(shot&&!mission&&winningStroke(shot)){
  crowd.hidden=true;return
 }
 const r=shot&&timeline(shot).reel;
 if(shot.dismissed)return leaveCrowd();
 if(r&&arcade&&!reducedFX?.matches&&!shot.heard&&t>=r.t&&t<r.t+24){
  shot.heard=shot.cheered=true;
  const effect=timeline(shot).accent;
  if(timeline(shot).pots.some(p=>p.n===0)){if(!shot.gasp)cheer('sigh')}
  else if(!shot.scored)shot.cheered=false;
  else if(['crowd','fire','meteor','lightning','ufo','chick'].includes(effect))
   cheer(effect==='crowd'||effect==='fire'?'applause':'surprise',shot.winning?1:.5);
  else if(r.count>=2)cheer('applause',r.count>=3?1:.82)
  else shot.cheered=false
 }
 const mood=arcade&&!reducedFX?.matches&&r?audienceMood(timeline(shot),t):'';
 const say=mood==='sigh'?'아깝다…':mood?r.title:'';
 if(!say||shot.noticed)return fadeCrowd();
 // The physical tape often ends a few frames after the deciding event.
 // Continue the reaction independently, without keeping the player waiting.
 shot.noticed=true;reactingTo=shot;crowdSpan=screenTime('reaction',slowEvents);crowdUntil=now()+crowdSpan;
 focusArt(crowd,0);
 crowd.dataset.mood=mood;
 if(!mission&&!shot.base.online){
  const opponent=$(shot.base.turn?'left':'right');
  opponent.animate?.([{transform:'translateY(0)'},{transform:mood==='sigh'?'rotate(-5deg)':'translateY(-3px)'},{transform:'translateY(0)'}],{duration:shot.relaxed?1350:460,easing:'ease-out'})
 }
 crowd.querySelector('span').textContent=say;crowd.hidden=false
}
function duration(shot){
 if(shot.series)return shot.series.at(-1).end;
 if(shot.reel?.jump)return shot.reel.finish-shot.reel.begin;
 if(shot.reel)return 3*(shot.reel.finish-shot.reel.begin);
 if(shot.dismissed)return shot.frames.length;
 if(reducedFX?.matches||!arcade){
  const pots=timeline(shot).pots;
  return pots.reduce((end,p)=>Math.max(end,Math.ceil(p.t+(reducedFX?.matches?8:p.duration))),shot.frames.length)
 }
 const end=timeline(shot).end;
 return showDirector(shot)?sceneEnd(end,shot.scene):end
}
// At the burst frame a normal ball has dropped almost half its height.
// Use tape time even with a slow camera. Coalesce close pockets and do
// not catch up old pulses after a tab switch or a missed animation.
function pocketFeedback(shot,pots,t){
 if(!haptics||!shot.byPlayer||shot.replay||shot.demo||shot.practice||shot.dismissed||
    shot.paused!=null||shot.base.online||host?.online||host?.watching||document.hidden)return;
 for(const p of pots){
  if(p.trick==='void'||p.trick==='ufo')continue;
  const drop=p.t+(p.trick?p.length*.17:p.duration*.68);
  if(t<drop||t-drop>=5||drop<=(shot.lastPocketPulse??-Infinity)+8)continue;
  shot.lastPocketPulse=drop;
  feedback(.18);
  break
 }
}
function sceneSound(shot,t){
 if(shot.paused!=null||!showDirector(shot))return;
 const {kind,t:at}=shot.scene,age=t-at;
 if(!shot.hush&&age>=-13&&age<0&&directorMix(shot.scene,t)>0){
  shot.hush=true;
  if(kind==='reject')cheer('surprise',.35);
  else crowdPlayer.stop()
 }
 if(!shot.landed&&age>=0&&age<5){
  shot.landed=true;
  if(kind==='reject')crowdPlayer.stop()
 }
 const delay=kind==='gap'?(shot.relaxed?4:2):kind==='hang'?(shot.relaxed?25:8):kind==='reject'?(shot.relaxed?12:5):0;
 if(delay&&!shot.gasp&&age>=delay&&age<delay+10){
  shot.gasp=true;cheer('sigh',kind==='reject'?.28:.66)
 }
}

const fx=$('flair');
function showFx(){
 fx.disabled=!!reducedFX?.matches;
 $('openingFilm').disabled=!arcade||fx.disabled||!!clip;
 if(reelButton)updateFinalReel();
 if(reviewingResult&&fx.disabled||(clip?.series||clip?.reel?.jump)&&(!arcade||fx.disabled))$('replay').click();
 const decider=finalStage?.querySelector?.('[data-decider]');
 if(decider)decider.style.display=fx.disabled?'none':'block';
 sideline.disabled=directorToggle.disabled=paceToggle.disabled=!arcade||fx.disabled;
 document.body.classList.toggle('venueFx',arcade&&!fx.disabled);
 if(!arcade||fx.disabled){bell.stop();clicker.stop();clearLight();winding(0);pull.stop(true);precision.classList.remove('maximum');power.classList.remove('maximum');crowdPlayer.stop();clearReaction();$('runBadge').hidden=true}
 fx.textContent=fx.disabled?'동작 줄이기 적용 중':arcade?'특수 효과 켜짐':'특수 효과 꺼짐';
 fx.setAttribute('aria-pressed',String(arcade&&!fx.disabled));dirty=true;if(panel.open){highlights();listShots()}
}
fx.onclick=()=>{
 arcade=!arcade;showFx();
 try{localStorage.setItem('ojjuda.billiards.arcade',arcade?'1':'0')}catch{}
};
reducedFX?.addEventListener?.('change',showFx);showFx();
let curtain=null,arrivalProgress=null,waitingForMovie=false;
let finale=null;
function finishMatch(parent){
 if(!window.matchMedia||reducedFX?.matches||!arcade||host?.online||host?.watching||document.hidden||
    !last||last.dismissed||last.demo||last.replay||review)return;
 // The host publishes the settled state just before its next paint.
 if(host)sync();
 const card=finalCard({winner:s.winner,mission,names:players(),points:s.points,shots:s.shots,
  rule:label(),hall:venue.selectedOptions[0]?.textContent});
 if(!card)return;
 curtain?.();document.body.classList.add('arrival');
 const fly=autoCamera&&!choseView&&!table.flat&&!table.manual?.();
 finale=finalLayer(parent,card,slowEvents,fly,skipped=>{
  if(skipped)clearReaction();
  document.body.classList.remove('arrival');curtain=finale=null;dirty=true
 });
 curtain=finale.stop;dirty=true
}
// The original portrait film remains available on explicit request.
function portrait(parent){
 if(!window.matchMedia||reducedFX?.matches||!arcade||mission||host?.online||host?.watching)return;
 const doc=parent.ownerDocument,film=doc.createElement('video');
 if(!film.canPlayType?.('video/mp4'))return;
 curtain?.();
 const layer=doc.createElement('button');
 layer.type='button';layer.setAttribute('aria-label','연출 건너뛰기');
 layer.style.cssText='position:fixed;inset:0;width:100vw;height:100dvh;z-index:9999;display:block;border:none;margin:0;padding:0;background:linear-gradient(#061621ab,#031418cf),url(/games/billiards/seoul-night.webp) center/cover #061621;overflow:hidden;border-radius:0;touch-action:manipulation';
 film.id='introFilm';film.muted=true;film.playsInline=true;
 film.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transform:translateZ(0);pointer-events:none';
 const skip=doc.createElement('span');skip.textContent='건너뛰기  ›';
 skip.style.cssText='position:absolute;right:16px;bottom:max(16px,env(safe-area-inset-bottom));color:#fff;font:600 13px system-ui;border:1px solid #fff5;border-radius:30px;padding:9px 14px;background:#06161cb0';
 const matte=doc.createElement('span');
 matte.style.cssText='will-change:opacity;position:absolute;inset:0;overflow:hidden;pointer-events:none';
 matte.style.background=layer.style.background;layer.style.background='transparent';
 matte.append(film);layer.append(matte,skip);parent.append(layer);
 let raf,timeout,flightStart=null,previousStamp=null,slow=false,pullback=null;
 const finish=()=>{
  if(curtain!==finish)return;
  curtain=null;arrivalProgress=null;waitingForMovie=false;dirty=true;
  pullback?.cancel();layer.remove();cancelAnimationFrame(raf);clearTimeout(timeout);
  film.onended=film.onerror=film.onplaying=null;
  film.pause();film.removeAttribute('src');film.load();
  document.body.classList.remove('arrival');
  doc.removeEventListener('keydown',key,true)
 };
 const leaveIntro=()=>{
  if(curtain!==finish)return;
  try{sessionStorage.setItem(seenKey,'1')}catch{}
  finish()
 };
 const key=e=>{e.preventDefault();e.stopImmediatePropagation();leaveIntro()};
 curtain=finish;layer.onclick=leaveIntro;
 doc.addEventListener('keydown',key,true);
 film.onerror=finish;
 // Start the loading deadline after the first WebGL paint, which may block the main thread.
 let paintsLeft=2,started=false;
 timeout=setTimeout(finish,12000);
 waitingForMovie=true;
 film.onplaying=()=>{
  if(started)return;
  started=true;waitingForMovie=false;dirty=true;
  paintsLeft=0;
  clearTimeout(timeout);timeout=setTimeout(finish,18500)
 };
 const step=stamp=>{
  if(document.hidden||reducedFX?.matches||!layer.isConnected||clip||host?.anim()||panel.open)return finish();
  if(paintsLeft>0&&--paintsLeft===0){
   paintsLeft=0;clearTimeout(timeout);
   timeout=setTimeout(finish,4000)
  }
  if(previousStamp!==null&&stamp-previousStamp>150&&film.currentTime>0&&flightStart===null)slow=true;
  previousStamp=stamp;
  const left=film.ended?0:film.duration-film.currentTime;
  if(Number.isFinite(left)&&left<.866667){
   const u=Math.max(0,left/.866667),alpha=u*u*(3-2*u);
   matte.style.opacity=String(alpha);
   if(flightStart===null){
    flightStart=stamp-(.866667-left)*1000;
    // Keep the actual table on screen if the GPU can't draw a camera move in time.
    if(slow&&table.cueOffset&&canvas.animate){
     const [x,y]=table.cueOffset(s.balls[s.cue||0]);
     pullback=canvas.animate([
      {transform:'scale(2.4) translate('+(-x)+'%,'+(-y)+'%)'},
      {transform:'scale(1) translate(0%,0%)'}
     ],{duration:arrivalMs,easing:'cubic-bezier(.36,0,.22,1)',fill:'both'});
     pullback.currentTime=stamp-flightStart
    }
   }
  }
  if(flightStart!==null){
   const u=Math.min(1,(stamp-flightStart)/arrivalMs);
   if(!pullback){
    arrivalProgress=u*u*u*(10+u*(6*u-15));
    dirty=true
   }
   if(u>=1)return leaveIntro()
  }
  raf=requestAnimationFrame(step)
 };
 document.body.classList.add('arrival');
 film.src=movieURL;
 raf=requestAnimationFrame(step);
 film.play().catch(finish)
}
host?.registerFinal?.(root=>{
 finalStage=root;updateFinalReel();
 if(s?.winner!=null&&last&&last.base.shots+1===s.shots)showDecider(last,lastAward);
 finishMatch(root)});
let welcome=null;
const againKey='ojjuda.billiards.repeat';
function beginWalk(again=false){
 if(!window.matchMedia||mission||s.online||host?.watching||host?.online)return;
 if(host)try{
  const previous=JSON.parse(sessionStorage.getItem(againKey)||'null');
  sessionStorage.removeItem(againKey);
  if(previous?.game===host.kind&&Date.now()-previous.time<15000)again=true
 }catch{}
 const choice=welcomePlan({mode:openingMode,again,seen:seenIntro,hidden:document.hidden,
  mission,watching:host?.watching,online:s.online,reduced:reducedFX?.matches,enabled:arcade});
 if(!choice||s.shots||s.winner!=null||clip||host?.anim()||host?.ai())return;
 curtain?.();
 const timeline=program(choice==='short',slowEvents,!!table.flat);
 const art=new Image();
 art.decoding='async';art.src='./seoul-player.webp?v=1';
 const final=tour?.index===4;
 const info={rival:tour?.index??matchup?.level,rule:label(),place:halls[hallKey(venue.value)].name,final,names:players(),turn:s.turn,carom:s.carom};
 const before=s,prior=document.activeElement;
 function finish(){
  if(curtain!==finish)return;
  curtain=welcome=null;prepareDesktopAudio();
  title.end();jingle.stop();dirty=true;hudKey='';
  if(prior?.isConnected&&prior!==document.body&&!panel.open)prior.focus?.({preventScroll:true});
  if(openingMode!=='1')seenIntro=true;
  try{sessionStorage.setItem(seenKey,'1')}catch{}
 }
 const title=welcomeLayer(document,info,finish),jingle=windBell();
 let stamp,sign;
 function update(time){
  if(s!==before||!arcade||reducedFX?.matches||document.hidden||panel.open||host?.anim()||host?.ai()||clip){finish();return}
  stamp??=time;
  const cut=timeline.frame(time-stamp);
  if(!cut){finish();return}
  title.paint(cut);
  // Only use an already unlocked local mixer. Never resume audio on entry.
  const cue=cut.name==='tip'&&cut.u>.22&&cut.u<.76?'chalk'+Math.floor(cut.u*5):null;
  if(cue&&cue!==sign&&enabled&&output&&bufferFor){
   sign=cue;jingle.ring(audio,output,bufferFor,0,cue)
  }
  return showcase(s,cut,art,final)
 }
 curtain=finish;welcome=update;dirty=true
}
$('openingFilm').hidden=!!(mission||host?.watching||host?.online);
$('openingFilm').onclick=()=>{
 if(mission||host?.online||host?.watching||clip||host?.anim()||!arcade||reducedFX?.matches)return;
 panel.close();portrait(document.body)
};
beginWalk();
function resetPlayback(){
 silence();syncVolume()
}
function replayRate(shot){return shot.reel?.jump ? .009 : .03}
// A stalled display can jump past the cursor's six-frame audio window.
// Keep a local full replay on its last visible frame through that gap.
// Read elapsed tape time so pause and tab restoration are already excluded.
function replayTime(shot,time){
 const rate=replayRate(shot);
 let raw=Math.max(shot.seekAt??0,((shot.paused??time)-shot.start)*rate);
 if(shot.base?.online||host?.online||host?.watching||shot.reel||shot.demo)return raw;
 // Start full local replays at contact even if closing the menu costs
 // less than six frames. Later stalls still advance one visible sample.
 const first=shot.replay&&shot.lastTape==null&&shot.seekAt==null;
 const previous=shot.seekAt??shot.lastTape??0;
 // A queued animation frame may predate the resume click. Only a seek
 // is allowed to rewind the tape and reset the contact cursor.
 if(shot.replay&&shot.seekAt==null)raw=Math.max(previous,raw);
 if(raw-previous>=6||first&&raw>0){
  const next=previous+(shot.lastTape==null||shot.seekAt!=null?0:1);
  const lost=(raw-next)/rate;
  shot.start+=lost;
  if(breakCue?.frames===shot.frames)breakCue.at+=lost/1000;
  raw=next
 }
 shot.lastTape=raw;
 return raw
}
function replayPosition(reel,index,series){
 if(series){
  const cut=series.findIndex(part=>index<part.end);
  if(cut<0)return {cut:series.length-1,sample:series.at(-1).reel.finish};
  return {cut,sample:series[cut].reel.begin+index-(series[cut-1]?.end??0)}
 }
 if(!reel)return {cut:0,sample:index};
 if(reel.jump)return {cut:0,sample:reel.begin+index};
 const span=reel.finish-reel.begin;
 return {cut:Math.min(2,Math.floor(index/span)),sample:reel.begin+index%span}
}
const breakVoices=new Set();
// A 5 ms gap can straddle two refreshes. Schedule the paired cushion
// on the audio clock as soon as the hit arrives. The replay cursor still
// advances at visual time, so a seek between contacts hears the rail.
function tableContact(shot,type,v,e,planned,through){
 const {events,frames,base,world}=shot;
 if(e&&queuedRail?.pending.delete(e))return true;
 // A 30 Hz refresh can cross the second impact before the next
 // lookahead. Keep only the short remainder on an advancing clock.
 let cameraFloor=0;
 if(queuedRail?.scene&&queuedRail.target===e){
  const plan=queuedRail,now=audio.currentTime;
  if(shot.scene===plan.scene&&showDirector(shot)&&shot.paused==null&&
     plan.when-now<=.034&&now>plan.start)cameraFloor=plan.when;
  queuedRail=null
 }
 // A stalled audio clock can leave the first cushion ahead of the
 // cursor. A returning ball must not sound before that cushion.
 const same=!!queuedRail&&queuedRail.events===events;
 const bank=same&&!world&&base.bankV===2&&!base.online;
 let floor=cameraFloor;
 if(bank&&e&&(type==='hit'||type==='rail')){
  const now=audio.currentTime;
  if(queuedRail.target===e){
   // While the device is starting, recover as much of the physical
   // interval as we can, holding the rail at most 25 ms after its
   // frame. Once the clock catches up, keep normal playback timing.
   const cold=queuedRail.start<.04;
   const limit=cold?Math.max(now+.008,queuedRail.start+.025):queuedRail.start+.016;
   floor=Math.min(queuedRail.when,limit)
  }else if(queuedRail.until!=null)floor=queuedRail.until+.004
 }else if(same&&(base.carom&&type==='rail'||e?.hitTime!=null||e?.railTurn?.returnRail||e?.railTurn?.inRun||e?.railTurn?.triple))floor=queuedRail.until||0;
 // A reserved ball hit is consumed before the later cushion is due.
 const reservedHit=same&&queuedRail.target&&e===events[0]&&breakVoices.has(e);
 if(queuedRail&&(!same||!queuedRail.pending.size&&!reservedHit))queuedRail=null;
 // The live path consumes its reservation in liveContacts. A replay
 // reaches this same event through the cursor instead.
 if(!world&&base.shots>0&&type==='hit'&&breakVoices.delete(e))return true;
 if(world&&e?.railTurn?.normalSpeed)v=e.railTurn.normalSpeed/10;
 const at=e?contactPoint(base,frames,e,world):base.balls[base.cue||0];
 // A slower break spreads the selected hits over several solver ticks.
 // Keep the physical intervals in addition to the mixer's attack spacing.
 // Without a cue clock, start only after the first visible contact.
 if(type==='hit'&&!base.online&&!base.carom&&base.shots===0&&e&&e.bankTime==null&&
    (world||!mission&&(base.rule===8||base.rule===9))){
  if(breakVoices.delete(e))return true;
  const late=!world&&planned==null&&through!=null&&base.bankV===2&&
   !shot.demo&&!shot.reel&&!shot.practice&&!host?.online&&!host?.watching;
  if(e===events[0]&&(world||planned!=null||late)){
   breakVoices.clear();
   // Embedded shots count 600 ticks per second. Both standalone racks store seconds.
   const stamp=hit=>world?hit.s:hit.t;
   const limit=planned==null&&!late?0:world?25:.042;
   const group=[];
   for(const hit of events){
    if((world?hit.t:hit.type)!=='hit'||hit.bankTime!=null||!Number.isFinite(stamp(hit))||
       stamp(hit)<stamp(e)||stamp(hit)-stamp(e)>limit)break;
    if(audibleHit(events,hit))group.push(hit);
    if(group.length===8)break
   }
   if(group.length===8){
    // A refresh can split the rack a millisecond after its first hit.
    // Reserve a short tail on the same clock. Leave slower spreads on
    // the cursor, and never reserve a future hit without a free voice.
    const tick=(world?1/600:1)*(shot.replay&&(planned!=null||late) ? .06/replayRate(shot) : 1);
    if(late&&group[7].t>through/60&&(
       shot.paused!=null||through+1e-9<e.t*60||(group[7].t-through/60)*tick>.012||
       !contacts.admits('hit',7)))return sound(type,v,at,e,events);
    // A camera slowdown can begin between the first and last contact.
    const end=world?group[7].s/10:group[7].t*60;
    if((planned!=null||late)&&shot.scene?.rate&&showDirector(shot)&&
       cameraTime(end,shot.scene,!!shot.replay,true)!==end)
     return late?sound(type,v,at,e,events):false;
    const batch=[],offsets=[0];
    const accepted=sound(type,v,at,e,events,batch);
    if(!batch.length)return accepted;
    for(const hit of group.slice(1)){
     const point=contactPoint(base,frames,hit,world);
     const index=batch.length;
     if(sound(type,world?hit.v/10:hit.v,point,hit,events,batch))breakVoices.add(hit);
     if(batch.length>index)offsets.push((stamp(hit)-stamp(e))*tick)
    }
    // Reserve four render blocks for the break only when
    // multiple voices actually survived the limit.
    const safe=audio.currentTime+(batch.length>1?Math.min(.012,512/audio.sampleRate):0);
    const clock=Math.max(safe,planned??0);
    if(shot.replay&&!world&&!shot.demo&&!shot.reel&&!shot.practice&&base.bankV===2&&
       !host?.watching&&!host?.online){
     const items=batch.map((start,i)=>({hit:start.hit,tap:watchHit(start),when:clock+offsets[i]+start.delay}));
     replayRack={shot,events,items,cut:shot.cut,end}
    }
    if(planned!=null)breakVoices.add(e);
    for(let i=0;i<batch.length;i++)try{batch[i](clock+offsets[i])}catch{}
    return true
   }
  }
 }
 if(planned!=null)return false;
 // A corner can return the cue into the adjacent cushion between two
 // refreshes. Keep consecutive carom taps on one clock, including ties
 // from different balls. Never look ahead across another kind of event.
 let rails;
 const shared=world&&!base.carom&&e?.railTurn&&frames?.[Math.floor(e.railTurn.t)]?.railBySlot;
 const corner=world&&!base.carom&&e?.railTurn?.paired;
 const run=world&&!base.carom&&e?.railTurn?.run;
 const triple=world&&!base.carom&&e?.railTurn?.triple;
 const follow=world&&!base.carom&&e?.railTurn?.followHit;
 // Local jump tapes use 600 Hz ticks, except that a measured rail
 // can sit between ticks. Use the same crossing as the host and replay.
 if(world&&!base.online&&shot.contact?.[2]>0&&(type==='land'||type==='rail'||type==='hit')&&
    !shot.reel&&!shot.demo&&shot.paused==null&&!host?.online&&!host?.watching){
  const i=events.indexOf(e),next=events[i+1];
  const stamp=v=>v.bankTime??v.railTurn?.t??v.pocketTime??v.hitTime??v.s/10;
  const hit=type==='hit'?e:next?.t==='hit'?next:null;
  // Only an isolated lead hit can share the cloth clock. Leave rack
  // clusters and measured bank sequences on their dedicated clocks.
  if(i>=0&&next?.v>0&&(type==='land'?next.t==='cush'||next.t==='hit':next.t==='land')&&
     (!hit||hit.hitTime==null&&hitOrder(events,hit)===0)&&
     e.bankTime==null&&next.bankTime==null&&stamp(next)<=frames.length&&
     (!events[i-1]||stamp(e)-stamp(events[i-1])>=2.1)&&
     (!events[i+2]||stamp(events[i+2])-stamp(next)>=2.1)){
   const delta=stamp(next)-stamp(e);
   if(delta>0&&delta<=1+1e-9&&contacts.admits(next.t==='cush'?'rail':next.t,1)){
    const scene=shot.scene&&showDirector(shot)?shot.scene:null;
    const clock=v=>scene?cameraTime(stamp(v),scene,!!shot.replay,true):stamp(v);
    const offset=(clock(next)-clock(e))/(shot.replay?1000*replayRate(shot):60);
    if(offset>0&&offset<=(scene?.rate ? .037 : .034))rails=[{event:next,offset,returnHit:next===hit,mixed:true}];
    else if(scene?.rate&&offset>.037&&offset<=.067&&!floor)
     return deferContact(shot,type,v,at,e,next,scene,offset)
   }
  }
 }
 if(!rails&&world&&!base.online&&type==='rail'&&(base.carom||shared||corner||follow||triple||run)&&e?.t==='cush'&&!shot.reel&&!shot.demo){
  const index=events.indexOf(e);
  const scene=shot.scene&&showDirector(shot)?shot.scene:null;
  const clock=t=>scene?cameraTime(t,scene,!!shot.replay,true):t;
  const fps=shot.replay?1000*replayRate(shot):60;
  for(let i=index+1;index>=0&&i<events.length&&i<=index+7;i++){
   const next=events[i];
   if(run){
    // Only queue a whole run when it fits the local audio lead.
    // At half speed keep the cursor in charge of longer sequences.
    const end=events[index+run-1],after=events[index+run];
    if(end&&!host?.online&&!host?.watching&&(!after||after.s-end.s>=20)){
     const group=[];
     for(const v of events.slice(index+1,index+run)){
      const hit=v.t==='hit',t=hit?v.hitTime:v.railTurn?.t;
      if(t==null||!hit&&!v.railTurn?.inRun||hit&&!audibleHit(events,v)||!(v.v>0))break;
      const offset=(clock(t)-clock(e.railTurn.t))/fps;
      if(!(offset>0&&offset<=.034&&offset>=(group.at(-1)?.offset??0)))break;
      group.push({event:v,offset,returnHit:hit})
     }
     if(group.length===run-1)rails=group
    }
    break
   }
   if(triple){
    const after=events[index+3];
    if(triple===1&&next.railTurn?.triple===2&&events[index+2]?.railTurn?.triple===3&&
       (!after||after.s-next.s>=20)&&!host?.online&&!host?.watching){
     const offset=(clock(next.railTurn.t)-clock(e.railTurn.t))/fps;
     if(offset>0&&offset<=.034)rails=[{event:next,offset},{event:events[index+2],offset}]
    }
    break
   }
   if(follow){
    // Reserve a short measured rail-hit-rail run only if the whole
    // phrase fits the audio lead and does not overlap a later event.
    const after=events[i+1],back=after?.railTurn?.returnRail;
    const final=back?after:next,later=back?events[i+2]:after;
    if(next.t==='hit'&&next.hitTime!=null&&next.v>0&&(!later||later.s-final.s>=20)&&
       audibleHit(events,next)&&!host?.online&&!host?.watching){
     const offset=(clock(next.hitTime)-clock(e.railTurn.t))/fps;
     const end=back?(clock(after.railTurn.t)-clock(e.railTurn.t))/fps:offset;
     if(offset>0&&end<=.034&&(!back||end>offset&&after.v>0)){
      rails=[{event:next,offset,returnHit:true}];
      if(back)rails.push({event:after,offset:end})
     }
    }
    break
   }
   const linked=corner&&next.railTurn?.left===e.railTurn.t;
   if(next.t!=='cush'||!(next.v>0)||next.s<e.s||!linked&&next.s-e.s>10||next.s>frames.length*10)break;
   // Pool can have several balls in motion after a break. Schedule
   // only two measured rebounds from this frame, with room for the
   // audio lead before any later hit, pot or third cushion.
   if(corner){
    const after=events[i+1];
    if(i!==index+1||next.b!==e.b||!next.railTurn?.paired||after&&after.s-next.s<20)break
   }else if(shared){
    const after=events[i+1];
    if(i!==index+1||next.b===e.b||!next.railTurn||shared[next.b]!==next.railTurn||
       shared[e.b]!==e.railTurn||after&&after.s-next.s<20)break
   }
   const offset=(clock(next.railTurn?.t??next.s/10)-clock(e.railTurn?.t??e.s/10))/fps;
   // A ten-tick corner can span slightly more than one frame after
   // correcting both contact times. At half speed allow 2 ms of
   // rounding margin for this isolated pair only.
   const limit=(corner||base.carom&&rails?.length&&next.railTurn)&&shot.replay&&!scene&&!host?.online&&!host?.watching ? .036 : .034;
   if(!(offset>=0&&offset<=limit))break;
   (rails??=[]).push({event:next,offset})
  }
 }else if(type==='hit'&&world&&!base.online&&!base.carom&&e?.hitTime!=null&&
          !shot.reel&&!shot.demo&&!host?.online&&!host?.watching){
  // A return shot can be just over the audio lead. Reserve the first
  // bank alone in that case. Its second impact still uses the cursor.
  const i=events.indexOf(e),rail=events[i+1],back=events[i+2];
  if(i>=0&&rail?.railTurn?.betweenHits&&back?.hitTime!=null){
   const scene=shot.scene&&showDirector(shot)?shot.scene:null;
   const clock=t=>scene?cameraTime(t,scene,!!shot.replay,true):t;
   const fps=shot.replay?1000*replayRate(shot):60;
   const offset=(clock(rail.railTurn.t)-clock(e.hitTime))/fps;
   const end=(clock(back.hitTime)-clock(e.hitTime))/fps;
   if(offset>0&&offset<=.034&&end>offset){
    if(end<=.034&&audibleHit(events,back))
     rails=[{event:rail,offset},{event:back,offset:end,returnHit:true}];
    else if(end-offset>=.012)rails=[{event:rail,offset}]
   }
  }
 }else if(!world&&!base.online&&!base.carom&&!shot.demo&&!shot.reel&&shot.paused==null&&
          (type==='rail'&&(e?.jaw||e?.railCentre)||(type==='hit'||type==='land')&&!frames.bank&&e?.type===type&&
           (base.bankV===2||base.missionPocket))&&!host?.online&&!host?.watching){
  // Reserve at most one measured neighbour. Preserve the dedicated
  // opening cluster, direct bank and archived tape paths.
  const i=events[shot.event-1]===e?shot.event-1:events.indexOf(e),next=events[i+1];
  if(i>=0&&next?.v>0&&next.t>e.t&&next.t-e.t<=1/60+1e-9&&next.t*60<=frames.length&&
     !(e.t-events[i-1]?.t<.035)&&!(events[i+2]?.t-next.t<.035)){
   const cushion=next.type==='rail'&&(next.jaw||next.railCentre);
   const hit=type==='hit'?e:next.type==='hit'?next:null;
   const landing=type==='land'||next.type==='land';
   const pair=cushion||type==='rail'&&(hit||landing)||hit&&landing;
   // A landing is a separate cloth transient, even if the rail falls
   // on the same refresh. Leave room for both voices before reserving.
   if(pair&&(!hit&&!landing||!frames.bank&&(base.bankV===2||base.missionPocket)&&
      (!hit||hitOrder(events,hit)===0)&&contacts.admits(next.type,1))){
    const scene=shot.scene&&showDirector(shot)?shot.scene:null;
    const clock=t=>scene?cameraTime(t*60,scene,!!shot.replay,true):t*60;
    const offset=(clock(next.t)-clock(e.t))/(shot.replay?1000*replayRate(shot):60);
    // Cover one 30 Hz refresh plus a render block during slow motion.
    if(offset>0&&offset<=(scene?.rate ? .037 : .034))rails=[{event:next,offset,returnHit:next===hit,mixed:!!hit||landing}]
    else if(scene?.rate&&offset>.037&&offset<=.067&&!floor)
     return deferContact(shot,type,v,at,e,next,scene,offset)
   }
  }
 }else if(!world&&type==='hit'&&base.bankV===2&&!base.online&&frames.bank&&
          !shot.demo&&!shot.reel&&e===events[0]&&e?.from===0){
  // A standalone bank uses seconds. Preserve the first hit-to-rubber
  // interval across refresh boundaries, including half-speed replay.
  const next=events[1],bank=frames.bank;
  if(next?.type==='rail'&&next.n===e.n&&next.v>0&&next.t*60===bank.t&&
     next.t>e.t&&next.t-e.t<=1/60){
   const scene=shot.scene&&showDirector(shot)?shot.scene:null;
   const clock=t=>scene?cameraTime(t,scene,!!shot.replay,true):t;
   const offset=(clock(bank.t)-clock(e.t*60))/(shot.replay?1000*replayRate(shot):60);
   if(offset>0&&offset<=.034){
    const back=events[2];
    if(!back||back.t-next.t>=.02)rails=[{event:next,offset}];
    else if(back.type==='hit'&&back.from===0&&back.n===e.n&&back.v>0&&
            back.t>next.t&&back.t-e.t<=1/60&&!(events[3]?.t-back.t<.02)){
     const last=(clock(back.t*60)-clock(e.t*60))/(shot.replay?1000*replayRate(shot):60);
     if(last>offset&&last<=.034)rails=[{event:next,offset},{event:back,offset:last,returnHit:true}]
    }
   }
  }
 }else if(type==='hit'&&world&&!base.online&&e===events[0]&&e?.bankTime!=null){
  const next=events[1];
  if(next?.t==='cush'&&next.b===e.b&&next.v>0&&next.bankTime>e.bankTime&&
     next.bankTime<=(shot.reel?.finish??frames.length))rails=[{event:next,offset:0}]
 }
 if(!rails&&!(floor&&floor>audio.currentTime)){
  const next=type==='hit'&&e&&e===events[0]&&directBank(shot);
  if(next){
   const batch=[],accepted=sound(type,v,at,e,events,batch);
   if(batch.length)try{
    const start=audio.currentTime;
    batch[0](start);
    followBank(shot,start,next)
   }catch{}
   return accepted
  }
  return sound(type,v,at,e??frames,events)
 }
 // Read one clock after building the graphs. Stop at the first refusal
 // so a dropped voice cannot shift the offsets of later contacts.
 const batch=[];
 const accepted=sound(type,v,at,e,events,batch);
 if(!batch.length)return accepted;
 for(const {event,returnHit} of rails||[]){
  const point=contactPoint(base,frames,event,world),count=batch.length;
  const kind=returnHit?'hit':(world?event.t:event.type)==='land'?'land':'rail';
  sound(kind,Math.max(.01,world?(event.railTurn?.normalSpeed??event.v)/10:event.v),point,event,events,batch);
  if(batch.length===count)break
 }
 // A mixed pair needs less lead so its first voice can retire
 // before a following rack scatter fills all eight slots.
 const lead=batch.length>1?Math.min(.012,(rails?.[0]?.mixed?128:512)/audio.sampleRate):0;
 const clock=Math.max(floor,audio.currentTime+lead);
 try{
  batch[0](clock);
  queuedRail={events,pending:new Set(),until:clock};
  for(let i=1;i<batch.length;i++){
   const {event,offset,returnHit}=rails[i-1];
   batch[i](clock+offset,returnHit);
   queuedRail.pending.add(event);queuedRail.until=clock+offset
  }
 }catch{bankAttack=null}
 return true
}
// A local bank can reach the rail while a just-resumed audio clock
// is still on the first block. Keep the order even on that cold start.
// Reserve a voice only near contact so seeking never plays a stale rail.
function directBank(shot){
 const {events,frames,world,base}=shot,[first,next,third]=events;
 if(world||base.online||base.carom||base.bankV!==2||!base.shots||shot.scene||shot.practice||shot.demo||shot.reel||
    first?.type!=='hit'||first.from!==0||next?.type!=='rail'||next.n!==first.n||!(next.v>0)||!frames.bank||
    next.t*60!==frames.bank.t)return;
 // Include quick returns only when we can order the next voice too.
 if(third&&third.t-next.t<.03&&third.type!=='hit'&&third.type!=='rail')return;
 const gap=next.t-first.t;
 if(!(gap>1/60&&gap<=.12))return;
 return next
}
function followBank(shot,start,next){
 const {events}=shot,gap=next.t-events[0].t;
 const fps=shot.replay?1000*replayRate(shot):60;
 queuedRail={events,pending:new Set(),target:next,start,when:start+gap*60/fps,fps}
}
// A camera ramp can spread adjacent contacts beyond the short
// reservation window. Wait for a later frame to arm the second.
function deferContact(shot,type,v,at,e,next,scene,offset){
 const {events}=shot,batch=[],accepted=sound(type,v,at,e,events,batch);
 if(batch.length)try{
  const start=audio.currentTime;
  batch[0](start);
  queuedRail={events,pending:new Set(),target:next,scene,start,when:start+offset}
 }catch{}
 return accepted
}
function prepareBank(shot,at){
 const plan=queuedRail,rail=plan?.target;
 if(!rail||plan.events!==shot.events)return;
 if(plan.scene){
  if(shot.scene!==plan.scene||!showDirector(shot)||shot.paused!=null||document.hidden||
     !enabled||!output||audio.state!=='running'||host?.online||host?.watching){
   queuedRail=null;return
  }
  const left=plan.when-audio.currentTime;
  if(left>.034)return;
  const kind=shot.world?(rail.t==='cush'?'rail':rail.t):rail.type;
  const due=shot.world?(rail.railTurn?.t??rail.s/10):rail.t*60;
  if(left<.003||due<=at||!contacts.admits(kind)){queuedRail=null;return}
  const batch=[],point=contactPoint(shot.base,shot.frames,rail,shot.world);
  const speed=shot.world?(rail.railTurn?.normalSpeed??rail.v)/10:rail.v;
  sound(kind,Math.max(.01,speed),point,rail,shot.events,batch);
  queuedRail=null;
  if(batch.length)try{
   batch[0](plan.when);
   queuedRail={events:shot.events,pending:new Set([rail]),until:plan.when}
  }catch{}
  return
 }
 const ahead=(rail.t*60-at)/plan.fps;
 if(ahead>.048||ahead<=0||shot.paused!=null||document.hidden||
    !enabled||!output||audio.state!=='running')return;
 const now=audio.currentTime,remaining=plan.when-now;
 if(remaining<.008||Math.abs(remaining-ahead)>.018)return;
 const batch=[],point=contactPoint(shot.base,shot.frames,rail);
 sound('rail',Math.max(.01,rail.v),point,rail,shot.events,batch);
 if(batch.length)try{
  // The contact first appears on a refresh after the crossing.
  const when=now+Math.max(ahead+.006,Math.min(ahead+.011,remaining));
  batch[0](when);
  queuedRail={events:shot.events,pending:new Set([rail]),until:when}
 }catch{}
}
// Keep the first impact on the same clock as the cue when possible.
function prepareBreak(shot,at){
 const cue=breakCue;
 if(!cue||cue.frames!==shot.frames)return;
 // The cue camera can still be easing out when the hit is scheduled.
 // Follow its projection through contact without starting another sound.
 if(cue.pan){
  const now=audio.currentTime;
  if(now<=cue.at+.025)cue.pan.setValueAtTime(table.audioPan(cue.point.x,cue.point.z),now);
  if(now>=cue.at||at>=cue.target)breakCue=null;
  return
 }
 const first=shot.events?.[0];
 const target=shot.world?first?.s/10:first?.t*60;
 // Require a measured cue-to-object impact. Leave clusters, airborne hits and
 // camera changes on their normal event path.
 const direct=!shot.world&&shot.base.shots>0&&first?.type==='hit'&&first.from===0&&
  shot.frames.firstHit?.t===target&&!shot.scene&&!shot.practice&&
  (!shot.events[1]||shot.events[1].t-first.t>.042);
 if((!shot.world&&(mission||shot.base.rule!==8&&shot.base.rule!==9))||shot.base.online||shot.base.carom||
    (!direct&&shot.base.shots!==0)||shot.paused!=null||shot.reel||shot.demo||host?.watching||host?.online||
    (shot.world?first?.t:first?.type)!=='hit'||first.bankTime!=null||!(first.v>0)||!(target>at)){
  breakCue=null;return
 }
 const fps=shot.replay?1000*replayRate(shot):60;
 const ahead=(target-at)/fps;
 // Leave room for a missed refresh on the local table. Keep
 // replay, embedded clocks and changing camera rates on the short window.
 const early=ahead>.045;
 if(early&&(ahead>.085||shot.world||shot.replay||shot.scene?.rate))return;
 const now=audio.currentTime;
 let when=cue.at+target/fps,remaining=when-now;
 // The replay may start drawing before the audio graph is ready. If
 // the cue clock has drifted, use the displayed tape's remaining time.
 // A scene with a variable playback rate must keep its own mapping.
 if(shot.replay&&!shot.scene?.rate&&ahead>=.012&&
    (remaining<.012||remaining>.055||Math.abs(remaining-ahead)>.022)){
  when=now+ahead;remaining=ahead
 }
 const inSync=remaining>=.012&&remaining<=(early ? .095 : .055)&&Math.abs(remaining-ahead)<=.022;
 // The cue may still occupy a voice on the earlier frame. Let the next
 // refresh retry while the original cue clock is still valid.
 const ready=inSync&&contacts.admits('hit',direct?0:7);
 if(early&&!ready)return;
 breakCue=null;
 if(!ready||!enabled||document.hidden||audio.state!=='running'||!output||
    (host&&!host.sound()))return;
 if(direct){
  // On Android an AudioContext can report running while its clock is
  // still stationary. Leave the hit on the visible event until it advances.
  const next=directBank(shot);
  if(next){
   if(now<.04)return;
   when=now+ahead+.007
  }
  const batch=[],point=contactPoint(shot.base,shot.frames,first);
  if(!point)return;
  sound('hit',first.v,point,first,shot.events,batch);
  if(batch.length)try{
   const pan=batch[0](when);
   if(next)followBank(shot,when,next);
   if(pan)breakCue={frames:shot.frames,at:when,target,pan,point};
   breakVoices.add(first)
  }catch{}
  return
 }
 tableContact(shot,'hit',shot.world?first.v/10:first.v,first,when)
}
function replaySound(shot,t,ending=false,balls){
 if(shot.paused!=null||document.hidden)return;
 const start=!shot.cursor||shot.audioCut!==shot.cut;
 // Only consecutive automatic highlights share the fading contact sounds.
 // A seek, restart or new tape must still discard the previous mix.
 const nextAngle=shot.reel&&shot.cursor&&shot.seekAt==null&&shot.cut===shot.audioCut+1;
 if(start){
  queuedRail=null;replayRack=null;breakVoices.clear();
  // Prime at the selected instant, not at the next animation callback.
  // A contact between those two instants still belongs to this replay.
  const seek=replayPosition(shot.reel,shot.seekAt??0,shot.series);
  const resume=shot.seekAt>0&&seek.cut===(shot.cut??0);
  shot.cursor=replayCursor(resume);
  if(resume)shot.cursor(shot,seek.sample,()=>{});
  delete shot.seekAt;shot.audioCut=shot.cut
 }
 // Muting advances the tape silently. A pause retires the audio nodes
 // but leaves the next contact intact, even without a pointer unlock.
 if(start&&shot.lastTape===0&&t===0&&!shot.reel&&!shot.demo&&
    !shot.base?.online&&!host?.online&&!host?.watching){
  // The first render itself can be slow. Anchor before starting the
  // cue sound, without changing a seek, a pause, or subsequent frames.
  shot.start=Math.max(shot.start,now())
 }
 if(!enabled||!audio)return shot.cursor(shot,t,()=>{});
 if(start&&!nextAngle)resetPlayback();
 else{
  if(nextAngle&&!ending)endRoll(true);
  if(!output)syncVolume()
 }
 if(replayRack)resumeRack(shot,t);
 shot.cursor(shot,t,(type,v,e)=>tableContact(shot,type,v,e,undefined,t));
 if(!ending)roll(shot,t,balls)
}
function finishReplay(shot){
 // The final refresh can cross an impact. Flush only the current shot
 // or last highlight angle. Never start a rolling loop after the film.
 if(shot.series)Object.assign(shot,shot.series.at(-1),{cut:shot.series.length-1});
 else if(shot.reel&&!shot.reel.jump)shot.cut=2;
 replaySound(shot,shot.reel?.finish??duration(shot),true);
 // One-shot contacts and the pocket return release themselves on ended.
 // A manual stop, mute, seek or restart still tears down the whole mix.
 endRoll(true)
}
function liveContacts(shot,t,balls){
 if(shot.world){
  if(!shot.struck)return;
  while(shot.event<shot.events.length&&(t>=shot.frames.length||(shot.events[shot.event].bankTime??shot.events[shot.event].railTurn?.t??shot.events[shot.event].pocketTime??shot.events[shot.event].hitTime??shot.events[shot.event].s/10)<=t+1e-9)){
   pendingCue?.();
   const e=shot.events[shot.event++],kind=e.t==='cush'?'rail':e.t==='pocket'?'pot':e.t;
   if(kind==='off'||kind==='hit'&&!audibleHit(shot.events,e))continue;
   const v=kind==='pot'?pocketSpeed(shot.frames,e):e.v/10;
   if(v>0||kind==='pot')tableContact(shot,kind,Math.max(.01,v||0),e)
  }
  roll(shot,t,balls);return
 }
 // A slow frame can cross both the pocket event and the end of the shot.
 // Sample at contact time so the sound stays at the impact, even on a skip.
 while(shot.event<shot.events.length&&
   (t>=shot.frames.length||shot.events[shot.event].t<=t/60)){
  pendingCue?.();
  const e=shot.events[shot.event++];
  if(e.type==='hit'&&(!audibleHit(shot.events,e)||breakVoices.delete(e)))continue;
  if(e.v>0||e.type==='pot'){
   const other=e.type==='hit'?'land':'hit';
   const adjacent=(e.type==='hit'||e.type==='land')&&(shot.base?.bankV===2||shot.base?.missionPocket)&&
    (shot.events[shot.event]?.type==='rail'||shot.events[shot.event-2]?.type==='rail'||
     shot.events[shot.event]?.type===other||shot.events[shot.event-2]?.type===other);
   if(!shot.base?.online&&(adjacent||e.type==='rail'&&(e.jaw||e.railCentre))||
      shot.base?.bankV===2&&(shot.frames.bank&&(e.type==='hit'||e.type==='rail')||
      shot.base.shots===0&&e.type==='hit'&&e===shot.events[0]&&!shot.base.online))
    tableContact(shot,e.type,Math.max(.01,e.v),e,undefined,t);
   else if(e.type!=='off')sound(e.type,Math.max(.01,e.v),contactPoint(shot.base,shot.frames,e),e,shot.events);
  }
 }
 if(shot.struck)roll(shot,t,balls);
}
function playback(shot,t){
 const data=timeline(shot);
 const state=decorate(frame(shot.base,shot.frames,t,shot.world,data.marks),data,t,arcade&&!shot.dismissed,reducedFX?.matches,
  // Let the two-dimensional celebration finish after the turn. Replays
  // keep the 3D particle sequence locked to the sampled frame instead.
  !shot.replay&&!shot.demo&&!mission&&!shot.base.online);
 state.rollSpin=data.impulse;
 state.rollPreview=!!shot.replay;
 if(data.accent&&arcade&&!shot.dismissed&&!shot.reel&&!shot.demo&&!reducedFX?.matches&&
   !shot.base.online&&t>=data.reel.t&&(data.path?state.pathLight:state.tricks?.length||t>=shot.frames.length-1))state.afterEffect=true;
 if(arcade&&!reducedFX?.matches&&!moving&&!shot.reel){
  if(t>=0&&t<17&&(!shot.world||shot.replay||host?.anim()?.strike==null)&&(shot.world||shot.replay||shot.struck)){
   const origin=shot.base.balls[shot.base.cue||0];
   state.chalk={origin,angle:shot.direction,power:shot.power??.55,contact:shot.contact||[0,0],embedded:!!shot.base.embedded,age:t/17};
   const impact=t*1000/60;
   state.follow=followThrough(state.chalk,state.balls[shot.base.cue||0]);
   state.kick=recoil(impact,state.chalk.power)
  }
  if(data.pots.length)pocketFeedback(shot,data.pots,t);
  if(t>0)readImpulse(state,shot,data.impulse,t,cueTrack,data.marks);
  if(showDirector(shot)){
   contactPose(shot.scene,state,shot,t);
   state.gapView=shotView(shot.scene,state,t);
   sceneSound(shot,t)
  }
  if(table.manual?.())state.kick=0
 }
 return state
}
function frame(base,frames,t,world,marks){
 const i=Math.min(frames.length-1,Math.floor(t)),a=frames[i],b=frames[i+1]||a;
 return {...base,rollFrames:frames,rollTime:t,rollWorld:world,balls:base.balls.map((ball,j)=>
  ballPose(base,frames,t,world,marks,j,i,a,b,ball))}
}
// Sample only the cue for the fading streak. Use the same path as the
// painted ball, including a landing or two cushions in a single frame.
function cueTrack(shot,t,marks){
 const {base,frames,world}=shot,j=base.cue||0,i=Math.floor(t),a=frames[i];
 if(!a)return;
 const p=ballPose(base,frames,t,world,marks,j,i,a,frames[i+1]||a);
 if(!p.out)return {x:p.x,z:p.z,y:1.12+p.height}
}
function ballPose(base,frames,t,world,marks,j,i,a,b,ball){
  const idx=j*3,v=k=>a[k]+(b[k]-a[k])*(t-i);
  const entry=world&&!base.online&&frames.pocketEntries?.[j];
  // On a whole-frame drop the stored ball is already off the table.
  // Keep the exact rim sample visible until the pocket animation takes it.
  const out=world?!a[idx+2]&&entry?.t!==t:!!a[idx+2];
  let x=world?v(idx)/10-25:v(idx),z=world?v(idx+1)/10-50:v(idx+1);
  const path=world&&!base.online&&a.railPath;
  if(path&&!out){
   const u=(t-i)*10,step=Math.floor(u),stride=base.balls.length*2;
   const point=(n,axis)=>n?path[(n-1)*stride+2*j+axis]:a[idx+axis];
   const sample=axis=>point(step,axis)+(point(step+1,axis)-point(step,axis))*(u-step);
   x=sample(0)/10-25;z=sample(1)/10-50
  }
  let bend=world&&!base.online&&(a.railBySlot?a.railBySlot[j]:a.railTurn);
  if(bend?.slot===j&&!out){
   if(bend.second?.second&&t>=bend.second.t)bend=bend.second;
   const n=path&&!bend.sharedTime?10:1,u=(t-i)*n,step=Math.min(n-1,Math.floor(u));
   const second=bend.second;
   if(second&&t>=bend.t&&t<second.t&&(!path||bend.normalSpeed)){
    const u=(t-bend.t)/(second.t-bend.t);
    x=(bend.x+(second.x-bend.x)*u)/10-25;
    z=(bend.z+(second.z-bend.z)*u)/10-50
   }else{
    const face=second&&(path&&!bend.normalSpeed?(second.t-i)*n<=step+1:t>=second.t)?second:bend;
    const at=(face.t-i)*n;
    if(at>=step&&at<=step+1){
     const k=u<at?step:step+1,idx2=(k-1)*base.balls.length*2+2*j;
     const point=axis=>!k?a[idx+axis]:n===10?path[idx2+axis]:b[idx+axis];
     const mix=k===at?0:(u-at)/(k-at);
     x=(face.x+(point(0)-face.x)*mix)/10-25;
     z=(face.z+(point(1)-face.z)*mix)/10-50
    }
   }
  }
  // A straight chord between the two 60 Hz samples misses the rubber.
  // Split it at the solver's bank centre. The embedded table records
  // the initial rack before tick zero. Allow one extra outbound sample.
  const bank=frames.bank;
  // In a short direct bank the cue and object must meet before the
  // object touches the rail. Both centres come from the same impact.
  const hit=world&&bank?.launch;
  if(j===0&&hit?.direct&&!out&&!base.online){
   const edge=t<hit.t?0:Math.floor(hit.t)+2,f=frames[edge];
   if(f&&f[2]&&t<=edge){
    const u=(t-hit.t)/(edge-hit.t);
    x=(hit.centres[0]+(f[0]-hit.centres[0])*u)/10-25;
    z=(hit.centres[1]+(f[1]-hit.centres[1])*u)/10-50
   }
  }
  if(bank?.slot===j&&!out&&!base.online){
   const low=Math.ceil(bank.t)-1,high=Math.floor(bank.t)+1+(world?1:0);
   if(world&&bank.launch&&t<bank.t){
    // Frame 0 holds the rack, frame 1 holds tick 0. Read the approach
    // on the event clock, bounded by the actual hit and cushion centres.
    const start=bank.launch;
    if(t<=start.t){x=start.x;z=start.z}
    else{
     // The collision solver rewinds both events inside their ticks.
     // Spread those fractions across the run, not its two shortest spans.
     const first=start.t-start.offset,last=bank.t-bank.offset;
     const time=first+(last-first)*(t-start.t)/(bank.t-start.t);
     const k=Math.floor(time),left=Math.max(first,k),right=Math.min(last,k+1);
     const u=right>left?(time-left)/(right-left):0;
     const f=frames[k+1],g=frames[k+2];
     const px=left===first?start.x:f[idx]/10-25,pz=left===first?start.z:f[idx+1]/10-50;
     x=px+((right===last?bank.x:g[idx]/10-25)-px)*u;
     z=pz+((right===last?bank.z:g[idx+1]/10-50)-pz)*u
    }
   }else if(t>low&&t<high){
    const edge=t<bank.t?low:high,f=frames[edge];
    if(f&&(world?f[idx+2]:!f[idx+2])){
     const weight=(t-bank.t)/(edge-bank.t);
     x=bank.x+((world?f[idx]/10-25:f[idx])-bank.x)*weight;
     z=bank.z+((world?f[idx+1]/10-50:f[idx+1])-bank.z)*weight
    }
   }
  }
  // Several rails or jaws can be hit in one frame. Keep each bend.
  if(!world&&!out&&a.turns){
   let from=i,to=i+1,ax=a[idx],az=a[idx+1],bx=b[idx],bz=b[idx+1];
   if(bank?.slot===j&&bank.t>i&&bank.t<i+1){
    if(bank.t<=t){from=bank.t;ax=bank.x;az=bank.z}
    else{to=bank.t;bx=bank.x;bz=bank.z}
   }
   for(const m of a.turns){
    if(m.slot!==j)continue;
    if(m.t<from||m.t>to)continue;
    if(m.t<=t+1e-9){from=m.t;ax=m.x;az=m.z}
    else{to=m.t;bx=m.x;bz=m.z;break}
   }
   if(from!==i||to!==i+1){
    const q=to>from?Math.max(0,(t-from)/(to-from)):0;
    x=ax+(bx-ax)*q;z=az+(bz-az)*q
   }
  }
  // A full break can strike several balls between two frames. Hold
  // every object still until the first hit and split the cue path there.
  const first=!world&&!base.online&&frames.firstHit;
  if(first&&!out&&first.t>=i&&first.t<i+1){
   const cx=j===0?first.ax:a[idx],cz=j===0?first.az:a[idx+1];
   if(t<=first.t){
    const u=first.t>i?(t-i)/(first.t-i):1;
    x=a[idx]+(cx-a[idx])*u;z=a[idx+1]+(cz-a[idx+1])*u
   }else{
    // Preserve a bank or jaw already reached in this interval.
    const turn=a.turns?.find(m=>m.slot===j);
    const rail=bank?.slot===j&&bank.t<i+1?bank:null;
    const edge=rail&&(!turn||rail.t<turn.t)?rail:turn;
    if(!edge||t<edge.t){
     const u=(t-first.t)/((edge?.t??i+1)-first.t);
     x=cx+((edge?.x??b[idx])-cx)*u;z=cz+((edge?.z??b[idx+1])-cz)*u
    }
   }
  }
  // Later rows in a rack can be struck within the same saved frame.
  // Use only that ball's contact times, including on a backward seek.
  const knots=first?.paths?.[j];
  if(knots?.length&&!out&&i<=knots.at(-1).t){
   if(j&&t<=knots[0].t){x=base.balls[j].x;z=base.balls[j].z}
   else{
    let left=i,right=i+1,ax=a[idx],az=a[idx+1],bx=b[idx],bz=b[idx+1];
    for(const k of knots){
     if(k.t<i)continue;
     if(k.t<=t){left=k.t;ax=k.x;az=k.z}
     else{if(k.t<=right){right=k.t;bx=k.x;bz=k.z}break}
    }
    const u=right>left?(t-left)/(right-left):0;
    x=ax+(bx-ax)*u;z=az+(bz-az)*u
   }
  }
  const pass=world&&!base.online&&a.jawPass;
  if(pass?.slot===j&&!out&&t>=pass.left){
   const before=t<pass.t;
   const phase=(t-pass.t)/((before?pass.left:pass.right??pass.left+2)-pass.t);
   const u=!before&&pass.fraction?pass.fraction(phase):phase;
   x=(pass.x+((before?pass.ax:pass.bx)-pass.x)*u)/10-25;
   z=(pass.z+((before?pass.az:pass.bz)-pass.z)*u)/10-50
  }
  // Reach the mouth on the audio event without moving before the hit.
  if(entry&&!out&&t>=entry.start){
   const u=entry.t>entry.start?Math.min(1,(t-entry.start)/(entry.t-entry.start)):1;
   x=(entry.ax+(entry.x-entry.ax)*u)/10-25;
   z=(entry.az+(entry.z-entry.az)*u)/10-50
  }
  const height=j!==(base.cue||0)?0:cueHeight(a,b,i,t,base.online?null:marks,!world&&!base.online&&a.airPath);
  return ball?{...ball,x,z,out,height}:{x,z,out,height}
}
// The solver can touch the cloth and rebound between two stored heights.
// Split only that interval at the same instant used by dust and audio.
// A landing exactly on an integer sample also anchors its two neighbours.
function cueHeight(a,b,i,t,marks,path){
 const y0=a.height||0,y1=b.height||0;
 if(path){
  // Track both sides of a mid-air hit without smoothing across it.
  // Split a landing inside a physics tick, even on a silent bounce.
  const u=(t-i)*6,k=Math.min(5,Math.floor(u));
  let left=k,right=k+1,from=k?path[k-1]:y0,to=k<5?path[k]:y1;
  if(path.land)for(const at of path.land){
   if(Math.abs(at-u)<6e-9)return 0;
   if(at<=left||at>=right)continue;
   if(at<u){left=at;from=0}
   else{right=at;to=0;break}
  }
  return from+(to-from)*(u-left)/(right-left)
 }
 if(!y0&&!y1)return 0;
 const u=t-i;
 let left=0,right=1,from=y0,to=y1;
 if(marks)for(const m of marks){
  if(m.t>i+1)break;
  if(m.kind!=='land'||m.t<i)continue;
  const at=m.t-i;
  if(Math.abs(at-u)<1e-9)return 0;
  if(at<u){left=at;from=0}
  else{right=at;to=0;break}
 }
 return from+(to-from)*(u-left)/(right-left)
}
// Frame intervals are kept on this device for the last uninterrupted shot.
let playerStroke=false,priorAnim,backgroundAt=null;
// In-memory diagnostics only. Measure JS dispatch through drawing submission,
// not touch hardware or display scan-out. Keep a bounded rolling window.
const samples=[],timings=[];
let inputAt=null,previewAt=-5000,featherFrame=-1;
function trackInput(e){
 if(document.hidden||panel.open||!e.isTrusted)return;
 // A captured drag can generate many moves between draws. Keep the first
 // active input in each frame, without turning hover into continuous redraw.
 if(e.type==='pointermove'){
  const id=e.pointerId;
  const active=e.target===canvas&&points.has(id)||drag?.pointerId===id||
   e.target.id==='disc'&&(e.buttons&1)&&e.target.hasPointerCapture(id);
  if(active)inputAt??=now();
  return
 }
 if(e.target===canvas||e.target===power||e.target.closest?.('#controls,#views,#precision,#english')){
  inputAt??=now();if(e.target===canvas||e.type==='keydown')previewAt=now()
 }
}
for(const type of ['pointerdown','pointerup','pointermove','input','keydown'])addEventListener(type,trackInput,{capture:true,passive:true});
function finishInputFrame(drawn){
 if(inputAt===null)return;
 if(drawn){
  timings.push(Math.max(0,now()-inputAt));
  if(timings.length>100)timings.shift()
 }
 inputAt=null
}
function percentile(values){
 const sorted=values.slice().sort((a,b)=>a-b);
 return sorted[Math.ceil(sorted.length*.95)-1]
}
function displayStats(){
 const details=$('performance');
 details.hidden=!samples.length&&!timings.length;
 const data=[];
 if(samples.length){
  const n=samples.reduce((v,x)=>v+x.n,0),ms=samples.reduce((v,x)=>v+x.ms,0);
  const slow=samples.reduce((v,x)=>v+x.slow,0);
  data.push('최근 '+samples.length+'샷 · 큐 동작부터 평균 '+(n*1000/ms).toFixed(1)+' FPS · 50ms 초과 '+slow+'/'+n+' 프레임')
 }
 if(timings.length)data.push('입력 처리 시작부터 그리기 요청까지 · 최근 '+timings.length+'프레임 중 95%가 '+percentile(timings).toFixed(1)+'ms 이내');
 $('perfText').textContent=data.join('\n')
}

function measureShot(time,active){
 if(interrupted){
  if(!active)interrupted=false;
  return
 }
 if(document.hidden){lastFrame=null;intervals=[];return}
 if(active){
  if(lastFrame!==null&&time>lastFrame&&intervals.length<8192)intervals.push(time-lastFrame);
  lastFrame=time;return
 }
 if(lastFrame===null)return;
 lastFrame=null;
 const n=intervals.length;
 summary='';
 if(n>=12){
  const ms=intervals.reduce((a,b)=>a+b,0);
  const avg=n*1000/ms;
  samples.push({n,ms,slow:intervals.filter(x=>x>50).length});
  if(samples.length>10)samples.shift();
  intervals.sort((a,b)=>a-b);
  summary='최근 샷 · 평균 '+avg.toFixed(1)+' FPS · 95% 프레임 '+intervals[Math.ceil(.95*n)-1].toFixed(1)+'ms 이내'
 }
 intervals=[]
}
// Suspend local playback only. The host owns the online match clock.
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  clearLight();clearReaction();aimSince=null;inputAt=null; backgroundAt??=now();
  if(lastFrame!==null||clip&&!clip.replay||host?.anim()){interrupted=true;summary=''}
  lastFrame=null;intervals=[];cancelGesture();silence();
  return
 }
 restoreAudio();
 if(backgroundAt===null)return;
 const elapsed=now()-backgroundAt;
 if(clip&&clip.paused==null)clip.start+=elapsed;
 if(!host&&aiAt)aiAt+=elapsed;
 backgroundAt=null;dirty=true;hudKey='';
});
function liveTime(t,shot){
 // During a stalled local break, crossing the entire rack in one draw
 // compresses the following cushion into the eight simultaneous voices.
 // Resume at first contact once, only if it hasn't already been scheduled.
 const first=shot.events?.[0];
 if(shot.struck&&shot.event===0&&shot.base.shots===0&&first?.type==='hit'&&
    !mission&&!host&&!shot.world&&!shot.practice&&!shot.demo&&!shot.replay&&!shot.base.online&&
    (shot.base.rule===8||shot.base.rule===9)&&first.bankTime==null&&!breakVoices.has(first)){
  const at=first.t*60;
  if(t-at>1&&t-at<60&&t-shot.position>=4&&shot.position<at&&
     (!shot.scene?.rate||shot.scene.from>=at)&&!shot.clockOff?.shift){
   shot.start+=(t-at)/.06;
   return at
  }
 }
 return onTape(shot,t,showDirector(shot))
}
function tick(time){
 // A media change can be observed during a pull before the change event
 // has invalidated the last drawn frame.
 if(fx.disabled!==!!reducedFX?.matches)showFx();
 if(document.hidden||(curtain&&!welcome&&!finale&&!host&&!dirty&&arrivalProgress===null&&!clip&&!inputAt)){requestAnimationFrame(tick);return}
 if(host)sync();
 if(drag&&(dragState!==s||!ready()||moving||panel.open||precision.open)){
  drag=null;dragState=null;charge(0)
 }
 const anim=host?.anim(),ai=host?.ai();
 if(!anim&&!ai&&!panel.open&&!curtain&&!advice.open&&ready())aimSince??=time;
 else aimSince=null;
 if(!anim&&priorAnim){
  if(pocketReturns.size)playReturns(last,timeline(last).end);
  priorAnim=null;reactToShot(last)
 }
 if(anim&&clip?.replay){resetPlayback();restoreResult(clip);clip=null}
 if(clip&&!clip.replay&&!clip.struck)clip.start=contactFrame(clip.start,time,true);
 const liveFrame=clip&&!clip.replay?liveTime(Math.max(0,time-clip.start)*.06,clip):0;
 const worldRolling=anim&&anim.strike==null;
 if(!worldRolling&&(!clip||(clip.replay?clip.paused!=null:time<clip.start)))endRoll();
 // Count from the first cue frame, including stalls before tip contact.
 // Replays and demonstrations have a separate clock and are never samples.
 measureShot(time,!!anim||!!clip&&!clip.replay);
 let draw=s,show=ready(),a=angle,p=precision.open?Number($('strength').value)/100:force,stroke=null;
 if(primed&&time>=holdAt&&(drag||precision.open)&&p>0&&ready()&&!panel.open)winding(p,precision.open);
 let wind=0;
 const cueTravel=progress=>{wind=progress;return strokeGap(progress,lastStriker,reducedFX?.matches)};
 if(anim){
  if(priorAnim!==anim){clearLight();if(playerStroke||host.online)clearReaction();last=arrange(hostShot(anim));
   playerStroke=false;
   // The authoritative multiplayer timer always consumes the native length.
   if(!host.online){
    const active=last;
    if(active.scene?.rate)anim.localClock=t=>onTape(active,t,showDirector(active));
    anim.visualEnd=duration(active)
   }
   priorAnim=anim;clip=null}
  draw=playback(last,anim.position??anim.i);dirty=true;show=false;
  if(anim.strike!=null){a=anim.angle??lastAim;contact=anim.contact??contact;lastStriker=anim.power??lastStriker;stroke=cueTravel(1-anim.strike/60)}
 }else if(ai){a=ai.a;p=ai.p;show=true;dirty=true}
 else if(clip){
  const t=clip.replay?onTape(clip,replayTime(clip,time),showDirector(clip)):liveFrame;
  clip.position=t;
  if(!clip.replay&&time<clip.start){stroke=cueTravel(Math.max(0,1-(clip.start-time)/strokeMS));a=lastAim}
  else if(!clip.replay&&!clip.struck){clip.struck=true;sound('cue',lastStriker*155,cue(),clip.frames,clip.events);if(clip.localStroke)feedback(lastStriker)}
  if(t>=duration(clip)){
   if(!clip.replay){liveContacts(clip,t);measureShot(time,false)}else finishReplay(clip);
   if(!clip.replay){
    if(clip.practice){
     review.result=clip;
     s=frame(clip.base,clip.frames,clip.frames.length-1,clip.world);
     s.winner=clip.scored?0:1
    }else if(mission){
     if(!guided)attempt++;
     missionWon=missionCleared(clip,missionIndex);react(missionWon);
     previous=missionWon?null:clip;
     if(!missionWon)showTrail=true;s=clip.next;
     s.turn=0;s.hand=false;s.winner=missionWon?0:1;
     if(missionWon&&!guided)finishStage()
     toast(missionWon?'성공!':clip.events.some(e=>e.type==='off')?'흰 공이 테이블을 벗어났어요':clip.events.some(e=>e.type==='pot'&&e.n===0)?'흰 공이 빠졌어요':clip.events.some(e=>e.type==='pot'&&e.n===1)?'미션 조건을 확인하세요':'금색 포켓을 겨냥하세요');
     openMenu()
    }else{
     if(clip.row)archive.record(clip.row,clip.scored);
     s=clip.next;
     if(tour&&s.winner!==null)tour.finish(s.winner===0,s.shots);
     if(matchup&&s.winner!==null)matchup.finish(clip);
     toast(clip.note);aiAt=time+1100;
     if(s.winner===null)aim();else openMenu()
    }
   }
   if(pocketReturns.size)playReturns(clip,clip.reel?.finish??t);
   if(!review)reactToShot(clip);
   const demo=!restoreResult(clip)&&(clip.demo||clip.reel),replaying=clip.replay;
   clip=null;draw=s;show=ready();
   if(review&&!replaying)openMenu();
   else if(panel.open)listShots();
   if(panel.open){
    if(mission){$('makeBoard').hidden=false;if(round)$('new').disabled=false;$('strokeCourse').hidden=!!round;$('courseSwitch').hidden=false;$('precisionCourse').hidden=special;$('setupTrick').hidden=!training||missionWon}
    highlights();
    if(!review&&!tour&&!replaying&&s.winner!==null&&!host&&(!mission||!daily&&!custom&&missionWon&&!guided&&missionIndex===missionStages.length-1))finishMatch(panel)
   }
   if(demo&&!returnToResult())openMenu()
  }else{
   if(clip.reel){
    const {cut,sample}=replayPosition(clip.reel,t,clip.series);
    if(clip.series&&cut!==clip.cut)Object.assign(clip,clip.series[cut]);
    clip.cut=cut;
    draw=playback(clip,sample);
    if(!moving&&!reducedFX?.matches){
     if(clip.reel.jump){
      draw.shotView=clip.reel.jump;draw.flightReplay=true
     }else cinema(draw,clip,sample,clip.cut%3,arcade,timeline)
    }
   }else draw=playback(clip,t);
   if(clip.focus&&clip.held)draw.focus=clip.focus;
   if(!clip.reel&&clip.replay&&(clip.airborne??=clip.frames.some(f=>f.height>.3)))draw.flightReplay=true;

  }
  if(!clip?.paused)dirty=true
 }else if(!review&&!host&&s.turn&&level>=0&&s.winner===null&&!panel.open&&!moving){
  const move=s.intent??=plan(s,level);
  if(move.place&&s.hand){Object.assign(s.balls[0],move.place);s.hand=false}
  angle=move.angle;a=angle;
  if(!move.bridge){move.bridge=computerBridge(s,angle,[0,0,0],move.power);spin(...move.bridge)}
  const drawBack=Math.min(1,Math.max(0,1+(time-aiAt)/960));
  const feather=reducedFX?.matches?drawBack:drawBack*drawBack*(3-2*drawBack)+.17*Math.sin(drawBack*3*Math.PI)*Math.sin(drawBack*Math.PI);
  p=move.power*feather;show=true;dirty=true;
  if(time>aiAt){delete s.intent;hit(move.power);show=false}
 }
 if(moving){
  const [az,el]=table.angles();
  readout=panMode?'화면을 끌어 이동':table.eye()?'샷 시점':innerHeight<=540&&innerWidth>innerHeight?'회전 '+az+'°\n높이 '+el+'°':'화면을 끌어 회전 '+az+'° · 높이 '+el+'°'
 }
 const zoom=table.zoomLevel(),zoomLabel='확대 '+(Math.round(zoom*10)/10)+'×';
 if($('zoom').textContent!==zoomLabel){
  if(zoom<=1.01)panMode=false;updateViewMode();
  $('zoom').textContent=zoomLabel;
  $('zoom').setAttribute('aria-label',zoom>=5.95?'당구대 원래 크기':'당구대 확대 '+Math.round(zoom*100)+'%')
 }
 if(anim)audience(last,anim.position??anim.i);
 else if(clip&&!clip.replay)audience(clip,liveFrame);
 else fadeCrowd();
 if(document.body.classList.contains('cinematic')!==!!clip?.reel)document.body.classList.toggle('cinematic',!!clip?.reel);
 const blocked=show&&!ai&&ready()?bridgeAt(p||1):null;
 if(blocked)draw={...draw,block:blocked};
 const key=[blocked?.index,blocked?.minimum,clip?.cut,innerWidth,innerHeight,moving,table.eye(),readout,!!clip?.replay,s.turn,s.shots,s.winner,!!clip,show,host?.names?.[0],host?.names?.[1],host?.message(),!!anim,time<until,!!last,power.disabled===ready()].join('/');
 if(key!==hudKey){hudKey=key;hud();dirty=true}
 if(mission&&offer&&tip.hidden!==(!pal||!ready()||moving||panMode||zoom>1.01))syncPal();
 if(precision.open&&(!ready()||precisionState!==s))precision.close();
 const eyeActive=ready()||stroke!==null&&(host||!s.turn||level<0)||!!clip?.replay&&moving;
 if(clip?.replay&&moving&&table.eye())a=clip.direction;
 const quietAim=show&&arcade&&!s.online&&!mission&&!ai&&!clip&&!anim&&!blocked&&!moving&&!curtain&&
  !table.flat&&!reducedFX?.matches&&!drag&&!points.size&&!placing&&!p&&!lift&&!document.hidden&&
  !panel.open&&!advice.open&&!precision.open&&!$('english').open;
 const framing=sight.read(s,a,time,quietAim,autoCamera&&!choseView&&!table.manual?.(),slowEvents);
 if(framing)draw={...draw,sight:framing};
 const view=draw.gapView;
 const skipping=!!(view||draw.afterEffect||sight.active);
 if(skipping){
  const label=sight.active?'장거리 조준':view?sceneLabel[view.kind]:'연출';
  if(skipCamera.dataset.scene!==label){
   skipCamera.dataset.scene=label;
   skipCamera.textContent=view||sight.active?'시점 복귀':'건너뛰기'
  }
 }
 if(skipCamera.hidden===skipping)skipCamera.hidden=!skipping;
 const seek=$('seek');
 if(seek.hidden===!!clip?.replay){
  seek.hidden=$('pauseReplay').hidden=$('stopReplay').hidden=!clip?.replay;
  $('controls').classList.toggle('replaying',!!clip?.replay);
  $('pauseReplay').textContent=clip?.held?'재생':'정지'
 }
 if(clip?.replay){
  const progress=Math.min(1,Math.max(0,clip.position??0)/Math.max(1,duration(clip)-1));
  seek.value=String(Math.round(1000*progress));
  const percent=Math.round(100*progress)+'%';
  if(seek.getAttribute('aria-valuetext')!==percent)seek.setAttribute('aria-valuetext',percent)
 }
 if(mission&&showTrail&&previous&&!clip&&s.winner===null)draw={...draw,trace:previous.frames};
 if(!blocked&&arcade&&!reducedFX?.matches&&!moving&&(show&&p>0||stroke!==null)&&!ai&&(!s.turn||level<0||host)){
  draw={...draw,matchLight:!table.flat&&deciding(),charge:stroke!==null?lastStriker:p,pulse:time*.001,wind,fullAge:fullAt===null?1:Math.max(0,(time-fullAt)/1000)};dirty=true
 }
 if(!blocked&&show&&!p&&!ai&&!moving&&!placing&&!precision.open&&!panel.open&&arcade&&!reducedFX?.matches&&time-previewAt<1900){
  // Two small practice strokes on an aim change, then go completely idle.
  const u=Math.max(0,(time-previewAt)/1900),sample=Math.floor(u*48);
  draw={...draw,feather:Math.sin(Math.PI*u)*Math.sin(Math.PI*2*u)**2*.93};
  if(featherFrame!==sample){featherFrame=sample;dirty=true}
 }else if(featherFrame>=0){featherFrame=-1;dirty=true}
 if(show&&!blocked&&!moving&&arcade&&!reducedFX?.matches&&!table.flat&&deciding())draw={...draw,matchLight:true};
 if(welcome){
  const entrance=welcome(time);
  if(entrance){draw=entrance;show=false;p=0;dirty=true}
 }
 if(finale){
  if(clip||anim||!arcade||reducedFX?.matches)finale.stop();
  else{
   const closing=finale.frame(time);
   if(closing){draw={...draw,closing};dirty=true}
  }
 }
 if(arrivalProgress!==null&&arrivalProgress<.99999){
  draw={...draw,arrivalProgress};
  show=false
 }
 const ambient=arcade&&!reducedFX?.matches&&!table.flat&&!panel.open&&!precision.open&&!$('english').open&&
  !advice.open&&!curtain&&!s.online&&!document.hidden&&s.winner===null&&
  show&&!clip&&!anim&&!ai&&!moving&&!points.size&&!p;
 const breeze=ambient&&venue.value==='hanok'&&!drag&&!placing&&ready()&&!deciding()&&!blocked;
 if(!breeze||!enabled)bell.stop();
 const drawTable=!waitingForMovie&&(!curtain||arrivalProgress!==null||dirty);
 if(drawTable)table.draw(draw,a,p,show,dirty||inputAt!==null,stroke,show?(ai?.contact||[side,top,lift]):contact,eyeActive,placing&&points.size===1&&!moving,!!anim||!!clip&&!clip.paused,ambient,breeze?ringAt:undefined);
 finishInputFrame(drawTable);
 // Project contacts through this frame's lens, including the first frame
 // of each highlight cut. The live cue and haptics stay at stroke onset.
 if(worldRolling)roll(anim,draw.rollTime,draw.balls);
 else if(clip&&draw.rollFrames===clip.frames){
  if(clip.replay)replaySound(clip,draw.rollTime,false,draw.balls);
  else liveContacts(clip,draw.rollTime,draw.balls)
 }
 if(pocketReturns.size)playReturns(worldRolling?last:clip,draw.rollTime);
 dirty=false;requestAnimationFrame(tick)
}
requestAnimationFrame(tick);
prepareDesktopAudio();
function pauseReplay(hold){
 if(!clip?.replay)return;
 if(hold){clip.paused??=now();silence(true)}
 else if(clip.paused!=null){clip.start+=now()-clip.paused;delete clip.paused}
 dirty=true
}
$('pauseReplay').onclick=()=>{
 if(!clip?.replay)return;
 clip.held=!clip.held;
 if(!clip.held)clip.focus=null;
 hudKey='';
 pauseReplay(clip.held||moving);
 $('pauseReplay').textContent=clip.held?'재생':'정지'
};
$('stopReplay').onclick=()=>{if(clip?.replay)$('replay').click()};
$('seek').oninput=e=>{
 if(!clip?.replay)return;
 clip.focus=null;hudKey='';
 const index=Number(e.target.value)/1000*(duration(clip)-1);
 clip.start=(clip.paused??now())-index/replayRate(clip);
 Object.assign(clip,{anchor:index,clockOff:null,clockStarted:false,gasp:false,hush:false,landed:false});
 if(output||pocketReturns.size||replayRack)silence();
 clip.cursor=null;clip.seekAt=index;
 dirty=true
};
const points=new Map();
let pulled=false,dragState=null;
let placing=false,pinch=0,drag,center,beforePinch,lastTap=0,lastPoint,eyeDrag,tapCandidate;
const distance=()=>{const [a,b]=[...points.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
function trackTap(e){
 if(tapCandidate?.id===e.pointerId&&Math.hypot(e.x-tapCandidate.x,e.y-tapCandidate.y)>5)tapCandidate=null
}
function move(e){
 if(!points.has(e.pointerId))return;
 trackTap(e);
 points.set(e.pointerId,e);
 if(points.size===2){
  choseView=true;eyeDrag=null;
  const d=distance(),[a,b]=[...points.values()],x=(a.x+b.x)/2,y=(a.y+b.y)/2;
  if(!pinch&&beforePinch&&!moving&&beforePinch.state===s){
   angle=beforePinch.angle;
   if(s===beforePinch.state&&ready())Object.assign(cue(),beforePinch.position);
   dirty=true
  }
  if(pinch>0&&d)table.zoom(d/pinch,center.x,center.y,x-center.x,y-center.y);
  center={x,y};pinch=d;return
 }
 if(pinch||drag||points.size!==1)return;
 if(moving){
  if(orbitOrigin){const dx=e.x-orbitOrigin.x,dy=e.y-orbitOrigin.y;if(panMode)table.zoom(1,e.x,e.y,dx,dy);else table.orbit(dx,dy)}
  orbitOrigin={x:e.x,y:e.y};return
 }
 if(!ready()||beforePinch?.state!==s)return;
 if(eyeDrag&&eyeDrag.id===e.pointerId){
  const dx=e.x-eyeDrag.x,dy=e.y-eyeDrag.y;
  if(eyeDrag.dragged||Math.hypot(dx,dy)>5){
   eyeDrag.dragged=true;angle=eyeDrag.angle+dx*.95/(innerWidth*Math.max(1,table.zoomLevel()));dirty=true
  }
  return
 }
 const q=table.point(e.clientX,e.clientY);if(!q)return;
 const c=cue();
 if(placing){
  if(host?host.legal(q.x,q.z):legal(s,q.x,q.z)){c.x=q.x;c.z=q.z;dirty=true}
 }else if(Math.hypot(q.x-c.x,q.z-c.z)>1){angle=Math.atan2(q.x-c.x,c.z-q.z);dirty=true}
}
canvas.onpointerdown=e=>{
 if(e.button===0&&!skipCamera.hidden){
  const aiming=sight.active;
  skipScene();if(!aiming)return
 }
 if(e.button!==0||drag||points.size>=2)return;
 canvas.setPointerCapture(e.pointerId);points.set(e.pointerId,e);
 if(moving){orbitOrigin=null;move(e);return}
 if(points.size===1){
  beforePinch={angle,state:s,position:{x:cue().x,z:cue().z}};
  if(lastTap&&lastPoint.state===s&&lastPoint.type===e.pointerType&&e.timeStamp>=lastTap&&
     e.timeStamp-lastTap<285&&Math.hypot(e.x-lastPoint.x,e.y-lastPoint.y)<26){
   if(table.zoomLevel()>1.01)table.home();
   else table.zoom(3,e.x,e.y,0,0);
   lastTap=0;
   if(lastPoint.state===s&&ready()){angle=lastPoint.angle;Object.assign(cue(),lastPoint.position)}
   pinch=-1;dirty=true;return
  }
  lastTap=0;
  tapCandidate={...beforePinch,id:e.pointerId,type:e.pointerType,x:e.x,y:e.y,time:e.timeStamp}
 }else {lastTap=0;tapCandidate=null}
 const q=table.point(e.clientX,e.clientY);
 placing=!!(q&&s.hand&&Math.hypot(q.x-cue().x,q.z-cue().z)<3.5);
 if(points.size===1&&table.eye()&&ready()&&!placing){eyeDrag={id:e.pointerId,x:e.x,y:e.y,angle,dragged:false};return}
 move(e)
};
canvas.onpointermove=move;
canvas.onpointerup=e=>{
 trackTap(e);
 if(tapCandidate?.id===e.pointerId){
  lastTap=tapCandidate.time;lastPoint=tapCandidate;tapCandidate=null
 }
 if(eyeDrag?.id===e.pointerId&&!eyeDrag.dragged&&!pinch&&ready()&&beforePinch?.state===s){
  const q=table.point(e.clientX,e.clientY),c=cue();
  if(q&&Math.abs(q.x)<=25&&Math.abs(q.z)<=50&&Math.hypot(q.x-c.x,q.z-c.z)>2){
   angle=Math.atan2(q.x-c.x,c.z-q.z);dirty=true
  }
 }
};
canvas.onpointercancel=e=>{if(tapCandidate?.id===e.pointerId)tapCandidate=null};
canvas.onlostpointercapture=e=>{if(tapCandidate?.id===e.pointerId)tapCandidate=null;points.delete(e.pointerId);if(eyeDrag?.id===e.pointerId)eyeDrag=null;if(!points.size){pinch=0;orbitOrigin=null}};
let pullHint='';
function powerLabel(p=0){
 const label=power.querySelector('span'),fixed=lockedPower();
 label.textContent=p>=1?'MAX · 100%':p?powerPercent(p)+'%':fixed?'힘 '+fixed+'%':innerHeight<=540?'당겨 샷':'당겨서 샷';
 if(!p){const sub=document.createElement('small');sub.textContent=fixed?'고정 · 탭해서 확인':'탭해서 힘 조절';label.append(sub)}
}
function charge(p,release=false){
 if(lockedPower())p=p>.045?lockedPower()/100:0;
 const block=p>0&&ready()?bridgeAt(p):null;
 if(!release)winding(block?0:p);
 // The solver can run while a pull is held. A release still uses the
 // last pointer coordinates, even if the last move was coalesced.
 if(!release){
  if(drag&&!s.online&&!mission&&!review&&p!==force&&p>.045&&!block)schedulePreparation(p,drag);
  else if(preparation?.gesture&&(!drag||p<=.045||block))cancelPreparation()
 }
 power.classList.toggle('charging',p>0);
 power.style.setProperty('--charge-ink',cssTint(p));
 const path=!block&&p>.045&&ready()&&!s.online?guideSegments(s,angle,[side,top,lift],p):null;
 pullHint=path?.path?flightHint(path):path?(path.short?(path.q.hit?'첫 공까지 힘이 부족해요':'쿠션 앞에서 멈춰요'):contactReadout(path.q)):'';
 hudKey='';
 force=p;power.querySelector('i').style.transform='scaleX('+p+')';
 power.classList.toggle('maximum',!block&&p>=1&&arcade&&!reducedFX?.matches);
 powerLabel(p)
 dirty=true
}
function flightHint(path){
 return path.short?'테이블 위에서 멈춰요':path.kind==='off'?'장외 주의':path.kind==='pot'?'흰 공 포켓 주의':path.q.hit?path.q.hit.n+'번 공 접촉':'쿠션 방향'
}
function contactReadout(q){
 if(!q.hit)return '쿠션 방향';
 const c=cue(),x=q.hit.x-c.x,z=q.hit.z-c.z;
 const overlap=Math.max(0,1-Math.abs(x*Math.cos(angle)+z*Math.sin(angle))/(s.embedded?2.2:2.24));
 const target=s.carom?(q.hit.n>=2?'빨간 공':'상대 공'):q.hit.n+'번 공';
 return target+' · 두께 '+Math.round(100*overlap)+'%'
}
function nudgeSound(){
 if(arcade&&enabled&&!s.online&&!reducedFX?.matches&&!document.hidden)clicker.tap(audio,output,bufferFor,now())
}
function fineAim(delta){
 nudgeSound();angle+=delta;dirty=true;
 if(!s.online){
  const path=guideSegments(s,angle,[side,top,lift],lockedPower()?lockedPower()/100:undefined);
  toast(path.path?flightHint(path):contactReadout(path.q))
 }
}
// Prepare only after the slider settles. No UI, turn or record changes until
// confirmation. If the computation is incomplete, use the normal live path.
let preparation,prepareTimer;
function cancelPreparation(){
 clearTimeout(prepareTimer);preparation=null;host?.cancelPreparation?.()
}
function preparedShot(p){
 if(preparation?.shot&&preparation.owner===s&&preparation.key===preparationKey(p))return preparation.shot
}
function preparationKey(p){
 return JSON.stringify([s.rule,s.turn,s.shots,s.hand,s.team,s.balls,s.bankV,angle,p,side,top,lift])
}
function schedulePreparation(p=Number($('strength').value)/100,gesture=null){
 cancelPreparation();
 if(review||mission||s.online||document.hidden||host&&!host.prepare)return;
 if(!Number.isFinite(p)||p<.05||p>1||bridgeAt(p))return;
 const owner=s,entry=preparation={owner,gesture,key:preparationKey(p)};
 const valid=()=>entry===preparation&&owner===s&&ready()&&!moving&&!document.hidden&&
  (gesture?drag===gesture&&dragState===owner&&force===p&&!panel.open&&!precision.open:
   precision.open&&precisionState===owner);
 prepareTimer=setTimeout(()=>{
  if(!valid()||entry.key!==preparationKey(p))return;
  const iterator=host?null:prepareShot(s,angle,p,side,top,lift);
  const advance=host?host.prepare(angle,p,side,top,cue().x,cue().z,canLift?tableStroke(p,side,top,lift):null):()=>{
   const part=iterator.next();
   if(part.done)entry.shot=part.value;
   return part.done
  };
  if(!advance)return;
  function slice(){
   if(!valid())return;
   const deadline=now()+3;
   do{if(advance())return}while(now()<deadline);
   prepareTimer=setTimeout(slice,0)
  }
  slice()
 },110)
}
addEventListener('pagehide',cancelPreparation);
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelPreparation()});
function dockPower(){
 const c=cue(),view=table.cueOffset?.(c);
 // Offsets are projected percentages relative to the centre of the viewport.
 const [x,y]=view??[c.x,c.z*.66];
 precision.classList.toggle('dockLeft',x>18);
 precision.classList.toggle('dockTop',y>Math.min(28,46-13500/innerHeight))
}
addEventListener('resize',()=>{if(precision.open)dockPower()});
// A touch release can put a new modal button under the finger. Chrome
// then retargets that same gesture's compatibility click to the new button.
// Require an independent down event, without imposing an arbitrary delay on
// a fast second tap, keyboard activation or assistive technology.
let openedOnRelease=false;
addEventListener('pointerdown',()=>{openedOnRelease=false},true);
addEventListener('keydown',()=>{openedOnRelease=false},true);
precision.addEventListener('click',e=>{
 if(!openedOnRelease||!e.detail)return;
 e.preventDefault();e.stopImmediatePropagation()
},true);
function showPrecision(){
 precision.showModal();crowdPlayer.focus(true)
}
function openPrecision(release=false){
 if(!canAdjust())return;
 openedOnRelease=release;
 precisionState=s;
 refreshStrength();dockPower();
 showPrecision();if(+$('strength').value===100&&!bridgeAt())winding(1,true);schedulePreparation()
}
function refreshStrength(){
 dirty=true;
 if(lockedPower())$('strength').value=String(lockedPower());
 const strength=$('strength').value;
 $('strengthValue').toggleAttribute('data-full',+strength===100);
 precision.style.setProperty('--charge-ink',cssTint(Number(strength)/100));
 $('strengthValue').textContent=(lockedPower()?'고정 · ':+strength===100?'MAX · ':'')+strength+'%';
 const blocked=bridgeAt(Number(strength)/100);
 $('precisionShoot').disabled=!!blocked;
 $('precisionShoot').hidden=!!blocked?.minimum;
 $('bridgeRaise').hidden=!blocked?.minimum;
 if(blocked?.minimum)$('bridgeRaise').textContent='큐 '+blocked.minimum+'°로 세우기';
 $('strengthHint').classList.toggle('obstructed',!!blocked);
 precision.classList.toggle('maximum',!blocked&&+strength===100&&arcade&&!reducedFX?.matches);
 $('strength').setAttribute('aria-valuetext',strength+'%');
 if(blocked){
  $('strengthHint').textContent=obstructionText(blocked,true);
  winding(0);return
 }
 const guide=guideSegments(s,angle,[side,top,lift],Number(strength)/100);
 $('strengthHint').textContent=guided?'시범 조준 · 기록 없이 연습해요':guide.path?lift+'° · '+flightHint(guide):guide.short?(guide.q.hit?'이 힘으로는 첫 공에 닿기 어려워요.':'쿠션 앞에서 멈춰요.'):s.online?'원하는 힘을 정한 후 샷을 누르세요.':contactReadout(guide.q)
}
$('strength').oninput=()=>{
 if(precision.open&&!lockedPower())nudgeSound();
 refreshStrength();
 if(precision.open){if(!$('precisionShoot').disabled)winding(Number($('strength').value)/100,true);schedulePreparation()}
};
$('precisionCancel').onclick=()=>{cancelPreparation();winding(0);precision.close()};
$('precisionShoot').onclick=()=>{
 const requested=now();
 if(host)sync();
 const valid=precision.open&&ready()&&precisionState===s&&!moving;
 const p=Number($('strength').value)/100;
 if(valid&&bridgeAt(p)){refreshStrength();return}
 precision.close();
 if(valid&&Number.isFinite(p)&&p>=.05&&p<=1)hit(p,requested);
 cancelPreparation()
};
precision.addEventListener('close',()=>{
 if(!precision.open){
  clicker.stop();
  const shooting=!!(clip||host?.anim());
  crowdPlayer.focus(false,shooting);
  openedOnRelease=false;cancelPreparation();precisionState=null;
  if(!shooting)winding(0);else pressure(false)
 }
 if(guided&&!clip&&s.winner===null&&!precision.open){guided=false;aim()}
 dirty=true
});
power.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)openPrecision()}});
power.addEventListener('click',e=>{if(e.detail===0)openPrecision()});
power.onpointerdown=e=>{if(e.button!==0||!ready()||moving||drag||points.size)return;power.setPointerCapture(e.pointerId);pulled=false;dragState=s;drag=e};
power.onpointermove=e=>{if(drag&&drag.pointerId===e.pointerId){charge(dragPower(Math.hypot(e.x-drag.x,e.y-drag.y),innerWidth));if(force>.045)pulled=true}};
power.onpointerup=e=>{
 if(!drag||drag.pointerId!==e.pointerId)return;
 if(host)sync();
 // A release can arrive without the last move. Use its final position
 // only for an active pull, never turn a tap or a cancelled drag into a shot.
 let p=force;
 if(p>.045&&Number.isFinite(e.x)&&Number.isFinite(e.y)){
  p=dragPower(Math.hypot(e.x-drag.x,e.y-drag.y),innerWidth)
 }
 const valid=dragState===s&&!moving&&!panel.open&&!precision.open&&!document.hidden;
 drag=null;dragState=null;
 const shooting=valid&&ready()&&p>.045;
 // A release can be the only sample below MAX. Going straight to the
 // final power cuts the MAX voice and starts the same band as a move.
 if(shooting&&!lockedPower()&&p!==force)winding(bridgeAt(p)?0:p);
 charge(0,shooting);
 if(!valid)return;
 if(shooting){hit(p);if(preparation?.gesture)cancelPreparation()}
 else if(ready()&&!pulled)openPrecision(true)
 else if(ready())toast('샷을 취소했어요')
};
function cancelGesture(){
 drag=null;dragState=null;pulled=false;
 charge(0);pulse.stop(true);pull.stop(true);
 points.clear();pinch=0;eyeDrag=null;orbitOrigin=null;beforePinch=null;tapCandidate=null;lastTap=0
}
addEventListener('blur',cancelGesture);
power.onpointercancel=power.onlostpointercapture=e=>{if(drag?.pointerId!==e.pointerId)return;drag=null;dragState=null;charge(0)};
function canAdjust(){
 return !advice.open&&ready()&&!document.hidden&&!moving&&!drag&&!points.size&&!precision.open&&!panel.open&&!$('english').open
}
for(const sign of [-1,1]){
 const el=$(sign===1?'plus':'minus');let timer,owner,repeated=false;
 const stop=()=>{clearInterval(timer);timer=null};
 el.onpointerdown=e=>{
  if(e.button!==0||!canAdjust()||timer!=null)return;
  owner=s;repeated=false;
  el.setPointerCapture(e.pointerId);
  timer=setInterval(()=>{
   if(owner!==s||!canAdjust()){stop();return}
   repeated=true;fineAim(sign*.002)
  },45)
 };
 el.onpointerup=el.onpointercancel=el.onlostpointercapture=stop;
 addEventListener('blur',stop);
 document.addEventListener('visibilitychange',stop);
 el.onclick=e=>{
  if(!canAdjust()||e.detail&&(owner!==s||repeated))return;
  fineAim(sign*.0018)
 }
}
function cameraMode(on){
 if(drag||points.size)return;
 if(on){choseView=true;sight.pause()}
 if(clip?.replay)pauseReplay(on||clip.held);
 moving=on;panMode=on&&table.zoomLevel()>1.01;updateViewMode();lastTap=0;orbitOrigin=null;hudKey='';dirty=true;
 $('controls').hidden=on;$('views').hidden=!on;
 $('cam').setAttribute('aria-expanded',String(on));
 $('msg').classList.toggle('camera',on);canvas.classList.toggle('moving',on);
 if(on)$('homeView').focus({preventScroll:true});else $('cam').focus({preventScroll:true})
}
function updateViewMode(){
 const el=$('viewMode');el.hidden=!moving||table.zoomLevel()<=1.01;
 el.textContent=panMode?'이동':'회전';
 el.setAttribute('aria-label',panMode?'화면 이동 중 · 눌러서 회전':'화면 회전 중 · 눌러서 이동');
 el.setAttribute('aria-pressed',String(panMode))
}
$('viewMode').onclick=()=>{panMode=!panMode;updateViewMode()};
$('zoom').onclick=()=>{
 if(drag||points.size)return;
 choseView=true;sight.pause();
 const z=table.zoomLevel(),next=z<1.95?2:z<3.95?4:z<5.95?6:1;
 if(next===1){table.home();panMode=false;updateViewMode();return}
 const layout=clip?.replay?clip.base:s,c=layout.balls[layout.cue||0];
 const target=ray(layout,clip?.replay?clip.direction:angle,layout.embedded?1.1:undefined).hit??c;
 table.focus(next,target.x,target.z);if(moving){panMode=true;updateViewMode()}
};
$('cam').onclick=()=>cameraMode(true);
$('doneView').onclick=()=>cameraMode(false);
for(const mode of ['home','over','cue'])$(mode+'View').onclick=()=>{choseView=true;sight.pause();table.preset(mode,clip?.replay?clip.direction:angle,clip?.replay?clip.base.balls[clip.base.cue||0]:cue());panMode=false;updateViewMode()};
canvas.addEventListener('wheel',e=>{
 if(e.ctrlKey)return;e.preventDefault();
 choseView=true;sight.pause();table.zoom(Math.exp(-e.deltaY*.0015),e.clientX,e.clientY,0,0)
},{passive:false});
$('spin').onclick=()=>{updateLift(lift);$('english').showModal()};
// Native buttons offer precise spin control without a pointer or drag gesture.
for(const [id,x,y] of [['spinLeft',-.1,0],['spinRight',.1,0],['spinUp',0,.1],['spinDown',0,-.1]]){
 $(id).onclick=()=>spin(side+x,top+y)
}
$('disc').onpointerdown=e=>{if(e.button!==0)return;$('disc').setPointerCapture(e.pointerId);$('disc').onpointermove(e)};
$('disc').onpointermove=e=>{if(!(e.buttons&1)||!$('disc').hasPointerCapture(e.pointerId))return;const r=$('disc').getBoundingClientRect();spin((e.x-r.x-r.width/2)/(r.width*.391),(r.height/2-e.y+r.y)/(r.height*.391))};
$('reset').onclick=()=>spin(0,0,0);$('ok').onclick=()=>$('english').close();
// World events use 600 Hz ticks, standalone events use seconds.
const moment=$('moment');
function listMoments(){
 moment.hidden=true;
 moment.replaceChildren();
 if(!last||(!last.events?.length&&!last.pass)||clip?.replay||(!ready()&&s.winner===null))return;
 const name=n=>last.base.carom?['흰 공','노란 공','빨간 공 1','빨간 공 2'][n]:n?n+'번 공':'흰 공';
 moment.add(new Option('지난 샷 · 장면 선택',''));
 const contactList=[];
 const number=i=>last.base.balls[i]?.n;
 if(last.base.carom&&last.pass){
  const {ci,other}=last.pass,t=last.pass.t/60,text=t.toFixed(2)+'초 · 아슬아슬한 순간';
  moment.add(new Option(text,String(t)));
  contactList.push({label:text,ids:[number(ci),number(other)]})
 }
 const peak=last.frames.reduce((index,f,i)=>(f.height||0)>(last.frames[index].height||0)?i:index,0);
 if(peak&&last.frames[peak].height>.3){
  const text=(peak/60).toFixed(2)+'초 · 점프 최고점';
  moment.add(new Option(text,String(peak/60)));
  contactList.push({label:text,ids:[number(last.base.cue||0)]})
 }
 for(const e of last.events){
  const t=last.world?(e.bankTime??e.railTurn?.t??e.pocketTime??e.hitTime??e.s/10)/60:e.t;
  if(!Number.isFinite(t)||t<0)continue;
  const type=last.world?e.t:e.type,b=last.world?number(e.b):e.n;
  const label=type==='hit'?name(last.world?number(e.a):e.from)+' → '+name(b):
   type==='cush'||type==='rail'?name(b)+' 쿠션':type==='pot'||type==='pocket'?name(b)+' 포켓':type==='land'?name(b)+' 착지':type==='off'?'장외':'';
  if(label){
   const text=t.toFixed(2)+'초 · '+label;
   moment.add(new Option(text,String(t)));
   // A break can have multiple contacts in the very same physics step.
   contactList.push({label:text,ids:type==='hit'?[last.world?number(e.a):e.from,b]:[b]})
  }
 }
 moment.hidden=moment.options.length<2;
 const source=last;
 moment.onchange=()=>{
  if(!moment.value||last!==source||clip||(!ready()&&s.winner===null))return;
  const index=Math.min(last.frames.length-1,+moment.value*60);
  const t=now();
  const record=contactList[moment.selectedIndex-1];
  if(!record)return;
  const at=frame(last.base,last.frames,index,last.world,peak?timeline(last).marks:null);
  const markers=record.ids.map(id=>at.balls.find(b=>b.n===id)).filter(Boolean);
  clip={...last,replay:true,anchor:index,clockOff:null,clockStarted:false,dismissed:false,gasp:false,hush:false,landed:false,seekAt:index,held:true,focus:{label:record.label,markers},paused:t,start:t-index/.03};
  beginReplay();dirty=true;hudKey=''
 }
}
function showAchievements(){
 const section=$('achievements');
 section.hidden=!!daily||!!round||custom||!!clip?.replay;
 if(section.hidden)return;
 const {badges,first,review}=practiceReport(best);
 const total=badges.filter(b=>b.done===b.total).length;
 $('badgeSummary').textContent='내 업적 '+total+'/'+badges.length+' · 한 번에 성공 '+first+'/'+best.length;
 $('badges').replaceChildren(...badges.map(b=>{
  const item=document.createElement('span');
  item.textContent=b.name+' '+b.done+'/'+b.total;
  if(b.done===b.total){item.className='complete';item.textContent+=' ✓'}
  return item
 }));
 const button=$('review');
 button.hidden=review<0;
 $('badgeNote').textContent=first===best.length?'모든 미션에서 한 번에 성공한 기록이 있어요.':
  review<0?'같은 종류의 미션을 모두 깨면 체크가 표시돼요.':
  best[review]?'가장 많이 시도했던 미션의 최고 기록은 '+best[review]+'회예요.':'완료한 미션에 새 기록을 남겨 보세요.';
 if(review>=0){
  button.textContent=missionStages[review].title+' 다시 연습';
  button.onclick=()=>{if(!clip&&panel.open){section.open=false;choosePractice(review)}}
 }
}
$('jumpReplay').onclick=()=>{
 if(!last||clip||!arcade||reducedFX?.matches||!ready()&&s.winner===null)return;
 const jump=timeline(last).jump;if(!jump)return;
 if(moving)cameraMode(false);
 beginReplay();clip={...last,reel:{begin:jump.begin,finish:jump.finish,jump},cut:0,replay:true,start:now()};
 dirty=true;hudKey=''
};
function returnToResult(){
 if(!reviewingResult)return false;
 const {root,button,display}=reviewingResult;
 reviewingResult=null;
 if(!root.isConnected)return false;
 panel.close();root.style.display=display;
 const focus=reducedFX?.matches?root.querySelector('[data-bl="again"]'):button;
 focus?.focus({preventScroll:true});return true
}
function showDecider(shot,award){
 const root=finalStage;
 if(!root?.isConnected||s.online||host?.watching||!timeline(shot).reel)return;
 const holder=root.querySelector('.game-result-extra')||root.querySelector('.game-result-actions')||root;
 if(root.querySelector('[data-decider]'))return;
 const button=root.ownerDocument.createElement('button');
 button.type='button';button.dataset.decider='';button.className='btn';
 button.style.cssText='display:block;margin:9px auto 0;width:min(100%,292px);min-height:43px;padding:7px 9px;border-radius:14px;border:1px solid #b38b4c;background:linear-gradient(165deg,#213140,#0e1a27);color:#ffe6ae;font-size:14px;font-weight:700;line-height:1.4;white-space:normal;touch-action:manipulation';
 button.textContent=deciderName(award)+' · 세 각도로 보기';
 button.onclick=e=>{
  e.preventDefault();e.stopPropagation();
  if(clip||root!==finalStage||!root.isConnected||reducedFX?.matches||s.winner===null||s.online)return;
  clearReaction();curtain?.();
  if(!startReel(shot,award))return;
  reviewingResult={root,button,display:root.style.display};
  root.style.display='none';
  requestAnimationFrame(()=>{if(clip?.replay)$('stopReplay').focus({preventScroll:true})})
 };
 if(reducedFX?.matches)button.style.display='none';
 holder.append(button)
}
function deciderName(award){
 if(award?.tier===10&&award?.perfect)return '퍼펙트 · 10연속';
 return award?.perfect?awardNames.perfect:award?.tier===10?'10연속 결정구':
  award?.skill?.kind==='jump'?'점프 샷':award?.final?'결정구':'명장면'
}
// Keyboard and pointer input normally retire the previous cutaway.
// A direct button activation can arrive without either input event.
function beginReplay(){
 clearReaction();clearLight();panel.close()
}
function startReel(shot,award){
 const reel=awardReel(shot,timeline(shot).reel,award);
 if(!reel)return false;
 beginReplay();clip={...shot,reel,cut:0,replay:true,start:now()};dirty=true;hudKey='';
 return true
}
$('highlights').onclick=()=>{
 if(!last||clip||reducedFX?.matches||!ready()&&s.winner===null)return;
 startReel(last,lastAward)
};
function highlights(){
 $('openingFilm').disabled=!arcade||!!reducedFX?.matches||!!clip;
 const r=last&&!clip&&(ready()||s.winner!==null)?timeline(last).reel:null;
 $('jumpReplay').hidden=!r||!arcade||!!reducedFX?.matches||!timeline(last).jump;
 $('highlights').hidden=!r||!!reducedFX?.matches;
 if(r)$('highlights').textContent=deciderName(lastAward)+' · 세 각도로 보기';
 gallery.hidden=!arcade||reducedFX?.matches||!r?.title;
 if(!gallery.hidden)gallery.querySelector('span').textContent=r.title
}
function showRound(all){
 const score=$('strokeSummary'),bestTotal=round.best,stage=missionStages[missionIndex];
 score.hidden=false;
 score.textContent='합계 '+strokeCount()+'타 · '+(bestTotal?'내 최고 '+bestTotal+'타':'최소 5타')+(round.saved?'':' · 이 창에서만 유지');
 if(all){
  $('title').textContent=round.gain!==null?'최고 기록 달성!':'최소 타수 도전 완료';
  const perfect=round.total===missionStages.length;
  let msg=perfect?'다섯 미션을 모두 한 번에 성공했어요.':'';
  if(round.gain)msg+=' 지난 기록보다 '+round.gain+'타 줄였어요.';
  else if(!perfect){
   if(round.gain===0)msg='첫 완주예요. 다음엔 한 타 더 줄여 보세요.';
   else msg=bestTotal===round.total?'최고 기록과 같아요.':'최고 기록보다 '+(round.total-bestTotal)+'타 더 쳤어요.'
  }
  $('guide').textContent=msg.trim()
 }else{
  $('title').textContent=(missionIndex+1)+'/'+missionStages.length+' · '+stage.title+(missionWon?' 성공':'');
  if(missionWon)$('guide').textContent='이번 미션 '+attempt+'타 · 다음은 '+missionStages[missionIndex+1].title+'입니다.';
  else if(!previous)$('guide').textContent+=' 실패도 한 타로 세며, 5개를 끝내면 기록이 남아요.'
 }
 $('myShot').textContent='최고 기록 때의 성공 샷 보기';
 $('new').textContent=all?'다시 도전':missionWon?'다음 미션':previous?'다시 치기':'처음부터';
 const actions=$('new').parentElement;
 if(score.nextElementSibling!==actions)score.after(actions);
 if(s.winner!==null)panel.scrollTop=0
}
// The local review owns a separate table. Never send a practice shot to the host.
let archive=null,archiveKind='',pendingLocal=null;
const shelf=$('shotShelf'),entries=$('savedShots'),section=$('savedGroup');
function shotArchive(){
 if(mission||host?.online||host?.watching||host&&!host.review)return;
 const kind=host?.kind||(s.rule===9?'nine':'eight');
 if(archiveKind!==kind){
  let storage;try{storage=localStorage}catch{}
  archiveKind=kind;archive=notebook(kind,storage)
 }
 return archive
}
function hostShot(anim){
 return {thinking,lost:anim.lost,foul:anim.foul,won:anim.won,scored:anim.scored,frames:anim.frames,events:anim.events,
  base:s,world:true,byPlayer:playerStroke,direction:anim.angle??angle,power:anim.power,contact:anim.contact}
}
host?.registerInstant?.(shot=>{
 if(host.online||review)return;
 // Capture the pre-shot layout before the host switches turns. Do not
 // trigger automatic replays or reactions for reduced-motion players.
 sync();
 last=hostShot(shot);last.lottery=1;lastAward=null;
 playerStroke=false;hudKey='';dirty=true
});
host?.registerLocal?.((state,scored)=>{
 const pending=pendingLocal;pendingLocal=null;
 if(pending&&pending.state===state&&!review)shotArchive()?.record(pending.row,scored)
});
function reviewReady(){
 return !review&&!clip&&!moving&&!drag&&!points.size&&(!host||!host.anim()&&!host.ai())&&
  (ready()||s.winner!==null)&&!host?.online&&!host?.watching
}
function reviewTape(base,a,p,x,y,h){
 if(host)return host.review(base,a,p,x,y,tableStroke(p,x,y,h));
 const shot=shoot(base,a,p,x,y,h);
 return {...shot,scored:!!scoringRun(null,{...shot,base}).count}
}
function loadPosition(row){
 return rebuild(row,archiveKind,host?.review)
}
// Resolve a stored shot only after opening the shelf. Space the work over
// separate repaints and cancel when the user resumes play or changes tabs.
let cancelCards=()=>{};
function previewShots(cards){
 let pending=0;
 function render(){
  if(!panel.open||!shelf.open||document.hidden||!cards.length||!reviewReady())return;
  const {row,figure,canvas,detail,cut}=cards.shift();
  if(!figure.isConnected)return;
  const saved=storedTape(row);
  if(saved){
   const data=timeline(saved),chart=mapShot(saved);
   if(chart){
    paintStroke(canvas,saved.base,chart);
    const tag=document.createElement('strong');
    const skill=shotSkill(saved,data);
    tag.textContent=awardNames[skill?.kind]||(saved.winning?'결정구':saved.scored?'득점':chart.stopped?'수구 이탈':'다시 도전');
    detail.replaceChildren(tag,caption(saved.base,chart)+'\n'+((saved.frames.length-1)/60).toFixed(1)+'초 · 큐 '+row.contact[2]+'°');
    if(data.reel&&arcade&&!reducedFX?.matches){
     cut.hidden=false;
     cut.onclick=()=>{
      if(!reviewReady()||!arcade||reducedFX?.matches)return;
      clearReaction();leaveCrowd();startReel(saved,{skill})
     }
    }
   }
  }else detail.textContent='현재 규칙과 달라요.';
  if(cards.length)pending=requestAnimationFrame(render)
 }
 if(cards.length)pending=requestAnimationFrame(render);
 cancelCards=()=>cancelAnimationFrame(pending)
}
function listShots(){
 cancelCards();
 const cards=[];
 const store=shotArchive();
 shelf.hidden=!store||!!review;
 if(shelf.hidden)return;
 const rows=store.read(section.value),pinned=store.read('pinned');
 shelf.querySelector('summary').textContent='내 샷 · 복기와 명장면 '+pinned.length+'/6';
 const status=$('shelfHint');
 status.textContent=!store.saved?'저장 공간을 쓸 수 없어 이 창에서만 보관해요.':
  !reviewReady()?'내 차례에 복기할 수 있어요.':
  !rows.length?section.value==='pinned'?'최근 샷에서 별을 눌러 저장하세요.':'직접 친 샷이 여기에 남아요.':
  section.value==='pinned'?'별을 다시 누르면 명장면에서 빠져요.':'최근 3개를 보관해요. 별을 누르면 명장면에 남아요.';
 entries.replaceChildren(...rows.map((row,i)=>{
  const li=document.createElement('li'),title=document.createElement('span');
  title.textContent=(row.turn+1)+'P · '+(row.shots+1)+'번째 샷 · '+(row.scored?'성공':'실패')+' · '+powerPercent(row.power)+'%';
  li.append(title);
  function button(text,action){
   const btn=document.createElement('button');btn.textContent=text;btn.type='button';
   btn.onclick=action;li.append(btn);return btn
  }
  if(shelf.open&&reviewReady()&&window.CanvasRenderingContext2D){
   const figure=document.createElement('figure'),canvas=document.createElement('canvas'),detail=document.createElement('figcaption');
   canvas.setAttribute('aria-hidden','true');figure.append(canvas,detail);li.append(figure);
   const cut=document.createElement('button');
   cut.type='button';cut.dataset.reviewCuts='';cut.textContent='세 각도로 보기';cut.hidden=true;
   cards.push({row,figure,canvas,detail,cut});
  }
  const active=store.pinned(row);
  const star=button(active?'★':'☆',()=>{
   if(active)store.unpin(row);
   else if(!store.pin(row)){status.textContent='명장면 6개가 찼어요. 별을 하나 해제하고 다시 저장하세요.';return}
   listShots();
   (entries.children[i]?.querySelector('button')||section).focus({preventScroll:true})
  });
  star.setAttribute('aria-pressed',String(active));
  star.setAttribute('aria-label',title.textContent+' 명장면 '+(active?'해제':'저장'));
  button('재생',()=>watchSaved(row)).disabled=!reviewReady();
  button('다시 치기',()=>tryPosition(row)).disabled=!reviewReady();
  const card=cards.at(-1);
  if(card?.row===row)li.append(card.cut);
  return li
 }));
 previewShots(cards)
}
section.onchange=listShots;
shelf.ontoggle=()=>{if(shelf.open&&panel.open)listShots();else cancelCards()};
panel.addEventListener('close',()=>{if(!panel.open)cancelCards()});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)cancelCards();
 else if(panel.open&&shelf.open)listShots()
});
function storedTape(row){
 const base=loadPosition(row);if(!base)return;
 const tape=reviewTape(base,row.angle,row.power,...row.contact);
 if(!tape||tape.scored!==row.scored)return;
 const shot={...tape,base,world:!!host,direction:row.angle,power:row.power,contact:row.contact,lottery:1};
 shot.winning=winningBall(shot);
 return shot
}
function watchSaved(row){
 if(!reviewReady())return;
 const tape=storedTape(row);
 if(!tape){$('shelfHint').textContent='현재 규칙으로 결과가 달라져 재생할 수 없어요.';return}
 panel.close();clearReaction();
 clip={...tape,replay:true,demo:'저장한 샷 · 힘 '+powerPercent(row.power)+'%',start:now()};
 dirty=true;hudKey=''
}
function tryPosition(row){
 if(!reviewReady()||!loadPosition(row))return;
 review={row,s,last,angle,contact,lastStriker,lastAim,spin:[side,top,lift],quiet,thinking,note,until,
  strength:$('strength').value,badge:$('runBadge').hidden,aimSince,summary};
 $('runBadge').hidden=true;
 resetPosition()
}
function resetPosition(){
 panel.close();cancelPreparation();resetPlayback();clearLight();clearReaction();leaveCrowd();
 const {row}=review;
 s=loadPosition(row);last=clip=null;review.result=null;aimSince=null;
 angle=row.angle;spin(...row.contact);
 $('strength').value=String(Math.max(5,powerPercent(row.power)));
 dirty=true;hudKey='';note='';until=0
}
$('backToMatch').onclick=()=>{
 if(!review||clip)return;
 panel.close();cancelPreparation();resetPlayback();clearReaction();leaveCrowd();
 const saved=review;review=null;
 ({s,last,angle,contact,lastStriker,lastAim,quiet,thinking,note,until,aimSince,summary}=saved);
 spin(...saved.spin);$('strength').value=saved.strength;$('runBadge').hidden=saved.badge;
 dirty=true;hudKey='';openMenu()
};
function reviewMenu(){
 $('backToMatch').hidden=!review;
 if(!review){
  if(host)$('new').textContent='새 경기';
  if(!mission&&!tour)$('resume').textContent='계속하기';
  return
 }
 $('setup').hidden=$('tourCard').hidden=$('selectGame').hidden=$('sceneBook').hidden=true;
 $('title').textContent=review.result?review.result.scored?'복기 성공!':'한 번 더 도전해 보세요':'다시 치기';
 $('guide').textContent=(review.result?.note||'방향과 힘을 바꿔 보세요.')+' 원래 경기의 점수와 차례는 그대로예요.';
 $('new').textContent='다시 치기';$('new').disabled=$('backToMatch').disabled=!!clip;
 $('resume').textContent=review.result?'결과 보기':'계속하기';
 panel.scrollTop=0
}
function openMenu(){
 bell.stop();updateBook();showMatchup();listShots();
 $('openingFilm').disabled=!arcade||!!reducedFX?.matches||!!clip;
 // Keep the exit action stable even when a short replay is about to end.
 if(!panel.open&&clip?.replay&&clip.paused==null){
  const viewing=clip;
  pauseReplay(true);
  panel.onclose=()=>{
   panel.onclose=null;
   if(clip===viewing&&!viewing.held&&!moving)pauseReplay(false)
  }
 }
 highlights();
 updateTrail();displayStats();listMoments();
 $('metrics').hidden=!summary;$('metrics').textContent=summary;
 if(mission){
  $('makeBoard').hidden=!!clip;
  $('strokeCourse').hidden=!!round||!!clip;
  $('courseSwitch').hidden=!!clip;
  $('precisionCourse').hidden=special||!!clip;
  $('setupTrick').hidden=!training||!!clip||missionWon;
  showAchievements();
  $('myShot').hidden=!!clip?.replay||!recordShot();
  $('demo').hidden=custom||!training&&!previous||!!clip?.replay||missionWon;
  practice.hidden=unlocked===0||!!clip?.replay;
  practice.replaceChildren(...missionStages.map((stage,i)=>{
   const option=new Option((i+1)+' · '+stage.title+(i>unlocked?' · 잠김':best[i]?' · 최고 '+best[i]+'회':best[i]===0?' · 완료':''),String(i));
   option.disabled=i>unlocked;return option
  }));
  practice.value=String(missionIndex);
  const all=missionWon&&missionIndex===missionStages.length-1;
  $('title').textContent=all?'모든 미션 성공!':s.winner===null?missionStages[missionIndex].title:missionWon?'미션 성공!':'다시 도전';
  $('guide').textContent=all?missionStages.length+'개 미션을 모두 성공했어요.':missionWon?missionStages[missionIndex].title+' · '+cleared+'/'+missionStages.length+' 성공':missionStages[missionIndex].hint+' 흰 공은 빠뜨리지 마세요.';
  if(previous&&s.winner!==null)$('guide').textContent=attempt+'번째 시도 · 힘 '+powerPercent(lastStriker)+'% · '+lesson(previous,missionIndex);
  if(missionWon)$('guide').textContent+=improvedFrom?' · 최고 기록 갱신 '+improvedFrom+'회 → '+attempt+'회':' · '+attempt+'번 만에 성공';
  $('new').textContent=all?'처음부터':missionWon?'다음 미션':'다시 도전';
  if(daily){
   $('title').textContent=missionWon?'오늘의 샷 성공!':missionStages[0].title;
   if(missionWon)$('guide').textContent=missionStages[0].title+' · '+attempt+'번 만에 성공'+(improvedFrom?' · 최고 기록 갱신':'');
   $('new').textContent=dailyChoice().day!==daily.day?'새로운 오늘의 샷':'다시 도전';
   if(!missionWon&&!previous)$('guide').textContent+=' 매일 자정에 바뀌어요.'
  }
  if(round)showRound(all);
  if(custom){
   $('title').textContent=missionWon?'한 수 성공!':'배치 도전';
   if(missionWon)$('guide').textContent=attempt+'번 만에 성공했어요. 같은 배치로 다시 치거나 친구에게 도전해 보세요.';
   else if(!previous)$('guide').textContent=missionStages[0].hint+' 도전 기록은 저장하지 않아요.';
   $('new').textContent='다시 도전'
  }
  if(guided&&s.winner!==null){
   $('title').textContent=missionWon?'연습 성공!':'연습 샷';
   $('guide').textContent='기록에는 반영되지 않아요. 이제 직접 조준해 보세요.';
   $('new').textContent='직접 도전'
  }
  if(clip?.demo){$('title').textContent='시범 샷';$('guide').textContent=clip.demo+' · 기록에는 반영되지 않아요.'}
  $('resume').textContent=s.winner===null?'계속하기':'당구대 보기';
  $('new').classList.toggle('gold',s.winner!==null);$('resume').classList.toggle('gold',s.winner===null);
 }else{
 $('title').textContent=!host&&s.winner!==null?players()[s.winner]+' 승리':label()+' · 경기 메뉴';
 $('guide').textContent=(s.carom?host.kind==='carom4'?'빨간 공 두 개를 모두 맞히세요.':'두 번째 공을 맞히기 전 쿠션 세 번을 거치세요.':s.rule===9?'가장 낮은 번호부터 맞혀 9번을 넣으면 승리해요.':'내 공을 모두 넣고 마지막에 8번을 넣으세요.')+'\n시점 → 샷 시점에서 큐 뒤로 이동해요.';
 }
 if(table.flat&&!mission)$('guide').textContent=$('guide').textContent.split('\n시점 →')[0]+' 2D 모드에서 화면을 눌러 조준하고 두 손가락으로 확대하세요.';
 $('new').disabled=!!clip?.demo||!!host&&!ready()||!!round&&!!clip;
 $('restartCourse').hidden=!mission||!missionIndex||!!clip||missionWon;
 if(round)$('restartCourse').hidden=!previous&&!missionWon||missionWon&&missionIndex===missionStages.length-1||!!clip?.replay;
 $('setup').hidden=!!host||mission||!!tour;$('new').hidden=!!host?.online;$('sound').textContent=enabled?'소리 켜짐':'소리 꺼짐';
 if(tour&&!review){
  tour.show($,s.winner,table);
  const actions=$('new').parentElement;
  if($('tourCard').nextElementSibling!==actions)$('tourCard').after(actions);
  if(s.winner!==null)panel.scrollTop=0
 }
 $('selectGame').hidden=!!host;
 reviewMenu();
 if(!tour&&!mission&&!review){
  const ended=!host&&s.winner!==null;
  $('new').classList.toggle('gold',ended);$('resume').classList.toggle('gold',!ended);
  if(ended)$('resume').textContent='당구대 보기'
 }
 if(!panel.open){panel.scrollTop=0;panel.showModal()}
}
$('restartCourse').onclick=()=>{
 if(!mission||clip)return;
 round?.reset();missionIndex=0;saveStage(0);panel.close();start()
};
$('menu').onclick=openMenu;$('menuClose').onclick=$('resume').onclick=()=>panel.close();
$('new').onclick=()=>{if(review){if(!clip)resetPosition();return}if(round&&clip)return;panel.close();if(host){clearReaction();resetMatchReactions();crowdPlayer.stop();
  if(!host.online&&!host.watching&&openingMode==='1')try{sessionStorage.setItem(againKey,JSON.stringify({time:Date.now(),game:host.kind}))}catch{}
  host.again()}else{
 if(daily&&dailyChoice().day!==daily.day){location.reload();return}
 if(mission&&missionWon&&!guided&&!daily){
  if(missionIndex+1<missionStages.length)missionIndex++;
  else {round?.reset();missionIndex=0;saveStage(0)}
 }
 if(round&&s.winner===null&&!previous){missionIndex=0;round.reset()}
 const retry=mission&&!missionWon&&!guided&&!!previous;
 start(retry);
 if(!mission)beginWalk(true);
 if(retry){
  angle=previous.direction;spin(...contact);
  $('strength').value=String(Math.max(5,powerPercent(lastStriker)));
  if(showTrail)toast('점선은 직전 샷의 경로예요');
 }
 }};
function toggleSound(){
 enabled=host?host.toggle():!enabled;
 if(!host){
  try{localStorage.setItem(muteKey,enabled?'0':'1')}catch{}
 }
 if(enabled)unlock();
 syncVolume();showListening()
}
$('sound').onclick=()=>{toggleSound();openMenu()};
$('setupTrick').onclick=()=>{
 if(!mission||!training||clip||missionWon)return;
 const [direction,power,y=0,x=0,elevation=0]=examples[missionIndex];
 panel.close();start(!!previous);
 guided=true;angle=direction;spin(x,y,elevation);
 $('strength').value=String(power);
 refreshStrength();dockPower();precisionState=s;showPrecision()
};
$('myShot').onclick=()=>{
 const saved=mission&&!clip&&recordShot();
 if(!saved)return;
 const [n,direction,p,x,y,h]=saved,base=missionRack(missionIndex);
 const {frames,events,next}=shoot(base,direction,p,x,y,h,saved.length===6);
 if(!missionCleared({frames,events,next,power:p},missionIndex)){
  $('myShot').hidden=true;toast('현재 규칙에서는 이 기록을 재생할 수 없어요');return
 }
 panel.close();
 clip={base,frames,events,direction,power:p,contact:[x,y,h],demo:(round?'최고 '+round.best+'타 · 이번 미션 '+n+'타':'내 최고 기록 · '+n+'회')+' · 힘 '+powerPercent(p)+'% · '+h+'°',replay:true,start:now(),paused:moving?now():null};
 dirty=true;hudKey=''
};
$('demo').onclick=()=>{
 if(!mission||custom||!training&&!previous||clip||missionWon)return;
 const [direction,power,spinY=0,spinX=0,elevation=0]=examples[missionIndex];
 const base=missionRack(missionIndex);
 const {frames,events}=shoot(base,direction,power/100,spinX,spinY,elevation);
 const demo=trickCourse?'시범 · '+elevation+'° · 힘 '+power+'% · '+(spinX?'오른쪽 80%':'중앙'):'시범 · '+power+'% · '+(spinY>0?'위 당점':spinY<0?'아래 당점':'중앙');
 panel.close();
 clip={base,frames,events,direction,power:power/100,contact:[spinX,spinY,elevation],demo,replay:true,start:now(),paused:moving?now():null};
 dirty=true;hudKey=''
};
$('replay').onclick=()=>{if(clip?.replay){resetPlayback();const demo=!restoreResult(clip)&&(clip.demo||clip.reel);clip=null;panel.close();hudKey='';dirty=true;hud();if(demo&&!returnToResult())openMenu();return}if(!last||(!ready()&&s.winner===null))return;beginReplay();clip={...last,replay:true,clockOff:null,clockStarted:false,dismissed:false,gasp:false,hush:false,landed:false,start:now(),paused:moving?now():null};dirty=true};
addEventListener('keydown',e=>{
 if(e.key==='Escape'&&(clip?.series||clip?.reel?.jump||reviewingResult)&&!panel.open){e.preventDefault();$('replay').click();return}
 if(advice.open)return;
 if(panel.open||$('english').open||precision.open||e.target===$('seek'))return;
 if(moving){
  if(e.key==='Escape')cameraMode(false);
  if(e.key.startsWith('Arrow')){
   e.preventDefault();table.orbit(e.key==='ArrowRight'?10:e.key==='ArrowLeft'?-10:0,e.key==='ArrowUp'?-10:e.key==='ArrowDown'?10:0)
  }
  return
 }
 if(e.key==='Escape'&&drag){drag=null;dragState=null;charge(0);toast('샷을 취소했어요');e.preventDefault();return}
 if(!canAdjust())return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){angle+=(e.key==='ArrowLeft'?-1:1)*.003;dirty=true;e.preventDefault()}
 if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();if(!e.repeat)hit(.65)}
});
if(mission&&layoutRequested&&!custom){
 openMenu();editBoard('유효하지 않은 코드예요. 기본 배치에서 새로 만들거나 받은 코드를 붙여 넣어 주세요.')
}
