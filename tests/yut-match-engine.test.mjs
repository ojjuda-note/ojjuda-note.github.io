import test from 'node:test';
import assert from 'node:assert/strict';
import {newGame,newMatch,act,roll,move,position,FINISH,restoreGame,computerAction,
  playerCount,sideForSeat,activeSeat,isComputerTurn,pawnOwnerSeat,animalForPawn,
  canNextRound,nextRound,roundHighlights,highlightReplay,firstSeatRemaining,FIRST_SEAT_SPIN_MS,BOARD_THEMES} from '../games/yut/rules.mjs';
import {ANIMAL_COUNT} from '../games/yut/characters.mjs';
import {MAX_ROUND_HIGHLIGHTS} from '../games/yut/yut-match-highlights.mjs';

const faces=[1,0,0,0];
const ordinary=game=>({...game,eventTiles:{},islandTiles:{}});
const pairs=(options={})=>ordinary(newGame(4,12,'easy',4,[2,3],[12,16,20,23],{teamMode:'pairs',...options}));
function finishRound(game,side){
  const state=ordinary({...game,phase:'roll',team:side,turnSeat:side,winner:null,pendingRolls:[],
    pawns:game.pawns.map((pieces,team)=>pieces.map(()=>team===side?[0]:[]))});
  return move(roll(state,faces),0);
}

test('pairs keep four player seats, two shared sides and each partner’s chosen animals',()=>{
  const game=pairs();
  assert.equal(playerCount(game),4);assert.deepEqual(game.seatSides,[0,1,0,1]);
  assert.deepEqual(game.pawns.map(p=>p.length),[4,4]);
  assert.deepEqual(game.teamAnimals,[12,16]);assert.deepEqual(game.playerAnimals,[12,16,20,23]);
  assert.deepEqual(game.pawns[0].map((_,index)=>pawnOwnerSeat(game,0,index)),[0,0,2,2]);
  assert.deepEqual(game.pawns[1].map((_,index)=>animalForPawn(game,1,index)),[16,16,23,23]);
  assert.equal(sideForSeat(game,3),1);assert.equal(sideForSeat(game,4),-1);
  assert.equal(sideForSeat(game,-1),-1);assert.equal(sideForSeat(game,1.5),-1);
  const uneven=newGame(4,2,'island',[2,3],[],null,{teamMode:'pairs'});
  assert.deepEqual(uneven.pieceCounts,[2,3,2,3]);assert.deepEqual(uneven.pawns.map(p=>p.length),[2,3]);
  assert.throws(()=>newGame(3,2,'easy',4,[],null,{teamMode:'pairs'}));
  assert.throws(()=>newGame(4,2,'easy',[4,4,2,4],[],null,{teamMode:'pairs'}));
});

test('normal pair turns visit all four seats while captures and bonus throws keep the acting seat',()=>{
  let game=pairs();
  const order=[],bots=[];
  for(let index=0;index<5;index++){
    order.push([activeSeat(game),game.team]);bots.push(isComputerTurn(game));
    game=roll(game,[0,0,0,1]);
  }
  assert.deepEqual(order,[[0,0],[1,1],[2,0],[3,1],[0,0]]);
  assert.deepEqual(bots,[false,false,true,true,false]);
  game={...pairs(),team:0,turnSeat:2};
  game.pawns[1][0]=[1];
  game=move(roll(game,faces),0);
  assert.equal(game.lastMove.captured,1);assert.equal(activeSeat(game),2);assert.equal(game.team,0);
  game=roll(game,[1,1,1,1]);
  assert.equal(activeSeat(game),2);assert.equal(game.phase,'roll');
  game=roll(game,[1,1,0,0]);
  game=move(game,0,false,4);assert.equal(activeSeat(game),2);
  game=move(game,0,false,2);assert.equal(activeSeat(game),3);assert.equal(game.team,1);
});

