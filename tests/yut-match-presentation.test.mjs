import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {newGame,newMatch,act,move,FIRST_SEAT_SPIN_MS,position,HOME,FINISH,animalForPawn} from '../games/yut/rules.mjs';
import {createJarOpening} from '../games/yut/opening.mjs';

const SUSPENSE_MS=1500,OPENING_MS=2200;
function assertUnspoiled(container,chosen){
  const buttons=[...container.querySelectorAll('button[data-jar]')];
  assert.ok(container.classList.contains('jar-suspense'));
  for(const name of ['jar-drawn','jar-unveiling','resolved'])assert.equal(container.classList.contains(name),false,name+' waits for the reveal');
  assert.equal(container.querySelectorAll('.is-first').length,0);
  assert.deepEqual([...container.querySelectorAll('.jar-flag text')].map(node=>node.textContent),Array(buttons.length).fill(''));
  const accessible=[container,...container.querySelectorAll('*')].flatMap(node=>
    ['aria-label','aria-description','title'].map(name=>node.getAttribute(name)||''));
  assert.doesNotMatch([container.textContent,...accessible].join(' '),/선공|후공/,'text and accessibility labels cannot reveal either result');
  assert.deepEqual(buttons.filter(button=>button.classList.contains('is-chosen')).map(button=>Number(button.dataset.jar)),[chosen]);
  assert.ok(buttons.every(button=>button.disabled));
}

test('jar UI keeps the authoritative draw after begin-play and does not hint at a first jar before choosing',t=>{
  const dom=new JSDOM('<section id="opening"></section>'),doc=dom.window.document;
  t.after(()=>dom.window.close());
  const picks=[],container=doc.getElementById('opening'),ui=createJarOpening(container,jar=>picks.push(jar));
  const game=newMatch(2);ui.render(game,{canChoose:true});
  const buttons=[...container.querySelectorAll('button')];
  assert.equal(buttons.length,2);assert.equal(container.querySelectorAll('.is-first').length,0);
  assert.ok(buttons.every(button=>!button.disabled&&button.querySelector('text').textContent===''));
  buttons[1].click();assert.deepEqual(picks,[1]);
  t.mock.method(Math,'random',()=>.75);
  const drawn=act(game,{type:'draw-first-seat',jar:1});
  const unchanged=JSON.stringify(drawn);
  for(const elapsed of [0,600,SUSPENSE_MS-1]){
    ui.render(drawn,{canChoose:true,revealed:false,unveiling:false,elapsed});
    assertUnspoiled(container,1);
    buttons[0].onclick();assert.deepEqual(picks,[1],'a second jar cannot be selected during suspense');
  }
  for(const elapsed of [SUSPENSE_MS,OPENING_MS-1]){
    ui.render(drawn,{canChoose:true,revealed:false,unveiling:true,elapsed});
    assert.equal(container.classList.contains('jar-suspense'),false);
    assert.equal(container.classList.contains('jar-drawn'),true);
    assert.equal(container.classList.contains('jar-unveiling'),true);
    assert.equal(container.classList.contains('resolved'),false);
    assert.deepEqual(buttons.map(button=>button.querySelector('text').textContent),drawn.firstSeatDraw.flags);
    assert.ok(buttons.every(button=>button.disabled));
  }
  ui.render(drawn,{canChoose:true,revealed:true,unveiling:true,elapsed:OPENING_MS});
  assert.deepEqual(buttons.map(button=>button.querySelector('text').textContent),drawn.firstSeatDraw.flags);
  assert.equal(container.querySelector('.is-chosen').dataset.jar,'1');assert.ok(buttons.every(button=>button.disabled));
  assert.equal(container.classList.contains('resolved'),true);
  buttons.forEach((button,index)=>assert.ok(button.getAttribute('aria-label').includes(drawn.firstSeatDraw.flags[index])));
  buttons[0].onclick();assert.deepEqual(picks,[1]);
  assert.equal(JSON.stringify(drawn),unchanged,'rendering never changes the authoritative draw');
  const started=act({...drawn,firstSeatAt:Date.now()-FIRST_SEAT_SPIN_MS},{type:'begin-play'});
  ui.render(started,{canChoose:true,revealed:true,unveiling:true,elapsed:OPENING_MS});
  assert.ok(buttons.every(button=>button.disabled));assert.match(container.textContent,/2번 팀 선공!/);
  assert.deepEqual(buttons.map(button=>button.querySelector('text').textContent),drawn.firstSeatDraw.flags);
  ui.render(newMatch(2),{canChoose:true});
  assert.equal(container.querySelector('.is-first'),null);
  assert.deepEqual([...container.querySelectorAll('.jar-flag text')].map(node=>node.textContent),['','']);
  buttons[0].onclick();assert.deepEqual(picks,[1],'a detached previous-round button cannot select a new round');
  container.querySelector('button').click();assert.deepEqual(picks,[1,0]);
});

