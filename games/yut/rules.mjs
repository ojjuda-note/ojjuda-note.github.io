import {ANIMAL_COUNT} from './characters.mjs?v=20261215-yut-quality1';
import {rememberMove} from './yut-match-highlights.mjs?v=20261215-yut-quality1';
export {roundHighlights,highlightReplay} from './yut-match-highlights.mjs?v=20261215-yut-quality1';

export const HOME = -1;
export const FINISH = 29;
export const DEFAULT_MODE='island', DEFAULT_PIECES=4;
export const DEFAULT_BOARD_THEME='storybook';
export const BOARD_THEMES=Object.freeze(['storybook','forest','moonlight','winter','seaside','wood','taegeuk']);
export const TEAMS = [
  {name:'대한', color:'#ed7057', ink:'#863525', mark:'●', animalOffset:0},
  {name:'민국', color:'#239b90', ink:'#075d59', mark:'◆', animalOffset:3},
  {name:'만세', color:'#9661c5', ink:'#584078', mark:'▲', animalOffset:6},
  {name:'아자', color:'#dfad38', ink:'#735016', mark:'★', animalOffset:9},
  {name:'하늘', color:'#5397e4', ink:'#234b82', mark:'■', animalOffset:1},
  {name:'새싹', color:'#84ac54', ink:'#365715', mark:'✿', animalOffset:4},
  {name:'장미', color:'#e775a7', ink:'#853253', mark:'♥', animalOffset:7},
  {name:'밤톨', color:'#b08161', ink:'#573e2b', mark:'☾', animalOffset:10}
];
export const validTeamCount=n=>Number.isInteger(n)&&n>=2&&n<=TEAMS.length;
export const defaultTeamAnimal=(team,offset=2)=>(offset+TEAMS[team].animalOffset)%(offset<12?12:ANIMAL_COUNT);
export const BACK_DO_STICK=3, BACK_DO_LABEL='한 칸 뒤로';
export const YUT = Object.assign(['', '도', '개', '걸', '윷', '모'],{'-1':'뒤로'});
const fork = new Set([5,10,22]);

