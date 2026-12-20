const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const noop = () => {};
const api = {setScore:noop,end:noop,sound:{bonus:noop,tap:noop,hit:noop,bad:noop}};
function load(file,inject = s => s) {
  const src = fs.readFileSync(path.join(__dirname,'../games',file),'utf8');
  const ctx = new Proxy({}, { get:()=>noop });
  const window = {matchMedia:()=>({matches:true})};
  const document = {querySelector:()=>null, createElement:()=>({getContext:()=>ctx})};
  vm.runInNewContext(inject(src),{window,document,localStorage:{getItem:()=> 'off',setItem:noop}});
  return window;
}
test('a third perfect floor restores two eight-pixel supports without bonus points',()=>{
  const w=load('stacker/night.js',s=>s.replace('const top=i=>','window.roof=()=>blocks.at(-1);const top=i=>'));
  const scores=[];
  const game=w.OjjudaNightStack.create({...api,setScore:s=>scores.push(s)});
  for(const [i,d] of [60,80,100,80].entries()) {
    let t=d/(170+i*9);
    while(t>0){game.update(Math.min(.02,t));t-=.02;}
    game.onDown();
    assert.equal(Math.round(w.roof().w),i===3?196:180);
  }
  assert.equal(Math.round(w.roof().x),72);
  assert.deepEqual(scores,[1,2,3,4]);
});
test('paddle motion banks a centered contact in either direction without changing its speed',()=>{
  const w=load('breakout/breakout-game.js',s=>s.replace('    return game;', '    window.ball=()=>balls[0];return game;'));
  for(const direction of [-1,1]){
    const game=w.OjjudaBreakoutGame.create(api);
    game.onDown(180-direction*40);
    game.onMove(180);
    const b=w.ball();
    Object.assign(b,{x:180,y:484.8,vx:0,vy:280});
    game.update(1/240);
    assert.ok(b.vx*direction>80 && b.vy<0);
    assert.ok(Math.abs(Math.hypot(b.vx,b.vy)-280)<.02);
  }
});
test('runner receives one shield for three completed close slides and consumes it on impact',()=>{
  const w=load('runner/runner-game.js',s=>s.replace('const game = {',
    'window.add = air => hazards.push({kind:"jelly",w:83,h:77,x:HERO_X-39-83+9,y:GROUND-77-(air?70:0)}); const game = {'));
  const game=w.OjjudaRunnerGame.create(api);
  game.onDown(300);
  for(let i=1;i<=3;i++){
    w.add(true);game.update(1/60);game.update(1/60);
    assert.equal(game.state.dodges,i%3);
    assert.equal(game.state.shielded,i===3);
  }
  w.add(false);game.update(1/60);
  assert.equal(game.state.shielded,false);
  assert.equal(game.state.hearts,3);
});
test('flower chain links two visible moles once, never hits a trap, and expires on a miss',()=>{
  const w=load('mole/mole-game.js',s=>s.replace('state=round;', 'window.round=round;state=round;'));
  const scores=[];
  const game=w.OjjudaMoleGame.create({...api,setScore:s=>scores.push(s)},3);
  const {board}=w.round;
  const tap=i=>game.onDown(board[i].x,board[i].y);
  [0,0,0,1,2,11,0,0].forEach((id,i)=>Object.assign(board[i],{target:w.OjjudaMoleRound.cast[id],age:.35}));
  tap(0);tap(1);tap(2);
  assert.equal(w.round.bloom,true);
  tap(3);tap(4);
  assert.deepEqual(scores,[1,2,3,5,8]);
  assert.equal(board[5].hit,0);
  assert.equal(w.round.bloom,false);
  tap(6);game.onDown(0,0);
  assert.equal(w.round.petals,0);
});