test('pair draws show two jars; larger individual matches label the shuffled side in each jar',t=>{
  const dom=new JSDOM('<section></section>'),container=dom.window.document.querySelector('section');
  t.after(()=>dom.window.close());
  const ui=createJarOpening(container,()=>{});
  ui.render(newMatch(4,2,'easy',4,[],null,{teamMode:'pairs'}),{canChoose:true});
  assert.equal(container.querySelectorAll('button').length,2);
  const game=newMatch(8);t.mock.method(Math,'random',()=>.4);
  const drawn=act(game,{type:'draw-first-seat',jar:6});
  ui.render(drawn,{revealed:false,unveiling:false,elapsed:SUSPENSE_MS-1,sideName:side=>'편 '+side});
  assertUnspoiled(container,6);
  ui.render(drawn,{revealed:true,unveiling:true,elapsed:OPENING_MS,sideName:side=>'편 '+side});
  const buttons=[...container.querySelectorAll('button')];assert.equal(buttons.length,8);
  buttons.forEach((button,index)=>assert.ok(button.getAttribute('aria-label').includes('편 '+drawn.firstSeatDraw.jarSides[index])));
  assert.equal(buttons[6].querySelector('text').textContent,'선공');assert.match(container.textContent,/편 3 선공!/);
});

test('opposite draw outcomes render identically until the flag reveal, including colors and accessibility attributes',t=>{
  const dom=new JSDOM('<section></section>'),container=dom.window.document.querySelector('section');
  t.after(()=>dom.window.close());
  const ui=createJarOpening(container,()=>{});let sample=0;
  t.mock.method(Math,'random',()=>sample);
  for(const [count,options] of [[2,{}],[4,{teamMode:'pairs'}],[8,{}]]){
    const game=newMatch(count,2,'easy',4,[],null,options),chosen=game.pawns.length-1;
    sample=0;const first=act(game,{type:'draw-first-seat',jar:chosen});
    sample=.999;const last=act(game,{type:'draw-first-seat',jar:chosen});
    assert.notEqual(first.firstSide,last.firstSide);
    for(const elapsed of [0,750,SUSPENSE_MS-1]){
      const stage={canChoose:true,revealed:false,unveiling:false,elapsed};
      ui.render(first,stage);assertUnspoiled(container,chosen);const before=container.outerHTML;
      ui.render(last,stage);assertUnspoiled(container,chosen);
      assert.equal(container.outerHTML,before,'hidden outcome must not affect any DOM attribute or color at '+elapsed+'ms');
    }
  }
});

test('a restored opening resumes at its elapsed stage and clears the previous round’s result',t=>{
  const dom=new JSDOM('<section></section>'),container=dom.window.document.querySelector('section');
  t.after(()=>dom.window.close());
  const ui=createJarOpening(container,()=>{}),drawn=act(newMatch(2),{type:'draw-first-seat',jar:0});
  const restored=JSON.parse(JSON.stringify(drawn));
  ui.render(restored,{revealed:false,unveiling:true,elapsed:1800});
  assert.equal(container.classList.contains('jar-suspense'),false);
  assert.equal(container.classList.contains('jar-unveiling'),true);
  assert.equal(container.classList.contains('resolved'),false);
  assert.deepEqual([...container.querySelectorAll('.jar-flag text')].map(node=>node.textContent),drawn.firstSeatDraw.flags);
  ui.render(restored,{revealed:true,unveiling:true,elapsed:OPENING_MS});
  assert.equal(container.classList.contains('resolved'),true);
  const next=act(newMatch(2),{type:'draw-first-seat',jar:1});
  ui.render(next,{revealed:false,unveiling:false,elapsed:400});
  assertUnspoiled(container,1);
});

