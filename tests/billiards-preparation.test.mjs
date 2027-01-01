import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareShot,rack,shoot,tableStroke} from '../games/billiards/physics.mjs';

const world=readFileSync(new URL('../world.html',import.meta.url),'utf8');
const engine=Function(world.slice(world.indexOf('var uh=500'),world.indexOf('var H0={}'))+
 ';return {make:nn,full:ta,steps:blTrajectory,judge:ea}')();

function run(iter){
 let res,n=0;
 do{res=iter.next();n++;assert(n<300)}while(!res.done);
 return {n,result:res.value}
}
test('standalone sliced and synchronous shots agree on events, tape, lift and verdict',()=>{
 for(const rule of [8,9])for(const [p,a,h] of [[1,0,0],[.85,.04,0],[.64,-.06,29],[.05,1,75]]){
  const s=rack(rule),before=structuredClone(s);
  const {n,result}=run(prepareShot(s,a,p,.25,.4,h));
  if(!h)assert(n>1);
  assert.deepEqual(result,shoot(s,a,p,.25,.4,h));
  assert.deepEqual(s,before)
 }
});

test('embedded pool keeps the entire original trajectory, including online fallback',()=>{
 for(const h of [0,21,64]){
  const st=engine.make('pool8'),q={dx:0,dy:-1,v:1732,top:.4,side:.1,cx:250,cy:820};
  const flight=()=>tableStroke(.85,.1,.4,h);
  const before=structuredClone(st);
  const {n,result}=run(engine.steps(st,q,true,false,flight(),false,true));
  const direct=engine.full(st,q,true,false,flight());
  assert.deepEqual(result,direct);assert.deepEqual(engine.judge(st,result),engine.judge(st,direct));
  if(!h)assert(n>1);
  assert.deepEqual(engine.full(st,q,true,true,flight()),engine.full(st,q,true,true));
  assert.deepEqual(st,before)
 }
});

for(const kind of ['carom4','carom3'])test(kind+' preparation preserves both shooters, cushions, elevation and scoring',()=>{
 for(const turn of ['p1','p2'])for(const h of [0,1,35,70]){
  const st=engine.make(kind);st.turn=turn;
  const q={dx:.6,dy:-.8,v:1732,side:.1,top:.4};
  const flight=()=>tableStroke(.85,.1,.4,h);
  const before=structuredClone(st);
  const {n,result}=run(engine.steps(st,q,true,false,flight(),false,true));
  assert(n>1);
  const direct=engine.full(st,q,true,false,flight());
  assert.deepEqual(result,direct);
  assert.deepEqual(engine.judge(st,result),engine.judge(st,direct));
  assert.deepEqual(st,before);
  assert.deepEqual(engine.full(st,q,true,true,flight()),engine.full(st,q,true,true))
 }
});

for(const kind of ['pool8','carom4','carom3'])test(kind+' prepared tape is single-use, local only and keyed to all shot inputs and ball state',()=>{
 const start=world.indexOf(' let prepared=null;',world.indexOf('function tp('));
 const end=world.indexOf(" frame.src='/games/billiards/club.html",start);
 assert(start>0&&end>start);
 const wrapper=Function('game','blTrajectory','rl','kr','go','Ke','blLocalSpeed','Qa',
  'let k=game,frame={},Mo=120,Er=3100;'+world.slice(start,end)+';return frame.club');
 const game={kind,st:engine.make(kind),names:{p1:'A',p2:'B'},mode:'local'};
 const expect=[.55,.8,0,0,0,28,null];
 let received,steps=0;
 const club=wrapper(game,function*(){steps++;yield;return 'verified'},(...args)=>received=args[4],()=>false,()=>true,()=>({}),()=>1000,()=>true);
 const prep=()=>{const step=club.prepare(...expect);assert(!step());assert(step())};
 prep();club.hit(...expect);assert.equal(received,'verified');
 club.hit(...expect);assert(!received);
 for(let i=0;i<expect.length;i++){
  prep();const other=expect.slice();other[i]=i===6?{angle:30}:other[i]+.01;
  club.hit(...other);assert(!received)
 }
 prep();game.st.balls[2].x+=1;club.hit(...expect);assert(!received);
 prep();game.st.turn="p2";club.hit(...expect);assert(!received);
 prep();club.cancelPreparation();club.hit(...expect);assert(!received);
 const old=club.prepare(...expect);club.cancelPreparation();assert(old());
 game.mode='online';const count=steps;
 assert(!club.prepare(...expect));club.hit(...expect);assert(!received);assert.equal(steps,count)
});
