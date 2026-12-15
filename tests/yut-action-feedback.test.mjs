import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import * as rules from '../games/yut/rules.mjs';
import * as results from '../games/yut/results.mjs';
import * as customize from '../games/yut/customize.mjs';
import * as themes from '../games/yut/themes.mjs';
import {ANIMALS,animalFor} from '../games/yut/zodiac.mjs';
import {createJarOpening} from '../games/yut/opening.mjs';
import {createHighlightReel} from '../games/yut/highlights-view.mjs';
import {createGameFeedback} from '../games/yut/feedback.mjs';
import * as presentation from '../games/yut/presentation.mjs';

const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');

// Execute the production presentation code and real rules/preferences in a DOM.
// Canvas, audio output and vibration are observed; this does not measure browser
// animation, physical haptics, network transport or Android performance.
function fixture(t,{reduced=false}={}){
  const dom=new JSDOM(source('../games/yut/index.html'),{
    url:'https://fixture.test/games/yut/',runScripts:'outside-only',pretendToBeVisual:true
  });
  const w=dom.window,noop=()=>{},calls={boards:[],sounds:[],tosses:[],pulses:[]};
  w.matchMedia=()=>({matches:reduced,addEventListener:noop});
  w.HTMLCanvasElement.prototype.getContext=()=>null;
  w.HTMLElement.prototype.scrollIntoView=noop;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  w.localStorage.setItem('ojjuda.yut.feedback.v1',JSON.stringify({haptics:true}));
  w.navigator.vibrate=pattern=>{if(pattern!==0)calls.pulses.push(structuredClone(pattern));return true;};
  const board=new Proxy({setState(state){calls.boards.push(structuredClone(state));}},
    {get:(target,key)=>target[key]??noop});
  const sounds={enabled:true,unlock:noop,stop:noop,setEnabled:noop};
  for(const name of ['land','applaud','quickThrow','throwSticks','spinFirstSeat','openingSuspense','openingReveal']){
    sounds[name]=(...args)=>calls.sounds.push({name,args});
  }
  w.__yutModules={
    './rules.mjs':rules,
    './results.mjs':results,
    './board.mjs':{createBoard:()=>board,PAWN_HOP_MS:0},
    './toss.mjs':{createToss:()=>({cancel:noop,shuffle:noop,
      async play(faces,seed,landed,onSound){calls.tosses.push({faces:[...faces],seed});onSound?.();landed?.();}
    }),drawRack:noop},
    './sound.mjs':{createTableSounds:()=>sounds},
    './room.mjs':{roomCode:()=>null,openRoom:()=>{throw Error('unexpected room connection');}},
    './lobby.mjs':{createYutLobby:()=>{throw Error('unexpected public lobby');}},
    './zodiac.mjs':{ANIMALS,animalFor,drawZodiac:noop},
    './themes.mjs':themes,
    './customize.mjs':{...customize,preferences:()=>customize.preferences(w.localStorage),
      rememberPreference:patch=>customize.rememberPreference(patch,w.localStorage)},
    './opening.mjs':{createJarOpening},
    './highlights-view.mjs':{createHighlightReel},
    './feedback.mjs':{createGameFeedback},
    './presentation.mjs':presentation
  };
  const play=source('../games/yut/play.mjs').replace(
    /^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?$/gm,
    (_line,names,path)=>{
      const module=path.split('?')[0];assert.ok(w.__yutModules[module],`fixture dependency ${module}`);
      return `const {${names}}=window.__yutModules[${JSON.stringify(module)}];`;
    }
  );
  // Only expose the existing presentation entry point; leave its decisions intact.
  w.eval(play+'\nwindow.__presentYut=showState;window.__showYutTable=showTable;');
  w.__showYutTable();
  t.after(()=>{w.dispatchEvent(new w.Event('pagehide'));w.close();});
  return {calls,async present(state,animate=true){await w.__presentYut(structuredClone(state),animate);},
    clear(){for(const values of Object.values(calls))values.length=0;}};
}

function takeMove(state,steps){
  const option=rules.moves(state,steps).find(move=>move.index===0&&!move.shortcut);
  assert.ok(option,`the real rules allow a ${steps}-step move`);
  const next=rules.act(state,{type:'move',index:option.index,shortcut:option.shortcut,steps,
    roundId:state.roundId,revision:state.revision});
  assert.notEqual(next,state);return next;
}

