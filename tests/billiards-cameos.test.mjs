import test from 'node:test';
import assert from 'node:assert/strict';
import {rack,shoot,targets} from '../games/billiards/physics.mjs';
import {comicSequence,giftShot,scoringRun,birdMotion} from '../games/billiards/reactions.mjs';
import {timeline} from '../games/billiards/flair.mjs';
import {freeLane,comicTiming,cues,playComic} from '../games/billiards/cameos.mjs';
const stroke=(balls,angle,power)=>{
 const base={...rack(9),shots:7,hand:false,balls:balls.map(([n,x,z])=>({n,x,z}))};
 const shot={base,...shoot(base,angle,power),power,byPlayer:true,lottery:1};
 shot.scored=!!scoringRun(null,shot).count;
 return shot
};
test('a bow needs an earned, short and unobstructed opportunity on the opponent’s next turn',()=>{
 const shot=stroke([[0,-4,6],[1,11,-30],[9,-12,31]],.3627911196997615,.35);
 const before=JSON.stringify(shot);
 const after=shot.next;
 assert(giftShot(shot));assert(giftShot({...shot,world:true,next:undefined},after));
 const act=comicSequence(()=>.2)(shot,targets(shot.base));
 assert.equal(act.name,'bow');
 for(const bad of [{hand:true},{winner:1},{turn:0},{shots:7},{carom:true,rule:0}]){
  assert(!giftShot(shot,{...after,...bad}))
 }
 for(const [x,z] of [[10,-43],[21,-47.5]]){
  assert(!giftShot(shot,{...after,balls:[...after.balls,{n:5,x,z}]}))
 }
 assert(!giftShot({...shot,foul:true}));assert(!giftShot({...shot,scored:true}));
 assert(!giftShot({...shot,base:{...shot.base,online:true}}));
 assert.equal(JSON.stringify(shot),before)
});
test('only an actual pocket rejection enables the rare corner visitor, never two reactions',()=>{
 const shot=stroke([[0,17,2.34],[1,0,12]],Math.PI/2,.1);
 const reject=timeline(shot).pockets.some(p=>p.kind==='reject');
 assert(reject);
 const names=Array.from({length:100},(_,i)=>comicSequence(()=>i/100)(shot,[1],true,{reject})?.name);
 assert.equal(names.filter(n=>n==='boo').length,4);
 assert.equal(names.filter(Boolean).length,4);
 const choose=comicSequence(()=>0);
 assert(!choose(shot,[1],false,{reject}));
 assert.equal(choose(shot,[1],true,{reject}).name,'boo');
 for(let j=0;j<5;j++)assert(!choose(shot,[1],true,{reject}));
 assert(choose(shot,[1],true,{reject}));
 assert.notEqual(comicSequence(()=>0)(shot,[1],true,{reject:false}).name,'boo')
});
test('the rail, top controls, power controls and cue are kept clear on compact views',()=>{
 for(const [w,h] of [[320,568],[411,726],[568,320],[1024,768],[1536,864]]){
  for(const local of [false,true]){
   const avoid=[{x:w*.5,y:109,cue:true}];
   const lane=freeLane(w,h,59,h-74,avoid,null,local);
   assert(lane.x>=0&&lane.x+lane.w<=w+1);
   assert(lane.y>=59&&lane.y+lane.h<=h-73);
   assert(lane.y>109||lane.x>w*.5||lane.x+lane.w<w*.5)
  }
  const point=birdMotion(3,1.4,w,w-43);
  assert.equal(point.x,w-43);assert.equal(point.y,52)
 }
});
test('crow timing includes a silent lead, regular cues and a slower default',()=>{
 assert.equal(Object.keys(cues).length,13);
 for(const name of Object.keys(cues)){
  const slow=comicTiming(name,true),regular=comicTiming(name,false);
  assert.equal(slow.delay,300);
  assert(slow.span>regular.span&&regular.span>2000);
  if(name==='crow')assert.equal(slow.delay+slow.span,3000);
  assert(slow.cue*slow.span>400&&slow.cue<.75)
 }
 for(const view of [{document:{hidden:true}},{document:{hidden:false},matchMedia:()=>({matches:true})}]){
  const stop=playComic({name:'ghost'},view,()=>assert.fail('no sound'));stop()
 }
});
test('a one-pixel viewport resize preserves a cut and immediate cancel silences it',()=>{
 let tick,alive=false,cleared=false,sounded=false;
 const canvas={style:{},dataset:{},setAttribute(){},getContext:()=>({scale(){}}),remove(){cleared=true}};
 const view={CanvasRenderingContext2D:class {},innerWidth:411,innerHeight:726,performance:{now:()=>0},
  document:{querySelector:()=>null,createElement:()=>canvas,body:{append(){alive=true}}},
  requestAnimationFrame:f=>{tick=f;return 9},cancelAnimationFrame:i=>assert.equal(i,9)};
 const stop=playComic({name:'snail'},view,()=>{sounded=true});
 assert(alive);view.innerHeight++;view.innerWidth++;
 tick(250);assert(!cleared);assert(!sounded);
 stop();stop();tick(2000);assert(cleared);assert(!sounded)
});