test('only the current seat acts, but either partner can move the shared pawns and mixed-character stack',()=>{
  const game={...pairs(),team:0,turnSeat:2,phase:'move',steps:1,pendingRolls:[1]};
  game.pawns[0][0]=[1,2];game.pawns[0][2]=[1,2];
  game.pawns[1][0]=[1,2,3];game.pawns[1][2]=[1,2,3];
  for(const seat of [0,1,3])assert.equal(act(game,{type:'move',index:0,seat}),game);
  const next=act(game,{type:'move',index:0,seat:2});
  assert.deepEqual(next.lastMove.indices,[0,2]);assert.equal(next.lastMove.seat,2);
  assert.deepEqual(next.pawns[0][0],[1,2,3]);assert.deepEqual(next.pawns[0][2],[1,2,3]);
  assert.deepEqual(next.pawns[1][0],[]);assert.deepEqual(next.pawns[1][2],[]);
  assert.equal(next.lastMove.captured,2);assert.equal(activeSeat(next),2);
  const won=finishRound(next,0);
  assert.equal(won.winner,0);assert.deepEqual(won.series.scores,[1,0]);
  assert.equal(won.series.winner,0);assert.equal(won.lastMove.finished,4);
});

test('best of three records each finished round once and retains setup through a third round',()=>{
  const start=pairs({matchFormat:'best3',boardTheme:'moonlight'});
  const first=finishRound(start,0),firstAction={type:'next-round',roundId:first.roundId,revision:first.revision};
  assert.deepEqual(first.series.scores,[1,0]);assert.equal(first.series.winner,null);assert.ok(canNextRound(first));
  assert.equal(restoreGame(first),first);assert.equal(act(first,{type:'move',index:0}),first);
  const second=act(first,firstAction);
  assert.equal(second.phase,'opening');assert.equal(second.series.round,2);assert.notEqual(second.roundId,first.roundId);
  assert.ok(second.revision>first.revision);assert.equal(second.series.id,start.series.id);
  assert.deepEqual(second.playerAnimals,start.playerAnimals);assert.deepEqual(second.computerTeams,start.computerTeams);
  assert.deepEqual(second.pieceCounts,start.pieceCounts);assert.equal(second.boardTheme,'moonlight');assert.equal(second.mode,'easy');
  assert.deepEqual(second.highlights,[]);assert.equal(second.firstSeatDraw,undefined);
  assert.equal(act(second,firstAction),second);assert.equal(nextRound(second),second);
  const tied=finishRound(second,1);
  assert.deepEqual(tied.series.scores,[1,1]);assert.ok(canNextRound(tied));
  const third=nextRound(tied),champion=finishRound(third,0);
  assert.equal(champion.series.round,3);assert.deepEqual(champion.series.scores,[2,1]);assert.equal(champion.series.winner,0);
  assert.deepEqual(champion.series.completedRounds.map(round=>round.winner),[0,1,0]);
  assert.equal(new Set(champion.series.completedRounds.map(round=>round.roundId)).size,3);
  assert.equal(canNextRound(champion),false);assert.equal(nextRound(champion),champion);
  assert.deepEqual(restoreGame(JSON.parse(JSON.stringify(champion))).series,champion.series);
  assert.equal(canNextRound({...start,phase:'won',winner:0}),false);
});

test('a straight two-round win ends the series; invalid formats and themes are rejected',()=>{
  const first=finishRound(pairs({matchFormat:'best3'}),1);
  const second=finishRound(nextRound(first),1);
  assert.deepEqual(second.series.scores,[0,2]);assert.equal(second.series.round,2);
  assert.equal(canNextRound(second),false);assert.equal(nextRound(second),second);
  for(const count of [3,4,8])assert.throws(()=>newGame(count,2,'easy',4,[],null,{matchFormat:'best3'}));
  assert.throws(()=>newGame(2,2,'easy',4,[],null,{matchFormat:'best5'}));
  assert.throws(()=>newGame(2,2,'easy',4,[],null,{boardTheme:'unknown'}));
  for(const boardTheme of BOARD_THEMES)assert.equal(newGame(2,2,'easy',4,[],null,{boardTheme}).boardTheme,boardTheme);
  const custom=newGame(2,23,'easy',4,[],[23,12]);
  assert.equal(animalForPawn(custom,0,3),23);
  assert.equal(newGame(2,23).teamAnimals[0],23);
  assert.throws(()=>newGame(2,ANIMAL_COUNT));
  assert.throws(()=>newGame(2,2,'easy',4,[],[ANIMAL_COUNT,0]));
});

