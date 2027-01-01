import test from 'node:test';
import assert from 'node:assert/strict';
import {rack,shoot,targets} from '../games/billiards/physics.mjs';
import {comicSequence,giftShot,scoringRun,birdMotion} from '../games/billiards/reactions.mjs';
import {timeline} from '../games/billiards/flair.mjs';
import {freeLane,comicTiming,cues,playComic,scenes,sceneAlbum} from '../games/billiards/cameos.mjs';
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
  if(name==='crow'){
   assert.equal(regular.delay+regular.span,3000);
   assert.equal(slow.delay+slow.span,6000)
  }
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
import {comicPan} from '../games/billiards/cameos.mjs';
import {crowdVoice} from '../games/billiards/crowd.mjs';
test('reaction audio follows CSS position on a scaled strip, including off-centre corners',()=>{
 const lane={x:200,w:100};
 assert.equal(comicPan(lane,60,120,400),.25);
 assert.equal(comicPan(lane,0,120,400),0);
 assert.equal(comicPan(lane,120,120,400),.5);
 assert.equal(comicPan(lane,-500,120,400),-.82);
 assert.equal(comicPan(lane,500,120,400),.82);
 assert.equal(comicPan(lane,0,0,400),0)
});
test('stopping an old character cannot pan or stop a newer voice, even after mute',()=>{
 const player=crowdVoice(),log=[];
 const node=()=>({connect(t){return t},disconnect(){this.disconnected=true},start(){},stop(){this.stopped=true}});
 const ctx={currentTime:1,createStereoPanner:()=>({...node(),pan:{
  setValueAtTime(...a){log.push(a)},setTargetAtTime(...a){log.push(a)}
 },disconnect(){log.push('release')}})};
 const make=()=>({...node(),context:ctx});
 const a=make(),b=make();
 const first=player.play(a,make(),make(),-.4);
 ctx.currentTime=2;first.move(.3);first.move(.3);
 const second=player.play(b,make(),make(),.7);
 first.move(.55);first.stop();assert(!b.stopped);
 second.stop();second.stop();second.move(-.7);
 assert(a.stopped&&b.stopped);
 assert.deepEqual(log,[[-.4,1],[.3,2,.015],'release',[.7,2],'release']);
 const c=make();const muted=player.play(c,make(),make(),0);
 player.stop();muted.move(.5);assert.deepEqual(log.slice(-2),[[0,2],'release']);
 const d=make(),natural=player.play(d,make(),make(),.25);
 d.onended();natural.move(-.5);natural.stop();assert(!d.stopped);
 assert.deepEqual(log.slice(-2),[[.25,2],'release']);
 player.play(make(),make(),make());player.stop();
 assert.equal(log.length,9)
});
test('failed or absent stereo support keeps a stoppable mono voice',()=>{
 for(const context of [{},{createStereoPanner(){throw Error('no stereo')}}]){
  const gain={context,connect(out){assert.equal(out,output)},disconnect(){}},output={};
  const voice={connect:()=>gain,start(){this.live=true},stop(){this.live=false},disconnect(){}};
  const control=crowdVoice().play(voice,gain,output,.42);
  assert(voice.live);control.move(-.42);control.stop();assert(!voice.live)
 }
});
test('album counts each real scene once and does not lose finds from another tab',()=>{
 const map=new Map(),storage={getItem:key=>map.get(key),setItem:(key,v)=>map.set(key,v)};
 const a=sceneAlbum(storage),b=sceneAlbum(storage);
 assert.deepEqual(scenes.map(([id])=>id).sort(),Object.keys(cues).sort());
 assert.equal(a.count,0);assert(!a.discover('__proto__'));
 assert(a.discover('net'));assert(!a.discover('net'));assert(b.discover('boo'));
 a.refresh();assert.equal(a.count,2);assert(a.has('boo'));assert.equal(map.size,2);
 assert.equal(sceneAlbum(storage).count,2);
 const offline=sceneAlbum(null);assert(offline.discover('whirl'));assert(!offline.saved);
 assert.equal(offline.count,1);assert.equal(map.size,2)
});
test('album waits for a painted frame and does not depend on the audio callback',()=>{
 let tick;
 const gradient={addColorStop(){}};
 const g=new Proxy({},{get:(_,key)=>key==='createLinearGradient'||key==='createRadialGradient'?()=>gradient:()=>{}});
 const canvas={style:{},dataset:{},setAttribute(){},getContext:()=>g,remove(){this.isConnected=false}};
 const view={CanvasRenderingContext2D:class {},innerWidth:360,innerHeight:720,performance:{now:()=>0},
  document:{querySelector:()=>null,createElement:()=>canvas,body:{append(el){el.isConnected=true}}},
  requestAnimationFrame:f=>{tick=f;return 1},cancelAnimationFrame(){}};
 const seen=[],start=()=>playComic({name:'paper'},view,null,{onShown:name=>seen.push(name)});
 const path=globalThis.Path2D;globalThis.Path2D=class {};
 try{
  let stop=start();tick(100);stop();tick(1600);assert.deepEqual(seen,[]);
  const {span,delay}=comicTiming('paper'),at=u=>tick(delay+span*u);
  stop=start();at(.20);assert.deepEqual(seen,[]);
  at(.36);at(.5);stop();assert.deepEqual(seen,['paper']);
  stop=start();view.document.hidden=true;at(.42);stop();assert.equal(seen.length,1);
  view.document.hidden=false;stop=start();at(.96);stop();assert.equal(seen.length,1)
 }finally{if(path===undefined)delete globalThis.Path2D;else globalThis.Path2D=path}
});
