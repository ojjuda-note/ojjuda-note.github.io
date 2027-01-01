import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareShot,rack,shoot,tableStroke,holes,D,shotSpeed,clothDeceleration} from '../games/billiards/physics.mjs';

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

import {dragPower} from '../games/billiards/energy.mjs';
test('held pulls reuse only a finished local shot for the exact release',()=>{
 const source=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 const setup=Function('s','prepareShot','dragPower',`
  let drag,dragState,pulled,force=0,angle=0,side=0,top=0,lift=0,moving=false,mission=false,review=null;
  let next,shot,powerUsed,hudKey,pullHint,maxLatched=false;
  const noop=()=>{},panel={},precision={},document={},host=null,ready=()=>true,now=()=>0;
  const power={setPointerCapture:noop,classList:{toggle:noop},style:{setProperty:noop},querySelector:()=>({style:{}})};
  const points=new Set(),innerWidth=500,arcade=false,addEventListener=noop;
  const winding=noop,lockedPower=noop,bridgeAt=noop,guideSegments=noop,cssTint=noop,powerLabel=noop;
  const setTimeout=f=>next=f,clearTimeout=()=>{next=null};
  function hit(p){powerUsed=p;shot=preparedShot(p)}
  ${part('function charge(p,','function flightHint(')}
  ${part('let preparation,prepareTimer;', "addEventListener('pagehide',cancelPreparation)")}
  ${part('power.onpointerdown=', 'function canAdjust(')}
  return {power,run(){if(next){const f=next;next=null;f()}},turn(){angle+=.01},
   read:()=>({prepared:preparation?.shot,shot,powerUsed}),pending:()=>!!next}
 `);
 const event=d=>({button:0,pointerId:7,x:0,y:200-d});
 for(const mode of ['exact','changed','aim','layout','cancel','unfinished','online']){
  const s=rack(9);if(mode==='online')s.online=true;
  const h=setup(s,prepareShot,dragPower),power=h.power;
  power.onpointerdown(event(0));power.onpointermove(event(170));
  if(mode==='online'){assert(!h.pending());continue}
  assert(h.pending());
  if(mode!=='unfinished')h.run();
  const tape=h.read().prepared;
  if(mode!=='unfinished')assert.deepEqual(tape,shoot(s,0,1));
  power.onpointermove(event(183));
  assert.equal(h.read().prepared,tape);
  if(mode==='cancel')power.onpointercancel(event(183));
  if(mode==='aim')h.turn();
  if(mode==='layout')s.balls[0].z+=.25;
  power.onpointerup(event(mode==='changed'?85:170));
  assert.equal(h.read().shot,mode==='exact'?tape:undefined);
  assert.equal(h.read().powerUsed,mode==='cancel'?undefined:mode==='changed'?.5:1);
  assert(!h.pending()&&!h.read().prepared)
 }
});

