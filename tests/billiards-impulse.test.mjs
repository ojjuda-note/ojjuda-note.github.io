import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../games/billiards/three.module.min.js';
import {cushionLoad,railShape,railSegments,cushionMesh} from '../games/billiards/cushion.mjs';
import {paintImpulse,impulsePlan,readImpulse} from '../games/billiards/impulse.mjs';
import {timeline} from '../games/billiards/flair.mjs';
import {readFileSync} from 'node:fs';
import {contactPoint} from '../games/billiards/flair.mjs';
import {rack,shoot} from '../games/billiards/physics.mjs';
import {missionRack} from '../games/billiards/mission.mjs';

function trace(p,contact=[0,0,0],a=Math.PI/2){
 const base=missionRack(0);
 const shot={...shoot(base,a,p,...contact),power:p,base,contact,direction:a};
 const plan=timeline(shot).impulse;
 const read=t=>{
  const index=Math.min(shot.frames.length-1,Math.floor(t)),f=shot.frames[index];
  const output={balls:[{n:0,x:f[0],z:f[1],out:f[2]}]};
  readImpulse(output,shot,plan,t);
  const lines=[];
  paintImpulse(output.streak,output.turnback,(...args)=>lines.push(args));
  return {output,lines}
 };
 return {shot,plan,read}
}
test('speed marks taper on the actual path and exact MAX has a separate electric core',()=>{
 for(const p of [.05,.32,.7,.99,1]){
  const {shot,plan,read}=trace(p);
  const initial=structuredClone(shot.frames);
  const sample=read(3.7);
  assert.equal(plan.max,p===1);
  assert.equal(sample.lines.length>0,p>=.7);
  assert.equal(sample.lines.some(a=>a[6]===0xbdfaff),p===1);
  assert(sample.lines.every(a=>a.every(Number.isFinite)&&a.at(-1)>=0&&a.at(-1)<=1));
  assert.deepEqual(read(shot.frames.length+10).lines,[]);
  assert.deepEqual(read(3.7),sample);
  assert.deepEqual(shot.frames,initial)
 }
});
test('draw must reverse in the recorded shot, follow and miscue never borrow the accent',()=>{
 const pull=trace(.25,[0,-1,0]),push=trace(.25,[0,1,0]);
 assert(pull.plan.turn&&pull.plan.turn>34&&pull.plan.turn<38);
 assert(!pull.read(pull.plan.turn-.12).output.turnback);
 assert(pull.read(pull.plan.turn+.25).output.turnback);
 assert(!pull.read(pull.plan.turn+12).output.turnback);
 assert.equal(push.plan.turn,undefined);
 const skip=trace(.8,[0,-1,1]);assert(skip.plan.slip);
 assert(!skip.read(2).output.streak);
 const soft=trace(.05,[0,-1,0]);assert.equal(soft.plan.turn,undefined)
});
test('opposite sides reverse the raised spiral while a spent ball produces no new marks',()=>{
 const a=trace(.45,[.8,0,45]),b=trace(.45,[-.8,0,45]);
 assert(a.plan.curve&&b.plan.curve);
 assert.equal(a.read(4).output.streak.sign,1);
 assert.equal(b.read(4).output.streak.sign,-1);
 assert(a.read(4).lines.length<=36);
 assert(!a.read(a.shot.frames.length).lines.length)
});
test('the first hard contact can kick once, including a second-player carom tape',()=>{
 const plan=impulsePlan({events:[],base:{cue:1}},[{kind:'hit',t:24,energy:.9},{kind:'hit',t:25,energy:1}]);
 const shot={base:{cue:1},frames:Array.from({length:90},(_,i)=>[140,300,1,240,500+i,1]),world:true};
 for(const t of [12,24.5,26,31,80]){
  const state={balls:[{},{}]};readImpulse(state,shot,plan,t);
  assert.equal(!!state.kick,t>24&&t<30)
 }
});
test('the electric ribbon follows the painted cue and stops at the same rail as audio',()=>{
 const js=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const {frame,cueTrack}=Function(js.slice(js.indexOf('function frame('),js.indexOf('// Frame intervals'))+';return {frame,cueTrack}')();
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 for(const kind of ['pool8','carom4','carom3',8,9]){
  const world=typeof kind==='string',cue=kind==='carom3'?1:0;
  let base,tape;
  if(world){
   const st=nn(kind,10);st.turn=cue?'p2':'p1';st.bankV=1;
   base={cue,carom:kind!=='pool8',balls:st.balls.map(b=>({n:b.id}))};
   tape=ta(st,{dx:kind==='carom4'?-1:1,dy:0,v:2240,top:0,side:0})
  }else{
   base=rack(kind);tape=shoot(base,Math.PI/2,1)
  }
  const shot={...tape,world,base,power:1},before=JSON.stringify(tape);
  const {marks,impulse}=timeline(shot),at=impulse.rails[0];
  const rail=tape.events.find(e=>world?e.t==='cush'&&e.b===cue:e.type==='rail'&&e.n===0);
  assert.equal(at,contactPoint(base,tape.frames,rail,world).t);
  const pos=t=>frame(base,tape.frames,t,world,marks).balls[cue];
  const render=(t,low)=>{
   const state={balls:frame(base,tape.frames,t,world,marks).balls};
   readImpulse(state,shot,impulse,t,cueTrack,marks);
   const strokes=[];
   paintImpulse(state.streak,null,(...v)=>strokes.push(v),low);
   assert(strokes.length>0);
   const [x,z,y,a,width]=strokes[0],h=(width-.035)/2,p=pos(t);
   assert(Math.hypot(x-h*Math.cos(a)-p.x,z-h*Math.sin(a)-p.z,y-1.12-p.height)<1e-7);
   if(t>at){
    const b=pos(at);
    assert.equal(strokes.length,2);
    assert(Math.hypot(x+h*Math.cos(a)-b.x,z+h*Math.sin(a)-b.z)<1e-7)
   }
   return strokes
  };
  for(const low of [false,true]){
   const live=render(at+.1,low);
   render(at-.1,low);render(at,low);
   for(let n=1;n<=8;n++){
    const state={balls:frame(base,tape.frames,at+n/10,world,marks).balls};
    readImpulse(state,shot,impulse,at+n/10,cueTrack,marks);
    assert(state.streak?.fade>.8,'a fast reversal must not mute the trail')
   }
   assert.deepEqual(render(at+.1,low),live)
  }
  assert.equal(JSON.stringify(tape),before)
 }
});
test('the local curve and spin clock follow measured contacts without retiming a remote shot',()=>{
 for(const field of ['bankTime','hitTime']){
  const hit={t:'hit',a:1,b:2,s:77,[field]:8.625};
  const shot={events:[hit],world:true,contact:[.8,.6,30],power:1,base:{cue:1}};
  assert.equal(impulsePlan(shot,[]).hit,8.625);
  shot.base.online=true;
  assert.equal(impulsePlan(shot,[]).hit,7.7)
 }
});
test('rubber nose and jaws coincide with the solver, deflect by strength and return to rest on seek',()=>{
 for(const carom of [false,true])for(const compact of [false,true]){
  const geometry=railShape(T,carom,compact),layout=railSegments(carom);
  assert.equal(layout.length,carom?4:6);
  const position=geometry.getAttribute('position'),yielding=geometry.getAttribute('yieldDirection');
  assert.equal(position.count,yielding.count);
  assert(position.count<(compact?5000:10000));
  for(const attribute of ['position','normal','color','yieldDirection'])assert(geometry.getAttribute(attribute).array.every(Number.isFinite));
  const ends=layout.map(p=>({x:p.side?p.sign*25:p.end,z:p.side?p.end:p.sign*50}));
  for(const {x,z} of ends){
   let nearest=1e6;
   for(let i=0;i<position.count;i++)nearest=Math.min(nearest,Math.hypot(position.getX(i)-x,position.getZ(i)-z,position.getY(i)-1.12));
   assert(nearest<1e-5)
  }
  geometry.dispose()
 }
 const event={kind:'rail',energy:1,x:25,z:7,q:.13},nudge={...event,energy:.12};
 assert(cushionLoad(event)>cushionLoad(nudge)&&cushionLoad(nudge)>0);
 assert.equal(cushionLoad({...event,q:0}),0);assert.equal(cushionLoad({...event,q:.99}),0);
 const scene=new T.Scene(),touch=cushionMesh(T,scene,false,false),shader={uniforms:{},vertexShader:'#include <begin_vertex>'};
 scene.children[0].material.onBeforeCompile(shader);
 touch([event,nudge]);const data=shader.uniforms.compression.value;
 assert.equal(data.length,4);assert(data[0].w>data[1].w);
 touch([]);assert(data.every(x=>x.w===0));
 touch([event]);assert.equal(data[0].w,cushionLoad(event));
 assert.equal(cushionLoad({...event,kind:'hit'}),0)
});
