import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {ANIMALS,ANIMAL_COUNT,CHARACTERS,drawCharacterPreview} from '../games/yut/zodiac.mjs';
import {THEMES,THEME_IDS,drawThemePreview} from '../games/yut/themes.mjs';
import {createBoard,detectPawnReactions,stackArrangement} from '../games/yut/board.mjs';

function traceContext(){
  const trace=[],gradient={addColorStop(...args){trace.push(['colorStop',...args]);}};
  const ctx=new Proxy({canvas:null,trace,globalAlpha:1,measureText:s=>({width:String(s).length*10}),
    createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},
  {get:(object,key)=>key in object?object[key]:(...args)=>{
    for(const arg of args)if(typeof arg==='number')assert.ok(Number.isFinite(arg),String(key)+' received a non-finite coordinate');
    trace.push([key,...args]);
  },set(object,key,value){object[key]=value;if(['fillStyle','strokeStyle'].includes(key))trace.push([key,value]);return true;}});
  return ctx;
}
function boardHarness(t,reduced=false){
  const originals=new Map();
  const frames=new Map(),handlers=new Map(),ctx=traceContext();let id=0;
  const globals={window:{devicePixelRatio:1,addEventListener(){},removeEventListener(){}},
    matchMedia:()=>({matches:reduced}),requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:n=>frames.delete(n)};
  for(const [key,value] of Object.entries(globals)){
    originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  const canvas={width:390,height:460,style:{},dataset:{},classList:{toggle(){}},
    getContext:()=>ctx,getBoundingClientRect:()=>({left:0,top:0,width:390,height:460}),
    addEventListener:(name,fn)=>handlers.set(name,fn),removeEventListener:name=>handlers.delete(name)};
  let destination=null;const board=createBoard(canvas,n=>{destination=n;});
  const paint=time=>{const queued=[...frames.values()];frames.clear();for(const run of queued)run(time??performance.now());};
  const click=(x,y)=>{destination=null;handlers.get('click')?.({clientX:x,clientY:y});return destination;};
  t.after(()=>{board.destroy();for(const [key,descriptor] of originals)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
  return {board,canvas,ctx,frames,paint,click};
}

test('all 24 illustrated choices retain the saved zodiac IDs and draw their own silhouette',()=>{
  assert.deepEqual(ANIMALS.slice(0,12),['쥐','소','호랑이','토끼','용','뱀','말','양','원숭이','닭','개','돼지']);
  assert.equal(ANIMAL_COUNT,24);assert.equal(new Set(ANIMALS).size,24);
  assert.deepEqual(CHARACTERS.map(character=>character.id),Array.from({length:24},(_,i)=>i));
  const silhouettes=new Set();
  for(let animal=0;animal<ANIMAL_COUNT;animal++){
    const ctx=traceContext();drawCharacterPreview(ctx,animal,'#c98467',100,100);
    assert.ok(ctx.trace.filter(([name])=>name==='fill').length>20);
    assert.equal(ctx.trace.some(([name])=>name==='fillText'),false,'the drawing must not be an emoji or text glyph');
    const geometry=ctx.trace.filter(([name])=>['moveTo','lineTo','quadraticCurveTo','bezierCurveTo','ellipse'].includes(name));
    silhouettes.add(createHash('sha256').update(JSON.stringify(geometry)).digest('hex'));
  }
  assert.equal(silhouettes.size,24);
});

test('surprise, running, carrying and cheering change the actual animal drawing',()=>{
  const drawings=[];
  for(const action of ['idle','surprise','run','carry','ride','cheer']){
    const ctx=traceContext();drawCharacterPreview(ctx,12,'#c98467',100,100,{action,phase:.3});
    drawings.push(createHash('sha256').update(JSON.stringify(ctx.trace)).digest('hex'));
  }
  assert.equal(new Set(drawings).size,6);
  for(const count of [2,3,4]){
    const seats=stackArrangement(count);assert.equal(seats.length,count);
    assert.ok(seats.some(([, , height,,pose])=>height===0&&pose==='carry'));
    assert.ok(seats.some(([, , height,,pose])=>height>0&&pose==='ride'));
  }
});

test('seven illustrated themes have distinct previews and the exact same board hit targets',t=>{
  assert.deepEqual(THEME_IDS,['storybook','forest','moonlight','winter','seaside','wood','taegeuk']);
  const previews=new Set();
  for(const theme of THEMES){
    const ctx=traceContext();drawThemePreview(ctx,theme.id,180,112);
    previews.add(createHash('sha256').update(JSON.stringify(ctx.trace)).digest('hex'));
  }
  assert.equal(previews.size,7);
  const {board,canvas,paint,click}=boardHarness(t,true);board.setTargets([0,1,5,10,15,20,22,24,28]);
  let reference;
  for(const theme of THEMES){
    assert.equal(board.setTheme(theme.id),theme.id);paint();assert.equal(canvas.dataset.boardTheme,theme.id);
    const hits=[];
    for(let y=0;y<460;y+=10)for(let x=0;x<390;x+=10)hits.push(click(x,y));
    assert.equal(new Set(hits.filter(n=>n!==null)).size,9);
    if(reference)assert.deepEqual(hits,reference);else reference=hits;
  }
  assert.equal(board.setTheme('unknown-board'),'storybook');
});

test('capture ghosts keep every captured animal, a merged stack rides together, and a finish is distinct from returning home',()=>{
  const before=[{team:0,index:0,node:3,animal:12},{team:1,index:0,node:4,animal:22},{team:1,index:1,node:4,animal:19}];
  const after=[{team:0,index:0,node:4,animal:12},{team:0,index:1,node:4,animal:14}];
  const waiting=[{team:1,index:0,animal:22},{team:1,index:1,animal:19}];
  const snapshot=structuredClone(before),events=detectPawnReactions(before,after,waiting);
  assert.deepEqual(events.map(event=>event.type),['capture','carry']);
  assert.deepEqual(events[0].pieces.map(p=>p.animal),[22,19]);
  assert.deepEqual(events[0].indices,[0,1]);assert.deepEqual(before,snapshot);
  events[0].pieces[0].node=12;assert.equal(before[1].node,4,'ghost snapshots cannot change the game pieces');
  assert.deepEqual(detectPawnReactions(after,after.map(p=>({...p,node:5}))),[],'moving an existing stack is not another merge');
  const finishing=detectPawnReactions([{team:0,index:0,node:0,animal:12}],[],[]);
  assert.equal(finishing[0].type,'finish');
  const home=detectPawnReactions([{team:0,index:0,node:4,animal:12}],[],[{team:0,index:0}],{team:0,event:'home'});
  assert.equal(home[0].type,'home');
});

test('reactions do not lock input and a new round clears old returning animals',t=>{
  const {board,paint}=boardHarness(t);
  board.setState({roundId:'one',activeTeam:0,pieces:[{team:0,index:0,node:3,animal:12},{team:1,index:0,node:4,animal:22}],snap:true});paint();
  board.setState({roundId:'one',activeTeam:0,pieces:[{team:0,index:0,node:4,animal:12}],waiting:[{team:1,index:0,animal:22},{team:0,index:1,animal:14}]});
  assert.deepEqual(board.getReactionState().map(reaction=>reaction.type),['capture']);
  board.setMoves([{team:0,index:1,from:-1,to:1}],1,true);
  assert.equal(board.beginReserveDrag(1,{clientX:20,clientY:20}),true);board.cancelReserveDrag();
  const [reaction]=board.getReactionState();paint(reaction.start+400);
  assert.equal(board.getReactionState()[0].pieces[0].animal,22);
  board.setState({roundId:'two',activeTeam:0,pieces:[],waiting:[{team:0,index:0}]});
  assert.deepEqual(board.getReactionState(),[]);
});

test('reduced motion uses a brief still reaction and stops requesting animation frames',t=>{
  const {board,paint,frames,ctx}=boardHarness(t,true);
  board.setState({roundId:'still',activeTeam:0,pieces:[{team:1,index:0,node:4,animal:17}],snap:true});paint();
  board.setState({roundId:'still',activeTeam:0,pieces:[],waiting:[{team:1,index:0,animal:17}]});
  const [reaction]=board.getReactionState();assert.equal(reaction.reduced,true);
  paint(reaction.start+20);assert.equal(frames.size,0);
  assert.ok(ctx.trace.some(([method,text])=>method==='fillText'&&text==='집으로!'));
  board.clearReactions();paint();assert.deepEqual(board.getReactionState(),[]);assert.equal(frames.size,0);
});