async function reelHarness(t,reduced=false){
  const dom=new JSDOM('<body></body>'),win=dom.window,painted=[],themes=[],timers=new Map();
  let timerId=0,destroyed=0;
  win.matchMedia=()=>({matches:reduced});
  win.setTimeout=(callback,ms)=>{const id=++timerId;timers.set(id,{callback,ms});return id;};
  win.clearTimeout=id=>timers.delete(id);
  const key='__yutReplayBoardFactory',previous=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value:()=>({
    setTheme:theme=>themes.push(theme),setMoves(moves,selected,interactive){assert.equal(interactive,false);},
    setState:state=>painted.push(structuredClone(state)),destroy:()=>destroyed++
  })});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key];dom.window.close();});
  const source=readFileSync(new URL('../games/yut/highlights-view.mjs',import.meta.url),'utf8')
    .replace(/import \{createBoard\} from '[^']+';/,"const createBoard=canvas=>globalThis.__yutReplayBoardFactory(canvas);")
    .replace(/from '\.\/rules\.mjs[^']*'/,"from '"+new URL('../games/yut/rules.mjs',import.meta.url).href+"'");
  const {createHighlightReel}=await import('data:text/javascript;charset=utf-8,'+encodeURIComponent(source));
  return {doc:win.document,painted,themes,timers,createHighlightReel,get destroyed(){return destroyed;},
    drain(){let count=0;while(timers.size){assert.ok(count++<25);const [id,{callback}]=timers.entries().next().value;timers.delete(id);callback();}}};
}
function capture(fromHome=true){
  const game=newGame(4,12,'easy',4,[],[12,14,20,23],{teamMode:'pairs',boardTheme:'moonlight'});
  Object.assign(game,{phase:'move',steps:fromHome?3:2,pendingRolls:[fromHome?3:2],eventTiles:fromHome?{}:{4:'back',3:'carry'},islandTiles:{}});
  if(!fromHome)game.pawns[0][0]=[1,2];
  game.pawns[1][0]=[1,2,3];
  return move(game,0);
}
const layer=game=>game.pawns.flatMap((pawns,team)=>pawns.flatMap((trail,index)=>{
  const node=position(trail);return node===HOME||node===FINISH?[]:[{team,index,node,animal:animalForPawn(game,team,index)}];
}));

test('replay follows recorded nodes, resolves capture and carry, and leaves the live game untouched',async t=>{
  const h=await reelHarness(t);
  assert.equal(h.createHighlightReel(h.doc,newGame()),null);
  for(const fromHome of [true,false]){
    const game=capture(fromHome),before=JSON.stringify(game),reel=h.createHighlightReel(h.doc,game);
    h.doc.body.append(reel.element);h.painted.length=0;reel.replay();h.drain();
    const nodes=h.painted.slice(1,-1).map(state=>state.pieces.find(p=>p.team===0&&p.index===0)?.node);
    assert.deepEqual(nodes,game.lastMove.frames);
    assert.deepEqual(h.painted.at(-1).pieces,layer(game));assert.equal(JSON.stringify(game),before);
    for(const frame of h.painted){
      assert.equal(frame.activeTeam,null);
      assert.ok(frame.pieces.every(piece=>!frame.waiting.some(waiting=>waiting.team===piece.team&&waiting.index===piece.index)));
    }
    assert.equal(h.themes.at(-1),'moonlight');
    const count=h.painted.length;reel.destroy();reel.replay();h.drain();assert.equal(h.painted.length,count);
    assert.equal(reel.element.querySelector('button').disabled,true);reel.element.remove();
  }
  assert.equal(h.destroyed,2);
});

test('reduced-motion replay goes from the recorded start to the recorded final state without animation',async t=>{
  const h=await reelHarness(t,true),game=capture(false),before=JSON.stringify(game);
  const reel=h.createHighlightReel(h.doc,game);h.doc.body.append(reel.element);h.painted.length=0;
  reel.replay();h.drain();
  assert.equal(h.painted.length,2);assert.equal(h.painted[0].snap,true);assert.equal(h.painted[1].snap,true);
  assert.deepEqual(h.painted[1].pieces,layer(game));assert.equal(JSON.stringify(game),before);
  reel.destroy();assert.equal(h.timers.size,0);
});