test('old games still restore banked rolls and completed results without changing seat semantics',()=>{
  const legacy={...ordinary(newGame(2)),phase:'move',steps:4};
  for(const field of ['pendingRolls','series','seatSides','turnSeat','teamMode','playerAnimals'])delete legacy[field];
  const restored=restoreGame(legacy);
  assert.equal(restored.phase,'roll');assert.deepEqual(restored.pendingRolls,[4]);assert.equal(playerCount(restored),2);
  restored.team=1;assert.equal(activeSeat(restored),1);assert.equal(sideForSeat(restored,1),1);
  const oldWin={...restored,phase:'won',winner:1,pawns:[restored.pawns[0],restored.pawns[1].map(()=>[FINISH])]};
  const settled=restoreGame(oldWin);
  assert.deepEqual(settled.series.scores,[0,1]);assert.equal(settled.series.winner,1);assert.equal(restoreGame(settled),settled);
});

test('duplicate or stale move envelopes cannot spend a second held result',()=>{
  const game={...pairs(),phase:'move',steps:1,pendingRolls:[1,1],revision:15};
  const action={type:'move',index:0,steps:1,seat:0,roundId:game.roundId,revision:15};
  assert.equal(act(game,{...action,roundId:'previous-round'}),game);
  assert.equal(act(game,{...action,revision:14}),game);
  const next=act(game,action);
  assert.equal(next.phase,'move');assert.deepEqual(next.pendingRolls,[1]);assert.equal(position(next.pawns[0][0]),1);
  assert.equal(act(next,action),next);
});

test('every jar gives every side the same first-choice probability and each draw persists once',t=>{
  let sample=.5;
  t.mock.method(Math,'random',()=>sample);
  for(const count of [2,3,4,8]){
    const game=newMatch(count);
    for(let jar=0;jar<count;jar++){
      const starts=[];
      for(let side=0;side<count;side++){
        sample=(side+.5)/count;
        const drawn=act(game,{type:'draw-first-seat',jar});starts.push(drawn.team);
        assert.equal(drawn.chosenJar,jar);assert.equal(drawn.firstSide,side);assert.equal(drawn.firstSeat,side);
        assert.equal(drawn.firstSeatDraw.jarSides[jar],side);assert.equal(new Set(drawn.firstSeatDraw.jarSides).size,count);
        assert.equal(act(drawn,{type:'draw-first-seat',jar:(jar+1)%count}),drawn);
        assert.equal(act(drawn,{type:'begin-play'}),drawn);
        const ready=act({...drawn,firstSeatAt:Date.now()-FIRST_SEAT_SPIN_MS},{type:'begin-play'});
        assert.equal(ready.phase,'roll');assert.equal(ready.chosenJar,jar);assert.equal(ready.firstSeatDraw.side,side);
      }
      assert.deepEqual(starts,Array.from({length:count},(_,side)=>side));
    }
  }
  const teamGame={...pairs({matchFormat:'best3'}),phase:'opening'};
  for(const jar of [-1,2,.5,'0'])assert.equal(act(teamGame,{type:'draw-first-seat',jar}),teamGame);
  sample=.75;
  const drawn=act(teamGame,{type:'draw-first-seat',jar:1});
  assert.equal(drawn.team,1);assert.equal(activeSeat(drawn),1);assert.deepEqual(drawn.firstSeatDraw.flags,['선공','후공']);
  const next=nextRound(finishRound(teamGame,0));
  const secondDraw=act(next,{type:'draw-first-seat',jar:0});
  assert.ok(secondDraw.revision>0);assert.ok(firstSeatRemaining(secondDraw)>0);
});