test('the first step agrees with all six pocket circles on both sides of each lip',()=>{
 const speed=shotSpeed(.01),step=(speed-clothDeceleration(speed)/360)/360;
 for(const [x,z] of holes)for(const delta of [-.000001,.000001]){
  const radius=(z?2.6:2.27)+delta;
  const s=rack(8);s.shots=1;
  const angle=Math.atan2(Math.sign(x),-Math.sign(z));
  const dx=Math.sin(angle),dz=-Math.cos(angle);
  Object.assign(s.balls[0],{x:x-dx*(radius+step),z:z-dz*(radius+step)});
  const first=shoot(s,angle,.01).events[0];
  assert.equal(first?.type==='pot'&&first.t===1/360,delta<0)
 }
});
test('a full-speed grazing contact between steps survives the axis checks',()=>{
 const speed=shotSpeed(1),step=(speed-clothDeceleration(speed)/360)/360;
 for(const side of [-1,1])for(const end of [-1,1])for(const swap of [false,true]){
  const s=rack(9);s.shots=1;
  Object.assign(s.balls[0],{x:0,z:0});
  const x=side*(D-.001),z=end*step/2;
  Object.assign(s.balls[1],swap?{x:z,z:x}:{x,z});
  const a=swap?end*Math.PI/2:end>0?Math.PI:0;
  const e=shoot(s,a,1).events[0];
  assert.equal(e.type,'hit');assert.equal(e.n,1);
  assert(e.t>0&&e.t<1/360)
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

import {snapshot,notebook,rebuild} from '../games/billiards/notebook.mjs';
test('notebook keeps three recent tries, three misses and six explicitly pinned shots per mode',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const n=notebook('nine',storage),base=rack(9);
 const row=snapshot(base,'nine',.002,.8,[0,0,0]);
 for(let j=0;j<8;j++){
  const r={...row,shots:j};
  n.record(r,j%2);assert.equal(n.pin(r),j<6)
 }
 assert.deepEqual(n.read('recent').map(r=>r.shots),[7,6,5]);
 assert.deepEqual(n.read('miss').map(r=>r.shots),[6,4,2]);
 assert.equal(n.read('pinned').length,6);
 n.unpin(row);assert(!n.pinned(row));assert.equal(n.read('pinned').length,5);
 assert.equal(notebook('eight',storage).read('miss').length,0);
 assert(!snapshot({...base,online:true},'nine',0,.8,[0,0,0]));
 assert(!snapshot({...base,missionPocket:[25,0]},'nine',0,.8,[0,0,0]));
 for(const bad of [{power:0},{contact:[1,1,0]},{angle:Infinity},{balls:[]},{turn:2},{raw:[{}]}]){
  assert(!rebuild({...row,...bad},'nine'))
 }
 const fallback=notebook('nine',null);fallback.record(row,false);assert(!fallback.saved);assert(fallback.pin(row));
 assert.equal(fallback.read('pinned').length,1);
 const restored=rebuild(row,'nine');
 assert.notEqual(restored.balls,base.balls);
 assert.deepEqual(shoot(restored,.002,.8).frames,shoot(base,.002,.8).frames)
});
for(const kind of ['carom4','carom3','pool8'])test(kind+' saved positions recreate exact physics without invoking a match or changing the turn',()=>{
 const a=world.indexOf(' let prepared=null;'),b=world.indexOf(" frame.src='/games/billiards/club.html",a);
 const make=Function('game','kr',world.slice(world.indexOf('var uh=500'),world.indexOf('var H0={}'))+
  ';let k=game,frame={};'+world.slice(a,b)+';return {club:frame.club,Ke,blLocalSpeed}');
 const game={kind,st:engine.make(kind),names:{},mode:'local'};
 const {club,Ke,blLocalSpeed}=make(game,()=>false);
 for(const [turn,p,h] of [['p1',.64,0],['p2',.67,26]]){
  const st=game.st,carom=kind!=='pool8',cue=Number(carom&&turn==='p2');
  st.turn=turn;st.balls[1].x+=.003456789;
  const state={rule:8,points:carom?[0,0]:null,hand:st.inHand,turn:Number(turn==='p2'),team:[0,0],shots:0,
   embedded:true,winner:null,balls:st.balls.map(b=>({n:b.id,x:b.x/10-25,z:b.y/10-50,out:!b.on}))};
  const before=structuredClone(game),angle=.013,contact=[.1,.2,h];
  const row=snapshot(state,kind,angle,p,contact,st);
  const saved=rebuild(JSON.parse(JSON.stringify(row)),kind,club.review);
  const live=engine.full(st,Ke(Math.sin(angle),-Math.cos(angle),blLocalSpeed(p),.2,.1,{},40),true,false,tableStroke(p,...contact));
  const trial=club.review(saved,angle,p,.1,.2,tableStroke(p,...contact));
  assert.equal(saved.cue,cue);assert.deepEqual(trial.frames,live.frames);
  assert.deepEqual(trial.events,live.events);
  assert.equal(trial.foul,!!engine.judge(st,live).foul);
  assert.deepEqual(game,before)
 }
 game.mode='online';assert.equal(club.review({},0,.5,0,0,null),undefined)
});
