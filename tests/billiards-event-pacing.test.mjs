import test from 'node:test';
import assert from 'node:assert/strict';
import {clarity,focusArt,screenTime} from '../games/billiards/event-fade.mjs';
import {finalCard,closingBeat,closingView} from '../games/billiards/finale.mjs';
import {highlightReactions,characterPose,pocketedWhite} from '../games/billiards/sideline.mjs';
const play=(pick,index,ctx={},overrides={})=>{
 const base={carom:true,shots:index-1,points:[0,1],turn:0,winner:null};
 const shot={base,scored:true,byPlayer:true,world:true,...overrides};
 return pick(shot,{...base,points:[1,1],shots:index,winner:null,...ctx.after},ctx)
};
test('ordinary strokes, misses, rejected shots, long aims and repeated fouls never interrupt the next turn',()=>{
 const pick=highlightReactions();
 for(let i=1;i<=60;i++){
  const miss=i%4!==0;
  assert.equal(play(pick,i,{run:miss?0:1,rejected:miss},{byPlayer:i%3!==0,scored:!miss,foul:miss&&i%2===0,thinking:50000}),undefined)
 }
 for(const flag of ['replay','advised','dismissed','demo','lost','foul']){
  assert.equal(play(pick,61,{hard:true},{[flag]:true}),undefined)
 }
});
test('a break of three, a comeback and a hard shot are separate and infrequent',()=>{
 const pick=highlightReactions();
 const roles=Array.from({length:10},(_,i)=>play(pick,i+1,{run:i+1}));
 assert.deepEqual(roles.filter(Boolean),['focus']);assert.equal(roles[2],'focus');
 assert.equal(play(pick,11,{comeback:true}),'board');
 assert.equal(play(pick,12,{hard:true}),undefined);
 assert.equal(play(pick,13,{hard:true}),undefined);
 assert.equal(play(pick,14,{hard:true}),'nod');
 assert.equal(play(pick,17,{hard:true}),undefined);
 assert.equal(play(pick,20,{hard:true}),'nod');
 assert.equal(play(pick,21,{after:{winner:'p1'}}),'applaud');
});
test('one earned match point per match, regardless of later misses or changes of player',()=>{
 const pick=highlightReactions();
 assert.equal(play(pick,1,{target:2}),'chalk');
 assert.equal(play(pick,2,{target:2},{scored:false}),undefined);
 assert.equal(play(pick,9,{target:2}),undefined);
 assert.equal(play(highlightReactions(),9,{target:2}),'chalk');
 assert.equal(play(highlightReactions(),10,{after:{winner:'p2'}},{scored:false}),'lift')
});
test('a white pocket, including a double pot and local P2, earns just one friendly reaction',()=>{
 for(const world of [true,false])for(const turn of [0,1]){
  const playScratch=(pick,n,change={},options={})=>{
   const base={shots:n-1,balls:[{n:0},{n:1},{n:8},{n:9}],rule:world?8:9,turn,winner:null};
   const events=world?[{t:'pocket',b:1},{t:'pocket',b:0}]:[{type:'pot',n:0}];
   const shot={base,events,foul:true,world,byPlayer:true,...change};
   const after={...base,shots:n,turn:1-turn,hand:true};
   const role=pick(shot,after,options);
   assert.equal(pick(shot,after),undefined);
   return role
  };
  const pick=highlightReactions();
  assert.equal(playScratch(pick,0,{},{featured:true}),undefined);
  assert.equal(playScratch(pick,1),'tease');
  for(let i=2;i<=6;i++)assert.equal(playScratch(pick,i),undefined);
  assert.equal(playScratch(pick,7),'tease');
  for(const patch of [{byPlayer:false},{advised:true},{demo:true},{replay:true},{lost:true},{dismissed:true},
    {events:world?[{t:'off',b:0}]:[{type:'off',n:0}]},
    {events:world?[{t:'pocket',b:1}]:[{type:'pot',n:9}]}])
   assert.equal(playScratch(highlightReactions(),1,patch),undefined)
 }
 for(const patch of [{carom:true},{rule:4},{missionPocket:0},{cue:1}])
  assert(!pocketedWhite({base:{rule:8,balls:[{n:0},{n:1}],...patch},events:[{type:'pot',n:0}]}));
 const grin=characterPose('tease',.45);
 assert(grin.smile>1&&grin.blink===1&&grin.right[1]<0)
});
test('smooth gradual reveal, readable hold and defocus follow presentation time, independent of frame rate',()=>{
 for(const type of ['comic','crow','applause','win','run','reaction','seats','award','cool']){
  const ms=screenTime(type);
  assert(ms>=4800&&ms>screenTime(type,false));
  for(const hz of [24,30,60,120]){
   const frames=Array.from({length:Math.ceil(hz*ms/1000)+1},(_,i)=>clarity(i*1000/hz/ms));
   assert.equal(frames[0],0);assert.equal(frames.at(-1),0);
   assert(frames.filter(v=>v===1).length/hz>2.3);
   assert(frames.every((v,i)=>v>=0&&v<=1&&(!i||Math.abs(v-frames[i-1])<.06)))
  }
 }
 const art={style:{}};
 focusArt(art,clarity(.12));assert.equal(art.style.opacity,'0.500');assert.equal(art.style.filter,'blur(2.00px)');
 focusArt(art,clarity(.5));assert.equal(art.style.filter,'none');
 focusArt(art,clarity(.87));assert.equal(art.style.filter,'blur(2.00px)');
 focusArt(art,clarity(1));assert.equal(art.style.opacity,'0.000')
});
test('the display uses the actual winner, finish venue and score, including P2 and 0-indexed 9-ball',()=>{
 const m={names:['가','나'],rule:'4구',points:[7,10],hall:'설산 별장',shots:20};
 assert.equal(finalCard(m),undefined);
 const a=finalCard({...m,winner:'p2'});
 assert.equal(a.title,'나 승리');assert.match(a.sub,/설산 별장.*4구.*7.*10/);
 const b=finalCard({...m,points:null,winner:0,rule:'9볼',shots:1});
 assert.equal(b.title,'가 승리');assert.match(b.sub,/9볼.*첫 샷/);
 assert.equal(finalCard({...m,mission:true,winner:0}).title,'미션 완주')
});
test('closing lens has no net camera movement or persistent offsets',()=>{
 for(const aspect of [.45,.57,1,1.7,2.1]){
  const origin={x:0,y:0,z:0};
  const m=Array(16).fill(0);m[8]=.08;m[9]=-.1;
  const cam={position:{x:12,y:189,z:122},aspect,zoom:1.03,fov:32,projectionMatrix:{elements:m}};
  const copy=JSON.stringify(cam);
  for(const slow of [true,false]){
   let reading=0;
   for(let i=0;i<=8100;i+=20){
    const beat=closingBeat(i,slow),frame=closingView(cam,origin,beat);
    if(beat.title>.999)reading+=20;
    assert(Object.values(frame).every(Number.isFinite));
    assert(frame.y>10);
    if(!i||beat.done){
     assert(Math.hypot(frame.x-12,frame.y-189,frame.z-122)<1e-8);
     assert.equal(frame.zoom,1.03);assert.equal(frame.dx,.08);assert.equal(frame.dy,-.1);
     assert.equal(beat.title,0)
    }
   }
   assert(reading>(slow?3000:2100));
  }
  assert.equal(JSON.stringify(cam),copy)
 }
})