test('jar suspense and flag rise cannot begin play before the 2200ms authority gate',t=>{
  let now=Date.UTC(2026,11,15,12);
  t.mock.method(Date,'now',()=>now);
  const drawn=act(newMatch(2),{type:'draw-first-seat',jar:1}),startedAt=now;
  assert.equal(FIRST_SEAT_SPIN_MS,2200);assert.equal(drawn.firstSeatSpinMs,2200);
  for(const elapsed of [0,1499,1500,2150,2199]){
    now=startedAt+elapsed;
    assert.equal(firstSeatRemaining(drawn),2200-elapsed);
    assert.equal(act(drawn,{type:'begin-play'}),drawn,'start remains blocked at '+elapsed+'ms');
    assert.equal(act(drawn,{type:'draw-first-seat',jar:0}),drawn,'another click cannot reset the deadline');
    const restored=restoreGame(JSON.parse(JSON.stringify(drawn)));
    assert.equal(firstSeatRemaining(restored),2200-elapsed);
    assert.equal(act(restored,{type:'begin-play'}),restored);
  }
  now=startedAt+2200;
  assert.equal(firstSeatRemaining(drawn),0);
  const playing=act(drawn,{type:'begin-play'});
  assert.equal(playing.phase,'roll');assert.equal(playing.chosenJar,1);
  assert.deepEqual(playing.firstSeatDraw,drawn.firstSeatDraw);
});

test('highlights replay the actual stack capture and protect recorded snapshots from later edits',()=>{
  const game={...pairs(),phase:'move',steps:1,pendingRolls:[1]};
  game.pawns[0][0]=[1,2];game.pawns[0][2]=[1,2];
  game.pawns[1][0]=[1,2,3];game.pawns[1][2]=[1,2,3];
  const next=move(game,0),items=roundHighlights(next);
  assert.equal(items.length,1);assert.equal(items[0].kind,'capture');assert.equal(items[0].captured,2);
  assert.deepEqual(items[0].before.pawns,game.pawns);assert.deepEqual(items[0].after.pawns,next.pawns);
  assert.deepEqual(items[0].frames.map(frame=>frame.pawns),[game.pawns,next.pawns]);
  assert.deepEqual(items[0].after.lastMove.frames,[3]);
  assert.equal(Object.hasOwn(items[0].before,'highlights'),false);assert.equal(Object.hasOwn(items[0].after,'highlights'),false);
  items[0].before.pawns[0][0].push(19);items[0].after.pawns[0][0].push(19);items[0].after.teamAnimals[0]=0;
  const again=highlightReplay(next,items[0].id);
  assert.deepEqual(again.before.pawns,game.pawns);assert.deepEqual(again.after.pawns,next.pawns);
  assert.equal(again.after.teamAnimals[0],12);assert.equal(highlightReplay(next,'missing'),null);
});

test('only the best bounded real moves survive and a recorded comeback finish takes priority',()=>{
  let game=pairs();
  for(let capture=1;capture<=8;capture++){
    game={...game,phase:'move',team:0,turnSeat:0,steps:1,pendingRolls:[1],revision:game.revision+1,
      pawns:[Array.from({length:4},()=>[]),Array.from({length:4},(_,index)=>index<capture%4+1?[1]:[])]};
    game=move(game,0);
    assert.ok(game.highlights.length<=MAX_ROUND_HIGHLIGHTS);
  }
  const before={...game,phase:'move',team:0,turnSeat:2,steps:1,pendingRolls:[1],
    pawns:[Array.from({length:4},()=>[0]),[[FINISH],[FINISH],[FINISH],[]]]};
  const won=move(before,0),best=highlightReplay(won);
  assert.equal(won.highlights.length,MAX_ROUND_HIGHLIGHTS);assert.equal(best.kind,'comeback');assert.equal(best.won,true);
  assert.equal(best.finished,4);assert.equal(best.seat,2);assert.deepEqual(best.before.pawns,before.pawns);
  assert.deepEqual(best.after.pawns,won.pawns);assert.equal(best.after.series.winner,0);
});

test('rolls, invalid moves and computer previews do not create invented replay moments',()=>{
  const game=pairs();assert.deepEqual(roundHighlights(game),[]);assert.equal(highlightReplay(game),null);
  const rolled=roll(game,faces);assert.deepEqual(roundHighlights(rolled),[]);
  const before=JSON.stringify(rolled);assert.equal(move(rolled,9),rolled);
  assert.ok(computerAction(rolled));assert.equal(JSON.stringify(rolled),before);
});
