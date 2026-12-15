import assert from 'node:assert/strict';
import test from 'node:test';
import {newGame,roll,moves,act,computerAction,position,HOME,FINISH,activeSeat} from '../games/yut/rules.mjs';

const faces={1:[1,0,0,0],2:[1,1,0,0],3:[1,1,1,0],4:[1,1,1,1],5:[0,0,0,0],'-1':[0,0,0,1]};
const trail=last=>Array.from({length:last},(_,index)=>index+1);
function ready(mode,pawns,eventTiles,throws=[2]){
  let state={...newGame(2,12,mode,4,[0],[12,21],{boardTheme:'taegeuk'}),eventTiles,islandTiles:{}};
  state.pawns[0]=pawns.map(path=>[...path]);
  for(const steps of throws)state=roll(state,faces[steps]);
  assert.equal(state.phase,'move');return state;
}
function choose(state){
  const action=computerAction(state);
  assert.equal(action?.type,'move');
  assert.ok(moves(state,action.steps).some(option=>option.index===action.index&&option.shortcut===action.shortcut),'the computer must use a legal held result and route');
  const next=act(state,{...action,seat:activeSeat(state),revision:state.revision,roundId:state.roundId});
  assert.notEqual(next,state);return {action,next};
}

for(const count of [1,2,3])test(`a safe move past a shortcut is preferred to returning a ${count}-pawn stack on 꽝`,()=>{
  for(const mode of ['island','easy']){
    const pawns=[...Array.from({length:count},()=>[1]),trail(4),...Array.from({length:3-count},()=>[FINISH])];
    const state=ready(mode,pawns,{3:'home'}),{action,next}=choose(state);
    assert.equal(action.index,count,'passing the fork must not look worse than throwing away the other stack');
    assert.equal(next.lastMove.event,null);assert.equal(position(next.pawns[0][count]),6);
    for(let index=0;index<count;index++)assert.deepEqual(next.pawns[0][index],[1]);
    assert.equal(next.pawns[0].filter(path=>position(path)===HOME).length,0);
  }
});

test('backdo moves a safe stack when a different stack would return home at the same distance score',()=>{
  for(const mode of ['island','easy']){
    const state=ready(mode,[trail(6),trail(6),trail(3),trail(3)],{5:'home'},[-1]);
    const {action,next}=choose(state);
    assert.equal(action.index,2);assert.equal(action.steps,-1);
    assert.deepEqual(next.pawns[0],[trail(6),trail(6),trail(2),trail(2)]);
    assert.equal(next.lastMove.event,null);
  }
});

test('a waiting pawn is not wasted on 꽝 when an actual back-square move stays safely on the board',()=>{
  for(const mode of ['island','easy']){
    // A previous two-step move can reach square 1 via back square 2;
    // the home tile is not applied a second time after that displacement.
    const state=ready(mode,[[],[1],[FINISH],[FINISH]],{1:'home',2:'back'},[1]);
    const {action,next}=choose(state);
    assert.equal(action.index,1);assert.equal(next.lastMove.event,'back');
    assert.deepEqual(next.pawns[0],state.pawns[0]);assert.equal(next.team,1);
  }
});

test('both outer and shortcut routes are evaluated after their landing effects',()=>{
  for(const mode of ['island','easy'])for(const [path,eventTiles,steps,shortcut,destination] of [
    [trail(5),{8:'home'},3,true,22],
    [[...trail(5),20,21,22],{27:'home'},1,false,23]
  ]){
    const state=ready(mode,[path,path,[FINISH],[FINISH]],eventTiles,[steps]);
    const {action,next}=choose(state);
    assert.equal(action.shortcut,shortcut);assert.equal(next.lastMove.event,null);
    assert.deepEqual(next.pawns[0].slice(0,2).map(position),[destination,destination]);
  }
});

test('the computer chooses between all held results and spends only the selected one',()=>{
  for(const mode of ['island','easy']){
    const initial=ready(mode,[[1],[1],[FINISH],[FINISH]],{3:'home'},[4,2]);
    for(const order of [[4,2],[2,4]]){
      const state={...initial,pendingRolls:order},before=structuredClone(state),first=choose(state);
      assert.equal(first.action.steps,4);assert.equal(first.next.lastMove.event,null);
      assert.deepEqual(first.next.pendingRolls,[2]);assert.equal(first.next.phase,'move');
      assert.deepEqual(first.next.pawns[0].slice(0,2).map(position),[5,5]);
      const second=choose(first.next);
      assert.equal(second.action.steps,2);assert.equal(second.action.shortcut,true);
      assert.equal(second.next.lastMove.event,null);assert.deepEqual(second.next.pendingRolls,[]);
      assert.deepEqual(second.next.pawns[0].slice(0,2).map(position),[21,21]);
      assert.deepEqual(state,before);
    }
  }
});