export const EVENT_NAMES=Object.freeze({back:'뒤로',carry:'업기',home:'꽝'});
function dealTiles(){
  const spots=Array.from({length:FINISH-1},(_,i)=>i+1); // Leave the exit free.
  const eventTiles={};
  for(const effect of Object.keys(EVENT_NAMES)){
    const index=Math.floor(Math.random()*spots.length);
    const [node]=spots.splice(index,1);
    eventTiles[node]=effect;
  }
  return eventTiles;
}
export function tileEffect(state,node){
  const event=state.eventTiles?.[node];
  const first=(map,effect)=>Object.keys(map??{}).find(n=>map[n]===effect);
  if(Object.hasOwn(EVENT_NAMES,event))return first(state.eventTiles,event)===String(node)?event:undefined;
  if(state.mode==='easy')return;
  // Old saved boards used a stone (or a fixed square) for the one-step penalty.
  const oldBack=state.islandTiles?state.islandTiles[node]==='stone'&&first(state.islandTiles,'stone')===String(node):node===3;
  if(oldBack&&!first(state.eventTiles,'back'))return 'back';
}
export const playerCount=state=>state?.seatSides?.length??state?.pawns?.length??0;
export function sideForSeat(state,seat){
  return Number.isInteger(seat)&&seat>=0&&seat<playerCount(state)?state.seatSides?.[seat]??seat:-1;
}
export function activeSeat(state){
  if(state?.teamMode!=='pairs')return state?.team??-1;
  return sideForSeat(state,state.turnSeat)===state.team?state.turnSeat:state.seatSides.indexOf(state.team);
}
export const isComputerTurn=state=>!!state?.computerTeams?.includes(activeSeat(state));
export function pawnOwnerSeat(state,side,index){
  if(state.teamMode!=='pairs')return side;
  const seats=state.seatSides.flatMap((team,seat)=>team===side?[seat]:[]);
  const count=state.pawns[side]?.length??0;
  return seats[Math.min(seats.length-1,Math.floor(index*seats.length/count))]??side;
}
export function animalForPawn(state,side,index){
  const seat=pawnOwnerSeat(state,side,index);
  return state.playerAnimals?.[seat]??state.teamAnimals?.[side]??defaultTeamAnimal(side,state.zodiacOffset);
}
function nextTurn(state){
  const turnSeat=(activeSeat(state)+1)%playerCount(state);
  return {turnSeat,team:sideForSeat(state,turnSeat),turn:state.turn+1};
}
function roundId(){
  if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID();
  const bytes=new Uint8Array(16);
  if(globalThis.crypto?.getRandomValues)globalThis.crypto.getRandomValues(bytes);
  else bytes.forEach((_,index)=>{bytes[index]=Math.floor(Math.random()*256);});
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=[...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
function newSeries(id,format,sides){
  return {id,format,round:1,targetWins:format==='best3'?2:1,scores:Array(sides).fill(0),winner:null,completedRounds:[]};
}
function recordRound(state){
  if(state.phase!=='won'||!Number.isInteger(state.winner)||!state.pawns[state.winner]?.every(p=>position(p)===FINISH))return state;
  const series=state.series??newSeries(state.roundId,state.matchFormat??'single',state.pawns.length);
  if(series.completedRounds.some(round=>round.roundId===state.roundId))return state;
  const scores=[...series.scores];scores[state.winner]++;
  return {...state,series:{...series,scores,winner:scores[state.winner]>=series.targetWins?state.winner:null,
    completedRounds:[...series.completedRounds,{roundId:state.roundId,winner:state.winner,turns:state.turn}]}};
}
export function newGame(count=2,zodiacOffset=2,mode=DEFAULT_MODE,pieceCounts=DEFAULT_PIECES,computerTeams=[],teamAnimals=null,options={}) {
  if(!validTeamCount(count))throw Error('2~'+TEAMS.length+'팀을 골라 주세요.');
  if (!Number.isInteger(zodiacOffset)||zodiacOffset<0||zodiacOffset>=ANIMAL_COUNT) throw new Error('동물을 골라 주세요.');
  if (mode!=='easy'&&mode!=='island') throw new Error('놀이 방식을 골라 주세요.');
  const {teamMode='individual',matchFormat='single',boardTheme=DEFAULT_BOARD_THEME}=options??{};
  if(!['individual','pairs'].includes(teamMode)||teamMode==='pairs'&&count!==4)throw Error('협동 팀전은 네 명이 두 편으로 나눠요.');
  if(!['single','best3'].includes(matchFormat))throw Error('한 판 또는 3판 2선승을 골라 주세요.');
  if(matchFormat==='best3'&&teamMode!=='pairs'&&count!==2)throw Error('3판 2선승은 두 편 대전에서 선택해요.');
  if(!BOARD_THEMES.includes(boardTheme))throw Error('윷판 모양을 골라 주세요.');
  const seatSides=Array.from({length:count},(_,seat)=>teamMode==='pairs'?seat%2:seat),sides=teamMode==='pairs'?2:count;
  let counts=Array.isArray(pieceCounts)?[...pieceCounts]:Array(count).fill(pieceCounts);
  if(teamMode==='pairs'&&counts.length===2)counts=[...counts,...counts];
  if(counts.length!==count||!counts.every(n=>[2,3,4].includes(n))||
    teamMode==='pairs'&&(counts[0]!==counts[2]||counts[1]!==counts[3]))throw Error('같은 편은 말 2~4개를 함께 사용해요.');
  if(!Array.isArray(computerTeams)||!computerTeams.every(i=>Number.isInteger(i)&&i>=0&&i<count))throw Error('컴퓨터 팀을 다시 골라 주세요.');
  const animals=teamAnimals??Array.from({length:count},(_,i)=>defaultTeamAnimal(i,zodiacOffset));
  if(!Array.isArray(animals)||animals.length!==count||!animals.every(i=>Number.isInteger(i)&&i>=0&&i<ANIMAL_COUNT))throw Error('각 팀의 동물을 골라 주세요.');
  const id=roundId();
  return {roundId:id,mode,teamMode,matchFormat,boardTheme,seatSides,pieceCounts:counts,turnSeat:0,
    series:newSeries(id,matchFormat,sides),highlights:[],eventTiles:dealTiles(),islandTiles:{},teamAnimals:animals.slice(0,sides),playerAnimals:[...animals],
    computerTeams:[...new Set(computerTeams)], team:0, turn:1, phase:'roll', revision:0, sticks:null, steps:0,
    pawns:counts.slice(0,sides).map(n=>Array.from({length:n},()=>[])), zodiacOffset, winner:null, lastMove:null,pendingRolls:[],
    note:'윷을 던져 첫 말을 출발시키세요.'};
}
export const FIRST_SEAT_SPIN_MS=2200;
export function newMatch(...settings){
  return {...newGame(...settings),phase:'opening'};
}
export function canNextRound(state){
  if(state?.phase!=='won')return false;
  const series=recordRound(state).series;
  return series?.format==='best3'&&series.winner==null&&series.round<3&&
    series.completedRounds.some(round=>round.roundId===state.roundId&&round.winner===state.winner);
}
export function nextRound(state){
  if(!canNextRound(state))return state;
  const finished=recordRound(state);
  const game=newMatch(playerCount(finished),finished.zodiacOffset,finished.mode,finished.pieceCounts??finished.pawns.map(p=>p.length),
    finished.computerTeams??[],finished.playerAnimals??finished.teamAnimals,
    {teamMode:finished.teamMode??'individual',matchFormat:finished.matchFormat??finished.series.format,boardTheme:finished.boardTheme??DEFAULT_BOARD_THEME});
  return {...game,revision:finished.revision+1,series:{...finished.series,round:finished.series.round+1}};
}
export const firstSeatTiming=state=>[state.firstSeatSpinMs??2400,state.firstSeatResultMs??900];
export function firstSeatRemaining(state,now=Date.now()){
  if((state.phase!=='opening'&&state.revision!==0)||!Number.isFinite(state.firstSeatAt))return 0;
  const [spin,result]=firstSeatTiming(state),duration=spin+result;
  return Math.max(0,Math.min(duration,state.firstSeatAt+duration-now));
}
export const position = trail => trail.length ? trail[trail.length-1] : HOME;
export function lastThrowSeed(state) {
  if(!state.sticks)return null;
  if(Number.isInteger(state.throwSeed))return state.throwSeed;
  const justRolled=state.phase==='move';
  const revision=state.revision-(justRolled?0:1);
  const team=justRolled?state.team:(state.lastMove?.team??state.team);
  return state.sticks.reduce((seed,face)=>31*seed+face,revision*11+team);
}
export function pendingRolls(state){
  return state.pendingRolls??(state.phase==='move'?[state.steps]:[]);
}
export function singleResult(state){
  const held=pendingRolls(state);
  return held.length&&held.every(n=>n===held[0])?held[0]:null;
}
export function restoreGame(state){
  if(!state)return state;
  if(Array.isArray(state.pendingRolls))return recordRound(state);
  const bonusDue=state.phase==='move'&&state.steps>=4;
  return recordRound({...state,pendingRolls:pendingRolls(state),throwSeed:lastThrowSeed(state),
    phase:bonusDue?'roll':state.phase,lastMove:bonusDue?null:state.lastMove});
}
export function throwSticks(random=Math.random) {
  return Array.from({length:4},()=>random()<0.5?1:0);
}
function passUnusedBackdo(state){
  if(state.phase!=='move'||singleResult(state)!==-1||moves(state,-1).length)return state;
  return {...state,phase:'roll',pendingRolls:[],...nextTurn(state),
    passedBackdo:true,note:'물러날 말이 없어 차례를 넘겨요.'};
}
export function roll(state,sticks) {
  if (state.phase!=='roll'||!Array.isArray(sticks)||sticks.length!==4||!sticks.every(n=>n===0||n===1)) return state;
  const flats=sticks.reduce((sum,n)=>sum+n,0);
  const steps=flats===1&&sticks[BACK_DO_STICK]===1?-1:flats||5;
  const revision=state.revision+1,bonus=steps>=4;
  return passUnusedBackdo({...state,passedBackdo:false,revision,sticks,steps,throwSeed:sticks.reduce((seed,n)=>31*seed+n,revision*11+state.team),
    pendingRolls:[...pendingRolls(state),steps],lastMove:null,phase:bonus?'roll':'move',
    note:bonus?'한 번 더 던지세요.':'움직일 말을 고르세요.'});
}
function nextNode(trail,shortcut) {
  const n=position(trail);
  if(n===HOME) return 1;
  if(n===0||n===FINISH) return FINISH;
  if(shortcut&&n===5) return 20;
  if(shortcut&&n===10) return 25;
  if(n===22) return shortcut || trail.at(-2)===26 ? 27 : 23;
  if(n===19||n===28) return 0;
  if(n===24) return 15;
  if(n===26) return 22;
  return n+1;
}
function stepBack(trail){
  const from=trail.pop();
  // The first square borders the exit. From there the outer track continues backwards.
  if(!trail.length&&from>=0&&from<20)trail.push((from+19)%20);
}
function advance(trail,steps,shortcut) {
  const next=[...trail], frames=[];
  if(steps===-1){
    stepBack(next);return {next,frames:[position(next)]};
  }
  for(let step=0;step<steps&&position(next)!==FINISH;step++){
    const node=nextNode(next,step===0&&shortcut);
    next.push(node); frames.push(node);
  }
  return {next,frames};
}
export function moves(state,steps=singleResult(state)) {
  if(state.phase!=='move'||!pendingRolls(state).includes(steps)) return [];
  const team=state.pawns[state.team], options=[];
  for(let index=0;index<team.length;index++){
    const trail=team[index], from=position(trail);
    if(from===FINISH||(steps===-1&&from===HOME)||(from!==HOME&&team.findIndex(p=>position(p)===from)!==index)) continue;
    const direct=advance(trail,steps,false);
    options.push({index,shortcut:false,to:position(direct.next)});
    if(steps>0&&fork.has(from)){
      const cut=advance(trail,steps,true);
      if(cut.frames.join(',')!==direct.frames.join(',')) options.push({index,shortcut:true,to:position(cut.next)});
    }
  }
  return options;
}
export function move(state,index,shortcut=false,steps=singleResult(state),saveHighlight=true) {
  if(!moves(state,steps).some(m=>m.index===index&&m.shortcut===shortcut)) return state;
  const pawns=state.pawns.map(team=>team.map(t=>[...t]));
  const team=pawns[state.team], trail=team[index], from=position(trail);
  const moving=team.flatMap((p,i)=>i===index||(from!==HOME&&position(p)===from)?[i]:[]);
  let {next,frames}=advance(trail,steps,shortcut);
  let at=position(next), captured=0;
  const effects=[];
  const landing=at,event=tileEffect(state,at);
  if(event==='home'){
    next=[];frames.push(HOME);
    effects.push(EVENT_NAMES.home+'! '+(moving.length>1?'업은 말까지 모두 대기석으로 돌아갔어요.':'대기석으로 돌아갔어요.'));
  }else if(event==='back'){
    stepBack(next);frames.push(position(next));
    effects.push(EVENT_NAMES.back+'! 왔던 길로 한 칸 물러났어요.');
  }
  at=position(next);
  moving.forEach(i=>{team[i]=[...next];});
  if(at!==HOME&&at!==FINISH){
    pawns.forEach((other,t)=>{if(t!==state.team)other.forEach((p,i)=>{
      if(position(p)===at){other[i]=[];captured++;}
    });});
    // All members of a stack follow the arriving group's route after they meet.
    team.forEach((p,i)=>{if(position(p)===at)team[i]=[...next];});
  }
  let pickedUp=null;
  // Carry is resolved where the pawn stops, including after a back-square move.
  if(at!==HOME&&at!==FINISH&&tileEffect(state,at)==='carry'){
    // Merge arriving allies first, then take one existing reserve for this landing.
    const reserve=team.findIndex(trail=>position(trail)===HOME);
    if(reserve>=0){
      team[reserve]=[...next];pickedUp=reserve;
      effects.push(EVENT_NAMES.carry+'! 대기 중인 '+(reserve+1)+'번 말을 업었어요.');
    }else effects.push(EVENT_NAMES.carry+'! 업을 대기 말이 없어요.');
  }
  const won=team.every(p=>position(p)===FINISH);
  const remaining=[...pendingRolls(state)];remaining.splice(remaining.indexOf(steps),1);
  // A yut or mo already earned its extra throw before the move.
  const extra=captured>0&&steps<4;
  const keepTurn=won||extra||remaining.length>0;
  let phase='roll';
  if(won)phase='won';
  else if(!extra&&remaining.length)phase='move';
  const notes=[TEAMS[state.team].name+' '+(index+1)+'번 말'+(at===FINISH?' 골인!':' 이동.')];
  notes.push(...effects);
  if(captured)notes.push(captured+'마리를 잡았어요!');
  const stackSize=team.filter(p=>position(p)===at).length;
  if(!event&&at!==HOME&&at!==FINISH&&stackSize>moving.length)notes.push('말 '+stackSize+'개가 함께 가요.');
  if(won)notes.push('말 '+team.length+'개 모두 골인!');
  else if(extra)notes.push('한 번 더 던져요.');
  const result=recordRound(passUnusedBackdo({...state,passedBackdo:false,pawns,revision:state.revision+1,phase,winner:won?state.team:null,pendingRolls:won?[]:remaining,
    ...(keepTurn?{}:nextTurn(state)),
    lastMove:{team:state.team,seat:activeSeat(state),steps,indices:moving,frames,from,landing,event:event??null,pickedUp,captured,finished:at===FINISH?moving.length:0},note:notes.join(' ')}));
  return saveHighlight?{...result,highlights:rememberMove(state,result,activeSeat(state))}:result;
}
// Estimate the remaining path with the same forks and center-entry rule as a real move.
function stepsLeft(trail){
  const at=position(trail);
  if(at===FINISH)return 0;
  const next=nextNode(trail,false);
  let remaining=stepsLeft([...trail,next]);
  if(fork.has(at)){
    const cut=nextNode(trail,true);
    if(cut!==next)remaining=Math.min(remaining,stepsLeft([...trail,cut]));
  }
  return 1+remaining;
}
// Exact one-throw reach weights for the 16 possible stick combinations.
// Alternative routes for the same roll count only once.
const outcomes=[[-1,1],[1,3],[2,6],[3,4],[4,1],[5,1]];
function reach(state,trail,target){
  let weight=0;
  for(const [steps,count] of outcomes){
    if(steps<0&&!trail.length)continue;
    for(const cut of (steps>0&&fork.has(position(trail))?[false,true]:[false])){
      const path=advance(trail,steps,cut).next;
      const effect=tileEffect(state,position(path));
      if(effect==='home')continue;
      if(effect==='back')stepBack(path);
      if(position(path)===target){weight+=count;break;}
    }
  }
  return weight/16;
}
function tacticalValue(state,next,index){
  const side=state.team,own=next.pawns[side],trail=own[index],at=position(trail);
  if(at===HOME||at===FINISH)return 0;
  const stack=own.filter(p=>position(p)===at).length;
  const attack=next.lastMove.captured>0,defend=stack>1&&!attack;
  let risk=0;
  for(let t=0;t<next.pawns.length;t++){
    if(t===side)continue;
    const seen=new Set();
    for(const enemy of next.pawns[t]){
      const spot=position(enemy);
      if(spot===FINISH||seen.has(spot))continue;
      seen.add(spot);
      risk=Math.max(risk,reach(next,enemy,at));
    }
  }
  // Partners share the whole stack. Protect it more when a rival moves next.
  const exposure=next.team===side ? .35 : 1;
  const cost=defend?(state.teamMode==='pairs'?18:15):attack?6:10;
  return (stack-1)*3+reach(next,trail,FINISH)*5*stack-risk*exposure*cost*stack;
}
export function computerAction(state){
  if(state.phase==='roll')return {type:'roll'};
  if(state.phase!=='move')return null;
  const team=state.team,progress=state.pawns[team].map(stepsLeft);
  let best=null,bestScore=-Infinity,bestHome=Infinity;
  for(const steps of new Set(pendingRolls(state)))for(const option of moves(state,steps)){
    const next=move(state,option.index,option.shortcut,steps,false);
    const own=next.pawns[team];
    // Passing a fork can lengthen the shortest route, but that must not make
    // throwing away a pawn look better. Use the actual landing effect, even
    // for a reserve that would leave home only to return there immediately.
    const sentHome=next.lastMove.event==='home'?next.lastMove.indices.length:0;
    let score=next.phase==='won'?10000:0;
    for(let i=0;i<own.length;i++){
      score+=progress[i]-stepsLeft(own[i]);
      if(position(own[i])===FINISH&&progress[i]>0)score+=35;
    }
    next.pawns.forEach((pawns,t)=>{
      if(t!==team)pawns.forEach((p,i)=>{
        if(position(p)===HOME&&position(state.pawns[t][i])!==HOME)score+=24;
      });
    });
    score+=tacticalValue(state,next,option.index);
    if(sentHome<bestHome||sentHome===bestHome&&score>bestScore){
      bestHome=sentHome;bestScore=score;best={type:'move',index:option.index,shortcut:option.shortcut,steps};
    }
  }
  return best;
}
export function act(state,action) {
  if(!state||!action)return state;
  if((action.roundId!=null&&action.roundId!==state.roundId)||(action.revision!=null&&action.revision!==state.revision))return state;
  if(action.type==='next-round')return nextRound(state);
  if(state.phase==='opening'){
    if(action.type==='draw-first-seat'&&state.firstSeatAt==null){
      const jar=action.jar??0;
      if(!Number.isInteger(jar)||jar<0||jar>=state.pawns.length||state.firstSeatDraw)return state;
      const team=Math.floor(Math.random()*state.pawns.length);
      const remaining=state.pawns.flatMap((_,side)=>side===team?[]:[side]),jarSides=Array(state.pawns.length);
      jarSides[jar]=team;
      for(let index=0;index<jarSides.length;index++)if(index!==jar){
        jarSides[index]=remaining.splice(Math.floor(Math.random()*remaining.length),1)[0];
      }
      const seat=state.seatSides?.indexOf(team)??team;
      const flags=jarSides.map(side=>state.pawns.length===2?(side===0?'선공':'후공'):TEAMS[side].name+' 팀');
      return {...state,team,turnSeat:seat,chosenJar:jar,firstSide:team,firstSeat:seat,
        firstSeatDraw:{jar,side:team,seat,jarSides,flags},firstSeatAt:Date.now(),firstSeatSpinMs:FIRST_SEAT_SPIN_MS,firstSeatResultMs:0};
    }
    if(action.type==='begin-play'&&state.firstSeatAt!=null&&!firstSeatRemaining(state)){
      return {...state,phase:'roll',firstSeatAt:null};
    }
    return state;
  }
  if(firstSeatRemaining(state))return state;
  if(action.seat!=null&&action.seat!==activeSeat(state))return state;
  if(action.type==='roll')return roll(state,throwSticks());
  if(action.type==='move')return move(state,action.index,action.shortcut,action.steps);
  return state;
}
export function nodeName(n){
  if(n===HOME)return '대기';if(n===FINISH)return '골인';if(n===0)return '나가기 칸';
  if(n===22)return '가운데';if(n>19)return '지름길 '+({20:1,21:2,23:4,24:5,25:1,26:2,27:4,28:5}[n])+'칸';
  return n+'번 칸';
}
