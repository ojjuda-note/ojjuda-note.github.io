import test from 'node:test';
import assert from 'node:assert/strict';
import {sidelineSequence,observeAim,characterPose,playSeats,scoringCuts,runLight} from '../games/billiards/sideline.mjs';
import {rack,shoot} from '../games/billiards/physics.mjs';
import {timeline} from '../games/billiards/flair.mjs';
import {scoringRun} from '../games/billiards/reactions.mjs';

const stroke=(balls,turn=0,angle=Math.PI/2,power=.45)=>{
 const base={...rack(9),shots:7,hand:false,turn,balls:balls.map(([n,x,z])=>({n,x,z}))};
 const shot={base,...shoot(base,angle,power),power,byPlayer:!turn,lottery:1};
 shot.scored=!!scoringRun(null,shot).count;
 return shot
};
const lost=[[0,-1,10],[1,-10,-38],[9,19,-24]];
const nine=[[0,-8,0],[9,9,0]];
test('an earned bank, a final object ball, and a match result select different reactions',()=>{
 const pick=sidelineSequence();
 const lip=stroke([[0,0,25],[1,2,0],[2,-21,24],[9,17,37]],0,-.009336680954429355,1);
 assert(lip.scored&&!timeline(lip).pots[0].bank);
 const bank=stroke([[0,2,-34],[1,-13,-25],[2,-21,24],[9,17,37]],0,-2.13621956,.65);
 assert(bank.scored&&timeline(bank).pots.some(p=>p.bank));
 const saved=JSON.stringify(bank);
 assert.equal(pick(bank,bank.next,{hard:true,run:3}),'nod');
 assert.equal(pick(bank,bank.next,{hard:true}),undefined);
 assert.equal(JSON.stringify(bank),saved);
 const next=stroke([[0,-8,0],[1,9,0],[9,17,37]]);
 assert.equal(pick(next,next.next),'chalk');
 for(const i of [0,1]){
  const end=stroke(nine,i);
  assert.equal(end.next.winner,i);
  assert.equal(pick(end,end.next,{hard:true}),i?'lift':'applaud')
 }
});
test('the opponent’s own misses survive other turns, then reset on a successful shot',()=>{
 const choose=sidelineSequence();
 const play=(i,balls=lost)=>{
  const shot=stroke(balls,i);
  return choose(shot,shot.next)
 };
 assert.equal(play(1),undefined);
 assert.equal(play(0),'smile');
 assert.equal(play(1),'scratch');
 assert.equal(play(1,[[0,-8,0],[1,9,0],[2,-21,24],[9,17,37]]),undefined);
 assert.equal(play(1),undefined);
 assert.equal(sidelineSequence()(stroke(lost,1),stroke(lost,1).next),undefined)
});
test('only committed offline strokes change the sideline, including P2 at a shared table',()=>{
 const pick=sidelineSequence();
 const base={turn:1,carom:true,shots:8,points:[1,1]},after={...base,shots:9,points:[1,2],winner:null};
 const shot={base,byPlayer:true,world:true,scored:true};
 for(const x of [{replay:true},{demo:true},{base:{...base,online:true}},{base:{...base,missionPocket:0}}]){
  assert.equal(pick({...shot,...x},after,{run:4}),undefined)
 }
 assert.equal(pick(shot,base,{run:2}),undefined);
 assert.equal(pick(shot,after,{comeback:true,run:2}),'board');
 assert.equal(pick({...shot},after,{run:4}),'focus');
 assert.equal(pick({...shot},after,{target:3}),'chalk');
 assert.equal(pick({...shot},{...after,winner:'p2'}),'applaud');
 assert.equal(pick({...shot},{...after,winner:'p1'}),'lift');
 assert.equal(pick({...shot,scored:false},after,{rejected:true}),'relief')
});
test('idle gestures wait for a pause, ignore fine aim and angle wrap and restart after interruption',()=>{
 const idle=observeAim();
 for(let i=0;i<20;i++)assert(!idle(0,i*300,Math.PI*(i%2?1:-1)+.02*Math.sin(i),true));
 assert(!idle(0,17999,Math.PI,true));
 assert(!idle(0,18500,Math.PI,false));
 assert.equal(idle(0,19000,Math.PI,true),'watch');
 assert(!idle(0,30000,Math.PI,true));
 assert.equal(idle(0,36100,Math.PI,true),'yawn');
 assert(!idle(0,58000,Math.PI,true));
 assert(!idle(null,59000,0,false));
 for(let i=0;i<7;i++)assert(!idle(60000,60000+i*350,i%2?.5:0,false));
 assert(!idle(60000,62500,0,true));
 assert.equal(idle(60000,63000,0,true),'wait');
 assert(!idle(60000,67000,0,true))
});
test('the six audience actions and eight player actions have independent, finite moving poses',()=>{
 for(const kinds of [['drink','talk','rise','lean','clap','film'],['focus','nod','smile','scratch','board','chalk','applaud','lift']]){
  const distinct=new Set();
  for(const kind of kinds){
   const poses=Array.from({length:41},(_,i)=>characterPose(kind,i/40));
   assert(poses.every(p=>Object.values(p).flat().every(Number.isFinite)));
   assert.notDeepEqual(poses[0],poses[18]);
   distinct.add(JSON.stringify(poses))
  }
  assert.equal(distinct.size,kinds.length)
 }
});
test('sideline stays silent when hidden or motion is reduced, and skips on the very next input',()=>{
 for(const view of [{},{document:{hidden:true}},{document:{hidden:false},matchMedia:()=>({matches:true})}]){
  playSeats({CanvasRenderingContext2D:class{},document:{hidden:true},...view},{role:'smile'})()
 }
 const listeners=new Map();
 const canvas={style:{},dataset:{},setAttribute(){},isConnected:false,getContext:(kind,options)=>{
  assert.equal(kind,'2d');
  assert.equal(options?.willReadFrequently,true);
  return {scale(){}}
 },remove(){this.isConnected=false}};
 const view={CanvasRenderingContext2D:class{},innerWidth:411,innerHeight:726,performance:{now:()=>0},
  document:{querySelector:()=>null,createElement:()=>canvas,body:{append(){canvas.isConnected=true}}},
  addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:k=>listeners.delete(k),
  requestAnimationFrame:()=>17,cancelAnimationFrame:k=>assert.equal(k,17)};
 for(const input of ['pointerdown','keydown','pagehide']){
  const stop=playSeats(view,{role:'nod'});
  assert(canvas.isConnected);assert(canvas.style.cssText.includes('pointer-events:none'));
  listeners.get(input)();stop();assert(!canvas.isConnected);assert.equal(listeners.size,0)
 }
});

