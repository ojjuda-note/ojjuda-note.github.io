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

import {chalkPoint} from '../games/billiards/energy.mjs';
import {flatStrike,strikeCloud} from '../games/billiards/cue-fx.mjs';
test('chalk begins after 15 ms and its glint is local to the actual tip',()=>{
 const shot={origin:{x:3,z:1},angle:1.5,contact:[.5,-.6,45],power:1};
 const at=ms=>strikeCloud({...shot,age:ms*.06/17});
 assert.equal(at(14),null);assert(at(16).opacity>0);assert.equal(at(29).flash,0);
 assert(at(62).flash>.55&&at(62).waveOpacity>0);assert.equal(at(120).flash,0);
 assert.equal(at(284),null);assert.deepEqual(at(62).tip,chalkPoint(shot.origin,shot.angle,shot.contact));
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

import {flatCushion} from '../games/billiards/cushion.mjs';
test('the overhead rail draws only inside the moving dent, in cloth coordinates',()=>{
 const cloth={},stack=[],calls=[];
 let angle=0;
 const g={
  save(){stack.push(angle)},restore(){angle=stack.pop()},
  translate(){},rotate(a){angle+=a},beginPath(){},moveTo(){},
  bezierCurveTo(x){assert.ok(x<0);calls.push('dent')},
  clip(){assert.equal(angle,0);calls.push('clip')},
  fillRect(x,z,w,h){
   assert.equal(this.fillStyle,cloth);assert.equal(angle,0);
   assert.ok(Math.abs(x+w/2+25)<1e-9&&Math.abs(z+h/2-15)<1e-9);
   assert.ok(w>4.3&&h>4.3&&w<5&&h<5);calls.push('paint')
  }
 };
 const mark={x:-25,z:15,angle:Math.PI,kind:'rail',q:.17,energy:1};
 flatCushion(g,[{...mark,q:0},mark,{...mark,q:.7},{...mark,kind:'hit'}],cloth);
 assert.deepEqual(calls,['dent','clip','paint']);assert.deepEqual(stack,[])
});
test('overhead flashes retain the tip, colour and peak opacity without a second alpha',()=>{
 for(const power of [.15,.5,1])for(const age of [.12,.22,.36]){
  const shot={origin:{x:1,z:-5},angle:.72,contact:[.2,.6,8],age,power};
  const cloud=strikeCloud(shot),stops=[];
  let painted=0;
  const grad={addColorStop:(at,c)=>stops.push([at,c])};
  const g={save(){},restore(){},arc(){},beginPath(){},stroke(){},
   createRadialGradient(x,y,r,a,b,R){
    assert.deepEqual([x,y,r,a,b],[cloud.tip.x,cloud.tip.z,0,x,y]);assert.ok(R>0);return grad
   },
   fill(){if(this.fillStyle===grad){assert.equal(this.globalAlpha,1);painted++}}
  };
  flatStrike(g,shot,0);
  assert.equal(painted,1);
  assert.deepEqual(stops,[[0,(power===1?'rgba(226,255,255,':'rgba(255,247,221,')+cloud.flash+')'],[1,'#fffbe700']])
 }
});

import {halls,hallName,atmosphere,horizon} from '../games/billiards/panorama.mjs';
import * as T from '../games/billiards/three.module.min.js';
import {readFileSync} from 'node:fs';
test('every selectable backdrop has distinct motion, finite strokes and a deterministic still',()=>{
 const select=readFileSync(new URL('../games/billiards/club.html',import.meta.url),'utf8').match(/<select id="venue".*?<\/select>/)[0];
 assert.deepEqual([...select.matchAll(/<option value="(.*?)"/g)].map(m=>m[1]),halls);
 assert.equal(hallName(true),'lake');assert.equal(hallName(false),'night');
 assert.equal(hallName('invalid'),'night');
 for(const [w,h] of [[512,896],[1024,455]]){
  const record=(id,t)=>{
   const points=[];
   const g=new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},
    {get:(o,k)=>o[k]??((...args)=>{assert(args.every(Number.isFinite));points.push([k,...args])})});
   atmosphere(g,w,h,id,t);return JSON.stringify(points)
  };
  const still=halls.map(id=>record(id,0));
  assert.equal(new Set(still).size,10);
  for(const [i,id] of halls.entries()){
   assert.equal(record(id,0),still[i]);
   assert.notEqual(record(id,.71),still[i],id)
  }
 }
});
test('background uses the same texture as the balls and stops uploads when paused',()=>{
 const before=globalThis.document;
 const grad={addColorStop(){}};
 const g=new Proxy({createRadialGradient:()=>grad,createLinearGradient:()=>grad},{get:(o,k)=>o[k]??(()=>{})});
 try{
  globalThis.document={createElement:()=>({getContext:()=>g})};
  const scene=new T.Scene(),sky=horizon(T,scene);
  const map=new T.Texture({width:1024,height:1792});map.offset.set(.3,.06);map.repeat.set(.72,.94);
  sky.set(map,'lake');sky.sync(.82);
  const {still,overlay,uvBox,shade}=scene.children[0].material.uniforms;
  assert.equal(still.value,map);assert.equal(shade.value,.82);
  assert.deepEqual(uvBox.value.toArray(),[.3,.06,.72,.94]);
  const rev=overlay.value.version;
  assert(!sky.tick(0,true));assert(!sky.tick(79,true));assert(sky.tick(80,true));
  for(let i=100;i<=2000;i+=10)assert(!sky.tick(i,false));
  assert(!sky.tick(2010,true));assert(!sky.tick(2089,true));assert(sky.tick(2090,true));
  assert.equal(overlay.value.version,rev+2);
  const strip=overlay.value;
  for(const id of halls)sky.set(new T.Texture({width:2432,height:1080}),id);
  assert.equal(scene.children.length,1);assert.equal(overlay.value,strip)
 }finally{globalThis.document=before}
});
test('panorama only rings on screen and follows the horizontal crop, not the aim line',()=>{
 const before=globalThis.document;
 const grad={addColorStop(){}};
 const g=new Proxy({createRadialGradient:()=>grad,createLinearGradient:()=>grad},{get:(o,k)=>o[k]??(()=>{})});
 try{
  globalThis.document={createElement:()=>({getContext:()=>g})};
  const sky=horizon(T,new T.Scene()),map=new T.Texture({width:1024,height:1792});
  function listen(id,offset,width,live=true){
   sky.set(map,id);map.offset.x=offset;map.repeat.x=width;
   const hits=[];for(let t=0;t<=3100;t+=100)sky.tick(t,live,x=>hits.push(x));
   return hits
  }
  assert.deepEqual(listen('hanok',0,1),[-.36]);
  assert(Math.abs(listen('hanok',.95,.5)[0]-.48)<1e-6);
  assert.deepEqual(listen('hanok',.55,.37),[]);
  assert.deepEqual(listen('hanok',0,1,false),[]);
  assert.deepEqual(listen('rain',0,1),[])
 }finally{globalThis.document=before}
});
