import assert from 'node:assert/strict';
import test from 'node:test';
import {newGame,roll,moves,act,position,HOME,FINISH,restoreGame,activeSeat,
  playerCount,pawnOwnerSeat,animalForPawn,highlightReplay} from '../games/yut/rules.mjs';

const faces={1:[1,0,0,0],2:[1,1,0,0],3:[1,1,1,0],4:[1,1,1,1],5:[0,0,0,0],'-1':[0,0,0,1]};
const trailTo=node=>Array.from({length:node},(_,i)=>i+1);
const here=(state,side,node)=>state.pawns[side].filter(trail=>position(trail)===node).length;
function board(mode='island',count=4,options={}){
  return {...newGame(2,12,mode,count,[],[12,21],options),eventTiles:{3:'carry'},islandTiles:{}};
}
function envelope(state,steps,index=0,shortcut=false){
  assert.ok(moves(state,steps).some(move=>move.index===index&&move.shortcut===shortcut),'the fixture must offer a legal move');
  return {type:'move',steps,index,shortcut,seat:activeSeat(state),roundId:state.roundId,revision:state.revision};
}
function move(state,steps,index=0,shortcut=false){
  const next=act(state,envelope(state,steps,index,shortcut));assert.notEqual(next,state);return next;
}
function returnTurn(state){
  assert.equal(state.team,1);assert.equal(state.phase,'roll');
  const passed=roll(state,faces[-1]);
  assert.equal(passed.team,0);assert.equal(passed.phase,'roll');return passed;
}

for(const incoming of [1,2,3])test(`carry adds exactly one waiting pawn to an arriving stack (${incoming} -> ${incoming+1})`,()=>{
  for(const mode of ['easy','island']){
    const initial=board(mode);
    for(let index=0;index<incoming;index++)initial.pawns[0][index]=[1];
    const ready=roll(initial,faces[2]),snapshot=structuredClone(ready),command=envelope(ready,2);
    const landed=act(ready,command);
    assert.equal(here(landed,0,3),incoming+1);
    assert.equal(here(landed,0,HOME),3-incoming);
    assert.deepEqual(landed.pawns.map(side=>side.length),[4,4]);
    assert.equal(landed.lastMove.pickedUp,incoming);
    assert.deepEqual(landed.lastMove.indices,Array.from({length:incoming},(_,i)=>i));
    for(let index=0;index<=incoming;index++)assert.deepEqual(landed.pawns[0][index],[1,2,3]);
    assert.notEqual(landed.pawns[0][0],landed.pawns[0][incoming],'each pawn retains its own history array');
    assert.equal(act(landed,command),landed,'retransmission cannot collect another reserve');
    assert.deepEqual(ready,snapshot,'a move must not mutate the authoritative input snapshot');
    const resumed=restoreGame(JSON.parse(JSON.stringify(landed)));
    assert.deepEqual(resumed.pawns,landed.pawns,'restoring the room must not reapply the carry tile');
    assert.deepEqual(highlightReplay(resumed).after.pawns,landed.pawns);
    const continued=move(roll(returnTurn(resumed),faces[2]),2);
    assert.equal(here(continued,0,5),incoming+1);
    assert.deepEqual(continued.lastMove.indices,Array.from({length:incoming+1},(_,i)=>i));
  }
});

test('configured piece limits and a missing reserve never create or reuse a pawn',()=>{
  for(const count of [2,3,4]){
    const initial=board('island',count);
    initial.pawns[0]=Array.from({length:count},()=>[1]);
    const landed=move(roll(initial,faces[2]),2);
    assert.equal(here(landed,0,3),count);assert.equal(landed.pawns[0].length,count);
    assert.equal(landed.lastMove.pickedUp,null);assert.match(landed.note,/업을 대기 말이 없어요/);
  }
  const noReserve=board();noReserve.pawns[0]=[[1],[8],[FINISH],[20]];
  const landed=move(roll(noReserve,faces[2]),2);
  assert.deepEqual(landed.pawns[0],[[1,2,3],[8],[FINISH],[20]]);
  assert.equal(landed.lastMove.pickedUp,null);
  assert.throws(()=>newGame(2,12,'island',5));
  assert.throws(()=>newGame(4,12,'island',5,[],null,{teamMode:'pairs'}));
});

test('a carry tile first merges resident allies, then adds one reserve using the arriving route',()=>{
  const approach=[1,2,3,4,5,20,21],resident=[1,2,3,4,5,6,7,8,9,10,25,26,22];
  for(const [incoming,waitingOnTile] of [[1,1],[2,1],[1,2],[2,2]]){
    const initial=board();initial.eventTiles={22:'carry'};
    for(let i=0;i<incoming;i++)initial.pawns[0][i]=[...approach];
    for(let i=incoming;i<incoming+waitingOnTile;i++)initial.pawns[0][i]=[...resident];
    const landed=move(roll(initial,faces[1]),1),merged=incoming+waitingOnTile;
    const size=Math.min(4,merged+1);
    assert.equal(here(landed,0,22),size);
    assert.equal(landed.lastMove.pickedUp,merged<4?merged:null);
    assert.deepEqual(landed.lastMove.indices,Array.from({length:incoming},(_,i)=>i));
    for(let i=0;i<size;i++)assert.deepEqual(landed.pawns[0][i],[...approach,22]);
    assert.equal(landed.pawns[0].length,4);
  }
});

