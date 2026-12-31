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