test('only a complete local carom run can supply the ten winning cuts',()=>{
 for(const turn of [0,1]){
  let cuts=[];
  for(let i=0;i<10;i++){
   const points=n=>turn?[0,n]:[n,0];
   const base={carom:true,turn,points:points(i),shots:i+4};
   const shot={base,world:true,scored:true,won:i===9,frames:[i],events:[]};
   const after={turn,points:points(i+1),shots:i+5,winner:i===9?turn?'p2':'p1':null};
   const reel={begin:0,t:8+i*2.5,finish:50};
   const before=JSON.stringify([shot,after,reel,cuts]);
   for(const change of [{foul:true},{lost:true},{scored:false},{replay:true},{demo:true},{base:{...base,online:true}},{base:{...base,carom:false}}])
    assert.deepEqual(scoringCuts(cuts,{...shot,...change},after,reel),[]);
   for(const change of [{points:points(i)},{shots:i+6},{online:true},{winner:turn?'p1':'p2'}])
    assert.deepEqual(scoringCuts(cuts,shot,{...after,...change},reel),[]);
   assert.deepEqual(scoringCuts(cuts,shot,after,null),[]);
   if(i>=2)assert.equal(scoringCuts(cuts.slice(0,-1),shot,after,reel).length,1);
   const next=scoringCuts(cuts,shot,after,reel);
   assert.equal(JSON.stringify([shot,after,reel,cuts]),before);
   assert.equal(next.length,i+1);
   const part=next.at(-1);
   assert.equal(part.frames,shot.frames);
   assert.equal(part.end-(cuts.at(-1)?.end||0),part.reel.finish-part.reel.begin);
   assert(part.reel.begin<=reel.t&&part.reel.finish>reel.t);
   cuts=next
  }
  assert.deepEqual(cuts.map(c=>c.frames[0]),[0,1,2,3,4,5,6,7,8,9])
 }
});

test('streak light follows the viewed rail and score, with no input capture or leftover layer',()=>{
 const nodes=[],listeners=new Map();
 class Element{
  constructor(tag){this.tag=tag;this.dataset={};this.style={};this.attrs={}}
  setAttribute(key,value){this.attrs[key]=value}
  append(child){nodes.push(child)}
  animate(keys,options){return this.motion={keys,options}}
  remove(){this.removed=true}
 }
 const doc={body:new Element(),createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t)};
 const view={document:doc,innerWidth:400,innerHeight:800,Element,
  addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:k=>listeners.delete(k)};
 const score={getBoundingClientRect:()=>({left:260,top:10,width:80,height:40})};
 const show=(n,slow=false)=>runLight(view,n,score,({x,z})=>[x*.5,z*.5],{x:20,z:0},slow);
 doc.hidden=true;show(2)();doc.hidden=false;
 view.matchMedia=()=>({matches:true});show(2)();view.matchMedia=()=>({matches:false});
 for(const n of [4,6,8,9,10])show(n)();
 assert.equal(nodes.length,0);
 for(const n of [1,2,3,5,7,0]){
  const stop=show(n,true),layer=nodes.at(-1);
  assert.equal(layer.dataset.runLight,String(n));
  assert.match(layer.style.cssText,/pointer-events:none/);
  assert.equal(layer.attrs['aria-hidden'],'true');
  const paths=nodes.filter(v=>v.tag==='path');
  if(n===1)assert.match(paths[0].attrs.d,/^M240,400 .* 300,30$/);
  if(n===2||n===3)assert.equal(paths[0].attrs.fill,n===2?'#43bcff':'#ffae32');
  if(n===5)assert.match(paths[0].attrs.d,/^M148,196 L252,196 L252,604 L148,604 Z$/);
  if(n===7)assert.equal(nodes.find(v=>v.tag==='ellipse').attrs.cx,300);
  if(n===0)assert.equal(nodes.filter(v=>v.tag==='circle').length,6);
  if(n%2)layer.motion.onfinish();else listeners.get('resize')();
  assert(layer.removed);stop();assert.equal(listeners.size,0);nodes.length=0
 }
});
