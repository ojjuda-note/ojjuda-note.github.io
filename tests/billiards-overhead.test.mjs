import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from '../games/billiards/scene.mjs';
import {rack} from '../games/billiards/physics.mjs';
test('no WebGL: preserve aim under zoom, pan, orbit, shot view and viewport rotation',()=>{
 const grad={addColorStop(){}};
 let paints=0;
 const g=new Proxy({createRadialGradient:()=>grad,createLinearGradient:()=>grad,drawImage:()=>paints++},{get:(o,k)=>o[k]??(()=>{})});
 const canvas={getContext:k=>k==='2d'?g:null,setAttribute(){}};
 let resize;
 Object.assign(globalThis,{innerWidth:390,innerHeight:844,devicePixelRatio:2,addEventListener:(k,fn)=>resize=fn,
  document:{getElementById:()=>({querySelector:()=>({})}),createElement:()=>canvas,
    querySelector:k=>({getBoundingClientRect:()=>({top:740,bottom:60})})}});
 const t=build(canvas,false),s=rack(9);
 assert(t.flat);
 const check=(x,y,a,b)=>{
  const q=t.point(x,y);
  assert(Math.hypot(q.x-a,q.z-b)<1e-6,JSON.stringify(q))
 };
 check(195,400,0,0);
 t.focus(3,7,-8);check(195,400,7,-8);
 t.orbit(50);check(195,400,7,-8);
 t.zoom(1.2,195,400,21,-23);check(216,377,7,-8);
 t.preset('cue',.5,s.balls[0]);check(195,400,0,27);
 t.draw(s,0,0,true,true);t.draw(s,0,0,true,false);assert.equal(paints,1);
 const stored=[t.audioPan(4,5),t.audioDepth(4,5)];
 for(const [cut,rotation,width] of [[0,Math.PI,21],[1,.5,37.5],[2,-Math.PI/2,50]]){
  t.draw({...s,shotView:{x:3,z:7,bearing:0,cut}},0,0,false,true);
  check(195,400,0,27);
  assert.equal(Math.abs(t.audioPan(3,7)),0);
  assert(Math.abs(t.audioDepth(3,7))<1e-10);
  assert(Math.abs(t.audioPan(4,5)-2*(Math.cos(rotation)+2*Math.sin(rotation))/width)<1e-10);
  assert(Math.abs(t.audioDepth(4,5)-2*Math.cos(rotation)+Math.sin(rotation))<1e-10);
  assert.equal(Math.abs(t.audioPan(500,500)),.9)
 }
 t.draw(s,0,0,true,true);
 assert.deepEqual([t.audioPan(4,5),t.audioDepth(4,5)],stored);
 globalThis.innerWidth=568;globalThis.innerHeight=320;resize();check(284,160,0,0);
 t.venue(true);t.draw(s,.5,.8,true,false);assert.equal(paints,6);
});
test('2D lighting stays still while a stripe spins into the pocket and cue elevation shortens its projection',()=>{
 let angle=0;
 const stack=[],labels=[],lights=[],tips=[],grad={addColorStop(){}};
 const g=new Proxy({
  setTransform(){angle=0},rotate(q){angle+=q},save(){stack.push(angle)},restore(){angle=stack.pop()},
  createRadialGradient(x,y){if(x===-.4&&y===-.48)lights.push(angle);return grad},
  createLinearGradient(){return grad},fillText(text){if(text===9)labels.push(angle)},
  moveTo(x,y){this.from=[x,y]},lineTo(x,y){this.to=[x,y]},
  stroke(){if(this.strokeStyle==='#638ca9')tips.push([this.from,this.to])}
 },{get:(o,k)=>o[k]??(()=>{})});
 const canvas={getContext:k=>k==='2d'?g:null,setAttribute(){}};
 Object.assign(globalThis,{innerWidth:390,innerHeight:844,devicePixelRatio:2,addEventListener(){},
  document:{getElementById:()=>({querySelector:()=>({})}),createElement:()=>canvas,
   querySelector:()=>({getBoundingClientRect:()=>({top:740,bottom:60})})}});
 const t=build(canvas,false),s=rack(9);
 t.orbit(58);
 for(const roll of [0,.8,-.6]){
  Object.assign(s.balls.find(b=>b.n===9),{roll,drop:.3});
  t.draw(s,0,.6,false,true,1.06,[.5,0,roll?60:0]);
 }
 assert(labels.every((q,i)=>Math.abs(q-[0,.8,-.6][i])<1e-8)&&labels.length===3);
 assert.equal(lights.length,30);assert(lights.every(q=>Math.abs(q)<1e-8));
 const length=([[a,b],[x,y]])=>Math.hypot(x-a,y-b);
 assert(length(tips[1])<.51*length(tips[0]));
 assert.equal(stack.length,0)
});

import {flatStrike,strikeCloud,tipPoint} from '../games/billiards/cue-fx.mjs';
test('chalk begins after 15 ms and its glint is local to the actual tip',()=>{
 const shot={origin:{x:3,z:1},angle:1.5,contact:[.5,-.6,45],power:1};
 const at=ms=>strikeCloud({...shot,age:ms*.06/17});
 assert.equal(at(14),null);assert(at(16).opacity>0);assert.equal(at(29).flash,0);
 assert(at(62).flash>.55&&at(62).waveOpacity>0);assert.equal(at(120).flash,0);
 assert.equal(at(284),null);assert.deepEqual(at(62).tip,tipPoint(shot.origin,shot.angle,shot.contact));
 assert.equal(strikeCloud({...shot,age:.3,power:.3}).waveOpacity,0)
});
test('flat chalk uses bounded deterministic particles, cleans up and leaves the shot intact',()=>{
 const shot={origin:{x:11,z:-18},power:1,age:.23,angle:.7,contact:[-.8,.1,35]};
 const before=JSON.stringify(shot);
 function render(s){
  let balance=0;const arcs=[];
  const g={save(){balance++},restore(){balance--},createRadialGradient:()=>({addColorStop(){}}),
   beginPath(){},arc(x,y,r){assert(Number.isFinite(x+y+r)&&r>0);arcs.push([x,y,r])},fill(){},stroke(){}};
  flatStrike(g,s,.6);assert.equal(balance,0);return arcs
 }
 const strong=render(shot),soft=render({...shot,power:.2});
 assert(strong.length>soft.length&&strong.length<=16);
 assert.deepEqual(render({...shot,age:1}),[]);assert.deepEqual(render(shot),strong);
 assert.equal(JSON.stringify(shot),before)
});