test('unavoidable 꽝 still uses a legal move and consumes the turn, preferring the smaller returning group',()=>{
  for(const mode of ['island','easy']){
    const single=ready(mode,[[1],[1],[1],[FINISH]],{3:'home'}),forced=choose(single);
    assert.equal(moves(single).length,1);assert.equal(forced.next.lastMove.event,'home');
    assert.deepEqual(forced.next.pawns[0],[[],[],[],[FINISH]]);
    assert.equal(forced.next.team,1);assert.equal(forced.next.phase,'roll');assert.deepEqual(forced.next.pendingRolls,[]);
    const fromFive=[...trail(5),20],fromTen=[...trail(10),25];
    const unavoidable=ready(mode,[fromTen,fromTen,fromTen,fromFive],{22:'home'});
    assert.ok(moves(unavoidable).every(option=>option.to===22));
    const lessLost=choose(unavoidable);
    assert.equal(lessLost.action.index,3);assert.equal(lessLost.next.lastMove.indices.length,1);
    assert.deepEqual(lessLost.next.pawns[0],[fromTen,fromTen,fromTen,[]]);
    const reserves=ready(mode,[[],[],[],[]],{2:'home'}),wait=choose(reserves);
    assert.equal(wait.next.lastMove.event,'home');assert.equal(wait.next.team,1);assert.equal(wait.next.phase,'roll');
  }
});

test('back squares use real outcomes: a useful carry and a safe non-cascading landing remain available',()=>{
  for(const mode of ['island','easy']){
    const carrying=ready(mode,[trail(3),trail(3),[],[FINISH]],{3:'carry',4:'back'},[1]);
    const pickup=choose(carrying);
    assert.equal(pickup.action.index,0);assert.equal(pickup.next.lastMove.event,'back');
    assert.equal(pickup.next.lastMove.pickedUp,2);
    assert.deepEqual(pickup.next.pawns[0],[trail(3),trail(3),trail(3),[FINISH]]);
    const nonCascading=ready(mode,[trail(4),trail(4),trail(4),[]],{5:'home',6:'back'});
    const safe=choose(nonCascading);
    assert.equal(safe.action.index,0);assert.equal(safe.next.lastMove.event,'back');
    assert.deepEqual(safe.next.pawns[0],[trail(5),trail(5),trail(5),[]]);
  }
});

test('safe captures and finishes retain their actual bonuses and score',()=>{
  for(const mode of ['island','easy']){
    const state=ready(mode,[[1],[1],trail(4),[FINISH]],{3:'home'});
    state.pawns[1]=[trail(6),trail(6),[],[]];
    const capture=choose(state);
    assert.equal(capture.action.index,2);assert.equal(capture.next.lastMove.captured,2);
    assert.deepEqual(capture.next.pawns[1],[[],[],[],[]]);assert.equal(capture.next.team,0);assert.equal(capture.next.phase,'roll');
    const finish=choose(ready(mode,[[1],[1],trail(19),[FINISH]],{3:'home'}));
    assert.equal(finish.action.index,2);assert.equal(finish.next.lastMove.finished,1);
    assert.equal(position(finish.next.pawns[0][2]),FINISH);assert.deepEqual(finish.next.series.scores,[0,0]);
  }
});

test('hazard evaluation neither samples a future throw nor mutates the game or its replay data',t=>{
  const states=['island','easy'].map(mode=>ready(mode,[[1],[1],[1],trail(4)],{3:'home'}));
  t.mock.method(Math,'random',()=>{throw Error('the computer must not sample or reroll future throws');});
  for(const state of states){
    const snapshot=structuredClone(state),first=computerAction(state);
    assert.deepEqual(computerAction(state),first);assert.deepEqual(state,snapshot);
    assert.deepEqual(computerAction({...state,phase:'roll'}),{type:'roll'});
    assert.equal(computerAction({...state,phase:'won'}),null);
  }
});