function bankedCapture(){
  const initial={...rules.newGame(2,2,'easy',2),eventTiles:{},
    pawns:[[[],[]],[[1,2,3,4],[1,2,3,4,5,6]]]};
  const banked=rules.roll(rules.roll(initial,[1,1,1,1]),[1,1,0,0]);
  assert.deepEqual(rules.pendingRolls(banked),[4,2]);
  const moved=takeMove(banked,4);
  assert.equal(moved.phase,'move');assert.deepEqual(rules.pendingRolls(moved),[2]);
  assert.equal(moved.lastMove.captured,1);
  return {banked,moved};
}

function assertNoActionFeedback(calls,state){
  assert.deepEqual(calls.sounds,[],'a seat update has no movement or throw sound');
  assert.deepEqual(calls.pulses,[],'a seat update does not repeat a landing or capture vibration');
  assert.deepEqual(calls.tosses,[],'a seat update does not throw the previous sticks again');
  const expected=state.pawns.flatMap((pieces,team)=>pieces.flatMap((trail,index)=>{
    const node=rules.position(trail);
    return node===rules.HOME||node===rules.FINISH?[]:[{team,index,node}];
  }));
  assert.ok(calls.boards.length>0,'the authoritative board is still redrawn');
  for(const board of calls.boards){
    assert.deepEqual(board.pieces.map(({team,index,node})=>({team,index,node})),expected,
      'a seat update must not replay any earlier intermediate pawn positions');
  }
}

for(const reduced of [false,true]){
  test(`seat takeover and recovery do not replay a banked move; the next real move still has feedback (reduced=${reduced})`,async t=>{
    const f=fixture(t,{reduced}),{banked,moved}=bankedCapture();
    await f.present(banked,false);f.clear();
    await f.present(moved);
    assert.ok(f.calls.sounds.some(event=>event.name==='land'),'the first real move is observed');
    assert.deepEqual(f.calls.pulses,[[18,35,18]],'the first real capture vibrates once');

    const takeover={...moved,computerTeams:[1],revision:moved.revision+1};
    f.clear();await f.present(takeover);assertNoActionFeedback(f.calls,takeover);
    const resumed={...takeover,computerTeams:[],revision:takeover.revision+1};
    f.clear();await f.present(resumed);assertNoActionFeedback(f.calls,resumed);

    const next=takeMove(resumed,2);
    assert.equal(rules.position(next.pawns[0][0]),6);assert.equal(next.lastMove.captured,1);
    f.clear();await f.present(next);
    const landings=f.calls.sounds.filter(event=>event.name==='land');
    assert.equal(landings.length,reduced?1:2,'the remaining real move emits only its own landings');
    assert.equal(landings.at(-1).args[0],'capture');
    assert.deepEqual(f.calls.pulses,[[18,35,18]],'the new capture still vibrates exactly once');
    assert.equal(f.calls.tosses.length,0);
    const positions=f.calls.boards.flatMap(board=>board.pieces.filter(piece=>piece.team===0&&piece.index===0).map(piece=>piece.node));
    assert.ok(positions.includes(6),'the real move reaches its final position');
    if(reduced)assert.ok(positions.every(node=>node===6),'reduced motion skips intermediate positions');
    else assert.ok(positions.includes(5),'normal motion includes the new intermediate step');
  });

  test(`seat takeover and recovery do not reroll stored sticks; a fresh throw still has feedback (reduced=${reduced})`,async t=>{
    const f=fixture(t,{reduced}),before=rules.roll({...rules.newGame(2,2,'easy',2),eventTiles:{}},[1,1,1,1]);
    assert.equal(before.phase,'roll');assert.deepEqual(rules.pendingRolls(before),[4]);
    await f.present(before,false);
    const takeover={...before,computerTeams:[1],revision:before.revision+1};
    f.clear();await f.present(takeover);assertNoActionFeedback(f.calls,takeover);
    const resumed={...takeover,computerTeams:[],revision:takeover.revision+1};
    f.clear();await f.present(resumed);assertNoActionFeedback(f.calls,resumed);

    const rolled=rules.roll(resumed,[1,1,0,0]);
    assert.deepEqual(rules.pendingRolls(rolled),[4,2]);
    f.clear();await f.present(rolled);
    assert.equal(f.calls.tosses.length,reduced?0:1,'normal motion delegates the new throw to the toss renderer');
    assert.deepEqual(f.calls.sounds.map(event=>event.name),[reduced?'quickThrow':'throwSticks']);
    assert.deepEqual(f.calls.pulses,[14],'a fresh throw still has one landing vibration');
  });
}