test('ordinary stacking and merely passing a carry tile cannot take a reserve',()=>{
  const ordinary=board();ordinary.eventTiles={};ordinary.pawns[0]=[[1],[1,2,3],[],[]];
  const merged=move(roll(ordinary,faces[2]),2);
  assert.deepEqual(merged.pawns[0],[[1,2,3],[1,2,3],[],[]]);assert.equal(merged.lastMove.pickedUp,null);
  const passing=board();passing.pawns[0]=[[1],[1],[],[]];
  const passed=move(roll(passing,faces[3]),3);
  assert.deepEqual(passed.pawns[0],[[1,2,3,4],[1,2,3,4],[],[]]);
  assert.equal(passed.lastMove.pickedUp,null);assert.equal(passed.lastMove.event,null);
});

test('capture on carry keeps one reserve pickup, held results and the existing bonus-throw rule',()=>{
  for(const steps of [2,4,5]){
    const initial=board(),destination=1+steps;initial.eventTiles={[destination]:'carry'};
    initial.pawns[0]=[[1],[1],[],[]];
    initial.pawns[1]=[trailTo(destination),trailTo(destination),[],[]];
    const ready=steps===2?roll(roll(initial,faces[4]),faces[2]):roll(roll(initial,faces[steps]),faces[1]);
    const command=envelope(ready,steps),landed=act(ready,command);
    assert.equal(here(landed,0,destination),3);assert.equal(landed.lastMove.pickedUp,2);
    assert.equal(landed.lastMove.captured,2);assert.deepEqual(landed.pawns[1],[[],[],[],[]]);
    assert.equal(landed.team,0);assert.equal(landed.turn,ready.turn);
    assert.equal(landed.phase,steps===2?'roll':'move');
    assert.deepEqual(landed.pendingRolls,steps===2?[4]:[1]);
    assert.equal(act(landed,command),landed);
    assert.deepEqual(landed.series.scores,[0,0]);
  }
});

test('backdo and a back-square landing collect one reserve and retain the shortcut history',()=>{
  const route=[1,2,3,4,5,20,21];
  for(const incoming of [2,3])for(const backdo of [true,false]){
    const initial=board();initial.eventTiles={21:'carry',22:'back'};
    for(let i=0;i<incoming;i++)initial.pawns[0][i]=backdo?[...route,22]:[...route];
    const landed=move(roll(initial,faces[backdo?-1:1]),backdo?-1:1);
    assert.equal(here(landed,0,21),incoming+1);assert.equal(landed.lastMove.pickedUp,incoming);
    assert.deepEqual(landed.lastMove.frames,backdo?[21]:[22,21]);
    for(let i=0;i<=incoming;i++)assert.deepEqual(landed.pawns[0][i],route);
    const back=move(roll(returnTurn(landed),faces[-1]),-1);
    for(let i=0;i<=incoming;i++)assert.deepEqual(back.pawns[0][i],[1,2,3,4,5,20]);
    assert.equal(back.lastMove.pickedUp,null);
  }
});

test('a fourth picked-up pawn finishes with the stack and records one round victory',()=>{
  const initial=board('island',4,{matchFormat:'best3'});initial.eventTiles={19:'carry'};
  initial.pawns[0]=[trailTo(18),trailTo(18),trailTo(18),[]];
  const carried=move(roll(initial,faces[1]),1);assert.equal(here(carried,0,19),4);
  const ready=roll(returnTurn(carried),faces[2]),command=envelope(ready,2),won=act(ready,command);
  assert.equal(won.phase,'won');assert.equal(won.winner,0);assert.equal(won.lastMove.finished,4);
  assert.deepEqual(won.lastMove.indices,[0,1,2,3]);assert.deepEqual(won.lastMove.frames,[0,FINISH]);
  assert.equal(here(won,0,FINISH),4);assert.deepEqual(won.series.scores,[1,0]);
  assert.equal(won.series.completedRounds.length,1);assert.equal(won.series.winner,null);
  assert.equal(act(won,command),won);
  assert.deepEqual(restoreGame(JSON.parse(JSON.stringify(won))).series,won.series);
});

test('pairs preserve shared-piece ownership, selected animals, acting seat and saved series',()=>{
  const initial={...newGame(4,12,'island',4,[2],[12,14,20,23],
    {teamMode:'pairs',matchFormat:'best3',boardTheme:'winter'}),eventTiles:{3:'carry'},islandTiles:{},team:0,turnSeat:2};
  initial.pawns[0]=[[1],[],[1],[]];
  const ready=roll(initial,faces[2]),command=envelope(ready,2);
  assert.equal(act(ready,{...command,seat:0}),ready,'the other partner cannot act out of turn');
  const landed=act(ready,command),resumed=restoreGame(JSON.parse(JSON.stringify(landed)));
  assert.equal(playerCount(resumed),4);assert.deepEqual(resumed.pawns.map(side=>side.length),[4,4]);
  assert.deepEqual(resumed.pawns[0],[[1,2,3],[1,2,3],[1,2,3],[]]);
  assert.equal(resumed.lastMove.pickedUp,1);assert.deepEqual(resumed.lastMove.indices,[0,2]);
  assert.equal(resumed.lastMove.seat,2);assert.equal(activeSeat(resumed),3);assert.equal(resumed.team,1);
  for(const field of ['roundId','seatSides','pieceCounts','playerAnimals','teamAnimals','computerTeams','teamMode','matchFormat','boardTheme','series']){
    assert.deepEqual(resumed[field],initial[field],field+' must survive the pickup unchanged');
  }
  assert.deepEqual(resumed.pawns[0].map((_,i)=>pawnOwnerSeat(resumed,0,i)),[0,0,2,2]);
  assert.deepEqual(resumed.pawns[0].map((_,i)=>animalForPawn(resumed,0,i)),[12,12,20,20]);
});
