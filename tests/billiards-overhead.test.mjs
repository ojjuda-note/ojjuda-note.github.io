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
 globalThis.innerWidth=568;globalThis.innerHeight=320;resize();check(284,160,0,0);
 t.venue(true);t.draw(s,.5,.8,true,false);assert.equal(paints,2);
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
